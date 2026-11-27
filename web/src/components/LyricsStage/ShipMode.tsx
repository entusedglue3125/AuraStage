/**
 * ShipMode — Verci-inspired "Ship" style.
 *
 * "Words land one by one on a wall that drifts in 3D."
 * Landed words stack cleanly in a central column inside a gently drifting 3D plane.
 * The active word sits inside Verci's crisp solid inverted cutout block.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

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

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/25 text-sm tracking-[0.3em] uppercase font-medium">♪</span>
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  // Rolling window of up to 5 landed words so stack stays compact & legible on long lines
  const maxVisible = 5;
  const startIdx = Math.max(0, activeWordIdx - (maxVisible - 1));
  const landedWords = line.words.slice(startIdx, activeWordIdx + 1);

  // Smooth continuous 3D wall drift driven gently by playback clock (no jitter, no strobe)
  const t = currentTimeMs * 0.00055;
  const rotY = Math.sin(t) * 11 - 3;
  const rotX = Math.cos(t * 0.72) * 5.5;
  const driftX = Math.sin(t * 0.5) * 18;
  const driftY = Math.cos(t * 0.65) * 10;

  // High-contrast light slate / album-tinted highlight card matching Verci Ship
  const cardBg = '#E6EEF6';
  const cardInk = '#0A121C';
  const landedTint = palette.accent ? `${palette.accent}` : '#9EC5E8';

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-8"
      style={{ zIndex: 10, perspective: '1050px' }}
    >
      <div
        className="flex flex-col items-center justify-center space-y-2.5"
        style={{
          transform: `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`,
          transformStyle: 'preserve-3d',
          transition: 'transform 160ms linear',
        }}
      >
        {landedWords.map((word, offset) => {
          const globalIdx = startIdx + offset;
          const isCurrent = globalIdx === activeWordIdx;
          const distFromCurrent = activeWordIdx - globalIdx;
          // Slight natural stair offset matching Verci's organic stacked wall composition
          const indentPx = ((globalIdx % 3) - 1) * 14;
          const tiltDeg = isCurrent ? -1.4 : ((globalIdx % 2 === 0 ? -1 : 1) * 0.9);
          const bassPop = isCurrent ? 1 + (spectrum.bass || 0) * 0.025 : 1;

          return (
            <div
              key={`${activeInfo.lineIdx}-${globalIdx}`}
              className="flex items-center justify-center"
              style={{
                transform: `translate3d(${indentPx}px, 0, ${isCurrent ? 28 : -distFromCurrent * 10}px) rotate(${tiltDeg}deg) scale(${bassPop})`,
                opacity: isCurrent ? 1 : Math.max(0.45, 0.88 - distFromCurrent * 0.14),
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease-out',
              }}
            >
              {isCurrent ? (
                <span
                  className="inline-block font-bold tracking-[-0.025em] leading-[1.06] px-4 py-1"
                  style={{
                    fontSize: 'clamp(2.8rem, 6.2vw, 5.4rem)',
                    backgroundColor: cardBg,
                    color: cardInk,
                    borderRadius: '4px',
                    boxShadow: `0 18px 40px -10px rgba(0,0,0,0.6), 0 0 28px ${landedTint}38`,
                  }}
                >
                  {word.text}
                </span>
              ) : (
                <span
                  className="inline-block font-bold tracking-[-0.02em] leading-[1.05] px-2"
                  style={{
                    fontSize: 'clamp(2.3rem, 5.0vw, 4.3rem)',
                    color: 'rgba(226, 238, 250, 0.86)',
                    textShadow: '0 4px 20px rgba(0,0,0,0.45)',
                  }}
                >
                  {word.text}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
