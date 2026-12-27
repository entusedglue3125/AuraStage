import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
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
  BeatGlowRim2D,
  KeycapPop,
  KineticMarqueeBand,
  SnappyTextStretch,
  VoltHighlighterBlock,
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

const BEAT = (voTimings.beats as VoBeat[]).find((b) => b.id === 'beat4_engines')!;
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
  one: relWord('11', 64),
  zero: relWord('worlds', 110),
  eleven: relWord('kinetic', 78),
  key1: relWord('live', 142),
  key5: relWord('terminal', 204),
  red: relWord('code', 226),
  key6: relWord('drifting', 292),
  key8: relWord('star', 302),
  key9: relWord('maps', 324),
  key0: relWord('scrolling', 404),
  blue: relWord('beat', 520),
};

const WIPE_FRAMES = 10;

interface OpaqueWipeProps {
  startFrame: number;
  endFrame: number;
  baseColor?: string;
  disableWipe?: boolean;
  children: React.ReactNode;
}

const OpaqueWipe: React.FC<OpaqueWipeProps> = ({
  startFrame,
  endFrame,
  baseColor = COLORS.obsidian.base,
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
        backgroundColor: baseColor,
        clipPath,
        WebkitClipPath: clipPath,
        overflow: 'hidden',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

/* ── Intro: Static text dismissed -> 11 Lyric Engines & Keys 1..0 ─────────── */
const IntroShot: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const featured = new Set(['1', '5', '6', '8', '9', '0']);

  const staticDrift = interpolate(frame, [0, CUES.one + 10], [0, -34], clampOpts);
  const showKeysPhase = frame >= CUES.one - 14;
  const keysIn = spring({
    frame: Math.max(0, frame - (CUES.one - 14)),
    fps,
    config: SPRINGS.snappy,
  });

  const staticOpacity = interpolate(frame, [CUES.one - 18, CUES.one - 6], [1, 0], clampOpts);
  const staticScale = interpolate(frame, [CUES.one - 18, CUES.one - 6], [1, 0.9], clampOpts);

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor={COLORS.accent.ember}
      tertiaryColor={COLORS.accent.cyan}
      glowOpacity={0.2}
    >
      {!showKeysPhase || staticOpacity > 0.01 ? (
        <AbsoluteFill
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: staticOpacity,
            transform: `scale(${staticScale})`,
          }}
        >
          <div
            style={{
              width: 820,
              padding: '48px 56px',
              borderRadius: RADIUS.lg,
              backgroundColor: 'oklab(0.2355 -0.0034 -0.0094 / 0.900)',
              border: '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.080)',
              boxShadow: SHADOWS.card,
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                fontFamily: FONTS.mono,
                fontSize: 15,
                letterSpacing: '0.14em',
                color: COLORS.text.subtle,
                textTransform: 'uppercase',
              }}
            >
              Static Lyrics
            </div>
            <div style={{ transform: `translate3d(0, ${staticDrift}px, 0)`, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                'Floating through the velvet night',
                'Chasing signals in the light',
                'Harmonies across the stars',
                'Distant echoes from afar',
              ].map((line, i) => (
                <div
                  key={line}
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 38,
                    fontWeight: i === 1 ? 600 : 400,
                    color: i === 1 ? 'oklab(1.0000 -0.0000 -0.0000 / 0.720)' : 'oklab(1.0000 -0.0000 -0.0000 / 0.280)',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        </AbsoluteFill>
      ) : null}

      {showKeysPhase ? (
        <AbsoluteFill
          style={{
            padding: `${SAFE_MARGIN.y}px ${SAFE_MARGIN.x}px`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 56,
            opacity: interpolate(keysIn, [0, 0.5], [0, 1], clampOpts),
            transform: `translate3d(0, ${interpolate(keysIn, [0, 1], [36, 0])}px, 0)`,
          }}
        >
          <KineticMarqueeBand
            text="11 KINETIC WORLDS · LIVE TERMINAL · STAR MAPS · MESSAGES"
            top={390}
            fontSize={164}
            speedPxPerFrame={1.8}
            opacity={0.18}
          />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, position: 'relative', zIndex: 5 }}>
            <VoltHighlighterBlock
              text="Eleven kinetic worlds"
              startFrame={Math.max(4, CUES.one - 6)}
              wipeFrames={20}
              fontFamily={FONTS.display}
              fontSize={96}
              fontWeight={900}
              letterSpacing="-0.04em"
              paddingX={26}
              paddingY={8}
            />
            <div
              style={{
                fontFamily: FONTS.mono,
                fontSize: 21,
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: COLORS.text.secondary,
                textTransform: 'uppercase',
                opacity: interpolate(frame - CUES.eleven, [-12, 6], [0, 1], clampOpts),
              }}
            >
              Keys 1 through 0 · Instant Switch
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 5 }}>
            {keys.map((k, idx) => {
              const sweepStart = CUES.one - 4 + idx * 3;
              const isSpoken = featured.has(k) && frame >= CUES.eleven - 6;
              const accent =
                k === '5'
                  ? COLORS.engine.codestyleCursorRed
                  : k === '9'
                    ? COLORS.accent.cyan
                    : k === '0'
                      ? COLORS.engine.imessageBlue
                      : COLORS.accent.ember;

              return (
                <KeycapPop
                  key={k}
                  label={k}
                  enterFrame={sweepStart}
                  pressFrame={isSpoken ? CUES.eleven + idx * 2 : sweepStart + 6}
                  accentColor={accent}
                  size="lg"
                />
              );
            })}
          </div>
        </AbsoluteFill>
      ) : null}
    </AmbientBackdrop>
  );
};

