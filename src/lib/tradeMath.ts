import type { AccountCurrency, AccountType, TradeSide } from '../types/trade.ts';

export interface InstrumentSpec {
  symbol: string;
  label: string;
  standardContract: number; // units per 1.00 standard lot
  pipSize: number;          // price movement equal to 1 pip
  decimals: number;
  quoteType: 'USD' | 'JPY' | 'OTHER';
  category: 'Forex' | 'Metals' | 'Crypto' | 'Indices';
}

export const INSTRUMENTS: InstrumentSpec[] = [
  { symbol: 'EUR/USD', label: 'Euro / US Dollar', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'USD', category: 'Forex' },
  { symbol: 'GBP/USD', label: 'British Pound / US Dollar', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'USD', category: 'Forex' },
  { symbol: 'AUD/USD', label: 'Australian Dollar / US Dollar', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'USD', category: 'Forex' },
  { symbol: 'NZD/USD', label: 'New Zealand Dollar / US Dollar', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'USD', category: 'Forex' },
  { symbol: 'USD/JPY', label: 'US Dollar / Japanese Yen', standardContract: 100000, pipSize: 0.01, decimals: 3, quoteType: 'JPY', category: 'Forex' },
  { symbol: 'EUR/JPY', label: 'Euro / Japanese Yen', standardContract: 100000, pipSize: 0.01, decimals: 3, quoteType: 'JPY', category: 'Forex' },
  { symbol: 'GBP/JPY', label: 'British Pound / Japanese Yen', standardContract: 100000, pipSize: 0.01, decimals: 3, quoteType: 'JPY', category: 'Forex' },
  { symbol: 'USD/CAD', label: 'US Dollar / Canadian Dollar', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'OTHER', category: 'Forex' },
  { symbol: 'USD/CHF', label: 'US Dollar / Swiss Franc', standardContract: 100000, pipSize: 0.0001, decimals: 5, quoteType: 'OTHER', category: 'Forex' },
  { symbol: 'XAU/USD', label: 'Gold / US Dollar', standardContract: 100, pipSize: 0.1, decimals: 3, quoteType: 'USD', category: 'Metals' },
  { symbol: 'XAG/USD', label: 'Silver / US Dollar', standardContract: 5000, pipSize: 0.01, decimals: 3, quoteType: 'USD', category: 'Metals' },
  { symbol: 'BTC/USD', label: 'Bitcoin / US Dollar', standardContract: 1, pipSize: 1, decimals: 2, quoteType: 'USD', category: 'Crypto' },
  { symbol: 'ETH/USD', label: 'Ethereum / US Dollar', standardContract: 1, pipSize: 0.1, decimals: 2, quoteType: 'USD', category: 'Crypto' },
  { symbol: 'US30', label: 'Dow Jones 30 Index', standardContract: 1, pipSize: 1, decimals: 1, quoteType: 'USD', category: 'Indices' },
  { symbol: 'NAS100', label: 'Nasdaq 100 Index', standardContract: 1, pipSize: 1, decimals: 1, quoteType: 'USD', category: 'Indices' },
];

export function normalizeSymbol(raw: string): string {
  const trimmed = raw.trim();
  // Strip common Exness trailing suffixes like 'c' (Cent) or 'm' (Standard) on 7-char symbols e.g. XAUUSDm, EURUSDc
  const withoutSuffix = /^[A-Z]{6}[cm]$/i.test(trimmed) ? trimmed.slice(0, 6) : trimmed;
  const clean = withoutSuffix.toUpperCase().replace(/[^A-Z0-9/]/g, '');
  if (clean.includes('/')) return clean;
  if (clean.length === 6 && !clean.startsWith('US') && !clean.startsWith('NA')) {
    return `${clean.slice(0, 3)}/${clean.slice(3)}`;
  }
  return clean || 'EUR/USD';
}

export function getInstrumentSpec(symbol: string): InstrumentSpec {
  const normalized = normalizeSymbol(symbol);
  const found = INSTRUMENTS.find((i) => i.symbol === normalized);
  if (found) return found;

  if (normalized.includes('JPY')) {
    return {
      symbol: normalized,
      label: normalized,
      standardContract: 100000,
      pipSize: 0.01,
      decimals: 3,
      quoteType: 'JPY',
      category: 'Forex',
    };
  }
  if (normalized.includes('XAU')) {
    return {
      symbol: normalized,
      label: normalized,
      standardContract: 100,
      pipSize: 0.1,
      decimals: 3,
      quoteType: 'USD',
      category: 'Metals',
    };
  }
  if (normalized.includes('XAG')) {
    return {
      symbol: normalized,
      label: normalized,
      standardContract: 5000,
      pipSize: 0.01,
      decimals: 3,
      quoteType: 'USD',
      category: 'Metals',
    };
  }
  return {
    symbol: normalized,
    label: normalized,
    standardContract: 100000,
    pipSize: 0.0001,
    decimals: 5,
    quoteType: 'USD',
    category: 'Forex',
  };
}

/**
 * Contract size adjusted for account type:
 * Standard Cent (USC) uses 1/100th of standard contract size,
 * and P/L is expressed in USC (1 USD = 100 USC), so 1 lot of EUR/USD
 * equals 1000 units and 1 pip equals 10 USC (same numeric move as $0.10).
 */
export function getContractSize(spec: InstrumentSpec, accountType: AccountType): number {
  return accountType === 'Cent' ? spec.standardContract / 100 : spec.standardContract;
}

