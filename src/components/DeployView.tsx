import { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Trash2 } from 'lucide-react';
import { bulkDeleteTrades, fetchAllForBackup, fetchDeployStatus, updateAccount } from '../lib/api.ts';
import type { AccountCurrency, AccountSettings, AccountType, DeployStatus } from '../types/trade.ts';

interface DeployViewProps {
  account: AccountSettings;
  totalAllTrades: number;
  onAccountUpdated: (account: AccountSettings) => void;
  onDataChanged: () => void;
}

const GIT_COMMANDS = `git init
git add .
git commit -m "Initial TradeLedger release"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main`;

const ENV_VARS = [
  { key: 'MONGODB_URI', hint: 'mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority' },
  { key: 'MONGODB_DB_NAME', hint: 'tradeledger' },
  { key: 'GEMINI_API_KEY', hint: 'Your server-side Gemini key for screenshot OCR' },
];

export function DeployView({ account, totalAllTrades, onAccountUpdated, onDataChanged }: DeployViewProps) {
  const [status, setStatus] = useState<DeployStatus | null>(null);
  const [accountId, setAccountId] = useState(account.accountId);
  const [accountType, setAccountType] = useState<AccountType>(account.accountType);
  const [currency, setCurrency] = useState<AccountCurrency>(account.currency);
  const [balance, setBalance] = useState(String(account.balance));
  const [startingBalance, setStartingBalance] = useState(String(account.startingBalance));
  const [defaultLeverage, setDefaultLeverage] = useState(String(account.defaultLeverage));
  const [defaultRiskPercent, setDefaultRiskPercent] = useState(String(account.defaultRiskPercent));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setAccountId(account.accountId);
    setAccountType(account.accountType);
    setCurrency(account.currency);
    setBalance(String(account.balance));
    setStartingBalance(String(account.startingBalance));
    setDefaultLeverage(String(account.defaultLeverage));
    setDefaultRiskPercent(String(account.defaultRiskPercent));
  }, [account]);

  useEffect(() => {
    void fetchDeployStatus().then(setStatus).catch(() => {});
  }, [totalAllTrades]);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const updated = await updateAccount({
        accountId: accountId.trim(),
        accountType,
        currency,
        balance: Number(balance) || 0,
        startingBalance: Number(startingBalance) || 0,
        defaultLeverage: Number(defaultLeverage) || 2000,
        defaultRiskPercent: Number(defaultRiskPercent) || 1,
      });
      onAccountUpdated(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const [exportingBackup, setExportingBackup] = useState(false);

  const handleExportJson = async () => {
    setExportingBackup(true);
    try {
      const allTrades = await fetchAllForBackup();
      const blob = new Blob([JSON.stringify({ account, trades: allTrades }, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tradeledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingBackup(false);
    }
  };

  const handleClearAll = async () => {
    setClearing(true);
    try {
      await bulkDeleteTrades([], true);
      setConfirmClear(false);
      onDataChanged();
    } finally {
      setClearing(false);
    }
  };

  const inputClass =
    'h-10 lg:h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm lg:text-[15px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#252E3F] dark:bg-[#0D1119] dark:text-slate-100';
  const labelClass = 'block text-xs lg:text-sm font-medium text-slate-600 mb-1.5 dark:text-slate-400';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] lg:text-[32px] font-semibold tracking-tight text-slate-950 dark:text-white">
          Settings &amp; Deployment
        </h1>
        <p className="mt-1 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
          Manage your trading account defaults and deploy to MongoDB Atlas, GitHub, and Vercel.
        </p>
      </div>

      {/* Environment Summary Row */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-[#1E2532] dark:bg-[#1E2532]">
        <div className="bg-white p-5 lg:p-6 dark:bg-[#111620]">
          <p className="text-xs lg:text-sm text-slate-500 dark:text-slate-400">Database Engine</p>
          <p className="mt-1.5 text-sm lg:text-base font-semibold text-slate-950 dark:text-white">
            {status?.storageEngine === 'mongodb' ? 'MongoDB Atlas Connected' : 'Local Preview Fallback'}
          </p>
          <p className="mt-1 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400">
            {status?.storageEngine === 'mongodb'
              ? `Database: ${status.dbName}`
              : 'Set MONGODB_URI in Vercel to switch to Atlas'}
          </p>
        </div>

        <div className="bg-white p-5 lg:p-6 dark:bg-[#111620]">
          <p className="text-xs lg:text-sm text-slate-500 dark:text-slate-400">Saved Records</p>
          <p className="mt-1.5 font-mono text-sm lg:text-base font-semibold tabular-nums text-slate-950 dark:text-white">
            {totalAllTrades} trade{totalAllTrades === 1 ? '' : 's'}
          </p>
          <p className="mt-1 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400">
            Deduplicated automatically by ticket ID
          </p>
        </div>

        <div className="bg-white p-5 lg:p-6 dark:bg-[#111620]">
          <p className="text-xs lg:text-sm text-slate-500 dark:text-slate-400">Screenshot OCR</p>
          <p className="mt-1.5 text-sm lg:text-base font-semibold text-slate-950 dark:text-white">
            {status?.geminiConfigured ? 'Ready' : 'Key Required'}
          </p>
          <p className="mt-1 text-xs lg:text-[13px] text-slate-500 dark:text-slate-400">
            Server-side image-to-data extraction
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Account Defaults */}
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-[#1E2532] dark:bg-[#111620]"
        >
          <div className="border-b border-slate-100 pb-3 dark:border-[#1E2532]">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Account Preferences
            </h2>
          </div>

          <div>
            <label htmlFor="s-accid" className={labelClass}>Account ID</label>
            <input
              id="s-accid"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="#26000020158"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-type" className={labelClass}>Account Type</label>
              <select
                id="s-type"
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className={inputClass}
              >
                <option value="Cent">Standard Cent</option>
                <option value="Standard">Standard</option>
              </select>
            </div>
            <div>
              <label htmlFor="s-cur" className={labelClass}>Currency</label>
              <select
                id="s-cur"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AccountCurrency)}
                className={inputClass}
              >
                <option value="USC">USC (Cents)</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-bal" className={labelClass}>Current Balance</label>
              <input
                id="s-bal"
                type="number"
                step="any"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="s-start" className={labelClass}>Starting Balance</label>
              <input
                id="s-start"
                type="number"
                step="any"
                value={startingBalance}
                onChange={(e) => setStartingBalance(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-lev" className={labelClass}>Default Leverage</label>
              <input
                id="s-lev"
                type="number"
                min="1"
                max="5000"
                value={defaultLeverage}
                onChange={(e) => setDefaultLeverage(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="s-risk" className={labelClass}>Default Risk (%)</label>
              <input
                id="s-risk"
                type="number"
                step="0.1"
                min="0.1"
                max="100"
                value={defaultRiskPercent}
                onChange={(e) => setDefaultRiskPercent(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {savedNotice ? 'Preferences saved' : ''}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Defaults
            </button>
          </div>

          {/* Backup & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-[#1E2532]">
            <button
              type="button"
              disabled={exportingBackup || totalAllTrades === 0}
              onClick={() => void handleExportJson()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer dark:border-[#252E3F] dark:text-slate-200 dark:hover:bg-[#161C28]"
            >
              {exportingBackup ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              JSON Backup
            </button>

            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClearAll()}
                  className="h-9 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 cursor-pointer"
                >
                  Yes, clear all
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer dark:text-slate-400"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={totalAllTrades === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Trades
              </button>
            )}
          </div>
        </form>

        {/* Right: MongoDB Atlas + GitHub + Vercel Guide */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6 dark:border-[#1E2532] dark:bg-[#111620]">
          <div className="border-b border-slate-100 pb-3 dark:border-[#1E2532]">
            <h2 className="font-display text-sm lg:text-base font-semibold text-slate-900 dark:text-slate-100">
              MongoDB Atlas, GitHub &amp; Vercel Deployment
            </h2>
            <p className="mt-0.5 text-xs lg:text-sm text-slate-500 dark:text-slate-400">
              The repository includes <code className="font-mono">vercel.json</code> and <code className="font-mono">api/index.ts</code> pre-configured for serverless deployment.
            </p>
          </div>

          <div className="space-y-5 text-xs lg:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                01. Create your MongoDB Atlas Cluster
              </h3>
              <p className="mt-1">
                Create a free M0 cluster in MongoDB Atlas, add a database user, allow IP access <code className="font-mono text-slate-900 dark:text-slate-200">0.0.0.0/0</code> under Network Access (for Vercel serverless functions), and copy the SRV connection string.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  02. Push manually to GitHub
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCopy(GIT_COMMANDS, 'git')}
                  className="inline-flex items-center gap-1 text-[11px] lg:text-xs font-medium text-blue-600 hover:underline cursor-pointer dark:text-blue-400"
                >
                  {copiedKey === 'git' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'git' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] lg:text-[13px] leading-relaxed text-slate-800 dark:border-[#1E2532] dark:bg-[#0B0E14] dark:text-slate-300">
                {GIT_COMMANDS}
              </pre>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                03. Deploy on Vercel with Environment Variables
              </h3>
              <p className="mt-1">
                Import your GitHub repository in Vercel and configure these environment variables before clicking Deploy:
              </p>
              <div className="mt-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-[#1E2532] dark:border-[#1E2532]">
                {ENV_VARS.map((v) => (
                  <div key={v.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{v.key}</p>
                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{v.hint}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(v.key, v.key)}
                      className="shrink-0 inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer dark:hover:bg-[#1A2232] dark:hover:text-slate-200"
                      title={`Copy ${v.key}`}
                    >
                      {copiedKey === v.key ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
