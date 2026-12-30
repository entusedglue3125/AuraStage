import React from 'react';
import { Easing, interpolate } from 'remotion';

export const EASE = {
  linear: (t: number) => t,
  out: Easing.bezier(0.16, 1, 0.3, 1),
  snappy: Easing.bezier(0.19, 1, 0.22, 1),
  swift: Easing.bezier(0.4, 0, 0.2, 1),
  smooth: Easing.bezier(0.45, 0, 0.55, 1),
  exit: Easing.bezier(0.7, 0, 0.84, 0),
  overshoot: Easing.bezier(0.34, 1.4, 0.44, 1),
  riseOver: Easing.bezier(0.2, 1.25, 0.3, 1),
};

export const bezier = (x1: number, y1: number, x2: number, y2: number) =>
  Easing.bezier(x1, y1, x2, y2);

export const ramp = (
  frame: number,
  start: number,
  dur: number,
  easing: (t: number) => number = EASE.out,
): number => {
  if (dur <= 0) return frame >= start ? 1 : 0;
  return interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing,
  });
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const velocity = (
  posAt: (f: number) => number,
  frame: number,
  dt = 0.5,
): number => (posAt(frame + dt) - posAt(frame - dt)) / (2 * dt);

// Deterministic directional motion blur approximation (pure function of speed)
export const SpeedBlur: React.FC<{
  vx: number;
  vy: number;
  amount?: number;
  max?: number;
  children: React.ReactNode;
}> = ({ vx, vy, amount = 0.25, max = 18, children }) => {
  const speed = Math.hypot(vx, vy);
  const px = Math.min(max, speed * amount);
  if (px < 0.8) return <>{children}</>;
  const blur = (px * 0.35).toFixed(2);
  return (
    <div style={{ position: 'absolute', inset: 0, filter: `blur(${blur}px)` }}>
      {children}
    </div>
  );
};

// Subtle obsidian studio background stage with soft ambient glow pools (zero flashing)
export const ObsidianStage: React.FC<{
  intensity?: number;
  accentX?: number;
  accentY?: number;
  accent2X?: number;
  accent2Y?: number;
  children?: React.ReactNode;
}> = ({
  intensity = 1,
  accentX = 0.28,
  accentY = 0.25,
  accent2X = 0.78,
  accent2Y = 0.78,
  children,
}) => (
  <div
    style={{
      position: 'absolute',
      inset: 0,
      background: `
        radial-gradient(ellipse 68% 58% at ${accentX * 100}% ${accentY * 100}%, rgba(255, 85, 0, ${(0.14 * intensity).toFixed(3)}) 0%, rgba(255, 85, 0, 0) 68%),
        radial-gradient(ellipse 62% 54% at ${accent2X * 100}% ${accent2Y * 100}%, rgba(236, 72, 153, ${(0.12 * intensity).toFixed(3)}) 0%, rgba(236, 72, 153, 0) 68%),
        radial-gradient(ellipse 90% 80% at 50% 45%, #121319 0%, #09090b 65%, #050507 100%)
      `,
      overflow: 'hidden',
    }}
  >
    {children}
  </div>
);

// Bottom narrative caption matching Q11 readability (>=42px on 1080p)
export const GlassCaption: React.FC<{
  text: string;
  duration: number;
  bottom?: number;
  fontSize?: number;
  accentColor?: string;
  frame: number;
}> = ({ text, duration, bottom = 54, fontSize = 40, accentColor = '#ff5500', frame }) => {
  const enter = ramp(frame, 0, 12, EASE.out);
  const exit = 1 - ramp(frame, duration - 10, 10, EASE.exit);
  const op = enter * exit;
  if (op <= 0.01) return null;
  const dy = (1 - enter) * 14 - (1 - exit) * 8;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        opacity: op,
        transform: `translateY(${dy.toFixed(1)}px)`,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 16,
          padding: '14px 30px',
          borderRadius: 999,
          background: 'rgba(10, 11, 15, 0.80)',
          boxShadow:
            '0 18px 40px -12px rgba(0,0,0,0.68), inset 0 0 0 1px rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.18)',
          fontFamily: '"Inter", system-ui, sans-serif',
          fontSize,
          fontWeight: 500,
          letterSpacing: '-0.012em',
          color: '#f6f7f9',
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: accentColor,
            boxShadow: `0 0 12px ${accentColor}`,
            flexShrink: 0,
          }}
        />
        <span>{text}</span>
      </div>
    </div>
  );
};
