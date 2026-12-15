import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildIslandTrackKey,
  findActiveLyricIndex,
  formatIslandClock,
  formatTrackClock,
  resolveIslandTabs,
  shouldTriggerTrackPeek,
  stepIslandTab,
} from '../src/services/islandModel.ts';

test('islandModel formats clocks, track keys, and peek alert triggers cleanly', () => {
  const sampleDate = new Date(2026, 11, 15, 9, 5, 0);
  const clock = formatIslandClock(sampleDate);
  assert.equal(clock.time, '09:05');
  assert.ok(clock.dateLabel.length > 0);

  assert.equal(formatTrackClock(0), '0:00');
  assert.equal(formatTrackClock(125.9), '2:05');
  assert.equal(formatTrackClock(-4), '0:00');

  assert.equal(buildIslandTrackKey('Song A', 'Artist 1'), 'Song A::Artist 1');
  assert.equal(buildIslandTrackKey('', ''), '');

  assert.equal(shouldTriggerTrackPeek('A::1', 'B::2', true, false), true);
  assert.equal(shouldTriggerTrackPeek('A::1', 'A::1', true, false), false);
  assert.equal(shouldTriggerTrackPeek('A::1', 'B::2', false, false), false);
  assert.equal(shouldTriggerTrackPeek('A::1', 'B::2', true, true), false);
  assert.equal(shouldTriggerTrackPeek('', 'B::2', true, false), false);
});

test('islandModel resolves tabs, cycles tabs, and finds active lyric line', () => {
  assert.deepEqual(resolveIslandTabs(true), ['player', 'lyrics', 'stage', 'weather']);
  assert.deepEqual(resolveIslandTabs(false), ['player', 'lyrics', 'stage']);

  assert.equal(stepIslandTab('player', 1, true), 'lyrics');
  assert.equal(stepIslandTab('weather', 1, true), 'player');
  assert.equal(stepIslandTab('player', -1, false), 'stage');

  const lines = [
    { text: 'First line', timestamp_ms: 1000, words: [] },
    { text: 'Second line', timestamp_ms: 4000, words: [] },
    { text: 'Third line', timestamp_ms: 8000, words: [] },
  ];
  assert.equal(findActiveLyricIndex(lines, 500), -1);
  assert.equal(findActiveLyricIndex(lines, 1000), 0);
  assert.equal(findActiveLyricIndex(lines, 3950), 1); // 70ms visual lead-in
  assert.equal(findActiveLyricIndex(lines, 9500), 2);
});
