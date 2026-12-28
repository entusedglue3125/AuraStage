import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { CLAMP, COLORS, EASING } from '../../contracts/design-tokens';

/* Scene 2 — Dynamic Notch & Liquid Glass (global f523–1125, 602f / 10.03s)
 * V8 fixes:
 * - Notch held 6.52s (f0–391) so Music/Lyrics/Stage each read comfortably
 * - Macro zoom 150% -> 165% anchored top-center (fills upper-to-mid frame, no empty bottom half!)
 * - Liquid Glass macro (f391–602, 3.52s) showing monochrome album cover (zero "00") + cursor sheen
 */
export const Scene2NotchGlass: React.FC = () => {
  const frame = useCurrentFrame();

  // Shot 2A (f0–391): Real top-bezel Dynamic Notch expanding cleanly through Music, Lyrics, Stage
  const notchT = interpolate(frame, [0, 391], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const notchScale = 1.50 + notchT * 0.15;
  const notchWhipZoom = interpolate(frame, [386, 398], [1, 1.44], { ...CLAMP, easing: EASING.sharpIn });
  const notchBlur = interpolate(frame, [386, 398], [0, 14], CLAMP);

  // Shot 2B (f391–602): Whip into macro Liquid Glass cursor specular glide
  const glassLocal = frame - 391;
  const glassWhipIn = interpolate(glassLocal, [0, 12], [1.40, 1.0], { ...CLAMP, easing: EASING.easeOut });
  const glassBlur = interpolate(glassLocal, [0, 12], [14, 0], CLAMP);
  const glassT = interpolate(glassLocal, [0, 211], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const glassScale = (1.62 + glassT * 0.18) * glassWhipIn;
  const glassPanX = interpolate(glassT, [0, 1], [-16, 16], CLAMP);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {/* Shot 2A: Real 01_notch_expand.mp4 at 150–165% macro zoom, anchored top-center */}
      {frame < 399 && (
        <AbsoluteFill
          style={{
            overflow: 'hidden',
            backgroundColor: COLORS.bg,
            opacity: interpolate(frame, [389, 398], [1, 0], CLAMP),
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
              startFrom={22}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        </AbsoluteFill>
      )}

      {/* Shot 2B: Macro 162–180% crop of real 02_liquid_glass.mp4 */}
      {frame >= 389 && (
        <AbsoluteFill
          style={{
            overflow: 'hidden',
            backgroundColor: COLORS.bg,
            opacity: interpolate(frame, [389, 397], [0, 1], CLAMP),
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
              startFrom={18}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
