// Shot 10 — outro-group-photo-launch (adapted from demos/outro/outro-group-photo-launch/)
// 6 real Verse pillar stills fly in from all 4 sides with true overshoot bezier(0.34,1.4,0.44,1),
// crane tilt settle (rotateX 4deg->0deg), recede behind dark radial stage scrim as Verse logo +
// wordmark stamp on Beat 81 (Slam #3), deterministic warm dust motes, extending rule, >=45f hold.
import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { EASE, ObsidianStage, SpeedBlur, bezier, ramp, velocity } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE10_OUTRO_DEFAULTS = {
  wordmark: 'VERSE',
  meta: 'v1.3.0  ·  MIT  ·  Linux & Windows',
  url: 'github.com/entusedglue3125/AuraStage',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
  ink: TOKENS.ink,
};

const FLY_EASE = bezier(0.34, 1.4, 0.44, 1);
const CRANE_EASE = bezier(0.3, 0, 0.2, 1);

interface FlyTile {
  key: string;
  src: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  dx: number;
  dy: number;
  cue: number;
}

const TILES: FlyTile[] = [
  { key: 'island', src: 'stills/02_liquid_glass.png', cx: 300, cy: 230, w: 460, h: 259, rot: -4, dx: -520, dy: -160, cue: 4 },
  { key: 'studio', src: 'stills/06_studio_live.png', cx: 1620, cy: 226, w: 470, h: 264, rot: 4, dx: 520, dy: -160, cue: 8 },
  { key: 'code', src: 'stills/04_clickthrough_code.png', cx: 240, cy: 785, w: 460, h: 259, rot: 3.2, dx: -500, dy: 240, cue: 12 },
  { key: 'vinyl', src: 'stills/05_standby_vinyl.png', cx: 1665, cy: 790, w: 460, h: 259, rot: -3.2, dx: 500, dy: 240, cue: 16 },
  { key: 'term', src: 'stills/03a_terminal.png', cx: 700, cy: 138, w: 380, h: 214, rot: -1.8, dx: -120, dy: -320, cue: 20 },
  { key: 'stars', src: 'stills/03b_starmap.png', cx: 1220, cy: 938, w: 380, h: 214, rot: 1.8, dx: 120, dy: 320, cue: 24 },
];

// Deterministic warm dust motes (index-derived, zero Math.random())
const DUST = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 439 + 137) % 1920,
  y0: (i * 613 + 271) % 1080,
  rise: 0.35 + (i % 5) * 0.14,
  swayAmp: 10 + (i % 4) * 5,
  swayFreq: 0.02 + (i % 3) * 0.008,
  phase: (i * 0.83) % (Math.PI * 2),
  size: 2.5 + (i % 3) * 1.1,
  opacity: 0.32 + ((i * 7) % 5) * 0.08,
  warm: i % 2 === 0,
}));

