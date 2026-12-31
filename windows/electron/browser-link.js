'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const EXT_ORIGIN_RE = /^(chrome-extension|moz-extension|safari-web-extension):\/\/[A-Za-z0-9._-]+$/;
const LOOPBACK_HTTP_ORIGIN_RE = /^http:\/\/(127\.0\.0\.1|localhost)(?::(\d{1,5}))?$/;

const EXPORT_BASENAME = 'Verse-Browser-Extension';
const EXPORT_ZIP_NAME = `${EXPORT_BASENAME}.zip`;
const FIREFOX_GECKO_ID = 'verse-sync@aurastage.app';
const FIREFOX_MIN_VERSION = '128.0';
const CONNECTION_TTL_SECONDS = 15.0;
const COMMAND_MAX_ITEMS = 8;
const COMMAND_TTL_MS = 5000;

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries) {
  // Fixed valid DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const sum = crc32(dataBuf);
    const mode = entry.mode !== undefined ? entry.mode : 0o644;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(0, 8); // STORE
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // made by Unix + 2.0
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    central.writeUInt16LE(0, 10); // STORE
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    localParts.push(local, nameBuf, dataBuf);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function isAllowedExtensionOrigin(origin) {
  if (origin === undefined || origin === null) return true;
  const cleaned = String(origin).trim();
  if (!cleaned) return true;
  const m = LOOPBACK_HTTP_ORIGIN_RE.exec(cleaned);
  if (m) {
    if (!m[2]) return true;
    const port = Number.parseInt(m[2], 10);
    return Number.isInteger(port) && port >= 1 && port <= 65535;
  }
  return EXT_ORIGIN_RE.test(cleaned);
}

function resolveExtensionSourceDir() {
  const candidates = [];
  if (process.env.AURASTAGE_EXTENSION_DIR) {
    candidates.push(process.env.AURASTAGE_EXTENSION_DIR);
  }
  candidates.push(path.resolve(__dirname, '..', '..', 'browser-extension'));
  candidates.push(path.join(os.homedir(), '.local', 'share', 'aurastage', 'browser-extension'));
  if (process.env.AURASTAGE_APPDIR) {
    candidates.push(path.join(process.env.AURASTAGE_APPDIR, 'usr', 'share', 'aurastage', 'browser-extension'));
  }
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'browser-extension'));
  }

  for (const cand of candidates) {
    if (!cand) continue;
    try {
      const manifestPath = path.join(cand, 'manifest.json');
      if (fs.statSync(cand).isDirectory() && fs.statSync(manifestPath).isFile()) {
        return path.resolve(cand);
      }
    } catch {
      // keep checking next candidate
    }
  }
  return null;
}

function defaultWhich(binName) {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    const full = path.join(d, binName);
    try {
      if (fs.statSync(full).isFile()) return full;
    } catch {
      // continue
    }
  }
  return null;
}

