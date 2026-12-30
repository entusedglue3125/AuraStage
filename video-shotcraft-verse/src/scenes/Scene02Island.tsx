// Shot 02 — spotlight-hero-card (adapted from demos/opening/spotlight-hero-card/SpotlightHeroCard.tsx)
// Single hero arc (Q5, >=3s R3): volumetric spotlight sweep locks onto Liquid-Glass Island card
// (crossfading real 02_liquid_glass.mp4 -> 01_notch_expand.mp4), lifts in 3D left-angle hero view,
// two-lap contour beam (clipped to border radius, Q4), 3D page-space annotation (C3), reseat + 30f hold.
import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { EASE, ObsidianStage, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE02_ISLAND_DEFAULTS = {
  noteLine1: 'Liquid-Glass Island',
  noteLine2: 'One click. Zero clutter.',
  noteKicker: 'NOW PLAYING · LYRICS',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
  ink: TOKENS.ink,
};

const CARD_W = 1040;
const CARD_H = 585;
const CARD_R = 26;

export const Scene02Island: React.FC<Partial<typeof SCENE02_ISLAND_DEFAULTS> & { duration?: number }> = ({
  noteLine1 = SCENE02_ISLAND_DEFAULTS.noteLine1,
  noteLine2 = SCENE02_ISLAND_DEFAULTS.noteLine2,
  noteKicker = SCENE02_ISLAND_DEFAULTS.noteKicker,
  accent = SCENE02_ISLAND_DEFAULTS.accent,
  accent2 = SCENE02_ISLAND_DEFAULTS.accent2,
  ink = SCENE02_ISLAND_DEFAULTS.ink,
}) => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

  // Spotlight warm-up & sweep across 3 stations before locking at f32
  const lampOn = interpolate(f, [0, 6, 9, 14], [0, 1, 0.65, 1], clamp);
  const sweepT = ramp(f, 0, 32, EASE.swift);
  const poolX = interpolate(sweepT, [0, 0.35, 0.72, 1], [340, 1460, 740, 1180], clamp);
  const poolY = interpolate(sweepT, [0, 0.35, 0.72, 1], [340, 680, 360, 540], clamp);
  const lockPulse = interpolate(f, [30, 34, 42], [0, 0.14, 0], clamp);

  // Camera glides from straight establishing to hero left-angle, then reseats gently for hold (f144-177)
  const pushIn = ramp(f, 30, 26, EASE.swift);
  const reseatCam = ramp(f, 126, 20, EASE.out);
  const camAmt = pushIn * (1 - 0.85 * reseatCam);
  const rotY = 18 * camAmt;
  const rotX = 5 * camAmt;
  const cardShiftX = 210 * camAmt;
  const cardScale = 1 + 0.05 * pushIn - 0.03 * reseatCam;

  // Lift arc: rise f44->56, hover bob f56->122, reseat f122->142, crisp hold f142->177 (35f >= 1s)
  const rise = ramp(f, 44, 14, EASE.riseOver);
  const land = ramp(f, 122, 18, EASE.swift);
  const bob = f >= 56 && f <= 126 ? Math.sin(((f - 56) / 36) * Math.PI * 2) * 5 : 0;
  const lift = rise * (1 - land);
  const translateZ = lift * 84 + bob;
  const press = interpolate(f, [138, 141, 146], [0, 0.008, 0], clamp);

  // Crossfade inside hero card: 02_liquid_glass (0-96) -> 01_notch_expand (82-177)
  const clipSwap = ramp(f, 82, 18, EASE.smooth);

  // Single-hero two-lap contour beam clipped to rounded card border (Q4)
  const lap1 = ramp(f, 54, 24, EASE.swift);
  const lap2 = ramp(f, 82, 26, EASE.swift);
  const lap1Op = interpolate(f, [54, 58, 74, 80], [0, 1, 1, 0], clamp);
  const lap2Op = interpolate(f, [82, 86, 102, 110], [0, 0.65, 0.65, 0], clamp);
  const perim = 2 * (CARD_W + CARD_H);

  // 3D page-space annotation on the left (C3: shares perspective with card)
  const noteIn = ramp(f, 40, 16, EASE.out);
  const noteOut = 1 - ramp(f, 130, 12, EASE.exit);
  const noteOp = noteIn * noteOut;
  const hlBar = ramp(f, 50, 14, EASE.out);

  return (
    <AbsoluteFill style={{ background: TOKENS.bg, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.95} accentX={0.62} accentY={0.48} accent2X={0.28} accent2Y={0.68} />

      {/* Subtle architectural desktop grid backdrop for depth cues */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '88px 88px',
          maskImage: 'radial-gradient(ellipse 75% 70% at 52% 50%, black 35%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 75% 70% at 52% 50%, black 35%, transparent 100%)',
        }}
      />

      {/* Volumetric spotlight beam from upper right */}
      <div
        style={{
          position: 'absolute',
          left: poolX - 520,
          top: -220,
          width: 1040,
          height: 1180,
          background: `radial-gradient(ellipse 52% 48% at 50% 62%, rgba(255, 195, 150, ${(0.18 + lockPulse) * lampOn}) 0%, rgba(255, 85, 0, ${0.08 * lampOn}) 45%, rgba(9,9,11,0) 76%)`,
          clipPath: 'polygon(36% 0%, 64% 0%, 96% 100%, 4% 100%)',
          filter: 'blur(24px)',
          mixBlendMode: 'screen',
          pointerEvents: 'none',
          opacity: 1 - 0.35 * reseatCam,
        }}
      />

      {/* 3D Hero Space (Card + Spotlight Vignette under Annotation) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1400,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 1920,
            height: 1080,
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Floating Hero Liquid-Glass Card */}
          <div
            style={{
              position: 'absolute',
              left: 960 - CARD_W / 2 + cardShiftX,
              top: 500 - CARD_H / 2,
              width: CARD_W,
              height: CARD_H,
              borderRadius: CARD_R,
              transform: `rotateY(${(-rotY).toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) translateZ(${translateZ.toFixed(1)}px) scale(${(cardScale * (1 - press)).toFixed(4)})`,
              transformStyle: 'preserve-3d',
              boxShadow: `
                ${(-12 * lift).toFixed(1)}px ${(22 + 26 * lift).toFixed(1)}px ${(56 + 44 * lift).toFixed(1)}px -12px rgba(0, 0, 0, 0.78),
                0 0 ${(24 + 34 * lift).toFixed(1)}px rgba(255, 85, 0, ${(0.14 + 0.16 * lift).toFixed(3)}),
                inset 0 0 0 1px rgba(255, 255, 255, 0.16)
              `,
              overflow: 'hidden',
              background: '#0d0e12',
            }}
          >
            {/* Primary footage: Liquid Glass music player */}
            <OffthreadVideo
              src={staticFile('footage/02_liquid_glass.mp4')}
              muted
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scale(1.18)',
                transformOrigin: '50% 48%',
                opacity: 1 - clipSwap,
              }}
            />
            {/* Secondary footage: Dynamic Island expanding into synced lyrics (cropped cleanly to upper-center island) */}
            <OffthreadVideo
              src={staticFile('footage/01_notch_expand.mp4')}
              muted
              startFrom={20}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scale(1.78)',
                transformOrigin: '50% 4%',
                opacity: clipSwap,
              }}
            />

            {/* Single-hero contour beam clipped cleanly inside border radius (Q4) */}
            {(lap1Op > 0.01 || lap2Op > 0.01) ? (
              <svg
                width={CARD_W}
                height={CARD_H}
                viewBox={`0 0 ${CARD_W} ${CARD_H}`}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
              >
                <defs>
                  <linearGradient id="s02-beam" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={accent} />
                    <stop offset="55%" stopColor="#fff4eb" />
                    <stop offset="100%" stopColor={accent2} />
                  </linearGradient>
                </defs>
                {lap1Op > 0.01 ? (
                  <rect
                    x={2}
                    y={2}
                    width={CARD_W - 4}
                    height={CARD_H - 4}
                    rx={CARD_R - 2}
                    fill="none"
                    stroke="url(#s02-beam)"
                    strokeWidth={6}
                    strokeDasharray={`${perim * 0.20} ${perim}`}
                    strokeDashoffset={-lap1 * perim}
                    opacity={lap1Op}
                  />
                ) : null}
                {lap2Op > 0.01 ? (
                  <rect
                    x={2}
                    y={2}
                    width={CARD_W - 4}
                    height={CARD_H - 4}
                    rx={CARD_R - 2}
                    fill="none"
                    stroke="url(#s02-beam)"
                    strokeWidth={4}
                    strokeDasharray={`${perim * 0.16} ${perim}`}
                    strokeDashoffset={-lap2 * perim}
                    opacity={lap2Op}
                  />
                ) : null}
              </svg>
            ) : null}
          </div>
        </div>
      </div>

      {/* Moving spotlight pool vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle 680px at ${poolX.toFixed(0)}px ${poolY.toFixed(0)}px, rgba(0,0,0,0) 35%, rgba(5,5,7,${(0.58 * (1 - 0.65 * reseatCam)).toFixed(3)}) 100%)`,
          pointerEvents: 'none',
        }}
      />

      {/* Self-lit 3D page-space annotation ABOVE spotlight vignette (C3 rule!) */}
      {noteOp > 0.01 ? (
        <div
          style={{
            position: 'absolute',
            left: 112,
            top: 382,
            width: 510,
            opacity: noteOp,
            transform: `perspective(1200px) rotateY(${(rotY * 0.45).toFixed(2)}deg) translateZ(${(lift * 64).toFixed(1)}px) translateY(${((1 - noteIn) * 24).toFixed(1)}px)`,
            transformOrigin: 'left center',
            zIndex: 30,
          }}
        >
          <div
            style={{
              fontFamily: TOKENS.fontMono,
              fontSize: 32,
              fontWeight: 600,
              letterSpacing: '0.12em',
              color: accent,
              marginBottom: 16,
            }}
          >
            {noteKicker}
          </div>
          <div
            style={{
              fontFamily: TOKENS.fontDisplay,
              fontSize: 66,
              fontWeight: 700,
              letterSpacing: '-0.03em',
              lineHeight: 1.06,
              color: ink,
              textShadow: '0 8px 32px rgba(0,0,0,0.65)',
            }}
          >
            {noteLine1}
          </div>
          <div
            style={{
              position: 'relative',
              display: 'inline-block',
              marginTop: 20,
              padding: '8px 18px',
              fontFamily: TOKENS.fontDisplay,
              fontSize: 40,
              fontWeight: 650,
              color: ink,
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${(hlBar * 100).toFixed(1)}%`,
                background: `linear-gradient(90deg, ${accent}, ${accent2})`,
                borderRadius: 10,
                opacity: 0.96,
                zIndex: -1,
              }}
            />
            {noteLine2}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
