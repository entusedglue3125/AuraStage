import path from 'node:path';
import fs from 'node:fs';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderMedia, selectComposition } from '@remotion/renderer';

const rootDir = path.resolve('.');
const outArg = process.argv[2] || path.resolve(rootDir, '..', 'video-output', 'explainer-final.mp4');
const frameRangeArg = process.argv[3]; // e.g. "599-603" for quick test
const frameRange = frameRangeArg
  ? frameRangeArg.split('-').map((n) => parseInt(n, 10))
  : null;

fs.mkdirSync(path.dirname(outArg), { recursive: true });

console.log('Bundling VerseExplainer...');
const serveUrl = await bundle({
  entryPoint: path.join(rootDir, 'src', 'index.ts'),
  publicDir: path.join(rootDir, 'public'),
});

const browser = await openBrowser('chrome', {
  chromeMode: 'headless-shell',
  gl: 'angle',
});

try {
  const composition = await selectComposition({
    serveUrl,
    id: 'VerseExplainer',
    puppeteerInstance: browser,
  });

  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    pixelFormat: 'yuv420p',
    crf: 16,
    audioCodec: 'aac',
    audioBitrate: '256k',
    outputLocation: outArg,
    frameRange: frameRange ? [frameRange[0], frameRange[1]] : null,
    concurrency: 2,
    puppeteerInstance: browser,
    chromiumOptions: { gl: 'angle' },
    onProgress: ({ progress, renderedFrames, encodedFrames }) => {
      const pct = Math.floor(progress * 100);
      if (pct !== lastPct && pct % 5 === 0) {
        lastPct = pct;
        console.log(`Progress: ${pct}% (rendered=${renderedFrames}, encoded=${encodedFrames})`);
      }
    },
  });
  console.log(`Rendered successfully -> ${outArg}`);
} finally {
  await browser.close({ silent: false });
}
