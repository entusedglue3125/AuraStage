import React from "react";
import { Loop, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas } from "../components/CanvasPrimitives";
import {
  CurvedFilmstrip,
  PageFlipShowcase,
  TASTE_ORANGE,
  type FilmstripFrameItem,
} from "../components/TastePrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const CAROUSEL_ITEMS: FilmstripFrameItem[] = [
  { label: "Codestyle", kind: "img", src: "assets/screenshots/lyrics_terminal.jpg" },
  { label: "Branches", kind: "img", src: "assets/screenshots/lyrics_branches.jpg" },
  { label: "Visual", kind: "img", src: "assets/screenshots/lyrics_visual.jpg" },
  { label: "Ship", kind: "img", src: "assets/screenshots/lyrics_ship.jpg" },
  { label: "Lines", kind: "img", src: "assets/screenshots/lyrics_lines.jpg" },
  { label: "Messages", kind: "img", src: "assets/screenshots/lyrics_bubble.jpg" },
  { label: "Big Words", kind: "img", src: "assets/screenshots/lyrics_big_words.jpg" },
];

const FLIP_ITEMS: FilmstripFrameItem[] = [
  { label: "Codestyle", kind: "video", src: "assets/clips/clip-codestyle.mp4" },
  { label: "Branches", kind: "video", src: "assets/clips/clip-branches.mp4" },
  { label: "Visual", kind: "video", src: "assets/clips/clip-visual-color.mp4" },
  { label: "Ship", kind: "video", src: "assets/clips/clip-ship.mp4" },
  { label: "Cosmos", kind: "video", src: "assets/clips/clip-cosmos.mp4" },
  { label: "Messages", kind: "video", src: "assets/clips/clip-messages.mp4" },
  { label: "Radar", kind: "video", src: "assets/clips/clip-web.mp4" },
];

/**
 * Act 4 (0:15-0:23 | 0..480f): Eleven Lyric Engines Showcase (mirroring download.mp4 0:43-0:54).
 * - 0..200f: Curved 3D filmstrip sweep across all standout engines
 * - 200..480f: Rapid beat-synced 3D page-flip showcase ("Built native" — never clashes with Ship)
 */
export const Scene4FilmstripFlip: React.FC<{ headline?: string }> = ({ headline = "Built native" }) => {
  const frame = useCurrentFrame(); // 0..480
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const flipStart = 200;
  const swapToFlip = spring({
    frame: Math.max(0, frame - flipStart),
    fps,
    config: { damping: 18, stiffness: 210, mass: 0.78 },
  });

  const stripOpacity = 1 - interpolate(swapToFlip, [0, 0.55], [0, 1], { extrapolateRight: "clamp" });
  const flipOpacity = interpolate(swapToFlip, [0.25, 0.85], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <ArchitecturalGridCanvas
        panX={frame * 1.5}
        panY={frame * 0.4}
        warmth={0.42}
        coordsLabel="04 // BUILT NATIVE · 11 LYRIC ENGINES"
      />

      {/* HyperFrames Multilingual Kinetic Marquee (WebM with alpha) softly behind cards */}
      <div style={{ position: "absolute", inset: 0, opacity: 0.12, pointerEvents: "none", zIndex: 8 }}>
        <Loop durationInFrames={360}>
          <OffthreadVideo
            transparent
            muted
            playbackRate={1.15}
            src={staticFile(isVertical ? "assets/hf/hf-marquee-9x16.webm" : "assets/hf/hf-marquee-16x9.webm")}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </Loop>
      </div>

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: isVertical ? "80px 44px" : "44px 80px",
          gap: isVertical ? 36 : 26,
          zIndex: 20,
        }}
      >
        {/* Crisp Mobile-Legible Header with soft backing scrim so marquee never competes */}
        <div
          style={{
            textAlign: "center",
            padding: isVertical ? "14px 28px 18px" : "10px 28px 14px",
            borderRadius: 18,
            background: "radial-gradient(ellipse at 50% 50%, rgba(11,11,15,0.88) 0%, rgba(11,11,15,0.52) 72%, rgba(11,11,15,0) 100%)",
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span
              style={{
                padding: isVertical ? "6px 14px" : "4px 12px",
                borderRadius: 6,
                backgroundColor: TASTE_ORANGE,
                color: "#0B0B0F",
                fontFamily: FONT_MONO,
                fontSize: isVertical ? 18 : 13,
                fontWeight: 700,
              }}
            >
              {headline.toUpperCase()}
            </span>
            <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.secondary }}>
              11 SYNCHRONIZED LYRIC ENGINES
            </span>
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: isVertical ? 62 : 66,
              fontWeight: 600,
              letterSpacing: "-0.035em",
              color: PALETTE.white,
            }}
          >
            {frame < flipStart ? "Replay every beat, frame by frame" : "Eleven engines built for motion"}
          </div>
        </div>

        {/* Stage A: Curved 3D Filmstrip Sweep with crisp centered real captures */}
        {stripOpacity > 0.01 && (
          <div style={{ width: "100%", opacity: stripOpacity, transform: `scale(${interpolate(swapToFlip, [0, 1], [1, 0.92])})` }}>
            <CurvedFilmstrip items={CAROUSEL_ITEMS} startFrame={0} isVertical={isVertical} />
          </div>
        )}

        {/* Stage B: Rapid Beat-Synced 3D Page-Flip Showcase */}
        {frame >= flipStart && (
          <div
            style={{
              position: stripOpacity > 0.01 ? "absolute" : "relative",
              top: stripOpacity > 0.01 ? (isVertical ? 480 : 250) : undefined,
              opacity: flipOpacity,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 20,
            }}
          >
            <PageFlipShowcase
              items={FLIP_ITEMS}
              stepFrames={38}
              startFrame={flipStart}
              isVertical={isVertical}
            />
          </div>
        )}
      </div>
    </div>
  );
};
