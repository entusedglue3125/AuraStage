import React from "react";
import { Easing, Img, Loop, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { ArchitecturalGridCanvas, RegistrationFrame, WireframeReveal } from "../components/CanvasPrimitives";
import { VerticalWipe } from "../components/TastePrimitives";
import { MatteSurfaceCard, RadialFftRing } from "../components/MotionPrimitives";
import { VerseNotch } from "../components/VerseNotch";
import { useVerseAudio } from "../components/AudioEngine";
import { FONT_DISPLAY, FONT_MONO, PALETTE } from "../theme";

const BEZIER_D =
  "M 10 62 C 110 10, 195 78, 295 34 C 395 4, 480 76, 580 28 C 680 6, 760 64, 860 30";
const BEZIER_LEN = getLength(BEZIER_D);

/**
 * Act 2 (0:03-0:09 | 0..360f):
 * - 0..78f: HyperFrames Optious Contrast Slams ("Every [waveform] word." -> "In [play] motion.")
 * - 78..360f: HyperFrames Multilingual Marquee (alpha WebM) behind Remotion's Wireframe-to-Notch HUD,
 *   Radial Spectrum & Devanagari "घुल" Alignment + Branches capsule zoom.
 */
export const Scene2AudioSweep: React.FC<{ headline?: string }> = () => {
  const frame = useCurrentFrame(); // 0..360
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const audio = useVerseAudio(frame + 180);

  const hfSlamsSrc = isVertical ? "assets/hf/hf-slams-9x16.mp4" : "assets/hf/hf-slams-16x9.mp4";
  const hfMarqueeSrc = isVertical ? "assets/hf/hf-marquee-9x16.webm" : "assets/hf/hf-marquee-16x9.webm";

  // Camera glide at frame 184 from Station A (Wireframe->Notch) -> Station B (Tracks + घुल)
  const camGlide = spring({
    frame: Math.max(0, frame - 184),
    fps,
    config: { damping: 18, stiffness: 175, mass: 0.84 },
  });

  const panX = 140 + frame * 1.5 + camGlide * 380;
  const panY = 80 + camGlide * 340;

  const stationAX = interpolate(camGlide, [0, 1], [0, isVertical ? -1120 : -1780]);
  const stationAOpacity = 1 - interpolate(camGlide, [0.45, 0.95], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const stationBX = interpolate(camGlide, [0, 1], [isVertical ? 1120 : 1780, 0]);
  const stationBRotY = interpolate(camGlide, [0, 0.6, 1], [16, 6, 0]);

  const s1In = spring({ frame: Math.max(0, frame - 196), fps, config: { damping: 17, stiffness: 240, mass: 0.7 } });
  const s2In = spring({ frame: Math.max(0, frame - 210), fps, config: { damping: 17, stiffness: 240, mass: 0.7 } });
  const s3In = spring({ frame: Math.max(0, frame - 224), fps, config: { damping: 17, stiffness: 240, mass: 0.7 } });

  const curveDrawProg = interpolate(frame, [212, 260], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const evolvedCurve = evolvePath(curveDrawProg, BEZIER_D);
  const dotProg = interpolate(frame, [218, 294], [0.06, 0.94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pt = getPointAtLength(BEZIER_D, dotProg * BEZIER_LEN) ?? { x: 430, y: 34 };

  const words = ["Infinite", "horizon", "घुल", "everywhere"];
  const activePillIdx = Math.min(3, Math.floor(Math.max(0, frame - 226) / 17));

  const tracksExit = interpolate(frame, [302, 316], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const capsuleIn = spring({ frame: Math.max(0, frame - 306), fps, config: { damping: 18, stiffness: 205, mass: 0.75 } });
  const capsuleZoom = interpolate(frame, [324, 358], [0, 1], {
    easing: Easing.bezier(0.65, 0, 0.35, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const clipTB = interpolate(capsuleZoom, [0, 1], [isVertical ? 540 : 280, 0]);
  const clipLR = interpolate(capsuleZoom, [0, 1], [isVertical ? 120 : 380, 0]);
  const clipRadius = interpolate(capsuleZoom, [0, 1], [28, 0]);

  const bins = audio.bins;
  const peakIdx = bins.slice(0, 32).indexOf(Math.max(...bins.slice(0, 32)));

  return (
    <VerticalWipe startFrame={0} durationFrames={16} direction="up">
      <div
        style={{
          position: "absolute",
          inset: 0,
          perspective: 1150,
          transformStyle: "preserve-3d",
          overflow: "hidden",
        }}
      >
        <ArchitecturalGridCanvas panX={panX} panY={panY} warmth={0.32} coordsLabel="02 // HYPERFRAMES MARQUEE · PIPEWIRE · NOTCH" />

        {/* HyperFrames Multilingual Kinetic Marquee (WebM with alpha) behind translucent cards */}
        {frame >= 74 && (
          <div style={{ position: "absolute", inset: 0, opacity: 0.14, pointerEvents: "none", zIndex: 8 }}>
            <Loop durationInFrames={360}>
              <OffthreadVideo transparent muted src={staticFile(hfMarqueeSrc)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </Loop>
          </div>
        )}

        {/* Optious Contrast Slam Opener from HyperFrames (0..82f: "Every word." -> "In motion.") */}
        {frame < 84 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 40,
              opacity: frame > 76 ? interpolate(frame, [76, 84], [1, 0], { extrapolateRight: "clamp" }) : 1,
            }}
          >
            <OffthreadVideo src={staticFile(hfSlamsSrc)} muted endAt={84} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}

        {/* STATION A: Inline Waveform Headline + Wireframe-to-Notch HUD + Radial FFT */}
        {frame >= 72 && stationAOpacity > 0.01 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: isVertical ? 40 : 28,
              padding: isVertical ? "60px 54px" : "48px 100px",
              transform: `translate3d(${stationAX}px, 0, 0) rotateY(${interpolate(camGlide, [0, 1], [0, -16])}deg)`,
              opacity: stationAOpacity,
              zIndex: 20,
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "center",
                gap: isVertical ? 16 : 22,
                fontFamily: FONT_DISPLAY,
                fontSize: isVertical ? 64 : 78,
                fontWeight: 600,
                letterSpacing: "-0.035em",
                color: PALETTE.ink,
                textAlign: "center",
              }}
            >
              <span>Every</span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "10px 20px",
                  borderRadius: 999,
                  backgroundColor: PALETTE.accent,
                  height: 64,
                }}
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    style={{
                      width: 4,
                      height: Math.max(10, Math.min(34, (bins[i * 3] ?? 0.4) * 38)),
                      borderRadius: 2,
                      backgroundColor: "#0B0B0F",
                    }}
                  />
                ))}
              </span>
              <span>word,</span>
              <span style={{ color: PALETTE.coral }}>alive</span>
            </div>

            <div style={{ position: "relative", width: isVertical ? 960 : 1240, height: isVertical ? 680 : 540 }}>
              <WireframeReveal
                startFrame={78}
                wipeStartFrame={92}
                wipeDuration={20}
                borderRadius={22}
                label="● PipeWire • 0.8 ms — Materializing HUD"
              >
                <RegistrationFrame
                  label="● Verse Notch · Compact → Expanded"
                  borderColor={PALETTE.hairlineStrong}
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: 22,
                    background: `linear-gradient(180deg, ${PALETTE.surface} 0%, ${PALETTE.bg} 100%)`,
                    display: "flex",
                    flexDirection: isVertical ? "column" : "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: isVertical ? "0 32px 28px" : "0 46px",
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      alignSelf: isVertical ? "center" : "flex-start",
                      transform: isVertical ? "scale(0.92)" : "scale(0.84)",
                      transformOrigin: "50% 0%",
                      zIndex: 10,
                    }}
                  >
                    <VerseNotch
                      frame={Math.max(0, frame - 82)}
                      bins={bins}
                      peekStartFrame={18}
                      expandStartFrame={46}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: isVertical ? 14 : 0 }}>
                    <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <RadialFftRing bins={bins} radius={isVertical ? 116 : 148} maxBarHeight={isVertical ? 34 : 44} />
                      <div
                        style={{
                          position: "absolute",
                          width: isVertical ? 146 : 186,
                          height: isVertical ? 142 : 180,
                          borderRadius: 18,
                          overflow: "hidden",
                          boxShadow: `0 18px 40px rgba(0,0,0,0.75), inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
                        }}
                      >
                        <Img src={staticFile("assets/screenshots/widget_turntable.png")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      </div>
                    </div>
                    <div style={{ marginTop: 12, fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.secondary }}>
                      48-BAND WASAPI · PIPEWIRE FFT
                    </div>
                  </div>
                </RegistrationFrame>
              </WireframeReveal>
            </div>
          </div>
        )}

        {/* STATION B: Spectrum, Contour & Multilingual Devanagari "घुल" Pill Row */}
        {frame >= 160 && tracksExit > 0.01 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: isVertical ? "60px 54px" : "48px 160px",
              gap: isVertical ? 28 : 22,
              transform: `translate3d(${stationBX}px, 0, 0) rotateY(${stationBRotY}deg)`,
              opacity: camGlide * tracksExit,
              zIndex: 22,
            }}
          >
            <div style={{ textAlign: "center", marginBottom: 6 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 18 : 13, color: PALETTE.accent, letterSpacing: "0.1em", marginBottom: 8 }}>
                SYNC EVERY SYLLABLE · MULTI-SCRIPT ENGINE
              </div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 64 : 74, fontWeight: 600, letterSpacing: "-0.035em", color: PALETTE.ink }}>
                Precision timing across scripts
              </div>
            </div>

            <div style={{ width: "100%", maxWidth: isVertical ? 970 : 1280, display: "flex", flexDirection: "column", gap: isVertical ? 22 : 18 }}>
              <div style={{ transform: `translate3d(0, ${interpolate(s1In, [0, 1], [32, 0])}px, 0)`, opacity: s1In }}>
                <MatteSurfaceCard height={isVertical ? 168 : 136} borderRadius={18} padding={24}>
                  <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "stretch" : "center", height: "100%", gap: 16 }}>
                    <div style={{ width: isVertical ? "100%" : 280, flexShrink: 0, display: "flex", justifyContent: isVertical ? "space-between" : "flex-start", flexDirection: isVertical ? "row" : "column", alignItems: isVertical ? "baseline" : "flex-start" }}>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 28 : 26, fontWeight: 600, color: PALETTE.ink }}>Sub &amp; Bass Energy</div>
                      <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.muted }}>2048-pt FFT</div>
                    </div>
                    <div style={{ flex: 1, height: 68, display: "flex", alignItems: "center", gap: isVertical ? 5 : 6 }}>
                      {bins.slice(0, 32).map((b, i) => {
                        const isPeak = i === peakIdx;
                        return (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              height: 64,
                              borderRadius: 2,
                              backgroundColor: isPeak ? PALETTE.coral : PALETTE.ink,
                              opacity: isPeak ? 1 : 0.28 + b * 0.52,
                              transform: `scaleY(${Math.max(0.16, b)})`,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </MatteSurfaceCard>
              </div>

              <div style={{ transform: `translate3d(0, ${interpolate(s2In, [0, 1], [32, 0])}px, 0)`, opacity: s2In }}>
                <MatteSurfaceCard height={isVertical ? 168 : 136} borderRadius={18} padding={24}>
                  <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "stretch" : "center", height: "100%", gap: 16 }}>
                    <div style={{ width: isVertical ? "100%" : 280, flexShrink: 0, display: "flex", justifyContent: isVertical ? "space-between" : "flex-start", flexDirection: isVertical ? "row" : "column", alignItems: isVertical ? "baseline" : "flex-start" }}>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 28 : 26, fontWeight: 600, color: PALETTE.ink }}>Harmonic Contour</div>
                      <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.muted }}>LRCLIB Curve</div>
                    </div>
                    <svg viewBox="0 0 880 86" style={{ flex: 1, height: 68, overflow: "visible" }}>
                      <path d={BEZIER_D} fill="none" stroke={PALETTE.hairline} strokeWidth="2" />
                      <path d={BEZIER_D} fill="none" stroke={PALETTE.accent} strokeWidth="3" strokeLinecap="round" strokeDasharray={evolvedCurve.strokeDasharray} strokeDashoffset={evolvedCurve.strokeDashoffset} />
                      <circle cx={pt.x} cy={pt.y} r="7" fill={PALETTE.coral} />
                    </svg>
                  </div>
                </MatteSurfaceCard>
              </div>

              <div style={{ transform: `translate3d(0, ${interpolate(s3In, [0, 1], [32, 0])}px, 0)`, opacity: s3In }}>
                <MatteSurfaceCard height={isVertical ? 220 : 156} borderRadius={18} padding={24} style={{ overflow: "visible" }}>
                  <div style={{ display: "flex", flexDirection: isVertical ? "column" : "row", alignItems: isVertical ? "flex-start" : "center", height: "100%", gap: 18 }}>
                    <div style={{ width: isVertical ? "100%" : 280, flexShrink: 0, display: "flex", justifyContent: isVertical ? "space-between" : "flex-start", flexDirection: isVertical ? "row" : "column", alignItems: isVertical ? "baseline" : "flex-start" }}>
                      <div style={{ fontFamily: FONT_DISPLAY, fontSize: isVertical ? 28 : 26, fontWeight: 600, color: PALETTE.ink }}>Word Alignment</div>
                      <div style={{ fontFamily: FONT_MONO, fontSize: isVertical ? 16 : 13, color: PALETTE.muted }}>Latin · Devanagari</div>
                    </div>
                    <div style={{ flex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: isVertical ? 14 : 16, overflow: "visible" }}>
                      {words.map((w, idx) => {
                        const isActive = idx === activePillIdx;
                        return (
                          <span
                            key={w}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              padding: isVertical ? "14px 26px" : "12px 24px",
                              lineHeight: 1.5,
                              borderRadius: 12,
                              fontFamily: FONT_DISPLAY,
                              fontSize: isVertical ? 32 : 29,
                              fontWeight: 600,
                              backgroundColor: isActive ? PALETTE.coral : PALETTE.raised,
                              color: isActive ? "#0B0B0F" : PALETTE.ink,
                              boxShadow: isActive ? "0 12px 28px rgba(255, 107, 74, 0.35)" : `inset 0 0 0 1px ${PALETTE.hairlineStrong}`,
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
            </div>
          </div>
        )}

        {/* Inline Branches Capsule Zoom bridging cleanly into Act 3 */}
        {frame >= 300 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              clipPath: `inset(${clipTB}px ${clipLR}px ${clipTB}px ${clipLR}px round ${clipRadius}px)`,
              opacity: capsuleIn,
              transform: `scale(${interpolate(capsuleZoom, [0, 1], [0.96, 1.02])})`,
              boxShadow: `inset 0 0 0 1.5px ${PALETTE.hairlineStrong}`,
              zIndex: 35,
            }}
          >
            <OffthreadVideo src={staticFile("assets/clips/clip-branches.mp4")} muted startFrom={84} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}
      </div>
    </VerticalWipe>
  );
};
