import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  clearAllTrades,
  deleteTradeById,
  deleteTradesBulk,
  getAccountSettings,
  getStorageInfo,
  insertTrades,
  queryTrades,
  updateAccountSettings,
  updateTradeById,
  type TradeQueryOptions,
} from './db.ts';
import { extractTradesFromImage } from './gemini.ts';
import { computeAnalytics } from '../src/lib/analytics.ts';
import { normalizeSymbol } from '../src/lib/tradeMath.ts';
import type { Trade } from '../src/types/trade.ts';

export const apiRouter = Router();

const tradeInputSchema = z.object({
  symbol: z.string().min(1).max(20),
  type: z.enum(['Buy', 'Sell']),
  volume: z.number().finite().positive().max(100000),
  openPrice: z.number().finite().nonnegative(),
  closePrice: z.number().finite().nonnegative(),
  tp: z.number().finite().nonnegative().nullable().optional(),
  sl: z.number().finite().nonnegative().nullable().optional(),
  positionId: z.string().max(64).optional().default(''),
  openTime: z.string().max(80).optional().default(''),
  closeTime: z.string().max(80).optional().default(''),
  swap: z.number().finite().optional().default(0),
  reason: z.string().max(80).optional().default(''),
  pnl: z.number().finite(),
  currency: z.enum(['USC', 'USD', 'EUR']).optional().default('USC'),
  notes: z.string().max(1000).optional().default(''),
  strategy: z.string().max(80).optional().default(''),
});

const tradeUpdateSchema = tradeInputSchema.partial();

const accountUpdateSchema = z.object({
  accountId: z.string().max(64).optional(),
  accountType: z.enum(['Cent', 'Standard']).optional(),
  currency: z.enum(['USC', 'USD', 'EUR']).optional(),
  balance: z.number().finite().nonnegative().optional(),
  startingBalance: z.number().finite().nonnegative().optional(),
  defaultLeverage: z.number().finite().min(1).max(5000).optional(),
  defaultRiskPercent: z.number().finite().min(0.01).max(100).optional(),
});

const scanSchema = z.object({
  imageBase64: z.string().max(25 * 1024 * 1024).optional(),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional().default('image/png'),
  useSample: z.boolean().optional().default(false),
});

