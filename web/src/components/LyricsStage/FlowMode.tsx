/**
 * FlowMode — Verci-inspired "Flow / Ship" lyric display.
 *
 * The active word is anchored large at center. As each word passes, it drifts
 * outward in a random direction and fades — like ink bleeding into water.
 * No requestAnimationFrame — purely CSS transitions on transform/opacity.
 */
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';

interface FlowModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface DriftWord {
  id: string;
  text: string;
  tx: number;  // drift target x in vw units (–40 to +40)
  ty: number;  // drift target y in vh units (–30 to +30)
  born: number; // timestamp_ms when word became active
}

/** Seeded pseudo-random based on a string */
function seededRand(seed: string, offset: number): number {
  let h = offset;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
  }
  return ((h >>> 0) / 0xFFFFFFFF);
}

export const FlowMode: React.FC<FlowModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const [tick, setTick] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const driftRef = useRef<Map<string, DriftWord>>(new Map());

  // 15fps update tick
  useEffect(() => {
    intervalRef.current = setInterval(() => setTick(t => t + 1), 66);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  const { line, activeWordIdx } = useMemo(() => {
    if (!lines || lines.length === 0) return { line: null, activeWordIdx: -1 };
    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const l = lines[lIdx];
      const nextTs = lines[lIdx + 1]?.timestamp_ms ?? l.timestamp_ms + 8000;
      if (currentTimeMs >= l.timestamp_ms && currentTimeMs < nextTs) {
        let awi = 0;
        for (let wi = 0; wi < l.words.length; wi++) {
          if (currentTimeMs >= l.words[wi].start_ms) awi = wi;
        }
        return { line: l, activeWordIdx: awi };
      }
    }
    return { line: null, activeWordIdx: -1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, currentTimeMs, tick]);

  // Build drift targets for past words
  const driftMap = driftRef.current;
  if (line) {
    line.words.forEach((w, i) => {
      if (i < activeWordIdx) {
        const id = `${line.timestamp_ms}-${i}`;
        if (!driftMap.has(id)) {
          const angle = seededRand(id, 1) * Math.PI * 2;
          const dist = 24 + seededRand(id, 2) * 20;
          driftMap.set(id, {
            id,
            text: w.text,
            tx: Math.cos(angle) * dist,
            ty: Math.sin(angle) * dist * 0.6,
            born: w.start_ms,
          });
        }
      }
    });
  }

  const accent = palette.accent || '#FF5500';
  const sBass = Math.min(1, (spectrum.bass || 0));

  return (
    <div
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
      style={{ zIndex: 10 }}
    >
      {/* Full line subtitle below */}
      {line && (
        <div
          className="absolute"
          style={{
            bottom: '28%',
            left: '50%',
            transform: 'translateX(-50%)',
            textAlign: 'center',
            maxWidth: '72vw',
          }}
        >
          <p style={{
            fontSize: '15px',
            fontFamily: '"Inter", system-ui, sans-serif',
            fontWeight: 400,
            letterSpacing: '0.08em',
            color: 'rgba(255,255,255,0.35)',
            lineHeight: 1.5,
          }}>
            {line.words.map((w, i) => (
              <span
                key={i}
                style={{
                  color: i === activeWordIdx
                    ? accent
                    : i < activeWordIdx
                      ? 'rgba(255,255,255,0.65)'
                      : 'rgba(255,255,255,0.28)',
                  fontWeight: i === activeWordIdx ? 600 : 400,
                  transition: 'color 0.3s ease, font-weight 0.3s ease',
                  marginRight: '0.35em',
                }}
              >
                {w.text}
              </span>
            ))}
          </p>
        </div>
      )}

      {/* Drifting past words */}
      {line && line.words.slice(0, activeWordIdx).map((w, i) => {
        const id = `${line.timestamp_ms}-${i}`;
        const drift = driftMap.get(id);
        if (!drift) return null;
        const ageMs = currentTimeMs - drift.born;
        const progress = Math.min(1, ageMs / 1400);
        const opacity = Math.max(0, 0.55 * (1 - progress));
        return (
          <div
            key={id}
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: `translate(calc(-50% + ${drift.tx * progress}vw), calc(-50% + ${drift.ty * progress}vh))`,
              opacity,
              fontSize: '20px',
              fontWeight: 500,
              fontFamily: '"Inter", system-ui, sans-serif',
              color: 'rgba(255,255,255,0.8)',
              letterSpacing: '0.02em',
              transition: 'opacity 0.1s linear',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {w.text}
          </div>
        );
      })}

      {/* Active word — centred, large, pulsing */}
      {line && line.words[activeWordIdx] && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: `translate(-50%, -50%) scale(${1 + sBass * 0.06})`,
            textAlign: 'center',
            transition: 'transform 0.15s ease-out',
          }}
        >
          <span
            style={{
              fontSize: 'clamp(52px, 8vw, 96px)',
              fontWeight: 800,
              fontFamily: '"Inter", "SF Pro Display", system-ui, sans-serif',
              color: '#ffffff',
              letterSpacing: '-0.02em',
              lineHeight: 1,
              textShadow: `0 0 ${24 + sBass * 20}px ${accent}88, 0 2px 32px rgba(0,0,0,0.5)`,
              transition: 'text-shadow 0.2s ease',
              whiteSpace: 'nowrap',
            }}
          >
            {line.words[activeWordIdx].text}
          </span>
          {/* Accent underline */}
          <div
            style={{
              height: '3px',
              borderRadius: '2px',
              backgroundColor: accent,
              marginTop: '8px',
              opacity: 0.8 + sBass * 0.2,
              transform: `scaleX(${0.4 + sBass * 0.6})`,
              transformOrigin: 'center',
              transition: 'transform 0.2s ease, opacity 0.2s ease',
            }}
          />
        </div>
      )}

      {/* No lyric state */}
      {!line && (
        <span style={{
          fontSize: '14px',
          fontFamily: 'monospace',
          color: 'rgba(255,255,255,0.18)',
          letterSpacing: '0.3em',
          textTransform: 'uppercase',
        }}>
          ♪ — ♪
        </span>
      )}
    </div>
  );
};
