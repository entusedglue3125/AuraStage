import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrains } from "@remotion/google-fonts/JetBrainsMono";

const inter = loadInter("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

const mono = loadJetBrains("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

export const FONT_DISPLAY = `${inter.fontFamily}, -apple-system, BlinkMacSystemFont, sans-serif`;
export const FONT_MONO = `${mono.fontFamily}, monospace`;

// Strict Graphite Neutral Ramp + Single Warm Hardware Accent (zero blue/cyan/purple glow slop)
export const PALETTE = {
  bg: "#09090B",
  deepSurface: "#0F0F12",
  surface: "#151518",
  raised: "#1D1D21",
  hairline: "rgba(237, 237, 237, 0.09)",
  hairlineStrong: "rgba(237, 237, 237, 0.16)",
  topHighlight: "rgba(255, 255, 255, 0.08)",
  ink: "#EDEDED",
  white: "#FFFFFF",
  secondary: "#A1A1A6",
  muted: "#76767D",
  accent: "#E09F5A", // restrained warm hardware amber matching Verse studio hardware
  accentSoft: "rgba(224, 159, 90, 0.16)",
} as const;
