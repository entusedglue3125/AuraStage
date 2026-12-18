/**
 * BranchesMode — Verci-inspired "Branches" organic self-drawing motion scene.
 *
 * Includes viewport bounds clamping and dynamic spring camera recentering on the
 * active word node so long words or edge nodes never clip across narrow or wide displays.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';
import { useCameraSpringRef } from '../../services/motionRuntime';
import { computeBranchCameraOffset } from '../../services/viewportBounds';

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
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 1060, h: 520 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      setBoxSize({
        w: Math.max(300, el.clientWidth || 1060),
        h: Math.max(240, el.clientHeight || 520),
      });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const branchGeom = useMemo(() => {
    if (lineIdx < 0 || !phrase) return null;
    const words = phrase.windowWords;
    const n = words.length;
    const seedKey = `${lineIdx}-${phrase.windowIndex}-${words.map(w => w.text).join(' ')}`;
    const seed = { v: hashSeed(seedKey) };

    // Keep botanical spine cleanly inset inside logical SVG coordinates
    const startX = 200;
    const endX = 800;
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
      const dirX = 18 + nextRand(seed) * 26;
      const tipX = Math.max(150, Math.min(845, x + dirX));
      const tipY = Math.max(75, Math.min(445, y + (above ? -twigLen : twigLen)));
      const bendX = x + dirX * 0.25;
      const bendY = (y + tipY) * 0.5;
      spinePoints.push({ x, y, tipX, tipY, bendX, bendY, above });
    }

    const fullPath = buildSplinePath([
      { x: 145, y: startY + 35 },
      ...spinePoints.map(p => ({ x: p.x, y: p.y })),
      { x: Math.min(875, (spinePoints[n - 1]?.x ?? 800) + 45), y: endY - 12 },
    ]);

    return { spinePoints, fullPath };
  }, [lineIdx, phrase?.windowIndex, cleanWords]);

  const cameraTarget = useMemo(() => {
    if (!branchGeom || !phrase) return { cameraX: 0, cameraY: 0, safeScale: 1 };
    const pts = branchGeom.spinePoints.map((pt, i) => ({
      x: pt.tipX,
      y: pt.tipY,
      label: phrase.windowWords[i]?.text || '',
    }));
    return computeBranchCameraOffset({
      points: pts,
      activeIdx: phrase.localActiveIdx,
      logicalWidth: 1000,
      logicalHeight: 520,
      containerWidth: boxSize.w,
      containerHeight: boxSize.h,
    });
  }, [branchGeom, phrase?.windowIndex, phrase?.localActiveIdx, cleanWords, boxSize.w, boxSize.h]);

  useCameraSpringRef(
    cameraRef,
    cameraTarget.cameraX,
    cameraTarget.cameraY,
    cameraTarget.safeScale,
  );

  if (!activeInfo || !phrase || !branchGeom) {
    return (
      <div ref={hostRef} className="absolute inset-0 flex items-center justify-center pointer-events-none">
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
  const trunkOffset = Math.max(0, 1 - Math.min(1, drawProgress));
  const bassGlow = 1 + (spectrum.bass || 0) * 0.02;

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 flex items-center justify-center px-8 sm:px-14 select-none pointer-events-none overflow-hidden"
      style={{ zIndex: 10 }}
    >
      <div
        ref={cameraRef}
        className="relative w-full max-w-[1060px] aspect-[1000/520] max-h-[82vh]"
        style={{
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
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

          {/* Soft glow under-stroke (avoids expensive per-frame SVG drop-shadow filter) */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke={branchAccent}
            strokeWidth="10"
            strokeOpacity={0.22}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={trunkOffset}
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
            strokeDashoffset={trunkOffset}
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
                  stroke={isActive ? palette.text : reached ? branchSub : 'rgba(255,255,255,0.16)'}
                  strokeWidth={isActive ? 2.4 : 1.6}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={Math.max(0, 1 - twigReveal)}
                  style={{
                    transition: 'stroke 240ms ease',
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
                  fill={isActive ? palette.text : reached ? branchAccent : 'rgba(255,255,255,0.28)'}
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
          // Keep edge labels anchored safely inward so long words never clip horizontally
          const edgeAnchorPct = pt.tipX < 260 ? '-28%' : pt.tipX > 740 ? '-72%' : '-50%';
          const baseScale = isActive ? 1.05 : isPast ? 0.58 : 0.54;

          return (
            <div
              key={`${phrase.windowIndex}-${i}`}
              style={{
                position: 'absolute',
                left: `${(pt.tipX / 1000) * 100}%`,
                top: `${(pt.tipY / 520) * 100}%`,
                transform: `translate(${edgeAnchorPct}, ${labelYOffset}) scale(${baseScale.toFixed(3)})`,
                fontSize: 'clamp(1.55rem, 2.8vw, 2.35rem)',
                fontWeight: 800,
                opacity: isActive ? 1 : isPast ? 0.88 : 0.54,
                filter: isActive || isPast ? 'none' : 'blur(0.6px)',
                color: isActive ? palette.text : isPast ? branchSub : 'rgba(255,255,255,0.68)',
                textShadow: isActive
                  ? `0 0 24px ${branchAccent}, 0 2px 14px rgba(0,0,0,0.85)`
                  : '0 2px 12px rgba(0,0,0,0.75)',
                whiteSpace: 'nowrap',
                transition: 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease, opacity 220ms ease',
                willChange: 'transform, opacity',
              }}
            >
              <span
                className="inline-block"
                style={{
                  transform: `scale(${(isActive ? bassGlow : 1).toFixed(4)}) translateZ(0)`,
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
