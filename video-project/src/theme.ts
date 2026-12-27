import beatsData from './beats.json';

export const FPS = 60;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const TOTAL_FRAMES = 2700; // 45.0s at 60fps

export const COLORS = {
  bg: '#050507',
  bgPure: '#000000',
  surface: '#0C0D12',
  surfaceGlass: 'rgba(14, 15, 22, 0.72)',
  border: 'rgba(255, 255, 255, 0.12)',
  borderBright: 'rgba(255, 255, 255, 0.28)',
  ember: '#FF5500',
  emberSoft: '#FF8547',
  violet: '#7B2CBF',
  violetSoft: '#A855F7',
  cyan: '#00F0FF',
  blueMsg: '#0A84FF',
  redCursor: '#FF3B30',
  green: '#22C55E',
  ink: '#FFFFFF',
  muted: '#B8C4D4',
  subtle: '#6E7A8E',
} as const;

export const SECTIONS = beatsData.sections;

export const BEAT_INTERVAL = beatsData.beat_interval_frames; // 30 frames = 0.5s

export function energyAt(frame: number): number {
  const idx = Math.max(0, Math.min(beatsData.energy_per_frame.length - 1, Math.round(frame)));
  return beatsData.energy_per_frame[idx] ?? 0;
}

export function bassAt(frame: number): number {
  const idx = Math.max(0, Math.min(beatsData.bass_per_frame.length - 1, Math.round(frame)));
  return beatsData.bass_per_frame[idx] ?? 0;
}

/** Deterministic sharp beat pulse [0..1] decaying smoothly from every 120 BPM beat */
export function beatPulse(frame: number, decay = 5.5): number {
  const phase = ((frame % BEAT_INTERVAL) + BEAT_INTERVAL) % BEAT_INTERVAL / BEAT_INTERVAL;
  return Math.exp(-phase * decay);
}

/** Deterministic pseudo-random in [0, 1) from integer seed */
export function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
export const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export function ramp(frame: number, start: number, duration: number, ease = easeOutCubic): number {
  if (duration <= 0) return frame >= start ? 1 : 0;
  return ease((frame - start) / duration);
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
