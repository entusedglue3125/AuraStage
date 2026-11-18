import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/needle';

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
  // Find current line and active word
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    if (currentTimeMs < lines[0].timestamp_ms - 400) return null;

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextLine = lines[lIdx + 1];
      const lineEnd = nextLine ? nextLine.timestamp_ms : line.timestamp_ms + 6000;

      if (currentTimeMs >= line.timestamp_ms && currentTimeMs < lineEnd) {
        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          const w = line.words[wIdx];
          if (currentTimeMs >= w.start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return { line, activeWordIdx, lineIdx: lIdx };
      }
    }
    return lines.length > 0 ? { line: lines[lines.length - 1], activeWordIdx: lines[lines.length - 1].words.length - 1, lineIdx: lines.length - 1 } : null;
  }, [lines, currentTimeMs]);

  if (!activeInfo) {
    return (
      <div className="flex items-center justify-center h-full text-white/40 text-2xl font-light">
        ♪ Music is playing
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const activeWord = line.words[activeWordIdx] || line.words[0];

  // Bass-reactive chromatic aberration separation
  const chromaOffset = 3 + spectrum.bass * 8; // px
  const lensScale = 1.25 + spectrum.bass * 0.12;

  return (
    <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none">
      {/* Optical Lens Vignette Container */}
      <div className="relative flex items-center justify-center">
        {/* Optical Glass Lens Circle */}
        <div
          className="absolute w-[min(80vw,560px)] h-[min(80vw,560px)] rounded-full border border-white/20 backdrop-blur-md pointer-events-none transition-transform duration-100 ease-out"
          style={{
            transform: `scale(${lensScale})`,
            boxShadow: `
              inset 0 0 40px rgba(255,255,255,0.15),
              inset 0 0 80px ${palette.accent}33,
              0 0 60px rgba(0,0,0,0.5)
            `,
            background: 'radial-gradient(circle, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.01) 70%, transparent 100%)',
          }}
        />

        {/* Magnified active word with RGB chromatic aberration */}
        <div
          className="relative z-10 text-center font-black tracking-tight leading-tight px-6"
          style={{
            fontSize: 'clamp(3.5rem, 9vw, 8.5rem)',
            color: palette.text,
            textShadow: `
              -${chromaOffset}px 0 0 rgba(255, 30, 80, 0.85),
              ${chromaOffset}px 0 0 rgba(0, 240, 255, 0.85),
              0 0 35px ${palette.accent}99
            `,
          }}
        >
          {activeWord.text}
        </div>
      </div>

      {/* Surrounding words in current line, appearing outside the focal center */}
      <div className="mt-12 flex flex-wrap justify-center items-center gap-3 max-w-2xl text-center px-4">
        {line.words.map((w, idx) => {
          const isCurrent = idx === activeWordIdx;
          return (
            <span
              key={idx}
              className={`text-xl transition-all duration-200 ${
                isCurrent
                  ? 'font-bold opacity-100 scale-110'
                  : 'font-normal opacity-40 blur-[0.5px]'
              }`}
              style={{
                color: isCurrent ? palette.accent : palette.text,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
