/**
 * ShipMode — Verci-inspired "Ship" kinetic 3D wall.
 *
 * Uses clean merged words (`cleanWords`), stable keys per word index (preserving
 * smooth CSS transform/opacity transitions instead of unmounting), crisp high-contrast
 * Verci cutout box (#F3F7FB / #09101A), and continuous 3D wall drift.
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
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-medium">♪</span>
      </div>
    );
  }

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo;
  const maxVisible = 5;
  const startIdx = Math.max(0, cleanActiveIdx - (maxVisible - 1));
  const landedWords = cleanWords.slice(startIdx, cleanActiveIdx + 1);

  // Smooth continuous 3D wall drift driven by playback clock
  const t = currentTimeMs * 0.00055;
  const rotY = Math.sin(t) * 12 - 3;
  const rotX = Math.cos(t * 0.72) * 6;
  const driftX = Math.sin(t * 0.5) * 20;
  const driftY = Math.cos(t * 0.65) * 10;

  // Ease-out entrance scale on newly landed active word
  const popEase = 1 + Math.sin(Math.min(1, wordProgress * 1.4) * Math.PI) * 0.035;
  const accent = palette.accent || '#FF6B2B';
  const secondary = palette.secondary || '#9EC5E8';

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
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {landedWords.map((word, offset) => {
          const globalIdx = startIdx + offset;
          const isCurrent = globalIdx === cleanActiveIdx;
          const distFromCurrent = cleanActiveIdx - globalIdx;
          const indentPx = ((globalIdx % 3) - 1) * 22;
          const tiltDeg = isCurrent ? -1.4 : ((globalIdx % 2 === 0 ? -1 : 1) * 1.0);
          const scale = isCurrent ? popEase + (spectrum.bass || 0) * 0.015 : 1 - distFromCurrent * 0.03;

          return (
            <div
              key={`${lineIdx}-w-${globalIdx}`}
              className="flex items-center justify-center"
              style={{
                transform: `translate3d(${indentPx}px, 0, 0) rotate(${tiltDeg}deg) scale(${scale.toFixed(3)})`,
                opacity: isCurrent ? 1 : Math.max(0.68, 0.94 - distFromCurrent * 0.08),
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
              }}
            >
              {isCurrent ? (
                <span
                  className="inline-block font-extrabold tracking-[-0.028em] leading-[1.02] px-4 py-1"
                  style={{
                    fontSize: 'clamp(2.8rem, 6.2vw, 5.4rem)',
                    backgroundColor: '#F4F7FB',
                    color: '#08101A',
                    borderRadius: '5px',
                    boxShadow: `0 18px 42px -8px rgba(0,0,0,0.65), 0 0 28px ${accent}48`,
                    transition: 'background-color 240ms ease, color 240ms ease',
                  }}
                >
                  {word.text}
                </span>
              ) : (
                <span
                  className="inline-block font-bold tracking-[-0.022em] leading-[1.05] px-2"
                  style={{
                    fontSize: 'clamp(2.3rem, 5.0vw, 4.3rem)',
                    color: offset === 0 ? secondary : '#E8F0FA',
                    textShadow: '0 4px 22px rgba(0,0,0,0.65)',
                    transition: 'color 260ms ease',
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
