/**
 * BranchesMode — Verci-inspired "Branches" organic self-drawing motion scene.
 *
 * Includes viewport bounds clamping and dynamic spring camera recentering on the
 * active word node so long words or edge nodes never clip across narrow or wide displays.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';
import { lerp, strokeReveal, travelFraction, wordActivation } from '../../services/wordMotion';
import { computeBranchCameraOffset } from '../../services/viewportBounds';
import { isLightCanvas } from '../../services/typography';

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

export const BranchesMode: React.FC<BranchesModeProps> = React.memo(({
  lines,
  currentTimeMs,
  palette,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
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


  // Camera offset for every node; the live camera glides between consecutive nodes
  // in lock-step with the vocals (no spring lag).
  const cameras = useMemo(() => {
    if (!branchGeom || !phrase) return [];
    const pts = branchGeom.spinePoints.map((pt, i) => ({
      x: pt.tipX,
      y: pt.tipY,
      label: phrase.windowWords[i]?.text || '',
    }));
    return pts.map((_, idx) =>
      computeBranchCameraOffset({
        points: pts,
        activeIdx: idx,
        logicalWidth: 1000,
        logicalHeight: 520,
        containerWidth: boxSize.w,
        containerHeight: boxSize.h,
      }),
    );
  }, [branchGeom, phrase?.windowIndex, cleanWords, boxSize.w, boxSize.h]);

  if (!activeInfo || !phrase || !branchGeom || cameras.length === 0) {
    return (
      <div ref={hostRef} className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-mono">♪</span>
      </div>
    );
  }

  const { wordProgress } = activeInfo;
  const { windowWords: words, localActiveIdx } = phrase;
  const lightBg = isLightCanvas(palette);
  const n = Math.max(1, words.length);
  const branchAccent = palette.accent || '#74C883';
  const branchSub = palette.secondary || (lightBg ? '#4B5563' : '#9BE5A8');

  // Continuous timeline position: node i is reached exactly when word i starts
  const g = localActiveIdx + wordProgress;
  const drawProgress = n <= 1 ? 0.85 : 0.08 + (Math.min(g, n - 1) / Math.max(1, n - 0.35)) * 0.84;
  const trunkOffset = Math.max(0, 1 - Math.min(1, drawProgress));

  const curWord = words[localActiveIdx];
  const wordDur = curWord ? Math.max(120, curWord.end_ms - curWord.start_ms) : 300;
  const camT = localActiveIdx < n - 1 ? travelFraction(wordProgress, wordDur, 320) : 0;
  const camA = cameras[Math.min(localActiveIdx, cameras.length - 1)];
  const camB = cameras[Math.min(localActiveIdx + 1, cameras.length - 1)];
  const camX = lerp(camA.cameraX, camB.cameraX, camT);
  const camY = lerp(camA.cameraY, camB.cameraY, camT);
  const camScale = lerp(camA.safeScale, camB.safeScale, camT);

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 flex items-center justify-center px-8 sm:px-14 select-none pointer-events-none overflow-hidden"
      style={{ zIndex: 10 }}
    >
      <div
        className="relative w-full max-w-[1060px] aspect-[1000/520] max-h-[82vh]"
        style={{
          transform: `translate3d(${camX.toFixed(2)}px, ${camY.toFixed(2)}px, 0) scale(${camScale.toFixed(4)})`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        <svg viewBox="0 0 1000 520" className="w-full h-full" style={{ overflow: 'visible' }} aria-hidden="true">
          <defs>
            <radialGradient id="branch-node-glow">
              <stop offset="0%" stopColor={branchAccent} stopOpacity="0.6" />
              <stop offset="100%" stopColor={branchAccent} stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle guide stem */}
          <path d={branchGeom.fullPath} fill="none" stroke={lightBg ? 'rgba(17,17,17,0.18)' : 'rgba(255,255,255,0.16)'} strokeWidth="1.8" strokeLinecap="round" />

          {/* Soft glow under-stroke (lightweight, no per-frame SVG filter) */}
          <path
            d={branchGeom.fullPath}
            fill="none"
            stroke={branchAccent}
            strokeWidth="5"
            strokeOpacity={0.16}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset={trunkOffset}
          />

          {/* Continuously self-drawing vine trunk */}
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

          {/* Twigs finish growing exactly as their word starts */}
          {branchGeom.spinePoints.map((pt, i) => {
            const a = wordActivation(g - i);
            const reveal = strokeReveal(g, i);
            const reached = g >= i;
            const twigPath = `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)} Q ${pt.bendX.toFixed(1)} ${pt.bendY.toFixed(1)}, ${pt.tipX.toFixed(1)} ${pt.tipY.toFixed(1)}`;
            return (
              <g key={i}>
                <path
                  d={twigPath}
                  fill="none"
                  stroke={a > 0.5 ? palette.text : reached ? branchSub : lightBg ? 'rgba(17,17,17,0.18)' : 'rgba(255,255,255,0.16)'}
                  strokeWidth={lerp(1.6, 2.4, a)}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={1 - reveal}
                />
                <circle cx={pt.x} cy={pt.y} r={lerp(3, 4.5, a)} fill={reached ? branchAccent : lightBg ? 'rgba(17,17,17,0.3)' : 'rgba(255,255,255,0.28)'} />
                {a > 0.02 && <circle cx={pt.tipX} cy={pt.tipY} r={26} fill="url(#branch-node-glow)" fillOpacity={a} />}
                <circle
                  cx={pt.tipX}
                  cy={pt.tipY}
                  r={lerp(reached ? 4.8 : 3.2, 7.5, a)}
                  fill={a > 0.5 ? palette.text : reached ? branchAccent : lightBg ? 'rgba(17,17,17,0.3)' : 'rgba(255,255,255,0.28)'}
                  stroke={branchAccent}
                  strokeWidth={3 * a}
                />
              </g>
            );
          })}
        </svg>

        {words.map((w, i) => {
          const pt = branchGeom.spinePoints[i];
          if (!pt) return null;
          const d = g - i;
          const a = wordActivation(d);
          const isPast = d >= 1;
          const labelYOffset = pt.above ? '-140%' : '38%';
          // Keep edge labels anchored safely inward so long words never clip horizontally
          const edgeAnchorPct = pt.tipX < 260 ? '-28%' : pt.tipX > 740 ? '-72%' : '-50%';
          const scale = lerp(isPast ? 0.58 : 0.54, 1.05, a);
          const opacity = lerp(isPast ? 0.88 : 0.54, 1, a);

          const isNearActive = a > 0.02 || (d >= -0.4 && d <= 1.2);

          return (
            <div
              key={`${phrase.windowIndex}-${i}`}
              style={{
                position: 'absolute',
                left: `${(pt.tipX / 1000) * 100}%`,
                top: `${(pt.tipY / 520) * 100}%`,
                transform: `translate(${edgeAnchorPct}, ${labelYOffset}) scale(${scale.toFixed(4)})`,
                fontSize: 'clamp(1.55rem, 2.8vw, 2.35rem)',
                fontWeight: 800,
                opacity,
                color: a > 0.5 ? palette.text : isPast ? branchSub : lightBg ? 'rgba(17,17,17,0.58)' : 'rgba(255,255,255,0.68)',
                textShadow: a > 0.5
                  ? lightBg ? `0 0 10px ${branchAccent}33` : `0 0 12px ${branchAccent}66`
                  : lightBg ? 'none' : '0 2px 10px rgba(0,0,0,0.72)',
                whiteSpace: 'nowrap',
                willChange: isNearActive ? 'transform, opacity' : 'auto',
              }}
            >
              {w.text}
            </div>
          );
        })}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.lines === next.lines &&
  prev.currentTimeMs === next.currentTimeMs &&
  prev.palette === next.palette
);
