import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { CLAMP, COLORS, EASING, SFX_CUES, getScene } from '../../contracts/design-tokens';

/* Scene 2 — Dynamic Notch & Live Liquid Glass Cursor Glide (exact VO-locked) */
export const Scene2NotchGlass: React.FC = () => {
  const frame = useCurrentFrame();
  const s2 = getScene('scene2_notch_glass');
  const fGlass = Math.max(60, SFX_CUES.s2_glass_shimmer.frame - s2.start_frame);

  const notchT = interpolate(frame, [0, fGlass], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const notchScale = 1.50 + notchT * 0.15;
  const notchWhipZoom = interpolate(frame, [fGlass - 5, fGlass + 7], [1, 1.44], { ...CLAMP, easing: EASING.sharpIn });
  const notchBlur = interpolate(frame, [fGlass - 5, fGlass + 7], [0, 14], CLAMP);

  const glassLocal = frame - fGlass;
  const glassDur = Math.max(60, s2.duration_frames - fGlass);
  const glassWhipIn = interpolate(glassLocal, [0, 10], [1.34, 1.0], { ...CLAMP, easing: EASING.easeOut });
  const glassBlur = interpolate(glassLocal, [0, 10], [12, 0], CLAMP);
  const glassT = interpolate(glassLocal, [0, glassDur], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const glassScale = (1.62 + glassT * 0.14) * glassWhipIn;
  const glassPanX = interpolate(glassT, [0, 1], [-14, 14], CLAMP);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {frame < fGlass + 8 && (
        <AbsoluteFill
          style={{
            overflow: 'hidden',
            backgroundColor: COLORS.bg,
            opacity: interpolate(frame, [fGlass - 2, fGlass + 7], [1, 0], CLAMP),
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              transform: `scale(${notchScale * notchWhipZoom})`,
              transformOrigin: '50% 0%',
              filter: notchBlur > 0.3 ? `blur(${notchBlur.toFixed(1)}px)` : undefined,
            }}
          >
            <OffthreadVideo
              src={staticFile('footage/01_notch_expand.mp4')}
              startFrom={20}
              playbackRate={1}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        </AbsoluteFill>
      )}

      {/* startFrom={0} inside Sequence so the full continuous left-to-right cursor glide plays from frame 0! */}
      <Sequence from={fGlass - 2} durationInFrames={glassDur + 2}>
        <AbsoluteFill
          style={{
            overflow: 'hidden',
            backgroundColor: COLORS.bg,
            opacity: interpolate(frame, [fGlass - 2, fGlass + 6], [0, 1], CLAMP),
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              transform: `translate3d(${glassPanX}px, 0, 0) scale(${glassScale})`,
              transformOrigin: '50% 50%',
              filter: glassBlur > 0.3 ? `blur(${glassBlur.toFixed(1)}px)` : undefined,
            }}
          >
            <OffthreadVideo
              src={staticFile('footage/02_liquid_glass.mp4')}
              startFrom={0}
              playbackRate={1}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
};
