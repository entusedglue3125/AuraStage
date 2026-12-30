import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAndInterpolateLRC } from '../src/services/interpolator.ts';
import { VISUAL_LEAD_IN_MS, resolveActiveLine } from '../src/services/lyricMatch.ts';

test('parseAndInterpolateLRC weights synthetic word timings by syllables/characters with punctuation pauses', () => {
  const lrc = [
    '[00:10.00]I illuminate, constellations in silence.',
    '[00:15.00]Running home now',
  ].join('\n');

  const lines = parseAndInterpolateLRC(lrc, 60);
  assert.equal(lines.length, 2);

  const words = lines[0].words;
  assert.equal(words.length, 5);

  const durI = words[0].end_ms - words[0].start_ms;
  const durIlluminate = words[1].end_ms - words[1].start_ms;
  const durConstellations = words[2].end_ms - words[2].start_ms;
  const durIn = words[3].end_ms - words[3].start_ms;

  // Multi-syllable/longer words must receive substantially longer duration than short particles
  assert.ok(durConstellations > durIn * 1.8, `Expected constellations (${durConstellations}ms) >> in (${durIn}ms)`);
  assert.ok(durIlluminate > durI * 1.4, `Expected illuminate (${durIlluminate}ms) > I (${durI}ms)`);

  // Comma pause after "illuminate," leaves a brief breath gap before "constellations"
  assert.ok(
    words[2].start_ms > words[1].end_ms,
    `Expected punctuation pause after comma word (${words[1].end_ms} -> ${words[2].start_ms})`,
  );
  // No artificial breath pause between regular unpunctuated words
  assert.equal(words[3].start_ms, words[2].end_ms);
});

test('resolveActiveLine applies subtle ~70ms visual lead-in and continuous clamped wordProgress', () => {
  assert.ok(VISUAL_LEAD_IN_MS >= 50 && VISUAL_LEAD_IN_MS <= 90);

  const lines = [
    {
      text: 'Hello beautiful world',
      timestamp_ms: 1000,
      words: [
        { text: 'Hello', start_ms: 1000, end_ms: 1500 },
        { text: 'beautiful', start_ms: 1500, end_ms: 2200 },
        { text: 'world', start_ms: 2200, end_ms: 2800 },
      ],
    },
  ];

  // 50ms before "beautiful" officially starts (at exact 50ms visual lead-in),
  // active word anticipates cleanly into "beautiful" with initial progress >= 0
  const leadState = resolveActiveLine(lines, 1450);
  assert.ok(leadState !== null);
  assert.equal(leadState.cleanActiveIdx, 1);
  assert.ok(leadState.wordProgress >= 0 && leadState.wordProgress < 0.25);

  // Mid-word progress is strictly in [0, 1]
  const midState = resolveActiveLine(lines, 1850);
  assert.ok(midState !== null);
  assert.equal(midState.cleanActiveIdx, 1);
  assert.ok(midState.wordProgress > 0.45 && midState.wordProgress <= 1.0);
});

test('resolveActiveLine preserves cleanWords reference identity across frames on the same line', () => {
  const lines = [
    {
      text: 'Ri- ide into the night',
      timestamp_ms: 1000,
      words: [
        { text: 'Ri-', start_ms: 1000, end_ms: 1300 },
        { text: 'ide', start_ms: 1300, end_ms: 1600 },
        { text: 'into', start_ms: 1600, end_ms: 1950 },
        { text: 'the', start_ms: 1950, end_ms: 2150 },
        { text: 'night', start_ms: 2150, end_ms: 2700 },
      ],
    },
  ];

  const first = resolveActiveLine(lines, 1100);
  const second = resolveActiveLine(lines, 1750);
  assert.ok(first !== null && second !== null);
  assert.equal(first.cleanWords[0].text, 'Riide');
  assert.strictEqual(first.cleanWords, second.cleanWords);
});

test('parseAndInterpolateLRC paces a 6-word 7.4s line naturally instead of rushing in 2.2s', () => {
  const lrc = [
    "[00:01.43] There's no landmines in my room",
    '[00:08.85] No wounds to dress, just my dress, my mood',
  ].join('\n');

  const lines = parseAndInterpolateLRC(lrc, 166);
  const firstWords = lines[0].words;
  const spanMs = firstWords[firstWords.length - 1].end_ms - firstWords[0].start_ms;
  assert.ok(spanMs >= 3500 && spanMs <= 6800, `Expected natural span 3500..6800ms, got ${spanMs}ms`);
});
