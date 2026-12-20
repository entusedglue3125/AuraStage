import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { KineticTrackingHeadline, KineticWordFlipReel, MatteSurfaceCard } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface EngineShowcase {
  name: string;
  desc: string;
  kind: "video" | "img";
  src: string;
}

const ENGINES: EngineShowcase[] = [
  { name: "Codestyle", desc: "Syntax-highlighted terminal lyrics stream", kind: "video", src: "assets/clips/clip-codestyle.mp4" },
  { name: "Branches", desc: "Melodic pitch contours tied to every phrase", kind: "img", src: "assets/screenshots/lyrics_branches.jpg" },
  { name: "Visual", desc: "Reactive 3D glass shader canvases", kind: "video", src: "assets/clips/clip-visual-color.mp4" },
  { name: "Ship", desc: "Editorial split-horizon drift across verses", kind: "img", src: "assets/screenshots/lyrics_ship.jpg" },
  { name: "Big Words", desc: "Full-viewport kinetic beat typography", kind: "video", src: "assets/clips/clip-big-words.mp4" },
];

const MARQUEE_ITEMS =
  "Big Words  ·  Lines  ·  Fisheye  ·  Stars  ·  Codestyle  ·  Ship  ·  Visual  ·  Branches  ·  Web  ·  Cosmos  ·  Messages  ·  ";

export const Scene5Engines: React.FC<{ headline?: string }> = ({ headline = "Eleven lyric engines" }) => {
  const frame = useCurrentFrame(); // 0..306 (17.70s..22.80s abs)
  const { fps } = useVideoConfig();

  // Headline focus-rack intro (frame 0..42), then glides cleanly upward into compact top header
  const headMove = spring({ frame: Math.max(0, frame - 34), fps, config: { damping: 18, stiffness: 220, mass: 0.78 } });
  const headY = interpolate(headMove, [0, 1], [0, -356]);
  const headScale = interpolate(headMove, [0, 1], [1, 0.48]);

  const splitIn = spring({ frame: Math.max(0, frame - 38), fps, config: { damping: 18, stiffness: 210, mass: 0.78 } });
  const sceneOut = interpolate(frame, [290, 305], [1, 0], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Cycle engines on beat every 48 frames starting at frame 38
  const reelFrame = Math.max(0, frame - 38);
  const stepFrames = 48;
  const activeIdx = Math.min(ENGINES.length - 1, Math.floor(reelFrame / stepFrames));
  const frameInStep = reelFrame % stepFrames;
  const active = ENGINES[activeIdx];

  const cardSwap = interpolate(frameInStep, [0, 14], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardRotY = interpolate(cardSwap, [0, 1], [22, -4]);
  const cardRotX = interpolate(cardSwap, [0, 1], [-10, 2]);
  const cardZ = interpolate(cardSwap, [0, 1], [-110, 28]);

  // Continuous clean counter-scrolling ticker strip at bottom
  const marqueeShift = -((frame * 2.4) % 1280);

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
      {/* Kinetic Tracking Contraction Header */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `translate3d(0, ${headY}px, 0) scale(${headScale})`,
          pointerEvents: "none",
          zIndex: 25,
        }}
      >
        <KineticTrackingHeadline
          text={headline}
          startFrame={2}
          durationFrames={26}
          fontSize={106}
          startTrackingEm={0.22}
          endTrackingEm={-0.035}
        />
      </div>

      {/* Asymmetric Split Stage: Flip-Reel Left / Product Media Right */}
      {frame >= 36 && (
        <div
          style={{
            position: "absolute",
            left: 160,
            right: 160,
            top: 230,
            height: 640,
            display: "grid",
            gridTemplateColumns: "0.88fr 1.12fr",
            gap: 64,
            alignItems: "center",
            opacity: splitIn,
            transform: `translate3d(0, ${interpolate(splitIn, [0, 1], [36, 0])}px, 0)`,
            zIndex: 20,
          }}
        >
          {/* Left: Vertical Mechanical 3D Word Flip-Reel + Engine Index */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: FONT_MONO, fontSize: 14, color: PALETTE.accent }}>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>
                0{activeIdx + 1} / 11
              </span>
              <span style={{ color: PALETTE.muted }}>Mode selector</span>
            </div>

            <KineticWordFlipReel
              items={ENGINES.map((e) => e.name)}
              activeIndex={activeIdx}
              stepFrames={stepFrames}
              frameInStep={frameInStep}
              fontSize={92}
            />

            <p
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: 28,
                fontWeight: 400,
                lineHeight: 1.35,
                color: PALETTE.secondary,
                maxWidth: 520,
              }}
            >
              {active.desc}
            </p>

            {/* Step Progress Dots (no neon pills — clean tabular dots) */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
              {ENGINES.map((e, i) => (
                <div
                  key={e.name}
                  style={{
                    width: i === activeIdx ? 28 : 8,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: i === activeIdx ? PALETTE.accent : PALETTE.hairlineStrong,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Right: Live Verse Feature Visual Frame with 3D Hinge Pop */}
          <MatteSurfaceCard
            height={580}
            borderRadius={20}
            padding={14}
            style={{
              transform: `translate3d(0, 0, ${cardZ}px) rotateY(${cardRotY}deg) rotateX(${cardRotX}deg)`,
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                borderRadius: 12,
                overflow: "hidden",
                backgroundColor: PALETTE.bg,
                transform: `scale(${interpolate(cardSwap, [0, 1], [0.95, 1])})`,
                opacity: interpolate(cardSwap, [0, 1], [0.45, 1]),
              }}
            >
              {active.kind === "video" ? (
                <OffthreadVideo
                  key={active.src}
                  src={staticFile(active.src)}
                  muted
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <Img
                  key={active.src}
                  src={staticFile(active.src)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              )}
            </div>
          </MatteSurfaceCard>
        </div>
      )}

      {/* Subtle Architectural Counter-Scroll Strip */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 54,
          borderTop: `1px solid ${PALETTE.hairline}`,
          paddingTop: 18,
          overflow: "hidden",
          opacity: interpolate(frame, [40, 62], [0, 0.72], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          whiteSpace: "nowrap",
        }}
      >
        <div
          style={{
            display: "inline-block",
            fontFamily: FONT_MONO,
            fontSize: 15,
            color: PALETTE.muted,
            transform: `translate3d(${marqueeShift}px, 0, 0)`,
          }}
        >
          {MARQUEE_ITEMS}
          {MARQUEE_ITEMS}
          {MARQUEE_ITEMS}
        </div>
      </div>
    </div>
  );
};
