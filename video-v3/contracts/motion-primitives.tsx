import React from 'react';
import { AbsoluteFill, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, EASING, FONTS, RADIUS, SHADOWS, SPRINGS, STUDIO_OKLCH } from './design-tokens';
import {
  ambientDriftOklch,
  mixOklab,
  mixOklabCss,
  oklabAlpha,
  oklabLinearGradient,
  oklabRadialGradient,
  shiftLightness,
  sineEaseInOut,
  toOklchCss,
  toSrgbHex,
  withAlpha,
  type OklchColor,
} from './oklab-color';

/**
 * Pure-2D deterministic frame-driven motion primitives for Verse v3.
 * Dark Studio OKLCH/Oklab Pipeline: Seed Hue 250° | Max Chroma 0.140.
 *
 * STRICT CONTRACT:
 * - Driven exclusively by Remotion useCurrentFrame / interpolate / spring.
 * - All color morphs, opacity fades, and gradients interpolate in rectangular Oklab.
 * - Lightness leads hue (smooth Sine ease-in-out +0.05 L sweeps & hairline reveals).
 * - ZERO CSS transitions or CSS @keyframes animations.
 * - ZERO WebGL / Three.js / 3D dependencies.
 * - ZERO emojis.
 */

const clampOpts = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/* ── 1. SnappyTextStretch ─────────────────────────────────────────────────── */
export interface SnappyTextStretchProps {
  text: string;
  startFrame?: number;
  durationFrames?: number;
  staggerFrames?: number;
  mode?: 'words' | 'inflate';
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  letterSpacing?: string;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  style?: React.CSSProperties;
}

