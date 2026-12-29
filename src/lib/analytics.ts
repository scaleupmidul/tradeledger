import type {
  AnalyticsSummary,
  DailyPerformance,
  EquityPoint,
  SymbolPerformance,
  Trade,
} from '../types/trade.ts';

function formatShortDate(timestamp: number, fallbackText: string): string {
  if (timestamp && Number.isFinite(timestamp) && timestamp > 0) {
    const d = new Date(timestamp);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  }
  if (fallbackText) {
    const firstPart = fallbackText.split(',')[0]?.trim();
    if (firstPart) return firstPart;
  }
  return 'Unknown';
}

export function computeAnalytics(trades: Trade[], startingBalance = 0): AnalyticsSummary {
  if (trades.length === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakeven: 0,
      winRate: 0,
      netPnl: 0,
      grossProfit: 0,
      grossLoss: 0,
      profitFactor: null,
      avgWin: 0,
      avgLoss: 0,
      expectancy: 0,
      largestWin: 0,
      largestLoss: 0,
      totalVolume: 0,
      totalSwap: 0,
      maxDrawdown: 0,
      maxDrawdownPercent: 0,
      buyCount: 0,
      sellCount: 0,
      buyWinRate: 0,
      sellWinRate: 0,
      symbolBreakdown: [],
      equityCurve: [],
      dailyBreakdown: [],
    };
  }

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let largestWin = 0;
  let largestLoss = 0;
  let totalVolume = 0;
  let totalSwap = 0;
  let buyCount = 0;
  let buyWins = 0;
  let sellCount = 0;
  let sellWins = 0;

  const symbolMap = new Map<
    string,
    { symbol: string; trades: number; wins: number; losses: number; netPnl: number; volume: number }
  >();
  const dailyMap = new Map<string, { date: string; pnl: number; trades: number; wins: number; losses: number; sortKey: number }>();

  for (const t of trades) {
    const pnl = Number(t.pnl) || 0;
    totalVolume += Number(t.volume) || 0;
    totalSwap += Number(t.swap) || 0;

    if (t.type === 'Buy') {
      buyCount += 1;
      if (pnl > 0) buyWins += 1;
    } else {
      sellCount += 1;
      if (pnl > 0) sellWins += 1;
    }

    if (pnl > 0) {
      wins += 1;
      grossProfit += pnl;
      if (pnl > largestWin) largestWin = pnl;
    } else if (pnl < 0) {
      losses += 1;
      grossLoss += Math.abs(pnl);
      if (pnl < largestLoss) largestLoss = pnl;
    } else {
      breakeven += 1;
    }

    const symKey = t.symbol.toUpperCase();
    const symEntry = symbolMap.get(symKey) ?? {
      symbol: symKey,
      trades: 0,
      wins: 0,
      losses: 0,
      netPnl: 0,
      volume: 0,
    };
    symEntry.trades += 1;
    if (pnl > 0) symEntry.wins += 1;
    else if (pnl < 0) symEntry.losses += 1;
    symEntry.netPnl += pnl;
    symEntry.volume += Number(t.volume) || 0;
    symbolMap.set(symKey, symEntry);

    const dayLabel = formatShortDate(t.openTimestamp, t.closeTime || t.openTime);
    const dayEntry = dailyMap.get(dayLabel) ?? {
      date: dayLabel,
      pnl: 0,
      trades: 0,
      wins: 0,
      losses: 0,
      sortKey: t.openTimestamp || 0,
    };
    dayEntry.pnl += pnl;
    dayEntry.trades += 1;
    if (pnl > 0) dayEntry.wins += 1;
    else if (pnl < 0) dayEntry.losses += 1;
    if ((t.openTimestamp || 0) > dayEntry.sortKey) dayEntry.sortKey = t.openTimestamp || 0;
    dailyMap.set(dayLabel, dayEntry);
  }

  const netPnl = grossProfit - grossLoss;
  const totalTrades = trades.length;
  const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const expectancy = totalTrades > 0 ? netPnl / totalTrades : 0;

  // Build chronological equity curve
  const chronological = [...trades].sort((a, b) => {
    if (a.openTimestamp !== b.openTimestamp) return a.openTimestamp - b.openTimestamp;
    return a.positionId.localeCompare(b.positionId);
  });

  const baseBalance = startingBalance > 0 ? startingBalance : 0;
  let running = baseBalance;
  let peak = baseBalance;
  let maxDrawdown = 0;
  let maxDrawdownPercent = 0;

  let equityCurve: EquityPoint[] = [
    {
      index: 0,
      label: 'Start',
      date: chronological[0] ? formatShortDate(chronological[0].openTimestamp, chronological[0].openTime) : 'Start',
      balance: Number(running.toFixed(2)),
      pnl: 0,
      symbol: 'Opening',
      positionId: '',
    },
  ];

  chronological.forEach((t, idx) => {
    running += Number(t.pnl) || 0;
    if (running > peak) peak = running;
    const dd = peak - running;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
      if (peak > 0) maxDrawdownPercent = (dd / peak) * 100;
    }
    equityCurve.push({
      index: idx + 1,
      label: `#${idx + 1}`,
      date: t.closeTime || t.openTime || formatShortDate(t.openTimestamp, t.openTime),
      balance: Number(running.toFixed(2)),
      pnl: Number((Number(t.pnl) || 0).toFixed(2)),
      symbol: t.symbol,
      positionId: t.positionId,
    });
  });

  // Downsample long curves (e.g. 6M/1Y) to keep chart rendering instant
  const MAX_CURVE_POINTS = 120;
  if (equityCurve.length > MAX_CURVE_POINTS) {
    const step = (equityCurve.length - 1) / (MAX_CURVE_POINTS - 1);
    const sampled: EquityPoint[] = [];
    for (let i = 0; i < MAX_CURVE_POINTS - 1; i++) {
      sampled.push(equityCurve[Math.round(i * step)]);
    }
    sampled.push(equityCurve[equityCurve.length - 1]);
    equityCurve = sampled;
  }

  const symbolBreakdown: SymbolPerformance[] = Array.from(symbolMap.values())
    .map((s) => ({
      symbol: s.symbol,
      trades: s.trades,
      wins: s.wins,
      losses: s.losses,
      winRate: s.trades > 0 ? Number(((s.wins / s.trades) * 100).toFixed(1)) : 0,
      netPnl: Number(s.netPnl.toFixed(2)),
      volume: Number(s.volume.toFixed(2)),
      avgPnl: s.trades > 0 ? Number((s.netPnl / s.trades).toFixed(2)) : 0,
    }))
    .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl));

  const dailyBreakdown: DailyPerformance[] = Array.from(dailyMap.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((d) => ({
      date: d.date,
      pnl: Number(d.pnl.toFixed(2)),
      trades: d.trades,
      wins: d.wins,
      losses: d.losses,
    }));

  return {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate: Number(winRate.toFixed(1)),
    netPnl: Number(netPnl.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    profitFactor: profitFactor !== null ? Number(profitFactor.toFixed(2)) : null,
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    expectancy: Number(expectancy.toFixed(2)),
    largestWin: Number(largestWin.toFixed(2)),
    largestLoss: Number(largestLoss.toFixed(2)),
    totalVolume: Number(totalVolume.toFixed(2)),
    totalSwap: Number(totalSwap.toFixed(2)),
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    maxDrawdownPercent: Number(maxDrawdownPercent.toFixed(1)),
    buyCount,
    sellCount,
    buyWinRate: buyCount > 0 ? Number(((buyWins / buyCount) * 100).toFixed(1)) : 0,
    sellWinRate: sellCount > 0 ? Number(((sellWins / sellCount) * 100).toFixed(1)) : 0,
    symbolBreakdown,
    equityCurve,
    dailyBreakdown,
  };
}
