import { MongoClient, type Db } from 'mongodb';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { AccountSettings, Trade } from '../src/types/trade.ts';

interface LocalStoreSchema {
  trades: Trade[];
  account: AccountSettings;
}

const DEFAULT_ACCOUNT: AccountSettings = {
  accountId: '#26000020158',
  accountType: 'Cent',
  currency: 'USC',
  balance: 0,
  startingBalance: 1000,
  defaultLeverage: 2000,
  defaultRiskPercent: 1,
  updatedAt: new Date().toISOString(),
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'tradeledger.json');

const DB_NAME = (process.env.MONGODB_DB_NAME || 'tradeledger').trim();

let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;
let mongoAttempted = false;
let mongoConnected = false;

function readLocalStore(): LocalStoreSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial: LocalStoreSchema = { trades: [], account: { ...DEFAULT_ACCOUNT } };
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
    let repaired = false;
    const trades = (Array.isArray(parsed.trades) ? parsed.trades : []).map((t) => {
      const label = (t.closeTime || t.openTime || '').replace(/\s+/g, ' ').trim();
      if (t.openTimestamp > 0 && t.openTimestamp < Date.UTC(2005, 0, 1) && label && !/\b(19|20)\d{2}\b/.test(label)) {
        const year = new Date().getFullYear();
        const fixed = Date.parse(label.replace(/^([A-Za-z]+\s+\d{1,2})(?:,\s*|\s+)/, `$1, ${year} `));
        if (!Number.isNaN(fixed)) {
          repaired = true;
          return { ...t, openTimestamp: fixed > Date.now() + 86400000 ? Date.parse(label.replace(/^([A-Za-z]+\s+\d{1,2})(?:,\s*|\s+)/, `$1, ${year - 1} `)) : fixed };
        }
      }
      return t;
    });
    const store: LocalStoreSchema = {
      trades,
      account: parsed.account ? { ...DEFAULT_ACCOUNT, ...parsed.account } : { ...DEFAULT_ACCOUNT },
    };
    if (repaired) writeLocalStore(store);
    return store;
  } catch {
    return { trades: [], account: { ...DEFAULT_ACCOUNT } };
  }
}

