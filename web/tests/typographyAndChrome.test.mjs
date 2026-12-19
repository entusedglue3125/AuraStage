import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURATED_FONTS,
  MESSAGES_NATIVE_PALETTE,
  clampTextScalePct,
  clampVolumeLevel,
  computeScrubTargetSeconds,
  getContrastingInk,
  resolveFontStack,
  resolveKineticColors,
} from '../src/services/typography.ts';

test('CURATED_FONTS exposes 7 distinct typefaces and safe font stack resolution', () => {
  assert.equal(CURATED_FONTS.length, 7);
  const categories = new Set(CURATED_FONTS.map(f => f.category));
  assert.ok(categories.has('sans'));
  assert.ok(categories.has('rounded'));
  assert.ok(categories.has('serif'));
  assert.ok(categories.has('geometric'));
  assert.ok(categories.has('mono'));

  assert.equal(resolveFontStack('mono'), CURATED_FONTS.find(f => f.id === 'mono')?.stack);
  assert.equal(resolveFontStack('unknown_font'), CURATED_FONTS[0].stack);
});

test('clampTextScalePct clamps within 60..160 and defaults safely', () => {
  assert.equal(clampTextScalePct(100), 100);
  assert.equal(clampTextScalePct(25), 60);
  assert.equal(clampTextScalePct(320), 160);
  assert.equal(clampTextScalePct(Number.NaN), 100);
});

test('resolveKineticColors locks Messages style to native palette even with Album Match or custom overrides', () => {
  const albumPalette = {
    dominant: '#8B0000',
    accent: '#FF4500',
    secondary: '#FFD700',
    background: '#110000',
    text: '#FFF5EE',
  };

  // Non-bubble respects Match Album Cover = true
  const shipAlbum = resolveKineticColors({
    style: 'ship',
    palette: albumPalette,
    matchAlbumCover: true,
    lyricColor: '#00FF00',
    highlightColor: '#0000FF',
    secondaryColor: '#FF00FF',
  });
  assert.equal(shipAlbum.accent, albumPalette.accent);
  assert.equal(shipAlbum.text, albumPalette.text);

  // Non-bubble respects custom overrides when matchAlbumCover = false
  const shipCustom = resolveKineticColors({
    style: 'ship',
    palette: albumPalette,
    matchAlbumCover: false,
    lyricColor: '#112233',
    highlightColor: '#445566',
    secondaryColor: '#778899',
  });
  assert.equal(shipCustom.text, '#112233');
  assert.equal(shipCustom.accent, '#445566');
  assert.equal(shipCustom.secondary, '#778899');

  // Bubble / Messages strictly locks to native iMessage palette regardless
  const bubbleLocked = resolveKineticColors({
    style: 'bubble',
    palette: albumPalette,
    matchAlbumCover: true,
    lyricColor: '#112233',
    highlightColor: '#445566',
    secondaryColor: '#778899',
  });
  assert.equal(bubbleLocked.accent, MESSAGES_NATIVE_PALETTE.accent);
  assert.equal(bubbleLocked.text, MESSAGES_NATIVE_PALETTE.text);
  assert.equal(bubbleLocked.secondary, MESSAGES_NATIVE_PALETTE.secondary);
});

test('computeScrubTargetSeconds and clampVolumeLevel enforce transport bounds', () => {
  assert.equal(computeScrubTargetSeconds(10, -15, 180), 0);
  assert.equal(computeScrubTargetSeconds(170, 15, 180), 180);
  assert.equal(computeScrubTargetSeconds(45, 15, 180), 60);

  assert.equal(clampVolumeLevel(-0.2), 0);
  assert.equal(clampVolumeLevel(1.5), 1);
  assert.equal(clampVolumeLevel(0.65), 0.65);

  assert.equal(getContrastingInk('#F4F7FB'), '#08101A');
  assert.equal(getContrastingInk('#111827'), '#FFFFFF');
});

test('getContrastingInk keeps buttons legible on monochrome, neon, alpha-hex, and warm accents', () => {
  // Light presets and alpha-hex variants require dark ink
  assert.equal(getContrastingInk('#F4F4F5'), '#08101A');
  assert.equal(getContrastingInk('#F4F4F5cc'), '#08101A');
  assert.equal(getContrastingInk('#FFFFFF'), '#08101A');
  assert.equal(getContrastingInk('#22EEFF'), '#08101A');
  assert.equal(getContrastingInk('#FFD43B'), '#08101A');

  // Saturated warm/dark presets keep crisp white ink
  assert.equal(getContrastingInk('#FF5500'), '#FFFFFF');
  assert.equal(getContrastingInk('#FF6B2B'), '#FFFFFF');
  assert.equal(getContrastingInk('#FF5484'), '#FFFFFF');
  assert.equal(getContrastingInk('#0A84FF'), '#FFFFFF');
});
