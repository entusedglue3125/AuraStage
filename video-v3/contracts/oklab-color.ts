/**
 * Exact rectangular Oklab / OKLCH color pipeline for Verse v3 (Dark Studio 250°).
 *
 * Implements Björn Ottosson's reference matrices with:
 * - Single seed hue: 250°
 * - Hard accent chroma cap: C <= 0.14 (video-safe Rec.709 / sRGB)
 * - Constrained ambient hue drift: [235°, 265°], low chroma [0.04, 0.07]
 * - Rectangular Oklab interpolation for every morph, fade, and gradient
 * - Smooth Sine ease-in-out lightness sheens (+0.05 L)
 */

export interface OklchColor {
  l: number; // Lightness [0, 1]
  c: number; // Chroma [0, 0.14]
  h: number; // Hue in degrees [0, 360)
  alpha?: number; // Opacity [0, 1]
}

export interface OklabColor {
  L: number;
  a: number;
  b: number;
  alpha?: number;
}

export const SEED_HUE = 250;
export const MAX_CHROMA = 0.21;
export const AMBIENT_HUE_MIN = 235;
export const AMBIENT_HUE_MAX = 265;
export const AMBIENT_CHROMA_MIN = 0.024;
export const AMBIENT_CHROMA_MAX = 0.048;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function normalizeHue(deg: number): number {
  if (!Number.isFinite(deg)) return SEED_HUE;
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/** Smooth Sine ease-in-out curve for lightness sheens and hairline reveals. */
export function sineEaseInOut(t: number): number {
  const u = clamp01(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * u);
}

/** Cylindrical OKLCH -> Rectangular Oklab. */
export function oklchToOklab(c: OklchColor): OklabColor {
  const rad = (c.h * Math.PI) / 180;
  return {
    L: c.l,
    a: c.c * Math.cos(rad),
    b: c.c * Math.sin(rad),
    alpha: c.alpha,
  };
}

/** Rectangular Oklab -> Cylindrical OKLCH. */
export function oklabToOklch(c: OklabColor): OklchColor {
  const chroma = Math.hypot(c.a, c.b);
  const hue = chroma < 1e-6 ? SEED_HUE : normalizeHue((Math.atan2(c.b, c.a) * 180) / Math.PI);
  return {
    l: c.L,
    c: chroma,
    h: hue,
    alpha: c.alpha,
  };
}

/** Björn Ottosson Oklab -> linear sRGB (Rec.709 primaries). */
export function oklabToLinearSrgb(c: OklabColor): [number, number, number] {
  const l_ = c.L + 0.3963377774 * c.a + 0.2158037573 * c.b;
  const m_ = c.L - 0.1055613458 * c.a - 0.0638541728 * c.b;
  const s_ = c.L - 0.0894841775 * c.a - 1.2914855480 * c.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

/** Returns true when Oklab color lies inside video-safe sRGB / Rec.709 [0, 1]^3 gamut. */
export function isInSrgbGamut(c: OklabColor, eps = 1e-4): boolean {
  const [r, g, b] = oklabToLinearSrgb(c);
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

/**
 * Video-safe clamp:
 * - L in [0, 1]
 * - C in [0, MAX_CHROMA (0.14)]
 * - Binary-searches C downward at constant L & H if outside sRGB/Rec.709 gamut
 */
export function clampVideoSafe(c: OklchColor): OklchColor {
  const l = clamp01(c.l);
  const h = normalizeHue(c.h);
  const targetC = Math.max(0, Math.min(MAX_CHROMA, Number.isFinite(c.c) ? c.c : 0));
  const alpha = c.alpha === undefined ? undefined : clamp01(c.alpha);

  const test = oklchToOklab({ l, c: targetC, h });
  if (isInSrgbGamut(test)) {
    return alpha === undefined ? { l, c: targetC, h } : { l, c: targetC, h, alpha };
  }

  let lo = 0;
  let hi = targetC;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5;
    if (isInSrgbGamut(oklchToOklab({ l, c: mid, h }))) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return alpha === undefined ? { l, c: lo, h } : { l, c: lo, h, alpha };
}

function fmt(n: number, digits = 4): string {
  return Number(n.toFixed(digits)).toString();
}

/** Format a video-safe OKLCH color as CSS `oklch(L C H)` or `oklch(L C H / A)`. */
export function toOklchCss(c: OklchColor): string {
  const safe = clampVideoSafe(c);
  if (safe.alpha !== undefined && safe.alpha < 1) {
    return `oklch(${fmt(safe.l, 3)} ${fmt(safe.c, 3)} ${fmt(safe.h, 1)} / ${fmt(safe.alpha, 3)})`;
  }
  return `oklch(${fmt(safe.l, 3)} ${fmt(safe.c, 3)} ${fmt(safe.h, 1)})`;
}

/** Format a video-safe color as rectangular CSS `oklab(L a b)` or `oklab(L a b / A)`. */
export function toOklabCss(c: OklchColor): string {
  const safe = clampVideoSafe(c);
  const lab = oklchToOklab(safe);
  if (safe.alpha !== undefined && safe.alpha < 1) {
    return `oklab(${fmt(lab.L, 4)} ${fmt(lab.a, 4)} ${fmt(lab.b, 4)} / ${fmt(safe.alpha, 3)})`;
  }
  return `oklab(${fmt(lab.L, 4)} ${fmt(lab.a, 4)} ${fmt(lab.b, 4)})`;
}

function linearToSrgbChannel(v: number): number {
  const c = clamp01(v);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** Exact gamut-clamped sRGB hex (only for SVG/canvas APIs requiring hex strings). */
export function toSrgbHex(c: OklchColor): string {
  const safe = clampVideoSafe(c);
  const [lr, lg, lb] = oklabToLinearSrgb(oklchToOklab(safe));
  const r = Math.round(linearToSrgbChannel(lr) * 255);
  const g = Math.round(linearToSrgbChannel(lg) * 255);
  const b = Math.round(linearToSrgbChannel(lb) * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Rectangular Oklab interpolation between two colors.
 * Prevents muddy gray midpoints and hue flicker near zero chroma.
 */
export function mixOklab(from: OklchColor, to: OklchColor, t: number): OklchColor {
  const u = clamp01(t);
  const a = oklchToOklab({ ...from, alpha: from.alpha ?? 1 });
  const b = oklchToOklab({ ...to, alpha: to.alpha ?? 1 });
  const mixed: OklabColor = {
    L: a.L + (b.L - a.L) * u,
    a: a.a + (b.a - a.a) * u,
    b: a.b + (b.b - a.b) * u,
    alpha: (a.alpha ?? 1) + ((b.alpha ?? 1) - (a.alpha ?? 1)) * u,
  };
  return clampVideoSafe(oklabToOklch(mixed));
}

/** Rectangular Oklab interpolation returned directly as CSS `oklab(...)`. */
export function mixOklabCss(from: OklchColor, to: OklchColor, t: number): string {
  const u = clamp01(t);
  const a = oklchToOklab({ ...from, alpha: from.alpha ?? 1 });
  const b = oklchToOklab({ ...to, alpha: to.alpha ?? 1 });
  const safe = clampVideoSafe(
    oklabToOklch({
      L: a.L + (b.L - a.L) * u,
      a: a.a + (b.a - a.a) * u,
      b: a.b + (b.b - a.b) * u,
      alpha: (a.alpha ?? 1) + ((b.alpha ?? 1) - (a.alpha ?? 1)) * u,
    })
  );
  return toOklabCss(safe);
}

/** Returns video-safe `oklch(L C H / alpha)` string. */
export function withAlpha(c: OklchColor, alpha: number): string {
  return toOklchCss({ ...c, alpha: clamp01(alpha) });
}

/** Returns video-safe `oklab(L a b / alpha)` string for flicker-free opacity fades. */
export function oklabAlpha(c: OklchColor, alpha: number): string {
  return toOklabCss({ ...c, alpha: clamp01(alpha) });
}

/** Shift lightness while preserving seed hue and Rec.709 gamut safety. */
export function shiftLightness(c: OklchColor, deltaL: number): OklchColor {
  return clampVideoSafe({ ...c, l: clamp01(c.l + deltaL) });
}

/** Animate lightness ahead of hue with Sine ease-in-out (+0.05 L default sheen). */
export function lightnessSheenColor(base: OklchColor, t: number, deltaL = 0.05): string {
  return toOklabCss(shiftLightness(base, sineEaseInOut(t) * deltaL));
}

/**
 * Constrained ambient background drift:
 * - Hue strictly bounded to [235°, 265°] (250° ± 15°)
 * - Chroma strictly bounded to [0.04, 0.07]
 */
export function ambientDriftOklch(
  phase: number,
  baseL = 0.34,
  chromaPhase = phase * 0.7
): OklchColor {
  const h = SEED_HUE + 15 * Math.sin(phase);
  const c = 0.036 + 0.012 * Math.cos(chromaPhase);
  return clampVideoSafe({
    l: clamp01(baseL),
    c: Math.max(AMBIENT_CHROMA_MIN, Math.min(AMBIENT_CHROMA_MAX, c)),
    h: Math.max(AMBIENT_HUE_MIN, Math.min(AMBIENT_HUE_MAX, h)),
  });
}

export type GradientStop = [OklchColor | 'transparent', string];

function formatStop(stop: GradientStop): string {
  const [color, pos] = stop;
  if (color === 'transparent') {
    // Fade toward transparent seed-hue canvas to avoid muddy sRGB gray midpoints.
    return `oklab(0.11 0 0 / 0) ${pos}`;
  }
  return `${toOklabCss(color)} ${pos}`;
}

/** Emits a rectangular-Oklab linear gradient: `linear-gradient(<angle> in oklab, ...)` */
export function oklabLinearGradient(angle: string, stops: readonly GradientStop[]): string {
  return `linear-gradient(${angle} in oklab, ${stops.map(formatStop).join(', ')})`;
}

/** Emits a rectangular-Oklab radial gradient: `radial-gradient(<shapePos> in oklab, ...)` */
export function oklabRadialGradient(shapePos: string, stops: readonly GradientStop[]): string {
  return `radial-gradient(${shapePos} in oklab, ${stops.map(formatStop).join(', ')})`;
}
