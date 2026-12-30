import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, FONTS, REPO_URL, SFX_CUES, SPRINGS, getScene } from '../../contracts/design-tokens';
import { SmoothPointer, VerseLogoMark } from '../../contracts/motion-primitives';

/* Scene 6 — Monochrome Outro w/ Feathered Text-Clipped Specular Sheen */
export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s6 = getScene('scene6_outro');

  const fEnter = Math.max(60, SFX_CUES.s6_cursor_enter.frame - s6.start_frame);
  const fClick = Math.max(fEnter + 40, SFX_CUES.s6_star_click.frame - s6.start_frame);

  const pointerKeys = [
    { frame: fEnter, x: 1680, y: 1190 },
    { frame: fClick - 4, x: 1094, y: 760 },
    { frame: fClick, x: 1094, y: 760, click: true },
    { frame: s6.duration_frames, x: 1118, y: 772 },
  ];

  const logoIn = spring({ frame, fps, config: SPRINGS.elastic });
  const wordIn = spring({ frame: Math.max(0, frame - 8), fps, config: SPRINGS.snappy });
  const urlIn = spring({ frame: Math.max(0, frame - 18), fps, config: SPRINGS.snappy });
  const btnIn = spring({ frame: Math.max(0, frame - 26), fps, config: SPRINGS.snappy });

  const clicked = frame >= fClick;
  const clickPop = clicked ? spring({ frame: frame - fClick, fps, config: SPRINGS.punch }) : 0;
  const btnScale = clicked
    ? interpolate(clickPop, [0, 0.45, 1], [0.94, 1.08, 1.0])
    : interpolate(btnIn, [0, 1], [0.88, 1.0]);

  // Feathered specular sheen clipped STRICTLY to the VERSE letterforms (zero rectangular box behind R!)
  const sweepPct = interpolate(frame, [40, 145], [-35, 135], CLAMP);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bg,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: 980,
          height: 540,
          borderRadius: '50%',
          background: 'radial-gradient(ellipse at center, rgba(250,250,252,0.08) 0%, transparent 68%)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
          position: 'relative',
          zIndex: 4,
        }}
      >
        <div
          style={{
            transform: `scale(${interpolate(logoIn, [0, 1], [0.76, 1.0])})`,
            opacity: interpolate(logoIn, [0, 0.35], [0, 1], CLAMP),
          }}
        >
          <VerseLogoMark size={136} />
        </div>

        <div style={{ overflow: 'hidden', padding: '0 24px', marginTop: 4 }}>
          <div
            style={{
              fontFamily: FONTS.display,
              fontSize: 128,
              fontWeight: 900,
              letterSpacing: '-0.05em',
              lineHeight: 0.94,
              backgroundImage: `linear-gradient(108deg, #D4D4D8 0%, #E4E4E7 ${Math.max(0, sweepPct - 18)}%, #FFFFFF ${sweepPct}%, #E4E4E7 ${Math.min(100, sweepPct + 18)}%, #D4D4D8 100%)`,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              transform: `translate3d(0, ${interpolate(wordIn, [0, 1], [72, 0])}px, 0)`,
            }}
          >
            VERSE
          </div>
        </div>

        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 22,
            letterSpacing: '0.02em',
            color: COLORS.muted,
            marginTop: 6,
            opacity: interpolate(urlIn, [0, 0.5], [0, 1], CLAMP),
            transform: `translate3d(0, ${interpolate(urlIn, [0, 1], [18, 0])}px, 0)`,
          }}
        >
          {REPO_URL}
        </div>

        <div
          style={{
            marginTop: 58,
            padding: '22px 46px',
            borderRadius: 999,
            backgroundColor: clicked ? COLORS.white : 'rgba(250,250,252,0.08)',
            border: clicked ? `2px solid ${COLORS.white}` : '1.5px solid rgba(250,250,252,0.28)',
            boxShadow: clicked
              ? '0 18px 60px rgba(250,250,252,0.26)'
              : '0 12px 38px rgba(0,0,0,0.65)',
            transform: `scale(${btnScale})`,
            opacity: interpolate(btnIn, [0, 0.4], [0, 1], CLAMP),
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <span
            style={{
              fontFamily: FONTS.display,
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: clicked ? COLORS.bg : COLORS.white,
            }}
          >
            {clicked ? '★ Starred on GitHub' : 'Star on GitHub'}
          </span>
        </div>
      </div>

      <SmoothPointer keys={pointerKeys} visibleFromFrame={fEnter} />
    </AbsoluteFill>
  );
};
