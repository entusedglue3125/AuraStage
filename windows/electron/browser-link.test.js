'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  BrowserLinkManager,
  detectInstalledBrowsers,
  isAllowedExtensionOrigin,
} = require('./browser-link');
const {
  BridgeServer,
  DEFAULT_MOTION_SETTINGS,
  normalizeMotionSettings,
} = require('./bridge');

function makeFixtureExtension(root) {
  const extDir = path.join(root, 'fixture-ext');
  fs.mkdirSync(path.join(extDir, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(extDir, '__pycache__'), { recursive: true });
  const manifest = {
    manifest_version: 3,
    name: 'Verse — YouTube Lyrics & Captions',
    version: '1.0.0',
    background: { service_worker: 'background.js' },
    content_scripts: [
      {
        matches: ['https://www.youtube.com/*'],
        js: ['youtube-bridge.js'],
        run_at: 'document_start',
        world: 'MAIN',
      },
      {
        matches: ['<all_urls>'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };
  fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(extDir, 'background.js'), '// bg\n', 'utf8');
  fs.writeFileSync(path.join(extDir, 'content.js'), '// content\n', 'utf8');
  fs.writeFileSync(path.join(extDir, 'caption-parser.test.mjs'), '// skip test\n', 'utf8');
  fs.writeFileSync(path.join(extDir, '.hidden'), 'skip', 'utf8');
  fs.writeFileSync(path.join(extDir, '__pycache__', 'mod.pyc'), Buffer.from([0, 1]));
  fs.writeFileSync(path.join(extDir, 'icons', '48.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));
  return extDir;
}

function httpReq(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: opts.method || 'GET',
        headers: opts.headers || {},
      },
      res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

test('token generation, 0600 perms, constant-time verify, and regenerate', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-blink-'));
  try {
    const mgr = new BrowserLinkManager({ configDir: tmp });
    const tok = mgr.getToken();
    assert.match(tok, /^[0-9a-f]{48}$/);

    const stateFile = path.join(tmp, 'browser_link.json');
    assert.ok(fs.existsSync(stateFile));
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(stateFile).mode & 0o777, 0o600);
    }

    assert.equal(mgr.verifyToken(tok), true);
    assert.equal(mgr.verifyToken(` ${tok} `), true);
    assert.equal(mgr.verifyToken('wrong'), false);
    assert.equal(mgr.verifyToken(''), false);
    assert.equal(mgr.verifyToken(null), false);

    mgr.recordHeartbeat({ browserName: 'Edge', extensionVersion: '1.0.0' });
    const st1 = mgr.getStatus('http://127.0.0.1:8765');
    assert.equal(st1.linked, true);
    assert.equal(st1.connected, true);
    assert.equal(st1.browserName, 'Edge');

    const newTok = mgr.regenerateToken();
    assert.notEqual(newTok, tok);
    assert.match(newTok, /^[0-9a-f]{48}$/);
    assert.equal(mgr.verifyToken(tok), false);
    assert.equal(mgr.verifyToken(newTok), true);
    const st2 = mgr.getStatus('http://127.0.0.1:8765');
    assert.equal(st2.linked, false);
    assert.equal(st2.connected, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('isAllowedExtensionOrigin accepts only empty, loopback http, and extension origins', () => {
  for (const ok of [
    '',
    null,
    undefined,
    'http://127.0.0.1',
    'http://127.0.0.1:8765',
    'http://localhost',
    'http://localhost:3000',
    'chrome-extension://abcdefghijklmnop',
    'moz-extension://123e4567-e89b-12d3-a456-426614174000',
    'safari-web-extension://com.example.verse',
  ]) {
    assert.equal(isAllowedExtensionOrigin(ok), true, `Expected allowed: ${String(ok)}`);
  }
  for (const bad of [
    'https://evil.example',
    'http://evil.example',
    'https://www.youtube.com',
    'http://127.0.0.1.evil.example',
    'https://127.0.0.1:8765',
    'http://localhost:99999',
    'chrome-extension://',
    'chrome-extension://abc/evil',
  ]) {
    assert.equal(isAllowedExtensionOrigin(bad), false, `Expected rejected: ${String(bad)}`);
  }
});

test('pure-JS ZIP export validity, Chromium/Firefox manifest transform, and stale cleanup', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-blink-zip-'));
  try {
    const extDir = makeFixtureExtension(tmp);
    const cfgDir = path.join(tmp, 'cfg');
    const destDir = path.join(tmp, 'downloads');
    const staleDir = path.join(destDir, 'Verse-Browser-Extension');
    fs.mkdirSync(staleDir, { recursive: true });
    fs.writeFileSync(path.join(staleDir, 'stale.txt'), 'old', 'utf8');

    const opened = [];
    const mgr = new BrowserLinkManager({
      configDir: cfgDir,
      extensionDir: extDir,
      openFolder: dir => {
        opened.push(dir);
        return true;
      },
      defaultDownloadsDir: destDir,
    });

    const cr = mgr.exportExtensionBundle('http://127.0.0.1:8765/', 'chromium', destDir);
    assert.equal(cr.ok, true);
    assert.equal(cr.extensionUrlHint, 'chrome://extensions');
    assert.equal(fs.existsSync(path.join(staleDir, 'stale.txt')), false);
    assert.equal(fs.existsSync(path.join(cr.dir, 'caption-parser.test.mjs')), false);
    assert.equal(fs.existsSync(path.join(cr.dir, '.hidden')), false);
    assert.equal(fs.existsSync(path.join(cr.dir, '__pycache__')), false);

    // Verify ZIP headers, CRC32, and contents using Python zipfile module
    const inspectCr = JSON.parse(
      execFileSync(
        'python3',
        [
          '-c',
          'import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({"names":sorted(z.namelist()),"manifest":json.loads(z.read("manifest.json")),"config":json.loads(z.read("config.json"))}))',
          cr.zipPath,
        ],
        { encoding: 'utf8' },
      ),
    );
    assert.ok(inspectCr.names.includes('manifest.json'));
    assert.ok(inspectCr.names.includes('config.json'));
    assert.ok(inspectCr.names.includes('icons/48.png'));
    assert.ok(!inspectCr.names.includes('caption-parser.test.mjs'));
    assert.deepEqual(inspectCr.manifest.background, { service_worker: 'background.js' });
    assert.equal(inspectCr.manifest.browser_specific_settings, undefined);
    assert.equal(inspectCr.config.bridgeUrl, 'http://127.0.0.1:8765');
    assert.equal(inspectCr.config.token, mgr.getToken());
    assert.equal(inspectCr.config.autoLinked, true);
    assert.equal(inspectCr.config.targetBrowser, 'chromium');

    const ff = mgr.exportExtensionBundle('http://127.0.0.1:9002', 'firefox', destDir);
    assert.equal(ff.extensionUrlHint, 'about:debugging#/runtime/this-firefox');
    const inspectFf = JSON.parse(
      execFileSync(
        'python3',
        [
          '-c',
          'import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({"manifest":json.loads(z.read("manifest.json")),"config":json.loads(z.read("config.json"))}))',
          ff.zipPath,
        ],
        { encoding: 'utf8' },
      ),
    );
    assert.deepEqual(inspectFf.manifest.background, { scripts: ['background.js'] });
    assert.deepEqual(inspectFf.manifest.browser_specific_settings.gecko, {
      id: 'verse-sync@aurastage.app',
      strict_min_version: '128.0',
    });
    assert.equal(inspectFf.manifest.content_scripts[0].world, 'MAIN');
    assert.equal(inspectFf.config.targetBrowser, 'firefox');
    assert.equal(inspectFf.config.bridgeUrl, 'http://127.0.0.1:9002');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('detectInstalledBrowsers detects Linux and Windows browsers', () => {
  const linux = detectInstalledBrowsers({
    platform: 'linux',
    which: b => (b === 'google-chrome' || b === 'firefox' ? `/usr/bin/${b}` : null),
  });
  const linuxMap = Object.fromEntries(linux.map(b => [b.id, b.family]));
  assert.equal(linuxMap.chrome, 'chromium');
  assert.equal(linuxMap.firefox, 'firefox');

  const win = detectInstalledBrowsers({
    platform: 'win32',
    which: b => (b === 'msedge.exe' || b === 'brave.exe' ? `C:\\bin\\${b}` : null),
  });
  const winMap = Object.fromEntries(win.map(b => [b.id, b.family]));
  assert.equal(winMap.edge, 'chromium');
  assert.equal(winMap.brave, 'chromium');
});

test('command queue enforces max 8 items and 5s TTL', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-blink-cmd-'));
  const origNow = Date.now;
  let fakeNow = 100000;
  Date.now = () => fakeNow;
  try {
    const mgr = new BrowserLinkManager({ configDir: tmp });
    for (let i = 0; i < 10; i += 1) {
      mgr.enqueueCommand('seek', i);
    }
    const cmds = mgr.popCommands();
    assert.equal(cmds.length, 8);
    assert.deepEqual(cmds.map(c => c.value), [2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual(mgr.popCommands(), []);

    mgr.enqueueCommand('toggle');
    fakeNow += 6000;
    assert.deepEqual(mgr.popCommands(), []);
  } finally {
    Date.now = origNow;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('normalizeMotionSettings handles youtubeSyncMode and youtubeCaptionLang', () => {
  const a = normalizeMotionSettings({ youtubeSyncMode: 'captions_first', youtubeCaptionLang: 'pt-BR' });
  assert.equal(a.youtubeSyncMode, 'captions_first');
  assert.equal(a.youtubeCaptionLang, 'pt-BR');

  const b = normalizeMotionSettings({ youtube_sync_mode: 'lyrics_first', youtube_caption_lang: 'ko' });
  assert.equal(b.youtubeSyncMode, 'lyrics_first');
  assert.equal(b.youtubeCaptionLang, 'ko');

  const c = normalizeMotionSettings({ youtubeSyncMode: 'bogus', youtubeCaptionLang: 'bad lang!' });
  assert.equal(c.youtubeSyncMode, 'auto');
  assert.equal(c.youtubeCaptionLang, 'auto');
});

test('BridgeServer extension routes, CORS, auth, /api/state wordsync, and command forwarding', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-bridge-test-'));
  const extDir = makeFixtureExtension(tmp);
  const cfgDir = path.join(tmp, 'cfg');
  const distDir = path.join(tmp, 'dist');
  const destDir = path.join(tmp, 'downloads');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>ok</body></html>', 'utf8');

  const calls = {
    browserSync: [],
    cleared: 0,
    mprisActions: [],
  };
  const activeState = {
    track: {
      title: 'Video',
      artist: 'Artist',
      album: '',
      duration: 180,
      position: 5,
      playing: true,
      artwork_url: '',
      volume: 1.0,
      source: 'browser:youtube.com',
    },
  };
  const activeLyrics = {
    raw_lrc: '[00:01.00]Hello',
    lyricsfile: null,
    wordsync_lines: [
      {
        text: 'Hello',
        timestamp_ms: 1000,
        words: [{ text: 'Hello', start_ms: 1000, end_ms: 1600 }],
      },
    ],
    lyrics_source: 'youtube_captions',
    caption_label: 'English',
  };

  const fakeIpc = {
    getState: async () => activeState,
    getLyrics: async () => activeLyrics,
    getBeat: async () => ({ active_capture: true }),
    getDiagnostics: async () => null,
    getWeather: async () => null,
    saveSettings: async () => true,
    playerAction: async act => {
      calls.mprisActions.push(act);
      return true;
    },
    setPosition: async () => true,
    seekDelta: async () => true,
    setVolume: async () => true,
    browserSync: async payload => {
      calls.browserSync.push(payload);
      return { status: 'ok' };
    },
    clearBrowserState: async () => {
      calls.cleared += 1;
      return { status: 'ok' };
    },
  };

  const opened = [];
  const server = new BridgeServer({
    port: 0,
    allowFallback: false,
    distDir,
    configDir: cfgDir,
    ipc: fakeIpc,
    extensionDir: extDir,
    defaultDownloadsDir: destDir,
    enableClipboardPoller: false,
    openExtensionFolder: dir => {
      opened.push(dir);
      return true;
    },
  });
  await server.start();
  server.saveMotionSettings({
    ...DEFAULT_MOTION_SETTINGS,
    youtubeSyncMode: 'lyrics_first',
    youtubeCaptionLang: 'en',
  });

  const base = `http://127.0.0.1:${server.port}`;
  const linkToken = server.browserLink.getToken();

  try {
    // OPTIONS CORS checks
    const optOk = await httpReq(`${base}/api/browser/sync`, {
      method: 'OPTIONS',
      headers: { Origin: 'chrome-extension://abc123' },
    });
    assert.equal(optOk.status, 200);
    assert.equal(optOk.headers['access-control-allow-origin'], 'chrome-extension://abc123');
    assert.match(String(optOk.headers['access-control-allow-headers']), /X-Verse-Link-Token/);

    const optEvil = await httpReq(`${base}/api/browser/sync`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(optEvil.status, 403);

    const optOther = await httpReq(`${base}/api/settings`, {
      method: 'OPTIONS',
      headers: { Origin: 'chrome-extension://abc123' },
    });
    assert.equal(optOther.status, 403);

    // Auth rejections
    const badTok = await httpReq(`${base}/api/browser/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'chrome-extension://abc123',
        'X-Verse-Link-Token': 'wrong',
      },
      body: JSON.stringify({}),
    });
    assert.equal(badTok.status, 401);

    const badOrigin = await httpReq(`${base}/api/browser/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
        'X-Verse-Link-Token': linkToken,
      },
      body: JSON.stringify({}),
    });
    assert.equal(badOrigin.status, 403);

    // Queue commands while source is browser:*
    for (const cmd of [
      { action: 'play_pause' },
      { action: 'seek', payload: 33.5 },
      { action: 'seek_delta', payload: -5 },
    ]) {
      const r = await httpReq(`${base}/api/command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Aura-Token': server.bridgeToken,
        },
        body: JSON.stringify(cmd),
      });
      assert.equal(r.status, 200);
    }
    assert.deepEqual(calls.mprisActions, []);

    // Valid sync returns queued commands and settings
    const syncRes = await httpReq(`${base}/api/browser/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'chrome-extension://abc123',
        'X-Verse-Link-Token': linkToken,
      },
      body: JSON.stringify({
        playing: true,
        position: 5,
        duration: 180,
        title: 'Video',
        artist: 'Artist',
        host: 'youtube.com',
        video_id: 'vid1',
        browser_name: 'Chrome',
        captions: {
          video_id: 'vid1',
          label: 'English',
          language: 'en',
          cues: [{ start_ms: 1000, end_ms: 2000, text: 'Hello' }],
        },
      }),
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.headers['access-control-allow-origin'], 'chrome-extension://abc123');
    const syncJson = JSON.parse(syncRes.body.toString('utf8'));
    assert.deepEqual(syncJson.commands, [
      { verb: 'toggle' },
      { verb: 'seek', value: 33.5 },
      { verb: 'skip', value: -5 },
    ]);
    assert.deepEqual(syncJson.settings, {
      youtubeSyncMode: 'lyrics_first',
      youtubeCaptionLang: 'en',
    });
    assert.equal(calls.browserSync.length, 1);

    // /api/state passes through wordsync_lines, source, lyrics_source, caption_label & busts sig
    const stRes1 = await httpReq(`${base}/api/state`);
    assert.equal(stRes1.status, 200);
    const st1 = JSON.parse(stRes1.body.toString('utf8'));
    assert.equal(st1.track.source, 'browser:youtube.com');
    assert.deepEqual(st1.wordsync_lines, activeLyrics.wordsync_lines);
    assert.equal(st1.lyrics_source, 'youtube_captions');
    assert.equal(st1.caption_label, 'English');

    activeLyrics.lyrics_source = 'lrclib';
    const stRes2 = await httpReq(`${base}/api/state?lyrics_sig=${st1.lyrics_sig}`);
    const st2 = JSON.parse(stRes2.body.toString('utf8'));
    assert.notEqual(st2.lyrics_sig, st1.lyrics_sig);
    assert.equal(st2.lyrics_unchanged, undefined);

    // /api/diagnostics includes browser & caption fields
    const diagRes = await httpReq(`${base}/api/diagnostics`);
    const diag = JSON.parse(diagRes.body.toString('utf8')).diagnostics;
    assert.equal(diag.browserConnected, true);
    assert.equal(diag.browserName, 'Chrome');
    assert.equal(diag.lyricsSource, 'lrclib');
    assert.equal(diag.captionLabel, 'English');

    // Loopback-only GETs reject extension origins
    const statusDenied = await httpReq(`${base}/api/browser/status`, {
      headers: { Origin: 'chrome-extension://abc123' },
    });
    assert.equal(statusDenied.status, 403);

    const zipRes = await httpReq(`${base}/api/browser/extension.zip?browser=firefox`);
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers['content-type'], 'application/zip');
    assert.match(String(zipRes.headers['content-disposition']), /Verse-Browser-Extension\.zip/);
    assert.equal(zipRes.body.readUInt32LE(0), 0x04034b50);

    // Download extension & open folder
    const dlRes = await httpReq(`${base}/api/browser/download-extension`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Aura-Token': server.bridgeToken },
      body: JSON.stringify({ targetBrowser: 'chromium', openFolder: true }),
    });
    assert.equal(dlRes.status, 200);
    assert.equal(opened.length, 1);

    // Heartbeat, gone, disconnect, regenerate-token
    const hbRes = await httpReq(`${base}/api/browser/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'moz-extension://uuid-1',
        'X-Verse-Link-Token': linkToken,
      },
      body: JSON.stringify({ browser_name: 'Firefox' }),
    });
    assert.equal(hbRes.status, 200);

    const goneRes = await httpReq(`${base}/api/browser/gone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Verse-Link-Token': linkToken },
      body: JSON.stringify({}),
    });
    assert.equal(goneRes.status, 200);
    assert.equal(calls.cleared, 1);

    // MPRIS source still triggers MPRIS
    activeState.track.source = 'org.mpris.MediaPlayer2.spotify';
    await httpReq(`${base}/api/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Aura-Token': server.bridgeToken },
      body: JSON.stringify({ action: 'play_pause' }),
    });
    assert.deepEqual(calls.mprisActions, ['play_pause']);

    const discRes = await httpReq(`${base}/api/browser/disconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Aura-Token': server.bridgeToken },
      body: JSON.stringify({}),
    });
    assert.equal(discRes.status, 200);
    assert.equal(JSON.parse(discRes.body.toString('utf8')).connected, false);
    assert.equal(calls.cleared, 2);

    const regenRes = await httpReq(`${base}/api/browser/regenerate-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Aura-Token': server.bridgeToken },
      body: JSON.stringify({}),
    });
    assert.equal(regenRes.status, 200);
    assert.notEqual(JSON.parse(regenRes.body.toString('utf8')).pairToken, linkToken);
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
