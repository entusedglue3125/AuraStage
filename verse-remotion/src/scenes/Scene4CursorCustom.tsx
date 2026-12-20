import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  ArchitecturalGridCanvas,
  KineticCursor,
  RegistrationFrame,
} from "../components/CanvasPrimitives";
import { MatteSurfaceCard } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface StylePreset {
  name: string;
  fontStyle: "normal" | "italic";
  fontWeight: number;
  letterSpacing: string;
  accent: string;
  desc: string;
}

const PRESETS: StylePreset[] = [
  { name: "Clean", fontStyle: "normal", fontWeight: 500, letterSpacing: "-0.025em", accent: PALETTE.ink, desc: "Crisp neutral sans" },
  { name: "Editorial", fontStyle: "italic", fontWeight: 600, letterSpacing: "-0.04em", accent: PALETTE.accent, desc: "Warm expressive italics" },
  { name: "Geometric", fontStyle: "normal", fontWeight: 700, letterSpacing: "0.02em", accent: PALETTE.coral, desc: "Tight architectural grid" },
  { name: "Studio", fontStyle: "normal", fontWeight: 600, letterSpacing: "-0.03em", accent: PALETTE.accent, desc: "High-contrast amber stage" },
];

const SWATCHES = [
  { label: "Amber", color: PALETTE.accent },
  { label: "Coral", color: PALETTE.coral },
  { label: "Paper", color: PALETTE.ink },
];

/**
 * Act 4 (0:18-0:24 | 0..360f): Interactive Customization with Animated Cursor.
 * Warm amber/charcoal high-contrast attention reset + mobile-legible zoomed Settings & Preset switcher.
 */