export const Scene10Outro: React.FC<Partial<typeof SCENE10_OUTRO_DEFAULTS> & { duration?: number }> = ({
  wordmark = SCENE10_OUTRO_DEFAULTS.wordmark,
  meta = SCENE10_OUTRO_DEFAULTS.meta,
  url = SCENE10_OUTRO_DEFAULTS.url,
  accent = SCENE10_OUTRO_DEFAULTS.accent,
  accent2 = SCENE10_OUTRO_DEFAULTS.accent2,
  ink = SCENE10_OUTRO_DEFAULTS.ink,
  duration = 147,
}) => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };
  const letters = wordmark.split('');

  const craneT = interpolate(f, [0, 38], [0, 1], { ...clamp, easing: CRANE_EASE });
  const pushT = ramp(f, 34, duration - 34, EASE.smooth);
  const camScale = 1.07 - 0.07 * craneT + 0.03 * pushT;
  const camTilt = 4 * (1 - craneT);

  const recede = ramp(f, 38, 12, EASE.out);
  const stageGlow = interpolate(f, [40, 48, 60], [0, 0.72, 0.38], clamp);
  const sweepX = interpolate(f, [2, 16], [-720, 2040], { ...clamp, easing: EASE.swift });
  const sweepOp = interpolate(f, [2, 6, 12, 16], [0, 0.14, 0.14, 0], clamp);

  // Wordmark stamp locked on Beat 81 (local frame 44)
  const logoP = ramp(f, 38, 12, EASE.overshoot);
  const ruleP = ramp(f, 54, 14, EASE.out);
  const metaP = ramp(f, 62, 14, EASE.out);
  const urlP = ramp(f, 68, 14, EASE.out);

  // Clean fade to obsidian at final 12 frames (leaving >=45f full-brightness sign-off hold)
  const fadeOut = 1 - ramp(f, duration - 12, 11, EASE.exit);

  return (
    <AbsoluteFill style={{ background: TOKENS.bg }}>
      <AbsoluteFill style={{ opacity: fadeOut, overflow: 'hidden' }}>
        <ObsidianStage intensity={1.0} accentX={0.5} accentY={0.48} accent2X={0.52} accent2Y={0.54} />

        {/* Group-photo flying stills under slow crane */}
        <AbsoluteFill
          style={{
            transform: `perspective(1400px) rotateX(${camTilt.toFixed(2)}deg) scale(${camScale.toFixed(4)})`,
            transformOrigin: '50% 48%',
          }}
        >
          {TILES.map((tile) => {
            if (f < tile.cue) return null;
            const t = interpolate(f, [tile.cue, tile.cue + 14], [0, 1], {
              ...clamp,
              easing: FLY_EASE,
            });
            const op = ramp(f, tile.cue, 4, EASE.out) * (1 - 0.52 * recede);
            const x = tile.dx * (1 - t);
            const y = tile.dy * (1 - t);
            const rot = tile.rot * (2 - t);
            const sc = 1.12 - 0.12 * t;
            const posX = (fr: number) =>
              tile.dx * (1 - interpolate(fr, [tile.cue, tile.cue + 14], [0, 1], { ...clamp, easing: FLY_EASE }));
            const posY = (fr: number) =>
              tile.dy * (1 - interpolate(fr, [tile.cue, tile.cue + 14], [0, 1], { ...clamp, easing: FLY_EASE }));
            const vx = velocity(posX, f);
            const vy = velocity(posY, f);
            const land = interpolate(f, [tile.cue + 10, tile.cue + 13, tile.cue + 17], [0, 1, 0], clamp);

            return (
              <SpeedBlur key={tile.key} vx={vx} vy={vy} amount={0.28} max={18}>
                <div
                  style={{
                    position: 'absolute',
                    left: tile.cx - tile.w / 2,
                    top: tile.cy - tile.h / 2,
                    width: tile.w,
                    height: tile.h,
                    borderRadius: 18,
                    overflow: 'hidden',
                    opacity: op,
                    filter: `blur(${(recede * 2.5).toFixed(1)}px) saturate(${(1 - 0.25 * recede).toFixed(2)})`,
                    transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${(sc * (1 - 0.015 * land)).toFixed(4)})`,
                    boxShadow:
                      '0 24px 60px -14px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(255,255,255,0.16)',
                  }}
                >
                  <Img
                    src={staticFile(tile.src)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
              </SpeedBlur>
            );
          })}
        </AbsoluteFill>

        {/* Central radial scrim so logo & wordmark dominate cleanly */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse 56% 52% at 50% 50%, rgba(9,9,11,${(0.92 * recede).toFixed(3)}) 0%, rgba(9,9,11,${(0.60 * recede).toFixed(3)}) 58%, rgba(9,9,11,0.15) 100%)`,
            pointerEvents: 'none',
          }}
        />

        {/* Launch stage glow burst behind wordmark */}
        {stageGlow > 0.01 ? (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 1100,
              height: 620,
              transform: 'translate(-50%, -50%)',
              background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${accent}88 0%, ${accent2}44 45%, rgba(9,9,11,0) 75%)`,
              filter: 'blur(42px)',
              opacity: stageGlow,
              pointerEvents: 'none',
            }}
          />
        ) : null}

        {/* Deterministic dust motes */}
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          {DUST.map((d, i) => {
            const y = (((d.y0 - f * d.rise) % 1080) + 1080) % 1080;
            const x = d.x + Math.sin(f * d.swayFreq + d.phase) * d.swayAmp;
            const tw = 0.65 + 0.35 * Math.sin(f * 0.2 + d.phase * 3);
            const col = d.warm ? '#ffaa77' : '#f472b6';
            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: x,
                  top: y,
                  width: d.size,
                  height: d.size,
                  borderRadius: '50%',
                  background: col,
                  opacity: d.opacity * tw,
                  boxShadow: `0 0 ${d.size * 3}px ${col}`,
                }}
              />
            );
          })}
        </AbsoluteFill>

        {/* Opening diagonal light sweep */}
        {sweepOp > 0.01 ? (
          <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay' }}>
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: sweepX - 280,
                width: 560,
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.9), rgba(255,255,255,0))',
                opacity: sweepOp,
              }}
            />
          </AbsoluteFill>
        ) : null}

        {/* Center Brand Lockup & Q11-Compliant Sign-Off */}
        <AbsoluteFill
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 34 }}>
            <Img
              src={staticFile('brand/verse-logo.svg')}
              style={{
                width: 124,
                height: 124,
                borderRadius: 30,
                opacity: logoP,
                transform: `scale(${(0.84 + 0.16 * logoP).toFixed(4)})`,
                boxShadow: '0 24px 60px rgba(0,0,0,0.65), 0 0 40px rgba(255,85,0,0.28)',
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              {letters.map((ch, i) => {
                const lp = ramp(f, 40 + i * 2, 10, EASE.overshoot);
                return (
                  <span
                    key={`${ch}-${i}`}
                    style={{
                      display: 'inline-block',
                      fontFamily: TOKENS.fontDisplay,
                      fontSize: 138,
                      fontWeight: 800,
                      letterSpacing: '0.02em',
                      color: ink,
                      opacity: lp,
                      transform: `translateY(${((1 - lp) * 26).toFixed(1)}px) scale(${(1.12 - 0.12 * lp).toFixed(4)})`,
                      textShadow: '0 12px 44px rgba(0,0,0,0.65)',
                    }}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Extending gradient rule */}
          <div
            style={{
              marginTop: 28,
              width: 580 * ruleP,
              height: 3,
              borderRadius: 2,
              background: `linear-gradient(90deg, transparent, ${accent}, ${accent2}, transparent)`,
            }}
          />

          {/* Metadata (>=36px Q11) */}
          <div
            style={{
              marginTop: 32,
              fontFamily: TOKENS.fontMono,
              fontSize: 38,
              fontWeight: 600,
              letterSpacing: '0.04em',
              color: ink,
              opacity: metaP,
              transform: `translateY(${((1 - metaP) * 14).toFixed(1)}px)`,
            }}
          >
            {meta}
          </div>

          {/* Repository URL (>=36px Q11) */}
          <div
            style={{
              marginTop: 18,
              fontFamily: TOKENS.fontMono,
              fontSize: 36,
              fontWeight: 500,
              color: accent,
              opacity: urlP,
              transform: `translateY(${((1 - urlP) * 14).toFixed(1)}px)`,
            }}
          >
            {url}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
