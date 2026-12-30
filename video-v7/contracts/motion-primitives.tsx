import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS } from './design-tokens';

/* ── 1. FootagePlate: edge-to-edge real Verse footage w/ macro camera pan ── */
export interface FootagePlateProps {
  src: string;
  startFrom?: number;
  scaleFrom?: number;
  scaleTo?: number;
  xFrom?: number;
  xTo?: number;
  yFrom?: number;
  yTo?: number;
  rotateX?: number;
  rotateY?: number;
  durationFrames: number;
  blurPx?: number;
  opacity?: number;
  brightness?: number;
}

export const FootagePlate: React.FC<FootagePlateProps> = ({
  src,
  startFrom = 0,
  scaleFrom = 1.04,
  scaleTo = 1.12,
  xFrom = 0,
  xTo = 0,
  yFrom = 0,
  yTo = 0,
  rotateX = 0,
  rotateY = 0,
  durationFrames,
  blurPx = 0,
  opacity = 1,
  brightness = 1,
}) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [0, Math.max(1, durationFrames)], [0, 1], {
    ...CLAMP,
    easing: EASING.easeOut,
  });
  const sc = scaleFrom + (scaleTo - scaleFrom) * t;
  const tx = xFrom + (xTo - xFrom) * t;
  const ty = yFrom + (yTo - yFrom) * t;

  return (
    <AbsoluteFill
      style={{
        overflow: 'hidden',
        backgroundColor: COLORS.bg,
        opacity,
        perspective: 1400,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `translate3d(${tx}px, ${ty}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(${sc})`,
          transformOrigin: 'center center',
          filter:
            blurPx > 0.2 || brightness !== 1
              ? `${blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px) ` : ''}${brightness !== 1 ? `brightness(${brightness})` : ''}`.trim()
              : undefined,
        }}
      >
        <OffthreadVideo
          src={staticFile(`footage/${src}`)}
          startFrom={startFrom}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </div>
    </AbsoluteFill>
  );
};

/* ── 2. EditorialCard: pure monochrome Apple/Linear typography intercut ───── */
export interface EditorialCardProps {
  primary: string;
  secondary?: string;
  mode?: 'dark' | 'light';
  fontSize?: number;
  startFrame?: number;
  durationFrames?: number;
  hardExit?: boolean;
}

export const EditorialCard: React.FC<EditorialCardProps> = ({
  primary,
  secondary,
  mode = 'dark',
  fontSize = 118,
  startFrame = 0,
  durationFrames = 60,
  hardExit = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - startFrame;
  if (local < 0 || local >= durationFrames) return null;

  const isLight = mode === 'light';
  const bg = isLight ? COLORS.lightBg : COLORS.bg;
  const fg = isLight ? COLORS.lightInk : COLORS.white;
  const subFg = isLight ? '#52525B' : COLORS.muted;

  const p1 = spring({ frame: local, fps, config: SPRINGS.punch });
  const p2 = spring({ frame: Math.max(0, local - 5), fps, config: SPRINGS.snappy });
  const exit = hardExit ? 1 : interpolate(local, [durationFrames - 6, durationFrames], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bg,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 60,
        opacity: exit,
      }}
    >
      <div style={{ overflow: 'hidden', padding: '4px 16px' }}>
        <div
          style={{
            fontFamily: FONTS.display,
            fontSize,
            fontWeight: 900,
            letterSpacing: '-0.045em',
            lineHeight: 0.96,
            color: fg,
            transform: `translate3d(0, ${interpolate(p1, [0, 1], [60, 0])}px, 0) scale(${interpolate(p1, [0, 1], [1.06, 1.0])})`,
            textAlign: 'center',
          }}
        >
          {primary}
        </div>
      </div>
      {secondary && (
        <div style={{ overflow: 'hidden', marginTop: 14, padding: '4px 16px' }}>
          <div
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: Math.round(fontSize * 0.42),
              fontWeight: 600,
              letterSpacing: '-0.015em',
              color: subFg,
              transform: `translate3d(0, ${interpolate(p2, [0, 1], [40, 0])}px, 0)`,
              opacity: interpolate(p2, [0, 0.4], [0, 1], CLAMP),
              textAlign: 'center',
            }}
          >
            {secondary}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

/* ── 3. FilmFinish: subtle 1.7% animated grain + soft optical vignette ────── */
export const FilmFinish: React.FC<{ grainOpacity?: number; vignetteOpacity?: number }> = ({
  grainOpacity = 0.017,
  vignetteOpacity = 0.22,
}) => {
  const frame = useCurrentFrame();
  const ox = (frame * 37) % 256;
  const oy = (frame * 53) % 256;
  return (
    <>
      {vignetteOpacity > 0.005 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(ellipse 88% 82% at 50% 50%, transparent 62%, rgba(9,9,11,${vignetteOpacity.toFixed(2)}) 100%)`,
            pointerEvents: 'none',
            zIndex: 96,
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${staticFile('assets/mono-grain-256.png')})`,
          backgroundRepeat: 'repeat',
          backgroundPosition: `${ox}px ${oy}px`,
          opacity: grainOpacity,
          mixBlendMode: 'soft-light',
          pointerEvents: 'none',
          zIndex: 99,
        }}
      />
    </>
  );
};

/* ── 4. ReactiveEdgePulse: crisp controlled ice-blue/lime edge rim on kick ─ */
export const ReactiveEdgePulse: React.FC<{ intensity: number }> = ({ intensity }) => {
  const k = Math.max(0, Math.min(1, intensity));
  if (k < 0.01) return null;
  const spread = 32 + k * 64;
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 74 }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          boxShadow: `inset 0 0 ${spread}px rgba(56,189,248,${(k * 0.56).toFixed(3)}), inset 0 0 ${spread * 0.72}px rgba(198,255,0,${(k * 0.42).toFixed(3)})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          border: `${2 + k * 4.5}px solid rgba(56,189,248,${(k * 0.85).toFixed(3)})`,
          outline: `${1.5 + k * 2}px solid rgba(198,255,0,${(k * 0.65).toFixed(3)})`,
          outlineOffset: -6,
        }}
      />
    </div>
  );
};

