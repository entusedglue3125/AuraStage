import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import {
  ArchitecturalGridCanvas,
  KineticCursor,
  RegistrationFrame,
} from "../components/CanvasPrimitives";
import { MaskedKineticText } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface OutroCTAProps {
  headline?: string;
  tagline?: string;
}

/**
 * Act 6 (0:29-0:33 | 0..240f): Tactile Outro & CTA.
 * Animated Verse logo reveal + tagline + Linux/Windows badges + clean CTA button.
 */
export const Scene6OutroCTA: React.FC<OutroCTAProps> = ({
  headline = "Verse",
  tagline = "Where music speaks in words",
}) => {
  const frame = useCurrentFrame(); // 0..240
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const ringProg = interpolate(frame, [0, 34], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ringFade = interpolate(frame, [8, 42], [0.65, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ringPath = "M 130 12 A 118 118 0 1 1 129.9 12";
  const evolvedRing = evolvePath(Math.min(1, ringProg * 1.25), ringPath);

  const logoSpring = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 17, stiffness: 230, mass: 0.72 } });
  const tagReveal = interpolate(frame, [20, 46], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ctaSpring = spring({ frame: Math.max(0, frame - 44), fps, config: { damping: 17, stiffness: 220, mass: 0.72 } });
  const isCtaClicked = frame >= 156 && frame <= 168;

  const cursorWaypoints = isVertical
    ? [
        { frame: 70, x: 880, y: 1580 },
        { frame: 156, x: 540, y: 1180, click: true },
        { frame: 220, x: 560, y: 1190 },
      ]
    : [
        { frame: 70, x: 1320, y: 840 },
        { frame: 156, x: 960, y: 742, click: true },
        { frame: 220, x: 980, y: 750 },
      ];

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <ArchitecturalGridCanvas panX={frame * 0.6} panY={frame * 0.4} warmth={0.48} coordsLabel="06 // VERSE DESKTOP · LINUX + WINDOWS" />

      {/* Hairline Resolve Ring */}
      {ringFade > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: ringFade,
            pointerEvents: "none",
          }}
        >
          <svg
            width="260"
            height="260"
            viewBox="0 0 260 260"
            fill="none"
            style={{ transform: `scale(${interpolate(ringProg, [0, 1], [0.35, 5.5])})` }}
          >
            <path
              d={ringPath}
              stroke={PALETTE.accent}
              strokeWidth="1.8"
              strokeDasharray={evolvedRing.strokeDasharray}
              strokeDashoffset={evolvedRing.strokeDashoffset}
            />
          </svg>
        </div>
      )}

      <RegistrationFrame
        label="● Built in Rust · MIT Open Source"
        borderColor={PALETTE.hairlineStrong}
        padding={isVertical ? 48 : 52}
        style={{
          borderRadius: 24,
          backgroundColor: "rgba(17, 17, 22, 0.88)",
          boxShadow: "0 36px 96px rgba(0, 0, 0, 0.85)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          maxWidth: isVertical ? 940 : 1080,
          zIndex: 20,
        }}
      >
        {/* Logo + Wordmark */}
        <div style={{ display: "flex", alignItems: "center", gap: isVertical ? 22 : 26 }}>
          <Img
            src={staticFile("assets/icons/verse-logo.svg")}
            style={{
              width: isVertical ? 88 : 96,
              height: isVertical ? 88 : 96,
              transform: `scale(${interpolate(logoSpring, [0, 1], [0.7, 1])}) rotate(${interpolate(logoSpring, [0, 1], [-14, 0])}deg)`,
              opacity: logoSpring,
            }}
          />
          <MaskedKineticText
            text={headline}
            startFrame={8}
            staggerFrames={3}
            fontSize={isVertical ? 108 : 118}
            fontWeight={600}
          />
        </div>

        {/* Tagline */}
        <p
          style={{
            marginTop: 18,
            fontFamily: FONT_DISPLAY,
            fontSize: isVertical ? 36 : 32,
            fontWeight: 500,
            letterSpacing: "-0.015em",
            color: PALETTE.secondary,
            clipPath: `inset(0 ${100 * (1 - tagReveal)}% 0 0)`,
            textAlign: "center",
          }}
        >
          {tagline}
        </p>

        {/* Platform Badges */}
        <div
          style={{
            marginTop: 28,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 14,
            opacity: ctaSpring,
          }}
        >
          {["Linux · Wayland & X11", "Windows 10 / 11 · x64"].map((plat) => (
            <span
              key={plat}
              style={{
                padding: isVertical ? "10px 18px" : "8px 16px",
                borderRadius: 99,
                backgroundColor: PALETTE.raised,
                boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
                fontFamily: FONT_MONO,
                fontSize: isVertical ? 17 : 13,
                color: PALETTE.secondary,
              }}
            >
              {plat}
            </span>
          ))}
        </div>

        {/* Tactile Beta CTA Button */}
        <div
          style={{
            marginTop: 30,
            padding: isVertical ? "18px 40px" : "16px 36px",
            borderRadius: 999,
            backgroundColor: PALETTE.coral,
            color: "#0B0B0F",
            fontFamily: FONT_DISPLAY,
            fontSize: isVertical ? 28 : 24,
            fontWeight: 700,
            letterSpacing: "-0.02em",
            boxShadow: "0 18px 44px rgba(255, 107, 74, 0.36)",
            opacity: ctaSpring,
            transform: `translate3d(0, ${interpolate(ctaSpring, [0, 1], [16, 0])}px, 0) scale(${isCtaClicked ? 0.95 : 1})`,
          }}
        >
          Your Link / DM for Beta
        </div>
      </RegistrationFrame>

      <KineticCursor waypoints={cursorWaypoints} opacity={ctaSpring} />
    </div>
  );
};