export const SnappyTextStretch: React.FC<SnappyTextStretchProps> = ({
  text,
  startFrame = 0,
  durationFrames = 26,
  staggerFrames = 4,
  mode = 'words',
  fontFamily = FONTS.display,
  fontSize = 84,
  fontWeight = 800,
  color = COLORS.text.primary,
  letterSpacing = '-0.03em',
  lineHeight = 1.04,
  textAlign = 'center',
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (mode === 'inflate') {
    const p = spring({
      frame: Math.max(0, frame - startFrame),
      fps,
      config: SPRINGS.isleNotch,
    });
    const visible = frame >= startFrame;
    const scale = visible ? interpolate(p, [0, 1], [0.8, 1]) : 0.8;
    const scaleX = visible ? interpolate(p, [0, 0.55, 1], [1.14, 0.98, 1], clampOpts) : 1.14;
    const opacity = visible
      ? interpolate(frame - startFrame, [0, 8], [0, 1], clampOpts)
      : 0;
    const tracking = visible
      ? `${interpolate(p, [0, 1], [0.12, -0.02])}em`
      : '0.12em';

    return (
      <div
        style={{
          fontFamily,
          fontSize,
          fontWeight,
          color,
          lineHeight,
          textAlign,
          letterSpacing: tracking,
          opacity,
          transform: `scale(${scale * scaleX}, ${scale})`,
          transformOrigin: 'center center',
          ...style,
        }}
      >
        {text}
      </div>
    );
  }

  const words = text.split(/\s+/).filter(Boolean);
  const effectiveStagger = Math.min(staggerFrames, words.length > 1 ? 26 / (words.length - 1) : 0);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent:
          textAlign === 'left' ? 'flex-start' : textAlign === 'right' ? 'flex-end' : 'center',
        columnGap: '0.26em',
        rowGap: '0.08em',
        fontFamily,
        fontSize,
        fontWeight,
        color,
        letterSpacing,
        lineHeight,
        textAlign,
        ...style,
      }}
    >
      {words.map((word, idx) => {
        const local = frame - (startFrame + idx * effectiveStagger);
        const t = interpolate(local, [0, durationFrames], [0, 1], {
          ...clampOpts,
          easing: EASING.expoOut,
        });
        const yPct = interpolate(t, [0, 1], [112, 0]);
        const scaleX = interpolate(t, [0, 0.6, 1], [1.18, 1.03, 1], clampOpts);
        const scaleY = interpolate(t, [0, 0.6, 1], [0.86, 0.99, 1], clampOpts);
        const opacity = interpolate(t, [0, 0.25, 1], [0, 1, 1], clampOpts);

        return (
          <span
            key={`${word}_${idx}`}
            style={{
              display: 'inline-block',
              overflow: 'hidden',
              paddingBottom: '0.08em',
              marginBottom: '-0.08em',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                opacity,
                transform: `translate3d(0, ${yPct}%, 0) scale(${scaleX}, ${scaleY})`,
                transformOrigin: 'left bottom',
              }}
            >
              {word}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/* ── 2. SplitRevealMask ───────────────────────────────────────────────────── */
export interface SplitRevealMaskProps {
  children: React.ReactNode;
  startFrame?: number;
  durationFrames?: number;
  direction?: 'horizontal' | 'vertical' | 'left' | 'right' | 'up';
  borderRadius?: number;
  style?: React.CSSProperties;
}

export const SplitRevealMask: React.FC<SplitRevealMaskProps> = ({
  children,
  startFrame = 0,
  durationFrames = 32,
  direction = 'horizontal',
  borderRadius = 0,
  style,
}) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame - startFrame, [0, durationFrames], [0, 1], {
    ...clampOpts,
    easing: EASING.dramaticInOut,
  });

  let clipPath = 'inset(0% 0% 0% 0%)';
  if (direction === 'horizontal') {
    const pad = (1 - t) * 50;
    clipPath = `inset(0% ${pad}% 0% ${pad}% round ${borderRadius}px)`;
  } else if (direction === 'vertical') {
    const pad = (1 - t) * 50;
    clipPath = `inset(${pad}% 0% ${pad}% 0% round ${borderRadius}px)`;
  } else if (direction === 'left') {
    clipPath = `inset(0% ${(1 - t) * 100}% 0% 0% round ${borderRadius}px)`;
  } else if (direction === 'right') {
    clipPath = `inset(0% 0% 0% ${(1 - t) * 100}% round ${borderRadius}px)`;
  } else {
    clipPath = `inset(${(1 - t) * 100}% 0% 0% 0% round ${borderRadius}px)`;
  }

  return (
    <div
      style={{
        clipPath,
        WebkitClipPath: clipPath,
        opacity: t > 0.005 ? 1 : 0,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* ── 3. ImageStretchTransition ──────────────────────────────────────────── */
export interface ImageStretchTransitionProps {
  children: React.ReactNode;
  startFrame?: number;
  durationFrames?: number;
  direction?: 'left' | 'right' | 'center';
  innerScaleFrom?: number;
  borderRadius?: number;
  style?: React.CSSProperties;
}

export const ImageStretchTransition: React.FC<ImageStretchTransitionProps> = ({
  children,
  startFrame = 0,
  durationFrames = 30,
  direction = 'left',
  innerScaleFrom = 1.18,
  borderRadius = RADIUS.lg,
  style,
}) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame - startFrame, [0, durationFrames], [0, 1], {
    ...clampOpts,
    easing: EASING.dramaticInOut,
  });

  const clipPath =
    direction === 'center'
      ? `inset(${(1 - t) * 14}% ${(1 - t) * 22}% ${(1 - t) * 14}% ${(1 - t) * 22}% round ${borderRadius}px)`
      : direction === 'right'
        ? `inset(0% 0% 0% ${(1 - t) * 100}% round ${borderRadius}px)`
        : `inset(0% ${(1 - t) * 100}% 0% 0% round ${borderRadius}px)`;

  const scaleX = interpolate(t, [0, 0.5, 1], [1.14, 1.05, 1], clampOpts);
  const innerScale = interpolate(t, [0, 1], [innerScaleFrom, 1], clampOpts);

  return (
    <div
      style={{
        overflow: 'hidden',
        clipPath,
        WebkitClipPath: clipPath,
        borderRadius,
        opacity: t > 0.005 ? 1 : 0,
        transform: `scaleX(${scaleX})`,
        transformOrigin: direction === 'right' ? 'right center' : direction === 'left' ? 'left center' : 'center',
        ...style,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `scale(${innerScale})`,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </div>
    </div>
  );
};

/* ── 4. SmoothCursor ──────────────────────────────────────────────────────── */
export interface CursorKeyframe {
  frame: number;
  x: number;
  y: number;
  click?: boolean;
}

export interface SmoothCursorProps {
  path: readonly CursorKeyframe[];
  size?: number;
  color?: string;
  accentColor?: string;
  showRippleOnClick?: boolean;
  label?: string;
}

export const SmoothCursor: React.FC<SmoothCursorProps> = ({
  path,
  size = 34,
  color = COLORS.text.primary,
  accentColor = COLORS.accent.ember,
  showRippleOnClick = true,
  label,
}) => {
  const frame = useCurrentFrame();
  if (path.length === 0) return null;

  const first = path[0];
  const last = path[path.length - 1];
  if (frame < first.frame - 12 || frame > last.frame + 45) return null;

  let x = first.x;
  let y = first.y;
  let angleDeg = 0;

  if (frame >= last.frame) {
    x = last.x;
    y = last.y;
  } else if (frame > first.frame) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      if (frame >= a.frame && frame <= b.frame) {
        const span = Math.max(1, b.frame - a.frame);
        const t = interpolate(frame - a.frame, [0, span], [0, 1], {
          ...clampOpts,
          easing: EASING.expoOut,
        });
        x = interpolate(t, [0, 1], [a.x, b.x]);
        y = interpolate(t, [0, 1], [a.y, b.y]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const speed = Math.hypot(dx, dy) / span;
        angleDeg = Math.max(-10, Math.min(10, (dx > 0 ? 1 : -1) * speed * 0.16 + dy * 0.008));
        break;
      }
    }
  }

  let clickSquash = 1;
  const activeClickFrames: Array<{ frame: number; x: number; y: number }> = [];
  for (const pt of path) {
    if (!pt.click) continue;
    const d = frame - pt.frame;
    if (d >= 0 && d <= 14) {
      clickSquash = interpolate(d, [0, 4, 14], [1, 0.84, 1], clampOpts);
    }
    if (showRippleOnClick && d >= 0 && d <= 36) {
      activeClickFrames.push({ frame: pt.frame, x: pt.x, y: pt.y });
    }
  }

  const appearOpacity = interpolate(frame - (first.frame - 12), [0, 10], [0, 1], clampOpts);

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 90 }}>
      {activeClickFrames.map((clk, idx) => (
        <RippleRing
          key={`${clk.frame}_${idx}`}
          x={clk.x}
          y={clk.y}
          startFrame={clk.frame}
          durationFrames={34}
          maxRadius={68}
          color={accentColor}
          strokeWidth={2.5}
        />
      ))}

      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          opacity: appearOpacity,
          transform: `translate(-4px, -3px) rotate(${angleDeg}deg) scale(${clickSquash})`,
          transformOrigin: '4px 3px',
          filter: `drop-shadow(0 8px 16px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.72)})`,
        }}
      >
        <svg width={size} height={size * 1.15} viewBox="0 0 28 32" fill="none">
          <path
            d="M3 2.5L24.5 14.8L14.8 16.9L10.6 26.8L3 2.5Z"
            fill={color}
            stroke={toOklchCss(STUDIO_OKLCH.canvas)}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        </svg>

        {label && (
          <div
            style={{
              position: 'absolute',
              left: size * 0.62,
              top: size * 0.72,
              padding: '3px 10px',
              borderRadius: RADIUS.pill,
              backgroundColor: accentColor,
              color: COLORS.text.inkDark,
              fontFamily: FONTS.sans,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
              boxShadow: `0 6px 18px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.55)}`,
            }}
          >
            {label}
          </div>
        )}
      </div>
    </div>
  );
};

