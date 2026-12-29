export type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | '3m' | '6m' | '1y' | 'all' | 'custom';

export interface DateRangeValue {
  preset: DatePreset;
  customFrom: string; // YYYY-MM-DD
  customTo: string;   // YYYY-MM-DD
}

export const DATE_PRESETS: Array<{ id: DatePreset; label: string; longLabel: string }> = [
  { id: 'today', label: 'Today', longLabel: 'Today' },
  { id: 'yesterday', label: 'Yesterday', longLabel: 'Yesterday' },
  { id: '7d', label: '7D', longLabel: 'Last 7 days' },
  { id: '30d', label: '30D', longLabel: 'Last 30 days' },
  { id: 'all', label: 'All', longLabel: 'All time' },
  { id: 'custom', label: 'Custom', longLabel: 'Custom range' },
];

export function resolveDateRangeBounds(range: DateRangeValue): {
  from?: number;
  to?: number;
  label: string;
} {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

  switch (range.preset) {
    case 'today': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return { from: start, to: endOfToday, label: 'Today' };
    }
    case 'yesterday': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999).getTime();
      return { from: start, to: end, label: 'Yesterday' };
    }
    case '7d':
      return { from: now.getTime() - 7 * 24 * 60 * 60 * 1000, to: endOfToday, label: 'Last 7 days' };
    case '30d':
      return { from: now.getTime() - 30 * 24 * 60 * 60 * 1000, to: endOfToday, label: 'Last 30 days' };
    case '3m': {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 3);
      d.setHours(0, 0, 0, 0);
      return { from: d.getTime(), to: endOfToday, label: 'Last 3 months' };
    }
    case '6m': {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 6);
      d.setHours(0, 0, 0, 0);
      return { from: d.getTime(), to: endOfToday, label: 'Last 6 months' };
    }
    case '1y': {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - 1);
      d.setHours(0, 0, 0, 0);
      return { from: d.getTime(), to: endOfToday, label: 'Last 1 year' };
    }
    case 'custom': {
      const from = range.customFrom ? new Date(`${range.customFrom}T00:00:00`).getTime() : undefined;
      const to = range.customTo ? new Date(`${range.customTo}T23:59:59.999`).getTime() : undefined;
      const validFrom = from && Number.isFinite(from) ? from : undefined;
      const validTo = to && Number.isFinite(to) ? to : undefined;
      if (range.customFrom && range.customTo) {
        return { from: validFrom, to: validTo, label: `${range.customFrom} → ${range.customTo}` };
      }
      if (range.customFrom) return { from: validFrom, to: undefined, label: `From ${range.customFrom}` };
      if (range.customTo) return { from: undefined, to: validTo, label: `Until ${range.customTo}` };
      return { label: 'Custom range' };
    }
    case 'all':
    default:
      return { label: 'All time' };
  }
}

export function todayInputValue(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function monthsAgoInputValue(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
