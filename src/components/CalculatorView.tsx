import { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import {
  calculatePnl,
  calculatePositionSize,
  formatMoney,
  formatNumber,
  getContractSize,
  getInstrumentSpec,
  INSTRUMENTS,
} from '../lib/tradeMath.ts';
import type { AccountCurrency, AccountSettings, AccountType, Trade, TradeSide } from '../types/trade.ts';

type CalcMode = 'position' | 'pnl' | 'reference';

interface CalculatorViewProps {
  account: AccountSettings;
  trackedBalance: number;
  onLogFromCalculator: (prefill: Partial<Trade>) => void;
}

const DEFAULT_PRICES: Record<string, { entry: string; sl: string; tp: string }> = {
  'EUR/USD': { entry: '1.06600', sl: '1.06400', tp: '1.07000' },
  'GBP/USD': { entry: '1.25400', sl: '1.25150', tp: '1.25900' },
  'USD/JPY': { entry: '162.700', sl: '162.950', tp: '162.200' },
  'XAU/USD': { entry: '3580.000', sl: '3575.000', tp: '3592.000' },
  'XAG/USD': { entry: '41.250', sl: '41.050', tp: '41.650' },
  'BTC/USD': { entry: '95000.00', sl: '94200.00', tp: '96800.00' },
};

const REFERENCE_LOTS = [0.01, 0.05, 0.1, 0.5, 1.0];
const REFERENCE_SYMBOLS = ['EUR/USD', 'USD/JPY', 'XAU/USD', 'XAG/USD'];

export function CalculatorView({ account, trackedBalance, onLogFromCalculator }: CalculatorViewProps) {
  const [mode, setMode] = useState<CalcMode>('position');
  const [accountType, setAccountType] = useState<AccountType>(account.accountType);
  const [currency, setCurrency] = useState<AccountCurrency>(account.currency);
  const [balance, setBalance] = useState<string>(String(trackedBalance > 0 ? trackedBalance : account.startingBalance || 1000));
  const [riskPercent, setRiskPercent] = useState<string>(String(account.defaultRiskPercent || 1));
  const [leverage, setLeverage] = useState<string>(String(account.defaultLeverage || 2000));
  const [symbol, setSymbol] = useState<string>('XAU/USD');
  const [side, setSide] = useState<TradeSide>('Buy');
  const [entryPrice, setEntryPrice] = useState<string>('3580.000');
  const [stopLoss, setStopLoss] = useState<string>('3575.000');
  const [takeProfit, setTakeProfit] = useState<string>('3592.000');

  // P/L simulator inputs
  const [simLot, setSimLot] = useState<string>('0.10');
  const [simClose, setSimClose] = useState<string>('3585.500');
  const [simSwap, setSimSwap] = useState<string>('0');

  const handleSymbolChange = (nextSymbol: string) => {
    setSymbol(nextSymbol);
    const preset = DEFAULT_PRICES[nextSymbol];
    if (preset) {
      setEntryPrice(preset.entry);
      setStopLoss(preset.sl);
      setTakeProfit(preset.tp);
      setSimClose(preset.tp);
      setSide(Number(preset.sl) < Number(preset.entry) ? 'Buy' : 'Sell');
    }
  };

  const posResult = useMemo(() => {
    return calculatePositionSize({
      balance: Number(balance),
      riskPercent: Number(riskPercent),
      symbol,
      side,
      entryPrice: Number(entryPrice),
      stopLoss: Number(stopLoss),
      takeProfit: takeProfit.trim() ? Number(takeProfit) : null,
      leverage: Number(leverage) || 100,
      accountType,
      currency,
    });
  }, [balance, riskPercent, symbol, side, entryPrice, stopLoss, takeProfit, leverage, accountType, currency]);

  const pnlResult = useMemo(() => {
    return calculatePnl({
      symbol,
      side,
      volume: Number(simLot),
      openPrice: Number(entryPrice),
      closePrice: Number(simClose),
      swap: Number(simSwap) || 0,
      accountType,
      currency,
    });
  }, [symbol, side, simLot, entryPrice, simClose, simSwap, accountType, currency]);

  const inputClass =
    'h-10 lg:h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm lg:text-[15px] font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100 dark:placeholder:text-slate-500';
  const labelClass = 'block text-xs lg:text-sm font-medium text-slate-600 mb-1.5 dark:text-slate-400';

  const slInvalid =
    Number(entryPrice) > 0 &&
    Number(stopLoss) > 0 &&
    ((side === 'Buy' && Number(stopLoss) >= Number(entryPrice)) ||
      (side === 'Sell' && Number(stopLoss) <= Number(entryPrice)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] lg:text-[32px] font-semibold tracking-tight text-slate-950 dark:text-white">
            Trade Calculator
          </h1>
          <p className="mt-1 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
            Exact lot sizing, risk-to-reward, margin, and P/L math for Standard (USD) and Exness Standard Cent (USC).
          </p>
        </div>

        <div className="inline-flex items-center self-start rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#1E2532] dark:bg-[#111620]">
          {(
            [
              { id: 'position', label: 'Position Size' },
              { id: 'pnl', label: 'P/L Simulator' },
              { id: 'reference', label: 'Pip Table' },
            ] as Array<{ id: CalcMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`h-8 lg:h-9 rounded-md px-3 lg:px-4 text-xs lg:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === tab.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'reference' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1E2532] dark:bg-[#111620]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-[#1E2532]">
            <div>
              <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
                Value per Pip Reference ({accountType} · {currency})
              </h2>
              <p className="mt-0.5 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
                Approximate value of 1 pip move in {currency} across common lot sizes.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-[#252E3F]">
              {(['Cent', 'Standard'] as AccountType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setAccountType(t);
                    setCurrency(t === 'Cent' ? 'USC' : 'USD');
                  }}
                  className={`h-7 lg:h-8 rounded-md px-3 lg:px-3.5 text-xs lg:text-[13px] font-medium cursor-pointer ${
                    accountType === t
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t === 'Cent' ? 'Cent (USC)' : 'Standard (USD)'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs lg:text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-[#1E2532] dark:bg-[#0D1119] dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Instrument</th>
                  <th className="px-3 py-3 text-right font-medium">Pip Size</th>
                  <th className="px-3 py-3 text-right font-medium">Contract Units</th>
                  {REFERENCE_LOTS.map((lot) => (
                    <th key={lot} className="px-3 py-3 text-right font-mono font-medium">
                      {lot} lot
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A202C]">
                {REFERENCE_SYMBOLS.map((sym) => {
                  const spec = getInstrumentSpec(sym);
                  const contract = getContractSize(spec, accountType);
                  const refPrice = Number(DEFAULT_PRICES[sym]?.entry || 1);
                  return (
                    <tr key={sym} className="hover:bg-slate-50/70 dark:hover:bg-[#161C28]">
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {sym}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {spec.pipSize}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {contract.toLocaleString()}
                      </td>
                      {REFERENCE_LOTS.map((lot) => {
                        const res = calculatePnl({
                          symbol: sym,
                          side: 'Buy',
                          volume: lot,
                          openPrice: refPrice,
                          closePrice: refPrice + spec.pipSize,
                          accountType,
                          currency,
                        });
                        return (
                          <td
                            key={lot}
                            className="px-3 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap"
                          >
                            {res.pnl.toFixed(2)} {currency}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Inputs */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 dark:border-[#1E2532] dark:bg-[#111620]">
            {/* Account Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className={labelClass}>Account Type</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0D1119]">
                  {(['Cent', 'Standard'] as AccountType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setAccountType(t);
                        setCurrency(t === 'Cent' ? 'USC' : 'USD');
                      }}
                      className={`h-8 lg:h-9 rounded-md text-xs lg:text-[13px] font-semibold transition-colors cursor-pointer ${
                        accountType === t
                          ? 'bg-white text-slate-950 shadow-xs dark:bg-[#1F2737] dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {t === 'Cent' ? 'Cent (USC)' : 'Standard (USD)'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="c-bal" className="text-xs lg:text-sm font-medium text-slate-600 dark:text-slate-400">
                    Account Balance ({currency})
                  </label>
                  {trackedBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => setBalance(String(trackedBalance))}
                      className="inline-flex items-center gap-1 text-[11px] lg:text-xs font-medium text-blue-600 hover:underline cursor-pointer dark:text-blue-400"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Sync ({formatNumber(trackedBalance)})
                    </button>
                  )}
                </div>
                <input
                  id="c-bal"
                  type="number"
                  step="any"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Symbol & Direction */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="c-sym" className={labelClass}>Instrument</label>
                <select
                  id="c-sym"
                  value={symbol}
                  onChange={(e) => handleSymbolChange(e.target.value)}
                  className="h-10 lg:h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm lg:text-[15px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100"
                >
                  {INSTRUMENTS.map((i) => (
                    <option key={i.symbol} value={i.symbol}>
                      {i.symbol} — {i.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className={labelClass}>Order Side</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0D1119]">
                  {(['Buy', 'Sell'] as TradeSide[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSide(s)}
                      className={`h-8 lg:h-9 rounded-md text-xs lg:text-[13px] font-semibold transition-colors cursor-pointer ${
                        side === s
                          ? s === 'Buy'
                            ? 'bg-blue-600 text-white'
                            : 'bg-amber-600 text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {mode === 'position' ? (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="c-risk" className={labelClass}>Risk per Trade (%)</label>
                    <input
                      id="c-risk"
                      type="number"
                      step="0.1"
                      value={riskPercent}
                      onChange={(e) => setRiskPercent(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="c-lev" className={labelClass}>Leverage (1:X)</label>
                    <select
                      id="c-lev"
                      value={leverage}
                      onChange={(e) => setLeverage(e.target.value)}
                      className="h-10 lg:h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm lg:text-[15px] font-mono text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100"
                    >
                      <option value="100">1:100</option>
                      <option value="200">1:200</option>
                      <option value="500">1:500</option>
                      <option value="1000">1:1000</option>
                      <option value="2000">1:2000</option>
                    </select>
                  </div>
                </div>

                {/* Quick Risk Preset buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs lg:text-[13px] text-slate-500 dark:text-slate-400">Quick risk:</span>
                  {['0.5', '1', '2', '3', '5'].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setRiskPercent(pct)}
                      className={`h-7 lg:h-8 rounded-md px-2.5 lg:px-3 text-xs lg:text-[13px] font-mono font-medium transition-colors cursor-pointer ${
                        riskPercent === pct
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-[#252E3F] dark:text-slate-300 dark:hover:bg-[#161C28]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="c-entry" className={labelClass}>Entry Price</label>
                    <input
                      id="c-entry"
                      type="number"
                      step="any"
                      value={entryPrice}
                      onChange={(e) => setEntryPrice(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="c-sl" className={labelClass}>Stop Loss</label>
                    <input
                      id="c-sl"
                      type="number"
                      step="any"
                      value={stopLoss}
                      onChange={(e) => setStopLoss(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="c-tp" className={labelClass}>Take Profit</label>
                    <input
                      id="c-tp"
                      type="number"
                      step="any"
                      value={takeProfit}
                      onChange={(e) => setTakeProfit(e.target.value)}
                      placeholder="Optional"
                      className={inputClass}
                    />
                  </div>
                </div>

                {slInvalid && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                    For a {side} order, Stop Loss must be {side === 'Buy' ? 'below' : 'above'} the Entry Price.
                  </p>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="s-lot" className={labelClass}>Volume (lot)</label>
                  <input
                    id="s-lot"
                    type="number"
                    step="0.01"
                    value={simLot}
                    onChange={(e) => setSimLot(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="s-swap" className={labelClass}>Swap ({currency})</label>
                  <input
                    id="s-swap"
                    type="number"
                    step="any"
                    value={simSwap}
                    onChange={(e) => setSimSwap(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="s-open" className={labelClass}>Open Price</label>
                  <input
                    id="s-open"
                    type="number"
                    step="any"
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="s-close" className={labelClass}>Close Price</label>
                  <input
                    id="s-close"
                    type="number"
                    step="any"
                    value={simClose}
                    onChange={(e) => setSimClose(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Live Results Panel */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-[#1E2532] dark:bg-[#111620]">
            {mode === 'position' ? (
              <>
                <div>
                  <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">
                    Recommended Lot Size
                  </p>
                  <p className="mt-2 font-mono text-4xl lg:text-[42px] font-semibold tracking-tight tabular-nums text-slate-950 dark:text-white">
                    {posResult ? posResult.lotSize.toFixed(2) : '—'}
                    <span className="ml-2 text-base lg:text-lg font-normal text-slate-500 dark:text-slate-400">lots</span>
                  </p>

                  <div className="mt-6 divide-y divide-slate-100 border-t border-slate-100 text-xs lg:text-sm dark:divide-[#1A202C] dark:border-[#1E2532]">
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Risk Amount</span>
                      <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                        {posResult ? `-${formatMoney(posResult.riskAmount, currency)}` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Potential Profit (T/P)</span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {posResult?.rewardAmount !== null && posResult?.rewardAmount !== undefined
                          ? `+${formatMoney(posResult.rewardAmount, currency)}`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Risk : Reward</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {posResult?.riskRewardRatio ? `1 : ${posResult.riskRewardRatio.toFixed(2)}` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Stop Loss Distance</span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {posResult ? `${posResult.slPips} pips` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Pip Value (position)</span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {posResult ? `${posResult.pipValueForPosition.toFixed(2)} ${currency}` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Estimated Margin</span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {posResult
                          ? `${formatMoney(posResult.requiredMargin, currency)} (${posResult.marginPercent.toFixed(1)}%)`
                          : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!posResult}
                  onClick={() =>
                    onLogFromCalculator({
                      symbol,
                      type: side,
                      volume: posResult?.lotSize ?? 0.1,
                      openPrice: Number(entryPrice) || 0,
                      closePrice: Number(takeProfit) || Number(entryPrice) || 0,
                      tp: takeProfit.trim() ? Number(takeProfit) : null,
                      sl: stopLoss.trim() ? Number(stopLoss) : null,
                      pnl: posResult?.rewardAmount ?? 0,
                      currency,
                    })
                  }
                  className="mt-6 inline-flex h-10 lg:h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-xs lg:text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                >
                  Log Setup to Journal
                  <ArrowRight className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <div>
                  <p className="text-xs lg:text-sm font-medium text-slate-500 dark:text-slate-400">
                    Simulated Net P/L
                  </p>
                  <p
                    className={`mt-2 font-mono text-4xl lg:text-[42px] font-semibold tracking-tight tabular-nums ${
                      pnlResult.pnl > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : pnlResult.pnl < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-950 dark:text-white'
                    }`}
                  >
                    {formatMoney(pnlResult.pnl, currency, true)}
                  </p>

                  <div className="mt-6 divide-y divide-slate-100 border-t border-slate-100 text-xs lg:text-sm dark:divide-[#1A202C] dark:border-[#1E2532]">
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Price Move</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {pnlResult.pips > 0 ? `+${pnlResult.pips}` : pnlResult.pips} pips
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Pip Value (1.00 lot)</span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {pnlResult.pipValuePerLot.toFixed(2)} {currency}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <span className="text-slate-500 dark:text-slate-400">Balance After Trade</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney((Number(balance) || 0) + pnlResult.pnl, currency)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onLogFromCalculator({
                      symbol,
                      type: side,
                      volume: Number(simLot) || 0.1,
                      openPrice: Number(entryPrice) || 0,
                      closePrice: Number(simClose) || 0,
                      swap: Number(simSwap) || 0,
                      pnl: pnlResult.pnl,
                      currency,
                    })
                  }
                  className="mt-6 inline-flex h-10 lg:h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-xs lg:text-sm font-semibold text-white transition-colors hover:bg-blue-500 cursor-pointer"
                >
                  Save Trade to Journal
                  <ArrowRight className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
