import { useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  DATE_PRESETS,
  monthsAgoInputValue,
  todayInputValue,
  type DatePreset,
  type DateRangeValue,
} from '../lib/dateRange.ts';

interface DateRangeControlProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
}

export function DateRangeControl({ value, onChange }: DateRangeControlProps) {
  const [showCustom, setShowCustom] = useState(value.preset === 'custom');
  const [draftFrom, setDraftFrom] = useState(value.customFrom || monthsAgoInputValue(3));
  const [draftTo, setDraftTo] = useState(value.customTo || todayInputValue());

  const handleSelectPreset = (preset: DatePreset) => {
    if (preset === 'custom') {
      setShowCustom((s) => !s || value.preset !== 'custom');
      if (value.preset !== 'custom') {
        setDraftFrom(value.customFrom || monthsAgoInputValue(3));
        setDraftTo(value.customTo || todayInputValue());
      }
      return;
    }
    setShowCustom(false);
    onChange({
      preset,
      customFrom: value.customFrom,
      customTo: value.customTo,
    });
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftFrom && !draftTo) return;
    setShowCustom(false);
    onChange({
      preset: 'custom',
      customFrom: draftFrom,
      customTo: draftTo,
    });
  };

  return (
    <div className="relative max-w-full">
      <div className="inline-flex max-w-full items-center overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#1E2532] dark:bg-[#111620]">
        {DATE_PRESETS.map((opt) => {
          const isActive =
            opt.id === 'custom'
              ? value.preset === 'custom' || value.preset === '3m' || value.preset === '6m' || value.preset === '1y'
              : value.preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectPreset(opt.id)}
              className={`inline-flex h-8 lg:h-9 items-center gap-1 sm:gap-1.5 rounded-md px-2 sm:px-3 lg:px-3.5 text-[11px] sm:text-xs lg:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {opt.id === 'custom' && <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />}
              {opt.id === 'custom' && (value.preset === '3m' || value.preset === '6m' || value.preset === '1y')
                ? value.preset.toUpperCase()
                : opt.label}
            </button>
          );
        })}
      </div>

      {showCustom && (
        <form
          onSubmit={handleApplyCustom}
          className="absolute left-0 sm:left-auto sm:right-0 top-11 z-30 w-[min(calc(100vw-2rem),340px)] rounded-xl border border-slate-200 bg-white p-4 shadow-lg space-y-3 dark:border-[#252E3F] dark:bg-[#141923]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Custom Date Range
            </span>
            <button
              type="button"
              onClick={() => setShowCustom(false)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:text-slate-200"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="dr-from" className="block text-[11px] font-medium text-slate-500 mb-1 dark:text-slate-400">
                From
              </label>
              <input
                id="dr-from"
                type="date"
                value={draftFrom}
                onChange={(e) => setDraftFrom(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2A3346] dark:bg-[#0D1119] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dr-to" className="block text-[11px] font-medium text-slate-500 mb-1 dark:text-slate-400">
                To
              </label>
              <input
                id="dr-to"
                type="date"
                value={draftTo}
                onChange={(e) => setDraftTo(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2A3346] dark:bg-[#0D1119] dark:text-slate-100"
              />
            </div>
          </div>

          {/* Quick Jump Helpers */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '3 Months', months: 3 },
              { label: '6 Months', months: 6 },
              { label: '1 Year', months: 12 },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  setDraftFrom(monthsAgoInputValue(q.months));
                  setDraftTo(todayInputValue());
                }}
                className="h-7 rounded-md border border-slate-200 px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-[#2A3346] dark:text-slate-300 dark:hover:bg-[#1A2232]"
              >
                {q.label}
              </button>
            ))}
          </div>

          <button
            type="submit"
            className="h-9 w-full rounded-lg bg-blue-600 text-xs font-semibold text-white hover:bg-blue-500 transition-colors cursor-pointer"
          >
            Load Date Range
          </button>
        </form>
      )}
    </div>
  );
}