function parseQueryOptions(query: Request['query']): TradeQueryOptions {
  const fromNum = typeof query.from === 'string' && query.from.trim() ? Number(query.from) : undefined;
  const toNum = typeof query.to === 'string' && query.to.trim() ? Number(query.to) : undefined;
  const limitNum = typeof query.limit === 'string' && query.limit.trim() ? Number(query.limit) : undefined;
  const offsetNum = typeof query.offset === 'string' && query.offset.trim() ? Number(query.offset) : 0;

  const sortByRaw = typeof query.sortBy === 'string' ? query.sortBy : 'openTimestamp';
  const sortBy =
    sortByRaw === 'symbol' || sortByRaw === 'volume' || sortByRaw === 'pnl' || sortByRaw === 'openTimestamp'
      ? sortByRaw
      : 'openTimestamp';

  const typeRaw = typeof query.type === 'string' ? query.type : '';
  const type = typeRaw === 'Buy' || typeRaw === 'Sell' ? typeRaw : undefined;

  const outcomeRaw = typeof query.outcome === 'string' ? query.outcome : '';
  const outcome = outcomeRaw === 'win' || outcomeRaw === 'loss' ? outcomeRaw : undefined;

  return {
    from: fromNum !== undefined && Number.isFinite(fromNum) ? fromNum : undefined,
    to: toNum !== undefined && Number.isFinite(toNum) ? toNum : undefined,
    symbol: typeof query.symbol === 'string' ? query.symbol.trim().slice(0, 20) : undefined,
    type,
    outcome,
    search: typeof query.search === 'string' ? query.search.trim().slice(0, 120) : undefined,
    sortBy,
    sortDir: query.sortDir === 'asc' ? 'asc' : 'desc',
    limit: limitNum !== undefined && Number.isFinite(limitNum) && limitNum > 0 ? Math.min(Math.floor(limitNum), 500) : undefined,
    offset: Number.isFinite(offsetNum) && offsetNum >= 0 ? Math.floor(offsetNum) : 0,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

apiRouter.get('/health', async (_req: Request, res: Response) => {
  try {
    const info = await getStorageInfo();
    const meta = await queryTrades({ limit: 1 });
    res.json({
      ok: true,
      ...info,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      tradeCount: meta.totalAll,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Health check failed' });
  }
});

apiRouter.get('/deploy-status', async (_req: Request, res: Response) => {
  try {
    const info = await getStorageInfo();
    const meta = await queryTrades({ limit: 1 });
    res.json({
      ...info,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      tradeCount: meta.totalAll,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not fetch deployment status' });
  }
});

apiRouter.get('/account', async (_req: Request, res: Response) => {
  try {
    const account = await getAccountSettings();
    res.json(account);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load account settings' });
  }
});

apiRouter.put('/account', async (req: Request, res: Response) => {
  try {
    const parsed = accountUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account settings payload', details: parsed.error.flatten() });
      return;
    }
    const updated = await updateAccountSettings(parsed.data);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update account settings' });
  }
});

/**
 * Lightweight on-demand Overview endpoint:
 * Queries strictly the requested date range from DB, computes analytics server-side,
 * and returns only the 6 most recent trades so large histories never slow down the browser.
 */
apiRouter.get('/overview', async (req: Request, res: Response) => {
  try {
    const opts = parseQueryOptions(req.query);
    const [result, account] = await Promise.all([
      queryTrades({
        from: opts.from,
        to: opts.to,
        sortBy: 'openTimestamp',
        sortDir: 'desc',
      }),
      getAccountSettings(),
    ]);

    const trackedBalance =
      account.balance > 0
        ? account.balance
        : Number((account.startingBalance + result.totalAllNetPnl).toFixed(2));
    const derivedStart = Number((trackedBalance - result.filteredNetPnl).toFixed(2));

    const analytics = computeAnalytics(result.trades, derivedStart);
    const recentTrades = result.trades.slice(0, 6);

    res.json({
      analytics,
      recentTrades,
      totalAllTrades: result.totalAll,
      rangeTradeCount: result.totalMatching,
      trackedBalance,
      account,
      storageEngine: result.storageEngine,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load overview analytics' });
  }
});

/**
 * Paginated on-demand Journal endpoint:
 * Supports date range (from/to), search, symbol, side, outcome, sorting, limit & offset.
 */
apiRouter.get('/trades', async (req: Request, res: Response) => {
  try {
    const opts = parseQueryOptions(req.query);
    const pageLimit = opts.limit ?? 30;
    const [result, account] = await Promise.all([
      queryTrades({ ...opts, limit: pageLimit }),
      getAccountSettings(),
    ]);

    const trackedBalance =
      account.balance > 0
        ? account.balance
        : Number((account.startingBalance + result.totalAllNetPnl).toFixed(2));

    res.json({
      trades: result.trades,
      totalMatching: result.totalMatching,
      totalAll: result.totalAll,
      filteredNetPnl: result.filteredNetPnl,
      filteredWins: result.filteredWins,
      filteredLosses: result.filteredLosses,
      symbols: result.symbols,
      hasMore: result.hasMore,
      trackedBalance,
      account,
      storageEngine: result.storageEngine,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load trades' });
  }
});

apiRouter.post('/trades', async (req: Request, res: Response) => {
  try {
    const parsed = tradeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid trade data', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const now = new Date();
    const nowReadable = now.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });
    const newTrade: Trade = {
      id: crypto.randomUUID(),
      symbol: normalizeSymbol(d.symbol),
      type: d.type,
      volume: d.volume,
      openPrice: d.openPrice,
      closePrice: d.closePrice,
      tp: d.tp ?? null,
      sl: d.sl ?? null,
      positionId: d.positionId.trim(),
      openTime: d.openTime.trim() || nowReadable,
      closeTime: d.closeTime.trim() || nowReadable,
      openTimestamp: now.getTime(),
      swap: d.swap ?? 0,
      reason: d.reason.trim(),
      pnl: Number(d.pnl.toFixed(2)),
      currency: d.currency,
      notes: d.notes.trim(),
      strategy: d.strategy.trim(),
      source: 'manual',
      createdAt: now.toISOString(),
    };

    const { saved, skippedDuplicates, storageEngine } = await insertTrades([newTrade]);
    if (skippedDuplicates > 0) {
      res.status(409).json({ error: `A trade with position ID ${newTrade.positionId} already exists.` });
      return;
    }
    res.status(201).json({ trade: saved[0], storageEngine });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save trade' });
  }
});

apiRouter.put('/trades/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing trade ID' });
      return;
    }
    const parsed = tradeUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid trade update payload', details: parsed.error.flatten() });
      return;
    }
    const patch: Partial<Trade> = {
      ...parsed.data,
      ...(parsed.data.symbol ? { symbol: normalizeSymbol(parsed.data.symbol) } : {}),
    };
    const updated = await updateTradeById(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Trade not found' });
      return;
    }
    res.json({ trade: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update trade' });
  }
});

apiRouter.delete('/trades/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    const removed = await deleteTradeById(id);
    if (!removed) {
      res.status(404).json({ error: 'Trade not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete trade' });
  }
});

apiRouter.post('/trades/bulk-delete', async (req: Request, res: Response) => {
  try {
    const schema = z.object({ ids: z.array(z.string().min(1)).max(500), clearAll: z.boolean().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid delete request' });
      return;
    }
    if (parsed.data.clearAll) {
      const removed = await clearAllTrades();
      res.json({ ok: true, removed });
      return;
    }
    const removed = await deleteTradesBulk(parsed.data.ids);
    res.json({ ok: true, removed });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk delete failed' });
  }
});

apiRouter.post('/scan-trades', async (req: Request, res: Response) => {
  try {
    const parsed = scanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid scan request payload' });
      return;
    }

    let base64 = parsed.data.imageBase64?.trim() || '';
    let mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = parsed.data.mimeType;

    if (parsed.data.useSample) {
      const assetsBase = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
      const samplePath = path.resolve(assetsBase, 'image_2f03d9c2.png');
      if (!samplePath.startsWith(assetsBase + path.sep) || !fs.existsSync(samplePath)) {
        res.status(404).json({ error: 'Sample screenshot is unavailable on the server.' });
        return;
      }
      base64 = fs.readFileSync(samplePath).toString('base64');
      mimeType = 'image/png';
    } else {
      const dataUrlMatch = base64.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1] as 'image/png' | 'image/jpeg' | 'image/webp';
        base64 = dataUrlMatch[2];
      }
      if (!base64 || base64.length < 32) {
        res.status(400).json({ error: 'Please paste or upload a valid trade screenshot image.' });
        return;
      }
    }

    const startedAt = Date.now();
    const currentAccount = await getAccountSettings();
    const extraction = await extractTradesFromImage(
      base64,
      mimeType,
      currentAccount.currency,
      currentAccount.accountType
    );
    const { saved, skippedDuplicates, storageEngine } = await insertTrades(extraction.trades);

    if (extraction.accountSummary) {
      const { accountId, balance, equity, currency } = extraction.accountSummary;
      const patch: Record<string, unknown> = {};
      if (accountId) patch.accountId = accountId;
      if (currency) {
        patch.currency = currency;
        patch.accountType = currency === 'USC' ? 'Cent' : 'Standard';
      }
      const detectedBalance = balance ?? equity;
      if (detectedBalance && detectedBalance > 0) {
        patch.balance = detectedBalance;
      }
      if (Object.keys(patch).length > 0) {
        await updateAccountSettings(patch);
      }
    }

    const durationMs = Date.now() - startedAt;
    res.json({
      extractedCount: extraction.trades.length,
      savedCount: saved.length,
      skippedDuplicates,
      trades: saved,
      verifications: extraction.verifications,
      durationMs,
      accountSummary: extraction.accountSummary,
      storageEngine,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to scan screenshot';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

apiRouter.get('/trades/export.csv', async (req: Request, res: Response) => {
  try {
    const opts = parseQueryOptions(req.query);
    const { trades } = await queryTrades({ ...opts, limit: undefined, offset: 0 });
    const headers = [
      'Position ID',
      'Symbol',
      'Type',
      'Volume (lot)',
      'Open Price',
      'Close Price',
      'T/P',
      'S/L',
      'Open Time',
      'Close Time',
      'Swap',
      'Reason',
      'P/L',
      'Currency',
      'Strategy',
      'Notes',
      'Source',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...trades.map((t) =>
        [
          t.positionId,
          t.symbol,
          t.type,
          t.volume,
          t.openPrice,
          t.closePrice,
          t.tp ?? '',
          t.sl ?? '',
          t.openTime,
          t.closeTime,
          t.swap,
          t.reason,
          t.pnl,
          t.currency,
          t.strategy,
          t.notes,
          t.source,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="tradeledger-export.csv"');
    res.send(lines.join('\r\n'));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'CSV export failed' });
  }
});
