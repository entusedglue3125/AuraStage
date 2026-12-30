import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SFX_CUES, SPRINGS, getScene } from '../../contracts/design-tokens';
import { EditorialCard, FootagePlate } from '../../contracts/motion-primitives';

/* Scene 5 — Simplified 3-Motion Tech Stack (VO-locked to Zero / Just!) */
export const Scene5TechStack: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s5 = getScene('scene5_tech_stack');
  const f0 = s5.start_frame;

  const fPause = Math.max(48, SFX_CUES.s5_pause_click.frame - f0);
  const fWave = Math.max(fPause + 60, SFX_CUES.s5_bass_spike.frame - f0);
  const waveDur = Math.max(40, s5.duration_frames - fWave);

  const m2Local = frame - fPause;
  const m2TextIn = spring({ frame: Math.max(0, m2Local - 6), fps, config: SPRINGS.snappy });

  const m3Local = frame - fWave;
  const spikeEnv =
    m3Local >= 0
      ? Math.exp(-Math.max(0, m3Local - 10) * 0.018) * interpolate(m3Local, [0, 12], [0.22, 1], CLAMP)
      : 0;
  const m3TextIn = spring({ frame: Math.max(0, m3Local - 4), fps, config: SPRINGS.snappy });
  const m3ZoomOut = interpolate(m3Local, [waveDur - 24, waveDur], [1, 1.38], { ...CLAMP, easing: EASING.sharpIn });
  const m3Fade = interpolate(m3Local, [waveDur - 18, waveDur], [1, 0], CLAMP);

  const bars = 56;
  const barEls = Array.from({ length: bars }, (_, idx) => {
    const center = (bars - 1) / 2;
    const dist = Math.abs(idx - center) / center;
    const env = Math.pow(1 - dist, 1.6);
    const wave =
      0.16 +
      0.84 * Math.abs(Math.sin(idx * 0.52 + m3Local * 0.13)) * env * (0.28 + spikeEnv * 1.05);
    const h = Math.max(10, Math.round(wave * 290));
    const x = 140 + idx * 29.3;
    return (
      <rect
        key={idx}
        x={x}
        y={540 - h / 2}
        width={12}
        height={h}
        rx={6}
        fill={dist < 0.3 ? COLORS.white : `rgba(250,250,252,${(0.30 + env * 0.56).toFixed(2)})`}
      />
    );
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <EditorialCard
        primary="Native Speed."
        secondary="Instant Sync."
        mode="light"
        fontSize={122}
        startFrame={0}
        durationFrames={fPause + 2}
      />

      <Sequence from={fPause} durationInFrames={fWave - fPause + 2}>
        <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
          <FootagePlate
            src="07_pause_idle.mp4"
            startFrom={24}
            scaleFrom={1.24}
            scaleTo={1.36}
            durationFrames={fWave - fPause + 2}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(180deg, rgba(9,9,11,0.16) 0%, rgba(9,9,11,0.06) 55%, rgba(9,9,11,0.88) 100%)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 108,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'center',
              gap: 24,
              transform: `translate3d(0, ${interpolate(m2TextIn, [0, 1], [32, 0])}px, 0)`,
              opacity: interpolate(m2TextIn, [0, 0.4], [0, 1], CLAMP),
            }}
          >
            <span style={{ fontFamily: FONTS.display, fontSize: 66, fontWeight: 900, letterSpacing: '-0.04em', color: COLORS.white }}>
              0% CPU on Pause
            </span>
            <span style={{ fontFamily: FONTS.serif, fontStyle: 'italic', fontSize: 40, color: COLORS.muted }}>
              · No Mic Needed
            </span>
          </div>
        </AbsoluteFill>
      </Sequence>

      {frame >= fWave && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.bg,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: m3Fade,
            transform: `scale(${m3ZoomOut})`,
            transformOrigin: 'center center',
          }}
        >
          <div
            style={{
              position: 'relative',
              zIndex: 4,
              fontFamily: FONTS.display,
              fontSize: 108,
              fontWeight: 900,
              letterSpacing: '-0.045em',
              color: COLORS.white,
              marginBottom: 260,
              transform: `scale(${interpolate(m3TextIn, [0, 1], [0.93, 1.0])})`,
              opacity: interpolate(m3TextIn, [0, 0.35], [0, 1], CLAMP),
            }}
          >
            Sound Into Light
          </div>
          <svg
            width={1920}
            height={1080}
            viewBox="0 0 1920 1080"
            style={{ position: 'absolute', inset: 0, transform: 'translate3d(0, 72px, 0)', opacity: 0.94 }}
          >
            {barEls}
          </svg>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
