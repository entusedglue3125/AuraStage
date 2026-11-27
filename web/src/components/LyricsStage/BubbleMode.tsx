/**
 * BubbleMode — Verci-inspired "Native Design" chat-bubble lyrics.
 *
 * Renders recent and current lyric lines as crisp messaging bubbles,
 * lighting up each word inside the active bubble in real time as it is sung.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../../types/aurastage';

interface BubbleModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const BubbleMode: React.FC<BubbleModeProps> = ({
  lines,
  currentTimeMs,
  track,
  palette,
}) => {
  const activeState = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (currentTimeMs >= lines[i].timestamp_ms) {
        activeIdx = i;
      } else {
        break;
      }
    }
    if (activeIdx < 0) return null;

    const start = Math.max(0, activeIdx - 3);
    const visible = lines.slice(start, activeIdx + 1).map((line, offset) => {
      const lIdx = start + offset;
      const isCurrent = lIdx === activeIdx;
      let activeWordIdx = -1;
      if (isCurrent) {
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          if (currentTimeMs >= line.words[wIdx].start_ms) {
            activeWordIdx = wIdx;
          }
        }
      }
      return { line, lIdx, isCurrent, activeWordIdx };
    });
    return visible;
  }, [lines, currentTimeMs]);

  const accent = palette.accent || '#0A84FF';

  if (!activeState) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/25 text-sm tracking-widest uppercase">
          {track.artist || 'Waiting for lyrics…'}
        </span>
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center px-6 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div className="w-full max-w-2xl flex flex-col space-y-3">
        {/* Header timestamp / contact pill */}
        <div className="text-center text-xs text-white/40 font-medium tracking-wide mb-1">
          {track.artist} — {track.title}
        </div>

        {activeState.map(({ line, lIdx, isCurrent, activeWordIdx }) => {
          // Alternate left (incoming dark glass) and right (outgoing accent) like iMessage thread
          const isOutgoing = lIdx % 2 === 1;
          return (
            <div
              key={lIdx}
              className={`flex w-full ${isOutgoing ? 'justify-end' : 'justify-start'}`}
              style={{
                opacity: isCurrent ? 1 : 0.62,
                transform: isCurrent ? 'scale(1)' : 'scale(0.97)',
                transition: 'opacity 300ms ease-out, transform 300ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <div
                className="max-w-[82%] px-5 py-3 rounded-[22px] text-lg sm:text-xl leading-snug font-medium"
                style={{
                  backgroundColor: isOutgoing ? accent : 'rgba(34, 34, 40, 0.88)',
                  borderBottomRightRadius: isOutgoing ? '6px' : '22px',
                  borderBottomLeftRadius: isOutgoing ? '22px' : '6px',
                  border: isOutgoing ? 'none' : '1px solid rgba(255,255,255,0.1)',
                  boxShadow: isCurrent
                    ? `0 12px 32px -8px ${isOutgoing ? accent + '66' : 'rgba(0,0,0,0.6)'}`
                    : '0 4px 14px rgba(0,0,0,0.3)',
                }}
              >
                {line.words.map((w, wIdx) => {
                  const lit = !isCurrent || wIdx <= activeWordIdx;
                  const currentWord = isCurrent && wIdx === activeWordIdx;
                  return (
                    <span
                      key={wIdx}
                      className="inline-block mr-1.5"
                      style={{
                        color: lit ? '#ffffff' : 'rgba(255,255,255,0.38)',
                        fontWeight: currentWord ? 700 : 500,
                        transform: currentWord ? 'scale(1.04)' : 'scale(1)',
                        transition: 'color 120ms ease, transform 150ms ease-out',
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
