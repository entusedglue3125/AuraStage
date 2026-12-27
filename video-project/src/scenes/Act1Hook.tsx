import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from 'remotion';
import { Play, SkipBack, SkipForward, Volume1 } from 'lucide-react';
import {
  AnimatedCursor,
  FONTS,
  ObsidianBackdrop,
  PixelFxSprite,
} from '../components/MotionPrimitives';
import { COLORS, FPS, clamp01, easeInOutCubic, easeOutCubic, mix, ramp, seeded } from '../theme';

const SHARDS = Array.from({ length: 6 }, (_, i) => {
  const angle = -Math.PI + (i / 6) * Math.PI * 2 + 0.35;
  const dist = 360 + seeded(i + 11) * 260;
  return {
    id: i,
    dx: Math.cos(angle) * dist,
    dy: Math.sin(angle) * dist - 60,
    rot: (seeded(i + 31) - 0.5) * 95,
    clipX: (i % 3) * 33.33,
    clipY: Math.floor(i / 3) * 50,
  };
});

export const Act1Hook: React.FC = () => {
  const f = useCurrentFrame(); // 0..300 (5.0s, Beats 0..10)
  const SHATTER_FRAME = 240; // Beat 8 (4.0s)

  // Kinetic headline enters on beats 1, 3, 5
  const line1 = spring({ frame: Math.max(0, f - 18), fps: FPS, config: { damping: 16, stiffness: 200 } });
  const line2 = spring({ frame: Math.max(0, f - 60), fps: FPS, config: { damping: 16, stiffness: 210 } });
  const line3 = spring({ frame: Math.max(0, f - 120), fps: FPS, config: { damping: 14, stiffness: 230 } });

  // Dead grey player box appears early, gets clicked and shattered at f=240
  const boxIn = spring({ frame: f, fps: FPS, config: { damping: 18, stiffness: 160 } });
  const shatterT = ramp(f, SHATTER_FRAME, 42, easeOutCubic);
  const isShattered = f >= SHATTER_FRAME;

  // Cursor moves from bottom-right to dead scrub bar, fails to move it, then snaps to box center to shatter it
  const curEnter = ramp(f, 20, 26, easeOutCubic);
  const toScrub = ramp(f, 35, 55, easeInOutCubic);
  const toCenter = ramp(f, 175, 50, easeInOutCubic);
  const curX = mix(mix(1420, 860, toScrub), 960, toCenter);
  const curY = mix(mix(920, 748, toScrub), 660, toCenter);

  const clickPress =
    f >= SHATTER_FRAME - 6 && f <= SHATTER_FRAME + 8
      ? Math.sin(clamp01((f - (SHATTER_FRAME - 6)) / 14) * Math.PI)
      : 0;
  const rippleP = isShattered ? clamp01((f - SHATTER_FRAME) / 26) : 0;

  // Shockwave & flash on Beat 8 shatter
  const flashOpacity = isShattered ? Math.max(0, 1 - (f - SHATTER_FRAME) / 14) * 0.42 : 0;
  const ringScale = isShattered ? 0.3 + easeOutCubic(clamp01((f - SHATTER_FRAME) / 34)) * 3.8 : 0;
  const ringOpacity = isShattered ? Math.max(0, 1 - (f - SHATTER_FRAME) / 34) * 0.85 : 0;

  // Headline zooms slightly out right before Beat 10 cut
  const exitFade = 1 - ramp(f, 274, 24, easeOutCubic);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={f}
        emberPos={[50, 62]}
        violetPos={[20, 22]}
        cyanPos={[84, 24]}
        intensity={isShattered ? 1.55 : 0.42}
        gridOpacity={isShattered ? 0.08 : 0.03}
      />

      {/* Kinetic Hook Typography */}
      <div
        style={{
          position: 'absolute',
          top: 118,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          opacity: exitFade,
          transform: `scale(${mix(1, 1.04, shatterT)})`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 16,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: COLORS.muted,
            marginBottom: 20,
            opacity: line1,
            transform: `translate3d(0, ${(1 - line1) * 24}px, 0)`,
          }}
        >
          DESKTOP MUSIC IN 2026
        </div>

        <div
          style={{
            fontFamily: FONTS.sans,
            fontSize: 92,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            lineHeight: 1.02,
            color: COLORS.ink,
            opacity: line1,
            transform: `translate3d(0, ${(1 - line1) * 42}px, 0)`,
          }}
        >
          STILL ALT-TABBING
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 24,
            marginTop: 6,
            opacity: line2,
            transform: `translate3d(0, ${(1 - line2) * 42}px, 0)`,
          }}
        >
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 88,
              fontWeight: 700,
              letterSpacing: '-0.035em',
              color: 'rgba(255,255,255,0.72)',
            }}
          >
            TO A DEAD
          </span>
          <span
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 108,
              fontWeight: 400,
              letterSpacing: '-0.015em',
              color: isShattered ? COLORS.ember : '#9CA3AF',
              opacity: line3,
              transform: `scale(${0.86 + line3 * 0.14})`,
              textShadow: isShattered ? '0 0 42px rgba(255,85,0,0.65)' : 'none',
            }}
          >
            grey box?
          </span>
        </div>
      </div>

      {/* Lifeless Legacy Grey Music Player Box (intact before f=240) */}
      {!isShattered && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 560,
            width: 680,
            height: 230,
            marginLeft: -340,
            borderRadius: 12,
            background: '#25272C',
            border: '1px solid #3A3D45',
            boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
            transform: `perspective(1100px) rotateX(${mix(12, 4, boxIn)}deg) scale(${
              (0.88 + boxIn * 0.12) * (1 - clickPress * 0.04)
            })`,
            opacity: boxIn,
            overflow: 'hidden',
            fontFamily: FONTS.sans,
          }}
        >
          {/* Boring OS titlebar */}
          <div
            style={{
              height: 36,
              background: '#1E2025',
              borderBottom: '1px solid #32353D',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 16px',
              color: '#767B86',
              fontSize: 12,
              fontFamily: FONTS.mono,
            }}
          >
            <span>default_music_player.exe</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: '#3F434D' }} />
              <span style={{ width: 10, height: 10, borderRadius: 5, background: '#3F434D' }} />
              <span style={{ width: 10, height: 10, borderRadius: 5, background: '#3F434D' }} />
            </div>
          </div>

          {/* Flat grey content */}
          <div style={{ padding: '24px 28px', display: 'flex', alignItems: 'center', gap: 22 }}>
            <div
              style={{
                width: 82,
                height: 82,
                borderRadius: 6,
                background: '#353841',
                border: '1px solid #484C57',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#6E737F',
                fontFamily: FONTS.mono,
                fontSize: 12,
              }}
            >
              NO ART
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 22, fontWeight: 600, color: '#A3A8B3' }}>Track 04 (Unknown)</div>
              <div style={{ fontSize: 14, color: '#6E737F', marginTop: 4 }}>
                Lyrics unavailable — open separate tab
              </div>
              {/* Dull progress bar */}
              <div
                style={{
                  marginTop: 18,
                  height: 6,
                  borderRadius: 3,
                  background: '#383B44',
                  overflow: 'hidden',
                }}
              >
                <div style={{ width: '44%', height: '100%', background: '#6C727F' }} />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 6,
                  fontFamily: FONTS.mono,
                  fontSize: 11,
                  color: '#6E737F',
                }}
              >
                <span>01:42</span>
                <span>03:30</span>
              </div>
            </div>
          </div>

          {/* Uninspired grey transport row */}
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 28,
              right: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: '#7D828F',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <SkipBack size={18} />
              <Play size={18} />
              <SkipForward size={18} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Volume1 size={16} />
              <div style={{ width: 64, height: 4, background: '#3A3D45', borderRadius: 2 }} />
            </div>
          </div>
        </div>
      )}

      {/* Shattering Shards on Beat 8 */}
      {isShattered &&
        SHARDS.map((s) => (
          <div
            key={s.id}
            style={{
              position: 'absolute',
              left: 620 + (s.id % 3) * 226,
              top: 560 + Math.floor(s.id / 3) * 115,
              width: 220,
              height: 110,
              borderRadius: 8,
              background: 'linear-gradient(145deg, #2D3038 0%, #17181E 100%)',
              border: `1px solid ${COLORS.ember}88`,
              opacity: Math.max(0, 1 - shatterT * 1.15),
              transform: `translate3d(${(s.dx * shatterT).toFixed(1)}px, ${(s.dy * shatterT).toFixed(
                1,
              )}px, 0) rotate(${(s.rot * shatterT).toFixed(1)}deg) scale(${(1 - shatterT * 0.38).toFixed(3)})`,
            }}
          />
        ))}

      {/* Shockwave ring + pixelfx ember burst */}
      {isShattered && (
        <>
          <div
            style={{
              position: 'absolute',
              left: 960 - 110,
              top: 660 - 110,
              width: 220,
              height: 220,
              borderRadius: '50%',
              border: `3px solid ${COLORS.ember}`,
              boxShadow: `0 0 60px ${COLORS.ember}`,
              transform: `scale(${ringScale.toFixed(3)})`,
              opacity: ringOpacity,
              pointerEvents: 'none',
            }}
          />
          <PixelFxSprite
            variant="crit-hit"
            localFrame={f - SHATTER_FRAME}
            x={960}
            y={660}
            scale={3.6}
          />
        </>
      )}

      {/* Brief ember impact flash */}
      {flashOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 60%, ${COLORS.ember}, transparent 70%)`,
            opacity: flashOpacity,
            pointerEvents: 'none',
          }}
        />
      )}

      <AnimatedCursor
        x={curX}
        y={curY}
        press={clickPress}
        opacity={curEnter * interpolate(f, [258, 280], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        rippleProgress={rippleP}
        rippleColor={COLORS.ember}
      />
    </AbsoluteFill>
  );
};
