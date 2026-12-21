import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, PALETTE } from "../theme";

interface ArchitecturalGridCanvasProps {
  /** Slow pan offset driven by camera motion so canvas feels continuous */
  panX?: number;
  panY?: number;
  /** Warm amber/coral glow shift opacity (0..1) for editorial high-contrast beats */
  warmth?: number;
  /** Optional top-left / bottom-right grid coordinates */
  coordsLabel?: string;
}

/**
 * Tactile dot-grid & hairline drafting canvas (from Paper & Arrow 2.5):
 * Replaces dead flat black voids with subtle depth & spatial motion continuity.
 */
export const ArchitecturalGridCanvas: React.FC<ArchitecturalGridCanvasProps> = ({
  panX = 0,
  panY = 0,
  warmth = 0,
  coordsLabel = "VERSE // 60FPS",
}) => {
  const { width, height } = useVideoConfig();
  const cell = width > height ? 36 : 32;
  const gx = ((panX % cell) + cell) % cell;
  const gy = ((panY % cell) + cell) % cell;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {/* Subtle warm radial stage gradient (prevents yuv420p WhatsApp banding on darks) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse 80% 65% at 50% 42%, rgba(224, 159, 90, ${0.06 + warmth * 0.12}) 0%, rgba(255, 107, 74, ${warmth * 0.06}) 42%, rgba(11, 11, 15, 0) 78%)`,
        }}
      />

      {/* Precision SVG dot-matrix + major hairline grid moving smoothly with camera pan */}
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0, opacity: 0.72 }}
      >
        <defs>
          <pattern
            id="verse-dot-grid"
            x={gx}
            y={gy}
            width={cell}
            height={cell}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={cell / 2} cy={cell / 2} r={1.15} fill="rgba(244, 244, 246, 0.14)" />
          </pattern>
          <pattern
            id="verse-major-grid"
            x={((panX % (cell * 6)) + cell * 6) % (cell * 6)}
            y={((panY % (cell * 6)) + cell * 6) % (cell * 6)}
            width={cell * 6}
            height={cell * 6}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${cell * 6} 0 L 0 0 0 ${cell * 6}`}
              fill="none"
              stroke="rgba(244, 244, 246, 0.045)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#verse-major-grid)" />
        <rect width={width} height={height} fill="url(#verse-dot-grid)" />
      </svg>

      {/* Subtle corner registration badge */}
      <div
        style={{
          position: "absolute",
          bottom: 24,
          left: 32,
          fontFamily: FONT_MONO,
          fontSize: 11,
          letterSpacing: "0.08em",
          color: "rgba(244, 244, 246, 0.34)",
        }}
      >
        {coordsLabel}
      </div>
    </div>
  );
};

interface RegistrationFrameProps {
  children: React.ReactNode;
  label?: string;
  accentDot?: boolean;
  dashed?: boolean;
  borderColor?: string;
  padding?: number;
  style?: React.CSSProperties;
}

/**
 * Arrow 2.5 & Paper-inspired precision selection frame with + crosshair vertices and status tag.
 */
export const RegistrationFrame: React.FC<RegistrationFrameProps> = ({
  children,
  label,
  accentDot = true,
  dashed = false,
  borderColor = PALETTE.hairlineStrong,
  padding = 0,
  style,
}) => {
  const cross = (pos: React.CSSProperties) => (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      style={{ position: "absolute", pointerEvents: "none", zIndex: 5, ...pos }}
    >
      <path d="M6 0V12M0 6H12" stroke={PALETTE.accent} strokeWidth="1.4" />
    </svg>
  );

  return (
    <div
      style={{
        position: "relative",
        padding,
        border: `1px ${dashed ? "dashed" : "solid"} ${borderColor}`,
        ...style,
      }}
    >
      {cross({ top: -6, left: -6 })}
      {cross({ top: -6, right: -6 })}
      {cross({ bottom: -6, left: -6 })}
      {cross({ bottom: -6, right: -6 })}

      {label && (
        <div
          style={{
            position: "absolute",
            top: -32,
            left: 16,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontFamily: FONT_MONO,
            fontSize: 15,
            fontWeight: 500,
            color: "rgba(244, 244, 246, 0.88)",
            whiteSpace: "nowrap",
            letterSpacing: "0.02em",
          }}
        >
          {accentDot && (
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                backgroundColor: PALETTE.coral,
              }}
            />
          )}
          <span>{label}</span>
        </div>
      )}

      {children}
    </div>
  );
};

interface WireframeRevealProps {
  children: React.ReactNode;
  startFrame: number;
  wipeStartFrame: number;
  wipeDuration?: number;
  borderRadius?: number;
  label?: string;
}

/**
 * Paper-inspired dashed skeleton wireframe that wipes cleanly into the rendered 60fps UI.
 */
export const WireframeReveal: React.FC<WireframeRevealProps> = ({
  children,
  startFrame,
  wipeStartFrame,
  wipeDuration = 22,
  borderRadius = 20,
  label = "RENDERING ENGINE",
}) => {
  const frame = useCurrentFrame();
  const relWipe = interpolate(
    frame,
    [wipeStartFrame, wipeStartFrame + wipeDuration],
    [0, 1],
    {
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );
  const wireOpacity = interpolate(frame, [startFrame, startFrame + 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", opacity: wireOpacity }}>
      {/* Dashed wireframe skeleton beneath */}
      {relWipe < 0.99 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius,
            border: `1.5px dashed ${PALETTE.accent}`,
            backgroundColor: "rgba(23, 23, 30, 0.72)",
            padding: 24,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.accent }}>
              {label}
            </span>
            <div style={{ width: 72, height: 10, borderRadius: 4, border: `1px dashed ${PALETTE.hairlineStrong}` }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "center" }}>
            <div style={{ width: "68%", height: 26, borderRadius: 6, border: `1px dashed ${PALETTE.hairlineStrong}` }} />
            <div style={{ width: "44%", height: 16, borderRadius: 6, border: `1px dashed ${PALETTE.hairline}` }} />
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ flex: 1, height: 14, borderRadius: 4, border: `1px dashed ${PALETTE.hairline}` }} />
            <div style={{ width: 64, height: 14, borderRadius: 4, border: `1px dashed ${PALETTE.accent}` }} />
          </div>
        </div>
      )}

      {/* Snapped live render sweeping in from top-left */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          clipPath: `inset(0 ${100 * (1 - relWipe)}% 0 0 round ${borderRadius}px)`,
        }}
      >
        {children}
      </div>

      {/* Crisp sweeping scanline beam */}
      {relWipe > 0.02 && relWipe < 0.98 && (
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${relWipe * 100}%`,
            width: 2,
            background: PALETTE.coral,
            boxShadow: `0 0 14px ${PALETTE.coral}`,
            zIndex: 20,
          }}
        />
      )}
    </div>
  );
};

