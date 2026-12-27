import path from 'node:path';
import fs from 'node:fs';
import { bundle } from '@remotion/bundler';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';

const QA_FRAMES = [
  { frame: 180, name: '01-act1-hook-mid.png' },
  { frame: 248, name: '02-act1-shatter-pixelfx.png' },
  { frame: 450, name: '03-act2-brand-snap.png' },
  { frame: 605, name: '04-act3a-boundary.png' },
  { frame: 760, name: '05-act3a-sculta-notch.png' },
  { frame: 1060, name: '06-act3b-lyrics-deck-typing.png' },
  { frame: 1165, name: '07-act3b-imessage-gag.png' },
  { frame: 1330, name: '08-act3c-standby-beatglow.png' },
  { frame: 1580, name: '09-act3d-studio-sync.png' },
  { frame: 1980, name: '10-act4-manim-exploded3d.png' },
  { frame: 2438, name: '11-act5-cta-click-burst.png' },
  { frame: 2620, name: '12-act5-outro-hold.png' },
];

const rootDir = path.resolve('.');
const outDir = path.join(rootDir, 'qa-frames');
fs.mkdirSync(outDir, { recursive: true });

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

  for (const item of QA_FRAMES) {
    const outPath = path.join(outDir, item.name);
    const t0 = Date.now();
    await renderStill({
      composition,
      serveUrl,
      output: outPath,
      frame: item.frame,
      imageFormat: 'png',
      puppeteerInstance: browser,
      chromiumOptions: { gl: 'angle' },
    });
    console.log(`Rendered ${item.name} (f=${item.frame}) in ${Date.now() - t0}ms`);
  }
} finally {
  await browser.close({ silent: false });
}
console.log('All 12 QA frames complete!');
