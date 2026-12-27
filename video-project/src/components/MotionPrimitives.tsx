import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { COLORS, bassAt, clamp01, easeOutCubic } from '../theme';

export const FONTS = {
  sans: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  serif: '"Instrument Serif", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

export const ObsidianBackdrop: React.FC<{
  frame: number;
  emberPos?: [number, number];
  violetPos?: [number, number];
  cyanPos?: [number, number];
  intensity?: number;
  gridOpacity?: number;
}> = ({
  frame,
  emberPos = [22, 24],
  violetPos = [78, 72],
  cyanPos = [80, 18],
  intensity = 1,
  gridOpacity = 0.045,
}) => {
  const bass = bassAt(frame);
  const driftX = Math.sin(frame * 0.014) * 2.5;
  const driftY = Math.cos(frame * 0.011) * 2.0;
  const pulse = 1 + bass * 0.25;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden', pointerEvents: 'none' }}>
      {/* Ember radial aura */}
      <div
        style={{
          position: 'absolute',
          inset: '-15%',
          background: `radial-gradient(circle at ${emberPos[0] + driftX}% ${emberPos[1] + driftY}%, rgba(255,85,0,${(
            0.22 *
            intensity *
            pulse
          ).toFixed(3)}) 0%, rgba(255,85,0,0) 48%)`,
        }}
      />
      {/* Violet ambient blob */}
      <div
        style={{
          position: 'absolute',
          inset: '-15%',
          background: `radial-gradient(circle at ${violetPos[0] - driftX}% ${violetPos[1] - driftY}%, rgba(123,44,191,${(
            0.24 *
            intensity
          ).toFixed(3)}) 0%, rgba(123,44,191,0) 52%)`,
        }}
      />
      {/* Cyan rim highlight */}
      <div
        style={{
          position: 'absolute',
          inset: '-15%',
          background: `radial-gradient(circle at ${cyanPos[0] + driftY}% ${cyanPos[1] - driftX}%, rgba(0,240,255,${(
            0.13 *
            intensity *
            pulse
          ).toFixed(3)}) 0%, rgba(0,240,255,0) 44%)`,
        }}
      />
      {/* Subtle architectural hairline grid */}
      {gridOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `linear-gradient(to right, rgba(255,255,255,${gridOpacity}) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,${gridOpacity}) 1px, transparent 1px)`,
            backgroundSize: '80px 80px',
            maskImage: 'radial-gradient(ellipse 78% 72% at 50% 50%, black 20%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 78% 72% at 50% 50%, black 20%, transparent 100%)',
          }}
        />
      )}
      {/* Cinematic obsidian vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 82% 82% at 50% 50%, transparent 50%, rgba(0,0,0,0.72) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

export const AnimatedCursor: React.FC<{
  x: number;
  y: number;
  press?: number;
  opacity?: number;
  rippleProgress?: number;
  rippleColor?: string;
}> = ({ x, y, press = 0, opacity = 1, rippleProgress = 0, rippleColor = COLORS.ember }) => {
  if (opacity <= 0.01) return null;
  const r = clamp01(rippleProgress);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        pointerEvents: 'none',
        opacity,
        zIndex: 80,
      }}
    >
      {r > 0.01 && r < 0.99 && (
        <div
          style={{
            position: 'absolute',
            left: -26,
            top: -26,
            width: 52,
            height: 52,
            borderRadius: '50%',
            border: `2.5px solid ${rippleColor}`,
            transform: `scale(${(0.35 + easeOutCubic(r) * 1.65).toFixed(3)})`,
            opacity: (1 - r) * 0.9,
          }}
        />
      )}
      <svg
        width={40}
        height={40}
        viewBox="0 0 24 24"
        style={{
          position: 'absolute',
          left: -5,
          top: -3,
          transform: `scale(${(1 - 0.16 * press).toFixed(3)})`,
          transformOrigin: '5px 3px',
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.65))',
        }}
      >
        <path
          d="M5 3.2 19 12l-6.4 1.3L9.4 19.6z"
          fill="#0B0C10"
          stroke="#FFFFFF"
          strokeWidth={1.7}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

export const ScanLineSweep: React.FC<{
  progress: number;
  color?: string;
  opacity?: number;
}> = ({ progress, color = '#FFFFFF', opacity = 0.28 }) => {
  const p = clamp01(progress);
  if (p <= 0 || p >= 1) return null;
  const leftPct = -35 + p * 170;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        borderRadius: 'inherit',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-25%',
          bottom: '-25%',
          left: `${leftPct}%`,
          width: '22%',
          transform: 'skewX(-22deg)',
          background: `linear-gradient(90deg, transparent 0%, ${color} 50%, transparent 100%)`,
          opacity: opacity * Math.sin(p * Math.PI),
        }}
      />
    </div>
  );
};

/** Deterministic pixelfx sprite-sheet player (30fps source sheets stepped cleanly at 60fps) */
export const PixelFxSprite: React.FC<{
  variant: 'crit-hit' | 'hit-spark';
  localFrame: number;
  x: number;
  y: number;
  scale?: number;
  opacity?: number;
}> = ({ variant, localFrame, x, y, scale = 2.6, opacity = 1 }) => {
  const cfg =
    variant === 'crit-hit'
      ? { file: 'pixelfx/crit-hit.png', frames: 28, w: 216, h: 136, cols: 5, rows: 6 }
      : { file: 'pixelfx/hit-spark.png', frames: 16, w: 136, h: 80, cols: 4, rows: 4 };

  // Source pixelfx sprites are 30fps; Remotion runs at 60fps -> advance 1 sprite frame every 2 video frames
  const spriteIdx = Math.floor(localFrame / 2);
  if (spriteIdx < 0 || spriteIdx >= cfg.frames) return null;

  const col = spriteIdx % cfg.cols;
  const row = Math.floor(spriteIdx / cfg.cols);

  return (
    <div
      style={{
        position: 'absolute',
        left: x - (cfg.w * scale) / 2,
        top: y - (cfg.h * scale) / 2,
        width: cfg.w * scale,
        height: cfg.h * scale,
        overflow: 'hidden',
        pointerEvents: 'none',
        opacity,
        mixBlendMode: 'screen',
        zIndex: 70,
      }}
    >
      <Img
        src={staticFile(cfg.file)}
        style={{
          width: cfg.w * cfg.cols * scale,
          height: cfg.h * cfg.rows * scale,
          maxWidth: 'none',
          transform: `translate3d(${-col * cfg.w * scale}px, ${-row * cfg.h * scale}px, 0)`,
          imageRendering: 'pixelated',
        }}
      />
    </div>
  );
};

export const LiquidGlassCard: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
  accentBorder?: string;
  radius?: number;
}> = ({ children, style, accentBorder, radius = 24 }) => (
  <div
    style={{
      position: 'relative',
      borderRadius: radius,
      background:
        'linear-gradient(155deg, rgba(26,28,40,0.82) 0%, rgba(11,12,18,0.88) 55%, rgba(16,18,28,0.84) 100%)',
      border: `1px solid ${accentBorder ?? 'rgba(255,255,255,0.14)'}`,
      boxShadow:
        '0 32px 80px -18px rgba(0,0,0,0.82), inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.05)',
      overflow: 'hidden',
      ...style,
    }}
  >
    {/* Top specular hairline */}
    <div
      style={{
        position: 'absolute',
        left: 24,
        right: 24,
        top: 0,
        height: 1.5,
        background:
          'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.45) 35%, rgba(255,255,255,0.22) 75%, transparent 100%)',
        pointerEvents: 'none',
        zIndex: 5,
      }}
    />
    {children}
  </div>
);

export const TagPill: React.FC<{
  label: string;
  color?: string;
  active?: boolean;
}> = ({ label, color = COLORS.ember, active = false }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      padding: '7px 15px',
      borderRadius: 999,
      fontFamily: FONTS.mono,
      fontSize: 13,
      fontWeight: 600,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      color: active ? '#050507' : COLORS.ink,
      background: active ? color : 'rgba(255,255,255,0.06)',
      border: `1px solid ${active ? color : 'rgba(255,255,255,0.16)'}`,
      boxShadow: active ? `0 0 24px ${color}66` : 'none',
    }}
  >
    <span
      style={{
        width: 7,
        height: 7,
        borderRadius: '50%',
        backgroundColor: active ? '#050507' : color,
      }}
    />
    {label}
  </div>
);
