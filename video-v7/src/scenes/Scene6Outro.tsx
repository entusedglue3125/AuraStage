import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, FONTS, REPO_URL, SPRINGS } from '../../contracts/design-tokens';
import { SmoothPointer, VerseLogoMark } from '../../contracts/motion-primitives';

/* Scene 6 — Monochrome Outro & GitHub Star CTA (global f3152–3620, 468f / 7.80s)
 * Cursor strictly OFF-SCREEN until local f159 (global f3311 = s6_cursor_enter),
 * clicks bottom-right rim of pill at local f238 (global f3390 = s6_star_click).
 */
const POINTER_KEYS = [
  { frame: 159, x: 1680, y: 1190 },
  { frame: 234, x: 1094, y: 760 },
  { frame: 238, x: 1094, y: 760, click: true },
  { frame: 468, x: 1118, y: 772 },
];

export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoIn = spring({ frame, fps, config: SPRINGS.elastic });
  const wordIn = spring({ frame: Math.max(0, frame - 8), fps, config: SPRINGS.snappy });
  const urlIn = spring({ frame: Math.max(0, frame - 18), fps, config: SPRINGS.snappy });
  const btnIn = spring({ frame: Math.max(0, frame - 26), fps, config: SPRINGS.snappy });

  const clicked = frame >= 238;
  const clickPop = clicked ? spring({ frame: frame - 238, fps, config: SPRINGS.punch }) : 0;
  const btnScale = clicked
    ? interpolate(clickPop, [0, 0.45, 1], [0.94, 1.08, 1.0])
    : interpolate(btnIn, [0, 1], [0.88, 1.0]);

  const sweepX = interpolate(frame, [42, 132], [-420, 1280], CLAMP);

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

        <div style={{ position: 'relative', overflow: 'hidden', padding: '0 24px', marginTop: 4 }}>
          <div
            style={{
              fontFamily: FONTS.display,
              fontSize: 128,
              fontWeight: 900,
              letterSpacing: '-0.05em',
              lineHeight: 0.94,
              color: COLORS.white,
              transform: `translate3d(0, ${interpolate(wordIn, [0, 1], [72, 0])}px, 0)`,
            }}
          >
            VERSE
          </div>
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: sweepX,
              width: 140,
              background: 'linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.45) 50%, transparent 100%)',
              mixBlendMode: 'overlay',
              pointerEvents: 'none',
            }}
          />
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

      {/* Strictly invisible before f159 (global f3311) */}
      <SmoothPointer keys={POINTER_KEYS} visibleFromFrame={159} />
    </AbsoluteFill>
  );
};
