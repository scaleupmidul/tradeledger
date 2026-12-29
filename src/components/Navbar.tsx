import { BookOpen, Calculator, Database, LayoutDashboard, ScanLine } from 'lucide-react';

export type ActiveTab = 'overview' | 'journal' | 'calculator' | 'deploy';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenScanner: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; mobileLabel: string }> = [
  { id: 'overview', label: 'Overview', mobileLabel: 'Overview' },
  { id: 'journal', label: 'Journal', mobileLabel: 'Journal' },
  { id: 'calculator', label: 'Calculator', mobileLabel: 'Calc' },
  { id: 'deploy', label: 'Deploy', mobileLabel: 'Deploy' },
];

export function Navbar({ activeTab, onSelectTab, onOpenScanner }: NavbarProps) {
  return (
    <>
      {/* Desktop Top Bar — strict 3-zone contract: Wordmark | Nav Links | 1 Primary CTA */}
      <header className="sticky top-0 z-30 h-14 lg:h-16 border-b border-slate-200/80 bg-[#F6F7F9]/90 backdrop-blur-md dark:border-[#1E2532] dark:bg-[#0B0E14]/90">
        <div className="flex h-full w-full items-center justify-between gap-8 px-4 sm:px-6 lg:px-8 xl:px-10">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="font-display text-[17px] lg:text-xl font-bold tracking-tight text-slate-900 transition-opacity hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer dark:text-slate-100"
          >
            TradeLedger
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 lg:gap-9">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-4 lg:py-5 text-sm lg:text-[15px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-600 dark:bg-blue-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action button */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex h-9 lg:h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 lg:px-5 text-xs lg:text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              <ScanLine className="h-3.5 w-3.5 lg:h-4 lg:w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Scan Screenshot</span>
              <span className="sm:hidden">Scan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (60px height, well within sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe dark:border-[#1E2532] dark:bg-[#0D1119]/95"
      >
        <div className="grid grid-cols-5 h-[60px] items-center">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === 'overview'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
            <span className="whitespace-nowrap">Overview</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('journal')}
            className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === 'journal'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <BookOpen className="h-5 w-5" aria-hidden="true" />
            <span className="whitespace-nowrap">Journal</span>
          </button>

          <button
            type="button"
            onClick={onOpenScanner}
            className="flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <ScanLine className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="whitespace-nowrap leading-none">Scan</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('calculator')}
            className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === 'calculator'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Calculator className="h-5 w-5" aria-hidden="true" />
            <span className="whitespace-nowrap">Calc</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('deploy')}
            className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === 'deploy'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Database className="h-5 w-5" aria-hidden="true" />
            <span className="whitespace-nowrap">Deploy</span>
          </button>
        </div>
      </nav>
    </>
  );
}