/* ── 5. RippleRing ────────────────────────────────────────────────────────── */
export interface RippleRingProps {
  x: number;
  y: number;
  startFrame: number;
  durationFrames?: number;
  minRadius?: number;
  maxRadius?: number;
  color?: string;
  strokeWidth?: number;
  rings?: number;
}

export const RippleRing: React.FC<RippleRingProps> = ({
  x,
  y,
  startFrame,
  durationFrames = 36,
  minRadius = 8,
  maxRadius = 110,
  color = COLORS.accent.ember,
  strokeWidth = 2.5,
  rings = 2,
}) => {
  const frame = useCurrentFrame();

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {Array.from({ length: rings }).map((_, idx) => {
        const delay = idx * 6;
        const local = frame - (startFrame + delay);
        if (local < 0 || local > durationFrames) return null;
        const t = interpolate(local, [0, durationFrames], [0, 1], {
          ...clampOpts,
          easing: EASING.expoOut,
        });
        const r = interpolate(t, [0, 1], [minRadius, maxRadius]);
        const opacity = interpolate(t, [0, 0.15, 1], [0.78, 0.64, 0]);
        const size = r * 2;
        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: x - r,
              top: y - r,
              width: size,
              height: size,
              borderRadius: '50%',
              border: `${Math.max(1, strokeWidth * (1 - t * 0.45))}px solid ${color}`,
              opacity,
            }}
          />
        );
      })}
    </div>
  );
};

/* ── 6. KeycapPop ─────────────────────────────────────────────────────────── */
export interface KeycapPopProps {
  label: string;
  sublabel?: string;
  pressFrame?: number;
  enterFrame?: number;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  style?: React.CSSProperties;
}

export const KeycapPop: React.FC<KeycapPopProps> = ({
  label,
  sublabel,
  pressFrame,
  enterFrame = 0,
  accentColor = COLORS.accent.ember,
  size = 'md',
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: SPRINGS.keycap,
  });
  const isEntered = frame >= enterFrame;

  let pressDepth = 0;
  let glow = 0;
  if (typeof pressFrame === 'number') {
    const d = frame - pressFrame;
    if (d >= 0 && d <= 24) {
      pressDepth = interpolate(d, [0, 4, 18], [0, 1, 0], clampOpts);
      glow = interpolate(d, [0, 3, 24], [0, 1, 0], clampOpts);
    }
  }

  const dims =
    size === 'lg'
      ? { minW: 84, h: 78, font: 32, px: 20 }
      : size === 'sm'
        ? { minW: 44, h: 40, font: 18, px: 10 }
        : { minW: 62, h: 58, font: 24, px: 14 };

  const yOffset = (isEntered ? interpolate(enter, [0, 1], [18, 0]) : 18) + pressDepth * 5;
  const scale = (isEntered ? interpolate(enter, [0, 1], [0.85, 1]) : 0.85) * (1 - pressDepth * 0.06);
  const opacity = isEntered ? interpolate(frame - enterFrame, [0, 6], [0, 1], clampOpts) : 0;

  // Oklab blend between elevated surface and focal accent when pressed
  const bgCss =
    glow > 0.02
      ? mixOklabCss(STUDIO_OKLCH.elevated, STUDIO_OKLCH.focalAccent, glow)
      : COLORS.obsidian.elevated;
  const textCss =
    glow > 0.45
      ? mixOklabCss(STUDIO_OKLCH.primaryText, STUDIO_OKLCH.canvas, (glow - 0.45) / 0.55)
      : COLORS.text.primary;
  const useCustomAccent = glow > 0.15 && accentColor !== COLORS.accent.ember;

  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        opacity,
        transform: `translate3d(0, ${yOffset}px, 0) scale(${scale})`,
        ...style,
      }}
    >
      <div
        style={{
          minWidth: dims.minW,
          height: dims.h,
          padding: `0 ${dims.px}px`,
          borderRadius: RADIUS.sm + 2,
          backgroundColor: useCustomAccent ? accentColor : bgCss,
          border: `1px solid ${mixOklabCss(STUDIO_OKLCH.hairline, STUDIO_OKLCH.focalAccent, glow * 0.72)}`,
          boxShadow:
            glow > 0.12
              ? `0 0 28px ${withAlpha(STUDIO_OKLCH.focalAccent, glow * 0.45)}, inset 0 1px 0 ${withAlpha(STUDIO_OKLCH.primaryText, 0.36)}`
              : SHADOWS.keycap,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: FONTS.mono,
          fontSize: dims.font,
          fontWeight: 700,
          color: useCustomAccent ? COLORS.text.inkDark : textCss,
          letterSpacing: '-0.02em',
        }}
      >
        {label}
      </div>
      {sublabel && (
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: 12,
            fontWeight: 600,
            color: glow > 0.15 ? COLORS.text.primary : COLORS.text.muted,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          {sublabel}
        </span>
      )}
    </div>
  );
};

