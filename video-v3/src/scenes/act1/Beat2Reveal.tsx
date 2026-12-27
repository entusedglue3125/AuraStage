import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, EASING, FONTS, SAFE_MARGIN, SHADOWS, SPRINGS, STUDIO_OKLCH, syntheticBeatPulse } from '../../../contracts/design-tokens';
import {
  AmbientBackdrop,
  BeatGlowRim2D,
  Extruded3DText,
  ImageStretchTransition,
  IndustrialCrosshairs,
  ScanLineSweep,
  SnappyTextStretch,
  SplitRevealMask,
  VerseLogoSVG,
  oklabLinearGradient,
  oklabRadialGradient,
  withAlpha,
} from '../../../contracts/motion-primitives';
import voTimings from '../../../contracts/vo-timings.json';

interface TimingWord {
  word: string;
  frame: number;
}

interface TimingBeat {
  id: string;
  start_frame: number;
  end_frame: number;
  words: TimingWord[];
}

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const BEAT = (voTimings.beats.find((b) => b.id === 'beat2_reveal') ?? voTimings.beats[1]) as TimingBeat;
const BEAT_DURATION = Math.max(1, BEAT.end_frame - BEAT.start_frame);

function findWordFrame(
  beat: TimingBeat,
  matchSubstr: string | string[],
  fallbackFraction: number
): number {
  const candidates = (Array.isArray(matchSubstr) ? matchSubstr : [matchSubstr]).map((s) =>
    s.toLowerCase()
  );
  const found = beat.words.find((w) => {
    const clean = w.word.toLowerCase().replace(/[^a-z0-9]/g, '');
    return candidates.some((c) => clean.includes(c) || w.word.toLowerCase().includes(c));
  });
  if (found) {
    return Math.max(0, found.frame - beat.start_frame);
  }
  return Math.round(BEAT_DURATION * fallbackFraction);
}

const STAGE_WORDS = ['Floating', 'through', 'the', 'velvet', 'night'];
const BAR_BASE_HEIGHTS = [24, 52, 40, 82, 58, 28];

