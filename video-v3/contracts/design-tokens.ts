import { Easing, type SpringConfig } from 'remotion';
import {
  MAX_CHROMA,
  SEED_HUE,
  toOklchCss,
  withAlpha,
  type OklchColor,
} from './oklab-color';

/**
 * Verse (AuraStage v1.2.3) Video v3 — High-Contrast Matte Pale-Black + Dull Slate-Blue + Acid Volt
 *
 * 85% of every frame stays Matte Pale-Black & Dull Slate-Blue so Acid Volt hits hard.
 * - Canvas Backdrop (Pale Black): oklch(0.14 0.008 250)
 * - Dull Slate Surface:           oklch(0.20 0.018 250)
 * - Muted Blue Hairline / Grid:   oklch(0.32 0.024 250)
 * - Dull Slate-Blue Secondary:    oklch(0.66 0.022 250)
 * - Primary Crisp White:          oklch(0.97 0.004 250)
 * - High-Pop Acid Volt Accent:    oklch(0.89 0.205 118)
 * - Knockout Dark Text (on Volt): oklch(0.13 0.010 250)
 */

export const VIDEO = {
  width: 1920,
  height: 1080,
  fps: 60,
  durationSeconds: 82.3,
  durationInFrames: 4938,
  bpm: 104,
  framesPerBeat: (60 / 104) * 60, // ~34.615 frames per beat at 60fps
} as const;

export const SAFE_MARGIN = {
  ratio: 0.08,
  x: 154, // 8% of 1920
  y: 86, // 8% of 1080
  contentWidth: 1920 - 154 * 2, // 1612px
  contentHeight: 1080 - 86 * 2, // 908px
} as const;

/** Canonical OKLCH palette objects for rectangular Oklab math & gradients. */
export const STUDIO_OKLCH = {
  seedHue: SEED_HUE,
  maxChroma: MAX_CHROMA,

  // Exact locked user tokens
  canvas: { l: 0.14, c: 0.008, h: 250 } satisfies OklchColor,
  elevated: { l: 0.20, c: 0.018, h: 250 } satisfies OklchColor,
  hairline: { l: 0.32, c: 0.024, h: 250 } satisfies OklchColor,
  mutedText: { l: 0.66, c: 0.022, h: 250 } satisfies OklchColor,
  primaryText: { l: 0.97, c: 0.004, h: 250 } satisfies OklchColor,
  acidVolt: { l: 0.89, c: 0.205, h: 118 } satisfies OklchColor,
  focalAccent: { l: 0.89, c: 0.205, h: 118 } satisfies OklchColor,
  knockoutDark: { l: 0.13, c: 0.010, h: 250 } satisfies OklchColor,

  // Derived dull slate-blue depth ramp (keeps 85% matte pale-black/slate-blue)
  voidDeep: { l: 0.09, c: 0.007, h: 250 } satisfies OklchColor,
  canvasLow: { l: 0.12, c: 0.008, h: 250 } satisfies OklchColor,
  elevatedSheen: { l: 0.25, c: 0.020, h: 250 } satisfies OklchColor,
  surfaceHover: { l: 0.24, c: 0.020, h: 250 } satisfies OklchColor,
  slateDepth: { l: 0.30, c: 0.026, h: 250 } satisfies OklchColor,
  borderSoft: { l: 0.36, c: 0.026, h: 250 } satisfies OklchColor,
  borderBright: { l: 0.48, c: 0.028, h: 250 } satisfies OklchColor,
  textSecondary: { l: 0.80, c: 0.014, h: 250 } satisfies OklchColor,
  textSubtle: { l: 0.46, c: 0.018, h: 250 } satisfies OklchColor,
  ambientWash: { l: 0.34, c: 0.036, h: 250 } satisfies OklchColor,
  ambientWashCool: { l: 0.32, c: 0.032, h: 238 } satisfies OklchColor,
  ambientWashSeed: { l: 0.30, c: 0.034, h: 258 } satisfies OklchColor,

  // Secondary muted slate-blue accents (keep quiet so Acid Volt pops!)
  coolSteel: { l: 0.66, c: 0.028, h: 245 } satisfies OklchColor,
  deepIndigo: { l: 0.48, c: 0.042, h: 258 } satisfies OklchColor,
  softIndigo: { l: 0.56, c: 0.038, h: 256 } satisfies OklchColor,
  coolHighlight: { l: 0.84, c: 0.016, h: 250 } satisfies OklchColor,
  focalSoft: { l: 0.88, c: 0.012, h: 250 } satisfies OklchColor,

  // Engine-authentic tokens
  imessageTrueBlue: { l: 0.62, c: 0.140, h: 250 } satisfies OklchColor,
  imessageIncoming: { l: 0.24, c: 0.018, h: 250 } satisfies OklchColor,
  codestyleCursorRed: { l: 0.89, c: 0.205, h: 118 } satisfies OklchColor, // Cohesive Acid Volt terminal cursor

  // Beat 1 boring white box contrast tokens
  boringPaper: { l: 0.93, c: 0.003, h: 250 } satisfies OklchColor,
  boringBackdrop: { l: 0.20, c: 0.006, h: 250 } satisfies OklchColor,
  boringInk: { l: 0.26, c: 0.006, h: 250 } satisfies OklchColor,
  boringMuted: { l: 0.56, c: 0.008, h: 250 } satisfies OklchColor,
} as const;

