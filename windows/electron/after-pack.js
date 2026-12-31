'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DEFAULT_BUNDLE_ID = 'com.verse.aurastage';

function isAlreadyDeveloperSigned(appPath, spawnSyncFn = spawnSync) {
  try {
    const res = spawnSyncFn('codesign', ['-dv', '--verbose=2', appPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!res || res.error) return false;
    const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
    return /Authority=/.test(combined) && !/Signature=adhoc/i.test(combined);
  } catch {
    return false;
  }
}

function buildAdhocCodesignArgs({ appPath, bundleId = DEFAULT_BUNDLE_ID, entitlementsPath = null }) {
  const args = ['--force', '--deep', '--sign', '-', '--identifier', bundleId];
  if (entitlementsPath && fs.existsSync(entitlementsPath)) {
    args.push('--entitlements', entitlementsPath);
  }
  args.push(appPath);
  return args;
}

function ensureAdhocSignedMacBundle({
  appPath,
  bundleId = DEFAULT_BUNDLE_ID,
  entitlementsPath = null,
  platform = process.platform,
  spawnSyncFn = spawnSync,
  logger = console,
}) {
  if (platform !== 'darwin') {
    return { signed: false, reason: 'non-darwin-host' };
  }
  if (!appPath || !fs.existsSync(appPath)) {
    return { signed: false, reason: 'missing-app' };
  }
  if (isAlreadyDeveloperSigned(appPath, spawnSyncFn)) {
    return { signed: false, reason: 'already-developer-signed' };
  }
  const args = buildAdhocCodesignArgs({ appPath, bundleId, entitlementsPath });
  const res = spawnSyncFn('codesign', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (res && res.error) {
    if (res.error.code === 'ENOENT') {
      logger?.warn?.('[afterPack] codesign not found; skipping ad-hoc bundle signing');
      return { signed: false, reason: 'codesign-unavailable' };
    }
    logger?.warn?.(`[afterPack] Warning: ad-hoc codesign failed for ${appPath}: ${res.error.message || res.error}`);
    return { signed: false, reason: 'codesign-failed', error: res.error };
  }
  if (!res || res.status !== 0) {
    const detail = String((res && (res.stderr || res.stdout)) || `exit ${res ? res.status : 'unknown'}`).trim();
    logger?.warn?.(`[afterPack] Warning: ad-hoc codesign failed for ${appPath}: ${detail}`);
    return { signed: false, reason: 'codesign-failed', detail };
  }
  return { signed: true, args };
}

/**
 * Ensures the bundled macOS aurastaged binary has executable permissions,
 * supports optional x64 or custom binary overrides via env var, and binds
 * Info.plist + bundle ID + entitlements via ad-hoc codesign for unsigned builds
 * so macOS TCC attributes Screen Recording / Automation to com.verse.aurastage.
 */
async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const productFilename = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${productFilename}.app`);
  const daemonDest = path.join(appPath, 'Contents', 'Resources', 'bin', 'aurastaged');
  const repoRoot = path.resolve(__dirname, '..', '..');

  let overrideSrc = process.env.AURASTAGE_MAC_DAEMON_BIN || '';
  if (!overrideSrc && context.arch === 1) {
    // electron-builder Arch.x64 === 1; copy x86_64 binary when present.
    const x64Candidate = path.join(repoRoot, 'target', 'x86_64-apple-darwin', 'release', 'aurastaged');
    if (fs.existsSync(x64Candidate)) {
      overrideSrc = x64Candidate;
    }
  }

  if (overrideSrc && fs.existsSync(overrideSrc)) {
    fs.mkdirSync(path.dirname(daemonDest), { recursive: true });
    fs.copyFileSync(overrideSrc, daemonDest);
  }

  if (fs.existsSync(daemonDest)) {
    fs.chmodSync(daemonDest, 0o755);
  } else {
    console.warn(`[afterPack] Warning: aurastaged binary not found at ${daemonDest}`);
  }

  const bundleId =
    (context.packager && context.packager.appInfo && context.packager.appInfo.id) || DEFAULT_BUNDLE_ID;
  const entitlementsPath = path.join(repoRoot, 'build', 'entitlements.mac.plist');
  ensureAdhocSignedMacBundle({
    appPath,
    bundleId,
    entitlementsPath,
  });
}

exports.default = afterPack;
exports.buildAdhocCodesignArgs = buildAdhocCodesignArgs;
exports.ensureAdhocSignedMacBundle = ensureAdhocSignedMacBundle;
exports.isAlreadyDeveloperSigned = isAlreadyDeveloperSigned;