/* ── 7. BeatGlowRim2D ─────────────────────────────────────────────────────── */
export interface BeatGlowRim2DProps {
  primaryColor?: OklchColor | string;
  secondaryColor?: OklchColor | string;
  bass?: number;
  thickness?: number;
  intensity?: number;
  borderRadius?: number;
}

/**
 * Constrained Oklab bezel breathing rim (H in [235°, 265°], C <= 0.14).
 * Animates lightness ahead of subtle hue drift using Sine ease-in-out.
 */
export const BeatGlowRim2D: React.FC<BeatGlowRim2DProps> = ({
  bass = 0.5,
  thickness = 52,
  intensity = 1,
  borderRadius = 0,
}) => {
  const frame = useCurrentFrame();
  const breath = sineEaseInOut(0.5 + 0.5 * Math.sin(frame * 0.032));
  const c1 = mixOklab(STUDIO_OKLCH.ambientWash, STUDIO_OKLCH.focalAccent, breath * 0.68 + bass * 0.25);
  const c2 = ambientDriftOklch(frame * 0.015, 0.42 + bass * 0.22, frame * 0.011);
  const alpha = Math.max(0.16, Math.min(0.88, (0.24 + bass * 0.52) * intensity));
  const px = Math.max(16, Math.min(120, thickness));

  const mask = (dir: string) =>
    `linear-gradient(to ${dir}, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.34) 44%, transparent 100%)`;

  const horiz = oklabLinearGradient('90deg', [
    [c1, '0%'],
    [c2, '50%'],
    [c1, '100%'],
  ]);
  const vert = oklabLinearGradient('180deg', [
    [c1, '0%'],
    [c2, '50%'],
    [c1, '100%'],
  ]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        borderRadius,
        zIndex: 60,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: px,
          opacity: alpha,
          background: horiz,
          maskImage: mask('bottom'),
          WebkitMaskImage: mask('bottom'),
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: px,
          opacity: alpha,
          background: horiz,
          maskImage: mask('top'),
          WebkitMaskImage: mask('top'),
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: px,
          opacity: alpha,
          background: vert,
          maskImage: mask('right'),
          WebkitMaskImage: mask('right'),
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          width: px,
          opacity: alpha,
          background: vert,
          maskImage: mask('left'),
          WebkitMaskImage: mask('left'),
        }}
      />
    </div>
  );
};

/* ── 8. ScanLineSweep (Sine ease-in-out +0.05 L Oklab sheen) ──────────────── */
export interface ScanLineSweepProps {
  startFrame?: number;
  durationFrames?: number;
  color?: string;
  angleDeg?: number;
  bandWidthPx?: number;
  opacity?: number;
  borderRadius?: number;
  deltaL?: number;
}

export const ScanLineSweep: React.FC<ScanLineSweepProps> = ({
  startFrame = 0,
  durationFrames = 44,
  angleDeg = 22,
  bandWidthPx = 220,
  opacity = 0.72,
  borderRadius = 0,
  deltaL = 0.05,
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  if (local < 0 || local > durationFrames) return null;

  const u = Math.max(0, Math.min(1, local / Math.max(1, durationFrames)));
  const t = sineEaseInOut(u);
  const xPct = interpolate(t, [0, 1], [-35, 135]);
  const fade = Math.sin(Math.PI * u);

  const edgeCol = { ...shiftLightness(STUDIO_OKLCH.elevated, deltaL * 0.4), alpha: 0 };
  const peakCol = { ...shiftLightness(STUDIO_OKLCH.elevated, deltaL + 0.14), alpha: opacity * fade * 0.46 };
  const accentEdge = { ...STUDIO_OKLCH.focalAccent, alpha: opacity * fade * 0.18 };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        borderRadius,
        zIndex: 55,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-40%',
          bottom: '-40%',
          left: `${xPct}%`,
          width: bandWidthPx,
          transform: `translateX(-50%) rotate(${angleDeg}deg)`,
          background: oklabLinearGradient('90deg', [
            [edgeCol, '0%'],
            [accentEdge, '38%'],
            [peakCol, '50%'],
            [accentEdge, '62%'],
            [edgeCol, '100%'],
          ]),
        }}
      />
    </div>
  );
};

/* ── 8b. SurfaceLightnessSheen (+0.05 L continuous Sine ease-in-out sweep) ── */
export interface SurfaceLightnessSheenProps {
  periodFrames?: number;
  phaseOffset?: number;
  deltaL?: number;
  borderRadius?: number;
  angleDeg?: number;
  intensity?: number;
}

export const SurfaceLightnessSheen: React.FC<SurfaceLightnessSheenProps> = ({
  periodFrames = 180,
  phaseOffset = 0,
  deltaL = 0.05,
  borderRadius = 0,
  angleDeg = 128,
  intensity = 1,
}) => {
  const frame = useCurrentFrame();
  const cycle = (((frame + phaseOffset) % periodFrames) + periodFrames) % periodFrames;
  const u = cycle / periodFrames;
  const pos = interpolate(sineEaseInOut(u), [0, 1], [-20, 120]);
  const lifted = shiftLightness(STUDIO_OKLCH.elevated, deltaL + 0.04);
  const edge = { ...STUDIO_OKLCH.elevated, alpha: 0 };
  const peak = { ...lifted, alpha: 0.42 * intensity };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        borderRadius,
        background: oklabLinearGradient(`${angleDeg}deg`, [
          [edge, `${Math.max(0, pos - 28)}%`],
          [peak, `${pos}%`],
          [edge, `${Math.min(100, pos + 28)}%`],
        ]),
      }}
    />
  );
};