export function calculatePnl(params: {
  symbol: string;
  side: TradeSide;
  volume: number;
  openPrice: number;
  closePrice: number;
  accountType: AccountType;
  currency: AccountCurrency;
  swap?: number;
}): { pnl: number; pips: number; pipValuePerLot: number } {
  const { symbol, side, volume, openPrice, closePrice, accountType, currency, swap = 0 } = params;
  const spec = getInstrumentSpec(symbol);
  if (!openPrice || !closePrice || !volume || openPrice <= 0 || closePrice <= 0 || volume <= 0) {
    return { pnl: 0, pips: 0, pipValuePerLot: 0 };
  }

  const direction = side === 'Buy' ? 1 : -1;
  const priceDiff = (closePrice - openPrice) * direction;
  const pips = priceDiff / spec.pipSize;

  const contractUnits = getContractSize(spec, accountType);
  const currencyMultiplier = currency === 'USC' ? 100 : 1;

  // Raw P/L in quote currency
  let rawPnlQuote = priceDiff * volume * contractUnits;
  let onePipQuotePerLot = spec.pipSize * contractUnits;

  // Convert quote currency to USD when quote != USD
  if (spec.quoteType === 'JPY' || spec.quoteType === 'OTHER') {
    const convRate = closePrice > 0 ? closePrice : openPrice;
    rawPnlQuote = rawPnlQuote / convRate;
    onePipQuotePerLot = onePipQuotePerLot / convRate;
  }

  const grossPnl = rawPnlQuote * currencyMultiplier;
  const pipValuePerLot = onePipQuotePerLot * currencyMultiplier;
  return {
    pnl: Number((grossPnl + swap).toFixed(2)),
    pips: Number(pips.toFixed(1)),
    pipValuePerLot: Number(pipValuePerLot.toFixed(4)),
  };
}

export interface PositionSizeResult {
  lotSize: number;
  riskAmount: number;
  rewardAmount: number | null;
  riskRewardRatio: number | null;
  slPips: number;
  tpPips: number | null;
  pipValuePerLot: number;
  pipValueForPosition: number;
  requiredMargin: number;
  marginPercent: number;
  contractUnitsTotal: number;
}

export function calculatePositionSize(params: {
  balance: number;
  riskPercent: number;
  symbol: string;
  side: TradeSide;
  entryPrice: number;
  stopLoss: number;
  takeProfit?: number | null;
  leverage: number;
  accountType: AccountType;
  currency: AccountCurrency;
}): PositionSizeResult | null {
  const { balance, riskPercent, symbol, side, entryPrice, stopLoss, takeProfit, leverage, accountType, currency } = params;
  const spec = getInstrumentSpec(symbol);

  if (balance <= 0 || riskPercent <= 0 || entryPrice <= 0 || stopLoss <= 0) {
    return null;
  }

  const slDistance = side === 'Buy' ? entryPrice - stopLoss : stopLoss - entryPrice;
  if (slDistance <= 0) {
    return null;
  }

  const slPips = slDistance / spec.pipSize;
  const riskAmount = balance * (riskPercent / 100);

  const contractUnits = getContractSize(spec, accountType);
  const currencyMultiplier = currency === 'USC' ? 100 : 1;

  // Value of 1 pip for 1.00 lot in account currency
  let pipValuePerLot = spec.pipSize * contractUnits;
  if (spec.quoteType === 'JPY' || spec.quoteType === 'OTHER') {
    pipValuePerLot = pipValuePerLot / entryPrice;
  }
  pipValuePerLot = pipValuePerLot * currencyMultiplier;

  const exactLots = pipValuePerLot > 0 && slPips > 0 ? riskAmount / (slPips * pipValuePerLot) : 0;
  const lotSize = Math.max(0.01, Math.floor(exactLots * 100) / 100);
  const pipValueForPosition = pipValuePerLot * lotSize;

  let tpPips: number | null = null;
  let rewardAmount: number | null = null;
  let riskRewardRatio: number | null = null;

  if (takeProfit && takeProfit > 0) {
    const tpDistance = side === 'Buy' ? takeProfit - entryPrice : entryPrice - takeProfit;
    if (tpDistance > 0) {
      tpPips = tpDistance / spec.pipSize;
      rewardAmount = tpPips * pipValueForPosition;
      riskRewardRatio = slPips > 0 ? tpPips / slPips : null;
    }
  }

  // Margin estimate in account currency
  const notionalBase = lotSize * contractUnits * (spec.symbol.startsWith('USD/') ? 1 : entryPrice);
  const requiredMargin = (notionalBase / Math.max(1, leverage)) * currencyMultiplier;
  const marginPercent = balance > 0 ? (requiredMargin / balance) * 100 : 0;

  return {
    lotSize,
    riskAmount: Number(riskAmount.toFixed(2)),
    rewardAmount: rewardAmount !== null ? Number(rewardAmount.toFixed(2)) : null,
    riskRewardRatio: riskRewardRatio !== null ? Number(riskRewardRatio.toFixed(2)) : null,
    slPips: Number(slPips.toFixed(1)),
    tpPips: tpPips !== null ? Number(tpPips.toFixed(1)) : null,
    pipValuePerLot: Number(pipValuePerLot.toFixed(4)),
    pipValueForPosition: Number(pipValueForPosition.toFixed(4)),
    requiredMargin: Number(requiredMargin.toFixed(2)),
    marginPercent: Number(marginPercent.toFixed(2)),
    contractUnitsTotal: Number((lotSize * contractUnits).toFixed(2)),
  };
}

export function formatMoney(value: number, currency: AccountCurrency = 'USC', showSign = false): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? '-' : showSign && value > 0 ? '+' : '';
  return `${sign}${formatted} ${currency}`;
}

export function formatPrice(value: number | null | undefined, symbol: string): string {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) return '—';
  const spec = getInstrumentSpec(symbol);
  return value.toLocaleString('en-US', {
    minimumFractionDigits: spec.decimals,
    maximumFractionDigits: spec.decimals,
  });
}

export function formatNumber(value: number, maxDecimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}
