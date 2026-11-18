import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, NeedleMotionSettings } from '../../types/needle';

interface BigWordsModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  settings: NeedleMotionSettings;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}

export const BigWordsMode: React.FC<BigWordsModeProps> = ({
  lines,
  currentTimeMs,
  settings,
  palette,
  spectrum,
}) => {
  // Find current line and active word state
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;

    const firstLine = lines[0];
    if (currentTimeMs < firstLine.timestamp_ms - 600) {
      return { status: 'intro' as const, nextLine: firstLine };
    }

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextLine = lines[lIdx + 1];
      const lineEnd = nextLine ? nextLine.timestamp_ms : line.timestamp_ms + 7000;

      if (currentTimeMs >= line.timestamp_ms && currentTimeMs < lineEnd) {
        const lastWord = line.words[line.words.length - 1];
        const lineVocalsEnd = lastWord ? lastWord.end_ms : line.timestamp_ms + 4000;
        const gapToNext = nextLine ? nextLine.timestamp_ms - currentTimeMs : 99999;

        // Instrumental interlude between vocal phrases
        if (currentTimeMs > lineVocalsEnd + 600 && gapToNext > 900) {
          return {
            status: 'interlude' as const,
            line,
            nextLine,
            lineIdx: lIdx,
          };
        }

        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          const w = line.words[wIdx];
          if (currentTimeMs >= w.start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return {
          status: 'singing' as const,
          line,
          activeWordIdx,
          lineIdx: lIdx,
        };
      }
    }

    const lastLine = lines[lines.length - 1];
    return {
      status: 'outro' as const,
      line: lastLine,
      activeWordIdx: Math.max(0, lastLine.words.length - 1),
      lineIdx: lines.length - 1,
    };
  }, [lines, currentTimeMs]);

  if (!activeInfo) {
    return (
      <div className="flex items-center justify-center h-full text-white/40 text-2xl font-light">
        ♪ Music is playing
      </div>
    );
  }

  // Handle Intro Screen
  if (activeInfo.status === 'intro') {
    const nextText = activeInfo.nextLine?.words.map(w => w.text).join(' ') || '';
    return (
      <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none">
        <div
          className="text-center font-black tracking-tighter leading-none transition-transform duration-150"
          style={{
            fontSize: 'clamp(3rem, 8vw, 7rem)',
            color: `${palette.accent}cc`,
            transform: `scale(${1.0 + spectrum.bass * 0.12})`,
            textShadow: `0 0 50px ${palette.accent}99`,
          }}
        >
          ♪
        </div>
        {nextText && (
          <div className="mt-8 text-center max-w-2xl px-6 opacity-40">
            <span className="text-sm uppercase tracking-widest block mb-2 text-white/60">Upcoming</span>
            <p className="text-xl font-medium text-white/70 italic">{nextText}</p>
          </div>
        )}
      </div>
    );
  }

  // Handle Interlude Screen (Instrumental break between verses)
  if (activeInfo.status === 'interlude') {
    const nextText = activeInfo.nextLine?.words.map(w => w.text).join(' ') || '';
    return (
      <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none">
        <div
          className="text-center font-black tracking-tighter leading-none transition-transform duration-100"
          style={{
            fontSize: 'clamp(3.5rem, 9vw, 8rem)',
            color: palette.accent,
            transform: `scale(${1.0 + spectrum.bass * 0.15})`,
            textShadow: `0 0 60px ${palette.accent}bb, 0 0 100px ${palette.dominant}66`,
          }}
        >
          ♪
        </div>
        {nextText && (
          <div className="absolute bottom-16 text-center max-w-3xl px-6 opacity-50">
            <p className="text-lg font-medium text-white/50 tracking-wide">{nextText}</p>
          </div>
        )}
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const activeWord = line.words[activeWordIdx] || line.words[0];
  const nextWord = line.words[activeWordIdx + 1];

  // Dynamic Scatter and Lean based on settings sliders and word hash
  const wordHash = hashString(activeWord.text);
  const normHash1 = ((wordHash & 0xffff) / 0xffff) * 2 - 1; // -1 to 1
  const normHash2 = (((wordHash >> 16) & 0xffff) / 0xffff) * 2 - 1; // -1 to 1

  const scatterFactor = settings.scatter / 100;
  const leanFactor = settings.lean / 100;

  const offsetX = normHash1 * scatterFactor * 130; // px
  const offsetY = normHash2 * scatterFactor * 60; // px
  const rotationDeg = normHash1 * leanFactor * 16; // deg

  // Active word spring scale & bass beat pop
  const wordDuration = Math.max(120, activeWord.end_ms - activeWord.start_ms);
  const timeSinceStart = currentTimeMs - activeWord.start_ms;
  const progressInWord = Math.max(0, Math.min(1, timeSinceStart / wordDuration));

  // Natural spring curve for word reveal
  const springScale = progressInWord < 0.28
    ? 0.88 + (progressInWord / 0.28) * 0.22 // 0.88 -> 1.10
    : 1.10 - ((progressInWord - 0.28) / 0.72) * 0.10; // 1.10 -> 1.00
  const beatScale = springScale + spectrum.bass * 0.08;

  return (
    <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none">
      {/* Active Big Word */}
      <div
        className="text-center font-black tracking-tighter leading-none transition-transform duration-75 ease-out"
        style={{
          fontSize: 'clamp(4.5rem, 14vw, 13rem)',
          color: palette.text,
          transform: `translate3d(${offsetX}px, ${offsetY}px, 0) rotate(${rotationDeg}deg) scale(${beatScale})`,
          textShadow: `0 0 40px ${palette.accent}88, 0 10px 30px rgba(0,0,0,0.6)`,
          filter: progressInWord < 0.12 ? 'blur(1.5px)' : 'none',
        }}
      >
        {activeWord.text}
      </div>

      {/* Upcoming next word preview */}
      {nextWord && (
        <div
          className="mt-6 font-semibold tracking-tight transition-opacity duration-300"
          style={{
            fontSize: 'clamp(1.5rem, 3.5vw, 3rem)',
            color: `${palette.text}66`,
            transform: `translate3d(${offsetX * 0.4}px, 0, 0)`,
          }}
        >
          {nextWord.text}
        </div>
      )}

      {/* Full line contextual subtitle at the bottom */}
      <div className="absolute bottom-16 text-center max-w-3xl px-6">
        <p className="text-lg font-medium text-white/50 tracking-wide">
          {line.words.map((w, idx) => {
            const isCurrent = idx === activeWordIdx;
            const isPast = idx < activeWordIdx;
            return (
              <span
                key={idx}
                className={`inline-block mx-1 transition-colors duration-150 ${
                  isCurrent
                    ? 'text-white font-bold scale-105'
                    : isPast
                    ? 'text-white/30'
                    : 'text-white/60'
                }`}
                style={isCurrent ? { color: palette.accent } : undefined}
              >
                {w.text}
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
};
