import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, ScanSearch } from 'lucide-react';

export interface SelectionRect {
  x: number; // normalized 0..1 relative to rendered image
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
}

type DragMode = 'draw' | 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

interface ImageRegionSelectorProps {
  src: string;
  alt: string;
  selection: SelectionRect | null;
  onChangeSelection: (rect: SelectionRect | null) => void;
  disabled?: boolean;
  isScanning?: boolean;
}

const MIN_SIZE = 0.025; // 2.5% minimum box size

function clamp(n: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, n));
}

export function cropSelectionToBase64(
  imageUrl: string,
  rect: SelectionRect
): Promise<{ base64: string; mimeType: 'image/png'; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const sx = Math.max(0, Math.round(rect.x * natW));
      const sy = Math.max(0, Math.round(rect.y * natH));
      const sw = Math.max(1, Math.min(natW - sx, Math.round(rect.w * natW)));
      const sh = Math.max(1, Math.min(natH - sy, Math.round(rect.h * natH)));

      // Upscale very narrow single-line crops slightly so OCR reads decimal points cleanly
      const scale = sh < 90 ? 2 : 1;
      const canvas = document.createElement('canvas');
      canvas.width = sw * scale;
      canvas.height = sh * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not initialize image cropper.'));
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/png');
      const match = dataUrl.match(/^data:image\/png;base64,(.+)$/s);
      if (!match) {
        reject(new Error('Failed to encode selected image area.'));
        return;
      }
      resolve({
        base64: match[1],
        mimeType: 'image/png',
        width: sw,
        height: sh,
      });
    };
    img.onerror = () => reject(new Error('Could not load screenshot for cropping.'));
    img.src = imageUrl;
  });
}

/**
 * Downscale oversized full screenshots (> 1800px wide) cleanly to reduce upload & OCR latency
 * while preserving crisp decimal digits for accurate extraction.
 */
export function compressFullImageToBase64(
  imageUrl: string,
  fallbackBase64: string,
  fallbackMime: 'image/png' | 'image/jpeg' | 'image/webp'
): Promise<{ base64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const MAX_W = 1800;
      const MAX_H = 1800;
      const alreadyCompact = natW <= MAX_W && natH <= MAX_H && fallbackBase64.length < 950_000;
      if (alreadyCompact && fallbackBase64) {
        resolve({ base64: fallbackBase64, mimeType: fallbackMime });
        return;
      }

      const ratio = Math.min(1, MAX_W / Math.max(1, natW), MAX_H / Math.max(1, natH));
      const tw = Math.max(1, Math.round(natW * ratio));
      const th = Math.max(1, Math.round(natH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ base64: fallbackBase64, mimeType: fallbackMime });
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, tw, th);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const match = dataUrl.match(/^data:(image\/jpeg);base64,(.+)$/s);
      if (!match) {
        resolve({ base64: fallbackBase64, mimeType: fallbackMime });
        return;
      }
      resolve({ base64: match[2], mimeType: 'image/jpeg' });
    };
    img.onerror = () => resolve({ base64: fallbackBase64, mimeType: fallbackMime });
    img.src = imageUrl;
  });
}

