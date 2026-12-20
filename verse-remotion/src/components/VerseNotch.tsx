import React from "react";
import { Img, interpolate, spring, staticFile, useVideoConfig } from "remotion";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

export type NotchMode = "compact" | "peek" | "expanded";

interface VerseNotchProps {
  /** Local frame relative to when the notch begins appearing */
  frame: number;
  bins: number[];
  /** Override mode explicitly or drive compact -> peek -> expanded automatically */
  peekStartFrame?: number;
  expandStartFrame?: number;
  trackTitle?: string;
  trackArtist?: string;
}

/**
 * Pixel-faithful Verse Concave Top-Edge Notch HUD:
 * Morphs from compact pill -> peek song alert -> full expanded Island controller
 * with SVG concave top shoulders and nested preserve-3d Z-parallax layers.
 */
export const VerseNotch: React.FC<VerseNotchProps> = ({
  frame,
  bins,
  peekStartFrame = 36,
  expandStartFrame = 78,
  trackTitle = "Starlight Odyssey",
  trackArtist = "Aura Ensemble · PipeWire",
}) => {
  const { fps } = useVideoConfig();

  const peekProg = spring({
    frame: Math.max(0, frame - peekStartFrame),
    fps,
    config: { damping: 17, stiffness: 230, mass: 0.74 },
  });
  const expandProg = spring({
    frame: Math.max(0, frame - expandStartFrame),
    fps,
    config: { damping: 18, stiffness: 205, mass: 0.8 },
  });

  // Morph width, height, corner radius, and concave shoulder curvature
  const width =
    348 +
    interpolate(peekProg, [0, 1], [0, 176]) +
    interpolate(expandProg, [0, 1], [0, 216]);
  const height =
    48 +
    interpolate(peekProg, [0, 1], [0, 50]) +
    interpolate(expandProg, [0, 1], [0, 382]);
  const cornerRadius =
    18 +
    interpolate(peekProg, [0, 1], [0, 6]) +
    interpolate(expandProg, [0, 1], [0, 4]);
  const shoulderPx = Math.round(
    11 +
      interpolate(peekProg, [0, 1], [0, 2]) +
      interpolate(expandProg, [0, 1], [0, 3])
  );

  // Opacity crossfades between compact -> peek -> expanded
  const compactOpacity = 1 - interpolate(peekProg, [0, 0.45], [0, 1], { extrapolateRight: "clamp" });
  const peekOpacity =
    interpolate(peekProg, [0.25, 0.85], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
    (1 - interpolate(expandProg, [0, 0.45], [0, 1], { extrapolateRight: "clamp" }));
  const expandedOpacity = interpolate(expandProg, [0.3, 0.9], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const activeStageLabel =
    expandProg > 0.5 ? "Expanded" : peekProg > 0.5 ? "Peek Alert" : "Compact";

  const vinylSpin = frame * 1.8;

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        backgroundColor: "#050507",
        borderRadius: `0px 0px ${cornerRadius}px ${cornerRadius}px`,
        boxShadow:
          expandProg > 0.5
            ? `0 34px 90px -14px rgba(0, 0, 0, 0.92), inset 0 -1px 0 rgba(255, 255, 255, 0.16), inset 1px 0 0 rgba(255, 255, 255, 0.08), inset -1px 0 0 rgba(255, 255, 255, 0.08)`
            : `0 18px 46px -8px rgba(0, 0, 0, 0.85), inset 0 -1px 0 rgba(255, 255, 255, 0.14), inset 1px 0 0 rgba(255, 255, 255, 0.07), inset -1px 0 0 rgba(255, 255, 255, 0.07)`,
        transformStyle: "preserve-3d",
      }}
    >
      {/* Left Concave Notch Shoulder */}
      <svg
        aria-hidden="true"
        width={shoulderPx}
        height={shoulderPx}
        viewBox="0 0 16 16"
        style={{ position: "absolute", top: 0, left: -(shoulderPx - 0.5), pointerEvents: "none" }}
      >
        <path d="M0,0 L16,0 L16,16 A16,16 0 0,0 0,0 Z" fill="#050507" />
      </svg>

      {/* Right Concave Notch Shoulder */}
      <svg
        aria-hidden="true"
        width={shoulderPx}
        height={shoulderPx}
        viewBox="0 0 16 16"
        style={{ position: "absolute", top: 0, right: -(shoulderPx - 0.5), pointerEvents: "none" }}
      >
        <path d="M16,0 L0,0 L0,16 A16,16 0 0,1 16,0 Z" fill="#050507" />
      </svg>

      {/* 1. COMPACT NOTCH STATE */}
      {compactOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "0 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            opacity: compactOpacity,
            transform: `translate3d(0, ${interpolate(peekProg, [0, 1], [0, -8])}px, 18px)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                background: `radial-gradient(circle at 50% 50%, ${PALETTE.accent} 0%, ${PALETTE.accent} 22%, #1a1a22 25%, #0e0e14 100%)`,
                boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.22)",
                transform: `rotate(${vinylSpin}deg)`,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: 14,
                fontWeight: 600,
                color: PALETTE.ink,
                letterSpacing: "-0.02em",
                whiteSpace: "nowrap",
              }}
            >
              {trackTitle}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.secondary }}>
              04:39
            </span>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 14 }}>
              {[0, 1, 2, 3].map((i) => {
                const v = bins[i * 4] ?? 0.35;
                return (
                  <span
                    key={i}
                    style={{
                      width: 3,
                      height: Math.max(4, Math.min(14, v * 17)),
                      borderRadius: 2,
                      backgroundColor: PALETTE.accent,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. PEEK NEW-SONG BANNER POP-UP */}
      {peekOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "14px 22px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            opacity: peekOpacity,
            transform: `translate3d(0, 0, 28px)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                overflow: "hidden",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "#16161C",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Img
                src={staticFile("assets/icons/verse-logo.svg")}
                style={{ width: 28, height: 28 }}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 10,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    padding: "2px 7px",
                    borderRadius: 99,
                    backgroundColor: PALETTE.accent,
                    color: "#09090B",
                  }}
                >
                  Notch Peek
                </span>
                <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: PALETTE.muted }}>
                  SMTC · MPRIS2
                </span>
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 18, fontWeight: 600, color: PALETTE.ink }}>
                {trackTitle}
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 12, color: PALETTE.secondary }}>
                {trackArtist}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 28 }}>
            {bins.slice(0, 8).map((v, i) => (
              <span
                key={i}
                style={{
                  width: 3.5,
                  height: Math.max(5, Math.min(28, v * 30)),
                  borderRadius: 2,
                  backgroundColor: i === 2 || i === 5 ? PALETTE.accent : PALETTE.ink,
                  opacity: i === 2 || i === 5 ? 1 : 0.7,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* 3. EXPANDED NOTCH POP-UP HUD */}
      {expandedOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "16px 18px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            opacity: expandedOpacity,
            transformStyle: "preserve-3d",
          }}
        >
          {/* Floating Z-Layer Telemetry Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 4px",
              transform: "translate3d(0, 0, 26px)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.secondary }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor: PALETTE.accent,
                }}
              />
              <span>Notch HUD · {activeStageLabel}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: FONT_MONO, fontSize: 11, color: PALETTE.muted }}>
              <span>Compact → Peek → Expanded</span>
            </div>
          </div>

          {/* Authentic Expanded Island Screenshot on Elevated Z-Plane */}
          <div
            style={{
              flex: 1,
              borderRadius: 14,
              overflow: "hidden",
              boxShadow: "0 16px 36px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(255,255,255,0.12)",
              transform: "translate3d(0, 0, 38px)",
            }}
          >
            <Img
              src={staticFile("assets/screenshots/island_expanded.png")}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
