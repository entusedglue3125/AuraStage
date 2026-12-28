import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS } from './design-tokens';

/* ── 1. Camera25D: angled UI perspective + optional directional blur ──────── */
export interface Camera25DProps {
  children: React.ReactNode;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scale?: number;
  x?: number;
  y?: number;
  z?: number;
  blurPx?: number;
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
  z = 0,
  blurPx = 0,
  perspective = 1400,
  style,
}) => (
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
        transform: `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
        transformStyle: 'preserve-3d',
        filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
      }}
    >
      {children}
    </div>
  </div>
);

/* ── 2. WhitePunchFrame: brief high-contrast rhythm cut (#FAFAFC / #09090B) ── */
export interface WhitePunchFrameProps {
  text: string;
  sub?: string;
  startFrame: number;
  durationFrames: number;
  accent?: string;
  fontSize?: number;
}

export const WhitePunchFrame: React.FC<WhitePunchFrameProps> = ({
  text,
  sub,
  startFrame,
  durationFrames,
  accent = COLORS.volt,
  fontSize = 148,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) return null;

  const p = spring({ frame: local, fps, config: SPRINGS.punch });
  const scale = interpolate(p, [0, 1], [1.14, 1.0]);
  const barW = interpolate(local, [2, 12], [0, 1], { ...CLAMP, easing: EASING.expoOut });
  const exit = interpolate(local, [durationFrames - 4, durationFrames], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.punchBg,
        zIndex: 80,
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
          letterSpacing: '-0.045em',
          lineHeight: 0.94,
          color: COLORS.punchInk,
          transform: `scale(${scale})`,
          textAlign: 'center',
        }}
      >
        {text}
      </div>
      <div
        style={{
          marginTop: 24,
          width: 340 * barW,
          height: 12,
          borderRadius: 6,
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
            letterSpacing: '0.18em',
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

/* ── 3. KineticWords: crisp masked slide-up spring word reveal ────────────── */
export interface KineticWordsProps {
  text: string;
  startFrame?: number;
  stagger?: number;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  highlightWords?: string[];
  highlightColor?: string;
  fontFamily?: string;
  letterSpacing?: string;
  style?: React.CSSProperties;
}

export const KineticWords: React.FC<KineticWordsProps> = ({
  text,
  startFrame = 0,
  stagger = 3,
  fontSize = 68,
  fontWeight = 800,
  color = COLORS.white,
  highlightWords = [],
  highlightColor = COLORS.volt,
  fontFamily = FONTS.display,
  letterSpacing = '-0.03em',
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
        letterSpacing,
        lineHeight: 1.06,
        ...style,
      }}
    >
      {words.map((w, i) => {
        const local = frame - (startFrame + i * stagger);
        const p = local < 0 ? 0 : spring({ frame: local, fps, config: SPRINGS.snappy });
        const y = local < 0 ? 48 : interpolate(p, [0, 1], [44, 0]);
        const op = interpolate(local, [0, 6], [0, 1], CLAMP);
        const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
        const isHi = hiSet.has(clean);
        return (
          <span key={`${w}-${i}`} style={{ overflow: 'hidden', display: 'inline-block', paddingBottom: 4 }}>
            <span
              style={{
                display: 'inline-block',
                color: isHi ? highlightColor : color,
                transform: `translate3d(0, ${y}px, 0)`,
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

/* ── 4. GlowingCursor: crisp pointer + 5 glowing trail nodes + click ripple ─ */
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
      const t = interpolate(frame - a.frame, [0, span], [0, 1], { ...CLAMP, easing: EASING.expoOut });
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  const last = keys[keys.length - 1];
  return { x: last.x, y: last.y };
}

export const GlowingCursor: React.FC<{ keys: CursorKey[]; accent?: string; trail?: boolean }> = ({
  keys,
  accent = COLORS.volt,
  trail = true,
}) => {
  const frame = useCurrentFrame();
  const pos = sampleCursor(keys, frame);

  // Detect active click pulse
  let clickScale = 1;
  let rippleEl: React.ReactNode = null;
  for (const k of keys) {
    if (!k.click) continue;
    const d = frame - k.frame;
    if (d >= 0 && d <= 26) {
      const p = interpolate(d, [0, 4, 12], [1, 0.78, 1], CLAMP);
      clickScale = Math.min(clickScale, p);
      const rr = interpolate(d, [0, 26], [8, 72], { ...CLAMP, easing: EASING.expoOut });
      const rop = interpolate(d, [0, 26], [0.9, 0], CLAMP);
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
            boxShadow: `0 0 24px ${accent}`,
            opacity: rop,
            pointerEvents: 'none',
          }}
        />
      );
    }
  }

  const trails = trail
    ? [2, 4, 6, 8, 11].map((lag, idx) => {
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
              opacity: 0.42 - idx * 0.075,
              filter: 'blur(3px)',
              pointerEvents: 'none',
            }}
          />
        );
      })
    : null;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 90 }}>
      {trails}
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
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.68))',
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

/* ── 5. TactileKeycap: angled 2.5D mechanical keycap with spring press ────── */
export interface TactileKeycapProps {
  label: string;
  size?: number;
  pressed?: number; // 0..1 depression
  active?: boolean;
  accent?: string;
  style?: React.CSSProperties;
}

export const TactileKeycap: React.FC<TactileKeycapProps> = ({
  label,
  size = 92,
  pressed = 0,
  active = false,
  accent = COLORS.volt,
  style,
}) => {
  const depth = Math.round(size * 0.14);
  const sink = pressed * depth * 0.72;
  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size + depth,
        borderRadius: Math.round(size * 0.2),
        backgroundColor: active ? '#5C7800' : '#0E0E13',
        boxShadow: active
          ? `0 0 36px ${accent}55, 0 18px 34px rgba(0,0,0,0.65)`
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
            ? `linear-gradient(160deg, ${accent} 0%, #9BCC00 100%)`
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
          color: active ? COLORS.inkOnVolt : COLORS.white,
        }}
      >
        {label}
      </div>
    </div>
  );
};