export const Scene4CursorCustom: React.FC<{ headline?: string }> = () => {
  const frame = useCurrentFrame(); // 0..360
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  // Slide in cleanly from bottom matching Act 3 upward wipe
  const enterY = interpolate(frame, [0, 22], [isVertical ? 960 : 540, 0], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Cursor click timeline across presets & swatches:
  // Clean (initial -> click f=56), Editorial (click f=118), Geometric (click f=184), Studio (click f=248), Coral Swatch (click f=302)
  const activePresetIdx =
    frame >= 248 ? 3 : frame >= 184 ? 2 : frame >= 118 ? 1 : 0;
  const activePreset = PRESETS[activePresetIdx];
  const swatchColor =
    frame >= 302 ? PALETTE.coral : frame >= 118 && frame < 184 ? PALETTE.accent : activePreset.accent;

  const swapSpring = spring({
    frame:
      frame >= 248
        ? frame - 248
        : frame >= 184
          ? frame - 184
          : frame >= 118
            ? frame - 118
            : frame,
    fps,
    config: { damping: 16, stiffness: 240, mass: 0.7 },
  });

  // Calibrated cursor coordinates matching button layout for 16:9 (1920x1080) vs 9:16 (1080x1920)
  // Includes brief hold after each click so cursor dwell feels deliberate & crisp
  const waypoints = isVertical
    ? [
        { frame: 10, x: 860, y: 1200 },
        { frame: 56, x: 295, y: 602, click: true },  // Clean button
        { frame: 78, x: 295, y: 602 },
        { frame: 118, x: 755, y: 602, click: true }, // Editorial button
        { frame: 142, x: 755, y: 602 },
        { frame: 184, x: 295, y: 716, click: true }, // Geometric button
        { frame: 208, x: 295, y: 716 },
        { frame: 248, x: 755, y: 716, click: true }, // Studio button
        { frame: 268, x: 755, y: 716 },
        { frame: 302, x: 480, y: 848, click: true }, // Coral swatch
        { frame: 350, x: 560, y: 880 },
      ]
    : [
        { frame: 10, x: 1180, y: 820 },
        { frame: 56, x: 430, y: 400, click: true },  // Clean
        { frame: 78, x: 430, y: 400 },
        { frame: 118, x: 430, y: 492, click: true }, // Editorial
        { frame: 142, x: 430, y: 492 },
        { frame: 184, x: 430, y: 584, click: true }, // Geometric
        { frame: 208, x: 430, y: 584 },
        { frame: 248, x: 430, y: 676, click: true }, // Studio
        { frame: 268, x: 430, y: 676 },
        { frame: 302, x: 354, y: 786, click: true }, // Coral swatch
        { frame: 350, x: 520, y: 760 },
      ];

  const sceneOutScale = interpolate(frame, [340, 359], [1, 0.94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const sceneOutOpacity = interpolate(frame, [342, 359], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate3d(0, ${enterY}px, 0) scale(${sceneOutScale})`,
        opacity: sceneOutOpacity,
        perspective: 1150,
        transformStyle: "preserve-3d",
        overflow: "hidden",
      }}
    >
      {/* Warm high-contrast attention reset */}
      <ArchitecturalGridCanvas
        panX={frame * 1.1}
        panY={frame * 0.7}
        warmth={frame >= 302 ? 0.95 : 0.68}
        coordsLabel="04 // INTERACTIVE PRESETS · CURSOR DEMO"
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: isVertical ? "72px 52px" : "44px 110px",
          gap: isVertical ? 28 : 26,
          zIndex: 20,
        }}
      >
        {/* Top Section Header */}
        <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "flex-start" : "flex-end", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: swatchColor, letterSpacing: "0.08em", marginBottom: 6 }}>
              LIVE VERSE STUDIO · ONE-CLICK PRESETS
            </div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 60 : 62, fontWeight: 600, letterSpacing: "-0.035em", color: PALETTE.ink }}>
              Tune every word live
            </div>
          </div>
          <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 14, color: PALETTE.secondary }}>
            Active: {activePreset.name} · 60 fps
          </div>
        </div>

        {/* Zoomed Mobile-Legible Settings + Live Morphing Preview Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isVertical ? "1fr" : "0.86fr 1.14fr",
            gap: isVertical ? 40 : 42,
            alignItems: "stretch",
            flex: isVertical ? undefined : 1,
            maxHeight: isVertical ? undefined : 720,
          }}
        >
          {/* Left / Top: Zoomed Interactive Preset & Accent Switcher */}
          <MatteSurfaceCard borderRadius={22} padding={isVertical ? 24 : 28} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: isVertical ? 20 : 16 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.muted }}>
              STYLE PRESETS
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: isVertical ? "1fr 1fr" : "1fr",
                gap: isVertical ? 16 : 14,
              }}
            >
              {PRESETS.map((preset, idx) => {
                const isSelected = idx === activePresetIdx;
                const clickCheck =
                  (idx === 0 && frame >= 54 && frame <= 64) ||
                  (idx === 1 && frame >= 116 && frame <= 126) ||
                  (idx === 2 && frame >= 182 && frame <= 192) ||
                  (idx === 3 && frame >= 246 && frame <= 256);

                return (
                  <div
                    key={preset.name}
                    style={{
                      height: isVertical ? 96 : 78,
                      padding: "0 22px",
                      borderRadius: 14,
                      backgroundColor: isSelected ? PALETTE.raised : PALETTE.deepSurface,
                      boxShadow: isSelected
                        ? `0 12px 28px rgba(0,0,0,0.5), inset 0 0 0 2px ${swatchColor}`
                        : `inset 0 0 0 1px ${PALETTE.hairline}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      transform: `scale(${clickCheck ? 0.96 : 1})`,
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 30 : 25, fontWeight: 600, color: isSelected ? PALETTE.white : PALETTE.secondary }}>
                        {preset.name}
                      </div>
                      {!isVertical && (
                        <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.muted }}>
                          {preset.desc}
                        </div>
                      )}
                    </div>
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        backgroundColor: isSelected ? swatchColor : "transparent",
                        border: isSelected ? "none" : `1.5px solid ${PALETTE.hairlineStrong}`,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Accent Color Swatches */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 10, borderTop: `1px solid ${PALETTE.hairline}` }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.muted }}>
                STAGE TINT
              </span>
              <div style={{ display: "flex", gap: 14 }}>
                {SWATCHES.map((sw) => {
                  const selected = sw.color === swatchColor;
                  return (
                    <div
                      key={sw.label}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        padding: isVertical ? "10px 18px" : "8px 14px",
                        borderRadius: 99,
                        backgroundColor: selected ? PALETTE.raised : PALETTE.deepSurface,
                        boxShadow: `inset 0 0 0 ${selected ? 2 : 1}px ${selected ? sw.color : PALETTE.hairline}`,
                      }}
                    >
                      <span style={{ width: 14, height: 14, borderRadius: "50%", backgroundColor: sw.color }} />
                      <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 12, color: PALETTE.ink }}>
                        {sw.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </MatteSurfaceCard>

          {/* Right / Bottom: Live Reacting Stage Preview + Zoomed Verse Settings Detail */}
          <RegistrationFrame
            label={`● Preview · ${activePreset.name} Mode`}
            borderColor={swatchColor}
            style={{ width: "100%", height: isVertical ? 760 : "100%", borderRadius: 22 }}
          >
            <MatteSurfaceCard
              borderRadius={22}
              padding={22}
              preserve3d
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                background: `radial-gradient(circle at 75% 25%, ${swatchColor}26 0%, ${PALETTE.surface} 68%)`,
                transform: `rotateY(${interpolate(swapSpring, [0, 1], [6, -2])}deg)`,
              }}
            >
              {/* Live Reactive Typography Preview */}
              <div style={{ padding: isVertical ? "18px 12px" : "12px 10px" }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 12, color: swatchColor, marginBottom: 10 }}>
                  LIVE LYRIC STAGE PREVIEW
                </div>
                <div
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: isVertical ? 54 : 56,
                    fontStyle: activePreset.fontStyle,
                    fontWeight: activePreset.fontWeight,
                    letterSpacing: activePreset.letterSpacing,
                    lineHeight: 1.08,
                    color: PALETTE.white,
                    transform: `scale(${interpolate(swapSpring, [0, 1], [0.95, 1])})`,
                    transformOrigin: "0% 50%",
                  }}
                >
                  Every beat shifts
                  <br />
                  <span style={{ color: swatchColor }}>into sharp focus.</span>
                </div>
              </div>

              {/* Crisp Zoomed Settings Panel + Turntable Widget Inset */}
              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.85fr", gap: 16, height: isVertical ? 380 : 390, alignItems: "stretch" }}>
                <div style={{ borderRadius: 14, overflow: "hidden", boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}` }}>
                  <Img src={staticFile("assets/screenshots/island_settings.png")} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 45%" }} />
                </div>
                <div style={{ borderRadius: 14, overflow: "hidden", boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}`, backgroundColor: "#0B0B0F", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Img src={staticFile("assets/screenshots/widget_turntable.png")} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                </div>
              </div>
            </MatteSurfaceCard>
          </RegistrationFrame>
        </div>
      </div>

      {/* Animated Interactive Pointer Cursor */}
      <KineticCursor waypoints={waypoints} />
    </div>
  );
};
