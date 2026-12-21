import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas, RegistrationFrame } from "../components/CanvasPrimitives";
import { CursorInteraction, TASTE_ORANGE } from "../components/TastePrimitives";
import { MatteSurfaceCard } from "../components/MotionPrimitives";
import { VinylTurntable } from "../components/VinylTurntable";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface StylePreset {
  name: string;
  activeTile: string;
  bgMode: string;
  paletteName: string;
  fontStyle: "normal" | "italic";
  fontWeight: number;
  letterSpacing: string;
  accent: string;
  latencyTarget: number;
  fftScale: number;
}

const PRESETS: StylePreset[] = [
  { name: "Clean", activeTile: "Big Words", bgMode: "Aura Fluid", paletteName: "Album Palette", fontStyle: "normal", fontWeight: 500, letterSpacing: "-0.025em", accent: PALETTE.ink, latencyTarget: 1.4, fftScale: 0.72 },
  { name: "Editorial", activeTile: "Branches", bgMode: "Album Vignette", paletteName: "Verse Orange", fontStyle: "italic", fontWeight: 600, letterSpacing: "-0.04em", accent: PALETTE.accent, latencyTarget: 1.1, fftScale: 0.86 },
  { name: "Geometric", activeTile: "Codestyle", bgMode: "Charcoal", paletteName: "Monochrome", fontStyle: "normal", fontWeight: 700, letterSpacing: "0.02em", accent: TASTE_ORANGE, latencyTarget: 0.9, fftScale: 0.96 },
  { name: "Studio", activeTile: "Ship", bgMode: "Album Vignette", paletteName: "Sunset Coral", fontStyle: "normal", fontWeight: 600, letterSpacing: "-0.03em", accent: TASTE_ORANGE, latencyTarget: 0.8, fftScale: 1.05 },
];

const MODE_TILES = ["Big Words", "Lines", "Lens", "Stars", "Codestyle", "Ship", "Visual", "Branches"];
const BG_MODES = ["Aura Fluid", "Album Vignette", "Charcoal", "Paper"];
const PALETTE_SWATCHES = [
  { name: "Album Palette", color: "#E879A9" },
  { name: "Verse Orange", color: TASTE_ORANGE },
  { name: "Monochrome", color: "#F4F4F6" },
  { name: "Sunset Coral", color: "#FF6B4A" },
];

