/**
 * WebMode — organic catenary silk spider-web.
 *
 * "Each line spun into a spider's web, a strand for every word."
 * All strand reveals / node sizes / label emphasis are pure functions of the continuous
 * timeline position `g = localActiveIdx + wordProgress`: strand `i` finishes drawing exactly
 * when word `i` starts. No CSS transitions or SVG filters, so nothing lags the vocals.
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';
import { lerp, strokeReveal, wordActivation } from '../../services/wordMotion';

interface WebModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

const CX = 500;
const CY = 290;
const MAX_R = 225;

const WebFrame = React.memo<{ catenaryPaths: { key: string; d: string }[]; spokeAngles: number[]; lightBg: boolean }>(
  ({ catenaryPaths, spokeAngles, lightBg }) => (
    <g>
      {catenaryPaths.map(arc => (
        <path
          key={arc.key}
          d={arc.d}
          fill="none"
          stroke={lightBg ? 'rgba(17,17,17,0.18)' : 'rgba(255,255,255,0.18)'}
          strokeWidth="1"
        />
      ))}
      {spokeAngles.map((a, sIdx) => (
        <line
          key={sIdx}
          x1={CX}
          y1={CY}
          x2={CX + Math.cos(a) * MAX_R}
          y2={CY + Math.sin(a) * MAX_R}
          stroke={lightBg ? 'rgba(17,17,17,0.14)' : 'rgba(255,255,255,0.13)'}
          strokeWidth="1"
        />
      ))}
    </g>
  ),
);

export const WebMode: React.FC<WebModeProps> = React.memo(({ lines, currentTimeMs, palette }) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const cleanWords = activeInfo?.cleanWords;
  const cleanActiveIdx = activeInfo?.cleanActiveIdx ?? 0;
  const lineIdx = activeInfo?.lineIdx ?? -1;

  const phrase = useMemo(() => {
    if (!cleanWords) return null;
    return getPhraseWindow(cleanWords, cleanActiveIdx, 8);
  }, [cleanWords, cleanActiveIdx]);

  const webGeom = useMemo(() => {
    if (!phrase) return null;
    const words = phrase.windowWords;
    const count = words.length;
    const spokeCount = Math.max(7, count);
    const rings = [0.26, 0.48, 0.72, 0.96];

    const spokeAngles = Array.from({ length: spokeCount }, (_, i) =>
      -Math.PI / 2 + (i / spokeCount) * Math.PI * 2
    );

    const catenaryPaths: { key: string; d: string }[] = [];
    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const r = MAX_R * rings[rIdx];
      for (let sIdx = 0; sIdx < spokeAngles.length; sIdx++) {
        const a0 = spokeAngles[sIdx];
        const a1 = spokeAngles[(sIdx + 1) % spokeAngles.length];
        const x0 = CX + Math.cos(a0) * r;
        const y0 = CY + Math.sin(a0) * r;
        const x1 = CX + Math.cos(a1) * r;
        const y1 = CY + Math.sin(a1) * r;
        const midX = ((x0 + x1) * 0.5) * 0.94 + CX * 0.06;
        const midY = ((y0 + y1) * 0.5) * 0.94 + CY * 0.06;
        catenaryPaths.push({
          key: `${rIdx}-${sIdx}`,
          d: `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`,
        });
      }
    }

    const wordNodes = words.map((w, i) => {
      const angle = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      const radius = 152 + (i % 2 === 0 ? 48 : 8);
      const x = CX + Math.cos(angle) * radius;
      const y = CY + Math.sin(angle) * radius;
      return {
        word: w,
        idx: i,
        x,
        y,
        outerX: CX + Math.cos(angle) * (radius + 32),
        outerY: CY + Math.sin(angle) * (radius + 26),
      };
    });

    const threads = wordNodes.map((n, i) => {
      if (i === 0) return '';
      const p = wordNodes[i - 1];
      return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} Q ${(((p.x + n.x) * 0.5) * 0.9 + CX * 0.1).toFixed(1)} ${(((p.y + n.y) * 0.5) * 0.9 + CY * 0.1).toFixed(1)}, ${n.x.toFixed(1)} ${n.y.toFixed(1)}`;
    });

    return { spokeAngles, catenaryPaths, wordNodes, threads };
  }, [lineIdx, phrase?.windowIndex, cleanWords]);

  if (!activeInfo || !phrase || !webGeom) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-white/40 text-sm tracking-[0.3em] uppercase font-mono">♪</span>
      </div>
    );
  }

  const { wordProgress } = activeInfo;
  const { localActiveIdx } = phrase;
  const { spokeAngles, catenaryPaths, wordNodes, threads } = webGeom;
  const lightBg = isLightCanvas(palette);
  const accent = palette.accent || '#E99E55';
  const secondary = palette.secondary || (lightBg ? '#4B5563' : '#FFD59E');
  const activeText = palette.text || (lightBg ? '#111111' : '#FFFFFF');
  const g = localActiveIdx + wordProgress;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-8"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[980px] aspect-[1000/580] max-h-[82vh] flex items-center justify-center">
        <svg viewBox="0 0 1000 580" className="w-full h-full" style={{ overflow: 'visible' }} aria-hidden="true">
          <WebFrame catenaryPaths={catenaryPaths} spokeAngles={spokeAngles} lightBg={lightBg} />

          {wordNodes.map((n, i) => {
            const a = wordActivation(g - i);
            const reveal = strokeReveal(g, i);
            const dashOffset = 1 - reveal;
            return (
              <g key={i}>
                {a > 0.2 && (
                  <line
                    x1={CX}
                    y1={CY}
                    x2={n.x}
                    y2={n.y}
                    stroke={accent}
                    strokeWidth={4}
                    strokeOpacity={0.18 * a}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={dashOffset}
                  />
                )}
                <line
                  x1={CX}
                  y1={CY}
                  x2={n.x}
                  y2={n.y}
                  stroke={a > 0.5 ? accent : secondary}
                  strokeWidth={lerp(1.3, 2.4, a)}
                  strokeOpacity={lerp(0.58, 0.96, a)}
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={dashOffset}
                />
                {i > 0 && reveal > 0 && (
                  <path
                    d={threads[i]}
                    fill="none"
                    stroke={accent}
                    strokeWidth={lerp(1.1, 1.8, a)}
                    strokeOpacity={lerp(0.45, 0.88, a)}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={dashOffset}
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={lerp(2.5 + 1.3 * reveal, 6, a)}
                  fill={a > 0.5 ? activeText : reveal >= 1 ? accent : lightBg ? 'rgba(17,17,17,0.3)' : 'rgba(255,255,255,0.34)'}
                  stroke={accent}
                  strokeWidth={2.5 * a}
                />
              </g>
            );
          })}

          <circle cx={CX} cy={CY} r={4.5} fill={accent} fillOpacity={0.9} />
        </svg>

        {wordNodes.map(n => {
          const d = g - n.idx;
          const a = wordActivation(d);
          const isPast = d >= 1;
          const scale = lerp(isPast ? 0.56 : 0.52, 1.06, a);
          const opacity = lerp(isPast ? 0.88 : 0.52, 1, a);
          const isNearActive = a > 0.02 || (d >= -0.4 && d <= 1.2);
          return (
            <div
              key={`${phrase.windowIndex}-${n.idx}`}
              style={{
                position: 'absolute',
                left: `${(n.outerX / 1000) * 100}%`,
                top: `${(n.outerY / 580) * 100}%`,
                transform: `translate(-50%, -50%) scale(${scale.toFixed(4)})`,
                fontSize: 'clamp(1.55rem, 2.9vw, 2.4rem)',
                fontWeight: 800,
                opacity,
                color: a > 0.5
                  ? activeText
                  : isPast
                  ? lightBg ? secondary : '#E2E8F0'
                  : lightBg ? 'rgba(17,17,17,0.58)' : 'rgba(255,255,255,0.68)',
                textShadow: a > 0.5
                  ? lightBg ? `0 0 10px ${accent}33` : `0 0 12px ${accent}66`
                  : lightBg ? 'none' : '0 2px 10px rgba(0,0,0,0.72)',
                whiteSpace: 'nowrap',
                willChange: isNearActive ? 'transform, opacity' : 'auto',
              }}
            >
              {n.word.text}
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
