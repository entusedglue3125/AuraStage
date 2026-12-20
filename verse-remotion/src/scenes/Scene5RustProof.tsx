import React from "react";
import { Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas, RegistrationFrame } from "../components/CanvasPrimitives";
import { KineticHeadline, PAPER_CREAM, PAPER_INK, PAPER_SUB, TASTE_ORANGE, VerticalWipe } from "../components/TastePrimitives";
import { MatteSurfaceCard, RollingCounterStat } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const PIPELINE_NODES = [
  { tag: "DAEMON", title: "aurastaged", detail: "Tokio async Rust core" },
  { tag: "AUDIO", title: "PipeWire & WASAPI", detail: "2048-pt FFT loopback" },
  { tag: "RENDER", title: "60fps Native Shell", detail: "GTK4 + WebKit / Electron" },
];

/**
 * Act 5 (0:23-0:29 | 0..360f): Native Rust Architecture Proof.
 * - 0..136f: Warm cream high-contrast editorial callout ("Zero Electron." -> circled "Pure Rust core.")
 * - 136..360f: Vertical wipe into dark architectural pipeline split + live PipeWire & WASAPI proof.
 */
export const Scene5RustProof: React.FC<{ headline?: string }> = () => {
  const frame = useCurrentFrame(); // 0..360
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const hfSlamsSrc = isVertical ? "assets/hf/hf-slams-9x16.mp4" : "assets/hf/hf-slams-16x9.mp4";

  const splitStart = 102;
  const barProg = interpolate(frame, [splitStart + 20, splitStart + 78], [0, 1], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", backgroundColor: PAPER_CREAM }}>
      {/* BEAT A (0..124f): HyperFrames Optious Slams ("Zero Electron. ->" -> "Pure Rust core.") */}
      {frame < splitStart + 22 && (
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <OffthreadVideo
            src={staticFile(hfSlamsSrc)}
            muted
            startFrom={78}
            playbackRate={0.72}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </div>
      )}

      {/* BEAT B (136..360f): Vertical Wipe to Dark Architectural Pipeline Split + Live 60fps Video */}
      {frame >= splitStart && (
        <VerticalWipe startFrame={splitStart} durationFrames={22} direction="up">
          <div style={{ position: "absolute", inset: 0 }}>
            <ArchitecturalGridCanvas panX={frame * 0.9} panY={-frame * 0.5} warmth={0.28} coordsLabel="05 // PURE RUST CORE · ZERO BLOAT" />

            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                padding: isVertical ? "68px 50px" : "44px 100px",
                gap: isVertical ? 32 : 28,
                zIndex: 20,
              }}
            >
              {/* Top Metric Monoliths */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: isVertical ? 14 : 24 }}>
                {[
                  { label: "Audio latency", target: 0.8, decimals: 1, suffix: "ms", start: splitStart + 10, accent: false },
                  { label: "FFT bins", target: 2048, decimals: 0, suffix: "pt", start: splitStart + 16, accent: false },
                  { label: "Render lock", target: 60, decimals: 0, suffix: "fps", start: splitStart + 22, accent: true },
                ].map((stat) => (
                  <MatteSurfaceCard key={stat.label} borderRadius={16} padding={isVertical ? 18 : 22} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: stat.accent ? TASTE_ORANGE : PALETTE.muted }}>
                      {stat.label}
                    </span>
                    <RollingCounterStat target={stat.target} decimals={stat.decimals} suffix={stat.suffix} startFrame={stat.start} durationFrames={28} fontSize={isVertical ? 50 : 68} />
                  </MatteSurfaceCard>
                ))}
              </div>

              {/* Pipeline Spec <-> Synced 60fps Stage */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isVertical ? "1fr" : "0.94fr 1.06fr",
                  gap: isVertical ? 40 : 40,
                  alignItems: "stretch",
                }}
              >
                <MatteSurfaceCard borderRadius={20} padding={isVertical ? 24 : 28} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 18 }}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 48 : 50, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.06, color: PALETTE.white }}>
                    Zero Electron.
                    <br />
                    <span style={{ color: TASTE_ORANGE }}>Pure Rust core.</span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {PIPELINE_NODES.map((st, idx) => {
                      const stepIn = spring({
                        frame: Math.max(0, frame - (splitStart + 18 + idx * 10)),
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
                            boxShadow: `inset 0 0 0 1px ${idx === 2 ? TASTE_ORANGE : PALETTE.hairline}`,
                            opacity: stepIn,
                            transform: `translate3d(${interpolate(stepIn, [0, 1], [-18, 0])}px, 0, 0)`,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 14 : 11, color: TASTE_ORANGE, fontWeight: 700 }}>{st.tag}</span>
                            <span style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 24 : 20, fontWeight: 600, color: PALETTE.ink }}>{st.title}</span>
                          </div>
                          <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 12, color: PALETTE.muted }}>{st.detail}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 10, borderTop: `1px solid ${PALETTE.hairline}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: PALETTE.muted }}>
                      <span>IPC LATENCY</span>
                      <span style={{ color: TASTE_ORANGE }}>52x FASTER</span>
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
                        <div style={{ width: `${Math.max(4, barProg * 6)}%`, height: "100%", backgroundColor: TASTE_ORANGE }} />
                      </div>
                      <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 15 : 12, color: TASTE_ORANGE, fontWeight: 700 }}>0.8 ms</span>
                    </div>
                  </div>
                </MatteSurfaceCard>

                <RegistrationFrame label="● Live PipeWire & WASAPI Stage" borderColor={PALETTE.hairlineStrong} style={{ width: "100%", height: isVertical ? 545 : 536, borderRadius: 20 }}>
                  <MatteSurfaceCard padding={10} borderRadius={20} style={{ width: "100%", height: "100%" }}>
                    <div style={{ width: "100%", height: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
                      <OffthreadVideo src={staticFile("assets/clips/clip-standby.mp4")} muted startFrom={60} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    </div>
                  </MatteSurfaceCard>
                </RegistrationFrame>
              </div>
            </div>
          </div>
        </VerticalWipe>
      )}
    </div>
  );
};
