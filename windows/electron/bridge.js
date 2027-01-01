'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { URL, fileURLToPath } = require('url');
const { AuraStageIpcClient, defaultConfigDir } = require('./ipc-client');
const { UpdateManager, isSafeUpdateUrl } = require('./updater');
const { NotchServices } = require('./notch-services');
const { BrowserLinkManager, isAllowedExtensionOrigin } = require('./browser-link');

let yamlLib = null;
try {
  yamlLib = require('js-yaml');
} catch {
  yamlLib = null;
}

const PORT = 8765;

const WIDGET_GEOMETRIES = {
  top_island: [360, 112],
  minimal_pill: [680, 116],
  vinyl_corner: [400, 150],
  none: [360, 112],
};

const LYRICS_MIN_W = 360;
const LYRICS_MIN_H = 180;
const LYRICS_PRESETS = {
  compact: [520, 240],
  medium: [760, 340],
  large: [1080, 500],
};

const VALID_STYLES = new Set([
  'big_words', 'lines', 'lens', 'stars', 'terminal',
  'constellation', 'flow', 'ship', 'visual', 'branches', 'web', 'bubble', 'glyphs',
]);

const VALID_NOTCH_TOOLS = [
  'overview', 'player', 'lyrics', 'stage', 'timer', 'todos', 'notes',
  'clipboard', 'shelf', 'ask', 'convert', 'weather', 'system',
  'discord', 'trading', 'agents', 'vault',
];
const VALID_NOTCH_TOOLS_SET = new Set(VALID_NOTCH_TOOLS);

const DEFAULT_MOTION_SETTINGS = {
  style: 'big_words',
  background: 'aura',
  colorPreset: 'album',
  scatter: 45,
  lean: 30,
  beatGlowEnabled: true,
  edgeGlowEnabled: true,
  lyricsOverlayEnabled: true,
  stageModeEnabled: false,
  standbyModeEnabled: false,
  standbyDesign: 'cover',
  standbyShowClock: true,
  keepScreenAwake: true,
  monitorSelection: 'all',
  enabledMonitors: [],
  turntableMode: 'turntable',
  islandShape: 'classic',
  islandLook: 'glass',
  weatherEnabled: true,
  edgeGlowMode: 'music_sync',
  edgeGradientMode: '2_colors',
  edgeThickness: 40,
  edgeBlur: 65,
  edgeBrightness: 100,
  edgeOverrideColors: false,
  edgeColor1: '#FF5500',
  edgeColor2: '#00F0FF',
  edgeShowOverFullscreen: false,
  edgeAnimationMode: 'perimeter',
  fontFamily: 'sf_sans',
  textScalePct: 100,
  matchAlbumCover: true,
  lyricColor: '#FFFFFF',
  highlightColor: '#FF5500',
  secondaryColor: '#B8C4D4',
  nowPlayingWidget: 'top_island',
  pinnedStyles: ['big_words', 'ship', 'branches', 'bubble'],
  syncOffsetMs: 0,
  syncOffsetTrackKey: '',
  audioLatencyMs: -150,
  autoCheckUpdates: true,
  notchToolsOrder: [...VALID_NOTCH_TOOLS],
  notchEnabledTools: [...VALID_NOTCH_TOOLS],
  notchFocusMode: false,
  notchFocusLook: 'thin_line',
  notchPresentationMode: false,
  notchAutoPresentation: true,
  notchPrivacyDots: true,
  notchClockFormat: '24h',
  notchTempUnit: 'c',
  notchWeatherCity: '',
  notchWeatherLat: null,
  notchWeatherLon: null,
  notchGamingMode: 'off',
  notchAlarmSound: 'chime',
  notchAlarmVolume: 75,
  karaokeEngine: 'ai',
  karaokeProfile: 'cpu',
  karaokeVocalLevel: 0,
  karaokeTargetScope: 'active_player',
  youtubeSyncMode: 'auto',
  youtubeCaptionLang: 'auto',
};

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const LOOPBACK_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;
const CAPTION_LANG_RE = /^[a-zA-Z0-9_-]{2,12}$/;
const VALID_YT_SYNC_MODES = ['auto', 'captions_first', 'lyrics_first'];
const MAX_BROWSER_SYNC_BYTES = 4 * 1024 * 1024;
const BROWSER_EXTENSION_PATHS = new Set([
  '/api/browser/sync',
  '/api/browser/heartbeat',
  '/api/browser/gone',
]);

function isLoopbackOrigin(origin) {
  return Boolean(origin && LOOPBACK_ORIGIN_RE.test(String(origin).trim()));
}

function normCaptionLang(val, fallback = 'auto') {
  if (typeof val === 'string') {
    const clean = val.trim();
    if (CAPTION_LANG_RE.test(clean)) return clean;
  }
  return fallback;
}

function normChoice(val, validList, fallback) {
  return typeof val === 'string' && validList.includes(val) ? val : fallback;
}

function normInt(val, lo, hi, fallback) {
  const n = Number.parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function normHexColor(val, fallback) {
  if (typeof val === 'string') {
    const clean = val.trim();
    if (/^#[0-9a-fA-F]{3}$/.test(clean) || /^#[0-9a-fA-F]{6}$/.test(clean)) {
      return clean;
    }
  }
  return fallback;
}

function normPinnedStyles(raw) {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_MOTION_SETTINGS.pinnedStyles];
  }
  const seen = [];
  for (const item of raw) {
    const s = String(item);
    if (VALID_STYLES.has(s) && !seen.includes(s)) {
      seen.push(s);
    }
  }
  return seen;
}

