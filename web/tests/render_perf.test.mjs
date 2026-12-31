import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '../src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), 'utf8');
}

function extractTextShadowBlurs(source) {
  const blurs = [];
  const blockRe = /textShadow\s*:\s*([^;\n}]+)/g;
  let match;
  while ((match = blockRe.exec(source)) !== null) {
    const expr = match[1];
    // Find `<x> <y> <blur>px` triplets inside textShadow strings
    const shadowRe = /-?\d+(?:\.\d+)?(?:px)?\s+-?\d+(?:\.\d+)?(?:px)?\s+(\d+(?:\.\d+)?)px/g;
    let sMatch;
    while ((sMatch = shadowRe.exec(expr)) !== null) {
      blurs.push(Number(sMatch[1]));
    }
  }
  return blurs;
}

test('No heavy >= 50px text-shadow blur or triple-blur remains in BigWordsMode, LinesMode, StarsMode, or GlyphsMode', () => {
  const targets = [
    'components/LyricsStage/BigWordsMode.tsx',
    'components/LyricsStage/LinesMode.tsx',
    'components/LyricsStage/StarsMode.tsx',
    'components/LyricsStage/GlyphsMode.tsx',
  ];

  for (const rel of targets) {
    const src = readSrc(rel);
    const blurs = extractTextShadowBlurs(src);
    for (const r of blurs) {
      assert.ok(r < 50, `${rel} contains heavy text-shadow blur radius ${r}px (must be < 50px)`);
    }
    // Check no single textShadow assignment lists 3+ shadows (triple blur)
    const propMatches = src.match(/textShadow\s*:\s*(`[^`]*`|'[^']*'|"[^"]*")/g) || [];
    for (const prop of propMatches) {
      const shadowCount = (prop.match(/\d+px\s+\d+px\s+\d+px/g) || []).length;
      assert.ok(shadowCount <= 2, `${rel} has triple+ text-shadow: ${prop}`);
    }
  }

  // Tight bounds per component
  const bigWords = readSrc('components/LyricsStage/BigWordsMode.tsx');
  assert.ok(bigWords.includes('radial-gradient('), 'BigWordsMode should use a GPU radial-gradient glow backdrop');
  for (const r of extractTextShadowBlurs(bigWords)) {
    assert.ok(r <= 16, `BigWordsMode text-shadow blur ${r}px should be <= 16px`);
  }

  const lines = readSrc('components/LyricsStage/LinesMode.tsx');
  for (const r of extractTextShadowBlurs(lines)) {
    assert.ok(r <= 18, `LinesMode text-shadow blur ${r}px should be <= 18px`);
  }

  const stars = readSrc('components/LyricsStage/StarsMode.tsx');
  for (const r of extractTextShadowBlurs(stars)) {
    assert.ok(r <= 16, `StarsMode text-shadow blur ${r}px should be <= 16px`);
  }
  assert.ok(/STAR_FRAME_INTERVAL_MS\s*=\s*(3[0-9]|[4-9]\d)/.test(stars), 'StarsMode canvas loop must be paced to ~30 fps');

  const glyphs = readSrc('components/LyricsStage/GlyphsMode.tsx');
  for (const r of extractTextShadowBlurs(glyphs)) {
    assert.ok(r <= 16, `GlyphsMode text-shadow blur ${r}px should be <= 16px`);
  }
});

test('No dynamic filter: blur() in LinesMode/VisualMode and no <feGaussianBlur> or drop-shadow in GlyphsMode', () => {
  const lines = readSrc('components/LyricsStage/LinesMode.tsx');
  assert.ok(!/filter\s*:.*blur\s*\(/s.test(lines), 'LinesMode must not use filter: blur(...)');
  assert.ok(lines.includes('distFromActive <= 2'), 'LinesMode must restrict willChange to active ± 2 lines');

  const visual = readSrc('components/LyricsStage/VisualMode.tsx');
  assert.ok(!/filter\s*:.*blur\s*\(/s.test(visual), 'VisualMode must not use filter: blur(...)');
  assert.ok(!visual.includes('drop-shadow('), 'VisualMode must not use drop-shadow(...)');
  assert.ok(visual.includes("willChange: isCurrent ? 'transform, opacity' : 'auto'"), 'VisualMode must restrict willChange to active word');

  const glyphs = readSrc('components/LyricsStage/GlyphsMode.tsx');
  assert.ok(!glyphs.includes('feGaussianBlur'), 'GlyphsMode must not render dynamic <feGaussianBlur>');
  assert.ok(!glyphs.includes('drop-shadow('), 'GlyphsMode must not use drop-shadow(...)');
  assert.ok(!glyphs.includes('clipPath'), 'GlyphsMode should use GPU scaleX wipe instead of animated clipPath');
  assert.ok(glyphs.includes('scaleX('), 'GlyphsMode highlight sweep should use GPU scaleX transform');
});

test('useMorphingPillRef and useCameraSpringRef avoid dep-less useLayoutEffect DOM mutations', () => {
  const motion = readSrc('services/motionRuntime.ts');
  // Every useLayoutEffect in motionRuntime.ts must pass a dependency array before its closing `);`
  const hookChunks = motion.split('useLayoutEffect(').slice(1);
  assert.ok(hookChunks.length >= 2, 'Expected at least 2 useLayoutEffect calls in motionRuntime.ts');
  for (let i = 0; i < hookChunks.length; i++) {
    // Find matching closing paren for this useLayoutEffect call
    let depth = 1;
    let body = '';
    for (const ch of hookChunks[i]) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) break;
      }
      body += ch;
    }
    assert.ok(
      /\},\s*\[[\s\S]*\]\s*$/.test(body.trim()),
      `useLayoutEffect #${i + 1} in motionRuntime.ts must specify a dependency array`,
    );
  }
  assert.ok(motion.includes('prevGeomRef'), 'useMorphingPillRef must cache box geometry to skip redundant width/height writes');
  assert.ok(motion.includes('prevTransformRef'), 'useMorphingPillRef must skip redundant identical transform writes');
});

