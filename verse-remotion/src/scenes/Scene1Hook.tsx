import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { KineticHeadline, PAPER_CREAM, PAPER_INK, PAPER_SUB, TASTE_ORANGE } from "../components/TastePrimitives";
import { MatteSurfaceCard } from "../components/MotionPrimitives";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface HookCard {
  id: string;
  kind: "video" | "img";
  src: string;
  pos16: { x: number; y: number; rotZ: number; rotY: number; w: number; h: number };
  pos9: { x: number; y: number; rotZ: number; rotY: number; w: number; h: number };
}

// Two curved rows framing centered headline cleanly (mirroring download.mp4 0:00-0:02)
const HOOK_CARDS: HookCard[] = [
  {
    id: "h1",
    kind: "video",
    src: "assets/clips/clip-ship.mp4",
    pos16: { x: -490, y: -320, rotZ: -5, rotY: 14, w: 360, h: 210 },
    pos9: { x: -255, y: -560, rotZ: -5, rotY: 10, w: 300, h: 178 },
  },
  {
    id: "h2",
    kind: "video",
    src: "assets/clips/clip-codestyle.mp4",
    pos16: { x: 0, y: -355, rotZ: 0, rotY: 0, w: 390, h: 218 },
    pos9: { x: 0, y: -325, rotZ: 0, rotY: 0, w: 380, h: 205 },
  },
  {
    id: "h3",
    kind: "img",
    src: "assets/screenshots/lyrics_visual.jpg",
    pos16: { x: 490, y: -320, rotZ: 5, rotY: -14, w: 360, h: 210 },
    pos9: { x: 255, y: -560, rotZ: 5, rotY: -10, w: 300, h: 178 },
  },
  {
    id: "h4",
    kind: "video",
    src: "assets/clips/clip-branches.mp4",
    pos16: { x: -490, y: 325, rotZ: 4, rotY: 14, w: 360, h: 210 },
    pos9: { x: -255, y: 560, rotZ: 5, rotY: 10, w: 300, h: 178 },
  },
  {
    id: "h5",
    kind: "video",
    src: "assets/clips/clip-messages.mp4",
    pos16: { x: 0, y: 355, rotZ: 0, rotY: 0, w: 390, h: 218 },
    pos9: { x: 0, y: 325, rotZ: 0, rotY: 0, w: 380, h: 205 },
  },
  {
    id: "h6",
    kind: "video",
    src: "assets/clips/clip-cosmos.mp4",
    pos16: { x: 490, y: 325, rotZ: -4, rotY: -14, w: 360, h: 210 },
    pos9: { x: 255, y: 560, rotZ: -5, rotY: -10, w: 300, h: 178 },
  },
];

/**
 * Act 1 (0:00-0:03 | 0..180f): Mirroring download.mp4 0:00-0:04.
 * - 0..108f: Crisp warm cream editorial canvas framed by 6 floating live Verse cards + underline.
 * - 108..180f: Explosive warm-amber/deep-charcoal radial glow smash onto Verse emblem & lockup.
 */
