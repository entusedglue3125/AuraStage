import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, type BackdropTheme } from './design-tokens';

/* ── 1. DynamicThemeBackdrop: shifting scene-by-scene color washes ────────── */
export const DynamicThemeBackdrop: React.FC<{
  theme: BackdropTheme;
  boostA?: number;
  boostB?: number;
  children: React.ReactNode;
}> = ({ theme, boostA = 0, boostB = 0, children }) => {
  const frame = useCurrentFrame();
  const dx = Math.sin(frame * 0.017) * 7;
  const dy = Math.cos(frame * 0.013) * 5;
  const a1 = Math.min(0.45, theme.alphaA + boostA);
  const a2 = Math.min(0.42, theme.alphaB + boostB);

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 66% 56% at ${26 + dx}% ${24 + dy}%, rgba(${theme.washA}, ${a1.toFixed(3)}) 0%, transparent 72%), radial-gradient(ellipse 58% 50% at ${76 - dx}% ${78 - dy}%, rgba(${theme.washB}, ${a2.toFixed(3)}) 0%, transparent 70%)`,
          pointerEvents: 'none',
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

/* ── 2. Camera25D: angled perspective + continuous drift + directional blur ─ */
export interface Camera25DProps {
  children: React.ReactNode;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scale?: number;
  x?: number;
  y?: number;
  blurPx?: number;
  drift?: number; // e.g., 0.035 = continuous subtle 3.5% push-in drift
  driftFrames?: number;
  perspective?: number;
  style?: React.CSSProperties;
}

export const Camera25D: React.FC<Camera25DProps> = ({
  children,
  rotateX = 0,
  rotateY = 0,
  rotateZ = 0,
  scale = 1,
  x = 0,
  y = 0,
  blurPx = 0,
  drift = 0,
  driftFrames = 240,
  perspective = 1400,
  style,
}) => {
  const frame = useCurrentFrame();
  const driftScale = drift > 0 ? 1 + drift * Math.min(1, frame / Math.max(1, driftFrames)) : 1;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        perspective,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translate3d(${x}px, ${y}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${scale * driftScale})`,
          transformStyle: 'preserve-3d',
          filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};

/* ── 3. ElasticHeadline: tight spring overshoot + letter-spacing stretch ──── */
export interface ElasticHeadlineProps {
  text: string;
  startFrame?: number;
  stagger?: number;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  highlightWords?: string[];
  highlightColor?: string;
  fontFamily?: string;
  style?: React.CSSProperties;
}

