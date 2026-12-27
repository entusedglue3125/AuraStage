import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HIGHLIGHT_DELAY_MS,
  HIGHLIGHT_WIPE_MS,
  WORD_ENTER_MS,
  assignPhraseGlyphs,
  computeGlyphFitScale,
  computeRowMotion,
  computeRowVerticalOffsets,
  getGlyphPhraseWindow,
  matchGlyphIcon,
  resolveGlyphNeonColor,
  selectHighlightWordIndices,
  splitPhraseIntoRows,
} from '../src/services/glyphsModel.ts';

test('matchGlyphIcon maps video reference words to exact solid pictograms', () => {
  assert.equal(matchGlyphIcon('love')?.icon, 'heart');
  assert.equal(matchGlyphIcon('your')?.icon, 'person');
  assert.equal(matchGlyphIcon('You')?.icon, 'person');
  assert.equal(matchGlyphIcon('head')?.icon, 'brain');
  assert.equal(matchGlyphIcon('lost')?.icon, 'plane_slash');
  assert.equal(matchGlyphIcon('earrings')?.icon, 'diamond');
  assert.equal(matchGlyphIcon('bed')?.icon, 'bed');
  assert.equal(matchGlyphIcon('tell')?.icon, 'speech');
  assert.equal(matchGlyphIcon('the'), null);
});

test('assignPhraseGlyphs caps icon density cleanly and avoids adjacent duplicates', () => {
  const words = [
    { text: 'Her', start_ms: 0, end_ms: 300 },
    { text: 'love', start_ms: 300, end_ms: 600 },
    { text: 'is', start_ms: 600, end_ms: 800 },
    { text: 'in', start_ms: 800, end_ms: 1000 },
    { text: 'your', start_ms: 1000, end_ms: 1300 },
    { text: 'head', start_ms: 1300, end_ms: 1700 },
  ];
  const icons = assignPhraseGlyphs(words, 3);
  assert.deepEqual(icons, [null, 'heart', null, null, 'person', 'brain']);

  // Duplicate adjacent icons (e.g. "love heart") are deduplicated
  const dup = assignPhraseGlyphs([
    { text: 'love', start_ms: 0, end_ms: 300 },
    { text: 'heart', start_ms: 300, end_ms: 600 },
  ]);
  assert.equal(dup.filter(Boolean).length, 1);
});

test('splitPhraseIntoRows keeps short lines on 1 row and balances longer lines across 2 rows', () => {
  const shortLine = ['You', 'lost', 'your'].map((text, i) => ({
    text,
    start_ms: i * 300,
    end_ms: (i + 1) * 300,
  }));
  const shortRows = splitPhraseIntoRows(shortLine);
  assert.equal(shortRows.length, 1);
  assert.equal(shortRows[0].words.length, 3);

  const longLine = ['Her', 'love', 'is', 'in', 'your', 'head'].map((text, i) => ({
    text,
    start_ms: i * 300,
    end_ms: (i + 1) * 300,
  }));
  const longRows = splitPhraseIntoRows(longLine);
  assert.equal(longRows.length, 2);
  assert.equal(longRows[0].words.length + longRows[1].words.length, 6);
  assert.equal(longRows[1].startIndex, longRows[0].words.length);
});

test('selectHighlightWordIndices prioritizes track title words like "earrings"', () => {
  const words = ['earrings', 'in', 'her', 'bed'].map((text, i) => ({
    text,
    start_ms: i * 400,
    end_ms: (i + 1) * 400,
  }));
  const hi = selectHighlightWordIndices(words, 2, 'Earrings');
  assert.equal(hi.size, 1);
  assert.equal(hi.has(0), true);
});

