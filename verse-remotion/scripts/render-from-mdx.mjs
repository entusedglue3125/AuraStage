import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const mdxPath = path.resolve(process.argv[2] || "verse-launch.mdx");
const outputPath = path.resolve(process.argv[3] || "out/verse-promo.mp4");
const compositionId = process.argv[4] || "VersePromo";

const raw = fs.readFileSync(mdxPath, "utf8");
const parsed = matter(raw);

// Extract secondary slide blocks separated by "---"
const parts = raw.split(/\n---\n/);
const slides = [];
for (let i = 1; i < parts.length; i++) {
  const block = parts[i].trim();
  if (!block || block.startsWith("<")) continue;
  const meta = matter(`---\n${block}\n---`).data;
  if (meta.id && meta.start !== undefined && meta.duration !== undefined) {
    slides.push({
      id: String(meta.id),
      layout: String(meta.layout || "hero-dock"),
      startSec: Number(meta.start),
      durationSec: Number(meta.duration),
      headline: String(meta.headline || ""),
      tagline: meta.tagline ? String(meta.tagline) : undefined,
    });
  }
}

const isVertical = compositionId === "VersePromoVertical";
const storyboard = {
  title: String(parsed.data.title || "Verse — Architectural Launch Cut"),
  subtitle: String(parsed.data.subtitle || "Where music speaks in words"),
  fps: Number(parsed.data.fps || 60),
  durationSec: Number(parsed.data.duration || 33),
  width: isVertical ? 1080 : Number(parsed.data.resolution?.width || 1920),
  height: isVertical ? 1920 : Number(parsed.data.resolution?.height || 1080),
  music: String(parsed.data.music || "assets/music/drop-beat.mp3"),
  mediaStartSec: Number(parsed.data.mediaStart ?? 26.084),
  slides,
};

console.log(
  `Parsed motion.md MDX (${slides.length} slides, ${storyboard.durationSec}s @ ${storyboard.fps}fps, ${storyboard.width}x${storyboard.height}, comp=${compositionId}): ${mdxPath}`
);

const entryPoint = path.resolve("src/index.ts");
const bundleLocation = await bundle({
  entryPoint,
  publicDir: path.resolve("public"),
});

const composition = await selectComposition({
  serveUrl: bundleLocation,
  id: compositionId,
  inputProps: { storyboard },
});

await renderMedia({
  composition,
  serveUrl: bundleLocation,
  codec: "h264",
  pixelFormat: "yuv420p",
  videoBitrate: "9M",
  audioBitrate: "192k",
  outputLocation: outputPath,
  inputProps: { storyboard },
  concurrency: 4,
});

console.log(`Rendered via motion.md + Remotion (${compositionId}) -> ${outputPath}`);
