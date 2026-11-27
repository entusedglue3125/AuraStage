/**
 * ConstellationMode — Verci-inspired "Constellation" celestial star-map.
 *
 * "Each line traced as a constellation, star by star."
 * Generates an organic 2D star pattern per line (using repulsion relaxation so
 * labels never collide) and traces glowing constellation edges star-by-star
 * with crisp 4-point sparkles as words are sung.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

interface ConstellationModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface StarPos {
  x: number; // px in 1000x560 coordinate box
  y: number;
}

function hashLine(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Generate organic non-overlapping star map in 1000x560 canvas */
function computeConstellationStars(count: number, seedStr: string): StarPos[] {
  if (count === 0) return [];
  let s = hashLine(seedStr);
  const rand = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  // Start with gentle left-to-right sweep + vertical constellation variance, clear of left turntable
  const pts: StarPos[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = 230 + t * 680 + (rand() - 0.5) * 70;
    const bandOffset = (i % 2 === 0 ? -1 : 1) * (45 + rand() * 120);
    const y = Math.max(90, Math.min(460, 275 + bandOffset + (rand() - 0.5) * 60));
    pts.push({ x, y });
  }

  // Pairwise repulsion passes so no two stars or word labels collide
  const minDist = 115;
  for (let pass = 0; pass < 14; pass++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dy = pts[j].y - pts[i].y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.45;
          const nx = dx / dist;
          const ny = dy / dist;
          pts[i].x -= nx * push;
          pts[i].y -= ny * push;
          pts[j].x += nx * push;
          pts[j].y += ny * push;
        }
      }
      pts[i].x = Math.max(210, Math.min(920, pts[i].x));
      pts[i].y = Math.max(90, Math.min(470, pts[i].y));
    }
  }
  return pts;
}

/** Four-point diamond sparkle SVG path centered at 0,0 */
function sparklePath(r: number): string {
  const c = r * 0.18;
  return `M 0 ${-r} Q ${c} ${-c} ${r} 0 Q ${c} ${c} 0 ${r} Q ${-c} ${c} ${-r} 0 Q ${-c} ${-c} 0 ${-r} Z`;
}

export const ConstellationMode: React.FC<ConstellationModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const stars = useMemo(() => {
    if (!activeInfo) return [];
    return computeConstellationStars(
      activeInfo.line.words.length,
      activeInfo.line.text || `l-${activeInfo.lineIdx}`
    );
  }, [activeInfo?.line.text, activeInfo?.lineIdx]);

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/25 text-sm tracking-[0.3em] uppercase font-mono">✦</span>
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const words = line.words;
  const accent = palette.accent || '#9E8DF2';
  const bassBoost = 1 + (spectrum.bass || 0) * 0.03;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-6"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[1060px] h-[560px]">
        <svg
          viewBox="0 0 1000 560"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Guide constellation lines (very faint cosmic blueprint for unvisited edges) */}
          {stars.slice(0, -1).map((p, i) => {
            const q = stars[i + 1];
            const traced = i < activeWordIdx;
            const currentEdge = i === activeWordIdx - 1;
            return (
              <g key={i}>
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={q.x}
                  y2={q.y}
                  stroke={traced ? accent : 'rgba(255,255,255,0.16)'}
                  strokeWidth={currentEdge ? 2 : traced ? 1.4 : 0.9}
                  strokeDasharray={traced ? undefined : '4 6'}
                  strokeOpacity={traced ? (currentEdge ? 0.95 : 0.62) : 0.28}
                  style={{
                    filter: currentEdge ? `drop-shadow(0 0 8px ${accent})` : undefined,
                    transition: 'stroke-opacity 320ms ease, stroke 320ms ease',
                  }}
                />
              </g>
            );
          })}

          {/* 4-point star sparkles at each word vertex */}
          {stars.map((pos, i) => {
            const isActive = i === activeWordIdx;
            const isPast = i < activeWordIdx;
            const r = isActive ? 14 + (spectrum.bass || 0) * 3 : isPast ? 8.5 : 5;
            return (
              <g key={i} transform={`translate(${pos.x}, ${pos.y})`}>
                {isActive && (
                  <circle
                    r={22}
                    fill={accent}
                    fillOpacity={0.22}
                    style={{ filter: 'blur(6px)' }}
                  />
                )}
                <path
                  d={sparklePath(r)}
                  fill={isActive ? '#FFFFFF' : isPast ? accent : 'rgba(255,255,255,0.38)'}
                  style={{
                    filter: isActive ? `drop-shadow(0 0 12px ${accent})` : undefined,
                    transition: 'fill 260ms ease',
                  }}
                />
              </g>
            );
          })}
        </svg>

        {/* Word labels anchored neatly below each star */}
        {words.map((w, i) => {
          const pos = stars[i];
          if (!pos) return null;
          const isActive = i === activeWordIdx;
          const isPast = i < activeWordIdx;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: `${(pos.x / 1000) * 100}%`,
                top: `${(pos.y / 560) * 100}%`,
                transform: `translate(-50%, 16px) scale(${isActive ? bassBoost * 1.1 : 1})`,
                fontSize: isActive ? 'clamp(1.45rem, 2.7vw, 2.25rem)' : 'clamp(0.92rem, 1.4vw, 1.15rem)',
                fontWeight: isActive ? 800 : 500,
                color: isActive ? '#FFFFFF' : isPast ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.28)',
                textShadow: isActive ? `0 0 22px ${accent}, 0 2px 14px rgba(0,0,0,0.85)` : '0 2px 10px rgba(0,0,0,0.7)',
                whiteSpace: 'nowrap',
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), color 240ms ease, font-size 220ms ease',
              }}
            >
              {w.text}
            </div>
          );
        })}
      </div>
    </div>
  );
};