function normalizeMotionSettings(data = {}) {
  const src = data && typeof data === 'object' ? data : {};
  let style = src.style || src.lyrics_style || DEFAULT_MOTION_SETTINGS.style;
  if (!VALID_STYLES.has(style)) style = DEFAULT_MOTION_SETTINGS.style;

  let background = src.background || DEFAULT_MOTION_SETTINGS.background;
  if (!['aura', 'album', 'black', 'white'].includes(background)) {
    background = DEFAULT_MOTION_SETTINGS.background;
  }

  let colorPreset = src.colorPreset || src.color_preset || DEFAULT_MOTION_SETTINGS.colorPreset;
  if (!['album', 'monochrome', 'orange', 'neon', 'sunset'].includes(colorPreset)) {
    colorPreset = DEFAULT_MOTION_SETTINGS.colorPreset;
  }

  const scatter = normInt(src.scatter, 0, 100, DEFAULT_MOTION_SETTINGS.scatter);
  const lean = normInt(src.lean, 0, 100, DEFAULT_MOTION_SETTINGS.lean);

  let beatGlow = src.edgeGlowEnabled;
  if (beatGlow === undefined || beatGlow === null) beatGlow = src.beatGlowEnabled;
  if (beatGlow === undefined || beatGlow === null) beatGlow = src.edge_glow_enabled;
  if (beatGlow === undefined || beatGlow === null) beatGlow = src.beat_glow_enabled;
  if (beatGlow === undefined || beatGlow === null) beatGlow = DEFAULT_MOTION_SETTINGS.beatGlowEnabled;
  beatGlow = Boolean(beatGlow);

  let edgeGlowMode = normChoice(
    src.edgeGlowMode,
    ['off', 'idle', 'default', 'music_sync'],
    DEFAULT_MOTION_SETTINGS.edgeGlowMode,
  );
  if (!beatGlow) {
    edgeGlowMode = 'off';
  } else if (edgeGlowMode === 'off' && src.edgeGlowMode === 'off') {
    beatGlow = false;
  }

  const lyricsOverlay = Boolean(
    src.lyricsOverlayEnabled ?? src.lyrics_overlay_enabled ?? DEFAULT_MOTION_SETTINGS.lyricsOverlayEnabled,
  );
  const stageMode = Boolean(
    src.stageModeEnabled ?? src.stage_mode_enabled ?? DEFAULT_MOTION_SETTINGS.stageModeEnabled,
  );
  const standbyMode = Boolean(
    src.standbyModeEnabled ?? src.standby_mode_enabled ?? DEFAULT_MOTION_SETTINGS.standbyModeEnabled,
  );
  const standbyDesign = normChoice(
    src.standbyDesign ?? src.standby_design,
    ['cover', 'turntable', 'sleeve', 'split'],
    DEFAULT_MOTION_SETTINGS.standbyDesign,
  );
  const rawStandbyClock = src.standbyShowClock ?? src.standby_show_clock;
  const standbyShowClock =
    rawStandbyClock !== undefined && rawStandbyClock !== null
      ? Boolean(rawStandbyClock)
      : DEFAULT_MOTION_SETTINGS.standbyShowClock;
  const keepAwake = Boolean(
    src.keepScreenAwake ?? src.keep_screen_awake ?? DEFAULT_MOTION_SETTINGS.keepScreenAwake,
  );

  let monitorSelection = String(
    src.monitorSelection || src.monitor_selection || DEFAULT_MOTION_SETTINGS.monitorSelection,
  ).toLowerCase();
  if (!['all', 'primary', 'custom'].includes(monitorSelection)) monitorSelection = 'all';

  const rawMons = src.enabledMonitors ?? src.enabled_monitors ?? DEFAULT_MOTION_SETTINGS.enabledMonitors;
  const enabledMonitors = Array.isArray(rawMons) ? rawMons.map(m => String(m)) : [];

  let turntableMode = src.turntableMode || src.desktop_mode || DEFAULT_MOTION_SETTINGS.turntableMode;
  if (!['turntable', 'sleeve', 'aura'].includes(turntableMode)) {
    turntableMode = DEFAULT_MOTION_SETTINGS.turntableMode;
  }

  let islandShape = src.islandShape || src.island_shape || DEFAULT_MOTION_SETTINGS.islandShape;
  if (!['classic', 'floating'].includes(islandShape)) {
    islandShape = DEFAULT_MOTION_SETTINGS.islandShape;
  }

  let islandLook = src.islandLook || src.island_look || DEFAULT_MOTION_SETTINGS.islandLook;
  if (!['glass', 'black'].includes(islandLook)) {
    islandLook = DEFAULT_MOTION_SETTINGS.islandLook;
  }

  const weatherEnabled = Boolean(
    src.weatherEnabled ?? src.weather_enabled ?? DEFAULT_MOTION_SETTINGS.weatherEnabled,
  );

  return {
    style,
    background,
    colorPreset,
    scatter,
    lean,
    beatGlowEnabled: beatGlow,
    edgeGlowEnabled: beatGlow,
    lyricsOverlayEnabled: lyricsOverlay,
    stageModeEnabled: stageMode,
    standbyModeEnabled: standbyMode,
    standbyDesign,
    standbyShowClock,
    keepScreenAwake: keepAwake,
    monitorSelection,
    enabledMonitors,
    turntableMode,
    islandShape,
    islandLook,
    weatherEnabled,
    edgeGlowMode,
    edgeGradientMode: normChoice(
      src.edgeGradientMode,
      ['1_color', '2_colors', 'album_gradient'],
      DEFAULT_MOTION_SETTINGS.edgeGradientMode,
    ),
    edgeThickness: normInt(src.edgeThickness, 8, 96, DEFAULT_MOTION_SETTINGS.edgeThickness),
    edgeBlur: normInt(src.edgeBlur, 0, 100, DEFAULT_MOTION_SETTINGS.edgeBlur),
    edgeBrightness: normInt(src.edgeBrightness, 0, 150, DEFAULT_MOTION_SETTINGS.edgeBrightness),
    edgeOverrideColors: Boolean(src.edgeOverrideColors ?? DEFAULT_MOTION_SETTINGS.edgeOverrideColors),
    edgeColor1: normHexColor(src.edgeColor1, DEFAULT_MOTION_SETTINGS.edgeColor1),
    edgeColor2: normHexColor(src.edgeColor2, DEFAULT_MOTION_SETTINGS.edgeColor2),
    edgeShowOverFullscreen: Boolean(
      src.edgeShowOverFullscreen ?? DEFAULT_MOTION_SETTINGS.edgeShowOverFullscreen,
    ),
    edgeAnimationMode: normChoice(
      src.edgeAnimationMode,
      ['perimeter', 'pulse', 'wave'],
      DEFAULT_MOTION_SETTINGS.edgeAnimationMode,
    ),
    fontFamily: normChoice(
      src.fontFamily,
      ['sf_sans', 'rounded', 'editorial_serif', 'geometric', 'mono', 'condensed', 'expressive'],
      DEFAULT_MOTION_SETTINGS.fontFamily,
    ),
    textScalePct: normInt(src.textScalePct, 60, 160, DEFAULT_MOTION_SETTINGS.textScalePct),
    matchAlbumCover:
      src.matchAlbumCover !== undefined && src.matchAlbumCover !== null
        ? Boolean(src.matchAlbumCover)
        : DEFAULT_MOTION_SETTINGS.matchAlbumCover,
    lyricColor: normHexColor(src.lyricColor, DEFAULT_MOTION_SETTINGS.lyricColor),
    highlightColor: normHexColor(src.highlightColor, DEFAULT_MOTION_SETTINGS.highlightColor),
    secondaryColor: normHexColor(src.secondaryColor, DEFAULT_MOTION_SETTINGS.secondaryColor),
    karaokeEngine: normChoice(src.karaokeEngine, ['ai'], DEFAULT_MOTION_SETTINGS.karaokeEngine),
    karaokeProfile: normChoice(src.karaokeProfile, ['cpu', 'gpu'], DEFAULT_MOTION_SETTINGS.karaokeProfile),
    karaokeVocalLevel: normInt(src.karaokeVocalLevel, 0, 100, DEFAULT_MOTION_SETTINGS.karaokeVocalLevel),
    karaokeTargetScope: normChoice(
      src.karaokeTargetScope,
      ['active_player', 'all_media'],
      DEFAULT_MOTION_SETTINGS.karaokeTargetScope,
    ),
    youtubeSyncMode: normChoice(
      src.youtubeSyncMode || src.youtube_sync_mode,
      VALID_YT_SYNC_MODES,
      DEFAULT_MOTION_SETTINGS.youtubeSyncMode,
    ),
    youtubeCaptionLang: normCaptionLang(
      src.youtubeCaptionLang !== undefined && src.youtubeCaptionLang !== null
        ? src.youtubeCaptionLang
        : src.youtube_caption_lang,
      DEFAULT_MOTION_SETTINGS.youtubeCaptionLang,
    ),
    nowPlayingWidget: normChoice(
      src.nowPlayingWidget,
      ['none', 'minimal_pill', 'vinyl_corner', 'top_island'],
      DEFAULT_MOTION_SETTINGS.nowPlayingWidget,
    ),
    pinnedStyles: normPinnedStyles(src.pinnedStyles),
    syncOffsetMs: normInt(src.syncOffsetMs, -2000, 2000, DEFAULT_MOTION_SETTINGS.syncOffsetMs),
    syncOffsetTrackKey: String(src.syncOffsetTrackKey || ''),
    audioLatencyMs: normInt(src.audioLatencyMs, -1500, 1500, DEFAULT_MOTION_SETTINGS.audioLatencyMs),
    autoCheckUpdates:
      src.autoCheckUpdates !== undefined && src.autoCheckUpdates !== null
        ? Boolean(src.autoCheckUpdates)
        : src.auto_update !== undefined && src.auto_update !== null
          ? Boolean(src.auto_update)
          : DEFAULT_MOTION_SETTINGS.autoCheckUpdates,
    notchToolsOrder: (() => {
      if (!Array.isArray(src.notchToolsOrder)) return [...VALID_NOTCH_TOOLS];
      const out = [];
      for (const item of src.notchToolsOrder) {
        const id = String(item) === 'usage' ? 'agents' : String(item);
        if (VALID_NOTCH_TOOLS_SET.has(id) && !out.includes(id)) out.push(id);
      }
      for (const id of VALID_NOTCH_TOOLS) {
        if (!out.includes(id)) out.push(id);
      }
      return out;
    })(),
    notchEnabledTools: (() => {
      if (!Array.isArray(src.notchEnabledTools)) return [...VALID_NOTCH_TOOLS];
      const out = [];
      for (const item of src.notchEnabledTools) {
        const id = String(item) === 'usage' ? 'agents' : String(item);
        if (VALID_NOTCH_TOOLS_SET.has(id) && !out.includes(id)) out.push(id);
      }
      return out.length > 0 ? out : ['overview', 'player'];
    })(),
    notchFocusMode: Boolean(src.notchFocusMode ?? DEFAULT_MOTION_SETTINGS.notchFocusMode),
    notchFocusLook: normChoice(src.notchFocusLook, ['thin_line', 'fade'], DEFAULT_MOTION_SETTINGS.notchFocusLook),
    notchPresentationMode: Boolean(src.notchPresentationMode ?? DEFAULT_MOTION_SETTINGS.notchPresentationMode),
    notchAutoPresentation:
      src.notchAutoPresentation !== undefined && src.notchAutoPresentation !== null
        ? Boolean(src.notchAutoPresentation)
        : DEFAULT_MOTION_SETTINGS.notchAutoPresentation,
    notchPrivacyDots:
      src.notchPrivacyDots !== undefined && src.notchPrivacyDots !== null
        ? Boolean(src.notchPrivacyDots)
        : DEFAULT_MOTION_SETTINGS.notchPrivacyDots,
    notchClockFormat: normChoice(src.notchClockFormat, ['24h', '12h'], DEFAULT_MOTION_SETTINGS.notchClockFormat),
    notchTempUnit: normChoice(src.notchTempUnit, ['c', 'f'], DEFAULT_MOTION_SETTINGS.notchTempUnit),
    notchWeatherCity: String(src.notchWeatherCity || '').slice(0, 100),
    notchWeatherLat:
      typeof src.notchWeatherLat === 'number' && Number.isFinite(src.notchWeatherLat)
        ? Math.max(-90, Math.min(90, src.notchWeatherLat))
        : null,
    notchWeatherLon:
      typeof src.notchWeatherLon === 'number' && Number.isFinite(src.notchWeatherLon)
        ? Math.max(-180, Math.min(180, src.notchWeatherLon))
        : null,
    notchGamingMode: normChoice(src.notchGamingMode, ['off', 'fullscreen', 'always'], DEFAULT_MOTION_SETTINGS.notchGamingMode),
    notchAlarmSound: normChoice(
      src.notchAlarmSound,
      ['chime', 'bell', 'pulse', 'marimba', 'radar', 'gentle'],
      DEFAULT_MOTION_SETTINGS.notchAlarmSound,
    ),
    notchAlarmVolume: normInt(src.notchAlarmVolume, 0, 100, DEFAULT_MOTION_SETTINGS.notchAlarmVolume),
  };
}

function getWidgetSize(widgetStyle) {
  return WIDGET_GEOMETRIES[widgetStyle] || WIDGET_GEOMETRIES.top_island;
}

function clampLyricsGeometry(x, y, w, h, desktopW, desktopH, minW = LYRICS_MIN_W, minH = LYRICS_MIN_H) {
  const dw = Math.max(minW, Math.trunc(Number(desktopW) || 1920));
  const dh = Math.max(minH, Math.trunc(Number(desktopH) || 1080));
  const cw = Math.max(minW, Math.min(dw, Math.trunc(Number(w) || dw)));
  const ch = Math.max(minH, Math.min(dh, Math.trunc(Number(h) || dh)));
  const cx = Math.max(-Math.max(0, cw - 100), Math.min(Math.max(0, dw - 100), Math.trunc(Number(x) || 0)));
  const cy = Math.max(0, Math.min(Math.max(0, dh - 60), Math.trunc(Number(y) || 0)));
  return { x: cx, y: cy, w: cw, h: ch };
}