/* ── 8c. HairlineStrokeReveal (Oklab hairline border draw-on) ─────────────── */
export interface HairlineStrokeRevealProps {
  width: number;
  height: number;
  borderRadius?: number;
  startFrame?: number;
  durationFrames?: number;
  strokeWidth?: number;
  glint?: boolean;
}

export const HairlineStrokeReveal: React.FC<HairlineStrokeRevealProps> = ({
  width,
  height,
  borderRadius = RADIUS.lg,
  startFrame = 0,
  durationFrames = 48,
  strokeWidth = 1.25,
  glint = true,
}) => {
  const frame = useCurrentFrame();
  const u = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, durationFrames)));
  const t = sineEaseInOut(u);
  const perimeter = 2 * (width + height) - 8 * borderRadius + 2 * Math.PI * borderRadius;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 40 }}
    >
      <rect
        x={0.75}
        y={0.75}
        width={Math.max(1, width - 1.5)}
        height={Math.max(1, height - 1.5)}
        rx={borderRadius}
        stroke={toOklchCss(STUDIO_OKLCH.hairline)}
        strokeWidth={strokeWidth}
        strokeDasharray={perimeter}
        strokeDashoffset={perimeter * (1 - t)}
        strokeOpacity={0.95}
      />
      {glint && u > 0.02 && u < 0.98 && (
        <rect
          x={0.75}
          y={0.75}
          width={Math.max(1, width - 1.5)}
          height={Math.max(1, height - 1.5)}
          rx={borderRadius}
          stroke={toOklchCss(STUDIO_OKLCH.focalAccent)}
          strokeWidth={strokeWidth + 0.5}
          strokeDasharray={`68 ${perimeter}`}
          strokeDashoffset={perimeter * (1 - t)}
          strokeOpacity={Math.sin(Math.PI * u) * 0.72}
        />
      )}
    </svg>
  );
};

/* ── 8d. MonochromeFilmGrain (1–2% anti-banding luma overlay) ─────────────── */
export interface MonochromeFilmGrainProps {
  opacity?: number;
}

export const MonochromeFilmGrain: React.FC<MonochromeFilmGrainProps> = ({ opacity = 0.012 }) => {
  const frame = useCurrentFrame();
  // Step offset deterministically at ~15fps cadence for organic, low-flicker luma dither
  const step = Math.floor(frame / 4);
  const offsetX = (step * 73) % 256;
  const offsetY = (step * 137) % 256;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 999,
        opacity,
        mixBlendMode: 'soft-light',
        backgroundImage: `url(${staticFile('fresh/mono-grain-256.png')})`,
        backgroundRepeat: 'repeat',
        backgroundSize: '256px 256px',
        backgroundPosition: `${offsetX}px ${offsetY}px`,
      }}
    />
  );
};

/* ── 9. VerseLogoSVG ──────────────────────────────────────────────────────── */
export interface VerseLogoSVGProps {
  size?: number;
  soundwaveProgress?: number;
  showSquircle?: boolean;
  style?: React.CSSProperties;
}

export const VerseLogoSVG: React.FC<VerseLogoSVGProps> = ({
  size = 160,
  soundwaveProgress,
  showSquircle = true,
  style,
}) => {
  const bars = [
    { x: 223, y: 294, h: 16 },
    { x: 237.5, y: 283, h: 36 },
    { x: 252, y: 287, h: 28 },
    { x: 266.5, y: 269, h: 62 },
    { x: 281, y: 282, h: 38 },
    { x: 295.5, y: 293, h: 17 },
  ];

  const centerBaseline = 300;
  const uid = `verseLogo_${size}`;
  const bgTop = toSrgbHex(STUDIO_OKLCH.elevated);
  const bgBot = toSrgbHex(STUDIO_OKLCH.canvas);
  const rimHi = toSrgbHex(STUDIO_OKLCH.primaryText);
  const rimStroke = toSrgbHex(STUDIO_OKLCH.hairline);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      style={style}
    >
      <defs>
        <linearGradient id={`${uid}_bg`} x1="256" y1="20" x2="256" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={bgTop} />
          <stop offset="100%" stopColor={bgBot} />
        </linearGradient>
        <linearGradient id={`${uid}_rim`} x1="120" y1="20" x2="392" y2="492" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={rimHi} stopOpacity={0.28} />
          <stop offset="50%" stopColor={rimStroke} stopOpacity={0.95} />
          <stop offset="100%" stopColor={rimHi} stopOpacity={0.20} />
        </linearGradient>
      </defs>

      {showSquircle && (
        <>
          <rect x="20" y="20" width="472" height="472" rx="118" fill={`url(#${uid}_bg)`} />
          <rect x="21" y="21" width="470" height="470" rx="117" stroke={`url(#${uid}_rim)`} strokeWidth="2" />
        </>
      )}

      <circle cx="256" cy="256" r="176" stroke={rimHi} strokeWidth="2.6" />

      <path
        d="M 272 80.7 A 176 176 0 1 0 344 408.4 C 316 422, 286 410, 263 386 C 242 365, 224 344, 194 334 C 155 321, 134 282, 136 232 C 138 164, 193 97, 272 80.7 Z"
        fill={rimHi}
      />

      <polygon points="214,142 234,142 265,222 296,142 316,142 273,246 257,246" fill={rimHi} />

      <g fill={rimHi}>
        {bars.map((bar, i) => {
          const factor =
            typeof soundwaveProgress === 'number'
              ? 0.72 + 0.36 * Math.sin(soundwaveProgress * Math.PI * 2 + i * 0.9)
              : 1;
          const h = bar.h * factor;
          const y = typeof soundwaveProgress === 'number' ? centerBaseline - h / 2 : bar.y;
          return <rect key={bar.x} x={bar.x} y={y} width="8.5" height={h} rx="4.25" />;
        })}
      </g>
    </svg>
  );
};

