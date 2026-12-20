import React from "react";
import { Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArchitecturalGridCanvas, RegistrationFrame } from "../components/CanvasPrimitives";
import { KineticWordFlipReel, MatteSurfaceCard } from "../components/MotionPrimitives";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface EngineItem {
  name: string;
  desc: string;
  kind: "video" | "img";
  src: string;
}

const HERO_ENGINES: EngineItem[] = [
  { name: "Codestyle", desc: "Monospace terminal cursor stream", kind: "video", src: "assets/clips/clip-codestyle.mp4" },
  { name: "Branches", desc: "Melodic pitch spline path", kind: "video", src: "assets/clips/clip-branches.mp4" },
  { name: "Visual", desc: "Reactive 3D glass shader cards", kind: "video", src: "assets/clips/clip-visual-color.mp4" },
  { name: "Messages", desc: "Conversational step bubbles", kind: "video", src: "assets/clips/clip-messages.mp4" },
];

const ALL_11_ENGINES: EngineItem[] = [
  { name: "Codestyle", desc: "", kind: "video", src: "assets/clips/clip-codestyle.mp4" },
  { name: "Branches", desc: "", kind: "video", src: "assets/clips/clip-branches.mp4" },
  { name: "Visual", desc: "", kind: "video", src: "assets/clips/clip-visual-color.mp4" },
  { name: "Messages", desc: "", kind: "video", src: "assets/clips/clip-messages.mp4" },
  { name: "Ship", desc: "", kind: "video", src: "assets/clips/clip-ship.mp4" },
  { name: "Big Words", desc: "", kind: "video", src: "assets/clips/clip-big-words.mp4" },
  { name: "Standby", desc: "", kind: "video", src: "assets/clips/clip-standby.mp4" },
  { name: "Cosmos", desc: "", kind: "video", src: "assets/clips/clip-cosmos.mp4" },
  { name: "Lines", desc: "", kind: "img", src: "assets/screenshots/lyrics_lines.jpg" },
  { name: "Stars", desc: "", kind: "img", src: "assets/screenshots/lyrics_stars.jpg" },
  { name: "Lens", desc: "", kind: "img", src: "assets/screenshots/lyrics_lens.jpg" },
];

/**
 * Act 3 (0:09-0:18 | 0..540f): "Built native" — Hero Flip-Book + 11-Engine Isometric Zoom-Out.
 * - 0..320f: Beat-synced slot-machine / flip-book highlighting 4 hero engines nearly full-bleed
 * - 320..540f: Dramatic camera pull-back revealing all 11 Verse engines animating together
 */
