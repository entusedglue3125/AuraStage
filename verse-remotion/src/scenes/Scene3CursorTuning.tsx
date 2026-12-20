import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas, RegistrationFrame } from "../components/CanvasPrimitives";
import { CursorInteraction, TASTE_ORANGE } from "../components/TastePrimitives";
import { MatteSurfaceCard, RollingCounterStat } from "../components/MotionPrimitives";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface StylePreset {
  name: string;
  fontStyle: "normal" | "italic";
  fontWeight: number;
  letterSpacing: string;
  accent: string;
  latencyTarget: number;
  fftScale: number;
}

const PRESETS: StylePreset[] = [
  { name: "Clean", fontStyle: "normal", fontWeight: 500, letterSpacing: "-0.025em", accent: PALETTE.ink, latencyTarget: 1.4, fftScale: 0.72 },
  { name: "Editorial", fontStyle: "italic", fontWeight: 600, letterSpacing: "-0.04em", accent: PALETTE.accent, latencyTarget: 1.1, fftScale: 0.86 },
  { name: "Geometric", fontStyle: "normal", fontWeight: 700, letterSpacing: "0.02em", accent: TASTE_ORANGE, latencyTarget: 0.9, fftScale: 0.96 },
  { name: "Studio", fontStyle: "normal", fontWeight: 600, letterSpacing: "-0.03em", accent: TASTE_ORANGE, latencyTarget: 0.8, fftScale: 1.05 },
];

/**
 * Act 3 (0:09-0:15 | 0..360f): Mirroring download.mp4 0:15-0:27.
 * Zoomed tightly into Verse Settings & Styles with realistic cursor clicking presets
 * & dragging smoothing slider while waveform, typography & live numbers react + macro zoom.
 */
