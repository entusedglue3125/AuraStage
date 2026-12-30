// Shot 07 — circle-match-iris (adapted from demos/transition/circle-match-iris/)
// Opens on Beat 50 (Slam #2 — chorus peak): concentric glowing iris expands straight out of
// the turntable spindle center (960, 488) revealing real 05_standby_vinyl.mp4 (33 1/3 RPM),
// followed by precision SVG arc sweep and calm slow push-in.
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

export const SCENE07_STANDBY_DEFAULTS = {
  rpmLabel: '33⅓ RPM · SYNCED',
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

// Exact spindle center matching public/stills/05_standby_vinyl.png
const CX = 960;
const CY = 468;

export const Scene07StandBy: React.FC<Partial<typeof SCENE07_STANDBY_DEFAULTS> & { duration?: number }> = ({
  rpmLabel = SCENE07_STANDBY_DEFAULTS.rpmLabel,
  accent = SCENE07_STANDBY_DEFAULTS.accent,
  accent2 = SCENE07_STANDBY_DEFAULTS.accent2,
  duration = 147,
}) => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

  // Iris opens smoothly out from spindle center: 0 -> 1320px covering full 1920x1080 corners
  const ringExpand = ramp(f, 0, 22, EASE.snappy);
  const irisExpand = ramp(f, 6, 30, bezier(0.62, 0, 0.32, 1));
  const irisRadius = 52 + 245 * ringExpand + 1180 * irisExpand;

  // Decorative vinyl-concentric arc sweep that follows the iris before gracefully fading
  const arcSweep = ramp(f, 8, 56, bezier(0.4, 0, 0.12, 1));
  const arcR = 290;
  const circ = 2 * Math.PI * arcR;
  const ringOp = interpolate(f, [0, 8, 72, 92], [0.95, 0.9, 0.72, 0], clamp);

  // Subtle keynote push-in over full shot
  const push = 1 + 0.032 * ramp(f, 0, duration, EASE.smooth);
  const pillP = ramp(f, 34, 16, EASE.out);

  return (
    <AbsoluteFill style={{ background: TOKENS.bgDeep, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.8} accentX={0.5} accentY={0.44} accent2X={0.5} accent2Y={0.44} />

      {/* Iris-masked real 33 1/3 RPM StandBy footage */}
      <AbsoluteFill
        style={{
          clipPath: `circle(${irisRadius.toFixed(1)}px at ${CX}px ${CY}px)`,
          WebkitClipPath: `circle(${irisRadius.toFixed(1)}px at ${CX}px ${CY}px)`,
        }}
      >
        <OffthreadVideo
          src={staticFile('footage/05_standby_vinyl.mp4')}
          muted
          style={{
            width: 1920,
            height: 1080,
            objectFit: 'cover',
            transform: `scale(${push.toFixed(4)})`,
            transformOrigin: `${CX}px ${CY}px`,
          }}
        />
        {/* Subtle bottom contrast gradient so Q11 caption reads razor-sharp */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 220,
            background: 'linear-gradient(180deg, rgba(9,9,11,0) 0%, rgba(9,9,11,0.58) 100%)',
            pointerEvents: 'none',
          }}
        />
      </AbsoluteFill>

      {/* Concentric glowing match-cut ring around the spindle */}
      {ringOp > 0.01 ? (
        <svg
          width={1920}
          height={1080}
          viewBox="0 0 1920 1080"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: ringOp }}
        >
          <defs>
            <linearGradient id="s07-ring" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={accent} />
              <stop offset="100%" stopColor={accent2} />
            </linearGradient>
          </defs>
          {/* Expanding lip ring locked to iris edge during open */}
          {irisRadius < 1200 ? (
            <circle
              cx={CX}
              cy={CY}
              r={irisRadius}
              fill="none"
              stroke="url(#s07-ring)"
              strokeWidth={10}
              opacity={interpolate(irisRadius, [52, 400, 1200], [1, 0.85, 0], clamp)}
            />
          ) : null}
          {/* Thin concentric progress arc synced to vinyl rotation */}
          <circle
            cx={CX}
            cy={CY}
            r={arcR}
            fill="none"
            stroke="url(#s07-ring)"
            strokeWidth={5}
            strokeDasharray={`${(arcSweep * circ).toFixed(1)} ${circ.toFixed(1)}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${CX} ${CY})`}
          />
        </svg>
      ) : null}

      {/* Top-right Q11 mode pill */}
      <div
        style={{
          position: 'absolute',
          right: 48,
          top: 44,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 22px',
          borderRadius: 999,
          background: 'rgba(9, 9, 11, 0.78)',
          boxShadow: `inset 0 0 0 1.5px ${accent}99`,
          fontFamily: TOKENS.fontMono,
          fontSize: 32,
          fontWeight: 600,
          color: TOKENS.ink,
          opacity: pillP,
          transform: `translateY(${((1 - pillP) * -10).toFixed(1)}px)`,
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
        <span>{rpmLabel}</span>
      </div>
    </AbsoluteFill>
  );
};
