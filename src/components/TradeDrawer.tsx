import { useEffect, useState } from 'react';
import { Calculator, Loader2, Trash2, X } from 'lucide-react';
import { createTrade, deleteTrade, updateTrade } from '../lib/api.ts';
import { calculatePnl, INSTRUMENTS, normalizeSymbol } from '../lib/tradeMath.ts';
import type { AccountCurrency, AccountSettings, Trade, TradeSide } from '../types/trade.ts';

interface TradeDrawerProps {
  open: boolean;
  trade: Trade | null;
  prefill?: Partial<Trade> | null;
  account: AccountSettings;
  onClose: () => void;
  onSaved: () => void;
}

export function TradeDrawer({ open, trade, prefill, account, onClose, onSaved }: TradeDrawerProps) {
  const isEditing = Boolean(trade);

  const [symbol, setSymbol] = useState('EUR/USD');
  const [type, setType] = useState<TradeSide>('Buy');
  const [volume, setVolume] = useState('0.10');
  const [openPrice, setOpenPrice] = useState('');
  const [closePrice, setClosePrice] = useState('');
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [positionId, setPositionId] = useState('');
  const [openTime, setOpenTime] = useState('');
  const [closeTime, setCloseTime] = useState('');
  const [swap, setSwap] = useState('0');
  const [reason, setReason] = useState('');
  const [pnl, setPnl] = useState('');
  const [currency, setCurrency] = useState<AccountCurrency>(account.currency);
  const [strategy, setStrategy] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (trade) {
      setSymbol(trade.symbol);
      setType(trade.type);
      setVolume(String(trade.volume));
      setOpenPrice(String(trade.openPrice));
      setClosePrice(String(trade.closePrice));
      setTp(trade.tp !== null ? String(trade.tp) : '');
      setSl(trade.sl !== null ? String(trade.sl) : '');
      setPositionId(trade.positionId);
      setOpenTime(trade.openTime);
      setCloseTime(trade.closeTime);
      setSwap(String(trade.swap));
      setReason(trade.reason);
      setPnl(String(trade.pnl));
      setCurrency(trade.currency);
      setStrategy(trade.strategy);
      setNotes(trade.notes);
    } else {
      setSymbol(prefill?.symbol || 'XAU/USD');
      setType(prefill?.type || 'Buy');
      setVolume(prefill?.volume ? String(prefill.volume) : '0.10');
      setOpenPrice(prefill?.openPrice ? String(prefill.openPrice) : '');
      setClosePrice(prefill?.closePrice ? String(prefill.closePrice) : '');
      setTp(prefill?.tp ? String(prefill.tp) : '');
      setSl(prefill?.sl ? String(prefill.sl) : '');
      setPositionId('');
      setOpenTime('');
      setCloseTime('');
      setSwap(prefill?.swap !== undefined ? String(prefill.swap) : '0');
      setReason('');
      setPnl(prefill?.pnl !== undefined ? String(prefill.pnl) : '');
      setCurrency(prefill?.currency || account.currency);
      setStrategy('');
      setNotes(prefill?.notes || '');
    }
  }, [open, trade, prefill, account.currency]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleAutoCalcPnl = () => {
    const res = calculatePnl({
      symbol,
      side: type,
      volume: Number(volume),
      openPrice: Number(openPrice),
      closePrice: Number(closePrice),
      swap: Number(swap) || 0,
      accountType: account.accountType,
      currency,
    });
    if (res.pips !== 0 || res.pnl !== 0) {
      setPnl(String(res.pnl));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedVolume = Number(volume);
    const parsedOpen = Number(openPrice);
    const parsedClose = Number(closePrice);
    const parsedPnl = Number(pnl);

    if (!symbol.trim()) {
      setError('Symbol is required.');
      return;
    }
    if (!Number.isFinite(parsedVolume) || parsedVolume <= 0) {
      setError('Lot size must be greater than 0.');
      return;
    }
    if (!Number.isFinite(parsedOpen) || !Number.isFinite(parsedClose)) {
      setError('Enter valid open and close prices.');
      return;
    }
    if (!Number.isFinite(parsedPnl)) {
      setError('Enter a valid P/L value or click Auto-calculate.');
      return;
    }

    const payload = {
      symbol: normalizeSymbol(symbol),
      type,
      volume: parsedVolume,
      openPrice: parsedOpen,
      closePrice: parsedClose,
      tp: tp.trim() ? Number(tp) : null,
      sl: sl.trim() ? Number(sl) : null,
      positionId: positionId.trim(),
      openTime: openTime.trim(),
      closeTime: closeTime.trim(),
      swap: Number(swap) || 0,
      reason: reason.trim(),
      pnl: parsedPnl,
      currency,
      strategy: strategy.trim(),
      notes: notes.trim(),
    };

    setSaving(true);
    try {
      if (trade) {
        await updateTrade(trade.id, payload);
      } else {
        await createTrade(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trade.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!trade) return;
    setSaving(true);
    setError(null);
    try {
      await deleteTrade(trade.id);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete trade.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const inputClass =
    'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100 dark:placeholder:text-slate-500';
  const labelClass = 'block text-xs font-medium text-slate-600 mb-1.5 dark:text-slate-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] sm:max-h-full w-full sm:max-w-md flex-col overflow-hidden rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-slate-200 bg-white dark:border-[#1E2532] dark:bg-[#111620]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1E2532]">
          <div>
            <h2 id="trade-drawer-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {isEditing ? 'Edit Trade' : 'Log Trade'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEditing ? `Ticket ${trade?.positionId || 'Manual'} · ${trade?.source === 'ocr' ? 'Scanned via OCR' : 'Manual entry'}` : 'Record a closed position manually.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {/* Symbol & Direction */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-symbol" className={labelClass}>Symbol</label>
              <input
                id="t-symbol"
                list="symbol-suggestions"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                placeholder="XAU/USD"
                className={`${inputClass} font-mono uppercase`}
              />
              <datalist id="symbol-suggestions">
                {INSTRUMENTS.map((i) => (
                  <option key={i.symbol} value={i.symbol} />
                ))}
              </datalist>
            </div>
            <div>
              <span className={labelClass}>Direction</span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#0D1119]">
                {(['Buy', 'Sell'] as TradeSide[]).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setType(side)}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      type === side
                        ? side === 'Buy'
                          ? 'bg-blue-600 text-white'
                          : 'bg-amber-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lot & Currency */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-vol" className={labelClass}>Volume (lot)</label>
              <input
                id="t-vol"
                type="number"
                step="any"
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="t-curr" className={labelClass}>Currency</label>
              <select
                id="t-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AccountCurrency)}
                className={inputClass}
              >
                <option value="USC">USC (Cent)</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>

          {/* Open / Close Prices */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-open" className={labelClass}>Open Price</label>
              <input
                id="t-open"
                type="number"
                step="any"
                value={openPrice}
                onChange={(e) => setOpenPrice(e.target.value)}
                placeholder="1.06500"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="t-close" className={labelClass}>Close Price</label>
              <input
                id="t-close"
                type="number"
                step="any"
                value={closePrice}
                onChange={(e) => setClosePrice(e.target.value)}
                placeholder="1.06720"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* T/P & S/L */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-tp" className={labelClass}>Take Profit (optional)</label>
              <input
                id="t-tp"
                type="number"
                step="any"
                value={tp}
                onChange={(e) => setTp(e.target.value)}
                placeholder="—"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="t-sl" className={labelClass}>Stop Loss (optional)</label>
              <input
                id="t-sl"
                type="number"
                step="any"
                value={sl}
                onChange={(e) => setSl(e.target.value)}
                placeholder="—"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* P/L & Swap */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="t-pnl" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Profit / Loss ({currency})
                </label>
                <button
                  type="button"
                  onClick={handleAutoCalcPnl}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer dark:text-blue-400"
                >
                  <Calculator className="h-3 w-3" aria-hidden="true" />
                  Auto-calc
                </button>
              </div>
              <input
                id="t-pnl"
                type="number"
                step="any"
                value={pnl}
                onChange={(e) => setPnl(e.target.value)}
                placeholder="-24.50 or +90.50"
                className={`${inputClass} font-mono tabular-nums font-semibold`}
              />
            </div>
            <div>
              <label htmlFor="t-swap" className={labelClass}>Swap</label>
              <input
                id="t-swap"
                type="number"
                step="any"
                value={swap}
                onChange={(e) => setSwap(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* Position ID & Reason */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-pos" className={labelClass}>Position / Ticket ID</label>
              <input
                id="t-pos"
                value={positionId}
                onChange={(e) => setPositionId(e.target.value)}
                placeholder="3992702"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="t-reason" className={labelClass}>Close Reason</label>
              <input
                id="t-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Stop Loss / Take Profit"
                className={inputClass}
              />
            </div>
          </div>

          {/* Open / Close Times */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="t-otime" className={labelClass}>Open Time</label>
              <input
                id="t-otime"
                value={openTime}
                onChange={(e) => setOpenTime(e.target.value)}
                placeholder="Dec 29, 10:07:19 PM"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="t-ctime" className={labelClass}>Close Time</label>
              <input
                id="t-ctime"
                value={closeTime}
                onChange={(e) => setCloseTime(e.target.value)}
                placeholder="Dec 29, 10:09:31 PM"
                className={inputClass}
              />
            </div>
          </div>

          {/* Strategy & Notes */}
          <div>
            <label htmlFor="t-strat" className={labelClass}>Setup / Strategy</label>
            <input
              id="t-strat"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value)}
              placeholder="e.g. London Breakout, Liquidity Sweep"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="t-notes" className={labelClass}>Journal Notes</label>
            <textarea
              id="t-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Execution notes, emotions, or lessons learned..."
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}

          {/* Footer actions inside form */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#1E2532]">
            {isEditing ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={saving}
                    className="h-9 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-9 rounded-lg px-2 text-xs text-slate-500 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer dark:border-[#2A3346] dark:text-slate-200 dark:hover:bg-[#1A2232]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isEditing ? 'Save Changes' : 'Save Trade'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
