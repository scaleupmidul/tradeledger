import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import type { AccountCurrency, AccountType, Trade, TradeSide, TradeVerification } from '../src/types/trade.ts';
import { calculatePnl, normalizeSymbol } from '../src/lib/tradeMath.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface RawExtractedTrade {
  symbol: string;
  type: string;
  volume: number | string;
  openPrice: number | string;
  closePrice: number | string;
  tp: number | string | null;
  sl: number | string | null;
  positionId: string;
  openTime: string;
  closeTime: string;
  swap: number | string;
  reason: string;
  pnl: number | string;
  currency?: string;
}

interface RawExtractionResult {
  accountSummary?: {
    accountId?: string;
    balance?: number | string;
    equity?: number | string;
    freeMargin?: number | string;
    currency?: string;
  };
  trades: RawExtractedTrade[];
}

function parseCurrency(raw?: string): AccountCurrency {
  const up = (raw || '').toUpperCase();
  if (up.includes('USC') || up.includes('CENT')) return 'USC';
  if (up.includes('EUR')) return 'EUR';
  return 'USD';
}

function parseSide(raw?: string): TradeSide {
  return (raw || '').toLowerCase().includes('sell') ? 'Sell' : 'Buy';
}

/**
 * Safely parse numeric OCR values, handling Unicode minus signs (U+2212, en-dash),
 * thousands commas, currency suffixes, and leading '+' signs.
 */
function parseSafeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[,\s]/g, '')
    .replace(/[^\d.+\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '+' || cleaned === '.') return fallback;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

function parseOptionalPrice(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && (!value.trim() || value.trim() === '-' || value.trim() === '—')) {
    return null;
  }
  const num = parseSafeNumber(value, 0);
  return num > 0 ? num : null;
}

function parseTradeTimestamp(dateText: string, fallbackOffsetMs = 0): number {
  if (!dateText || !dateText.trim()) return Date.now() - fallbackOffsetMs;
  const cleaned = dateText.replace(/\s+/g, ' ').trim();

  // Only trust direct Date.parse when an explicit 4-digit year is present
  // (V8 otherwise parses "Dec 29, 10:09:31 PM" as year 2001 instead of current year).
  if (/\b(19|20)\d{2}\b/.test(cleaned)) {
    const direct = Date.parse(cleaned);
    if (!Number.isNaN(direct)) return direct;
  }

  const currentYear = new Date().getFullYear();
  const withYear = cleaned.replace(/^([A-Za-z]+\s+\d{1,2})(?:,\s*|\s+)/, `$1, ${currentYear} `);
  const parsed = Date.parse(withYear);
  if (!Number.isNaN(parsed)) {
    // If parsed date is in the future by > 1 day (e.g. reading Dec 29 screenshot on Jan 2), use previous year
    if (parsed > Date.now() + 24 * 60 * 60 * 1000) {
      const prevYear = cleaned.replace(/^([A-Za-z]+\s+\d{1,2})(?:,\s*|\s+)/, `$1, ${currentYear - 1} `);
      const prevParsed = Date.parse(prevYear);
      if (!Number.isNaN(prevParsed)) return prevParsed;
    }
    return parsed;
  }

  return Date.now() - fallbackOffsetMs;
}

/**
 * Deterministic cross-check between OCR-extracted prices/lots and P/L.
 * Flags sign flips, decimal slips, or swapped Buy/Sell immediately for user review.
 */
