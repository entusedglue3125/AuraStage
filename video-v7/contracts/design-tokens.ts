import { Easing } from 'remotion';
import voTimingsRaw from './vo-timings.json';
import sfxCuesRaw from './sfx-cues.json';

export interface SfxCue {
  time_s: number;
  frame: number;
}

export const SFX_CUES = sfxCuesRaw as Record<string, SfxCue>;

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
  max_internal_gap_s?: number;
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

/** Monochrome Editorial Palette — let the REAL Verse footage carry the color! */
export const COLORS = {
  bg: '#09090B',
  lightBg: '#F5F5F7',
  lightInk: '#09090B',
  white: '#FAFAFC',
  muted: '#A1A1AA',
  hairline: 'rgba(250, 250, 252, 0.14)',
  volt: '#C6FF00',
  ice: '#38BDF8',
} as const;

export const FONTS = {
  display: '"Outfit", "Inter", system-ui, sans-serif',
  sans: '"Inter", system-ui, sans-serif',
  serif: '"Playfair Display", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

export const EASING = {
  easeOut: Easing.bezier(0.23, 1, 0.32, 1),
  easeInOut: Easing.bezier(0.77, 0, 0.175, 1),
  whip: Easing.bezier(0.76, 0, 0.24, 1),
  sharpIn: Easing.bezier(0.7, 0, 0.84, 0),
} as const;

export const SPRINGS = {
  elastic: { damping: 15, stiffness: 270, mass: 0.68 },
  snappy: { damping: 17, stiffness: 260, mass: 0.72 },
  punch: { damping: 14, stiffness: 320, mass: 0.64 },
} as const;

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export function getScene(id: string): VoScene {
  const sc = VO_TIMINGS.scenes.find((s) => s.id === id);
  if (!sc) throw new Error(`Scene not found: ${id}`);
  return sc;
}

export const REPO_URL = 'github.com/entusedglue3125/AuraStage';