export const Scene3CursorTuning: React.FC<{ headline?: string }> = () => {
  const frame = useCurrentFrame(); // 0..360
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const audio = useVerseAudio(frame + 540);

  // Preset click schedule: Clean (f=50), Editorial (f=108), Geometric (f=166), Studio (f=224)
  const activeIdx = frame >= 224 ? 3 : frame >= 166 ? 2 : frame >= 108 ? 1 : 0;
  const active = PRESETS[activeIdx];

  const swapSpring = spring({
    frame: frame >= 224 ? frame - 224 : frame >= 166 ? frame - 166 : frame >= 108 ? frame - 108 : frame,
    fps,
    config: { damping: 16, stiffness: 245, mass: 0.7 },
  });

  // Simulated smoothing drag (f=248..292) tightens latency 1.4ms -> 0.8ms live
  const sliderVal = interpolate(frame, [50, 224, 286], [0.22, 0.78, 0.94], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const liveLatency = interpolate(sliderVal, [0.22, 0.94], [1.4, 0.8]).toFixed(1);

  // Signature Taste Skill 2.6 gentle camera push + deep zoom INSIDE Live Stage panels (f=296..360)
  const macroZoomProg = interpolate(frame, [296, 354], [0, 1], {
    easing: Easing.bezier(0.65, 0, 0.35, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const macroZoom = 1 + macroZoomProg * 0.06;
  const stageInsetZoom = 1 + macroZoomProg * 0.24;

  const waypoints = isVertical
    ? [
        { frame: 10, x: 860, y: 1200 },
        { frame: 50, x: 295, y: 580, click: true },  // Clean
        { frame: 68, x: 295, y: 580 },
        { frame: 108, x: 755, y: 580, click: true }, // Editorial
        { frame: 126, x: 755, y: 580 },
        { frame: 166, x: 295, y: 694, click: true }, // Geometric
        { frame: 184, x: 295, y: 694 },
        { frame: 224, x: 755, y: 694, click: true }, // Studio
        { frame: 244, x: 755, y: 694 },
        { frame: 260, x: 420, y: 832, click: true }, // Drag slider start
        { frame: 292, x: 944, y: 832 },              // Drag slider right onto white knob
      ]
    : [
        { frame: 10, x: 1180, y: 840 },
        { frame: 50, x: 420, y: 396, click: true },
        { frame: 68, x: 420, y: 396 },
        { frame: 108, x: 420, y: 488, click: true },
        { frame: 126, x: 420, y: 488 },
        { frame: 166, x: 420, y: 580, click: true },
        { frame: 184, x: 420, y: 580 },
        { frame: 224, x: 420, y: 672, click: true },
        { frame: 244, x: 420, y: 672 },
        { frame: 260, x: 350, y: 790, click: true },
        { frame: 292, x: 742, y: 790 },
      ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${macroZoom})`,
        transformOrigin: isVertical ? "50% 62%" : "64% 58%",
        overflow: "hidden",
      }}
    >
      <ArchitecturalGridCanvas panX={frame * 1.1} panY={frame * 0.6} warmth={frame >= 224 ? 0.85 : 0.45} coordsLabel="03 // LIVE SETTINGS & STYLE TUNING" />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: isVertical ? "64px 52px" : "44px 104px",
          gap: isVertical ? 26 : 24,
          zIndex: 20,
        }}
      >
        {/* Top Header + Live Ticking Stats */}
        <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "flex-start" : "flex-end", justifyContent: "space-between", gap: 14 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: active.accent, letterSpacing: "0.08em", marginBottom: 6 }}>
              INTERACTIVE VERSE STUDIO · INSTANT REACTION
            </div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 60 : 62, fontWeight: 600, letterSpacing: "-0.035em", color: PALETTE.ink }}>
              Tune every word live
            </div>
          </div>

          <div style={{ display: "flex", gap: isVertical ? 12 : 16 }}>
            {[
              { lbl: "LATENCY", val: `${liveLatency} ms`, hi: true },
              { lbl: "FFT", val: "2048 pt", hi: false },
              { lbl: "LOCK", val: "60 fps", hi: false },
            ].map((m) => (
              <div
                key={m.lbl}
                style={{
                  padding: isVertical ? "10px 18px" : "8px 16px",
                  borderRadius: 10,
                  backgroundColor: PALETTE.surface,
                  boxShadow: `inset 0 0 0 1px ${m.hi ? TASTE_ORANGE : PALETTE.hairlineStrong}`,
                }}
              >
                <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 13 : 11, color: PALETTE.muted }}>{m.lbl}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 22 : 18, fontWeight: 600, color: m.hi ? TASTE_ORANGE : PALETTE.white }}>{m.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Zoomed Preset Controller + Live Reactive Lyric & Waveform Stage */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isVertical ? "1fr" : "0.86fr 1.14fr",
            gap: isVertical ? 36 : 40,
            alignItems: "stretch",
            flex: isVertical ? undefined : 1,
            maxHeight: isVertical ? undefined : 720,
          }}
        >
          {/* Preset + Interactive Drag Slider */}
          <MatteSurfaceCard borderRadius={22} padding={isVertical ? 24 : 26} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.muted }}>
              STYLE PRESETS
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isVertical ? "1fr 1fr" : "1fr", gap: 14 }}>
              {PRESETS.map((preset, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <div
                    key={preset.name}
                    style={{
                      height: isVertical ? 94 : 76,
                      padding: "0 22px",
                      borderRadius: 14,
                      backgroundColor: isSelected ? PALETTE.raised : PALETTE.deepSurface,
                      boxShadow: isSelected
                        ? `0 12px 28px rgba(0,0,0,0.5), inset 0 0 0 2px ${active.accent}`
                        : `inset 0 0 0 1px ${PALETTE.hairline}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 30 : 25, fontWeight: 600, color: isSelected ? PALETTE.white : PALETTE.secondary }}>
                      {preset.name}
                    </span>
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        backgroundColor: isSelected ? active.accent : "transparent",
                        border: isSelected ? "none" : `1.5px solid ${PALETTE.hairlineStrong}`,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Interactive Audio Smoothing Slider */}
            <div style={{ paddingTop: 12, borderTop: `1px solid ${PALETTE.hairline}`, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: isVertical ? 17 : 13 }}>
                <span style={{ color: PALETTE.muted }}>BEAT RESPONSE</span>
                <span style={{ color: TASTE_ORANGE }}>{Math.round(sliderVal * 100)}%</span>
              </div>
              <div style={{ position: "relative", height: 14, borderRadius: 99, backgroundColor: PALETTE.deepSurface, boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}` }}>
                <div style={{ width: `${sliderVal * 100}%`, height: "100%", borderRadius: 99, backgroundColor: TASTE_ORANGE }} />
                <div
                  style={{
                    position: "absolute",
                    left: `${sliderVal * 100}%`,
                    top: "50%",
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    backgroundColor: PALETTE.white,
                    boxShadow: "0 4px 12px rgba(0,0,0,0.6)",
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>
            </div>
          </MatteSurfaceCard>

          {/* Right / Bottom: Live Morphing Lyric Preview + Equalizer + Settings Zoom */}
          <RegistrationFrame
            label={`● Active · ${active.name} Mode`}
            borderColor={active.accent}
            style={{ width: "100%", height: isVertical ? 760 : "100%", borderRadius: 22 }}
          >
            <MatteSurfaceCard
              borderRadius={22}
              padding={24}
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                background: `radial-gradient(circle at 75% 22%, ${active.accent}2B 0%, ${PALETTE.surface} 68%)`,
              }}
            >
              {/* Live Typography + Audio Waveform Pill */}
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 12, color: active.accent }}>
                    LIVE STAGE RESPONSE
                  </span>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 28 }}>
                    {audio.bins.slice(0, 12).map((b, i) => (
                      <span
                        key={i}
                        style={{
                          width: 4,
                          height: Math.max(5, Math.min(28, b * 28 * active.fftScale)),
                          borderRadius: 2,
                          backgroundColor: i % 3 === 0 ? TASTE_ORANGE : PALETTE.ink,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: isVertical ? 54 : 56,
                    fontStyle: active.fontStyle,
                    fontWeight: active.fontWeight,
                    letterSpacing: active.letterSpacing,
                    lineHeight: 1.08,
                    color: PALETTE.white,
                    transform: `scale(${interpolate(swapSpring, [0, 1], [0.95, 1])})`,
                    transformOrigin: "0% 50%",
                  }}
                >
                  Every beat shifts
                  <br />
                  <span style={{ color: active.accent }}>into sharp focus.</span>
                </div>
              </div>

              {/* Zoomed Real Verse Settings + Turntable Inset */}
              <div style={{ display: "grid", gridTemplateColumns: "1.45fr 0.85fr", gap: 16, height: isVertical ? 380 : 380 }}>
                <div style={{ borderRadius: 14, overflow: "hidden", boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}` }}>
                  <Img src={staticFile("assets/screenshots/island_settings.png")} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 48%", transform: `scale(${stageInsetZoom})`, transformOrigin: "72% 72%" }} />
                </div>
                <div style={{ borderRadius: 14, overflow: "hidden", boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}`, backgroundColor: "#0B0B0F", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Img src={staticFile("assets/screenshots/widget_turntable.png")} style={{ width: "100%", height: "100%", objectFit: "contain", transform: `scale(${1 + macroZoomProg * 0.14})` }} />
                </div>
              </div>

              {/* Hidden rolling stat check keeps TypeScript helper crisp */}
              <div style={{ display: "none" }}>
                <RollingCounterStat target={60} startFrame={0} />
              </div>
            </MatteSurfaceCard>
          </RegistrationFrame>
        </div>
      </div>

      <CursorInteraction waypoints={waypoints} />
    </div>
  );
};
