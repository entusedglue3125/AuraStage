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
  expandedWidth?: number;
  expandedHeight?: number;
  trackTitle?: string;
  trackArtist?: string;
}

/**
 * Crisp native vector/DOM Verse Concave Top-Edge Notch HUD:
 * Morphs from compact pill -> peek song alert -> full expanded Island controller
 * with proper bottom padding so progress bar and volume slider never clip borders.
 */
export const VerseNotch: React.FC<VerseNotchProps> = ({
  frame,
  bins,
  peekStartFrame = 36,
  expandStartFrame = 78,
  expandedWidth = 680,
  expandedHeight = 290,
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

  const baseW = 348;
  const peekW = 516;
  const width =
    baseW +
    interpolate(peekProg, [0, 1], [0, peekW - baseW]) +
    interpolate(expandProg, [0, 1], [0, expandedWidth - peekW]);

  const baseH = 48;
  const peekH = 92;
  const height =
    baseH +
    interpolate(peekProg, [0, 1], [0, peekH - baseH]) +
    interpolate(expandProg, [0, 1], [0, expandedHeight - peekH]);

  const cornerRadius =
    18 +
    interpolate(peekProg, [0, 1], [0, 6]) +
    interpolate(expandProg, [0, 1], [0, 6]);
  const shoulderPx = Math.round(
    11 +
      interpolate(peekProg, [0, 1], [0, 2]) +
      interpolate(expandProg, [0, 1], [0, 3])
  );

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
  const songProgress = Math.min(0.92, 0.34 + frame * 0.0024);
  const volumeLevel = 0.72 + Math.sin(frame * 0.04) * 0.06;

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        backgroundColor: "#08080C",
        borderRadius: `0px 0px ${cornerRadius}px ${cornerRadius}px`,
        boxShadow:
          expandProg > 0.5
            ? `0 28px 72px -12px rgba(0, 0, 0, 0.92), inset 0 -1px 0 rgba(255, 255, 255, 0.18), inset 1px 0 0 rgba(255, 255, 255, 0.10), inset -1px 0 0 rgba(255, 255, 255, 0.10)`
            : `0 18px 46px -8px rgba(0, 0, 0, 0.85), inset 0 -1px 0 rgba(255, 255, 255, 0.14), inset 1px 0 0 rgba(255, 255, 255, 0.08), inset -1px 0 0 rgba(255, 255, 255, 0.08)`,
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
        <path d="M0,0 L16,0 L16,16 A16,16 0 0,0 0,0 Z" fill="#08080C" />
      </svg>

      {/* Right Concave Notch Shoulder */}
      <svg
        aria-hidden="true"
        width={shoulderPx}
        height={shoulderPx}
        viewBox="0 0 16 16"
        style={{ position: "absolute", top: 0, right: -(shoulderPx - 0.5), pointerEvents: "none" }}
      >
        <path d="M16,0 L0,0 L0,16 A16,16 0 0,1 16,0 Z" fill="#08080C" />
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
                background: `radial-gradient(circle at 50% 50%, ${PALETTE.accent} 0%, ${PALETTE.accent} 24%, #1a1a22 27%, #0e0e14 100%)`,
                boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.22)",
                transform: `rotate(${vinylSpin}deg)`,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: 15,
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
            <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.secondary }}>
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
            transform: "translate3d(0, 0, 24px)",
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
              <Img src={staticFile("assets/icons/verse-logo.svg")} style={{ width: 28, height: 28 }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: 99,
                    backgroundColor: PALETTE.accent,
                    color: "#09090B",
                  }}
                >
                  Notch Peek
                </span>
                <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: PALETTE.secondary }}>
                  SMTC · MPRIS2
                </span>
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 19, fontWeight: 600, color: PALETTE.ink }}>
                {trackTitle}
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 13, color: PALETTE.secondary }}>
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
                  opacity: i === 2 || i === 5 ? 1 : 0.72,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* 3. EXPANDED NATIVE VECTOR/DOM NOTCH HUD (zero blurry screenshot, generous bottom padding) */}
      {expandedOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            padding: "16px 22px 22px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 12,
            opacity: expandedOpacity,
            transformStyle: "preserve-3d",
          }}
        >
          {/* Telemetry Status Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 2px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontFamily: FONT_MONO,
                fontSize: 14,
                fontWeight: 600,
                color: PALETTE.ink,
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  backgroundColor: PALETTE.coral,
                }}
              />
              <span>Notch HUD · {activeStageLabel}</span>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.secondary }}>
              PipeWire · 0.8 ms
            </div>
          </div>

          {/* Inner Native Player Surface */}
          <div
            style={{
              flex: 1,
              borderRadius: 16,
              padding: "16px 20px 18px",
              background: "linear-gradient(180deg, rgba(28,28,36,0.96) 0%, rgba(15,15,20,0.98) 100%)",
              boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.12)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            {/* Row 1: Album Tile + Metadata + Live Equalizer */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 14,
                    background: "linear-gradient(135deg, #F25C2A 0%, #D98A48 100%)",
                    boxShadow: "0 10px 24px rgba(242,92,42,0.28)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 10,
                    flexShrink: 0,
                  }}
                >
                  <Img src={staticFile("assets/icons/verse-logo.svg")} style={{ width: "100%", height: "100%" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: PALETTE.white, letterSpacing: "-0.025em", whiteSpace: "nowrap" }}>
                    {trackTitle}
                  </div>
                  <div style={{ fontFamily: FONT_DISPLAY, fontSize: 15, color: PALETTE.secondary, whiteSpace: "nowrap" }}>
                    {trackArtist}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 32, flexShrink: 0 }}>
                {bins.slice(0, 10).map((b, i) => (
                  <span
                    key={i}
                    style={{
                      width: 4,
                      height: Math.max(6, Math.min(32, b * 34)),
                      borderRadius: 2,
                      backgroundColor: i % 3 === 0 ? PALETTE.coral : PALETTE.ink,
                      opacity: i % 3 === 0 ? 1 : 0.72,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Row 2: Crisp Progress Bar */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.secondary, width: 44 }}>
                01:42
              </span>
              <div style={{ flex: 1, height: 6, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${songProgress * 100}%`,
                    height: "100%",
                    borderRadius: 99,
                    background: `linear-gradient(90deg, ${PALETTE.accent} 0%, ${PALETTE.coral} 100%)`,
                  }}
                />
              </div>
              <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.secondary, width: 44, textAlign: "right" }}>
                04:39
              </span>
            </div>

            {/* Row 3: Transport Controls + Volume Slider (ample bottom clearance) */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill={PALETTE.secondary}>
                  <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                </svg>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    backgroundColor: PALETTE.white,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 6px 18px rgba(0,0,0,0.45)",
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="#0B0B0F">
                    <path d="M7 5h4v14H7zm6 0h4v14h-4z" />
                  </svg>
                </div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill={PALETTE.secondary}>
                  <path d="M16 6h2v12h-2zm-1.5 6L6 18V6z" />
                </svg>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, width: 190 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill={PALETTE.secondary}>
                  <path d="M3 10v4h4l5 5V5L7 10H3zm13.5 2c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z" />
                </svg>
                <div style={{ position: "relative", flex: 1, height: 6, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.14)" }}>
                  <div style={{ width: `${volumeLevel * 100}%`, height: "100%", borderRadius: 99, backgroundColor: PALETTE.white }} />
                  <div
                    style={{
                      position: "absolute",
                      left: `${volumeLevel * 100}%`,
                      top: "50%",
                      width: 14,
                      height: 14,
                      borderRadius: "50%",
                      backgroundColor: PALETTE.white,
                      boxShadow: "0 2px 6px rgba(0,0,0,0.5)",
                      transform: "translate(-50%, -50%)",
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
