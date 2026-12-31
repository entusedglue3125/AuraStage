/**
 * ConstellationMode — "Cosmos" celestial star map.
 *
 * "Each line traced as a constellation, star by star."
 * Edge `i` finishes tracing exactly when star `i+1`'s word starts; star size / glow /
 * label emphasis are continuous functions of the timeline position
 * `g = localActiveIdx + wordProgress` (no CSS transitions, no SVG filters).
 */
import React, { useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { getPhraseWindow, resolveActiveLine } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';
import { lerp, strokeReveal, wordActivation } from '../../services/wordMotion';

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

const ConstellationGuides = React.memo<{ stars: StarPos[]; lightBg: boolean }>(({ stars, lightBg }) => (
  <g>
    {stars.slice(0, -1).map((p, i) => {
      const q = stars[i + 1];
      return (
        <line
          key={i}
          x1={p.x}
          y1={p.y}
          x2={q.x}
          y2={q.y}
          stroke={lightBg ? 'rgba(17,17,17,0.2)' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
      );
    })}
  </g>
));

export const ConstellationMode: React.FC<ConstellationModeProps> = React.memo(({
  lines,
  currentTimeMs,
  palette,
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
  const lightBg = isLightCanvas(palette);
  const accent = palette.accent || '#A594F9';
  const secondary = palette.secondary || (lightBg ? '#4B5563' : '#D4CBFF');
  const activeText = palette.text || (lightBg ? '#111111' : '#FFFFFF');
  const g = localActiveIdx + wordProgress;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-6"
      style={{ zIndex: 10 }}
    >
      <div className="relative w-full max-w-[1060px] aspect-[1000/560] max-h-[82vh]">
        <svg viewBox="0 0 1000 560" className="w-full h-full" style={{ overflow: 'visible' }} aria-hidden="true">
          <defs>
            <radialGradient id="cosmos-glow">
              <stop offset="0%" stopColor={accent} stopOpacity="0.55" />
              <stop offset="100%" stopColor={accent} stopOpacity="0" />
            </radialGradient>
          </defs>

          <ConstellationGuides stars={stars} lightBg={lightBg} />

          {/* Constellation edges traced continuously, finishing as each next word starts */}
          {stars.slice(0, -1).map((p, i) => {
            const q = stars[i + 1];
            const reveal = strokeReveal(g, i + 1);
            if (reveal <= 0) return null;
            const tracing = reveal < 1 ? 1 : wordActivation(g - (i + 1));
            return (
              <g key={i}>
                {tracing > 0.2 && (
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={q.x}
                    y2={q.y}
                    stroke={accent}
                    strokeWidth={4}
                    strokeOpacity={0.18 * tracing}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={1 - reveal}
                  />
                )}
                <line
                  x1={p.x}
                  y1={p.y}
                  x2={q.x}
                  y2={q.y}
                  stroke={tracing > 0.5 ? secondary : accent}
                  strokeWidth={lerp(1.7, 2.4, tracing)}
                  strokeOpacity={lerp(0.72, 0.96, tracing)}
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={1 - reveal}
                />
              </g>
            );
          })}

          {stars.map((pos, i) => {
            const d = g - i;
            const a = wordActivation(d);
            const isPast = d >= 1;
            const r = lerp(isPast ? 8.5 : 5.5, 14, a);
            return (
              <g key={i} transform={`translate(${pos.x}, ${pos.y})`}>
                {a > 0.02 && <circle r={34} fill="url(#cosmos-glow)" fillOpacity={a} />}
                <path
                  d={UNIT_SPARKLE_PATH}
                  transform={`scale(${(r / 14).toFixed(4)})`}
                  fill={a > 0.5 ? activeText : isPast ? accent : lightBg ? 'rgba(17,17,17,0.36)' : 'rgba(255,255,255,0.52)'}
                />
              </g>
            );
          })}
        </svg>

        {words.map((w, i) => {
          const pos = stars[i];
          if (!pos) return null;
          const d = g - i;
          const a = wordActivation(d);
          const isPast = d >= 1;
          const scale = lerp(isPast ? 0.56 : 0.52, 1.06, a);
          const opacity = lerp(isPast ? 0.88 : 0.52, 1, a);
          const isNearActive = a > 0.02 || (d >= -0.4 && d <= 1.2);
          return (
            <div
              key={`${phrase.windowIndex}-${i}`}
              style={{
                position: 'absolute',
                left: `${(pos.x / 1000) * 100}%`,
                top: `${(pos.y / 560) * 100}%`,
                transform: `translate(-50%, 17px) scale(${scale.toFixed(4)})`,
                fontSize: 'clamp(1.45rem, 2.7vw, 2.25rem)',
                fontWeight: 800,
                opacity,
                color: a > 0.5
                  ? activeText
                  : isPast
                  ? lightBg ? secondary : '#E2E8F0'
                  : lightBg ? 'rgba(17,17,17,0.58)' : 'rgba(255,255,255,0.68)',
                textShadow: a > 0.5
                  ? lightBg ? `0 0 10px ${accent}33` : `0 0 12px ${accent}66`
                  : lightBg ? 'none' : '0 2px 12px rgba(0,0,0,0.72)',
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
