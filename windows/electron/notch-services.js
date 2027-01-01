'use strict';

/**
 * Verse Notch Hub Services (Windows Electron / Node.js Backend).
 * Full parity with ui/notch_services.py using Node built-ins and Electron APIs.
 */

const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const ALLOWED_STORE_KEYS = new Set(['todos', 'notes', 'timer']);
const PBKDF2_ITERS = 310000;
const CLIPBOARD_MAX_ITEMS = 40;
const SHELF_MAX_ITEMS = 30;
const HISTORY_MAX = 40;
const TRADING_HISTORY_MAX = 60;
const EDGRAPI_BASE_URL = 'https://api.edgrapi.com';
const EDGRAPI_VIEWS = ['congress', 'insider', 'ticker', 'events'];
const EDGRAPI_MAX_CACHE_ENTRIES = 25;
const EDGRAPI_ACCOUNT_TTL_MS = 60000;
const EDGRAPI_VIEW_TTL_MS = { ticker: 21600000, congress: 3600000, insider: 3600000, events: 3600000 };
const CHART_RANGES = {
  '1d': { range: '1d', interval: '5m', ttlMs: 120000 },
  '5d': { range: '5d', interval: '30m', ttlMs: 300000 },
  '1mo': { range: '1mo', interval: '1d', ttlMs: 300000 },
  '3mo': { range: '3mo', interval: '1d', ttlMs: 600000 },
};
const CHART_MAX_POINTS = 64;
const DEFAULT_WATCHLIST_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'TSLA'];
const SECRET_CLEAR_MS = 30000;
const URL_RE = /^https?:\/\/\S+$/i;
const PIN_RE = /^\d{4}$/;

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.ico', '.gif']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.opus']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi']);
const TABLE_EXTS = new Set(['.csv', '.json', '.xlsx', '.tsv']);
const DOC_EXTS = new Set(['.txt', '.md', '.html', '.htm', '.pdf', '.docx', '.doc']);

const WMO_SYMBOLS = {
  0: 'clearsky_day',
  1: 'fair_day',
  2: 'partlycloudy_day',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'lightrain',
  53: 'lightrain',
  55: 'rain',
  56: 'sleet',
  57: 'sleet',
  61: 'lightrain',
  63: 'rain',
  65: 'heavyrain',
  66: 'sleet',
  67: 'sleet',
  71: 'lightsnow',
  73: 'snow',
  75: 'heavysnow',
  77: 'snow',
  80: 'lightrainshowers_day',
  81: 'rainshowers_day',
  82: 'heavyrainshowers_day',
  85: 'snowshowers_day',
  86: 'heavysnowshowers_day',
  95: 'rainandthunder',
  96: 'heavyrainandthunder',
  99: 'heavyrainandthunder',
};

function readJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {
    // ignore
  }
  return fallback;
}

function atomicWriteJson(filePath, data, mode = null) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  if (mode !== null && process.platform !== 'win32') {
    try { fs.chmodSync(tmp, mode); } catch { /* ignore */ }
  }
  fs.renameSync(tmp, filePath);
}

function execFileAsync(cmd, args, timeout = 1500) {
  return new Promise(resolve => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
      });
    } catch {
      resolve({ ok: false, stdout: '', stderr: '' });
    }
  });
}

function safeName(name, fallback = 'file') {
  const base = path.basename(String(name || '')).trim();
  const clean = base.replace(/[^A-Za-z0-9._\- ]+/g, '_').slice(0, 120);
  return clean || fallback;
}

function fileKind(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (TABLE_EXTS.has(ext)) return 'table';
  if (DOC_EXTS.has(ext)) return 'document';
  return 'other';
}

function decodeDataUrl(dataUrl) {
  const s = String(dataUrl || '');
  if (s.startsWith('data:') && s.includes(',')) {
    const idx = s.indexOf(',');
    return Buffer.from(s.slice(idx + 1), 'base64');
  }
  return Buffer.from(s, 'base64');
}

