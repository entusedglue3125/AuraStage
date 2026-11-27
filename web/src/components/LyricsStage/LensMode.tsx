/**
 * LensMode — Verci-inspired "Fisheye" spherical 3-word optical lens.
 *
 * Renders stable 3 fixed optical slots (prev / active / next) WITHOUT React key
 * unmounting so CSS cubic-bezier transforms and opacity animate smoothly cleanly
 * across word boundaries. High-contrast ink keeps top/bottom curved words crisp.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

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

  const { cleanWords, cleanActiveIdx, wordProgress } = activeInfo;
  const prevWord = cleanActiveIdx > 0 ? cleanWords[cleanActiveIdx - 1] : null;
  const activeWord = cleanWords[cleanActiveIdx] || cleanWords[0];
  const nextWord = cleanActiveIdx + 1 < cleanWords.length ? cleanWords[cleanActiveIdx + 1] : null;

  const accent = palette.accent || '#EE8A58';
  const secondary = palette.secondary || '#F6BD9A';
  const bulgePop = 1.05 + Math.sin(Math.min(1, wordProgress * 1.35) * Math.PI) * 0.04 + (spectrum.bass || 0) * 0.015;

  return (
    <div
      className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div
        className="relative flex flex-col items-center justify-center"
        style={{ perspective: '460px' }}
      >
        {/* Subtle convex glass glow behind focal center */}
        <div
          className="absolute w-[min(68vw,460px)] h-[min(68vw,460px)] rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 48%, ${accent}30 0%, rgba(255,255,255,0.04) 50%, transparent 74%)`,
            filter: 'blur(8px)',
          }}
        />

        {/* Top curving word (high readability contrast) */}
        <div
          className="relative z-10 text-center font-bold tracking-[-0.02em] leading-none"
          style={{
            minHeight: '3.2rem',
            fontSize: 'clamp(2.4rem, 5.2vw, 4.4rem)',
            color: secondary,
            transform: prevWord
              ? 'scaleY(0.84) scaleX(0.92) rotateX(22deg) translateY(0px)'
              : 'scaleY(0.80) scaleX(0.90) rotateX(22deg) translateY(10px)',
            transformOrigin: 'bottom center',
            marginBottom: '0.1rem',
            opacity: prevWord ? 0.84 : 0,
            textShadow: '0 4px 18px rgba(0,0,0,0.65)',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
          }}
        >
          {prevWord ? prevWord.text : '\u00A0'}
        </div>

        {/* Center magnified word bulging through lens */}
        <div
          className="relative z-20 text-center font-black tracking-[-0.035em] leading-[0.98] px-4 py-1"
          style={{
            fontSize: 'clamp(4.4rem, 11vw, 9.2rem)',
            color: '#FFFFFF',
            transform: `scale(${bulgePop.toFixed(3)}) scaleY(1.04) translateZ(24px)`,
            textShadow: `0 0 38px ${accent}88, 0 8px 34px rgba(0,0,0,0.65)`,
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), text-shadow 260ms ease',
          }}
        >
          {activeWord.text}
        </div>

        {/* Bottom curving word */}
        <div
          className="relative z-10 text-center font-bold tracking-[-0.02em] leading-none"
          style={{
            minHeight: '3.2rem',
            fontSize: 'clamp(2.4rem, 5.2vw, 4.4rem)',
            color: 'rgba(255, 255, 255, 0.78)',
            transform: nextWord
              ? 'scaleY(0.84) scaleX(0.92) rotateX(-22deg) translateY(0px)'
              : 'scaleY(0.80) scaleX(0.90) rotateX(-22deg) translateY(-10px)',
            transformOrigin: 'top center',
            marginTop: '0.1rem',
            opacity: nextWord ? 0.76 : 0,
            textShadow: '0 4px 18px rgba(0,0,0,0.65)',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
          }}
        >
          {nextWord ? nextWord.text : '\u00A0'}
        </div>
      </div>
    </div>
  );
};
