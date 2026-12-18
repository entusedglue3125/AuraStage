/**
 * ConstellationMode — Verci-inspired "Constellation" celestial star map.
 *
 * "Each line traced as a constellation, star by star."
 * Chunks long lines cleanly (max 6 stars per constellation), uses varied asymmetrical
 * celestial geometries (arcs, Dippers, Orion-like crowns — NEVER a uniform M /\/\ zigzag),
 * draws each star edge continuously via `wordProgress`, and enforces high contrast.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';

interface ConstellationModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface StarPos {
  x: number;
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

/** Generate unique non-zigzag asymmetrical constellation star map in safe center box (x:220..820) */
function computeConstellationStars(count: number, seedStr: string): StarPos[] {
  if (count === 0) return [];
  let s = hashLine(seedStr);
  const rand = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  // Pick one of 3 natural astronomical constellation silhouettes per phrase
  const pattern = s % 3;
  const pts: StarPos[] = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    let x = 235 + t * 560;
    let y = 270;

    if (pattern === 0) {
      // Sweeping celestial arc with asymmetric apex + tail dip
      const arc = Math.sin(t * Math.PI * 1.15) * -135;
      x += (rand() - 0.5) * 65;
      y = 330 + arc + (rand() - 0.5) * 48;
    } else if (pattern === 1) {
      // Ladle / Dipper constellation (rising handle + wide bowl)
      const curve = t < 0.45 ? (0.45 - t) * -170 : Math.sin((t - 0.45) * Math.PI * 1.8) * 115;
      x += (rand() - 0.5) * 55;
      y = 265 + curve + (rand() - 0.5) * 52;
    } else {
      // Spiral / Crown cluster sweeping diagonally from lower-left to upper-right
      const diag = (0.5 - t) * 155;
      const bowl = Math.cos(t * Math.PI * 2) * 55;
      x += (rand() - 0.5) * 70;
      y = 275 + diag + bowl + (rand() - 0.5) * 44;
    }

    pts.push({
      x: Math.max(225, Math.min(820, x)),
      y: Math.max(105, Math.min(435, y)),
    });
  }

  // Pairwise repulsion pass so labels never overlap while keeping safe right margin from Settings
  const minDist = 112;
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
      pts[i].x = Math.max(225, Math.min(820, pts[i].x));
      pts[i].y = Math.max(105, Math.min(435, pts[i].y));
    }
  }
  return pts;
}

function sparklePath(r: number): string {
  const c = r * 0.18;
  return `M 0 ${-r} Q ${c} ${-c} ${r} 0 Q ${c} ${c} 0 ${r} Q ${-c} ${c} ${-r} 0 Q ${-c} ${-c} 0 ${-r} Z`;
}