/* ── 5. SmoothPointer: crisp macOS/modern cursor w/ click ripple ──────────── */
export interface PointerKey {
  frame: number;
  x: number;
  y: number;
  click?: boolean;
}

export function samplePointer(keys: PointerKey[], frame: number): { x: number; y: number } {
  if (keys.length === 0) return { x: 2200, y: 1400 };
  if (frame <= keys[0].frame) return { x: keys[0].x, y: keys[0].y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (frame <= b.frame) {
      const t = interpolate(frame - a.frame, [0, Math.max(1, b.frame - a.frame)], [0, 1], {
        ...CLAMP,
        easing: EASING.easeOut,
      });
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return { x: keys[keys.length - 1].x, y: keys[keys.length - 1].y };
}

export const SmoothPointer: React.FC<{ keys: PointerKey[]; visibleFromFrame?: number }> = ({
  keys,
  visibleFromFrame = 0,
}) => {
  const frame = useCurrentFrame();
  if (frame < visibleFromFrame) return null;
  const pos = samplePointer(keys, frame);

  let clickScale = 1;
  let ripple: React.ReactNode = null;
  for (const k of keys) {
    if (!k.click) continue;
    const d = frame - k.frame;
    if (d >= 0 && d <= 26) {
      clickScale = Math.min(clickScale, interpolate(d, [0, 4, 12], [1, 0.80, 1], CLAMP));
      const rr = interpolate(d, [0, 26], [10, 78], { ...CLAMP, easing: EASING.easeOut });
      const op = interpolate(d, [0, 26], [0.9, 0], CLAMP);
      ripple = (
        <div
          style={{
            position: 'absolute',
            left: k.x - rr,
            top: k.y - rr,
            width: rr * 2,
            height: rr * 2,
            borderRadius: '50%',
            border: `2.5px solid ${COLORS.white}`,
            opacity: op,
          }}
        />
      );
    }
  }

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 92 }}>
      {ripple}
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
          filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.72))',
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

/* ── 6. VerseLogoMark: exact SVG emblem from assets/icons/verse-logo.svg ──── */
export const VerseLogoMark: React.FC<{ size?: number; style?: React.CSSProperties }> = ({
  size = 152,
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
        <linearGradient id="v7SqBg" x1="256" y1="20" x2="256" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16161C" />
          <stop offset="100%" stopColor="#09090B" />
        </linearGradient>
        <linearGradient id="v7SqRim" x1="120" y1="20" x2="392" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FAFAFC" stopOpacity="0.34" />
          <stop offset="50%" stopColor="#FAFAFC" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#FAFAFC" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="118" fill="url(#v7SqBg)" />
      <rect x="21" y="21" width="470" height="470" rx="117" stroke="url(#v7SqRim)" strokeWidth="2.5" />
      <circle cx="256" cy="256" r="176" stroke="#FAFAFC" strokeWidth="2.8" />
      <path
        d="M 272 80.7 A 176 176 0 1 0 344 408.4 C 316 422, 286 410, 263 386 C 242 365, 224 344, 194 334 C 155 321, 134 282, 136 232 C 138 164, 193 97, 272 80.7 Z"
        fill="#FAFAFC"
      />
      <polygon points="214,142 234,142 265,222 296,142 316,142 273,246 257,246" fill="#FAFAFC" />
      <g fill="#FAFAFC">
        {bars.map((b, i) => {
          const anim = 0.72 + 0.34 * Math.abs(Math.sin(frame * 0.14 + i * 0.9));
          const h = Math.max(12, Math.min(72, b.base * anim));
          return <rect key={i} x={b.x} y={b.mid - h / 2} width={8.5} height={h} rx={4.25} />;
        })}
      </g>
    </svg>
  );
};