/* ── 10. AmbientBackdrop (Constrained 235°..265° Oklab drift, C 0.04..0.07) ─ */
export interface AmbientBackdropProps {
  primaryColor?: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  glowOpacity?: number;
  baseColor?: string;
  children?: React.ReactNode;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  glowOpacity = 0.24,
  baseColor = COLORS.obsidian.base,
  children,
}) => {
  const frame = useCurrentFrame();
  const driftA = frame * 0.006;
  const driftB = frame * 0.0045;

  const ax = 26 + Math.sin(driftA) * 9;
  const ay = 28 + Math.cos(driftA * 0.8) * 7;
  const bx = 76 + Math.cos(driftB) * 8;
  const by = 72 + Math.sin(driftB * 0.9) * 8;
  const cx = 50 + Math.sin(driftA * 0.55) * 14;
  const cy = 14 + Math.cos(driftB * 0.65) * 6;

  // Strictly H in [235°, 265°] and low C in [0.024, 0.048] so 85% stays Matte Pale-Black + Dull Slate-Blue
  const lobeA = ambientDriftOklch(driftA * 0.6 + 1.2, 0.34, driftA * 0.4);
  const lobeB = ambientDriftOklch(driftB * 0.55 - 0.9, 0.31, driftB * 0.45 + 1.0);
  const lobeC = ambientDriftOklch(driftA * 0.35, 0.36, driftB * 0.3 + 2.1);

  return (
    <AbsoluteFill style={{ backgroundColor: baseColor, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: '-10%',
          background: [
            oklabRadialGradient(`52% 48% at ${ax}% ${ay}%`, [
              [{ ...lobeA, alpha: glowOpacity * 0.95 }, '0%'],
              ['transparent', '72%'],
            ]),
            oklabRadialGradient(`46% 44% at ${bx}% ${by}%`, [
              [{ ...lobeB, alpha: glowOpacity * 0.82 }, '0%'],
              ['transparent', '70%'],
            ]),
            oklabRadialGradient(`38% 36% at ${cx}% ${cy}%`, [
              [{ ...lobeC, alpha: glowOpacity * 0.54 }, '0%'],
              ['transparent', '68%'],
            ]),
          ].join(', '),
        }}
      />

      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: oklabRadialGradient('ellipse 86% 82% at 50% 50%', [
            [{ ...STUDIO_OKLCH.canvas, alpha: 0 }, '42%'],
            [{ ...STUDIO_OKLCH.voidDeep, alpha: 0.68 }, '100%'],
          ]),
          pointerEvents: 'none',
        }}
      />

      {children}
    </AbsoluteFill>
  );
};

// ── 11. Extruded3DText (6–8 slate-blue Oklab depth slices + perspective tilt) ─
export interface Extruded3DTextProps {
  text: string;
  startFrame?: number;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  faceColor?: string;
  letterSpacing?: string;
  lineHeight?: number;
  slices?: number;
  depthStepPx?: number;
  initialRotateX?: number;
  initialRotateY?: number;
  settleRotateX?: number;
  settleRotateY?: number;
  style?: React.CSSProperties;
}

