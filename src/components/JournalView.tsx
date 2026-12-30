import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Plus,
  ScanLine,
  Search,
  Trash2,
} from 'lucide-react';
import { bulkDeleteTrades, fetchTradesPage, getExportCsvUrl } from '../lib/api.ts';
import { resolveDateRangeBounds, type DateRangeValue } from '../lib/dateRange.ts';
import { formatMoney, formatPrice } from '../lib/tradeMath.ts';
import { DateRangeControl } from './DateRangeControl.tsx';
import type { AccountSettings, Trade } from '../types/trade.ts';

type FilterMode = 'all' | 'Buy' | 'Sell' | 'win' | 'loss';
type SortKey = 'openTimestamp' | 'symbol' | 'volume' | 'pnl';

const PAGE_SIZE = 25;

interface JournalViewProps {
  account: AccountSettings;
  range: DateRangeValue;
  onRangeChange: (next: DateRangeValue) => void;
  refreshKey: number;
  onEditTrade: (trade: Trade) => void;
  onOpenNewTrade: () => void;
  onOpenScanner: () => void;
  onDataChanged: () => void;
}

export function JournalView({
  account,
  range,
  onRangeChange,
  refreshKey,
  onEditTrade,
  onOpenNewTrade,
  onOpenScanner,
  onDataChanged,
}: JournalViewProps) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [symbolFilter, setSymbolFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('openTimestamp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [trades, setTrades] = useState<Trade[]>([]);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [filteredNetPnl, setFilteredNetPnl] = useState(0);
  const [filteredWins, setFilteredWins] = useState(0);
  const [filteredLosses, setFilteredLosses] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const reqIdRef = useRef(0);

  // Debounce server-side search input so typing never spams MongoDB
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const bounds = useMemo(() => resolveDateRangeBounds(range), [range]);

  const queryParams = useMemo(
    () => ({
      from: bounds.from,
      to: bounds.to,
      symbol: symbolFilter !== 'ALL' ? symbolFilter : undefined,
      type: filterMode === 'Buy' || filterMode === 'Sell' ? filterMode : undefined,
      outcome: filterMode === 'win' || filterMode === 'loss' ? filterMode : undefined,
      search: debouncedSearch || undefined,
      sortBy: sortKey,
      sortDir,
    }),
    [bounds.from, bounds.to, symbolFilter, filterMode, debouncedSearch, sortKey, sortDir]
  );

  const loadFirstPage = useCallback(async () => {
    const thisReq = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    setSelectedIds(new Set());
    try {
      const res = await fetchTradesPage({ ...queryParams, limit: PAGE_SIZE, offset: 0 });
      if (reqIdRef.current !== thisReq) return;
      setTrades(res.trades);
      setSymbols(res.symbols);
      setTotalMatching(res.totalMatching);
      setTotalAll(res.totalAll);
      setFilteredNetPnl(res.filteredNetPnl);
      setFilteredWins(res.filteredWins);
      setFilteredLosses(res.filteredLosses);
      setHasMore(res.hasMore);
    } catch (err) {
      if (reqIdRef.current !== thisReq) return;
      setError(err instanceof Error ? err.message : 'Could not load trades from server.');
    } finally {
      if (reqIdRef.current === thisReq) setLoading(false);
    }
  }, [queryParams]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage, refreshKey]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchTradesPage({ ...queryParams, limit: PAGE_SIZE, offset: trades.length });
      setTrades((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...res.trades.filter((t) => !seen.has(t.id))];
      });
      setTotalMatching(res.totalMatching);
      setTotalAll(res.totalAll);
      setFilteredNetPnl(res.filteredNetPnl);
      setFilteredWins(res.filteredWins);
      setFilteredLosses(res.filteredLosses);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load more trades.');
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === trades.length && trades.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(trades.map((t) => t.id)));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setDeleting(true);
    try {
      await bulkDeleteTrades(Array.from(selectedIds));
      setSelectedIds(new Set());
      onDataChanged();
    } finally {
      setDeleting(false);
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="inline h-3 w-3 ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="inline h-3 w-3 ml-1" aria-hidden="true" />
    );
  };

  const exportUrl = getExportCsvUrl(queryParams);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] lg:text-[32px] font-semibold tracking-tight text-slate-950 dark:text-white">
            Trade Journal
          </h1>
          <p className="mt-1 text-xs lg:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            Showing {trades.length} of {totalMatching} ({bounds.label})
            {totalMatching > 0 && (
              <>
                {' '}· W/L{' '}
                <span className="font-mono font-semibold">
                  <span className="text-emerald-600 dark:text-emerald-400">{filteredWins}</span>
                  <span className="text-slate-400 dark:text-slate-500">/</span>
                  <span className="text-red-600 dark:text-red-400">{filteredLosses}</span>
                </span>
                {` (${((filteredWins / totalMatching) * 100).toFixed(0)}%)`}
              </>
            )}
            {' '}· Net{' '}
            <span
              className={
                filteredNetPnl > 0
                  ? 'font-mono font-semibold text-emerald-600 dark:text-emerald-400'
                  : filteredNetPnl < 0
                  ? 'font-mono font-semibold text-red-600 dark:text-red-400'
                  : 'font-mono text-slate-700 dark:text-slate-300'
              }
            >
              {formatMoney(filteredNetPnl, account.currency, true)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl}
            download="tradeledger-export.csv"
            className="inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 lg:px-4 text-xs lg:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-200 dark:hover:bg-[#161D2B]"
          >
            <Download className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={onOpenNewTrade}
            className="inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 lg:px-4 text-xs lg:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-200 dark:hover:bg-[#161D2B]"
          >
            <Plus className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
            Log Trade
          </button>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 lg:px-4 text-xs lg:text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanLine className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
            Scan OCR
          </button>
        </div>
      </div>

      {/* Date Range Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangeControl value={range} onChange={onRangeChange} />
        {totalAll > totalMatching && (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalAll - totalMatching} older/other trades stored on server
          </span>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, ticket, reason, note..."
              className="h-9 lg:h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs lg:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="Filter by symbol"
            value={symbolFilter}
            onChange={(e) => setSymbolFilter(e.target.value)}
            className="h-9 lg:h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs lg:text-sm font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-200"
          >
            <option value="ALL">All symbols</option>
            {symbols.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex items-center overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5 self-start dark:border-[#1E2532] dark:bg-[#111620]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'Buy', label: 'Buy' },
              { id: 'Sell', label: 'Sell' },
              { id: 'win', label: 'Wins' },
              { id: 'loss', label: 'Losses' },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`h-8 lg:h-9 rounded-md px-3 lg:px-3.5 text-xs lg:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === f.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => void loadFirstPage()} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Bulk selection bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs dark:border-[#2A3346] dark:bg-[#161C28]">
          <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
            {selectedIds.size} selected
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-500 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:text-slate-200"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void handleBulkDelete()}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* Table (Desktop) + Touch List (Mobile) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1E2532] dark:bg-[#111620]">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-slate-100 dark:bg-[#161C28]" />
            ))}
          </div>
        ) : trades.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {totalAll === 0 ? 'No trades saved yet' : `No trades match ${bounds.label}`}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {totalAll === 0
                ? 'Scan a screenshot or log your first trade manually.'
                : 'Try expanding the date range (3M, 6M, 1Y, All) or clearing search filters.'}
            </p>
            {totalAll > 0 && range.preset !== 'all' && (
              <button
                type="button"
                onClick={() => onRangeChange({ preset: 'all', customFrom: range.customFrom, customTo: range.customTo })}
                className="mt-4 h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                Load All History
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Data Grid */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs lg:text-[14px]">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-[#1E2532] dark:bg-[#0D1119] dark:text-slate-400">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all loaded trades"
                        checked={trades.length > 0 && selectedIds.size === trades.length}
                        onChange={toggleSelectAll}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-3 font-medium">
                      <button type="button" onClick={() => toggleSort('symbol')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">
                        Symbol
                        <SortIcon col="symbol" />
                      </button>
                    </th>
                    <th className="px-3 py-3 font-medium">Type</th>
                    <th className="px-3 py-3 text-right font-medium">
                      <button type="button" onClick={() => toggleSort('volume')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">
                        Lot
                        <SortIcon col="volume" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Open</th>
                    <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Close</th>
                    <th className="px-3 py-3 text-right font-medium whitespace-nowrap">T/P</th>
                    <th className="px-3 py-3 text-right font-medium whitespace-nowrap">S/L</th>
                    <th className="px-3 py-3 font-medium whitespace-nowrap">Position</th>
                    <th className="px-3 py-3 font-medium">
                      <button type="button" onClick={() => toggleSort('openTimestamp')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">
                        Close Time
                        <SortIcon col="openTimestamp" />
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Swap</th>
                    <th className="px-3 py-3 font-medium whitespace-nowrap">Reason</th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button type="button" onClick={() => toggleSort('pnl')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap">
                        P/L
                        <SortIcon col="pnl" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A202C]">
                  {trades.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => onEditTrade(t)}
                      className="transition-colors hover:bg-slate-50/90 cursor-pointer dark:hover:bg-[#161C28]"
                    >
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select trade ${t.positionId || t.symbol}`}
                          checked={selectedIds.has(t.id)}
                          onChange={() => toggleSelect(t.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap dark:text-slate-100">
                        {t.symbol}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-medium whitespace-nowrap ${
                          t.type === 'Buy'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {t.type}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {t.volume}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatPrice(t.openPrice, t.symbol)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatPrice(t.closePrice, t.symbol)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatPrice(t.tp, t.symbol)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatPrice(t.sl, t.symbol)}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {t.positionId || '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {t.closeTime || t.openTime || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {t.swap}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {t.reason || '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          t.pnl > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : t.pnl < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {formatMoney(t.pnl, t.currency, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Touch List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1A202C]">
              {trades.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onEditTrade(t)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors active:bg-slate-100 cursor-pointer dark:active:bg-[#161C28]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{t.symbol}</span>
                      <span
                        className={`text-xs font-medium ${
                          t.type === 'Buy'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {t.type}
                      </span>
                      <span className="text-slate-400 text-xs">·</span>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {t.volume} lot
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {formatPrice(t.openPrice, t.symbol)} → {formatPrice(t.closePrice, t.symbol)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {t.closeTime || t.openTime || 'Closed'}
                      {t.reason ? ` · ${t.reason}` : ''}
                      {t.positionId ? ` · #${t.positionId}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
                        t.pnl > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : t.pnl < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {formatMoney(t.pnl, t.currency, true)}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Lazy Load More Footer */}
            {hasMore && (
              <div className="flex flex-col items-center justify-center gap-2 border-t border-slate-100 px-4 py-4 dark:border-[#1E2532]">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Load More ({totalMatching - trades.length} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
