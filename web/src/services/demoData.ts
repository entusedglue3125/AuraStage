import { AudioSpectrum, ColorPalette, LyricLine, TrackState } from '../types/needle';

export const DEMO_TRACK: TrackState = {
  title: 'Side To Side',
  artist: 'Ariana Grande ft. Nicki Minaj',
  album: 'Dangerous Woman',
  duration: 226,
  position: 0,
  playing: true,
  artwork_url: 'https://i.scdn.co/image/ab67616d0000b273b7d14b4369e8b6932e4d01b1',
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
    text: "I've been here all night, I've been here all day",
    timestamp_ms: 1000,
    words: [
      { text: "I've", start_ms: 1000, end_ms: 1300 },
      { text: 'been', start_ms: 1300, end_ms: 1600 },
      { text: 'here', start_ms: 1600, end_ms: 2000 },
      { text: 'all', start_ms: 2000, end_ms: 2300 },
      { text: 'night,', start_ms: 2300, end_ms: 2800 },
      { text: "I've", start_ms: 3000, end_ms: 3300 },
      { text: 'been', start_ms: 3300, end_ms: 3600 },
      { text: 'here', start_ms: 3600, end_ms: 4000 },
      { text: 'all', start_ms: 4000, end_ms: 4300 },
      { text: 'day', start_ms: 4300, end_ms: 5000 },
    ],
  },
  {
    text: "And boy, got me walkin' side to side",
    timestamp_ms: 5400,
    words: [
      { text: 'And', start_ms: 5400, end_ms: 5700 },
      { text: 'boy,', start_ms: 5700, end_ms: 6100 },
      { text: 'got', start_ms: 6100, end_ms: 6400 },
      { text: 'me', start_ms: 6400, end_ms: 6700 },
      { text: "walkin'", start_ms: 6700, end_ms: 7200 },
      { text: 'side', start_ms: 7200, end_ms: 7700 },
      { text: 'to', start_ms: 7700, end_ms: 8100 },
      { text: 'side', start_ms: 8100, end_ms: 9200 },
    ],
  },
  {
    text: "I've been here all night, I've been here all day",
    timestamp_ms: 9600,
    words: [
      { text: "I've", start_ms: 9600, end_ms: 9900 },
      { text: 'been', start_ms: 9900, end_ms: 10200 },
      { text: 'here', start_ms: 10200, end_ms: 10600 },
      { text: 'all', start_ms: 10600, end_ms: 10900 },
      { text: 'night,', start_ms: 10900, end_ms: 11400 },
      { text: "I've", start_ms: 11600, end_ms: 11900 },
      { text: 'been', start_ms: 11900, end_ms: 12200 },
      { text: 'here', start_ms: 12200, end_ms: 12600 },
      { text: 'all', start_ms: 12600, end_ms: 12900 },
      { text: 'day', start_ms: 12900, end_ms: 13600 },
    ],
  },
  {
    text: "And boy, got me walkin' side to side",
    timestamp_ms: 13900,
    words: [
      { text: 'And', start_ms: 13900, end_ms: 14200 },
      { text: 'boy,', start_ms: 14200, end_ms: 14600 },
      { text: 'got', start_ms: 14600, end_ms: 14900 },
      { text: 'me', start_ms: 14900, end_ms: 15200 },
      { text: "walkin'", start_ms: 15200, end_ms: 15700 },
      { text: 'side', start_ms: 15700, end_ms: 16200 },
      { text: 'to', start_ms: 16200, end_ms: 16600 },
      { text: 'side', start_ms: 16600, end_ms: 18000 },
    ],
  },
  {
    text: "Can't hear them, no, 'cause I'm in my zone",
    timestamp_ms: 18400,
    words: [
      { text: "Can't", start_ms: 18400, end_ms: 18800 },
      { text: 'hear', start_ms: 18800, end_ms: 19100 },
      { text: 'them,', start_ms: 19100, end_ms: 19500 },
      { text: 'no,', start_ms: 19500, end_ms: 19900 },
      { text: "'cause", start_ms: 19900, end_ms: 20300 },
      { text: "I'm", start_ms: 20300, end_ms: 20600 },
      { text: 'in', start_ms: 20600, end_ms: 20900 },
      { text: 'my', start_ms: 20900, end_ms: 21300 },
      { text: 'zone', start_ms: 21300, end_ms: 22400 },
    ],
  },
];

/**
 * Generate real-time synthetic 60fps audio FFT spectrum for simulation mode.
 */
export function generateSyntheticSpectrum(timeSeconds: number): AudioSpectrum {
  const bpm = 128;
  const beatPeriod = 60 / bpm;
  const beatPhase = (timeSeconds % beatPeriod) / beatPeriod;

  const bass = Math.pow(Math.max(0, 1 - beatPhase * 1.8), 2.2);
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
