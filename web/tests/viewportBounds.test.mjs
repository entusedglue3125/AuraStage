import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeBranchCameraOffset,
  computeSafeBranchViewportBounds,
} from '../src/services/viewportBounds.ts';

test('computeSafeBranchViewportBounds computes safe padded bounding boxes on narrow and ultrawide screens', () => {
  const narrow = computeSafeBranchViewportBounds(390, 844);
  assert.ok(narrow.marginX >= 28 && narrow.safeWidth < 390);
  assert.ok(narrow.safeWidth > 200);

  const wide = computeSafeBranchViewportBounds(2560, 1080);
  assert.ok(wide.marginX >= 96);
  assert.equal(wide.safeWidth + wide.marginX * 2, 2560);
});

test('computeBranchCameraOffset recenters active node and clamps long edge words inside safe margins', () => {
  const nodes = [
    { x: 120, y: 340, label: 'Start' },
    { x: 500, y: 260, label: 'Middle' },
    { x: 920, y: 200, label: 'UnbelievableConstellations' },
  ];

  // Narrow viewport (500px container representing 1000px logical view):
  // Edge node i=2 with long word at x=920 should pan camera left so active word doesn't clip right edge.
  const camRightEdge = computeBranchCameraOffset({
    points: nodes,
    activeIdx: 2,
    logicalWidth: 1000,
    logicalHeight: 520,
    containerWidth: 420,
    containerHeight: 520,
  });

  assert.ok(camRightEdge.cameraX < 0, `Expected negative cameraX to bring right edge node into view, got ${camRightEdge.cameraX}`);
  assert.ok(Number.isFinite(camRightEdge.cameraY));

  // Edge node i=0 at left edge should pan toward center safely without clipping left
  const camLeftEdge = computeBranchCameraOffset({
    points: nodes,
    activeIdx: 0,
    logicalWidth: 1000,
    logicalHeight: 520,
    containerWidth: 420,
    containerHeight: 520,
  });
  assert.ok(camLeftEdge.cameraX > camRightEdge.cameraX);
  assert.ok(camLeftEdge.safeScale <= 1.0 && camLeftEdge.safeScale >= 0.55);
});
