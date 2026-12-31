/**
 * BubbleMode — Verci-inspired "Native Design" Messages thread.
 *
 * Groups consecutive lines into authentic iOS/macOS bubbles with smooth upward
 * spring entrance animations (`animate-bubble-enter`), high-contrast readable words
 * (`0.64 -> 1.0` opacity progression), and safe screen clearance.
 */
import React, { useMemo } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../../types/aurastage';
import { VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import { MESSAGES_NATIVE_PALETTE } from '../../services/typography';

interface BubbleModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function isOutgoingLine(lineIdx: number): boolean {
  const cycle = lineIdx % 5;
  return cycle < 3;
}

export const BubbleMode: React.FC<BubbleModeProps> = React.memo(({
  lines,
  currentTimeMs,
  track,
}) => {
  const activeState = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    const lastLine = lines[lines.length - 1];
    const lastWord = lastLine.words[lastLine.words.length - 1];
    const lastEndMs = lastWord ? lastWord.end_ms : lastLine.timestamp_ms + 4000;
    let tMs = Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;
    if (lastEndMs < 20000 && tMs > lastEndMs + 1500) {
      tMs = tMs % (lastEndMs + 1200);
    }

    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (tMs >= lines[i].timestamp_ms) {
        activeIdx = i;
      } else {
        break;
      }
    }
    if (activeIdx < 0) return null;

    const start = Math.max(0, activeIdx - 4);
    const slice = lines.slice(start, activeIdx + 1);
    return slice.map((line, offset) => {
      const lIdx = start + offset;
      const isCurrent = lIdx === activeIdx;
      const outgoing = isOutgoingLine(lIdx);
      const nextShownIdx = offset + 1 < slice.length ? start + offset + 1 : -1;
      const hasTail = nextShownIdx < 0 || isOutgoingLine(nextShownIdx) !== outgoing;

      let activeWordIdx = -1;
      if (isCurrent) {
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          if (tMs >= line.words[wIdx].start_ms) {
            activeWordIdx = wIdx;
          }
        }
      }
      return { line, lIdx, isCurrent, outgoing, hasTail, activeWordIdx };
    });
  }, [lines, currentTimeMs]);

  if (!activeState) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm font-medium tracking-wide">
          {track.artist || 'Waiting for lyrics…'}
        </span>
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center px-8 lg:pl-44 lg:pr-28 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div className="w-full max-w-[600px] flex flex-col space-y-1.5">
        {activeState.map(({ line, lIdx, isCurrent, outgoing, hasTail, activeWordIdx }) => {
          const prevSame = lIdx > 0 && isOutgoingLine(lIdx - 1) === outgoing;
          // Messages style strictly preserves its native iOS/macOS bubble palette
          const bubbleBg = outgoing ? MESSAGES_NATIVE_PALETTE.accent : MESSAGES_NATIVE_PALETTE.secondary;

          return (
            <div
              key={lIdx}
              className={`relative flex w-full ${outgoing ? 'justify-end' : 'justify-start'}`}
              style={{
                marginTop: prevSame ? '4px' : '12px',
                opacity: isCurrent ? 1 : 0.88,
                transform: isCurrent ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, -2px, 0) scale(0.985)',
                transition: 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1), transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'transform, opacity',
              }}
            >
              <div
                className="animate-bubble-enter relative max-w-[78%] px-[18px] py-[10px] rounded-[20px] leading-[1.34] font-medium tracking-[-0.01em]"
                style={{
                  fontSize: 'clamp(1.1rem, 1.85vw, 1.4rem)',
                  backgroundColor: bubbleBg,
                  border: outgoing ? 'none' : '1px solid rgba(255,255,255,0.1)',
                  boxShadow: isCurrent
                    ? outgoing
                      ? '0 12px 30px -6px rgba(10, 132, 255, 0.42)'
                      : '0 12px 30px -6px rgba(0, 0, 0, 0.6)'
                    : '0 2px 10px rgba(0, 0, 0, 0.3)',
                }}
              >
                {line.words.map((w, wIdx) => {
                  const lit = !isCurrent || wIdx <= activeWordIdx;
                  return (
                    <span
                      key={wIdx}
                      className="inline-block mr-[0.28em]"
                      style={{
                        color: lit
                          ? '#FFFFFF'
                          : outgoing
                          ? 'rgba(255, 255, 255, 0.64)'
                          : 'rgba(255, 255, 255, 0.56)',
                        transition: 'color 150ms ease-out',
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}

                {hasTail && (
                  <svg
                    viewBox="0 0 18 16"
                    width="18"
                    height="16"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      bottom: '-1px',
                      right: outgoing ? '-6px' : undefined,
                      left: outgoing ? undefined : '-6px',
                      transform: outgoing ? undefined : 'scaleX(-1)',
                      pointerEvents: 'none',
                    }}
                  >
                    <path d="M0 0 C2 10 9 14 18 15 C11 16 4 15 0 10 Z" fill={bubbleBg} />
                  </svg>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.lines === next.lines &&
  prev.currentTimeMs === next.currentTimeMs &&
  prev.track.artist === next.track.artist
);
