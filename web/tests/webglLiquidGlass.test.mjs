import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLUR_PASSES,
  FS_BLIT,
  FS_BLUR,
  FS_GLASS,
  FS_GLASS_RIM,
  VS_QUAD,
  computeCropUvTransform,
} from '../src/components/Chrome/WebGLLiquidGlass.ts';

test('computeCropUvTransform maps centered pill inside standalone window to exact WebGL UVs', () => {
  // 520x50 pill centered inside 680x116 standalone window -> left=80, top=33
  const tr = computeCropUvTransform(
    { left: 80, top: 33, width: 520, height: 50 },
    { width: 680, height: 116 },
  );
  assert.ok(Math.abs(tr.scaleX - 520 / 680) < 1e-6);
  assert.ok(Math.abs(tr.scaleY - 50 / 116) < 1e-6);
  assert.ok(Math.abs(tr.offsetX - 80 / 680) < 1e-6);
  assert.ok(Math.abs(tr.offsetY - (1 - 83 / 116)) < 1e-6);
});

test('WebGL Liquid Glass GLSL shaders define required refraction, blur, chromatic aberration, and lighting passes', () => {
  assert.equal(BLUR_PASSES, 3);
  assert.match(VS_QUAD, /gl_Position/);
  assert.match(FS_BLIT, /u_scale/);
  assert.match(FS_BLUR, /0\.227027/);
  assert.match(FS_GLASS, /rrSDF/);
  assert.match(FS_GLASS, /bevelHeight/);
  assert.match(FS_GLASS, /u_chroma/);
  assert.match(FS_GLASS, /u_fresnel/);
  assert.match(FS_GLASS, /u_spec/);
  assert.match(FS_GLASS_RIM, /rrSDF/);
});
