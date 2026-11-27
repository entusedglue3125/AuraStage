/**
 * ConstellationMode — Verci-inspired "Constellation" lyric display.
 *
 * Words appear as glowing circular nodes arranged in a horizontal arc.
 * SVG lines connect adjacent nodes, animating in with stroke-dashoffset.
 * Active word pulses in accent color; past words dim; future words ghost.
 * No requestAnimationFrame — only CSS transitions + 15fps state updates.
 */
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';

interface ConstellationModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface NodePos {
  x: number; // 0–100 (vw %)
  y: number; // 0–100 (vh %)
}

/** Distribute N nodes in a relaxed S-curve across the screen */
function computeNodePositions(count: number): NodePos[] {
  if (count === 0) return [];
  const positions: NodePos[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = 8 + t * 84; // 8%–92% horizontal
    // Gentle S-wave vertically centred at 50%
    const wave = Math.sin(t * Math.PI) * 10;
    const y = 44 + wave + (Math.sin(t * Math.PI * 2) * 4);
    positions.push({ x, y });
  }
  return positions;
}

export const ConstellationMode: React.FC<ConstellationModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const [tick, setTick] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 15fps state tick to drive node opacity/scale
  useEffect(() => {
    intervalRef.current = setInterval(() => setTick(t => t + 1), 66);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  // Identify active line + active word
  const { line, activeWordIdx } = useMemo(() => {
    if (!lines || lines.length === 0) return { line: null, activeWordIdx: -1 };
    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const l = lines[lIdx];
      const nextTs = lines[lIdx + 1]?.timestamp_ms ?? l.timestamp_ms + 8000;
      if (currentTimeMs >= l.timestamp_ms && currentTimeMs < nextTs) {
        let awi = 0;
        for (let wi = 0; wi < l.words.length; wi++) {
          if (currentTimeMs >= l.words[wi].start_ms) awi = wi;
        }
        return { line: l, activeWordIdx: awi };
      }
    }
    return { line: null, activeWordIdx: -1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, currentTimeMs, tick]);

  if (!line) return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      <span className="text-white/20 text-sm tracking-widest uppercase font-mono">♪ — ♪</span>
    </div>
  );

  const words = line.words;
  const positions = computeNodePositions(words.length);
  const accent = palette.accent || '#FF5500';
  const accent60 = accent + '99';
  const sBass = Math.min(1, (spectrum.bass || 0));

  return (
    <div className="absolute inset-0 pointer-events-none select-none" style={{ zIndex: 10 }}>
      {/* SVG connection lines */}
      <svg
        className="absolute inset-0 w-full h-full"
        style={{ overflow: 'visible' }}
        aria-hidden="true"
      >
        <defs>
          <filter id="cst-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        {positions.slice(0, -1).map((p, i) => {
          const q = positions[i + 1];
          const isPast = i < activeWordIdx;
          const isActive = i === activeWordIdx || i === activeWordIdx - 1;
          const lineOpacity = isPast ? 0.55 : isActive ? 0.85 : 0.20;
          const strokeColor = isActive ? accent : '#ffffff';
          return (
            <line
              key={i}
              x1={`${p.x}%`}
              y1={`${p.y}%`}
              x2={`${q.x}%`}
              y2={`${q.y}%`}
              stroke={strokeColor}
              strokeWidth={isActive ? 1.5 : 0.8}
              strokeOpacity={lineOpacity}
              filter={isActive ? 'url(#cst-glow)' : undefined}
              style={{ transition: 'stroke-opacity 0.4s ease, stroke 0.4s ease' }}
            />
          );
        })}
      </svg>

      {/* Word nodes + labels */}
      {words.map((word, i) => {
        const pos = positions[i];
        if (!pos) return null;
        const isActive = i === activeWordIdx;
        const isPast = i < activeWordIdx;

        const nodeSize = isActive ? 10 + sBass * 6 : 7;
        const nodeOpacity = isActive ? 1 : isPast ? 0.65 : 0.28;
        const nodeColor = isActive ? accent : isPast ? accent60 : '#ffffff';
        const labelOpacity = isActive ? 1 : isPast ? 0.55 : 0.30;
        const labelScale = isActive ? 1 + sBass * 0.08 : 1;
        const labelSize = isActive ? 22 : isPast ? 15 : 13;

        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              transform: `translate(-50%, -50%)`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              transition: 'opacity 0.35s ease',
            }}
          >
            {/* Node circle */}
            <div
              style={{
                width: `${nodeSize}px`,
                height: `${nodeSize}px`,
                borderRadius: '50%',
                backgroundColor: nodeColor,
                opacity: nodeOpacity,
                boxShadow: isActive
                  ? `0 0 ${8 + sBass * 10}px 2px ${accent}88`
                  : undefined,
                transition: 'width 0.25s ease, height 0.25s ease, background-color 0.4s ease, opacity 0.35s ease, box-shadow 0.3s ease',
              }}
            />
            {/* Word label below the node */}
            <span
              style={{
                fontSize: `${labelSize}px`,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? '#ffffff' : isPast ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.3)',
                opacity: labelOpacity,
                transform: `scale(${labelScale})`,
                transformOrigin: 'center',
                letterSpacing: isActive ? '0.01em' : '0.02em',
                fontFamily: '"Inter", "SF Pro Display", system-ui, sans-serif',
                textShadow: isActive ? `0 0 20px ${accent}66` : undefined,
                transition: 'color 0.4s ease, opacity 0.35s ease, font-size 0.25s ease, font-weight 0.25s ease, transform 0.25s ease',
                whiteSpace: 'nowrap',
              }}
            >
              {word.text}
            </span>
          </div>
        );
      })}
    </div>
  );
};
