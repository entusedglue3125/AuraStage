'use strict';

const { app, BrowserWindow, Menu, Tray, clipboard, globalShortcut, nativeImage, nativeTheme, powerMonitor, powerSaveBlocker, screen, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { BridgeServer, PORT, clampLyricsGeometry, computeResizedRect, getWidgetSize } = require('./bridge');
const { AuraStageIpcClient, defaultConfigDir } = require('./ipc-client');
const { isSafeUpdateUrl } = require('./updater');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

// Ensure native macOS menus/about/dock labels always say "Verse", never "aurastage-desktop".
if (isMac && typeof app.setName === 'function') {
  app.setName('Verse');
}
if (isWin) {
  app.setAppUserModelId('com.verse.aurastage');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

const configDir = defaultConfigDir();
const logPath = path.join(configDir, 'aurastage-electron.log');

function logLine(level, msg) {
  const line = `${new Date().toISOString()} [${level}] ${msg}\n`;
  try {
    fs.mkdirSync(configDir, { recursive: true });
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // ignore log write failures
  }
}

function resolveDistDir() {
  const candidates = [
    process.env.AURASTAGE_DIST_DIR,
    path.join(process.resourcesPath || '', 'web', 'dist'),
    path.join(__dirname, 'web', 'dist'),
    path.resolve(__dirname, '..', '..', 'web', 'dist'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return path.resolve(__dirname, '..', '..', 'web', 'dist');
}

function ensureExecutable(filePath) {
  if (isWin) return true;
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    try {
      fs.chmodSync(filePath, 0o755);
      logLine('INFO', `Set executable permissions (0755) on ${filePath}`);
      return true;
    } catch (err) {
      logLine('WARN', `Failed to set executable permissions on ${filePath}: ${err && err.message ? err.message : err}`);
      return false;
    }
  }
}

function resolveDaemonExe() {
  if (isWin) {
    const candidates = [
      path.join(path.dirname(process.execPath), 'aurastaged.exe'),
      path.join(process.resourcesPath || '', 'aurastaged.exe'),
      path.resolve(__dirname, '..', '..', 'target', 'release', 'aurastaged.exe'),
      path.resolve(__dirname, '..', '..', 'target', 'debug', 'aurastaged.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'aurastage', 'aurastaged.exe'),
    ].filter(Boolean);
    for (const exe of candidates) {
      if (fs.existsSync(exe)) return exe;
    }
    return null;
  }

  const packagedCandidates = app.isPackaged
    ? [
        path.join(process.resourcesPath || '', 'bin', 'aurastaged'),
        path.join(process.resourcesPath || '', 'aurastaged'),
        path.join(path.dirname(process.execPath), 'aurastaged'),
      ]
    : [];
  const devCandidates = [
    path.resolve(__dirname, '..', '..', 'target', 'aarch64-apple-darwin', 'release', 'aurastaged'),
    path.resolve(__dirname, '..', '..', 'target', 'x86_64-apple-darwin', 'release', 'aurastaged'),
    path.resolve(__dirname, '..', '..', 'target', 'release', 'aurastaged'),
    path.resolve(__dirname, '..', '..', 'target', 'debug', 'aurastaged'),
    path.join(process.resourcesPath || '', 'bin', 'aurastaged'),
    path.join(process.resourcesPath || '', 'aurastaged'),
  ];
  const candidates = [...packagedCandidates, ...devCandidates].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      ensureExecutable(exe);
      return exe;
    }
  }
  return null;
}

function resolveIconPath() {
  const candidates = isWin
    ? [
        path.join(process.resourcesPath || '', 'verse.ico'),
        path.join(process.resourcesPath || '', 'aurastage.ico'),
        path.join(__dirname, 'verse.ico'),
        path.resolve(__dirname, '..', 'verse.ico'),
        path.resolve(__dirname, '..', 'aurastage.ico'),
      ]
    : [
        path.join(process.resourcesPath || '', 'icons', '256.png'),
        path.join(process.resourcesPath || '', 'icons', '128.png'),
        path.join(process.resourcesPath || '', 'icons', '48.png'),
        path.resolve(__dirname, '..', '..', 'assets', 'icons', '256.png'),
        path.resolve(__dirname, '..', '..', 'assets', 'icons', '128.png'),
        path.resolve(__dirname, '..', '..', 'assets', 'icons', '48.png'),
        path.join(process.resourcesPath || '', 'verse.ico'),
        path.resolve(__dirname, '..', 'verse.ico'),
      ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost'));
  } catch {
    return false;
  }
}

function isLoopbackBridgeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const u = new URL(rawUrl.trim());
    const activePort = String(bridge && bridge.port ? bridge.port : PORT);
    return (
      u.protocol === 'http:' &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
      u.port === activePort
    );
  } catch {
    return false;
  }
}

function attachWebContentsSecurity(win) {
  if (!win || win.isDestroyed() || !win.webContents) return;
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    if (!isLoopbackBridgeUrl(url)) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });
}

