import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SFX_CUES, SPRINGS, getScene } from '../../contracts/design-tokens';
import { EditorialCard, VerseLogoMark } from '../../contracts/motion-primitives';

/* Scene 1 — Pure Monochrome Hook & Clean VERSE Intro (exact VO-locked cuts) */
export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fPunch = SFX_CUES.s1_white_punch.frame;
  const fDrop = SFX_CUES.s1_shatter_drop.frame;

  const legacyT = interpolate(frame, [0, Math.max(1, fPunch)], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const legacyScale = 0.96 + legacyT * 0.11;
  const legacyTiltX = interpolate(frame, [0, Math.max(1, fPunch)], [3.8, 1.4], CLAMP);
  const legacyTiltY = interpolate(frame, [0, Math.max(1, fPunch)], [-3.2, 1.0], CLAMP);
  const fErr = SFX_CUES.s1_error_thud.frame;
  const legacyShake =
    frame >= fErr && frame <= fErr + 18
      ? Math.sin((frame - fErr) * 1.9) * interpolate(frame, [fErr, fErr + 18], [8, 0], CLAMP)
      : 0;
  const legacyOpacity = interpolate(frame, [fPunch - 6, fPunch], [1, 0], CLAMP);

  const introLocal = frame - fDrop;
  const logoSpring = spring({ frame: Math.max(0, introLocal), fps, config: SPRINGS.elastic });
  const wordSpring = spring({ frame: Math.max(0, introLocal - 8), fps, config: SPRINGS.snappy });
  const subSpring = spring({ frame: Math.max(0, introLocal - 18), fps, config: SPRINGS.snappy });
  const introScale = interpolate(introLocal, [0, Math.max(120, getScene('scene1_hook').duration_frames - fDrop)], [0.985, 1.025], CLAMP);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.lightBg, overflow: 'hidden' }}>
      {frame < fPunch + 2 && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.lightBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: legacyOpacity,
            perspective: 1400,
          }}
        >
          <div
            style={{
              width: 980,
              backgroundColor: '#FFFFFF',
              borderRadius: 18,
              border: '1px solid #E4E4E7',
              boxShadow: '0 26px 80px rgba(9,9,11,0.09), 0 4px 16px rgba(9,9,11,0.04)',
              padding: '44px 56px 52px',
              transform: `translate3d(${legacyShake}px, 0, 0) rotateX(${legacyTiltX}deg) rotateY(${legacyTiltY}deg) scale(${legacyScale})`,
              transformOrigin: 'center center',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid #F1F1F4',
                paddingBottom: 20,
                marginBottom: 34,
              }}
            >
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#D4D4D8' }} />
                <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#D4D4D8' }} />
                <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#D4D4D8' }} />
              </div>
              <div style={{ fontFamily: FONTS.mono, fontSize: 15, color: '#71717A', letterSpacing: '0.04em' }}>
                lyrics-window.txt
              </div>
              <div style={{ width: 52 }} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div style={{ fontFamily: FONTS.sans, fontSize: 38, color: '#A1A1AA', fontWeight: 500, letterSpacing: '-0.02em' }}>
                Floating through the velvet night
              </div>
              <div
                style={{
                  fontFamily: FONTS.sans,
                  fontSize: 44,
                  color: '#18181B',
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                  backgroundColor: '#F4F4F5',
                  padding: '10px 18px',
                  borderRadius: 8,
                  marginLeft: -18,
                  marginRight: -18,
                }}
              >
                chasing signals in the light
              </div>
              <div style={{ fontFamily: FONTS.sans, fontSize: 38, color: '#A1A1AA', fontWeight: 500, letterSpacing: '-0.02em' }}>
                harmonies across the stars
              </div>
              <div style={{ fontFamily: FONTS.sans, fontSize: 38, color: '#D4D4D8', fontWeight: 500, letterSpacing: '-0.02em' }}>
                distant echoes from afar
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}

      <EditorialCard
        primary="Dead white box?"
        secondary="Not anymore."
        mode="light"
        fontSize={126}
        startFrame={fPunch}
        durationFrames={Math.max(30, fDrop - fPunch + 2)}
      />

      {frame >= fDrop - 2 && (
        <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'radial-gradient(ellipse 56% 48% at 50% 48%, rgba(250,250,252,0.08) 0%, rgba(161,161,170,0.03) 42%, #09090B 78%)',
              pointerEvents: 'none',
            }}
          />
          <AbsoluteFill
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 26,
              transform: `scale(${introScale})`,
            }}
          >
            <div
              style={{
                transform: `scale(${interpolate(logoSpring, [0, 1], [0.76, 1.0])}) translate3d(0, ${interpolate(logoSpring, [0, 1], [26, 0])}px, 0)`,
                opacity: interpolate(logoSpring, [0, 0.35], [0, 1], CLAMP),
                filter: 'drop-shadow(0 28px 64px rgba(0,0,0,0.85))',
              }}
            >
              <VerseLogoMark size={156} />
            </div>
            <div style={{ overflow: 'hidden', padding: '0 24px' }}>
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 136,
                  fontWeight: 900,
                  letterSpacing: '-0.05em',
                  lineHeight: 0.94,
                  color: COLORS.white,
                  transform: `translate3d(0, ${interpolate(wordSpring, [0, 1], [90, 0])}px, 0)`,
                }}
              >
                VERSE
              </div>
            </div>
            <div style={{ overflow: 'hidden', padding: '0 24px', marginTop: -8 }}>
              <div
                style={{
                  fontFamily: FONTS.serif,
                  fontStyle: 'italic',
                  fontSize: 44,
                  fontWeight: 600,
                  letterSpacing: '-0.015em',
                  color: '#D4D4D8',
                  transform: `translate3d(0, ${interpolate(subSpring, [0, 1], [44, 0])}px, 0)`,
                  opacity: interpolate(subSpring, [0, 0.4], [0, 1], CLAMP),
                }}
              >
                Music, turned into motion.
              </div>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
