import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import { HairlineIris, MatteSurfaceCard } from "../components/MotionPrimitives";
import { VerseNotch } from "../components/VerseNotch";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface DockTile {
  label: string;
  dx: number;
  isCore?: boolean;
  svg: React.ReactNode;
}

// Single stroke width (1.5px), monochrome secondary/primary role tokens (no random colored icons)
const DOCK_TILES: DockTile[] = [
  {
    label: "Big Words",
    dx: 420,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <path d="M4 7h16M12 7v12M8 19h8" />
      </svg>
    ),
  },
  {
    label: "Lines",
    dx: 280,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <path d="M4 7h16M4 12h12M4 17h14" />
      </svg>
    ),
  },
  {
    label: "Lens",
    dx: 140,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
  },
  {
    label: "Verse",
    dx: 0,
    isCore: true,
    svg: <Img src={staticFile("assets/icons/verse-logo.svg")} style={{ width: 52, height: 52 }} />,
  },
  {
    label: "Branches",
    dx: -140,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <path d="M3 16c4 0 5-8 9-8s5 8 9 8" />
        <circle cx="12" cy="8" r="2" fill={PALETTE.secondary} />
      </svg>
    ),
  },
  {
    label: "Visual",
    dx: -280,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <path d="M4 15v-6M8 18v-12M12 20v-16M16 17v-10M20 14v-4" />
      </svg>
    ),
  },
  {
    label: "Cosmos",
    dx: -420,
    svg: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={PALETTE.secondary} strokeWidth="1.5" strokeLinecap="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3" />
      </svg>
    ),
  },
];