export const Extruded3DText: React.FC<Extruded3DTextProps> = ({
  text,
  startFrame = 0,
  fontFamily = FONTS.display,
  fontSize = 148,
  fontWeight = 900,
  faceColor = COLORS.text.primary,
  letterSpacing = '-0.04em',
  lineHeight = 1.0,
  slices = 7,
  depthStepPx = 2.8,
  initialRotateX = 18,
  initialRotateY = -22,
  settleRotateX = 5,
  settleRotateY = -7,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = Math.max(0, frame - startFrame);
  const p = spring({ frame: local, fps, config: SPRINGS.isleNotch });
  const visible = frame >= startFrame;

  const floatX = Math.sin(local * 0.032) * 2.2;
  const floatY = Math.cos(local * 0.025) * 3.0;
  const rotX = (visible ? interpolate(p, [0, 1], [initialRotateX, settleRotateX]) : initialRotateX) + floatX;
  const rotY = (visible ? interpolate(p, [0, 1], [initialRotateY, settleRotateY]) : initialRotateY) + floatY;
  const scale = visible ? interpolate(p, [0, 1], [0.84, 1.0]) : 0.84;
  const opacity = visible ? interpolate(local, [0, 10], [0, 1], clampOpts) : 0;
  const safeSlices = Math.max(4, Math.min(9, slices));

  return (
    <div
      style={{
        perspective: 1000,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity,
        ...style,
      }}
    >
      <div
        style={{
          position: 'relative',
          transformStyle: 'preserve-3d',
          transform: `scale(${scale}) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
          transformOrigin: 'center center',
          display: 'inline-block',
        }}
      >
        {/* Layered Dull Slate-Blue Oklab depth slices */}
        {Array.from({ length: safeSlices }).map((_, i) => {
          const depthIdx = safeSlices - i; // back-to-front
          const frac = i / Math.max(1, safeSlices - 1);
          const sliceColor = mixOklabCss(STUDIO_OKLCH.canvasLow, STUDIO_OKLCH.hairline, frac * 0.85);
          const z = -depthIdx * depthStepPx;
          return (
            <span
              key={depthIdx}
              aria-hidden
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                fontFamily,
                fontSize,
                fontWeight,
                letterSpacing,
                lineHeight,
                color: sliceColor,
                whiteSpace: 'nowrap',
                transform: `translate3d(${depthIdx * 1.1}px, ${depthIdx * 1.05}px, ${z}px)`,
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            >
              {text}
            </span>
          );
        })}

        {/* Crisp Front Face */}
        <span
          style={{
            position: 'relative',
            display: 'inline-block',
            fontFamily,
            fontSize,
            fontWeight,
            letterSpacing,
            lineHeight,
            color: faceColor,
            whiteSpace: 'nowrap',
            transform: 'translate3d(0, 0, 2px)',
            textShadow: `0 18px 42px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.72)}`,
          }}
        >
          {text}
        </span>
      </div>
    </div>
  );
};

// ── 12. CurvedArcText (SVG <textPath> arched upper label) ───────────────────
export interface CurvedArcTextProps {
  id: string;
  text: string;
  width?: number;
  height?: number;
  radiusX?: number;
  radiusY?: number;
  fontSize?: number;
  letterSpacing?: string;
  startFrame?: number;
  durationFrames?: number;
  style?: React.CSSProperties;
}

export const CurvedArcText: React.FC<CurvedArcTextProps> = ({
  id,
  text,
  width = 1160,
  height = 200,
  radiusX = 520,
  radiusY = 148,
  fontSize = 19,
  letterSpacing = '0.24em',
  startFrame = 0,
  durationFrames = 26,
  style,
}) => {
  const frame = useCurrentFrame();
  const u = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, durationFrames)));
  const reveal = sineEaseInOut(u);
  const cx = width / 2;
  const cy = height - 10;
  const d = `M ${cx - radiusX} ${cy} A ${radiusX} ${radiusY} 0 0 1 ${cx + radiusX} ${cy}`;
  const segments = text.split('·');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        overflow: 'visible',
        pointerEvents: 'none',
        opacity: reveal,
        transform: `translate3d(0, ${(1 - reveal) * 14}px, 0)`,
        ...style,
      }}
    >
      <defs>
        <path id={id} d={d} fill="none" />
      </defs>
      <text
        fontFamily={FONTS.mono}
        fontSize={fontSize}
        fontWeight={600}
        letterSpacing={letterSpacing}
        fill={toOklchCss(STUDIO_OKLCH.mutedText)}
      >
        <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">
          {segments.map((seg, i) => (
            <React.Fragment key={`${seg}_${i}`}>
              {i > 0 && <tspan fill={toOklchCss(STUDIO_OKLCH.acidVolt)}> · </tspan>}
              <tspan>{seg.trim()}</tspan>
            </React.Fragment>
          ))}
        </textPath>
      </text>
    </svg>
  );
};

// ── 13. CircularOrbitText (Rotating circular SVG <textPath> ring) ───────────
export interface CircularOrbitTextProps {
  id: string;
  text: string;
  radius: number;
  fontSize?: number;
  letterSpacing?: string;
  speedDegPerFrame?: number;
  opacity?: number;
  style?: React.CSSProperties;
}

export const CircularOrbitText: React.FC<CircularOrbitTextProps> = ({
  id,
  text,
  radius,
  fontSize = 15,
  letterSpacing = '0.22em',
  speedDegPerFrame = 0.22,
  opacity = 0.88,
  style,
}) => {
  const frame = useCurrentFrame();
  const pad = Math.ceil(fontSize * 2.4);
  const box = (radius + pad) * 2;
  const cx = box / 2;
  const cy = box / 2;
  const d = `M ${cx}, ${cy - radius} a ${radius},${radius} 0 1,1 0,${radius * 2} a ${radius},${radius} 0 1,1 0,-${radius * 2}`;
  const segments = text.split('·').filter((s) => s.trim().length > 0);
  const rot = frame * speedDegPerFrame;

  return (
    <svg
      width={box}
      height={box}
      viewBox={`0 0 ${box} ${box}`}
      style={{
        overflow: 'visible',
        pointerEvents: 'none',
        opacity,
        transform: `rotate(${rot}deg)`,
        transformOrigin: 'center center',
        ...style,
      }}
    >
      <defs>
        <path id={id} d={d} fill="none" />
      </defs>
      <text
        fontFamily={FONTS.mono}
        fontSize={fontSize}
        fontWeight={600}
        letterSpacing={letterSpacing}
        fill={toOklchCss(STUDIO_OKLCH.mutedText)}
      >
        <textPath href={`#${id}`} startOffset="0%">
          {segments.map((seg, i) => (
            <React.Fragment key={`${seg}_${i}`}>
              <tspan>{seg.trim()}</tspan>
              <tspan fill={toOklchCss(STUDIO_OKLCH.acidVolt)}> · </tspan>
            </React.Fragment>
          ))}
        </textPath>
      </text>
    </svg>
  );
};

// ── 14. VoltHighlighterBlock (Left-to-right Acid Volt wipe w/ Knockout Dark) ─
export interface VoltHighlighterBlockProps {
  text: string;
  startFrame?: number;
  wipeFrames?: number;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  letterSpacing?: string;
  paddingX?: number;
  paddingY?: number;
  borderRadius?: number;
  baseColor?: string;
  style?: React.CSSProperties;
}

export const VoltHighlighterBlock: React.FC<VoltHighlighterBlockProps> = ({
  text,
  startFrame = 0,
  wipeFrames = 18,
  fontFamily = FONTS.display,
  fontSize = 68,
  fontWeight = 900,
  letterSpacing = '-0.03em',
  paddingX = 18,
  paddingY = 6,
  borderRadius = 8,
  baseColor = COLORS.text.primary,
  style,
}) => {
  const frame = useCurrentFrame();
  const enterT = interpolate(frame - (startFrame - 6), [0, 14], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });
  const wipeT = interpolate(frame - startFrame, [0, wipeFrames], [0, 1], {
    ...clampOpts,
    easing: EASING.dramaticInOut,
  });
  const rightInset = `${(1 - wipeT) * 100}%`;

  const commonTextStyle: React.CSSProperties = {
    fontFamily,
    fontSize,
    fontWeight,
    letterSpacing,
    lineHeight: 1.08,
    padding: `${paddingY}px ${paddingX}px`,
    whiteSpace: 'nowrap',
    display: 'inline-block',
  };

  return (
    <div
      style={{
        position: 'relative',
        display: 'inline-block',
        overflow: 'hidden',
        borderRadius,
        opacity: enterT,
        transform: `translate3d(0, ${(1 - enterT) * 28}px, 0)`,
        ...style,
      }}
    >
      {/* Base crisp white text */}
      <span style={{ ...commonTextStyle, color: baseColor }}>{text}</span>

      {/* Synchronized Acid Volt highlighter wipe inverting covered glyphs to Knockout Dark */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: COLORS.accent.ember,
          borderRadius,
          clipPath: `inset(0% ${rightInset} 0% 0%)`,
          WebkitClipPath: `inset(0% ${rightInset} 0% 0%)`,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <span style={{ ...commonTextStyle, color: COLORS.text.inkDark }}>{text}</span>
      </div>
    </div>
  );
};

// ── 15. IndustrialCrosshairs (1px corner '+' registration marks) ─────────────
export interface IndustrialCrosshairsProps {
  insetX?: number;
  insetY?: number;
  size?: number;
  activePulse?: number;
}

export const IndustrialCrosshairs: React.FC<IndustrialCrosshairsProps> = ({
  insetX = 64,
  insetY = 54,
  size = 18,
  activePulse = 0,
}) => {
  const stroke = toOklchCss(STUDIO_OKLCH.hairline);
  const dotCol = toOklchCss(STUDIO_OKLCH.acidVolt);
  const corners = [
    { left: insetX, top: insetY },
    { right: insetX, top: insetY },
    { left: insetX, bottom: insetY },
    { right: insetX, bottom: insetY },
  ];

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 52 }}>
      {corners.map((pos, i) => (
        <svg
          key={i}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ position: 'absolute', ...pos, opacity: 0.72 + activePulse * 0.25 }}
        >
          <line x1={size / 2} y1={0} x2={size / 2} y2={size} stroke={stroke} strokeWidth={1} />
          <line x1={0} y1={size / 2} x2={size} y2={size / 2} stroke={stroke} strokeWidth={1} />
          {activePulse > 0.25 && (
            <circle cx={size / 2} cy={size / 2} r={1.8} fill={dotCol} opacity={activePulse} />
          )}
        </svg>
      ))}
    </div>
  );
};