interface CursorWaypoint {
  frame: number;
  x: number;
  y: number;
  click?: boolean;
}

/**
 * Taste Skill & Bencho animated pointer cursor with smooth easing, press bounce, and click ripple.
 */
export const KineticCursor: React.FC<{ waypoints: CursorWaypoint[]; opacity?: number }> = ({
  waypoints,
  opacity = 1,
}) => {
  const frame = useCurrentFrame();
  if (waypoints.length === 0 || opacity <= 0.01) return null;

  let curX = waypoints[0].x;
  let curY = waypoints[0].y;
  let clickPulse = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const t = interpolate(frame, [a.frame, b.frame], [0, 1], {
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      curX = a.x + (b.x - a.x) * t;
      curY = a.y + (b.y - a.y) * t;
      break;
    } else if (frame > b.frame) {
      curX = b.x;
      curY = b.y;
    }
  }

  for (const wp of waypoints) {
    if (wp.click && frame >= wp.frame && frame <= wp.frame + 18) {
      const rel = frame - wp.frame;
      clickPulse = Math.max(clickPulse, 1 - rel / 18);
    }
  }

  const pressScale = clickPulse > 0.55 ? 0.84 : 1;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${curX}px, ${curY}px, 0)`,
        opacity,
        pointerEvents: "none",
        zIndex: 80,
      }}
    >
      {/* Click expansion ring */}
      {clickPulse > 0.02 && (
        <div
          style={{
            position: "absolute",
            left: -18,
            top: -18,
            width: 36,
            height: 36,
            borderRadius: "50%",
            border: `2px solid ${PALETTE.coral}`,
            transform: `scale(${0.4 + (1 - clickPulse) * 1.4})`,
            opacity: clickPulse,
          }}
        />
      )}

      {/* High-contrast crisp pointer vector */}
      <svg
        width="30"
        height="34"
        viewBox="0 0 24 28"
        style={{
          transform: `scale(${pressScale})`,
          transformOrigin: "2px 2px",
          filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.65))",
        }}
      >
        <path
          d="M3 2L20 13.5L11.5 15.2L15.2 23.5L11.8 25L8 16.5L3 21.5V2Z"
          fill="#FFFFFF"
          stroke="#0B0B0F"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