function fileExists(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function detectInstalledBrowsers(opts = {}) {
  const which = typeof opts.which === 'function' ? opts.which : defaultWhich;
  const plat = opts.platform || process.platform;
  const detected = [];
  const seen = new Set();
  const add = (id, label, family) => {
    if (!seen.has(id)) {
      seen.add(id);
      detected.push({ id, label, family });
    }
  };

  if (plat === 'win32') {
    const roots = [
      process.env.PROGRAMFILES || 'C:\\Program Files',
      process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
      process.env.LOCALAPPDATA || '',
    ].filter(Boolean);
    const specs = [
      ['chrome', 'Google Chrome', 'chromium', ['chrome.exe'], ['Google\\Chrome\\Application\\chrome.exe']],
      ['edge', 'Microsoft Edge', 'chromium', ['msedge.exe'], ['Microsoft\\Edge\\Application\\msedge.exe']],
      ['brave', 'Brave', 'chromium', ['brave.exe'], ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']],
      ['chromium', 'Chromium', 'chromium', ['chromium.exe'], ['Chromium\\Application\\chrome.exe']],
      ['firefox', 'Firefox', 'firefox', ['firefox.exe'], ['Mozilla Firefox\\firefox.exe']],
    ];
    for (const [id, label, family, bins, rels] of specs) {
      let found = bins.some(b => Boolean(which(b)));
      if (!found) {
        found = roots.some(root => rels.some(rel => fileExists(path.join(root, rel))));
      }
      if (found) add(id, label, family);
    }
  } else if (plat === 'darwin') {
    const specs = [
      ['chrome', 'Google Chrome', 'chromium', ['/Applications/Google Chrome.app', path.join(os.homedir(), 'Applications', 'Google Chrome.app')]],
      ['chromium', 'Chromium', 'chromium', ['/Applications/Chromium.app', path.join(os.homedir(), 'Applications', 'Chromium.app')]],
      ['brave', 'Brave', 'chromium', ['/Applications/Brave Browser.app', path.join(os.homedir(), 'Applications', 'Brave Browser.app')]],
      ['edge', 'Microsoft Edge', 'chromium', ['/Applications/Microsoft Edge.app', path.join(os.homedir(), 'Applications', 'Microsoft Edge.app')]],
      ['firefox', 'Firefox', 'firefox', ['/Applications/Firefox.app', path.join(os.homedir(), 'Applications', 'Firefox.app')]],
    ];
    for (const [id, label, family, appPaths] of specs) {
      const found = appPaths.some(p => {
        try {
          return fs.statSync(p).isDirectory();
        } catch {
          return false;
        }
      });
      if (found) add(id, label, family);
    }
  } else {
    const specs = [
      ['chrome', 'Google Chrome', 'chromium', ['google-chrome', 'google-chrome-stable'], ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome']],
      ['chromium', 'Chromium', 'chromium', ['chromium', 'chromium-browser'], ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']],
      ['brave', 'Brave', 'chromium', ['brave-browser', 'brave'], ['/usr/bin/brave-browser', '/opt/brave.com/brave/brave-browser']],
      ['edge', 'Microsoft Edge', 'chromium', ['microsoft-edge', 'microsoft-edge-stable'], ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable', '/opt/microsoft/msedge/msedge']],
      ['firefox', 'Firefox', 'firefox', ['firefox'], ['/usr/bin/firefox', '/snap/bin/firefox']],
    ];
    for (const [id, label, family, bins, absPaths] of specs) {
      if (bins.some(b => Boolean(which(b))) || absPaths.some(fileExists)) {
        add(id, label, family);
      }
    }
  }

  return detected;
}

function normalizeTargetBrowser(targetBrowser) {
  return String(targetBrowser || '').trim().toLowerCase() === 'firefox' ? 'firefox' : 'chromium';
}

function extensionUrlHint(targetBrowser) {
  return targetBrowser === 'firefox'
    ? 'about:debugging#/runtime/this-firefox'
    : 'chrome://extensions';
}

function shouldSkipEntry(relParts) {
  for (const part of relParts) {
    if (part.startsWith('.') || part === '__pycache__') return true;
  }
  const lower = relParts[relParts.length - 1].toLowerCase();
  if (lower.includes('.test.') || lower.endsWith('.pyc') || lower.endsWith('.pyo')) return true;
  if (relParts.length === 1 && lower === 'config.json') return true;
  return false;
}

function transformManifestForBrowser(rawBuf, targetBrowser) {
  if (targetBrowser !== 'firefox') return rawBuf;
  const manifest = JSON.parse(rawBuf.toString('utf8'));
  manifest.background = { scripts: ['background.js'] };
  const bss = manifest.browser_specific_settings && typeof manifest.browser_specific_settings === 'object'
    ? { ...manifest.browser_specific_settings }
    : {};
  bss.gecko = {
    id: FIREFOX_GECKO_ID,
    strict_min_version: FIREFOX_MIN_VERSION,
  };
  manifest.browser_specific_settings = bss;
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function atomicWriteBytes(filePath, data, mode = undefined) {
  const parent = path.dirname(path.resolve(filePath));
  fs.mkdirSync(parent, { recursive: true });
  const tmp = path.join(parent, `.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  try {
    const opts = process.platform !== 'win32' && mode !== undefined ? { mode } : undefined;
    fs.writeFileSync(tmp, data, opts);
    if (process.platform !== 'win32' && mode !== undefined) {
      fs.chmodSync(tmp, mode);
    }
    fs.renameSync(tmp, filePath);
    if (process.platform !== 'win32' && mode !== undefined) {
      fs.chmodSync(filePath, mode);
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }
}

function clearExportDirSafely(exportDir, destBase) {
  const absBase = path.resolve(destBase);
  const absTarget = path.resolve(exportDir);
  if (path.basename(absTarget) !== EXPORT_BASENAME || path.dirname(absTarget) !== absBase) {
    throw new Error(`Refusing to clear unexpected directory: ${exportDir}`);
  }
  let stat = null;
  try {
    stat = fs.lstatSync(absTarget);
  } catch {
    return;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    fs.unlinkSync(absTarget);
  } else {
    fs.rmSync(absTarget, { recursive: true, force: true });
  }
}

function defaultState() {
  return {
    token: crypto.randomBytes(24).toString('hex'),
    createdAt: Date.now() / 1000,
    lastSeenAt: 0.0,
    browserName: '',
    extensionVersion: '',
    activeHost: '',
    activeTitle: '',
    activeVideoId: '',
    captionLabel: '',
    captionCount: 0,
    lastExportedDir: '',
    lastExportedZip: '',
  };
}

class BrowserLinkManager {
  constructor(opts = {}) {
    const cfgDir = typeof opts === 'string' ? opts : opts.configDir;
    if (!cfgDir) {
      throw new Error('BrowserLinkManager requires configDir');
    }
    this.configDir = path.resolve(cfgDir);
    this.statePath = path.join(this.configDir, 'browser_link.json');
    this.explicitExtensionDir = opts.extensionDir !== undefined ? opts.extensionDir : undefined;
    this.openFolderFn = typeof opts.openFolder === 'function' ? opts.openFolder : null;
    this.whichFn = typeof opts.which === 'function' ? opts.which : null;
    this.defaultDownloadsDir = opts.defaultDownloadsDir || null;
    this.electron = opts.electron || null;
    this.commands = [];
    this.state = this._loadOrInit();
  }

  _loadOrInit() {
    fs.mkdirSync(this.configDir, { recursive: true });
    let loaded = null;
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
        if (parsed && typeof parsed === 'object') loaded = parsed;
      } catch {
        loaded = null;
      }
    }
    const defaults = defaultState();
    if (!loaded) {
      this._saveState(defaults);
      return defaults;
    }
    const state = { ...defaults };
    const hasValidToken = typeof loaded.token === 'string' && loaded.token.trim().length >= 16;
    state.token = hasValidToken ? loaded.token.trim() : crypto.randomBytes(24).toString('hex');
    for (const key of ['createdAt', 'lastSeenAt']) {
      if (typeof loaded[key] === 'number' && Number.isFinite(loaded[key])) state[key] = loaded[key];
    }
    for (const key of [
      'browserName',
      'extensionVersion',
      'activeHost',
      'activeTitle',
      'activeVideoId',
      'captionLabel',
      'lastExportedDir',
      'lastExportedZip',
    ]) {
      if (typeof loaded[key] === 'string') state[key] = loaded[key];
    }
    if (Number.isInteger(loaded.captionCount) && loaded.captionCount >= 0) {
      state.captionCount = loaded.captionCount;
    }
    if (!hasValidToken) this._saveState(state);
    return state;
  }

  _saveState(target = this.state) {
    atomicWriteBytes(this.statePath, Buffer.from(`${JSON.stringify(target, null, 2)}\n`, 'utf8'), 0o600);
  }

  _resolveSourceDir() {
    if (this.explicitExtensionDir !== undefined) {
      if (!this.explicitExtensionDir) return null;
      const cand = path.resolve(this.explicitExtensionDir);
      try {
        if (fs.statSync(cand).isDirectory() && fs.statSync(path.join(cand, 'manifest.json')).isFile()) {
          return cand;
        }
      } catch {
        return null;
      }
      return null;
    }
    return resolveExtensionSourceDir();
  }

  getToken() {
    return String(this.state.token);
  }

  verifyToken(candidate) {
    if (typeof candidate !== 'string') return false;
    const cleaned = candidate.trim();
    if (!cleaned) return false;
    const expected = Buffer.from(String(this.state.token), 'utf8');
    const actual = Buffer.from(cleaned, 'utf8');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  detectInstalledBrowsers() {
    return detectInstalledBrowsers({ which: this.whichFn || undefined });
  }

  _collectExtensionEntries(bridgeUrl, targetBrowser) {
    const srcDir = this._resolveSourceDir();
    if (!srcDir) {
      const err = new Error('Browser extension source directory not found');
      err.code = 'ENOENT';
      throw err;
    }
    const entries = [];
    const walk = (dir, relParts) => {
      const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const item of items) {
        const nextParts = [...relParts, item.name];
        if (item.isDirectory()) {
          if (item.name.startsWith('.') || item.name === '__pycache__') continue;
          walk(path.join(dir, item.name), nextParts);
        } else if (item.isFile()) {
          if (shouldSkipEntry(nextParts)) continue;
          const arcname = nextParts.join('/');
          let data = fs.readFileSync(path.join(dir, item.name));
          if (arcname === 'manifest.json') {
            data = transformManifestForBrowser(data, targetBrowser);
          }
          entries.push({ name: arcname, data, mode: 0o644 });
        }
      }
    };
    walk(srcDir, []);
    const configObj = {
      bridgeUrl: String(bridgeUrl || '').replace(/\/+$/, ''),
      token: this.getToken(),
      autoLinked: true,
      targetBrowser,
    };
    entries.push({
      name: 'config.json',
      data: Buffer.from(`${JSON.stringify(configObj, null, 2)}\n`, 'utf8'),
      mode: 0o600,
    });
    return entries;
  }

  buildExtensionZipBytes(bridgeUrl, targetBrowser = 'chromium') {
    const target = normalizeTargetBrowser(targetBrowser);
    const entries = this._collectExtensionEntries(bridgeUrl, target);
    return buildStoredZip(entries);
  }

  _resolveDestBase(destBaseDir) {
    if (destBaseDir) {
      const base = path.resolve(destBaseDir);
      fs.mkdirSync(base, { recursive: true });
      return base;
    }
    const downloads = this.defaultDownloadsDir
      ? path.resolve(this.defaultDownloadsDir)
      : path.join(os.homedir(), 'Downloads');
    try {
      fs.mkdirSync(downloads, { recursive: true });
      return downloads;
    } catch {
      fs.mkdirSync(this.configDir, { recursive: true });
      return this.configDir;
    }
  }

  exportExtensionBundle(bridgeUrl, targetBrowser = 'chromium', destBaseDir = null) {
    const target = normalizeTargetBrowser(targetBrowser);
    const entries = this._collectExtensionEntries(bridgeUrl, target);
    const zipBytes = buildStoredZip(entries);
    const destBase = this._resolveDestBase(destBaseDir);
    const zipPath = path.join(destBase, EXPORT_ZIP_NAME);
    const exportDir = path.join(destBase, EXPORT_BASENAME);

    atomicWriteBytes(zipPath, zipBytes, 0o600);
    clearExportDirSafely(exportDir, destBase);
    fs.mkdirSync(exportDir, { recursive: true });

    const absExport = path.resolve(exportDir);
    for (const entry of entries) {
      const outPath = path.resolve(absExport, entry.name);
      if (!outPath.startsWith(absExport + path.sep)) {
        throw new Error(`Unsafe extension entry path: ${entry.name}`);
      }
      atomicWriteBytes(outPath, entry.data, entry.mode);
    }

    this.state.lastExportedDir = exportDir;
    this.state.lastExportedZip = zipPath;
    this._saveState();

    return {
      ok: true,
      dir: exportDir,
      zipPath,
      targetBrowser: target,
      detectedBrowsers: this.detectInstalledBrowsers(),
      extensionUrlHint: extensionUrlHint(target),
    };
  }

  async openExtensionFolder(bridgeUrl = null) {
    let targetDir = String(this.state.lastExportedDir || '');
    if (!targetDir || !fs.existsSync(targetDir)) {
      const exported = this.exportExtensionBundle(bridgeUrl || 'http://127.0.0.1:8765');
      targetDir = exported.dir;
    }
    if (this.openFolderFn) {
      const ok = Boolean(await this.openFolderFn(targetDir));
      return { ok, dir: targetDir };
    }
    let shell = this.electron && this.electron.shell;
    if (!shell) {
      try {
        shell = require('electron').shell;
      } catch {
        shell = null;
      }
    }
    if (shell && typeof shell.openPath === 'function') {
      const errMsg = await shell.openPath(targetDir);
      return { ok: !errMsg, dir: targetDir };
    }
    try {
      const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      const child = spawn(cmd, [targetDir], { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true, dir: targetDir };
    } catch {
      return { ok: false, dir: targetDir };
    }
  }

  recordHeartbeat(info = null) {
    this.state.lastSeenAt = Date.now() / 1000;
    if (info && typeof info === 'object') {
      const bname = info.browserName || info.browser_name;
      if (typeof bname === 'string' && bname.trim()) {
        this.state.browserName = bname.trim().slice(0, 64);
      }
      const ver = info.extensionVersion || info.extension_version || info.version;
      if (typeof ver === 'string' && ver.trim()) {
        this.state.extensionVersion = ver.trim().slice(0, 32);
      }
    }
    this._saveState();
  }

  recordSync(payload = null) {
    this.state.lastSeenAt = Date.now() / 1000;
    if (payload && typeof payload === 'object') {
      const bname = payload.browser_name || payload.browserName;
      if (typeof bname === 'string' && bname.trim()) {
        this.state.browserName = bname.trim().slice(0, 64);
      }
      const ver = payload.extension_version || payload.extensionVersion;
      if (typeof ver === 'string' && ver.trim()) {
        this.state.extensionVersion = ver.trim().slice(0, 32);
      }
      const host = 'host' in payload ? payload.host : payload.activeHost;
      if (typeof host === 'string') {
        this.state.activeHost = host.trim().slice(0, 128);
      }
      const title = 'title' in payload ? payload.title : payload.activeTitle;
      if (typeof title === 'string') {
        this.state.activeTitle = title.trim().slice(0, 256);
      }

      const prevVid = this.state.activeVideoId || '';
      const hasNewVid = 'video_id' in payload || 'activeVideoId' in payload;
      const newVid = hasNewVid
        ? String(('video_id' in payload ? payload.video_id : payload.activeVideoId) || '').trim().slice(0, 64)
        : prevVid;
      const vidChanged = newVid !== prevVid;
      this.state.activeVideoId = newVid;

      if (payload.clear_captions) {
        this.state.captionLabel = '';
        this.state.captionCount = 0;
      } else if (payload.captions && typeof payload.captions === 'object') {
        const caps = payload.captions;
        this.state.captionLabel = String(caps.label || caps.language || '').trim().slice(0, 120);
        if (Array.isArray(caps.cues)) {
          this.state.captionCount = caps.cues.length;
        } else if (Number.isInteger(caps.count) && caps.count >= 0) {
          this.state.captionCount = caps.count;
        } else {
          this.state.captionCount = 0;
        }
      } else if (vidChanged) {
        this.state.captionLabel = '';
        this.state.captionCount = 0;
      }
    }
    this._saveState();
  }

  recordGone(opts = {}) {
    this.state.activeHost = '';
    this.state.activeTitle = '';
    this.state.activeVideoId = '';
    this.state.captionLabel = '';
    this.state.captionCount = 0;
    if (opts && opts.resetSeen) {
      this.state.lastSeenAt = 0.0;
    }
    this._saveState();
  }

  regenerateToken() {
    const token = crypto.randomBytes(24).toString('hex');
    this.state.token = token;
    this.state.createdAt = Date.now() / 1000;
    this.state.lastSeenAt = 0.0;
    this.state.browserName = '';
    this.state.extensionVersion = '';
    this.state.activeHost = '';
    this.state.activeTitle = '';
    this.state.activeVideoId = '';
    this.state.captionLabel = '';
    this.state.captionCount = 0;
    this._saveState();
    return token;
  }

  _pruneExpired(nowMs) {
    while (this.commands.length > 0 && (nowMs - this.commands[0].ts) > COMMAND_TTL_MS) {
      this.commands.shift();
    }
  }

  enqueueCommand(verb, value = undefined) {
    const cleaned = String(verb || '').trim();
    if (!cleaned) return;
    const nowMs = Date.now();
    this._pruneExpired(nowMs);
    while (this.commands.length >= COMMAND_MAX_ITEMS) {
      this.commands.shift();
    }
    this.commands.push({ verb: cleaned, value, ts: nowMs });
  }

  popCommands() {
    const nowMs = Date.now();
    this._pruneExpired(nowMs);
    const out = this.commands.map(cmd => {
      const item = { verb: cmd.verb };
      if (cmd.value !== undefined && cmd.value !== null) {
        item.value = cmd.value;
      }
      return item;
    });
    this.commands.length = 0;
    return out;
  }

  getStatus(bridgeUrl) {
    const now = Date.now() / 1000;
    const lastSeen = Number(this.state.lastSeenAt || 0.0);
    const linked = lastSeen > 0.0;
    const connected = linked && (now - lastSeen) <= CONNECTION_TTL_SECONDS;
    const token = String(this.state.token);
    const preview = token.length >= 12 ? `${token.slice(0, 6)}...${token.slice(-4)}` : token;
    return {
      connected,
      linked,
      pairToken: token,
      tokenPreview: preview,
      bridgeUrl: String(bridgeUrl || '').replace(/\/+$/, ''),
      browserName: this.state.browserName,
      extensionVersion: this.state.extensionVersion,
      activeHost: this.state.activeHost,
      activeTitle: this.state.activeTitle,
      activeVideoId: this.state.activeVideoId,
      captionLabel: this.state.captionLabel,
      captionCount: this.state.captionCount,
      lastSeenAt: lastSeen,
      detectedBrowsers: this.detectInstalledBrowsers(),
      extensionAvailable: this._resolveSourceDir() !== null,
      lastExportedDir: this.state.lastExportedDir,
      lastExportedZip: this.state.lastExportedZip,
    };
  }
}

module.exports = {
  BrowserLinkManager,
  EXPORT_BASENAME,
  EXPORT_ZIP_NAME,
  buildStoredZip,
  crc32,
  detectInstalledBrowsers,
  isAllowedExtensionOrigin,
  resolveExtensionSourceDir,
};