test('ipc.ts enforces >= 15ms rAF pacing, static stage suppression, collapsed island throttle, BroadcastChannel beat sharing, and new setters', () => {
  const ipc = readSrc('services/ipc.ts');

  // Public interface contract
  assert.match(ipc, /public\s+setStageBackgroundMode\s*\(\s*mode\s*:\s*string\s*\)\s*:\s*void/);
  assert.match(ipc, /public\s+setNeedsSpectrum\s*\(\s*needed\s*:\s*boolean\s*\)\s*:\s*void/);

  // 60 fps frame pacer >= 15 ms
  const paceMatch = ipc.match(/MIN_FRAME_INTERVAL_MS\s*=\s*(\d+(?:\.\d+)?)/);
  assert.ok(paceMatch, 'ipc.ts must define MIN_FRAME_INTERVAL_MS');
  assert.ok(Number(paceMatch[1]) >= 15, `MIN_FRAME_INTERVAL_MS (${paceMatch[1]}) must be >= 15 ms`);
  assert.ok(ipc.includes('if (elapsedSinceEmit < MIN_FRAME_INTERVAL_MS)'), 'ipc.ts tick must gate emits by MIN_FRAME_INTERVAL_MS');

  // Static stage suppression (both syncLoopActivity and tick)
  assert.ok(ipc.includes('isStaticStageView()'), 'ipc.ts must guard rAF and /api/beat with isStaticStageView()');
  assert.ok(ipc.includes("this.stageBgMode !== 'aura'"), 'ipc.ts must treat non-aura stage backgrounds as static');
  assert.ok(ipc.includes('!staticStage'), 'syncLoopActivity must stop rAF when stage is static');

  // Collapsed island trackListeners throttle
  const islandThrottle = ipc.match(/ISLAND_COLLAPSED_TRACK_INTERVAL_MS\s*=\s*(\d+)/);
  assert.ok(islandThrottle, 'ipc.ts must define ISLAND_COLLAPSED_TRACK_INTERVAL_MS');
  assert.ok(Number(islandThrottle[1]) >= 200, 'Collapsed island track throttle should be >= 200 ms (~4-5 Hz)');

  // Beat fetch cadence >= 100 ms & BroadcastChannel sharing
  const beatInterval = ipc.match(/BEAT_FETCH_INTERVAL_MS\s*=\s*(\d+)/);
  assert.ok(beatInterval, 'ipc.ts must define BEAT_FETCH_INTERVAL_MS');
  assert.ok(Number(beatInterval[1]) >= 100, 'BEAT_FETCH_INTERVAL_MS must be >= 100 ms');
  assert.ok(ipc.includes("new BroadcastChannel('aurastage_beat_v1')"), 'ipc.ts must share beat frames via BroadcastChannel(aurastage_beat_v1)');
  assert.ok(ipc.includes('this.needsSpectrum'), 'ipc.ts must gate /api/beat and spectrum emits behind needsSpectrum');
  assert.ok(ipc.includes('this.beatChannel.close()'), 'ipc.ts destroy() must close beatChannel');
});

