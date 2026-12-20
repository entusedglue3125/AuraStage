export type SlideId =
  | "hook"
  | "audio"
  | "tuning"
  | "engines"
  | "rust"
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
  title: "Verse — Taste 2.6 Inspired Launch Promo (33s Dual 16:9 & 9:16)",
  subtitle: "Where music speaks in words",
  fps: 60,
  durationSec: 33,
  width: 1920,
  height: 1080,
  music: "assets/music/drop-beat.mp3",
  mediaStartSec: 26.084,
  slides: [
    { id: "hook", layout: "floating-cards-hook", startSec: 0, durationSec: 3.0, headline: "Meet Verse" },
    { id: "audio", layout: "wireframe-notch-audio", startSec: 3.0, durationSec: 6.0, headline: "Every word, alive" },
    { id: "tuning", layout: "cursor-macro-tuning", startSec: 9.0, durationSec: 6.0, headline: "Tune every word live" },
    { id: "engines", layout: "filmstrip-pageflip", startSec: 15.0, durationSec: 8.0, headline: "Built native" },
    { id: "rust", layout: "editorial-rust-proof", startSec: 23.0, durationSec: 6.0, headline: "Zero Electron" },
    {
      id: "outro",
      layout: "embossed-logo-cta",
      startSec: 29.0,
      durationSec: 4.0,
      headline: "Verse",
      tagline: "Where music speaks in words",
    },
  ],
};
