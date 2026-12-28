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

export const COLORS = {
  // Core brand anchors & scene bases
  obsidian: '#09090B',
  sterileLight: '#ECEEF2',
  sterileMid: '#DCE0E8',
  midnightNavy: '#060B18',
  terminalDark: '#06130A',
  starIndigo: '#0B071A',
  messagesBlueBg: '#060E1D',
  warmCharcoal: '#121014',
  brightInvert: '#F4F5F7',

  surface: '#121216',
  card: '#18181F',
  hairline: '#262630',
  hairlineBright: 'rgba(250, 250, 252, 0.18)',
  white: '#FAFAFC',
  muted: '#A1A1AA',
  dim: '#5C5C69',
  inkDark: '#09090B',

  // High-energy accents
  lime: '#C6FF00',
  limeDim: 'rgba(198, 255, 0, 0.18)',
  limeGlow: 'rgba(198, 255, 0, 0.48)',
  termGreen: '#22C55E',
  ice: '#38BDF8',
  iceLight: '#7DD3FC',
  iceDim: 'rgba(56, 189, 248, 0.20)',
  iceGlow: 'rgba(56, 189, 248, 0.44)',
  violet: '#A78BFA',
  violetDeep: '#8B5CF6',
  trueBlue: 'oklch(0.64 0.14 250)',
  imsgBlue: '#0A84FF',
  amber: '#F59E0B',
  coral: '#FB7185',
} as const;

export interface BackdropTheme {
  bg: string;
  washA: string;
  washB: string;
  alphaA: number;
  alphaB: number;
}

export const THEMES: Record<string, BackdropTheme> = {
  obsidianLime: {
    bg: COLORS.obsidian,
    washA: '56, 189, 248',
    washB: '198, 255, 0',
    alphaA: 0.12,
    alphaB: 0.16,
  },
  midnightNavy: {
    bg: COLORS.midnightNavy,
    washA: '56, 189, 248',
    washB: '125, 211, 252',
    alphaA: 0.24,
    alphaB: 0.14,
  },
  terminalGreen: {
    bg: COLORS.terminalDark,
    washA: '34, 197, 94',
    washB: '198, 255, 0',
    alphaA: 0.22,
    alphaB: 0.14,
  },
  starIndigo: {
    bg: COLORS.starIndigo,
    washA: '139, 92, 246',
    washB: '56, 189, 248',
    alphaA: 0.28,
    alphaB: 0.16,
  },
  messagesTrueBlue: {
    bg: COLORS.messagesBlueBg,
    washA: '36, 128, 245',
    washB: '56, 189, 248',
    alphaA: 0.28,
    alphaB: 0.18,
  },
  warmCharcoal: {
    bg: COLORS.warmCharcoal,
    washA: '245, 158, 11',
    washB: '198, 255, 0',
    alphaA: 0.20,
    alphaB: 0.10,
  },
  studioLime: {
    bg: '#090B08',
    washA: '198, 255, 0',
    washB: '56, 189, 248',
    alphaA: 0.22,
    alphaB: 0.08,
  },
  studioIce: {
    bg: '#060C18',
    washA: '56, 189, 248',
    washB: '125, 211, 252',
    alphaA: 0.28,
    alphaB: 0.14,
  },
  studioViolet: {
    bg: '#0E081C',
    washA: '167, 139, 250',
    washB: '139, 92, 246',
    alphaA: 0.28,
    alphaB: 0.16,
  },
  studioCoral: {
    bg: '#1A0A0E',
    washA: '251, 113, 133',
    washB: '245, 158, 11',
    alphaA: 0.26,
    alphaB: 0.14,
  },
};

export const FONTS = {
  display: '"Outfit", "Inter", system-ui, sans-serif',
  sans: '"Inter", system-ui, sans-serif',
  serif: '"Playfair Display", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

/** Emil Kowalski / animate-calibrated curves & tight springs */
export const EASING = {
  easeOut: Easing.bezier(0.23, 1, 0.32, 1),
  easeInOut: Easing.bezier(0.77, 0, 0.175, 1),
  whip: Easing.bezier(0.76, 0, 0.24, 1),
  sharpIn: Easing.bezier(0.7, 0, 0.84, 0),
} as const;

export const SPRINGS = {
  elastic: { damping: 14, stiffness: 280, mass: 0.68 },
  snappy: { damping: 16, stiffness: 260, mass: 0.72 },
  punch: { damping: 13, stiffness: 320, mass: 0.65 },
  magnetic: { damping: 18, stiffness: 290, mass: 0.65 },
  glass: { damping: 20, stiffness: 190, mass: 0.85 },
  keycap: { damping: 14, stiffness: 380, mass: 0.55 },
} as const;

export const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export function getScene(id: string): VoScene {
  const sc = VO_TIMINGS.scenes.find((s) => s.id === id);
  if (!sc) throw new Error(`Scene not found: ${id}`);
  return sc;
}

export function cleanWord(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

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

export function beatPulse(absFrame: number, bpm = VIDEO.bpm): number {
  const framesPerBeat = (60 / bpm) * VIDEO.fps;
  const phase = ((absFrame % framesPerBeat) + framesPerBeat) % framesPerBeat;
  return Math.exp(-(phase / framesPerBeat) * 6.2);
}
