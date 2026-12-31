import React, { useEffect, useMemo, useRef } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';

interface LinesModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  onSeek?: (seconds: number) => void;
}

interface LyricLineRowProps {
  line: LyricLine;
  lIdx: number;
  isActive: boolean;
  distFromActive: number;
  activeWordIdx: number;
  paletteText: string;
  paletteAccent: string;
  lightBg: boolean;
  onSeek?: (seconds: number) => void;
}

const LyricLineRow = React.memo<LyricLineRowProps>(
  ({
    line,
    lIdx,
    isActive,
    distFromActive,
    activeWordIdx,
    paletteText,
    paletteAccent,
    lightBg,
    onSeek,
  }) => {
    const opacity = isActive ? 1.0 : Math.max(0.16, 0.56 - distFromActive * 0.16);
    const scale = isActive ? 1.05 : Math.max(0.76, 0.84 - Math.min(distFromActive, 3) * 0.025);
    const nearActive = isActive || distFromActive <= 2;

    return (
      <div
        data-line-idx={lIdx}
        onClick={() => onSeek && onSeek(line.timestamp_ms / 1000)}
        className={`aura-line cursor-pointer py-2 px-4 rounded-xl ${lightBg ? 'hover:bg-black/5' : 'hover:bg-white/5'}`}
        style={{
          opacity,
          transform: `scale(${scale}) translateZ(0)`,
          willChange: nearActive ? 'transform, opacity' : 'auto',
          transition:
            'opacity 340ms cubic-bezier(0.22,1,0.36,1), transform 340ms cubic-bezier(0.22,1,0.36,1)',
        }}
      >
        <div
          className="font-bold tracking-tight leading-snug"
          style={{
            fontSize: 'clamp(2.3rem, 4.8vw, 4.5rem)',
            color: isActive ? paletteText : lightBg ? 'rgba(17,17,17,0.62)' : 'rgba(255,255,255,0.65)',
            textShadow: isActive ? (lightBg ? `0 0 12px ${paletteAccent}33` : `0 0 16px ${paletteAccent}66`) : 'none',
            transition: 'color 260ms ease',
          }}
        >
          {line.words.map((w, wIdx) => {
            const isWordActive = isActive && wIdx === activeWordIdx;
            const isWordPast = isActive && wIdx < activeWordIdx;

            return (
              <span
                key={wIdx}
                className="inline-block mx-1.5"
                style={{
                  color: isWordActive
                    ? paletteAccent
                    : isWordPast
                    ? paletteText
                    : isActive
                    ? lightBg ? 'rgba(17,17,17,0.36)' : 'rgba(255,255,255,0.42)'
                    : undefined,
                  transition: 'color 150ms ease, transform 200ms cubic-bezier(0.22,1,0.36,1)',
                  transform: isWordActive ? 'scale(1.07) translateY(-1px) translateZ(0)' : 'scale(1) translateY(0) translateZ(0)',
                  transformOrigin: 'center center',
                  textShadow: isWordActive ? (lightBg ? `0 0 10px ${paletteAccent}44` : `0 0 12px ${paletteAccent}99`) : 'none',
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      </div>
    );
  },
);

export const LinesMode: React.FC<LinesModeProps> = React.memo(({
  lines,
  currentTimeMs,
  palette,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevLineIdxRef = useRef(-1);
  const scrollRafRef = useRef<number | null>(null);

  // Find active line index with subtle visual lead-in
  const visualTimeMs = currentTimeMs + VISUAL_LEAD_IN_MS;
  const activeState = useMemo(() => {
    if (!lines || lines.length === 0) return { activeLineIdx: -1, activeWordIdx: -1 };
    if (visualTimeMs < lines[0].timestamp_ms) return { activeLineIdx: -1, activeWordIdx: -1 };
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (visualTimeMs >= lines[i].timestamp_ms) {
        idx = i;
      } else {
        break;
      }
    }
    const line = lines[idx];
    let wordIdx = -1;
    if (line && line.words) {
      for (let w = 0; w < line.words.length; w++) {
        if (visualTimeMs >= line.words[w].start_ms) {
          wordIdx = w;
        }
      }
    }
    return { activeLineIdx: idx, activeWordIdx: wordIdx };
  }, [lines, visualTimeMs]);

  const { activeLineIdx, activeWordIdx } = activeState;

  // Smooth auto-scroll: only scroll when activeLineIdx changes.
  // Always cancels any in-flight scroll rAF to prevent overlapping loops.
  useEffect(() => {
    if (!containerRef.current) return;
    if (activeLineIdx === prevLineIdxRef.current) return;
    prevLineIdxRef.current = activeLineIdx;

    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }

    const container = containerRef.current;
    const activeEl = container.querySelector<HTMLElement>(`[data-line-idx="${activeLineIdx}"]`);
    if (!activeEl) return;

    const containerHeight = container.clientHeight;
    const targetScrollTop = activeEl.offsetTop - containerHeight / 2 + activeEl.offsetHeight / 2;
    const startScrollTop = container.scrollTop;
    const delta = targetScrollTop - startScrollTop;
    if (Math.abs(delta) < 2) return;

    let start: number | null = null;
    const duration = 420; // ms

    const step = (ts: number) => {
      if (start === null) start = ts;
      const elapsed = ts - start;
      const t = Math.min(1, elapsed / duration);
      // cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      container.scrollTop = startScrollTop + delta * eased;
      if (t < 1) {
        scrollRafRef.current = window.requestAnimationFrame(step);
      } else {
        scrollRafRef.current = null;
      }
    };

    scrollRafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [activeLineIdx]);

  const lightBg = isLightCanvas(palette);

  return (
    <div
      ref={containerRef}
      className="aura-lines-scroll w-full h-full overflow-y-auto no-scrollbar flex flex-col items-center py-[45vh] px-8 select-none"
    >
      <div className="flex flex-col items-center space-y-7 max-w-4xl text-center">
        {lines.map((line, lIdx) => {
          const isActive = lIdx === activeLineIdx;
          const distFromActive = Math.abs(lIdx - activeLineIdx);

          return (
            <LyricLineRow
              key={lIdx}
              line={line}
              lIdx={lIdx}
              isActive={isActive}
              distFromActive={distFromActive}
              activeWordIdx={isActive ? activeWordIdx : -1}
              paletteText={palette.text}
              paletteAccent={palette.accent}
              lightBg={lightBg}
              onSeek={onSeek}
            />
          );
        })}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.lines === next.lines &&
  prev.currentTimeMs === next.currentTimeMs &&
  prev.palette === next.palette &&
  prev.onSeek === next.onSeek
);
