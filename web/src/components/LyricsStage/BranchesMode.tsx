/**
 * BranchesMode — Verci-inspired "Branches" motion scene.
 *
 * "A line draws itself, and each word lights a node on it."
 * Generates a unique organic cubic-Bezier vine path per lyric line that
 * smoothly draws itself left-to-right via SVG strokeDashoffset, branching out
 * to illuminate each word node as it is sung.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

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

  const branchGeom = useMemo(() => {
    if (!activeInfo) return null;
    const words = activeInfo.line.words;
    const n = words.length;
    const seed = { v: hashSeed(activeInfo.line.text || `line-${activeInfo.lineIdx}`) };
    const startX = 210;
    const endX = 930;
    const cy = 260;

    const spinePoints: BranchPoint[] = [];
    for (let i = 0; i < n; i++) {
      const t = n <= 1 ? 0.5 : i / (n - 1);
      const x = startX + t * (endX - startX);
      const wave = (nextRand(seed) - 0.5) * 86 + Math.sin(t * Math.PI * 1.6) * 42;
      const y = cy + wave;
      const above = i % 2 === 0;
      const twigLen = 46 + nextRand(seed) * 38;
      const tipX = x + (nextRand(seed) - 0.35) * 26;
      const tipY = y + (above ? -twigLen : twigLen);
      spinePoints.push({ x, y, tipX, tipY, above });
    }

    const fullPath = buildSplinePath([
      { x: 165, y: cy },
      ...spinePoints.map(p => ({ x: p.x, y: p.y })),
      { x: 976, y: cy + (spinePoints[n - 1]?.y ? (spinePoints[n - 1].y - cy) * 0.4 : 0) },
    ]);

    return { spinePoints, fullPath };
  }, [activeInfo?.line.text, activeInfo?.lineIdx]);

  if (!activeInfo || !branchGeom) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/20 text-sm tracking-[0.3em] uppercase font-mono">♪ — ♪</span>
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  const words = line.words;
  const n = Math.max(1, words.length);
  const branchAccent = palette.accent || '#74C883';
  const branchSub = palette.secondary || '#126646';
  const drawProgress = n <= 1 ? 0.85 : 0.1 + (activeWordIdx / (n - 1)) * 0.82;
  const bassGlow = 1 + (spectrum.bass || 0) * 0.03;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center px-8 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[1060px] h-[520px]">
        <svg
          viewBox="0 0 1000 520"
          className="w-full h-full"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          {/* Dim guide trunk */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Self-drawing luminous trunk */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke={branchAccent}
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={Math.max(0, 1 - drawProgress)}
            style={{
              filter: `drop-shadow(0 0 8px ${branchAccent}88)`,
              transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Organic curved twigs branching to each word node */}
          {branchGeom.spinePoints.map((pt, i) => {
            const reached = i <= activeWordIdx;
            const isActive = i === activeWordIdx;
            const ctrlY = (pt.y + pt.tipY) / 2;
            const twigPath = `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)} Q ${pt.x.toFixed(1)} ${ctrlY.toFixed(1)}, ${pt.tipX.toFixed(1)} ${pt.tipY.toFixed(1)}`;
            return (
              <g key={i}>
                <path
                  d={twigPath}
                  fill="none"
                  stroke={isActive ? branchAccent : reached ? branchSub : 'rgba(255,255,255,0.12)'}
                  strokeWidth={isActive ? 2.4 : 1.5}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={reached ? 0 : 1}
                  style={{
                    transition: 'stroke-dashoffset 240ms cubic-bezier(0.16, 1, 0.3, 1), stroke 220ms ease',
                  }}
                />
                {/* Junction dot on main stem */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 4.5 : 3}
                  fill={reached ? branchAccent : 'rgba(255,255,255,0.2)'}
                />
                {/* Blooming node at twig tip */}
                <circle
                  cx={pt.tipX}
                  cy={pt.tipY}
                  r={isActive ? 7 : reached ? 4.5 : 3}
                  fill={isActive ? '#FFFFFF' : reached ? branchAccent : 'rgba(255,255,255,0.18)'}
                  stroke={isActive ? branchAccent : 'none'}
                  strokeWidth={isActive ? 3 : 0}
                  style={{
                    filter: isActive ? `drop-shadow(0 0 10px ${branchAccent})` : undefined,
                    transition: 'r 220ms ease-out, fill 220ms ease',
                  }}
                />
              </g>
            );
          })}
        </svg>

        {/* Word labels positioned cleanly outside each blooming twig tip */}
        {words.map((w, i) => {
          const pt = branchGeom.spinePoints[i];
          if (!pt) return null;
          const isActive = i === activeWordIdx;
          const isPast = i < activeWordIdx;
          const labelYOffset = pt.above ? '-135%' : '35%';

          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: `${(pt.tipX / 1000) * 100}%`,
                top: `${(pt.tipY / 520) * 100}%`,
                transform: `translate(-50%, ${labelYOffset}) scale(${isActive ? bassGlow * 1.12 : 1})`,
                fontSize: isActive ? 'clamp(1.5rem, 2.8vw, 2.35rem)' : 'clamp(0.95rem, 1.5vw, 1.25rem)',
                fontWeight: isActive ? 800 : 500,
                color: isActive ? '#FFFFFF' : isPast ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.28)',
                textShadow: isActive ? `0 0 22px ${branchAccent}aa, 0 2px 12px rgba(0,0,0,0.8)` : '0 2px 10px rgba(0,0,0,0.5)',
                whiteSpace: 'nowrap',
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), color 220ms ease, font-size 220ms ease',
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
