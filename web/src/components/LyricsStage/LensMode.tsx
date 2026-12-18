/**
 * LensMode — Verci-inspired "Fisheye" spherical optical lens.
 *
 * Uses keyed word elements across a 5-word rolling optical window (`[i-2 .. i+2]`)
 * driven strictly by GPU `translate3d` + `scale` + `rotateX` + `opacity` + depth `blur`
 * at a uniform base `fontSize` so every word glides through the lens without jitter.
 */
import React, { useMemo } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { computeWordTransitionTargets } from '../../services/springEngine';

interface LensModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const LensMode: React.FC<LensModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  if (!activeInfo) {
    return (
      <div className="flex items-center justify-center h-full text-white/45 text-2xl font-light">
        ♪
      </div>
    );
  }

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo;
  const startIdx = Math.max(0, cleanActiveIdx - 2);
  const endIdx = Math.min(cleanWords.length - 1, cleanActiveIdx + 2);
  const visibleWords = cleanWords.slice(startIdx, endIdx + 1);

  const accent = palette.accent || '#EE8A58';
  const secondary = palette.secondary || '#F6BD9A';
  const activeTargets = computeWordTransitionTargets('active', wordProgress, 0);
  const bulgePop = 1.02 + (activeTargets.scale - 1) * 1.15 + (spectrum.bass || 0) * 0.015;

  return (
    <div
      className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div
        className="relative flex items-center justify-center w-full h-[360px]"
        style={{ perspective: '480px' }}
      >
        {/* Subtle convex glass glow behind focal center */}
        <div
          className="absolute w-[min(68vw,460px)] h-[min(68vw,460px)] rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 48%, ${accent}30 0%, rgba(255,255,255,0.04) 50%, transparent 74%)`,
            filter: 'blur(8px)',
          }}
        />

        {visibleWords.map((word, offset) => {
          const idx = startIdx + offset;
          const delta = idx - cleanActiveIdx; // -2, -1, 0, +1, +2
          const absDelta = Math.abs(delta);
          const isCurrent = delta === 0;
          const isPast = delta < 0;

          let yPx = 0;
          let scaleX = 1.02;
          let scaleY = 1.02 * 1.04;
          let rotateX = 0;
          let opacity = 1;
          let blurPx = 0;
          let color = '#FFFFFF';
          let zOffset = 24;

          if (absDelta === 1) {
            yPx = isPast ? -92 : 92;
            scaleX = 0.56;
            scaleY = 0.48;
            rotateX = isPast ? 24 : -24;
            opacity = isPast ? 0.84 : 0.74;
            blurPx = isPast ? 0.35 : 0.85;
            color = isPast ? secondary : 'rgba(255, 255, 255, 0.78)';
            zOffset = 0;
          } else if (absDelta >= 2) {
            yPx = isPast ? -152 : 152;
            scaleX = 0.4;
            scaleY = 0.34;
            rotateX = isPast ? 36 : -36;
            opacity = isPast ? 0 : 0.14;
            blurPx = 2.4;
            color = isPast ? secondary : 'rgba(255, 255, 255, 0.52)';
            zOffset = -16;
          }

          const innerPopScale = isCurrent ? bulgePop / 1.02 : 1;

          return (
            <div
              key={`${lineIdx}-w-${idx}`}
              className="text-center font-black tracking-[-0.035em] leading-[0.98] whitespace-nowrap"
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                zIndex: isCurrent ? 20 : 10 - absDelta,
                fontSize: 'clamp(4.2rem, 10.5vw, 8.8rem)',
                color,
                transform: `translate3d(-50%, calc(-50% + ${yPx}px), ${zOffset}px) rotateX(${rotateX}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
                opacity,
                filter: blurPx > 0.1 ? `blur(${blurPx.toFixed(1)}px)` : 'none',
                textShadow: isCurrent
                  ? `0 0 38px ${accent}88, 0 8px 34px rgba(0,0,0,0.65)`
                  : '0 4px 18px rgba(0,0,0,0.65)',
                transition:
                  'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 250ms ease-out, color 220ms ease',
                willChange: 'transform, opacity',
              }}
            >
              <span
                className="inline-block"
                style={{
                  transform: `scale(${innerPopScale.toFixed(4)}) translateZ(0)`,
                  willChange: isCurrent ? 'transform' : undefined,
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
