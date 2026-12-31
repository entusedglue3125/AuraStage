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
const {
  buildAdhocCodesignArgs,
  ensureAdhocSignedMacBundle,
  isAlreadyDeveloperSigned,
} = require('./after-pack');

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

test('BridgeServer saves motion_settings.json with 0600 perms and maps syncOffsetMs -> sync_offset_ms', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-settings-qa-'));
  try {
    const settingsPath = path.join(tmp, 'motion_settings.json');
    fs.writeFileSync(settingsPath, '{}', 'utf8');
    if (process.platform !== 'win32') {
      fs.chmodSync(settingsPath, 0o644);
    }

    const savedToIpc = [];
    const fakeIpc = {
      saveSettings: async payload => {
        savedToIpc.push(payload);
        return true;
      },
    };
    const server = new BridgeServer({
      port: 0,
      allowFallback: false,
      distDir: tmp,
      configDir: tmp,
      ipc: fakeIpc,
      enableClipboardPoller: false,
    });

    // Startup tightens pre-existing motion_settings.json to 0600
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(settingsPath).mode & 0o777, 0o600);
    }

    server.saveMotionSettings({
      syncOffsetMs: 125,
      syncOffsetTrackKey: 'artist::title',
    });

    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(settingsPath).mode & 0o777, 0o600);
    }
    assert.equal(savedToIpc.length, 1);
    assert.equal(savedToIpc[0].sync_offset_ms, 125);
    assert.equal(savedToIpc[0].sync_offset_track_key, 'artist::title');
    assert.equal(savedToIpc[0].syncOffsetMs, 125);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('NotchServices getEnhancedWeather rejects NaN and out-of-bounds coordinates locally without fetch', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-weather-bounds-'));
  const origFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch must not be called for invalid coordinates');
  };
  try {
    const svc = new NotchServices(tmp, { enableClipboardPoller: false });
    for (const [lat, lon] of [
      [Number.NaN, 0],
      [0, Number.NaN],
      [Number.POSITIVE_INFINITY, 10],
      [999, 0],
      [-999, 0],
      [10, 999],
      [10, -999],
      ['not-a-number', 10],
    ]) {
      const res = await svc.getEnhancedWeather(lat, lon, 'Bad', 'c');
      assert.ok(res && typeof res.error === 'string' && res.error.includes('Invalid coordinates'), `Expected error for (${lat}, ${lon})`);
    }
    assert.equal(fetchCalls, 0);
    svc.destroy();
  } finally {
    global.fetch = origFetch;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('after-pack.js ad-hoc codesign binds com.verse.aurastage + entitlements and skips developer-signed bundles', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-afterpack-'));
  const appPath = path.join(tmp, 'Verse.app');
  fs.mkdirSync(appPath, { recursive: true });
  const entPath = path.resolve(__dirname, '..', '..', 'build', 'entitlements.mac.plist');
  try {
    const args = buildAdhocCodesignArgs({ appPath, bundleId: 'com.verse.aurastage', entitlementsPath: entPath });
    assert.deepEqual(args, [
      '--force',
      '--deep',
      '--sign',
      '-',
      '--identifier',
      'com.verse.aurastage',
      '--entitlements',
      entPath,
      appPath,
    ]);

    // Non-darwin host skips cleanly
    const nonMac = ensureAdhocSignedMacBundle({ appPath, entitlementsPath: entPath, platform: 'linux' });
    assert.deepEqual(nonMac, { signed: false, reason: 'non-darwin-host' });

    // Already Developer-ID signed bundle is left untouched
    assert.equal(
      isAlreadyDeveloperSigned(appPath, () => ({
        status: 0,
        stdout: '',
        stderr: 'Executable=...\nAuthority=Developer ID Application: Verse (TEAM123)\n',
      })),
      true,
    );
    const devCalls = [];
    const devRes = ensureAdhocSignedMacBundle({
      appPath,
      entitlementsPath: entPath,
      platform: 'darwin',
      spawnSyncFn: (cmd, cmdArgs) => {
        devCalls.push([cmd, cmdArgs]);
        return { status: 0, stdout: '', stderr: 'Authority=Developer ID Application: Verse\n' };
      },
    });
    assert.equal(devRes.signed, false);
    assert.equal(devRes.reason, 'already-developer-signed');
    assert.equal(devCalls.length, 1);

    // Unsigned / adhoc Electron bundle gets signed with bundle ID + entitlements
    const signCalls = [];
    const signedRes = ensureAdhocSignedMacBundle({
      appPath,
      entitlementsPath: entPath,
      platform: 'darwin',
      spawnSyncFn: (cmd, cmdArgs) => {
        signCalls.push([cmd, cmdArgs]);
        if (cmdArgs[0] === '-dv') {
          return { status: 0, stdout: '', stderr: 'Identifier=Electron\nSignature=adhoc\n' };
        }
        return { status: 0, stdout: '', stderr: '' };
      },
    });
    assert.equal(signedRes.signed, true);
    assert.equal(signCalls.length, 2);
    assert.deepEqual(signCalls[1], ['codesign', args]);

    // Missing codesign binary fails gracefully
    const noBin = ensureAdhocSignedMacBundle({
      appPath,
      entitlementsPath: entPath,
      platform: 'darwin',
      logger: { warn: () => {} },
      spawnSyncFn: () => ({ error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) }),
    });
    assert.equal(noBin.signed, false);
    assert.equal(noBin.reason, 'codesign-unavailable');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('main.js macOS helpers: lyrics floating level, Studio focus suppression, deferred Standby hide, menu labels & no global throttle switches', () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

  // Bug #3: global throttling disable switches removed; previewWin uses backgroundThrottling: true
  assert.doesNotMatch(mainSrc, /appendSwitch\(['"]disable-renderer-backgrounding['"]\)/);
  assert.doesNotMatch(mainSrc, /appendSwitch\(['"]disable-background-timer-throttling['"]\)/);
  assert.match(mainSrc, /backgroundThrottling:\s*true/);

  // Bug #7: Verse app name & explicit macOS menu labels
  assert.equal(pkg.productName, 'Verse');
  assert.match(mainSrc, /app\.setName\(['"]Verse['"]\)/);
  assert.match(mainSrc, /role:\s*'about',\s*label:\s*`About \$\{appName\}`/);
  assert.match(mainSrc, /role:\s*'hide',\s*label:\s*`Hide \$\{appName\}`/);
  assert.match(mainSrc, /label:\s*`Quit \$\{appName\}`/);

  // Extract pure helper functions from main.js to verify behavior directly
  const extractFn = name => {
    const start = mainSrc.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `Missing function ${name} in main.js`);
    const sigClose = mainSrc.indexOf(')', start);
    assert.ok(sigClose >= 0, `Missing parameter list close for ${name}`);
    const bodyStart = mainSrc.indexOf('{', sigClose);
    assert.ok(bodyStart >= 0, `Missing function body for ${name}`);
    let depth = 0;
    for (let i = bodyStart; i < mainSrc.length; i += 1) {
      if (mainSrc[i] === '{') depth += 1;
      else if (mainSrc[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          return mainSrc.slice(start, i + 1);
        }
      }
    }
    throw new Error(`Unterminated function ${name}`);
  };

  const fnCode = `
    const standbyPendingHide = new WeakSet();
    ${extractFn('getOverlayTopLevel')}
    ${extractFn('shouldSuppressLyricsForStudio')}
    ${extractFn('hideStandbyWindow')}
    return { getOverlayTopLevel, shouldSuppressLyricsForStudio, hideStandbyWindow };
  `;
  const { getOverlayTopLevel, shouldSuppressLyricsForStudio, hideStandbyWindow } = new Function(fnCode)();

  // Bug #1: lyrics uses 'floating' on darwin; edge/island remain 'screen-saver'; non-mac unchanged
  assert.equal(getOverlayTopLevel('lyrics', 'darwin'), 'floating');
  assert.equal(getOverlayTopLevel('edge', 'darwin'), 'screen-saver');
  assert.equal(getOverlayTopLevel('lyrics', 'win32'), 'screen-saver');

  // Bug #1: desktop lyrics suppressed when Studio is visible & focused, unless editing layout
  assert.equal(shouldSuppressLyricsForStudio({ isPreviewVisible: true, isPreviewFocused: true, editMode: false }), true);
  assert.equal(shouldSuppressLyricsForStudio({ isPreviewVisible: true, isPreviewFocused: false, editMode: false }), false);
  assert.equal(shouldSuppressLyricsForStudio({ isPreviewVisible: false, isPreviewFocused: true, editMode: false }), false);
  assert.equal(shouldSuppressLyricsForStudio({ isPreviewVisible: true, isPreviewFocused: true, editMode: true }), false);

  // Bug #2: darwin fullscreen Standby exit defers hide() until leave-full-screen
  const events = {};
  let fullScreen = true;
  let visible = true;
  let setFsCalls = 0;
  let hideCalls = 0;
  const fakeWin = {
    isDestroyed: () => false,
    isFullScreen: () => fullScreen,
    isVisible: () => visible,
    setFullScreen: v => {
      setFsCalls += 1;
      fullScreen = v;
    },
    hide: () => {
      hideCalls += 1;
      visible = false;
    },
    once: (ev, cb) => {
      events[ev] = cb;
    },
  };

  let standbyWanted = false;
  hideStandbyWindow(fakeWin, () => standbyWanted, 'darwin');
  assert.equal(setFsCalls, 1);
  assert.equal(fullScreen, false);
  assert.equal(hideCalls, 0, 'Must NOT call hide() synchronously while leaving macOS fullscreen');
  assert.equal(typeof events['leave-full-screen'], 'function');

  // If Standby was re-enabled before animation finished, leave-full-screen must NOT hide it
  standbyWanted = true;
  events['leave-full-screen']();
  assert.equal(hideCalls, 0);

  // Now test normal exit where Standby stays disabled
  fullScreen = true;
  standbyWanted = false;
  hideStandbyWindow(fakeWin, () => standbyWanted, 'darwin');
  assert.equal(hideCalls, 0);
  events['leave-full-screen']();
  assert.equal(hideCalls, 1);
  assert.equal(visible, false);
});
