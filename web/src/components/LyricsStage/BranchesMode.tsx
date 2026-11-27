/**
 * BranchesMode — Verci-inspired "Branches" lyric display.
 *
 * A smooth SVG botanical/circuit branch draws across the center of the screen,
 * lighting up each word node along the path as it is sung.
 * No requestAnimationFrame — CSS transitions + bounded props.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';

interface BranchesModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const BranchesMode: React.FC<BranchesModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextTs = lines[lIdx + 1]?.timestamp_ms ?? line.timestamp_ms + 8000;
      if (currentTimeMs >= line.timestamp_ms && currentTimeMs < nextTs) {
        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          if (currentTimeMs >= line.words[wIdx].start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return { line, activeWordIdx };
      }
    }
    return null;
  }, [lines, currentTimeMs]);

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/20 text-sm tracking-[0.3em] uppercase font-mono">♪ — ♪</span>
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const words = line.words;
  const accent = palette.accent || '#FF5500';
  const count = Math.max(1, words.length);
  const progressRatio = count <= 1 ? 1 : activeWordIdx / (count - 1);

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-12 select-none pointer-events-none" style={{ zIndex: 10 }}>
      <div className="relative w-full max-w-5xl flex flex-col items-center">
        {/* Main horizontal branch spine + growing progress fill */}
        <div className="relative w-full h-32 flex items-center justify-between px-4">
          {/* Base dim spine */}
          <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-[2px] bg-white/15 rounded-full" />

          {/* Lit progress spine */}
          <div
            className="absolute left-6 top-1/2 -translate-y-1/2 h-[2.5px] rounded-full origin-left"
            style={{
              width: 'calc(100% - 3rem)',
              background: `linear-gradient(90deg, ${palette.secondary || accent}, ${accent})`,
              boxShadow: `0 0 14px ${accent}99`,
              transform: `translateY(-50%) scaleX(${Math.max(0.03, progressRatio)})`,
              transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Word nodes alternating above & below the branch */}
          {words.map((w, idx) => {
            const isActive = idx === activeWordIdx;
            const isPast = idx < activeWordIdx;
            const above = idx % 2 === 0;
            const stemHeight = above ? 28 : 28;
            const wordScale = isActive ? 1.12 + (spectrum.bass || 0) * 0.03 : 1;

            return (
              <div
                key={idx}
                className="relative flex flex-col items-center justify-center z-10"
                style={{ minWidth: '2.5rem' }}
              >
                {/* Branch stem */}
                <div
                  className="absolute w-[1.5px]"
                  style={{
                    height: `${stemHeight}px`,
                    bottom: above ? '50%' : undefined,
                    top: above ? undefined : '50%',
                    backgroundColor: isActive || isPast ? accent : 'rgba(255,255,255,0.18)',
                    opacity: isActive ? 1 : isPast ? 0.65 : 0.35,
                    transition: 'background-color 220ms ease, opacity 220ms ease',
                  }}
                />

                {/* Node dot */}
                <div
                  className="rounded-full"
                  style={{
                    width: isActive ? '12px' : '8px',
                    height: isActive ? '12px' : '8px',
                    backgroundColor: isActive ? '#ffffff' : isPast ? accent : 'rgba(255,255,255,0.28)',
                    border: isActive ? `2px solid ${accent}` : 'none',
                    boxShadow: isActive ? `0 0 16px ${accent}` : 'none',
                    transition: 'transform 220ms ease-out, background-color 220ms ease',
                    transform: isActive ? 'scale(1.2)' : 'scale(1)',
                  }}
                />

                {/* Word label */}
                <span
                  className="absolute whitespace-nowrap font-semibold tracking-tight"
                  style={{
                    bottom: above ? `calc(50% + ${stemHeight + 10}px)` : undefined,
                    top: above ? undefined : `calc(50% + ${stemHeight + 10}px)`,
                    fontSize: isActive ? 'clamp(1.35rem, 2.6vw, 2.2rem)' : 'clamp(0.95rem, 1.6vw, 1.25rem)',
                    color: isActive ? '#ffffff' : isPast ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.32)',
                    textShadow: isActive ? `0 0 24px ${accent}aa` : 'none',
                    transform: `scale(${wordScale})`,
                    transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), color 200ms ease, opacity 200ms ease',
                  }}
                >
                  {w.text}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
