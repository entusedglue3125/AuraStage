'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  BridgeServer,
  buildDiagnosticsPayload,
  getAudioBackendForPlatform,
  getDiagnosticsPlatform,
} = require('./bridge');
const { NotchServices } = require('./notch-services');
const {
  detectInstallMode,
  parseReleasePayload,
} = require('./updater');

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'GET',
      },
      res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test('bridge.token is created and chmodded to 0600 on POSIX', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-token-perm-'));
  try {
    const tokenPath = path.join(tmp, 'bridge.token');
    fs.writeFileSync(tokenPath, 'stale-token', 'utf8');
    if (process.platform !== 'win32') {
      fs.chmodSync(tokenPath, 0o644);
    }

    const server = new BridgeServer({
      port: 0,
      allowFallback: false,
      distDir: tmp,
      configDir: tmp,
      enableClipboardPoller: false,
    });
    assert.ok(fs.existsSync(tokenPath));
    assert.equal(fs.readFileSync(tokenPath, 'utf8'), server.bridgeToken);
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(tokenPath).mode & 0o777, 0o600);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('diagnostics payload includes accurate platform and audioBackend across OSes', () => {
  assert.equal(getDiagnosticsPlatform('darwin'), 'darwin');
  assert.equal(getDiagnosticsPlatform('win32'), 'win32');
  assert.equal(getDiagnosticsPlatform('linux'), 'linux');

  assert.equal(getAudioBackendForPlatform('darwin'), 'screencapturekit');
  assert.equal(getAudioBackendForPlatform('win32'), 'wasapi');
  assert.equal(getAudioBackendForPlatform('linux'), 'pipewire');

  const macDiag = buildDiagnosticsPayload(
    { track: { title: 'Song', artist: 'Artist', source: 'Apple Music' }, player_connected: true },
    { raw_lrc: '[00:01.00]Hi', lyrics_source: 'lrclib' },
    { active_capture: true },
    null,
    'darwin',
  );
  assert.equal(macDiag.platform, 'darwin');
  assert.equal(macDiag.audioBackend, 'screencapturekit');
  assert.equal(macDiag.audioCaptureActive, true);

  const winDiag = buildDiagnosticsPayload(null, null, null, null, 'win32');
  assert.equal(winDiag.platform, 'win32');
  assert.equal(winDiag.audioBackend, 'wasapi');
});

test('static server prevents prefix-sibling directory escape outside distDir', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-dist-contain-'));
  const distDir = path.join(tmp, 'dist');
  const siblingDir = path.join(tmp, 'dist-secret');
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(siblingDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>INDEX</body></html>', 'utf8');
  fs.writeFileSync(path.join(siblingDir, 'leak.txt'), 'TOP_SECRET', 'utf8');

  const server = new BridgeServer({
    port: 0,
    allowFallback: false,
    distDir,
    configDir: path.join(tmp, 'cfg'),
    enableClipboardPoller: false,
  });
  await server.start();
  try {
    const res = await httpGet(`http://127.0.0.1:${server.port}/../dist-secret/leak.txt`);
    assert.equal(res.status, 200);
    assert.ok(res.body.includes('INDEX'));
    assert.ok(!res.body.includes('TOP_SECRET'));
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('NotchServices clipboard sampler avoids readImage when no image format exists', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-clip-'));
  try {
    let readTextCalls = 0;
    let readImageCalls = 0;
    const fakeClipboard = {
      availableFormats: () => ['text/plain'],
      readText: () => {
        readTextCalls += 1;
        return 'hello clipboard';
      },
      readImage: () => {
        readImageCalls += 1;
        throw new Error('readImage should not be called when availableFormats has no image/*');
      },
    };
    const svc = new NotchServices(tmp, {
      electron: { clipboard: fakeClipboard },
      enableClipboardPoller: false,
    });
    svc._sampleClipboardOnce();
    assert.equal(readTextCalls, 1);
    assert.equal(readImageCalls, 0);
    const items = svc.getClipboardItems();
    assert.equal(items.length, 1);
    assert.equal(items[0].content, 'hello clipboard');

    // Empty formats: neither readText nor readImage should be invoked
    fakeClipboard.availableFormats = () => [];
    svc._sampleClipboardOnce();
    assert.equal(readTextCalls, 1);
    assert.equal(readImageCalls, 0);
    svc.destroy();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('updater detects macos_dmg on darwin with canSelfInstall=false and parses macos_dmg asset', async () => {
  const mode = detectInstallMode({
    platform: 'darwin',
    execPath: '/Applications/Verse.app/Contents/MacOS/Verse',
    env: {},
    existsSyncFn: () => false,
  });
  assert.deepEqual(mode, { installMode: 'macos_dmg', canSelfInstall: false });

  const parsedJson = await parseReleasePayload(
    {
      version: '1.6.0',
      releaseUrl: 'https://github.com/entusedglue3125/AuraStage/releases/tag/v1.6.0',
      assets: {
        windows_setup: {
          name: 'AuraStage-Setup-x64.exe',
          url: 'https://github.com/entusedglue3125/AuraStage/releases/download/v1.6.0/AuraStage-Setup-x64.exe',
          size: 88000000,
        },
        macos_dmg: {
          name: 'Verse-1.6.0-mac-arm64.dmg',
          url: 'https://github.com/entusedglue3125/AuraStage/releases/download/v1.6.0/Verse-1.6.0-mac-arm64.dmg',
          size: 112000000,
          sha256: 'a'.repeat(64),
        },
      },
    },
    'macos_dmg',
  );
  assert.equal(parsedJson.assetName, 'Verse-1.6.0-mac-arm64.dmg');
  assert.equal(parsedJson.sha256, 'a'.repeat(64));

  const parsedGh = await parseReleasePayload(
    {
      tag_name: 'v1.6.0',
      html_url: 'https://github.com/entusedglue3125/AuraStage/releases/tag/v1.6.0',
      assets: [
        {
          name: 'AuraStage-Setup-x64.exe',
          browser_download_url: 'https://github.com/entusedglue3125/AuraStage/releases/download/v1.6.0/AuraStage-Setup-x64.exe',
          size: 88000000,
        },
        {
          name: 'Verse-1.6.0-mac-arm64.dmg',
          browser_download_url: 'https://github.com/entusedglue3125/AuraStage/releases/download/v1.6.0/Verse-1.6.0-mac-arm64.dmg',
          size: 112000000,
        },
      ],
    },
    'macos_dmg',
  );
  assert.equal(parsedGh.assetName, 'Verse-1.6.0-mac-arm64.dmg');
});

test('BridgeServer default widget positions respect display workArea and macOS notch', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-workarea-'));
  try {
    const server = new BridgeServer({
      port: 0,
      allowFallback: false,
      distDir: tmp,
      configDir: tmp,
      enableClipboardPoller: false,
    });
    server.setDisplays([
      {
        name: 'DISPLAY1',
        x: 0,
        y: 0,
        width: 1512,
        height: 982,
        work_x: 0,
        work_y: 38,
        work_w: 1512,
        work_h: 874,
        has_notch: true,
        primary: true,
      },
    ]);
    // minimal_pill & vinyl_corner sit above the macOS Dock (work_y + work_h = 912, not 982)
    const pillPos = server._defaultWidgetPos('minimal_pill');
    assert.ok(pillPos.y < 912 - 24, `Expected pill above Dock workArea, got y=${pillPos.y}`);

    const vinylPos = server._defaultWidgetPos('vinyl_corner');
    assert.ok(vinylPos.y < 912 - 24, `Expected vinyl corner above Dock workArea, got y=${vinylPos.y}`);

    // floating top_island clears the notch menu bar
    server.saveMotionSettings({ islandShape: 'floating' });
    const floatingPos = server._defaultWidgetPos('top_island');
    assert.equal(floatingPos.y, 44);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('macOS packaging assets: verse.icns header, electron-builder.yml, entitlements plist', () => {
  const icnsPath = path.resolve(__dirname, '..', '..', 'assets', 'icons', 'verse.icns');
  assert.ok(fs.existsSync(icnsPath), 'assets/icons/verse.icns must exist');
  const buf = fs.readFileSync(icnsPath);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'icns');
  assert.equal(buf.readUInt32BE(4), buf.length);

  const yml = fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8');
  assert.match(yml, /icon:\s*\.\.\/\.\.\/assets\/icons\/verse\.icns/);
  assert.match(yml, /LSMinimumSystemVersion:\s*"13\.0"/);

  const plist = fs.readFileSync(path.resolve(__dirname, '..', '..', 'build', 'entitlements.mac.plist'), 'utf8');
  assert.match(plist, /com\.apple\.security\.automation\.apple-events/);
  assert.match(plist, /com\.apple\.security\.cs\.allow-jit/);
});
