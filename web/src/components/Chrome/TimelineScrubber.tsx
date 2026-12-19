import React, { useCallback, useRef, useState } from 'react';

interface TimelineScrubberProps {
  position: number;
  duration: number;
  accentColor: string;
  onSeek: (seconds: number) => void;
  onScrubPreview?: (seconds: number | null) => void;
  trackClassName?: string;
  className?: string;
  ariaLabel?: string;
  reduceMotion?: boolean;
}

function ratioFromClientX(el: HTMLElement, clientX: number): number {
  const rect = el.getBoundingClientRect();
  if (!Number.isFinite(rect.width) || rect.width <= 0) return 0;
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({
  position,
  duration,
  accentColor,
  onSeek,
  onScrubPreview,
  trackClassName = 'bg-white/15',
  className = '',
  ariaLabel = 'Track progress',
  reduceMotion = false,
}) => {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const canSeek = safeDuration > 0;
  const barRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const latestRatioRef = useRef(0);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const displaySeconds = scrubSeconds !== null ? scrubSeconds : Math.max(0, position || 0);
  const ratio = canSeek ? Math.max(0, Math.min(1, displaySeconds / safeDuration)) : 0;

  const updatePreview = useCallback(
    (clientX: number): number => {
      const el = barRef.current;
      if (!el || !canSeek) return 0;
      const nextRatio = ratioFromClientX(el, clientX);
      latestRatioRef.current = nextRatio;
      const targetSec = nextRatio * safeDuration;
      setScrubSeconds(targetSec);
      onScrubPreview?.(targetSec);
      return targetSec;
    },
    [canSeek, safeDuration, onScrubPreview],
  );

  const finishScrub = useCallback(
    (commit: boolean, pointerId?: number) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      const el = barRef.current;
      if (el && pointerId !== undefined && el.hasPointerCapture?.(pointerId)) {
        try {
          el.releasePointerCapture(pointerId);
        } catch {}
      }
      activePointerIdRef.current = null;
      const targetSec = latestRatioRef.current * safeDuration;
      setIsDragging(false);
      setScrubSeconds(null);
      onScrubPreview?.(null);
      if (commit && canSeek) {
        onSeek(Math.max(0, Math.min(safeDuration, targetSec)));
      }
    },
    [canSeek, safeDuration, onSeek, onScrubPreview],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!canSeek) return;
    e.preventDefault();
    draggingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    updatePreview(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updatePreview(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updatePreview(e.clientX);
    finishScrub(true, e.pointerId);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    finishScrub(false, e.pointerId);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    const step = e.shiftKey ? 15 : 5;
    let target: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      target = Math.min(safeDuration, displaySeconds + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      target = Math.max(0, displaySeconds - step);
    } else if (e.key === 'Home') {
      target = 0;
    } else if (e.key === 'End') {
      target = safeDuration;
    }
    if (target !== null) {
      e.preventDefault();
      e.stopPropagation();
      onSeek(target);
    }
  };

  return (
    <div
      ref={barRef}
      role="slider"
      data-no-drag="true"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(displaySeconds)}
      aria-disabled={!canSeek}
      tabIndex={canSeek ? 0 : -1}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={e => {
        if (draggingRef.current && activePointerIdRef.current === e.pointerId) {
          finishScrub(false, e.pointerId);
        }
      }}
      onKeyDown={handleKeyDown}
      className={`group relative flex items-center h-4 w-full touch-none select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-white/50 rounded-full ${
        canSeek ? 'cursor-pointer' : 'cursor-default opacity-50'
      } ${className}`}
    >
      <div className={`relative w-full h-1.5 rounded-full overflow-hidden ${trackClassName}`}>
        <div
          className="absolute inset-0 origin-left rounded-full"
          style={{
            backgroundColor: accentColor,
            transform: `scaleX(${ratio})`,
            willChange: isDragging ? 'transform' : 'auto',
          }}
        />
      </div>
      {canSeek && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 w-3 h-3 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.55)] ${
            reduceMotion ? '' : 'transition-[opacity,transform] duration-150 ease-out'
          } ${
            isDragging
              ? 'opacity-100 scale-110'
              : 'opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100'
          }`}
          style={{
            left: `${ratio * 100}%`,
            transform: `translate(-50%, -50%) scale(${isDragging ? 1.1 : 1})`,
          }}
        />
      )}
    </div>
  );
};