// ── 16. KineticMarqueeBand (Low-opacity background kinetic ticker) ───────────
export interface KineticMarqueeBandProps {
  text: string;
  top?: number;
  fontSize?: number;
  speedPxPerFrame?: number;
  opacity?: number;
  reverse?: boolean;
}

export const KineticMarqueeBand: React.FC<KineticMarqueeBandProps> = ({
  text,
  top = 420,
  fontSize = 140,
  speedPxPerFrame = 1.6,
  opacity = 0.14,
  reverse = false,
}) => {
  const frame = useCurrentFrame();
  const unit = `${text}  ·  ${text}  ·  ${text}  ·  ${text}`;
  const shift = ((frame * speedPxPerFrame) % 1600) * (reverse ? 1 : -1);

  return (
    <div
      style={{
        position: 'absolute',
        left: -400,
        right: -400,
        top,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 1,
        opacity,
      }}
    >
      <div
        style={{
          fontFamily: FONTS.display,
          fontSize,
          fontWeight: 900,
          letterSpacing: '0.06em',
          color: toOklchCss(STUDIO_OKLCH.hairline),
          whiteSpace: 'nowrap',
          transform: `translate3d(${shift}px, 0, 0)`,
        }}
      >
        {unit}
      </div>
    </div>
  );
};

// Re-export common helpers for convenient single-import usage inside scenes
export {
  ambientDriftOklch,
  mixOklab,
  mixOklabCss,
  oklabAlpha,
  oklabLinearGradient,
  oklabRadialGradient,
  shiftLightness,
  sineEaseInOut,
  toOklchCss,
  withAlpha,
};
