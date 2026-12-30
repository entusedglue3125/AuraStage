// Shot 08 — overhead-camera-moves · tilt-reveal (adapted from TiltReveal.tsx)
// Real Verse Studio capture (06_studio_live.mp4) starts flat (rotateX 82deg) as a glowing
// horizon edge, lifts smoothly to -2deg overshoot -> 0deg front-on (Q6 readability!)
// with one specular sheen sweep clipped inside rounded corners (Q4) and subtle hold push.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ObsidianStage, mix, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE08_STUDIO_DEFAULTS = {
  badge: 'VERSE STUDIO',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

const PAGE_W = 1640;
const PAGE_H = 922;
const PAGE_R = 26;

export const Scene08Studio: React.FC<Partial<typeof SCENE08_STUDIO_DEFAULTS> & { duration?: number }> = ({
  accent = SCENE08_STUDIO_DEFAULTS.accent,
  accent2 = SCENE08_STUDIO_DEFAULTS.accent2,
  duration = 148,
}) => {
  const f = useCurrentFrame();

  const creep = ramp(f, 0, 14, EASE.smooth) * 0.04;
  const lift = ramp(f, 14, 42, EASE.swift);
  const settle = ramp(f, 56, 12, EASE.smooth);
  const q = mix(creep, 1.028, lift) - 0.028 * settle;
  const p = mix(creep, 1, lift);

  const rotX = 82 * (1 - q);
  const persp = mix(760, 1600, p);
  const holdPush = 1 + 0.022 * ramp(f, 64, duration - 64, EASE.smooth);
  const scale = mix(1.04, 0.89, p) * holdPush;
  const yShift = mix(90, -56, p);
  const glowUp = ramp(f, 0, 22, EASE.out);
  const sheen = ramp(f, 26, 28, EASE.swift);
  const sheenOp = sheen > 0 && sheen < 1 ? Math.sin(sheen * Math.PI) * 0.24 : 0;

  return (
    <AbsoluteFill style={{ background: TOKENS.bg, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.9 * glowUp} accentX={0.5} accentY={0.14} accent2X={0.5} accent2Y={0.92} />

      {/* Horizon backlight behind top edge */}
      <div
        style={{
          position: 'absolute',
          left: 160,
          right: 160,
          top: mix(380, 140, p),
          height: mix(180, 760, p),
          background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${accent}55 0%, ${accent2}22 45%, rgba(9,9,11,0) 72%)`,
          filter: 'blur(36px)',
          opacity: 0.78 * glowUp,
        }}
      />

      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: persp,
          perspectiveOrigin: '50% 44%',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: PAGE_W,
            height: PAGE_H,
            borderRadius: PAGE_R,
            overflow: 'hidden',
            background: '#0d0e12',
            transformOrigin: '50% 100%',
            transform: `translateY(${yShift.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
            backfaceVisibility: 'hidden',
            boxShadow: `
              0 36px 90px -18px rgba(0, 0, 0, 0.85),
              0 0 40px rgba(255, 85, 0, ${(0.18 * (1 - 0.55 * p)).toFixed(3)}),
              inset 0 0 0 1.5px rgba(255, 255, 255, 0.16)
            `,
          }}
        >
          <OffthreadVideo
            src={staticFile('footage/06_studio_live.mp4')}
            muted
            startFrom={8}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          {/* Top-edge horizon rim line strongest when flat */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              height: 4,
              background: `linear-gradient(90deg, transparent, ${accent}, #fff4eb, ${accent2}, transparent)`,
              opacity: 0.95 - 0.65 * p,
            }}
          />
          {/* Single specular sheen sweep clipped inside rounded corners (Q4) */}
          {sheenOp > 0.01 ? (
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${(mix(-40, 115, sheen)).toFixed(1)}%`,
                height: 220,
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 100%)',
                opacity: sheenOp,
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};