export const COLORS = {
  obsidian: {
    void: toOklchCss(STUDIO_OKLCH.canvas),
    base: toOklchCss(STUDIO_OKLCH.canvas),
    elevated: toOklchCss(STUDIO_OKLCH.elevated),
    surface: toOklchCss(STUDIO_OKLCH.elevated),
    notchFill: toOklchCss(STUDIO_OKLCH.canvas),
  },
  accent: {
    ember: toOklchCss(STUDIO_OKLCH.acidVolt), // Primary High-Pop Acid Volt
    emberSoft: withAlpha(STUDIO_OKLCH.acidVolt, 0.16),
    emberGlow: withAlpha(STUDIO_OKLCH.acidVolt, 0.34),
    violet: toOklchCss(STUDIO_OKLCH.deepIndigo), // Quiet Dull Slate-Indigo
    violetSoft: withAlpha(STUDIO_OKLCH.ambientWash, 0.30),
    cyan: toOklchCss(STUDIO_OKLCH.coolSteel), // Dull Slate-Blue
    cyanSoft: withAlpha(STUDIO_OKLCH.coolSteel, 0.20),
    pink: toOklchCss(STUDIO_OKLCH.softIndigo),
    amber: toOklchCss(STUDIO_OKLCH.acidVolt),
  },
  engine: {
    imessageBlue: toOklchCss(STUDIO_OKLCH.imessageTrueBlue),
    imessageBlueGlow: withAlpha(STUDIO_OKLCH.imessageTrueBlue, 0.32),
    imessageIncoming: toOklchCss(STUDIO_OKLCH.imessageIncoming),
    codestyleCursorRed: toOklchCss(STUDIO_OKLCH.acidVolt),
    codestyleCursorGlow: withAlpha(STUDIO_OKLCH.acidVolt, 0.45),
    codestyleKeyword: toOklchCss(STUDIO_OKLCH.acidVolt),
    codestyleString: toOklchCss(STUDIO_OKLCH.primaryText),
    weatherAmber: toOklchCss(STUDIO_OKLCH.acidVolt),
    weatherSky: toOklchCss(STUDIO_OKLCH.coolSteel),
    weatherTeal: toOklchCss(STUDIO_OKLCH.mutedText),
  },
  text: {
    primary: toOklchCss(STUDIO_OKLCH.primaryText),
    pure: toOklchCss(STUDIO_OKLCH.primaryText),
    secondary: toOklchCss(STUDIO_OKLCH.textSecondary),
    muted: toOklchCss(STUDIO_OKLCH.mutedText),
    subtle: toOklchCss(STUDIO_OKLCH.textSubtle),
    inkDark: toOklchCss(STUDIO_OKLCH.knockoutDark), // Knockout Dark on Volt
  },
  border: {
    hairline: toOklchCss(STUDIO_OKLCH.hairline),
    soft: toOklchCss(STUDIO_OKLCH.borderSoft),
    bright: toOklchCss(STUDIO_OKLCH.borderBright),
    glassTop: withAlpha(STUDIO_OKLCH.primaryText, 0.24),
  },
} as const;

