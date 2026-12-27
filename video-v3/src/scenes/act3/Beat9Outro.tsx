import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  COLORS,
  FONTS,
  RADIUS,
  SAFE_MARGIN,
  SHADOWS,
  SPRINGS,
  STUDIO_OKLCH,
} from '@contracts/design-tokens';
import {
  AmbientBackdrop,
  CircularOrbitText,
  IndustrialCrosshairs,
  ScanLineSweep,
  SnappyTextStretch,
  SurfaceLightnessSheen,
  VerseLogoSVG,
  oklabRadialGradient,
  withAlpha,
} from '@contracts/motion-primitives';
import voTimings from '@contracts/vo-timings.json';

type TimingWord = { word: string; frame: number };
type TimingBeat = {
  id: string;
  start_frame: number;
  end_frame: number;
  words: TimingWord[];
};

const beat = (voTimings.beats as TimingBeat[]).find((b) => b.id === 'beat9_outro')!;
const BEAT_DUR = Math.max(1, beat.end_frame - beat.start_frame);
const clampOpts = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function findWordFrame(
  targetBeat: TimingBeat,
  matchSubstr: string,
  fallbackFraction: number
): number {
  const needle = matchSubstr.toLowerCase();
  const hit = targetBeat.words.find((w) => w.word.toLowerCase().includes(needle));
  if (hit) {
    return Math.max(0, hit.frame - targetBeat.start_frame);
  }
  return Math.round(BEAT_DUR * fallbackFraction);
}

const F_STAR = findWordFrame(beat, 'star', 0.4);
const F_GITHUB = findWordFrame(beat, 'github', 0.49);

export const Beat9Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Soft breathing aura
  const breath = 0.5 + 0.5 * Math.sin(frame * 0.036);
  const logoSpring = spring({
    frame,
    fps,
    config: SPRINGS.isleNotch,
  });

  const versionOpacity = interpolate(frame, [26, 46], [0, 1], clampOpts);
  const subtitleOpacity = interpolate(frame, [40, 66], [0, 1], clampOpts);
  const subtitleY = interpolate(frame, [40, 68], [16, 0], clampOpts);

  const ctaEnter = spring({
    frame: Math.max(0, frame - Math.max(54, F_STAR - 24)),
    fps,
    config: SPRINGS.heavy,
  });
  const ctaGlow = interpolate(
    frame,
    [F_GITHUB - 14, F_GITHUB + 10, F_GITHUB + 42],
    [0, 1, 0.3],
    clampOpts
  );

  // Subtle living camera drift across final hold
  const stageScale = interpolate(frame, [0, BEAT_DUR], [0.985, 1.022], clampOpts);

  return (
    <AmbientBackdrop
      baseColor={COLORS.obsidian.void}
      primaryColor={COLORS.accent.ember}
      secondaryColor={COLORS.accent.violet}
      tertiaryColor={COLORS.accent.cyan}
      glowOpacity={0.16 + breath * 0.08}
    >
      <IndustrialCrosshairs insetX={68} insetY={56} activePulse={breath * 0.55} />
      <AbsoluteFill
        style={{
          padding: `${SAFE_MARGIN.y}px ${SAFE_MARGIN.x}px`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${stageScale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Logo Mark Framed by Rotating Circular Text Stamp */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 310,
            height: 310,
            transform: `scale(${interpolate(logoSpring, [0, 1], [0.76, 1])})`,
            opacity: interpolate(frame, [0, 14], [0, 1], clampOpts),
          }}
        >
          <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}>
            <CircularOrbitText
              id="outroVerseStamp"
              text="VERSE · OPEN SOURCE · LINUX & WINDOWS · FEEL THE MUSIC · STAR ON GITHUB"
              radius={130}
              fontSize={13}
              letterSpacing="0.21em"
              speedDegPerFrame={-0.18}
              opacity={0.92}
            />
          </div>
          <div
            style={{
              position: 'absolute',
              width: 520,
              height: 520,
              background: oklabRadialGradient('circle closest-side', [
                [{ ...STUDIO_OKLCH.ambientWash, alpha: 0.34 + breath * 0.14 }, '0%'],
                [{ ...STUDIO_OKLCH.acidVolt, alpha: 0.08 + breath * 0.04 }, '34%'],
                [{ ...STUDIO_OKLCH.voidDeep, alpha: 0 }, '96%'],
              ]),
              pointerEvents: 'none',
            }}
          />
          <VerseLogoSVG
            size={164}
            soundwaveProgress={(frame % 150) / 150}
            style={{
              position: 'relative',
              zIndex: 2,
              filter: `drop-shadow(0 24px 48px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.78)})`,
            }}
          />
        </div>

        {/* Brand Wordmark + Version */}
        <div
          style={{
            marginTop: 34,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          <SnappyTextStretch
            text="VERSE"
            startFrame={10}
            mode="inflate"
            fontFamily={FONTS.display}
            fontSize={108}
            fontWeight={900}
            color={COLORS.text.pure}
            lineHeight={1.0}
          />
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: 30,
              fontWeight: 600,
              color: COLORS.accent.ember,
              letterSpacing: '-0.01em',
              opacity: versionOpacity,
            }}
          >
            v1.2.3
          </span>
        </div>

        {/* Minimal Editorial License & Platform Line */}
        <div
          style={{
            marginTop: 18,
            fontFamily: FONTS.serif,
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 38,
            color: COLORS.text.secondary,
            letterSpacing: '0.01em',
            opacity: subtitleOpacity,
            transform: `translate3d(0, ${subtitleY}px, 0)`,
          }}
        >
          MIT · Linux &amp; Windows
        </div>

        {/* Spotless Outlined GitHub CTA Pill with Hairline Stroke & +0.05 L Sheen */}
        <div
          style={{
            marginTop: 52,
            position: 'relative',
            overflow: 'hidden',
            borderRadius: RADIUS.pill,
            padding: '20px 44px',
            border: `1.5px solid ${withAlpha(STUDIO_OKLCH.hairline, 0.95)}`,
            backgroundColor: COLORS.obsidian.elevated,
            boxShadow: `${SHADOWS.card}, 0 0 ${44 + ctaGlow * 32}px -14px ${withAlpha(STUDIO_OKLCH.focalAccent, 0.16 + ctaGlow * 0.28)}`,
            opacity: interpolate(ctaEnter, [0, 0.35, 1], [0, 1, 1], clampOpts),
            transform: `translate3d(0, ${interpolate(ctaEnter, [0, 1], [18, 0])}px, 0)`,
          }}
        >
          <SurfaceLightnessSheen periodFrames={160} deltaL={0.05} borderRadius={RADIUS.pill} intensity={0.85} />
          <span
            style={{
              position: 'relative',
              zIndex: 2,
              fontFamily: FONTS.mono,
              fontSize: 25,
              fontWeight: 500,
              color: COLORS.text.primary,
              letterSpacing: '0.01em',
            }}
          >
            github.com/entusedglue3125/AuraStage
          </span>

          <ScanLineSweep
            startFrame={Math.max(76, F_STAR - 4)}
            durationFrames={46}
            bandWidthPx={140}
            opacity={0.78}
            borderRadius={RADIUS.pill}
          />
          <ScanLineSweep
            startFrame={Math.max(196, BEAT_DUR - 96)}
            durationFrames={50}
            bandWidthPx={160}
            opacity={0.72}
            borderRadius={RADIUS.pill}
          />
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};
