import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Crop,
  FileImage,
  Loader2,
  Pencil,
  RotateCcw,
  ScanLine,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { deleteTrade, scanScreenshot } from '../lib/api.ts';
import { formatMoney, formatPrice } from '../lib/tradeMath.ts';
import {
  compressFullImageToBase64,
  cropSelectionToBase64,
  ImageRegionSelector,
  type SelectionRect,
} from './ImageRegionSelector.tsx';
import type { ScanResponse, Trade, TradeVerification } from '../types/trade.ts';

interface ScanModalProps {
  open: boolean;
  initialFile?: File | null;
  autoSample?: boolean;
  onClose: () => void;
  onScanComplete: (result: ScanResponse) => void;
  onEditTrade?: (trade: Trade) => void;
  onViewJournal: () => void;
}

const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const match = result.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
      if (!match) {
        reject(new Error('Unsupported image format. Please use PNG, JPEG, or WebP.'));
        return;
      }
      resolve({
        dataUrl: result,
        mimeType: match[1] as 'image/png' | 'image/jpeg' | 'image/webp',
        base64: match[2],
      });
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function formatTradeRowText(t: Trade): string {
  return [
    t.symbol,
    t.type,
    t.volume,
    formatPrice(t.openPrice, t.symbol),
    formatPrice(t.closePrice, t.symbol),
    t.tp !== null ? formatPrice(t.tp, t.symbol) : '-',
    t.sl !== null ? formatPrice(t.sl, t.symbol) : '-',
    t.positionId || '-',
    t.openTime || '-',
    t.closeTime || '-',
    t.swap,
    t.reason || '-',
    formatMoney(t.pnl, t.currency, true),
  ].join('\t');
}

