import React, { useEffect, useMemo, useRef } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/needle';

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

  // Smooth auto-scroll active line to center
  useEffect(() => {
    if (!containerRef.current) return;
    const activeEl = containerRef.current.querySelector(`[data-line-idx="${activeLineIdx}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIdx]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full overflow-y-auto no-scrollbar flex flex-col items-center py-[45vh] px-8 select-none"
      style={{ scrollBehavior: 'smooth' }}
    >
      <div className="flex flex-col items-center space-y-8 max-w-4xl text-center">
        {lines.map((line, lIdx) => {
          const isActive = lIdx === activeLineIdx;
          const distFromActive = Math.abs(lIdx - activeLineIdx);

          // Depth of field blur and opacity scaling
          const blurPx = isActive ? 0 : Math.min(10, distFromActive * 2.5);
          const opacity = isActive ? 1.0 : Math.max(0.2, 0.6 - distFromActive * 0.15);
          const scale = isActive ? 1.06 + spectrum.bass * 0.03 : 0.95;

          return (
            <div
              key={lIdx}
              data-line-idx={lIdx}
              onClick={() => onSeek && onSeek(line.timestamp_ms / 1000)}
              className="cursor-pointer transition-all duration-300 ease-out py-2 px-4 rounded-xl hover:bg-white/5"
              style={{
                opacity,
                filter: blurPx > 0 ? `blur(${blurPx}px)` : 'none',
                transform: `scale(${scale})`,
              }}
            >
              <div
                className="font-bold tracking-tight leading-snug"
                style={{
                  fontSize: 'clamp(2rem, 4.5vw, 4.2rem)',
                  color: isActive ? palette.text : 'rgba(255,255,255,0.7)',
                  textShadow: isActive ? `0 0 30px ${palette.accent}66` : 'none',
                }}
              >
                {line.words.map((w, wIdx) => {
                  const isWordActive =
                    isActive &&
                    currentTimeMs >= w.start_ms &&
                    currentTimeMs < w.end_ms;
                  const isWordPast = isActive && currentTimeMs >= w.end_ms;

                  return (
                    <span
                      key={wIdx}
                      className="inline-block mx-1.5 transition-colors duration-150"
                      style={{
                        color: isWordActive
                          ? palette.accent
                          : isWordPast
                          ? palette.text
                          : isActive
                          ? 'rgba(255,255,255,0.45)'
                          : undefined,
                        transform: isWordActive ? 'scale(1.08)' : 'none',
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
