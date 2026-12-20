import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MatteSurfaceCard, RadialFftRing } from "../components/MotionPrimitives";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const STYLE_CHOICES = ["Clean", "Editorial", "Geometric", "Studio"];

export const Scene6Turntable: React.FC<{ headline?: string }> = ({ headline = "Audio in motion" }) => {
  const frame = useCurrentFrame(); // 0..288 (22.80s..27.60s abs)
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame + 1368);

  const [w1, ...rest] = headline.split(" ");
  const phraseRight = rest.join(" ") || "in motion";

  // Phase 1 (0..150f): Turntable + 48-Spoke Circular Radial FFT Ring
  const p1In = spring({ frame, fps, config: { damping: 18, stiffness: 220, mass: 0.78 } });
  const shiftPhase = spring({ frame: Math.max(0, frame - 142), fps, config: { damping: 19, stiffness: 190, mass: 0.85 } });

  const stageShiftX = interpolate(shiftPhase, [0, 1], [0, -460]);
  const ringOpacity = interpolate(shiftPhase, [0, 0.7], [1, 0.3], { extrapolateRight: "clamp" });

  // Audio-reactive 3D hardware deck sway & scale breathe
  const deckPulse = 1 + audio.bass * 0.038;
  const deckRotY = Math.sin(frame * 0.05) * 9;
  const deckRotX = 8 + Math.cos(frame * 0.04) * 4;
  const deckZ = interpolate(p1In, [0, 1], [-180, 32]);

  // Opposite-direction split kinetic text entrance
  const splitLeftX = interpolate(p1In, [0, 1], [-120, 0]);
  const splitRightX = interpolate(p1In, [0, 1], [120, 0]);
  const topTitleOut = interpolate(frame, [138, 152], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Phase 2 (146..278f): Verse Styles Customizer + Stepping Active Indicator
  const p2In = spring({ frame: Math.max(0, frame - 146), fps, config: { damping: 18, stiffness: 210, mass: 0.78 } });
  const activeStyleIdx = Math.min(3, Math.floor(Math.max(0, frame - 165) / 26));

  const sceneOut = interpolate(frame, [274, 287], [1, 0], {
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
        perspective: 1150,
        transformStyle: "preserve-3d",
        opacity: sceneOut,
        overflow: "hidden",
      }}
    >
      {/* Top Split Kinetic Headline for Phase 1 */}
      {topTitleOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 96,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            opacity: p1In * topTitleOut,
            zIndex: 25,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 22, fontFamily: FONT_DISPLAY, fontSize: 84, fontWeight: 500, letterSpacing: "-0.035em" }}>
            <span style={{ color: PALETTE.ink, transform: `translate3d(${splitLeftX}px, 0, 0)` }}>{w1}</span>
            <span style={{ color: PALETTE.secondary, transform: `translate3d(${splitRightX}px, 0, 0)` }}>{phraseRight}</span>
          </div>
          <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: PALETTE.muted }}>
            48-band radial spectrum · Live beat phase
          </span>
        </div>
      )}

      {/* Radial FFT Orbit + Rotating Verse Vinyl Turntable */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `translate3d(${stageShiftX}px, 56px, 0) scale(${interpolate(p1In, [0, 1], [0.85, 1])})`,
          opacity: p1In * ringOpacity,
          zIndex: 15,
        }}
      >
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <RadialFftRing bins={audio.bins} radius={248} maxBarHeight={60} />

          {/* Centered real Verse vinyl turntable deck widget */}
          <div
            style={{
              position: "absolute",
              width: 312,
              height: 302,
              borderRadius: 24,
              overflow: "hidden",
              boxShadow: `0 28px 68px rgba(0,0,0,0.8), inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
              transform: `translate3d(0, 0, ${deckZ}px) rotateX(${deckRotX}deg) rotateY(${deckRotY}deg) scale(${deckPulse})`,
            }}
          >
            <Img
              src={staticFile("assets/screenshots/widget_turntable.png")}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
        </div>
      </div>

      {/* Phase 2: Right-side Real Settings & Typography Selector */}
      {frame >= 144 && (
        <div
          style={{
            position: "absolute",
            left: 720,
            right: 140,
            top: 150,
            bottom: 130,
            display: "grid",
            gridTemplateColumns: "0.75fr 1.15fr",
            gap: 44,
            alignItems: "center",
            opacity: p2In,
            transform: `translate3d(${interpolate(p2In, [0, 1], [60, 0])}px, 0, 0)`,
            zIndex: 24,
          }}
        >
          {/* Animated Typography Selector List */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.muted }}>
              Type &amp; surface presets
            </span>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 52, fontWeight: 500, letterSpacing: "-0.03em", color: PALETTE.ink, lineHeight: 1.1 }}>
              Tune every word
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
              {STYLE_CHOICES.map((preset, idx) => {
                const isSelected = idx === activeStyleIdx;
                return (
                  <div
                    key={preset}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "14px 20px",
                      borderRadius: 10,
                      backgroundColor: isSelected ? PALETTE.raised : PALETTE.surface,
                      boxShadow: `inset 0 0 0 1px ${isSelected ? PALETTE.hairlineStrong : PALETTE.hairline}`,
                      color: isSelected ? PALETTE.ink : PALETTE.secondary,
                      fontFamily: FONT_DISPLAY,
                      fontSize: 24,
                      fontWeight: 500,
                    }}
                  >
                    <span>{preset}</span>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        backgroundColor: isSelected ? PALETTE.accent : "transparent",
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Authentic Settings Panel Screenshot with 3D Hinge Swing */}
          <MatteSurfaceCard
            borderRadius={20}
            padding={12}
            style={{
              transform: `translate3d(0, 0, ${interpolate(p2In, [0, 1], [-140, 36])}px) rotateY(${interpolate(p2In, [0, 1], [24, -5])}deg) rotateX(${interpolate(p2In, [0, 1], [12, 2])}deg)`,
            }}
          >
            <Img
              src={staticFile("assets/screenshots/island_settings.png")}
              style={{ width: "100%", borderRadius: 12, display: "block" }}
            />
          </MatteSurfaceCard>
        </div>
      )}
    </div>
  );
};