function computeResizedRect(origX, origY, origW, origH, edge, dx, dy, desktopW, desktopH, minW = LYRICS_MIN_W, minH = LYRICS_MIN_H) {
  let nx = Math.trunc(origX);
  let ny = Math.trunc(origY);
  let nw = Math.trunc(origW);
  let nh = Math.trunc(origH);
  const e = String(edge || 'se').toLowerCase();
  const maxW = Math.max(minW, Math.trunc(desktopW));
  const maxH = Math.max(minH, Math.trunc(desktopH));

  if (e.includes('e')) {
    nw = Math.max(minW, Math.min(maxW - Math.max(0, nx), nw + Math.trunc(dx)));
  }
  if (e.includes('s')) {
    nh = Math.max(minH, Math.min(maxH - Math.max(0, ny), nh + Math.trunc(dy)));
  }
  if (e.includes('w')) {
    const right = nx + nw;
    const candW = Math.max(minW, Math.min(right, nw - Math.trunc(dx)));
    nx = right - candW;
    nw = candW;
  }
  if (e.includes('n')) {
    const bottom = ny + nh;
    const candH = Math.max(minH, Math.min(bottom, nh - Math.trunc(dy)));
    ny = bottom - candH;
    nh = candH;
  }

  return clampLyricsGeometry(nx, ny, nw, nh, maxW, maxH, minW, minH);
}

function parseWordsyncYaml(lyricsfile) {
  if (!lyricsfile || !yamlLib) return [];
  try {
    const parsed = yamlLib.load(lyricsfile);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.lines)) {
      return [];
    }
    return parsed.lines.map(line => {
      const lStart = Math.trunc(Number(line.start_ms || 0));
      const lEnd = Math.trunc(Number(line.end_ms || lStart + 4000));
      const rawWords = Array.isArray(line.words) ? line.words : [];
      const words = rawWords.map((w, idx) => {
        const wStart = Math.trunc(Number(w.start_ms ?? lStart));
        const wEnd =
          idx + 1 < rawWords.length
            ? Math.trunc(Number(rawWords[idx + 1].start_ms ?? wStart + 300))
            : lEnd;
        return {
          text: String(w.text || '').trim(),
          start_ms: wStart,
          end_ms: Math.max(wStart + 120, wEnd),
        };
      });
      return {
        text: String(line.text || '').trim(),
        timestamp_ms: lStart,
        words,
      };
    });
  } catch {
    return [];
  }
}

function getDiagnosticsPlatform(platform = process.platform) {
  if (platform === 'darwin') return 'darwin';
  if (platform === 'win32') return 'win32';
  return 'linux';
}

function getAudioBackendForPlatform(platform = process.platform) {
  if (platform === 'darwin') return 'screencapturekit';
  if (platform === 'win32') return 'wasapi';
  return 'pipewire';
}

function buildDiagnosticsPayload(state, lyricsData, beatData, browserStatus = null, platform = process.platform) {
  const st = state || {};
  const lyr = lyricsData || {};
  const beat = beatData || {};
  const bl = browserStatus || {};
  const track = st.track && typeof st.track === 'object' ? st.track : {};
  const title = String(track.title || '');
  const artist = String(track.artist || '');
  const src = String(track.source || '');
  const playerConnected = Boolean(st.player_connected) || src.startsWith('org.mpris.MediaPlayer2.') || src.startsWith('browser:');
  let syncMode = String(lyr.lyrics_sync_mode || '');
  if (!['word_sync', 'line_sync', 'plain', 'none'].includes(syncMode)) {
    if (lyr.lyricsfile) syncMode = 'word_sync';
    else if (lyr.raw_lrc) syncMode = 'line_sync';
    else syncMode = 'none';
  }
  const resolvedPlatform = getDiagnosticsPlatform(platform);
  return {
    platform: resolvedPlatform,
    audioBackend: getAudioBackendForPlatform(resolvedPlatform),
    playerConnected,
    mprisPlayerName: src,
    trackTitle: title,
    trackArtist: artist,
    lyricsSyncMode: syncMode,
    lyricsSource: String(lyr.lyrics_source || 'none'),
    captionLabel: lyr.caption_label !== undefined ? lyr.caption_label : null,
    browserConnected: Boolean(bl.connected) || src.startsWith('browser:'),
    browserName: String(bl.browserName || ''),
    audioCaptureActive: Boolean(beat.active_capture),
  };
}

function sniffImageMime(buf, filePath) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function atomicWriteJson(filePath, obj, mode = null) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    const opts = process.platform !== 'win32' && mode !== null ? { encoding: 'utf8', mode } : 'utf8';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), opts);
    if (process.platform !== 'win32' && mode !== null) {
      fs.chmodSync(tmp, mode);
    }
    fs.renameSync(tmp, filePath);
    if (process.platform !== 'win32' && mode !== null) {
      fs.chmodSync(filePath, mode);
    }
  } catch {
    // ignore disk errors cleanly
  }
}

class BridgeServer {
  constructor(opts = {}) {
    this.port = opts.port !== undefined && opts.port !== null ? Number(opts.port) : PORT;
    this.allowFallback = opts.allowFallback !== false;
    this.distDir = opts.distDir;
    this.configDir = opts.configDir || defaultConfigDir();
    this.ipc = opts.ipc || new AuraStageIpcClient({ configDir: this.configDir });
    this.handlers = opts.handlers || {};

    this.settingsFile = path.join(this.configDir, 'motion_settings.json');
    this.widgetPosFile = path.join(this.configDir, 'widget_positions.json');
    this.lyricsPosFile = path.join(this.configDir, 'lyrics_window.json');
    this.tokenFile = path.join(this.configDir, 'bridge.token');

    this.bridgeToken = crypto.randomBytes(24).toString('hex');
    this.cachedSettings = null;
    this.cachedWidgetPositions = null;
    this.cachedWordsyncKey = null;
    this.cachedWordsyncLines = [];
    this.artworkAllowlist = new Map();
    this.displays = [];
    this.primaryMon = { x: 0, y: 0, width: 1920, height: 1080 };
    this.powerState = { playing: false, screenLocked: false, awakeInhibited: false };
    this.palette = {
      dominant: '#7B2CBF',
      accent: '#FF5500',
      secondary: '#00F0FF',
      background: '#07060A',
      text: '#FFFFFF',
    };
    this.lyricsEditMode = false;
    this.lyricsOverlays = {};
    this.server = null;
    this.updateManager = opts.updateManager || new UpdateManager({
      appVersion: opts.appVersion,
      feedUrl: opts.updateFeedUrl,
      cacheDir: opts.updateCacheDir,
      onQuit: () => this.handlers.onQuit?.(),
      onStateChange: st => this.handlers.onUpdateChange?.(st),
    });
    this.notchServices = opts.notchServices || new NotchServices(this.configDir, {
      electron: opts.electron || null,
      enableClipboardPoller: opts.enableClipboardPoller !== false,
    });
    this.browserLink = opts.browserLink || new BrowserLinkManager({
      configDir: this.configDir,
      extensionDir: opts.extensionDir,
      openFolder: opts.openExtensionFolder,
      which: opts.whichBrowser,
      defaultDownloadsDir: opts.defaultDownloadsDir,
      electron: opts.electron || null,
    });

    this._writeBridgeToken();
    this._tightenSettingsPerms();
  }

  _tightenSettingsPerms() {
    if (process.platform === 'win32') return;
    try {
      if (fs.existsSync(this.settingsFile)) {
        fs.chmodSync(this.settingsFile, 0o600);
      }
    } catch {
      // ignore
    }
  }

  _writeBridgeToken() {
    try {
      fs.mkdirSync(this.configDir, { recursive: true });
      const opts = process.platform !== 'win32' ? { encoding: 'utf8', mode: 0o600 } : 'utf8';
      fs.writeFileSync(this.tokenFile, this.bridgeToken, opts);
      if (process.platform !== 'win32') {
        fs.chmodSync(this.tokenFile, 0o600);
      }
    } catch {
      // ignore
    }
  }

  setDisplays(monitors) {
    this.displays = Array.isArray(monitors) ? monitors.map(m => ({ ...m })) : [];
    const primary = this.displays.find(m => m.primary) || this.displays[0];
    if (primary) {
      const px = Number(primary.x || 0);
      const py = Number(primary.y || 0);
      const pw = Number(primary.width || primary.w || 1920);
      const ph = Number(primary.height || primary.h || 1080);
      this.primaryMon = {
        x: px,
        y: py,
        width: pw,
        height: ph,
        work_x: Number(primary.work_x !== undefined ? primary.work_x : px),
        work_y: Number(primary.work_y !== undefined ? primary.work_y : py),
        work_w: Number(primary.work_w !== undefined ? primary.work_w : pw),
        work_h: Number(primary.work_h !== undefined ? primary.work_h : ph),
        has_notch: Boolean(primary.has_notch),
      };
    }
  }

  getDisplays() {
    return this.displays.map(m => ({ ...m }));
  }

  setPowerState(playing, screenLocked, awakeInhibited) {
    this.powerState = {
      playing: Boolean(playing),
      screenLocked: Boolean(screenLocked),
      awakeInhibited: Boolean(awakeInhibited),
    };
  }

  getPowerState() {
    return { ...this.powerState };
  }

  setCurrentPalette(pal) {
    if (!pal || typeof pal !== 'object') return;
    for (const k of ['dominant', 'accent', 'secondary', 'background', 'text']) {
      if (typeof pal[k] === 'string' && pal[k].startsWith('#')) {
        this.palette[k] = pal[k];
      }
    }
  }

  getCurrentPalette() {
    return { ...this.palette };
  }

  loadMotionSettings() {
    if (this.cachedSettings) return { ...this.cachedSettings };
    try {
      if (fs.existsSync(this.settingsFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          this.cachedSettings = normalizeMotionSettings(parsed);
          return { ...this.cachedSettings };
        }
      }
    } catch {
      // fall through
    }
    this.cachedSettings = { ...DEFAULT_MOTION_SETTINGS };
    return { ...this.cachedSettings };
  }

