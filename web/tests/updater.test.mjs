import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { BridgeServer, normalizeMotionSettings } = require('../../windows/electron/bridge.js');
const {
  UpdateManager,
  compareVersions,
  detectInstallMode,
  isSafeUpdateUrl,
  parseReleasePayload,
  parseSha256Sums,
} = require('../../windows/electron/updater.js');

test('Updater semver comparison and URL validation work cleanly', () => {
  assert.equal(compareVersions('1.1.1', '1.1.1'), 0);
  assert.equal(compareVersions('v1.1.1', '1.2.0'), -1);
  assert.equal(compareVersions('1.2.0', '1.10.0'), -1);
  assert.equal(compareVersions('1.2.0', '1.2.0-rc.1'), 1);

  assert.equal(isSafeUpdateUrl('https://github.com/entusedglue3125/AuraStage/releases/latest'), true);
  assert.equal(isSafeUpdateUrl('http://127.0.0.1:9000/latest.json'), true);
  assert.equal(isSafeUpdateUrl('http://example.com/latest.json'), false);
  assert.equal(isSafeUpdateUrl('file:///C:/Windows/System32'), false);
});

test('parseReleasePayload selects Windows Setup or Portable asset and matches SHA256SUMS', async () => {
  const fakeSha = 'b'.repeat(64);
  const ghPayload = {
    tag_name: 'v1.4.0',
    body: 'Windows updater',
    html_url: 'https://github.com/entusedglue3125/AuraStage/releases/tag/v1.4.0',
    assets: [
      {
        name: 'AuraStage-Setup-x64.exe',
        browser_download_url: 'https://github.com/example/AuraStage-Setup-x64.exe',
        size: 50000000,
      },
      {
        name: 'AuraStage-Portable-x64.zip',
        browser_download_url: 'https://github.com/example/AuraStage-Portable-x64.zip',
        size: 48000000,
      },
      {
        name: 'SHA256SUMS.txt',
        browser_download_url: 'https://github.com/example/SHA256SUMS.txt',
        size: 256,
      },
    ],
  };
  const sums = parseSha256Sums(`${fakeSha}  AuraStage-Setup-x64.exe\n`);
  assert.equal(sums['AuraStage-Setup-x64.exe'], fakeSha);

  const setupParsed = await parseReleasePayload(ghPayload, 'windows_setup', async () => `${fakeSha}  AuraStage-Setup-x64.exe\n`);
  assert.equal(setupParsed.version, '1.4.0');
  assert.equal(setupParsed.assetName, 'AuraStage-Setup-x64.exe');
  assert.equal(setupParsed.sha256, fakeSha);

  const portableParsed = await parseReleasePayload(ghPayload, 'windows_portable');
  assert.equal(portableParsed.assetName, 'AuraStage-Portable-x64.zip');
});

test('detectInstallMode keeps portable mode when registry InstallLocation points elsewhere', () => {
  const regOut = '\r\n    InstallLocation    REG_SZ    C:\\Program Files\\Verse\\\r\n';
  const portable = detectInstallMode({
    env: {},
    platform: 'win32',
    execPath: 'D:\\Portable\\Verse\\AuraStage.exe',
    existsSyncFn: () => false,
    execFileSyncFn: () => regOut,
  });
  assert.deepEqual(portable, { installMode: 'windows_portable', canSelfInstall: true });

  const setup = detectInstallMode({
    env: {},
    platform: 'win32',
    execPath: 'C:\\Program Files\\Verse\\AuraStage.exe',
    existsSyncFn: () => false,
    execFileSyncFn: () => regOut,
  });
  assert.deepEqual(setup, { installMode: 'windows_setup', canSelfInstall: true });
});

test('Electron UpdateManager checks, downloads, verifies SHA-256, and exposes BridgeServer endpoints', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurastage-updater-test-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<html><head></head><body>OK</body></html>', 'utf8');

  const fakeInstaller = Buffer.from('MZ-FAKE-INSTALLER-PAYLOAD-1234567890');
  const installerSha = crypto.createHash('sha256').update(fakeInstaller).digest('hex');

  let manifestPayload = null;
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/latest.json') {
      const body = JSON.stringify(manifestPayload);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)) });
      res.end(body);
      return;
    }
    if (req.url === '/AuraStage-Setup-x64.exe') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(fakeInstaller.length) });
      res.end(fakeInstaller);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
  const mockPort = mockServer.address().port;
  manifestPayload = {
    version: '1.2.0',
    notes: 'Added in-app auto-updater',
    releaseUrl: `http://127.0.0.1:${mockPort}/release`,
    assets: {
      windows_setup: {
        name: 'AuraStage-Setup-x64.exe',
        url: `http://127.0.0.1:${mockPort}/AuraStage-Setup-x64.exe`,
        sha256: installerSha,
        size: fakeInstaller.length,
      },
    },
  };

  const prevMode = process.env.AURASTAGE_INSTALL_MODE;
  process.env.AURASTAGE_INSTALL_MODE = 'windows_setup';

  const mgr = new UpdateManager({
    appVersion: '1.1.1',
    cacheDir: path.join(tmpDir, 'cache'),
    feedUrl: `http://127.0.0.1:${mockPort}/latest.json`,
  });

  const bridge = new BridgeServer({
    port: 0,
    distDir,
    configDir: tmpDir,
    updateManager: mgr,
  });

  try {
    assert.equal(normalizeMotionSettings({}).autoCheckUpdates, true);
    assert.equal(normalizeMotionSettings({ autoCheckUpdates: false }).autoCheckUpdates, false);

    await bridge.start();
    const bPort = bridge.server.address().port;

    const unauthCheck = await fetch(`http://127.0.0.1:${bPort}/api/update/check`, {
      method: 'POST',
      headers: { Origin: `http://127.0.0.1:${bPort}` },
    });
    assert.equal(unauthCheck.status, 401);

    const checkState = await mgr.checkForUpdates({ background: false });
    assert.equal(checkState.status, 'available');
    assert.equal(checkState.latestVersion, '1.2.0');

    const statusRes = await fetch(`http://127.0.0.1:${bPort}/api/update/status`);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.update.latestVersion, '1.2.0');

    const dlState = await mgr.downloadUpdate({ background: false });
    assert.equal(dlState.status, 'ready');
    assert.equal(dlState.progressPct, 100);
    assert.equal(fs.existsSync(dlState.downloadedPath), true);

    const instState = await mgr.installUpdate({ dryRun: true });
    assert.equal(instState.status, 'installing');

    // Verify SHA-256 mismatch rejection
    manifestPayload.assets.windows_setup.sha256 = '0'.repeat(64);
    const badMgr = new UpdateManager({
      appVersion: '1.1.1',
      cacheDir: path.join(tmpDir, 'cache-bad'),
      feedUrl: `http://127.0.0.1:${mockPort}/latest.json`,
    });
    await badMgr.checkForUpdates({ background: false });
    const badRes = await badMgr.downloadUpdate({ background: false });
    assert.equal(badRes.status, 'error');
    assert.ok(badRes.error.includes('SHA-256'));
  } finally {
    if (prevMode === undefined) {
      delete process.env.AURASTAGE_INSTALL_MODE;
    } else {
      process.env.AURASTAGE_INSTALL_MODE = prevMode;
    }
    await bridge.stop();
    await new Promise(resolve => mockServer.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