/* ── 6. ReactiveEdgeGlow: 4-edge screen glow + subtle chromatic pulse ─────── */
export const ReactiveEdgeGlow: React.FC<{ intensity: number }> = ({ intensity }) => {
  const k = Math.max(0, Math.min(1, intensity));
  if (k < 0.01) return null;
  const spread = 56 + k * 96;
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 72 }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          boxShadow: `inset 0 0 ${spread}px rgba(198,255,0,${(0.24 + k * 0.44).toFixed(3)}), inset 0 0 ${spread * 1.45}px rgba(56,189,248,${(0.16 + k * 0.32).toFixed(3)})`,
        }}
      />
      {/* Crisp hairline volt/ice chromatic edge ring */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          border: `${2 + k * 3}px solid rgba(198,255,0,${(k * 0.72).toFixed(3)})`,
          filter: `drop-shadow(0 0 ${14 + k * 24}px rgba(56,189,248,${(k * 0.55).toFixed(3)}))`,
        }}
      />
    </div>
  );
};

/* ── 7. AmbientObsidian: subtle deep obsidian backdrop with radial glow ───── */
export const AmbientObsidian: React.FC<{
  children: React.ReactNode;
  voltAlpha?: number;
  iceAlpha?: number;
}> = ({ children, voltAlpha = 0.09, iceAlpha = 0.11 }) => {
  const frame = useCurrentFrame();
  const dx = Math.sin(frame * 0.018) * 6;
  const dy = Math.cos(frame * 0.014) * 5;
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 62% 52% at ${28 + dx}% ${24 + dy}%, rgba(56,189,248,${iceAlpha}) 0%, transparent 72%), radial-gradient(ellipse 56% 48% at ${76 - dx}% ${78 - dy}%, rgba(198,255,0,${voltAlpha}) 0%, transparent 70%)`,
          pointerEvents: 'none',
        }}
      />
      {children}
    </AbsoluteFill>
  );
};

/* ── 8. MonochromeGrain: tiled 1.2% luma grain to eliminate dark banding ──── */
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

/* ── 9. VerseLogoMark: faithful crisp SVG from assets/icons/verse-logo.svg ── */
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
        <linearGradient id="v5SqBg" x1="256" y1="20" x2="256" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16161C" />
          <stop offset="100%" stopColor="#09090B" />
        </linearGradient>
        <linearGradient id="v5SqRim" x1="120" y1="20" x2="392" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FAFAFC" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#C6FF00" stopOpacity="0.30" />
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="118" fill="url(#v5SqBg)" />
      <rect x="21" y="21" width="470" height="470" rx="117" stroke="url(#v5SqRim)" strokeWidth="2.5" />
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
