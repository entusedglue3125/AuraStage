export type LyricDisplayMode = 'pulse_line' | 'split_drift' | 'strobe_word';

export type WidgetChromeMode = 'top_island' | 'minimal_pill' | 'vinyl_corner';

export type ShaderPreset = 'obsidian_wave' | 'harmonic_lattice' | 'sub_horizon';

export type TrackSourceType = 'synth_1' | 'synth_2' | 'synth_3' | 'local';

export interface LyricLine {
  id: string;
  timeSec: number;
  durationSec: number;
  text: string;
  tag: string;
}

export interface TrackDefinition {
  id: TrackSourceType;
  title: string;
  artist: string;
  album: string;
  bpm: number;
  keySignature: string;
  durationSec: number;
  primaryColor: string;
  secondaryColor: string;
  shaderPreset: ShaderPreset;
  lyrics: LyricLine[];
}

export interface StageConfig {
  primaryColor: string;
  secondaryColor: string;
  edgeBleedIntensity: number; // 0 to 1
  shaderPreset: ShaderPreset;
  shaderSpeed: number; // 0.3 to 2.2
  lyricMode: LyricDisplayMode;
  widgetMode: WidgetChromeMode;
  bpm: number;
}

export interface AudioTelemetry {
  bass: number; // 0..1
  mid: number; // 0..1
  high: number; // 0..1
  rms: number; // 0..1
  beatPulse: number; // 0..1
  peakFreqHz: number;
  sampleRate: number;
  fftSize: number;
  activeBins: number;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
}

export interface DirectorCompilation {
  prompt: string;
  themeName: string;
  primaryColor: string;
  secondaryColor: string;
  shaderPreset: ShaderPreset;
  shaderSpeed: number;
  bpm: number;
  lyricMode: LyricDisplayMode;
  edgeBleedIntensity: number;
  lyrics: LyricLine[];
  engineMode: 'local_semantic' | 'external_api';
}
