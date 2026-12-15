import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import { MaskedKineticText } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface OutroProps {
  headline?: string;
  tagline?: string;
}

export const Scene5Outro: React.FC<OutroProps> = ({
  headline = "Verse",
  tagline = "Where music speaks in words",
}) => {
  const frame = useCurrentFrame(); // 0..153 (17.45s..20.00s abs)
  const { fps } = useVideoConfig();

  // Subtle architectural hairline ring resolve (zero neon glow)
  const ringProg = interpolate(frame, [0, 32], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ringFade = interpolate(frame, [8, 38], [0.6, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ringPath = "M 130 12 A 118 118 0 1 1 129.9 12";
  const evolvedRing = evolvePath(Math.min(1, ringProg * 1.25), ringPath);

  const logoSpring = spring({ frame: Math.max(0, frame - 4), fps, config: { damping: 18, stiffness: 240, mass: 0.72 } });
  const logoRot = interpolate(logoSpring, [0, 1], [-14, 0]);
  const logoScale = interpolate(logoSpring, [0, 1], [0.72, 1]);
  const logoOpacity = interpolate(frame, [3, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Masked horizontal reveal of sentence-case subhead
  const tagReveal = interpolate(frame, [20, 44], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Thin 1px hairline rule draw (neutral ramp hairline — no cyan/violet gradient!)
  const lineProg = interpolate(frame, [42, 68], [0, 1], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const evolvedLine = evolvePath(lineProg, "M 0 2 L 220 2");

  // Quiet mono footer text (zero glowing pill box)
  const metaOpacity = interpolate(frame, [40, 58], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {/* Thin Hardware Hairline Resolve */}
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
              stroke={PALETTE.secondary}
              strokeWidth="1.5"
              strokeDasharray={evolvedRing.strokeDasharray}
              strokeDashoffset={evolvedRing.strokeDashoffset}
            />
          </svg>
        </div>
      )}

      {/* Flat Mark + Clean Wordmark */}
      <div style={{ display: "flex", alignItems: "center", gap: 24, zIndex: 15 }}>
        <Img
          src={staticFile("assets/icons/verse-logo.svg")}
          style={{
            width: 88,
            height: 88,
            transform: `scale(${logoScale}) rotate(${logoRot}deg)`,
            opacity: logoOpacity,
          }}
        />
        <MaskedKineticText
          text={headline}
          startFrame={8}
          staggerFrames={3}
          fontSize={116}
          fontWeight={500}
        />
      </div>

      {/* Sentence-case Calm Tagline */}
      <p
        style={{
          marginTop: 20,
          fontFamily: FONT_DISPLAY,
          fontSize: 30,
          fontWeight: 400,
          letterSpacing: "-0.01em",
          color: PALETTE.secondary,
          clipPath: `inset(0 ${100 * (1 - tagReveal)}% 0 0)`,
          zIndex: 15,
        }}
      >
        {tagline}
      </p>

      {/* Hairline Divider */}
      <svg width="220" height="4" viewBox="0 0 220 4" style={{ marginTop: 24, zIndex: 15 }}>
        <path
          d="M 0 2 L 220 2"
          stroke={PALETTE.ink}
          strokeOpacity="0.16"
          strokeWidth="1.5"
          strokeDasharray={evolvedLine.strokeDasharray}
          strokeDashoffset={evolvedLine.strokeDashoffset}
        />
      </svg>

      {/* Quiet Spec Line (no glowing pill!) */}
      <div
        style={{
          marginTop: 20,
          fontFamily: FONT_MONO,
          fontSize: 14,
          fontWeight: 400,
          color: PALETTE.muted,
          opacity: metaOpacity,
          zIndex: 15,
        }}
      >
        Rust core · PipeWire &amp; WASAPI · Zero Electron
      </div>
    </div>
  );
};
