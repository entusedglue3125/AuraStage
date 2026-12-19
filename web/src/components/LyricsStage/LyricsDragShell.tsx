import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Maximize2, Move } from 'lucide-react';
import { ipcService, type LyricsPresetSize, type LyricsResizeEdge } from '../../services/ipc';
import { getContrastingInk } from '../../services/typography';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';

interface LyricsDragShellProps {
  children: React.ReactNode;
  editMode: boolean;
  onDone: () => void;
  monitorName?: string;
  accentColor?: string;
  glassEnabled?: boolean;
}

const MIN_W = 300;
const MIN_H = 160;

const RESIZE_HANDLES: ReadonlyArray<{
  edge: LyricsResizeEdge;
  className: string;
  cursor: string;
}> = [
  { edge: 'n', className: 'top-0 left-5 right-5 h-3.5', cursor: 'ns-resize' },
  { edge: 's', className: 'bottom-0 left-5 right-5 h-3.5', cursor: 'ns-resize' },
  { edge: 'w', className: 'left-0 top-5 bottom-5 w-3.5', cursor: 'ew-resize' },
  { edge: 'e', className: 'right-0 top-5 bottom-5 w-3.5', cursor: 'ew-resize' },
  { edge: 'nw', className: 'top-0 left-0 w-6 h-6', cursor: 'nwse-resize' },
  { edge: 'ne', className: 'top-0 right-0 w-6 h-6', cursor: 'nesw-resize' },
  { edge: 'sw', className: 'bottom-0 left-0 w-6 h-6', cursor: 'nesw-resize' },
  { edge: 'se', className: 'bottom-0 right-0 w-6 h-6', cursor: 'nwse-resize' },
];

const PRESETS: ReadonlyArray<{ id: LyricsPresetSize; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
  { id: 'fullscreen', label: 'Full' },
];

