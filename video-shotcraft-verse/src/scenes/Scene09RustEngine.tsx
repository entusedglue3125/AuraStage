// Shot 09 — list-stack-press (adapted from demos/ui-entrance/list-stack-press/ListStackPress.tsx)
// Strictly front-on (Q6 readability!): left displays paused idle footage (07_pause_idle.mp4);
// right runs anticipation beat then 4 Rust telemetry cards flying up from below at cues [14,26,38,50]
// with alternating +/-1.5deg tilt settle, 6px stackPress compression rebound, and one soft-light glaze sweep (Q4).
import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { EASE, ObsidianStage, bezier, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE09_RUST_DEFAULTS = {
  heading: 'UNDER THE HOOD',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

interface SpecCard {
  metric: string;
  label: string;
  detail: string;
  cue: number;
  tilt: number;
  color: string;
}

const FLY_EASE = bezier(0.45, 0.05, 0.25, 1.12);

export const Scene09RustEngine: React.FC<Partial<typeof SCENE09_RUST_DEFAULTS> & { duration?: number }> = ({
  heading = SCENE09_RUST_DEFAULTS.heading,
  accent = SCENE09_RUST_DEFAULTS.accent,
  accent2 = SCENE09_RUST_DEFAULTS.accent2,
}) => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

  const cards: SpecCard[] = [
    { metric: 'RUST', label: 'aurastaged daemon', detail: 'Tokio · 10 workspace crates', cue: 14, tilt: -1.4, color: accent },
    { metric: '< 1 ms', label: 'Multi-window sync', detail: 'BroadcastChannel IPC', cue: 26, tilt: 1.3, color: '#38bdf8' },
    { metric: '2048 PT', label: 'Real-time FFT', detail: 'PipeWire & WASAPI loopback', cue: 38, tilt: -1.2, color: accent2 },
    { metric: '0% CPU', label: 'Instant idle suspend', detail: 'Zero polling when paused', cue: 50, tilt: 1.2, color: '#22c55e' },
  ];

  // Anticipation pulse on counter before first card lands
  const antScale = f < 14 ? interpolate(f, [6, 10, 14], [0.94, 1.06, 1], clamp) : 1;
  const countVal = cards.reduce((acc, c) => acc + (f >= c.cue + 10 ? 1 : 0), 0);

  // Single stack-wide soft-light glaze sweep after last card settles (f72 -> f88, Q4)
  const glaze = ramp(f, 72, 16, EASE.swift);
  const glazeX = interpolate(glaze, [0, 1], [-420, 1040], clamp);
  const glazeOp = glaze > 0 && glaze < 1 ? Math.sin(glaze * Math.PI) * 0.28 : 0;

  return (
    <AbsoluteFill style={{ background: TOKENS.bg, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.9} accentX={0.28} accentY={0.5} accent2X={0.76} accent2Y={0.44} />

      {/* Left Column: Paused Idle Stage Evidence (strictly front-on Q6) */}
      <div
        style={{
          position: 'absolute',
          left: 88,
          top: 238,
          width: 820,
          height: 540,
          borderRadius: 24,
          overflow: 'hidden',
          background: '#0d0e12',
          boxShadow:
            '0 32px 72px -16px rgba(0,0,0,0.8), inset 0 0 0 1.5px rgba(255,255,255,0.14)',
          opacity: ramp(f, 0, 12, EASE.out),
          transform: `translateY(${((1 - ramp(f, 0, 14, EASE.out)) * 24).toFixed(1)}px)`,
        }}
      >
        <OffthreadVideo
          src={staticFile('footage/07_pause_idle.mp4')}
          muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <div
          style={{
            position: 'absolute',
            left: 24,
            top: 22,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 18px',
            borderRadius: 999,
            background: 'rgba(9,9,11,0.82)',
            boxShadow: 'inset 0 0 0 1.5px rgba(34,197,94,0.65)',
            fontFamily: TOKENS.fontMono,
            fontSize: 32,
            fontWeight: 600,
            color: TOKENS.ink,
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: 999, background: '#22c55e' }} />
          <span>PAUSED · 0%</span>
        </div>
      </div>

      {/* Right Column: Header + Odometer Counter + 4 Stacked Press Cards */}
      <div style={{ position: 'absolute', left: 980, top: 138, width: 852 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: 28,
          }}
        >
          <span
            style={{
              fontFamily: TOKENS.fontMono,
              fontSize: 34,
              fontWeight: 600,
              letterSpacing: '0.14em',
              color: accent,
            }}
          >
            {heading}
          </span>
          <span
            style={{
              fontFamily: TOKENS.fontMono,
              fontSize: 44,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color: TOKENS.ink,
              transform: `scale(${antScale.toFixed(3)})`,
              display: 'inline-block',
            }}
          >
            0{countVal} <span style={{ color: TOKENS.inkSubtle }}>/ 04</span>
          </span>
        </div>

        {/* Cards container clipped cleanly so single glaze sweeps across stack only */}
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 18, overflow: 'hidden', padding: '6px 0' }}>
          {cards.map((card, i) => {
            if (f < card.cue) return <div key={card.label} style={{ height: 146 }} />;
            const flyT = interpolate(f, [card.cue, card.cue + 18], [0, 1], {
              ...clamp,
              easing: FLY_EASE,
            });
            const yOff = (1 - flyT) * 520;
            const rot = (1 - flyT) * card.tilt * 2.4;
            const sc = 1 + (1 - flyT) * 0.05;

            // stackPress: when ANY later card lands, already-settled cards compress down 6px and spring back
            let pressY = 0;
            for (let j = i + 1; j < cards.length; j++) {
              const lc = cards[j].cue + 12;
              pressY += interpolate(f, [lc, lc + 3, lc + 8], [0, 6, 0], clamp);
            }

            // Secondary highlight bar lags landing by 3 frames
            const hlP = ramp(f, card.cue + 16, 10, EASE.out);

            return (
              <div
                key={card.label}
                style={{
                  position: 'relative',
                  height: 146,
                  borderRadius: 20,
                  padding: '22px 30px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'linear-gradient(180deg, rgba(24,26,34,0.94) 0%, rgba(13,14,18,0.96) 100%)',
                  boxShadow: `0 ${14 + (1 - flyT) * 32}px ${28 + (1 - flyT) * 44}px -12px rgba(0,0,0,0.75), inset 0 0 0 1.5px rgba(255,255,255,0.12)`,
                  transform: `translateY(${(yOff + pressY).toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`,
                  overflow: 'hidden',
                }}
              >
                {/* Left accent bar growing after land */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 18,
                    bottom: 18,
                    width: 6,
                    borderRadius: 4,
                    background: card.color,
                    transform: `scaleY(${hlP.toFixed(3)})`,
                    transformOrigin: 'center center',
                  }}
                />
                <div style={{ paddingLeft: 14 }}>
                  <div
                    style={{
                      fontFamily: TOKENS.fontDisplay,
                      fontSize: 42,
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                      color: TOKENS.ink,
                      lineHeight: 1.08,
                    }}
                  >
                    {card.label}
                  </div>
                  <div
                    style={{
                      marginTop: 8,
                      fontFamily: TOKENS.fontMono,
                      fontSize: 32,
                      fontWeight: 400,
                      color: TOKENS.inkMuted,
                    }}
                  >
                    {card.detail}
                  </div>
                </div>
                <div
                  style={{
                    fontFamily: TOKENS.fontMono,
                    fontSize: 44,
                    fontWeight: 700,
                    color: card.color,
                    whiteSpace: 'nowrap',
                    paddingLeft: 18,
                  }}
                >
                  {card.metric}
                </div>
              </div>
            );
          })}

          {/* Single soft-light glaze sweep across the settled stack (Q4) */}
          {glazeOp > 0.01 ? (
            <div
              style={{
                position: 'absolute',
                top: -60,
                bottom: -60,
                left: glazeX,
                width: 240,
                transform: 'rotate(14deg)',
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)',
                mixBlendMode: 'soft-light',
                opacity: glazeOp,
                pointerEvents: 'none',
              }}
            />
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};