  saveMotionSettings(patch) {
    const merged = { ...this.loadMotionSettings(), ...(patch || {}) };
    const normalized = normalizeMotionSettings(merged);
    this.cachedSettings = normalized;
    atomicWriteJson(this.settingsFile, normalized, 0o600);

    const ipcSettings = {
      island_shape: normalized.islandShape,
      island_look: normalized.islandLook,
      lyrics_style: normalized.style,
      desktop_mode: normalized.turntableMode,
      desktop_widget_visible: normalized.lyricsOverlayEnabled,
      lyrics_overlay_enabled: normalized.lyricsOverlayEnabled,
      edge_glow_enabled: normalized.edgeGlowEnabled,
      stage_mode_enabled: normalized.stageModeEnabled,
      keep_screen_awake: normalized.keepScreenAwake,
      monitor_selection: normalized.monitorSelection,
      enabled_monitors: normalized.enabledMonitors,
      sync_offset_ms: normalized.syncOffsetMs,
      sync_offset_track_key: normalized.syncOffsetTrackKey,
      youtube_sync_mode: normalized.youtubeSyncMode,
      youtube_caption_lang: normalized.youtubeCaptionLang,
      ...normalized,
    };
    this.ipc.saveSettings(ipcSettings).catch(() => {});

    if (typeof this.handlers.onSettingsChange === 'function') {
      try {
        this.handlers.onSettingsChange(normalized);
      } catch {
        // ignore
      }
    }
    return { ...normalized };
  }

  _defaultWidgetPos(widgetStyle) {
    const style = widgetStyle || this.loadMotionSettings().nowPlayingWidget || 'top_island';
    const [w, h] = getWidgetSize(style);
    const { x: px, y: py, width: pw, height: ph } = this.primaryMon;
    const wx = Number(this.primaryMon.work_x !== undefined ? this.primaryMon.work_x : px);
    const wy = Number(this.primaryMon.work_y !== undefined ? this.primaryMon.work_y : py);
    const ww = Number(this.primaryMon.work_w !== undefined ? this.primaryMon.work_w : pw);
    const wh = Number(this.primaryMon.work_h !== undefined ? this.primaryMon.work_h : ph);
    if (style === 'minimal_pill') {
      return { x: wx + Math.max(0, Math.floor((ww - w) / 2)), y: wy + Math.max(14, wh - h - 24) };
    }
    if (style === 'vinyl_corner') {
      return { x: wx + 24, y: wy + Math.max(14, wh - h - 24) };
    }
    const shape = this.loadMotionSettings().islandShape;
    if (shape === 'floating') {
      const floatY = this.primaryMon.has_notch ? wy + 6 : py + 14;
      return { x: px + Math.max(0, Math.floor((pw - w) / 2)), y: floatY };
    }
    return { x: px + Math.max(0, Math.floor((pw - w) / 2)), y: py };
  }

  _loadAllWidgetPositions() {
    if (this.cachedWidgetPositions) return { ...this.cachedWidgetPositions };
    try {
      if (fs.existsSync(this.widgetPosFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.widgetPosFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          this.cachedWidgetPositions = parsed;
          return { ...parsed };
        }
      }
    } catch {
      // ignore
    }
    this.cachedWidgetPositions = {};
    return {};
  }

  loadWidgetPos(widgetStyle) {
    const style = widgetStyle || this.loadMotionSettings().nowPlayingWidget || 'top_island';
    const all = this._loadAllWidgetPositions();
    if (all[style] && typeof all[style].x === 'number' && typeof all[style].y === 'number') {
      return { x: Math.trunc(all[style].x), y: Math.trunc(all[style].y) };
    }
    return this._defaultWidgetPos(style);
  }

  saveWidgetPos(pos, widgetStyle) {
    const style = widgetStyle || this.loadMotionSettings().nowPlayingWidget || 'top_island';
    const all = this._loadAllWidgetPositions();
    all[style] = { x: Math.trunc(pos.x), y: Math.trunc(pos.y) };
    this.cachedWidgetPositions = all;
    atomicWriteJson(this.widgetPosFile, all);
  }

  loadLyricsPositions() {
    try {
      if (fs.existsSync(this.lyricsPosFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.lyricsPosFile, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  }

  saveLyricsPositions() {
    const out = {};
    for (const [mname, entry] of Object.entries(this.lyricsOverlays)) {
      out[mname] = {
        x: Math.trunc(entry.x),
        y: Math.trunc(entry.y),
        w: Math.trunc(entry.w),
        h: Math.trunc(entry.h),
      };
    }
    atomicWriteJson(this.lyricsPosFile, out);
  }

  initLyricsOverlays(monitors) {
    const saved = this.loadLyricsPositions();
    const map = {};
    for (const m of monitors) {
      const mname = String(m.name);
      const mw = Math.trunc(m.width || m.w || 1920);
      const mh = Math.trunc(m.height || m.h || 1080);
      const pos = saved[mname];
      const clamped = pos
        ? clampLyricsGeometry(pos.x ?? 0, pos.y ?? 0, pos.w ?? mw, pos.h ?? mh, mw, mh)
        : { x: 0, y: 0, w: mw, h: mh };
      map[mname] = {
        ...clamped,
        orig_x: 0,
        orig_y: 0,
        orig_w: mw,
        orig_h: mh,
      };
    }
    this.lyricsOverlays = map;
  }

  getLyricsWindowState() {
    const overlays = {};
    for (const [name, e] of Object.entries(this.lyricsOverlays)) {
      overlays[name] = {
        x: Math.trunc(e.x),
        y: Math.trunc(e.y),
        w: Math.trunc(e.w),
        h: Math.trunc(e.h),
        orig_x: Math.trunc(e.orig_x),
        orig_y: Math.trunc(e.orig_y),
        orig_w: Math.trunc(e.orig_w),
        orig_h: Math.trunc(e.orig_h),
      };
    }
    return { editMode: Boolean(this.lyricsEditMode), overlays };
  }

  setLyricsEditMode(enabled) {
    const next = Boolean(enabled);
    this.lyricsEditMode = next;
    if (next && !this.loadMotionSettings().lyricsOverlayEnabled) {
      this.saveMotionSettings({ lyricsOverlayEnabled: true });
    }
    if (!next) {
      this.saveLyricsPositions();
    }
    if (typeof this.handlers.onLyricsEditMode === 'function') {
      this.handlers.onLyricsEditMode(next);
    }
    return next;
  }

  updateLyricsOverlayGeometry(monName, rect, persist = true) {
    const entry = this.lyricsOverlays[monName];
    if (!entry) return;
    entry.x = Math.trunc(rect.x);
    entry.y = Math.trunc(rect.y);
    entry.w = Math.trunc(rect.w);
    entry.h = Math.trunc(rect.h);
    if (persist) this.saveLyricsPositions();
  }

  moveLyricsWindow(deltaX, deltaY, monName) {
    const targets = monName && this.lyricsOverlays[monName] ? [monName] : Object.keys(this.lyricsOverlays);
    const snapshot = {};
    for (const name of targets) {
      const entry = this.lyricsOverlays[name];
      if (!entry) continue;
      const clamped = clampLyricsGeometry(
        entry.x + Math.trunc(deltaX || 0),
        entry.y + Math.trunc(deltaY || 0),
        entry.w,
        entry.h,
        entry.orig_w,
        entry.orig_h,
      );
      Object.assign(entry, clamped);
      snapshot[name] = { ...entry };
    }
    if (Object.keys(snapshot).length > 0 && typeof this.handlers.onLyricsGeometry === 'function') {
      this.handlers.onLyricsGeometry(snapshot);
    }
  }

  resizeLyricsWindow(width, height, x, y, monName) {
    const targets = monName && this.lyricsOverlays[monName] ? [monName] : Object.keys(this.lyricsOverlays);
    const snapshot = {};
    for (const name of targets) {
      const entry = this.lyricsOverlays[name];
      if (!entry) continue;
      const nx = x !== undefined && x !== null ? Math.trunc(x) : entry.x;
      const ny = y !== undefined && y !== null ? Math.trunc(y) : entry.y;
      const clamped = clampLyricsGeometry(nx, ny, width, height, entry.orig_w, entry.orig_h);
      Object.assign(entry, clamped);
      snapshot[name] = { ...entry };
    }
    if (Object.keys(snapshot).length > 0) {
      this.saveLyricsPositions();
      if (typeof this.handlers.onLyricsGeometry === 'function') {
        this.handlers.onLyricsGeometry(snapshot);
      }
    }
  }

  snapLyricsPreset(preset, monName) {
    const key = String(preset || '').trim().toLowerCase();
    const targets = monName && this.lyricsOverlays[monName] ? [monName] : Object.keys(this.lyricsOverlays);
    const snapshot = {};
    for (const name of targets) {
      const entry = this.lyricsOverlays[name];
      if (!entry) continue;
      if (key === 'fullscreen' || key === 'full') {
        entry.x = entry.orig_x;
        entry.y = entry.orig_y;
        entry.w = entry.orig_w;
        entry.h = entry.orig_h;
      } else if (LYRICS_PRESETS[key]) {
        const [pw, ph] = LYRICS_PRESETS[key];
        const isFull = entry.w >= entry.orig_w - 20 && entry.h >= entry.orig_h - 20;
        const cxCenter = isFull ? entry.orig_x + Math.floor(entry.orig_w / 2) : entry.x + Math.floor(entry.w / 2);
        const cyCenter = isFull ? entry.orig_y + Math.floor(entry.orig_h * 0.52) : entry.y + Math.floor(entry.h / 2);
        const clamped = clampLyricsGeometry(
          cxCenter - Math.floor(pw / 2),
          cyCenter - Math.floor(ph / 2),
          pw,
          ph,
          entry.orig_w,
          entry.orig_h,
        );
        Object.assign(entry, clamped);
      } else {
        continue;
      }
      snapshot[name] = { ...entry };
    }
    if (Object.keys(snapshot).length > 0) {
      this.saveLyricsPositions();
      if (typeof this.handlers.onLyricsGeometry === 'function') {
        this.handlers.onLyricsGeometry(snapshot);
      }
    }
  }

  _registerArtworkUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.startsWith('file://')) {
      return rawUrl || '';
    }
    let localPath = '';
    try {
      localPath = fileURLToPath(rawUrl);
    } catch {
      return rawUrl;
    }
    if (!localPath) return rawUrl;
    const token = crypto.createHash('sha1').update(localPath, 'utf8').digest('hex').slice(0, 20);
    this.artworkAllowlist.delete(token);
    this.artworkAllowlist.set(token, localPath);
    while (this.artworkAllowlist.size > 32) {
      const oldest = this.artworkAllowlist.keys().next().value;
      this.artworkAllowlist.delete(oldest);
    }
    return `/api/artwork/${token}`;
  }

  _parseWordsyncCached(lyricsfile) {
    if (!lyricsfile) return [];
    if (lyricsfile === this.cachedWordsyncKey) return this.cachedWordsyncLines;
    const lines = parseWordsyncYaml(lyricsfile);
    this.cachedWordsyncKey = lyricsfile;
    this.cachedWordsyncLines = lines;
    return lines;
  }

  _sendJson(res, req, statusCode, data) {
    const body = Buffer.from(JSON.stringify(data), 'utf8');
    const headers = this._commonHeaders(req, {
      'Content-Type': 'application/json',
      'Content-Length': String(body.length),
    });
    res.writeHead(statusCode, headers);
    res.end(body);
  }

  _bridgeUrl() {
    return `http://127.0.0.1:${this.port}`;
  }

  _extensionSettingsPayload() {
    const cur = this.loadMotionSettings();
    return {
      youtubeSyncMode: cur.youtubeSyncMode,
      youtubeCaptionLang: cur.youtubeCaptionLang,
    };
  }

  _isExtensionCorsPath(req) {
    try {
      const parsed = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
      return BROWSER_EXTENSION_PATHS.has(parsed.pathname);
    } catch {
      return false;
    }
  }

  _commonHeaders(req, extra = {}) {
    const origin = (req.headers.origin || '').trim();
    const isExtPath = this._isExtensionCorsPath(req);
    const out = {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': isExtPath
        ? 'Content-Type, X-Verse-Link-Token, X-Aura-Token, Authorization'
        : 'Content-Type, X-Aura-Token, Authorization',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      ...extra,
    };
    if (isExtPath) {
      if (origin && isAllowedExtensionOrigin(origin)) {
        out['Access-Control-Allow-Origin'] = origin;
        out.Vary = 'Origin';
      }
    } else if (isLoopbackOrigin(origin)) {
      out['Access-Control-Allow-Origin'] = origin;
      out.Vary = 'Origin';
    }
    return out;
  }

  _authorizeLoopbackGet(req, res) {
    const origin = (req.headers.origin || '').trim();
    if (origin && !isLoopbackOrigin(origin)) {
      this._sendJson(res, req, 403, { status: 'error', message: 'Forbidden origin' });
      return false;
    }
    return true;
  }

  _authorizeExtensionPost(req, res) {
    const origin = (req.headers.origin || '').trim();
    if (origin && !isAllowedExtensionOrigin(origin)) {
      this._sendJson(res, req, 403, { status: 'error', message: 'Forbidden origin' });
      return false;
    }
    const token = String(req.headers['x-verse-link-token'] || '').trim();
    if (!this.browserLink.verifyToken(token)) {
      this._sendJson(res, req, 401, { status: 'error', message: 'Unauthorized' });
      return false;
    }
    return true;
  }

  _authorizePost(req, res) {
    const origin = (req.headers.origin || '').trim();
    if (origin && !isLoopbackOrigin(origin)) {
      this._sendJson(res, req, 403, { status: 'error', message: 'Forbidden origin' });
      return false;
    }
    let token = String(req.headers['x-aura-token'] || '').trim();
    if (!token) {
      const auth = String(req.headers.authorization || '').trim();
      if (auth.toLowerCase().startsWith('bearer ')) {
        token = auth.slice(7).trim();
      }
    }
    const expected = Buffer.from(this.bridgeToken, 'utf8');
    const actual = Buffer.from(token, 'utf8');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      this._sendJson(res, req, 401, { status: 'error', message: 'Unauthorized' });
      return false;
    }
    return true;
  }

