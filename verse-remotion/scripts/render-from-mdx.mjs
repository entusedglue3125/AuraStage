import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const mdxPath = path.resolve(process.argv[2] || "verse-launch.mdx");
const outputPath = path.resolve(process.argv[3] || "out/verse-promo.mp4");

const raw = fs.readFileSync(mdxPath, "utf8");
const parsed = matter(raw);
const rawSections = parsed.content.split(/\n---\n/);

// Extract declarative slide metadata from Slidev / ai-primitives/motion.md sections
const slides = [];
for (let i = 0; i < rawSections.length; i += 2) {
  const metaBlock = (rawSections[i] || "").trim();
  if (!metaBlock || !metaBlock.includes("layout:")) continue;
  const meta = matter(`---\n${metaBlock}\n---`).data;
  slides.push({
    id: String(meta.id || `slide-${slides.length}`),
    layout: String(meta.layout || "default"),
    startSec: Number(meta.start ?? 0),
    durationSec: Number(meta.duration ?? 3),
    headline: String(meta.headline || ""),
    tagline: meta.tagline ? String(meta.tagline) : undefined,
  });
}

const storyboard = {
  title: String(parsed.data.title || "Verse — Launch Promo (35s Director's Cut)"),
  subtitle: String(parsed.data.subtitle || "Where music speaks in words"),
  fps: Number(parsed.data.fps || 60),
  durationSec: Number(parsed.data.duration || 35),
  width: Number(parsed.data.resolution?.width || 1920),
  height: Number(parsed.data.resolution?.height || 1080),
  music: String(parsed.data.music || "assets/music/drop-beat.mp3"),
  mediaStartSec: Number(parsed.data.mediaStart ?? 26.084),
  slides,
};

console.log(`Parsed motion.md MDX (${slides.length} slides, ${storyboard.durationSec}s @ ${storyboard.fps}fps): ${mdxPath}`);

const entryPoint = path.resolve("src/index.ts");
const bundleLocation = await bundle({
  entryPoint,
  publicDir: path.resolve("public"),
});

const composition = await selectComposition({
  serveUrl: bundleLocation,
  id: "VersePromo",
  inputProps: { storyboard },
});

await renderMedia({
  composition,
  serveUrl: bundleLocation,
  codec: "h264",
  crf: 16,
  outputLocation: outputPath,
  inputProps: { storyboard },
  concurrency: 4,
});

console.log(`Rendered via motion.md + Remotion -> ${outputPath}`);
