import React from "react";
import { Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import { MatteSurfaceCard, RollingCounterStat } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

export const Scene7Numbers: React.FC<{ headline?: string }> = ({ headline = "Zero Electron" }) => {
  const frame = useCurrentFrame(); // 0..252 (27.60s..31.80s abs)
  const { fps } = useVideoConfig();

  // Horizontal architectural rule draw (frame 0..24)
  const ruleProg = interpolate(frame, [0, 26], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const evolvedRule = evolvePath(ruleProg, "M 0 2 L 1520 2");

  const statsIn = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 18, stiffness: 220, mass: 0.78 } });
  const webIn = spring({ frame: Math.max(0, frame - 68), fps, config: { damping: 18, stiffness: 200, mass: 0.8 } });

  const tagReveal = interpolate(frame, [88, 118], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const sceneOut = interpolate(frame, [238, 251], [1, 0], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        opacity: sceneOut,
        overflow: "hidden",
      }}
    >
      {/* Top Architectural 3-Column Tabular KPI Grid */}
      <div
        style={{
          position: "absolute",
          left: 200,
          right: 200,
          top: 96,
          opacity: statsIn,
          transform: `translate3d(0, ${interpolate(statsIn, [0, 1], [24, 0])}px, 0)`,
          zIndex: 25,
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 32,
            marginBottom: 24,
          }}
        >
          <MatteSurfaceCard padding={28} borderRadius={16}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.muted, marginBottom: 10 }}>
              Audio pipeline latency
            </div>
            <RollingCounterStat target={0.8} decimals={1} suffix="ms" startFrame={8} durationFrames={30} fontSize={74} />
          </MatteSurfaceCard>

          <MatteSurfaceCard padding={28} borderRadius={16}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.muted, marginBottom: 10 }}>
              FFT spectrum bins
            </div>
            <RollingCounterStat target={2048} decimals={0} suffix="pt" startFrame={14} durationFrames={34} fontSize={74} />
          </MatteSurfaceCard>

          <MatteSurfaceCard active padding={28} borderRadius={16}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.accent, marginBottom: 10 }}>
              Native render loop
            </div>
            <RollingCounterStat target={60} decimals={0} suffix="fps" startFrame={20} durationFrames={30} fontSize={74} />
          </MatteSurfaceCard>
        </div>

        {/* Hairline Horizontal Divider Draw */}
        <svg width="1520" height="4" viewBox="0 0 1520 4" style={{ display: "block" }}>
          <path
            d="M 0 2 L 1520 2"
            stroke={PALETTE.ink}
            strokeOpacity="0.14"
            strokeWidth="1.5"
            strokeDasharray={evolvedRule.strokeDasharray}
            strokeDashoffset={evolvedRule.strokeDashoffset}
          />
        </svg>
      </div>

      {/* Bottom Half: Real Web-Engine Video Showcase + Horizontal Statement Wipe */}
      {frame >= 66 && (
        <div
          style={{
            position: "absolute",
            left: 200,
            right: 200,
            top: 344,
            bottom: 76,
            display: "grid",
            gridTemplateColumns: "0.78fr 1.22fr",
            gap: 36,
            alignItems: "center",
            opacity: webIn,
            transform: `translate3d(0, ${interpolate(webIn, [0, 1], [44, 0])}px, 0)`,
            zIndex: 20,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: PALETTE.muted }}>
              aurastaged · GTK4 + WebKit
            </span>
            <h2
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: 64,
                fontWeight: 500,
                letterSpacing: "-0.035em",
                lineHeight: 1.06,
                color: PALETTE.ink,
                clipPath: `inset(0 ${100 * (1 - tagReveal)}% 0 0)`,
              }}
            >
              {headline}.
              <br />
              <span style={{ color: PALETTE.secondary }}>Pure Rust core.</span>
            </h2>
            <p style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: PALETTE.muted, lineHeight: 1.4 }}>
              PipeWire &amp; WASAPI loopback capture without browser bloat.
            </p>
          </div>

          <MatteSurfaceCard height={536} borderRadius={20} padding={12}>
            <div style={{ width: "100%", height: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#09090B" }}>
              <OffthreadVideo
                src={staticFile("assets/clips/clip-standby.mp4")}
                muted
                startFrom={60}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
          </MatteSurfaceCard>
        </div>
      )}
    </div>
  );
};
