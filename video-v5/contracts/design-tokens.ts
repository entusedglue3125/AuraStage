import { Easing } from 'remotion';
import voTimingsRaw from './vo-timings.json';

export interface VoWord {
  word: string;
  start_s: number;
  end_s: number;
  frame: number;
  end_frame: number;
}

export interface VoScene {
  index: number;
  id: string;
  label: string;
  start_s: number;
  end_s: number;
  start_frame: number;
  end_frame: number;
  duration_frames: number;
  text: string;
  words: VoWord[];
}

export interface VoTimings {
  voice_engine: string;
  kinetic_pronunciation: string;
  fps: number;
  sample_rate: number;
  total_duration_s: number;
  total_frames: number;
  max_internal_gap_s: number;
  whisper_transcript: string;
  scenes: VoScene[];
}

export const VO_TIMINGS = voTimingsRaw as VoTimings;

export const VIDEO = {
  width: 1920,
  height: 1080,
  fps: 60,
  bpm: 116,
  totalFrames: VO_TIMINGS.total_frames,
  totalDurationS: VO_TIMINGS.total_duration_s,
} as const;

export const SAFE = {
  x: 112,
  y: 72,
} as const;

export const COLORS = {
  bg: '#09090B',
  surface: '#121216',
  card: '#18181F',
  cardHi: '#20202A',
  hairline: '#262630',
  hairlineBright: 'rgba(250, 250, 252, 0.16)',
  white: '#FAFAFC',
  muted: '#A1A1AA',
  dim: '#5C5C69',
  volt: '#C6FF00',
  voltDim: 'rgba(198, 255, 0, 0.18)',
  voltGlow: 'rgba(198, 255, 0, 0.42)',
  ice: '#38BDF8',
  iceLight: '#7DD3FC',
  iceDim: 'rgba(56, 189, 248, 0.18)',
  iceGlow: 'rgba(56, 189, 248, 0.38)',
  imsgBlue: '#0A84FF',
  inkOnVolt: '#09090B',
  punchBg: '#FAFAFC',
  punchInk: '#09090B',
} as const;

export const FONTS = {
  display: '"Outfit", "Inter", system-ui, sans-serif',
  sans: '"Inter", system-ui, sans-serif',
  serif: '"Playfair Display", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

/** Tight showreel springs: snappy entry, micro-overshoot, zero floaty drift */
export const SPRINGS = {
  snappy: { damping: 16, stiffness: 260, mass: 0.72 },
  punch: { damping: 13, stiffness: 320, mass: 0.65 },
  magnetic: { damping: 18, stiffness: 280, mass: 0.68 },
  glass: { damping: 20, stiffness: 190, mass: 0.85 },
  keycap: { damping: 14, stiffness: 380, mass: 0.55 },
} as const;

export const EASING = {
  expoOut: Easing.bezier(0.16, 1, 0.3, 1),
  sharpIn: Easing.bezier(0.7, 0, 0.84, 0),
  whip: Easing.bezier(0.76, 0, 0.24, 1),
  smooth: Easing.bezier(0.4, 0, 0.2, 1),
} as const;

export function getScene(id: string): VoScene {
  const sc = VO_TIMINGS.scenes.find((s) => s.id === id);
  if (!sc) {
    throw new Error(`Scene not found in vo-timings.json: ${id}`);
  }
  return sc;
}

export function cleanWord(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Local frame (relative to scene start) of the first matching spoken word */
export function relWord(scene: VoScene, candidates: string[], fallbackFrac: number): number {
  for (const cand of candidates) {
    const c = cleanWord(cand);
    const hit = scene.words.find((w) => {
      const wl = cleanWord(w.word);
      return wl === c || wl.startsWith(c);
    });
    if (hit) {
      return Math.max(0, Math.min(scene.duration_frames - 4, hit.frame - scene.start_frame));
    }
  }
  return Math.round(scene.duration_frames * fallbackFrac);
}

/** Beat pulse envelope at 116 BPM (0..1) */
export function beatPulse(absFrame: number, bpm = VIDEO.bpm): number {
  const framesPerBeat = (60 / bpm) * VIDEO.fps;
  const phase = ((absFrame % framesPerBeat) + framesPerBeat) % framesPerBeat;
  const t = phase / framesPerBeat;
  return Math.exp(-t * 6.2);
}

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