function installApplicationMenu() {
  if (!isMac) return;
  const appName = 'Verse';
  const template = [
    {
      label: appName,
      submenu: [
        { role: 'about', label: `About ${appName}` },
        { type: 'separator' },
        {
          label: 'Settings…',
          accelerator: 'Command+,',
          click: () => {
            openPreview();
            if (previewWin && !previewWin.isDestroyed()) {
              previewWin.webContents
                .executeJavaScript('window.openStudioSettings && window.openStudioSettings();')
                .catch(() => {});
            }
          },
        },
        {
          label: 'Check for Updates…',
          click: () => {
            bridge?.updateManager?.checkForUpdates({ background: true }).catch(() => {});
            openPreview();
            if (previewWin && !previewWin.isDestroyed()) {
              previewWin.webContents
                .executeJavaScript('window.openStudioUpdates && window.openStudioUpdates();')
                .catch(() => {});
            }
          },
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: `Hide ${appName}` },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        {
          label: `Quit ${appName}`,
          accelerator: 'Command+Q',
          click: () => shutdownApp(),
        },
      ],
    },
    {
      label: 'File',
      submenu: [{ role: 'close' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { label: 'Verse Studio', click: () => openPreview() },
        { type: 'separator' },
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function collectDisplays() {
  const all = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const list = all.map((d, idx) => {
    const wa = d.workArea || d.bounds;
    const topInset = Math.max(0, Math.trunc(wa.y - d.bounds.y));
    return {
      name: `DISPLAY${idx + 1}`,
      id: d.id,
      x: Math.trunc(d.bounds.x),
      y: Math.trunc(d.bounds.y),
      width: Math.trunc(d.bounds.width),
      height: Math.trunc(d.bounds.height),
      w: Math.trunc(d.bounds.width),
      h: Math.trunc(d.bounds.height),
      work_x: Math.trunc(wa.x),
      work_y: Math.trunc(wa.y),
      work_w: Math.trunc(wa.width),
      work_h: Math.trunc(wa.height),
      has_notch: isMac && topInset >= 30,
      primary: d.id === primary.id,
      scale_factor: Number(d.scaleFactor || 1.0),
    };
  });
  list.sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || a.x - b.x || a.y - b.y);
  return list;
}

function filterEnabledMonitors(monitors, mode, customNames) {
  if (!Array.isArray(monitors) || monitors.length === 0) return [];
  const m = String(mode || 'all').toLowerCase();
  if (m === 'primary') {
    const pri = monitors.find(x => x.primary);
    return pri ? [pri] : [monitors[0]];
  }
  if (m === 'custom') {
    const allowed = new Set((customNames || []).map(String));
    const filtered = monitors.filter(x => allowed.has(String(x.name)));
    if (filtered.length > 0) return filtered;
    const pri = monitors.find(x => x.primary);
    return pri ? [pri] : [monitors[0]];
  }
  return monitors;
}

function shouldShowIsland(widgetStyle, screenLocked) {
  const st = String(widgetStyle || '').trim().toLowerCase();
  return !['none', 'off', ''].includes(st) && !screenLocked;
}

function shouldRenderOverlay(enabled, playing, locked, editMode = false) {
  if (locked) return false;
  return Boolean(enabled) && (Boolean(playing) || Boolean(editMode));
}

function buildViewUrl(view, monName = null) {
  const activePort = bridge && bridge.port ? bridge.port : PORT;
  const base = `http://127.0.0.1:${activePort}/index.html?view=${encodeURIComponent(String(view))}`;
  return monName ? `${base}&mon=${encodeURIComponent(String(monName))}` : base;
}

function createTrayFallbackImage() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none"><rect x="1" y="1" width="30" height="30" rx="8" fill="#0B0B10" stroke="rgba(255,255,255,0.22)"/><circle cx="16" cy="16" r="10.5" stroke="#F6F7F9" stroke-width="0.9"/><path d="M17 5.6 A10.5 10.5 0 1 0 21.4 25.1 C19.6 25.9 17.8 25.2 16.4 23.7 C15.1 22.4 14 21.1 12.2 20.5 C9.9 19.8 8.6 17.4 8.7 14.4 C8.8 10.4 12.1 6.5 17 5.6 Z" fill="#F6F7F9"/><polygon points="13.4,9.2 14.7,9.2 16.6,14.1 18.5,9.2 19.8,9.2 17.1,15.6 16.1,15.6" fill="#F6F7F9"/></svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

const STYLE_LABELS = {
  big_words: 'Big Words',
  lines: 'Classic Lines',
  lens: 'Glass Lens',
  stars: 'Floating Stars',
  terminal: 'Terminal Mono',
  ship: 'Ship / Drift',
  visual: 'Album Visual',
  branches: 'Motion Branches',
  constellation: 'Constellation',
  bubble: 'Messages Bubble',
  flow: 'Kinetic Flow',
  web: 'Orbital Web',
  glyphs: 'Glyphs',
};

let daemonProc = null;
let bridge = null;
let ipcClient = new AuraStageIpcClient({ configDir });
let previewWin = null;
let islandWin = null;
const lyricsWins = new Map();
const edgeWins = new Map();
const stageWins = new Map();
const standbyWins = new Map();
let tray = null;

let isQuitting = false;
let playbackPlaying = false;
let screenLocked = false;
let previewFocused = false;
let previewLoaded = false;
let awakeBlockerId = null;
const standbyPendingHide = new WeakSet();
let currentWidgetStyle = 'top_island';
let currentIslandMode = 'compact';
let islandDesiredVisible = true;
let activeDragInterval = null;
let watchTimer = null;
let lastWatchKey = '';

function clampIslandBounds(x, y, w, h) {
  const pri = bridge.primaryMon;
  const cx = Math.max(pri.x, Math.min(pri.x + pri.width - w, Math.trunc(x)));
  const cy = Math.max(pri.y, Math.min(pri.y + pri.height - h, Math.trunc(y)));
  return { x: cx, y: cy, width: Math.trunc(w), height: Math.trunc(h) };
}

function setIslandBounds(x, y, w, h) {
  if (!islandWin || islandWin.isDestroyed()) return null;
  const clamped = clampIslandBounds(x, y, w, h);
  islandWin.setBounds(clamped);
  const actual = islandWin.getBounds();
  if (Math.abs(actual.width - clamped.width) > 2 || Math.abs(actual.height - clamped.height) > 2) {
    islandWin.setSize(clamped.width, clamped.height);
    islandWin.setPosition(clamped.x, clamped.y);
  }
  if (islandDesiredVisible && !islandWin.isVisible()) {
    islandWin.showInactive();
  }
  if (islandDesiredVisible) {
    islandWin.setAlwaysOnTop(true, 'screen-saver');
  }
  return clamped;
}

function stopActiveDrag() {
  if (activeDragInterval) {
    clearInterval(activeDragInterval);
    activeDragInterval = null;
  }
}

function startWindowDrag(win, clampFn, onFinish) {
  stopActiveDrag();
  if (!win || win.isDestroyed()) return false;
  const startBounds = win.getBounds();
  const startCursor = screen.getCursorScreenPoint();
  let curBounds = { ...startBounds };
  const startedAt = Date.now();

  activeDragInterval = setInterval(() => {
    if (!win || win.isDestroyed() || Date.now() - startedAt > 20000) {
      stopActiveDrag();
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const nx = startBounds.x + (cursor.x - startCursor.x);
    const ny = startBounds.y + (cursor.y - startCursor.y);
    const clamped = clampFn(nx, ny, startBounds.width, startBounds.height);
    if (clamped.x !== curBounds.x || clamped.y !== curBounds.y) {
      curBounds = clamped;
      win.setBounds(curBounds);
      onFinish?.(curBounds, false);
    }
  }, 8);
  return true;
}

function resolveLyricsTargetMonitor(monName) {
  const overlays = bridge.lyricsOverlays || {};
  if (monName && overlays[monName]) return monName;
  const keys = Object.keys(overlays);
  return keys.length > 0 ? keys[0] : null;
}

function startLyricsInteract(mode, edge, monName) {
  stopActiveDrag();
  const targetMon = resolveLyricsTargetMonitor(monName);
  if (!targetMon) return false;
  const win = lyricsWins.get(targetMon);
  const entry = bridge.lyricsOverlays[targetMon];
  const mon = bridge.getDisplays().find(d => d.name === targetMon) || bridge.primaryMon;
  if (!win || win.isDestroyed() || !entry || !mon) return false;

  const orig = { ...entry };
  const startCursor = screen.getCursorScreenPoint();
  let curRect = { x: orig.x, y: orig.y, w: orig.w, h: orig.h };
  const startedAt = Date.now();

  activeDragInterval = setInterval(() => {
    if (!win || win.isDestroyed() || Date.now() - startedAt > 20000) {
      stopActiveDrag();
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const dx = cursor.x - startCursor.x;
    const dy = cursor.y - startCursor.y;
    const next =
      mode === 'resize'
        ? computeResizedRect(orig.x, orig.y, orig.w, orig.h, edge, dx, dy, orig.orig_w, orig.orig_h)
        : clampLyricsGeometry(orig.x + dx, orig.y + dy, orig.w, orig.h, orig.orig_w, orig.orig_h);

    if (next.x !== curRect.x || next.y !== curRect.y || next.w !== curRect.w || next.h !== curRect.h) {
      curRect = next;
      win.setBounds({
        x: Math.trunc(mon.x + next.x),
        y: Math.trunc(mon.y + next.y),
        width: Math.trunc(next.w),
        height: Math.trunc(next.h),
      });
      bridge.updateLyricsOverlayGeometry(targetMon, next, false);
    }
  }, 8);
  return true;
}

function evalAllWindows(script) {
  const targets = [
    previewWin,
    islandWin,
    ...lyricsWins.values(),
    ...edgeWins.values(),
    ...stageWins.values(),
    ...standbyWins.values(),
  ];
  for (const w of targets) {
    if (w && !w.isDestroyed() && !w.webContents.isDestroyed()) {
      w.webContents.executeJavaScript(script).catch(() => {});
    }
  }
}

function updateKeepAwake(keepScreenAwake, playing, locked) {
  const wantAwake = Boolean(keepScreenAwake) && Boolean(playing) && !Boolean(locked);
  if (wantAwake) {
    if (awakeBlockerId === null || !powerSaveBlocker.isStarted(awakeBlockerId)) {
      awakeBlockerId = powerSaveBlocker.start('prevent-display-sleep');
    }
  } else if (awakeBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(awakeBlockerId)) {
        powerSaveBlocker.stop(awakeBlockerId);
      }
    } catch {
      // ignore
    }
    awakeBlockerId = null;
  }
  const inhibited = awakeBlockerId !== null && powerSaveBlocker.isStarted(awakeBlockerId);
  bridge.setPowerState(playing, locked, inhibited);
}

function getOverlayTopLevel(kind, platform = process.platform) {
  // On macOS, keep desktop lyrics at 'floating' so system TCC permission alerts
  // and modal sheets (which sit above 'floating') are never obscured.
  if (platform === 'darwin' && kind === 'lyrics') {
    return 'floating';
  }
  return 'screen-saver';
}

function shouldSuppressLyricsForStudio({ isPreviewVisible, isPreviewFocused, editMode }) {
  if (editMode) return false;
  return Boolean(isPreviewVisible && isPreviewFocused);
}

function hideStandbyWindow(win, isStandbyStillWantedFn, platform = process.platform) {
  if (!win || win.isDestroyed()) return;
  if (platform === 'darwin' && typeof win.isFullScreen === 'function' && win.isFullScreen()) {
    if (!standbyPendingHide.has(win)) {
      standbyPendingHide.add(win);
      win.once('leave-full-screen', () => {
        standbyPendingHide.delete(win);
        if (!win.isDestroyed() && !isStandbyStillWantedFn()) {
          win.hide();
        }
      });
      win.setFullScreen(false);
    }
    return;
  }
  if (typeof win.isFullScreen === 'function' && win.isFullScreen()) {
    win.setFullScreen(false);
  }
  if (win.isVisible()) {
    win.hide();
  }
}

function applyOverlayWindowBehavior(win, { alwaysOnTop, level = 'screen-saver' }) {
  if (!win || win.isDestroyed()) return;
  if (isMac) {
    win.setHasShadow(false);
    if (typeof win.setFullScreenable === 'function') {
      win.setFullScreenable(false);
    }
    if (typeof win.setHiddenInMissionControl === 'function') {
      win.setHiddenInMissionControl(true);
    }
  }
  if (alwaysOnTop) {
    win.setAlwaysOnTop(true, level);
    if (!isWin) {
      win.setVisibleOnAllWorkspaces(
        true,
        isMac ? { visibleOnFullScreen: true, skipTransformProcessType: true } : { visibleOnFullScreen: true },
      );
    }
  }
}

function setClickThrough(win, clickThrough) {
  if (!win || win.isDestroyed()) return;
  const enabled = Boolean(clickThrough);
  if (enabled) {
    win.setIgnoreMouseEvents(true, isMac ? { forward: true } : { forward: false });
  } else {
    win.setIgnoreMouseEvents(false);
  }
}

function ensureOverlayWindow(store, kind, mon, bounds, { transparent, alwaysOnTop, focusable, clickThrough, bg }) {
  const existing = store.get(mon.name);
  if (existing && !existing.isDestroyed()) {
    return existing;
  }
  const win = new BrowserWindow({
    title: '',
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    ...(isWin ? { thickFrame: false, autoHideMenuBar: true } : {}),
    transparent,
    hasShadow: false,
    roundedCorners: false,
    resizable: Boolean(transparent) || kind === 'standby',
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop,
    focusable,
    show: false,
    backgroundColor: bg,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setMenuBarVisibility(false);
  attachWebContentsSecurity(win);
  if (kind === 'standby') {
    win.on('close', e => {
      if (!isQuitting) {
        e.preventDefault();
        bridge.saveMotionSettings({ standbyModeEnabled: false });
      }
    });
  }
  if (kind !== 'standby') {
    applyOverlayWindowBehavior(win, { alwaysOnTop, level: getOverlayTopLevel(kind) });
  }
  setClickThrough(win, clickThrough);
  win.loadURL(buildViewUrl(kind, mon.name)).catch(err => logLine('ERROR', `Failed loading ${kind}:${mon.name}: ${err}`));
  store.set(mon.name, win);
  return win;
}

function syncOverlays() {
  if (isQuitting || !bridge) return;
  const s = bridge.loadMotionSettings();
  const editMode = Boolean(bridge.lyricsEditMode);
  const displays = bridge.getDisplays();
  const byName = new Map(displays.map(m => [m.name, m]));
  const enabledSet = new Set(filterEnabledMonitors(displays, s.monitorSelection, s.enabledMonitors).map(m => m.name));

  const standbyActive = Boolean(s.standbyModeEnabled) && !screenLocked;

  // Prune stale overlay windows for disconnected monitors so they don't leak.
  for (const store of [lyricsWins, edgeWins, stageWins, standbyWins]) {
    for (const [mname, win] of Array.from(store.entries())) {
      if (!byName.has(mname)) {
        store.delete(mname);
        if (win && !win.isDestroyed()) {
          try {
            win.destroy();
          } catch {
            // ignore
          }
        }
      }
    }
  }

  // 1. Island Window visibility & style size
  const nextStyle = String(s.nowPlayingWidget || 'top_island');
  if (islandWin && !islandWin.isDestroyed()) {
    if (nextStyle !== currentWidgetStyle && !['none', 'off', ''].includes(nextStyle)) {
      currentWidgetStyle = nextStyle;
      if (currentIslandMode === 'compact') {
        const [nw, nh] = getWidgetSize(nextStyle);
        const saved = bridge.loadWidgetPos(nextStyle);
        setIslandBounds(saved.x, saved.y, nw, nh);
      }
    } else {
      currentWidgetStyle = nextStyle;
    }
    const wantIsland = shouldShowIsland(nextStyle, screenLocked) && (!standbyActive || currentIslandMode === 'settings');
    islandDesiredVisible = wantIsland;
    if (wantIsland) {
      if (!islandWin.isVisible()) islandWin.showInactive();
      islandWin.setAlwaysOnTop(true, 'screen-saver');
    } else if (islandWin.isVisible()) {
      islandWin.hide();
    }
  }

  // 2. Desktop Lyrics (All 12 animated Chromium designs! Suppressed during Standby or focused Studio)
  const previewVisibleNow = Boolean(
    previewWin && !previewWin.isDestroyed() && previewWin.isVisible() && !previewWin.isMinimized(),
  );
  const previewFocusedNow = previewVisibleNow && (previewFocused || Boolean(previewWin?.isFocused?.()));
  const suppressedForStudio = shouldSuppressLyricsForStudio({
    isPreviewVisible: previewVisibleNow,
    isPreviewFocused: previewFocusedNow,
    editMode,
  });
  const lyricsOn =
    !standbyActive &&
    !suppressedForStudio &&
    shouldRenderOverlay(s.lyricsOverlayEnabled, playbackPlaying, screenLocked, editMode);
  const lyricsTopLevel = getOverlayTopLevel('lyrics');
  const lyricsMeta = bridge.getLyricsWindowState().overlays;
  for (const [mname, mon] of byName.entries()) {
    const wantLyr = lyricsOn && enabledSet.has(mname);
    if (wantLyr) {
      const ov = lyricsMeta[mname] || { x: 0, y: 0, w: mon.width, h: mon.height };
      const targetBounds = {
        x: Math.trunc(mon.x + ov.x),
        y: Math.trunc(mon.y + ov.y),
        width: Math.trunc(ov.w),
        height: Math.trunc(ov.h),
      };
      const win = ensureOverlayWindow(lyricsWins, 'lyrics', mon, targetBounds, {
        transparent: true,
        alwaysOnTop: true,
        focusable: editMode,
        clickThrough: !editMode,
        bg: '#00000000',
      });
      const cur = win.getBounds();
      if (
        cur.x !== targetBounds.x ||
        cur.y !== targetBounds.y ||
        cur.width !== targetBounds.width ||
        cur.height !== targetBounds.height
      ) {
        win.setBounds(targetBounds);
      }
      setClickThrough(win, !editMode);
      const wantFocus = Boolean(editMode);
      if (typeof win.isFocusable !== 'function' || win.isFocusable() !== wantFocus) {
        win.setFocusable(wantFocus);
      }
      win.setAlwaysOnTop(true, lyricsTopLevel);
      if (!win.isVisible()) win.showInactive();
    } else {
      const existing = lyricsWins.get(mname);
      if (existing && !existing.isDestroyed() && existing.isVisible()) {
        existing.hide();
      }
    }
  }

  // 3. Edge Glow (Chromium BeatGlowRim overlay; Standby renders its own contained BeatGlowRim)
  const edgeEnabled = Boolean(s.edgeGlowEnabled) && String(s.edgeGlowMode || 'music_sync') !== 'off';
  const edgeOn = !standbyActive && shouldRenderOverlay(edgeEnabled, playbackPlaying, screenLocked, false);
  for (const [mname, mon] of byName.entries()) {
    const wantEdge = edgeOn && enabledSet.has(mname);
    if (wantEdge) {
      const win = ensureOverlayWindow(edgeWins, 'edge', mon, mon, {
        transparent: true,
        alwaysOnTop: true,
        focusable: false,
        clickThrough: true,
        bg: '#00000000',
      });
      win.setBounds({ x: mon.x, y: mon.y, width: mon.width, height: mon.height });
      win.setAlwaysOnTop(true, 'screen-saver');
      if (!win.isVisible()) win.showInactive();
    } else {
      const existing = edgeWins.get(mname);
      if (existing && !existing.isDestroyed() && existing.isVisible()) {
        existing.hide();
      }
    }
  }

  // 4. Stage Mode Wallpaper
  const stageOn = !standbyActive && shouldRenderOverlay(s.stageModeEnabled, playbackPlaying, screenLocked, false);
  for (const [mname, mon] of byName.entries()) {
    const wantStage = stageOn && enabledSet.has(mname);
    if (wantStage) {
      const win = ensureOverlayWindow(stageWins, 'stage', mon, mon, {
        transparent: false,
        alwaysOnTop: false,
        focusable: false,
        clickThrough: true,
        bg: '#050508',
      });
      win.setBounds({ x: mon.x, y: mon.y, width: mon.width, height: mon.height });
      if (!win.isVisible()) {
        win.showInactive();
        win.blur();
      }
    } else {
      const existing = stageWins.get(mname);
      if (existing && !existing.isDestroyed() && existing.isVisible()) {
        existing.hide();
      }
    }
  }

  // 5. Standby Mode (Album Cover / Turntable / Sleeve / Cover & Lyrics)
  for (const [mname, mon] of byName.entries()) {
    const wantStandby = standbyActive && enabledSet.has(mname);
    if (wantStandby) {
      const win = ensureOverlayWindow(standbyWins, 'standby', mon, mon, {
        transparent: false,
        alwaysOnTop: false,
        focusable: true,
        clickThrough: false,
        bg: '#050508',
      });
      if (!win.isFullScreen()) {
        win.setBounds({ x: mon.x, y: mon.y, width: mon.width, height: mon.height });
        win.setFullScreen(true);
      }
      if (!win.isVisible()) {
        win.show();
      }
    } else {
      const existing = standbyWins.get(mname);
      if (existing && !existing.isDestroyed() && (existing.isVisible() || existing.isFullScreen())) {
        hideStandbyWindow(existing, () => {
          if (isQuitting || !bridge) return false;
          const curS = bridge.loadMotionSettings();
          if (!curS.standbyModeEnabled || screenLocked) return false;
          const curEnabled = filterEnabledMonitors(
            bridge.getDisplays(),
            curS.monitorSelection,
            curS.enabledMonitors,
          );
          return curEnabled.some(d => d.name === mname);
        });
      }
    }
  }

  // Keep island strictly above lyrics & edge overlays on Windows
  if (islandDesiredVisible && islandWin && !islandWin.isDestroyed() && islandWin.isVisible()) {
    islandWin.setAlwaysOnTop(true, 'screen-saver');
    if (typeof islandWin.moveTop === 'function') {
      islandWin.moveTop();
    }
  }
}

function buildTrayMenu() {
  const s = bridge.loadMotionSettings();
  const pinned = Array.isArray(s.pinnedStyles) ? s.pinnedStyles : [];
  const allStyles = Object.keys(STYLE_LABELS);
  const styleItems = [];
  for (const st of pinned) {
    if (STYLE_LABELS[st]) {
      styleItems.push({
        label: `★ ${STYLE_LABELS[st]}`,
        type: 'radio',
        checked: s.style === st,
        click: () => bridge.saveMotionSettings({ style: st }),
      });
    }
  }
  if (styleItems.length > 0) styleItems.push({ type: 'separator' });
  for (const st of allStyles) {
    if (!pinned.includes(st)) {
      styleItems.push({
        label: STYLE_LABELS[st],
        type: 'radio',
        checked: s.style === st,
        click: () => bridge.saveMotionSettings({ style: st }),
      });
    }
  }

  const widgets = [
    ['top_island', 'Dynamic Island'],
    ['minimal_pill', 'Minimal Pill'],
    ['vinyl_corner', 'Vinyl Corner'],
    ['none', 'None (Hidden)'],
  ];

  const edgeActive = Boolean(s.edgeGlowEnabled) && s.edgeGlowMode !== 'off';

  return Menu.buildFromTemplate([
    {
      label: playbackPlaying ? 'Pause' : 'Play / Pause',
      click: () => ipcClient.playerAction('play_pause'),
    },
    { label: 'Previous Track', click: () => ipcClient.playerAction('previous') },
    { label: 'Next Track', click: () => ipcClient.playerAction('next') },
    { type: 'separator' },
    { label: 'Design Styles', submenu: styleItems },
    {
      label: 'Now Playing Widget',
      submenu: widgets.map(([id, label]) => ({
        label,
        type: 'radio',
        checked: s.nowPlayingWidget === id,
        click: () => bridge.saveMotionSettings({ nowPlayingWidget: id }),
      })),
    },
    {
      label: 'Standby Mode',
      type: 'checkbox',
      checked: Boolean(s.standbyModeEnabled),
      click: () => bridge.saveMotionSettings({ standbyModeEnabled: !s.standbyModeEnabled }),
    },
    {
      label: 'Standby Design',
      submenu: [
        ['cover', 'Big Cover (No Lyrics)'],
        ['turntable', 'Turntable (No Lyrics)'],
        ['sleeve', 'Vinyl Sleeve (No Lyrics)'],
        ['split', 'Cover & Lyrics (Split)'],
      ].map(([id, label]) => ({
        label,
        type: 'radio',
        checked: (s.standbyDesign || 'cover') === id,
        click: () => bridge.saveMotionSettings({ standbyDesign: id, standbyModeEnabled: true }),
      })),
    },
    { type: 'separator' },
    {
      label: 'Desktop Lyrics Overlay',
      type: 'checkbox',
      checked: Boolean(s.lyricsOverlayEnabled),
      click: () => bridge.saveMotionSettings({ lyricsOverlayEnabled: !s.lyricsOverlayEnabled }),
    },
    {
      label: bridge.lyricsEditMode ? 'Done Moving Lyrics' : 'Move & Resize Lyrics...',
      type: 'checkbox',
      checked: Boolean(bridge.lyricsEditMode),
      click: () => bridge.setLyricsEditMode(!bridge.lyricsEditMode),
    },
    {
      label: 'Reset Lyrics Layout',
      click: () => bridge.snapLyricsPreset('fullscreen', null),
    },
    {
      label: 'Edge Glow Overlay',
      type: 'checkbox',
      checked: edgeActive,
      click: () => {
        const nextOn = !edgeActive;
        bridge.saveMotionSettings({
          edgeGlowEnabled: nextOn,
          beatGlowEnabled: nextOn,
          edgeGlowMode: nextOn ? 'music_sync' : 'off',
        });
      },
    },
    {
      label: 'Keep Screen Awake While Playing',
      type: 'checkbox',
      checked: Boolean(s.keepScreenAwake),
      click: () => bridge.saveMotionSettings({ keepScreenAwake: !s.keepScreenAwake }),
    },
    {
      label: 'Notch Focus Mode',
      type: 'checkbox',
      checked: Boolean(s.notchFocusMode),
      click: () => bridge.saveMotionSettings({ notchFocusMode: !s.notchFocusMode }),
    },
    { type: 'separator' },
    { label: 'Open Studio & Settings', click: () => openPreview() },
    {
      label: (() => {
        const up = bridge?.updateManager?.getState?.();
        return up && (up.status === 'available' || up.status === 'ready') && up.latestVersion
          ? `Update Ready (v${up.latestVersion})...`
          : 'Check for Updates...';
      })(),
      click: () => {
        bridge?.updateManager?.checkForUpdates({ background: true }).catch(() => {});
        openPreview();
        if (previewWin && !previewWin.isDestroyed()) {
          previewWin.webContents.executeJavaScript('window.openStudioUpdates && window.openStudioUpdates();').catch(() => {});
        }
      },
    },
    { type: 'separator' },
    { label: 'Quit Verse', click: () => shutdownApp() },
  ]);
}

function refreshTrayMenu() {
  if (tray && !tray.isDestroyed()) {
    tray.setContextMenu(buildTrayMenu());
  }
}

function ensurePreviewLoaded() {
  if (!previewWin || previewWin.isDestroyed() || previewLoaded) return;
  previewLoaded = true;
  previewWin.loadURL(buildViewUrl('preview')).catch(err => {
    previewLoaded = false;
    logLine('ERROR', `Preview URL failed: ${err}`);
  });
}

function openPreview() {
  if (!previewWin || previewWin.isDestroyed()) return;
  ensurePreviewLoaded();
  if (isMac && app.dock && typeof app.dock.show === 'function') {
    app.dock.show().catch(() => {});
  }
  if (previewWin.isMinimized()) previewWin.restore();
  previewWin.show();
  previewWin.focus();
  previewFocused = true;
  syncOverlays();
}

async function ensureDaemonRunning() {
  if (await ipcClient.isPortOpen(150)) {
    logLine('INFO', `Connected to existing aurastaged daemon on ${ipcClient.getConnectionDescription()}`);
    return;
  }
  const exe = resolveDaemonExe();
  if (!exe) {
    logLine('WARN', `${isWin ? 'aurastaged.exe' : 'aurastaged'} not found; running UI without native daemon`);
    return;
  }
  logLine('INFO', `Starting daemon: ${exe}`);
  daemonProc = spawn(exe, [], {
    stdio: isWin ? ['pipe', 'ignore', 'ignore'] : ['pipe', 'ignore', 'pipe'],
    windowsHide: isWin,
    env: { ...process.env, AURASTAGE_SHUTDOWN_STDIN: '1' },
  });
  if (!isWin && daemonProc.stderr) {
    daemonProc.stderr.on('data', chunk => {
      const msg = String(chunk || '').trim();
      if (msg) {
        logLine('WARN', `aurastaged stderr: ${msg.slice(0, 400)}`);
      }
    });
  }
  daemonProc.on('error', err => {
    logLine('ERROR', `Failed to spawn aurastaged (${exe}): ${err && err.message ? err.message : err}`);
    daemonProc = null;
  });
  daemonProc.on('exit', code => logLine('INFO', `aurastaged exited with code ${code}`));
  for (let i = 0; i < 20; i += 1) {
    if (await ipcClient.isPortOpen(150)) {
      logLine('INFO', `aurastaged daemon ready on ${ipcClient.getConnectionDescription()}`);
      return;
    }
    await new Promise(r => setTimeout(r, 100));
  }
  logLine('WARN', `aurastaged did not respond on ${ipcClient.getConnectionDescription()} within startup timeout`);
}

async function shutdownApp() {
  if (isQuitting) return;
  isQuitting = true;
  logLine('INFO', `Shutting down Verse Electron (${process.platform})`);
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
  stopActiveDrag();
  if (watchTimer) {
    clearInterval(watchTimer);
    watchTimer = null;
  }
  if (awakeBlockerId !== null) {
    try {
      powerSaveBlocker.stop(awakeBlockerId);
    } catch {
      // ignore
    }
    awakeBlockerId = null;
  }
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
  // Destroy all Electron windows immediately so UI closes without waiting for HTTP keep-alive sockets.
  for (const w of [previewWin, islandWin, ...lyricsWins.values(), ...edgeWins.values(), ...stageWins.values(), ...standbyWins.values()]) {
    if (w && !w.isDestroyed()) {
      try {
        w.destroy();
      } catch {
        // ignore
      }
    }
  }
  if (daemonProc) {
    const pid = daemonProc.pid;
    try {
      daemonProc.stdin?.end();
    } catch {
      // ignore
    }
    try {
      daemonProc.kill(isWin ? undefined : 'SIGTERM');
    } catch {
      // ignore
    }
    if (isWin && pid) {
      try {
        spawn('taskkill', ['/F', '/T', '/PID', String(pid)], {
          windowsHide: true,
          detached: true,
          stdio: 'ignore',
        }).unref();
      } catch {
        // ignore
      }
    }
    daemonProc = null;
  }
  if (bridge) {
    try {
      await Promise.race([bridge.stop(), new Promise(r => setTimeout(r, 120))]);
    } catch {
      // ignore
    }
  }
  app.exit(0);
}

app.on('before-quit', e => {
  if (!isQuitting) {
    e.preventDefault();
    shutdownApp().catch(() => {});
  }
});

app.on('window-all-closed', e => {
  e.preventDefault();
});

app.on('activate', () => {
  openPreview();
});

app.on('second-instance', () => {
  openPreview();
});

app.whenReady().then(async () => {
  try {
    await ensureDaemonRunning();

    const displays = collectDisplays();
    const distDir = resolveDistDir();
    logLine('INFO', `Serving dist from ${distDir}`);

    bridge = new BridgeServer({
      port: PORT,
      distDir,
      configDir,
      ipc: ipcClient,
      electron: { clipboard, shell },
      appVersion: app.getVersion(),
      handlers: {
        onSettingsChange: () => {
          syncOverlays();
          refreshTrayMenu();
        },
        onUpdateChange: () => {
          refreshTrayMenu();
        },
        onOpenReleasePage: url => {
          if (!isSafeUpdateUrl(url)) return false;
          shell.openExternal(url).catch(() => {});
          return true;
        },
        onOpenPreview: () => openPreview(),
        onQuit: () => shutdownApp(),
        onEvalJs: script => evalAllWindows(script),
        onLyricsEditMode: enabled => {
          evalAllWindows(`window.setLyricsEditMode && window.setLyricsEditMode(${enabled ? 'true' : 'false'});`);
          syncOverlays();
          refreshTrayMenu();
        },
        onLyricsGeometry: snapshot => {
          for (const [mname, pos] of Object.entries(snapshot)) {
            const win = lyricsWins.get(mname);
            const mon = bridge.getDisplays().find(d => d.name === mname);
            if (win && !win.isDestroyed() && mon) {
              win.setBounds({
                x: Math.trunc(mon.x + pos.x),
                y: Math.trunc(mon.y + pos.y),
                width: Math.trunc(pos.w),
                height: Math.trunc(pos.h),
              });
            }
          }
        },
        onIslandDrag: () => {
          if (!islandWin || islandWin.isDestroyed()) return;
          const styleSnapshot = currentWidgetStyle;
          startWindowDrag(islandWin, clampIslandBounds, bounds => {
            bridge.saveWidgetPos({ x: bounds.x, y: bounds.y }, styleSnapshot);
          });
        },
        onIslandMoveDelta: (dx, dy) => {
          if (!islandWin || islandWin.isDestroyed()) return;
          const b = islandWin.getBounds();
          const clamped = clampIslandBounds(b.x + dx, b.y + dy, b.width, b.height);
          islandWin.setBounds(clamped);
          bridge.saveWidgetPos({ x: clamped.x, y: clamped.y }, currentWidgetStyle);
        },
        onIslandSetPos: (x, y) => {
          if (!islandWin || islandWin.isDestroyed()) return;
          const b = islandWin.getBounds();
          const clamped = clampIslandBounds(x, y, b.width, b.height);
          islandWin.setBounds(clamped);
          bridge.saveWidgetPos({ x: clamped.x, y: clamped.y }, currentWidgetStyle);
        },
        onSaveIslandPos: () => {
          stopActiveDrag();
          if (!islandWin || islandWin.isDestroyed()) return;
          const b = islandWin.getBounds();
          bridge.saveWidgetPos({ x: b.x, y: b.y }, currentWidgetStyle);
        },
        onResizeIsland: (w, h) => {
          if (!islandWin || islandWin.isDestroyed()) return;
          const tw = Math.trunc(Number(w) || 0);
          const th = Math.trunc(Number(h) || 0);
          if (tw <= 0 || th <= 0) return;
          const [cw, ch] = getWidgetSize(currentWidgetStyle);
          const isCompactSize = tw === cw && th === ch;
          const wasCompact = currentIslandMode === 'compact';
          if (tw === 540 && th === 640) {
            currentIslandMode = 'settings';
          } else if (tw === 560 && th === 400) {
            currentIslandMode = 'expanded';
          } else if (isCompactSize) {
            currentIslandMode = 'compact';
          }
          const b = islandWin.getBounds();
          let anchor = isCompactSize ? bridge.loadWidgetPos(currentWidgetStyle) : { x: b.x, y: b.y };
          if (!isCompactSize && wasCompact) {
            anchor = { x: b.x - Math.round((tw - b.width) / 2), y: b.y };
          }
          const target = clampIslandBounds(anchor.x, anchor.y, tw, th);
          if (b.x === target.x && b.y === target.y && b.width === target.width && b.height === target.height) {
            if (islandDesiredVisible && !islandWin.isVisible()) islandWin.showInactive();
            return;
          }
          setIslandBounds(target.x, target.y, target.width, target.height);
        },
        onResetIsland: () => {
          if (!islandWin || islandWin.isDestroyed()) return;
          const b = islandWin.getBounds();
          const pri = bridge.primaryMon;
          const activeDisplay = bridge.getDisplays().find(d => d.primary) || pri;
          let resetY = pri.y + 14;
          if (currentWidgetStyle === 'top_island') {
            const s = bridge.loadMotionSettings();
            if (s.islandShape === 'floating') {
              resetY = isMac && activeDisplay.has_notch ? activeDisplay.work_y + 6 : pri.y + 14;
            } else {
              resetY = pri.y;
            }
          }
          const clamped = setIslandBounds(
            pri.x + Math.floor((pri.width - b.width) / 2),
            resetY,
            b.width,
            b.height,
          );
          if (clamped) {
            bridge.saveWidgetPos({ x: clamped.x, y: clamped.y }, currentWidgetStyle);
          }
        },
        onSetIslandMode: mode => {
          const wasCompact = currentIslandMode === 'compact';
          currentIslandMode = mode === 'settings' || mode === 'expanded' ? mode : 'compact';
          const dims =
            mode === 'settings' ? [540, 640] : mode === 'expanded' ? [560, 400] : getWidgetSize(currentWidgetStyle);
          if (islandWin && !islandWin.isDestroyed()) {
            const b = islandWin.getBounds();
            let anchor =
              currentIslandMode === 'compact' ? bridge.loadWidgetPos(currentWidgetStyle) : { x: b.x, y: b.y };
            if (currentIslandMode !== 'compact' && wasCompact) {
              anchor = { x: b.x - Math.round((dims[0] - b.width) / 2), y: b.y };
            }
            setIslandBounds(anchor.x, anchor.y, dims[0], dims[1]);
          }
          evalAllWindows(`window.setIslandMode && window.setIslandMode(${JSON.stringify(mode)});`);
        },
        onFocusIsland: focused => {
          if (!islandWin || islandWin.isDestroyed()) return;
          if (focused) {
            islandWin.setFocusable(true);
            islandWin.focus();
          } else {
            islandWin.blur();
            if (isMac) {
              islandWin.setFocusable(false);
            }
          }
        },
        getIslandPos: () => {
          if (islandWin && !islandWin.isDestroyed()) {
            const b = islandWin.getBounds();
            return { x: b.x, y: b.y };
          }
          return bridge.loadWidgetPos(currentWidgetStyle);
        },
        onStartLyricsDrag: mon => startLyricsInteract('drag', '', mon),
        onStartLyricsResize: (edge, mon) => startLyricsInteract('resize', edge, mon),
        onSaveLyricsPos: () => stopActiveDrag(),
      },
    });

    bridge.setDisplays(displays);
    bridge.initLyricsOverlays(displays);
    await bridge.start();
    logLine('INFO', `Bridge server listening on http://127.0.0.1:${bridge.port}`);

    const refreshDisplays = () => {
      const cur = collectDisplays();
      bridge.setDisplays(cur);
      bridge.initLyricsOverlays(cur);
      syncOverlays();
      refreshTrayMenu();
    };
    screen.on('display-added', refreshDisplays);
    screen.on('display-removed', refreshDisplays);
    screen.on('display-metrics-changed', refreshDisplays);

    powerMonitor.on('lock-screen', () => {
      screenLocked = true;
      syncOverlays();
    });
    powerMonitor.on('unlock-screen', () => {
      screenLocked = false;
      syncOverlays();
    });

    const startInBackground = process.argv.includes('--background') || process.argv.includes('--minimized');
    const iconPath = resolveIconPath();
    if (isMac) {
      nativeTheme.themeSource = 'dark';
      installApplicationMenu();
      if (iconPath && app.dock && typeof app.dock.setIcon === 'function') {
        const dockImg = nativeImage.createFromPath(iconPath);
        if (!dockImg.isEmpty()) {
          app.dock.setIcon(dockImg);
        }
      }
    }
    const initSettings = bridge.loadMotionSettings();
    currentWidgetStyle = String(initSettings.nowPlayingWidget || 'top_island');
    const [ww, wh] = getWidgetSize(currentWidgetStyle);
    const savedPos = bridge.loadWidgetPos(currentWidgetStyle);
    const islBounds = clampIslandBounds(savedPos.x, savedPos.y, ww, wh);
    islandDesiredVisible = shouldShowIsland(currentWidgetStyle, false);

    previewWin = new BrowserWindow({
      title: 'Verse Studio & Live Preview',
      width: 1060,
      height: 700,
      minWidth: 720,
      minHeight: 520,
      backgroundColor: '#0B0B10',
      show: !startInBackground,
      icon: iconPath || undefined,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: true,
      },
    });
    previewWin.setMenuBarVisibility(false);
    attachWebContentsSecurity(previewWin);
    previewWin.on('focus', () => {
      previewFocused = true;
      syncOverlays();
    });
    previewWin.on('blur', () => {
      previewFocused = false;
      syncOverlays();
    });
    previewWin.on('show', () => {
      ensurePreviewLoaded();
      syncOverlays();
    });
    previewWin.on('hide', () => {
      previewFocused = false;
      syncOverlays();
    });
    previewWin.on('minimize', () => {
      previewFocused = false;
      syncOverlays();
    });
    previewWin.on('restore', () => {
      syncOverlays();
    });
    previewWin.on('close', e => {
      if (!isQuitting) {
        e.preventDefault();
        previewFocused = false;
        previewWin.hide();
        if (isMac && app.dock && typeof app.dock.hide === 'function') {
          app.dock.hide();
        }
        syncOverlays();
      }
    });
    if (isMac && startInBackground && app.dock && typeof app.dock.hide === 'function') {
      app.dock.hide();
    }
    // Defer loading Studio's heavy canvas renderer when started hidden (--background) until opened.
    if (!startInBackground) {
      ensurePreviewLoaded();
    }

    islandWin = new BrowserWindow({
      title: '',
      x: islBounds.x,
      y: islBounds.y,
      width: islBounds.width,
      height: islBounds.height,
      frame: false,
      ...(isWin ? { thickFrame: false, autoHideMenuBar: true } : {}),
      transparent: true,
      hasShadow: false,
      roundedCorners: false,
      resizable: true,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: !isMac,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    islandWin.setMenuBarVisibility(false);
    attachWebContentsSecurity(islandWin);
    applyOverlayWindowBehavior(islandWin, { alwaysOnTop: true });
    islandWin.once('ready-to-show', () => {
      if (!isQuitting && islandDesiredVisible && islandWin && !islandWin.isDestroyed()) {
        islandWin.showInactive();
        islandWin.setAlwaysOnTop(true, 'screen-saver');
      }
    });
    islandWin.loadURL(buildViewUrl('island')).catch(err => logLine('ERROR', `Island URL failed: ${err}`));

    try {
      globalShortcut.register('CommandOrControl+Alt+Space', () => {
        if (!islandWin || islandWin.isDestroyed()) return;
        const nextMode = currentIslandMode === 'expanded' ? 'compact' : 'expanded';
        currentIslandMode = nextMode;
        const dims = nextMode === 'expanded' ? [560, 400] : getWidgetSize(currentWidgetStyle);
        const b = islandWin.getBounds();
        const anchor = nextMode === 'compact' ? bridge.loadWidgetPos(currentWidgetStyle) : { x: b.x - Math.round((dims[0] - b.width) / 2), y: b.y };
        setIslandBounds(anchor.x, anchor.y, dims[0], dims[1]);
        evalAllWindows(`window.setIslandMode && window.setIslandMode(${JSON.stringify(nextMode)});`);
      });
    } catch (err) {
      logLine('WARN', `Global hotkey registration failed: ${err}`);
    }

    let trayImg = iconPath ? nativeImage.createFromPath(iconPath) : createTrayFallbackImage();
    if (isMac && !trayImg.isEmpty()) {
      trayImg = trayImg.resize({ width: 18, height: 18 });
    }
    tray = new Tray(trayImg);
    tray.setToolTip('Verse');
    tray.setContextMenu(buildTrayMenu());
    tray.on('double-click', () => openPreview());

    if (process.env.AURASTAGE_DISABLE_AUTO_UPDATE !== '1') {
      setTimeout(() => {
        if (isQuitting || !bridge) return;
        const s = bridge.loadMotionSettings();
        if (s.autoCheckUpdates !== false) {
          bridge.updateManager.checkForUpdates({ background: true }).catch(() => {});
        }
      }, 5000);
    }

    syncOverlays();
    watchTimer = setInterval(async () => {
      if (isQuitting) return;
      try {
        const st = await ipcClient.getState();
        const curPlaying = Boolean(st && st.track && st.track.playing);
        const s = bridge.loadMotionSettings();
        playbackPlaying = curPlaying;
        updateKeepAwake(s.keepScreenAwake, curPlaying, screenLocked);

        const curKey = JSON.stringify([
          curPlaying,
          screenLocked,
          s.lyricsOverlayEnabled,
          bridge.lyricsEditMode,
          s.edgeGlowEnabled,
          s.edgeGlowMode,
          s.stageModeEnabled,
          s.standbyModeEnabled,
          s.standbyDesign,
          s.nowPlayingWidget,
          s.notchFocusMode,
          s.monitorSelection,
          s.enabledMonitors,
        ]);
        if (curKey !== lastWatchKey) {
          lastWatchKey = curKey;
          syncOverlays();
          refreshTrayMenu();
        }
      } catch (err) {
        logLine('WARN', `Watch tick error: ${err}`);
      }
    }, 250);
  } catch (err) {
    logLine('ERROR', `Fatal Electron startup error: ${err && err.stack ? err.stack : err}`);
    await shutdownApp();
  }
});