export function ScanModal({
  open,
  initialFile,
  autoSample = false,
  onClose,
  onScanComplete,
  onEditTrade,
  onViewJournal,
}: ScanModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fullImageMeta, setFullImageMeta] = useState<{
    base64: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    isSample?: boolean;
  } | null>(null);
  const [imageLabel, setImageLabel] = useState<string>('');
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ScanResponse | null>(null);
  const [savedTrades, setSavedTrades] = useState<Trade[]>([]);
  const [verifications, setVerifications] = useState<Record<string, TradeVerification>>({});
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const resetState = useCallback(() => {
    setPreviewUrl(null);
    setFullImageMeta(null);
    setImageLabel('');
    setSelection(null);
    setIsScanning(false);
    setError(null);
    setLastResult(null);
    setSavedTrades([]);
    setVerifications({});
    setCopiedId(null);
  }, []);

  const handleClose = useCallback(() => {
    if (isScanning) return;
    resetState();
    onClose();
  }, [isScanning, onClose, resetState]);

  const loadImageFile = useCallback(async (file: File) => {
    if (!ACCEPTED_TYPES.has(file.type)) {
      setError('Please provide a PNG, JPEG, or WebP screenshot.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Image is too large. Please upload a screenshot under 12 MB.');
      return;
    }
    setError(null);
    setSelection(null);
    setLastResult(null);
    setImageLabel(file.name || 'Pasted screenshot');

    try {
      const { dataUrl, base64, mimeType } = await readFileAsDataUrl(file);
      setPreviewUrl(dataUrl);
      setFullImageMeta({ base64, mimeType, isSample: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screenshot.');
    }
  }, []);

  const loadSampleImage = useCallback(() => {
    setError(null);
    setSelection(null);
    setLastResult(null);
    setImageLabel('Exness Closed Positions Sample');
    setPreviewUrl('/assets/aistudio/image_2f03d9c2.png');
    setFullImageMeta({ base64: '', mimeType: 'image/png', isSample: true });
  }, []);

  const handleScanSelected = useCallback(async () => {
    if (!previewUrl || !selection) return;
    setError(null);
    setIsScanning(true);

    try {
      const cropped = await cropSelectionToBase64(previewUrl, selection);
      const res = await scanScreenshot({
        imageBase64: cropped.base64,
        mimeType: cropped.mimeType,
      });
      setLastResult(res);
      if (res.verifications) {
        setVerifications((prev) => ({ ...prev, ...res.verifications }));
      }
      if (res.trades.length > 0) {
        setSavedTrades((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          return [...res.trades.filter((t) => !existingIds.has(t.id)), ...prev];
        });
      }
      onScanComplete(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan selected line.');
    } finally {
      setIsScanning(false);
    }
  }, [previewUrl, selection, onScanComplete]);

  const handleScanFull = useCallback(async () => {
    if (!fullImageMeta) return;
    setError(null);
    setIsScanning(true);

    try {
      let res: ScanResponse;
      if (fullImageMeta.isSample) {
        res = await scanScreenshot({ useSample: true });
      } else {
        const optimized = previewUrl
          ? await compressFullImageToBase64(previewUrl, fullImageMeta.base64, fullImageMeta.mimeType)
          : { base64: fullImageMeta.base64, mimeType: fullImageMeta.mimeType };
        res = await scanScreenshot({
          imageBase64: optimized.base64,
          mimeType: optimized.mimeType,
        });
      }
      setLastResult(res);
      if (res.verifications) {
        setVerifications((prev) => ({ ...prev, ...res.verifications }));
      }
      if (res.trades.length > 0) {
        setSavedTrades((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          return [...res.trades.filter((t) => !existingIds.has(t.id)), ...prev];
        });
      }
      onScanComplete(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan screenshot.');
    } finally {
      setIsScanning(false);
    }
  }, [fullImageMeta, previewUrl, onScanComplete]);

  useEffect(() => {
    if (open && initialFile) {
      void loadImageFile(initialFile);
    } else if (open && autoSample) {
      loadSampleImage();
    }
  }, [open, initialFile, autoSample, loadImageFile, loadSampleImage]);

  // Listen for clipboard paste and Escape while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void loadImageFile(blob);
            return;
          }
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'Enter' && selection && !isScanning && previewUrl) {
        e.preventDefault();
        void handleScanSelected();
      }
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose, loadImageFile, selection, isScanning, previewUrl, handleScanSelected]);

  const handleClipboardButton = async () => {
    setError(null);
    try {
      if (!navigator.clipboard?.read) {
        setError('Press Ctrl+V (or Cmd+V on Mac) to paste your screenshot directly.');
        return;
      }
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => ACCEPTED_TYPES.has(t));
        if (imageType) {
          const blob = await item.getType(imageType);
          const file = new File([blob], 'clipboard-trade.png', { type: imageType });
          await loadImageFile(file);
          return;
        }
      }
      setError('No image found in clipboard. Copy a screenshot first, then paste.');
    } catch {
      setError('Browser blocked clipboard access. Press Ctrl+V (or Cmd+V) directly inside this window.');
    }
  };

  const handleCopyRow = async (trade: Trade) => {
    try {
      await navigator.clipboard.writeText(formatTradeRowText(trade));
      setCopiedId(trade.id);
      setTimeout(() => setCopiedId((prev) => (prev === trade.id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyAllRows = async () => {
    if (savedTrades.length === 0) return;
    try {
      const header = 'Symbol\tType\tLot\tOpen\tClose\tT/P\tS/L\tPosition\tOpen Time\tClose Time\tSwap\tReason\tP/L';
      const text = [header, ...savedTrades.map(formatTradeRowText)].join('\n');
      await navigator.clipboard.writeText(text);
      setCopiedId('ALL');
      setTimeout(() => setCopiedId((prev) => (prev === 'ALL' ? null : prev)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleRemoveSaved = async (trade: Trade) => {
    setRemovingId(trade.id);
    try {
      await deleteTrade(trade.id);
      setSavedTrades((prev) => prev.filter((t) => t.id !== trade.id));
      onScanComplete({
        extractedCount: lastResult?.extractedCount ?? 0,
        savedCount: Math.max(0, (lastResult?.savedCount ?? 1) - 1),
        skippedDuplicates: lastResult?.skippedDuplicates ?? 0,
        trades: [],
        storageEngine: lastResult?.storageEngine ?? 'local',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to undo saved trade.');
    } finally {
      setRemovingId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
      onClick={handleClose}
    >
      <div
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white dark:border-[#232B3A] dark:bg-[#111620]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5 sm:px-6 dark:border-[#1E2532]">
          <div>
            <h2 id="scan-modal-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Scan &amp; Select Screenshot
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Drag directly over any line or area to scan &amp; save just that row, or scan the full image.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isScanning}
            aria-label="Close scanner"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
          {previewUrl ? (
            <div className="space-y-3">
              {/* Google Lens-style interactive cropper */}
              <ImageRegionSelector
                src={previewUrl}
                alt={imageLabel || 'Trade screenshot'}
                selection={selection}
                onChangeSelection={setSelection}
                isScanning={isScanning}
              />

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 dark:border-[#1E2532] dark:bg-[#0D1119]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!selection || isScanning}
                    onClick={() => void handleScanSelected()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    {isScanning && selection ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Scan Selected Line
                  </button>

                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleScanFull()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]"
                  >
                    {isScanning && !selection ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Scan Full Image
                  </button>

                  {selection && !isScanning && (
                    <button
                      type="button"
                      onClick={() => setSelection(null)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 cursor-pointer whitespace-nowrap dark:text-slate-300 dark:hover:bg-[#1A2232]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-40 cursor-pointer whitespace-nowrap dark:text-blue-400"
                >
                  Change Image
                </button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void loadImageFile(file);
              }}
              className={`rounded-xl border border-dashed transition-colors ${
                isDraggingFile
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/25'
                  : 'border-slate-300 bg-slate-50/60 dark:border-[#2A3346] dark:bg-[#0D1119]'
              }`}
            >
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-[#232B3A] dark:bg-[#141A26] dark:text-slate-300">
                  <FileImage className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                  Paste screenshot with{' '}
                  <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-800">
                    Ctrl+V
                  </kbd>{' '}
                  or drop image here
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  After loading, drag a box over the exact line(s) you want to copy &amp; save automatically.
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-500 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload Image
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleClipboardButton()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                    Paste from Clipboard
                  </button>

                  <button
                    type="button"
                    onClick={loadSampleImage}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer dark:border-[#2A3346] dark:bg-[#141A26] dark:text-slate-200 dark:hover:bg-[#1A2232]"
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    Try Your Exness Screenshot
                  </button>
                </div>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void loadImageFile(file);
              e.target.value = '';
            }}
          />

          {/* Error Notice */}
          {error && (
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="leading-relaxed">{error}</div>
            </div>
          )}

          {/* Scan Result Summary & Saved Rows */}
          {lastResult && (
            <div className="space-y-3">
              {(() => {
                const checkCount = savedTrades.filter((t) => verifications[t.id]?.status === 'check').length;
                const verifiedCount = savedTrades.filter((t) => verifications[t.id]?.status === 'verified').length;
                const speedText = lastResult.durationMs
                  ? `${(lastResult.durationMs / 1000).toFixed(1)}s`
                  : null;
                return (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
                      checkCount > 0
                        ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/25'
                        : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/25'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {checkCount > 0 ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      )}
                      <div className="text-xs">
                        <p
                          className={`font-semibold ${
                            checkCount > 0
                              ? 'text-amber-900 dark:text-amber-200'
                              : 'text-emerald-900 dark:text-emerald-200'
                          }`}
                        >
                          {lastResult.savedCount > 0
                            ? `Saved ${lastResult.savedCount} trade${lastResult.savedCount === 1 ? '' : 's'}${speedText ? ` in ${speedText}` : ''}${
                                checkCount > 0 ? ` — ${checkCount} flagged for quick check` : ' — math verified'
                              }`
                            : `Scan complete${speedText ? ` in ${speedText}` : ''} — no new trades added`}
                        </p>
                        <p
                          className={`mt-0.5 tabular-nums ${
                            checkCount > 0
                              ? 'text-amber-800/80 dark:text-amber-300/80'
                              : 'text-emerald-700 dark:text-emerald-300/80'
                          }`}
                        >
                          {lastResult.extractedCount} detected · {lastResult.savedCount} saved ·{' '}
                          {lastResult.skippedDuplicates} duplicates skipped
                          {verifiedCount > 0 ? ` · ${verifiedCount} verified` : ''} ·{' '}
                          {lastResult.storageEngine === 'mongodb' ? 'MongoDB Atlas' : 'Local Preview DB'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {savedTrades.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleCopyAllRows()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:underline cursor-pointer dark:text-slate-200"
                        >
                          {copiedId === 'ALL' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedId === 'ALL' ? 'Copied All' : 'Copy All'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          handleClose();
                          onViewJournal();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:underline cursor-pointer dark:text-slate-200"
                      >
                        Open Journal
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {savedTrades.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-[#1E2532]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#1E2532] dark:bg-[#0D1119] dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Symbol</th>
                          <th className="px-3 py-2 font-medium">Side</th>
                          <th className="px-3 py-2 text-right font-medium">Lot</th>
                          <th className="px-3 py-2 text-right font-medium">Open</th>
                          <th className="px-3 py-2 text-right font-medium">Close</th>
                          <th className="px-3 py-2 font-medium">Ticket</th>
                          <th className="px-3 py-2 font-medium">Check</th>
                          <th className="px-3 py-2 text-right font-medium">P/L</th>
                          <th className="px-2 py-2 text-right font-medium" aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1A202C]">
                        {savedTrades.map((t) => {
                          const v = verifications[t.id];
                          const isFlagged = v?.status === 'check';
                          return (
                            <tr
                              key={t.id}
                              className={
                                isFlagged
                                  ? 'bg-amber-50/40 hover:bg-amber-50/70 dark:bg-amber-950/15 dark:hover:bg-amber-950/25'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-[#161C28]'
                              }
                            >
                              <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                                {t.symbol}
                              </td>
                              <td
                                className={`px-3 py-2 font-medium whitespace-nowrap ${
                                  t.type === 'Buy'
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {t.type}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {t.volume}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatPrice(t.openPrice, t.symbol)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatPrice(t.closePrice, t.symbol)}
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {t.positionId || '—'}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap" title={v?.message || 'Matches calculated P/L'}>
                                {isFlagged ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    Review
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    OK
                                  </span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                  t.pnl >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {formatMoney(t.pnl, t.currency, true)}
                              </td>
                              <td className="px-2 py-2 text-right whitespace-nowrap">
                                {onEditTrade && (
                                  <button
                                    type="button"
                                    onClick={() => onEditTrade(t)}
                                    title={isFlagged ? v?.message || 'Fix this trade' : 'Edit trade'}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer dark:hover:bg-[#1A2232] dark:hover:text-slate-200"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleCopyRow(t)}
                                  title="Copy row text"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer dark:hover:bg-[#1A2232] dark:hover:text-slate-200"
                                >
                                  {copiedId === t.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveSaved(t)}
                                  disabled={removingId === t.id}
                                  title="Undo and remove trade"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40 cursor-pointer dark:hover:bg-red-950/30 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 sm:px-6 dark:border-[#1E2532]">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {previewUrl
              ? 'Tip: Drag a box over any row, resize corners, then press Enter or click Scan Selected Line.'
              : 'Duplicate ticket IDs are skipped automatically.'}
          </span>
          <button
            type="button"
            onClick={handleClose}
            disabled={isScanning}
            className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 cursor-pointer dark:border-[#2A3346] dark:text-slate-200 dark:hover:bg-[#1A2232]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
