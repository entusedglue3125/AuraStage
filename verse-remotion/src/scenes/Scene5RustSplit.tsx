import React from "react";
import { Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas, RegistrationFrame } from "../components/CanvasPrimitives";
import { MatteSurfaceCard, RollingCounterStat } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const PIPELINE_STEPS = [
  { tag: "DAEMON", title: "aurastaged", detail: "Async Tokio core · 0 Electron" },
  { tag: "AUDIO", title: "PipeWire & WASAPI", detail: "2048-pt FFT loopback tap" },
  { tag: "RENDER", title: "60fps Native Shell", detail: "GTK4 + Electron WebGL" },
];

/**
 * Act 5 (0:24-0:29 | 0..300f): Native Rust Architecture Proof (Paper-style pipeline-to-canvas split).
 */
export const Scene5RustSplit: React.FC<{ headline?: string }> = ({ headline = "Zero Electron" }) => {
  const frame = useCurrentFrame(); // 0..300
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 200, mass: 0.78 } });
  const barProg = interpolate(frame, [28, 84], [0, 1], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Smooth zoom-out fade into Outro CTA
  const sceneOut = interpolate(frame, [282, 299], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: enter * sceneOut,
        transform: `scale(${interpolate(enter, [0, 1], [1.04, 1])})`,
        overflow: "hidden",
      }}
    >
      <ArchitecturalGridCanvas panX={frame * 0.9} panY={-frame * 0.5} warmth={0.22} coordsLabel="05 // PURE RUST CORE · ZERO BLOAT" />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: isVertical ? "68px 50px" : "44px 100px",
          gap: isVertical ? 28 : 28,
          zIndex: 20,
        }}
      >
        {/* Top Metrics Monoliths */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: isVertical ? 14 : 24,
          }}
        >
          {[
            { label: "Audio latency", target: 0.8, decimals: 1, suffix: "ms", start: 4, dur: 28, accent: false },
            { label: "FFT bins", target: 2048, decimals: 0, suffix: "pt", start: 10, dur: 30, accent: false },
            { label: "Render lock", target: 60, decimals: 0, suffix: "fps", start: 16, dur: 28, accent: true },
          ].map((stat) => (
            <MatteSurfaceCard
              key={stat.label}
              borderRadius={16}
              padding={isVertical ? 18 : 22}
              style={{ display: "flex", flexDirection: "column", gap: 6 }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: isVertical ? 16 : 13,
                  color: stat.accent ? PALETTE.accent : PALETTE.muted,
                }}
              >
                {stat.label}
              </span>
              <RollingCounterStat
                target={stat.target}
                decimals={stat.decimals}
                suffix={stat.suffix}
                startFrame={stat.start}
                durationFrames={stat.dur}
                fontSize={isVertical ? 50 : 68}
              />
            </MatteSurfaceCard>
          ))}
        </div>

        {/* Paper-Style Split Morph: Pipeline Architecture <-> Live 60fps Standby Stage */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isVertical ? "1fr" : "0.94fr 1.06fr",
            gap: isVertical ? 40 : 40,
            alignItems: "stretch",
          }}
        >
          {/* Left / Top: Rust Pipeline + Latency Bar Breakdown (Taste Skill latency chart) */}
          <MatteSurfaceCard borderRadius={20} padding={isVertical ? 24 : 28} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 18 }}>
            <div>
              <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.accent, marginBottom: 6 }}>
                ARCHITECTURE PROOF
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 50 : 52, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.06, color: PALETTE.white }}>
                {headline}.
                <br />
                <span style={{ color: PALETTE.secondary }}>Pure Rust core.</span>
              </div>
            </div>

            {/* 3-Node Spec Pipeline */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {PIPELINE_STEPS.map((st, idx) => {
                const stepIn = spring({
                  frame: Math.max(0, frame - 18 - idx * 12),
                  fps,
                  config: { damping: 18, stiffness: 230, mass: 0.7 },
                });
                return (
                  <div
                    key={st.tag}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: isVertical ? "14px 18px" : "12px 16px",
                      borderRadius: 12,
                      backgroundColor: PALETTE.deepSurface,
                      boxShadow: `inset 0 0 0 1px ${idx === 2 ? PALETTE.coral : PALETTE.hairline}`,
                      opacity: stepIn,
                      transform: `translate3d(${interpolate(stepIn, [0, 1], [-18, 0])}px, 0, 0)`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 14 : 11, color: PALETTE.accent, fontWeight: 600 }}>
                        {st.tag}
                      </span>
                      <span style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 24 : 20, fontWeight: 600, color: PALETTE.ink }}>
                        {st.title}
                      </span>
                    </div>
                    <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 12, color: PALETTE.muted }}>
                      {st.detail}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Latency Comparison Bar */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 10, borderTop: `1px solid ${PALETTE.hairline}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.muted }}>
                <span>IPC PIPELINE OVERHEAD</span>
                <span style={{ color: PALETTE.accent }}>52x FASTER</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 92, fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.muted }}>Electron</span>
                <div style={{ flex: 1, height: 10, borderRadius: 4, backgroundColor: PALETTE.raised, overflow: "hidden" }}>
                  <div style={{ width: `${barProg * 86}%`, height: "100%", backgroundColor: "rgba(244,244,246,0.28)" }} />
                </div>
                <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.muted }}>42 ms</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 92, fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.ink, fontWeight: 600 }}>Verse</span>
                <div style={{ flex: 1, height: 10, borderRadius: 4, backgroundColor: PALETTE.raised, overflow: "hidden" }}>
                  <div style={{ width: `${Math.max(4, barProg * 6)}%`, height: "100%", backgroundColor: PALETTE.coral }} />
                </div>
                <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.coral, fontWeight: 600 }}>0.8 ms</span>
              </div>
            </div>
          </MatteSurfaceCard>

          {/* Right / Bottom: Live Synced Standby 60fps Canvas */}
          <RegistrationFrame
            label="● Synced Native Output · 60 fps"
            borderColor={PALETTE.hairlineStrong}
            style={{ width: "100%", height: isVertical ? 545 : 536, borderRadius: 20 }}
          >
            <MatteSurfaceCard padding={10} borderRadius={20} style={{ width: "100%", height: "100%" }}>
              <div style={{ width: "100%", height: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
                <OffthreadVideo
                  src={staticFile("assets/clips/clip-standby.mp4")}
                  muted
                  startFrom={60}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              </div>
            </MatteSurfaceCard>
          </RegistrationFrame>
        </div>
      </div>
    </div>
  );
};
