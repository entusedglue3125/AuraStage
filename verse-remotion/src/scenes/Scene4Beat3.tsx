import React from "react";
import { Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MatteSurfaceCard } from "../components/MotionPrimitives";
import { VerseNotch } from "../components/VerseNotch";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

interface TransformBoxProps {
  borderColor: string;
  opacity: number;
  label?: string;
}

// Quiet drafting vector bounding box (1px hairline guides, crisp square vertex anchors)
const DraftingBounds: React.FC<TransformBoxProps> = ({ borderColor, opacity, label }) => {
  if (opacity <= 0.02) return null;
  const handles = [
    { top: -5, left: -5 },
    { top: -5, left: "50%", marginLeft: -4 },
    { top: -5, right: -5 },
    { top: "50%", marginTop: -4, left: -5 },
    { top: "50%", marginTop: -4, right: -5 },
    { bottom: -5, left: -5 },
    { bottom: -5, left: "50%", marginLeft: -4 },
    { bottom: -5, right: -5 },
  ] as const;

  return (
    <div
      style={{
        position: "absolute",
        inset: -8,
        border: `1px solid ${borderColor}`,
        opacity,
        pointerEvents: "none",
      }}
    >
      {handles.map((pos, idx) => (
        <span
          key={idx}
          style={{
            position: "absolute",
            width: 8,
            height: 8,
            backgroundColor: PALETTE.bg,
            border: `1.5px solid ${borderColor}`,
            ...pos,
          }}
        />
      ))}
      {label && (
        <span
          style={{
            position: "absolute",
            right: 0,
            bottom: -22,
            fontFamily: FONT_MONO,
            fontSize: 11,
            fontWeight: 400,
            color: PALETTE.muted,
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
};

const PADS = ["Big Words", "Lines", "Branches", "Visual", "Cosmos"];

export const Scene4Beat3: React.FC<{ headline?: string }> = ({ headline = "Ship native" }) => {
  const frame = useCurrentFrame(); // 0..312 (12.50s..17.70s abs)
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame + 750);
  const [wordA, wordB] = headline.split(" ");

  const shipIn = spring({ frame, fps, config: { damping: 18, stiffness: 280, mass: 0.68 } });
  const shrinkSpring = spring({ frame: Math.max(0, frame - 40), fps, config: { damping: 18, stiffness: 250, mass: 0.72 } });
  const nativeSpring = spring({ frame: Math.max(0, frame - 62), fps, config: { damping: 18, stiffness: 260, mass: 0.7 } });

  const headerExit = interpolate(frame, [242, 250], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const rigOpacityShip =
    interpolate(frame, [38, 44], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
    interpolate(frame, [86, 98], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const rigOpacityNative =
    interpolate(frame, [62, 68], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
    interpolate(frame, [86, 98], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const shipScale = interpolate(shrinkSpring, [0, 1], [1, 0.56]) * interpolate(shipIn, [0, 1], [0.9, 1]);
  const shipX = interpolate(shrinkSpring, [0, 1], [108, 90]);
  const shipY = interpolate(shrinkSpring, [0, 1], [0, -342]);

  const nativeX = -26 + interpolate(nativeSpring, [0, 1], [44, 0]);
  const nativeOpacity = interpolate(frame, [62, 66], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * headerExit;

  const rigW = Math.round(interpolate(shrinkSpring, [0, 1], [620, 348]));
  const rigH = Math.round(interpolate(shrinkSpring, [0, 1], [186, 104]));

  // Interactive Feature Preview framed in true 3D multi-plane pop-up rig
  const previewIn = spring({ frame: Math.max(0, frame - 82), fps, config: { damping: 16, stiffness: 205, mass: 0.78 } });
  const previewSweep = interpolate(frame, [96, 240], [-1, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const previewExit = interpolate(frame, [238, 248], [0, 1], {
    easing: Easing.bezier(0.7, 0, 0.84, 0),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const previewY =
    interpolate(previewIn, [0, 1], [150, 0]) +
    interpolate(previewExit, [0, 1], [0, 160]) -
    (frame > 96 && frame < 242 ? (frame - 96) * 0.08 : 0);
  const previewZ =
    interpolate(previewIn, [0, 1], [-260, 48]) -
    interpolate(previewExit, [0, 1], [0, 180]);
  const previewRotX =
    interpolate(previewIn, [0, 1], [30, 5]) +
    interpolate(previewExit, [0, 1], [0, -24]);
  const previewRotY =
    interpolate(previewIn, [0, 1], [-20, 0]) +
    previewSweep * 8 +
    interpolate(previewExit, [0, 1], [0, 14]);
  const previewScale =
    interpolate(previewIn, [0, 1], [0.88, 1]) *
    interpolate(previewExit, [0, 1], [1, 0.9]);
  const previewOpacity = previewIn * (1 - previewExit);

  // Tactile Hardware Pads (3D hinged flip-in & Z press)
  const padsIn = spring({ frame: Math.max(0, frame - 246), fps, config: { damping: 16, stiffness: 260, mass: 0.68 } });
  const padsOut = interpolate(frame, [298, 310], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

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
      {/* Top-Edge Live Persistent Verse Notch HUD (Compact -> Peek over workspace) */}
      {frame >= 64 && frame < 248 && previewOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: "50%",
            transform: `translate3d(-50%, 0, 0) scale(0.86)`,
            transformOrigin: "50% 0%",
            opacity: interpolate(frame, [64, 76], [0, 1], { extrapolateRight: "clamp" }) * (1 - previewExit),
            zIndex: 40,
          }}
        >
          <VerseNotch
            frame={Math.max(0, frame - 64)}
            bins={audio.bins}
            peekStartFrame={46}
            expandStartFrame={999}
            trackTitle="Toosie Slide"
            trackArtist="Drake · SMTC"
          />
        </div>
      )}
      {/* Header: Ship native */}
      {headerExit > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 30,
            pointerEvents: "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
            <div
              style={{
                position: "relative",
                padding: "10px 24px",
                transform: `translate3d(${shipX}px, ${shipY}px, 0) scale(${shipScale})`,
                opacity: interpolate(frame, [0, 3], [0, 1], { extrapolateRight: "clamp" }) * headerExit,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: 132,
                  fontWeight: 500,
                  letterSpacing: "-0.04em",
                  color: PALETTE.ink,
                }}
              >
                {wordA || "Ship"}
              </span>
              <DraftingBounds
                borderColor={PALETTE.secondary}
                opacity={rigOpacityShip}
                label={`${rigW} × ${rigH}`}
              />
            </div>

            <div
              style={{
                position: "relative",
                padding: "10px 24px",
                transform: `translate3d(${nativeX}px, -342px, 0) scale(${interpolate(nativeSpring, [0, 1], [0.9, 1])})`,
                opacity: nativeOpacity,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: 74,
                  fontWeight: 500,
                  letterSpacing: "-0.035em",
                  color: PALETTE.ink,
                }}
              >
                {wordB || "native"}
              </span>
              <DraftingBounds borderColor={PALETTE.accent} opacity={rigOpacityNative} />
            </div>
          </div>
        </div>
      )}

      {/* Dual-Viewport 3D Multi-Plane Pop-Up Preview */}
      {frame >= 82 && previewOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: 250,
            right: 250,
            top: 288,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, ${previewY}px, ${previewZ}px) rotateX(${previewRotX}deg) rotateY(${previewRotY}deg) scale(${previewScale})`,
            opacity: previewOpacity,
            transformOrigin: "50% 60%",
            zIndex: 20,
          }}
        >
          <MatteSurfaceCard height={644} borderRadius={20} padding={16} preserve3d>
            <div style={{ display: "grid", gridTemplateColumns: "1.55fr 1fr", gap: 16, height: "100%", transformStyle: "preserve-3d" }}>
              <div
                style={{
                  borderRadius: 12,
                  overflow: "hidden",
                  backgroundColor: "#09090B",
                  boxShadow: `0 18px 40px rgba(0,0,0,0.55), inset 0 0 0 1px ${PALETTE.hairline}`,
                  transform: "translate3d(0, 0, 26px)",
                }}
              >
                <OffthreadVideo
                  src={staticFile("assets/clips/clip-visual-gold.mp4")}
                  muted
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12, transformStyle: "preserve-3d" }}>
                <div
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    overflow: "hidden",
                    boxShadow: `0 26px 56px rgba(0,0,0,0.72), inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
                    transform: `translate3d(0, ${-previewSweep * 6}px, 58px)`,
                  }}
                >
                  <OffthreadVideo
                    src={staticFile("assets/clips/clip-messages.mp4")}
                    muted
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>

                <div
                  style={{
                    height: 68,
                    borderRadius: 12,
                    backgroundColor: PALETTE.raised,
                    padding: "0 20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    boxShadow: `0 18px 42px rgba(0,0,0,0.6), inset 0 1px 0 ${PALETTE.topHighlight}, inset 0 0 0 1px ${PALETTE.hairline}`,
                    transform: "translate3d(0, 0, 42px)",
                  }}
                >
                  <span style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 500, color: PALETTE.ink }}>
                    GTK4 + WebKit
                  </span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: PALETTE.secondary }}>
                    11 engines · 60 fps
                  </span>
                </div>
              </div>
            </div>
          </MatteSurfaceCard>
        </div>
      )}

      {/* Hardware Tactile Keys (3D Hinge Flip + Z Pop) */}
      {frame >= 246 && padsOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, 0, ${interpolate(padsIn, [0, 1], [-120, 40])}px) rotateX(${interpolate(padsIn, [0, 1], [-38, 0])}deg) scale(${interpolate(padsOut, [0, 1], [0.76, 1])})`,
            opacity: padsIn * padsOut,
            zIndex: 35,
          }}
        >
          {PADS.map((label, idx) => {
            const hitFrame = 250 + idx * 9;
            const rel = frame - hitFrame;
            const hitPulse = rel >= 0 && rel <= 18 ? Math.sin((rel / 18) * Math.PI) : 0;
            const pressed = hitPulse > 0.25;

            return (
              <div
                key={label}
                style={{
                  position: "relative",
                  padding: "22px 34px",
                  borderRadius: 14,
                  backgroundColor: pressed ? PALETTE.ink : PALETTE.surface,
                  color: pressed ? "#09090B" : PALETTE.ink,
                  fontFamily: FONT_DISPLAY,
                  fontSize: 26,
                  fontWeight: 500,
                  letterSpacing: "-0.02em",
                  transform: `translate3d(0, ${pressed ? -6 : 0}px, ${pressed ? 34 : 0}px) rotateX(${pressed ? -8 : 0}deg) scale(${pressed ? 1.03 : 1})`,
                  boxShadow: pressed
                    ? `0 18px 34px rgba(0,0,0,0.65), inset 0 0 0 1px ${PALETTE.ink}`
                    : `0 12px 28px rgba(0,0,0,0.5), inset 0 1px 0 ${PALETTE.topHighlight}, inset 0 0 0 1px ${PALETTE.hairline}`,
                }}
              >
                <span
                  style={{
                    display: "inline-block",
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: pressed ? PALETTE.accent : PALETTE.muted,
                    marginRight: 12,
                    verticalAlign: "middle",
                  }}
                />
                {label}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
