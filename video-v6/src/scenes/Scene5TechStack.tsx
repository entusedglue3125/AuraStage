import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import { Camera25D, DynamicThemeBackdrop, ReactiveEdgeGlow } from '@contracts/motion-primitives';

const SC = getScene('scene5_tech_stack');
const DUR = SC.duration_frames;
// ZERO blank frame at 0:42! Motion 1 opens immediately at local frame 0 on bright inverted canvas!
const F_P1 = 0;
const F_P2 = Math.max(18, sfxCues.s5_pill_2.frame - SC.start_frame);
const F_M2 = Math.max(112, sfxCues.s5_pause_click.frame - SC.start_frame - 12);
const F_M3 = Math.max(F_M2 + 88, sfxCues.s5_bass_spike.frame - SC.start_frame - 4);

/**
 * Scene 5: EXACTLY 3 MOTIONS — ZERO JARGON, ZERO BLANK FRAME AT 0:42
 * 1. High-contrast BRIGHT INVERTED canvas + dark spring-drop pills: "Native Speed" · "Instant Sync"
 * 2. Angled 2.5D dark card flips to Paused ("0% CPU on Pause" · "No Mic Needed")
 * 3. Full-width 180-pt Electric Lime / Ice-Blue waveform spike ("Sound Into Light") -> zoom-morphs into Outro logo
 */
