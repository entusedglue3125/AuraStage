/**
 * BranchesMode — Verci-inspired "Branches" organic self-drawing motion scene.
 *
 * "A line draws itself, and each word lights a node on it."
 * Splits long lines into clean 6-word botanical phrases inside safe center bounds
 * (avoiding turntable & right Settings clipping), grows an ascending organic vine
 * smoothly using continuous fractional `windowProgress`, and pairs crisp white typography.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';

interface BranchesModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface BranchPoint {
  x: number;
  y: number;
  tipX: number;
  tipY: number;
  bendX: number;
  bendY: number;
  above: boolean;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextRand(seedRef: { v: number }): number {
  seedRef.v = (Math.imul(1664525, seedRef.v) + 1013904223) >>> 0;
  return seedRef.v / 0xffffffff;
}

function buildSplinePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const BranchesMode: React.FC<BranchesModeProps> = ({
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
    return getPhraseWindow(activeInfo.cleanWords, activeInfo.cleanActiveIdx, 6);
  }, [activeInfo]);

  const branchGeom = useMemo(() => {
    if (!activeInfo || !phrase) return null;
    const words = phrase.windowWords;
    const n = words.length;
    const seedKey = `${activeInfo.lineIdx}-${phrase.windowIndex}-${words.map(w => w.text).join(' ')}`;
    const seed = { v: hashSeed(seedKey) };

    // Safe center bounds: clears turntable (left) and Settings drawer (right)
    const startX = 225;
    const endX = 825;
    const startY = 345;
    const endY = 205;

    const spinePoints: BranchPoint[] = [];
    for (let i = 0; i < n; i++) {
      const t = n <= 1 ? 0.5 : i / (n - 1);
      const x = startX + t * (endX - startX);
      const arch = Math.sin(t * Math.PI) * -45 + (nextRand(seed) - 0.5) * 44;
      const y = startY + t * (endY - startY) + arch;
      const above = i % 2 === 0;
      const twigLen = 46 + nextRand(seed) * 32;
      const dirX = 22 + nextRand(seed) * 28; // Branches curve gracefully forward
      const tipX = Math.min(860, x + dirX);
      const tipY = y + (above ? -twigLen : twigLen);
      const bendX = x + dirX * 0.25;
      const bendY = (y + tipY) * 0.5;
      spinePoints.push({ x, y, tipX, tipY, bendX, bendY, above });
    }

    const fullPath = buildSplinePath([
      { x: 165, y: startY + 35 },
      ...spinePoints.map(p => ({ x: p.x, y: p.y })),
      { x: Math.min(890, (spinePoints[n - 1]?.x ?? 825) + 45), y: endY - 12 },
    ]);

    return { spinePoints, fullPath };
  }, [activeInfo?.lineIdx, phrase?.windowIndex, phrase?.windowWords.length]);

  if (!activeInfo || !phrase || !branchGeom) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-mono">♪</span>
      </div>
    );
  }

  const { wordProgress } = activeInfo;
  const { windowWords: words, localActiveIdx } = phrase;
  const n = Math.max(1, words.length);
  const branchAccent = palette.accent || '#74C883';
  const branchSub = palette.secondary || '#9BE5A8';

  // Smooth continuous branch drawing across nodes using fractional wordProgress
  const continuousNodePos = localActiveIdx + wordProgress * 0.85;
  const drawProgress = n <= 1 ? 0.85 : 0.08 + (continuousNodePos / Math.max(1, n - 0.35)) * 0.84;
  const bassGlow = 1 + (spectrum.bass || 0) * 0.02;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center px-6 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[1060px] h-[520px] animate-node-enter">
        <svg
          viewBox="0 0 1000 520"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Subtle guide stem */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Smooth continuously self-drawing vine trunk */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke={branchAccent}
            strokeWidth="3.2"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={Math.max(0, 1 - Math.min(1, drawProgress))}
            style={{
              filter: `drop-shadow(0 0 10px ${branchAccent}99)`,
              transition: 'stroke-dashoffset 140ms linear',
            }}
          />

          {/* Curving botanical twigs & glowing word nodes */}
          {branchGeom.spinePoints.map((pt, i) => {
            const reached = i <= localActiveIdx;
            const isActive = i === localActiveIdx;
            const twigPath = `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)} Q ${pt.bendX.toFixed(1)} ${pt.bendY.toFixed(1)}, ${pt.tipX.toFixed(1)} ${pt.tipY.toFixed(1)}`;
            const twigReveal = i < localActiveIdx ? 1 : isActive ? Math.min(1, 0.25 + wordProgress * 0.85) : 0;

            return (
              <g key={i}>
                <path
                  d={twigPath}
                  fill="none"
                  stroke={isActive ? '#FFFFFF' : reached ? branchSub : 'rgba(255,255,255,0.16)'}
                  strokeWidth={isActive ? 2.4 : 1.6}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={Math.max(0, 1 - twigReveal)}
                  style={{
                    transition: 'stroke-dashoffset 180ms ease-out, stroke 240ms ease',
                  }}
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 4.5 : 3}
                  fill={reached ? branchAccent : 'rgba(255,255,255,0.28)'}
                />
                <circle
                  cx={pt.tipX}
                  cy={pt.tipY}
                  r={isActive ? 7.5 : reached ? 4.8 : 3.2}
                  fill={isActive ? '#FFFFFF' : reached ? branchAccent : 'rgba(255,255,255,0.28)'}
                  stroke={isActive ? branchAccent : 'none'}
                  strokeWidth={isActive ? 3 : 0}
                  style={{
                    filter: isActive ? `drop-shadow(0 0 12px ${branchAccent})` : undefined,
                    transition: 'r 200ms ease-out, fill 220ms ease',
                  }}
                />
              </g>
            );
          })}
        </svg>

        {words.map((w, i) => {
          const pt = branchGeom.spinePoints[i];
          if (!pt) return null;
          const isActive = i === localActiveIdx;
          const isPast = i < localActiveIdx;
          const labelYOffset = pt.above ? '-140%' : '38%';
          const scale = isActive ? bassGlow * 1.05 : isPast ? 0.58 : 0.54;

          return (
            <div
              key={`${phrase.windowIndex}-${i}`}
              style={{
                position: 'absolute',
                left: `${(pt.tipX / 1000) * 100}%`,
                top: `${(pt.tipY / 520) * 100}%`,
                transform: `translate(-50%, ${labelYOffset}) scale(${scale.toFixed(3)})`,
                fontSize: 'clamp(1.55rem, 2.8vw, 2.35rem)',
                fontWeight: 800,
                opacity: isActive ? 1 : isPast ? 0.88 : 0.54,
                filter: isActive || isPast ? 'none' : 'blur(0.6px)',
                color: isActive ? '#FFFFFF' : isPast ? '#E2E8F0' : 'rgba(255,255,255,0.68)',
                textShadow: isActive
                  ? `0 0 24px ${branchAccent}, 0 2px 14px rgba(0,0,0,0.85)`
                  : '0 2px 12px rgba(0,0,0,0.75)',
                whiteSpace: 'nowrap',
                transition: 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease, opacity 220ms ease, filter 220ms ease',
                willChange: 'transform, opacity',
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
