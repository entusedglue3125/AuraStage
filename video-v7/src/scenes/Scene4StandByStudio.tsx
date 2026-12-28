import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS } from '../../contracts/design-tokens';
import { FootagePlate } from '../../contracts/motion-primitives';

/* Scene 4 — StandBy Vinyl Deck & Relaxed Verse Studio (global f2055–2748, 693f / 11.56s)
 * V8 fixes:
 * - B keycap slams on s4_tap_b (global f2125 / local f70)
 * - StandBy vinyl trimmed to ~3.83s (f80–310)
 * - Verse Studio extended to 6.38s (f310–693), gentle pan/zoom toward top-right Aesthetics & Font panels
 */
export const Scene4StandByStudio: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // f0–80: Tactile monochrome "B" keycap slam
  const keyIn = spring({ frame, fps, config: SPRINGS.snappy });
  const keyPress =
    frame >= 64 && frame <= 80 ? interpolate(frame, [64, 70, 78], [0, 1, 0.2], CLAMP) : 0;
  const keyY = interpolate(keyPress, [0, 1], [0, 16]);
  const keyShadow = interpolate(keyPress, [0, 1], [18, 4]);
  const keyExit = interpolate(frame, [74, 80], [1, 0], CLAMP);

  // f310–693 (383f / 6.38s): Gentle zoom/pan toward top-right Aesthetics & Typefaces panels
  const studioLocal = frame - 310;
  const studioTilt = interpolate(studioLocal, [0, 38], [3.6, 0], { ...CLAMP, easing: EASING.easeOut });
  const studioIn = interpolate(studioLocal, [0, 12], [0, 1], CLAMP);
  const studioScale =
    studioLocal < 260
      ? interpolate(studioLocal, [24, 240], [1.0, 1.18], { ...CLAMP, easing: EASING.easeInOut })
      : interpolate(studioLocal, [260, 383], [1.18, 1.04], { ...CLAMP, easing: EASING.easeInOut });
  const studioPanX =
    studioLocal < 260
      ? interpolate(studioLocal, [24, 240], [0, -148], { ...CLAMP, easing: EASING.easeInOut })
      : interpolate(studioLocal, [260, 383], [-148, -32], { ...CLAMP, easing: EASING.easeInOut });
  const studioPanY =
    studioLocal < 260
      ? interpolate(studioLocal, [24, 240], [0, 82], { ...CLAMP, easing: EASING.easeInOut })
      : interpolate(studioLocal, [260, 383], [82, 16], { ...CLAMP, easing: EASING.easeInOut });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {/* f0–80: Tactile monochrome B keycap */}
      {frame < 82 && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.bg,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 34,
            opacity: keyExit,
          }}
        >
          <div
            style={{
              width: 240,
              height: 240,
              borderRadius: 42,
              backgroundColor: keyPress > 0.5 ? COLORS.white : '#141418',
              border: '2px solid rgba(250,250,252,0.28)',
              boxShadow: `0 ${keyShadow}px 0 #27272A, 0 ${keyShadow + 28}px 70px rgba(0,0,0,0.8)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `scale(${interpolate(keyIn, [0, 1], [0.78, 1.0])}) translate3d(0, ${keyY}px, 0)`,
            }}
          >
            <span
              style={{
                fontFamily: FONTS.display,
                fontSize: 128,
                fontWeight: 900,
                letterSpacing: '-0.04em',
                color: keyPress > 0.5 ? COLORS.bg : COLORS.white,
              }}
            >
              B
            </span>
          </div>
          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 20,
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              color: COLORS.muted,
              opacity: interpolate(keyIn, [0, 0.5], [0, 1], CLAMP),
            }}
          >
            StandBy Mode
          </div>
        </AbsoluteFill>
      )}

      {/* f80–310 (3.83s): Real monochrome StandBy vinyl turntable */}
      <Sequence from={80} durationInFrames={232}>
        <FootagePlate
          src="05_standby_vinyl.mp4"
          startFrom={12}
          scaleFrom={1.28}
          scaleTo={1.44}
          yFrom={10}
          yTo={-14}
          durationFrames={232}
        />
      </Sequence>

      {/* f310–693 (6.38s): Real Verse Studio with gentle zoom/pan toward top-right panels */}
      {frame >= 310 && (
        <AbsoluteFill style={{ opacity: studioIn, perspective: 1400, overflow: 'hidden', backgroundColor: COLORS.bg }}>
          <Sequence from={310} durationInFrames={383}>
            <div
              style={{
                width: '100%',
                height: '100%',
                transform: `translate3d(${studioPanX}px, ${studioPanY}px, 0) rotateX(${studioTilt}deg) scale(${studioScale})`,
                transformOrigin: 'center center',
              }}
            >
              <OffthreadVideo
                src={staticFile('footage/06_studio_live.mp4')}
                startFrom={12}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          </Sequence>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
