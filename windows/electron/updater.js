'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const DEFAULT_GITHUB_REPO = 'entusedglue3125/AuraStage';
const DEFAULT_RELEASE_API_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases/latest`;
const DEFAULT_RELEASES_PAGE = `https://github.com/${DEFAULT_GITHUB_REPO}/releases`;
const SEMVER_RE = /^[vV]?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/;
const SHA256_RE = /^(?:sha256:)?([0-9a-fA-F]{64})$/;

function readAppVersion(explicitVersion) {
  if (explicitVersion && typeof explicitVersion === 'string') {
    return explicitVersion.trim().replace(/^[vV]/, '');
  }
  const candidates = [
    path.join(process.resourcesPath || '', 'VERSION'),
    path.resolve(__dirname, 'VERSION'),
    path.resolve(__dirname, '..', '..', 'VERSION'),
    path.join(__dirname, 'package.json'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      if (p.endsWith('.json')) {
        const pkg = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (pkg && pkg.version) return String(pkg.version).trim().replace(/^[vV]/, '');
      } else {
        const raw = fs.readFileSync(p, 'utf8').trim();
        if (raw) return raw.replace(/^[vV]/, '');
      }
    } catch {
      // ignore
    }
  }
  return '1.1.1';
}

function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(SEMVER_RE);
  if (!m) return null;
  const pre = m[4]
    ? m[4].split('.').map(tok => (/^\d+$/.test(tok) ? [0, Number(tok), ''] : [1, 0, tok]))
    : [];
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre };
}

function compareVersions(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    const sa = String(a || '').trim().replace(/^[vV]/, '');
    const sb = String(b || '').trim().replace(/^[vV]/, '');
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  for (const k of ['major', 'minor', 'patch']) {
    if (pa[k] !== pb[k]) return pa[k] < pb[k] ? -1 : 1;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= pa.pre.length) return -1;
    if (i >= pb.pre.length) return 1;
    const [ta, na, sa] = pa.pre[i];
    const [tb, nb, sb] = pb.pre[i];
    if (ta !== tb) return ta < tb ? -1 : 1;
    if (ta === 0 && na !== nb) return na < nb ? -1 : 1;
    if (ta === 1 && sa !== sb) return sa < sb ? -1 : 1;
  }
  return 0;
}

function isSafeUpdateUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const u = new URL(url.trim());
    if (u.protocol === 'https:' && Boolean(u.host)) return true;
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extractSha256(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(SHA256_RE);
  return m ? m[1].toLowerCase() : null;
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || '').trim().replace(/\\/g, '/'));
  if (!base || base === '.' || base === '..') return 'verse-update.exe';
  return base;
}

function parseSha256Sums(text) {
  const out = {};
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (m) {
      out[sanitizeFilename(m[2])] = m[1].toLowerCase();
    }
  }
  return out;
}

function normalizeInstallPath(p) {
  const cleaned = String(p || '').trim().replace(/^"+|"+$/g, '');
  if (!cleaned) return '';
  const resolved = /^[a-zA-Z]:[\\/]|^\\\\/.test(cleaned)
    ? path.win32.resolve(cleaned)
    : path.resolve(cleaned);
  return resolved.replace(/[\\/]+$/, '').toLowerCase();
}

