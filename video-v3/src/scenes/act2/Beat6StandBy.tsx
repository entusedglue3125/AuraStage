import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  COLORS,
  EASING,
  FONTS,
  RADIUS,
  SAFE_MARGIN,
  SHADOWS,
  SPRINGS,
  VIDEO,
  syntheticBeatPulse,
} from '../../../contracts/design-tokens';
import {
  AmbientBackdrop,
  CircularOrbitText,
  KeycapPop,
  RippleRing,
  SnappyTextStretch,
} from '../../../contracts/motion-primitives';
import voTimings from '../../../contracts/vo-timings.json';

interface VoWord {
  word: string;
  frame: number;
}

interface VoBeat {
  id: string;
  start_frame: number;
  end_frame: number;
  words: VoWord[];
}

const clampOpts = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const BEAT = (voTimings.beats as VoBeat[]).find((b) => b.id === 'beat6_standby')!;
const DURATION = BEAT.end_frame - BEAT.start_frame;

function relWord(token: string, fallback: number, occurrence = 0): number {
  const target = token.toLowerCase();
  let seen = 0;
  for (const w of BEAT.words) {
    const clean = w.word.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (clean === target) {
      if (seen === occurrence) {
        return Math.max(0, w.frame - BEAT.start_frame);
      }
      seen += 1;
    }
  }
  return fallback;
}

const CUES = {
  tapB: relWord('b', relWord('tap', 98)),
  bigCover: relWord('monitor', 175),
  sleeve: relWord('stand', 232),
  split: relWord('deck', 262),
  turntable: relWord('vinyl', 319),
  tonearmDrops: 276, // 45.20s needle drop foley = 45.20*60 - 2436 = 276!
  play: 298,
};

const COVER = staticFile('fresh/starlight-odyssey-cover.png');
const WIPE_FRAMES = 9;

/* ── Opaque clipPath wipe: strictly prevents double-clock ghosting ─────────── */
interface OpaqueModeProps {
  startFrame: number;
  endFrame: number;
  disableWipe?: boolean;
  children: React.ReactNode;
}