function writeLocalStore(store: LocalStoreSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function isMongoConfigured(): boolean {
  const uri = process.env.MONGODB_URI?.trim();
  return Boolean(uri && (uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://')));
}

export async function getMongoDb(): Promise<Db | null> {
  if (!isMongoConfigured()) return null;
  if (cachedDb && mongoConnected) return cachedDb;
  if (mongoAttempted && !mongoConnected) return null;

  mongoAttempted = true;
  try {
    const uri = process.env.MONGODB_URI!.trim();
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
    });
    await client.connect();
    const db = client.db(DB_NAME);
    // Ensure fast indexes for ticket deduplication and date-range queries
    await db.collection('trades').createIndex({ id: 1 }, { unique: true });
    await db.collection('trades').createIndex({ positionId: 1 });
    await db.collection('trades').createIndex({ openTimestamp: -1 });
    await db.collection('trades').createIndex({ symbol: 1, openTimestamp: -1 });
    cachedClient = client;
    cachedDb = db;
    mongoConnected = true;
    return db;
  } catch (err) {
    console.error('MongoDB Atlas connection failed; falling back to local persistence:', err instanceof Error ? err.message : err);
    mongoConnected = false;
    return null;
  }
}

export async function getStorageInfo(): Promise<{
  storageEngine: 'mongodb' | 'local';
  mongoConfigured: boolean;
  mongoConnected: boolean;
  dbName: string;
}> {
  const db = await getMongoDb();
  return {
    storageEngine: db ? 'mongodb' : 'local',
    mongoConfigured: isMongoConfigured(),
    mongoConnected: Boolean(db),
    dbName: DB_NAME,
  };
}

export interface TradeQueryOptions {
  from?: number;
  to?: number;
  symbol?: string;
  type?: 'Buy' | 'Sell';
  outcome?: 'win' | 'loss';
  search?: string;
  sortBy?: 'openTimestamp' | 'symbol' | 'volume' | 'pnl';
  sortDir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface TradeQueryResult {
  trades: Trade[];
  totalMatching: number;
  totalAll: number;
  filteredNetPnl: number;
  filteredWins: number;
  filteredLosses: number;
  totalAllNetPnl: number;
  symbols: string[];
  hasMore: boolean;
  storageEngine: 'mongodb' | 'local';
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function queryTrades(opts: TradeQueryOptions = {}): Promise<TradeQueryResult> {
  const sortField = opts.sortBy || 'openTimestamp';
  const sortDirNum = opts.sortDir === 'asc' ? 1 : -1;
  const limit = opts.limit && opts.limit > 0 ? Math.min(opts.limit, 1000) : undefined;
  const offset = opts.offset && opts.offset >= 0 ? opts.offset : 0;
  const searchTrimmed = opts.search?.trim() || '';

  const db = await getMongoDb();
  if (db) {
    const col = db.collection<Trade>('trades');
    const filter: Record<string, unknown> = {};

    if (opts.from !== undefined || opts.to !== undefined) {
      const range: Record<string, number> = {};
      if (opts.from !== undefined && Number.isFinite(opts.from)) range.$gte = opts.from;
      if (opts.to !== undefined && Number.isFinite(opts.to)) range.$lte = opts.to;
      if (Object.keys(range).length > 0) filter.openTimestamp = range;
    }
    if (opts.symbol && opts.symbol !== 'ALL') {
      filter.symbol = opts.symbol.toUpperCase();
    }
    if (opts.type === 'Buy' || opts.type === 'Sell') {
      filter.type = opts.type;
    }
    if (opts.outcome === 'win') {
      filter.pnl = { $gt: 0 };
    } else if (opts.outcome === 'loss') {
      filter.pnl = { $lt: 0 };
    }
    if (searchTrimmed) {
      const safeRx = new RegExp(escapeRegexLiteral(searchTrimmed), 'i');
      filter.$or = [
        { symbol: safeRx },
        { positionId: safeRx },
        { reason: safeRx },
        { strategy: safeRx },
        { notes: safeRx },
        { openTime: safeRx },
        { closeTime: safeRx },
      ];
    }

    let cursor = col
      .find(filter, { projection: { _id: 0 } })
      .sort({ [sortField]: sortDirNum, createdAt: -1 });
    if (offset > 0) cursor = cursor.skip(offset);
    if (limit !== undefined) cursor = cursor.limit(limit);

    const [trades, totalMatching, totalAll, symbolsRaw, filteredSumAgg, allSumAgg] = await Promise.all([
      cursor.toArray(),
      col.countDocuments(filter),
      col.countDocuments({}),
      col.distinct('symbol'),
      col.aggregate<{ total: number; wins: number; losses: number }>([
        { $match: filter },
        {
          $group: {
            _id: null,
            total: { $sum: '$pnl' },
            wins: { $sum: { $cond: [{ $gt: ['$pnl', 0] }, 1, 0] } },
            losses: { $sum: { $cond: [{ $lt: ['$pnl', 0] }, 1, 0] } },
          },
        },
      ]).toArray(),
      col.aggregate<{ total: number }>([
        { $group: { _id: null, total: { $sum: '$pnl' } } },
      ]).toArray(),
    ]);

    const filteredNetPnl = Number((filteredSumAgg[0]?.total ?? 0).toFixed(2));
    const filteredWins = filteredSumAgg[0]?.wins ?? 0;
    const filteredLosses = filteredSumAgg[0]?.losses ?? 0;
    const totalAllNetPnl = Number((allSumAgg[0]?.total ?? 0).toFixed(2));
    const symbols = symbolsRaw.filter((s): s is string => typeof s === 'string').sort();

    return {
      trades,
      totalMatching,
      totalAll,
      filteredNetPnl,
      filteredWins,
      filteredLosses,
      totalAllNetPnl,
      symbols,
      hasMore: limit !== undefined ? offset + trades.length < totalMatching : false,
      storageEngine: 'mongodb',
    };
  }

  // Local fallback store with identical filtering, sorting & pagination semantics
  const store = readLocalStore();
  const totalAll = store.trades.length;
  const totalAllNetPnl = Number(store.trades.reduce((acc, t) => acc + (Number(t.pnl) || 0), 0).toFixed(2));
  const symbols = Array.from(new Set(store.trades.map((t) => t.symbol))).sort();
  const q = searchTrimmed.toLowerCase();

  const matched = store.trades.filter((t) => {
    if (opts.from !== undefined && t.openTimestamp < opts.from) return false;
    if (opts.to !== undefined && t.openTimestamp > opts.to) return false;
    if (opts.symbol && opts.symbol !== 'ALL' && t.symbol !== opts.symbol.toUpperCase()) return false;
    if ((opts.type === 'Buy' || opts.type === 'Sell') && t.type !== opts.type) return false;
    if (opts.outcome === 'win' && t.pnl <= 0) return false;
    if (opts.outcome === 'loss' && t.pnl >= 0) return false;
    if (q) {
      const hay = `${t.symbol} ${t.positionId} ${t.reason} ${t.strategy} ${t.notes} ${t.openTime} ${t.closeTime}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  matched.sort((a, b) => {
    let cmp = 0;
    if (sortField === 'openTimestamp') cmp = a.openTimestamp - b.openTimestamp;
    else if (sortField === 'symbol') cmp = a.symbol.localeCompare(b.symbol);
    else if (sortField === 'volume') cmp = a.volume - b.volume;
    else if (sortField === 'pnl') cmp = a.pnl - b.pnl;
    return cmp * sortDirNum;
  });

  let filteredSum = 0;
  let filteredWins = 0;
  let filteredLosses = 0;
  for (const t of matched) {
    const p = Number(t.pnl) || 0;
    filteredSum += p;
    if (p > 0) filteredWins += 1;
    else if (p < 0) filteredLosses += 1;
  }
  const filteredNetPnl = Number(filteredSum.toFixed(2));
  const sliced = limit !== undefined ? matched.slice(offset, offset + limit) : matched.slice(offset);

  return {
    trades: sliced,
    totalMatching: matched.length,
    totalAll,
    filteredNetPnl,
    filteredWins,
    filteredLosses,
    totalAllNetPnl,
    symbols,
    hasMore: limit !== undefined ? offset + sliced.length < matched.length : false,
    storageEngine: 'local',
  };
}

export async function listTrades(): Promise<{ trades: Trade[]; storageEngine: 'mongodb' | 'local' }> {
  const res = await queryTrades({});
  return { trades: res.trades, storageEngine: res.storageEngine };
}

function tradeFingerprint(t: Trade): string {
  const posKey = t.positionId?.trim();
  if (posKey) return `pos:${posKey}`;
  return `fp:${t.symbol}|${t.type}|${t.volume}|${t.openPrice}|${t.closePrice}|${t.pnl}`;
}

export async function insertTrades(
  incoming: Trade[]
): Promise<{ saved: Trade[]; skippedDuplicates: number; storageEngine: 'mongodb' | 'local' }> {
  if (incoming.length === 0) {
    const info = await getStorageInfo();
    return { saved: [], skippedDuplicates: 0, storageEngine: info.storageEngine };
  }

  const db = await getMongoDb();
  if (db) {
    const col = db.collection<Trade>('trades');
    const candidatePosIds = incoming.map((t) => t.positionId).filter((id) => Boolean(id && id.trim()));
    const existingKeys = new Set<string>();
    if (candidatePosIds.length > 0) {
      const existing = await col
        .find({ positionId: { $in: candidatePosIds } }, { projection: { positionId: 1, _id: 0 } })
        .toArray();
      for (const row of existing) {
        if (row.positionId) existingKeys.add(`pos:${row.positionId.trim()}`);
      }
    }
    const candidateSymbols = [...new Set(incoming.filter((t) => !t.positionId?.trim()).map((t) => t.symbol))];
    if (candidateSymbols.length > 0) {
      const existingNoPos = await col
        .find({ symbol: { $in: candidateSymbols } }, { projection: { _id: 0 } })
        .toArray();
      for (const row of existingNoPos) {
        existingKeys.add(tradeFingerprint(row));
      }
    }

    const toInsert: Trade[] = [];
    const seenBatch = new Set<string>();
    let skipped = 0;

    for (const trade of incoming) {
      const key = tradeFingerprint(trade);
      if (existingKeys.has(key) || seenBatch.has(key)) {
        skipped += 1;
        continue;
      }
      seenBatch.add(key);
      toInsert.push(trade);
    }

    if (toInsert.length > 0) {
      await col.insertMany(toInsert.map((t) => ({ ...t })));
    }
    return { saved: toInsert, skippedDuplicates: skipped, storageEngine: 'mongodb' };
  }

  const store = readLocalStore();
  const existingKeys = new Set(store.trades.map((t) => tradeFingerprint(t)));
  const saved: Trade[] = [];
  let skipped = 0;

  for (const trade of incoming) {
    const key = tradeFingerprint(trade);
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }
    existingKeys.add(key);
    store.trades.push(trade);
    saved.push(trade);
  }
  writeLocalStore(store);
  return { saved, skippedDuplicates: skipped, storageEngine: 'local' };
}

export async function updateTradeById(id: string, patch: Partial<Trade>): Promise<Trade | null> {
  const safePatch: Partial<Trade> = {};
  if (typeof patch.symbol === 'string') safePatch.symbol = patch.symbol;
  if (patch.type === 'Buy' || patch.type === 'Sell') safePatch.type = patch.type;
  if (typeof patch.volume === 'number') safePatch.volume = patch.volume;
  if (typeof patch.openPrice === 'number') safePatch.openPrice = patch.openPrice;
  if (typeof patch.closePrice === 'number') safePatch.closePrice = patch.closePrice;
  if (patch.tp === null || typeof patch.tp === 'number') safePatch.tp = patch.tp;
  if (patch.sl === null || typeof patch.sl === 'number') safePatch.sl = patch.sl;
  if (typeof patch.positionId === 'string') safePatch.positionId = patch.positionId;
  if (typeof patch.openTime === 'string') safePatch.openTime = patch.openTime;
  if (typeof patch.closeTime === 'string') safePatch.closeTime = patch.closeTime;
  if (typeof patch.openTimestamp === 'number') safePatch.openTimestamp = patch.openTimestamp;
  if (typeof patch.swap === 'number') safePatch.swap = patch.swap;
  if (typeof patch.reason === 'string') safePatch.reason = patch.reason;
  if (typeof patch.pnl === 'number') safePatch.pnl = patch.pnl;
  if (patch.currency === 'USC' || patch.currency === 'USD' || patch.currency === 'EUR') safePatch.currency = patch.currency;
  if (typeof patch.notes === 'string') safePatch.notes = patch.notes;
  if (typeof patch.strategy === 'string') safePatch.strategy = patch.strategy;

  const db = await getMongoDb();
  if (db) {
    const result = await db.collection<Trade>('trades').findOneAndUpdate(
      { id },
      { $set: safePatch },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return result ?? null;
  }

  const store = readLocalStore();
  const idx = store.trades.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  store.trades[idx] = { ...store.trades[idx], ...safePatch };
  writeLocalStore(store);
  return store.trades[idx];
}

export async function deleteTradeById(id: string): Promise<boolean> {
  const db = await getMongoDb();
  if (db) {
    const res = await db.collection<Trade>('trades').deleteOne({ id });
    return res.deletedCount > 0;
  }
  const store = readLocalStore();
  const before = store.trades.length;
  store.trades = store.trades.filter((t) => t.id !== id);
  if (store.trades.length === before) return false;
  writeLocalStore(store);
  return true;
}

export async function deleteTradesBulk(ids: string[]): Promise<number> {
  const db = await getMongoDb();
  if (db) {
    if (ids.length === 0) return 0;
    const res = await db.collection<Trade>('trades').deleteMany({ id: { $in: ids } });
    return res.deletedCount;
  }
  const store = readLocalStore();
  const idSet = new Set(ids);
  const before = store.trades.length;
  store.trades = store.trades.filter((t) => !idSet.has(t.id));
  const removed = before - store.trades.length;
  if (removed > 0) writeLocalStore(store);
  return removed;
}

export async function clearAllTrades(): Promise<number> {
  const db = await getMongoDb();
  if (db) {
    const res = await db.collection<Trade>('trades').deleteMany({});
    return res.deletedCount;
  }
  const store = readLocalStore();
  const count = store.trades.length;
  store.trades = [];
  writeLocalStore(store);
  return count;
}

export async function getAccountSettings(): Promise<AccountSettings> {
  const db = await getMongoDb();
  if (db) {
    const doc = await db
      .collection<AccountSettings & { _id?: string }>('settings')
      .findOne({ _id: 'default' }, { projection: { _id: 0 } });
    if (doc) return { ...DEFAULT_ACCOUNT, ...doc };
    await db.collection<AccountSettings & { _id?: string }>('settings').updateOne(
      { _id: 'default' },
      { $setOnInsert: { ...DEFAULT_ACCOUNT, _id: 'default' } },
      { upsert: true }
    );
    return { ...DEFAULT_ACCOUNT };
  }
  return readLocalStore().account;
}

export async function updateAccountSettings(patch: Partial<AccountSettings>): Promise<AccountSettings> {
  const current = await getAccountSettings();
  const next: AccountSettings = {
    accountId: typeof patch.accountId === 'string' ? patch.accountId.trim().slice(0, 64) : current.accountId,
    accountType: patch.accountType === 'Standard' || patch.accountType === 'Cent' ? patch.accountType : current.accountType,
    currency: patch.currency === 'USC' || patch.currency === 'USD' || patch.currency === 'EUR' ? patch.currency : current.currency,
    balance: typeof patch.balance === 'number' && Number.isFinite(patch.balance) ? patch.balance : current.balance,
    startingBalance:
      typeof patch.startingBalance === 'number' && Number.isFinite(patch.startingBalance)
        ? patch.startingBalance
        : current.startingBalance,
    defaultLeverage:
      typeof patch.defaultLeverage === 'number' && Number.isFinite(patch.defaultLeverage) && patch.defaultLeverage >= 1
        ? patch.defaultLeverage
        : current.defaultLeverage,
    defaultRiskPercent:
      typeof patch.defaultRiskPercent === 'number' &&
      Number.isFinite(patch.defaultRiskPercent) &&
      patch.defaultRiskPercent > 0 &&
      patch.defaultRiskPercent <= 100
        ? patch.defaultRiskPercent
        : current.defaultRiskPercent,
    updatedAt: new Date().toISOString(),
  };

  const db = await getMongoDb();
  if (db) {
    await db.collection<AccountSettings & { _id?: string }>('settings').updateOne(
      { _id: 'default' },
      { $set: next },
      { upsert: true }
    );
    return next;
  }

  const store = readLocalStore();
  store.account = next;
  writeLocalStore(store);
  return next;
}

export async function closeDb(): Promise<void> {
  if (cachedClient) {
    await cachedClient.close();
    cachedClient = null;
    cachedDb = null;
    mongoConnected = false;
  }
}
