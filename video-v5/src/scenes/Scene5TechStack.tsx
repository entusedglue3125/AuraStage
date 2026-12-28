import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import { AmbientObsidian, Camera25D, ReactiveEdgeGlow } from '@contracts/motion-primitives';

const SC = getScene('scene5_tech_stack');
const DUR = SC.duration_frames;
const F_P1 = Math.max(0, sfxCues.s5_pill_1.frame - SC.start_frame);
const F_P2 = Math.max(F_P1 + 18, sfxCues.s5_pill_2.frame - SC.start_frame);
const F_M2 = Math.max(F_P2 + 38, sfxCues.s5_pause_click.frame - SC.start_frame - 10);
const F_M3 = Math.max(F_M2 + 78, sfxCues.s5_bass_spike.frame - SC.start_frame - 4);

/**
 * Scene 5: STRICTLY 3 SIMPLE MOTIONS — ZERO JARGON
 * - Motion 1: Twin glass pills drop ("Native Speed" · "Instant Sync")
 * - Motion 2: Single angled dark card flips to Paused ("0% CPU on Pause" · "No Mic Needed")
 * - Motion 3: Single glowing waveform spikes on bass hit ("Sound Into Light") -> seamless zoom cut
 */
export const Scene5TechStack: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Motion 1 springs
  const p1 = spring({ frame: Math.max(0, frame - F_P1), fps, config: SPRINGS.punch });
  const p2 = spring({ frame: Math.max(0, frame - F_P2), fps, config: SPRINGS.punch });

  // Motion 2 card flip -> paused & meter snaps to 0%
  const m2Local = Math.max(0, frame - F_M2);
  const flipP = spring({ frame: Math.max(0, m2Local - 10), fps, config: SPRINGS.snappy });
  const meterVal = interpolate(m2Local, [10, 26], [68, 0], { ...CLAMP, easing: EASING.expoOut });

  // Motion 3 single bass waveform spike -> seamless zoom cut into Outro logo
  const m3Local = Math.max(0, frame - F_M3);
  const spikeEnv = frame >= F_M3 ? Math.exp(-m3Local * 0.042) * 0.85 + 0.25 : 0;
  const zoomOutT = interpolate(frame, [DUR - 20, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const zoomScale = interpolate(zoomOutT, [0, 1], [1, 1.48]);
  const zoomBlur = interpolate(zoomOutT, [0, 1], [0, 12]);

  // Build clean dual-tone SVG waveform paths
  const ptsVolt: string[] = [];
  const ptsIce: string[] = [];
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = 180 + u * 1560;
    const bell = Math.sin(u * Math.PI);
    const yV = 540 - Math.sin(u * Math.PI * 6 - m3Local * 0.28) * 195 * bell * spikeEnv;
    const yI = 540 - Math.cos(u * Math.PI * 9 - m3Local * 0.34) * 115 * bell * spikeEnv;
    ptsVolt.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yV.toFixed(1)}`);
    ptsIce.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yI.toFixed(1)}`);
  }

  return (
    <AmbientObsidian voltAlpha={frame >= F_M3 ? 0.16 : 0.09} iceAlpha={frame >= F_M3 ? 0.16 : 0.11}>
      {/* Motion 1: Twin Glass Pills */}
      {frame < F_M2 + 2 && (
        <AbsoluteFill style={{ opacity: interpolate(frame, [F_M2 - 6, F_M2 + 2], [1, 0], CLAMP) }}>
          <Camera25D rotateX={4}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 44 }}>
              {/* Pill 1: Native Speed */}
              <div
                style={{
                  padding: '38px 66px',
                  borderRadius: 999,
                  background: 'linear-gradient(155deg, rgba(28,28,36,0.92), rgba(16,16,22,0.88))',
                  border: `1.5px solid rgba(198,255,0,0.55)`,
                  boxShadow: `0 30px 80px rgba(0,0,0,0.78), 0 0 48px ${COLORS.voltDim}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  transform: `translate3d(0, ${interpolate(p1, [0, 1], [-180, 0])}px, 0) scale(${interpolate(p1, [0, 1], [0.86, 1])})`,
                  opacity: interpolate(frame - F_P1, [0, 5], [0, 1], CLAMP),
                }}
              >
                <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: COLORS.volt, boxShadow: `0 0 22px ${COLORS.volt}` }} />
                <span style={{ fontFamily: FONTS.display, fontSize: 56, fontWeight: 900, letterSpacing: '-0.03em', color: COLORS.white }}>
                  Native Speed
                </span>
              </div>

              {/* Pill 2: Instant Sync */}
              <div
                style={{
                  padding: '38px 66px',
                  borderRadius: 999,
                  background: 'linear-gradient(155deg, rgba(28,28,36,0.92), rgba(16,16,22,0.88))',
                  border: `1.5px solid rgba(56,189,248,0.55)`,
                  boxShadow: `0 30px 80px rgba(0,0,0,0.78), 0 0 48px ${COLORS.iceDim}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  transform: `translate3d(0, ${interpolate(p2, [0, 1], [-180, 0])}px, 0) scale(${interpolate(p2, [0, 1], [0.86, 1])})`,
                  opacity: interpolate(frame - F_P2, [0, 5], [0, 1], CLAMP),
                }}
              >
                <div style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: COLORS.ice, boxShadow: `0 0 22px ${COLORS.ice}` }} />
                <span style={{ fontFamily: FONTS.display, fontSize: 56, fontWeight: 900, letterSpacing: '-0.03em', color: COLORS.white }}>
                  Instant Sync
                </span>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Motion 2: Single Angled Dark Card Flips to Paused ("0% CPU on Pause" · "No Mic Needed") */}
      {frame >= F_M2 && frame < F_M3 + 2 && (
        <AbsoluteFill style={{ opacity: interpolate(frame, [F_M3 - 6, F_M3 + 2], [1, 0], CLAMP) }}>
          <Camera25D rotateX={6} rotateY={interpolate(flipP, [0, 1], [-10, 6])}>
            <div
              style={{
                width: 900,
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
                <div style={{ padding: '12px 26px', borderRadius: 999, backgroundColor: meterVal < 5 ? COLORS.volt : '#272732', color: meterVal < 5 ? COLORS.inkOnVolt : COLORS.white, fontFamily: FONTS.mono, fontSize: 18, fontWeight: 800 }}>
                  {meterVal < 5 ? 'PAUSED' : 'ACTIVE'}
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 64, fontWeight: 800, color: meterVal < 5 ? COLORS.volt : COLORS.iceLight }}>
                  {Math.round(meterVal)}%
                </div>
              </div>

              {/* Clean minimalist meter bar */}
              <div style={{ width: '100%', height: 22, borderRadius: 11, backgroundColor: '#23232D', overflow: 'hidden' }}>
                <div style={{ width: `${meterVal}%`, height: '100%', borderRadius: 11, background: `linear-gradient(90deg, ${COLORS.ice}, ${COLORS.volt})` }} />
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

      {/* Motion 3: Single Glowing Bass Waveform Spike -> Seamless Zoom Cut */}
      {frame >= F_M3 && (
        <AbsoluteFill>
          <Camera25D scale={zoomScale} blurPx={zoomBlur}>
            <div style={{ position: 'relative', width: 1920, height: 1080, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
                <path
                  d={ptsIce.join(' ')}
                  fill="none"
                  stroke={COLORS.ice}
                  strokeWidth={6}
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 22px ${COLORS.ice})` }}
                />
                <path
                  d={ptsVolt.join(' ')}
                  fill="none"
                  stroke={COLORS.volt}
                  strokeWidth={8}
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 28px ${COLORS.volt})` }}
                />
              </svg>
              <div
                style={{
                  position: 'absolute',
                  top: 220,
                  fontFamily: FONTS.display,
                  fontSize: 98,
                  fontWeight: 900,
                  letterSpacing: '-0.04em',
                  color: COLORS.white,
                  textShadow: `0 0 50px ${COLORS.voltDim}`,
                }}
              >
                Sound Into <span style={{ color: COLORS.volt }}>Light</span>
              </div>
            </div>
          </Camera25D>
          <ReactiveEdgeGlow intensity={Math.exp(-m3Local * 0.08) * 0.9} />
        </AbsoluteFill>
      )}
    </AmbientObsidian>
  );
};
