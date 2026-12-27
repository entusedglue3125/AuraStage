import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  BridgeServer,
  clampLyricsGeometry,
  computeResizedRect,
  normalizeMotionSettings,
} = require('../../windows/electron/bridge.js');
const {
  AuraStageIpcClient,
  clampVolume,
  discoverWindowsIpcPort,
} = require('../../windows/electron/ipc-client.js');

test('Electron bridge normalizes all 13 styles and clamps bounds cleanly', () => {
  const s = normalizeMotionSettings({
    style: 'branches',
    edgeThickness: 999,
    edgeBrightness: -5,
    textScalePct: 200,
    nowPlayingWidget: 'vinyl_corner',
    pinnedStyles: ['branches', 'ship', 'invalid_style', 'ship'],
    standbyModeEnabled: true,
    standbyDesign: 'turntable',
    standbyShowClock: false,
  });
  assert.equal(s.style, 'branches');
  assert.equal(normalizeMotionSettings({ style: 'glyphs' }).style, 'glyphs');
  assert.equal(s.edgeThickness, 96);
  assert.equal(s.edgeBrightness, 0);
  assert.equal(s.textScalePct, 160);
  assert.equal(s.nowPlayingWidget, 'vinyl_corner');
  assert.deepEqual(s.pinnedStyles, ['branches', 'ship']);
  assert.equal(s.standbyModeEnabled, true);
  assert.equal(s.standbyDesign, 'turntable');
  assert.equal(s.standbyShowClock, false);

  const invalidStandby = normalizeMotionSettings({ standbyDesign: 'invalid_design' });
  assert.equal(invalidStandby.standbyDesign, 'cover');
  assert.equal(invalidStandby.standbyModeEnabled, false);
  assert.equal(invalidStandby.standbyShowClock, true);
  assert.equal(invalidStandby.nowPlayingWidget, 'top_island');

  const tmpPosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-pos-test-'));
  try {
    const posBridge = new BridgeServer({ port: 0, distDir: tmpPosDir, configDir: tmpPosDir });
    posBridge.primaryMon = { x: 100, y: 40, width: 1920, height: 1080 };
    posBridge.cachedSettings = normalizeMotionSettings({ islandShape: 'classic' });
    assert.equal(posBridge._defaultWidgetPos('top_island').y, 40);
    posBridge.cachedSettings = normalizeMotionSettings({ islandShape: 'floating' });
    assert.equal(posBridge._defaultWidgetPos('top_island').y, 54);
  } finally {
    fs.rmSync(tmpPosDir, { recursive: true, force: true });
  }

  const resized = computeResizedRect(100, 100, 600, 300, 'nw', -50, -50, 1920, 1080);
  assert.equal(resized.x, 50);
  assert.equal(resized.y, 50);
  assert.equal(resized.w, 650);
  assert.equal(resized.h, 350);

  const clamped = clampLyricsGeometry(-5000, 5000, 100, 50, 1920, 1080);
  assert.equal(clamped.w, 360);
  assert.equal(clamped.h, 180);
  assert.equal(clampVolume(1.5), 1.0);
  assert.equal(clampVolume(-0.2), 0.0);
});

