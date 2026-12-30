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
import { CLAMP, COLORS, EASING, FONTS, SFX_CUES, SPRINGS, getScene } from '../../contracts/design-tokens';
import { FootagePlate } from '../../contracts/motion-primitives';

/* Scene 4 — StandBy Vinyl Deck & Continuous-Camera Verse Studio (VO-locked!) */
export const Scene4StandByStudio: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s4 = getScene('scene4_standby_studio');
  const f0 = s4.start_frame;

  const fTapB = SFX_CUES.s4_tap_b.frame - f0;
  const fVinyl = Math.max(fTapB + 14, 80);
  const fStudio = Math.max(fVinyl + 60, SFX_CUES.s4_studio_cut.frame - f0);
  const studioDur = Math.max(60, s4.duration_frames - fStudio);

  const keyIn = spring({ frame, fps, config: SPRINGS.snappy });
  const keyPress =
    frame >= fTapB - 6 && frame <= fTapB + 10
      ? interpolate(frame, [fTapB - 6, fTapB, fTapB + 8], [0, 1, 0.2], CLAMP)
      : 0;
  const keyY = interpolate(keyPress, [0, 1], [0, 16]);
  const keyShadow = interpolate(keyPress, [0, 1], [18, 4]);
  const keyExit = interpolate(frame, [fVinyl - 6, fVinyl], [1, 0], CLAMP);

  // ONE smooth continuous camera move anchored top-center (zero navbar clip, zero snap-back!)
  const studioLocal = frame - fStudio;
  const studioIn = interpolate(studioLocal, [0, 12], [0, 1], CLAMP);
  const studioScale = interpolate(studioLocal, [0, studioDur], [1.0, 1.045], {
    ...CLAMP,
    easing: EASING.easeOut,
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {frame < fVinyl + 2 && (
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

      <Sequence from={fVinyl} durationInFrames={fStudio - fVinyl + 2}>
        <FootagePlate
          src="05_standby_vinyl.mp4"
          startFrom={0}
          scaleFrom={1.28}
          scaleTo={1.42}
          yFrom={8}
          yTo={-12}
          durationFrames={fStudio - fVinyl + 2}
        />
      </Sequence>

      {frame >= fStudio && (
        <AbsoluteFill style={{ opacity: studioIn, overflow: 'hidden', backgroundColor: COLORS.bg }}>
          <Sequence from={fStudio} durationInFrames={studioDur}>
            <div
              style={{
                width: '100%',
                height: '100%',
                transform: `scale(${studioScale})`,
                transformOrigin: '50% 0%',
              }}
            >
              <OffthreadVideo
                src={staticFile('footage/06_studio_live.mp4')}
                startFrom={0}
                playbackRate={1}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          </Sequence>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