test('ConstellationMode, LinesMode, BranchesMode, WebMode, ShipMode, and AlbumCoverBg are wrapped in React.memo and lighten compositor cost', () => {
  const memoRequired = [
    'components/LyricsStage/ConstellationMode.tsx',
    'components/LyricsStage/LinesMode.tsx',
    'components/LyricsStage/BranchesMode.tsx',
    'components/LyricsStage/WebMode.tsx',
    'components/LyricsStage/ShipMode.tsx',
    'components/LyricsStage/BigWordsMode.tsx',
    'components/LyricsStage/VisualMode.tsx',
    'components/LyricsStage/GlyphsMode.tsx',
    'components/LyricsStage/StarsMode.tsx',
    'components/LyricsStage/LensMode.tsx',
    'components/LyricsStage/BubbleMode.tsx',
    'components/LyricsStage/TerminalMode.tsx',
    'components/Backgrounds/AlbumCoverBg.tsx',
  ];

  for (const rel of memoRequired) {
    const src = readSrc(rel);
    assert.ok(src.includes('React.memo'), `${rel} must be wrapped in React.memo`);
  }

  // Modes ignoring spectrum must provide a custom comparator excluding spectrum
  const ignoreSpectrum = [
    'components/LyricsStage/LinesMode.tsx',
    'components/LyricsStage/ConstellationMode.tsx',
    'components/LyricsStage/BranchesMode.tsx',
    'components/LyricsStage/WebMode.tsx',
    'components/LyricsStage/LensMode.tsx',
    'components/LyricsStage/BubbleMode.tsx',
    'components/LyricsStage/TerminalMode.tsx',
    'components/Backgrounds/AlbumCoverBg.tsx',
  ];
  for (const rel of ignoreSpectrum) {
    const src = readSrc(rel);
    assert.ok(src.includes('(prev, next) =>'), `${rel} should supply a custom React.memo comparator ignoring spectrum`);
    assert.ok(!src.includes('prev.spectrum'), `${rel} memo comparator should ignore spectrum`);
  }

  const ship = readSrc('components/LyricsStage/ShipMode.tsx');
  assert.ok(ship.includes("willChange: isCurrent ? 'transform, opacity' : 'auto'"), 'ShipMode must restrict willChange to active word');

  const album = readSrc('components/Backgrounds/AlbumCoverBg.tsx');
  assert.ok(!album.includes('mix-blend-soft-light'), 'AlbumCoverBg must not use mix-blend-soft-light');
});
