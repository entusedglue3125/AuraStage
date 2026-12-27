import React from 'react';
import { AbsoluteFill, Img, spring, staticFile, useCurrentFrame } from 'remotion';
import { FONTS, ObsidianBackdrop, ScanLineSweep, TagPill } from '../components/MotionPrimitives';
import { COLORS, FPS, beatPulse, clamp01, easeOutCubic, mix, ramp } from '../theme';

/**
 * Act 2 — Brand Grid Reveal (ShotCraft `BrandFrameSnap` geometry adapted to Verse obsidian tokens)
 * Beats 10..20 (300 frames = 5.0s)
 */
export const Act2BrandReveal: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..300
  const globalFrame = globalStart + f;
  const pulse = beatPulse(globalFrame);

  // 1. Dashed architectural alignment guide lines draw in immediately (0..26f)
  const guideDraw = ramp(f, 0, 26, easeOutCubic);

  // 2. Bounding frame snaps tight around logo + wordmark with spring overshoot (10..55f)
  const frameSnap = spring({
    frame: Math.max(0, f - 10),
    fps: FPS,
    config: { damping: 14, stiffness: 220, mass: 0.9 },
  });

  // 3. Corner handles pop out sequentially (22..48f)
  const handleSpr = (i: number) =>
    spring({
      frame: Math.max(0, f - (24 + i * 4)),
      fps: FPS,
      config: { damping: 14, stiffness: 260 },
    });

  // 4. Logo + wordmark spring slam (14..60f)
  const logoSpr = spring({
    frame: Math.max(0, f - 14),
    fps: FPS,
    config: { damping: 15, stiffness: 190 },
  });
  const subSpr = spring({
    frame: Math.max(0, f - 46),
    fps: FPS,
    config: { damping: 17, stiffness: 170 },
  });
  const pillsSpr = spring({
    frame: Math.max(0, f - 92),
    fps: FPS,
    config: { damping: 18, stiffness: 165 },
  });

  // 5. Razor scan-line sweeps across the framed lockup (52..118f)
  const sweep = clamp01((f - 52) / 62);

  // Gentle push-in hold across the final 2 seconds so the brand lockup breathes
  const holdZoom = 1 + ramp(f, 120, 180, easeOutCubic) * 0.035;

  const BOX_W = 1040;
  const BOX_H = 380;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[28, 32]}
        violetPos={[74, 68]}
        cyanPos={[76, 24]}
        intensity={1.15}
        gridOpacity={0.055}
      />

      {/* Dashed Architectural Alignment Guides (full-bleed crosshairs) */}
      <svg
        width={1920}
        height={1080}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.36 * guideDraw }}
      >
        {/* Horizontal framing rails aligned to brand box */}
        <line
          x1={960 - 960 * guideDraw}
          y1={310}
          x2={960 + 960 * guideDraw}
          y2={310}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
          strokeDasharray="8 8"
        />
        <line
          x1={960 - 960 * guideDraw}
          y1={690}
          x2={960 + 960 * guideDraw}
          y2={690}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
          strokeDasharray="8 8"
        />
        {/* Vertical framing rails */}
        <line
          x1={440}
          y1={540 - 540 * guideDraw}
          x2={440}
          y2={540 + 540 * guideDraw}
          stroke="rgba(255,85,0,0.55)"
          strokeWidth={1.2}
          strokeDasharray="8 8"
        />
        <line
          x1={1480}
          y1={540 - 540 * guideDraw}
          x2={1480}
          y2={540 + 540 * guideDraw}
          stroke="rgba(0,240,255,0.55)"
          strokeWidth={1.2}
          strokeDasharray="8 8"
        />
      </svg>

      {/* Main Centered Brand Frame Snap Container */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${holdZoom.toFixed(4)})`,
        }}
      >
        {/* Bounding Frame Box with Corner Handles */}
        <div
          style={{
            position: 'relative',
            width: BOX_W,
            height: BOX_H,
            borderRadius: 28,
            border: `2px solid ${COLORS.ember}`,
            background:
              'linear-gradient(150deg, rgba(20,21,32,0.82) 0%, rgba(8,8,13,0.90) 100%)',
            boxShadow: `0 40px 110px rgba(0,0,0,0.85), 0 0 ${(32 + pulse * 26).toFixed(
              1,
            )}px rgba(255,85,0,0.22), inset 0 1px 0 rgba(255,255,255,0.22)`,
            transform: `scale(${mix(1.18, 1.0, frameSnap).toFixed(4)})`,
            opacity: clamp01(frameSnap * 1.4),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 54,
            padding: '0 64px',
          }}
        >
          {/* Specular Scan-Line Sweep */}
          <ScanLineSweep progress={sweep} color="#FFFFFF" opacity={0.34} />

          {/* Dimension Readout Pill (ShotCraft brand-frame-snap signature) */}
          <div
            style={{
              position: 'absolute',
              top: -18,
              left: 34,
              padding: '4px 14px',
              borderRadius: 999,
              background: COLORS.ember,
              color: '#050507',
              fontFamily: FONTS.mono,
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: '0.1em',
              opacity: handleSpr(0),
              transform: `translate3d(0, ${(1 - handleSpr(0)) * 10}px, 0)`,
            }}
          >
            VERSE · v1.2.3
          </div>

          <div
            style={{
              position: 'absolute',
              bottom: -18,
              right: 34,
              padding: '4px 14px',
              borderRadius: 999,
              background: '#11131C',
              border: `1px solid ${COLORS.cyan}88`,
              color: COLORS.cyan,
              fontFamily: FONTS.mono,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.08em',
              opacity: handleSpr(2),
            }}
          >
            1040 x 380 · AUDIO-REACTIVE STAGE
          </div>

          {/* Four Glowing Corner Selection Handles */}
          {[
            { left: -9, top: -9 },
            { right: -9, top: -9 },
            { left: -9, bottom: -9 },
            { right: -9, bottom: -9 },
          ].map((pos, idx) => {
            const s = handleSpr(idx);
            return (
              <div
                key={idx}
                style={{
                  position: 'absolute',
                  ...pos,
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  background: '#FFFFFF',
                  border: `2.5px solid ${COLORS.ember}`,
                  boxShadow: `0 0 18px ${COLORS.ember}`,
                  transform: `scale(${s.toFixed(3)})`,
                }}
              />
            );
          })}

          {/* Authentic Verse SVG Logo Mark */}
          <div
            style={{
              width: 196,
              height: 196,
              borderRadius: 46,
              overflow: 'hidden',
              flexShrink: 0,
              boxShadow: `0 22px 60px rgba(0,0,0,0.8), 0 0 ${(28 + pulse * 24).toFixed(
                1,
              )}px rgba(255,85,0,0.28)`,
              transform: `scale(${mix(0.74, 1.0, logoSpr).toFixed(4)}) rotate(${mix(
                -8,
                0,
                logoSpr,
              ).toFixed(2)}deg)`,
              opacity: logoSpr,
            }}
          >
            <Img src={staticFile('verse-logo.svg')} style={{ width: '100%', height: '100%' }} />
          </div>

          {/* Typographic Wordmark Lockup */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              opacity: logoSpr,
              transform: `translate3d(${(1 - logoSpr) * 32}px, 0, 0)`,
            }}
          >
            <div
              style={{
                fontFamily: FONTS.sans,
                fontSize: 122,
                fontWeight: 800,
                letterSpacing: '-0.045em',
                lineHeight: 0.94,
                color: COLORS.ink,
              }}
            >
              Verse
            </div>
            <div
              style={{
                marginTop: 12,
                fontFamily: FONTS.serif,
                fontStyle: 'italic',
                fontSize: 52,
                lineHeight: 1.05,
                color: COLORS.emberSoft,
                opacity: subSpr,
                transform: `translate3d(0, ${(1 - subSpr) * 18}px, 0)`,
              }}
            >
              Desktop Lyric Stage
            </div>
          </div>
        </div>

        {/* Payoff Line & Platform Pills below frame */}
        <div
          style={{
            marginTop: 46,
            fontFamily: FONTS.sans,
            fontSize: 30,
            fontWeight: 500,
            color: COLORS.muted,
            letterSpacing: '-0.01em',
            opacity: subSpr,
            transform: `translate3d(0, ${(1 - subSpr) * 20}px, 0)`,
          }}
        >
          Dynamic Notch HUD, 11 synced lyric engines, and StandBy mode — right on your desktop.
        </div>

        <div
          style={{
            marginTop: 28,
            display: 'flex',
            gap: 16,
            opacity: pillsSpr,
            transform: `translate3d(0, ${(1 - pillsSpr) * 18}px, 0)`,
          }}
        >
          <TagPill label="Linux (GTK4)" color={COLORS.ember} active />
          <TagPill label="Windows 10 / 11" color={COLORS.cyan} />
          <TagPill label="MIT Open Source" color={COLORS.violetSoft} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
