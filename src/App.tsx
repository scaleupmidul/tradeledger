import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { fetchOverview, type OverviewPayload } from './lib/api.ts';
import {
  monthsAgoInputValue,
  resolveDateRangeBounds,
  todayInputValue,
  type DateRangeValue,
} from './lib/dateRange.ts';
import { Navbar, type ActiveTab } from './components/Navbar.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { JournalView } from './components/JournalView.tsx';
import { CalculatorView } from './components/CalculatorView.tsx';
import { DeployView } from './components/DeployView.tsx';
import { ScanModal } from './components/ScanModal.tsx';
import { TradeDrawer } from './components/TradeDrawer.tsx';
import type { AccountSettings, ScanResponse, Trade } from './types/trade.ts';

const DEFAULT_ACCOUNT: AccountSettings = {
  accountId: '#26000020158',
  accountType: 'Cent',
  currency: 'USC',
  balance: 0,
  startingBalance: 1000,
  defaultLeverage: 2000,
  defaultRiskPercent: 1,
  updatedAt: new Date().toISOString(),
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [range, setRange] = useState<DateRangeValue>({
    preset: '30d',
    customFrom: monthsAgoInputValue(3),
    customTo: todayInputValue(),
  });

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [account, setAccount] = useState<AccountSettings>(DEFAULT_ACCOUNT);
  const [initialLoading, setInitialLoading] = useState(true);
  const [fetchingOverview, setFetchingOverview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Lightweight cache for visited date ranges (cleared on any trade/account mutation)
  const overviewCacheRef = useRef<Map<string, OverviewPayload>>(new Map());

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('tradeledger-theme');
    return saved ? saved === 'dark' : true;
  });

  const [scanOpen, setScanOpen] = useState(false);
  const [pastedFile, setPastedFile] = useState<File | null>(null);
  const [autoSampleFlag, setAutoSampleFlag] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [tradePrefill, setTradePrefill] = useState<Partial<Trade> | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('tradeledger-theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }, []);

  const loadOverview = useCallback(
    async (targetRange: DateRangeValue, bypassCache = false) => {
      const bounds = resolveDateRangeBounds(targetRange);
      const cacheKey = `${targetRange.preset}|${bounds.from ?? ''}|${bounds.to ?? ''}`;

      if (!bypassCache && overviewCacheRef.current.has(cacheKey)) {
        const cached = overviewCacheRef.current.get(cacheKey)!;
        setOverview(cached);
        setAccount(cached.account);
        setInitialLoading(false);
        return;
      }

      setFetchingOverview(true);
      setError(null);
      try {
        const data = await fetchOverview({ from: bounds.from, to: bounds.to });
        overviewCacheRef.current.set(cacheKey, data);
        setOverview(data);
        setAccount(data.account);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to connect to the backend.');
      } finally {
        setInitialLoading(false);
        setFetchingOverview(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview(range);
  }, [range, loadOverview]);

  const invalidateAndReload = useCallback(() => {
    overviewCacheRef.current.clear();
    setRefreshKey((k) => k + 1);
    void loadOverview(range, true);
  }, [range, loadOverview]);

  // Global clipboard paste listener so users can press Ctrl+V anywhere to scan immediately
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      if (scanOpen || drawerOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            setPastedFile(blob);
            setScanOpen(true);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [scanOpen, drawerOpen]);

  const handleScanComplete = useCallback(
    (result: ScanResponse) => {
      invalidateAndReload();
      if (result.savedCount > 0) {
        showToast(`Saved ${result.savedCount} trade${result.savedCount === 1 ? '' : 's'} to database.`);
      }
    },
    [invalidateAndReload, showToast]
  );

  const handleOpenNewTrade = (prefill?: Partial<Trade>) => {
    setEditingTrade(null);
    setTradePrefill(prefill ?? null);
    setDrawerOpen(true);
  };

  const handleEditTrade = (trade: Trade) => {
    setEditingTrade(trade);
    setTradePrefill(null);
    setDrawerOpen(true);
  };

  const trackedBalance = overview?.trackedBalance ?? (account.balance > 0 ? account.balance : account.startingBalance);
  const totalAllTrades = overview?.totalAllTrades ?? 0;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A] transition-colors dark:bg-[#0B0E14] dark:text-[#E6EAF2]">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenScanner={() => {
          setPastedFile(null);
          setAutoSampleFlag(false);
          setScanOpen(true);
        }}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 sm:py-8 md:pb-12 lg:px-8">
        {error && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadOverview(range, true)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewView
            overview={overview}
            account={account}
            range={range}
            onRangeChange={setRange}
            loading={initialLoading}
            fetching={fetchingOverview}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onOpenScanner={() => {
              setPastedFile(null);
              setAutoSampleFlag(false);
              setScanOpen(true);
            }}
            onRunSampleScan={() => {
              setPastedFile(null);
              setAutoSampleFlag(true);
              setScanOpen(true);
            }}
            onOpenNewTrade={() => handleOpenNewTrade()}
            onEditTrade={handleEditTrade}
            onOpenJournal={() => setActiveTab('journal')}
          />
        )}

        {activeTab === 'journal' && (
          <JournalView
            account={account}
            range={range}
            onRangeChange={setRange}
            refreshKey={refreshKey}
            onEditTrade={handleEditTrade}
            onOpenNewTrade={() => handleOpenNewTrade()}
            onOpenScanner={() => {
              setPastedFile(null);
              setAutoSampleFlag(false);
              setScanOpen(true);
            }}
            onDataChanged={invalidateAndReload}
          />
        )}

        {activeTab === 'calculator' && (
          <CalculatorView
            account={account}
            trackedBalance={trackedBalance}
            onLogFromCalculator={(prefill) => handleOpenNewTrade(prefill)}
          />
        )}

        {activeTab === 'deploy' && (
          <DeployView
            account={account}
            totalAllTrades={totalAllTrades}
            onAccountUpdated={(updated) => {
              setAccount(updated);
              invalidateAndReload();
              showToast('Account preferences updated.');
            }}
            onDataChanged={invalidateAndReload}
          />
        )}
      </main>

      {/* Modals & Drawers */}
      <ScanModal
        open={scanOpen}
        initialFile={pastedFile}
        autoSample={autoSampleFlag}
        onClose={() => {
          setScanOpen(false);
          setPastedFile(null);
          setAutoSampleFlag(false);
        }}
        onScanComplete={handleScanComplete}
        onEditTrade={(trade) => {
          setScanOpen(false);
          handleEditTrade(trade);
        }}
        onViewJournal={() => setActiveTab('journal')}
      />

      <TradeDrawer
        open={drawerOpen}
        trade={editingTrade}
        prefill={tradePrefill}
        account={account}
        onClose={() => {
          setDrawerOpen(false);
          setEditingTrade(null);
          setTradePrefill(null);
        }}
        onSaved={() => {
          invalidateAndReload();
          showToast(editingTrade ? 'Trade updated.' : 'Trade saved to database.');
        }}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-900 shadow-lg md:bottom-6 dark:border-[#2A3346] dark:bg-[#161C28] dark:text-slate-100"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 text-slate-400 hover:text-slate-700 cursor-pointer dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
