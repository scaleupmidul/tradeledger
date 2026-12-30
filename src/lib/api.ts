import type { AccountSettings, AnalyticsSummary, DeployStatus, ScanResponse, Trade } from '../types/trade.ts';

export interface OverviewPayload {
  analytics: AnalyticsSummary;
  recentTrades: Trade[];
  totalAllTrades: number;
  rangeTradeCount: number;
  trackedBalance: number;
  account: AccountSettings;
  storageEngine: 'mongodb' | 'local';
}

export interface TradesPageParams {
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

export interface TradesPagePayload {
  trades: Trade[];
  totalMatching: number;
  totalAll: number;
  filteredNetPnl: number;
  filteredWins: number;
  filteredLosses: number;
  symbols: string[];
  hasMore: boolean;
  trackedBalance: number;
  account: AccountSettings;
  storageEngine: 'mongodb' | 'local';
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchOverview(params: { from?: number; to?: number } = {}): Promise<OverviewPayload> {
  const qs = buildQuery({ from: params.from, to: params.to });
  const res = await fetch(`/api/overview${qs}`);
  return handleJson<OverviewPayload>(res);
}

export async function fetchTradesPage(params: TradesPageParams = {}): Promise<TradesPagePayload> {
  const qs = buildQuery({
    from: params.from,
    to: params.to,
    symbol: params.symbol,
    type: params.type,
    outcome: params.outcome,
    search: params.search,
    sortBy: params.sortBy,
    sortDir: params.sortDir,
    limit: params.limit,
    offset: params.offset,
  });
  const res = await fetch(`/api/trades${qs}`);
  return handleJson<TradesPagePayload>(res);
}

export function getExportCsvUrl(params: Omit<TradesPageParams, 'limit' | 'offset'>): string {
  const qs = buildQuery({
    from: params.from,
    to: params.to,
    symbol: params.symbol,
    type: params.type,
    outcome: params.outcome,
    search: params.search,
    sortBy: params.sortBy,
    sortDir: params.sortDir,
  });
  return `/api/trades/export.csv${qs}`;
}

export async function fetchAllForBackup(): Promise<Trade[]> {
  const res = await fetchTradesPage({ limit: 500, offset: 0 });
  let all = [...res.trades];
  while (all.length < res.totalAll && res.trades.length > 0) {
    const next = await fetchTradesPage({ limit: 500, offset: all.length });
    if (next.trades.length === 0) break;
    all = all.concat(next.trades);
  }
  return all;
}

export async function createTrade(payload: Omit<Trade, 'id' | 'openTimestamp' | 'source' | 'createdAt'>): Promise<{ trade: Trade }> {
  const res = await fetch('/api/trades', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ trade: Trade }>(res);
}

export async function updateTrade(id: string, patch: Partial<Trade>): Promise<{ trade: Trade }> {
  const res = await fetch(`/api/trades/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handleJson<{ trade: Trade }>(res);
}

export async function deleteTrade(id: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/trades/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return handleJson<{ ok: boolean }>(res);
}

export async function bulkDeleteTrades(ids: string[], clearAll = false): Promise<{ ok: boolean; removed: number }> {
  const res = await fetch('/api/trades/bulk-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, clearAll }),
  });
  return handleJson<{ ok: boolean; removed: number }>(res);
}

export async function scanScreenshot(payload: {
  imageBase64?: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  useSample?: boolean;
}): Promise<ScanResponse> {
  const res = await fetch('/api/scan-trades', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ScanResponse>(res);
}

export async function updateAccount(patch: Partial<AccountSettings>): Promise<AccountSettings> {
  const res = await fetch('/api/account', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handleJson<AccountSettings>(res);
}

export async function fetchDeployStatus(): Promise<DeployStatus> {
  const res = await fetch('/api/deploy-status');
  return handleJson<DeployStatus>(res);
}