test('computeRowMotion smoothly centers words, applies horizontal blur during glide, and sweeps highlight right-to-left', () => {
  const words = [
    { text: 'earrings', start_ms: 1000, end_ms: 1600 },
    { text: 'in', start_ms: 1600, end_ms: 1900 },
    { text: 'her', start_ms: 1900, end_ms: 2200 },
  ];
  const widths = [200, 60, 90];
  const gapPx = 16;
  const highlighted = new Set([0]);

  // 1. After word 0 has settled (t = 1300ms): word 0 centered at -100px, zero blur, highlight wiping mid-sweep
  const settled1 = computeRowMotion({
    words,
    widths,
    gapPx,
    tMs: 1000 + WORD_ENTER_MS + 40,
    highlightedLocalIndices: highlighted,
  });
  assert.equal(settled1.frames[0].visible, true);
  assert.equal(settled1.frames[1].visible, false);
  assert.ok(Math.abs(settled1.frames[0].xPx - -100) < 0.01);
  assert.equal(settled1.frames[0].blurXPx, 0);
  assert.ok(settled1.frames[0].highlightWipe > 0.4 && settled1.frames[0].highlightWipe < 1);

  // 2. Right as word 1 enters (t = 1660ms): word 0 glides left with horizontal motion blur + ghost smear
  const midGlide = computeRowMotion({
    words,
    widths,
    gapPx,
    tMs: 1660,
    highlightedLocalIndices: highlighted,
  });
  assert.equal(midGlide.frames[1].visible, true);
  assert.ok(midGlide.frames[0].xPx < -100, 'word 0 should glide leftward');
  assert.ok(midGlide.frames[0].blurXPx > 1, 'word 0 should receive horizontal glide blur');
  assert.ok(midGlide.frames[0].ghostOpacity > 0.05, 'word 0 should emit subtle trailing smear');
  assert.equal(midGlide.frames[0].highlightWipe, 1, 'highlight stays locked after sweep completes');

  // 3. After word 1 settles (t = 1880ms): both centered cleanly around 0, blur returns to 0
  const settled2 = computeRowMotion({
    words,
    widths,
    gapPx,
    tMs: 1600 + WORD_ENTER_MS + 60,
    highlightedLocalIndices: highlighted,
  });
  const total2 = 200 + 16 + 60;
  assert.ok(Math.abs(settled2.frames[0].xPx - -total2 / 2) < 0.01);
  assert.ok(Math.abs(settled2.frames[1].xPx - (-total2 / 2 + 200 + 16)) < 0.01);
  assert.equal(settled2.frames[0].blurXPx, 0);
  assert.equal(settled2.frames[1].blurXPx, 0);

  // 4. Reduce motion disables directional blur & ghosting while preserving highlight sweep
  const reduced = computeRowMotion({
    words,
    widths,
    gapPx,
    tMs: 1660,
    highlightedLocalIndices: highlighted,
    reduceMotion: true,
  });
  assert.equal(reduced.frames[0].blurXPx, 0);
  assert.equal(reduced.frames[0].ghostOpacity, 0);
  assert.equal(reduced.frames[0].highlightWipe, 1);

  // Sanity check highlight timing constants
  assert.ok(HIGHLIGHT_DELAY_MS > 0 && HIGHLIGHT_WIPE_MS > 0);
});

test('resolveGlyphNeonColor lifts dark accents to luminous neon on dark bg and keeps crisp contrast on white bg', () => {
  const darkRed = resolveGlyphNeonColor(
    { dominant: '#300', accent: '#991122', secondary: '#500', background: '#000', text: '#fff' },
    false,
  );
  assert.equal(darkRed.invertedInk, '#060608');
  assert.match(darkRed.tint, /^#[0-9a-f]{6}$/i);

  const onWhite = resolveGlyphNeonColor(
    { dominant: '#fff', accent: '#FF7070', secondary: '#ccc', background: '#fff', text: '#000' },
    true,
  );
  assert.equal(onWhite.invertedInk, '#FFFFFF');
});

test('computeRowVerticalOffsets keeps Row 1 strictly a full pitch below Row 0 at every presence value', () => {
  const pitch = 84;
  for (const p of [0, 0.05, 0.25, 0.5, 0.85, 1]) {
    const [y0, y1] = computeRowVerticalOffsets(2, pitch, p);
    assert.ok(Math.abs((y1 - y0) - pitch) < 0.001, `gap must stay equal to pitch at p=${p}`);
  }
  assert.deepEqual(computeRowVerticalOffsets(1, pitch, 1), [0]);
});

test('computeGlyphFitScale prevents horizontal clipping even at 160% textScalePct', () => {
  // 1920px container scaled 1.6x by LyricsStage => effective safe width is 1920 * 0.86 / 1.6 = 1032px
  const scaleNormal = computeGlyphFitScale(900, 1920, 1.0);
  assert.equal(scaleNormal, 1);

  const scale160 = computeGlyphFitScale(1400, 1920, 1.6);
  assert.ok(scale160 < 0.8, 'wide row at 160% text scale must shrink to fit viewport');
  assert.ok(1400 * scale160 * 1.6 <= 1920 * 0.87, 'final scaled width stays within safe margins');
});

test('getGlyphPhraseWindow breaks naturally before parenthetical clauses instead of mid-clause', () => {
  const words = [
    'you', 'sexy,', 'yeah', '(if', 'you', 'my', 'ho,', 'I', 'call', 'you', 'sexy)',
  ].map((text, i) => ({ text, start_ms: i * 300, end_ms: (i + 1) * 300 }));

  const firstWin = getGlyphPhraseWindow(words, 1, 8);
  const secondWin = getGlyphPhraseWindow(words, 6, 8);
  assert.equal(secondWin.windowWords[0].text, '(if');
  assert.equal(firstWin.windowWords.length + secondWin.windowWords.length, words.length);
});