export const ElasticHeadline: React.FC<ElasticHeadlineProps> = ({
  text,
  startFrame = 0,
  stagger = 3,
  fontSize = 76,
  fontWeight = 900,
  color = COLORS.white,
  highlightWords = [],
  highlightColor = COLORS.lime,
  fontFamily = FONTS.display,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(/\s+/).filter(Boolean);
  const hiSet = new Set(highlightWords.map((w) => w.toLowerCase()));

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: '0.26em',
        rowGap: '0.06em',
        fontFamily,
        fontSize,
        fontWeight,
        lineHeight: 1.04,
        ...style,
      }}
    >
      {words.map((w, i) => {
        const local = frame - (startFrame + i * stagger);
        const p = local < 0 ? 0 : spring({ frame: local, fps, config: SPRINGS.elastic });
        const y = local < 0 ? 48 : interpolate(p, [0, 1], [46, 0]);
        const sx = local < 0 ? 1.07 : interpolate(p, [0, 1], [1.07, 1.0]);
        const sc = local < 0 ? 0.92 : interpolate(p, [0, 1], [0.92, 1.0]); // never scale(0)!
        const ls = local < 0 ? 0.05 : interpolate(p, [0, 1], [0.05, -0.032]);
        const op = interpolate(local, [0, 6], [0, 1], CLAMP);
        const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
        const isHi = hiSet.has(clean);
        return (
          <span key={`${w}-${i}`} style={{ overflow: 'hidden', display: 'inline-block', paddingBottom: 6 }}>
            <span
              style={{
                display: 'inline-block',
                color: isHi ? highlightColor : color,
                letterSpacing: `${ls.toFixed(3)}em`,
                transform: `translate3d(0, ${y}px, 0) scale(${(sc * sx).toFixed(3)}, ${sc.toFixed(3)})`,
                opacity: op,
              }}
            >
              {w}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/* ── 4. WhitePunchFrame: 0.6s stark high-contrast rhythm cut ──────────────── */
export const WhitePunchFrame: React.FC<{
  text: string;
  sub?: string;
  startFrame: number;
  durationFrames: number;
  accent?: string;
  fontSize?: number;
}> = ({ text, sub, startFrame, durationFrames, accent = COLORS.lime, fontSize = 142 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) return null;

  const p = spring({ frame: local, fps, config: SPRINGS.punch });
  const scale = interpolate(p, [0, 1], [1.14, 1.0]);
  const barW = interpolate(local, [2, 12], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const exit = interpolate(local, [durationFrames - 4, durationFrames], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.white,
        zIndex: 85,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: exit,
      }}
    >
      <div
        style={{
          fontFamily: FONTS.display,
          fontSize,
          fontWeight: 900,
          letterSpacing: '-0.048em',
          lineHeight: 0.94,
          color: COLORS.inkDark,
          transform: `scale(${scale})`,
          textAlign: 'center',
        }}
      >
        {text}
      </div>
      <div
        style={{
          marginTop: 24,
          width: 380 * barW,
          height: 13,
          borderRadius: 7,
          backgroundColor: accent,
        }}
      />
      {sub && (
        <div
          style={{
            marginTop: 20,
            fontFamily: FONTS.mono,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: '0.2em',
            color: '#27272A',
            textTransform: 'uppercase',
          }}
        >
          {sub}
        </div>
      )}
    </AbsoluteFill>
  );
};

/* ── 5. ReactiveEdgeGlow: 2.5x stronger Electric Lime + Ice Blue kick pulse ─ */
export const ReactiveEdgeGlow: React.FC<{ intensity: number; boost25x?: boolean }> = ({
  intensity,
  boost25x = false,
}) => {
  const k = Math.max(0, Math.min(1, intensity));
  if (k < 0.01) return null;
  const mult = boost25x ? 2.5 : 1.0;
  const spread = (60 + k * 96) * (boost25x ? 1.55 : 1.0);
  const alphaLime = Math.min(0.95, (0.28 + k * 0.42) * mult * 0.72);
  const alphaIce = Math.min(0.85, (0.20 + k * 0.34) * mult * 0.65);

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 76 }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          boxShadow: `inset 0 0 ${spread}px rgba(198,255,0,${alphaLime.toFixed(3)}), inset 0 0 ${spread * 1.55}px rgba(56,189,248,${alphaIce.toFixed(3)})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          border: `${boost25x ? 3 + k * 7 : 2 + k * 3}px solid rgba(198,255,0,${Math.min(0.96, k * (boost25x ? 0.96 : 0.72)).toFixed(3)})`,
          filter: `drop-shadow(0 0 ${boost25x ? 36 : 18}px rgba(56,189,248,${Math.min(0.9, k * 0.85).toFixed(3)}))`,
        }}
      />
      {boost25x && (
        <div
          style={{
            position: 'absolute',
            inset: 5,
            border: `2px solid rgba(56,189,248,${(k * 0.82).toFixed(3)})`,
          }}
        />
      )}
    </div>
  );
};

/* ── 6. GlowingCursor: crisp pointer + 5 glowing trail nodes + ripple ring ── */
export interface CursorKey {
  frame: number;
  x: number;
  y: number;
  click?: boolean;
}

export function sampleCursor(keys: CursorKey[], frame: number): { x: number; y: number } {
  if (keys.length === 0) return { x: 960, y: 540 };
  if (frame <= keys[0].frame) return { x: keys[0].x, y: keys[0].y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const t = interpolate(frame - a.frame, [0, span], [0, 1], { ...CLAMP, easing: EASING.easeOut });
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  const last = keys[keys.length - 1];
  return { x: last.x, y: last.y };
}

export const GlowingCursor: React.FC<{ keys: CursorKey[]; accent?: string; trail?: boolean }> = ({
  keys,
  accent = COLORS.lime,
  trail = true,
}) => {
  const frame = useCurrentFrame();
  const pos = sampleCursor(keys, frame);

  let clickScale = 1;
  let rippleEl: React.ReactNode = null;
  for (const k of keys) {
    if (!k.click) continue;
    const d = frame - k.frame;
    if (d >= 0 && d <= 26) {
      clickScale = Math.min(clickScale, interpolate(d, [0, 4, 12], [1, 0.80, 1], CLAMP));
      const rr = interpolate(d, [0, 26], [10, 82], { ...CLAMP, easing: EASING.easeOut });
      const rop = interpolate(d, [0, 26], [0.95, 0], CLAMP);
      rippleEl = (
        <div
          style={{
            position: 'absolute',
            left: k.x - rr,
            top: k.y - rr,
            width: rr * 2,
            height: rr * 2,
            borderRadius: '50%',
            border: `2.5px solid ${accent}`,
            boxShadow: `0 0 28px ${accent}`,
            opacity: rop,
            pointerEvents: 'none',
          }}
        />
      );
    }
  }

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 92 }}>
      {trail &&
        [2, 4, 6, 8, 11].map((lag, idx) => {
          const tp = sampleCursor(keys, frame - lag);
          const sz = 16 - idx * 2.4;
          return (
            <div
              key={lag}
              style={{
                position: 'absolute',
                left: tp.x - sz / 2,
                top: tp.y - sz / 2,
                width: sz,
                height: sz,
                borderRadius: '50%',
                background: idx < 2 ? accent : COLORS.ice,
                opacity: 0.44 - idx * 0.078,
                filter: 'blur(3px)',
              }}
            />
          );
        })}
      {rippleEl}
      <svg
        width={38}
        height={38}
        viewBox="0 0 28 28"
        style={{
          position: 'absolute',
          left: pos.x - 4,
          top: pos.y - 3,
          transform: `scale(${clickScale})`,
          transformOrigin: '4px 3px',
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.72))',
        }}
      >
        <path
          d="M 4 3 L 4 23 L 9.4 17.8 L 13.4 25.5 L 16.5 23.9 L 12.6 16.2 L 20.4 16.2 Z"
          fill="#FAFAFC"
          stroke="#09090B"
          strokeWidth={1.9}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

/* ── 7. ParticleSparkleBurst: geometric burst on GitHub Star CTA click ────── */
export const ParticleSparkleBurst: React.FC<{
  x: number;
  y: number;
  startFrame: number;
  durationFrames?: number;
}> = ({ x, y, startFrame, durationFrames = 44 }) => {
  const frame = useCurrentFrame();
  const d = frame - startFrame;
  if (d < 0 || d > durationFrames) return null;
  const u = d / durationFrames;
  const ease = 1 - Math.pow(1 - u, 3);
  const count = 16;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 94 }}>
      {Array.from({ length: count }).map((_, i) => {
        const ang = (i / count) * Math.PI * 2 + (i % 2 === 0 ? 0.1 : -0.1);
        const dist = (110 + (i % 3) * 58) * ease;
        const px = x + Math.cos(ang) * dist;
        const py = y + Math.sin(ang) * dist - u * 18;
        const sz = (i % 2 === 0 ? 12 : 8) * (1 - u * 0.65);
        const col = i % 3 === 0 ? COLORS.white : i % 2 === 0 ? COLORS.lime : COLORS.iceLight;
        const op = interpolate(u, [0, 0.18, 1], [0, 1, 0], CLAMP);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: px - sz / 2,
              top: py - sz / 2,
              width: sz,
              height: sz,
              borderRadius: i % 2 === 0 ? 2 : '50%',
              backgroundColor: col,
              boxShadow: `0 0 14px ${col}`,
              transform: `rotate(${45 + d * 4}deg)`,
              opacity: op,
            }}
          />
        );
      })}
    </div>
  );
};

/* ── 8. TactileKeycap: angled 2.5D mechanical keycap with spring press ────── */
export const TactileKeycap: React.FC<{
  label: string;
  size?: number;
  pressed?: number;
  active?: boolean;
  accent?: string;
  style?: React.CSSProperties;
}> = ({ label, size = 72, pressed = 0, active = false, accent = COLORS.lime, style }) => {
  const depth = Math.round(size * 0.14);
  const sink = pressed * depth * 0.72;
  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size + depth,
        borderRadius: Math.round(size * 0.2),
        backgroundColor: active ? '#18181F' : '#0E0E13',
        boxShadow: active
          ? `0 0 38px ${accent}88, 0 18px 34px rgba(0,0,0,0.68)`
          : '0 14px 28px rgba(0,0,0,0.58)',
        ...style,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: sink,
          height: size,
          borderRadius: Math.round(size * 0.2),
          background: active
            ? accent
            : 'linear-gradient(160deg, #24242E 0%, #15151C 100%)',
          border: `1.5px solid ${active ? accent : 'rgba(250,250,252,0.16)'}`,
          boxShadow: active
            ? 'inset 0 2px 0 rgba(255,255,255,0.45)'
            : 'inset 0 2px 0 rgba(255,255,255,0.14)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: FONTS.mono,
          fontSize: Math.round(size * 0.36),
          fontWeight: 800,
          color: active ? COLORS.inkDark : COLORS.white,
        }}
      >
        {label}
      </div>
    </div>
  );
};

/* ── 9. MonochromeGrain: tiled 1.4% luma grain to eliminate dark banding ──── */
export const MonochromeGrain: React.FC<{ opacity?: number }> = ({ opacity = 0.014 }) => {
  const frame = useCurrentFrame();
  const ox = (frame * 37) % 256;
  const oy = (frame * 53) % 256;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: `url(${staticFile('assets/mono-grain-256.png')})`,
        backgroundRepeat: 'repeat',
        backgroundPosition: `${ox}px ${oy}px`,
        opacity,
        mixBlendMode: 'soft-light',
        pointerEvents: 'none',
        zIndex: 99,
      }}
    />
  );
};

/* ── 10. VerseLogoMark: faithful crisp SVG emblem ─────────────────────────── */
export const VerseLogoMark: React.FC<{ size?: number; waveBoost?: number; style?: React.CSSProperties }> = ({
  size = 132,
  waveBoost = 0,
  style,
}) => {
  const frame = useCurrentFrame();
  const bars = [
    { x: 223, base: 16, mid: 302 },
    { x: 237.5, base: 36, mid: 301 },
    { x: 252, base: 28, mid: 301 },
    { x: 266.5, base: 62, mid: 300 },
    { x: 281, base: 38, mid: 301 },
    { x: 295.5, base: 17, mid: 301.5 },
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" style={style}>
      <defs>
        <linearGradient id="v6SqBg" x1="256" y1="20" x2="256" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16161C" />
          <stop offset="100%" stopColor="#09090B" />
        </linearGradient>
        <linearGradient id="v6SqRim" x1="120" y1="20" x2="392" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FAFAFC" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#C6FF00" stopOpacity="0.34" />
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="118" fill="url(#v6SqBg)" />
      <rect x="21" y="21" width="470" height="470" rx="117" stroke="url(#v6SqRim)" strokeWidth="2.5" />
      <circle cx="256" cy="256" r="176" stroke="#FAFAFC" strokeWidth="2.8" />
      <path
        d="M 272 80.7 A 176 176 0 1 0 344 408.4 C 316 422, 286 410, 263 386 C 242 365, 224 344, 194 334 C 155 321, 134 282, 136 232 C 138 164, 193 97, 272 80.7 Z"
        fill="#FAFAFC"
      />
      <polygon points="214,142 234,142 265,222 296,142 316,142 273,246 257,246" fill="#FAFAFC" />
      <g fill="#C6FF00">
        {bars.map((b, i) => {
          const anim = 0.72 + 0.34 * Math.abs(Math.sin(frame * 0.14 + i * 0.9)) + waveBoost * 0.25;
          const h = Math.max(12, Math.min(76, b.base * anim));
          return <rect key={i} x={b.x} y={b.mid - h / 2} width={8.5} height={h} rx={4.25} />;
        })}
      </g>
    </svg>
  );
};
