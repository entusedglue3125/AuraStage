import React, { useEffect, useMemo, useRef } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';

interface LinesModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  onSeek?: (seconds: number) => void;
}

export const LinesMode: React.FC<LinesModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevLineIdxRef = useRef(-1);

  // Find active line index
  const activeLineIdx = useMemo(() => {
    if (!lines || lines.length === 0) return -1;
    if (currentTimeMs < lines[0].timestamp_ms) return -1;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (currentTimeMs >= lines[i].timestamp_ms) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lines, currentTimeMs]);

  // Smooth auto-scroll: only scroll when activeLineIdx changes.
  // Uses direct scrollTo with a one-shot lerp to avoid scrollIntoView
  // competing with ongoing CSS scroll-behavior (which caused jitter).
  useEffect(() => {
    if (!containerRef.current) return;
    if (activeLineIdx === prevLineIdxRef.current) return;
    prevLineIdxRef.current = activeLineIdx;

    const container = containerRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-line-idx="${activeLineIdx}"]`);
    if (!activeEl) return;

    const containerHeight = container.clientHeight;
    const targetScrollTop = activeEl.offsetTop - containerHeight / 2 + activeEl.offsetHeight / 2;
    const startScrollTop = container.scrollTop;
    const delta = targetScrollTop - startScrollTop;
    if (Math.abs(delta) < 2) return;

    // Manual lerp scroll — no browser scroll-behavior:smooth interference
    let start: number | null = null;
    const duration = 420; // ms

    function step(ts: number) {
      if (start === null) start = ts;
      const elapsed = ts - start;
      const t = Math.min(1, elapsed / duration);
      // cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      container.scrollTop = startScrollTop + delta * eased;
      if (t < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
  }, [activeLineIdx]);

  return (
    <div
      ref={containerRef}
      className="aura-lines-scroll w-full h-full overflow-y-auto no-scrollbar flex flex-col items-center py-[45vh] px-8 select-none"
    >
      <div className="flex flex-col items-center space-y-7 max-w-4xl text-center">
        {lines.map((line, lIdx) => {
          const isActive = lIdx === activeLineIdx;
          const distFromActive = Math.abs(lIdx - activeLineIdx);

          // Depth-of-field: sharper active line, progressive blur/fade for others
          const blurPx = isActive ? 0 : Math.min(8, distFromActive * 2.5);
          const opacity = isActive ? 1.0 : Math.max(0.15, 0.55 - distFromActive * 0.17);
          const scale = isActive ? 1.05 : 0.94;
          const fontSize = isActive ? 'clamp(2.4rem, 5vw, 4.8rem)' : 'clamp(1.8rem, 4vw, 3.8rem)';

          return (
            <div
              key={lIdx}
              data-line-idx={lIdx}
              onClick={() => onSeek && onSeek(line.timestamp_ms / 1000)}
              className="aura-line cursor-pointer py-2 px-4 rounded-xl hover:bg-white/5"
              style={{
                opacity,
                filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
                transform: `scale(${scale}) translateZ(0)`,
                // Targeted transitions — not `transition-all` (avoids layout recalcs)
                transition:
                  'opacity 350ms cubic-bezier(0.16,1,0.3,1), transform 350ms cubic-bezier(0.16,1,0.3,1), filter 350ms ease',
              }}
            >
              <div
                className="font-bold tracking-tight leading-snug"
                style={{
                  fontSize,
                  color: isActive ? palette.text : 'rgba(255,255,255,0.65)',
                  textShadow: isActive
                    ? `0 0 40px ${palette.accent}66, 0 0 80px ${palette.accent}22`
                    : 'none',
                  transition: 'color 300ms ease, font-size 350ms cubic-bezier(0.16,1,0.3,1)',
                }}
              >
                {line.words.map((w, wIdx) => {
                  const isWordActive =
                    isActive && currentTimeMs >= w.start_ms && currentTimeMs < w.end_ms;
                  const isWordPast = isActive && currentTimeMs >= w.end_ms;

                  return (
                    <span
                      key={wIdx}
                      className="inline-block mx-1.5"
                      style={{
                        color: isWordActive
                          ? palette.accent
                          : isWordPast
                          ? palette.text
                          : isActive
                          ? 'rgba(255,255,255,0.4)'
                          : undefined,
                        transition: 'color 70ms ease',
                        transform: isWordActive ? 'scale(1.07)' : 'none',
                        transformOrigin: 'left center',
                        textShadow: isWordActive
                          ? `0 0 ${Math.round(18 + (spectrum.bass || 0) * 10)}px ${palette.accent}bb`
                          : 'none',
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