function verifyTradeAccuracy(trade: Trade, accountType: AccountType): TradeVerification {
  if (trade.openPrice <= 0 || trade.closePrice <= 0 || trade.volume <= 0) {
    return {
      status: 'check',
      message: 'Missing price or volume — please verify row.',
    };
  }

  const priceDelta = trade.closePrice - trade.openPrice;
  const direction = trade.type === 'Buy' ? 1 : -1;
  const directionalMove = priceDelta * direction;

  // 1. Check clear sign mismatch (ignore tiny moves where spread/swap could flip P/L)
  if (Math.abs(directionalMove) > trade.openPrice * 0.00005 && Math.abs(trade.pnl) > 0.5) {
    const netExpectedSign = directionalMove > 0 ? 1 : -1;
    const actualSign = trade.pnl - trade.swap >= 0 ? 1 : -1;
    if (netExpectedSign !== actualSign) {
      return {
        status: 'check',
        message: `Direction/P/L mismatch: ${trade.type} moved ${directionalMove > 0 ? 'up' : 'down'}, P/L reads ${trade.pnl}.`,
      };
    }
  }

  // 2. Compare against exact Forex / Metal / Cent contract math
  const effectiveType: AccountType = trade.currency === 'USC' ? 'Cent' : accountType;
  const expected = calculatePnl({
    symbol: trade.symbol,
    side: trade.type,
    volume: trade.volume,
    openPrice: trade.openPrice,
    closePrice: trade.closePrice,
    swap: trade.swap,
    accountType: effectiveType,
    currency: trade.currency,
  });

  if (expected.pips === 0 && Math.abs(trade.pnl) <= 0.1) {
    return { status: 'verified', expectedPnl: expected.pnl };
  }

  const diff = Math.abs(trade.pnl - expected.pnl);
  const tolerance = Math.max(0.75, Math.abs(expected.pnl) * 0.08);

  if (diff > tolerance) {
    return {
      status: 'check',
      expectedPnl: expected.pnl,
      message: `Calc estimate is ${expected.pnl.toFixed(2)} ${trade.currency} (OCR read ${trade.pnl.toFixed(2)}). Check decimal/lot.`,
    };
  }

  return {
    status: 'verified',
    expectedPnl: expected.pnl,
  };
}

function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('504') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

