import React from "react";
import { Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { MaskedKineticText, MatteSurfaceCard } from "../components/MotionPrimitives";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const BEZIER_D =
  "M 10 62 C 110 10, 195 78, 295 34 C 395 4, 480 76, 580 28 C 680 6, 760 64, 860 30";
const BEZIER_LEN = getLength(BEZIER_D);

export const Scene3Beat2: React.FC<{ headline?: string }> = ({ headline = "Sync every word" }) => {
  const frame = useCurrentFrame(); // 0..282 (7.20s..11.90s abs)
  const { fps } = useVideoConfig();
  const audio = useVerseAudio(frame + 432);

  // 1) Monochrome FFT Sequencer Bar with single warm-amber peak index (frames 2..74)
  const seqIn = spring({ frame: Math.max(0, frame - 2), fps, config: { damping: 18, stiffness: 240, mass: 0.7 } });
  const seqWidthScale = interpolate(frame, [2, 20, 40, 56], [0.1, 0.28, 1.0, 1.0], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const seqY = interpolate(frame, [38, 66], [0, -110], {
    easing: Easing.bezier(0.22, 1, 0.36, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const seqOut = interpolate(frame, [64, 74], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // 2) Stacked 3 Audio/Contour/Phrase Tracks (frames 70..150)
  const tracksFadeOut = interpolate(frame, [146, 154], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s1In = spring({ frame: Math.max(0, frame - 71), fps, config: { damping: 18, stiffness: 250, mass: 0.7 } });
  const s2In = spring({ frame: Math.max(0, frame - 98), fps, config: { damping: 18, stiffness: 250, mass: 0.7 } });
  const s3In = spring({ frame: Math.max(0, frame - 123), fps, config: { damping: 18, stiffness: 250, mass: 0.7 } });

  const curveDrawProg = interpolate(frame, [98, 136], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const evolvedCurve = evolvePath(curveDrawProg, BEZIER_D);
  const dotProg = interpolate(frame, [104, 150], [0.06, 0.94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pt = getPointAtLength(BEZIER_D, dotProg * BEZIER_LEN) ?? { x: 430, y: 34 };

  // 3) Phrase Push & Inline Clip Zoom (frames 155..282)
  const inlineVisible = frame >= 155;
  const n1 = interpolate(frame, [155, 171], [0, 1], { easing: Easing.bezier(0.16, 1, 0.3, 1), extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const n2 = interpolate(frame, [164, 180], [0, 1], { easing: Easing.bezier(0.16, 1, 0.3, 1), extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const n3 = interpolate(frame, [173, 189], [0, 1], { easing: Easing.bezier(0.16, 1, 0.3, 1), extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const capsuleExpand = interpolate(frame, [216, 252], [0, 1], {
    easing: Easing.bezier(0.76, 0, 0.24, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const capsuleZoom = interpolate(frame, [254, 280], [0, 1], {
    easing: Easing.bezier(0.65, 0, 0.35, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const clipTopBottom = interpolate(capsuleZoom, [0, 1], [interpolate(capsuleExpand, [0, 1], [420, 340]), 0]);
  const clipSides = interpolate(capsuleZoom, [0, 1], [interpolate(capsuleExpand, [0, 1], [820, 420]), 0]);
  const clipRadius = interpolate(capsuleZoom, [0, 1], [150, 0]);
  const pushWords = interpolate(capsuleExpand, [0, 1], [0, 680]);
  const wordPushOpacity = interpolate(capsuleExpand, [0, 0.72], [1, 0], { extrapolateRight: "clamp" });
  const everyOpacity = interpolate(frame, [215, 222], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const words = ["Infinite", "horizon", "glows,", "everywhere"];
  const activePillIdx = Math.min(3, Math.floor(Math.max(0, frame - 123) / 7));

  // Highest active FFT bin gets the warm accent; rest stay neutral graphite steps
  const seqSlice = audio.bins.slice(0, 32);
  const peakIdx = seqSlice.indexOf(Math.max(...seqSlice));

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: PALETTE.bg,
        overflow: "hidden",
      }}
    >
      {/* Expanding Hardware FFT Sequencer Bar */}
      {frame >= 1 && seqOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: 310,
            right: 310,
            top: 460,
            transform: `translate3d(0, ${seqY}px, 0) scaleX(${seqWidthScale})`,
            opacity: seqIn * seqOut,
            zIndex: 20,
          }}
        >
          <MatteSurfaceCard height={120} borderRadius={16} padding={24}>
            <div style={{ display: "flex", alignItems: "center", height: "100%", gap: 10 }}>
              {seqSlice.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    height: 68,
                    borderRadius: 2,
                    backgroundColor: idx === peakIdx ? PALETTE.accent : PALETTE.secondary,
                    opacity: idx === peakIdx ? 1 : 0.35 + b * 0.45,
                    transform: `scaleY(${Math.max(0.16, b)})`,
                    transformOrigin: "50% 50%",
                  }}
                />
              ))}
            </div>
          </MatteSurfaceCard>
        </div>
      )}

      {/* Header + 3 Quiet Matte Telemetry Tracks */}
      {frame >= 42 && tracksFadeOut > 0.01 && (
        <div style={{ opacity: tracksFadeOut }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 132,
              textAlign: "center",
              zIndex: 24,
            }}
          >
            <MaskedKineticText
              text={headline}
              startFrame={42}
              staggerFrames={1.4}
              fontSize={92}
              fontWeight={500}
            />
          </div>

          <div
            style={{
              position: "absolute",
              left: 300,
              right: 300,
              top: 305,
              display: "flex",
              flexDirection: "column",
              gap: 20,
              zIndex: 22,
            }}
          >
            {/* Track 1: Monochrome Spectrum with single active accent band */}
            {frame >= 70 && (
              <div
                style={{
                  transform: `translate3d(0, ${interpolate(s1In, [0, 1], [-28, 0])}px, 0)`,
                  opacity: s1In,
                }}
              >
                <MatteSurfaceCard height={140} borderRadius={16} padding={24}>
                  <div style={{ display: "flex", alignItems: "center", height: "100%" }}>
                    <div style={{ width: 256, flexShrink: 0 }}>
                      <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 400, color: PALETTE.muted, marginBottom: 6 }}>
                        2048-pt FFT
                      </div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 500, color: PALETTE.ink }}>
                        Sub &amp; Bass Energy
                      </div>
                    </div>
                    <div style={{ flex: 1, height: 80, display: "flex", alignItems: "center", gap: 6, marginLeft: 24 }}>
                      {audio.bins.slice(0, 36).map((b, i) => {
                        const isLead = i === peakIdx;
                        return (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              height: 76,
                              borderRadius: 2,
                              backgroundColor: isLead ? PALETTE.accent : PALETTE.ink,
                              opacity: isLead ? 1 : 0.25 + b * 0.55,
                              transform: `scaleY(${Math.max(0.14, b)})`,
                              transformOrigin: "50% 50%",
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </MatteSurfaceCard>
              </div>
            )}

            {/* Track 2: Precision Contour Path with single accent playhead */}
            {frame >= 96 && (
              <div
                style={{
                  transform: `translate3d(0, ${interpolate(s2In, [0, 1], [-28, 0])}px, 0)`,
                  opacity: s2In,
                }}
              >
                <MatteSurfaceCard height={140} borderRadius={16} padding={24}>
                  <div style={{ display: "flex", alignItems: "center", height: "100%" }}>
                    <div style={{ width: 256, flexShrink: 0 }}>
                      <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 400, color: PALETTE.muted, marginBottom: 6 }}>
                        Audio envelope
                      </div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 500, color: PALETTE.ink }}>
                        Harmonic Contour
                      </div>
                    </div>
                    <svg viewBox="0 0 870 86" fill="none" style={{ flex: 1, height: 86, marginLeft: 24 }}>
                      <path
                        d={BEZIER_D}
                        stroke={PALETTE.secondary}
                        strokeOpacity="0.65"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeDasharray={evolvedCurve.strokeDasharray}
                        strokeDashoffset={evolvedCurve.strokeDashoffset}
                      />
                      <circle cx="150" cy="40" r="4" fill={PALETTE.secondary} />
                      <circle cx="345" cy="26" r="4" fill={PALETTE.secondary} />
                      <circle cx="580" cy="28" r="4" fill={PALETTE.secondary} />
                      <circle cx="770" cy="42" r="4" fill={PALETTE.secondary} />
                      <circle cx={pt.x} cy={pt.y} r="7" fill={PALETTE.accent} />
                    </svg>
                  </div>
                </MatteSurfaceCard>
              </div>
            )}

            {/* Track 3: Phrase Lock Rail */}
            {frame >= 121 && (
              <div
                style={{
                  transform: `translate3d(0, ${interpolate(s3In, [0, 1], [-28, 0])}px, 0)`,
                  opacity: s3In,
                }}
              >
                <MatteSurfaceCard height={140} borderRadius={16} padding={24}>
                  <div style={{ display: "flex", alignItems: "center", height: "100%" }}>
                    <div style={{ width: 256, flexShrink: 0 }}>
                      <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 400, color: PALETTE.muted, marginBottom: 6 }}>
                        Phrase lock
                      </div>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 500, color: PALETTE.ink }}>
                        Word Alignment
                      </div>
                    </div>
                    <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 16, marginLeft: 24 }}>
                      {words.map((w, idx) => {
                        const isActive = idx === activePillIdx;
                        return (
                          <span
                            key={w}
                            style={{
                              padding: "8px 20px",
                              borderRadius: 8,
                              fontFamily: FONT_DISPLAY,
                              fontSize: 28,
                              fontWeight: 500,
                              backgroundColor: isActive ? PALETTE.ink : PALETTE.raised,
                              color: isActive ? "#09090B" : PALETTE.secondary,
                              boxShadow: `inset 0 0 0 1px ${PALETTE.hairline}`,
                            }}
                          >
                            {w}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </MatteSurfaceCard>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Phase B: Phrase Hold -> Inline Capsule Expand & Zoom */}
      {inlineVisible && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT_DISPLAY,
            fontSize: 112,
            fontWeight: 500,
            letterSpacing: "-0.035em",
            zIndex: 30,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <span
              style={{
                transform: `translate3d(${-pushWords}px, ${interpolate(n1, [0, 1], [28, 0])}px, 0)`,
                opacity: n1 * wordPushOpacity,
                color: PALETTE.ink,
              }}
            >
              Sync
            </span>
            <span
              style={{
                transform: `translate3d(0, ${interpolate(n2, [0, 1], [28, 0])}px, 0)`,
                opacity: n2 * everyOpacity,
                color: PALETTE.ink,
              }}
            >
              every
            </span>
            <span
              style={{
                transform: `translate3d(${pushWords}px, ${interpolate(n3, [0, 1], [28, 0])}px, 0)`,
                opacity: n3 * wordPushOpacity,
                color: PALETTE.ink,
              }}
            >
              word
            </span>
          </div>
        </div>
      )}

      {frame >= 216 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            clipPath: `inset(${clipTopBottom}px ${clipSides}px ${clipTopBottom}px ${clipSides}px round ${clipRadius}px)`,
            opacity: interpolate(frame, [216, 222], [0, 1], { extrapolateRight: "clamp" }),
            transform: `scale(${interpolate(capsuleZoom, [0, 1], [0.96, 1.04])})`,
            boxShadow: `inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
            zIndex: 36,
          }}
        >
          <OffthreadVideo
            src={staticFile("assets/clips/clip-branches.mp4")}
            muted
            startFrom={84}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </div>
      )}
    </div>
  );
};
