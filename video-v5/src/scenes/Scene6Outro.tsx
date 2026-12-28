import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  AmbientObsidian,
  Camera25D,
  GlowingCursor,
  VerseLogoMark,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene6_outro');
const F_CLICK = Math.max(80, sfxCues.s6_star_click.frame - SC.start_frame);

export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRINGS.snappy });
  const logoScale = interpolate(enterP, [0, 1], [0.78, 1.0]);
  const enterBlur = interpolate(frame, [0, 10], [10, 0], CLAMP);

  // Subtle diagonal light sweep across VERSE wordmark
  const sweepX = interpolate(frame, [18, 96], [-240, 1180], { ...CLAMP, easing: EASING.smooth });

  // Tactile "Star on GitHub" button click state
  const clicked = frame >= F_CLICK;
  const clickP = spring({ frame: Math.max(0, frame - F_CLICK), fps, config: SPRINGS.punch });
  const btnScale =
    frame >= F_CLICK && frame < F_CLICK + 8
      ? interpolate(frame - F_CLICK, [0, 3, 8], [1, 0.9, 1.05], CLAMP)
      : clicked
        ? interpolate(clickP, [0, 1], [1.05, 1.02])
        : 1.0;

  const cursorKeys: CursorKey[] = [
    { frame: Math.max(12, F_CLICK - 62), x: 1460, y: 920 },
    { frame: F_CLICK - 4, x: 960, y: 742 },
    { frame: F_CLICK, x: 960, y: 742, click: true },
    { frame: SC.duration_frames - 1, x: 974, y: 748 },
  ];

  return (
    <AmbientObsidian voltAlpha={clicked ? 0.16 : 0.08} iceAlpha={0.12}>
      <Camera25D scale={logoScale} blurPx={enterBlur}>
        <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <VerseLogoMark size={156} waveBoost={clicked ? 0.7 : 0.2} style={{ filter: 'drop-shadow(0 28px 64px rgba(0,0,0,0.85))' }} />

          {/* Wordmark + diagonal specular light sweep */}
          <div style={{ position: 'relative', overflow: 'hidden', marginTop: 28, padding: '4px 16px' }}>
            <div
              style={{
                fontFamily: FONTS.display,
                fontSize: 138,
                fontWeight: 900,
                letterSpacing: '-0.05em',
                lineHeight: 0.92,
                color: COLORS.white,
              }}
            >
              VERSE
            </div>
            <div
              style={{
                position: 'absolute',
                top: -20,
                bottom: -20,
                left: sweepX,
                width: 140,
                transform: 'rotate(20deg)',
                background: 'linear-gradient(90deg, transparent, rgba(198,255,0,0.28), rgba(250,250,252,0.45), transparent)',
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />
          </div>

          <div
            style={{
              marginTop: 14,
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 32,
              color: COLORS.muted,
            }}
          >
            Free · Open Source · Linux &amp; Windows
          </div>

          {/* Tactile "Star on GitHub" Pill CTA */}
          <div
            style={{
              marginTop: 54,
              padding: '22px 48px',
              borderRadius: 999,
              backgroundColor: clicked ? COLORS.volt : '#18181F',
              border: `2px solid ${clicked ? COLORS.volt : 'rgba(250,250,252,0.22)'}`,
              boxShadow: clicked
                ? `0 0 64px ${COLORS.voltGlow}, 0 22px 54px rgba(0,0,0,0.75)`
                : '0 22px 54px rgba(0,0,0,0.72)',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              transform: `scale(${btnScale})`,
            }}
          >
            <svg width={28} height={28} viewBox="0 0 24 24" fill={clicked ? COLORS.inkOnVolt : COLORS.volt}>
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.27 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
            </svg>
            <span
              style={{
                fontFamily: FONTS.display,
                fontSize: 34,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: clicked ? COLORS.inkOnVolt : COLORS.white,
              }}
            >
              {clicked ? 'Starred on GitHub' : 'Star on GitHub'}
            </span>
          </div>

          <div
            style={{
              marginTop: 22,
              fontFamily: FONTS.mono,
              fontSize: 18,
              color: COLORS.muted,
              letterSpacing: '0.06em',
            }}
          >
            github.com/entusedglue3125/AuraStage
          </div>
        </AbsoluteFill>
      </Camera25D>

      <GlowingCursor keys={cursorKeys} accent={COLORS.volt} trail />
    </AmbientObsidian>
  );
};
