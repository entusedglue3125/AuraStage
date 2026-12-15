export type SlideId =
  | "intro"
  | "beat1"
  | "beat2"
  | "beat3"
  | "beat4"
  | "beat5"
  | "beat6"
  | "outro";

export interface SlideSpec {
  id: SlideId;
  layout: string;
  startSec: number;
  durationSec: number;
  headline: string;
  tagline?: string;
}

export interface MotionStoryboard {
  title: string;
  subtitle: string;
  fps: number;
  durationSec: number;
  width: number;
  height: number;
  music: string;
  mediaStartSec: number;
  slides: SlideSpec[];
}

export const VERSE_STORYBOARD: MotionStoryboard = {
  title: "Verse — Launch Promo (35s Director's Cut)",
  subtitle: "Where music speaks in words",
  fps: 60,
  durationSec: 35,
  width: 1920,
  height: 1080,
  music: "assets/music/drop-beat.mp3",
  mediaStartSec: 26.084,
  slides: [
    { id: "intro", layout: "intro", startSec: 0, durationSec: 3.5, headline: "Meet Verse" },
    { id: "beat1", layout: "hero-dock", startSec: 3.5, durationSec: 3.8, headline: "Feel live" },
    { id: "beat2", layout: "fft-timeline", startSec: 7.3, durationSec: 4.7, headline: "Sync every word" },
    { id: "beat3", layout: "preview-rig", startSec: 12.0, durationSec: 5.3, headline: "Ship native" },
    { id: "beat4", layout: "engine-reel", startSec: 17.3, durationSec: 5.5, headline: "Eleven lyric engines" },
    { id: "beat5", layout: "vinyl-radial", startSec: 22.8, durationSec: 4.8, headline: "Audio in motion" },
    { id: "beat6", layout: "metrics-architecture", startSec: 27.6, durationSec: 4.2, headline: "Zero Electron" },
    {
      id: "outro",
      layout: "outro",
      startSec: 31.8,
      durationSec: 3.2,
      headline: "Verse",
      tagline: "Where music speaks in words",
    },
  ],
};