export const LyricsDragShell: React.FC<LyricsDragShellProps> = ({
  children,
  editMode,
  onDone,
  monitorName,
  accentColor = '#FF5500',
  glassEnabled = true,
}) => {
  const [winSize, setWinSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1920,
    h: typeof window !== 'undefined' ? window.innerHeight : 1080,
  }));
  const [isDragging, setIsDragging] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const syncSize = () => setWinSize({ w: window.innerWidth, h: window.innerHeight });
    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const startMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!editMode || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, [data-resize-handle]')) return;
      e.preventDefault();

      setIsDragging(true);
      let cancelled = false;
      let lastX = e.screenX;
      let lastY = e.screenY;
      let fallbackActive = false;
      let nativeStarted = false;

      const onMove = (ev: MouseEvent) => {
        if (!fallbackActive) return;
        const dx = ev.screenX - lastX;
        const dy = ev.screenY - lastY;
        if (dx !== 0 || dy !== 0) {
          lastX = ev.screenX;
          lastY = ev.screenY;
          ipcService.moveLyrics(dx, dy, monitorName);
        }
      };

      const finish = () => {
        cancelled = true;
        setIsDragging(false);
        if (nativeStarted || fallbackActive) {
          ipcService.saveLyricsPos();
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', finish);
        window.removeEventListener('blur', finish);
        cleanupRef.current = null;
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', finish);
      window.addEventListener('blur', finish);
      cleanupRef.current = finish;

      ipcService.startLyricsDrag(monitorName).then(started => {
        if (cancelled) {
          if (started) ipcService.saveLyricsPos();
          return;
        }
        if (started) {
          nativeStarted = true;
        } else {
          fallbackActive = true;
        }
      });
    },
    [editMode, monitorName],
  );

  const startResize = useCallback(
    (edge: LyricsResizeEdge) => (e: React.MouseEvent<HTMLDivElement>) => {
      if (!editMode || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      let cancelled = false;
      const startX = e.screenX;
      const startY = e.screenY;
      const startWinX = window.screenX;
      const startWinY = window.screenY;
      const startW = window.innerWidth;
      const startH = window.innerHeight;
      let fallbackActive = false;
      let nativeStarted = false;

      const onMove = (ev: MouseEvent) => {
        if (!fallbackActive) return;
        const dx = ev.screenX - startX;
        const dy = ev.screenY - startY;
        const nextW = edge.includes('e')
          ? Math.max(MIN_W, startW + dx)
          : edge.includes('w')
            ? Math.max(MIN_W, startW - dx)
            : startW;
        const nextH = edge.includes('s')
          ? Math.max(MIN_H, startH + dy)
          : edge.includes('n')
            ? Math.max(MIN_H, startH - dy)
            : startH;
        const nextX = edge.includes('w') ? startWinX + (startW - nextW) : undefined;
        const nextY = edge.includes('n') ? startWinY + (startH - nextH) : undefined;
        ipcService.resizeLyrics(nextW, nextH, nextX, nextY, monitorName);
      };

      const finish = () => {
        cancelled = true;
        if (nativeStarted || fallbackActive) {
          ipcService.saveLyricsPos();
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', finish);
        window.removeEventListener('blur', finish);
        cleanupRef.current = null;
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', finish);
      window.addEventListener('blur', finish);
      cleanupRef.current = finish;

      ipcService.startLyricsResize(edge, monitorName).then(started => {
        if (cancelled) {
          if (started) ipcService.saveLyricsPos();
          return;
        }
        if (started) {
          nativeStarted = true;
        } else {
          fallbackActive = true;
        }
      });
    },
    [editMode, monitorName],
  );

  if (!editMode) {
    return (
      <div className="relative w-full h-full overflow-hidden pointer-events-none select-none">
        {children}
      </div>
    );
  }

  return (
    <div
      onMouseDown={startMove}
      className="relative w-full h-full overflow-hidden select-none rounded-2xl transition-[background-color,box-shadow] duration-200 ease-out"
      style={{
        pointerEvents: 'auto',
        cursor: isDragging ? 'grabbing' : 'grab',
        backgroundColor: 'rgba(11, 12, 16, 0.34)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        boxShadow: `inset 0 0 0 1.5px ${accentColor}99, 0 20px 60px rgba(0, 0, 0, 0.45)`,
      }}
    >
      {/* Lyrics animation preview inside the movable frame */}
      <div className="w-full h-full pointer-events-none">{children}</div>

      {/* Floating top edit toolbar (Liquid Glass on chrome only — never on lyrics effects) */}
      <div
        onMouseDown={e => e.stopPropagation()}
        className="absolute top-3 left-1/2 -translate-x-1/2 z-50 max-w-[94%]"
      >
        <LiquidGlassSurface
          enabled={glassEnabled}
          variant="standalone"
          cornerRadius={999}
          displacementScale={40}
          blurAmount={0.12}
          elasticity={0.04}
          tintColor="rgba(16, 17, 24, 0.78)"
          className={`rounded-full border border-white/15 shadow-2xl ${glassEnabled ? '' : 'bg-[#111218]'}`}
          contentClassName="w-full h-full flex items-center gap-1.5 px-2.5 py-1.5"
          style={{
            boxShadow: `0 12px 32px rgba(0, 0, 0, 0.55), 0 0 0 1px ${accentColor}40`,
          }}
        >
          <div className="flex items-center gap-1.5 pl-1 pr-2 border-r border-white/10 text-[11px] font-medium text-white/80 whitespace-nowrap">
            <Move className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
            <span className="hidden sm:inline">Drag box</span>
            <span className="font-mono text-[10px] text-white/50">
              {winSize.w}×{winSize.h}
            </span>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => ipcService.setLyricsPreset(p.id, monitorName)}
                className="px-2 py-0.5 rounded-full text-[11px] font-medium text-white/75 hover:text-white hover:bg-white/[0.12] transition-colors whitespace-nowrap flex items-center gap-1"
                title={`Set ${p.label} lyrics window`}
              >
                {p.id === 'fullscreen' && <Maximize2 className="w-2.5 h-2.5" />}
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onDone}
            className="ml-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-transform active:scale-95 flex items-center gap-1 shrink-0"
            style={{
              backgroundColor: accentColor,
              color: getContrastingInk(accentColor),
              boxShadow: `0 2px 12px ${accentColor}55`,
            }}
            title="Lock lyrics position and click through to apps behind"
          >
            <Check className="w-3 h-3" />
            <span>Done</span>
          </button>
        </LiquidGlassSurface>
      </div>

      {/* 8-way edge & corner resize handles */}
      {RESIZE_HANDLES.map(h => (
        <div
          key={h.edge}
          data-resize-handle={h.edge}
          onMouseDown={startResize(h.edge)}
          className={`absolute z-40 ${h.className}`}
          style={{ cursor: h.cursor }}
          title="Drag edge or corner to resize"
        />
      ))}

      {/* Crisp corner L-brackets so resize corners are visually unmistakable */}
      <span
        className="pointer-events-none absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 rounded-tl-sm"
        style={{ borderColor: accentColor }}
      />
      <span
        className="pointer-events-none absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 rounded-tr-sm"
        style={{ borderColor: accentColor }}
      />
      <span
        className="pointer-events-none absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 rounded-bl-sm"
        style={{ borderColor: accentColor }}
      />
      <span
        className="pointer-events-none absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 rounded-br-sm"
        style={{ borderColor: accentColor }}
      />
    </div>
  );
};
