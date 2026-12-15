import React from "react";
import { Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath } from "@remotion/paths";
import { HairlineIris, MatteSurfaceCard } from "../components/MotionPrimitives";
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
  const frame = useCurrentFrame(); // 0..228 (3.40s..7.20s abs)
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame + 204);

  const [wordA, wordB] = headline.split(" ");

  const enterA = interpolate(frame, [2, 16], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pushSpring = spring({ frame: Math.max(0, frame - 34), fps, config: { damping: 18, stiffness: 250, mass: 0.7 } });
  const offsetA = interpolate(pushSpring, [0, 1], [82, 0]);
  const enterB = interpolate(frame, [35, 50], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Thin warm-amber underline draws smoothly under accent word
  const underlineProg = interpolate(frame, [36, 56], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const underlineEvolve = evolvePath(underlineProg, "M 0 3 L 180 3");

  // Hero UI Card in matte graphite bezel (island_expanded carries the warm color)
  const heroSpring = spring({ frame: Math.max(0, frame - 64), fps, config: { damping: 18, stiffness: 210, mass: 0.78 } });
  const heroOut = interpolate(frame, [130, 138], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const headY = interpolate(heroSpring, [0, 1], [0, -252]);
  const headScale = interpolate(heroSpring, [0, 1], [1, 0.84]);
  const headOpacity =
    interpolate(frame, [0, 5], [0, 1], { extrapolateRight: "clamp" }) * heroOut;

  const cardY = interpolate(heroSpring, [0, 1], [84, 0]) - (frame > 75 ? (frame - 75) * 0.12 : 0);
  const cardRotX = interpolate(heroSpring, [0, 1], [14, 2]);
  const cardScale = interpolate(heroSpring, [0, 1], [0.92, 1]);

  // Tactile Hardware Dock Unfold (138), Wave Lift (158..204), Squeeze (206..215)
  const dockIn = spring({ frame: Math.max(0, frame - 138), fps, config: { damping: 18, stiffness: 260, mass: 0.68 } });
  const squeezeProg = interpolate(frame, [206, 215], [0, 1], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const dockVisible = frame >= 136 && frame <= 220;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        perspective: 1400,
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

      {/* Minimal Matte Hardware Card with quiet sentence-case meta & real product image */}
      {frame >= 62 && heroOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 382,
            marginLeft: -350,
            transform: `translate3d(0, ${cardY}px, 0) rotateX(${cardRotX}deg) scale(${cardScale})`,
            opacity: heroSpring * heroOut,
            zIndex: 25,
          }}
        >
          <MatteSurfaceCard width={700} padding={16} borderRadius={20}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
                padding: "0 4px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  fontWeight: 500,
                  color: PALETTE.secondary,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: PALETTE.accent,
                  }}
                />
                PipeWire · 0.8 ms
              </div>

              {/* Clean monochrome + single-accent live spectrum micro meter */}
              <div style={{ display: "flex", alignItems: "center", gap: 3, height: 14 }}>
                {audio.bins.slice(0, 10).map((b, i) => (
                  <div
                    key={i}
                    style={{
                      width: 2.5,
                      height: 14,
                      borderRadius: 1,
                      background: i === 2 ? PALETTE.accent : PALETTE.secondary,
                      opacity: i === 2 ? 1 : 0.45,
                      transform: `scaleY(${Math.max(0.2, b)})`,
                      transformOrigin: "50% 100%",
                    }}
                  />
                ))}
              </div>
            </div>
            <Img
              src={staticFile("assets/screenshots/island_expanded.png")}
              style={{
                width: "100%",
                borderRadius: 12,
                display: "block",
              }}
            />
          </MatteSurfaceCard>
        </div>
      )}

      {/* 7-Tile Tactile Hardware Engine Dock */}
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
            zIndex: 28,
          }}
        >
          {DOCK_TILES.map((tile, idx) => {
            const isCore = Boolean(tile.isCore);
            const unfoldX = interpolate(dockIn, [0, 1], [tile.dx, 0]);
            const tileOpacity = isCore
              ? interpolate(frame, [136, 141], [0.5, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
              : interpolate(dockIn, [0, 0.65], [0, 1], { extrapolateRight: "clamp" });

            const bounceStart = 156 + idx * 4.2;
            const bounceRel = frame - bounceStart;
            const bounceArc =
              bounceRel >= 0 && bounceRel <= 20
                ? Math.sin((bounceRel / 20) * Math.PI) * (isCore ? -84 : -42)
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
                  transform: `translate3d(${unfoldX + sqX}px, ${bounceArc}px, 0) scale(${sqScale})`,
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
      <HairlineIris startFrame={213} durationFrames={15} />
    </div>
  );
};