export async function extractTradesFromImage(
  base64Data: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp',
  defaultCurrency: AccountCurrency = 'USC',
  defaultAccountType: AccountType = 'Cent'
): Promise<{
  trades: Trade[];
  verifications: Record<string, TradeVerification>;
  accountSummary?: {
    accountId?: string;
    balance?: number;
    equity?: number;
    freeMargin?: number;
    currency?: AccountCurrency;
  };
}> {
  const ai = getClient();

  const schema = {
    type: 'object',
    properties: {
      accountSummary: {
        type: 'object',
        properties: {
          accountId: { type: 'string', description: 'Account ID such as #26000020158 if visible, else empty string.' },
          balance: { type: 'number', description: 'Account balance number if visible, else 0.' },
          equity: { type: 'number', description: 'Account equity number if visible, else 0.' },
          freeMargin: { type: 'number', description: 'Free margin number if visible, else 0.' },
          currency: { type: 'string', description: 'Account currency code like USC, USD, or EUR if visible, else empty.' },
        },
      },
      trades: {
        type: 'array',
        description: 'Every single trade row visible from top to bottom. Never skip or fabricate rows.',
        items: {
          type: 'object',
          properties: {
            symbol: { type: 'string', description: 'Exact instrument symbol e.g. EUR/USD, XAU/USD, USD/JPY, XAG/USD.' },
            type: { type: 'string', description: 'Buy or Sell.' },
            volume: { type: 'number', description: 'Exact lot size e.g. 0.05, 0.1, 0.5, 1.' },
            openPrice: { type: 'number', description: 'Exact open price without thousands commas.' },
            closePrice: { type: 'number', description: 'Exact close price without thousands commas.' },
            tp: { type: ['number', 'null'], description: 'Take Profit price or null if dash/blank.' },
            sl: { type: ['number', 'null'], description: 'Stop Loss price or null if dash/blank.' },
            positionId: { type: 'string', description: 'Exact numeric ticket/position ID string.' },
            openTime: { type: 'string', description: 'Exact open timestamp string.' },
            closeTime: { type: 'string', description: 'Exact close timestamp string.' },
            swap: { type: 'number', description: 'Swap fee number, 0 if none.' },
            reason: { type: 'string', description: 'Stop Loss, Take Profit, or empty string if blank.' },
            pnl: { type: 'number', description: 'Exact Profit/Loss number. Red numbers MUST be negative (e.g. -264.20). Green numbers positive (e.g. 90.50).' },
            currency: { type: 'string', description: 'Currency if explicitly visible, else empty string.' },
          },
          required: ['symbol', 'type', 'volume', 'openPrice', 'closePrice', 'pnl'],
        },
      },
    },
    required: ['trades'],
  };

  const callModel = () =>
    ai.interactions.create({
      model: 'gemini-helium',
      generation_config: {
        // "low" thinking level keeps OCR 2-4x faster while preserving high numeric precision
        thinking_level: 'low',
      },
      system_instruction:
        'You are a zero-error financial OCR parser for Exness, MT4, MT5, and broker trade history screenshots. ' +
        'The image may be a full table OR a cropped single/multi-row line selection WITHOUT headers or balance bar. ' +
        'Extract EVERY visible trade row accurately in one pass. Double-check every digit, decimal point, and minus sign: ' +
        'red P/L values are ALWAYS negative (-), green P/L values are positive (+). ' +
        'For Buy orders, close > open means positive P/L; for Sell orders, close < open means positive P/L. ' +
        'Strip thousands commas from prices (e.g. "3,562.733" -> 3562.733). ' +
        'Exness headerless column order: Symbol, Type, Volume (lot), Open price, Close price, T/P, S/L, Position ID, Open time, Close time, Swap, Reason, P/L. ' +
        'If currency is not visible in the crop, leave currency empty.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: 'Extract accountSummary (if visible) and all visible trade rows as exact JSON.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

  let interaction;
  try {
    interaction = await callModel();
  } catch (err) {
    if (!isTransientError(err)) throw err;
    await new Promise((r) => setTimeout(r, 450));
    interaction = await callModel();
  }

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Could not read any structured trade data from the image.');
  }

  let parsed: RawExtractionResult;
  try {
    parsed = JSON.parse(rawText) as RawExtractionResult;
  } catch {
    throw new Error('The scanner returned incomplete data. Try selecting a tighter line or clearer image.');
  }

  const detectedRawCurrency = parsed.accountSummary?.currency || parsed.trades?.[0]?.currency;
  const detectedCurrency: AccountCurrency = detectedRawCurrency?.trim()
    ? parseCurrency(detectedRawCurrency)
    : defaultCurrency;
  const nowIso = new Date().toISOString();

  const trades: Trade[] = [];
  const verifications: Record<string, TradeVerification> = {};

  for (const [idx, row] of (Array.isArray(parsed.trades) ? parsed.trades : []).entries()) {
    if (!row || typeof row.symbol !== 'string' || !row.symbol.trim()) continue;

    const symbol = normalizeSymbol(row.symbol);
    const currency = row.currency && row.currency.trim() ? parseCurrency(row.currency) : detectedCurrency;
    const openTime = typeof row.openTime === 'string' ? row.openTime.trim() : '';
    const closeTime = typeof row.closeTime === 'string' ? row.closeTime.trim() : '';
    const positionId =
      typeof row.positionId === 'string' && row.positionId.trim()
        ? row.positionId.trim().replace(/[^a-zA-Z0-9_-]/g, '')
        : '';

    const numericVol = parseSafeNumber(row.volume, 0.01);
    const numericOpen = parseSafeNumber(row.openPrice, 0);
    const numericClose = parseSafeNumber(row.closePrice, 0);
    const numericPnl = Number(parseSafeNumber(row.pnl, 0).toFixed(2));
    const numericSwap = Number(parseSafeNumber(row.swap, 0).toFixed(2));

    const trade: Trade = {
      id: crypto.randomUUID(),
      symbol,
      type: parseSide(row.type),
      volume: numericVol > 0 ? numericVol : 0.01,
      openPrice: numericOpen,
      closePrice: numericClose,
      tp: parseOptionalPrice(row.tp),
      sl: parseOptionalPrice(row.sl),
      positionId,
      openTime,
      closeTime,
      openTimestamp: parseTradeTimestamp(closeTime || openTime, idx * 1000),
      swap: numericSwap,
      reason: typeof row.reason === 'string' ? row.reason.trim() : '',
      pnl: numericPnl,
      currency,
      notes: '',
      strategy: '',
      source: 'ocr',
      createdAt: nowIso,
    };

    trades.push(trade);
    verifications[trade.id] = verifyTradeAccuracy(trade, defaultAccountType);
  }

  const parsedBalance = parseSafeNumber(parsed.accountSummary?.balance, 0);
  const parsedEquity = parseSafeNumber(parsed.accountSummary?.equity, 0);
  const parsedFreeMargin = parseSafeNumber(parsed.accountSummary?.freeMargin, 0);

  const accountSummary = parsed.accountSummary
    ? {
        accountId: parsed.accountSummary.accountId?.trim() || undefined,
        balance: parsedBalance > 0 ? Number(parsedBalance.toFixed(2)) : undefined,
        equity: parsedEquity > 0 ? Number(parsedEquity.toFixed(2)) : undefined,
        freeMargin: parsedFreeMargin > 0 ? Number(parsedFreeMargin.toFixed(2)) : undefined,
        currency: parsed.accountSummary.currency?.trim() ? detectedCurrency : undefined,
      }
    : undefined;

  return { trades, verifications, accountSummary };
}