export const Scene5TechStack: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const p1 = spring({ frame: frame - F_P1, fps, config: SPRINGS.punch });
  const p2 = spring({ frame: Math.max(0, frame - F_P2), fps, config: SPRINGS.punch });

  const m2Local = Math.max(0, frame - F_M2);
  const flipP = spring({ frame: Math.max(0, m2Local - 10), fps, config: SPRINGS.snappy });
  const meterVal = interpolate(m2Local, [10, 26], [68, 0], { ...CLAMP, easing: EASING.easeOut });

  const m3Local = Math.max(0, frame - F_M3);
  const spikeEnv = frame >= F_M3 ? Math.exp(-m3Local * 0.042) * 0.88 + 0.24 : 0;
  const zoomOutT = interpolate(frame, [DUR - 20, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const zoomScale = interpolate(zoomOutT, [0, 1], [1, 1.48]);
  const zoomBlur = interpolate(zoomOutT, [0, 1], [0, 12]);

  const ptsLime: string[] = [];
  const ptsIce: string[] = [];
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = 140 + u * 1640;
    const bell = Math.sin(u * Math.PI);
    const yV = 540 - Math.sin(u * Math.PI * 6 - m3Local * 0.28) * 205 * bell * spikeEnv;
    const yI = 540 - Math.cos(u * Math.PI * 9 - m3Local * 0.34) * 124 * bell * spikeEnv;
    ptsLime.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yV.toFixed(1)}`);
    ptsIce.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yI.toFixed(1)}`);
  }

  return (
    <DynamicThemeBackdrop theme={THEMES.obsidianLime} boostA={frame >= F_M3 ? 0.14 : 0} boostB={frame >= F_M3 ? 0.14 : 0}>
      {/* Motion 1: High-Contrast Bright Inverted Opener (immediate frame 0 — ZERO blank gap!) */}
      {frame < F_M2 + 2 && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.brightInvert,
            opacity: interpolate(frame, [F_M2 - 6, F_M2 + 2], [1, 0], CLAMP),
            zIndex: 20,
          }}
        >
          <Camera25D rotateX={3} drift={0.03} driftFrames={F_M2}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 38 }}>
              <div style={{ fontFamily: FONTS.mono, fontSize: 18, fontWeight: 700, letterSpacing: '0.24em', color: '#52525B' }}>
                BUILT DIFFERENT
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 40 }}>
                {/* Dark inverted pill 1 */}
                <div
                  style={{
                    padding: '40px 68px',
                    borderRadius: 999,
                    backgroundColor: COLORS.obsidian,
                    boxShadow: '0 28px 70px rgba(9,9,11,0.28)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 24,
                    transform: `translate3d(0, ${interpolate(p1, [0, 1], [-120, 0])}px, 0) scale(${interpolate(p1, [0, 1], [0.90, 1])})`,
                  }}
                >
                  <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: COLORS.lime, boxShadow: `0 0 22px ${COLORS.lime}` }} />
                  <span style={{ fontFamily: FONTS.display, fontSize: 58, fontWeight: 900, letterSpacing: '-0.03em', color: COLORS.white }}>
                    Native Speed
                  </span>
                </div>

                {/* Dark inverted pill 2 */}
                <div
                  style={{
                    padding: '40px 68px',
                    borderRadius: 999,
                    backgroundColor: COLORS.obsidian,
                    boxShadow: '0 28px 70px rgba(9,9,11,0.28)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 24,
                    transform: `translate3d(0, ${interpolate(p2, [0, 1], [-120, 0])}px, 0) scale(${interpolate(p2, [0, 1], [0.90, 1])})`,
                    opacity: interpolate(frame - F_P2, [0, 4], [0, 1], CLAMP),
                  }}
                >
                  <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: COLORS.ice, boxShadow: `0 0 22px ${COLORS.ice}` }} />
                  <span style={{ fontFamily: FONTS.display, fontSize: 58, fontWeight: 900, letterSpacing: '-0.03em', color: COLORS.white }}>
                    Instant Sync
                  </span>
                </div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Motion 2: Single Angled Dark Card Flips to Paused */}
      {frame >= F_M2 && frame < F_M3 + 2 && (
        <AbsoluteFill style={{ opacity: interpolate(frame, [F_M3 - 6, F_M3 + 2], [1, 0], CLAMP), zIndex: 22 }}>
          <Camera25D rotateX={6} rotateY={interpolate(flipP, [0, 1], [-10, 6])} drift={0.03} driftFrames={90}>
            <div
              style={{
                width: 920,
                height: 460,
                borderRadius: 34,
                background: 'linear-gradient(155deg, #1A1A22 0%, #101016 100%)',
                border: `1.5px solid ${COLORS.hairlineBright}`,
                boxShadow: '0 44px 110px rgba(0,0,0,0.88)',
                padding: '54px 66px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transform: `rotateX(${interpolate(flipP, [0, 1], [28, 0])}deg)`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ padding: '12px 26px', borderRadius: 999, backgroundColor: meterVal < 5 ? COLORS.lime : '#272732', color: meterVal < 5 ? COLORS.inkDark : COLORS.white, fontFamily: FONTS.mono, fontSize: 18, fontWeight: 800 }}>
                  {meterVal < 5 ? 'PAUSED' : 'ACTIVE'}
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 64, fontWeight: 800, color: meterVal < 5 ? COLORS.lime : COLORS.iceLight }}>
                  {Math.round(meterVal)}%
                </div>
              </div>

              <div style={{ width: '100%', height: 22, borderRadius: 11, backgroundColor: '#23232D', overflow: 'hidden' }}>
                <div style={{ width: `${meterVal}%`, height: '100%', borderRadius: 11, background: `linear-gradient(90deg, ${COLORS.ice}, ${COLORS.lime})` }} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div style={{ fontFamily: FONTS.display, fontSize: 58, fontWeight: 900, letterSpacing: '-0.03em', color: COLORS.white }}>
                  0% CPU on Pause
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 20, fontWeight: 700, color: COLORS.iceLight }}>
                  No Mic Needed
                </div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Motion 3: Full-Width Reactive Waveform Spike -> Zoom-Morph into Outro Logo */}
      {frame >= F_M3 && (
        <AbsoluteFill style={{ zIndex: 25 }}>
          <Camera25D scale={zoomScale} blurPx={zoomBlur}>
            <div style={{ position: 'relative', width: 1920, height: 1080, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
                <path
                  d={ptsIce.join(' ')}
                  fill="none"
                  stroke={COLORS.ice}
                  strokeWidth={6}
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 24px ${COLORS.ice})` }}
                />
                <path
                  d={ptsLime.join(' ')}
                  fill="none"
                  stroke={COLORS.lime}
                  strokeWidth={8.5}
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 30px ${COLORS.lime})` }}
                />
              </svg>
              <div
                style={{
                  position: 'absolute',
                  top: 214,
                  fontFamily: FONTS.display,
                  fontSize: 102,
                  fontWeight: 900,
                  letterSpacing: '-0.04em',
                  color: COLORS.white,
                  textShadow: `0 0 56px ${COLORS.limeDim}`,
                }}
              >
                Sound Into <span style={{ color: COLORS.lime }}>Light</span>
              </div>
            </div>
          </Camera25D>
          <ReactiveEdgeGlow intensity={Math.exp(-m3Local * 0.08) * 0.9} boost25x />
        </AbsoluteFill>
      )}
    </DynamicThemeBackdrop>
  );
};
