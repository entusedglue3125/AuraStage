import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrains } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadDevanagari } from "@remotion/google-fonts/NotoSansDevanagari";

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const mono = loadJetBrains("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

const devanagari = loadDevanagari("normal", {
  weights: ["400", "500", "600"],
  subsets: ["devanagari"],
});

export const FONT_DISPLAY = `${inter.fontFamily}, ${devanagari.fontFamily}, -apple-system, BlinkMacSystemFont, sans-serif`;
export const FONT_MONO = `${mono.fontFamily}, monospace`;

// Compression-resilient Dark Charcoal / Warm Graphite + Amber/Coral palette (zero blue/violet slop)
export const PALETTE = {
  bg: "#0B0B0F",
  deepSurface: "#111116",
  surface: "#17171E",
  raised: "#21212A",
  hairline: "rgba(244, 244, 246, 0.12)",
  hairlineStrong: "rgba(244, 244, 246, 0.24)",
  topHighlight: "rgba(255, 255, 255, 0.10)",
  ink: "#F4F4F6",
  white: "#FFFFFF",
  secondary: "#C4C4CC",
  muted: "#94949E",
  accent: "#E09F5A", // warm hardware amber
  coral: "#FF6B4A", // punchy warm coral beat highlight
  accentSoft: "rgba(224, 159, 90, 0.16)",
  coralSoft: "rgba(255, 107, 74, 0.16)",
} as const;
