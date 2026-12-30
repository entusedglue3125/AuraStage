import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_NOTCH_TOOLS_ORDER,
  NOTCH_TOOL_REGISTRY,
  formatIslandClock,
  resolveClosedLiveActivity,
  resolveNotchTools,
  stepNotchTool,
} from '../src/services/islandModel.ts';

test('NOTCH_TOOL_REGISTRY exposes all 17 tools and preserves order/enabled filters', () => {
  assert.equal(NOTCH_TOOL_REGISTRY.length, 17);
  assert.equal(DEFAULT_NOTCH_TOOLS_ORDER.length, 17);

  const all = resolveNotchTools(undefined, undefined, true);
  assert.deepEqual(all, DEFAULT_NOTCH_TOOLS_ORDER);

  const noWeather = resolveNotchTools(undefined, undefined, false);
  assert.equal(noWeather.includes('weather'), false);
  assert.equal(noWeather.length, 16);

  const custom = resolveNotchTools(['vault', 'timer', 'player'], ['timer', 'vault', 'player'], true);
  assert.deepEqual(custom, ['vault', 'timer', 'player']);

  assert.equal(stepNotchTool('vault', 1, custom), 'timer');
  assert.equal(stepNotchTool('vault', -1, custom), 'player');

  const fallback = resolveNotchTools([], ['nonexistent'], true);
  assert.deepEqual(fallback, ['player']);
});

test('formatIslandClock supports 24h and 12h formats', () => {
  const pm = new Date(2026, 11, 29, 14, 5, 0);
  assert.equal(formatIslandClock(pm, '24h').time, '14:05');
  assert.equal(formatIslandClock(pm, '12h').time, '2:05 PM');

  const midnight = new Date(2026, 11, 29, 0, 9, 0);
  assert.equal(formatIslandClock(midnight, '24h').time, '00:09');
  assert.equal(formatIslandClock(midnight, '12h').time, '12:09 AM');
});

test('resolveClosedLiveActivity enforces gaming > timer > discord > media > idle priority', () => {
  assert.equal(
    resolveClosedLiveActivity({ gamingMode: 'always', timerActive: true, discordInCall: true, isPlaying: true }),
    'gaming',
  );
  assert.equal(
    resolveClosedLiveActivity({ gamingMode: 'fullscreen', fullscreen: false, timerActive: true, isPlaying: true }),
    'timer',
  );
  assert.equal(
    resolveClosedLiveActivity({ gamingMode: 'fullscreen', fullscreen: true, timerActive: true }),
    'gaming',
  );
  assert.equal(
    resolveClosedLiveActivity({ timerFinished: true, discordInCall: true, isPlaying: true }),
    'timer',
  );
  assert.equal(
    resolveClosedLiveActivity({ discordInCall: true, isPlaying: true }),
    'discord',
  );
  assert.equal(
    resolveClosedLiveActivity({ isPlaying: true }),
    'media',
  );
  assert.equal(resolveClosedLiveActivity({}), 'idle');
});