  _readBody(req, maxBytes = 2 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
      const clHeader = req.headers['content-length'];
      if (clHeader !== undefined) {
        const cl = Number.parseInt(String(clHeader), 10);
        if (!Number.isFinite(cl) || cl < 0) {
          const err = new Error('Invalid Content-Length');
          err.statusCode = 400;
          reject(err);
          return;
        }
        if (cl > maxBytes) {
          const err = new Error('Payload too large');
          err.statusCode = 413;
          reject(err);
          return;
        }
      }
      const chunks = [];
      let total = 0;
      let tooLarge = false;
      req.on('data', chunk => {
        total += chunk.length;
        if (total > maxBytes) {
          tooLarge = true;
          const err = new Error('Payload too large');
          err.statusCode = 413;
          reject(err);
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
      });
      req.on('error', err => {
        if (!tooLarge) reject(err);
      });
    });
  }

  async _handleGet(req, res, parsedUrl) {
    const p = parsedUrl.pathname;

    if (p === '/api/state') {
      const isLite = parsedUrl.searchParams.get('lite') === '1';
      const clientLyricsSig = parsedUrl.searchParams.get('lyrics_sig') || '';
      let rawLrc = '';
      let wordsyncLines = [];
      let lyricsSource = 'none';
      let captionLabel = null;
      if (!isLite) {
        // Fetch lyrics BEFORE sampling state so slow remote LRC lookups never make track.position stale.
        const lyr = await this.ipc.getLyrics();
        rawLrc = lyr.raw_lrc || '';
        if (Array.isArray(lyr.wordsync_lines) && lyr.wordsync_lines.length > 0) {
          wordsyncLines = lyr.wordsync_lines;
        } else {
          wordsyncLines = this._parseWordsyncCached(lyr.lyricsfile);
        }
        lyricsSource = String(lyr.lyrics_source || 'none');
        captionLabel = lyr.caption_label !== undefined ? lyr.caption_label : null;
      }
      const state = await this.ipc.getState();

      let trackDict = {
        title: 'Verse',
        artist: 'Ambient Record Player',
        album: 'Ready for Spotify',
        duration: 240,
        position: 0,
        playing: false,
        artwork_url: '',
        source: 'mpris',
      };

      if (state && state.track && typeof state.track === 'object') {
        const t = state.track;
        const durationSec = Number(t.duration || 240);
        let posSec = Math.max(0, Number(t.position || 0));
        if (t.playing && typeof t.captured_at === 'number' && Number.isFinite(t.captured_at) && t.captured_at > 0) {
          const elapsed = Math.max(0, Date.now() / 1000 - t.captured_at);
          if (elapsed < 300) {
            posSec = durationSec > 0 ? Math.min(durationSec, posSec + elapsed) : posSec + elapsed;
          }
        }
        const rawSource = String(t.source || '');
        const trackSource = rawSource.startsWith('browser:') ? rawSource : 'spotify_mpris';
        trackDict = {
          title: t.title || 'Unknown Track',
          artist: t.artist || 'Unknown Artist',
          album: t.album || '',
          duration: durationSec,
          position: posSec,
          playing: Boolean(t.playing),
          artwork_url: this._registerArtworkUrl(t.artwork_url || ''),
          volume: t.volume !== undefined && t.volume !== null ? Number(t.volume) : 1.0,
          source: trackSource,
        };
      }

      let lyricsSig = '';
      let lyricsUnchanged = false;
      if (!isLite) {
        const sigSrc =
          `${trackDict.title}::${trackDict.artist}::` +
          `${lyricsSource}::${captionLabel || ''}::` +
          `${rawLrc.length}::${wordsyncLines.length}::` +
          `${rawLrc.slice(0, 64)}::${rawLrc.slice(-64)}`;
        lyricsSig = crypto.createHash('md5').update(sigSrc, 'utf8').digest('hex').slice(0, 12);
        if (clientLyricsSig && clientLyricsSig === lyricsSig) {
          lyricsUnchanged = true;
          rawLrc = '';
          wordsyncLines = [];
        }
      }

      const payload = {
        status: 'ok',
        track: trackDict,
        lrc: rawLrc,
        wordsync_lines: wordsyncLines,
        lyrics_source: lyricsSource,
        caption_label: captionLabel,
        lyrics_sig: lyricsSig,
        settings: this.loadMotionSettings(),
        powerState: this.getPowerState(),
        backdropVersion: 0,
      };
      if (lyricsUnchanged) {
        payload.lyrics_unchanged = true;
      }

      this._sendJson(res, req, 200, payload);
      return;
    }

    if (p.startsWith('/api/artwork/')) {
      const token = p.slice('/api/artwork/'.length).replace(/^\/+|\/+$/g, '');
      const localPath = this.artworkAllowlist.get(token);
      if (!localPath || !fs.existsSync(localPath)) {
        res.writeHead(404, this._commonHeaders(req));
        res.end('Artwork not found');
        return;
      }
      try {
        const data = fs.readFileSync(localPath);
        const mime = sniffImageMime(data, localPath);
        res.writeHead(200, this._commonHeaders(req, {
          'Content-Type': mime,
          'Content-Length': String(data.length),
        }));
        res.end(data);
      } catch {
        res.writeHead(404, this._commonHeaders(req));
        res.end('Artwork unreadable');
      }
      return;
    }

    if (p === '/api/displays') {
      this._sendJson(res, req, 200, { status: 'ok', displays: this.getDisplays() });
      return;
    }
    if (p === '/api/weather') {
      this._sendJson(res, req, 200, { status: 'ok', weather: await this.ipc.getWeather() });
      return;
    }
    if (p === '/api/power-state') {
      this._sendJson(res, req, 200, { status: 'ok', powerState: this.getPowerState() });
      return;
    }
    if (p === '/api/beat') {
      this._sendJson(res, req, 200, { status: 'ok', beat: await this.ipc.getBeat() });
      return;
    }
    if (p === '/api/settings') {
      this._sendJson(res, req, 200, { status: 'ok', settings: this.loadMotionSettings() });
      return;
    }
    if (p === '/api/lyrics') {
      this._sendJson(res, req, 200, { status: 'ok', data: await this.ipc.getLyrics() });
      return;
    }
    if (p === '/api/diagnostics') {
      const [st, lyr, beat] = await Promise.all([
        this.ipc.getState(),
        this.ipc.getLyrics(),
        this.ipc.getBeat(),
      ]);
      const diag = await this.ipc.getDiagnostics();
      const blStatus = this.browserLink.getStatus(this._bridgeUrl());
      let payload;
      if (diag && 'player_connected' in diag) {
        const resolvedPlatform = getDiagnosticsPlatform();
        payload = {
          platform: resolvedPlatform,
          audioBackend: getAudioBackendForPlatform(resolvedPlatform),
          playerConnected: Boolean(diag.player_connected),
          mprisPlayerName: String(diag.mpris_player_name || ''),
          trackTitle: String(diag.track_title || ''),
          trackArtist: String(diag.track_artist || ''),
          lyricsSyncMode: String(diag.lyrics_sync_mode || 'none'),
          lyricsSource: String(diag.lyrics_source || 'none'),
          captionLabel: diag.caption_label !== undefined ? diag.caption_label : null,
          browserConnected: Boolean(diag.browser_connected) || Boolean(blStatus.connected),
          browserName: String(diag.browser_name || blStatus.browserName || ''),
          audioCaptureActive: Boolean(diag.audio_capture_active),
        };
      } else {
        payload = buildDiagnosticsPayload(st, lyr, beat, blStatus);
      }
      this._sendJson(res, req, 200, { status: 'ok', diagnostics: payload });
      return;
    }
    if (p === '/api/browser/status') {
      if (!this._authorizeLoopbackGet(req, res)) return;
      this._sendJson(res, req, 200, { status: 'ok', ...this.browserLink.getStatus(this._bridgeUrl()) });
      return;
    }
    if (p === '/api/browser/extension.zip') {
      if (!this._authorizeLoopbackGet(req, res)) return;
      const targetBrowser = parsedUrl.searchParams.get('browser') || 'chromium';
      try {
        const zipBuf = this.browserLink.buildExtensionZipBytes(this._bridgeUrl(), targetBrowser);
        res.writeHead(200, this._commonHeaders(req, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="Verse-Browser-Extension.zip"',
          'Content-Length': String(zipBuf.length),
        }));
        res.end(zipBuf);
      } catch (err) {
        this._sendJson(res, req, 404, { status: 'error', message: String(err.message || err) });
      }
      return;
    }
    if (p === '/api/sync-offset') {
      const s = this.loadMotionSettings();
      this._sendJson(res, req, 200, {
        status: 'ok',
        syncOffsetMs: s.syncOffsetMs,
        syncOffsetTrackKey: s.syncOffsetTrackKey,
      });
      return;
    }
    if (p === '/api/island_pos') {
      const pos = typeof this.handlers.getIslandPos === 'function'
        ? this.handlers.getIslandPos()
        : this.loadWidgetPos();
      this._sendJson(res, req, 200, { status: 'ok', pos });
      return;
    }
    if (p === '/api/lyrics_window') {
      this._sendJson(res, req, 200, { status: 'ok', ...this.getLyricsWindowState() });
      return;
    }
    if (p === '/api/update/status') {
      this._sendJson(res, req, 200, { status: 'ok', update: this.updateManager.getState() });
      return;
    }

    if (p.startsWith('/api/notch/')) {
      await this._handleNotchGet(req, res, parsedUrl);
      return;
    }

    if (p.startsWith('/api/')) {
      res.writeHead(404, this._commonHeaders(req));
      res.end('Not found');
      return;
    }

    // Serve static SPA assets from web/dist cleanly (strict path containment)
    const distRoot = path.resolve(this.distDir);
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    let filePath = path.resolve(distRoot, rel);
    const insideDist = filePath === distRoot || filePath.startsWith(distRoot + path.sep);
    if (!insideDist || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distRoot, 'index.html');
    }

    if (path.basename(filePath) === 'index.html') {
      let html = fs.readFileSync(filePath, 'utf8');
      const tokenScript = `<script>window.__AURASTAGE_TOKEN=${JSON.stringify(this.bridgeToken)};</script>`;
      html = html.includes('</head>')
        ? html.replace('</head>', `${tokenScript}</head>`)
        : tokenScript + html;
      const buf = Buffer.from(html, 'utf8');
      res.writeHead(200, this._commonHeaders(req, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': String(buf.length),
      }));
      res.end(buf);
      return;
    }

    const data = fs.readFileSync(filePath);
    const mime = MIME_BY_EXT[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, this._commonHeaders(req, {
      'Content-Type': mime,
      'Content-Length': String(data.length),
    }));
    res.end(data);
  }

  async _handleBrowserExtensionPost(req, res, parsedUrl) {
    const p = parsedUrl.pathname;
    let bodyObj = {};
    try {
      const maxBytes = p === '/api/browser/sync' ? MAX_BROWSER_SYNC_BYTES : 2 * 1024 * 1024;
      const raw = await this._readBody(req, maxBytes);
      bodyObj = raw ? JSON.parse(raw) : {};
    } catch (err) {
      const code = err && err.statusCode ? err.statusCode : 400;
      this._sendJson(res, req, code, { status: 'error', message: String(err.message || err) });
      return;
    }
    if (!bodyObj || typeof bodyObj !== 'object' || Array.isArray(bodyObj)) {
      this._sendJson(res, req, 400, { status: 'error', message: 'Expected JSON object' });
      return;
    }

    if (p === '/api/browser/sync') {
      this.browserLink.recordSync(bodyObj);
      await this.ipc.browserSync(bodyObj);
      this._sendJson(res, req, 200, {
        status: 'ok',
        commands: this.browserLink.popCommands(),
        settings: this._extensionSettingsPayload(),
      });
      return;
    }
    if (p === '/api/browser/heartbeat') {
      this.browserLink.recordHeartbeat(bodyObj);
      this._sendJson(res, req, 200, {
        status: 'ok',
        commands: this.browserLink.popCommands(),
        settings: this._extensionSettingsPayload(),
      });
      return;
    }
    if (p === '/api/browser/gone') {
      this.browserLink.recordGone();
      await this.ipc.clearBrowserState();
      this._sendJson(res, req, 200, { status: 'ok' });
      return;
    }
    this._sendJson(res, req, 404, { status: 'error', message: 'Not found' });
  }

  async _handlePost(req, res, parsedUrl) {
    const p = parsedUrl.pathname;
    if (BROWSER_EXTENSION_PATHS.has(p)) {
      if (!this._authorizeExtensionPost(req, res)) return;
      await this._handleBrowserExtensionPost(req, res, parsedUrl);
      return;
    }
    if (!this._authorizePost(req, res)) return;
    let bodyObj;
    try {
      const raw = await this._readBody(req);
      bodyObj = raw ? JSON.parse(raw) : {};
    } catch (err) {
      const code = err && err.statusCode ? err.statusCode : 400;
      this._sendJson(res, req, code, { status: 'error', message: String(err.message || err) });
      return;
    }

    if (p === '/api/browser/download-extension') {
      try {
        const targetBrowser = bodyObj.targetBrowser || 'chromium';
        const result = this.browserLink.exportExtensionBundle(this._bridgeUrl(), targetBrowser);
        if (bodyObj.openFolder) {
          await this.browserLink.openExtensionFolder(this._bridgeUrl());
        }
        this._sendJson(res, req, 200, { status: 'ok', ...result });
      } catch (err) {
        const code = err && err.code === 'ENOENT' ? 404 : 500;
        this._sendJson(res, req, code, { status: 'error', message: String(err.message || err) });
      }
      return;
    }
    if (p === '/api/browser/open-folder') {
      try {
        const result = await this.browserLink.openExtensionFolder(this._bridgeUrl());
        this._sendJson(res, req, 200, { status: 'ok', ...result });
      } catch (err) {
        const code = err && err.code === 'ENOENT' ? 404 : 500;
        this._sendJson(res, req, code, { status: 'error', message: String(err.message || err) });
      }
      return;
    }
    if (p === '/api/browser/regenerate-token') {
      this.browserLink.regenerateToken();
      this._sendJson(res, req, 200, { status: 'ok', ...this.browserLink.getStatus(this._bridgeUrl()) });
      return;
    }
    if (p === '/api/browser/disconnect') {
      await this.ipc.clearBrowserState();
      this.browserLink.recordGone({ resetSeen: true });
      this._sendJson(res, req, 200, { status: 'ok', ...this.browserLink.getStatus(this._bridgeUrl()) });
      return;
    }

    if (p === '/api/sync-offset') {
      const updated = this.saveMotionSettings({
        syncOffsetMs: bodyObj.syncOffsetMs ?? 0,
        syncOffsetTrackKey: bodyObj.syncOffsetTrackKey ?? '',
      });
      this._sendJson(res, req, 200, { status: 'ok', settings: updated });
      return;
    }

    if (p === '/api/settings') {
      const target = bodyObj.settings || bodyObj;
      const updated = this.saveMotionSettings(target);
      this._sendJson(res, req, 200, { status: 'ok', settings: updated });
      return;
    }

    if (p === '/api/update/check') {
      const state = await this.updateManager.checkForUpdates({ background: true });
      this._sendJson(res, req, 200, { status: 'ok', update: state });
      return;
    }

    if (p === '/api/update/download') {
      const state = await this.updateManager.downloadUpdate({ background: true });
      this._sendJson(res, req, 200, { status: 'ok', update: state });
      return;
    }

    if (p === '/api/update/install') {
      const state = await this.updateManager.installUpdate();
      this._sendJson(res, req, 200, { status: 'ok', update: state });
      return;
    }

    if (p === '/api/update/open-release') {
      const targetUrl = bodyObj.url || this.updateManager.getState().releaseUrl;
      const opened = isSafeUpdateUrl(targetUrl) ? Boolean(this.handlers.onOpenReleasePage?.(targetUrl)) : false;
      this._sendJson(res, req, 200, { status: 'ok', opened });
      return;
    }

    if (p.startsWith('/api/notch/')) {
      await this._handleNotchPost(req, res, parsedUrl, bodyObj);
      return;
    }

    if (p === '/api/command') {
      const action = bodyObj.action;
      const payload = bodyObj.payload !== undefined ? bodyObj.payload : bodyObj.value;

      if (action === 'debug_log') {
        try {
          fs.mkdirSync(this.configDir, { recursive: true });
          fs.appendFileSync(path.join(this.configDir, 'aurastage_debug.log'), `${JSON.stringify(payload)}\n`, 'utf8');
        } catch {
          // ignore
        }
        this._sendJson(res, req, 200, { status: 'ok' });
        return;
      }

      if (action === 'start_window_drag') {
        this.handlers.onIslandDrag?.();
      } else if (action === 'move_island' && payload) {
        this.handlers.onIslandMoveDelta?.(Number(payload.deltaX || 0), Number(payload.deltaY || 0));
      } else if (action === 'set_island_pos' && payload) {
        this.handlers.onIslandSetPos?.(Number(payload.x || 0), Number(payload.y || 14));
      } else if (action === 'save_island_pos') {
        this.handlers.onSaveIslandPos?.();
      } else if (action === 'resize_island' && payload) {
        this.handlers.onResizeIsland?.(Number(payload.width || 440), Number(payload.height || 290));
      } else if (action === 'set_island_clip') {
        // Electron handles per-pixel alpha transparency natively; ignore legacy Win32 region clipping.
      } else if (action === 'set_island_focus') {
        const focused = typeof payload === 'object' && payload !== null ? Boolean(payload.focused) : Boolean(payload);
        this.handlers.onFocusIsland?.(focused);
      } else if (action === 'reset_island') {
        this.handlers.onResetIsland?.();
      } else if (action === 'set_island_mode' && payload) {
        const mode = typeof payload === 'string' ? payload : payload.mode || 'compact';
        this.handlers.onSetIslandMode?.(mode);
      } else if (action === 'set_island_tab' && payload) {
        const tab = typeof payload === 'string' ? payload : payload.tab || 'player';
        this.handlers.onEvalJs?.(`window.setIslandTab && window.setIslandTab(${JSON.stringify(tab)});`);
      } else if (action === 'eval_js' && payload) {
        const script = typeof payload === 'string' ? payload : payload.script || '';
        this.handlers.onEvalJs?.(script);
      } else if (action === 'open_preview') {
        this.handlers.onOpenPreview?.();
      } else if (action === 'quit') {
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action });
        setImmediate(() => this.handlers.onQuit?.());
        return;
      } else if (action === 'play_pause') {
        const st = await this.ipc.getState();
        const src = String((st && st.track && st.track.source) || '');
        if (src.startsWith('browser:')) {
          this.browserLink.enqueueCommand('toggle');
        } else {
          await this.ipc.playerAction(action);
        }
      } else if (action === 'next' || action === 'previous') {
        await this.ipc.playerAction(action);
      } else if (action === 'seek' && payload !== undefined && payload !== null) {
        const st = await this.ipc.getState();
        const src = String((st && st.track && st.track.source) || '');
        if (src.startsWith('browser:')) {
          this.browserLink.enqueueCommand('seek', Number(payload));
        } else {
          await this.ipc.setPosition(Number(payload));
        }
      } else if (action === 'seek_delta' && payload !== undefined && payload !== null) {
        const st = await this.ipc.getState();
        const src = String((st && st.track && st.track.source) || '');
        if (src.startsWith('browser:')) {
          this.browserLink.enqueueCommand('skip', Number(payload));
        } else {
          await this.ipc.seekDelta(Number(payload));
        }
      } else if (action === 'set_volume' && payload !== undefined && payload !== null) {
        await this.ipc.setVolume(Number(payload));
      } else if (action === 'save_settings' && payload) {
        const updated = this.saveMotionSettings(payload);
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, settings: updated });
        return;
      } else if (action === 'set_palette' && payload) {
        this.setCurrentPalette(payload);
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action });
        return;
      } else if (action === 'set_lyrics_edit') {
        const enabled = typeof payload === 'object' && payload !== null ? Boolean(payload.enabled) : Boolean(payload);
        const cur = this.setLyricsEditMode(enabled);
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, editMode: cur });
        return;
      } else if (action === 'toggle_lyrics_edit') {
        const cur = this.setLyricsEditMode(!this.lyricsEditMode);
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, editMode: cur });
        return;
      } else if (action === 'start_lyrics_drag') {
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        const started = Boolean(this.handlers.onStartLyricsDrag?.(mon));
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, started });
        return;
      } else if (action === 'start_lyrics_resize' && payload) {
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        const edge = typeof payload === 'object' && payload !== null ? String(payload.edge || 'se') : 'se';
        const started = Boolean(this.handlers.onStartLyricsResize?.(edge, mon));
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, started });
        return;
      } else if (action === 'move_lyrics' && payload) {
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        this.moveLyricsWindow(Number(payload.deltaX || 0), Number(payload.deltaY || 0), mon);
      } else if (action === 'resize_lyrics' && payload) {
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        this.resizeLyricsWindow(
          Number(payload.width || 800),
          Number(payload.height || 400),
          payload.x,
          payload.y,
          mon,
        );
      } else if (action === 'set_lyrics_preset' && payload) {
        const preset = typeof payload === 'object' && payload !== null ? payload.preset || 'medium' : String(payload);
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        this.snapLyricsPreset(preset, mon);
      } else if (action === 'save_lyrics_pos') {
        this.handlers.onSaveLyricsPos?.();
        this.saveLyricsPositions();
      } else if (action === 'snap_lyrics_fullscreen') {
        const mon = typeof payload === 'object' && payload !== null ? payload.mon : null;
        this.snapLyricsPreset('fullscreen', mon);
      } else if (action === 'check_updates') {
        const state = await this.updateManager.checkForUpdates({ background: true });
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, update: state });
        return;
      } else if (action === 'download_update') {
        const state = await this.updateManager.downloadUpdate({ background: true });
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, update: state });
        return;
      } else if (action === 'install_update') {
        const state = await this.updateManager.installUpdate();
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, update: state });
        return;
      } else if (action === 'open_release_page') {
        const rawUrl = typeof payload === 'string' ? payload : payload?.url;
        const targetUrl = rawUrl || this.updateManager.getState().releaseUrl;
        const opened = isSafeUpdateUrl(targetUrl) ? Boolean(this.handlers.onOpenReleasePage?.(targetUrl)) : false;
        this._sendJson(res, req, 200, { status: 'ok', dispatched: action, opened });
        return;
      }

      this._sendJson(res, req, 200, { status: 'ok', dispatched: action });
      return;
    }

    res.writeHead(404, this._commonHeaders(req));
    res.end('Not found');
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        try {
          if (req.method === 'OPTIONS') {
            const origin = (req.headers.origin || '').trim();
            const isExtPath = this._isExtensionCorsPath(req);
            const allowed = isExtPath
              ? isAllowedExtensionOrigin(origin)
              : (!origin || isLoopbackOrigin(origin));
            if (!allowed) {
              res.writeHead(403, { 'Content-Length': '0' });
              res.end();
              return;
            }
            res.writeHead(200, this._commonHeaders(req, { 'Content-Length': '0' }));
            res.end();
            return;
          }

          const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
          if (req.method === 'GET') {
            await this._handleGet(req, res, parsedUrl);
          } else if (req.method === 'POST') {
            await this._handlePost(req, res, parsedUrl);
          } else {
            res.writeHead(405, this._commonHeaders(req));
            res.end('Method not allowed');
          }
        } catch (err) {
          if (!res.headersSent) {
            this._sendJson(res, req, 500, { status: 'error', message: String(err) });
          } else {
            res.end();
          }
        }
      });

      const basePort = this.port;
      const candidates =
        basePort > 0 && this.allowFallback
          ? [...Array.from({ length: 20 }, (_, i) => basePort + i).filter(p => p < 65536), 0]
          : [Math.max(0, basePort)];

      let idx = 0;
      const tryListen = () => {
        const candidate = candidates[idx];
        const onError = err => {
          this.server.removeListener('listening', onListening);
          if (err && err.code === 'EADDRINUSE' && idx + 1 < candidates.length) {
            idx += 1;
            tryListen();
            return;
          }
          reject(err);
        };
        const onListening = () => {
          this.server.removeListener('error', onError);
          const addr = this.server.address();
          if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
            this.port = addr.port;
          }
          resolve();
        };
        this.server.once('error', onError);
        this.server.once('listening', onListening);
        this.server.listen(candidate, '127.0.0.1');
      };
      tryListen();
    });
  }

  async _handleNotchGet(req, res, parsedUrl) {
    const svc = this.notchServices;
    const p = parsedUrl.pathname;
    try {
      if (p === '/api/notch/system') return this._sendJson(res, req, 200, { status: 'ok', system: await svc.getSystemStats() });
      if (p === '/api/notch/privacy') return this._sendJson(res, req, 200, { status: 'ok', privacy: await svc.getPrivacyStatus() });
      if (p === '/api/notch/controls/focus') return this._sendJson(res, req, 200, { status: 'ok', focus: await svc.getFocusState() });
      if (p === '/api/notch/controls/volume') return this._sendJson(res, req, 200, { status: 'ok', volume: await svc.getSystemVolume() });
      if (p === '/api/notch/mixer') return this._sendJson(res, req, 200, { status: 'ok', ...(await svc.listMixerApps()) });
      if (p === '/api/notch/karaoke/status') return this._sendJson(res, req, 200, { status: 'ok', karaoke: svc.getKaraokeStatus() });
      if (p === '/api/notch/clipboard') return this._sendJson(res, req, 200, { status: 'ok', items: svc.getClipboardItems() });
      if (p === '/api/notch/shelf') return this._sendJson(res, req, 200, { status: 'ok', items: svc.getShelfItems() });
      if (p === '/api/notch/convert/capabilities') return this._sendJson(res, req, 200, { status: 'ok', capabilities: svc.getConvertCapabilities() });
      if (p.startsWith('/api/notch/convert/download/')) {
        const token = p.slice('/api/notch/convert/download/'.length).replace(/^\/+|\/+$/g, '');
        const fpath = svc.resolveDownloadPath(token);
        if (!fpath) { res.writeHead(404, this._commonHeaders(req)); res.end('Not found'); return; }
        const data = fs.readFileSync(fpath);
        res.writeHead(200, this._commonHeaders(req, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${path.basename(fpath)}"`,
          'Content-Length': String(data.length),
        }));
        res.end(data);
        return;
      }
      if (p === '/api/notch/vault/status') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.getVaultStatus() });
      if (p === '/api/notch/vault/items') return this._sendJson(res, req, 200, { status: 'ok', ...svc.getVaultItems() });
      if (p === '/api/notch/ask/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.getAskConfig() });
      if (p === '/api/notch/agents') return this._sendJson(res, req, 200, { status: 'ok', agents: await svc.getRunningAgents(), checkedAt: Date.now() });
      if (p === '/api/notch/trading/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.getTradingConfig() });
      if (p === '/api/notch/trading/summary') return this._sendJson(res, req, 200, { status: 'ok', trading: await svc.getTradingSummary() });
      if (p === '/api/notch/trading/edgrapi') {
        const view = parsedUrl.searchParams.get('view') || 'congress';
        const ticker = parsedUrl.searchParams.get('ticker') || '';
        const force = ['1', 'true', 'yes'].includes((parsedUrl.searchParams.get('force') || '').toLowerCase());
        return this._sendJson(res, req, 200, { status: 'ok', result: await svc.queryEdgrapi(view, ticker, force) });
      }
      if (p === '/api/notch/trading/chart') {
        const ticker = parsedUrl.searchParams.get('ticker') || '';
        const rng = parsedUrl.searchParams.get('range') || '1mo';
        return this._sendJson(res, req, 200, { status: 'ok', chart: await svc.getTradingChart(ticker, rng) });
      }
      if (p === '/api/notch/trading/charts') {
        const rawTickers = parsedUrl.searchParams.get('tickers') || '';
        const tickers = rawTickers ? rawTickers.split(',').map(s => s.trim()).filter(Boolean) : undefined;
        const rng = parsedUrl.searchParams.get('range') || '5d';
        return this._sendJson(res, req, 200, { status: 'ok', charts: await svc.getTradingWatchlistCharts(tickers, rng) });
      }
      if (p === '/api/notch/discord/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.getDiscordConfig() });
      if (p === '/api/notch/discord/status') return this._sendJson(res, req, 200, { status: 'ok', discord: svc.getDiscordStatus() });
      if (p === '/api/notch/weather/search') return this._sendJson(res, req, 200, { status: 'ok', results: await svc.searchWeatherCities(parsedUrl.searchParams.get('q') || '') });
      if (p === '/api/notch/weather') {
        const rl = parsedUrl.searchParams.get('lat');
        const rn = parsedUrl.searchParams.get('lon');
        const lat = rl !== null && rl !== '' ? Number(rl) : null;
        const lon = rn !== null && rn !== '' ? Number(rn) : null;
        return this._sendJson(res, req, 200, { status: 'ok', weather: await svc.getEnhancedWeather(lat, lon, parsedUrl.searchParams.get('city') || '', parsedUrl.searchParams.get('unit') || 'c') });
      }
      if (p.startsWith('/api/notch/store/')) {
        const key = p.slice('/api/notch/store/'.length).replace(/^\/+|\/+$/g, '');
        return this._sendJson(res, req, 200, { status: 'ok', value: svc.getStore(key) });
      }
      this._sendJson(res, req, 404, { status: 'error', message: 'Not found' });
    } catch (err) {
      this._sendJson(res, req, 500, { status: 'error', message: String(err.message || err) });
    }
  }

  async _handleNotchPost(req, res, parsedUrl, data) {
    const svc = this.notchServices;
    const p = parsedUrl.pathname;
    try {
      if (p === '/api/notch/controls/focus') return this._sendJson(res, req, 200, { status: 'ok', focus: await svc.setFocusState(Boolean(data.active)) });
      if (p === '/api/notch/controls/volume') return this._sendJson(res, req, 200, { status: 'ok', volume: await svc.setSystemVolume(data.level, data.muted) });
      if (p === '/api/notch/mixer') return this._sendJson(res, req, 200, { status: 'ok', ...(await svc.setMixerApp(data.id, data.level, data.muted)) });
      if (p === '/api/notch/karaoke' || p === '/api/notch/karaoke/install-ai' || p === '/api/notch/karaoke/recover') {
        return this._sendJson(res, req, 200, { status: 'ok', karaoke: svc.getKaraokeStatus(), settings: this.cachedSettings || DEFAULT_MOTION_SETTINGS });
      }
      if (p === '/api/notch/media/focus-app') return this._sendJson(res, req, 200, { status: 'ok', focused: await svc.focusPlayingApp(data.source, data.title) });
      if (p === '/api/notch/clipboard/copy') return this._sendJson(res, req, 200, { status: 'ok', copied: svc.copyClipboardItem(data.id) });
      if (p === '/api/notch/clipboard/delete') return this._sendJson(res, req, 200, { status: 'ok', items: svc.deleteClipboardItem(data.id) });
      if (p === '/api/notch/clipboard/clear') return this._sendJson(res, req, 200, { status: 'ok', items: svc.clearClipboardItems() });
      if (p === '/api/notch/shelf/add') return this._sendJson(res, req, 200, { status: 'ok', items: svc.addShelfItems(data.paths, data.uploads) });
      if (['/api/notch/shelf/open', '/api/notch/shelf/reveal', '/api/notch/shelf/copy', '/api/notch/shelf/delete', '/api/notch/shelf/clear'].includes(p)) {
        const act = p.split('/').pop();
        return this._sendJson(res, req, 200, { status: 'ok', ...svc.shelfAction(data.id, act) });
      }
      if (p === '/api/notch/convert') return this._sendJson(res, req, 200, { status: 'ok', ...(await svc.convertFile(data.targetFormat, data.path, data.upload)) });
      if (p === '/api/notch/vault/setup') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.vaultSetup(data.pin) });
      if (p === '/api/notch/vault/unlock') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.vaultUnlock(data.pin) });
      if (p === '/api/notch/vault/lock') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.vaultLock() });
      if (p === '/api/notch/vault/reset') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.vaultReset() });
      if (p === '/api/notch/vault/settings') return this._sendJson(res, req, 200, { status: 'ok', vault: svc.vaultUpdateSettings(data.pin, data.requirePinPasswords, data.requirePinTotp, data.newPin) });
      if (p === '/api/notch/vault/passwords') return this._sendJson(res, req, 200, { status: 'ok', ...svc.vaultUpsertPassword(data.name, data.username, data.password, data.id) });
      if (p === '/api/notch/vault/passwords/reveal') return this._sendJson(res, req, 200, { status: 'ok', password: svc.vaultRevealPassword(data.id) });
      if (p === '/api/notch/vault/passwords/copy') return this._sendJson(res, req, 200, { status: 'ok', copied: svc.vaultCopyPassword(data.id, data.field) });
      if (p === '/api/notch/vault/passwords/delete') return this._sendJson(res, req, 200, { status: 'ok', ...svc.vaultDeletePassword(data.id) });
      if (p === '/api/notch/vault/totp') return this._sendJson(res, req, 200, { status: 'ok', ...svc.vaultAddTotp(data) });
      if (p === '/api/notch/vault/totp/copy') return this._sendJson(res, req, 200, { status: 'ok', copied: svc.vaultCopyTotp(data.id) });
      if (p === '/api/notch/vault/totp/delete') return this._sendJson(res, req, 200, { status: 'ok', ...svc.vaultDeleteTotp(data.id) });
      if (p === '/api/notch/ask/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.saveAskConfig(data) });
      if (p === '/api/notch/ask/chat') {
        res.writeHead(200, this._commonHeaders(req, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'close' }));
        try {
          await svc.streamAskChat(res, data);
        } catch (err) {
          res.write(`data: ${JSON.stringify({ error: String(err.message || err).replace(/^FORBIDDEN:/, '') })}\n\n`);
        }
        res.end();
        return;
      }
      if (p === '/api/notch/agents/focus') return this._sendJson(res, req, 200, { status: 'ok', ...(await svc.focusAgent(data)) });
      if (p === '/api/notch/agents/report') return this._sendJson(res, req, 200, { status: 'ok', ...(await svc.reportAgent(data)) });
      if (p === '/api/notch/trading/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.saveTradingConfig(data) });
      if (p === '/api/notch/discord/config') return this._sendJson(res, req, 200, { status: 'ok', config: svc.saveDiscordConfig(data) });
      if (p === '/api/notch/discord/action') return this._sendJson(res, req, 200, { status: 'ok', discord: svc.getDiscordStatus() });
      if (p.startsWith('/api/notch/store/')) {
        const key = p.slice('/api/notch/store/'.length).replace(/^\/+|\/+$/g, '');
        return this._sendJson(res, req, 200, { status: 'ok', value: svc.setStore(key, data.value) });
      }
      this._sendJson(res, req, 404, { status: 'error', message: 'Not found' });
    } catch (err) {
      const msg = String(err.message || err);
      const code = msg.startsWith('FORBIDDEN:') ? 403 : msg.startsWith('NOTFOUND:') ? 404 : 400;
      this._sendJson(res, req, code, { status: 'error', message: msg.replace(/^(FORBIDDEN|NOTFOUND):/, '') });
    }
  }

  stop() {
    this.notchServices?.destroy?.();
    return new Promise(resolve => {
      if (!this.server) {
        resolve();
        return;
      }
      const srv = this.server;
      this.server = null;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(finish, 120);
      try {
        srv.close(() => {
          clearTimeout(timer);
          finish();
        });
        // Close HTTP keep-alive connections immediately so Quit never stalls waiting for idle sockets.
        if (typeof srv.closeAllConnections === 'function') {
          srv.closeAllConnections();
        }
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
  }
}

module.exports = {
  BridgeServer,
  DEFAULT_MOTION_SETTINGS,
  LYRICS_MIN_H,
  LYRICS_MIN_W,
  LYRICS_PRESETS,
  PORT,
  WIDGET_GEOMETRIES,
  buildDiagnosticsPayload,
  clampLyricsGeometry,
  computeResizedRect,
  getAudioBackendForPlatform,
  getDiagnosticsPlatform,
  getWidgetSize,
  isLoopbackOrigin,
  normalizeMotionSettings,
  parseWordsyncYaml,
};
