/**
 * Continuous word-timeline motion helpers.
 *
 * Lyric modes used to flip discrete "active word" states and let CSS transitions
 * (250-280ms) chase them, so short words ended before their animation did.
 * These helpers turn the playback clock into a continuous position so every
 * transform/reveal is a pure function of time: no transitions, no lag.
 */

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export const smoothstep = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Focus weight (0..1) of a word given d = g - wordIndex, where g is the continuous
 * timeline position (activeIdx + wordProgress). Rises during the previous word so the
 * word is fully emphasised exactly when it starts, holds through its own duration,
 * then eases out.
 */
export function wordActivation(d: number): number {
  const rise = smoothstep((d + 0.25) / 0.25);
  const fall = smoothstep((1.25 - d) / 0.25);
  return Math.min(rise, fall);
}

/**
 * Eased 0..1 travel toward the NEXT word that completes exactly when the current
 * word ends (so the next word starts already in place).
 */
export function travelFraction(wordProgress: number, wordDurMs: number, travelMs = 140): number {
  const frac = Math.max(0.2, Math.min(0.65, travelMs / Math.max(120, wordDurMs)));
  const t = clamp01((wordProgress - (1 - frac)) / frac);
  return t * t * (3 - 2 * t);
}

/**
 * Reveal amount (0..1) of the stroke leading to node `i`, finishing exactly when
 * word `i` starts. The first node draws across the first half of its own word.
 */
export function strokeReveal(g: number, i: number): number {
  return i <= 0 ? clamp01(g / 0.5) : clamp01(g - i + 1);
}

/** Piecewise-linear sample of a 4-key array at |d| in [0, 3]. */
export function sampleKeys(keys: readonly [number, number, number, number], absD: number): number {
  const x = Math.min(3, Math.max(0, absD));
  const i = Math.min(2, Math.floor(x));
  return keys[i] + (keys[i + 1] - keys[i]) * (x - i);
}
