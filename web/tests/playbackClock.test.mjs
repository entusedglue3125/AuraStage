import test from 'node:test';
import assert from 'node:assert/strict';

import { PlaybackClock } from '../src/services/playbackClock.ts';

test('PlaybackClock advances monotonically only while playing and has zero drift when paused', () => {
  const clock = new PlaybackClock({ positionMs: 12000, durationMs: 180000, playing: false });

  // Paused: advancing frames must not drift position
  clock.tick(16.67);
  clock.tick(100);
  assert.equal(clock.getPositionMs(), 12000);

  // Playing: advancing advances linearly by delta, clamping huge frame hitches
  clock.setPlaying(true);
  clock.tick(16.5);
  assert.equal(Math.round(clock.getPositionMs() * 10) / 10, 12016.5);

  clock.tick(2500); // Simulate system sleep / tab background spike (> max step)
  assert.ok(
    clock.getPositionMs() <= 12016.5 + 100.1,
    `Expected clamped frame delta <= 100ms, got ${clock.getPositionMs() - 12016.5}`,
  );
});

test('PlaybackClock ignores MPRIS jitter <= 80ms, soft-corrects > 80ms, and snaps on seek/track change', () => {
  const clock = new PlaybackClock({
    trackKey: 'Song A::Artist 1',
    positionMs: 30000,
    durationMs: 200000,
    playing: true,
  });

  // Within <= 80ms deadband: local monotonic clock must not jump backward or forward
  clock.reconcileRemote({
    trackKey: 'Song A::Artist 1',
    positionMs: 30055,
    durationMs: 200000,
    playing: true,
  });
  assert.equal(clock.getPositionMs(), 30000);

  clock.reconcileRemote({
    trackKey: 'Song A::Artist 1',
    positionMs: 29930, // 70ms behind
    durationMs: 200000,
    playing: true,
  });
  assert.equal(clock.getPositionMs(), 30000);

  // Moderate drift > 80ms (e.g. +160ms): soft-corrects partially instead of hard snapping
  clock.reconcileRemote({
    trackKey: 'Song A::Artist 1',
    positionMs: 30160,
    durationMs: 200000,
    playing: true,
  });
  const afterSoft = clock.getPositionMs();
  assert.ok(afterSoft > 30000 && afterSoft < 30160, `Expected soft pull between 30000 and 30160, got ${afterSoft}`);

  // Large jump (> 600ms seek): snaps immediately
  clock.reconcileRemote({
    trackKey: 'Song A::Artist 1',
    positionMs: 95000,
    durationMs: 200000,
    playing: true,
  });
  assert.equal(clock.getPositionMs(), 95000);

  // Track change: snaps immediately even if delta happens to be small
  clock.reconcileRemote({
    trackKey: 'Song B::Artist 2',
    positionMs: 1200,
    durationMs: 180000,
    playing: true,
  });
  assert.equal(clock.getPositionMs(), 1200);
});

test('PlaybackClock clamps to duration or loops smoothly in demo preview mode', () => {
  const normal = new PlaybackClock({ positionMs: 9990, durationMs: 10000, playing: true, loop: false });
  normal.tick(50);
  assert.equal(normal.getPositionMs(), 10000);

  const preview = new PlaybackClock({ positionMs: 9990, durationMs: 10000, playing: true, loop: true });
  preview.tick(50);
  assert.equal(Math.round(preview.getPositionMs()), 40);
});

test('PlaybackClock slews moderate positive drift gently and never jumps backwards on negative drift', () => {
  // Moderate positive drift (+200ms): small initial nudge + smooth slew over ticks
  const posClock = new PlaybackClock({
    trackKey: 'Track::Artist',
    positionMs: 10000,
    durationMs: 200000,
    playing: true,
  });
  posClock.reconcileRemote({
    trackKey: 'Track::Artist',
    positionMs: 10200,
    durationMs: 200000,
    playing: true,
  });
  const afterPosReconcile = posClock.getPositionMs();
  assert.ok(afterPosReconcile > 10000 && afterPosReconcile <= 10080, `Expected smooth blend <= 80ms, got ${afterPosReconcile}`);

  // Simulate 120 frames at 16ms: local advances 1920ms + catches up ~200ms
  for (let i = 0; i < 120; i++) {
    posClock.tick(16);
  }
  const expectedAfter = 10200 + 120 * 16;
  assert.ok(
    Math.abs(posClock.getPositionMs() - expectedAfter) < 2,
    `Expected smooth convergence to ${expectedAfter}, got ${posClock.getPositionMs()}`,
  );

  // Moderate negative drift (-200ms): strictly monotonic (never steps backwards) and converges smoothly
  const negClock = new PlaybackClock({
    trackKey: 'Track::Artist',
    positionMs: 20000,
    durationMs: 200000,
    playing: true,
  });
  const negChanged = negClock.reconcileRemote({
    trackKey: 'Track::Artist',
    positionMs: 19800,
    durationMs: 200000,
    playing: true,
  });
  assert.equal(negChanged, false);
  assert.equal(negClock.getPositionMs(), 20000);

  let prev = negClock.getPositionMs();
  for (let i = 0; i < 120; i++) {
    const cur = negClock.tick(16);
    assert.ok(cur >= prev, `Clock moved backwards from ${prev} to ${cur}`);
    prev = cur;
  }
  const expectedNegAfter = 19800 + 120 * 16;
  assert.ok(
    Math.abs(negClock.getPositionMs() - expectedNegAfter) < 2,
    `Expected monotonic convergence to ${expectedNegAfter}, got ${negClock.getPositionMs()}`,
  );
});
