import { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../types/aurastage';

export const DEMO_TRACK: TrackState = {
  title: 'Starlight Odyssey',
  artist: 'Aura Ensemble',
  album: 'Cosmic Horizons',
  duration: 210,
  position: 0,
  playing: true,
  artwork_url: '',
  source: 'demo_simulation',
};

export const DEMO_PALETTE: ColorPalette = {
  dominant: '#7B2CBF',
  accent: '#FF5500',
  secondary: '#FF007F',
  background: '#07060A',
  text: '#FFFFFF',
};

export const DEMO_LYRICS: LyricLine[] = [
  {
    text: 'Floating through the velvet night, chasing signals in the light',
    timestamp_ms: 1000,
    words: [
      { text: 'Floating', start_ms: 1000, end_ms: 1600 },
      { text: 'through', start_ms: 1600, end_ms: 2000 },
      { text: 'the', start_ms: 2000, end_ms: 2300 },
      { text: 'velvet', start_ms: 2300, end_ms: 2800 },
      { text: 'night,', start_ms: 2800, end_ms: 3400 },
      { text: 'chasing', start_ms: 3500, end_ms: 4000 },
      { text: 'signals', start_ms: 4000, end_ms: 4500 },
      { text: 'in', start_ms: 4500, end_ms: 4700 },
      { text: 'the', start_ms: 4700, end_ms: 4900 },
      { text: 'light', start_ms: 4900, end_ms: 5500 },
    ],
  },
  {
    text: 'Harmonies across the stars, distant echoes from afar',
    timestamp_ms: 5800,
    words: [
      { text: 'Harmonies', start_ms: 5800, end_ms: 6400 },
      { text: 'across', start_ms: 6400, end_ms: 6800 },
      { text: 'the', start_ms: 6800, end_ms: 7100 },
      { text: 'stars,', start_ms: 7100, end_ms: 7600 },
      { text: 'distant', start_ms: 7800, end_ms: 8300 },
      { text: 'echoes', start_ms: 8300, end_ms: 8800 },
      { text: 'from', start_ms: 8800, end_ms: 9100 },
      { text: 'afar', start_ms: 9100, end_ms: 10000 },
    ],
  },
  {
    text: 'Infinite horizon glows, everywhere the rhythm flows',
    timestamp_ms: 10400,
    words: [
      { text: 'Infinite', start_ms: 10400, end_ms: 11000 },
      { text: 'horizon', start_ms: 11000, end_ms: 11600 },
      { text: 'glows,', start_ms: 11600, end_ms: 12200 },
      { text: 'everywhere', start_ms: 12400, end_ms: 13000 },
      { text: 'the', start_ms: 13000, end_ms: 13300 },
      { text: 'rhythm', start_ms: 13300, end_ms: 13800 },
      { text: 'flows', start_ms: 13800, end_ms: 15000 },
    ],
  },
];

// EMA smoothing state — avoids per-call allocations
let _smoothBass = 0.2;
let _lastCallTime = -1;

/**
 * Generate real-time synthetic audio FFT spectrum for simulation mode.
 * Bass is EMA-smoothed to prevent strobe flashing in background overlays.
 */
export function generateSyntheticSpectrum(timeSeconds: number): AudioSpectrum {
  const bpm = 128;
  const beatPeriod = 60 / bpm;
  const beatPhase = (timeSeconds % beatPeriod) / beatPeriod;

  // Instantaneous bass: sawtooth decay that snaps 1→0 each beat
  const rawBass = Math.pow(Math.max(0, 1 - beatPhase * 1.8), 2.2);

  // Exponential moving average with time-normalised alpha (~180ms rise time)
  const dt = _lastCallTime < 0 ? 0.05 : Math.max(0, Math.min(0.5, timeSeconds - _lastCallTime));
  _lastCallTime = timeSeconds;
  const alpha = Math.min(1, dt / 0.18);
  _smoothBass += (rawBass - _smoothBass) * alpha;
  const bass = _smoothBass;

  const mid = 0.35 + 0.25 * Math.sin(timeSeconds * 4.5);
  const treble = 0.25 + 0.2 * Math.cos(timeSeconds * 8.0);
  const beat = beatPhase < 0.12;

  const bands: number[] = [];
  for (let i = 0; i < 16; i++) {
    const freqFactor = (16 - i) / 16;
    const wave = Math.sin(timeSeconds * (2 + i * 0.4) + i);
    const bandVal = Math.max(0.05, Math.min(1.0, bass * freqFactor * 0.8 + 0.2 * wave + 0.1));
    bands.push(bandVal);
  }

  return {
    bass,
    mid,
    treble,
    beat,
    energy: (bass * 0.5 + mid * 0.3 + treble * 0.2),
    bands,
  };
}
