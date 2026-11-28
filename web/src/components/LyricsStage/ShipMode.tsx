/**
 * ShipMode — Verci-inspired "Ship" kinetic 3D wall with Morphing Highlight Pill.
 *
 * Uses uniform GPU base glyph sizing (zero font-size layout thrashing),
 * smooth Past -> Active -> Future depth transitions, and a spring-morphed
 * floating highlight cutout box that glides smoothly from word to word.
 */
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { useMorphingRect } from '../../services/motionRuntime';
import { computeWordTransitionTargets, type RectBounds } from '../../services/springEngine';

interface ShipModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const ShipMode: React.FC<ShipModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const wallRef = useRef<HTMLDivElement | null>(null);
  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const [targetPillRect, setTargetPillRect] = useState<RectBounds | null>(null);

  const activeLineIdx = activeInfo?.lineIdx ?? -1;
  const activeWordIdx = activeInfo?.cleanActiveIdx ?? -1;
  const activeWordText = activeInfo?.cleanWords[activeWordIdx]?.text ?? '';
  const activeWordIndent = ((Math.max(0, activeWordIdx) % 3) - 1) * 22;

  useLayoutEffect(() => {
    const measure = () => {
      const el = activeWordRef.current;
      const container = wallRef.current;
      if (!el || !container || activeWordIdx < 0) {
        setTargetPillRect(null);
        return;
      }
      let x = 0;
      let y = 0;
      let cur: HTMLElement | null = el;
      while (cur && cur !== container) {
        x += cur.offsetLeft;
        y += cur.offsetTop;
        cur = cur.offsetParent as HTMLElement | null;
      }
      setTargetPillRect({
        x: x + activeWordIndent,
        y,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    };

    measure();
    const container = wallRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [activeLineIdx, activeWordIdx, activeWordText, activeWordIndent]);

  const morphedPill = useMorphingRect(targetPillRect);

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-medium">♪</span>
      </div>
    );
  }

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo;
  const startIdx = Math.max(0, cleanActiveIdx - 3);
  const endIdx = Math.min(cleanWords.length - 1, cleanActiveIdx + 1);
  const visibleWords = cleanWords.slice(startIdx, endIdx + 1);

  // Smooth continuous 3D wall drift driven by playback clock
  const t = currentTimeMs * 0.00055;
  const rotY = Math.sin(t) * 12 - 3;
  const rotX = Math.cos(t * 0.72) * 6;
  const driftX = Math.sin(t * 0.5) * 20;
  const driftY = Math.cos(t * 0.65) * 10;

  const accent = palette.accent || '#FF6B2B';
  const activeTargets = computeWordTransitionTargets('active', wordProgress, 0);
  const activeScale = activeTargets.scale + (spectrum.bass || 0) * 0.015;
  const activeTilt = -1.4;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-8"
      style={{ zIndex: 10, perspective: '1050px' }}
    >
      <div
        ref={wallRef}
        className="relative flex flex-col items-center justify-center gap-2.5"
        style={{
          transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`,
          transformStyle: 'preserve-3d',
          willChange: 'transform',
        }}
      >
        {/* Spring-morphed highlight cutout box gliding cleanly across words */}
        {morphedPill && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: `${morphedPill.width.toFixed(1)}px`,
              height: `${morphedPill.height.toFixed(1)}px`,
              transform: `translate3d(${morphedPill.x.toFixed(1)}px, ${morphedPill.y.toFixed(1)}px, 0) rotate(${activeTilt}deg) scale(${activeScale.toFixed(3)})`,
              backgroundColor: '#F4F7FB',
              borderRadius: '6px',
              boxShadow: `0 18px 42px -8px rgba(0,0,0,0.65), 0 0 28px ${accent}48`,
              pointerEvents: 'none',
              zIndex: 0,
              willChange: 'transform, width, height',
            }}
          />
        )}

        {visibleWords.map((word, offset) => {
          const globalIdx = startIdx + offset;
          const isCurrent = globalIdx === cleanActiveIdx;
          const isFuture = globalIdx > cleanActiveIdx;
          const dist = Math.abs(cleanActiveIdx - globalIdx);
          const role = isCurrent ? 'active' : isFuture ? 'future' : 'past';
          const targets = computeWordTransitionTargets(role, wordProgress, dist);

          const indentPx = ((globalIdx % 3) - 1) * 22;
          const tiltDeg = isCurrent ? activeTilt : ((globalIdx % 2 === 0 ? -1 : 1) * 1.0);
          const scale = isCurrent
            ? activeScale
            : isFuture
            ? 0.78
            : Math.max(0.76, 0.88 - dist * 0.045);

          return (
            <div
              key={`${lineIdx}-w-${globalIdx}`}
              className="flex items-center justify-center"
              style={{
                zIndex: 10,
                transform: `translate3d(${indentPx}px, ${isFuture ? 8 : isCurrent ? 0 : -4}px, 0) rotate(${tiltDeg}deg) scale(${scale.toFixed(3)})`,
                opacity: isCurrent ? 1 : isFuture ? 0.5 : Math.max(0.62, targets.opacity + 0.18),
                filter: targets.blurPx > 0.25 ? `blur(${targets.blurPx.toFixed(1)}px)` : 'none',
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out, filter 240ms ease-out',
                willChange: 'transform, opacity',
              }}
            >
              <span
                ref={isCurrent ? activeWordRef : undefined}
                className="inline-block font-extrabold tracking-[-0.028em] leading-[1.02] px-4 py-1"
                style={{
                  fontSize: 'clamp(2.8rem, 6.0vw, 5.2rem)',
                  color: isCurrent ? '#08101A' : isFuture ? 'rgba(220, 232, 246, 0.72)' : '#F1F6FC',
                  textShadow: isCurrent ? 'none' : '0 4px 22px rgba(0,0,0,0.75)',
                  transition: 'color 85ms ease-out',
                }}
              >
                {word.text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
