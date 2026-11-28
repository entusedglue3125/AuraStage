/**
 * WebMode — Verci-inspired "Web" organic catenary silk spider-web.
 *
 * "Each line spun into a spider’s web, a strand for every word."
 * Uses curved catenary silk arcs between radial spokes instead of flat polygons,
 * spins active strands smoothly outward using `wordProgress`, and limits phrase
 * windows so words remain spaced clearly around the web.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';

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

  const phrase = useMemo(() => {
    if (!activeInfo) return null;
    return getPhraseWindow(activeInfo.cleanWords, activeInfo.cleanActiveIdx, 8);
  }, [activeInfo]);

  if (!activeInfo || !phrase) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-mono">♪</span>
      </div>
    );
  }

  const { wordProgress } = activeInfo;
  const { windowWords: words, localActiveIdx } = phrase;
  const accent = palette.accent || '#E99E55';
  const secondary = palette.secondary || '#FFD59E';
  const count = words.length;
  const spokeCount = Math.max(7, count);
  const cx = 500;
  const cy = 290;
  const maxR = 225;
  const rings = [0.26, 0.48, 0.72, 0.96];

  const spokeAngles = Array.from({ length: spokeCount }, (_, i) =>
    -Math.PI / 2 + (i / spokeCount) * Math.PI * 2
  );

  const wordNodes = words.map((w, i) => {
    const angle = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    const radius = 152 + (i % 2 === 0 ? 48 : 8);
    return {
      word: w,
      idx: i,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      outerX: cx + Math.cos(angle) * (radius + 32),
      outerY: cy + Math.sin(angle) * (radius + 26),
    };
  });

  const bassBoost = 1 + (spectrum.bass || 0) * 0.02;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-8"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[980px] aspect-[1000/580] max-h-[82vh] flex items-center justify-center">
        <svg
          viewBox="0 0 1000 580"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Curved catenary spider-web spiral arcs (authentic sagging web silk) */}
          {rings.map((rFrac, rIdx) =>
            spokeAngles.map((a0, sIdx) => {
              const a1 = spokeAngles[(sIdx + 1) % spokeAngles.length];
              const r = maxR * rFrac;
              const x0 = cx + Math.cos(a0) * r;
              const y0 = cy + Math.sin(a0) * r;
              const x1 = cx + Math.cos(a1) * r;
              const y1 = cy + Math.sin(a1) * r;
              // Pull control point slightly toward hub to create curved silk catenary sag
              const midX = ((x0 + x1) * 0.5) * 0.94 + cx * 0.06;
              const midY = ((y0 + y1) * 0.5) * 0.94 + cy * 0.06;
              return (
                <path
                  key={`${rIdx}-${sIdx}`}
                  d={`M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`}
                  fill="none"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="1"
                />
              );
            })
          )}

          {/* Base radial web frame spokes */}
          {spokeAngles.map((a, sIdx) => (
            <line
              key={sIdx}
              x1={cx}
              y1={cy}
              x2={cx + Math.cos(a) * maxR}
              y2={cy + Math.sin(a) * maxR}
              stroke="rgba(255,255,255,0.13)"
              strokeWidth="1"
            />
          ))}

          {/* Spun word strands radiating & curving as sung */}
          {wordNodes.map((n, i) => {
            const reached = i <= localActiveIdx;
            const isActive = i === localActiveIdx;
            const prevNode = i > 0 ? wordNodes[i - 1] : null;
            const reveal = i < localActiveIdx ? 1 : isActive ? Math.min(1, 0.28 + wordProgress * 0.8) : 0;

            return (
              <g key={i}>
                {/* Radial strand extending smoothly out to vertex */}
                <line
                  x1={cx}
                  y1={cy}
                  x2={n.x}
                  y2={n.y}
                  stroke={isActive ? accent : secondary}
                  strokeWidth={isActive ? 2.4 : 1.3}
                  strokeOpacity={isActive ? 0.96 : 0.58}
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={reached ? Math.max(0, 1 - reveal) : 1}
                  style={{
                    filter: isActive ? `drop-shadow(0 0 8px ${accent})` : undefined,
                    transition: 'stroke-dashoffset 180ms ease-out, stroke-opacity 220ms ease',
                  }}
                />
                {/* Catenary silk thread connecting consecutive spun vertices */}
                {prevNode && reached && (
                  <path
                    d={`M ${prevNode.x.toFixed(1)} ${prevNode.y.toFixed(1)} Q ${(((prevNode.x + n.x) * 0.5) * 0.9 + cx * 0.1).toFixed(1)} ${(((prevNode.y + n.y) * 0.5) * 0.9 + cy * 0.1).toFixed(1)}, ${n.x.toFixed(1)} ${n.y.toFixed(1)}`}
                    fill="none"
                    stroke={accent}
                    strokeWidth={isActive ? 1.8 : 1.1}
                    strokeOpacity={isActive ? 0.88 : 0.45}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={Math.max(0, 1 - reveal)}
                    style={{ transition: 'stroke-dashoffset 180ms ease-out' }}
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={isActive ? 6 : reached ? 3.8 : 2.5}
                  fill={isActive ? '#FFFFFF' : reached ? accent : 'rgba(255,255,255,0.34)'}
                  stroke={isActive ? accent : 'none'}
                  strokeWidth={isActive ? 2.5 : 0}
                  style={{ transition: 'r 200ms ease-out, fill 220ms ease' }}
                />
              </g>
            );
          })}

          <circle cx={cx} cy={cy} r={4.5} fill={accent} fillOpacity={0.9} />
        </svg>

        {wordNodes.map(n => {
          const isActive = n.idx === localActiveIdx;
          const isPast = n.idx < localActiveIdx;
          const scale = isActive ? bassBoost * 1.06 : isPast ? 0.56 : 0.52;
          return (
            <div
              key={`${phrase.windowIndex}-${n.idx}`}
              style={{
                position: 'absolute',
                left: `${(n.outerX / 1000) * 100}%`,
                top: `${(n.outerY / 580) * 100}%`,
                transform: `translate(-50%, -50%) scale(${scale.toFixed(3)})`,
                fontSize: 'clamp(1.55rem, 2.9vw, 2.4rem)',
                fontWeight: 800,
                opacity: isActive ? 1 : isPast ? 0.88 : 0.52,
                filter: isActive || isPast ? 'none' : 'blur(0.6px)',
                color: isActive ? '#FFFFFF' : isPast ? '#E2E8F0' : 'rgba(255,255,255,0.68)',
                textShadow: isActive ? `0 0 22px ${accent}, 0 2px 14px rgba(0,0,0,0.85)` : '0 2px 10px rgba(0,0,0,0.75)',
                whiteSpace: 'nowrap',
                transition: 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease, opacity 220ms ease, filter 220ms ease',
                willChange: 'transform, opacity',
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
