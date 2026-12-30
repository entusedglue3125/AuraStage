// Shot 04 — quad-split-parallel-scenes (adapted from demos/rhythm/quad-split-parallel-scenes/)
// Hard-cut 2x2 grid on Beat 24, staggered entrances (0/5/10/15f), all four 4.0s 60fps captures
// played at playbackRate=0.70 so every quadrant stays continuously alive across 5.9s (zero freeze!).
import React from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE04_QUAD_DEFAULTS = {
  labelTL: 'CODESTYLE',
  labelTR: 'STARS',
  labelBL: 'MESSAGES',
  labelBR: 'BIG WORDS',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

interface QuadSpec {
  src: string;
  label: string;
  cue: number;
  pulseAt: number;
  tint: string;
  zoomFrom: number;
  zoomTo: number;
}

export const Scene04QuadWorlds: React.FC<Partial<typeof SCENE04_QUAD_DEFAULTS> & { duration?: number }> = ({
  labelTL = SCENE04_QUAD_DEFAULTS.labelTL,
  labelTR = SCENE04_QUAD_DEFAULTS.labelTR,
  labelBL = SCENE04_QUAD_DEFAULTS.labelBL,
  labelBR = SCENE04_QUAD_DEFAULTS.labelBR,
  accent = SCENE04_QUAD_DEFAULTS.accent,
  accent2 = SCENE04_QUAD_DEFAULTS.accent2,
  duration = 177,
}) => {
  const f = useCurrentFrame();

  // Staggered cues (>=3f apart, zero simultaneous heavy beats)
  const quads: QuadSpec[] = [
    { src: 'footage/03a_terminal.mp4', label: labelTL, cue: 0, pulseAt: 76, tint: accent, zoomFrom: 1.02, zoomTo: 1.12 },
    { src: 'footage/03b_starmap.mp4', label: labelTR, cue: 5, pulseAt: 91, tint: '#38bdf8', zoomFrom: 1.02, zoomTo: 1.11 },
    { src: 'footage/03c_messages.mp4', label: labelBL, cue: 10, pulseAt: 106, tint: '#3b82f6', zoomFrom: 1.05, zoomTo: 1.18 },
    { src: 'footage/03d_stage.mp4', label: labelBR, cue: 15, pulseAt: 121, tint: accent2, zoomFrom: 1.00, zoomTo: 1.09 },
  ];

  const PAD = 28;
  const GAP = 16;
  const CELL_W = (1920 - PAD * 2 - GAP) / 2;
  const CELL_H = (1080 - PAD * 2 - GAP - 72) / 2; // reserve space cleanly for bottom caption

  return (
    <AbsoluteFill style={{ background: TOKENS.bgDeep, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: PAD,
          top: PAD,
          width: 1920 - PAD * 2,
          height: 1080 - PAD * 2 - 72,
          display: 'grid',
          gridTemplateColumns: `${CELL_W}px ${CELL_W}px`,
          gridTemplateRows: `${CELL_H}px ${CELL_H}px`,
          gap: GAP,
        }}
      >
        {quads.map((q, idx) => {
          const enter = ramp(f, q.cue, 12, EASE.overshoot);
          const zoomP = ramp(f, q.cue, duration - 28, EASE.smooth);
          const scale = q.zoomFrom + (q.zoomTo - q.zoomFrom) * zoomP;
          // Brief staggered focus highlight pulse (one beat per quadrant, subtle rim only)
          const pulse =
            f >= q.pulseAt && f <= q.pulseAt + 14
              ? Math.sin(((f - q.pulseAt) / 14) * Math.PI)
              : 0;
          const badgeP = ramp(f, q.cue + 8, 12, EASE.out);

          return (
            <div
              key={q.src}
              style={{
                position: 'relative',
                width: CELL_W,
                height: CELL_H,
                borderRadius: 22,
                overflow: 'hidden',
                background: '#0c0d12',
                opacity: ramp(f, q.cue, 6, EASE.out),
                transform: `scale(${(0.92 + 0.08 * enter).toFixed(4)})`,
                boxShadow:
                  pulse > 0.02
                    ? `0 0 0 ${2 + pulse * 2}px ${q.tint}, 0 22px 48px -14px rgba(0,0,0,0.85)`
                    : 'inset 0 0 0 1px rgba(255,255,255,0.12), 0 18px 40px -14px rgba(0,0,0,0.75)',
              }}
            >
              <OffthreadVideo
                src={staticFile(q.src)}
                muted
                playbackRate={0.7}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `scale(${scale.toFixed(4)})`,
                  transformOrigin: idx === 2 ? '68% 54%' : '50% 50%',
                }}
              />
              {/* Top-left Q11-compliant mode pill (>=32px) */}
              <div
                style={{
                  position: 'absolute',
                  left: 22,
                  top: 20,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '8px 20px',
                  borderRadius: 999,
                  background: 'rgba(9, 9, 11, 0.80)',
                  boxShadow: `inset 0 0 0 1.5px ${q.tint}88, 0 8px 24px rgba(0,0,0,0.55)`,
                  fontFamily: TOKENS.fontMono,
                  fontSize: 32,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  color: TOKENS.ink,
                  opacity: badgeP,
                  transform: `translateY(${((1 - badgeP) * -10).toFixed(1)}px)`,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: q.tint,
                    boxShadow: `0 0 10px ${q.tint}`,
                  }}
                />
                <span>{q.label}</span>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