function detectInstallMode(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const execPath = opts.execPath || process.execPath;
  const execFileSyncFn = opts.execFileSyncFn || execFileSync;
  const existsSyncFn = opts.existsSyncFn || fs.existsSync;

  const override = String(env.AURASTAGE_INSTALL_MODE || '').trim().toLowerCase();
  if (['windows_setup', 'windows_portable', 'macos_dmg', 'source_checkout'].includes(override)) {
    return {
      installMode: override,
      canSelfInstall: override === 'windows_setup' || override === 'windows_portable',
    };
  }
  const repoGit = path.resolve(__dirname, '..', '..', '.git');
  const pathImpl = /^[a-zA-Z]:[\\/]|^\\\\/.test(execPath) ? path.win32 : path;
  const execDir = pathImpl.dirname(execPath);
  const exeName = pathImpl.basename(execPath).toLowerCase();
  const isElectronDev = exeName === 'electron.exe' || exeName === 'electron' || exeName === 'node.exe' || exeName === 'node';
  if (isElectronDev && existsSyncFn(repoGit)) {
    return { installMode: 'source_checkout', canSelfInstall: false };
  }
  if (platform === 'darwin') {
    return { installMode: 'macos_dmg', canSelfInstall: false };
  }
  if (existsSyncFn(pathImpl.join(execDir, 'unins000.exe'))) {
    return { installMode: 'windows_setup', canSelfInstall: true };
  }
  // Check Inno Setup uninstall registry key if running on Windows and match InstallLocation to execDir
  if (platform === 'win32') {
    const normExecDir = normalizeInstallPath(execDir);
    for (const hive of [
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{8E74A2E5-4B1C-4B2C-9E3A-6D8D1C2B4F10}_is1',
      'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{8E74A2E5-4B1C-4B2C-9E3A-6D8D1C2B4F10}_is1',
    ]) {
      try {
        const out = String(
          execFileSyncFn('reg', ['query', hive, '/v', 'InstallLocation'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            windowsHide: true,
          }) || '',
        );
        const m = out.match(/InstallLocation\s+REG_\w+\s+(.+)/i);
        if (m && m[1]) {
          const normLoc = normalizeInstallPath(m[1]);
          if (normLoc && normLoc === normExecDir) {
            return { installMode: 'windows_setup', canSelfInstall: true };
          }
        }
      } catch {
        // not installed in this hive
      }
    }
    return { installMode: 'windows_portable', canSelfInstall: true };
  }
  return { installMode: 'source_checkout', canSelfInstall: false };
}

function selectReleaseAsset(assets, installMode) {
  if (installMode === 'macos_dmg') {
    return assets.macos_dmg || null;
  }
  if (installMode === 'windows_portable' && assets.windows_portable_zip) {
    return assets.windows_portable_zip;
  }
  if (assets.windows_setup) {
    return assets.windows_setup;
  }
  return assets.windows_portable_zip || assets.windows_portable_7z || null;
}