/* ── Engine 1: Key 1 · Big Words ──────────────────────────────────────────── */
const BigWordsEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = Math.max(0, frame - CUES.key1);
  const dur = Math.max(1, CUES.key5 - CUES.key1);
  const bass = syntheticBeatPulse(frame, VIDEO.bpm);

  const words = ['FLOATING', 'THROUGH', 'VELVET', 'NIGHT'];
  const step = dur / words.length;
  const activeIdx = Math.min(words.length - 1, Math.floor(local / step));
  const wordLocal = local - activeIdx * step;
  const pop = spring({ frame: Math.max(0, wordLocal), fps, config: SPRINGS.snappy });

  const leans = [-2.6, 2.2, -1.8, 1.5];
  const scale = interpolate(pop, [0, 1], [0.78, 1]) + bass * 0.045;
  const yShift = interpolate(pop, [0, 1], [28, 0]);
  const nextWord = words[activeIdx + 1] ?? 'SIGNALS';

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor={COLORS.accent.ember}
      tertiaryColor={COLORS.accent.pink}
      glowOpacity={0.28 + bass * 0.12}
    >
      <BeatGlowRim2D
        primaryColor={COLORS.accent.ember}
        secondaryColor={COLORS.accent.violet}
        bass={bass}
        thickness={38}
        intensity={0.55}
      />

      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop label="1" sublabel="Big Words" enterFrame={CUES.key1} pressFrame={CUES.key1 + 4} />
      </div>

      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 18,
          padding: `0 ${SAFE_MARGIN.x}px`,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.display,
            fontSize: 210,
            fontWeight: 900,
            color: COLORS.text.pure,
            letterSpacing: '-0.045em',
            lineHeight: 0.92,
            transform: `translate3d(0, ${yShift}px, 0) scale(${scale}) rotate(${leans[activeIdx]}deg)`,
            textShadow: `0 18px 60px oklab(0.1100 -0.0021 -0.0056 / 0.720), 0 0 80px ${COLORS.accent.emberGlow}`,
          }}
        >
          {words[activeIdx]}
        </div>

        <div
          style={{
            fontFamily: FONTS.display,
            fontSize: 44,
            fontWeight: 700,
            color: COLORS.text.subtle,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            opacity: interpolate(wordLocal, [0, 8], [0.25, 0.55], clampOpts),
          }}
        >
          {nextWord}
        </div>
      </AbsoluteFill>

      <div
        style={{
          position: 'absolute',
          left: SAFE_MARGIN.x,
          right: SAFE_MARGIN.x,
          bottom: SAFE_MARGIN.y + 8,
          display: 'flex',
          justifyContent: 'center',
          gap: 20,
          fontFamily: FONTS.mono,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        {words.map((w, i) => (
          <span
            key={w}
            style={{
              color: i === activeIdx ? COLORS.accent.ember : COLORS.text.subtle,
              transform: i === activeIdx ? 'scale(1.06)' : 'scale(1)',
            }}
          >
            {w}
          </span>
        ))}
      </div>
    </AmbientBackdrop>
  );
};

