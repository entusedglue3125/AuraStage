'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Ensures the bundled macOS aurastaged binary has executable permissions
 * and supports optional x64 or custom binary overrides via env var.
 */
exports.default = async function afterPack(context) {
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
};