test('Electron bridge serves index token, enforces POST auth, and roundtrips settings', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-electron-test-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'ipc.port'), '8799\n', 'utf8');
  assert.equal(discoverWindowsIpcPort(8766, tmpDir), 8799);

  const mockIpc = {
    getState: async () => ({ track: { title: 'Test', artist: 'Artist', playing: true, duration: 180, position: 12 } }),
    getLyrics: async () => ({ raw_lrc: '[00:01.00]Hello', lyrics_sync_mode: 'line_sync' }),
    getBeat: async () => ({ amplitude: 0.4, bass: 0.5, active_capture: true }),
    getDiagnostics: async () => ({ player_connected: true, lyrics_sync_mode: 'line_sync', audio_capture_active: true }),
    getWeather: async () => null,
    saveSettings: async () => true,
    playerAction: async () => true,
    setPosition: async () => true,
    seek: async () => true,
    seekDelta: async () => true,
    setVolume: async () => true,
  };

  let lastSettings = null;
  const server = new BridgeServer({
    port: 0,
    distDir,
    configDir: tmpDir,
    ipc: mockIpc,
    handlers: {
      onSettingsChange: s => {
        lastSettings = s;
      },
    },
  });
  await server.start();
  const actualPort = server.server.address().port;
  try {
    const htmlRes = await fetch(`http://127.0.0.1:${actualPort}/index.html?view=lyrics`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes(server.bridgeToken));

    const unauth = await fetch(`http://127.0.0.1:${actualPort}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${actualPort}` },
      body: JSON.stringify({ action: 'save_settings', payload: { style: 'ship' } }),
    });
    assert.equal(unauth.status, 401);

    const auth = await fetch(`http://127.0.0.1:${actualPort}/api/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${actualPort}`,
        'X-Aura-Token': server.bridgeToken,
      },
      body: JSON.stringify({ action: 'save_settings', payload: { style: 'ship' } }),
    });
    assert.equal(auth.status, 200);
    assert.equal(lastSettings?.style, 'ship');

    const stateRes = await fetch(`http://127.0.0.1:${actualPort}/api/state`);
    const stateJson = await stateRes.json();
    assert.equal(stateJson.track.title, 'Test');
    assert.equal(stateJson.settings.style, 'ship');
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Electron bridge samples track state after getLyrics and interpolates captured_at safely', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-sync-test-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');

  let lyricsResolved = false;
  let capturedAtNow = Date.now() / 1000 - 2.0;
  const mockIpc = {
    getLyrics: async () => {
      await new Promise(r => setTimeout(r, 30));
      lyricsResolved = true;
      return { raw_lrc: '[00:01.00]Synced', lyrics_sync_mode: 'line_sync' };
    },
    getState: async () => {
      assert.equal(lyricsResolved, true, 'getState must run after getLyrics completes');
      capturedAtNow = Date.now() / 1000 - 1.5;
      return {
        track: {
          title: 'Sync Song',
          artist: 'Tester',
          playing: true,
          duration: 200,
          position: 10.0,
          captured_at: capturedAtNow,
        },
      };
    },
    getBeat: async () => ({ amplitude: 0, bass: 0, mid: 0, treble: 0, beat_env: 0, active_capture: false }),
    getDiagnostics: async () => ({}),
    getWeather: async () => null,
    saveSettings: async () => true,
    playerAction: async () => true,
    setPosition: async () => true,
    seek: async () => true,
    seekDelta: async () => true,
    setVolume: async () => true,
  };

  const server = new BridgeServer({ port: 0, distDir, configDir: tmpDir, ipc: mockIpc });
  await server.start();
  const actualPort = server.server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${actualPort}/api/state`);
    const json = await res.json();
    assert.equal(json.lrc, '[00:01.00]Synced');
    assert.ok(json.track.position >= 11.4 && json.track.position <= 12.2, `unexpected interpolated position ${json.track.position}`);
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Electron bridge dispatches quit command and closes keep-alive connections without hanging', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-quit-test-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');

  let quitCalled = false;
  const server = new BridgeServer({
    port: 0,
    distDir,
    configDir: tmpDir,
    handlers: {
      onQuit: () => {
        quitCalled = true;
      },
    },
  });
  await server.start();
  const actualPort = server.server.address().port;
  try {
    const quitRes = await fetch(`http://127.0.0.1:${actualPort}/api/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${actualPort}`,
        'X-Aura-Token': server.bridgeToken,
        Connection: 'keep-alive',
      },
      body: JSON.stringify({ action: 'quit' }),
    });
    assert.equal(quitRes.status, 200);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(quitCalled, true);

    const t0 = Date.now();
    await server.stop();
    assert.ok(Date.now() - t0 < 500, 'BridgeServer.stop() should close keep-alive sockets promptly');
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Electron bridge falls back to next free port when preferred port is busy', async () => {
  const http = require('node:http');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-port-fallback-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');

  const blocker = http.createServer((_req, res) => res.end('busy'));
  await new Promise(resolve => blocker.listen(0, '127.0.0.1', resolve));
  const busyPort = blocker.address().port;

  const server = new BridgeServer({
    port: busyPort,
    distDir,
    configDir: tmpDir,
  });
  try {
    await server.start();
    assert.notEqual(server.port, busyPort);
    assert.equal(server.port, server.server.address().port);
    const res = await fetch(`http://127.0.0.1:${server.port}/index.html`);
    assert.equal(res.status, 200);
  } finally {
    await server.stop();
    await new Promise(resolve => blocker.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Electron bridge routes seek to absolute setPosition, preserves seek_delta, and supports lyrics_sig', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-seek-test-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');

  const calls = [];
  const mockIpc = {
    getState: async () => ({
      track: { title: 'Seek Song', artist: 'Tester', playing: true, duration: 200, position: 30 },
    }),
    getLyrics: async () => ({ raw_lrc: '[00:01.00]Hello world', lyrics_sync_mode: 'line_sync' }),
    getBeat: async () => ({ amplitude: 0, bass: 0, mid: 0, treble: 0, beat_env: 0, active_capture: false }),
    getDiagnostics: async () => ({}),
    getWeather: async () => null,
    saveSettings: async () => true,
    playerAction: async () => true,
    setPosition: async pos => {
      calls.push({ method: 'setPosition', pos });
      return true;
    },
    seek: async offsetUs => {
      calls.push({ method: 'seek', offsetUs });
      return true;
    },
    seekDelta: async delta => {
      calls.push({ method: 'seekDelta', delta });
      return true;
    },
    setVolume: async () => true,
  };

  const server = new BridgeServer({ port: 0, distDir, configDir: tmpDir, ipc: mockIpc });
  await server.start();
  const actualPort = server.server.address().port;
  try {
    const seekRes = await fetch(`http://127.0.0.1:${actualPort}/api/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${actualPort}`,
        'X-Aura-Token': server.bridgeToken,
      },
      body: JSON.stringify({ action: 'seek', payload: 42.5 }),
    });
    assert.equal(seekRes.status, 200);

    const deltaRes = await fetch(`http://127.0.0.1:${actualPort}/api/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${actualPort}`,
        'X-Aura-Token': server.bridgeToken,
      },
      body: JSON.stringify({ action: 'seek_delta', payload: -5 }),
    });
    assert.equal(deltaRes.status, 200);

    assert.deepEqual(calls, [
      { method: 'setPosition', pos: 42.5 },
      { method: 'seekDelta', delta: -5 },
    ]);

    const state1 = await (await fetch(`http://127.0.0.1:${actualPort}/api/state`)).json();
    assert.ok(state1.lyrics_sig);
    assert.equal(state1.lrc, '[00:01.00]Hello world');

    const state2 = await (
      await fetch(`http://127.0.0.1:${actualPort}/api/state?lyrics_sig=${state1.lyrics_sig}`)
    ).json();
    assert.equal(state2.lyrics_unchanged, true);
    assert.equal(state2.lrc, '');
    assert.deepEqual(state2.wordsync_lines, []);
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // AuraStageIpcClient.setPosition clamps negative positions and rejects non-finite values
  const ipcCalls = [];
  const client = new AuraStageIpcClient();
  client.sendRequest = async (action, payload) => {
    ipcCalls.push({ action, payload });
    return { status: 'ok' };
  };
  assert.equal(await client.setPosition(Number.NaN), false);
  assert.equal(await client.setPosition(Number.POSITIVE_INFINITY), false);
  assert.equal(await client.setPosition(-12), true);
  assert.equal(await client.setPosition(64.25), true);
  assert.deepEqual(ipcCalls, [
    { action: 'set_position', payload: 0 },
    { action: 'set_position', payload: 64.25 },
  ]);
});
