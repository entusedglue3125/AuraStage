// Shot 05 — neon-frame-orbit-drop (adapted from demos/ui-entrance/neon-frame-orbit-drop/)
// Gradient hairline frame draws on (f0-14), camera arcs rotateY +24deg -> -12deg -> 0deg
// while real click-through footage (04_clickthrough_code.mp4) and bezel drop IN UNISON (zero stagger!)
// with converging soft shadow + beat-reactive rim glow.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ObsidianStage, mix, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE05_CODE_DEFAULTS = {
  badge: 'CLICK-THROUGH OVERLAY',
  sub: 'analyse.rs · PipeWire FFT',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

const FRAME_W = 1480;
const FRAME_H = 832;
const FRAME_R = 26;

export const Scene05ClickThrough: React.FC<Partial<typeof SCENE05_CODE_DEFAULTS> & { duration?: number }> = ({
  badge = SCENE05_CODE_DEFAULTS.badge,
  sub = SCENE05_CODE_DEFAULTS.sub,
  accent = SCENE05_CODE_DEFAULTS.accent,
  accent2 = SCENE05_CODE_DEFAULTS.accent2,
}) => {
  const f = useCurrentFrame();

  // Frame perimeter draw-on (f0 -> f18)
  const drawP = ramp(f, 0, 18, EASE.swift);
  const perim = 2 * (FRAME_W + FRAME_H);

  // Orbit arc across shot: +24deg -> -12deg -> 0deg settle
  const arcP = ramp(f, 0, 118, EASE.smooth);
  const rotY = arcP < 0.62
    ? mix(24, -12, ramp(arcP / 0.62, 0, 1, EASE.smooth))
    : mix(-12, 0, ramp((arcP - 0.62) / 0.38, 0, 1, EASE.out));
  const rotX = mix(8, 0, ramp(f, 0, 96, EASE.out));
  const pOriginX = mix(30, 58, arcP);

  // UNISON drop — bezel, footage, and chrome tag all land on the EXACT same frame (LAND = f64)
  const dropP = ramp(f, 12, 52, EASE.out);
  const air = 1 - dropP;
  const zHeight = air * 185;
  const landScale = 1 + air * 0.04;
  const glowOp = 0.25 + 0.75 * dropP;
  const softShadowOpacity = 0.20 + 0.45 * dropP;

  return (
    <AbsoluteFill style={{ background: TOKENS.bg, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.95} accentX={0.22} accentY={0.42} accent2X={0.82} accent2Y={0.55} />

      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1500,
          perspectiveOrigin: `${pOriginX.toFixed(1)}% 48%`,
          paddingBottom: 64,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: FRAME_W,
            height: FRAME_H,
            transformStyle: 'preserve-3d',
            transform: `rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`,
          }}
        >
          {/* Neon gradient guide frame drawn first in the base plane */}
          <svg
            width={FRAME_W + 8}
            height={FRAME_H + 8}
            viewBox={`0 0 ${FRAME_W + 8} ${FRAME_H + 8}`}
            style={{
              position: 'absolute',
              left: -4,
              top: -4,
              pointerEvents: 'none',
              opacity: glowOp,
            }}
          >
            <defs>
              <linearGradient id="s05-neon" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={accent} />
                <stop offset="55%" stopColor={accent2} />
                <stop offset="100%" stopColor="#60a5fa" />
              </linearGradient>
            </defs>
            <rect
              x={3}
              y={3}
              width={FRAME_W + 2}
              height={FRAME_H + 2}
              rx={FRAME_R + 2}
              fill="none"
              stroke="url(#s05-neon)"
              strokeWidth={4}
              strokeDasharray={perim}
              strokeDashoffset={perim * (1 - drawP)}
            />
          </svg>

          {/* Converging ground shadow beneath the dropping glass frame */}
          <div
            style={{
              position: 'absolute',
              inset: 16,
              borderRadius: FRAME_R,
              background: 'rgba(0,0,0,0.85)',
              filter: `blur(${(18 + air * 52).toFixed(1)}px)`,
              transform: `translateZ(-24px) translateY(${(18 + air * 52).toFixed(1)}px) scale(${(1 + air * 0.08).toFixed(3)})`,
              opacity: softShadowOpacity * ramp(f, 8, 16, EASE.out),
            }}
          />

          {/* Unison-dropping UI surface + badge */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: FRAME_R,
              overflow: 'hidden',
              background: '#0a0b0f',
              transform: `translateZ(${zHeight.toFixed(1)}px) scale(${landScale.toFixed(4)})`,
              opacity: ramp(f, 10, 14, EASE.out),
              boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.16)',
            }}
          >
            <OffthreadVideo
              src={staticFile('footage/04_clickthrough_code.mp4')}
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            {/* Bottom-right Q11 badge inside the same unison-dropping plane (clears Rust code header) */}
            <div
              style={{
                position: 'absolute',
                right: 32,
                bottom: 26,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 14,
                padding: '10px 22px',
                borderRadius: 999,
                background: 'rgba(9, 9, 11, 0.84)',
                boxShadow: `inset 0 0 0 1.5px ${accent}99`,
                fontFamily: TOKENS.fontMono,
                fontSize: 32,
                fontWeight: 600,
                color: TOKENS.ink,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  background: accent,
                  boxShadow: `0 0 10px ${accent}`,
                }}
              />
              <span>{badge}</span>
              <span style={{ color: TOKENS.inkMuted, fontWeight: 500 }}>· {sub}</span>
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