export function ImageRegionSelector({
  src,
  alt,
  selection,
  onChangeSelection,
  disabled = false,
  isScanning = false,
}: ImageRegionSelectorProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const startPointRef = useRef<{ x: number; y: number; origRect: SelectionRect | null }>({
    x: 0,
    y: 0,
    origRect: null,
  });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const getNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    return {
      x: clamp((clientX - bounds.left) / Math.max(1, bounds.width)),
      y: clamp((clientY - bounds.top) / Math.max(1, bounds.height)),
    };
  }, []);

  const beginDrag = (e: React.PointerEvent, mode: DragMode) => {
    if (disabled || isScanning) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    startPointRef.current = { x: pt.x, y: pt.y, origRect: selection ? { ...selection } : null };
    setDragMode(mode);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  useEffect(() => {
    if (!dragMode) return;

    const handleMove = (e: PointerEvent) => {
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      const { x: sx, y: sy, origRect } = startPointRef.current;

      if (dragMode === 'draw') {
        const left = Math.min(sx, pt.x);
        const top = Math.min(sy, pt.y);
        const width = Math.abs(pt.x - sx);
        const height = Math.abs(pt.y - sy);
        if (width >= 0.01 && height >= 0.01) {
          onChangeSelection({ x: left, y: top, w: width, h: height });
        }
        return;
      }

      if (!origRect) return;

      if (dragMode === 'move') {
        const dx = pt.x - sx;
        const dy = pt.y - sy;
        onChangeSelection({
          x: clamp(origRect.x + dx, 0, 1 - origRect.w),
          y: clamp(origRect.y + dy, 0, 1 - origRect.h),
          w: origRect.w,
          h: origRect.h,
        });
        return;
      }

      // Corner resize handles
      let left = origRect.x;
      let top = origRect.y;
      let right = origRect.x + origRect.w;
      let bottom = origRect.y + origRect.h;

      if (dragMode === 'nw' || dragMode === 'sw') left = Math.min(pt.x, right - MIN_SIZE);
      if (dragMode === 'ne' || dragMode === 'se') right = Math.max(pt.x, left + MIN_SIZE);
      if (dragMode === 'nw' || dragMode === 'ne') top = Math.min(pt.y, bottom - MIN_SIZE);
      if (dragMode === 'sw' || dragMode === 'se') bottom = Math.max(pt.y, top + MIN_SIZE);

      left = clamp(left, 0, 1 - MIN_SIZE);
      top = clamp(top, 0, 1 - MIN_SIZE);
      right = clamp(right, left + MIN_SIZE, 1);
      bottom = clamp(bottom, top + MIN_SIZE, 1);

      onChangeSelection({
        x: left,
        y: top,
        w: right - left,
        h: bottom - top,
      });
    };

    const handleUp = () => {
      setDragMode(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragMode, getNormalizedPoint, onChangeSelection]);

  const pixelDims =
    selection && naturalSize
      ? `${Math.round(selection.w * naturalSize.w)} × ${Math.round(selection.h * naturalSize.h)} px`
      : null;

  return (
    <div className="relative flex items-center justify-center overflow-hidden rounded-lg bg-slate-950 p-1.5 select-none">
      {/* Interactive Stage matching exact rendered image bounds */}
      <div
        ref={stageRef}
        onPointerDown={(e) => beginDrag(e, 'draw')}
        className={`relative inline-block max-w-full touch-none ${
          disabled || isScanning ? 'cursor-default' : 'cursor-crosshair'
        }`}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className={`block max-h-[50vh] w-auto max-w-full object-contain pointer-events-none transition-opacity ${
            isScanning && !selection ? 'opacity-60' : 'opacity-100'
          }`}
        />

        {/* Subtle Google-Lens style dimmed mask outside selected region */}
        {selection && (
          <>
            {/* Top mask */}
            <div
              className="pointer-events-none absolute left-0 right-0 top-0 bg-slate-950/60"
              style={{ height: `${selection.y * 100}%` }}
            />
            {/* Bottom mask */}
            <div
              className="pointer-events-none absolute bottom-0 left-0 right-0 bg-slate-950/60"
              style={{ top: `${(selection.y + selection.h) * 100}%` }}
            />
            {/* Left mask */}
            <div
              className="pointer-events-none absolute left-0 bg-slate-950/60"
              style={{
                top: `${selection.y * 100}%`,
                height: `${selection.h * 100}%`,
                width: `${selection.x * 100}%`,
              }}
            />
            {/* Right mask */}
            <div
              className="pointer-events-none absolute right-0 bg-slate-950/60"
              style={{
                top: `${selection.y * 100}%`,
                height: `${selection.h * 100}%`,
                left: `${(selection.x + selection.w) * 100}%`,
              }}
            />

            {/* Selected active box (movable) */}
            <div
              onPointerDown={(e) => beginDrag(e, 'move')}
              className={`absolute border border-white/85 shadow-[0_0_0_1px_rgba(59,130,246,0.65)] ${
                isScanning ? 'cursor-wait' : 'cursor-move'
              }`}
              style={{
                left: `${selection.x * 100}%`,
                top: `${selection.y * 100}%`,
                width: `${selection.w * 100}%`,
                height: `${selection.h * 100}%`,
              }}
            >
              {/* Subtle scanning sweep inside selected box */}
              {isScanning && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden bg-blue-500/10">
                  <div className="animate-scan-line h-1/2 w-full bg-gradient-to-b from-blue-400/0 via-blue-400/45 to-blue-400/0" />
                </div>
              )}

              {/* Google Lens-style rounded corner brackets (interactive resize handles) */}
              <div
                onPointerDown={(e) => beginDrag(e, 'nw')}
                aria-label="Resize top-left corner"
                className="absolute -left-1.5 -top-1.5 h-5 w-5 cursor-nwse-resize"
              >
                <span className="absolute left-1 top-1 h-3 w-3 rounded-tl-md border-l-[3px] border-t-[3px] border-white drop-shadow" />
              </div>
              <div
                onPointerDown={(e) => beginDrag(e, 'ne')}
                aria-label="Resize top-right corner"
                className="absolute -right-1.5 -top-1.5 h-5 w-5 cursor-nesw-resize"
              >
                <span className="absolute right-1 top-1 h-3 w-3 rounded-tr-md border-r-[3px] border-t-[3px] border-white drop-shadow" />
              </div>
              <div
                onPointerDown={(e) => beginDrag(e, 'sw')}
                aria-label="Resize bottom-left corner"
                className="absolute -bottom-1.5 -left-1.5 h-5 w-5 cursor-nesw-resize"
              >
                <span className="absolute bottom-1 left-1 h-3 w-3 rounded-bl-md border-b-[3px] border-l-[3px] border-white drop-shadow" />
              </div>
              <div
                onPointerDown={(e) => beginDrag(e, 'se')}
                aria-label="Resize bottom-right corner"
                className="absolute -bottom-1.5 -right-1.5 h-5 w-5 cursor-nwse-resize"
              >
                <span className="absolute bottom-1 right-1 h-3 w-3 rounded-br-md border-b-[3px] border-r-[3px] border-white drop-shadow" />
              </div>

              {/* Quiet floating pixel indicator above or inside */}
              {pixelDims && !isScanning && (
                <div className="pointer-events-none absolute -top-6 left-0 rounded bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] text-white whitespace-nowrap border border-white/15">
                  {pixelDims}
                </div>
              )}
            </div>
          </>
        )}

        {/* First-time guidance overlay when no selection is drawn yet */}
        {!selection && !isScanning && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/80 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm">
              <ScanSearch className="h-3.5 w-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              <span>Drag to select a line or area to scan</span>
            </div>
          </div>
        )}

        {/* Full-image scanning overlay */}
        {isScanning && !selection && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="animate-scan-line h-16 w-full bg-gradient-to-b from-blue-500/0 via-blue-500/35 to-blue-500/0" />
          </div>
        )}

        {isScanning && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/85 px-4 py-2 text-xs font-medium text-white backdrop-blur-sm">
              <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
              <span>
                {selection ? 'Scanning selected line & saving...' : 'Scanning screenshot & saving...'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
