/**
 * ShipMode — Verci-inspired "Ship" 3D Perspective Drifting Word Wall.
 *
 * Words land one by one into a true 3D perspective wall with Z-depth parallax
 * planes (`translate3d(x, y, zPx)` inside `preserve-3d`), GPU transform-only scaling,
 * and a spring-morphed highlight cutout box gliding cleanly between words.
 */
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { useMorphingPillRef } from '../../services/motionRuntime';
import { computeWordTransitionTargets, type RectBounds } from '../../services/springEngine';
import { getContrastingInk } from '../../services/typography';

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
  const pillRef = useRef<HTMLDivElement | null>(null);
  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const [targetPillRect, setTargetPillRect] = useState<RectBounds | null>(null);

  const activeLineIdx = activeInfo?.lineIdx ?? -1;
  const activeWordIdx = activeInfo?.cleanActiveIdx ?? -1;
  const activeWordText = activeInfo?.cleanWords[activeWordIdx]?.text ?? '';
  const activeWordIndent = ((Math.max(0, activeWordIdx) % 3) - 1) * 26;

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

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo ?? {
    cleanWords: [],
    cleanActiveIdx: 0,
    lineIdx: -1,
    wordProgress: 0,
  };
  const accent = palette.accent || '#FF6B2B';
  const activeTargets = computeWordTransitionTargets('active', wordProgress, 0);
  const activeScale = activeTargets.scale + (spectrum.bass || 0) * 0.016;
  const activeTilt = -1.6;
  // Every word layer remains strictly in front of pillZ (>= 18 > 14) so the opaque
  // pill can never occlude past, active, or incoming words mid-transition in preserve-3d.
  const activeZ = 44;
  const pillZ = 14;

  useMorphingPillRef(pillRef, targetPillRect, {
    tiltDeg: activeTilt,
    zPx: pillZ,
    liveScale: activeScale,
    scaleMultiplier: 1.032,
  });

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-medium">♪</span>
      </div>
    );
  }

  const startIdx = Math.max(0, cleanActiveIdx - 3);
  const endIdx = Math.min(cleanWords.length - 1, cleanActiveIdx + 1);
  const visibleWords = cleanWords.slice(startIdx, endIdx + 1);

  // Smooth 3D perspective drifting camera around the word wall
  const t = currentTimeMs * 0.00058;
  const rotY = Math.sin(t) * 14 - 4;
  const rotX = Math.cos(t * 0.72) * 7.5 + 2;
  const rotZ = Math.sin(t * 0.42) * 1.6;
  const driftX = Math.sin(t * 0.5) * 26;
  const driftY = Math.cos(t * 0.65) * 14;

  const pillBg = palette.text === '#FFFFFF' ? '#F4F7FB' : (palette.text || '#F4F7FB');
  const activeInk = getContrastingInk(pillBg);

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-8"
      style={{ zIndex: 10, perspective: '900px', perspectiveOrigin: '50% 48%' }}
    >
      <div
        ref={wallRef}
        className="relative flex flex-col items-center justify-center gap-2.5"
        style={{
          transform: `translate3d(${driftX.toFixed(3)}px, ${driftY.toFixed(3)}px, 0) rotateY(${rotY.toFixed(3)}deg) rotateX(${rotX.toFixed(3)}deg) rotateZ(${rotZ.toFixed(3)}deg)`,
          transformStyle: 'preserve-3d',
          willChange: 'transform',
        }}
      >
        {/* Spring-morphed highlight cutout box strictly behind all 3D word planes (GPU FLIP) */}
        <div
          ref={pillRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            opacity: 0,
            transformOrigin: 'center center',
            backgroundColor: pillBg,
            borderRadius: '6px',
            boxShadow: `0 22px 48px -10px rgba(0,0,0,0.7), 0 0 32px ${accent}52`,
            pointerEvents: 'none',
            zIndex: 0,
            willChange: 'transform',
          }}
        />

        {visibleWords.map((word, offset) => {
          const globalIdx = startIdx + offset;
          const isCurrent = globalIdx === cleanActiveIdx;
          const isFuture = globalIdx > cleanActiveIdx;
          const dist = Math.abs(cleanActiveIdx - globalIdx);
          const role = isCurrent ? 'active' : isFuture ? 'future' : 'past';
          const targets = computeWordTransitionTargets(role, wordProgress, dist);

          // Distinct 3D depth parallax planes always strictly ahead of pillZ (14px)
          const indentPx = ((globalIdx % 3) - 1) * 26;
          const zDepth = isCurrent ? activeZ : isFuture ? 18 : Math.max(18, 28 - dist * 3);
          const parallaxY = isFuture ? 10 : isCurrent ? 0 : -dist * 3;
          const tiltDeg = isCurrent ? activeTilt : ((globalIdx % 2 === 0 ? -1.4 : 1.4));
          const slotScale = isCurrent
            ? 1
            : isFuture
            ? 0.78
            : Math.max(0.74, 0.9 - dist * 0.05);

          return (
            <div
              key={`${lineIdx}-w-${globalIdx}`}
              className="flex items-center justify-center"
              style={{
                zIndex: isCurrent ? 20 : 10 - dist,
                transformStyle: 'preserve-3d',
                transform: `translate3d(${indentPx}px, ${parallaxY}px, ${zDepth}px) rotate(${tiltDeg}deg) scale(${slotScale.toFixed(3)})`,
                opacity: isCurrent ? 1 : isFuture ? 0.5 : Math.max(0.56, targets.opacity + 0.16),
                filter: targets.blurPx > 0.25 ? `blur(${targets.blurPx.toFixed(1)}px)` : 'none',
                transition: isCurrent
                  ? 'transform 125ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
                willChange: 'transform, opacity',
              }}
            >
              <span
                ref={isCurrent ? activeWordRef : undefined}
                className="inline-block font-extrabold tracking-[-0.028em] leading-[1.02] px-4 py-1"
                style={{
                  fontSize: 'clamp(2.8rem, 6.0vw, 5.2rem)',
                  color: isCurrent
                    ? activeInk
                    : isFuture
                    ? 'rgba(220, 232, 246, 0.72)'
                    : (palette.secondary || '#F1F6FC'),
                  textShadow: isCurrent ? 'none' : '0 8px 26px rgba(0,0,0,0.78)',
                  transform: `scale(${(isCurrent ? activeScale : 1).toFixed(4)}) translateZ(0)`,
                  willChange: isCurrent ? 'transform' : undefined,
                  transition: isCurrent ? 'none' : 'color 65ms ease-out',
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
