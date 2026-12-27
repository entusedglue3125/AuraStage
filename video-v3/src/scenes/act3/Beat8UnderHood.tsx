import React from 'react';
import {
  AbsoluteFill,
  Loop,
  OffthreadVideo,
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
  STUDIO_OKLCH,
  syntheticBeatPulse,
} from '@contracts/design-tokens';
import {
  AmbientBackdrop,
  Extruded3DText,
  RippleRing,
  SmoothCursor,
  SplitRevealMask,
  VoltHighlighterBlock,
  oklabLinearGradient,
  withAlpha,
  type CursorKeyframe,
} from '@contracts/motion-primitives';
import voTimings from '@contracts/vo-timings.json';

type TimingWord = { word: string; frame: number };
type TimingBeat = {
  id: string;
  start_frame: number;
  end_frame: number;
  words: TimingWord[];
};

const beat = (voTimings.beats as TimingBeat[]).find((b) => b.id === 'beat8_underhood')!;
const BEAT_DUR = Math.max(1, beat.end_frame - beat.start_frame);
const clampOpts = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function findWordFrame(
  targetBeat: TimingBeat,
  matchSubstr: string,
  fallbackFraction: number,
  afterFrame = 0
): number {
  const needle = matchSubstr.toLowerCase();
  const hit = targetBeat.words.find(
    (w) =>
      w.frame - targetBeat.start_frame >= afterFrame &&
      w.word.toLowerCase().includes(needle)
  );
  if (hit) {
    return Math.max(0, hit.frame - targetBeat.start_frame);
  }
  return Math.round(BEAT_DUR * fallbackFraction);
}

// ── Dynamic Word-Locked Segment Boundaries ───────────────────────────────────
const F_SOCKET = findWordFrame(beat, 'tokyo', 0.12);
const F_GTK4 = findWordFrame(beat, 'rust', 0.08);
const F_OVERLAY = findWordFrame(beat, 'millisecond', 0.20);
const F_MS = findWordFrame(beat, 'sync', 0.25);
const F_PAUSE = findWordFrame(beat, 'zero', 0.30);
const F_ZERO_IDLE = findWordFrame(beat, 'cpu', 0.33, F_PAUSE);
const F_ZERO_MIC = findWordFrame(beat, 'pause', 0.40, F_ZERO_IDLE);
const F_RAW = findWordFrame(beat, 'bandpass', 0.56, F_ZERO_MIC);

const SEG_B_START = Math.max(160, F_OVERLAY - 24);
const SEG_C_START = Math.max(SEG_B_START + 110, F_PAUSE - 18);
const SEG_D_START = Math.max(SEG_C_START + 160, F_RAW - 10);

const PAUSE_CLICK_F = Math.max(SEG_C_START + 22, F_PAUSE + 4);
const SYNC_PULSE_F = Math.max(SEG_B_START + 26, F_MS - 6);

const PAUSE_BTN_X = 960;
const PAUSE_BTN_Y = 748;

const PAUSE_CURSOR_PATH: CursorKeyframe[] = [
  { frame: SEG_C_START + 6, x: 1180, y: 840 },
  { frame: PAUSE_CLICK_F, x: PAUSE_BTN_X, y: PAUSE_BTN_Y, click: true },
  { frame: PAUSE_CLICK_F + 38, x: PAUSE_BTN_X + 120, y: PAUSE_BTN_Y + 42 },
];

const PULSE_BAR_COUNT = 48;
const SPECTRUM_BAR_COUNT = 28;

