import React from 'react';
import { AbsoluteFill, Img, spring, staticFile, useCurrentFrame } from 'remotion';
import { ArrowUpRight, Star } from 'lucide-react';
import {
  AnimatedCursor,
  FONTS,
  ObsidianBackdrop,
  PixelFxSprite,
  ScanLineSweep,
} from '../components/MotionPrimitives';
import { ScultaStage3D } from '../components/ScultaStage3D';
import { COLORS, FPS, beatPulse, clamp01, easeInOutCubic, mix, ramp } from '../theme';

/**
 * Act 5 — Punchy Outro & Interactive CTA Click
 * Beats 72..90 (540 frames = 9.0s)
 */
export const Act5Outro: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..540
  const globalFrame = globalStart + f;
  const pulse = beatPulse(globalFrame);

  const logoSpr = spring({ frame: f, fps: FPS, config: { damping: 16, stiffness: 155 } });
  const copySpr = spring({ frame: Math.max(0, f - 28), fps: FPS, config: { damping: 17, stiffness: 150 } });

  // Beat 78 (local f=180): CTA pill springs in
  const ctaSpr = spring({
    frame: Math.max(0, f - 176),
    fps: FPS,
    config: { damping: 14, stiffness: 195 },
  });

  // Beat 81 (local f=270): Animated cursor glides cleanly onto CTA pill center (y=690)
  const CLICK_F = 270;
  const glideT = ramp(f, 200, 62, easeInOutCubic);
  const curX = mix(1420, 995, glideT);
  const curY = mix(940, 690, glideT);
  const press = f >= CLICK_F - 7 && f <= CLICK_F + 9 ? Math.sin(clamp01((f - (CLICK_F - 7)) / 16) * Math.PI) : 0;
  const clicked = f >= CLICK_F;
  const clickRebound = clicked
    ? spring({ frame: f - CLICK_F, fps: FPS, config: { damping: 12, stiffness: 260 } })
    : 0;
  const ripple = clicked ? clamp01((f - CLICK_F) / 28) : 0;

  const metaSpr = spring({
    frame: Math.max(0, f - 290),
    fps: FPS,
    config: { damping: 18, stiffness: 145 },
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[50, 42]}
        violetPos={[22, 74]}
        cyanPos={[80, 26]}
        intensity={1.3}
        gridOpacity={0.04}
      />

      {/* Background Sculta 3D Stage Rig Slow Hero Orbit */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.42 * logoSpr,
          pointerEvents: 'none',
        }}
      >
        <ScultaStage3D
          width={1920}
          height={1080}
          globalFrame={globalFrame}
          localFrame={f}
          mode="outro"
          cameraZ={4.7}
        />
      </div>

      {/* Radial Dark Scrim so Foreground Brand Lockup Pops with Maximum Contrast */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 68% 66% at 50% 50%, rgba(5,5,7,0.82) 0%, rgba(5,5,7,0.42) 60%, rgba(5,5,7,0.78) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Centered Hero Outro Lockup */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          paddingBottom: 24,
        }}
      >
        {/* Verse App Mark */}
        <div
          style={{
            width: 152,
            height: 152,
            borderRadius: 36,
            overflow: 'hidden',
            boxShadow: `0 26px 75px rgba(0,0,0,0.85), 0 0 ${(32 + pulse * 30).toFixed(
              1,
            )}px rgba(255,85,0,0.38)`,
            transform: `scale(${mix(0.76, 1.0, logoSpr).toFixed(4)})`,
            opacity: logoSpr,
          }}
        >
          <Img src={staticFile('verse-logo.svg')} style={{ width: '100%', height: '100%' }} />
        </div>

        {/* Display Headline */}
        <div
          style={{
            marginTop: 32,
            display: 'flex',
            alignItems: 'baseline',
            gap: 22,
            opacity: logoSpr,
            transform: `translate3d(0, ${(1 - logoSpr) * 28}px, 0)`,
          }}
        >
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 108,
              fontWeight: 800,
              letterSpacing: '-0.045em',
              lineHeight: 0.96,
              color: COLORS.ink,
            }}
          >
            Verse
          </span>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: 24,
              fontWeight: 700,
              color: COLORS.ember,
              padding: '6px 14px',
              borderRadius: 999,
              border: `1.5px solid ${COLORS.ember}88`,
              background: 'rgba(255,85,0,0.12)',
            }}
          >
            v1.2.3
          </span>
        </div>

        <div
          style={{
            marginTop: 18,
            fontFamily: FONTS.serif,
            fontStyle: 'italic',
            fontSize: 58,
            lineHeight: 1.08,
            color: COLORS.ink,
            opacity: copySpr,
            transform: `translate3d(0, ${(1 - copySpr) * 20}px, 0)`,
          }}
        >
          Make your music look <span style={{ color: COLORS.emberSoft }}>alive.</span>
        </div>

        {/* Interactive Liquid Glass CTA Pill */}
        <div
          style={{
            position: 'relative',
            marginTop: 46,
            padding: '22px 46px',
            borderRadius: 999,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 16,
            background: clicked
              ? `linear-gradient(135deg, ${COLORS.ember} 0%, #FF7B33 100%)`
              : 'linear-gradient(180deg, rgba(28,30,44,0.92) 0%, rgba(12,13,20,0.96) 100%)',
            border: `2px solid ${clicked ? '#FFB380' : 'rgba(255,255,255,0.28)'}`,
            color: clicked ? '#050507' : COLORS.ink,
            fontFamily: FONTS.sans,
            fontSize: 28,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            boxShadow: clicked
              ? `0 22px 70px rgba(255,85,0,0.62), inset 0 1.5px 0 rgba(255,255,255,0.6)`
              : '0 24px 65px rgba(0,0,0,0.85), inset 0 1.5px 0 rgba(255,255,255,0.3)',
            transform: `scale(${(
              mix(0.82, 1.0, ctaSpr) *
              (1 - press * 0.08) *
              (1 + Math.sin(clickRebound * Math.PI) * 0.04)
            ).toFixed(4)})`,
            opacity: ctaSpr,
            overflow: 'hidden',
          }}
        >
          <ScanLineSweep progress={clamp01((f - 196) / 48)} color="#FFFFFF" opacity={0.38} />
          <Star size={26} fill={clicked ? '#050507' : COLORS.ember} color={clicked ? '#050507' : COLORS.ember} />
          <span>{clicked ? 'Starred — Ready to Download' : 'Star & Download — MIT Free'}</span>
          <ArrowUpRight size={26} />
        </div>

        {/* Platform & Repo Bar */}
        <div
          style={{
            marginTop: 40,
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            fontFamily: FONTS.mono,
            fontSize: 16,
            color: COLORS.muted,
            opacity: 0.45 + metaSpr * 0.55,
            transform: `translate3d(0, ${(1 - metaSpr) * 14}px, 0)`,
          }}
        >
          <span>LINUX .TAR.XZ</span>
          <span style={{ color: COLORS.ember }}>|</span>
          <span>WINDOWS 10/11 .EXE</span>
          <span style={{ color: COLORS.cyan }}>|</span>
          <span style={{ color: COLORS.ink, fontWeight: 600 }}>github.com/entusedglue3125/AuraStage</span>
        </div>

        <div
          style={{
            marginTop: 14,
            fontFamily: FONTS.mono,
            fontSize: 13,
            color: COLORS.subtle,
            letterSpacing: '0.06em',
            opacity: metaSpr,
          }}
        >
          BROWSER EXTENSION · TYPING SOUND PACKS · SHA-256 VERIFIED UPDATES
        </div>
      </div>

      {/* pixelfx Ember Burst right off the CTA Button on Click (Beat 81) */}
      {clicked && (
        <PixelFxSprite variant="crit-hit" localFrame={f - CLICK_F} x={960} y={688} scale={3.1} />
      )}

      <AnimatedCursor
        x={curX}
        y={curY}
        press={press}
        opacity={ramp(f, 195, 18) * (1 - ramp(f, 345, 30))}
        rippleProgress={ripple}
        rippleColor={COLORS.ember}
      />
    </AbsoluteFill>
  );
};