export const SHADOWS = {
  card: `0 24px 64px -18px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.84)}, 0 0 0 1px ${toOklchCss(STUDIO_OKLCH.hairline)}`,
  cardActive: `0 32px 80px -20px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.90)}, 0 0 0 1px ${toOklchCss(STUDIO_OKLCH.borderSoft)}`,
  glassInset: `inset 0 1px 0 ${withAlpha(STUDIO_OKLCH.primaryText, 0.22)}, inset 0 -1px 0 ${withAlpha(STUDIO_OKLCH.hairline, 0.65)}`,
  notchDrop: `0 22px 58px -12px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.82)}`,
  emberHalo: `0 0 42px -8px ${withAlpha(STUDIO_OKLCH.acidVolt, 0.30)}`,
  cyanHalo: `0 0 42px -8px ${withAlpha(STUDIO_OKLCH.coolSteel, 0.24)}`,
  keycap: `0 10px 24px -6px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.78)}, inset 0 1px 0 ${withAlpha(STUDIO_OKLCH.primaryText, 0.14)}, inset 0 -3px 0 ${withAlpha(STUDIO_OKLCH.voidDeep, 0.50)}`,
} as const;

export const FONTS = {
  display: '"Outfit", "Inter", system-ui, sans-serif',
  serif: '"Playfair Display", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
  sans: '"Inter", system-ui, sans-serif',
} as const;

export const RADIUS = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 9999,
} as const;

export const BEZIER = {
  expoOut: [0.16, 1, 0.3, 1] as const,
  dramaticInOut: [0.76, 0, 0.24, 1] as const,
  quintOut: [0.22, 1, 0.36, 1] as const,
  isleSpring: [0.22, 1.12, 0.36, 1] as const,
  sharpIn: [0.7, 0, 0.84, 0] as const,
  cardFlip: [0.55, 0, 0.3, 1] as const,
} as const;

export const EASING = {
  expoOut: Easing.bezier(0.16, 1, 0.3, 1),
  dramaticInOut: Easing.bezier(0.76, 0, 0.24, 1),
  quintOut: Easing.bezier(0.22, 1, 0.36, 1),
  isleSpring: Easing.bezier(0.22, 1.12, 0.36, 1),
  sharpIn: Easing.bezier(0.7, 0, 0.84, 0),
  cardFlip: Easing.bezier(0.55, 0, 0.3, 1),
  sineInOut: (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t))),
} as const;

export const SPRINGS: Record<
  'word' | 'pillMorph' | 'isleNotch' | 'snappy' | 'keycap' | 'heavy',
  Partial<SpringConfig>
> = {
  word: { stiffness: 230, damping: 27, mass: 1, overshootClamping: true },
  pillMorph: { stiffness: 380, damping: 31, mass: 1, overshootClamping: false },
  isleNotch: { stiffness: 155, damping: 18, mass: 1, overshootClamping: false },
  snappy: { stiffness: 320, damping: 28, mass: 0.9, overshootClamping: false },
  keycap: { stiffness: 460, damping: 24, mass: 0.7, overshootClamping: false },
  heavy: { stiffness: 180, damping: 24, mass: 1.15, overshootClamping: true },
};

export const sec = (seconds: number): number => Math.round(seconds * VIDEO.fps);

export function syntheticBeatPulse(frame: number, bpm: number = VIDEO.bpm): number {
  const framesPerBeat = (60 / bpm) * VIDEO.fps;
  const phase = (((frame % framesPerBeat) + framesPerBeat) % framesPerBeat) / framesPerBeat;
  return Math.pow(Math.max(0, 1 - phase * 1.9), 2.3);
}