export const Beat8UnderHood: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beatPulse = syntheticBeatPulse(frame, 128);

  // ── Segment A: RUST + TOKIO ────────────────────────────────────────────────
  const segAOpacity =
    frame < SEG_B_START + 12
      ? interpolate(frame, [0, 12, SEG_B_START - 12, SEG_B_START + 4], [0, 1, 1, 0], clampOpts)
      : 0;
  const segADriftX = interpolate(frame, [0, SEG_B_START], [18, -28], clampOpts);

  const stage1Lit = frame >= 24;
  const stage2Lit = frame >= Math.max(18, F_SOCKET - 40);
  const stage3Lit = frame >= Math.max(28, F_GTK4 - 40);

  // ── Segment B: < 1ms SYNC ──────────────────────────────────────────────────
  const segBOpacity =
    frame >= SEG_B_START - 2 && frame < SEG_C_START + 12
      ? interpolate(
          frame,
          [SEG_B_START, SEG_B_START + 14, SEG_C_START - 12, SEG_C_START + 4],
          [0, 1, 1, 0],
          clampOpts
        )
      : 0;

  const isSynced = frame >= SYNC_PULSE_F;
  const syncSnap = isSynced
    ? spring({ frame: frame - SYNC_PULSE_F, fps, config: SPRINGS.snappy })
    : 0;
  const syncLatencyMs = isSynced
    ? (0.3 + 0.1 * Math.abs(Math.sin(frame * 0.18))).toFixed(1)
    : (0.8 + 0.1 * Math.sin(frame * 0.2)).toFixed(1);

  // ── Segment C: 0% IDLE CPU ─────────────────────────────────────────────────
  const segCOpacity =
    frame >= SEG_C_START - 2 && frame < SEG_D_START + 14
      ? interpolate(
          frame,
          [SEG_C_START, SEG_C_START + 14, SEG_D_START - 8, SEG_D_START + 6],
          [0, 1, 1, 0],
          clampOpts
        )
      : 0;

  const isPaused = frame >= PAUSE_CLICK_F;
  const pauseDrop = isPaused
    ? interpolate(frame - PAUSE_CLICK_F, [0, 26], [0, 1], {
        ...clampOpts,
        easing: EASING.expoOut,
      })
    : 0;

  const liveCpu = isPaused
    ? interpolate(frame - PAUSE_CLICK_F, [0, 34], [2.4, 0.0], {
        ...clampOpts,
        easing: EASING.expoOut,
      })
    : 2.3 + 0.3 * (0.5 + 0.5 * Math.sin(frame * 0.16));

  const zeroMicReveal = interpolate(
    frame,
    [F_ZERO_MIC - 10, F_ZERO_MIC + 10],
    [0, 1],
    clampOpts
  );

  // ── Segment D: RAW IIR BANDPASS (Manim Full-Bleed) ─────────────────────────
  const inSegD = frame >= SEG_D_START - 2;
  const segDLocal = Math.max(0, frame - SEG_D_START);
  const segDScale = interpolate(
    segDLocal,
    [0, Math.max(1, BEAT_DUR - SEG_D_START)],
    [1.0, 1.045],
    clampOpts
  );
  const segDTitleOpacity = interpolate(segDLocal, [4, 22], [0, 1], clampOpts);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.void, overflow: 'hidden' }}>
      {/* ════════════════ SEGMENT A: RUST + TOKIO ════════════════ */}
      {segAOpacity > 0.005 && (
        <AmbientBackdrop
          baseColor={COLORS.obsidian.void}
          primaryColor={COLORS.accent.ember}
          secondaryColor={COLORS.accent.violet}
          tertiaryColor={COLORS.accent.cyan}
          glowOpacity={0.22 + beatPulse * 0.05}
        >
          <AbsoluteFill style={{ opacity: segAOpacity }}>
            {/* Continuous Async Execution-Tick Wavefield (pure graphic rhythm, ZERO boxes!) */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 92,
                height: 220,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: `0 ${SAFE_MARGIN.x}px`,
                opacity: 0.45,
              }}
            >
              {Array.from({ length: PULSE_BAR_COUNT }).map((_, i) => {
                const phase = frame * 0.11 - i * 0.32;
                const wave = Math.pow(0.5 + 0.5 * Math.sin(phase), 2.2);
                const pulseWave = Math.sin(frame * 0.045 + i * 0.14) * 0.5 + 0.5;
                const h = Math.round(14 + (wave * 0.72 + pulseWave * 0.28) * 140 * (0.75 + beatPulse * 0.35));
                const color =
                  i % 9 === 0
                    ? COLORS.accent.ember
                    : i % 5 === 0
                      ? COLORS.accent.cyan
                      : 'oklab(0.9759 -0.0014 -0.0038 / 0.280)';
                return (
                  <div
                    key={i}
                    style={{
                      width: 6,
                      height: h,
                      borderRadius: RADIUS.pill,
                      backgroundColor: color,
                    }}
                  />
                );
              })}
            </div>

            {/* Monumental Swiss Kinetic Editorial Lockup */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                paddingBottom: 110,
                transform: `translate3d(${segADriftX}px, 0, 0)`,
              }}
            >
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 22,
                  fontWeight: 600,
                  letterSpacing: '0.24em',
                  color: COLORS.accent.ember,
                  marginBottom: 18,
                  textTransform: 'uppercase',
                  opacity: interpolate(frame, [0, 14], [0, 1], clampOpts),
                }}
              >
                Native Daemon
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 32,
                }}
              >
                <Extruded3DText
                  text="RUST"
                  startFrame={2}
                  fontFamily={FONTS.display}
                  fontSize={164}
                  fontWeight={900}
                  letterSpacing="-0.04em"
                  faceColor={COLORS.text.primary}
                  slices={8}
                  depthStepPx={3.2}
                  initialRotateX={18}
                  initialRotateY={-22}
                  settleRotateX={4}
                  settleRotateY={-6}
                />
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontSize: 132,
                    fontWeight: 800,
                    color: COLORS.accent.ember,
                    opacity: interpolate(frame, [8, 22], [0, 1], clampOpts),
                    transform: `scale(${0.92 + beatPulse * 0.08})`,
                  }}
                >
                  +
                </span>
                <Extruded3DText
                  text="TOKIO"
                  startFrame={8}
                  fontFamily={FONTS.display}
                  fontSize={164}
                  fontWeight={900}
                  letterSpacing="-0.04em"
                  faceColor={COLORS.accent.ember}
                  slices={8}
                  depthStepPx={3.2}
                  initialRotateX={18}
                  initialRotateY={22}
                  settleRotateX={4}
                  settleRotateY={6}
                />
              </div>

              {/* Clean Minimal Editorial Line — ZERO cramped badges, ZERO arrows */}
              <div
                style={{
                  marginTop: 48,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 18,
                  fontFamily: FONTS.mono,
                  fontSize: 25,
                  letterSpacing: '0.02em',
                }}
              >
                <div
                  style={{
                    color: stage1Lit ? COLORS.text.secondary : COLORS.text.subtle,
                    opacity: interpolate(frame, [20, 36], [0, 1], clampOpts),
                  }}
                >
                  media{'  '}·{'  '}lyrics{'  '}·{'  '}audio
                </div>
                <div
                  style={{
                    color: stage3Lit || stage2Lit ? COLORS.text.muted : COLORS.text.subtle,
                    opacity: interpolate(
                      frame,
                      [Math.max(12, F_SOCKET - 48), Math.max(32, F_SOCKET - 24)],
                      [0.22, 1],
                      clampOpts
                    ),
                    display: 'flex',
                    alignItems: 'center',
                    gap: 18,
                  }}
                >
                  <span style={{ color: stage2Lit ? COLORS.text.muted : COLORS.text.subtle }}>
                    Unix socket
                  </span>
                  <span style={{ color: COLORS.text.muted }}>·</span>
                  <span style={{ color: stage2Lit ? COLORS.text.muted : COLORS.text.subtle }}>React 19</span>
                  <span style={{ color: COLORS.text.muted }}>·</span>
                  <span style={{ color: stage3Lit ? COLORS.text.muted : COLORS.text.subtle }}>
                    GTK4 / Electron
                  </span>
                </div>
              </div>
            </div>
          </AbsoluteFill>
        </AmbientBackdrop>
      )}

      {/* ════════════════ SEGMENT B: < 1ms SYNC ════════════════ */}
      {segBOpacity > 0.005 && (
        <AmbientBackdrop
          baseColor={COLORS.obsidian.void}
          primaryColor={COLORS.accent.cyan}
          secondaryColor={COLORS.accent.violet}
          tertiaryColor={COLORS.accent.ember}
          glowOpacity={0.2 + syncSnap * 0.12}
        >
          <AbsoluteFill style={{ opacity: segBOpacity }}>
            {/* Top Headline + Live Latency Counter */}
            <div
              style={{
                position: 'absolute',
                top: SAFE_MARGIN.y + 8,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
              }}
            >
              <Extruded3DText
                text="< 1MS"
                startFrame={SEG_B_START}
                fontFamily={FONTS.display}
                fontSize={106}
                fontWeight={900}
                letterSpacing="-0.04em"
                faceColor={COLORS.text.primary}
                slices={7}
                depthStepPx={2.6}
                initialRotateX={16}
                initialRotateY={-18}
                settleRotateX={4}
                settleRotateY={-5}
              />
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 64,
                  fontWeight: 700,
                  color: COLORS.accent.cyan,
                  fontVariantNumeric: 'tabular-nums',
                  textShadow: `0 0 32px oklab(0.8700 -0.0311 -0.0620 / ${0.32 + syncSnap * 0.4})`,
                }}
              >
                {syncLatencyMs} ms
              </div>
            </div>

            {/* Three Sleek Overlapping Overlay Windows (NO arrows/flowcharts!) */}
            {[
              { title: 'Overlay Stage', x: 310, y: 318, w: 660, h: 390, delay: 0 },
              { title: 'Dynamic Notch', x: 640, y: 390, w: 640, h: 360, delay: 4 },
              { title: 'StandBy Deck', x: 960, y: 326, w: 650, h: 386, delay: 8 },
            ].map((win, idx) => {
              const enter = spring({
                frame: Math.max(0, frame - (SEG_B_START + win.delay)),
                fps,
                config: SPRINGS.isleNotch,
              });
              const floatY = Math.sin(frame * 0.045 + idx * 1.4) * 5;
              const phaseBarPct = isSynced
                ? 30 + ((frame - SYNC_PULSE_F) * 1.4) % 58
                : (25 + idx * 24 + frame * 0.5) % 85;
              const accent = isSynced ? COLORS.accent.cyan : COLORS.accent.ember;

              return (
                <div
                  key={win.title}
                  style={{
                    position: 'absolute',
                    left: win.x,
                    top: win.y + floatY,
                    width: win.w,
                    height: win.h,
                    borderRadius: RADIUS.lg + 2,
                    boxSizing: 'border-box',
                    backgroundColor: 'oklch(0.175 0.010 250.0)',
                    border: `1px solid ${isSynced ? 'oklab(0.8700 -0.0311 -0.0620 / 0.580)' : COLORS.border.soft}`,
                    boxShadow: isSynced
                      ? `${SHADOWS.cardActive}, 0 0 42px -10px oklab(0.8700 -0.0311 -0.0620 / 0.380)`
                      : SHADOWS.cardActive,
                    padding: '22px 26px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    opacity: interpolate(enter, [0, 0.4, 1], [0, 1, 1], clampOpts),
                    transform: `scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
                    zIndex: idx === 1 ? 15 : 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 16,
                        fontWeight: 600,
                        color: isSynced ? COLORS.text.pure : COLORS.text.secondary,
                      }}
                    >
                      {win.title}
                    </span>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        backgroundColor: accent,
                        boxShadow: `0 0 14px ${accent}`,
                      }}
                    />
                  </div>

                  {/* Minimalist Sync Phase Waveform */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div
                      style={{
                        height: 12,
                        borderRadius: RADIUS.pill,
                        backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${phaseBarPct}%`,
                          height: '100%',
                          borderRadius: RADIUS.pill,
                          backgroundColor: accent,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        height: 8,
                        width: '68%',
                        borderRadius: RADIUS.pill,
                        backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                      }}
                    />
                  </div>

                  <div
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 14,
                      color: isSynced ? COLORS.accent.cyan : COLORS.text.muted,
                      letterSpacing: '0.04em',
                    }}
                  >
                    {isSynced ? 'LOCKSTEP · FRAME 0' : 'BROADCASTING...'}
                  </div>
                </div>
              );
            })}

            {/* Bright Cyan Sync Pulse Radiating Across All Three Windows */}
            {frame >= SYNC_PULSE_F && (
              <>
                <RippleRing
                  x={960}
                  y={520}
                  startFrame={SYNC_PULSE_F}
                  durationFrames={46}
                  minRadius={24}
                  maxRadius={680}
                  color={COLORS.accent.cyan}
                  strokeWidth={4}
                  rings={3}
                />
              </>
            )}

            <div
              style={{
                position: 'absolute',
                bottom: SAFE_MARGIN.y + 18,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                textAlign: 'center',
                fontFamily: FONTS.mono,
                fontSize: 22,
                color: COLORS.text.secondary,
                letterSpacing: '0.04em',
              }}
            >
              BroadcastChannel · instant cross-window sync
            </div>
          </AbsoluteFill>
        </AmbientBackdrop>
      )}

      {/* ════════════════ SEGMENT C: 0% IDLE CPU ════════════════ */}
      {segCOpacity > 0.005 && (
        <AmbientBackdrop
          baseColor={COLORS.obsidian.void}
          primaryColor={isPaused ? 'oklch(0.696 0.127 237.0)' : COLORS.accent.violet}
          secondaryColor={isPaused ? COLORS.accent.cyan : COLORS.accent.ember}
          tertiaryColor={COLORS.accent.cyan}
          glowOpacity={isPaused ? 0.14 : 0.24 + beatPulse * 0.07}
        >
          <AbsoluteFill style={{ opacity: segCOpacity }}>
            {/* Top Row: State Headline + Live Animated CPU Readout */}
            <div
              style={{
                position: 'absolute',
                top: SAFE_MARGIN.y + 10,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
              }}
            >
              <div>
                {isPaused ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                    <Extruded3DText
                      text="0% CPU"
                      startFrame={PAUSE_CLICK_F}
                      fontFamily={FONTS.display}
                      fontSize={96}
                      fontWeight={900}
                      letterSpacing="-0.04em"
                      faceColor={COLORS.accent.ember}
                      slices={7}
                      depthStepPx={2.8}
                    />
                    <VoltHighlighterBlock
                      text="Zero CPU"
                      startFrame={PAUSE_CLICK_F + 8}
                      wipeFrames={16}
                      fontFamily={FONTS.mono}
                      fontSize={24}
                      fontWeight={700}
                      paddingX={16}
                      paddingY={8}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      fontFamily: FONTS.display,
                      fontSize: 76,
                      fontWeight: 900,
                      letterSpacing: '-0.03em',
                      color: COLORS.text.primary,
                      lineHeight: 1.0,
                    }}
                  >
                    LOOPBACK ACTIVE
                  </div>
                )}
              </div>

              <div
                style={{
                  textAlign: 'right',
                  fontFamily: FONTS.mono,
                }}
              >
                <div
                  style={{
                    fontSize: 76,
                    fontWeight: 700,
                    lineHeight: 1.0,
                    fontVariantNumeric: 'tabular-nums',
                    color: liveCpu < 0.15 ? 'oklch(0.773 0.130 237.1)' : COLORS.text.primary,
                    textShadow:
                      liveCpu < 0.15
                        ? '0 0 36px oklab(0.7729 -0.0709 -0.1095 / 0.450)'
                        : 'none',
                  }}
                >
                  {liveCpu.toFixed(1)}%
                </div>
                <div
                  style={{
                    fontSize: 15,
                    letterSpacing: '0.16em',
                    color: COLORS.text.muted,
                    marginTop: 6,
                    textTransform: 'uppercase',
                  }}
                >
                  CPU USAGE
                </div>
              </div>
            </div>

            {/* Living 28-Bar Audio Spectrum Analyzer (collapses smoothly flat on Pause click!) */}
            <div
              style={{
                position: 'absolute',
                left: 340,
                right: 340,
                top: 332,
                height: 310,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                paddingBottom: 14,
                borderBottom: `1px solid ${COLORS.border.hairline}`,
              }}
            >
              {Array.from({ length: SPECTRUM_BAR_COUNT }).map((_, idx) => {
                const centerBias = 1 - Math.abs(idx - (SPECTRUM_BAR_COUNT - 1) / 2) / (SPECTRUM_BAR_COUNT / 2);
                const oscA = 0.5 + 0.5 * Math.sin(frame * 0.18 + idx * 0.65);
                const oscB = 0.5 + 0.5 * Math.cos(frame * 0.09 - idx * 0.42);
                const activeHeight = 36 + (0.4 + 0.6 * centerBias) * (oscA * 0.6 + oscB * 0.4) * (185 + beatPulse * 78);

                // Smooth staggered collapse down to 4px flat hairline when Pause is clicked
                const stagger = Math.abs(idx - SPECTRUM_BAR_COUNT / 2) * 0.4;
                const localDrop = isPaused
                  ? interpolate(frame - (PAUSE_CLICK_F + stagger), [0, 22], [0, 1], {
                      ...clampOpts,
                      easing: EASING.expoOut,
                    })
                  : 0;
                const height = Math.max(4, activeHeight * (1 - localDrop));
                const gradOklch = idx / SPECTRUM_BAR_COUNT < 0.35
                  ? STUDIO_OKLCH.focalAccent
                  : idx / SPECTRUM_BAR_COUNT < 0.7
                    ? STUDIO_OKLCH.deepIndigo
                    : STUDIO_OKLCH.coolSteel;

                return (
                  <div
                    key={idx}
                    style={{
                      width: 24,
                      height,
                      borderRadius: RADIUS.pill,
                      background: oklabLinearGradient('to top', [
                        [{ ...STUDIO_OKLCH.hairline, alpha: 0.55 }, '0%'],
                        [gradOklch, '100%'],
                      ]),
                      opacity: 1 - localDrop * 0.62,
                      boxShadow:
                        localDrop < 0.5
                          ? `0 0 18px -4px ${withAlpha(gradOklch, 0.48)}`
                          : 'none',
                    }}
                  />
                );
              })}
            </div>

            {/* Interactive Pause Button */}
            <div
              style={{
                position: 'absolute',
                left: PAUSE_BTN_X - 108,
                top: PAUSE_BTN_Y - 32,
                width: 216,
                height: 64,
                boxSizing: 'border-box',
                borderRadius: RADIUS.pill,
                backgroundColor: isPaused
                  ? withAlpha(STUDIO_OKLCH.coolSteel, 0.16)
                  : withAlpha(STUDIO_OKLCH.focalAccent, 0.16),
                border: `1.5px solid ${isPaused ? withAlpha(STUDIO_OKLCH.coolSteel, 0.58) : withAlpha(STUDIO_OKLCH.focalAccent, 0.58)}`,
                boxShadow: isPaused
                  ? '0 0 32px -6px oklab(0.7729 -0.0709 -0.1095 / 0.450)'
                  : '0 0 32px -6px oklab(0.6759 -0.0479 -0.1316 / 0.450)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                fontFamily: FONTS.mono,
                fontSize: 19,
                fontWeight: 700,
                color: COLORS.text.pure,
                letterSpacing: '0.06em',
                transform: `scale(${isPaused ? interpolate(pauseDrop, [0, 0.25, 1], [0.92, 1.03, 1], clampOpts) : 1})`,
              }}
            >
              {isPaused ? (
                <>
                  <svg width={18} height={18} viewBox="0 0 18 18" fill="none">
                    <path d="M4 2.5L15 9L4 15.5V2.5Z" fill="oklch(0.773 0.130 237.1)" />
                  </svg>
                  PAUSED
                </>
              ) : (
                <>
                  <svg width={18} height={18} viewBox="0 0 18 18" fill="none">
                    <rect x="3" y="2.5" width="4.2" height="13" rx="1.4" fill={COLORS.accent.ember} />
                    <rect x="10.8" y="2.5" width="4.2" height="13" rx="1.4" fill={COLORS.accent.ember} />
                  </svg>
                  PAUSE
                </>
              )}
            </div>

            {/* Clean Subtitle Row */}
            <div
              style={{
                position: 'absolute',
                top: 836,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 21,
                  color: COLORS.text.secondary,
                  letterSpacing: '0.02em',
                }}
              >
                {isPaused
                  ? 'PipeWire & WASAPI loopback shut down'
                  : 'PipeWire & WASAPI loopback streaming'}
              </div>

              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 32,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  color: COLORS.accent.cyan,
                  opacity: zeroMicReveal,
                  transform: `translateY(${interpolate(zeroMicReveal, [0, 1], [12, 0])}px)`,
                }}
              >
                ZERO MIC ACCESS
              </div>
            </div>

            <SmoothCursor
              path={PAUSE_CURSOR_PATH}
              size={36}
              accentColor={COLORS.accent.ember}
              showRippleOnClick
            />
          </AbsoluteFill>
        </AmbientBackdrop>
      )}

      {/* ════════════════ SEGMENT D: RAW IIR BANDPASS (Manim Video) ════════════════ */}
      {inSegD && (
        <SplitRevealMask
          startFrame={SEG_D_START}
          durationFrames={20}
          direction="horizontal"
          style={{ position: 'absolute', inset: 0, zIndex: 30 }}
        >
          <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.void, overflow: 'hidden' }}>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                transform: `scale(${segDScale})`,
                transformOrigin: 'center center',
              }}
            >
              <Loop durationInFrames={360}>
                <OffthreadVideo
                  src={staticFile('manim/iir-bandpass.mp4')}
                  startFrom={0}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                />
              </Loop>
            </div>

            {/* Subtle top vignette scrim for crisp headline legibility */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 200,
                background:
                  'linear-gradient(to bottom in oklab, oklab(0.1100 -0.0021 -0.0056 / 0.780) 0%, oklab(0.1100 -0.0021 -0.0056 / 0.000) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Clean Top Headline (ZERO overlap against Manim bottom band labels!) */}
            <div
              style={{
                position: 'absolute',
                top: SAFE_MARGIN.y + 4,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                textAlign: 'center',
                opacity: segDTitleOpacity,
              }}
            >
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 60,
                  fontWeight: 900,
                  letterSpacing: '-0.025em',
                  color: COLORS.text.pure,
                  textShadow: '0 8px 36px oklab(0.1100 -0.0021 -0.0056 / 0.850)',
                }}
              >
                RAW IIR BANDPASS
              </div>
            </div>
          </AbsoluteFill>
        </SplitRevealMask>
      )}
    </AbsoluteFill>
  );
};
