import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_WORD_SPRING,
  computeWordTransitionTargets,
  createRectSpringState,
  createSpringState,
  stepRectSpring,
  stepSpring,
} from '../src/services/springEngine.ts';

test('stepSpring integrates smoothly without excessive overshoot and settles accurately', () => {
  let state = createSpringState(0);
  assert.ok(
    DEFAULT_WORD_SPRING.stiffness >= 200 && DEFAULT_WORD_SPRING.stiffness <= 260,
    `Expected stiffness in 200..260, got ${DEFAULT_WORD_SPRING.stiffness}`,
  );
  assert.ok(
    DEFAULT_WORD_SPRING.damping >= 24 && DEFAULT_WORD_SPRING.damping <= 32,
    `Expected near-critical damping, got ${DEFAULT_WORD_SPRING.damping}`,
  );

  let maxObserved = 0;
  for (let i = 0; i < 120; i++) {
    state = stepSpring(state, 100, DEFAULT_WORD_SPRING, 1 / 60);
    maxObserved = Math.max(maxObserved, state.value);
    assert.ok(Number.isFinite(state.value) && Number.isFinite(state.velocity));
  }

  assert.ok(state.settled, 'Spring should settle within 2 seconds');
  assert.equal(state.value, 100);
  assert.equal(state.velocity, 0);
  assert.ok(maxObserved <= 103, `Critically damped spring should not heavily overshoot (max=${maxObserved})`);
});

test('stepSpring handles large dt spikes safely via substepping without exploding', () => {
  const initial = createSpringState(0);
  const afterHitch = stepSpring(initial, 100, { stiffness: 250, damping: 26 }, 0.35);
  assert.ok(Number.isFinite(afterHitch.value) && afterHitch.value >= 0 && afterHitch.value <= 120);
});

test('stepRectSpring morphs highlight box bounds smoothly across words', () => {
  let rect = createRectSpringState({ x: 100, y: 200, width: 120, height: 64 });
  const target = { x: 260, y: 280, width: 210, height: 68 };

  const mid = stepRectSpring(rect, target, DEFAULT_WORD_SPRING, 1 / 60);
  assert.ok(mid.x > 100 && mid.x < 260);
  assert.ok(mid.width > 120 && mid.width < 210);
  assert.equal(mid.settled, false);

  rect = mid;
  for (let i = 0; i < 120; i++) {
    rect = stepRectSpring(rect, target, DEFAULT_WORD_SPRING, 1 / 60);
  }
  assert.equal(rect.settled, true);
  assert.equal(rect.x, 260);
  assert.equal(rect.y, 280);
  assert.equal(rect.width, 210);
  assert.equal(rect.height, 68);
});

test('computeWordTransitionTargets separates future, active, and past kinetic states', () => {
  const future = computeWordTransitionTargets('future', 0);
  const activeStart = computeWordTransitionTargets('active', 0);
  const activeMid = computeWordTransitionTargets('active', 0.5);
  const past = computeWordTransitionTargets('past', 1);

  assert.ok(future.translateY > 0, 'Future words pre-position slightly below');
  assert.ok(future.scale < 1 && future.opacity < 0.8);
  assert.ok(future.blurPx > 0);

  assert.equal(activeStart.translateY, 0);
  assert.equal(activeMid.opacity, 1);
  assert.equal(activeMid.blurPx, 0);
  assert.ok(activeMid.scale >= 1);

  assert.ok(past.translateY < 0, 'Completed words drift away smoothly');
  assert.ok(past.scale < 1 && past.opacity < 0.85);
});