export const Beat2Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const linuxFrame = findWordFrame(BEAT, ['linux', 'natively'], 0.72);
  const stageFrame = findWordFrame(BEAT, ['motion', 'music'], 0.32);
  const islandFrame = findWordFrame(BEAT, ['desktop'], 0.49);
  const standbyFrame = findWordFrame(BEAT, ['built', 'linux'], 0.68);
  const desktopFrame = findWordFrame(BEAT, ['windows'], 0.82);

  const bass = syntheticBeatPulse(frame);

  // ── Phase 0: Verse logo lockup ──
  const logoSpring = spring({
    frame,
    fps,
    config: SPRINGS.isleNotch,
  });
  const logoScale = interpolate(logoSpring, [0, 1], [0.76, 1.0]) * interpolate(frame, [0, Math.max(1, stageFrame)], [1.0, 1.045], CLAMP);
  const logoOpacity = interpolate(frame, [0, 12], [0, 1], CLAMP);
  const platformOpacity = interpolate(frame - linuxFrame, [0, 14], [0, 1], {
    ...CLAMP,
    easing: EASING.expoOut,
  });

  // ── Phase 1: Live Audio-Reactive Lyric Stage ──
  const stageLocal = Math.max(0, frame - stageFrame);
  const stageSpan = Math.max(1, islandFrame - stageFrame);
  const stagePush = interpolate(stageLocal, [0, stageSpan], [1.0, 1.055], CLAMP);
  const activeStageWord = Math.min(
    STAGE_WORDS.length - 1,
    Math.floor(interpolate(stageLocal, [2, Math.max(3, stageSpan - 6)], [0, STAGE_WORDS.length], CLAMP))
  );

  // ── Phase 2: Live Dynamic Island HUD ──
  const islandLocal = Math.max(0, frame - islandFrame);
  const islandSpan = Math.max(1, standbyFrame - islandFrame);
  const islandPush = interpolate(islandLocal, [0, islandSpan], [1.0, 1.045], CLAMP);
  const islandProgress = interpolate(islandLocal, [0, islandSpan], [0.28, 0.72], CLAMP);
  const neonRot = islandLocal * 1.15;

  // ── Phase 3: Fullscreen StandBy Deck ──
  const standbyLocal = Math.max(0, frame - standbyFrame);
  const standbySpan = Math.max(1, BEAT_DURATION - standbyFrame);
  const standbyPush = interpolate(standbyLocal, [0, standbySpan], [1.0, 1.045], CLAMP);
  const sleeveSlide = interpolate(standbyLocal, [0, 34], [0, 1], {
    ...CLAMP,
    easing: EASING.expoOut,
  });
  const vinylAngle = standbyLocal * 1.05;
  const desktopReveal = interpolate(frame - desktopFrame, [0, 18], [0, 1], {
    ...CLAMP,
    easing: EASING.expoOut,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.void, overflow: 'hidden' }}>
      {/* ── PHASE 0: Logo Reveal (0 -> "lyric stage") ── */}
      {frame < stageFrame + 16 && (
        <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.void }}>
          <AmbientBackdrop
            primaryColor={COLORS.accent.violet}
            secondaryColor={COLORS.accent.ember}
            tertiaryColor={COLORS.accent.cyan}
            glowOpacity={0.28 + bass * 0.1}
            baseColor={COLORS.obsidian.void}
          />

          <IndustrialCrosshairs insetX={68} insetY={56} activePulse={bass * 0.65} />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 30,
              opacity: logoOpacity,
              transform: `scale(${logoScale})`,
            }}
          >
            {/* Soft radial blur glow behind logo */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div
                style={{
                  position: 'absolute',
                  width: 420,
                  height: 420,
                  borderRadius: '50%',
                  background: oklabRadialGradient('circle', [
                    [{ ...STUDIO_OKLCH.focalAccent, alpha: 0.30 }, '0%'],
                    [{ ...STUDIO_OKLCH.ambientWash, alpha: 0.28 }, '45%'],
                    ['transparent', '72%'],
                  ]),
                  filter: 'blur(42px)',
                  transform: `scale(${0.96 + bass * 0.12})`,
                }}
              />
              <VerseLogoSVG
                size={236}
                soundwaveProgress={(frame * 0.018) % 1}
                style={{
                  position: 'relative',
                  filter: 'drop-shadow(0 28px 60px oklab(0.1100 -0.0021 -0.0056 / 0.750))',
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <Extruded3DText
                text="VERSE"
                startFrame={4}
                fontFamily={FONTS.display}
                fontSize={132}
                fontWeight={900}
                faceColor={COLORS.text.primary}
                slices={8}
                depthStepPx={3.0}
                initialRotateX={20}
                initialRotateY={-24}
                settleRotateX={6}
                settleRotateY={-8}
                lineHeight={0.95}
              />
              <div
                style={{
                  fontFamily: FONTS.serif,
                  fontStyle: 'italic',
                  fontSize: 46,
                  fontWeight: 600,
                  color: COLORS.accent.ember,
                  opacity: interpolate(frame, [14, 28], [0, 1], CLAMP),
                  transform: `translate3d(0, ${interpolate(frame, [14, 28], [16, 0], { ...CLAMP, easing: EASING.expoOut })}px, 0)`,
                }}
              >
                Desktop Lyric Stage
              </div>
            </div>

            <div
              style={{
                marginTop: 8,
                fontFamily: FONTS.mono,
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: '0.12em',
                color: COLORS.text.secondary,
                opacity: platformOpacity,
                transform: `translate3d(0, ${interpolate(platformOpacity, [0, 1], [12, 0])}px, 0)`,
                textTransform: 'uppercase',
              }}
            >
              Linux &amp; Windows · v1.2.3
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ── PHASE 1: LIVE Audio-Reactive Lyric Stage (on "lyric stage") ── */}
      {frame >= stageFrame && frame < islandFrame + 16 && (
        <SplitRevealMask
          startFrame={stageFrame}
          durationFrames={16}
          direction="horizontal"
          style={{ position: 'absolute', inset: 0, zIndex: 20 }}
        >
          <AbsoluteFill
            style={{
              backgroundColor: COLORS.obsidian.void,
              transform: `scale(${stagePush})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Blurred ambient album artwork aura */}
            <Img
              src={staticFile('fresh/starlight-odyssey-cover.png')}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 1400,
                height: 1400,
                transform: 'translate(-50%, -50%) scale(1.1)',
                objectFit: 'cover',
                opacity: 0.16 + bass * 0.08,
                filter: 'blur(90px)',
              }}
            />

            <AmbientBackdrop
              primaryColor={COLORS.accent.ember}
              secondaryColor={COLORS.accent.violet}
              tertiaryColor={COLORS.accent.cyan}
              glowOpacity={0.26 + bass * 0.14}
              baseColor="oklab(0.1170 -0.0021 -0.0056 / 0.720)"
            />

            <BeatGlowRim2D
              primaryColor={COLORS.accent.ember}
              secondaryColor={COLORS.accent.cyan}
              bass={bass}
              thickness={62}
              intensity={1.15}
            />

            {/* Minimal top corner index */}
            <div
              style={{
                position: 'absolute',
                top: SAFE_MARGIN.y,
                left: SAFE_MARGIN.x,
                display: 'flex',
                alignItems: 'baseline',
                gap: 18,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 20,
                  fontWeight: 600,
                  color: COLORS.accent.ember,
                  letterSpacing: '0.12em',
                }}
              >
                01 · LYRIC STAGE
              </span>
              <span
                style={{
                  fontFamily: FONTS.serif,
                  fontStyle: 'italic',
                  fontSize: 28,
                  color: COLORS.text.secondary,
                }}
              >
                audio-reactive
              </span>
            </div>

            {/* Huge live animated lyric line */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 64,
                padding: `0 ${SAFE_MARGIN.x}px`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 28,
                }}
              >
                {STAGE_WORDS.map((word, idx) => {
                  const isActive = idx === activeStageWord;
                  const isPast = idx < activeStageWord;
                  return (
                    <span
                      key={word}
                      style={{
                        fontFamily: FONTS.display,
                        fontSize: 108,
                        fontWeight: 900,
                        letterSpacing: '-0.035em',
                        lineHeight: 1.05,
                        color: isActive
                          ? COLORS.accent.ember
                          : isPast
                            ? COLORS.text.primary
                            : 'oklch(0.440 0.010 250)',
                        textShadow: isActive
                          ? `0 0 60px ${COLORS.accent.emberGlow}, 0 0 18px oklab(0.7880 -0.0382 -0.1050 / 0.450)`
                          : 'none',
                        transform: isActive
                          ? `translate3d(0, ${-6 - bass * 6}px, 0) scale(${1.07 + bass * 0.05})`
                          : 'scale(1)',
                      }}
                    >
                      {word}
                    </span>
                  );
                })}
              </div>

              {/* Live 6-bar equalizer responding to synthetic beat pulse */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 18,
                  height: 112,
                }}
              >
                {BAR_BASE_HEIGHTS.map((baseH, idx) => {
                  const wave = 0.55 + 0.45 * Math.abs(Math.sin(frame * 0.22 + idx * 0.95));
                  const barH = Math.max(18, baseH * (0.58 + bass * 0.65) * wave + 14);
                  const barOklch =
                    idx === 2 || idx === 3
                      ? STUDIO_OKLCH.focalAccent
                      : idx === 1 || idx === 4
                        ? STUDIO_OKLCH.deepIndigo
                        : STUDIO_OKLCH.coolSteel;
                  return (
                    <div
                      key={idx}
                      style={{
                        width: 14,
                        height: barH,
                        borderRadius: 9999,
                        backgroundColor: idx === 2 || idx === 3 ? COLORS.accent.ember : idx === 1 || idx === 4 ? COLORS.accent.pink : COLORS.accent.cyan,
                        boxShadow: `0 0 24px ${withAlpha(barOklch, 0.38)}`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </AbsoluteFill>
        </SplitRevealMask>
      )}

      {/* ── PHASE 2: LIVE Dynamic Island HUD (on "Dynamic Island") ── */}
      {frame >= islandFrame && frame < standbyFrame + 16 && (
        <SplitRevealMask
          startFrame={islandFrame}
          durationFrames={16}
          direction="left"
          style={{ position: 'absolute', inset: 0, zIndex: 30 }}
        >
          <AbsoluteFill
            style={{
              backgroundColor: COLORS.obsidian.base,
              transform: `scale(${islandPush})`,
              transformOrigin: 'center top',
            }}
          >
            <AmbientBackdrop
              primaryColor={COLORS.accent.cyan}
              secondaryColor={COLORS.accent.violet}
              tertiaryColor={COLORS.accent.pink}
              glowOpacity={0.28 + bass * 0.1}
              baseColor={COLORS.obsidian.void}
            />

            {/* Top edge monitor bezel hairline */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 6,
                background: 'linear-gradient(90deg in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.080), oklab(1.0000 -0.0000 -0.0000 / 0.280), oklab(1.0000 -0.0000 -0.0000 / 0.080))',
              }}
            />

            {/* Ultra-subtle tucked dark desktop horizon hint (keeps zoomed Notch spotless) */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: 140,
                background:
                  'linear-gradient(180deg in oklab, oklab(0.1287 -0.0021 -0.0056 / 0.000) 0%, oklab(0.1287 -0.0021 -0.0056 / 0.720) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Zoomed HERO Dynamic Notch hugging top bezel */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 1120,
                height: 158,
                backgroundColor: 'oklch(0.124 0.006 250.0)',
                borderBottomLeftRadius: 56,
                borderBottomRightRadius: 56,
                boxShadow:
                  '0 34px 96px oklab(0.1100 -0.0021 -0.0056 / 0.900), inset 0 -2px 0 oklab(1.0000 -0.0000 -0.0000 / 0.200), 0 0 80px oklab(0.8700 -0.0311 -0.0620 / 0.200)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 54px',
                overflow: 'visible',
              }}
            >
              {/* Left & right concave shoulder ears */}
              <svg
                width={42}
                height={42}
                viewBox="0 0 42 42"
                style={{ position: 'absolute', left: -40, top: 0 }}
              >
                <path d="M42 0 L42 42 A42 42 0 0 0 0 0 Z" fill="oklch(0.124 0.006 250.0)" />
              </svg>
              <svg
                width={42}
                height={42}
                viewBox="0 0 42 42"
                style={{ position: 'absolute', right: -40, top: 0 }}
              >
                <path d="M0 0 L0 42 A42 42 0 0 1 42 0 Z" fill="oklch(0.124 0.006 250.0)" />
              </svg>

              {/* Left cluster: rotating album art + title */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
                <Img
                  src={staticFile('fresh/neon-pulse-cover.png')}
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: 9999,
                    objectFit: 'cover',
                    transform: `rotate(${neonRot}deg)`,
                    boxShadow: '0 0 0 2px oklab(1.0000 -0.0000 -0.0000 / 0.220), 0 10px 28px oklab(0.1100 -0.0021 -0.0056 / 0.650)',
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span
                    style={{
                      fontFamily: FONTS.display,
                      fontSize: 40,
                      fontWeight: 800,
                      color: COLORS.text.primary,
                      letterSpacing: '-0.025em',
                    }}
                  >
                    Neon Pulse
                  </span>
                  <span
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize: 22,
                      color: COLORS.text.secondary,
                    }}
                  >
                    Chroma Drift · Now Playing
                  </span>
                </div>
              </div>

              {/* Right cluster: clock + animated EQ bars */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 38 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, height: 64 }}>
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const h = 16 + (0.3 + 0.7 * Math.abs(Math.sin(frame * 0.28 + idx * 1.1))) * (32 + bass * 20);
                    return (
                      <div
                        key={idx}
                        style={{
                          width: 9,
                          height: h,
                          borderRadius: 99,
                          backgroundColor: idx % 2 === 0 ? COLORS.accent.cyan : COLORS.accent.pink,
                          boxShadow: `0 0 16px ${withAlpha(idx % 2 === 0 ? STUDIO_OKLCH.coolSteel : STUDIO_OKLCH.deepIndigo, 0.42)}`,
                        }}
                      />
                    );
                  })}
                </div>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 36,
                    fontWeight: 700,
                    color: COLORS.text.primary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  22:41
                </span>
              </div>

              {/* Live progress scrubber hugging the bottom rim */}
              <div
                style={{
                  position: 'absolute',
                  left: 56,
                  right: 56,
                  bottom: 14,
                  height: 6,
                  borderRadius: 99,
                  backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${islandProgress * 100}%`,
                    height: '100%',
                    borderRadius: 99,
                    background: oklabLinearGradient('90deg', [
                      [STUDIO_OKLCH.coolSteel, '0%'],
                      [STUDIO_OKLCH.focalAccent, '100%'],
                    ]),
                    boxShadow: `0 0 18px ${withAlpha(STUDIO_OKLCH.focalAccent, 0.48)}`,
                  }}
                />
              </div>
            </div>

            {/* Clean centered label directly beneath the hero notch */}
            <div
              style={{
                position: 'absolute',
                top: 430,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 18,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 22,
                  fontWeight: 600,
                  color: COLORS.accent.cyan,
                  letterSpacing: '0.14em',
                }}
              >
                02 · TOP BEZEL
              </span>
              <SnappyTextStretch
                text="Dynamic Island HUD"
                startFrame={islandFrame + 4}
                durationFrames={20}
                staggerFrames={4}
                fontFamily={FONTS.display}
                fontSize={92}
                fontWeight={900}
                color={COLORS.text.primary}
              />
              <span
                style={{
                  fontFamily: FONTS.serif,
                  fontStyle: 'italic',
                  fontSize: 38,
                  color: COLORS.text.secondary,
                }}
              >
                Spring physics, always on top
              </span>
            </div>

            <ScanLineSweep
              startFrame={islandFrame + 4}
              durationFrames={34}
              color={COLORS.accent.cyan}
              opacity={0.22}
            />
          </AbsoluteFill>
        </SplitRevealMask>
      )}

      {/* ── PHASE 3: LIVE Fullscreen StandBy Deck (on "StandBy deck") ── */}
      {frame >= standbyFrame && (
        <ImageStretchTransition
          startFrame={standbyFrame}
          durationFrames={18}
          direction="right"
          innerScaleFrom={1.12}
          borderRadius={0}
          style={{ position: 'absolute', inset: 0, zIndex: 40 }}
        >
          <AbsoluteFill
            style={{
              backgroundColor: COLORS.obsidian.void,
              transform: `scale(${standbyPush})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Ambient aura tinted to starlight-odyssey-cover */}
            <Img
              src={staticFile('fresh/starlight-odyssey-cover.png')}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 1500,
                height: 1500,
                transform: 'translate(-50%, -50%) scale(1.15)',
                objectFit: 'cover',
                opacity: 0.24 + bass * 0.08,
                filter: 'blur(96px)',
              }}
            />

            <BeatGlowRim2D
              primaryColor={COLORS.accent.violet}
              secondaryColor={COLORS.accent.ember}
              bass={bass}
              thickness={48}
              intensity={0.78}
            />

            {/* Single unified StandBy top-left clock */}
            <div
              style={{
                position: 'absolute',
                top: SAFE_MARGIN.y + 8,
                left: SAFE_MARGIN.x,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 20,
                  fontWeight: 600,
                  letterSpacing: '0.14em',
                  color: COLORS.text.secondary,
                }}
              >
                03 · STANDBY DECK · SAT, DEC 26
              </span>
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 126,
                  fontWeight: 800,
                  lineHeight: 0.94,
                  color: COLORS.text.pure,
                  letterSpacing: '-0.04em',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                22:41
              </span>
            </div>

            {/* Subtle desktop-overlay confirmation at bottom-left on "desktop" */}
            <div
              style={{
                position: 'absolute',
                bottom: SAFE_MARGIN.y + 20,
                left: SAFE_MARGIN.x,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                opacity: 0.55 + desktopReveal * 0.45,
                transform: `translate3d(0, ${interpolate(desktopReveal, [0, 1], [10, 0])}px, 0)`,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 52,
                  fontWeight: 800,
                  color: COLORS.text.primary,
                  letterSpacing: '-0.03em',
                }}
              >
                Starlight Odyssey
              </span>
              <span
                style={{
                  fontFamily: FONTS.serif,
                  fontStyle: 'italic',
                  fontSize: 32,
                  color: COLORS.accent.ember,
                }}
              >
                Aura Ensemble · Right over your desktop
              </span>
            </div>

            {/* Hero Vinyl Sleeve + peeking rotating grooved vinyl disc */}
            <div
              style={{
                position: 'absolute',
                right: SAFE_MARGIN.x + 120,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 660,
                height: 460,
              }}
            >
              {/* Rotating vinyl LP peeking out to the right */}
              <div
                style={{
                  position: 'absolute',
                  left: 110 + sleeveSlide * 200,
                  top: 10,
                  width: 440,
                  height: 440,
                  borderRadius: '50%',
                  background:
                    'repeating-radial-gradient(circle at center in oklab, oklch(0.160 0.010 250.0) 0px, oklch(0.160 0.010 250.0) 5px, oklch(0.216 0.010 250.0) 6px, oklch(0.174 0.010 250.0) 9px)',
                  boxShadow:
                    '0 28px 80px oklab(0.1100 -0.0021 -0.0056 / 0.850), inset 0 0 0 2px oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                  transform: `rotate(${vinylAngle}deg)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {/* Specular groove highlight */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    background:
                      'conic-gradient(from 0deg in oklab, transparent 0deg, oklab(1.0000 -0.0000 -0.0000 / 0.160) 28deg, transparent 74deg, transparent 180deg, oklab(1.0000 -0.0000 -0.0000 / 0.120) 210deg, transparent 255deg)',
                  }}
                />
                {/* Center album label */}
                <Img
                  src={staticFile('fresh/starlight-odyssey-cover.png')}
                  style={{
                    width: 170,
                    height: 170,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    boxShadow: '0 0 0 3px oklab(0.1100 -0.0021 -0.0056 / 0.700)',
                  }}
                />
                {/* Spindle hole */}
                <div
                  style={{
                    position: 'absolute',
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    backgroundColor: 'oklch(0.116 0.006 250.0)',
                    boxShadow: '0 0 0 2px oklab(1.0000 -0.0000 -0.0000 / 0.300)',
                  }}
                />
              </div>

              {/* Cardboard album sleeve cover */}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: 460,
                  height: 460,
                  borderRadius: 24,
                  overflow: 'hidden',
                  boxShadow: SHADOWS.cardActive,
                }}
              >
                <Img
                  src={staticFile('fresh/starlight-odyssey-cover.png')}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {/* Subtle left spine crease sheen */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 16,
                    width: 4,
                    background:
                      'linear-gradient(180deg in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.220), oklab(1.0000 -0.0000 -0.0000 / 0.060), oklab(1.0000 -0.0000 -0.0000 / 0.180))',
                  }}
                />
              </div>
            </div>
          </AbsoluteFill>
        </ImageStretchTransition>
      )}
    </AbsoluteFill>
  );
};
