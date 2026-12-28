import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  Camera25D,
  DynamicThemeBackdrop,
  GlowingCursor,
  ParticleSparkleBurst,
  VerseLogoMark,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene6_outro');
const F_CLICK = Math.max(80, sfxCues.s6_star_click.frame - SC.start_frame);

export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterP = spring({ frame, fps, config: SPRINGS.snappy });
  const logoScale = interpolate(enterP, [0, 1], [0.85, 1.0]);
  const enterBlur = interpolate(frame, [0, 10], [10, 0], CLAMP);

  const sweepX = interpolate(frame, [16, 92], [-240, 1180], { ...CLAMP, easing: EASING.easeInOut });

  const clicked = frame >= F_CLICK;
  const clickP = spring({ frame: Math.max(0, frame - F_CLICK), fps, config: SPRINGS.punch });
  const btnScale =
    frame >= F_CLICK && frame < F_CLICK + 8
      ? interpolate(frame - F_CLICK, [0, 3, 8], [1, 0.9, 1.06], CLAMP)
      : clicked
        ? interpolate(clickP, [0, 1], [1.06, 1.02])
        : 1.0;

  const cursorKeys: CursorKey[] = [
    { frame: Math.max(12, F_CLICK - 62), x: 1460, y: 920 },
    { frame: F_CLICK - 4, x: 960, y: 742 },
    { frame: F_CLICK, x: 960, y: 742, click: true },
    { frame: SC.duration_frames - 1, x: 974, y: 748 },
  ];

  return (
    <DynamicThemeBackdrop theme={THEMES.obsidianLime} boostB={clicked ? 0.14 : 0.04} boostA={0.02}>
      <Camera25D scale={logoScale} drift={0.025} driftFrames={SC.duration_frames} blurPx={enterBlur}>
        <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          {/* Dedicated Electric Lime halo behind logo */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div
              style={{
                position: 'absolute',
                width: 440,
                height: 440,
                background: 'radial-gradient(circle closest-side, rgba(198,255,0,0.28) 0%, rgba(56,189,248,0.10) 44%, transparent 96%)',
                pointerEvents: 'none',
              }}
            />
            <VerseLogoMark
              size={158}
              waveBoost={clicked ? 0.8 : 0.25}
              style={{ position: 'relative', zIndex: 2, filter: 'drop-shadow(0 28px 64px rgba(0,0,0,0.85))' }}
            />
          </div>

          <div style={{ position: 'relative', overflow: 'hidden', marginTop: 26, padding: '4px 16px' }}>
            <div
              style={{
                fontFamily: FONTS.display,
                fontSize: 140,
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
                background: 'linear-gradient(90deg, transparent, rgba(198,255,0,0.34), rgba(250,250,252,0.52), transparent)',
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

          {/* Tactile "Star on GitHub" -> "★ Starred on GitHub" */}
          <div
            style={{
              marginTop: 54,
              padding: '22px 48px',
              borderRadius: 999,
              backgroundColor: clicked ? COLORS.lime : '#18181F',
              border: `2px solid ${clicked ? COLORS.lime : 'rgba(250,250,252,0.22)'}`,
              boxShadow: clicked
                ? `0 0 72px ${COLORS.limeGlow}, 0 22px 54px rgba(0,0,0,0.75)`
                : '0 22px 54px rgba(0,0,0,0.72)',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              transform: `scale(${btnScale})`,
            }}
          >
            <svg width={30} height={30} viewBox="0 0 24 24" fill={clicked ? COLORS.inkDark : COLORS.lime}>
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.27 5.82 22 7 14.14l-5-4.87 6.91-1.01L12 2z" />
            </svg>
            <span
              style={{
                fontFamily: FONTS.display,
                fontSize: 34,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: clicked ? COLORS.inkDark : COLORS.white,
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

      <ParticleSparkleBurst x={960} y={742} startFrame={F_CLICK} durationFrames={46} />
      <GlowingCursor keys={cursorKeys} accent={COLORS.lime} trail />
    </DynamicThemeBackdrop>
  );
};
