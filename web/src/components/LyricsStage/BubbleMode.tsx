/**
 * BubbleMode — Verci-inspired "Native Design" Messages thread.
 *
 * Matches Verci's screenshot directly: groups 2–3 consecutive lyric lines into
 * authentic iOS/macOS incoming (#262629) and outgoing (#0A84FF) message bubbles,
 * adding speech corner tails strictly to the final bubble in each group and
 * lighting up each word cleanly inside the active bubble as it is sung.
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

/** Assign grouped sender identity: e.g., lines 0-1 incoming, 2-4 outgoing, 5-6 incoming, etc. */
function isOutgoingLine(lineIdx: number): boolean {
  const cycle = lineIdx % 5;
  return cycle < 3; // 3 outgoing right blue bubbles, then 2 incoming left charcoal bubbles
}

export const BubbleMode: React.FC<BubbleModeProps> = ({
  lines,
  currentTimeMs,
  track,
}) => {
  const activeState = useMemo(() => {
    if (!lines || lines.length === 0) return null;
    const lastLine = lines[lines.length - 1];
    const lastWord = lastLine.words[lastLine.words.length - 1];
    const lastEndMs = lastWord ? lastWord.end_ms : lastLine.timestamp_ms + 4000;
    let tMs = Math.max(0, currentTimeMs);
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
        <span className="text-white/30 text-sm font-medium tracking-wide">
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
      <div className="w-full max-w-[680px] flex flex-col space-y-1.5">
        {activeState.map(({ line, lIdx, isCurrent, outgoing, hasTail, activeWordIdx }) => {
          const prevSame = lIdx > 0 && isOutgoingLine(lIdx - 1) === outgoing;
          // Apple native Messages blue (#0A84FF) and dark gray (#262629) — authentic to Verci Native Design
          const bubbleBg = outgoing ? '#0A84FF' : '#262629';

          return (
            <div
              key={lIdx}
              className={`relative flex w-full ${outgoing ? 'justify-end' : 'justify-start'}`}
              style={{
                marginTop: prevSame ? '4px' : '12px',
                opacity: isCurrent ? 1 : 0.88,
                transition: 'opacity 260ms ease-out, transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <div
                className="relative max-w-[78%] px-[18px] py-[10px] rounded-[20px] leading-[1.32] font-normal tracking-[-0.01em]"
                style={{
                  fontSize: 'clamp(1.1rem, 1.9vw, 1.45rem)',
                  backgroundColor: bubbleBg,
                  boxShadow: isCurrent
                    ? outgoing
                      ? '0 10px 28px -6px rgba(10, 132, 255, 0.35)'
                      : '0 10px 28px -6px rgba(0, 0, 0, 0.55)'
                    : '0 2px 10px rgba(0, 0, 0, 0.25)',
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
                          ? 'rgba(255, 255, 255, 0.42)'
                          : 'rgba(255, 255, 255, 0.35)',
                        transition: 'color 110ms ease-out',
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}

                {/* Authentic iMessage bottom speech tail ONLY on last consecutive bubble */}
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
                    <path
                      d="M0 0 C2 10 9 14 18 15 C11 16 4 15 0 10 Z"
                      fill={bubbleBg}
                    />
                  </svg>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
