import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MaskedKineticText, MatteSurfaceCard } from "../components/MotionPrimitives";
import { useVerseAudio } from "../components/AudioEngine";
import { PALETTE } from "../theme";

interface MosaicTileSpec {
  id: string;
  kind: "video" | "img";
  src: string;
  dir: [number, number];
}

const TILES: MosaicTileSpec[] = [
  { id: "t1", kind: "video", src: "assets/clips/clip-ship.mp4", dir: [-1, -1] },
  { id: "t2", kind: "video", src: "assets/clips/clip-codestyle.mp4", dir: [0, -1] },
  { id: "t3", kind: "img", src: "assets/screenshots/standby_cover.png", dir: [1, -1] },
  { id: "t4", kind: "video", src: "assets/clips/clip-branches.mp4", dir: [-1, 1] },
  { id: "t5", kind: "video", src: "assets/clips/clip-messages.mp4", dir: [0, 1] },
  { id: "t6", kind: "video", src: "assets/clips/clip-standby.mp4", dir: [1, 1] },
];

export const Scene1Intro: React.FC<{ headline?: string }> = ({ headline = "Meet Verse" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame);

  // Opener exits cleanly around frame 88 (1.47s)
  const openerExit = interpolate(frame, [85, 92], [1, 0], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const openerScale = interpolate(frame, [85, 92], [1, 0.92], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Mosaic Z-burst at frame 92 (1.53s) — real Verse screencasts carry the color
  const burstSpring = spring({
    frame: Math.max(0, frame - 92),
    fps,
    config: { damping: 18, stiffness: 220, mass: 0.72 },
  });
  const mosaicVisible = frame >= 90;
  const mosaicScale = interpolate(burstSpring, [0, 1], [0.22, 1]);
  const mosaicZ = interpolate(burstSpring, [0, 1], [-520, 0]);
  const burstTiltX = interpolate(burstSpring, [0, 1], [18, 0]);
  const driftScale = interpolate(frame, [106, 190], [1.0, 1.04], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const bassPulse = 1 + audio.bass * 0.008;

  // Radial whip-out at frames 188..201 (3.13s..3.35s)
  const exitProgress = interpolate(frame, [188, 201], [0, 1], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        perspective: 1100,
        transformStyle: "preserve-3d",
        overflow: "hidden",
      }}
    >
      {/* Editorial Masked Typographic Opener */}
      {openerExit > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: openerExit,
            transform: `scale(${openerScale})`,
            zIndex: 20,
          }}
        >
          <MaskedKineticText
            text={headline}
            startFrame={4}
            staggerFrames={2.2}
            fontSize={116}
            fontWeight={500}
          />
        </div>
      )}

      {/* 3D Mosaic Burst — quiet matte frames around rich product screencasts */}
      {mosaicVisible && (
        <div
          style={{
            position: "absolute",
            inset: "44px 56px",
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gridTemplateRows: "repeat(2, 1fr)",
            gap: 24,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, 0, ${mosaicZ}px) rotateX(${burstTiltX}deg) scale(${mosaicScale * driftScale * bassPulse})`,
            opacity: interpolate(frame, [91, 96], [0, 1], { extrapolateRight: "clamp" }),
            zIndex: 15,
          }}
        >
          {TILES.map((tile, idx) => {
            const tileSpring = spring({
              frame: Math.max(0, frame - 92 - idx * 1.6),
              fps,
              config: { damping: 16, stiffness: 220, mass: 0.72 },
            });
            const rotX = interpolate(tileSpring, [0, 1], [tile.dir[1] * 24, tile.dir[1] * 3]);
            const rotY = interpolate(tileSpring, [0, 1], [-tile.dir[0] * 28, -tile.dir[0] * 5]);
            const popZ = interpolate(tileSpring, [0, 1], [-260, (idx % 2 === 0 ? 28 : 8)]) + exitProgress * 420;
            const whipX = tile.dir[0] * 820 * exitProgress;
            const whipY = tile.dir[1] * 560 * exitProgress;
            const tileScale = interpolate(exitProgress, [0, 1], [1, 1.24]);
            const tileOpacity = 1 - exitProgress;

            return (
              <MatteSurfaceCard
                key={tile.id}
                padding={0}
                borderRadius={16}
                style={{
                  transform: `translate3d(${whipX}px, ${whipY}px, ${popZ}px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${tileScale})`,
                  opacity: tileOpacity,
                }}
              >
                {tile.kind === "video" ? (
                  <OffthreadVideo
                    src={staticFile(tile.src)}
                    muted
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <Img
                    src={staticFile(tile.src)}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                )}
              </MatteSurfaceCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