export const Scene1Hook: React.FC<{ headline?: string }> = () => {
  const frame = useCurrentFrame(); // 0..180
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const audio = useVerseAudio(frame);

  // Cards already present on Frame 0, floating gently then pulling inward cleanly into the beat
  const drift = interpolate(frame, [0, 108], [0.96, 1.04], { extrapolateRight: "clamp" });

  // Explosive smash cut at frame 108 (1.80s) into warm amber/charcoal Verse logo beat
  const smashProg = spring({
    frame: Math.max(0, frame - 108),
    fps,
    config: { damping: 16, stiffness: 260, mass: 0.72 },
  });
  const showSmash = frame >= 108;

  // Emblem starts huge close-up (scale 4.2 -> 1.0) then wordmark slides right cleanly like Taste Skill 2.6
  const logoZoomOut = interpolate(smashProg, [0, 1], [3.8, 1]);
  const wordLock = spring({
    frame: Math.max(0, frame - 130),
    fps,
    config: { damping: 18, stiffness: 230, mass: 0.72 },
  });

  return (
    <div style={{ position: "absolute", inset: 0, perspective: 1100, overflow: "hidden" }}>
      {/* PHASE A (0..108f): Warm Cream Canvas + Floating Tilted Cards + "Meet Verse" */}
      {!showSmash && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: PAPER_CREAM,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transformStyle: "preserve-3d",
          }}
        >
          {/* Floating Live Verse Lyric Cards */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transformStyle: "preserve-3d",
              transform: `scale(${drift + audio.bass * 0.012})`,
            }}
          >
            {HOOK_CARDS.map((card, i) => {
              const p = isVertical ? card.pos9 : card.pos16;
              const bobY = Math.sin(frame * 0.07 + i * 1.3) * 8;
              const pullDown = interpolate(frame, [82, 108], [0, 24], {
                easing: Easing.bezier(0.65, 0, 0.35, 1),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              return (
                <div
                  key={card.id}
                  style={{
                    position: "absolute",
                    width: p.w,
                    height: p.h,
                    borderRadius: 16,
                    padding: 5,
                    backgroundColor: "#141418",
                    boxShadow: "0 20px 46px rgba(20, 20, 22, 0.22)",
                    transform: `translate3d(${p.x}px, ${p.y + bobY + pullDown}px, 80px) rotateY(${p.rotY}deg) rotateZ(${p.rotZ}deg)`,
                  }}
                >
                  <div style={{ width: "100%", height: "100%", borderRadius: 11, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
                    {card.kind === "video" ? (
                      <OffthreadVideo src={staticFile(card.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <Img src={staticFile(card.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Centered Editorial Headline + Tagline */}
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              padding: isVertical ? "0 48px" : "0 120px",
              zIndex: 20,
            }}
          >
            <KineticHeadline
              prefix="Meet"
              accentWord="Verse"
              accentDecoration="underline"
              lightMode
              fontSize={isVertical ? 88 : 96}
              startFrame={0}
              decorationStartFrame={16}
            />
            <div
              style={{
                marginTop: 14,
                fontFamily: FONT_DISPLAY,
                fontSize: isVertical ? 34 : 30,
                fontWeight: 500,
                letterSpacing: "-0.02em",
                color: PAPER_SUB,
              }}
            >
              where music speaks in words
            </div>
          </div>
        </div>
      )}

      {/* PHASE B (108..180f): Explosive Warm Amber-Charcoal Smash onto Verse Emblem */}
      {showSmash && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#0F0805",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {/* Warm Amber/Orange Radiant Stage Glow (mirrors download.mp4 0:02-0:04) */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(ellipse 95% 70% at 50% 72%, rgba(242, 92, 42, 0.72) 0%, rgba(180, 56, 18, 0.42) 45%, rgba(15, 8, 5, 0.96) 82%)",
              pointerEvents: "none",
            }}
          />

          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: interpolate(wordLock, [0, 1], [0, isVertical ? 22 : 28]),
              transform: `scale(${logoZoomOut})`,
              zIndex: 10,
            }}
          >
            <MatteSurfaceCard
              borderRadius={28}
              padding={0}
              style={{
                width: isVertical ? 114 : 112,
                height: isVertical ? 114 : 112,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: TASTE_ORANGE,
                boxShadow: "0 24px 60px rgba(242, 92, 42, 0.52), inset 0 1px 0 rgba(255,255,255,0.4)",
                flexShrink: 0,
              }}
            >
              <Img src={staticFile("assets/icons/verse-logo.svg")} style={{ width: 68, height: 68 }} />
            </MatteSurfaceCard>

            <div
              style={{
                overflow: "hidden",
                width: interpolate(wordLock, [0, 1], [0, isVertical ? 320 : 350]),
                opacity: wordLock,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: isVertical ? 104 : 112,
                  fontWeight: 700,
                  letterSpacing: "-0.04em",
                  color: PALETTE.white,
                  whiteSpace: "nowrap",
                  display: "block",
                }}
              >
                Verse
              </span>
            </div>
          </div>

          <div
            style={{
              position: "relative",
              marginTop: 18,
              fontFamily: FONT_MONO,
              fontSize: isVertical ? 19 : 15,
              letterSpacing: "0.1em",
              color: "#FFE3D6",
              opacity: wordLock,
              zIndex: 10,
            }}
          >
            RUST AUDIO ENGINE · 60 FPS
          </div>
        </div>
      )}
    </div>
  );
};
