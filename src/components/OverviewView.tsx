import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, ArrowUpRight, Loader2, Moon, Plus, ScanLine, Sun } from 'lucide-react';
import { DateRangeControl } from './DateRangeControl.tsx';
import { resolveDateRangeBounds, type DateRangeValue } from '../lib/dateRange.ts';
import { formatMoney, formatNumber } from '../lib/tradeMath.ts';
import type { OverviewPayload } from '../lib/api.ts';
import type { AccountSettings, Trade } from '../types/trade.ts';

interface OverviewViewProps {
  overview: OverviewPayload | null;
  account: AccountSettings;
  range: DateRangeValue;
  onRangeChange: (next: DateRangeValue) => void;
  loading: boolean;
  fetching: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenScanner: () => void;
  onRunSampleScan: () => void;
  onOpenNewTrade: () => void;
  onEditTrade: (trade: Trade) => void;
  onOpenJournal: () => void;
}

export function OverviewView({
  overview,
  account,
  range,
  onRangeChange,
  loading,
  fetching,
  isDark,
  onToggleTheme,
  onOpenScanner,
  onRunSampleScan,
  onOpenNewTrade,
  onEditTrade,
  onOpenJournal,
}: OverviewViewProps) {
  const analytics = overview?.analytics;
  const recentTrades = overview?.recentTrades ?? [];
  const totalAllTrades = overview?.totalAllTrades ?? 0;
  const rangeTradeCount = overview?.rangeTradeCount ?? 0;
  const displayBalance = overview?.trackedBalance ?? (account.balance > 0 ? account.balance : account.startingBalance);
  const rangeMeta = resolveDateRangeBounds(range);

  const axisColor = isDark ? '#64748B' : '#94A3B8';
  const gridColor = isDark ? '#1E2532' : '#E5E7EB';
  const tooltipBg = isDark ? '#141923' : '#FFFFFF';
  const tooltipBorder = isDark ? '#252E3F' : '#E2E8F0';
  const tooltipText = isDark ? '#E6EAF2' : '#0F172A';

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-[#141923]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-[#1E2532] dark:bg-[#1E2532]">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white dark:bg-[#111620] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-80 animate-pulse rounded-xl bg-slate-200/70 dark:bg-[#141923]" />
          <div className="h-80 animate-pulse rounded-xl bg-slate-200/70 dark:bg-[#141923]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Workspace Header Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] lg:text-[32px] font-semibold tracking-tight text-slate-950 dark:text-white">
              Trading Overview
            </h1>
            {fetching && (
              <Loader2 className="h-4 w-4 animate-spin text-blue-500 shrink-0" aria-label="Loading date range" />
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">{account.accountId || 'Account'}</span>
            <span aria-hidden="true">·</span>
            <span>{account.accountType} ({account.currency})</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              Balance {formatMoney(displayBalance, account.currency)}
            </span>
            {totalAllTrades > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {rangeMeta.label} ({rangeTradeCount}/{totalAllTrades})
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl value={range} onChange={onRangeChange} />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-9 w-9 lg:h-10 lg:w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:text-slate-950 cursor-pointer shrink-0 dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-300 dark:hover:text-white"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenNewTrade}
            className="inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 lg:px-4 text-xs lg:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-[#1E2532] dark:bg-[#111620] dark:text-slate-200 dark:hover:bg-[#161D2B]"
          >
            <Plus className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
            Log Trade
          </button>
        </div>
      </div>

      {/* Empty states: (1) Account has zero trades total vs (2) Selected range is empty while older trades exist */}
      {totalAllTrades === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 sm:py-20 text-center dark:border-[#1E2532] dark:bg-[#111620]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-[#232B3A] dark:bg-[#161C28] dark:text-blue-400">
            <ScanLine className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg lg:text-xl font-semibold text-slate-950 dark:text-white text-balance">
            Your trade ledger is ready
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm lg:text-[15px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Paste or upload an Exness, MT4, or MT5 screenshot to select exact lines or import the full table automatically.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex h-10 lg:h-11 items-center gap-2 rounded-lg bg-blue-600 px-5 lg:px-6 text-xs lg:text-sm font-semibold text-white transition-colors hover:bg-blue-500 cursor-pointer"
            >
              <ScanLine className="h-4 w-4" aria-hidden="true" />
              Scan Screenshot
            </button>
            <button
              type="button"
              onClick={onRunSampleScan}
              className="inline-flex h-10 lg:h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 lg:px-6 text-xs lg:text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]"
            >
              Try Your Exness Screenshot
              <ArrowUpRight className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : rangeTradeCount === 0 || !analytics ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-[#1E2532] dark:bg-[#111620]">
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            No trades found for {rangeMeta.label}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {totalAllTrades} historical trade{totalAllTrades === 1 ? ' is' : 's are'} stored safely on the backend and loaded on demand when selected.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {(['3m', '6m', '1y', 'all'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onRangeChange({ preset: p, customFrom: range.customFrom, customTo: range.customTo })}
                className={`h-9 rounded-lg px-4 text-xs font-semibold transition-colors cursor-pointer ${
                  p === 'all'
                    ? 'bg-blue-600 text-white hover:bg-blue-500'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]'
                }`}
              >
                Load {p === '3m' ? '3 Months' : p === '6m' ? '6 Months' : p === '1y' ? '1 Year' : 'All History'}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={`space-y-6 transition-opacity duration-150 ${fetching ? 'opacity-65' : 'opacity-100'}`}>
          {/* 4-Column Full-Width KPI Strip */}
          <section
            aria-label="Key performance metrics"
            className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-[#1E2532] dark:bg-[#1E2532]"
          >
            <div className="bg-white p-5 sm:p-6 dark:bg-[#111620]">
              <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">Net P/L</p>
              <p
                className={`mt-2 font-mono text-xl sm:text-2xl lg:text-[30px] font-semibold tabular-nums tracking-tight ${
                  analytics.netPnl > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : analytics.netPnl < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatMoney(analytics.netPnl, account.currency, true)}
              </p>
              <p className="mt-1.5 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                Expectancy {formatMoney(analytics.expectancy, account.currency, true)}
              </p>
            </div>

            <div className="bg-white p-5 sm:p-6 dark:bg-[#111620]">
              <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">Win Rate · W/L</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <p className="font-mono text-xl sm:text-2xl lg:text-[30px] font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
                  {analytics.winRate.toFixed(1)}%
                </p>
                <span className="font-mono text-base sm:text-lg lg:text-xl font-semibold tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400">{analytics.wins}</span>
                  <span className="text-slate-400 dark:text-slate-500">/</span>
                  <span className="text-red-600 dark:text-red-400">{analytics.losses}</span>
                </span>
              </div>
              <p className="mt-1.5 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.wins} win · {analytics.losses} loss
                {analytics.breakeven > 0 ? ` · ${analytics.breakeven} BE` : ''}
              </p>
            </div>

            <div className="bg-white p-5 sm:p-6 dark:bg-[#111620]">
              <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">Profit Factor</p>
              <p className="mt-2 font-mono text-xl sm:text-2xl lg:text-[30px] font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
                {analytics.profitFactor === null ? '∞' : analytics.profitFactor.toFixed(2)}
              </p>
              <p className="mt-1.5 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                Avg +{formatNumber(analytics.avgWin)} / -{formatNumber(analytics.avgLoss)}
              </p>
            </div>

            <div className="bg-white p-5 sm:p-6 dark:bg-[#111620]">
              <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">Trades &amp; Drawdown</p>
              <p className="mt-2 font-mono text-xl sm:text-2xl lg:text-[30px] font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
                {analytics.totalTrades}
              </p>
              <p className="mt-1.5 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                {formatNumber(analytics.totalVolume)} lots · DD {formatNumber(analytics.maxDrawdownPercent, 1)}%
              </p>
            </div>
          </section>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {/* Equity Curve */}
            <div className="lg:col-span-2 flex flex-col rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-[#1E2532] dark:bg-[#111620]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
                    Equity Curve
                  </h2>
                  <p className="mt-0.5 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
                    {rangeMeta.label} · {analytics.totalTrades} closed position{analytics.totalTrades === 1 ? '' : 's'}
                  </p>
                </div>
                <span className="font-mono text-xs lg:text-[13px] tabular-nums text-slate-500 dark:text-slate-400">
                  Best +{formatNumber(analytics.largestWin)} · Worst {formatNumber(analytics.largestLoss)}
                </span>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.equityCurve} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={analytics.netPnl >= 0 ? '#10B981' : '#3B82F6'}
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor={analytics.netPnl >= 0 ? '#10B981' : '#3B82F6'}
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: axisColor, fontSize: 12, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fill: axisColor, fontSize: 12, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      domain={['auto', 'auto']}
                      tickFormatter={(v) => formatNumber(Number(v), 0)}
                    />
                    <Tooltip
                      cursor={{ stroke: isDark ? '#334155' : '#CBD5E1', strokeWidth: 1, strokeDasharray: '3 3' }}
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '13px',
                        color: tooltipText,
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
                      }}
                      labelStyle={{
                        color: isDark ? '#94A3B8' : '#64748B',
                        fontWeight: 500,
                        marginBottom: '2px',
                      }}
                      itemStyle={{
                        color: tooltipText,
                        fontFamily: 'JetBrains Mono',
                        fontWeight: 600,
                      }}
                      formatter={(value) => [formatMoney(Number(value), account.currency), 'Balance']}
                      labelFormatter={(_label, payload) => {
                        const pt = payload?.[0]?.payload as { symbol?: string; positionId?: string; date?: string } | undefined;
                        if (!pt) return '';
                        return `${pt.symbol || ''} ${pt.positionId ? `#${pt.positionId}` : ''} · ${pt.date || ''}`;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="balance"
                      stroke={analytics.netPnl >= 0 ? '#10B981' : '#3B82F6'}
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#equityGrad)"
                      activeDot={{ r: 4, strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Daily P/L Breakdown */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-[#1E2532] dark:bg-[#111620]">
              <div className="mb-5">
                <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Daily P/L
                </h2>
                <p className="mt-0.5 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
                  Session profit or loss for {rangeMeta.label.toLowerCase()}
                </p>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.dailyBreakdown} margin={{ top: 6, right: 4, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: axisColor, fontSize: 12, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fill: axisColor, fontSize: 12, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      domain={[
                        (dataMin: number) => Math.min(0, Math.floor(dataMin * 1.15)),
                        (dataMax: number) => Math.max(0, Math.ceil(dataMax * 1.15)),
                      ]}
                      tickFormatter={(v) => formatNumber(Number(v), 0)}
                    />
                    <ReferenceLine y={0} stroke={isDark ? '#334155' : '#CBD5E1'} strokeWidth={1} />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.05)' }}
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        border: `1px solid ${tooltipBorder}`,
                        borderRadius: '8px',
                        fontSize: '13px',
                        color: tooltipText,
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
                      }}
                      labelStyle={{
                        color: isDark ? '#94A3B8' : '#64748B',
                        fontWeight: 500,
                        marginBottom: '2px',
                      }}
                      itemStyle={{
                        color: tooltipText,
                        fontFamily: 'JetBrains Mono',
                        fontWeight: 600,
                      }}
                      formatter={(value) => [formatMoney(Number(value), account.currency, true), 'Net P/L']}
                    />
                    <Bar dataKey="pnl" radius={[4, 4, 0, 0]} maxBarSize={42}>
                      {analytics.dailyBreakdown.map((entry, idx) => (
                        <Cell
                          key={`cell-${idx}`}
                          fill={entry.pnl >= 0 ? '#10B981' : '#EF4444'}
                          fillOpacity={0.9}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs lg:text-[13px] text-slate-500 dark:border-[#1E2532] dark:text-slate-400 tabular-nums">
                <span>Buy {analytics.buyCount} ({analytics.buyWinRate}% W)</span>
                <span>Sell {analytics.sellCount} ({analytics.sellWinRate}% W)</span>
              </div>
            </div>
          </div>

          {/* Bottom Split: Symbol Breakdown + Recent Trades */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1E2532] dark:bg-[#111620]">
              <div className="border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-[#1E2532]">
                <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Performance by Symbol
                </h2>
              </div>
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left text-xs lg:text-sm">
                  <thead className="border-b border-slate-100 text-slate-500 dark:border-[#1E2532] dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Symbol</th>
                      <th className="px-3 py-3 text-right font-medium">Trades</th>
                      <th className="px-3 py-3 text-right font-medium">W/L</th>
                      <th className="px-3 py-3 text-right font-medium">Win %</th>
                      <th className="px-3 py-3 text-right font-medium">Lots</th>
                      <th className="px-5 py-3 text-right font-medium">Net P/L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A202C]">
                    {analytics.symbolBreakdown.map((sym) => (
                      <tr key={sym.symbol} className="hover:bg-slate-50/70 dark:hover:bg-[#161C28]">
                        <td className="px-5 py-3 lg:py-3.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {sym.symbol}
                        </td>
                        <td className="px-3 py-3 lg:py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {sym.trades}
                        </td>
                        <td className="px-3 py-3 lg:py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">{sym.wins}</span>
                          <span className="text-slate-400 dark:text-slate-500">/</span>
                          <span className="text-red-600 dark:text-red-400 font-medium">{sym.losses}</span>
                        </td>
                        <td className="px-3 py-3 lg:py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {sym.winRate.toFixed(0)}%
                        </td>
                        <td className="px-3 py-3 lg:py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatNumber(sym.volume)}
                        </td>
                        <td
                          className={`px-5 py-3 lg:py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            sym.netPnl > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : sym.netPnl < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {formatMoney(sym.netPnl, account.currency, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1E2532] dark:bg-[#111620]">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-[#1E2532]">
                <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent Closed Positions
                </h2>
                <button
                  type="button"
                  onClick={onOpenJournal}
                  className="inline-flex items-center gap-1 text-xs lg:text-sm font-medium text-blue-600 hover:underline cursor-pointer dark:text-blue-400"
                >
                  Open Journal
                  <ArrowRight className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 flex-1 dark:divide-[#1A202C]">
                {recentTrades.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onEditTrade(t)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 lg:py-3.5 text-left transition-colors hover:bg-slate-50/70 cursor-pointer dark:hover:bg-[#161C28]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs lg:text-sm">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{t.symbol}</span>
                        <span
                          className={
                            t.type === 'Buy'
                              ? 'text-blue-600 dark:text-blue-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {t.type}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {t.volume} lot
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] lg:text-xs text-slate-500 dark:text-slate-400">
                        {t.closeTime || t.openTime || 'Closed'}
                        {t.reason ? ` · ${t.reason}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs lg:text-sm font-semibold tabular-nums whitespace-nowrap ${
                        t.pnl > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : t.pnl < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {formatMoney(t.pnl, t.currency, true)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
