/**
 * TerminalMode — Verci-inspired "Codestyle" minimalist progressive code typing.
 *
 * Clean dark-mode code aesthetic with zero cluttered HUD overlap: words appear
 * progressively as typed tokens (`const lyric = "..."`), slicing out the active
 * word character-by-character under a crisp #FF3B30 red cursor.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';

interface TerminalModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const TerminalMode: React.FC<TerminalModeProps> = React.memo(({
  lines,
  currentTimeMs,
  track,
  palette,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const cleanWords = activeInfo?.cleanWords;
  const cleanActiveIdx = activeInfo?.cleanActiveIdx ?? 0;
  const completedWords = useMemo(
    () => (cleanWords ? cleanWords.slice(0, cleanActiveIdx) : []),
    [cleanWords, cleanActiveIdx],
  );

  const lightBg = isLightCanvas(palette);
  const secondary = palette.secondary || (lightBg ? '#4B5563' : '#7DD3FC');
  const accent = palette.accent || '#FF6B2B';
  const primaryText = palette.text || (lightBg ? '#111111' : '#F1F5F9');

  if (!activeInfo) {
    return (
      <div className="w-full h-full flex items-center justify-center px-10 font-mono select-none pointer-events-none">
        <div
          className="text-2xl"
          style={{ color: lightBg ? 'rgba(17,17,17,0.55)' : 'rgba(255,255,255,0.5)' }}
        >
          <span style={{ color: secondary }}>await</span> stream.<span style={{ color: accent }}>lyrics</span>()
          <span className="inline-block w-[0.45em] h-[1em] align-middle ml-2" style={{ backgroundColor: '#FF3B30' }} />
        </div>
      </div>
    );
  }

  const { wordProgress, lineIdx } = activeInfo;
  const currentWordText = cleanWords![cleanActiveIdx]?.text || '';

  // Smooth progressive character typing inside the active word (starts after 1-2 chars so never blank)
  const charCount = Math.max(1, Math.ceil(currentWordText.length * Math.min(1, 0.25 + wordProgress * 0.85)));
  const typedActivePrefix = currentWordText.slice(0, charCount);
  const prevLine = lineIdx > 0 ? lines[lineIdx - 1] : null;

  return (
    <div
      className="w-full h-full flex flex-col justify-center items-center px-8 lg:pl-72 lg:pr-24 font-mono text-left select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div className="w-full max-w-4xl flex flex-col space-y-5">
        {/* Subtle clean comment header matching Verci Codestyle */}
        <div
          className="text-xs sm:text-sm tracking-wide"
          style={{ color: lightBg ? 'rgba(17,17,17,0.55)' : 'rgba(255,255,255,0.45)' }}
        >
          // {track.artist || 'Artist'} — {track.title || 'Track'}
        </div>

        {prevLine && (
          <div
            className="text-base sm:text-lg truncate"
            style={{ color: lightBg ? 'rgba(17,17,17,0.45)' : 'rgba(255,255,255,0.4)' }}
          >
            <span
              className="mr-2"
              style={{ color: lightBg ? 'rgba(17,17,17,0.3)' : 'rgba(255,255,255,0.25)' }}
            >
              {lineIdx}
            </span>
            {prevLine.text}
          </div>
        )}

        {/* Active typed code line */}
        <div
          className="font-bold tracking-tight leading-[1.22]"
          style={{ fontSize: 'clamp(2.2rem, 5.0vw, 4.4rem)' }}
        >
          <span style={{ color: secondary }} className="font-semibold opacity-85 mr-3">
            &gt;
          </span>

          {completedWords.map((w, idx) => (
            <span
              key={idx}
              className="inline-block mr-[0.32em]"
              style={{
                color: primaryText,
                textShadow: lightBg ? 'none' : '0 2px 18px rgba(0,0,0,0.65)',
              }}
            >
              {w.text}
            </span>
          ))}

          <span
            className="inline-block mr-[0.12em]"
            style={{
              color: accent,
              textShadow: lightBg ? 'none' : `0 0 24px ${accent}66`,
            }}
          >
            {typedActivePrefix}
          </span>

          {/* Verci signature red code cursor */}
          <span
            className="inline-block w-[0.36em] h-[0.92em] align-middle rounded-[2px]"
            style={{
              backgroundColor: '#FF3B30',
              boxShadow: '0 0 14px rgba(255, 59, 48, 0.7)',
            }}
          />
        </div>
      </div>
    </div>
  );
}, (prev, next) =>
  prev.lines === next.lines &&
  prev.currentTimeMs === next.currentTimeMs &&
  prev.palette === next.palette &&
  prev.track.artist === next.track.artist &&
  prev.track.title === next.track.title
);