function base32Decode(str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(str || '').toUpperCase().replace(/[\s\-=]+/g, '');
  if (!clean) throw new Error('Empty TOTP secret');
  let bits = '';
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) throw new Error('Invalid Base32 character');
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function computeTotp(secretB32, timestampSec = Date.now() / 1000, period = 30, digits = 6, algorithm = 'SHA1') {
  const key = base32Decode(secretB32);
  const safePeriod = Math.max(10, Math.min(120, Math.trunc(period || 30)));
  const safeDigits = Math.max(6, Math.min(8, Math.trunc(digits || 6)));
  const counter = Math.floor(timestampSec / safePeriod);
  const remaining = safePeriod - Math.floor(timestampSec % safePeriod);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const algo = { SHA1: 'sha1', SHA256: 'sha256', SHA512: 'sha512' }[String(algorithm || 'SHA1').toUpperCase()] || 'sha1';
  const hmac = crypto.createHmac(algo, key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt = hmac.readUInt32BE(offset) & 0x7fffffff;
  return {
    code: String(codeInt % (10 ** safeDigits)).padStart(safeDigits, '0'),
    remaining,
  };
}

function parseOtpAuthUri(uri) {
  const u = new URL(String(uri || '').trim());
  if (u.protocol !== 'otpauth:' || u.hostname.toLowerCase() !== 'totp') {
    throw new Error('Only otpauth://totp/ URIs are supported');
  }
  const rawLabel = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
  const secret = u.searchParams.get('secret') || '';
  if (!secret) throw new Error('Missing secret in otpauth URI');
  let issuer = u.searchParams.get('issuer') || '';
  let label = rawLabel;
  if (rawLabel.includes(':')) {
    const [p, rest] = rawLabel.split(':', 2);
    if (!issuer) issuer = p.trim();
    label = rest.trim();
  }
  const digits = Math.max(6, Math.min(8, parseInt(u.searchParams.get('digits') || '6', 10) || 6));
  const period = Math.max(10, Math.min(120, parseInt(u.searchParams.get('period') || '30', 10) || 30));
  const algorithm = (u.searchParams.get('algorithm') || 'SHA1').toUpperCase();
  return {
    label: label || issuer || 'Account',
    issuer,
    secret,
    digits,
    period,
    algorithm: ['SHA1', 'SHA256', 'SHA512'].includes(algorithm) ? algorithm : 'SHA1',
  };
}

function deriveKey(pin, salt) {
  return crypto.pbkdf2Sync(String(pin), salt, PBKDF2_ITERS, 32, 'sha256');
}

function encryptVault(pin, data) {
  const salt = crypto.randomBytes(16);
  const nonce = crypto.randomBytes(12);
  const key = deriveKey(pin, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const enc = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    kdf: 'pbkdf2-sha256',
    iterations: PBKDF2_ITERS,
    salt: salt.toString('base64'),
    nonce: nonce.toString('base64'),
    ciphertext: Buffer.concat([enc, tag]).toString('base64'),
  };
}

function decryptVault(pin, env) {
  const salt = Buffer.from(env.salt, 'base64');
  const nonce = Buffer.from(env.nonce, 'base64');
  const raw = Buffer.from(env.ciphertext, 'base64');
  const iters = Number(env.iterations || PBKDF2_ITERS);
  const key = crypto.pbkdf2Sync(String(pin), salt, iters, 32, 'sha256');
  const enc = raw.subarray(0, raw.length - 16);
  const tag = raw.subarray(raw.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  return { key, salt, data: JSON.parse(plain) };
}

class NotchServices {
  constructor(configDir, opts = {}) {
    this.configDir = configDir;
    fs.mkdirSync(configDir, { recursive: true });
    this.storePath = path.join(configDir, 'notch_store.json');
    this.shelfPath = path.join(configDir, 'notch_shelf.json');
    this.shelfFilesDir = path.join(configDir, 'shelf_files');
    this.convertedDir = path.join(configDir, 'converted');
    this.vaultPath = path.join(configDir, 'notch_vault.enc');
    this.secretsPath = path.join(configDir, 'notch_secrets.json');
    this.tradingHistoryPath = path.join(configDir, 'notch_trading_history.json');
    this.edgrapiCachePath = path.join(configDir, 'notch_edgrapi_cache.json');
    this.agentsLivePath = path.join(configDir, 'agents_live.json');
    this.reportedAgents = new Map();
    this.edgrapiAccountCache = null;
    this.edgrapiAccountCacheTs = 0;
    this.chartCache = new Map();

    this.electron = opts.electron || null;
    this.clipboardItems = [];
    this.clipboardLastSig = '';
    this.clipboardExcluded = new Set();
    this.clipboardClearTimer = null;
    this.clipboardPollTimer = null;
    this.clipboardPollerEnabled = opts.enableClipboardPoller !== false;
    this.clipboardLastAccessTs = 0;

    this.vaultKey = null;
    this.vaultSalt = null;
    this.vaultData = null;
    this.vaultFailed = 0;
    this.vaultLockedUntil = 0;

    this.prevCpu = this._sampleCpuTimes();
    this.systemHistory = [];
    this.systemCache = null;
    this.systemCacheTs = 0;
    this.pingMs = null;
    this.pingTs = 0;
    this.gpuCache = null;
    this.gpuTs = 0;
    this.privacyCache = { mic: false, camera: false, screen: false };
    this.privacyTs = 0;
    this.weatherCache = new Map();
    this.downloadTokens = new Map();

    if (this.clipboardPollerEnabled && this.electron?.clipboard && process.platform !== 'darwin') {
      this._startClipboardPoller();
    }
  }

  destroy() {
    if (this.clipboardPollTimer) {
      clearInterval(this.clipboardPollTimer);
      this.clipboardPollTimer = null;
    }
    if (this.clipboardClearTimer) {
      clearTimeout(this.clipboardClearTimer);
      this.clipboardClearTimer = null;
    }
  }

  // ── Store ───────────────────────────────────────────────────────────────
  getStore(key) {
    if (!ALLOWED_STORE_KEYS.has(key)) throw new Error(`Unsupported store key: ${key}`);
    const all = readJson(this.storePath, {});
    return all[key] ?? null;
  }

  setStore(key, value) {
    if (!ALLOWED_STORE_KEYS.has(key)) throw new Error(`Unsupported store key: ${key}`);
    const all = readJson(this.storePath, {});
    all[key] = value;
    atomicWriteJson(this.storePath, all);
    return value;
  }

  // ── System Telemetry ────────────────────────────────────────────────────
  _sampleCpuTimes() {
    const cpus = os.cpus() || [];
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      for (const k of Object.keys(c.times)) total += c.times[k];
      idle += c.times.idle;
    }
    return { idle, total, model: cpus[0]?.model || 'CPU' };
  }

  async _probePing() {
    if (Date.now() - this.pingTs < 3000) return this.pingMs;
    this.pingTs = Date.now();
    this.pingMs = await new Promise(resolve => {
      const start = Date.now();
      const sock = net.createConnection({ host: '1.1.1.1', port: 443 });
      sock.setTimeout(600);
      sock.on('connect', () => {
        const ms = Date.now() - start;
        sock.destroy();
        resolve(ms);
      });
      const fail = () => {
        sock.destroy();
        resolve(null);
      };
      sock.on('timeout', fail);
      sock.on('error', fail);
    });
    return this.pingMs;
  }

  async _probeGpu() {
    if (process.platform === 'darwin') return this.gpuCache;
    if (Date.now() - this.gpuTs < 2000) return this.gpuCache;
    this.gpuTs = Date.now();
    const res = await execFileAsync('nvidia-smi', [
      '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu',
      '--format=csv,noheader,nounits',
    ], 1200);
    if (!res.ok || !res.stdout.trim()) return this.gpuCache;
    const parts = res.stdout.trim().split(/\r?\n/)[0].split(',').map(s => s.trim());
    if (parts.length >= 4) {
      this.gpuCache = {
        name: parts[0],
        utilPct: Number(parts[1]) || 0,
        vramUsedMb: Number(parts[2]) || 0,
        vramTotalMb: Number(parts[3]) || 0,
        tempC: parts[4] ? Number(parts[4]) : null,
      };
    }
    return this.gpuCache;
  }

  async getSystemStats() {
    if (this.systemCache && Date.now() - this.systemCacheTs < 1000) return this.systemCache;
    const cur = this._sampleCpuTimes();
    const dt = Math.max(1, cur.total - this.prevCpu.total);
    const di = Math.max(0, cur.idle - this.prevCpu.idle);
    const cpuPct = Math.round(Math.max(0, Math.min(100, (1 - di / dt) * 100)) * 10) / 10;
    this.prevCpu = cur;
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const ramUsedGb = Math.round(((totalMem - freeMem) / (1024 ** 3)) * 10) / 10;
    const ramTotalGb = Math.round((totalMem / (1024 ** 3)) * 10) / 10;
    const ramPct = Math.round(((totalMem - freeMem) / Math.max(1, totalMem)) * 1000) / 10;
    const [gpu, ping] = await Promise.all([this._probeGpu(), this._probePing()]);
    const point = { t: Date.now(), cpu: cpuPct, ram: ramPct, gpu: gpu ? gpu.utilPct : 0, ping };
    this.systemHistory.push(point);
    if (this.systemHistory.length > HISTORY_MAX) this.systemHistory.shift();
    this.systemCache = {
      cpuName: cur.model.slice(0, 60),
      cpuPct,
      ramUsedGb,
      ramTotalGb,
      ramPct,
      gpu,
      pingMs: ping,
      fps: null,
      fullscreen: false,
      history: [...this.systemHistory],
    };
    this.systemCacheTs = Date.now();
    return this.systemCache;
  }

  // ── Privacy Dots ────────────────────────────────────────────────────────
  async getPrivacyStatus() {
    if (Date.now() - this.privacyTs < 2000) return { ...this.privacyCache };
    this.privacyTs = Date.now();
    if (process.platform === 'win32') {
      const ps = `
$mic = (Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone' -Recurse -ErrorAction SilentlyContinue | Get-ItemProperty -ErrorAction SilentlyContinue | Where-Object { $_.LastUsedTimeStop -eq 0 -and $_.LastUsedTimeStart -gt 0 }).Count -gt 0
$cam = (Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam' -Recurse -ErrorAction SilentlyContinue | Get-ItemProperty -ErrorAction SilentlyContinue | Where-Object { $_.LastUsedTimeStop -eq 0 -and $_.LastUsedTimeStart -gt 0 }).Count -gt 0
$scr = (Get-Process -Name obs64,obs32,Bandicam,ShareX -ErrorAction SilentlyContinue).Count -gt 0
@{mic=$mic;camera=$cam;screen=$scr} | ConvertTo-Json -Compress
`;
      const res = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 2000);
      if (res.ok && res.stdout.trim()) {
        try {
          const parsed = JSON.parse(res.stdout.trim());
          this.privacyCache = {
            mic: Boolean(parsed.mic),
            camera: Boolean(parsed.camera),
            screen: Boolean(parsed.screen),
          };
        } catch { /* ignore */ }
      }
    }
    return { ...this.privacyCache };
  }

  // ── Controls & Mixer ────────────────────────────────────────────────────
  async getFocusState() { return { supported: false, active: false, kind: 'dnd' }; }
  async setFocusState(active) { return { supported: false, active: Boolean(active), kind: 'dnd' }; }
  async getSystemVolume() { return { supported: false, level: 1, muted: false }; }
  async setSystemVolume() { return { supported: false, level: 1, muted: false }; }
  async listMixerApps() { return { system: await this.getSystemVolume(), apps: [] }; }
  async setMixerApp() { return this.listMixerApps(); }

  async focusPlayingApp(source = '', title = '') {
    if (process.platform !== 'win32') return false;
    const hint = (title || source || 'Spotify').replace(/'/g, "''");
    const ps = `$p = Get-Process | Where-Object { $_.MainWindowTitle -like '*${hint}*' -or $_.ProcessName -like '*${hint}*' } | Select-Object -First 1; if ($p) { $ws = New-Object -ComObject WScript.Shell; $ws.AppActivate($p.Id) | Out-Null; 'OK' }`;
    const res = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 1500);
    return res.stdout.includes('OK');
  }

  // ── Clipboard (In-Memory Only) ──────────────────────────────────────────
  _sampleClipboardOnce() {
    try {
      const cb = this.electron?.clipboard;
      if (!cb) return;
      // Check availableFormats() first so we never trigger macOS NSPasteboard
      // image/public.png materialization unless an image format is actually present.
      const formats = typeof cb.availableFormats === 'function' ? cb.availableFormats() : null;
      const hasText = !formats || formats.some(f => /^text\/(plain|unicode|html|uri-list)/i.test(f));
      if (hasText) {
        const text = cb.readText();
        if (text && text.trim()) {
          const trimmed = text.trim();
          const kind = URL_RE.test(trimmed) ? 'link' : 'text';
          this._recordClipboard(kind, text, trimmed.slice(0, 260));
          return;
        }
      }
      const hasImage = !formats || formats.some(f => /^image\//i.test(f));
      if (hasImage && typeof cb.readImage === 'function') {
        const img = cb.readImage();
        if (img && !img.isEmpty()) {
          const buf = img.resize({ width: Math.min(320, img.getSize().width) }).toPNG();
          const sig = crypto.createHash('sha1').update(buf).digest('hex');
          this._recordClipboard('image', sig, `data:image/png;base64,${buf.toString('base64')}`);
        }
      }
    } catch { /* ignore */ }
  }

  _startClipboardPoller() {
    if (this.clipboardPollTimer) return;
    this.clipboardPollTimer = setInterval(() => {
      // On macOS, pause background polling after 60s of clipboard UI inactivity
      // to eliminate idle NSPasteboard wakeups and privacy churn.
      if (process.platform === 'darwin' && Date.now() - this.clipboardLastAccessTs > 60000) {
        clearInterval(this.clipboardPollTimer);
        this.clipboardPollTimer = null;
        return;
      }
      this._sampleClipboardOnce();
    }, process.platform === 'darwin' ? 3000 : 1500);
  }

  _recordClipboard(kind, content, preview) {
    const hash = crypto.createHash('sha256').update(`${kind}:${content}`).digest('hex');
    const textHash = crypto.createHash('sha256').update(content).digest('hex');
    if (hash === this.clipboardLastSig) return;
    this.clipboardLastSig = hash;
    if (this.clipboardExcluded.has(textHash)) return;
    this.clipboardItems = this.clipboardItems.filter(x => x.hash !== hash);
    this.clipboardItems.unshift({
      id: crypto.randomBytes(6).toString('hex'),
      kind,
      content: kind === 'image' ? '[Image]' : content,
      preview,
      hash,
      size: content.length,
      createdAt: Date.now(),
    });
    if (this.clipboardItems.length > CLIPBOARD_MAX_ITEMS) this.clipboardItems.length = CLIPBOARD_MAX_ITEMS;
  }

  _copySecret(secret) {
    const textHash = crypto.createHash('sha256').update(secret).digest('hex');
    this.clipboardExcluded.add(textHash);
    if (this.clipboardClearTimer) clearTimeout(this.clipboardClearTimer);
    if (this.electron?.clipboard) {
      this.electron.clipboard.writeText(secret);
      this.clipboardClearTimer = setTimeout(() => {
        try {
          const cur = this.electron.clipboard.readText();
          if (cur && crypto.createHash('sha256').update(cur).digest('hex') === textHash) {
            this.electron.clipboard.clear();
          }
        } catch { /* ignore */ }
      }, SECRET_CLEAR_MS);
      return true;
    }
    return false;
  }

  getClipboardItems() {
    this.clipboardLastAccessTs = Date.now();
    if (this.clipboardPollerEnabled && this.electron?.clipboard) {
      this._sampleClipboardOnce();
      if (!this.clipboardPollTimer) {
        this._startClipboardPoller();
      }
    }
    return this.clipboardItems.map(({ hash, ...rest }) => rest);
  }

  copyClipboardItem(id) {
    const item = this.clipboardItems.find(x => x.id === id);
    if (!item || item.kind === 'image' || !this.electron?.clipboard) return false;
    this.electron.clipboard.writeText(item.content);
    return true;
  }

  deleteClipboardItem(id) {
    this.clipboardItems = this.clipboardItems.filter(x => x.id !== id);
    return this.getClipboardItems();
  }

  clearClipboardItems() {
    this.clipboardItems = [];
    this.clipboardLastSig = '';
    return [];
  }

  // ── Shelf ───────────────────────────────────────────────────────────────
  getShelfItems() {
    const arr = readJson(this.shelfPath, []);
    return Array.isArray(arr) ? arr : [];
  }

  addShelfItems(paths = [], uploads = []) {
    const added = [];
    for (const rawPath of paths || []) {
      const p = path.resolve(String(rawPath));
      if (!fs.existsSync(p)) continue;
      const stat = fs.statSync(p);
      const name = path.basename(p);
      added.push({
        id: crypto.randomBytes(6).toString('hex'),
        name,
        path: p,
        kind: fileKind(name),
        size: stat.size,
        preview: null,
        addedAt: Date.now(),
      });
    }
    if (uploads && uploads.length) {
      fs.mkdirSync(this.shelfFilesDir, { recursive: true });
      for (const up of uploads) {
        const name = safeName(up.name, 'file');
        if (!up.dataUrl) continue;
        const buf = decodeDataUrl(up.dataUrl);
        const dest = path.join(this.shelfFilesDir, `${crypto.randomBytes(4).toString('hex')}_${name}`);
        fs.writeFileSync(dest, buf);
        added.push({
          id: crypto.randomBytes(6).toString('hex'),
          name,
          path: dest,
          kind: fileKind(name),
          size: buf.length,
          preview: null,
          addedAt: Date.now(),
        });
      }
    }
    const existing = this.getShelfItems();
    const seen = new Set(existing.map(x => x.path));
    const merged = [...added.filter(a => !seen.has(a.path)), ...existing].slice(0, SHELF_MAX_ITEMS);
    atomicWriteJson(this.shelfPath, merged);
    return merged;
  }

  shelfAction(id, action) {
    const items = this.getShelfItems();
    if (action === 'clear') {
      atomicWriteJson(this.shelfPath, []);
      return { ok: true, items: [] };
    }
    const target = items.find(x => x.id === id);
    if (!target) return { ok: false, error: 'Item not found', items };
    if (action === 'delete') {
      const rest = items.filter(x => x.id !== id);
      atomicWriteJson(this.shelfPath, rest);
      return { ok: true, items: rest };
    }
    if (action === 'copy' && this.electron?.clipboard) {
      this.electron.clipboard.writeText(target.path);
      return { ok: true, items };
    }
    if (action === 'open' && this.electron?.shell) {
      this.electron.shell.openPath(target.path);
      return { ok: true, items };
    }
    if (action === 'reveal' && this.electron?.shell) {
      this.electron.shell.showItemInFolder(target.path);
      return { ok: true, items };
    }
    return { ok: false, error: 'Action unavailable', items };
  }

  // ── Converter ───────────────────────────────────────────────────────────
  getConvertCapabilities() {
    return {
      pillow: false,
      openpyxl: false,
      ffmpeg: true,
      targets: {
        image: ['png', 'jpg', 'webp', 'bmp', 'ico'],
        table: ['csv', 'json', 'md', 'html'],
        document: ['txt', 'md', 'html'],
        audio: ['mp3', 'wav', 'flac', 'ogg', 'm4a'],
        video: ['mp4', 'webm', 'gif', 'mp3', 'wav'],
      },
    };
  }

  resolveDownloadPath(token) {
    const p = this.downloadTokens.get(token);
    return p && fs.existsSync(p) ? p : null;
  }

  async convertFile(targetFormat, filePath = null, upload = null) {
    const fmt = String(targetFormat || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!fmt) throw new Error('Missing target format');
    fs.mkdirSync(this.convertedDir, { recursive: true });
    let srcPath = filePath;
    let tempIn = null;
    let stem = 'converted';
    try {
      if (upload && upload.dataUrl) {
        const name = safeName(upload.name, 'input');
        stem = path.parse(name).name || 'converted';
        tempIn = path.join(os.tmpdir(), `verse_conv_${crypto.randomBytes(6).toString('hex')}${path.extname(name)}`);
        fs.writeFileSync(tempIn, decodeDataUrl(upload.dataUrl));
        srcPath = tempIn;
      } else if (srcPath && fs.existsSync(srcPath)) {
        stem = path.parse(srcPath).name || 'converted';
      } else {
        throw new Error('Source file missing');
      }
      let outName = `${safeName(stem, 'converted')}.${fmt}`;
      let outPath = path.join(this.convertedDir, outName);
      let idx = 1;
      while (fs.existsSync(outPath)) {
        outName = `${safeName(stem, 'converted')}_${idx}.${fmt}`;
        outPath = path.join(this.convertedDir, outName);
        idx += 1;
      }
      const kind = fileKind(srcPath);
      if (kind === 'table' || kind === 'document') {
        const raw = fs.readFileSync(srcPath, 'utf8');
        if (fmt === 'json' && path.extname(srcPath).toLowerCase() === '.csv') {
          const lines = raw.split(/\r?\n/).filter(Boolean).map(l => l.split(','));
          const hdr = lines[0] || [];
          const out = lines.slice(1).map(r => Object.fromEntries(hdr.map((k, i) => [k, r[i] ?? ''])));
          fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
        } else if (fmt === 'csv' && path.extname(srcPath).toLowerCase() === '.json') {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr) && arr.length && typeof arr[0] === 'object') {
            const keys = Object.keys(arr[0]);
            const csvOut = [keys.join(','), ...arr.map(r => keys.map(k => JSON.stringify(r[k] ?? '')).join(','))].join('\n');
            fs.writeFileSync(outPath, csvOut, 'utf8');
          } else {
            fs.writeFileSync(outPath, raw, 'utf8');
          }
        } else {
          fs.writeFileSync(outPath, raw, 'utf8');
        }
      } else {
        const res = await execFileAsync('ffmpeg', ['-y', '-i', srcPath, outPath], 90000);
        if (!res.ok) throw new Error(res.stderr.slice(-240) || 'Conversion failed (ffmpeg required)');
      }
      const token = crypto.randomBytes(12).toString('hex');
      this.downloadTokens.set(token, outPath);
      return {
        ok: true,
        outputPath: outPath,
        filename: outName,
        size: fs.statSync(outPath).size,
        downloadUrl: `/api/notch/convert/download/${token}`,
      };
    } finally {
      if (tempIn && fs.existsSync(tempIn)) {
        try { fs.unlinkSync(tempIn); } catch { /* ignore */ }
      }
    }
  }

  // ── Vault ───────────────────────────────────────────────────────────────
  _saveUnlockedVault() {
    if (!this.vaultKey || !this.vaultSalt || !this.vaultData) throw new Error('Vault is locked');
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.vaultKey, nonce);
    const enc = Buffer.concat([cipher.update(JSON.stringify(this.vaultData), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    atomicWriteJson(this.vaultPath, {
      version: 1,
      kdf: 'pbkdf2-sha256',
      iterations: PBKDF2_ITERS,
      salt: this.vaultSalt.toString('base64'),
      nonce: nonce.toString('base64'),
      ciphertext: Buffer.concat([enc, tag]).toString('base64'),
    }, 0o600);
  }

  getVaultStatus() {
    const initialized = fs.existsSync(this.vaultPath);
    const unlocked = Boolean(this.vaultData && this.vaultKey);
    return {
      available: true,
      initialized,
      unlocked,
      lockedUntilMs: this.vaultLockedUntil,
      failedAttempts: this.vaultFailed,
      requirePinPasswords: unlocked ? Boolean(this.vaultData.requirePinPasswords ?? true) : true,
      requirePinTotp: unlocked ? Boolean(this.vaultData.requirePinTotp ?? true) : true,
      passwordCount: unlocked ? (this.vaultData.passwords || []).length : 0,
      totpCount: unlocked ? (this.vaultData.totp || []).length : 0,
    };
  }

  vaultSetup(pin) {
    if (!PIN_RE.test(String(pin || ''))) throw new Error('PIN must be exactly 4 digits');
    if (fs.existsSync(this.vaultPath)) throw new Error('Vault is already initialized');
    const data = { requirePinPasswords: true, requirePinTotp: true, passwords: [], totp: [] };
    const env = encryptVault(pin, data);
    atomicWriteJson(this.vaultPath, env, 0o600);
    this.vaultSalt = Buffer.from(env.salt, 'base64');
    this.vaultKey = deriveKey(pin, this.vaultSalt);
    this.vaultData = data;
    this.vaultFailed = 0;
    this.vaultLockedUntil = 0;
    return this.getVaultStatus();
  }

  vaultUnlock(pin) {
    const now = Date.now();
    if (this.vaultLockedUntil > now) {
      throw new Error(`FORBIDDEN:Vault locked for ${Math.ceil((this.vaultLockedUntil - now) / 1000)}s`);
    }
    const env = readJson(this.vaultPath, null);
    if (!env || !env.ciphertext) throw new Error('Vault not initialized');
    try {
      const dec = decryptVault(String(pin || ''), env);
      this.vaultKey = dec.key;
      this.vaultSalt = dec.salt;
      this.vaultData = dec.data;
      this.vaultFailed = 0;
      this.vaultLockedUntil = 0;
      return this.getVaultStatus();
    } catch {
      this.vaultFailed += 1;
      if (this.vaultFailed >= 5) {
        const lockS = Math.min(3600, 30 * (2 ** (this.vaultFailed - 5)));
        this.vaultLockedUntil = now + lockS * 1000;
      }
      throw new Error('FORBIDDEN:Incorrect PIN');
    }
  }

  vaultLock() {
    this.vaultKey = null;
    this.vaultSalt = null;
    this.vaultData = null;
    return this.getVaultStatus();
  }

  vaultReset() {
    this.vaultLock();
    this.vaultFailed = 0;
    this.vaultLockedUntil = 0;
    if (fs.existsSync(this.vaultPath)) fs.unlinkSync(this.vaultPath);
    return this.getVaultStatus();
  }

  vaultUpdateSettings(pin, reqPw, reqTotp, newPin) {
    this.vaultUnlock(pin);
    if (reqPw !== undefined) this.vaultData.requirePinPasswords = Boolean(reqPw);
    if (reqTotp !== undefined) this.vaultData.requirePinTotp = Boolean(reqTotp);
    if (newPin) {
      if (!PIN_RE.test(String(newPin))) throw new Error('New PIN must be exactly 4 digits');
      const env = encryptVault(newPin, this.vaultData);
      atomicWriteJson(this.vaultPath, env, 0o600);
      this.vaultSalt = Buffer.from(env.salt, 'base64');
      this.vaultKey = deriveKey(newPin, this.vaultSalt);
    } else {
      this._saveUnlockedVault();
    }
    return this.getVaultStatus();
  }

  getVaultItems() {
    if (!this.vaultData) return { locked: true, passwords: [], totp: [] };
    const passwords = (this.vaultData.passwords || []).map(({ id, name, username, updatedAt }) => ({
      id, name, username: username || '', updatedAt: updatedAt || 0,
    }));
    const totp = (this.vaultData.totp || []).map(item => {
      try {
        const { code, remaining } = computeTotp(item.secret, Date.now() / 1000, item.period, item.digits, item.algorithm);
        return { id: item.id, label: item.label, issuer: item.issuer || '', code, remaining, period: item.period || 30 };
      } catch {
        return { id: item.id, label: item.label, issuer: item.issuer || '', code: '------', remaining: 30, period: 30 };
      }
    });
    return { locked: false, passwords, totp };
  }

  vaultUpsertPassword(name, username, password, id = null) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    if (!name || !password) throw new Error('Name and password are required');
    const list = this.vaultData.passwords || (this.vaultData.passwords = []);
    if (id) {
      const target = list.find(x => x.id === id);
      if (!target) throw new Error('NOTFOUND:Password entry not found');
      Object.assign(target, { name: String(name).trim().slice(0, 80), username: String(username || '').trim().slice(0, 120), password, updatedAt: Date.now() });
    } else {
      list.unshift({ id: crypto.randomBytes(6).toString('hex'), name: String(name).trim().slice(0, 80), username: String(username || '').trim().slice(0, 120), password, updatedAt: Date.now() });
    }
    this._saveUnlockedVault();
    return this.getVaultItems();
  }

  vaultRevealPassword(id) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    const target = (this.vaultData.passwords || []).find(x => x.id === id);
    if (!target) throw new Error('NOTFOUND:Password entry not found');
    return String(target.password);
  }

  vaultCopyPassword(id, field = 'password') {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    const target = (this.vaultData.passwords || []).find(x => x.id === id);
    if (!target) throw new Error('NOTFOUND:Password entry not found');
    const val = String(field === 'username' ? target.username || '' : target.password || '');
    if (field === 'username') {
      if (this.electron?.clipboard) { this.electron.clipboard.writeText(val); return true; }
      return false;
    }
    return this._copySecret(val);
  }

  vaultDeletePassword(id) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    this.vaultData.passwords = (this.vaultData.passwords || []).filter(x => x.id !== id);
    this._saveUnlockedVault();
    return this.getVaultItems();
  }

  vaultAddTotp({ label = '', issuer = '', secret = '', otpauthUri = '' }) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    let entry;
    if (otpauthUri) {
      const p = parseOtpAuthUri(otpauthUri);
      entry = { id: crypto.randomBytes(6).toString('hex'), ...p, label: String(label).trim() || p.label, issuer: String(issuer).trim() || p.issuer };
    } else {
      entry = { id: crypto.randomBytes(6).toString('hex'), label: String(label || 'Account').trim().slice(0, 80), issuer: String(issuer || '').trim().slice(0, 80), secret: String(secret || '').toUpperCase().replace(/[\s\-]+/g, ''), digits: 6, period: 30, algorithm: 'SHA1' };
    }
    computeTotp(entry.secret, Date.now() / 1000, entry.period, entry.digits, entry.algorithm);
    (this.vaultData.totp || (this.vaultData.totp = [])).push(entry);
    this._saveUnlockedVault();
    return this.getVaultItems();
  }

  vaultCopyTotp(id) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    const item = (this.vaultData.totp || []).find(x => x.id === id);
    if (!item) throw new Error('NOTFOUND:TOTP entry not found');
    const { code } = computeTotp(item.secret, Date.now() / 1000, item.period, item.digits, item.algorithm);
    return this._copySecret(code);
  }

  vaultDeleteTotp(id) {
    if (!this.vaultData) throw new Error('FORBIDDEN:Vault is locked');
    this.vaultData.totp = (this.vaultData.totp || []).filter(x => x.id !== id);
    this._saveUnlockedVault();
    return this.getVaultItems();
  }

  // ── Secrets, Ask, Usage, Trading, Discord, Weather ─────────────────────
  _loadSecrets() { return readJson(this.secretsPath, {}); }
  _saveSecrets(s) { atomicWriteJson(this.secretsPath, s, 0o600); }

  getAskConfig() {
    const ask = this._loadSecrets().ask || {};
    const keys = ask.keys || {};
    return {
      provider: ask.provider || 'openai',
      model: ask.model || '',
      baseUrl: ask.baseUrl || '',
      effort: ask.effort || 'medium',
      hasKeys: Object.fromEntries(['openai', 'anthropic', 'openrouter', 'gemini', 'ollama', 'custom'].map(p => [p, Boolean(keys[p])])),
    };
  }

  saveAskConfig(payload) {
    const sec = this._loadSecrets();
    const ask = sec.ask || {};
    const keys = ask.keys || {};
    const prov = ['openai', 'anthropic', 'openrouter', 'gemini', 'ollama', 'custom'].includes(payload.provider) ? payload.provider : (ask.provider || 'openai');
    ask.provider = prov;
    if (payload.model !== undefined) ask.model = String(payload.model || '').slice(0, 120);
    if (payload.baseUrl !== undefined) ask.baseUrl = String(payload.baseUrl || '').trim().slice(0, 240);
    if (['low', 'medium', 'high'].includes(payload.effort)) ask.effort = payload.effort;
    if (payload.apiKey) keys[prov] = String(payload.apiKey).trim();
    else if (payload.clearKey) delete keys[prov];
    ask.keys = keys;
    sec.ask = ask;
    this._saveSecrets(sec);
    return this.getAskConfig();
  }

  async streamAskChat(res, { messages, provider, model, baseUrl, effort }) {
    const ask = this._loadSecrets().ask || {};
    const keys = ask.keys || {};
    const prov = String(provider || ask.provider || 'openai').toLowerCase();
    const apiKey = keys[prov] || '';
    const mdl = String(model || ask.model || '').trim();
    const burl = String(baseUrl || ask.baseUrl || '').trim().replace(/\/+$/, '');
    let url = 'https://api.openai.com/v1/chat/completions';
    let headers = { 'Content-Type': 'application/json' };
    let body = { model: mdl || 'gpt-4o-mini', messages, stream: true };
    let mode = 'openai';

    if (prov === 'anthropic') {
      if (!apiKey) throw new Error('FORBIDDEN:no-key');
      mode = 'anthropic';
      url = (burl || 'https://api.anthropic.com') + '/v1/messages';
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
      body = { model: mdl || 'claude-sonnet-4-5', max_tokens: 1024, stream: true, messages };
    } else if (prov === 'gemini') {
      if (!apiKey) throw new Error('FORBIDDEN:no-key');
      mode = 'gemini';
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl || 'gemini-2.5-flash')}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
      body = { contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })) };
    } else if (prov === 'ollama') {
      url = (burl || 'http://127.0.0.1:11434') + '/v1/chat/completions';
      body = { model: mdl || 'llama3.2', messages, stream: true };
    } else {
      if (prov !== 'custom' && !apiKey) throw new Error('FORBIDDEN:no-key');
      if (prov === 'openrouter') url = 'https://openrouter.ai/api/v1/chat/completions';
      else if (prov === 'custom') url = burl.endsWith('/chat/completions') ? burl : `${burl}/v1/chat/completions`;
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      if (prov === 'openai' && (mdl.startsWith('o1') || mdl.startsWith('o3') || mdl.startsWith('o4'))) {
        body.reasoning_effort = effort || ask.effort || 'medium';
      }
    }

    const upstream = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!upstream.ok || !upstream.body) {
      throw new Error(`Upstream HTTP ${upstream.status}`);
    }
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          let delta = '';
          if (mode === 'anthropic' && obj.type === 'content_block_delta') delta = obj.delta?.text || '';
          else if (mode === 'gemini') delta = obj.candidates?.[0]?.content?.parts?.[0]?.text || '';
          else delta = obj.choices?.[0]?.delta?.content || '';
          if (delta) res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        } catch { /* ignore */ }
      }
    }
    res.write('data: {"done": true}\n\n');
  }

  // ── Live AI Agents Monitor & Focus Launcher ─────────────────────────────
  async getRunningAgents() {
    const AGENT_SPECS = [
      { key: 'antigravity', name: 'Antigravity', tokens: ['antigravity-app', '/opt/antigravity/', 'override_ide_name antigravity', 'antigravity'], appNames: ['Antigravity'], helpers: ['--type=renderer', '--type=gpu-process', '--type=zygote', '--type=utility', 'sidecar_sdk', 'mcp_entry'], exclude: ['aurastage', 'verse', 'notch_services', 'bridge_server', 'grep '] },
      { key: 'hermes', name: 'Hermes Agent', tokens: ['hermes-agent', '/.hermes/', 'hermes'], appNames: ['Hermes'], helpers: ['mcp-server-'], exclude: ['aurastage', 'obsidian', 'grep '] },
      { key: 'claude', name: 'Claude Code', tokens: ['@anthropic-ai/claude-code', '/bin/claude', 'claude-code', 'claude.exe', 'claude '], appNames: ['Claude'], helpers: [], exclude: ['grep '] },
      { key: 'codex', name: 'Codex CLI', tokens: ['@openai/codex', '/bin/codex', 'codex.exe', 'codex '], appNames: ['Codex'], helpers: [], exclude: ['grep '] },
      { key: 'gemini', name: 'Gemini CLI', tokens: ['@google/gemini-cli', '/bin/gemini', 'gemini-cli'], appNames: ['Gemini CLI'], helpers: [], exclude: ['chrome', 'brave', 'firefox', 'language_server', 'antigravity', 'grep '] },
      { key: 'opencode', name: 'OpenCode', tokens: ['/.opencode/', '/bin/opencode', 'opencode serve', 'opencode.exe', 'opencode '], appNames: ['OpenCode'], helpers: [], exclude: ['grep '] },
      { key: 'cursor', name: 'Cursor', tokens: ['/cursor/', 'cursor.exe', 'cursor.app', 'cursor '], appNames: ['Cursor'], helpers: ['--type=renderer', '--type=gpu-process', '--type=zygote', '--type=utility'], exclude: ['grep ', 'cursor-theme'] },
      { key: 'aider', name: 'Aider', tokens: ['/bin/aider', 'aider-chat', 'python -m aider'], appNames: ['Aider'], helpers: [], exclude: ['grep '] },
      { key: 'ollama', name: 'Ollama', tokens: ['/bin/ollama', 'ollama.exe', 'ollama serve', 'ollama run'], appNames: ['Ollama'], helpers: [], exclude: ['grep '] },
    ];
    const now = Date.now();
    const procs = [];

    if (process.platform === 'win32') {
      const psScript = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,WorkingSetSize | ConvertTo-Json -Compress';
      const r = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], 2500);
      if (r.ok && r.stdout.trim()) {
        try {
          const parsed = JSON.parse(r.stdout.trim());
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          for (const row of rows) {
            if (!row) continue;
            procs.push({
              pid: Number(row.ProcessId || 0),
              ppid: Number(row.ParentProcessId || 0),
              comm: String(row.Name || ''),
              args: String(row.CommandLine || row.Name || ''),
              cpuPct: 0,
              memoryMb: Number(row.WorkingSetSize || 0) / (1024 * 1024),
              uptimeS: 0,
            });
          }
        } catch { /* ignore */ }
      }
    } else {
      const r = await execFileAsync('ps', ['-eo', 'pid,ppid,pcpu,rss,etimes,comm,args'], 2000);
      if (r.ok && r.stdout) {
        for (const line of r.stdout.split('\n').slice(1)) {
          const m = line.trim().match(/^(\d+)\s+(\d+)\s+([0-9.]+)\s+(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/);
          if (!m) continue;
          procs.push({
            pid: Number(m[1]),
            ppid: Number(m[2]),
            cpuPct: Number(m[3]),
            memoryMb: Number(m[4]) / 1024,
            uptimeS: Number(m[5]),
            comm: m[6],
            args: m[7] || m[6],
          });
        }
      }
    }

    const fmtUptime = (sec) => {
      const s = Math.max(0, Math.floor(sec || 0));
      if (!s) return '';
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      if (m < 60) return m < 10 ? `${m}m ${s % 60}s` : `${m}m`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}h ${m % 60}m`;
      return `${Math.floor(h / 24)}d ${h % 24}h`;
    };

    const grouped = new Map();
    for (const p of procs) {
      if (!p.pid) continue;
      const cl = (p.comm || '').toLowerCase();
      const al = (p.args || '').toLowerCase();
      if (al.includes('aurastage') || al.includes('bridge.js') || al.includes('notch-services.js') || al.includes('aurastaged')) continue;
      if (['sh', 'bash', 'zsh', 'fish', 'grep', 'rg', 'ps'].includes(cl)) continue;
      let hit = null;
      let isHelper = false;
      for (const spec of AGENT_SPECS) {
        if (spec.exclude.some(ex => al.includes(ex))) continue;
        const matched = spec.tokens.some(tok => {
          if (tok === cl || al.includes(tok)) {
            if (!tok.includes(' ') && !tok.includes('/') && !tok.includes('.')) {
              const re = new RegExp(`(?:^|[\\s/_-])${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[\\s/_-.:])`);
              return cl.startsWith(tok) || re.test(al);
            }
            return true;
          }
          return false;
        });
        if (matched) {
          hit = spec;
          isHelper = spec.helpers.some(h => al.includes(h)) || cl.includes('mcp-server');
          break;
        }
      }
      if (!hit) continue;
      let g = grouped.get(hit.key);
      if (!g) {
        g = { key: hit.key, name: hit.name, primaryPid: p.pid, primaryIsHelper: isHelper, primaryUptime: p.uptimeS, processCount: 0, cpuPct: 0, memoryMb: 0, uptimeS: p.uptimeS, cmdHint: p.args };
        grouped.set(hit.key, g);
      }
      g.processCount += 1;
      g.cpuPct += p.cpuPct;
      g.memoryMb += p.memoryMb;
      if (p.uptimeS > g.uptimeS) g.uptimeS = p.uptimeS;
      if ((g.primaryIsHelper && !isHelper) || (g.primaryIsHelper === isHelper && p.uptimeS > g.primaryUptime)) {
        g.primaryPid = p.pid;
        g.primaryIsHelper = isHelper;
        g.primaryUptime = p.uptimeS;
        g.cmdHint = p.args;
      }
    }

    const ttlMs = 300000;
    const reported = new Map();
    for (const [k, v] of this.reportedAgents.entries()) {
      if (now - (v.updatedAt || 0) > ttlMs) this.reportedAgents.delete(k);
      else reported.set(k, v);
    }
    if (fs.existsSync(this.agentsLivePath)) {
      const raw = readJson(this.agentsLivePath, null);
      const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.agents) ? raw.agents : (raw && typeof raw === 'object' ? Object.values(raw) : []));
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rid = String(item.id || item.agent || '').trim().slice(0, 80);
        if (!rid) continue;
        const updatedAt = Number(item.updatedAt || now);
        if (updatedAt > 0 && (now - updatedAt) > ttlMs) continue;
        if (!reported.has(rid) || updatedAt >= Number(reported.get(rid)?.updatedAt || 0)) {
          reported.set(rid, this._normalizeReportedAgent(item, updatedAt));
        }
      }
    }

    const results = [];
    const matchedRepKeys = new Set();
    for (const [key, g] of grouped.entries()) {
      const rep = [...reported.values()].find(r => r.agent === key);
      if (rep) matchedRepKeys.add(rep.id);
      const cpuVal = Math.round(g.cpuPct * 10) / 10;
      const summary = (rep && rep.summary) || (rep && rep.windowTitle) || (String(g.cmdHint || '').toLowerCase().includes('serve') ? 'Background service active' : 'Running locally');
      results.push({
        id: `${key}:${g.primaryPid}`,
        agent: key,
        name: (rep && rep.name) || g.name,
        status: rep ? rep.status : (cpuVal >= 5 ? 'working' : 'running'),
        summary: String(summary).slice(0, 160),
        pid: g.primaryPid,
        processCount: g.processCount,
        cpuPct: cpuVal,
        memoryMb: Math.round(g.memoryMb),
        uptime: fmtUptime(g.uptimeS),
        windowId: null,
        windowTitle: (rep && rep.windowTitle) || '',
        canFocus: true,
        source: rep ? 'merged' : 'process',
        progress: rep ? rep.progress : null,
        cwd: (rep && rep.cwd) || '',
        url: (rep && rep.url) || '',
        updatedAt: rep ? rep.updatedAt : now,
      });
    }
    for (const rep of reported.values()) {
      if (matchedRepKeys.has(rep.id)) continue;
      results.push({
        id: rep.id,
        agent: rep.agent,
        name: rep.name,
        status: rep.status,
        summary: rep.summary || rep.windowTitle || 'Reported active',
        pid: rep.pid || null,
        processCount: rep.pid ? 1 : 0,
        cpuPct: 0,
        memoryMb: 0,
        uptime: '',
        windowId: null,
        windowTitle: rep.windowTitle || '',
        canFocus: Boolean(rep.pid || rep.url || rep.windowTitle),
        source: 'reported',
        progress: rep.progress,
        cwd: rep.cwd || '',
        url: rep.url || '',
        updatedAt: rep.updatedAt,
      });
    }
    const rank = { working: 0, waiting: 1, error: 2, running: 3, idle: 4, done: 5 };
    results.sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4) || b.cpuPct - a.cpuPct || a.name.localeCompare(b.name));
    return results;
  }

  _normalizeReportedAgent(payload, updatedAt = Date.now()) {
    const valid = new Set(['running', 'working', 'idle', 'waiting', 'done', 'error']);
    const agent = String(payload.agent || payload.id || 'custom').trim().toLowerCase().slice(0, 40);
    const id = String(payload.id || `reported:${agent}`).trim().slice(0, 80);
    const status = valid.has(String(payload.status || '').toLowerCase()) ? String(payload.status).toLowerCase() : 'working';
    let progress = null;
    if (payload.progress !== undefined && payload.progress !== null && Number.isFinite(Number(payload.progress))) {
      progress = Math.max(0, Math.min(100, Math.round(Number(payload.progress))));
    }
    const pid = Number.isInteger(Number(payload.pid)) && Number(payload.pid) > 0 ? Number(payload.pid) : null;
    const rawUrl = String(payload.url || '').trim().slice(0, 400);
    const safeUrl = /^(https?|antigravity):\/\/\S+$/i.test(rawUrl) ? rawUrl : '';
    return {
      id,
      agent,
      name: String(payload.name || agent).trim().slice(0, 60),
      status,
      summary: String(payload.summary || payload.task || '').trim().slice(0, 160),
      progress,
      pid,
      windowTitle: String(payload.windowTitle || '').trim().slice(0, 120),
      cwd: String(payload.cwd || '').trim().slice(0, 200),
      url: safeUrl,
      updatedAt: Number(updatedAt || Date.now()),
    };
  }

  async reportAgent(payload = {}) {
    if (payload.clear) {
      const id = String(payload.id || payload.agent || '').trim();
      if (id) {
        this.reportedAgents.delete(id);
        this.reportedAgents.delete(`reported:${id}`);
      } else {
        this.reportedAgents.clear();
      }
      return { cleared: true, agents: await this.getRunningAgents() };
    }
    const entry = this._normalizeReportedAgent(payload);
    this.reportedAgents.set(entry.id, entry);
    return { entry, agents: await this.getRunningAgents() };
  }

  async focusAgent(payload = {}) {
    const pid = Number.isInteger(Number(payload.pid)) && Number(payload.pid) > 0 ? Number(payload.pid) : null;
    const agent = String(payload.agent || '').trim().toLowerCase();
    const title = String(payload.windowTitle || '').trim();
    const rawUrl = String(payload.url || '').trim();

    if (process.platform === 'darwin') {
      if (pid) {
        const r = await execFileAsync('osascript', ['-e', `tell application "System Events" to set frontmost of first process whose unix id is ${pid} to true`], 1200);
        if (r.ok) return { focused: true, method: 'osascript_pid' };
      }
      const appName = agent === 'antigravity' ? 'Antigravity' : agent === 'cursor' ? 'Cursor' : agent === 'claude' ? 'Claude' : (title || agent);
      if (appName) {
        const safe = appName.replace(/"/g, '');
        const r = await execFileAsync('osascript', ['-e', `tell application "${safe}" to activate`], 1200);
        if (r.ok) return { focused: true, method: 'osascript_app' };
      }
    } else if (process.platform === 'win32') {
      const target = pid ? String(pid) : (title || agent).replace(/'/g, '');
      if (target) {
        const arg = pid ? pid : `'${target}'`;
        const r = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(New-Object -ComObject WScript.Shell).AppActivate(${arg})`], 1500);
        if (r.ok && /true/i.test(r.stdout)) return { focused: true, method: 'win32_activate' };
      }
    } else {
      const wid = String(payload.windowId || '').trim();
      if (/^0x[0-9a-fA-F]+$/.test(wid)) {
        const r = await execFileAsync('wmctrl', ['-ia', wid], 900);
        if (r.ok) return { focused: true, method: 'wmctrl' };
      }
      if (await this.focusPlayingApp(agent, title)) return { focused: true, method: 'wm_hint' };
    }

    if (rawUrl && /^(https?|antigravity):\/\/\S+$/i.test(rawUrl) && this.electron?.shell?.openExternal) {
      try {
        await this.electron.shell.openExternal(rawUrl);
        return { focused: true, method: 'url' };
      } catch { /* ignore */ }
    }
    return { focused: false, method: 'none' };
  }

  _detectTradingProvider(tr) {
    const apiKey = String((tr && tr.apiKey) || '').trim();
    if (apiKey.startsWith('edgr_')) return 'edgrapi';
    const prov = String((tr && tr.provider) || '').toLowerCase();
    return (prov === 'edgrapi' || prov === 'trading212') ? prov : 'trading212';
  }

  _loadEdgrapiCache() {
    const raw = readJson(this.edgrapiCachePath, {});
    if (!raw || typeof raw !== 'object') return { lastView: 'congress', lastTicker: '', entries: {} };
    const entries = raw.entries && typeof raw.entries === 'object' ? raw.entries : {};
    const lastView = EDGRAPI_VIEWS.includes(raw.lastView) ? raw.lastView : 'congress';
    return { lastView, lastTicker: String(raw.lastTicker || ''), entries };
  }

  _saveEdgrapiCache(cache) {
    const entries = cache.entries && typeof cache.entries === 'object' ? cache.entries : {};
    const keys = Object.keys(entries);
    if (keys.length > EDGRAPI_MAX_CACHE_ENTRIES) {
      keys.sort((a, b) => Number(entries[a]?.fetchedAt || 0) - Number(entries[b]?.fetchedAt || 0));
      const trimmed = {};
      for (const k of keys.slice(-EDGRAPI_MAX_CACHE_ENTRIES)) trimmed[k] = entries[k];
      cache.entries = trimmed;
    }
    atomicWriteJson(this.edgrapiCachePath, cache);
  }

  async _edgrapiRequest(endpoint, apiKey) {
    const res = await fetch(`${EDGRAPI_BASE_URL}${endpoint}`, {
      method: 'GET',
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
        'User-Agent': 'Verse-Desktop/1.3',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) throw new Error('Invalid Edgrapi API key');
      if (res.status === 402) throw new Error('Edgrapi credits exhausted');
      if (res.status === 404) throw new Error('Ticker or data not found on SEC EDGAR');
      if (res.status === 429) throw new Error('Edgrapi rate limit reached — retry shortly');
      throw new Error(`Edgrapi HTTP ${res.status}`);
    }
    const data = await res.json();
    const costRaw = res.headers.get('x-credits-cost');
    const remRaw = res.headers.get('x-credits-remaining');
    return {
      data,
      cost: costRaw !== null && Number.isFinite(Number(costRaw)) ? Number(costRaw) : null,
      remaining: remRaw !== null && Number.isFinite(Number(remRaw)) ? Number(remRaw) : null,
    };
  }

  async _getEdgrapiAccount(apiKey, force = false) {
    if (!force && this.edgrapiAccountCache && (Date.now() - this.edgrapiAccountCacheTs) < EDGRAPI_ACCOUNT_TTL_MS) {
      return { ...this.edgrapiAccountCache };
    }
    const { data } = await this._edgrapiRequest('/v1/account', apiKey);
    const account = {
      creditsRemaining: Number(data?.credits_remaining || 0),
      creditsGranted: Number(data?.credits_granted || 0),
      plan: String(data?.plan || 'free'),
    };
    this.edgrapiAccountCache = { ...account };
    this.edgrapiAccountCacheTs = Date.now();
    return account;
  }

  getTradingConfig() {
    const tr = this._loadSecrets().trading || {};
    return {
      configured: Boolean(tr.apiKey),
      provider: this._detectTradingProvider(tr),
      mode: tr.mode === 'live' ? 'live' : 'demo',
    };
  }

  saveTradingConfig(payload) {
    const sec = this._loadSecrets();
    if (payload.clear) {
      delete sec.trading;
      this.edgrapiAccountCache = null;
      this.edgrapiAccountCacheTs = 0;
      try { if (fs.existsSync(this.edgrapiCachePath)) fs.unlinkSync(this.edgrapiCachePath); } catch {}
    } else {
      const tr = sec.trading || {};
      const prevKey = String(tr.apiKey || '').trim();
      const newKey = payload.apiKey ? String(payload.apiKey).trim() : prevKey;
      if (payload.apiKey) tr.apiKey = newKey;
      const rawProv = String(payload.provider || '').toLowerCase();
      let provider = 'trading212';
      if (newKey.startsWith('edgr_')) provider = 'edgrapi';
      else if (rawProv === 'edgrapi' || rawProv === 'trading212') provider = rawProv;
      else if (tr.provider === 'edgrapi' || tr.provider === 'trading212') provider = tr.provider;
      tr.provider = provider;
      const mode = String(payload.mode || tr.mode || (provider === 'edgrapi' ? 'live' : 'demo')).toLowerCase();
      tr.mode = mode === 'live' ? 'live' : 'demo';
      if (payload.apiSecret !== undefined) tr.apiSecret = String(payload.apiSecret).trim();
      sec.trading = tr;
      if (newKey !== prevKey) {
        this.edgrapiAccountCache = null;
        this.edgrapiAccountCacheTs = 0;
      }
    }
    this._saveSecrets(sec);
    return this.getTradingConfig();
  }

  async getTradingSummary() {
    const tr = this._loadSecrets().trading || {};
    const apiKey = String(tr.apiKey || '').trim();
    const provider = this._detectTradingProvider(tr);
    if (provider === 'edgrapi') {
      if (!apiKey) {
        return { configured: false, provider: 'edgrapi', mode: 'live', currency: 'USD', total: 0, invested: 0, free: 0, ppl: 0, pplPct: 0, positions: [], history: [], edgrapi: null, error: null };
      }
      let account = null;
      let error = null;
      try {
        account = await this._getEdgrapiAccount(apiKey);
      } catch (err) {
        error = String(err.message || err).slice(0, 180);
      }
      const cache = this._loadEdgrapiCache();
      return {
        configured: true,
        provider: 'edgrapi',
        mode: 'live',
        currency: 'USD',
        total: 0,
        invested: 0,
        free: 0,
        ppl: 0,
        pplPct: 0,
        positions: [],
        history: [],
        edgrapi: {
          account,
          lastView: cache.lastView,
          lastTicker: cache.lastTicker,
          entries: cache.entries,
        },
        error,
      };
    }

    const mode = tr.mode === 'live' ? 'live' : 'demo';
    let history = readJson(this.tradingHistoryPath, []);
    if (!Array.isArray(history)) history = [];
    if (!apiKey) {
      return { configured: false, provider: 'trading212', mode, currency: 'USD', total: 0, invested: 0, free: 0, ppl: 0, pplPct: 0, positions: [], history, error: null };
    }
    const host = mode === 'live' ? 'live.trading212.com' : 'demo.trading212.com';
    const headers = { Accept: 'application/json' };
    headers.Authorization = tr.apiSecret ? `Basic ${Buffer.from(`${apiKey}:${tr.apiSecret}`).toString('base64')}` : apiKey;
    try {
      const [cashRes, posRes] = await Promise.all([
        fetch(`https://${host}/api/v0/equity/account/cash`, { headers }),
        fetch(`https://${host}/api/v0/equity/portfolio`, { headers }),
      ]);
      const cash = await cashRes.json();
      const posRaw = await posRes.json();
      const total = Number(cash.total || 0);
      const invested = Number(cash.invested || 0);
      const free = Number(cash.free || 0);
      const ppl = Number(cash.ppl || 0);
      const pplPct = invested > 0 ? (ppl / invested) * 100 : 0;
      const positions = (Array.isArray(posRaw) ? posRaw : []).map(p => ({
        ticker: String(p.ticker || ''),
        quantity: Number(p.quantity || 0),
        averagePrice: Number(p.averagePrice || 0),
        currentPrice: Number(p.currentPrice || 0),
        ppl: Number(p.ppl || 0),
      })).sort((a, b) => Math.abs(b.ppl) - Math.abs(a.ppl)).slice(0, 12);
      history.push({ t: Date.now(), total: Math.round(total * 100) / 100 });
      history = history.slice(-TRADING_HISTORY_MAX);
      atomicWriteJson(this.tradingHistoryPath, history);
      return { configured: true, provider: 'trading212', mode, currency: 'USD', total, invested, free, ppl, pplPct: Math.round(pplPct * 100) / 100, positions, history, error: null };
    } catch (err) {
      return { configured: true, provider: 'trading212', mode, currency: 'USD', total: 0, invested: 0, free: 0, ppl: 0, pplPct: 0, positions: [], history, error: String(err.message || err).slice(0, 180) };
    }
  }

  async queryEdgrapi(view, ticker = '', force = false) {
    const viewKey = String(view || '').trim().toLowerCase();
    if (!EDGRAPI_VIEWS.includes(viewKey)) throw new Error('Unsupported Edgrapi view');
    const cleanTicker = String(ticker || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
    if (viewKey === 'ticker' && !cleanTicker) throw new Error('Enter a stock ticker (e.g. AAPL, NVDA)');

    const tr = this._loadSecrets().trading || {};
    const apiKey = String(tr.apiKey || '').trim();
    if (!apiKey || this._detectTradingProvider(tr) !== 'edgrapi') {
      throw new Error('Edgrapi API key not configured');
    }

    const cacheKey = `${viewKey}:${cleanTicker || 'MARKET'}`;
    const ttlMs = EDGRAPI_VIEW_TTL_MS[viewKey];
    const cache = this._loadEdgrapiCache();
    const cached = cache.entries[cacheKey];
    if (!force && cached && typeof cached === 'object' && (Date.now() - Number(cached.fetchedAt || 0)) < ttlMs) {
      cache.lastView = viewKey;
      cache.lastTicker = cleanTicker;
      this._saveEdgrapiCache(cache);
      let account = this.edgrapiAccountCache ? { ...this.edgrapiAccountCache } : null;
      if (!account) {
        try { account = await this._getEdgrapiAccount(apiKey); } catch {}
      }
      return { ...cached, cached: true, account };
    }

    let totalCost = 0;
    let lastRemaining = null;
    const track = (r) => {
      if (r.cost !== null) totalCost += r.cost;
      if (r.remaining !== null) lastRemaining = r.remaining;
    };
    const qTicker = encodeURIComponent(cleanTicker);
    let data = {};

    if (viewKey === 'congress') {
      const ep = cleanTicker ? `/v1/congress/${qTicker}?limit=15` : '/v1/congress?limit=15';
      const r = await this._edgrapiRequest(ep, apiKey);
      track(r);
      const list = Array.isArray(r.data?.trades) ? r.data.trades : [];
      data = {
        trades: list.filter(Boolean).map(t => ({
          member: String(t.member || ''),
          stateDistrict: String(t.state_district || ''),
          ticker: String(t.ticker || ''),
          action: String(t.action || '').toLowerCase(),
          amountLow: t.amount_low != null ? Number(t.amount_low) : null,
          amountHigh: t.amount_high != null ? Number(t.amount_high) : null,
          transactionDate: String(t.transaction_date || ''),
          disclosedDate: String(t.disclosed_date || ''),
          owner: String(t.owner || ''),
          url: t.disclosure_url || null,
        })),
      };
    } else if (viewKey === 'insider') {
      const items = [];
      if (cleanTicker) {
        const r = await this._edgrapiRequest(`/v1/insider/${qTicker}?limit=10`, apiKey);
        track(r);
        const filings = Array.isArray(r.data?.filings) ? r.data.filings : [];
        for (const f of filings) {
          const txs = Array.isArray(f?.transactions) ? f.transactions : [];
          for (const tx of txs) {
            items.push({
              ticker: String(r.data?.ticker || cleanTicker),
              owner: String(f.owner || ''),
              role: String(f.officer_title || ''),
              code: String(tx.code || ''),
              shares: tx.shares != null ? Number(tx.shares) : null,
              price: tx.price != null ? Number(tx.price) : null,
              value: tx.value != null ? Number(tx.value) : null,
              filed: String(f.filed || ''),
              plan10b51: Boolean(tx.plan_10b5_1),
              url: f.url || null,
            });
            if (items.length >= 20) break;
          }
          if (items.length >= 20) break;
        }
      } else {
        const r = await this._edgrapiRequest('/v1/insider/latest?min_value=100000&limit=15', apiKey);
        track(r);
        const buys = Array.isArray(r.data?.buys) ? r.data.buys : [];
        for (const b of buys.slice(0, 20)) {
          items.push({
            ticker: String(b.ticker || ''),
            owner: String(b.owner || ''),
            role: String(b.officer_title || ''),
            code: String(b.code || 'P'),
            shares: null,
            price: null,
            value: b.value != null ? Number(b.value) : null,
            filed: String(b.filed || ''),
            plan10b51: false,
            url: b.url || null,
          });
        }
      }
      data = { items };
    } else if (viewKey === 'ticker') {
      const compRes = await this._edgrapiRequest(`/v1/company/${qTicker}`, apiKey);
      track(compRes);
      const c = compRes.data || {};
      const company = {
        ticker: String(c.ticker || cleanTicker),
        name: String(c.company || cleanTicker),
        cik: String(c.cik || ''),
        sic: String(c.sic || ''),
        exchanges: Array.isArray(c.exchanges) ? c.exchanges.filter(Boolean).map(String) : [],
        fiscalYearEnd: String(c.fiscal_year_end || ''),
      };
      let ratios = null;
      try {
        const ratRes = await this._edgrapiRequest(`/v1/ratios/${qTicker}`, apiKey);
        track(ratRes);
        const r = ratRes.data?.ratios || {};
        const ps = ratRes.data?.per_share || {};
        ratios = {
          period: String(r.period || ''),
          grossMargin: r.gross_margin ?? null,
          operatingMargin: r.operating_margin ?? null,
          netMargin: r.net_margin ?? null,
          roe: r.return_on_equity ?? null,
          roa: r.return_on_assets ?? null,
          currentRatio: r.current_ratio ?? null,
          debtToEquity: r.debt_to_equity ?? null,
          revenueGrowthYoy: r.revenue_growth_yoy ?? null,
          altmanZ: r.altman_z_double_prime ?? null,
          altmanZone: r.altman_zone ?? null,
          epsDiluted: ps.eps_diluted ?? r.eps_diluted ?? null,
          bookValuePerShare: ps.book_value_per_share ?? r.book_value_per_share ?? null,
        };
      } catch {}
      data = { company, ratios };
    } else {
      let events = [];
      if (cleanTicker) {
        const r = await this._edgrapiRequest(`/v1/events/${qTicker}?limit=12`, apiKey);
        track(r);
        events = (Array.isArray(r.data?.events) ? r.data.events : []).map(e => ({
          ticker: String(r.data?.ticker || cleanTicker),
          company: String(r.data?.company || ''),
          filed: String(e.filed || ''),
          form: '8-K',
          notable: Boolean(e.notable),
          items: Array.isArray(e.items) ? e.items.map(it => ({ code: String(it.code || ''), label: String(it.label || '') })) : [],
          url: e.url || null,
        }));
      } else {
        const r = await this._edgrapiRequest('/v1/filings/latest?form=8-K&limit=15', apiKey);
        track(r);
        events = (Array.isArray(r.data?.filings) ? r.data.filings : []).map(f => ({
          ticker: String(f.ticker || ''),
          company: String(f.company || ''),
          filed: String(f.filed || ''),
          form: String(f.form || '8-K'),
          notable: false,
          items: [],
          url: f.index_url || f.txt_url || null,
        }));
      }
      data = { events };
    }

    const entry = {
      view: viewKey,
      ticker: cleanTicker,
      fetchedAt: Date.now(),
      creditsCost: totalCost,
      data,
    };
    cache.entries[cacheKey] = entry;
    cache.lastView = viewKey;
    cache.lastTicker = cleanTicker;
    this._saveEdgrapiCache(cache);

    if (lastRemaining !== null) {
      if (this.edgrapiAccountCache) {
        this.edgrapiAccountCache.creditsRemaining = lastRemaining;
        this.edgrapiAccountCacheTs = Date.now();
      } else {
        this.edgrapiAccountCache = { creditsRemaining: lastRemaining, creditsGranted: lastRemaining, plan: 'free' };
        this.edgrapiAccountCacheTs = Date.now();
      }
    }
    let account = this.edgrapiAccountCache ? { ...this.edgrapiAccountCache } : null;
    if (!account) {
      try { account = await this._getEdgrapiAccount(apiKey); } catch {}
    }
    return { ...entry, cached: false, account };
  }

  _downsampleChartPoints(points, maxPoints = CHART_MAX_POINTS) {
    if (points.length <= maxPoints || maxPoints < 2) return points;
    const out = [];
    const step = (points.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i++) {
      const idx = Math.min(points.length - 1, Math.round(i * step));
      out.push(points[idx]);
    }
    return out;
  }

  async _fetchYahooChart(ticker, chartRange = '1mo') {
    const cleanTicker = String(ticker || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
    if (!cleanTicker) throw new Error('Ticker is required');
    const rngKey = CHART_RANGES[String(chartRange || '1mo').toLowerCase()] ? String(chartRange).toLowerCase() : '1mo';
    const { range, interval } = CHART_RANGES[rngKey];
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanTicker)}?range=${range}&interval=${interval}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      if (res.status === 404) throw new Error(`Chart not found for ${cleanTicker}`);
      if (res.status === 429) throw new Error('Chart rate limit reached — retry shortly');
      throw new Error(`Chart HTTP ${res.status}`);
    }
    const payload = await res.json();
    const res0 = payload?.chart?.result?.[0];
    if (!res0) throw new Error(`No chart data for ${cleanTicker}`);
    const meta = res0.meta || {};
    const timestamps = Array.isArray(res0.timestamp) ? res0.timestamp : [];
    const closes = Array.isArray(res0.indicators?.quote?.[0]?.close) ? res0.indicators.quote[0].close : [];
    const rawPoints = [];
    for (let i = 0; i < Math.min(timestamps.length, closes.length); i++) {
      const ts = Number(timestamps[i]);
      const val = closes[i] == null ? NaN : Number(closes[i]);
      if (Number.isFinite(ts) && Number.isFinite(val)) {
        rawPoints.push({ t: Math.round(ts * 1000), v: Math.round(val * 10000) / 10000 });
      }
    }
    if (!rawPoints.length) throw new Error(`No price history for ${cleanTicker}`);
    const points = this._downsampleChartPoints(rawPoints, CHART_MAX_POINTS);
    const vals = rawPoints.map(p => p.v);
    const price = Number.isFinite(Number(meta.regularMarketPrice)) ? Number(meta.regularMarketPrice) : rawPoints[rawPoints.length - 1].v;
    const rawPrev = Number(meta.chartPreviousClose ?? meta.previousClose);
    const prevClose = Number.isFinite(rawPrev) && rawPrev > 0 ? rawPrev : rawPoints[0].v;
    const change = price - prevClose;
    const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;
    return {
      ticker: String(meta.symbol || cleanTicker),
      name: String(meta.shortName || meta.longName || cleanTicker),
      currency: String(meta.currency || 'USD'),
      range: rngKey,
      price: Math.round(price * 10000) / 10000,
      previousClose: Math.round(prevClose * 10000) / 10000,
      change: Math.round(change * 10000) / 10000,
      changePct: Math.round(changePct * 100) / 100,
      high: Math.round(Math.max(...vals) * 10000) / 10000,
      low: Math.round(Math.min(...vals) * 10000) / 10000,
      points,
    };
  }

  async getTradingChart(ticker, chartRange = '1mo') {
    const cleanTicker = String(ticker || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
    if (!cleanTicker) throw new Error('Ticker is required');
    const rngKey = CHART_RANGES[String(chartRange || '1mo').toLowerCase()] ? String(chartRange).toLowerCase() : '1mo';
    const { ttlMs } = CHART_RANGES[rngKey];
    const cacheKey = `${cleanTicker}:${rngKey}`;
    const cached = this.chartCache.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < ttlMs) {
      return { ...cached.data };
    }
    const data = await this._fetchYahooChart(cleanTicker, rngKey);
    this.chartCache.set(cacheKey, { ts: Date.now(), data: { ...data } });
    if (this.chartCache.size > 60) {
      const oldestKey = this.chartCache.keys().next().value;
      if (oldestKey) this.chartCache.delete(oldestKey);
    }
    return data;
  }

  async getTradingWatchlistCharts(tickers, chartRange = '5d') {
    const cleaned = [];
    for (const raw of (Array.isArray(tickers) && tickers.length ? tickers : DEFAULT_WATCHLIST_TICKERS)) {
      const sym = String(raw || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
      if (sym && !cleaned.includes(sym)) cleaned.push(sym);
      if (cleaned.length >= 6) break;
    }
    const list = cleaned.length ? cleaned : DEFAULT_WATCHLIST_TICKERS;
    const rngKey = CHART_RANGES[String(chartRange || '5d').toLowerCase()] ? String(chartRange).toLowerCase() : '5d';
    const settled = await Promise.allSettled(list.map(sym => this.getTradingChart(sym, rngKey)));
    return settled.filter(r => r.status === 'fulfilled').map(r => r.value);
  }

  getDiscordConfig() {
    const dc = this._loadSecrets().discord || {};
    return { configured: Boolean(dc.clientId), clientId: String(dc.clientId || '') };
  }

  saveDiscordConfig(payload) {
    const sec = this._loadSecrets();
    if (payload.clear) delete sec.discord;
    else {
      const dc = sec.discord || {};
      if (payload.clientId !== undefined) dc.clientId = String(payload.clientId || '').trim().slice(0, 64);
      if (payload.clientSecret) dc.clientSecret = String(payload.clientSecret).trim().slice(0, 128);
      sec.discord = dc;
    }
    this._saveSecrets(sec);
    return this.getDiscordConfig();
  }

  getDiscordStatus() {
    const cfg = this.getDiscordConfig();
    return { configured: cfg.configured, clientId: cfg.clientId, discordRunning: false, connected: false, inCall: false, channelName: null, mute: false, deaf: false, speaking: false, members: [] };
  }

  getKaraokeStatus() {
    return {
      supported: false,
      enabled: false,
      engine: 'ai',
      activeEngine: 'ai',
      profile: 'cpu',
      cpuInstalled: false,
      gpuInstalled: false,
      gpuAvailable: false,
      vocalLevel: 0,
      targetScope: 'active_player',
      latencyMs: 0,
      routedStreams: [],
      targetSink: '',
      aiInstalled: false,
      aiProvider: null,
      memoryMb: null,
      peakMemoryMb: null,
      installState: { status: 'idle', progressPct: 0, message: '' },
      fallbackReason: null,
      error:
        process.platform === 'darwin'
          ? 'Live system vocal removal requires Linux PipeWire (macOS requires a virtual audio loopback driver such as BlackHole).'
          : 'Live system vocal removal requires Linux PipeWire (Windows WASAPI requires a virtual audio cable such as VB-Cable).',
    };
  }

  async searchWeatherCities(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return [];
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) return [];
      const d = await r.json();
      return (d.results || []).map(x => ({ name: x.name, admin1: x.admin1 || '', country: x.country || '', lat: x.latitude, lon: x.longitude }));
    } catch { return []; }
  }

  async getEnhancedWeather(lat, lon, city = '', unit = 'c') {
    const useF = String(unit || 'c').toLowerCase() === 'f';
    const hasCoords = lat !== null && lat !== undefined && lon !== null && lon !== undefined;
    if (hasCoords) {
      const nLat = Number(lat);
      const nLon = Number(lon);
      if (!Number.isFinite(nLat) || !Number.isFinite(nLon) || nLat < -90 || nLat > 90 || nLon < -180 || nLon > 180) {
        return { error: 'Invalid coordinates (lat must be -90..90, lon -180..180)', unit: useF ? 'f' : 'c' };
      }
      lat = nLat;
      lon = nLon;
    }
    const key = `${lat}:${lon}:${city}:${useF ? 'f' : 'c'}`;
    const hit = this.weatherCache.get(key);
    if (hit && Date.now() - hit.ts < 600000) return hit.data;
    let rCity = String(city || '').trim();
    let rLat = lat;
    let rLon = lon;
    if (rLat == null || rLon == null) {
      try {
        const gr = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(5000) });
        if (gr.ok) {
          const g = await gr.json();
          const gLat = Number(g.latitude);
          const gLon = Number(g.longitude);
          if (
            g.latitude != null &&
            g.longitude != null &&
            Number.isFinite(gLat) &&
            Number.isFinite(gLon) &&
            gLat >= -90 &&
            gLat <= 90 &&
            gLon >= -180 &&
            gLon <= 180
          ) {
            rLat = gLat; rLon = gLon;
            if (!rCity) rCity = g.city || '';
          }
        }
      } catch { /* ignore */ }
    }
    if (rLat == null || rLon == null) return { error: 'Location unavailable', unit: useF ? 'f' : 'c' };
    try {
      const qs = new URLSearchParams({
        latitude: Number(rLat).toFixed(4),
        longitude: Number(rLon).toFixed(4),
        current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
        hourly: 'temperature_2m,weather_code',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,uv_index_max',
        temperature_unit: useF ? 'fahrenheit' : 'celsius',
        wind_speed_unit: useF ? 'mph' : 'kmh',
        forecast_days: '7',
        timezone: 'auto',
      });
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?${qs.toString()}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return { error: `Weather service HTTP ${r.status}`, unit: useF ? 'f' : 'c' };
      const raw = await r.json();
      const cur = raw.current || {};
      const h = raw.hourly || {};
      const d = raw.daily || {};
      const curCode = Number(cur.weather_code || 0);
      const data = {
        city: rCity || 'Local', lat: rLat, lon: rLon, unit: useF ? 'f' : 'c', windUnit: useF ? 'mph' : 'km/h',
        temp: Number(cur.temperature_2m || 0), feelsLike: Number(cur.apparent_temperature || 0),
        humidity: Number(cur.relative_humidity_2m || 0), windSpeed: Number(cur.wind_speed_10m || 0),
        uvIndex: Number(d.uv_index_max?.[0] || 0), code: curCode, symbol: WMO_SYMBOLS[curCode] || 'partlycloudy_day',
        high: Number(d.temperature_2m_max?.[0] || cur.temperature_2m || 0),
        low: Number(d.temperature_2m_min?.[0] || cur.temperature_2m || 0),
        hours: (h.time || []).slice(0, 12).map((t, i) => ({ time: String(t).slice(11, 16), temp: Number(h.temperature_2m?.[i] || 0), code: Number(h.weather_code?.[i] || 0), symbol: WMO_SYMBOLS[Number(h.weather_code?.[i] || 0)] || 'cloudy' })),
        days: (d.time || []).slice(0, 7).map((dt, i) => ({ date: String(dt), high: Number(d.temperature_2m_max?.[i] || 0), low: Number(d.temperature_2m_min?.[i] || 0), code: Number(d.weather_code?.[i] || 0), symbol: WMO_SYMBOLS[Number(d.weather_code?.[i] || 0)] || 'cloudy', uvMax: Number(d.uv_index_max?.[i] || 0) })),
        error: null,
      };
      this.weatherCache.set(key, { ts: Date.now(), data });
      return data;
    } catch (err) {
      return { error: String(err.message || err).slice(0, 120), unit: useF ? 'f' : 'c' };
    }
  }
}

module.exports = { NotchServices, computeTotp, parseOtpAuthUri, encryptVault, decryptVault };
