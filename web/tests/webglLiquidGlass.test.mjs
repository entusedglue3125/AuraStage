import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLUR_PASSES,
  FS_BLIT,
  FS_BLUR,
  FS_GLASS,
  FS_GLASS_RIM,
  FS_LIQUID_GLASS,
  FS_LIQUID_GLASS_RIM,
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

test('computeCropUvTransform maps moving window rect inside screen-space backdrop accurately', () => {
  // 500x590 settings card at client (20,25) inside window at (400,150) on a 1920x1080 monitor
  const tr = computeCropUvTransform(
    { left: 420, top: 175, width: 500, height: 590 },
    { width: 1920, height: 1080 },
  );
  assert.ok(Math.abs(tr.scaleX - 500 / 1920) < 1e-6);
  assert.ok(Math.abs(tr.scaleY - 590 / 1080) < 1e-6);
  assert.ok(Math.abs(tr.offsetX - 420 / 1920) < 1e-6);
  assert.ok(Math.abs(tr.offsetY - (1 - (175 + 590) / 1080)) < 1e-6);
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

test('gnome-liquid-glass notch shaders define superellipse profile, Snell refraction, top-flat SDF, RGSS, SCB, and screen blend', () => {
  // Superellipse volume profile & top-flat notch bevel SDF
  assert.match(FS_LIQUID_GLASS, /profileHeight/);
  assert.match(FS_LIQUID_GLASS, /u_profileN/);
  assert.match(FS_LIQUID_GLASS, /sdBevelShape/);
  assert.match(FS_LIQUID_GLASS, /u_topFlat/);
  // Snell's law refraction & stabilized UV edge protection
  assert.match(FS_LIQUID_GLASS, /refract\(viewDir,\s*normal,\s*eta\)/);
  assert.match(FS_LIQUID_GLASS, /u_ior/);
  assert.match(FS_LIQUID_GLASS, /stabilizedUV/);
  // RGSS 4-tap anti-aliasing & SCB color grading
  assert.match(FS_LIQUID_GLASS, /0\.375/);
  assert.match(FS_LIQUID_GLASS, /applySCB/);
  // Inner AO depth & screen-blend hue-preserving clamp
  assert.match(FS_LIQUID_GLASS, /u_aoIntensity/);
  assert.match(FS_LIQUID_GLASS, /baseColor \+ addedLight - \(baseColor \* addedLight\)/);
  assert.match(FS_LIQUID_GLASS, /maxChannel/);
  // Rim-only fallback shader supports top-flat notch geometry & superellipse normals
  assert.match(FS_LIQUID_GLASS_RIM, /sdBevelShape/);
  assert.match(FS_LIQUID_GLASS_RIM, /profileHeight/);
  assert.match(FS_LIQUID_GLASS_RIM, /u_topFlat/);
  assert.match(FS_LIQUID_GLASS_RIM, /u_shoulder/);
  assert.match(FS_LIQUID_GLASS_RIM, /u_rimIntensity/);
  // Unified concave shoulder fillet SDF fused seamlessly with notch walls
  assert.match(FS_LIQUID_GLASS, /u_shoulder/);
  assert.match(FS_LIQUID_GLASS, /u_scrimTop/);
  assert.match(FS_LIQUID_GLASS, /dTip/);
  // Electron smoked crystal body fill inside rim shader (premultiplied alpha)
  assert.match(FS_LIQUID_GLASS_RIM, /u_scrimTop/);
  assert.match(FS_LIQUID_GLASS_RIM, /u_scrimBottom/);
  assert.match(FS_LIQUID_GLASS_RIM, /u_bodyFillAlpha/);
  assert.match(FS_LIQUID_GLASS_RIM, /premultipliedColor/);
  assert.match(FS_LIQUID_GLASS_RIM, /vec4\(premultipliedColor,\s*finalAlpha\)/);
});