/* ── Engine 5: Key 5 · Codestyle (oklch(0.640 0.140 25.0) cursor) ─────────────────────────── */
const CodestyleEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.key5);
  const fullCode = 'const lyric = "Midnight signals across the sky";';
  const charCount = Math.floor(
    interpolate(local, [4, 72], [0, fullCode.length], {
      ...clampOpts,
      easing: EASING.quintOut,
    }),
  );
  const typed = fullCode.slice(0, charCount);

  const cursorBlinkOn = Math.floor(local / 9) % 2 === 0 || frame >= CUES.red - 8;
  const redEmphasis = interpolate(frame - (CUES.red - 8), [0, 10, 28], [0, 1, 0.45], clampOpts);

  const prefix = 'const lyric = ';
  const showPrefix = typed.slice(0, Math.min(typed.length, prefix.length));
  const showValue = typed.length > prefix.length ? typed.slice(prefix.length) : '';

  return (
    <AmbientBackdrop
      primaryColor="oklch(0.193 0.010 250.0)"
      secondaryColor="oklch(0.211 0.041 250.0)"
      tertiaryColor="oklch(0.210 0.010 250.0)"
      baseColor="oklch(0.135 0.010 250.0)"
      glowOpacity={0.34}
    >
      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop
          label="5"
          sublabel="Codestyle"
          enterFrame={CUES.key5}
          pressFrame={CUES.key5 + 4}
        />
      </div>

      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: `0 ${SAFE_MARGIN.x}px`,
        }}
      >
        <div
          style={{
            width: 1460,
            padding: '58px 68px',
            borderRadius: RADIUS.xl,
            backgroundColor: 'oklch(0.169 0.010 250.0)',
            boxShadow: SHADOWS.cardActive,
            display: 'flex',
            flexDirection: 'column',
            gap: 28,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10 }}>
              {['oklch(0.693 0.140 250.0)', 'oklch(0.838 0.084 250.0)', 'oklch(0.730 0.140 235.0)'].map((dot) => (
                <div
                  key={dot}
                  style={{ width: 14, height: 14, borderRadius: '50%', backgroundColor: dot, opacity: 0.9 }}
                />
              ))}
            </div>
            <div
              style={{
                fontFamily: FONTS.mono,
                fontSize: 16,
                color: COLORS.text.muted,
                letterSpacing: '0.06em',
              }}
            >
              starlight-odyssey.ts
            </div>
          </div>

          <div style={{ fontFamily: FONTS.mono, fontSize: 28, color: COLORS.text.subtle, lineHeight: 1.5 }}>
            // Aura Ensemble — Starlight Odyssey
          </div>

          <div style={{ fontFamily: FONTS.mono, fontSize: 32, color: 'oklab(0.9759 -0.0014 -0.0038 / 0.280)', display: 'flex', gap: 24 }}>
            <span style={{ color: 'oklab(0.9759 -0.0014 -0.0038 / 0.180)', minWidth: 44 }}>01</span>
            <span>const prev = "Floating through the velvet night";</span>
          </div>

          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 44,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 22,
              minHeight: 74,
            }}
          >
            <span style={{ color: COLORS.text.muted, fontWeight: 700, minWidth: 44 }}>
              &gt;
            </span>
            <span style={{ whiteSpace: 'pre', display: 'inline-flex', alignItems: 'center' }}>
              <span style={{ color: COLORS.engine.codestyleKeyword }}>{showPrefix}</span>
              <span style={{ color: COLORS.text.pure }}>{showValue}</span>
              <span
                style={{
                  display: 'inline-block',
                  width: '0.46em',
                  height: '1.08em',
                  marginLeft: 6,
                  borderRadius: 4,
                  backgroundColor: COLORS.engine.codestyleCursorRed,
                  opacity: cursorBlinkOn ? 1 : 0.15,
                  transform: `scale(${1 + redEmphasis * 0.16})`,
                  boxShadow: `0 0 ${24 + redEmphasis * 26}px ${COLORS.engine.codestyleCursorGlow}`,
                }}
              />
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Engine 6: Key 6 · Ship (Pure CSS 2.5D Perspective Word Wall) ─────────── */
const ShipEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.key6);
  const dur = Math.max(1, CUES.key8 - CUES.key6);
  const bass = syntheticBeatPulse(frame, VIDEO.bpm);

  const lines = ['HARMONIES', 'ACROSS', 'THE STARS', 'DISTANT', 'ECHOES'];
  const indents = [-90, 64, -20, 96, -54];
  const progress = interpolate(local, [0, dur - 8], [0, lines.length - 1], clampOpts);
  const activeIdx = Math.min(lines.length - 1, Math.round(progress));

  const rotY = -14 + Math.sin(local * 0.045) * 4.5;
  const rotX = 22 + Math.cos(local * 0.038) * 2.5;
  const pillY = progress * 124 - 248;
  const pillX = interpolate(
    progress,
    [0, 1, 2, 3, 4],
    indents.map((v) => v * 0.85),
    clampOpts,
  );

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor="oklch(0.299 0.067 254.4)"
      tertiaryColor={COLORS.accent.ember}
      glowOpacity={0.26}
    >
      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop label="6" sublabel="Ship" enterFrame={CUES.key6} pressFrame={CUES.key6 + 4} />
      </div>

      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 1180,
            height: 660,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 26,
            transform: `perspective(1100px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${1.02 + bass * 0.025})`,
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Active cutout pill sliding cleanly behind the active word */}
          <div
            style={{
              position: 'absolute',
              width: 760,
              height: 112,
              borderRadius: RADIUS.sm + 6,
              backgroundColor: 'oklch(0.975 0.004 250.0)',
              boxShadow: `0 26px 70px oklab(0.1100 -0.0021 -0.0056 / 0.680), 0 0 56px ${COLORS.accent.emberGlow}`,
              transform: `translate3d(${pillX}px, ${pillY}px, -4px)`,
            }}
          />

          {lines.map((word, idx) => {
            const dist = Math.abs(progress - idx);
            const isActive = idx === activeIdx;
            const opacity = interpolate(dist, [0, 1, 2.5], [1, 0.56, 0.24], clampOpts);
            return (
              <div
                key={word}
                style={{
                  position: 'relative',
                  height: 98,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: FONTS.display,
                  fontSize: 96,
                  fontWeight: 900,
                  letterSpacing: '-0.03em',
                  lineHeight: 1,
                  color: isActive ? COLORS.text.inkDark : COLORS.text.pure,
                  opacity: isActive ? 1 : opacity,
                  transform: `translate3d(${indents[idx] * 0.85}px, 0, ${isActive ? 22 : 0}px)`,
                }}
              >
                {word}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Engine 8: Key 8 · Branches (Self-drawing SVG cubic splines) ──────────── */
const BranchesEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.key8);
  const drawT = interpolate(local, [0, 56], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });
  const panX = interpolate(local, [0, 65], [40, -28], clampOpts);

  const mainLen = 1480;
  const twigs = [
    { d: 'M 420 500 C 440 410, 480 350, 560 320', len: 250, x: 560, y: 320, label: 'Floating', delay: 0.14 },
    { d: 'M 640 450 C 660 540, 720 600, 810 620', len: 270, x: 810, y: 620, label: 'through', delay: 0.28 },
    { d: 'M 860 390 C 900 300, 960 250, 1060 235', len: 280, x: 1060, y: 235, label: 'distant echoes', delay: 0.42 },
    { d: 'M 1070 355 C 1100 440, 1150 510, 1245 530', len: 270, x: 1245, y: 530, label: 'from afar', delay: 0.56 },
    { d: 'M 1255 315 C 1300 245, 1365 205, 1445 190', len: 260, x: 1445, y: 190, label: 'into starlight', delay: 0.7 },
  ];

  return (
    <AmbientBackdrop
      primaryColor="oklch(0.294 0.012 250.0)"
      secondaryColor={COLORS.accent.ember}
      tertiaryColor={COLORS.accent.violet}
      baseColor="oklch(0.139 0.010 250.0)"
      glowOpacity={0.28}
    >
      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop label="8" sublabel="Branches" enterFrame={CUES.key8} pressFrame={CUES.key8 + 4} />
      </div>

      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translate3d(${panX}px, 0, 0)`,
        }}
      >
        <svg viewBox="0 0 1640 840" width="1640" height="840" fill="none">
          <defs>
            <linearGradient id="branchMainGrad" x1="120" y1="620" x2="1480" y2="220" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={COLORS.accent.violet} />
              <stop offset="52%" stopColor={COLORS.accent.ember} />
              <stop offset="100%" stopColor="oklch(0.837 0.084 250.0)" />
            </linearGradient>
          </defs>

          {/* Soft glow spine */}
          <path
            d="M 140 600 C 340 530, 500 470, 680 430 C 890 385, 1080 355, 1450 260"
            stroke="url(#branchMainGrad)"
            strokeWidth={14}
            strokeLinecap="round"
            opacity={0.2}
            strokeDasharray={mainLen}
            strokeDashoffset={mainLen * (1 - drawT)}
          />

          {/* Main crisp vine spline */}
          <path
            d="M 140 600 C 340 530, 500 470, 680 430 C 890 385, 1080 355, 1450 260"
            stroke="url(#branchMainGrad)"
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={mainLen}
            strokeDashoffset={mainLen * (1 - drawT)}
          />

          {twigs.map((tw) => {
            const sub = interpolate(drawT, [tw.delay, Math.min(1, tw.delay + 0.24)], [0, 1], clampOpts);
            const nodeScale = interpolate(sub, [0.55, 1], [0, 1], clampOpts);
            const labelOffsetY = tw.y < 420 ? -34 : 50;
            return (
              <g key={tw.label}>
                <path
                  d={tw.d}
                  stroke={COLORS.text.primary}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                  opacity={0.78}
                  strokeDasharray={tw.len}
                  strokeDashoffset={tw.len * (1 - sub)}
                />
                <circle
                  cx={tw.x}
                  cy={tw.y}
                  r={22 * nodeScale}
                  fill={COLORS.accent.ember}
                  opacity={0.28 * nodeScale}
                />
                <circle
                  cx={tw.x}
                  cy={tw.y}
                  r={8.5 * nodeScale}
                  fill={COLORS.text.pure}
                />
                <text
                  x={tw.x}
                  y={tw.y + labelOffsetY}
                  textAnchor="middle"
                  fill={COLORS.text.pure}
                  fontFamily={FONTS.display}
                  fontSize={38}
                  fontWeight={700}
                  letterSpacing="-0.02em"
                  opacity={nodeScale}
                >
                  {tw.label}
                </text>
              </g>
            );
          })}
        </svg>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Engine 9: Key 9 · Cosmos (Star map constellation) ────────────────────── */
const CosmosEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.key9);
  const traceT = interpolate(local, [0, 50], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });

  const anchors = [
    { x: 260, y: 540, label: 'Infinite', labelDy: 48 },
    { x: 485, y: 315, label: 'horizon', labelDy: -34 },
    { x: 740, y: 425, label: 'glows', labelDy: 52 },
    { x: 965, y: 245, label: 'above', labelDy: -34 },
    { x: 1185, y: 455, label: 'the quiet', labelDy: 52 },
    { x: 1385, y: 295, label: 'sky', labelDy: -34 },
  ];

  // Deterministic ambient background stars
  const dust = Array.from({ length: 34 }, (_, i) => ({
    x: 90 + ((i * 211) % 1460) + Math.sin(local * 0.02 + i) * 5,
    y: 70 + ((i * 157) % 720) + Math.cos(local * 0.018 + i) * 4,
    r: 1.5 + (i % 3) * 1.1,
    op: 0.22 + ((i * 17) % 45) / 100,
  }));

  return (
    <AmbientBackdrop
      primaryColor="oklch(0.309 0.102 255.7)"
      secondaryColor={COLORS.accent.cyan}
      tertiaryColor={COLORS.accent.violet}
      baseColor="oklch(0.126 0.006 250.0)"
      glowOpacity={0.32}
    >
      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop
          label="9"
          sublabel="Cosmos"
          enterFrame={CUES.key9}
          pressFrame={CUES.key9 + 4}
          accentColor={COLORS.accent.cyan}
        />
      </div>

      <AbsoluteFill style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="0 0 1640 840" width="1640" height="840" fill="none">
          {dust.map((s, idx) => (
            <circle key={idx} cx={s.x} cy={s.y} r={s.r} fill="oklch(1.000 0.000 250.0)" opacity={s.op} />
          ))}

          {/* Faint dashed star guide */}
          {anchors.slice(0, -1).map((pt, i) => {
            const next = anchors[i + 1];
            return (
              <line
                key={`g_${i}`}
                x1={pt.x}
                y1={pt.y}
                x2={next.x}
                y2={next.y}
                stroke="oklab(1.0000 -0.0000 -0.0000 / 0.220)"
                strokeWidth={2}
                strokeDasharray="6 9"
              />
            );
          })}

          {/* Lit constellation edges */}
          {anchors.slice(0, -1).map((pt, i) => {
            const next = anchors[i + 1];
            const seg = interpolate(traceT, [i * 0.16, Math.min(1, i * 0.16 + 0.22)], [0, 1], clampOpts);
            return (
              <line
                key={`e_${i}`}
                x1={pt.x}
                y1={pt.y}
                x2={pt.x + (next.x - pt.x) * seg}
                y2={pt.y + (next.y - pt.y) * seg}
                stroke={COLORS.accent.cyan}
                strokeWidth={3.5}
                strokeLinecap="round"
                opacity={seg > 0.01 ? 0.92 : 0}
              />
            );
          })}

          {/* 4-point sparkle nodes + lyric labels */}
          {anchors.map((pt, i) => {
            const pop = interpolate(traceT, [Math.max(0, i * 0.16 - 0.04), i * 0.16 + 0.14], [0, 1], clampOpts);
            const pulse = 1 + 0.16 * Math.sin(local * 0.14 + i);
            return (
              <g key={pt.label} opacity={Math.max(0.28, pop)}>
                <circle cx={pt.x} cy={pt.y} r={34 * pop * pulse} fill={COLORS.accent.cyan} opacity={0.18} />
                <path
                  d={`M ${pt.x} ${pt.y - 18 * pulse} L ${pt.x + 5} ${pt.y - 5} L ${pt.x + 18 * pulse} ${pt.y} L ${pt.x + 5} ${pt.y + 5} L ${pt.x} ${pt.y + 18 * pulse} L ${pt.x - 5} ${pt.y + 5} L ${pt.x - 18 * pulse} ${pt.y} L ${pt.x - 5} ${pt.y - 5} Z`}
                  fill="oklch(1.000 0.000 250.0)"
                />
                <text
                  x={pt.x}
                  y={pt.y + pt.labelDy}
                  textAnchor="middle"
                  fill={COLORS.text.pure}
                  fontFamily={FONTS.display}
                  fontSize={36}
                  fontWeight={700}
                  letterSpacing="-0.02em"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

/* ── Engine 0: Key 0 · Messages (True Blue oklch(0.624 0.140 252.2) iMessage thread) ──────── */
interface MsgBubbleProps {
  text: string;
  outgoing: boolean;
  showTail: boolean;
  enterFrame: number;
}

const MsgBubble: React.FC<MsgBubbleProps> = ({ text, outgoing, showTail, enterFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < enterFrame) return null;

  const p = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: SPRINGS.snappy,
  });

  const bg = outgoing ? COLORS.engine.imessageBlue : COLORS.engine.imessageIncoming;

  return (
    <div
      style={{
        alignSelf: outgoing ? 'flex-end' : 'flex-start',
        position: 'relative',
        maxWidth: 680,
        padding: '18px 28px',
        borderRadius: 28,
        backgroundColor: bg,
        border: outgoing ? 'none' : '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.100)',
        boxShadow: outgoing
          ? `0 16px 40px -10px ${COLORS.engine.imessageBlueGlow}`
          : '0 12px 28px -10px oklab(0.1100 -0.0021 -0.0056 / 0.550)',
        fontFamily: FONTS.sans,
        fontSize: 33,
        fontWeight: 600,
        color: COLORS.text.pure,
        letterSpacing: '-0.01em',
        lineHeight: 1.25,
        opacity: interpolate(p, [0, 0.35], [0, 1], clampOpts),
        transform: `translate3d(0, ${interpolate(p, [0, 1], [22, 0])}px, 0) scale(${interpolate(p, [0, 1], [0.92, 1])})`,
        transformOrigin: outgoing ? 'right bottom' : 'left bottom',
      }}
    >
      {text}
      {showTail ? (
        <svg
          width={22}
          height={20}
          viewBox="0 0 22 20"
          fill="none"
          style={{
            position: 'absolute',
            bottom: 0,
            right: outgoing ? -7 : undefined,
            left: outgoing ? undefined : -7,
            transform: outgoing ? 'none' : 'scaleX(-1)',
          }}
        >
          <path d="M 0 0 C 2 11, 10 17, 22 19 C 11 20, 4 17, 0 13 Z" fill={bg} />
        </svg>
      ) : null}
    </div>
  );
};

const MessagesEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - CUES.key0);
  const blueChip = interpolate(frame - (CUES.blue - 18), [0, 16], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });

  // Clean typing indicator right before first incoming pops
  const showTyping = local >= 0 && local < 16;

  return (
    <AmbientBackdrop
      primaryColor="oklch(0.229 0.054 252.7)"
      secondaryColor="oklch(0.298 0.081 253.0)"
      tertiaryColor={COLORS.engine.imessageBlue}
      baseColor="oklch(0.129 0.006 250.0)"
      glowOpacity={0.34}
    >
      <div style={{ position: 'absolute', left: SAFE_MARGIN.x, top: SAFE_MARGIN.y, zIndex: 20 }}>
        <KeycapPop
          label="0"
          sublabel="Messages"
          enterFrame={CUES.key0}
          pressFrame={CUES.key0 + 4}
          accentColor={COLORS.engine.imessageBlue}
        />
      </div>

      {/* Subtle True Blue badge fading in when VO mentions album colors -> true blue */}
      <div
        style={{
          position: 'absolute',
          right: SAFE_MARGIN.x,
          top: SAFE_MARGIN.y + 8,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 18px',
          borderRadius: RADIUS.pill,
          backgroundColor: 'oklab(0.6243 -0.0427 -0.1333 / 0.140)',
          border: '1px solid oklab(0.6243 -0.0427 -0.1333 / 0.420)',
          opacity: blueChip,
          transform: `translate3d(0, ${interpolate(blueChip, [0, 1], [10, 0])}px, 0)`,
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: '50%',
            backgroundColor: COLORS.engine.imessageBlue,
            boxShadow: `0 0 14px ${COLORS.engine.imessageBlue}`,
          }}
        />
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: 16,
            fontWeight: 700,
            color: 'oklch(0.809 0.081 251.5)',
            letterSpacing: '0.06em',
          }}
        >
          TRUE BLUE · oklch(0.64 0.14 250)
        </span>
      </div>

      <AbsoluteFill
        style={{
          padding: `${SAFE_MARGIN.y}px ${SAFE_MARGIN.x}px`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 44,
        }}
      >
        <SnappyTextStretch
          text="Wait — iMessage?!"
          startFrame={CUES.key0 + 2}
          durationFrames={20}
          staggerFrames={4}
          fontSize={74}
          fontWeight={900}
          color={COLORS.text.pure}
          letterSpacing="-0.03em"
        />

        <div
          style={{
            width: 900,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            minHeight: 370,
            justifyContent: 'flex-start',
          }}
        >
          {showTyping ? (
            <div
              style={{
                alignSelf: 'flex-start',
                padding: '18px 26px',
                borderRadius: 26,
                backgroundColor: COLORS.engine.imessageIncoming,
                display: 'flex',
                gap: 10,
                alignItems: 'center',
              }}
            >
              {[0, 1, 2].map((d) => {
                const wave = Math.sin(local * 0.55 - d * 0.9);
                return (
                  <div
                    key={d}
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      backgroundColor: 'oklch(1.000 0.000 250.0)',
                      opacity: 0.35 + Math.max(0, wave) * 0.65,
                      transform: `translate3d(0, ${-Math.max(0, wave) * 4}px, 0)`,
                    }}
                  />
                );
              })}
            </div>
          ) : null}

          <MsgBubble
            text="Midnight signals across the sky"
            outgoing={false}
            showTail={false}
            enterFrame={CUES.key0 + 16}
          />
          <MsgBubble
            text="Turn the static into light"
            outgoing={false}
            showTail
            enterFrame={CUES.key0 + 34}
          />
          <MsgBubble
            text="Every rooftop glowing bright"
            outgoing
            showTail={false}
            enterFrame={CUES.key0 + 54}
          />
          <MsgBubble
            text="We don't fade out overnight"
            outgoing
            showTail
            enterFrame={CUES.key0 + 74}
          />

          <div
            style={{
              alignSelf: 'flex-end',
              marginTop: -6,
              paddingRight: 10,
              fontFamily: FONTS.sans,
              fontSize: 16,
              fontWeight: 600,
              color: COLORS.text.muted,
              opacity: interpolate(frame - (CUES.key0 + 88), [0, 12], [0, 1], clampOpts),
            }}
          >
            Delivered
          </div>
        </div>
      </AbsoluteFill>
    </AmbientBackdrop>
  );
};

export const Beat4Engines: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.base, overflow: 'hidden' }}>
      <OpaqueWipe startFrame={0} endFrame={CUES.key1} disableWipe>
        <IntroShot />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key1} endFrame={CUES.key5}>
        <BigWordsEngine />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key5} endFrame={CUES.key6}>
        <CodestyleEngine />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key6} endFrame={CUES.key8}>
        <ShipEngine />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key8} endFrame={CUES.key9}>
        <BranchesEngine />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key9} endFrame={CUES.key0}>
        <CosmosEngine />
      </OpaqueWipe>

      <OpaqueWipe startFrame={CUES.key0} endFrame={DURATION + 20}>
        <MessagesEngine />
      </OpaqueWipe>
    </AbsoluteFill>
  );
};