async function parseReleasePayload(payload, installMode, fetchTextFn) {
  if (payload && typeof payload.assets === 'object' && !Array.isArray(payload.assets) && payload.version) {
    const version = String(payload.version).trim().replace(/^[vV]/, '');
    const chosen = selectReleaseAsset(payload.assets, installMode);
    return {
      version,
      releaseNotes: String(payload.notes || payload.releaseNotes || ''),
      releaseUrl: String(payload.releaseUrl || DEFAULT_RELEASES_PAGE),
      publishedAt: payload.publishedAt || null,
      assetName: chosen?.name ? sanitizeFilename(chosen.name) : null,
      assetUrl: chosen?.url || null,
      sha256: chosen?.sha256 ? extractSha256(chosen.sha256) : null,
      totalBytes: Number(chosen?.size || 0),
    };
  }

  const tag = String(payload?.tag_name || payload?.name || '').trim();
  const version = tag.replace(/^[vV]/, '');
  const rawAssets = Array.isArray(payload?.assets) ? payload.assets : [];
  const mapped = {};
  let manifestUrl = null;
  let checksumsUrl = null;

  for (const item of rawAssets) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '');
    const url = String(item.browser_download_url || item.url || '');
    const size = Number(item.size || 0);
    const digest = extractSha256(item.digest);
    const lower = name.toLowerCase();
    if (lower === 'latest.json') {
      manifestUrl = url;
    } else if (lower === 'sha256sums.txt' || lower === 'sha256sums') {
      checksumsUrl = url;
    } else if (lower.endsWith('.exe') && lower.includes('setup')) {
      mapped.windows_setup = { name, url, size, sha256: digest };
    } else if (lower.endsWith('.zip') && lower.includes('portable')) {
      mapped.windows_portable_zip = { name, url, size, sha256: digest };
    } else if (lower.endsWith('.7z') && lower.includes('portable')) {
      mapped.windows_portable_7z = { name, url, size, sha256: digest };
    } else if (lower.endsWith('.dmg') && (lower.includes('mac') || lower.includes('arm64'))) {
      mapped.macos_dmg = { name, url, size, sha256: digest };
    }
  }

  if (fetchTextFn && manifestUrl && isSafeUpdateUrl(manifestUrl)) {
    try {
      const txt = await fetchTextFn(manifestUrl);
      const parsed = JSON.parse(txt);
      if (parsed?.assets && typeof parsed.assets === 'object') {
        for (const [k, v] of Object.entries(parsed.assets)) {
          if (v && typeof v === 'object' && mapped[k] && v.sha256) {
            mapped[k].sha256 = extractSha256(v.sha256) || mapped[k].sha256;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (fetchTextFn && checksumsUrl && isSafeUpdateUrl(checksumsUrl)) {
    try {
      const txt = await fetchTextFn(checksumsUrl);
      const sums = parseSha256Sums(txt);
      for (const entry of Object.values(mapped)) {
        const fname = sanitizeFilename(entry.name);
        if (sums[fname] && !entry.sha256) {
          entry.sha256 = sums[fname];
        }
      }
    } catch {
      // ignore
    }
  }

  const chosen = selectReleaseAsset(mapped, installMode);
  return {
    version,
    releaseNotes: String(payload?.body || ''),
    releaseUrl: String(payload?.html_url || DEFAULT_RELEASES_PAGE),
    publishedAt: payload?.published_at || null,
    assetName: chosen?.name ? sanitizeFilename(chosen.name) : null,
    assetUrl: chosen?.url || null,
    sha256: chosen?.sha256 ? extractSha256(chosen.sha256) : null,
    totalBytes: Number(chosen?.size || 0),
  };
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

function requestWithRedirects(url, headers, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (!isSafeUpdateUrl(url)) {
      reject(new Error('Unsafe update URL'));
      return;
    }
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(url, { headers }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (maxRedirects <= 0) {
          reject(new Error('Too many redirects'));
          return;
        }
        const nextUrl = new URL(res.headers.location, url).toString();
        requestWithRedirects(nextUrl, headers, maxRedirects - 1).then(resolve, reject);
        return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      resolve(res);
    });
    req.setTimeout(30000, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

class UpdateManager {
  constructor({ appVersion, cacheDir, feedUrl, onQuit, onStateChange } = {}) {
    this.cacheDir =
      cacheDir ||
      (process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Caches', 'aurastage', 'updates')
        : path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'aurastage', 'updates'));
    this.feedUrl = String(feedUrl || process.env.AURASTAGE_UPDATE_URL || DEFAULT_RELEASE_API_URL).trim();
    this.onQuit = onQuit || null;
    this.onStateChange = onStateChange || null;

    const detected = detectInstallMode();
    this.state = {
      currentVersion: readAppVersion(appVersion),
      status: 'idle',
      latestVersion: null,
      releaseNotes: null,
      releaseUrl: DEFAULT_RELEASES_PAGE,
      publishedAt: null,
      assetName: null,
      assetUrl: null,
      sha256: null,
      bytesDownloaded: 0,
      totalBytes: 0,
      progressPct: 0,
      installMode: detected.installMode,
      canSelfInstall: detected.canSelfInstall,
      downloadedPath: null,
      lastCheckedAt: null,
      error: null,
    };
  }

  getState() {
    return { ...this.state };
  }

  _emit() {
    if (typeof this.onStateChange === 'function') {
      try {
        this.onStateChange(this.getState());
      } catch {
        // ignore
      }
    }
  }

  async _fetchText(url) {
    const platLabel = process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux';
    const res = await requestWithRedirects(url, {
      'User-Agent': `Verse/${this.state.currentVersion} (${platLabel})`,
      Accept: 'application/vnd.github+json, application/json, text/plain',
    });
    return await new Promise((resolve, reject) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        data += chunk;
        if (data.length > 2 * 1024 * 1024) {
          res.destroy(new Error('Response too large'));
        }
      });
      res.on('end', () => resolve(data));
      res.on('error', reject);
    });
  }

  async checkForUpdates({ background = false } = {}) {
    if (['checking', 'downloading', 'installing'].includes(this.state.status)) {
      return this.getState();
    }
    this.state.status = 'checking';
    this.state.error = null;
    this._emit();

    const run = async () => {
      try {
        const text = await this._fetchText(this.feedUrl);
        const payload = JSON.parse(text);
        const parsed = await parseReleasePayload(payload, this.state.installMode, u => this._fetchText(u));
        if (!parsed.version) {
          throw new Error('Release metadata missing version');
        }
        const hasNewer = compareVersions(this.state.currentVersion, parsed.version) < 0;
        Object.assign(this.state, {
          status: hasNewer ? 'available' : 'up_to_date',
          latestVersion: parsed.version,
          releaseNotes: parsed.releaseNotes || '',
          releaseUrl: parsed.releaseUrl || DEFAULT_RELEASES_PAGE,
          publishedAt: parsed.publishedAt || null,
          assetName: parsed.assetName || null,
          assetUrl: parsed.assetUrl || null,
          sha256: parsed.sha256 || null,
          totalBytes: Number(parsed.totalBytes || 0),
          bytesDownloaded: 0,
          progressPct: 0,
          downloadedPath: null,
          lastCheckedAt: new Date().toISOString(),
          error: null,
        });
      } catch (err) {
        this.state.status = 'error';
        this.state.error = `Update check failed: ${err.message || err}`;
        this.state.lastCheckedAt = new Date().toISOString();
      }
      this._emit();
      return this.getState();
    };

    if (background) {
      run().catch(() => {});
      return this.getState();
    }
    return await run();
  }

  async downloadUpdate({ background = true } = {}) {
    if (['downloading', 'installing'].includes(this.state.status)) {
      return this.getState();
    }
    if (!this.state.assetUrl || !this.state.assetName) {
      this.state.status = 'error';
      this.state.error = 'No downloadable package available for this platform.';
      this._emit();
      return this.getState();
    }
    if (!isSafeUpdateUrl(this.state.assetUrl)) {
      this.state.status = 'error';
      this.state.error = 'Blocked unsafe update download URL.';
      this._emit();
      return this.getState();
    }

    const expectedSha = this.state.sha256;
    const assetUrl = this.state.assetUrl;
    const safeName = sanitizeFilename(this.state.assetName);

    this.state.status = 'downloading';
    this.state.bytesDownloaded = 0;
    this.state.progressPct = 0;
    this.state.error = null;
    this._emit();

    const run = async () => {
      fs.mkdirSync(this.cacheDir, { recursive: true });
      const partPath = path.join(this.cacheDir, `${safeName}.part`);
      const finalPath = path.join(this.cacheDir, safeName);
      try {
        const platLabel = process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux';
        const res = await requestWithRedirects(assetUrl, {
          'User-Agent': `Verse/${this.state.currentVersion} (${platLabel})`,
        });
        const headerLen = Number(res.headers['content-length'] || 0);
        if (headerLen > 0) this.state.totalBytes = headerLen;

        const hash = crypto.createHash('sha256');
        let downloaded = 0;
        await new Promise((resolve, reject) => {
          const out = fs.createWriteStream(partPath);
          res.on('data', chunk => {
            hash.update(chunk);
            downloaded += chunk.length;
            this.state.bytesDownloaded = downloaded;
            this.state.progressPct = this.state.totalBytes > 0
              ? Math.min(100, Math.round((downloaded / this.state.totalBytes) * 100))
              : 0;
          });
          res.pipe(out);
          out.on('finish', () => out.close(resolve));
          out.on('error', reject);
          res.on('error', reject);
        });

        const actualSha = hash.digest('hex').toLowerCase();
        if (expectedSha && actualSha !== expectedSha.toLowerCase()) {
          try {
            fs.unlinkSync(partPath);
          } catch {
            // ignore
          }
          throw new Error(`SHA-256 mismatch (expected ${expectedSha.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...)`);
        }

        fs.renameSync(partPath, finalPath);
        Object.assign(this.state, {
          status: 'ready',
          downloadedPath: finalPath,
          sha256: expectedSha || actualSha,
          progressPct: 100,
          error: null,
        });
      } catch (err) {
        try {
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        this.state.status = 'error';
        this.state.error = `Download failed: ${err.message || err}`;
      }
      this._emit();
      return this.getState();
    };

    if (background) {
      run().catch(() => {});
      return this.getState();
    }
    return await run();
  }

  async installUpdate({ dryRun = false } = {}) {
    if (!this.state.canSelfInstall) {
      this.state.status = 'error';
      this.state.error = 'Self-install is unavailable in this mode; open the GitHub release page.';
      this._emit();
      return this.getState();
    }
    if (this.state.status !== 'ready' || !this.state.downloadedPath || !fs.existsSync(this.state.downloadedPath)) {
      this.state.status = 'error';
      this.state.error = 'Update package is not downloaded yet.';
      this._emit();
      return this.getState();
    }

    const pkgPath = this.state.downloadedPath;
    if (this.state.sha256) {
      const actual = await computeFileSha256(pkgPath);
      if (actual !== String(this.state.sha256).toLowerCase()) {
        this.state.status = 'error';
        this.state.error = 'SHA-256 verification failed before install.';
        this._emit();
        return this.getState();
      }
    }

    try {
      this.state.status = 'installing';
      this.state.error = null;
      this._emit();

      if (!dryRun) {
        if (process.platform === 'win32' && pkgPath.toLowerCase().endsWith('.exe')) {
          spawn(pkgPath, ['/SILENT', '/CLOSEAPPLICATIONS', '/NORESTART', '/LAUNCHAFTER=1'], {
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          }).unref();
        } else if (process.platform === 'win32' && pkgPath.toLowerCase().endsWith('.zip')) {
          const targetDir = path.dirname(process.execPath);
          const exePath = process.execPath;
          const psScript = path.join(os.tmpdir(), `verse_portable_update_${process.pid}.ps1`);
          const qPs = s => String(s).replace(/'/g, "''");
          const psContent = [
            `$ErrorActionPreference = 'Stop'`,
            `$logFile = Join-Path $env:TEMP 'verse-portable-update.log'`,
            `try {`,
            `  Wait-Process -Id ${process.pid} -Timeout 15 -ErrorAction SilentlyContinue`,
            `  Get-Process -Name 'AuraStage' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue`,
            `  Stop-Process -Name 'aurastaged' -Force -ErrorAction SilentlyContinue`,
            `  Start-Sleep -Milliseconds 400`,
            `  $extracted = $false`,
            `  for ($attempt = 1; $attempt -le 2; $attempt++) {`,
            `    try {`,
            `      Expand-Archive -Path '${qPs(pkgPath)}' -DestinationPath '${qPs(targetDir)}' -Force`,
            `      $extracted = $true`,
            `      break`,
            `    } catch {`,
            `      "$(Get-Date -Format o) Expand attempt $attempt failed: $_" | Out-File -FilePath $logFile -Append -Encoding utf8`,
            `      if ($attempt -lt 2) { Start-Sleep -Milliseconds 700 } else { throw }`,
            `    }`,
            `  }`,
            `  if ($extracted) {`,
            `    Start-Process -FilePath '${qPs(exePath)}'`,
            `  }`,
            `} catch {`,
            `  "$(Get-Date -Format o) Portable update failed: $_" | Out-File -FilePath $logFile -Append -Encoding utf8`,
            `} finally {`,
            `  Remove-Item -LiteralPath '${qPs(psScript)}' -Force -ErrorAction SilentlyContinue`,
            `}`,
          ].join('\r\n');
          fs.writeFileSync(psScript, '\uFEFF' + psContent, 'utf8');
          spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          }).unref();
        } else {
          throw new Error('Archive format cannot be self-extracted; please extract manually.');
        }

        if (typeof this.onQuit === 'function') {
          setTimeout(() => this.onQuit(), 150);
        }
      }
    } catch (err) {
      this.state.status = 'error';
      this.state.error = `Install failed: ${err.message || err}`;
      this._emit();
    }

    return this.getState();
  }
}

module.exports = {
  DEFAULT_RELEASE_API_URL,
  DEFAULT_RELEASES_PAGE,
  UpdateManager,
  compareVersions,
  detectInstallMode,
  isSafeUpdateUrl,
  parseReleasePayload,
  parseSemver,
  parseSha256Sums,
  readAppVersion,
};
