/**
 * LensMode — Verci-inspired "Fisheye" optical lens stack.
 *
 * "A tight stack of three words, bulging through a lens."
 * Previous, active, and next word form a tight convex stack: center word magnifies
 * boldly through the center of the lens while top & bottom words curve softly away.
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
      <div className="flex items-center justify-center h-full text-white/35 text-2xl font-light">
        ♪
      </div>
    );
  }

  const { line, activeWordIdx, lineIdx } = activeInfo;
  const prevWord = activeWordIdx > 0 ? line.words[activeWordIdx - 1] : null;
  const activeWord = line.words[activeWordIdx] || line.words[0];
  const nextWord = activeWordIdx + 1 < line.words.length ? line.words[activeWordIdx + 1] : null;

  const accent = palette.accent || '#EE8A58';
  const zoomPop = 1.04 + (spectrum.bass || 0) * 0.035;

  return (
    <div
      className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      {/* Subtle convex glass dome backdrop (no heavy hard ring or blurry RGB split) */}
      <div
        className="relative flex flex-col items-center justify-center"
        style={{ perspective: '420px' }}
      >
        <div
          className="absolute w-[min(70vw,460px)] h-[min(70vw,460px)] rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 48%, ${accent}22 0%, rgba(255,255,255,0.03) 52%, transparent 74%)`,
            filter: 'blur(4px)',
          }}
        />

        {/* Top curving word */}
        <div
          key={`top-${lineIdx}-${activeWordIdx - 1}`}
          className="relative z-10 text-center font-bold tracking-[-0.02em] leading-none"
          style={{
            minHeight: '3rem',
            fontSize: 'clamp(2.2rem, 4.8vw, 4.0rem)',
            color: 'rgba(255, 255, 255, 0.5)',
            transform: 'scaleY(0.76) scaleX(0.92) rotateX(34deg) translateZ(-20px)',
            transformOrigin: 'bottom center',
            marginBottom: '-0.2rem',
            opacity: prevWord ? 0.55 : 0,
            transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
          }}
        >
          {prevWord ? prevWord.text : '\u00A0'}
        </div>

        {/* Center magnified word bulging through lens */}
        <div
          key={`mid-${lineIdx}-${activeWordIdx}`}
          className="relative z-20 text-center font-black tracking-[-0.035em] leading-[0.95] px-4 py-1"
          style={{
            fontSize: 'clamp(4.4rem, 11.5vw, 9.6rem)',
            color: '#FFFFFF',
            transform: `scale(${zoomPop}) scaleY(1.06) translateZ(24px)`,
            textShadow: `0 0 36px ${accent}66, 0 8px 34px rgba(0,0,0,0.55)`,
            transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), text-shadow 220ms ease',
          }}
        >
          {activeWord.text}
        </div>

        {/* Bottom curving word */}
        <div
          key={`bot-${lineIdx}-${activeWordIdx + 1}`}
          className="relative z-10 text-center font-bold tracking-[-0.02em] leading-none"
          style={{
            minHeight: '3rem',
            fontSize: 'clamp(2.2rem, 4.8vw, 4.0rem)',
            color: 'rgba(255, 255, 255, 0.42)',
            transform: 'scaleY(0.76) scaleX(0.92) rotateX(-34deg) translateZ(-20px)',
            transformOrigin: 'top center',
            marginTop: '-0.2rem',
            opacity: nextWord ? 0.48 : 0,
            transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
          }}
        >
          {nextWord ? nextWord.text : '\u00A0'}
        </div>
      </div>
    </div>
  );
};
