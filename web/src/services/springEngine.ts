/**
 * Critically Damped Spring Engine & Word State Motion Math
 *
 * Provides unconditionally stable sub-stepped spring integration for scalar values,
 * morphing bounding boxes (Highlight Pill), and Past -> Active -> Future kinetic targets.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
  precision?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
  settled: boolean;
}

export interface RectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RectSpringState extends RectBounds {
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  settled: boolean;
}

export type WordVisualRole = 'past' | 'active' | 'future';

export interface WordTransitionTargets {
  translateY: number;
  scale: number;
  opacity: number;
  blurPx: number;
  fillProgress: number;
}

export const DEFAULT_WORD_SPRING: SpringConfig = {
  stiffness: 230,
  damping: 27,
  mass: 1,
  precision: 0.01,
};

export const PILL_MORPH_SPRING: SpringConfig = {
  stiffness: 320,
  damping: 30,
  mass: 1,
  precision: 0.25,
};

export function createSpringState(initialValue: number): SpringState {
  return {
    value: Number.isFinite(initialValue) ? initialValue : 0,
    velocity: 0,
    settled: true,
  };
}

export function stepSpring(
  state: SpringState,
  target: number,
  config: SpringConfig = DEFAULT_WORD_SPRING,
  dtSec: number,
): SpringState {
  if (!Number.isFinite(target)) {
    return state;
  }
  const stiffness = Math.max(10, config.stiffness);
  const damping = Math.max(1, config.damping);
  const mass = Math.max(0.1, config.mass ?? 1);
  const precision = Math.max(0.0001, config.precision ?? 0.01);

  const clampedTotalDt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
  if (clampedTotalDt <= 0) {
    const atTarget = Math.abs(target - state.value) <= precision && Math.abs(state.velocity) <= precision * 10;
    return atTarget
      ? { value: target, velocity: 0, settled: true }
      : { ...state, settled: false };
  }

  // Sub-step at <= 8ms to guarantee unconditional stability across frame hitches
  const maxSubDt = 0.008;
  const steps = Math.max(1, Math.ceil(clampedTotalDt / maxSubDt));
  const subDt = clampedTotalDt / steps;

  let x = state.value;
  let v = state.velocity;

  for (let i = 0; i < steps; i++) {
    const force = -stiffness * (x - target) - damping * v;
    const accel = force / mass;
    v += accel * subDt;
    x += v * subDt;
  }

  const dist = Math.abs(target - x);
  if (dist <= precision && Math.abs(v) <= precision * 12) {
    return { value: target, velocity: 0, settled: true };
  }

  return { value: x, velocity: v, settled: false };
}

export function createRectSpringState(rect: RectBounds): RectSpringState {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    vx: 0,
    vy: 0,
    vw: 0,
    vh: 0,
    settled: true,
  };
}

export function stepRectSpring(
  state: RectSpringState,
  target: RectBounds,
  config: SpringConfig = PILL_MORPH_SPRING,
  dtSec: number,
): RectSpringState {
  const sx = stepSpring({ value: state.x, velocity: state.vx, settled: false }, target.x, config, dtSec);
  const sy = stepSpring({ value: state.y, velocity: state.vy, settled: false }, target.y, config, dtSec);
  const sw = stepSpring({ value: state.width, velocity: state.vw, settled: false }, target.width, config, dtSec);
  const sh = stepSpring({ value: state.height, velocity: state.vh, settled: false }, target.height, config, dtSec);

  return {
    x: sx.value,
    y: sy.value,
    width: Math.max(1, sw.value),
    height: Math.max(1, sh.value),
    vx: sx.velocity,
    vy: sy.velocity,
    vw: sw.velocity,
    vh: sh.velocity,
    settled: sx.settled && sy.settled && sw.settled && sh.settled,
  };
}

/**
 * Compute smooth perceptual targets for words across Past -> Active -> Future states.
 */
export function computeWordTransitionTargets(
  role: WordVisualRole,
  wordProgress: number,
  distanceFromActive = 1,
): WordTransitionTargets {
  const progress = Math.max(0, Math.min(1, Number.isFinite(wordProgress) ? wordProgress : 0));
  const dist = Math.max(1, distanceFromActive);

  if (role === 'active') {
    const gentlePop = Math.sin(Math.min(1, progress * 1.35) * Math.PI) * 0.036;
    return {
      translateY: 0,
      scale: 1 + gentlePop,
      opacity: 1,
      blurPx: 0,
      fillProgress: progress,
    };
  }

  if (role === 'future') {
    return {
      translateY: 12 + Math.min(2, dist - 1) * 6,
      scale: Math.max(0.78, 0.9 - (dist - 1) * 0.04),
      opacity: Math.max(0.32, 0.62 - (dist - 1) * 0.14),
      blurPx: Math.min(2.2, 0.9 + (dist - 1) * 0.55),
      fillProgress: 0,
    };
  }

  // Completed / past words smoothly drift up & soften instead of snapping out
  return {
    translateY: -(10 + Math.min(2, dist - 1) * 5),
    scale: Math.max(0.8, 0.91 - (dist - 1) * 0.035),
    opacity: Math.max(0.28, 0.72 - (dist - 1) * 0.14),
    blurPx: Math.min(2.4, 0.45 + (dist - 1) * 0.5),
    fillProgress: 1,
  };
}
