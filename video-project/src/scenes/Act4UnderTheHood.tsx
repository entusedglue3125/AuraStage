import React from 'react';
import { AbsoluteFill, OffthreadVideo, spring, staticFile, useCurrentFrame } from 'remotion';
import { FONTS, LiquidGlassCard, ObsidianBackdrop, TagPill } from '../components/MotionPrimitives';
import { ScultaStage3D } from '../components/ScultaStage3D';
import { COLORS, FPS, clamp01, mix } from '../theme';

const METRICS = [
  { value: '10', label: 'RUST CRATES', sub: 'Tokio async daemon', color: COLORS.ember },
  { value: '< 1ms', label: 'WINDOW SYNC', sub: 'BroadcastChannel IPC', color: COLORS.cyan },
  { value: '0%', label: 'IDLE CPU', sub: 'Loopback killed on pause', color: COLORS.green },
  { value: 'ZERO', label: 'MIC ACCESS', sub: 'Sink monitor only', color: COLORS.violetSoft },
];

/**
 * Act 4 — The "Wait, How?" Under-the-Hood Flex
 * Combines:
 *  - Manim 60fps IIR bandpass + Rust/Tokio IPC diagram (left 62%)
 *  - Lemo Opuscar Swiss editorial telemetry grid (top-right 34%)
 *  - Exploded Sculta 3D multi-part hardware rig (bottom-right 34%)
 * Beats 56..72 (480 frames = 8.0s)
 */
export const Act4UnderTheHood: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..480
  const globalFrame = globalStart + f;

  const headSpr = spring({ frame: f, fps: FPS, config: { damping: 17, stiffness: 165 } });
  const manimSpr = spring({ frame: Math.max(0, f - 8), fps: FPS, config: { damping: 18, stiffness: 145 } });
  const rigSpr = spring({ frame: Math.max(0, f - 24), fps: FPS, config: { damping: 18, stiffness: 135 } });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[20, 74]}
        violetPos={[78, 28]}
        cyanPos={[60, 18]}
        intensity={0.95}
        gridOpacity={0.06}
      />

      {/* Lemo Opuscar Swiss Editorial Header Bar */}
      <div
        style={{
          position: 'absolute',
          top: 44,
          left: 68,
          right: 68,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          paddingBottom: 20,
          opacity: headSpr,
          transform: `translate3d(0, ${(1 - headSpr) * -18}px, 0)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 22 }}>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: 15,
              fontWeight: 700,
              color: COLORS.ember,
              letterSpacing: '0.14em',
            }}
          >
            04 / ARCHITECTURE
          </span>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 52,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.ink,
            }}
          >
            Wait, how?
          </span>
          <span
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 52,
              color: COLORS.cyan,
            }}
          >
            Native Rust under the glass.
          </span>
        </div>

        <TagPill label="AURASTAGED · 0600 UNIX SOCKET" color={COLORS.cyan} />
      </div>

      {/* Left 62%: Manim 60fps Programmatic Signal & IPC Flow Video */}
      <LiquidGlassCard
        accentBorder="rgba(0,240,255,0.32)"
        radius={22}
        style={{
          position: 'absolute',
          left: 68,
          top: 154,
          width: 1152,
          height: 856,
          background: '#050507',
          opacity: manimSpr,
          transform: `translate3d(0, ${(1 - manimSpr) * 24}px, 0)`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <div
          style={{
            padding: '16px 24px',
            borderBottom: '1px solid rgba(255,255,255,0.09)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontFamily: FONTS.mono,
            fontSize: 13,
            color: COLORS.muted,
          }}
        >
          <span>MANIM SIGNAL TRACE · crates/aura-beat/src/analyse.rs</span>
          <span style={{ color: COLORS.ember }}>IIR BANDPASS + ADAPTIVE ENVELOPE</span>
        </div>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#050507' }}>
          <OffthreadVideo
            src={staticFile('manim/arch_flow.mp4')}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>

        <div
          style={{
            padding: '14px 24px',
            borderTop: '1px solid rgba(255,255,255,0.09)',
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: FONTS.mono,
            fontSize: 12,
            color: COLORS.subtle,
          }}
        >
          <span>LINUX: GTK4 + WEBKITGTK 6.0 · PIPEWIRE</span>
          <span>WINDOWS: ELECTRON 36 · SMTC + WASAPI</span>
        </div>
      </LiquidGlassCard>

      {/* Right 34% Column: Top Swiss Telemetry Grid + Bottom Exploded Sculta 3D Rig */}
      <div
        style={{
          position: 'absolute',
          right: 68,
          top: 154,
          width: 604,
          height: 856,
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        {/* Lemo Opuscar Swiss 2x2 Telemetry Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 16,
          }}
        >
          {METRICS.map((m, idx) => {
            const spr = spring({
              frame: Math.max(0, f - (18 + idx * 16)),
              fps: FPS,
              config: { damping: 15, stiffness: 190 },
            });
            return (
              <LiquidGlassCard
                key={m.label}
                radius={18}
                accentBorder={`${m.color}44`}
                style={{
                  padding: '20px 22px',
                  opacity: clamp01(spr * 1.4),
                  transform: `translate3d(0, ${(1 - spr) * 24}px, 0) scale(${mix(0.92, 1, spr).toFixed(3)})`,
                }}
              >
                <div
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    color: m.color,
                  }}
                >
                  {m.label}
                </div>
                <div
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 52,
                    fontWeight: 800,
                    letterSpacing: '-0.04em',
                    lineHeight: 1.05,
                    color: COLORS.ink,
                    marginTop: 6,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {m.value}
                </div>
                <div style={{ fontFamily: FONTS.sans, fontSize: 14, color: COLORS.muted, marginTop: 4 }}>
                  {m.sub}
                </div>
              </LiquidGlassCard>
            );
          })}
        </div>

        {/* Bottom-Right: Live Exploded Sculta 3D Multi-Part View */}
        <LiquidGlassCard
          radius={22}
          accentBorder="rgba(255,85,0,0.34)"
          style={{
            flex: 1,
            position: 'relative',
            opacity: rigSpr,
            transform: `translate3d(0, ${(1 - rigSpr) * 26}px, 0)`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 16,
              left: 20,
              right: 20,
              zIndex: 10,
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: FONTS.mono,
              fontSize: 12,
              color: COLORS.muted,
            }}
          >
            <span>EXPLODED LAYERS · SCULTA 3D</span>
            <span style={{ color: COLORS.ember }}>11 NAMED NODES</span>
          </div>

          <ScultaStage3D
            width={604}
            height={470}
            globalFrame={globalFrame}
            localFrame={f}
            mode="exploded"
            cameraZ={6.25}
          />

          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 20,
              right: 20,
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: FONTS.mono,
              fontSize: 11,
              color: COLORS.subtle,
            }}
          >
            <span>NOTCH · RIM · GLASS · CHASSIS</span>
            <span>PLINTH · VINYL DECK</span>
          </div>
        </LiquidGlassCard>
      </div>
    </AbsoluteFill>
  );
};
