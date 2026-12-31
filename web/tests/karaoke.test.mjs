import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  applyTotalSyncOffsetMs,
  computeEffectiveLyricsOffsetMs,
} from '../src/services/syncDiagnostics.ts';

const require = createRequire(import.meta.url);
const { BridgeServer, normalizeMotionSettings } = require('../../windows/electron/bridge.js');

test('computeEffectiveLyricsOffsetMs compensates live Karaoke pipeline latency', () => {
  // Off: unchanged base offset
  assert.equal(computeEffectiveLyricsOffsetMs(-150, 50, false, 763), -100);
  // Studio AI (~763ms)
  assert.equal(computeEffectiveLyricsOffsetMs(-150, -50, true, 763), -963);
  // Total offset applies cleanly without going negative
  assert.equal(applyTotalSyncOffsetMs(10000, -963), 9037);
  assert.equal(applyTotalSyncOffsetMs(500, -963), 0);
  // Extreme Karaoke latency clamped safely
  assert.equal(computeEffectiveLyricsOffsetMs(0, 0, true, 9999), -2000);
});

test('Electron bridge normalizes Karaoke preferences and returns graceful unsupported status', async () => {
  const valid = normalizeMotionSettings({
    karaokeEngine: 'ai',
    karaokeProfile: 'gpu',
    karaokeVocalLevel: 150,
    karaokeTargetScope: 'all_media',
  });
  assert.equal(valid.karaokeEngine, 'ai');
  assert.equal(valid.karaokeProfile, 'gpu');
  assert.equal(valid.karaokeVocalLevel, 100);
  assert.equal(valid.karaokeTargetScope, 'all_media');

  const fallback = normalizeMotionSettings({
    karaokeEngine: 'bad',
    karaokeProfile: 'tpu',
    karaokeVocalLevel: -10,
    karaokeTargetScope: 'nope',
  });
  assert.equal(fallback.karaokeEngine, 'ai');
  assert.equal(fallback.karaokeProfile, 'cpu');
  assert.equal(fallback.karaokeVocalLevel, 0);
  assert.equal(fallback.karaokeTargetScope, 'active_player');

  const defaultProfile = normalizeMotionSettings({});
  assert.equal(defaultProfile.karaokeProfile, 'cpu');

  const legacyDsp = normalizeMotionSettings({ karaokeEngine: 'dsp' });
  assert.equal(legacyDsp.karaokeEngine, 'ai');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-karaoke-win-'));
  const server = new BridgeServer({ port: 0, distDir: tmpDir, configDir: tmpDir });
  await server.start();
  const actualPort = server.server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${actualPort}/api/notch/karaoke/status`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'ok');
    assert.equal(json.karaoke.supported, false);
    assert.equal(json.karaoke.enabled, false);
    assert.match(json.karaoke.error, /PipeWire/i);

    const postRes = await fetch(`http://127.0.0.1:${actualPort}/api/notch/karaoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${actualPort}`,
        'X-Aura-Token': server.bridgeToken,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.karaoke.supported, false);
    assert.equal(postJson.karaoke.enabled, false);
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