/**
 * Act 3 (0:09-0:15 | 0..360f): Interactive Cursor & Live Tuning.
 * Replaces blurry settings screenshot with crisp native vector/DOM Settings panel
 * + circular VinylTurntable, zero clipping across 0:11 and 0:14 on both 16:9 and 9:16.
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

  // Smoothing slider drag tightens latency 1.4ms -> 0.8ms live
  const sliderVal = interpolate(frame, [50, 224, 286], [0.22, 0.78, 0.94], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const liveLatency = interpolate(sliderVal, [0.22, 0.94], [1.4, 0.8]).toFixed(1);

  // Gentle unclipped camera emphasis at end (f=296..354) — never clips left/top text
  const macroZoomProg = interpolate(frame, [296, 354], [0, 1], {
    easing: Easing.bezier(0.65, 0, 0.35, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const macroZoom = 1 + macroZoomProg * 0.035;
  const matchAlbumOn = activeIdx !== 2;

  const waypoints = isVertical
    ? [
        { frame: 10, x: 860, y: 1200 },
        { frame: 50, x: 295, y: 560, click: true },  // Clean
        { frame: 68, x: 295, y: 560 },
        { frame: 108, x: 755, y: 560, click: true }, // Editorial
        { frame: 126, x: 755, y: 560 },
        { frame: 166, x: 295, y: 670, click: true }, // Geometric
        { frame: 184, x: 295, y: 670 },
        { frame: 224, x: 755, y: 670, click: true }, // Studio
        { frame: 244, x: 755, y: 670 },
        { frame: 260, x: 420, y: 808, click: true }, // Drag slider start
        { frame: 292, x: 938, y: 808 },              // Drag slider right onto white knob
      ]
    : [
        { frame: 10, x: 1180, y: 840 },
        { frame: 50, x: 420, y: 368, click: true },
        { frame: 68, x: 420, y: 368 },
        { frame: 108, x: 420, y: 458, click: true },
        { frame: 126, x: 420, y: 458 },
        { frame: 166, x: 420, y: 548, click: true },
        { frame: 184, x: 420, y: 548 },
        { frame: 224, x: 420, y: 638, click: true },
        { frame: 244, x: 420, y: 638 },
        { frame: 260, x: 350, y: 748, click: true },
        { frame: 292, x: 740, y: 748 },
      ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${macroZoom})`,
        transformOrigin: "50% 50%",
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
          padding: isVertical ? "60px 52px" : "44px 96px",
          gap: isVertical ? 30 : 28,
          zIndex: 20,
        }}
      >
        {/* Top Header + Live Ticking Stats */}
        <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "flex-start" : "flex-end", justifyContent: "space-between", gap: 14 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 14, color: active.accent, letterSpacing: "0.08em", marginBottom: 6 }}>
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
                  padding: isVertical ? "10px 18px" : "9px 16px",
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

        {/* Zoomed Preset Controller + Live Morphing Native Settings Stage */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isVertical ? "1fr" : "0.78fr 1.22fr",
            gap: isVertical ? 44 : 40,
            alignItems: "stretch",
            maxHeight: isVertical ? undefined : 680,
          }}
        >
          {/* Left / Top: Preset Buttons + Beat Response Slider (tightened dead space) */}
          <MatteSurfaceCard borderRadius={22} padding={isVertical ? 24 : 26} style={{ display: "flex", flexDirection: "column", justifyContent: "flex-start", gap: 18 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 17 : 13, color: PALETTE.secondary, letterSpacing: "0.06em" }}>
              STYLE PRESETS
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isVertical ? "1fr 1fr" : "1fr", gap: 14 }}>
              {PRESETS.map((preset, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <div
                    key={preset.name}
                    style={{
                      height: isVertical ? 90 : 76,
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
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 29 : 25, fontWeight: 600, color: isSelected ? PALETTE.white : PALETTE.secondary }}>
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
            <div style={{ marginTop: "auto", paddingTop: 18, borderTop: `1px solid ${PALETTE.hairline}`, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13 }}>
                <span style={{ color: PALETTE.secondary }}>BEAT RESPONSE</span>
                <span style={{ color: TASTE_ORANGE, fontWeight: 700 }}>{Math.round(sliderVal * 100)}%</span>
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

          {/* Right / Bottom: Crisp Native Settings Panel + Live Vinyl Deck */}
          <RegistrationFrame
            label={`Active · ${active.name} Mode`}
            borderColor={active.accent}
            style={{ width: "100%", height: isVertical ? 760 : "100%", borderRadius: 22 }}
          >
            <MatteSurfaceCard
              borderRadius={22}
              padding={isVertical ? 26 : 28}
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 20,
                background: `radial-gradient(circle at 75% 22%, ${active.accent}24 0%, ${PALETTE.surface} 68%)`,
              }}
            >
              {/* Live Typography + Audio Waveform Pill */}
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: active.accent, letterSpacing: "0.08em" }}>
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
                    fontSize: isVertical ? 52 : 54,
                    fontStyle: active.fontStyle,
                    fontWeight: active.fontWeight,
                    letterSpacing: active.letterSpacing,
                    lineHeight: 1.08,
                    color: PALETTE.white,
                    transform: `scale(${interpolate(swapSpring, [0, 1], [0.96, 1])})`,
                    transformOrigin: "0% 50%",
                  }}
                >
                  Every beat shifts
                  <br />
                  <span style={{ color: active.accent }}>into sharp focus.</span>
                </div>
              </div>

              {/* Native Vector/DOM Settings Panel + Seamless Circular Turntable */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isVertical ? "1fr" : "1.52fr 0.78fr",
                  gap: 20,
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    borderRadius: 16,
                    padding: isVertical ? "18px 20px" : "18px 20px",
                    backgroundColor: "rgba(12, 12, 17, 0.94)",
                    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.14)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                  }}
                >
                  {/* 8 Mode Tiles */}
                  <div>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.muted, letterSpacing: "0.08em", marginBottom: 8 }}>
                      LYRIC ENGINE
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                      {MODE_TILES.map((tile) => {
                        const isOn = tile === active.activeTile;
                        return (
                          <div
                            key={tile}
                            style={{
                              padding: "8px 6px",
                              borderRadius: 9,
                              textAlign: "center",
                              fontFamily: FONT_DISPLAY,
                              fontSize: isVertical ? 16 : 14,
                              fontWeight: isOn ? 700 : 500,
                              color: isOn ? "#0B0B0F" : PALETTE.ink,
                              backgroundColor: isOn ? active.accent : "rgba(255,255,255,0.06)",
                              boxShadow: isOn ? `0 6px 16px ${active.accent}44` : "inset 0 0 0 1px rgba(255,255,255,0.08)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {tile}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Background Mode Chips */}
                  <div>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.muted, letterSpacing: "0.08em", marginBottom: 8 }}>
                      BACKGROUND MODE
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {BG_MODES.map((bg) => {
                        const isOn = bg === active.bgMode;
                        return (
                          <span
                            key={bg}
                            style={{
                              padding: "6px 12px",
                              borderRadius: 99,
                              fontFamily: FONT_DISPLAY,
                              fontSize: isVertical ? 15 : 13,
                              fontWeight: isOn ? 600 : 500,
                              color: isOn ? PALETTE.white : PALETTE.secondary,
                              backgroundColor: isOn ? "rgba(242,92,42,0.22)" : "rgba(255,255,255,0.05)",
                              border: `1px solid ${isOn ? TASTE_ORANGE : "rgba(255,255,255,0.10)"}`,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {bg}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Color Palette Preset */}
                  <div>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.muted, letterSpacing: "0.08em", marginBottom: 8 }}>
                      COLOR PALETTE PRESET
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {PALETTE_SWATCHES.map((sw) => {
                        const isOn = sw.name === active.paletteName;
                        return (
                          <span
                            key={sw.name}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 7,
                              padding: "5px 11px",
                              borderRadius: 99,
                              fontFamily: FONT_DISPLAY,
                              fontSize: isVertical ? 14 : 13,
                              color: isOn ? PALETTE.white : PALETTE.secondary,
                              backgroundColor: isOn ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.04)",
                              border: `1px solid ${isOn ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.08)"}`,
                              whiteSpace: "nowrap",
                            }}
                          >
                            <span style={{ width: 9, height: 9, borderRadius: "50%", backgroundColor: sw.color }} />
                            <span>{sw.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Typography & Colors Toggle */}
                  <div
                    style={{
                      paddingTop: 10,
                      borderTop: "1px solid rgba(255,255,255,0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.ink, letterSpacing: "0.06em" }}>
                      TYPOGRAPHY &amp; COLORS
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, color: PALETTE.secondary }}>
                        Match Album Cover
                      </span>
                      <div
                        style={{
                          width: 40,
                          height: 22,
                          borderRadius: 99,
                          backgroundColor: matchAlbumOn ? TASTE_ORANGE : "rgba(255,255,255,0.18)",
                          padding: 3,
                          display: "flex",
                          justifyContent: matchAlbumOn ? "flex-end" : "flex-start",
                        }}
                      >
                        <div style={{ width: 16, height: 16, borderRadius: "50%", backgroundColor: "#FFFFFF" }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Seamless Circular Vinyl Turntable (no dark square box) */}
                {!isVertical && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                    <VinylTurntable size={228} spinDeg={frame * 2.2} accent={active.accent} />
                    <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.secondary, letterSpacing: "0.08em" }}>
                      33⅓ RPM · SYNCED
                    </span>
                  </div>
                )}
              </div>
            </MatteSurfaceCard>
          </RegistrationFrame>
        </div>
      </div>

      <CursorInteraction waypoints={waypoints} />
    </div>
  );
};