export const Scene3EnginesShowcase: React.FC<{ headline?: string }> = ({ headline = "Built native" }) => {
  const frame = useCurrentFrame(); // 0..540
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  // Header & Phase A Slot-Machine Showcase (0..324f)
  const slotStep = 78;
  const activeHeroIdx = Math.min(HERO_ENGINES.length - 1, Math.floor(frame / slotStep));
  const frameInStep = frame % slotStep;
  const activeHero = HERO_ENGINES[activeHeroIdx];

  const flipSpring = spring({
    frame: frameInStep,
    fps,
    config: { damping: 16, stiffness: 225, mass: 0.72 },
  });
  const cardRotY = interpolate(flipSpring, [0, 1], [18, 0]);
  const cardRotX = interpolate(flipSpring, [0, 1], [-10, 0]);
  const cardScale = interpolate(flipSpring, [0, 1], [0.92, 1]);

  // Phase B Dramatic Camera Pull-Back onto All 11 Engines (315..540f)
  const zoomOutStart = 314;
  const pullBack = spring({
    frame: Math.max(0, frame - zoomOutStart),
    fps,
    config: { damping: 19, stiffness: 140, mass: 0.9 },
  });
  const phaseAFade = 1 - interpolate(pullBack, [0, 0.45], [0, 1], { extrapolateRight: "clamp" });

  // Isometric camera pulls back from close-up zoom (`2.1`) to tilted multi-engine wall (`1.0`)
  const wallScale = interpolate(pullBack, [0, 1], [1.9, 1.0]);
  const wallRotX = interpolate(pullBack, [0, 0.7, 1], [24, 14, 6]);
  const wallRotZ = interpolate(pullBack, [0, 0.7, 1], [-6, -2, 0]);

  // Smooth wipe upward out into Act 4 (522..540f)
  const sceneSlideOut = interpolate(frame, [520, 539], [0, isVertical ? -1920 : -1080], {
    easing: Easing.bezier(0.65, 0, 0.35, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective: 1200,
        transformStyle: "preserve-3d",
        transform: `translate3d(0, ${sceneSlideOut}px, 0)`,
        overflow: "hidden",
      }}
    >
      <ArchitecturalGridCanvas
        panX={frame * 1.4}
        panY={frame * 0.5 + pullBack * 260}
        warmth={0.22 + pullBack * 0.25}
        coordsLabel="03 // 11 LYRIC ENGINES"
      />

      {/* PHASE A: Near-Full-Bleed Slot-Flip Hero Showcase (Readable kinetic lyrics on phone) */}
      {phaseAFade > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            padding: isVertical ? "88px 44px 76px" : "44px 86px 52px",
            opacity: phaseAFade,
            transformStyle: "preserve-3d",
            zIndex: 25,
          }}
        >
          {/* Header: Built native + Mechanical Flip Reel */}
          <div
            style={{
              width: "100%",
              display: "flex",
              flexDirection: isVertical ? "column" : "row",
              alignItems: isVertical ? "flex-start" : "flex-end",
              justifyContent: "space-between",
              gap: isVertical ? 14 : 24,
            }}
          >
            <div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: 6,
                    backgroundColor: PALETTE.accent,
                    color: "#0B0B0F",
                    fontFamily: FONT_MONO,
                    fontSize: isVertical ? 16 : 12,
                    fontWeight: 600,
                  }}
                >
                  {headline.toUpperCase()}
                </span>
                <span style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.secondary }}>
                  0{activeHeroIdx + 1} / 04 HERO ENGINES
                </span>
              </div>
              <KineticWordFlipReel
                items={HERO_ENGINES.map((e) => e.name)}
                activeIndex={activeHeroIdx}
                stepFrames={slotStep}
                frameInStep={frameInStep}
                fontSize={isVertical ? 76 : 68}
              />
            </div>

            <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 28 : 22, color: PALETTE.secondary }}>
              {activeHero.desc}
            </div>
          </div>

          {/* Near-Full-Bleed 3D Hinged Engine Canvas (16:10 contain in 9:16 prevents horizontal lyric crop) */}
          <div
            style={{
              width: "100%",
              flex: isVertical ? undefined : 1,
              height: isVertical ? 640 : undefined,
              marginTop: isVertical ? 28 : 20,
              marginBottom: isVertical ? 28 : 18,
              transformStyle: "preserve-3d",
              transform: `rotateY(${cardRotY}deg) rotateX(${cardRotX}deg) scale(${cardScale})`,
            }}
          >
            <RegistrationFrame
              label={`● ${activeHero.name} · 60fps`}
              borderColor={PALETTE.hairlineStrong}
              style={{ width: "100%", height: "100%", borderRadius: 20 }}
            >
              <MatteSurfaceCard padding={10} borderRadius={20} style={{ width: "100%", height: "100%" }}>
                <div style={{ width: "100%", height: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
                  <OffthreadVideo
                    key={activeHero.src}
                    src={staticFile(activeHero.src)}
                    muted
                    style={{ width: "100%", height: "100%", objectFit: isVertical ? "contain" : "cover" }}
                  />
                </div>
              </MatteSurfaceCard>
            </RegistrationFrame>
          </div>

          {/* Step Indicator Dots */}
          <div style={{ display: "flex", gap: 10 }}>
            {HERO_ENGINES.map((e, i) => (
              <div
                key={e.name}
                style={{
                  width: i === activeHeroIdx ? 42 : 12,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: i === activeHeroIdx ? PALETTE.coral : PALETTE.hairlineStrong,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* PHASE B: Dramatic Camera Zoom-Out Revealing All 11 Engines Animating Together */}
      {frame >= zoomOutStart && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: isVertical ? "80px 44px" : "44px 72px",
            opacity: interpolate(pullBack, [0.1, 0.55], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
            transformStyle: "preserve-3d",
            zIndex: 22,
          }}
        >
          <div style={{ textAlign: "center", marginBottom: isVertical ? 32 : 24 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.accent, letterSpacing: "0.1em", marginBottom: 6 }}>
              ALL 11 WORD-SYNCED MODES · LIVE TOGETHER
            </div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 60 : 58, fontWeight: 600, letterSpacing: "-0.03em", color: PALETTE.ink }}>
              Eleven engines. One core.
            </div>
          </div>

          {/* Isometric Multi-Engine Grid Wall */}
          <div
            style={{
              width: "100%",
              maxWidth: isVertical ? 990 : 1700,
              display: "grid",
              gridTemplateColumns: isVertical ? "repeat(3, 1fr)" : "repeat(4, 1fr)",
              gap: isVertical ? 14 : 18,
              transformStyle: "preserve-3d",
              transform: `scale(${wallScale}) rotateX(${wallRotX}deg) rotateZ(${wallRotZ}deg)`,
            }}
          >
            {ALL_11_ENGINES.map((eng, idx) => {
              const isHeroTile = idx === 0;
              // Outer tiles carry gentle DoF softening early in pull-back that sharpens to 0
              const blurPx = idx > 3 ? interpolate(pullBack, [0.2, 0.9], [4, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

              return (
                <div
                  key={eng.name}
                  style={{
                    gridColumn: isHeroTile && !isVertical ? "span 2" : isHeroTile && isVertical ? "span 3" : undefined,
                    height: isVertical ? (isHeroTile ? 250 : 185) : 225,
                    filter: blurPx > 0.2 ? `blur(${blurPx}px)` : undefined,
                  }}
                >
                  <MatteSurfaceCard
                    padding={6}
                    borderRadius={14}
                    active={isHeroTile}
                    style={{ width: "100%", height: "100%" }}
                  >
                    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 10, overflow: "hidden", backgroundColor: "#0B0B0F" }}>
                      {eng.kind === "video" ? (
                        <OffthreadVideo
                          src={staticFile(eng.src)}
                          muted
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <Img
                          src={staticFile(eng.src)}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      )}
                      <div
                        style={{
                          position: "absolute",
                          left: 10,
                          bottom: 10,
                          padding: "4px 10px",
                          borderRadius: 6,
                          backgroundColor: "rgba(11, 11, 15, 0.84)",
                          border: `1px solid ${PALETTE.hairlineStrong}`,
                          fontFamily: FONT_MONO,
                          fontSize: isVertical ? 14 : 12,
                          color: PALETTE.ink,
                        }}
                      >
                        {eng.name}
                      </div>
                    </div>
                  </MatteSurfaceCard>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
