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
  STUDIO_OKLCH,
  syntheticBeatPulse,
} from '@contracts/design-tokens';
import {
  AmbientBackdrop,
  RippleRing,
  SmoothCursor,
  SnappyTextStretch,
  VerseLogoSVG,
  mixOklab,
  oklabRadialGradient,
  toOklchCss,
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

const beat = (voTimings.beats as TimingBeat[]).find((b) => b.id === 'beat7_studio')!;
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

// ── Dynamic Word-Locked Cues ─────────────────────────────────────────────────
const F_FONTS = findWordFrame(beat, 'font', 0.28);
const F_MONITORS = findWordFrame(beat, 'millisecond', 0.41);
const F_COLORS = findWordFrame(beat, 'shade', 0.24);
const F_INSTANT = findWordFrame(beat, 'sync', 0.48);
const F_NUDGE = findWordFrame(beat, 'sync', 0.48);
const F_AUTO = findWordFrame(beat, 'nothing', 0.62);

// Phase A interactive click schedule (real popovers + instant mutation)
const FONT_OPEN_F = Math.max(118, F_FONTS - 24);
const FONT_PICK_F = Math.max(FONT_OPEN_F + 14, F_FONTS - 2);
const MON_OPEN_F = Math.max(FONT_PICK_F + 16, F_MONITORS - 10);
const MON_PICK_F = Math.max(MON_OPEN_F + 14, F_MONITORS + 10);
const COL_OPEN_F = Math.max(MON_PICK_F + 16, F_COLORS - 6);
const COL_PICK_F = Math.max(COL_OPEN_F + 14, F_COLORS + 14);

// Strict non-overlapping Phase A -> Phase B split
// Header "VERSE STUDIO" reaches opacity 0 strictly BEFORE "±2.00s SYNC NUDGE" fades in.
const SYNC_SPLIT = Math.max(COL_PICK_F + 56, F_INSTANT + 44, F_NUDGE - 60);
const PHASE_A_FADE_END = SYNC_SPLIT - 2;
const PHASE_A_FADE_START = PHASE_A_FADE_END - 22;
const PHASE_B_FADE_START = SYNC_SPLIT + 4;
const PHASE_B_FADE_END = PHASE_B_FADE_START + 22;

// Phase B sync slider drag cues
const DRAG_GRAB_F = PHASE_B_FADE_END + 6;
const DRAG_NEG_F = Math.max(DRAG_GRAB_F + 34, F_NUDGE + 24);
const DRAG_POS_F = Math.max(DRAG_NEG_F + 42, F_AUTO - 34);
const AUTO_RESET_F = Math.max(DRAG_POS_F + 34, F_AUTO + 8);

// ── Deterministic Studio Geometry (1920x1080) ────────────────────────────────
const WIN_X = 220;
const WIN_Y = 172;
const WIN_W = 1480;
const WIN_H = 776;

const BTN_W = 232;
const BTN_H = 48;
const BTN_GAP = 28;
const BTN_TOTAL_W = BTN_W * 3 + BTN_GAP * 2;
const BTN_GROUP_LEFT = (1920 - BTN_TOTAL_W) / 2; // 584
const BTN_CENTER_Y = WIN_Y + WIN_H - 48; // 900

const BTN_FONTS_X = BTN_GROUP_LEFT + BTN_W / 2; // 700
const BTN_MONITORS_X = BTN_GROUP_LEFT + BTN_W + BTN_GAP + BTN_W / 2; // 960
const BTN_COLORS_X = BTN_GROUP_LEFT + (BTN_W + BTN_GAP) * 2 + BTN_W / 2; // 1220

// Popover anchor bottom (absolute viewport Y)
const POPOVER_BOTTOM_Y = WIN_Y + WIN_H - 86; // 862

// Popover option click targets
const FONT_OPT_PLAYFAIR = { x: BTN_FONTS_X, y: POPOVER_BOTTOM_Y - 12 - 48 - 24 }; // 778
const MON_OPT_DISPLAY2 = { x: BTN_MONITORS_X, y: POPOVER_BOTTOM_Y - 12 - 27 }; // 823
const COL_OPT_CYAN = { x: BTN_COLORS_X + 74, y: POPOVER_BOTTOM_Y - 46 }; // 816

const STUDIO_CURSOR_PATH: CursorKeyframe[] = [
  { frame: FONT_OPEN_F - 24, x: 560, y: 690 },
  { frame: FONT_OPEN_F, x: BTN_FONTS_X, y: BTN_CENTER_Y, click: true },
  { frame: FONT_PICK_F, x: FONT_OPT_PLAYFAIR.x, y: FONT_OPT_PLAYFAIR.y, click: true },
  { frame: MON_OPEN_F, x: BTN_MONITORS_X, y: BTN_CENTER_Y, click: true },
  { frame: MON_PICK_F, x: MON_OPT_DISPLAY2.x, y: MON_OPT_DISPLAY2.y, click: true },
  { frame: COL_OPEN_F, x: BTN_COLORS_X, y: BTN_CENTER_Y, click: true },
  { frame: COL_PICK_F, x: COL_OPT_CYAN.x, y: COL_OPT_CYAN.y, click: true },
  { frame: PHASE_A_FADE_START, x: 1290, y: 742 },
];

// ── Phase B Slider Geometry (exact dead-center match with card padding) ────
const CARD_X = 260;
const CARD_Y = 300;
const CARD_W = 1400;
const CARD_H = 440;
const CARD_PAD_X = 72;
const SLIDER_LEFT = CARD_X + CARD_PAD_X; // 332
const SLIDER_W = CARD_W - CARD_PAD_X * 2; // 1256
const SLIDER_TRACK_H = 14;
const SLIDER_CENTER_Y = CARD_Y + 340; // 640 (absolute inside card)

const offsetToX = (secVal: number) => SLIDER_LEFT + ((secVal + 2) / 4) * SLIDER_W;

const DEMO_LINES = [
  'Floating through the velvet night',
  'Chasing signals in the light',
  'Harmonies across the stars',
];

const EQ_BARS = [0.62, 0.94, 0.72, 1.0, 0.84, 0.56];

const FONT_OPTIONS = [
  { label: 'Outfit', family: FONTS.display, italic: false, weight: 700 },
  { label: 'Playfair Display', family: FONTS.serif, italic: true, weight: 600 },
  { label: 'JetBrains Mono', family: FONTS.mono, italic: false, weight: 600 },
] as const;

const SWATCH_OPTIONS = [
  { label: 'Volt', hex: toOklchCss(STUDIO_OKLCH.acidVolt), oklch: STUDIO_OKLCH.acidVolt },
  { label: 'Slate', hex: toOklchCss(STUDIO_OKLCH.coolSteel), oklch: STUDIO_OKLCH.coolSteel },
  { label: 'White', hex: toOklchCss(STUDIO_OKLCH.primaryText), oklch: STUDIO_OKLCH.primaryText },
] as const;

function colorWithAlpha(cssOrOklch: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  if (cssOrOklch.startsWith('oklch(') || cssOrOklch.startsWith('oklab(')) {
    const inner = cssOrOklch.slice(cssOrOklch.indexOf('(') + 1, -1).split('/')[0].trim();
    const fn = cssOrOklch.startsWith('oklab(') ? 'oklab' : 'oklch';
    return `${fn}(${inner} / ${Number(a.toFixed(3))})`;
  }
  return withAlpha(STUDIO_OKLCH.focalAccent, a);
}

const hexToRgba = colorWithAlpha;

export const Beat7Studio: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const beatPulse = syntheticBeatPulse(frame, 128);

  // ── Phase A Visibility & Transitions ───────────────────────────────────────
  const phaseAOpacity =
    frame <= PHASE_A_FADE_END
      ? interpolate(frame, [0, 14, PHASE_A_FADE_START, PHASE_A_FADE_END], [0, 1, 1, 0], clampOpts)
      : 0;
  const phaseAScale = interpolate(
    frame,
    [0, 24, PHASE_A_FADE_START, PHASE_A_FADE_END],
    [0.955, 1.0, 1.028, 1.06],
    { ...clampOpts, easing: EASING.expoOut }
  );

  // Instant mutation states driven by cursor clicks
  const usePlayfair = frame >= FONT_PICK_F;
  const useDisplay2 = frame >= MON_PICK_F;
  const colorMix = interpolate(frame, [COL_PICK_F, COL_PICK_F + 7], [0, 1], clampOpts);
  const activeAccentOklch = mixOklab(STUDIO_OKLCH.focalAccent, STUDIO_OKLCH.coolSteel, colorMix);
  const secondaryGlowOklch = mixOklab(STUDIO_OKLCH.ambientWash, STUDIO_OKLCH.deepIndigo, colorMix);
  const activeAccent = toOklchCss(activeAccentOklch);
  const secondaryGlow = toOklchCss(secondaryGlowOklch);

  const fontPop = usePlayfair
    ? spring({ frame: frame - FONT_PICK_F, fps, config: SPRINGS.snappy })
    : 1;
  const monitorFlash = useDisplay2
    ? interpolate(frame - MON_PICK_F, [0, 4, 28], [0, 1, 0.25], clampOpts)
    : 0;

  // Popover open/close envelopes
  const fontPopOpen =
    frame >= FONT_OPEN_F && frame < MON_OPEN_F - 2
      ? spring({ frame: frame - FONT_OPEN_F, fps, config: SPRINGS.snappy })
      : 0;
  const monPopOpen =
    frame >= MON_OPEN_F && frame < COL_OPEN_F - 2
      ? spring({ frame: frame - MON_OPEN_F, fps, config: SPRINGS.snappy })
      : 0;
  const colPopOpen =
    frame >= COL_OPEN_F && frame < PHASE_A_FADE_START
      ? spring({ frame: frame - COL_OPEN_F, fps, config: SPRINGS.snappy })
      : 0;

  // Cycling demo track lyric line
  const lineIndex = Math.floor(frame / 105) % DEMO_LINES.length;
  const activeLine = DEMO_LINES[lineIndex];
  const lineWords = activeLine.split(' ');
  const lineLocal = frame % 105;
  const activeWordIdx = Math.min(
    lineWords.length - 1,
    Math.floor((lineLocal / 92) * lineWords.length)
  );
  const trackProgress = ((frame * 0.42) % 100) / 100;
  const demoSeconds = 42 + Math.floor(frame / 60);

  // ── Phase B Visibility & Sync Offset ───────────────────────────────────────
  const phaseBOpacity =
    frame >= PHASE_B_FADE_START
      ? interpolate(frame, [PHASE_B_FADE_START, PHASE_B_FADE_END], [0, 1], clampOpts)
      : 0;
  const phaseBScale = interpolate(
    frame,
    [PHASE_B_FADE_START, PHASE_B_FADE_END + 14, BEAT_DUR],
    [0.94, 1.0, 1.032],
    { ...clampOpts, easing: EASING.expoOut }
  );

  // Offset curve: 0.00 -> -0.35 -> +0.42 -> auto-reset 0.00 (matches SmoothCursor expoOut exactly!)
  let syncOffsetSec = 0;
  if (frame >= DRAG_GRAB_F && frame < DRAG_NEG_F) {
    const t = interpolate(frame, [DRAG_GRAB_F, DRAG_NEG_F], [0, 1], {
      ...clampOpts,
      easing: EASING.expoOut,
    });
    syncOffsetSec = interpolate(t, [0, 1], [0, -0.35]);
  } else if (frame >= DRAG_NEG_F && frame < DRAG_POS_F) {
    const t = interpolate(frame, [DRAG_NEG_F, DRAG_POS_F], [0, 1], {
      ...clampOpts,
      easing: EASING.expoOut,
    });
    syncOffsetSec = interpolate(t, [0, 1], [-0.35, 0.42]);
  } else if (frame >= DRAG_POS_F && frame < AUTO_RESET_F) {
    syncOffsetSec = 0.42;
  } else if (frame >= AUTO_RESET_F) {
    const snap = spring({ frame: frame - AUTO_RESET_F, fps, config: SPRINGS.snappy });
    syncOffsetSec = interpolate(snap, [0, 1], [0.42, 0]);
  }

  const formattedOffset = `${syncOffsetSec > 0.004 ? '+' : syncOffsetSec < -0.004 ? '-' : '+'}${Math.abs(syncOffsetSec).toFixed(2)}s`;
  const offsetColor =
    Math.abs(syncOffsetSec) < 0.02
      ? COLORS.text.primary
      : syncOffsetSec < 0
        ? COLORS.accent.cyan
        : COLORS.accent.ember;

  const autoResetFlash =
    frame >= AUTO_RESET_F
      ? interpolate(frame - AUTO_RESET_F, [0, 6, 38], [0, 1, 0.2], clampOpts)
      : 0;

  const syncCursorPath: CursorKeyframe[] = [
    { frame: DRAG_GRAB_F - 18, x: 1090, y: 690 },
    { frame: DRAG_GRAB_F, x: offsetToX(0), y: SLIDER_CENTER_Y, click: true },
    { frame: DRAG_NEG_F, x: offsetToX(-0.35), y: SLIDER_CENTER_Y },
    { frame: DRAG_POS_F, x: offsetToX(0.42), y: SLIDER_CENTER_Y },
    { frame: AUTO_RESET_F + 26, x: offsetToX(0.42) + 46, y: SLIDER_CENTER_Y + 58 },
  ];

  const renderPhaseA = frame <= PHASE_A_FADE_END + 1;
  const renderPhaseB = frame >= PHASE_B_FADE_START - 1;

  return (
    <AmbientBackdrop
      baseColor={COLORS.obsidian.void}
      primaryColor={renderPhaseB ? COLORS.accent.ember : secondaryGlow}
      secondaryColor={renderPhaseB ? COLORS.accent.cyan : activeAccent}
      tertiaryColor={COLORS.accent.violet}
      glowOpacity={0.22 + beatPulse * 0.06}
    >
      {/* ════════════════ PHASE A: VERSE STUDIO ════════════════ */}
      {renderPhaseA && (
        <AbsoluteFill style={{ opacity: phaseAOpacity }}>
          {/* Clean Header (strictly fades to 0 BEFORE Phase B header enters) */}
          <div
            style={{
              position: 'absolute',
              top: SAFE_MARGIN.y - 6,
              left: SAFE_MARGIN.x,
              right: SAFE_MARGIN.x,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <SnappyTextStretch
              text="VERSE STUDIO"
              startFrame={0}
              durationFrames={22}
              fontFamily={FONTS.display}
              fontSize={48}
              fontWeight={800}
              letterSpacing="-0.025em"
              color={COLORS.text.primary}
              textAlign="left"
            />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontFamily: FONTS.mono,
                fontSize: 17,
                color: COLORS.text.secondary,
                letterSpacing: '0.03em',
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  backgroundColor: 'oklch(0.773 0.130 237.1)',
                  boxShadow: '0 0 12px oklab(0.7729 -0.0709 -0.1095 / 0.700)',
                }}
              />
              LOOPING DEMO TRACK
            </div>
          </div>

          {/* Full-Scale Sleek Verse Studio Window */}
          <div
            style={{
              position: 'absolute',
              left: WIN_X,
              top: WIN_Y,
              width: WIN_W,
              height: WIN_H,
              borderRadius: RADIUS.xl,
              backgroundColor: 'oklab(0.1551 -0.0034 -0.0094 / 0.940)',
              boxShadow: `${SHADOWS.cardActive}, 0 0 90px -24px ${hexToRgba(activeAccent, 0.28)}`,
              border: `1px solid ${COLORS.border.soft}`,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              transform: `scale(${phaseAScale})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Top Window Bar */}
            <div
              style={{
                height: 60,
                padding: '0 26px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: `1px solid ${COLORS.border.hairline}`,
                backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.020)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <VerseLogoSVG size={28} soundwaveProgress={(frame % 120) / 120} />
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontSize: 20,
                    fontWeight: 700,
                    color: COLORS.text.primary,
                    letterSpacing: '-0.015em',
                  }}
                >
                  Verse Studio
                </span>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 13,
                    color: COLORS.text.muted,
                    marginLeft: 6,
                  }}
                >
                  Demo · Looping
                </span>
              </div>

              {/* Monitor Target Status Pill (reacts instantaneously to Display 2 click!) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 14px',
                  borderRadius: RADIUS.pill,
                  backgroundColor: useDisplay2
                    ? hexToRgba(activeAccent, 0.16 + monitorFlash * 0.22)
                    : 'oklab(1.0000 -0.0000 -0.0000 / 0.060)',
                  border: `1px solid ${useDisplay2 ? hexToRgba(activeAccent, 0.55) : COLORS.border.hairline}`,
                  boxShadow: useDisplay2
                    ? `0 0 ${22 + monitorFlash * 18}px ${hexToRgba(activeAccent, 0.36)}`
                    : 'none',
                  fontFamily: FONTS.mono,
                  fontSize: 13,
                  fontWeight: 600,
                  color: useDisplay2 ? COLORS.text.pure : COLORS.text.secondary,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: useDisplay2 ? activeAccent : 'oklch(0.773 0.130 237.1)',
                  }}
                />
                {useDisplay2 ? 'Display 2 · Primary' : 'Display 1 · 1080p'}
              </div>
            </div>

            {/* Live Demo Preview Stage */}
            <div
              style={{
                flex: 1,
                margin: '20px 26px 12px',
                borderRadius: RADIUS.lg,
                position: 'relative',
                overflow: 'hidden',
                backgroundColor: COLORS.obsidian.base,
                border: `1px solid ${useDisplay2 ? hexToRgba(activeAccent, 0.38) : COLORS.border.hairline}`,
                boxShadow: useDisplay2
                  ? `inset 0 0 0 1px ${hexToRgba(activeAccent, 0.25)}, 0 0 40px -12px ${hexToRgba(activeAccent, 0.35)}`
                  : SHADOWS.glassInset,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              {/* Soft Blurred Album Background */}
              <Img
                src={staticFile('fresh/starlight-odyssey-cover.png')}
                style={{
                  position: 'absolute',
                  inset: '-15%',
                  width: '130%',
                  height: '130%',
                  objectFit: 'cover',
                  filter: 'blur(72px) saturate(1.35)',
                  opacity: 0.24,
                  transform: `scale(${1 + beatPulse * 0.03})`,
                }}
              />

              {/* Live Accent Ambient Radial Bloom (shifts Ember -> Cyan instantly on swatch click) */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: oklabRadialGradient('58% 58% at 50% 52%', [
                    [{ ...activeAccentOklch, alpha: 0.24 + beatPulse * 0.12 }, '0%'],
                    [{ ...secondaryGlowOklch, alpha: 0.12 }, '48%'],
                    [{ ...STUDIO_OKLCH.canvas, alpha: 0.88 }, '100%'],
                  ]),
                }}
              />

              {/* Top-left Track Meta */}
              <div
                style={{
                  position: 'absolute',
                  top: 22,
                  left: 26,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  zIndex: 4,
                }}
              >
                <Img
                  src={staticFile('fresh/starlight-odyssey-cover.png')}
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 12,
                    objectFit: 'cover',
                    boxShadow: SHADOWS.card,
                  }}
                />
                <div>
                  <div
                    style={{
                      fontFamily: FONTS.display,
                      fontSize: 21,
                      fontWeight: 700,
                      color: COLORS.text.primary,
                      lineHeight: 1.15,
                    }}
                  >
                    Starlight Odyssey
                  </div>
                  <div
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize: 15,
                      color: COLORS.text.secondary,
                      marginTop: 2,
                    }}
                  >
                    Aura Ensemble
                  </div>
                </div>
              </div>

              {/* Top-right Live EQ & Active Display Output Callout */}
              <div
                style={{
                  position: 'absolute',
                  top: 26,
                  right: 28,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 18,
                  zIndex: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 24 }}>
                  {EQ_BARS.map((base, idx) => {
                    const wave = 0.45 + 0.55 * Math.abs(Math.sin(frame * 0.14 + idx * 1.05));
                    const h = Math.max(5, Math.round(base * (0.45 + beatPulse * 0.55) * wave * 24));
                    return (
                      <div
                        key={idx}
                        style={{
                          width: 4,
                          height: h,
                          borderRadius: RADIUS.pill,
                          backgroundColor: activeAccent,
                        }}
                      />
                    );
                  })}
                </div>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 14,
                    color: COLORS.text.secondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  0:{String(demoSeconds).padStart(2, '0')} / 3:30
                </span>
              </div>

              {/* Hero Live Lyric Line (mutates font & accent color instantaneously!) */}
              <div
                style={{
                  position: 'relative',
                  zIndex: 5,
                  padding: '0 84px',
                  textAlign: 'center',
                  transform: `scale(${interpolate(fontPop, [0, 1], [0.92, 1]) * (1 + beatPulse * 0.018)})`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    columnGap: '0.26em',
                    rowGap: '0.12em',
                    fontFamily: usePlayfair ? FONTS.serif : FONTS.display,
                    fontStyle: usePlayfair ? 'italic' : 'normal',
                    fontWeight: usePlayfair ? 600 : 800,
                    fontSize: usePlayfair ? 78 : 74,
                    letterSpacing: usePlayfair ? '-0.01em' : '-0.03em',
                    lineHeight: 1.12,
                  }}
                >
                  {lineWords.map((word, idx) => {
                    const isActive = idx === activeWordIdx;
                    const isPast = idx < activeWordIdx;
                    return (
                      <span
                        key={`${lineIndex}_${word}_${idx}`}
                        style={{
                          color: isActive
                            ? activeAccent
                            : isPast
                              ? COLORS.text.primary
                              : 'oklch(0.440 0.010 250)',
                          textShadow: isActive
                            ? `0 0 38px ${hexToRgba(activeAccent, 0.58)}`
                            : 'none',
                        }}
                      >
                        {word}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Demo Track Progress Scrubber */}
              <div
                style={{
                  position: 'absolute',
                  left: 36,
                  right: 36,
                  bottom: 24,
                  height: 4,
                  borderRadius: RADIUS.pill,
                  backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, 20 + trackProgress * 65)}%`,
                    height: '100%',
                    borderRadius: RADIUS.pill,
                    backgroundColor: activeAccent,
                    boxShadow: `0 0 12px ${hexToRgba(activeAccent, 0.75)}`,
                  }}
                />
              </div>
            </div>

            {/* Bottom Toolbar: 3 Real Trigger Buttons */}
            <div
              style={{
                height: 84,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: BTN_GAP,
                paddingBottom: 12,
              }}
            >
              {[
                {
                  label: 'Fonts',
                  active: fontPopOpen > 0.05 || usePlayfair,
                  accent: activeAccent,
                  sub: usePlayfair ? 'Playfair' : 'Outfit',
                },
                {
                  label: 'Monitors',
                  active: monPopOpen > 0.05 || useDisplay2,
                  accent: activeAccent,
                  sub: useDisplay2 ? 'Display 2' : 'Display 1',
                },
                {
                  label: 'Colors',
                  active: colPopOpen > 0.05 || colorMix > 0.1,
                  accent: activeAccent,
                  sub: colorMix > 0.5 ? '250° Slate' : '118° Volt',
                },
              ].map((btn) => (
                <div
                  key={btn.label}
                  style={{
                    width: BTN_W,
                    height: BTN_H,
                    boxSizing: 'border-box',
                    borderRadius: RADIUS.pill,
                    backgroundColor: btn.active
                      ? hexToRgba(btn.accent, 0.16)
                      : 'oklab(1.0000 -0.0000 -0.0000 / 0.060)',
                    border: `1px solid ${btn.active ? hexToRgba(btn.accent, 0.55) : COLORS.border.soft}`,
                    boxShadow: btn.active
                      ? `0 0 22px -6px ${hexToRgba(btn.accent, 0.45)}, inset 0 1px 0 oklab(1.0000 -0.0000 -0.0000 / 0.200)`
                      : SHADOWS.glassInset,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '0 22px',
                    whiteSpace: 'nowrap',
                    fontFamily: FONTS.sans,
                  }}
                >
                  <span
                    style={{
                      fontSize: 17,
                      fontWeight: 600,
                      color: COLORS.text.primary,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {btn.label}
                  </span>
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 12,
                      color: btn.active ? activeAccent : COLORS.text.muted,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {btn.sub}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* ── Real Floating Glass Popover: FONTS ── */}
          {fontPopOpen > 0.01 && (
            <div
              style={{
                position: 'absolute',
                left: BTN_FONTS_X - 145,
                top: POPOVER_BOTTOM_Y - 168,
                width: 290,
                height: 168,
                padding: 12,
                boxSizing: 'border-box',
                borderRadius: RADIUS.md + 2,
                backgroundColor: 'oklab(0.1919 -0.0034 -0.0094 / 0.960)',
                border: `1px solid ${COLORS.border.bright}`,
                boxShadow: SHADOWS.cardActive,
                opacity: interpolate(fontPopOpen, [0, 0.35, 1], [0, 1, 1], clampOpts),
                transform: `translateY(${interpolate(fontPopOpen, [0, 1], [14, 0])}px) scale(${interpolate(fontPopOpen, [0, 1], [0.94, 1])})`,
                transformOrigin: 'bottom center',
                zIndex: 40,
              }}
            >
              {FONT_OPTIONS.map((opt) => {
                const selected = usePlayfair ? opt.label === 'Playfair Display' : opt.label === 'Outfit';
                return (
                  <div
                    key={opt.label}
                    style={{
                      height: 48,
                      padding: '0 16px',
                      borderRadius: RADIUS.sm,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: selected ? hexToRgba(activeAccent, 0.2) : 'transparent',
                      color: selected ? COLORS.text.pure : COLORS.text.secondary,
                      fontFamily: opt.family,
                      fontStyle: opt.italic ? 'italic' : 'normal',
                      fontWeight: opt.weight,
                      fontSize: 18,
                    }}
                  >
                    <span>{opt.label}</span>
                    {selected && (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: activeAccent,
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Real Floating Glass Popover: MONITORS ── */}
          {monPopOpen > 0.01 && (
            <div
              style={{
                position: 'absolute',
                left: BTN_MONITORS_X - 148,
                top: POPOVER_BOTTOM_Y - 132,
                width: 296,
                height: 132,
                padding: 12,
                boxSizing: 'border-box',
                borderRadius: RADIUS.md + 2,
                backgroundColor: 'oklab(0.1919 -0.0034 -0.0094 / 0.960)',
                border: `1px solid ${COLORS.border.bright}`,
                boxShadow: SHADOWS.cardActive,
                opacity: interpolate(monPopOpen, [0, 0.35, 1], [0, 1, 1], clampOpts),
                transform: `translateY(${interpolate(monPopOpen, [0, 1], [14, 0])}px) scale(${interpolate(monPopOpen, [0, 1], [0.94, 1])})`,
                transformOrigin: 'bottom center',
                zIndex: 40,
              }}
            >
              {[
                { label: 'Display 1 · 1080p', isSelected: !useDisplay2 },
                { label: 'Display 2 · Primary', isSelected: useDisplay2 },
              ].map((mon) => (
                <div
                  key={mon.label}
                  style={{
                    height: 54,
                    padding: '0 16px',
                    borderRadius: RADIUS.sm,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: mon.isSelected ? hexToRgba(activeAccent, 0.2) : 'transparent',
                    fontFamily: FONTS.mono,
                    fontSize: 15,
                    fontWeight: 600,
                    color: mon.isSelected ? COLORS.text.pure : COLORS.text.secondary,
                  }}
                >
                  <span>{mon.label}</span>
                  {mon.isSelected && (
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: activeAccent,
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── Real Floating Glass Popover: COLORS ── */}
          {colPopOpen > 0.01 && (
            <div
              style={{
                position: 'absolute',
                left: BTN_COLORS_X - 132,
                top: POPOVER_BOTTOM_Y - 114,
                width: 264,
                height: 114,
                padding: '14px 20px 22px',
                boxSizing: 'border-box',
                borderRadius: RADIUS.md + 2,
                backgroundColor: 'oklab(0.1919 -0.0034 -0.0094 / 0.960)',
                border: `1px solid ${COLORS.border.bright}`,
                boxShadow: SHADOWS.cardActive,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                alignItems: 'center',
                opacity: interpolate(colPopOpen, [0, 0.35, 1], [0, 1, 1], clampOpts),
                transform: `translateY(${interpolate(colPopOpen, [0, 1], [14, 0])}px) scale(${interpolate(colPopOpen, [0, 1], [0.94, 1])})`,
                transformOrigin: 'bottom center',
                zIndex: 40,
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 12,
                  color: COLORS.text.muted,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                Accent Swatch
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
                {SWATCH_OPTIONS.map((sw) => {
                  const selected =
                    sw.hex === COLORS.accent.cyan ? colorMix > 0.4 : sw.hex === COLORS.accent.ember && colorMix <= 0.4;
                  return (
                    <div
                      key={sw.hex}
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        backgroundColor: sw.hex,
                        boxShadow: selected
                          ? `0 0 0 3px oklch(0.192 0.010 250.0), 0 0 0 5px ${COLORS.text.pure}, 0 0 24px ${hexToRgba(sw.hex, 0.65)}`
                          : `0 0 16px -4px ${hexToRgba(sw.hex, 0.45)}`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* SmoothCursor Clicking Each Real Trigger & Popover Option */}
          <SmoothCursor
            path={STUDIO_CURSOR_PATH}
            size={34}
            accentColor={activeAccent}
            showRippleOnClick
          />
        </AbsoluteFill>
      )}

      {/* ════════════════ PHASE B: ±2.00s SYNC NUDGE ════════════════ */}
      {renderPhaseB && (
        <AbsoluteFill style={{ opacity: phaseBOpacity }}>
          {/* Clean Header — ONLY renders after Phase A header is completely gone */}
          <div
            style={{
              position: 'absolute',
              top: SAFE_MARGIN.y + 18,
              left: SAFE_MARGIN.x,
              right: SAFE_MARGIN.x,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontFamily: FONTS.display,
                fontSize: 64,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: COLORS.text.primary,
                lineHeight: 1.05,
              }}
            >
              <span style={{ color: COLORS.accent.ember }}>±2.00s</span> SYNC NUDGE
            </div>
          </div>

          {/* Oversized Sleek Per-Song Sync Slider Card */}
          <div
            style={{
              position: 'absolute',
              left: CARD_X,
              top: CARD_Y,
              width: CARD_W,
              height: CARD_H,
              borderRadius: RADIUS.xl,
              backgroundColor: 'oklab(0.1738 -0.0034 -0.0094 / 0.940)',
              border: `1px solid ${COLORS.border.soft}`,
              boxShadow: `${SHADOWS.cardActive}, 0 0 80px -28px ${hexToRgba(offsetColor === COLORS.text.primary ? COLORS.accent.ember : offsetColor, 0.34)}`,
              boxSizing: 'border-box',
              transform: `scale(${phaseBScale})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Top Row: Label + Live Tabular Numeric Readout */}
            <div
              style={{
                position: 'absolute',
                left: CARD_PAD_X,
                right: CARD_PAD_X,
                top: 46,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: FONTS.display,
                    fontSize: 34,
                    fontWeight: 700,
                    color: COLORS.text.primary,
                    letterSpacing: '-0.02em',
                  }}
                >
                  Per-Song Sync Offset
                </div>
                <div
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 20,
                    color: COLORS.text.secondary,
                    marginTop: 6,
                  }}
                >
                  Starlight Odyssey — Aura Ensemble
                </div>
              </div>

              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 82,
                  fontWeight: 700,
                  color: offsetColor,
                  letterSpacing: '-0.03em',
                  fontVariantNumeric: 'tabular-nums',
                  textShadow:
                    Math.abs(syncOffsetSec) > 0.02
                      ? `0 0 36px ${hexToRgba(offsetColor, 0.45)}`
                      : 'none',
                }}
              >
                {formattedOffset}
              </div>
            </div>

            {/* Live Beat-Grid Alignment Strip (visually responds to slider drag!) */}
            <div
              style={{
                position: 'absolute',
                left: CARD_PAD_X,
                right: CARD_PAD_X,
                top: 196,
                height: 58,
                overflow: 'hidden',
                borderRadius: RADIUS.sm,
                backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.030)',
                border: `1px solid ${COLORS.border.hairline}`,
              }}
            >
              {/* Fixed Beat Reference Ticks */}
              {Array.from({ length: 19 }).map((_, idx) => {
                const xPct = (idx / 18) * 100;
                const major = idx % 3 === 0;
                return (
                  <div
                    key={`b_${idx}`}
                    style={{
                      position: 'absolute',
                      left: `${xPct}%`,
                      top: major ? 8 : 18,
                      bottom: major ? 8 : 18,
                      width: major ? 2 : 1,
                      backgroundColor: major
                        ? 'oklab(1.0000 -0.0000 -0.0000 / 0.280)'
                        : 'oklab(1.0000 -0.0000 -0.0000 / 0.100)',
                    }}
                  />
                );
              })}
              {/* Shifted Lyric Timing Markers */}
              {Array.from({ length: 6 }).map((_, idx) => {
                const basePct = 10 + idx * 16;
                const shiftPct = (syncOffsetSec / 2) * 12;
                const livePct = basePct + shiftPct;
                return (
                  <div
                    key={`l_${idx}`}
                    style={{
                      position: 'absolute',
                      left: `${livePct}%`,
                      top: 14,
                      width: 6,
                      height: 30,
                      borderRadius: 3,
                      backgroundColor:
                        Math.abs(syncOffsetSec) < 0.02 ? 'oklch(0.773 0.130 237.1)' : offsetColor,
                      transform: 'translateX(-50%)',
                      boxShadow: `0 0 14px ${hexToRgba(Math.abs(syncOffsetSec) < 0.02 ? 'oklch(0.773 0.130 237.1)' : offsetColor, 0.65)}`,
                    }}
                  />
                );
              })}
            </div>

            {/* Slider Track Area — locked strictly to SLIDER_CENTER_Y - CARD_Y (340px) */}
            <div
              style={{
                position: 'absolute',
                left: CARD_PAD_X,
                right: CARD_PAD_X,
                top: 340 - SLIDER_TRACK_H / 2,
              }}
            >
              {/* Center Zero Hairline */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: -15,
                  width: 2,
                  height: 44,
                  backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.280)',
                  transform: 'translateX(-50%)',
                }}
              />

              {/* Track Groove */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: SLIDER_TRACK_H,
                  borderRadius: RADIUS.pill,
                  backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.120)',
                }}
              >
                {/* Active Range Fill from 0.00s to thumb */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${Math.min(50, 50 + (syncOffsetSec / 4) * 100)}%`,
                    width: `${(Math.abs(syncOffsetSec) / 4) * 100}%`,
                    borderRadius: RADIUS.pill,
                    backgroundColor: offsetColor,
                    boxShadow: `0 0 20px ${hexToRgba(offsetColor, 0.65)}`,
                  }}
                />

                {/* Oversized Draggable Thumb */}
                <div
                  style={{
                    position: 'absolute',
                    left: `${((syncOffsetSec + 2) / 4) * 100}%`,
                    top: '50%',
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    backgroundColor: COLORS.text.pure,
                    transform: 'translate(-50%, -50%)',
                    boxShadow: `0 6px 24px oklab(0.1100 -0.0021 -0.0056 / 0.650), 0 0 0 4px ${hexToRgba(offsetColor, 0.45)}`,
                  }}
                />
              </div>

              {/* Scale Labels */}
              <div
                style={{
                  marginTop: 32,
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontFamily: FONTS.mono,
                  fontSize: 18,
                  color: COLORS.text.muted,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>-2.00s</span>
                <span>-1.00s</span>
                <span style={{ color: COLORS.text.secondary, fontWeight: 700 }}>0.00s</span>
                <span>+1.00s</span>
                <span>+2.00s</span>
              </div>
            </div>
          </div>

          {/* Subtle Auto-Reset Caption Underneath */}
          <div
            style={{
              position: 'absolute',
              top: 798,
              left: SAFE_MARGIN.x,
              right: SAFE_MARGIN.x,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 14,
              fontFamily: FONTS.mono,
              fontSize: 23,
              color:
                autoResetFlash > 0.25 ? COLORS.text.pure : COLORS.text.secondary,
              letterSpacing: '0.02em',
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                backgroundColor: autoResetFlash > 0.25 ? 'oklch(0.773 0.130 237.1)' : COLORS.accent.ember,
                boxShadow:
                  autoResetFlash > 0.25
                    ? '0 0 18px oklab(0.7729 -0.0709 -0.1095 / 0.900)'
                    : `0 0 12px ${COLORS.accent.emberGlow}`,
              }}
            />
            Auto-resets on next track
          </div>

          {/* Snap Ripple on Auto-Reset */}
          {frame >= AUTO_RESET_F && (
            <RippleRing
              x={offsetToX(0)}
              y={SLIDER_CENTER_Y}
              startFrame={AUTO_RESET_F}
              durationFrames={36}
              maxRadius={115}
              color="oklch(0.773 0.130 237.1)"
              strokeWidth={3}
            />
          )}

          {/* Cursor dragging slider thumb */}
          <SmoothCursor
            path={syncCursorPath}
            size={36}
            accentColor={COLORS.accent.ember}
            showRippleOnClick
          />
        </AbsoluteFill>
      )}
    </AmbientBackdrop>
  );
};
