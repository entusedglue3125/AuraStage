/**
 * WebMode — Verci-inspired "Web" style.
 *
 * "Each line spun into a spider’s web, a strand for every word."
 * Concentric silk web rings and N radial spoke strands radiating from center;
 * each word sits on a spun strand and illuminates as it is sung.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

interface WebModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const WebMode: React.FC<WebModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/20 text-sm tracking-[0.3em] uppercase font-mono">♪ — ♪</span>
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const words = line.words;
  const accent = palette.accent || '#E99E55';
  const count = words.length;
  const spokeCount = Math.max(6, count);
  const cx = 500;
  const cy = 300;
  const maxR = 235;
  const rings = [0.28, 0.52, 0.76, 1.0];

  // Spoke angles balanced evenly around the circle starting at top-left
  const spokeAngles = Array.from({ length: spokeCount }, (_, i) =>
    -Math.PI / 2 + (i / spokeCount) * Math.PI * 2
  );

  // Map each word smoothly onto the first `count` spokes
  const wordNodes = words.map((w, i) => {
    const angle = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    const radius = 155 + (i % 2 === 0 ? 45 : 10);
    return {
      word: w,
      idx: i,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      outerX: cx + Math.cos(angle) * (maxR + 18),
      outerY: cy + Math.sin(angle) * (maxR + 18),
    };
  });

  const bassBoost = 1 + (spectrum.bass || 0) * 0.03;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full h-full max-w-[1000px] max-h-[600px] flex items-center justify-center">
        <svg
          viewBox="0 0 1000 600"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Base dim spider-web rings */}
          {rings.map((rFrac, rIdx) => {
            const pts = spokeAngles.map(a => {
              const rx = cx + Math.cos(a) * (maxR * rFrac);
              const ry = cy + Math.sin(a) * (maxR * rFrac);
              return `${rx.toFixed(1)},${ry.toFixed(1)}`;
            });
            return (
              <polygon
                key={rIdx}
                points={pts.join(' ')}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
            );
          })}

          {/* Radial web frame spokes */}
          {spokeAngles.map((a, sIdx) => (
            <line
              key={sIdx}
              x1={cx}
              y1={cy}
              x2={cx + Math.cos(a) * maxR}
              y2={cy + Math.sin(a) * maxR}
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="1"
            />
          ))}

          {/* Spun word strands: connect center -> active/past word vertices */}
          {wordNodes.map((n, i) => {
            const reached = i <= activeWordIdx;
            const isActive = i === activeWordIdx;
            const prevNode = i > 0 ? wordNodes[i - 1] : null;
            return (
              <g key={i}>
                {/* Radial strand from center out to word node */}
                <line
                  x1={cx}
                  y1={cy}
                  x2={n.x}
                  y2={n.y}
                  stroke={isActive ? accent : 'rgba(255,255,255,0.45)'}
                  strokeWidth={isActive ? 2 : 1.1}
                  strokeOpacity={reached ? (isActive ? 0.92 : 0.48) : 0.1}
                  style={{ transition: 'stroke-opacity 240ms ease, stroke 240ms ease' }}
                />
                {/* Cross-thread bridging consecutive words */}
                {prevNode && reached && (
                  <line
                    x1={prevNode.x}
                    y1={prevNode.y}
                    x2={n.x}
                    y2={n.y}
                    stroke={accent}
                    strokeWidth={isActive ? 1.6 : 1}
                    strokeOpacity={isActive ? 0.8 : 0.35}
                    style={{ transition: 'stroke-opacity 240ms ease' }}
                  />
                )}
                {/* Node anchor */}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={isActive ? 5.5 : reached ? 3.5 : 2.5}
                  fill={isActive ? '#FFFFFF' : reached ? accent : 'rgba(255,255,255,0.28)'}
                  stroke={isActive ? accent : 'none'}
                  strokeWidth={isActive ? 2.5 : 0}
                  style={{ transition: 'r 200ms ease, fill 200ms ease' }}
                />
              </g>
            );
          })}

          {/* Center hub glow */}
          <circle cx={cx} cy={cy} r={4} fill={accent} fillOpacity={0.85} />
        </svg>

        {/* Positioned word labels along the spun outer strands */}
        {wordNodes.map(n => {
          const isActive = n.idx === activeWordIdx;
          const isPast = n.idx < activeWordIdx;
          return (
            <div
              key={n.idx}
              style={{
                position: 'absolute',
                left: `${(n.x / 1000) * 100}%`,
                top: `${(n.y / 600) * 100}%`,
                transform: `translate(-50%, -140%) scale(${isActive ? bassBoost * 1.12 : 1})`,
                fontSize: isActive ? 'clamp(1.6rem, 3vw, 2.5rem)' : 'clamp(0.95rem, 1.5vw, 1.25rem)',
                fontWeight: isActive ? 800 : 500,
                color: isActive ? '#FFFFFF' : isPast ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.32)',
                textShadow: isActive ? `0 0 22px ${accent}, 0 2px 14px rgba(0,0,0,0.8)` : '0 2px 10px rgba(0,0,0,0.6)',
                whiteSpace: 'nowrap',
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), color 220ms ease, font-size 220ms ease',
              }}
            >
              {n.word.text}
            </div>
          );
        })}
      </div>
    </div>
  );
};