export const Scene2Beat1: React.FC<{ headline?: string }> = ({ headline = "Feel live" }) => {
  const frame = useCurrentFrame(); // 0..270 (3.40s..7.90s abs)
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame + 204);

  const [wordA, wordB] = headline.split(" ");

  const enterA = interpolate(frame, [2, 16], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pushSpring = spring({ frame: Math.max(0, frame - 32), fps, config: { damping: 18, stiffness: 250, mass: 0.7 } });
  const offsetA = interpolate(pushSpring, [0, 1], [82, 0]);
  const enterB = interpolate(frame, [33, 48], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Thin warm-amber underline draws smoothly under accent word
  const underlineProg = interpolate(frame, [34, 54], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const underlineEvolve = evolvePath(underlineProg, "M 0 3 L 180 3");

  // Desktop Top-Bezel Notch 3D Pop-up Stage (frames 56..196)
  // Phase 1: compact notch -> Phase 2: 3D peek alert pop -> Phase 3: expanded notch HUD
  const notchEnter = spring({ frame: Math.max(0, frame - 56), fps, config: { damping: 16, stiffness: 220, mass: 0.76 } });
  const peekSwing = spring({ frame: Math.max(0, frame - 92), fps, config: { damping: 17, stiffness: 210, mass: 0.8 } });
  const expandSwing = spring({ frame: Math.max(0, frame - 132), fps, config: { damping: 18, stiffness: 195, mass: 0.82 } });
  const notchExit = interpolate(frame, [186, 196], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const headY = interpolate(notchEnter, [0, 1], [0, -398]);
  const headScale = interpolate(notchEnter, [0, 1], [1, 0.56]);
  const headOpacity = interpolate(frame, [0, 5], [0, 1], { extrapolateRight: "clamp" }) * notchExit;

  // Dramatic 3-axis 3D pop-up sweep on the Notch + Bezel assembly
  const stageRotX =
    interpolate(notchEnter, [0, 1], [-32, -8]) +
    interpolate(peekSwing, [0, 1], [0, 16]) +
    interpolate(expandSwing, [0, 1], [0, -6]);
  const stageRotY =
    interpolate(notchEnter, [0, 1], [-18, -8]) +
    interpolate(peekSwing, [0, 1], [0, 15]) +
    interpolate(expandSwing, [0, 1], [0, -9]);
  const stageZ =
    interpolate(notchEnter, [0, 1], [-220, 40]) +
    interpolate(peekSwing, [0, 1], [0, 68]) +
    interpolate(expandSwing, [0, 1], [0, -36]) -
    interpolate(notchExit, [0, 1], [180, 0]);
  const stageY = interpolate(notchEnter, [0, 1], [90, 0]) - (frame > 80 ? (frame - 80) * 0.08 : 0);

  // Floating side Notch Companion Pill (renders real island_compact.png on forward Z-plane)
  const compactChipIn = spring({ frame: Math.max(0, frame - 138), fps, config: { damping: 17, stiffness: 220, mass: 0.72 } });

  // 3D Flip-Arc Tactile Hardware Dock (192..262), HairlineIris (255..270)
  const dockIn = spring({ frame: Math.max(0, frame - 192), fps, config: { damping: 17, stiffness: 250, mass: 0.7 } });
  const squeezeProg = interpolate(frame, [246, 256], [0, 1], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const dockVisible = frame >= 190 && frame <= 262;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        perspective: 1150,
        transformStyle: "preserve-3d",
        overflow: "hidden",
      }}
    >
      {/* Editorial Two-Word Headline */}
      {headOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 465,
            display: "flex",
            justifyContent: "center",
            alignItems: "baseline",
            fontFamily: FONT_DISPLAY,
            fontSize: 112,
            fontWeight: 500,
            letterSpacing: "-0.035em",
            transform: `translate3d(0, ${headY}px, 0) scale(${headScale})`,
            opacity: headOpacity,
            zIndex: 30,
          }}
        >
          <span
            style={{
              display: "inline-block",
              transform: `translate3d(${offsetA}px, ${interpolate(enterA, [0, 1], [28, 0])}px, 0)`,
              color: PALETTE.ink,
            }}
          >
            {wordA || "Feel"}
          </span>
          <span
            style={{
              position: "relative",
              display: "inline-block",
              marginLeft: 28,
              opacity: enterB,
              transform: `translate3d(${interpolate(enterB, [0, 1], [54, 0])}px, 0, 0)`,
              color: PALETTE.ink,
            }}
          >
            {wordB || "live"}
            <svg
              width="180"
              height="6"
              viewBox="0 0 180 6"
              style={{ position: "absolute", left: 0, bottom: -8, opacity: underlineProg * 0.9 }}
            >
              <path
                d="M 0 3 L 180 3"
                stroke={PALETTE.accent}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={underlineEvolve.strokeDasharray}
                strokeDashoffset={underlineEvolve.strokeDashoffset}
              />
            </svg>
          </span>
        </div>
      )}

      {/* Desktop Top-Edge Display Frame + Live Morphing Verse Notch in True 3D */}
      {frame >= 54 && notchExit > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 262,
            width: 1120,
            height: 580,
            marginLeft: -560,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, ${stageY}px, ${stageZ}px) rotateX(${stageRotX}deg) rotateY(${stageRotY}deg)`,
            opacity: notchEnter * notchExit,
            zIndex: 25,
          }}
        >
          {/* Matte Desktop Screen Top Bezel Backing */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: 24,
              background: `linear-gradient(180deg, ${PALETTE.surface} 0%, ${PALETTE.bg} 78%)`,
              boxShadow: `0 40px 100px rgba(0,0,0,0.85), inset 0 1px 0 ${PALETTE.topHighlight}, inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
              display: "flex",
              justifyContent: "center",
              alignItems: "flex-start",
              transformStyle: "preserve-3d",
            }}
          >
            {/* Top-Edge Attached Concave Verse Notch (Compact -> Peek -> Expanded) */}
            <div style={{ transformStyle: "preserve-3d", transform: "translate3d(0, 0, 22px)" }}>
              <VerseNotch
                frame={Math.max(0, frame - 56)}
                bins={audio.bins}
                peekStartFrame={36}
                expandStartFrame={76}
              />
            </div>

            {/* Subtle Top Menu Bar Telemetry flanking the Notch */}
            <div
              style={{
                position: "absolute",
                top: 14,
                left: 28,
                fontFamily: FONT_MONO,
                fontSize: 12,
                color: PALETTE.muted,
                transform: "translate3d(0, 0, 12px)",
              }}
            >
              Dynamic Notch HUD
            </div>
            <div
              style={{
                position: "absolute",
                top: 14,
                right: 28,
                fontFamily: FONT_MONO,
                fontSize: 12,
                color: PALETTE.accent,
                transform: "translate3d(0, 0, 12px)",
              }}
            >
              Top-Edge Morph
            </div>

            {/* Floating Compact Notch Pop-out Card on High Foreground Z-Plane */}
            {frame >= 136 && (
              <div
                style={{
                  position: "absolute",
                  right: -138,
                  bottom: -24,
                  width: 340,
                  borderRadius: 16,
                  padding: 10,
                  backgroundColor: PALETTE.raised,
                  boxShadow: `0 30px 70px rgba(0,0,0,0.9), inset 0 1px 0 ${PALETTE.topHighlight}, inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
                  opacity: compactChipIn,
                  transform: `translate3d(${interpolate(compactChipIn, [0, 1], [64, 0])}px, 0, ${interpolate(compactChipIn, [0, 1], [-20, 110])}px) rotateY(${interpolate(compactChipIn, [0, 1], [24, -8])}deg)`,
                }}
              >
                <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: PALETTE.muted, marginBottom: 6, paddingLeft: 4 }}>
                  Compact pill state
                </div>
                <Img
                  src={staticFile("assets/screenshots/island_compact.png")}
                  style={{ width: "100%", borderRadius: 10, display: "block" }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3D Flip-Arc Tactile Hardware Engine Dock */}
      {dockVisible && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 460,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 24,
            transformStyle: "preserve-3d",
            zIndex: 28,
          }}
        >
          {DOCK_TILES.map((tile, idx) => {
            const isCore = Boolean(tile.isCore);
            const unfoldX = interpolate(dockIn, [0, 1], [tile.dx, 0]);
            const tileOpacity = isCore
              ? interpolate(frame, [190, 195], [0.5, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
              : interpolate(dockIn, [0, 0.65], [0, 1], { extrapolateRight: "clamp" });

            const tileRotY = interpolate(dockIn, [0, 1], [(idx - 3) * 26, (idx - 3) * -2]);
            const tileRotX = interpolate(dockIn, [0, 1], [32, 0]);
            const entryZ = interpolate(dockIn, [0, 1], [-160, isCore ? 42 : 0]);

            const bounceStart = 204 + idx * 4.0;
            const bounceRel = frame - bounceStart;
            const bounceArc =
              bounceRel >= 0 && bounceRel <= 20
                ? Math.sin((bounceRel / 20) * Math.PI) * (isCore ? -84 : -42)
                : 0;
            const bounceZ =
              bounceRel >= 0 && bounceRel <= 20
                ? Math.sin((bounceRel / 20) * Math.PI) * (isCore ? 90 : 48)
                : 0;

            const sqX = interpolate(squeezeProg, [0, 1], [0, tile.dx]);
            const sqOpacity = isCore ? 1 - Math.max(0, (squeezeProg - 0.7) * 3.3) : 1 - squeezeProg;
            const sqScale = isCore ? interpolate(squeezeProg, [0, 0.7, 1], [1, 1.12, 0.3]) : interpolate(squeezeProg, [0, 1], [1, 0.72]);

            return (
              <MatteSurfaceCard
                key={tile.label}
                active={isCore}
                width={isCore ? 156 : 136}
                height={isCore ? 156 : 136}
                borderRadius={isCore ? 24 : 20}
                padding={0}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  transform: `translate3d(${unfoldX + sqX}px, ${bounceArc}px, ${entryZ + bounceZ}px) rotateY(${tileRotY}deg) rotateX(${tileRotX}deg) scale(${sqScale})`,
                  opacity: Math.max(0, tileOpacity * sqOpacity),
                }}
              >
                {tile.svg}
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: 13,
                    fontWeight: 500,
                    color: isCore ? PALETTE.ink : PALETTE.secondary,
                  }}
                >
                  {tile.label}
                </span>
              </MatteSurfaceCard>
            );
          })}
        </div>
      )}

      {/* Restrained Hairline Iris Wipe */}
      <HairlineIris startFrame={255} durationFrames={15} />
    </div>
  );
};