const OpaqueMode: React.FC<OpaqueModeProps> = ({
  startFrame,
  endFrame,
  disableWipe = false,
  children,
}) => {
  const frame = useCurrentFrame();
  if (frame < startFrame || frame >= endFrame + WIPE_FRAMES) {
    return null;
  }

  const t = disableWipe
    ? 1
    : interpolate(frame - startFrame, [0, WIPE_FRAMES], [0, 1], {
        ...clampOpts,
        easing: EASING.dramaticInOut,
      });

  const clipPath = disableWipe ? 'inset(0% 0% 0% 0%)' : `inset(0% 0% 0% ${(1 - t) * 100}%)`;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: 'oklch(0.130 0.006 250.0)',
        clipPath,
        WebkitClipPath: clipPath,
        overflow: 'hidden',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

/* ── Shared single unified clock header (exactly 1 clock per mounted mode) ── */
const ModeHeader: React.FC<{ modePill: string; subMeta?: string }> = ({ modePill, subMeta }) => (
  <div
    style={{
      position: 'absolute',
      left: SAFE_MARGIN.x,
      right: SAFE_MARGIN.x,
      top: 58,
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      zIndex: 30,
    }}
  >
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span
        style={{
          fontFamily: FONTS.mono,
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: '0.16em',
          color: COLORS.text.muted,
          textTransform: 'uppercase',
        }}
      >
        SAT, DEC 26
      </span>
      <span
        style={{
          fontFamily: FONTS.display,
          fontSize: 58,
          fontWeight: 800,
          color: COLORS.text.pure,
          letterSpacing: '-0.03em',
          lineHeight: 0.96,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        03:42
      </span>
      {subMeta ? (
        <span
          style={{
            marginTop: 4,
            fontFamily: FONTS.mono,
            fontSize: 14,
            fontWeight: 600,
            color: COLORS.accent.ember,
            letterSpacing: '0.08em',
          }}
        >
          {subMeta}
        </span>
      ) : null}
    </div>

    <div
      style={{
        padding: '10px 20px',
        borderRadius: RADIUS.pill,
        backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.080)',
        border: '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.160)',
        fontFamily: FONTS.mono,
        fontSize: 15,
        fontWeight: 700,
        letterSpacing: '0.1em',
        color: COLORS.text.primary,
        textTransform: 'uppercase',
      }}
    >
      {modePill}
    </div>
  </div>
);

/* ── Intro: Tap B -> StandBy activation ───────────────────────────────────── */
const StandbyIntro: React.FC = () => {
  const frame = useCurrentFrame();
  const isPressed = frame >= CUES.tapB;

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor={COLORS.accent.ember}
      tertiaryColor="oklch(0.278 0.012 250.0)"
      glowOpacity={isPressed ? 0.3 : 0.14}
    >
      <RippleRing
        x={960}
        y={490}
        startFrame={CUES.tapB}
        durationFrames={42}
        maxRadius={340}
        color={COLORS.accent.ember}
        strokeWidth={3}
        rings={3}
      />

      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 38,
        }}
      >
        <KeycapPop
          label="B"
          sublabel="StandBy"
          enterFrame={8}
          pressFrame={CUES.tapB}
          accentColor={COLORS.accent.ember}
          size="lg"
        />

        <SnappyTextStretch
          text="STANDBY MODE"
          startFrame={CUES.tapB + 12}
          durationFrames={22}
          staggerFrames={6}
          fontSize={96}
          fontWeight={900}
          letterSpacing="-0.04em"
        />

        <div
          style={{
            fontFamily: FONTS.mono,
            fontSize: 20,
            fontWeight: 600,
            letterSpacing: '0.14em',
            color: COLORS.text.muted,
            textTransform: 'uppercase',
            opacity: interpolate(frame - (CUES.tapB + 26), [0, 14], [0, 1], clampOpts),
          }}
        >
          Cover · Vinyl Sleeve · Split · Turntable
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Mode 1: Big Cover ────────────────────────────────────────────────────── */
const BigCoverMode: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bass = syntheticBeatPulse(frame, VIDEO.bpm);
  const enter = spring({
    frame: Math.max(0, frame - CUES.bigCover),
    fps,
    config: SPRINGS.snappy,
  });

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor={COLORS.accent.ember}
      tertiaryColor={COLORS.accent.pink}
      glowOpacity={0.34 + bass * 0.1}
    >
      <ModeHeader modePill="1 · BIG COVER" />
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 28,
          paddingTop: 48,
        }}
      >
        <div
          style={{
            width: 540,
            height: 540,
            borderRadius: 32,
            overflow: 'hidden',
            border: '3px solid oklab(1.0000 -0.0000 -0.0000 / 0.200)',
            boxShadow: `0 36px 96px oklab(0.1100 -0.0021 -0.0056 / 0.820), 0 0 ${70 + bass * 40}px oklab(0.4875 -0.0181 -0.1388 / 0.450)`,
            transform: `scale(${interpolate(enter, [0, 1], [0.9, 1]) + bass * 0.02})`,
          }}
        >
          <Img src={COVER} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>

        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: FONTS.display, fontSize: 44, fontWeight: 800, color: COLORS.text.pure }}>
            Starlight Odyssey
          </div>
          <div style={{ fontFamily: FONTS.sans, fontSize: 24, fontWeight: 500, color: COLORS.text.secondary }}>
            Aura Ensemble · Cosmic Horizons
          </div>
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Mode 3: Vinyl Sleeve (square jacket + LP sliding halfway out right) ──── */
const VinylSleeveMode: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.sleeve);
  const slideOut = interpolate(local, [4, 24], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });
  const lpAngle = local * 2.2;

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.ember}
      secondaryColor={COLORS.accent.violet}
      tertiaryColor="oklch(0.278 0.012 250.0)"
      glowOpacity={0.28}
    >
      <ModeHeader modePill="3 · VINYL SLEEVE" />
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 40,
        }}
      >
        <div style={{ position: 'relative', width: 780, height: 500 }}>
          {/* Grooved black vinyl LP sliding halfway out to the right */}
          <div
            style={{
              position: 'absolute',
              left: 160 + slideOut * 220,
              top: 12,
              width: 476,
              height: 476,
              borderRadius: '50%',
              background:
                'repeating-radial-gradient(circle at center in oklab, oklch(0.155 0.010 250.0) 0px, oklch(0.155 0.010 250.0) 4px, oklch(0.224 0.010 250.0) 5px, oklch(0.165 0.010 250.0) 7px)',
              boxShadow: '0 28px 70px oklab(0.1100 -0.0021 -0.0056 / 0.850), inset 0 0 0 2px oklab(1.0000 -0.0000 -0.0000 / 0.080)',
              transform: `rotate(${lpAngle}deg)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Fixed-feel conic sheen */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background:
                  'conic-gradient(from 15deg in oklab, transparent 0deg, oklab(1.0000 -0.0000 -0.0000 / 0.160) 28deg, transparent 62deg, transparent 180deg, oklab(1.0000 -0.0000 -0.0000 / 0.120) 210deg, transparent 248deg)',
              }}
            />
            {/* Ember center label */}
            <div
              style={{
                width: 174,
                height: 174,
                borderRadius: '50%',
                backgroundColor: COLORS.accent.ember,
                boxShadow: 'inset 0 0 0 10px oklch(0.210 0.010 250.0)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  backgroundColor: 'oklch(0.130 0.006 250.0)',
                  border: '2px solid oklab(1.0000 -0.0000 -0.0000 / 0.350)',
                }}
              />
            </div>
          </div>

          {/* Square cardboard album jacket */}
          <div
            style={{
              position: 'absolute',
              left: 90 - slideOut * 52,
              top: 0,
              width: 500,
              height: 500,
              borderRadius: 18,
              overflow: 'hidden',
              boxShadow: '26px 26px 76px oklab(0.1100 -0.0021 -0.0056 / 0.880), inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.160)',
            }}
          >
            <Img src={COVER} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            {/* Spine crease specular */}
            <div
              style={{
                position: 'absolute',
                left: 16,
                top: 0,
                bottom: 0,
                width: 4,
                background: 'linear-gradient(90deg in oklab, oklab(0.1100 -0.0021 -0.0056 / 0.550), oklab(1.0000 -0.0000 -0.0000 / 0.140), transparent)',
              }}
            />
          </div>
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Mode 4: Split Lyrics (strictly ONE unified clock!) ───────────────────── */
const SplitLyricsMode: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.split);
  const progress = interpolate(local, [0, 50], [0.42, 0.5], clampOpts);

  const lines = [
    { text: 'Floating through the velvet night', active: false, opacity: 0.34 },
    { text: 'chasing signals in the light', active: true, opacity: 1 },
    { text: 'Harmonies across the stars', active: false, opacity: 0.36 },
    { text: 'distant echoes from afar', active: false, opacity: 0.22 },
  ];

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor="oklch(0.210 0.010 250.0)"
      tertiaryColor={COLORS.accent.ember}
      glowOpacity={0.28}
    >
      <ModeHeader modePill="4 · SPLIT LYRICS" />
      <AbsoluteFill
        style={{
          padding: `140px ${SAFE_MARGIN.x}px ${SAFE_MARGIN.y}px`,
          display: 'grid',
          gridTemplateColumns: '480px 1fr',
          alignItems: 'center',
          gap: 96,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div
            style={{
              width: 430,
              height: 430,
              borderRadius: 28,
              overflow: 'hidden',
              border: '2px solid oklab(1.0000 -0.0000 -0.0000 / 0.180)',
              boxShadow: SHADOWS.cardActive,
            }}
          >
            <Img src={COVER} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontFamily: FONTS.display, fontSize: 38, fontWeight: 800, color: COLORS.text.pure }}>
              Starlight Odyssey
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 22, color: COLORS.text.secondary }}>
              Aura Ensemble
            </div>
          </div>
          <div
            style={{
              width: 430,
              height: 6,
              borderRadius: RADIUS.pill,
              backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress * 100}%`,
                height: '100%',
                borderRadius: RADIUS.pill,
                backgroundColor: COLORS.accent.ember,
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          {lines.map((line) => (
            <div
              key={line.text}
              style={{
                fontFamily: FONTS.display,
                fontSize: line.active ? 56 : 44,
                fontWeight: line.active ? 800 : 600,
                letterSpacing: '-0.025em',
                lineHeight: 1.12,
                color: line.active ? COLORS.text.pure : `oklab(0.9759 -0.0014 -0.0038 / ${line.opacity})`,
                paddingLeft: line.active ? 26 : 0,
                borderLeft: line.active ? `5px solid ${COLORS.accent.ember}` : 'none',
                transform: line.active ? `translate3d(${interpolate(local, [0, 14], [14, 0], clampOpts)}px, 0, 0)` : 'none',
              }}
            >
              {line.text}
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Mode 2: Hero Turntable (articulated tonearm drop + synced spinning LP) ─ */
const TurntableMode: React.FC = () => {
  const frame = useCurrentFrame();
  const bass = syntheticBeatPulse(frame, VIDEO.bpm);
  const local = Math.max(0, frame - CUES.turntable);

  // Tonearm physically swings from rest (-24 deg) onto groove (+12 deg) right as turntable opens toward "needle"
  const dropStart = CUES.turntable + 12;
  const dropEnd = dropStart + 32;
  const armDropT = interpolate(frame, [dropStart, dropEnd], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });
  const armAngle = interpolate(armDropT, [0, 1], [-24, 12]);
  const isPlaying = frame >= dropEnd - 6;

  // Monotonic track-synced platter angle (gentle idle drift -> full 33 1/3 RPM spin)
  const spinElapsed = Math.max(0, frame - (dropStart + 6));
  const discAngle = local * 0.14 + spinElapsed * 3.1;

  // Subtle stylus landing glint flare right as the needle touches the vinyl
  const glintOpacity = interpolate(frame - (dropEnd - 4), [0, 5, 22], [0, 1, 0], clampOpts);

  // Track position indicator synced monotonically with play state
  const playSec = 84 + spinElapsed / VIDEO.fps;
  const mm = String(Math.floor(playSec / 60)).padStart(2, '0');
  const ss = String(Math.floor(playSec % 60)).padStart(2, '0');

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.ember}
      secondaryColor={COLORS.accent.violet}
      tertiaryColor="oklch(0.208 0.010 250.0)"
      baseColor="oklch(0.123 0.006 250.0)"
      glowOpacity={0.26 + (isPlaying ? bass * 0.1 : 0)}
    >
      <ModeHeader
        modePill="2 · TURNTABLE"
        subMeta={isPlaying ? `PLAYING · ${mm}:${ss} / 03:30` : 'READY · 33⅓ RPM'}
      />

      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 58,
        }}
      >
        {/* Matte obsidian brushed turntable plinth */}
        <div
          style={{
            position: 'relative',
            width: 1120,
            height: 690,
            borderRadius: 36,
            background: 'linear-gradient(145deg in oklab, oklch(0.245 0.012 250.0) 0%, oklch(0.170 0.010 250.0) 55%, oklch(0.146 0.010 250.0) 100%)',
            boxShadow:
              '0 44px 120px oklab(0.1100 -0.0021 -0.0056 / 0.900), inset 0 1px 0 oklab(1.0000 -0.0000 -0.0000 / 0.220), inset 0 -2px 0 oklab(0.1100 -0.0021 -0.0056 / 0.650)',
          }}
        >
          {/* Continuously rotating circular SVG <textPath> ring wrapping the turntable platter */}
          <div
            style={{
              position: 'absolute',
              left: 96 + 293,
              top: 52 + 293,
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'none',
              zIndex: 14,
            }}
          >
            <CircularOrbitText
              id="standbyTurntableOrbitRing"
              text="STANDBY MODE · PHYSICS VINYL · LIVE TRACK SYNC · STANDBY MODE · PHYSICS VINYL · LIVE TRACK SYNC · STANDBY MODE · PHYSICS VINYL · LIVE TRACK SYNC"
              radius={306}
              fontSize={15}
              letterSpacing="0.21em"
              speedDegPerFrame={0.28}
              opacity={0.92}
            />
          </div>

          {/* Recessed circular platter well */}
          <div
            style={{
              position: 'absolute',
              left: 96,
              top: 52,
              width: 586,
              height: 586,
              borderRadius: '50%',
              backgroundColor: 'oklch(0.116 0.006 250.0)',
              boxShadow: 'inset 0 12px 34px oklab(0.1100 -0.0021 -0.0056 / 0.900), 0 0 0 3px oklab(1.0000 -0.0000 -0.0000 / 0.060)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Spinning grooved vinyl LP */}
            <div
              style={{
                position: 'relative',
                width: 562,
                height: 562,
                borderRadius: '50%',
                background:
                  'repeating-radial-gradient(circle at center in oklab, oklch(0.145 0.010 250.0) 0px, oklch(0.145 0.010 250.0) 3.5px, oklch(0.233 0.010 250.0) 4.5px, oklch(0.160 0.010 250.0) 6.5px)',
                boxShadow: '0 10px 30px oklab(0.1100 -0.0021 -0.0056 / 0.750)',
                transform: `rotate(${discAngle}deg)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* Subtle rotating notch mark to make RPM speed unmistakable */}
              <div
                style={{
                  position: 'absolute',
                  top: 34,
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.220)',
                }}
              />

              {/* Circular album-art center label */}
              <div
                style={{
                  width: 214,
                  height: 214,
                  borderRadius: '50%',
                  overflow: 'hidden',
                  border: `4px solid ${COLORS.accent.ember}`,
                  boxShadow: '0 0 0 8px oklch(0.187 0.010 250.0)',
                  position: 'relative',
                }}
              >
                <Img src={COVER} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>

              {/* Center metallic spindle */}
              <div
                style={{
                  position: 'absolute',
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle at 35% 35% in oklab, oklch(1.000 0.000 250.0), oklch(0.597 0.012 250.0) 60%, oklch(0.252 0.012 250.0))',
                  boxShadow: '0 2px 6px oklab(0.1100 -0.0021 -0.0056 / 0.800)',
                }}
              />
            </div>

            {/* Fixed overhead conic specular light reflection across grooves */}
            <div
              style={{
                position: 'absolute',
                inset: 12,
                borderRadius: '50%',
                background:
                  'conic-gradient(from 25deg in oklab, transparent 0deg, oklab(1.0000 -0.0000 -0.0000 / 0.160) 24deg, transparent 58deg, transparent 182deg, oklab(1.0000 -0.0000 -0.0000 / 0.130) 208deg, transparent 244deg)',
                pointerEvents: 'none',
              }}
            />
          </div>

          {/* Subtle tonearm rest cradle on right deck under rest position (-24 deg) */}
          <div
            style={{
              position: 'absolute',
              left: 790,
              top: 472,
              width: 28,
              height: 16,
              borderRadius: 6,
              backgroundColor: 'oklch(0.279 0.012 250.0)',
              boxShadow: 'inset 0 1px 0 oklab(1.0000 -0.0000 -0.0000 / 0.220), 0 6px 14px oklab(0.1100 -0.0021 -0.0056 / 0.650)',
              zIndex: 8,
            }}
          />

          {/* Articulated Metallic Tonearm Assembly (pivoting around top-right gimbal) */}
          <div
            style={{
              position: 'absolute',
              left: 820,
              top: 140,
              width: 0,
              height: 0,
              zIndex: 20,
            }}
          >
            {/* Gimbal circular base mount */}
            <div
              style={{
                position: 'absolute',
                left: -60,
                top: -60,
                width: 120,
                height: 120,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 30% in oklab, oklch(0.365 0.012 250.0), oklch(0.210 0.010 250.0) 70%, oklch(0.145 0.010 250.0))',
                boxShadow: '0 14px 32px oklab(0.1100 -0.0021 -0.0056 / 0.780), inset 0 1px 0 oklab(1.0000 -0.0000 -0.0000 / 0.280)',
              }}
            />

            {/* Pivoting arm group (-24 deg rest -> +12 deg squarely onto vinyl grooves) */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                transform: `rotate(${armAngle}deg)`,
                transformOrigin: '0px 0px',
              }}
            >
              <svg
                width={380}
                height={520}
                viewBox="-220 -110 380 520"
                fill="none"
                style={{ overflow: 'visible', position: 'absolute', left: -220, top: -110 }}
              >
                <defs>
                  <linearGradient id="armMetal" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="oklch(0.661 0.012 250.0)" />
                    <stop offset="50%" stopColor="oklch(0.968 0.004 250.0)" />
                    <stop offset="100%" stopColor="oklch(0.504 0.012 250.0)" />
                  </linearGradient>
                </defs>

                {/* Shadow under curved S-arm wand */}
                <path
                  d="M 0 -46 L 0 92 C 0 168, -68 198, -118 268"
                  stroke="oklab(0.1100 -0.0021 -0.0056 / 0.580)"
                  strokeWidth={18}
                  strokeLinecap="round"
                  transform="translate(10, 14)"
                />

                {/* Rear counterweight */}
                <rect
                  x={-26}
                  y={-84}
                  width={52}
                  height={44}
                  rx={10}
                  fill="url(#armMetal)"
                  stroke="oklch(0.192 0.010 250.0)"
                  strokeWidth={2}
                />

                {/* Curved metallic S-arm wand */}
                <path
                  d="M 0 -40 L 0 92 C 0 168, -68 198, -118 268"
                  stroke="url(#armMetal)"
                  strokeWidth={13}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Center pivot cap */}
                <circle cx={0} cy={0} r={24} fill="oklch(0.236 0.010 250.0)" stroke="oklch(0.730 0.012 250.0)" strokeWidth={3} />
                <circle cx={0} cy={0} r={8} fill="oklch(0.968 0.004 250.0)" />

                {/* Angled headshell & ember cartridge landing squarely on vinyl grooves */}
                <g transform="translate(-118, 268) rotate(38)">
                  <rect x={-16} y={-8} width={32} height={66} rx={7} fill="oklch(0.214 0.010 250.0)" stroke="oklch(0.714 0.012 250.0)" strokeWidth={2} />
                  <rect x={-11} y={14} width={22} height={34} rx={4} fill={COLORS.accent.ember} />
                  {/* Stylus contact tip */}
                  <circle cx={0} cy={58} r={5} fill="oklch(1.000 0.000 250.0)" />
                  {/* Landing glint flare */}
                  <circle cx={0} cy={58} r={28 * (0.35 + glintOpacity * 0.9)} fill={COLORS.accent.ember} opacity={glintOpacity * 0.85} />
                </g>
              </svg>
            </div>
          </div>

          {/* Plinth engravings & live status LED */}
          <div
            style={{
              position: 'absolute',
              right: 68,
              bottom: 58,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  backgroundColor: COLORS.accent.ember,
                  boxShadow: `0 0 18px ${COLORS.accent.ember}`,
                }}
              />
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  color: COLORS.text.primary,
                }}
              >
                {frame >= dropEnd + 6 ? 'TRACK SYNCED' : isPlaying ? 'PLAYING' : '33⅓ RPM'}
              </span>
            </div>

            <div
              style={{
                padding: '10px 18px',
                borderRadius: RADIUS.pill,
                backgroundColor: isPlaying ? COLORS.accent.ember : 'oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                color: isPlaying ? COLORS.text.inkDark : COLORS.text.primary,
                fontFamily: FONTS.mono,
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: '0.08em',
              }}
            >
              {isPlaying ? 'NEEDLE ON GROOVE' : 'CUEING ARM'}
            </div>
          </div>

          {/* Track name engraved subtly bottom-left */}
          <div
            style={{
              position: 'absolute',
              left: 42,
              bottom: 30,
              fontFamily: FONTS.mono,
              fontSize: 13,
              fontWeight: 600,
              letterSpacing: '0.16em',
              color: 'oklab(1.0000 -0.0000 -0.0000 / 0.300)',
              textTransform: 'uppercase',
            }}
          >
            VERSE · STANDBY DECK
          </div>
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

export const Beat6StandBy: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: 'oklch(0.130 0.006 250.0)', overflow: 'hidden' }}>
      <OpaqueMode startFrame={0} endFrame={CUES.bigCover} disableWipe>
        <StandbyIntro />
      </OpaqueMode>

      <OpaqueMode startFrame={CUES.bigCover} endFrame={CUES.sleeve}>
        <BigCoverMode />
      </OpaqueMode>

      <OpaqueMode startFrame={CUES.sleeve} endFrame={CUES.split}>
        <VinylSleeveMode />
      </OpaqueMode>

      <OpaqueMode startFrame={CUES.split} endFrame={CUES.turntable}>
        <SplitLyricsMode />
      </OpaqueMode>

      <OpaqueMode startFrame={CUES.turntable} endFrame={DURATION + 20}>
        <TurntableMode />
      </OpaqueMode>
    </AbsoluteFill>
  );
};
