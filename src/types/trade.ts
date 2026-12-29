export type TradeSide = 'Buy' | 'Sell';
export type AccountCurrency = 'USC' | 'USD' | 'EUR';
export type AccountType = 'Cent' | 'Standard';
export type TradeSource = 'ocr' | 'manual';

export interface Trade {
  id: string;
  symbol: string;
  type: TradeSide;
  volume: number;
  openPrice: number;
  closePrice: number;
  tp: number | null;
  sl: number | null;
  positionId: string;
  openTime: string;
  closeTime: string;
  openTimestamp: number;
  swap: number;
  reason: string;
  pnl: number;
  currency: AccountCurrency;
  notes: string;
  strategy: string;
  source: TradeSource;
  createdAt: string;
}

export interface AccountSettings {
  accountId: string;
  accountType: AccountType;
  currency: AccountCurrency;
  balance: number;
  startingBalance: number;
  defaultLeverage: number;
  defaultRiskPercent: number;
  updatedAt: string;
}

export interface SymbolPerformance {
  symbol: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  volume: number;
  avgPnl: number;
}

export interface EquityPoint {
  index: number;
  label: string;
  date: string;
  balance: number;
  pnl: number;
  symbol: string;
  positionId: string;
}

export interface DailyPerformance {
  date: string;
  pnl: number;
  trades: number;
  wins: number;
  losses: number;
}

export interface AnalyticsSummary {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number | null;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  largestWin: number;
  largestLoss: number;
  totalVolume: number;
  totalSwap: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  buyCount: number;
  sellCount: number;
  buyWinRate: number;
  sellWinRate: number;
  symbolBreakdown: SymbolPerformance[];
  equityCurve: EquityPoint[];
  dailyBreakdown: DailyPerformance[];
}

export interface TradeVerification {
  status: 'verified' | 'check';
  message?: string;
  expectedPnl?: number;
}

export interface ScanResponse {
  extractedCount: number;
  savedCount: number;
  skippedDuplicates: number;
  trades: Trade[];
  verifications?: Record<string, TradeVerification>;
  durationMs?: number;
  accountSummary?: {
    accountId?: string;
    balance?: number;
    equity?: number;
    freeMargin?: number;
    currency?: AccountCurrency;
  };
  storageEngine: 'mongodb' | 'local';
}

export interface DeployStatus {
  storageEngine: 'mongodb' | 'local';
  mongoConfigured: boolean;
  mongoConnected: boolean;
  geminiConfigured: boolean;
  dbName: string;
  tradeCount: number;
}
