import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { evolvePath } from "@remotion/paths";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface MaskedKineticTextProps {
  text: string;
  startFrame?: number;
  staggerFrames?: number;
  fontSize?: number;
  fontWeight?: 400 | 500 | 600;
  letterSpacing?: string;
  accentWordIndex?: number;
}

export const MaskedKineticText: React.FC<MaskedKineticTextProps> = ({
  text,
  startFrame = 4,
  staggerFrames = 2.2,
  fontSize = 112,
  fontWeight = 500,
  letterSpacing = "-0.035em",
  accentWordIndex,
}) => {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  let charCounter = 0;

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        justifyContent: "center",
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight,
        letterSpacing,
        lineHeight: 1.06,
        userSelect: "none",
      }}
    >
      {words.map((word, wIdx) => {
        const isAccented = accentWordIndex === wIdx;
        const wordChars = word.split("");
        return (
          <span
            key={`w-${wIdx}`}
            style={{
              display: "inline-flex",
              marginRight: wIdx < words.length - 1 ? "0.26em" : 0,
              overflow: "hidden",
              paddingBottom: "0.06em",
            }}
          >
            {wordChars.map((ch, cIdx) => {
              const globalIdx = charCounter++;
              const rel = frame - (startFrame + globalIdx * staggerFrames);
              const t = interpolate(rel, [0, 16], [0, 1], {
                easing: Easing.bezier(0.16, 1, 0.3, 1),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });

              const y = interpolate(t, [0, 1], [fontSize * 0.42, 0]);
              const opacity = interpolate(t, [0, 0.35, 1], [0, 0.9, 1]);

              return (
                <span
                  key={`c-${cIdx}`}
                  style={{
                    display: "inline-block",
                    transform: `translate3d(0, ${y}px, 0)`,
                    opacity,
                    color: isAccented ? PALETTE.accent : PALETTE.ink,
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
};

interface KineticTrackingHeadlineProps {
  text: string;
  startFrame?: number;
  durationFrames?: number;
  fontSize?: number;
  startTrackingEm?: number;
  endTrackingEm?: number;
}

/**
 * Film-title tracking contraction & scale focus pull.
 */
export const KineticTrackingHeadline: React.FC<KineticTrackingHeadlineProps> = ({
  text,
  startFrame = 0,
  durationFrames = 24,
  fontSize = 96,
  startTrackingEm = 0.22,
  endTrackingEm = -0.035,
}) => {
  const frame = useCurrentFrame();
  const rel = frame - startFrame;
  const p = interpolate(rel, [0, durationFrames], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const tracking = interpolate(p, [0, 1], [startTrackingEm, endTrackingEm]);
  const scale = interpolate(p, [0, 1], [1.08, 1]);
  const opacity = interpolate(p, [0, 0.3], [0, 1], { extrapolateRight: "clamp" });

  return (
    <div
      style={{
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight: 500,
        letterSpacing: `${tracking.toFixed(4)}em`,
        lineHeight: 1.05,
        color: PALETTE.ink,
        transform: `scale(${scale})`,
        opacity,
        userSelect: "none",
      }}
    >
      {text}
    </div>
  );
};

interface KineticWordFlipReelProps {
  items: string[];
  activeIndex: number;
  stepFrames: number;
  frameInStep: number;
  fontSize?: number;
}

/**
 * 3D vertical mechanical split-flap / drum reel cycling real feature names on the beat.
 */
export const KineticWordFlipReel: React.FC<KineticWordFlipReelProps> = ({
  items,
  activeIndex,
  frameInStep,
  fontSize = 84,
}) => {
  const current = items[Math.min(items.length - 1, Math.max(0, activeIndex))];
  const enter = interpolate(frameInStep, [0, 14], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const y = interpolate(enter, [0, 1], [48, 0]);
  const rotX = interpolate(enter, [0, 1], [-58, 0]);
  const opacity = interpolate(enter, [0, 0.4, 1], [0, 0.85, 1]);

  return (
    <div
      style={{
        height: fontSize * 1.25,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        perspective: 900,
      }}
    >
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize,
          fontWeight: 500,
          letterSpacing: "-0.035em",
          color: PALETTE.ink,
          transform: `translate3d(0, ${y}px, 0) rotateX(${rotX}deg)`,
          transformOrigin: "50% 60%",
          opacity,
        }}
      >
        {current}
      </div>
    </div>
  );
};

interface RollingCounterStatProps {
  target: number;
  decimals?: number;
  suffix?: string;
  startFrame: number;
  durationFrames?: number;
  fontSize?: number;
}

export const RollingCounterStat: React.FC<RollingCounterStatProps> = ({
  target,
  decimals = 0,
  suffix = "",
  startFrame,
  durationFrames = 32,
  fontSize = 72,
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame - startFrame, [0, durationFrames], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const val = target * p;
  const formatted = val.toFixed(decimals);

  return (
    <span
      style={{
        fontFamily: FONT_DISPLAY,
        fontSize,
        fontWeight: 500,
        letterSpacing: "-0.03em",
        fontVariantNumeric: "tabular-nums",
        color: PALETTE.ink,
      }}
    >
      {formatted}
      <span style={{ color: PALETTE.secondary, fontSize: fontSize * 0.56, marginLeft: 8 }}>
        {suffix}
      </span>
    </span>
  );
};

interface RadialFftRingProps {
  bins: number[];
  radius?: number;
  maxBarHeight?: number;
}

/**
 * Geometric 48-spoke circular radial audio analyzer in neutral graphite + single warm-amber peak.
 */
export const RadialFftRing: React.FC<RadialFftRingProps> = ({
  bins,
  radius = 230,
  maxBarHeight = 56,
}) => {
  const count = bins.length;
  const peakIdx = bins.indexOf(Math.max(...bins));
  const cx = radius + maxBarHeight + 16;
  const size = cx * 2;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none">
      <circle
        cx={cx}
        cy={cx}
        r={radius - 6}
        stroke={PALETTE.ink}
        strokeOpacity="0.09"
        strokeWidth="1"
      />
      {bins.map((b, i) => {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        const len = Math.max(8, b * maxBarHeight);
        const x1 = cx + Math.cos(angle) * radius;
        const y1 = cx + Math.sin(angle) * radius;
        const x2 = cx + Math.cos(angle) * (radius + len);
        const y2 = cx + Math.sin(angle) * (radius + len);
        const isPeak = i === peakIdx;

        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={isPeak ? PALETTE.accent : PALETTE.ink}
            strokeOpacity={isPeak ? 1 : 0.28 + b * 0.58}
            strokeWidth={isPeak ? 3 : 2}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
};

interface HairlineIrisProps {
  startFrame: number;
  durationFrames?: number;
}

export const HairlineIris: React.FC<HairlineIrisProps> = ({
  startFrame,
  durationFrames = 16,
}) => {
  const frame = useCurrentFrame();
  const rel = frame - startFrame;
  if (rel < 0 || rel > durationFrames) return null;

  const progress = interpolate(rel, [0, durationFrames], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ringScale = interpolate(progress, [0, 1], [0.22, 10.5]);
  const opacity = interpolate(progress, [0, 0.25, 1], [0.85, 0.7, 0]);
  const sweepPath = "M 150 20 A 130 130 0 1 1 149.9 20";
  const evolved = evolvePath(Math.min(1, progress * 1.3), sweepPath);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 60,
      }}
    >
      <div
        style={{
          width: 300,
          height: 300,
          transform: `scale(${ringScale})`,
          opacity,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="300" height="300" viewBox="0 0 300 300" fill="none">
          <circle
            cx="150"
            cy="150"
            r="138"
            stroke={PALETTE.ink}
            strokeOpacity="0.22"
            strokeWidth="1.5"
          />
          <path
            d={sweepPath}
            stroke={PALETTE.accent}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={evolved.strokeDasharray}
            strokeDashoffset={evolved.strokeDashoffset}
          />
        </svg>
      </div>
    </div>
  );
};

interface MatteSurfaceCardProps {
  children: React.ReactNode;
  active?: boolean;
  width?: number;
  height?: number;
  borderRadius?: number;
  padding?: number;
  preserve3d?: boolean;
  style?: React.CSSProperties;
}

export const MatteSurfaceCard: React.FC<MatteSurfaceCardProps> = ({
  children,
  active = false,
  width,
  height,
  borderRadius = 16,
  padding = 16,
  preserve3d = false,
  style,
}) => {
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        borderRadius,
        padding,
        overflow: preserve3d ? "visible" : "hidden",
        transformStyle: preserve3d ? "preserve-3d" : undefined,
        backgroundColor: active ? PALETTE.raised : PALETTE.surface,
        boxShadow: `0 24px 64px rgba(0, 0, 0, 0.65), inset 0 1px 0 ${PALETTE.topHighlight}, inset 0 0 0 1px ${active ? PALETTE.hairlineStrong : PALETTE.hairline}`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