const UNIT_SPARKLE_PATH = sparklePath(14);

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

  const cleanWords = activeInfo?.cleanWords;
  const cleanActiveIdx = activeInfo?.cleanActiveIdx ?? 0;
  const lineIdx = activeInfo?.lineIdx ?? -1;

  const phrase = useMemo(() => {
    if (!cleanWords) return null;
    return getPhraseWindow(cleanWords, cleanActiveIdx, 6);
  }, [cleanWords, cleanActiveIdx]);

  const stars = useMemo(() => {
    if (lineIdx < 0 || !phrase) return [];
    const key = `${lineIdx}-${phrase.windowIndex}-${phrase.windowWords.map(w => w.text).join(' ')}`;
    return computeConstellationStars(phrase.windowWords.length, key);
  }, [lineIdx, phrase?.windowIndex, cleanWords]);

  if (!activeInfo || !phrase) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-mono">✦</span>
      </div>
    );
  }

  const { wordProgress } = activeInfo;
  const { windowWords: words, localActiveIdx } = phrase;
  const accent = palette.accent || '#A594F9';
  const secondary = palette.secondary || '#D4CBFF';
  const bassBoost = 1 + (spectrum.bass || 0) * 0.02;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-6"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[1060px] aspect-[1000/560] max-h-[82vh] animate-node-enter">
        <svg
          viewBox="0 0 1000 560"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Constellation edges traced progressively star by star */}
          {stars.slice(0, -1).map((p, i) => {
            const q = stars[i + 1];
            const traced = i < localActiveIdx;
            const tracingNow = i === localActiveIdx - 1;
            const reveal = i < localActiveIdx - 1 ? 1 : tracingNow ? Math.min(1, 0.25 + wordProgress * 0.85) : 0;
            const dashOffset = Math.max(0, 1 - reveal);

            return (
              <g key={i}>
                {/* Guide dashed trajectory */}
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={q.x}
                  y2={q.y}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                {/* Soft under-stroke glow for active tracing edge */}
                {traced && tracingNow && (
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={q.x}
                    y2={q.y}
                    stroke={accent}
                    strokeWidth={7}
                    strokeOpacity={0.26}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={dashOffset}
                  />
                )}
                {/* Lit traced constellation line */}
                {traced && (
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={q.x}
                    y2={q.y}
                    stroke={tracingNow ? secondary : accent}
                    strokeWidth={tracingNow ? 2.4 : 1.7}
                    strokeOpacity={tracingNow ? 0.96 : 0.72}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={dashOffset}
                  />
                )}
              </g>
            );
          })}

          {stars.map((pos, i) => {
            const isActive = i === localActiveIdx;
            const isPast = i < localActiveIdx;
            const r = isActive ? 14 + (spectrum.bass || 0) * 2.5 : isPast ? 8.5 : 5.5;
            const starScale = r / 14;
            return (
              <g key={i} transform={`translate(${pos.x}, ${pos.y})`}>
                {isActive && (
                  <circle r={24} fill={accent} fillOpacity={0.28} style={{ filter: 'blur(7px)' }} />
                )}
                <path
                  d={UNIT_SPARKLE_PATH}
                  transform={`scale(${starScale.toFixed(4)})`}
                  fill={isActive ? '#FFFFFF' : isPast ? accent : 'rgba(255,255,255,0.52)'}
                  style={{
                    filter: isActive ? `drop-shadow(0 0 12px ${accent})` : undefined,
                    transition: 'fill 240ms ease',
                  }}
                />
              </g>
            );
          })}
        </svg>

        {words.map((w, i) => {
          const pos = stars[i];
          if (!pos) return null;
          const isActive = i === localActiveIdx;
          const isPast = i < localActiveIdx;
          const baseScale = isActive ? 1.06 : isPast ? 0.56 : 0.52;
          return (
            <div
              key={`${phrase.windowIndex}-${i}`}
              style={{
                position: 'absolute',
                left: `${(pos.x / 1000) * 100}%`,
                top: `${(pos.y / 560) * 100}%`,
                transform: `translate(-50%, 17px) scale(${baseScale.toFixed(3)})`,
                fontSize: 'clamp(1.45rem, 2.7vw, 2.25rem)',
                fontWeight: 800,
                opacity: isActive ? 1 : isPast ? 0.88 : 0.52,
                filter: isActive || isPast ? 'none' : 'blur(0.6px)',
                color: isActive ? '#FFFFFF' : isPast ? '#E2E8F0' : 'rgba(255,255,255,0.68)',
                textShadow: isActive ? `0 0 24px ${accent}, 0 2px 14px rgba(0,0,0,0.9)` : '0 2px 12px rgba(0,0,0,0.8)',
                whiteSpace: 'nowrap',
                transition: 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease, opacity 220ms ease',
                willChange: 'transform, opacity',
              }}
            >
              <span
                className="inline-block"
                style={{
                  transform: `scale(${(isActive ? bassBoost : 1).toFixed(4)}) translateZ(0)`,
                  willChange: isActive ? 'transform' : undefined,
                }}
              >
                {w.text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
