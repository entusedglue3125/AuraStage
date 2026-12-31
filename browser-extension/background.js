// Verse MV3 background service worker.
// Loads bundled config.json (when exported by Verse) merged with storage,
// relays active browser media/captions to Verse's local bridge over HTTP,
// dispatches Verse playback commands back to the active tab, and maintains
// badge & popup state.
const api = globalThis.browser ?? globalThis.chrome;

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8765';
const HEARTBEAT_INTERVAL_MS = 8000;
const BADGE_CONNECTED_COLOR = '#10b981';
const BADGE_WARN_COLOR = '#f59e0b';

let config = {
  bridgeUrl: DEFAULT_BRIDGE_URL,
  token: '',
  preferredLang: 'auto',
  autoLinked: false,
};

let current = null; // { tab, frame }
let activeMeta = {
  host: '',
  title: '',
  videoId: '',
  captionLabel: '',
  captionCount: 0,
};

let lastStatus = {
  state: 'pair_needed',
  label: 'Pair Code Needed',
  detail: 'Open Verse to link this browser.',
  bridgeUrl: DEFAULT_BRIDGE_URL,
  browserName: 'Browser',
  activeTitle: '',
  activeHost: '',
  activeVideoId: '',
  captionLabel: '',
  captionCount: 0,
  lastSyncAt: 0,
  updatedAt: 0,
};

let cachedBrowserName = '';
let initPromise = null;

function isLoopbackBridgeUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.search || parsed.hash) return false;
    if (parsed.pathname && parsed.pathname !== '/') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  } catch (_err) {
    return false;
  }
}

function sanitizeBridgeUrl(url) {
  const raw = String(url || '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_BRIDGE_URL;
  if (!isLoopbackBridgeUrl(raw)) return DEFAULT_BRIDGE_URL;
  return raw;
}

function getExtensionVersion() {
  try {
    return api.runtime?.getManifest?.().version || '1.0.0';
  } catch (_err) {
    return '1.0.0';
  }
}

async function detectBrowserName() {
  if (cachedBrowserName) return cachedBrowserName;
  try {
    if (globalThis.navigator?.brave && typeof navigator.brave.isBrave === 'function') {
      const isBrave = await navigator.brave.isBrave();
      if (isBrave) {
        cachedBrowserName = 'Brave';
        return cachedBrowserName;
      }
    }
  } catch (_err) {
    // Ignore Brave detection failure.
  }

  const ua = String(globalThis.navigator?.userAgent || '');
  const brands = globalThis.navigator?.userAgentData?.brands;

  if (/\bEdg\//.test(ua)) {
    cachedBrowserName = 'Edge';
  } else if (/\bOPR\/|\bOpera\b/.test(ua)) {
    cachedBrowserName = 'Opera';
  } else if (/\bFirefox\//.test(ua)) {
    cachedBrowserName = 'Firefox';
  } else if (Array.isArray(brands) && brands.length) {
    const names = brands.map((b) => String(b.brand || '').toLowerCase());
    if (names.some((n) => n.includes('brave'))) cachedBrowserName = 'Brave';
    else if (names.some((n) => n.includes('edge'))) cachedBrowserName = 'Edge';
    else if (names.some((n) => n.includes('opera'))) cachedBrowserName = 'Opera';
    else if (names.some((n) => n.includes('google chrome'))) cachedBrowserName = 'Chrome';
    else if (names.some((n) => n.includes('chromium'))) cachedBrowserName = 'Chromium';
    else cachedBrowserName = 'Chrome';
  } else if (/\bChromium\//.test(ua)) {
    cachedBrowserName = 'Chromium';
  } else if (/\bChrome\//.test(ua)) {
    cachedBrowserName = 'Chrome';
  } else {
    cachedBrowserName = 'Browser';
  }

  return cachedBrowserName;
}

async function loadBundledConfig() {
  if (!api.runtime?.getURL) return {};
  try {
    const res = await fetch(api.runtime.getURL('config.json'));
    if (!res || !res.ok) return {};
    const parsed = await res.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_err) {
    // Bundled config.json is absent in raw dev checkouts.
    return {};
  }
}

async function storageGet(keys) {
  try {
    const res = await api.storage.local.get(keys);
    return res && typeof res === 'object' ? res : {};
  } catch (_err) {
    return {};
  }
}

async function storageSet(items) {
  try {
    await api.storage.local.set(items);
  } catch (_err) {
    // Ignore storage write errors.
  }
}

function setBadge(state) {
  const action = api.action;
  if (!action) return;
  try {
    if (state === 'connected') {
      action.setBadgeText?.({ text: 'ON' });
      action.setBadgeBackgroundColor?.({ color: BADGE_CONNECTED_COLOR });
    } else {
      action.setBadgeText?.({ text: '!' });
      action.setBadgeBackgroundColor?.({ color: BADGE_WARN_COLOR });
    }
    action.setBadgeTextColor?.({ color: '#ffffff' });
  } catch (_err) {
    // Ignore unsupported badge APIs.
  }
}

async function updateStatus(state, detail, overrides = {}) {
  const browserName = await detectBrowserName();
  const label =
    state === 'connected'
      ? 'Connected to Verse'
      : state === 'pair_needed'
        ? 'Pair Code Needed'
        : 'Verse Offline';

  lastStatus = {
    ...lastStatus,
    state,
    label,
    detail: detail || '',
    bridgeUrl: config.bridgeUrl,
    browserName,
    activeTitle: activeMeta.title,
    activeHost: activeMeta.host,
    activeVideoId: activeMeta.videoId,
    captionLabel: activeMeta.captionLabel,
    captionCount: activeMeta.captionCount,
    updatedAt: Date.now(),
    ...overrides,
  };
  setBadge(state);
  await storageSet({ lastStatus });
}

function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      const [bundled, stored] = await Promise.all([
        loadBundledConfig(),
        storageGet(['bridgeUrl', 'token', 'preferredLang', 'autoLinked', 'lastStatus']),
      ]);

      const bridgeUrl = sanitizeBridgeUrl(
        (stored.bridgeUrl && String(stored.bridgeUrl).trim()) ||
          (bundled.bridgeUrl && String(bundled.bridgeUrl).trim()) ||
          DEFAULT_BRIDGE_URL
      );
      const token = String(
        (stored.token && String(stored.token).trim()) ||
          (bundled.token && String(bundled.token).trim()) ||
          ''
      );
      const preferredLang = String(
        (stored.preferredLang && String(stored.preferredLang).trim()) || 'auto'
      );
      const autoLinked = Boolean(stored.autoLinked || (bundled.autoLinked && !stored.token));

      config = { bridgeUrl, token, preferredLang, autoLinked };

      if (stored.lastStatus && typeof stored.lastStatus === 'object') {
        lastStatus = { ...lastStatus, ...stored.lastStatus };
      }

      if (!stored.token && token) {
        await storageSet({ bridgeUrl, token, preferredLang, autoLinked });
      }

      const browserName = await detectBrowserName();
      lastStatus = { ...lastStatus, browserName, bridgeUrl };
      setBadge(token ? 'offline' : 'pair_needed');
    })();
    initPromise.then(() => sendHeartbeat()).catch(() => {});
  }
  return initPromise;
}

const isSameSender = (sender) =>
  Boolean(current && sender?.tab && current.tab === sender.tab.id && current.frame === sender.frameId);

async function notifyYouTubeLangChange(nextLang) {
  try {
    if (current && current.tab != null) {
      await api.tabs.sendMessage(
        current.tab,
        { kind: 'config_updated', preferredLang: nextLang },
        { frameId: current.frame }
      );
      return;
    }
    if (api.tabs?.query) {
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      if (tabs[0]?.id != null) {
        await api.tabs.sendMessage(tabs[0].id, {
          kind: 'config_updated',
          preferredLang: nextLang,
        });
      }
    }
  } catch (_err) {
    // Active tab may not host our content script.
  }
}

async function handleServerSettings(reply) {
  const nextLang = reply?.settings?.youtubeCaptionLang;
  if (typeof nextLang === 'string' && nextLang.trim() && nextLang.trim() !== config.preferredLang) {
    config.preferredLang = nextLang.trim();
    await storageSet({ preferredLang: config.preferredLang });
    await notifyYouTubeLangChange(config.preferredLang);
  }
}

async function dispatchCommands(reply) {
  const commands = Array.isArray(reply?.commands) ? reply.commands : [];
  if (!commands.length || !current) return;
  for (const command of commands) {
    if (!command || typeof command.verb !== 'string') continue;
    try {
      await api.tabs.sendMessage(current.tab, command, { frameId: current.frame });
    } catch (_err) {
      // Tab closed or navigated away before command arrived.
    }
  }
}

async function postBridge(path, payload) {
  await ensureInitialized();
  if (!config.token) {
    await updateStatus('pair_needed', 'Enter the pair code from Verse settings.');
    return { ok: false, authError: true, data: null };
  }

  let res;
  try {
    res = await fetch(`${config.bridgeUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Verse-Link-Token': config.token,
      },
      body: JSON.stringify(payload || {}),
    });
  } catch (_err) {
    await updateStatus('offline', 'Verse bridge is unreachable.');
    return { ok: false, authError: false, data: null };
  }

  if (res.status === 401 || res.status === 403) {
    await updateStatus('pair_needed', 'Pair code was rejected by Verse.');
    return { ok: false, authError: true, data: null };
  }

  if (!res.ok) {
    await updateStatus('offline', `Bridge responded with HTTP ${res.status}.`);
    return { ok: false, authError: false, data: null };
  }

  let data = null;
  try {
    data = await res.json();
  } catch (_err) {
    data = null;
  }

  await updateStatus('connected', '', { lastSyncAt: Date.now() });
  if (data) {
    await handleServerSettings(data);
    await dispatchCommands(data);
  }
  return { ok: true, authError: false, data };
}

function resetActiveMeta() {
  activeMeta = {
    host: '',
    title: '',
    videoId: '',
    captionLabel: '',
    captionCount: 0,
  };
}

async function sendHeartbeat() {
  await ensureInitialized();
  const browserName = await detectBrowserName();
  return postBridge('/api/browser/heartbeat', {
    browserName,
    extensionVersion: getExtensionVersion(),
    activeHost: activeMeta.host,
    activeTitle: activeMeta.title,
    activeVideoId: activeMeta.videoId,
    captionLabel: activeMeta.captionLabel,
    captionCount: activeMeta.captionCount,
  });
}

async function relayMedia(media) {
  const browserName = await detectBrowserName();
  const videoId = media.video_id || '';
  if (media.clear_captions || (videoId && videoId !== activeMeta.videoId)) {
    activeMeta.captionLabel = '';
    activeMeta.captionCount = 0;
  }
  activeMeta.host = media.host || '';
  activeMeta.title = media.title || '';
  activeMeta.videoId = videoId;
  if (media.captions && Array.isArray(media.captions.cues)) {
    activeMeta.captionLabel = media.captions.label || media.captions.language || 'Captions';
    activeMeta.captionCount = media.captions.cues.length;
  }

  return postBridge('/api/browser/sync', {
    ...media,
    browser_name: browserName,
  });
}

async function relayGone() {
  resetActiveMeta();
  await postBridge('/api/browser/gone', {});
}

async function requestActiveResendCaptions() {
  if (!current) return;
  try {
    await api.tabs.sendMessage(
      current.tab,
      { kind: 'resend_captions' },
      { frameId: current.frame }
    );
  } catch (_err) {
    // Ignore if content script is unavailable.
  }
}

function publicPopupState() {
  return {
    config: {
      bridgeUrl: config.bridgeUrl,
      token: config.token,
      preferredLang: config.preferredLang,
      autoLinked: config.autoLinked,
    },
    status: lastStatus,
  };
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (!sender?.tab) {
    // Popup messages
    if (message.kind === 'get_popup_state') {
      ensureInitialized()
        .then(() => sendResponse(publicPopupState()))
        .catch(() => sendResponse(publicPopupState()));
      return true;
    }

    if (message.kind === 'save_config') {
      (async () => {
        await ensureInitialized();
        const rawUrl = String(message.bridgeUrl || '').trim().replace(/\/+$/, '');
        if (rawUrl && !isLoopbackBridgeUrl(rawUrl)) {
          sendResponse({
            ok: false,
            error: 'Bridge URL must use http://127.0.0.1 or http://localhost',
            ...publicPopupState(),
          });
          return;
        }
        const bridgeUrl = sanitizeBridgeUrl(rawUrl);
        const token = String(message.token || '').trim();
        config = {
          ...config,
          bridgeUrl,
          token,
          autoLinked: false,
        };
        await storageSet({ bridgeUrl, token, autoLinked: false });
        const result = await sendHeartbeat();
        if (result.ok) {
          await requestActiveResendCaptions();
        }
        sendResponse({ ok: result.ok, ...publicPopupState() });
      })().catch(() => sendResponse({ ok: false, ...publicPopupState() }));
      return true;
    }

    if (message.kind === 'reconnect_now') {
      (async () => {
        await ensureInitialized();
        const result = await sendHeartbeat();
        if (result.ok) {
          await requestActiveResendCaptions();
        }
        sendResponse({ ok: result.ok, ...publicPopupState() });
      })().catch(() => sendResponse({ ok: false, ...publicPopupState() }));
      return true;
    }
    return false;
  }

  // Content script messages
  if (message.kind === 'media' && message.media && typeof message.media === 'object') {
    if (message.media.playing || !current) {
      current = { tab: sender.tab.id, frame: sender.frameId };
    }
    if (isSameSender(sender)) {
      void relayMedia(message.media);
    }
    return false;
  }

  if (message.kind === 'gone' && isSameSender(sender)) {
    current = null;
    void relayGone();
    return false;
  }

  return false;
});

api.tabs.onRemoved.addListener((tabId) => {
  if (current && current.tab === tabId) {
    current = null;
    void relayGone();
  }
});

api.runtime.onInstalled?.addListener(() => {
  void ensureInitialized().then(() => sendHeartbeat());
});

api.runtime.onStartup?.addListener(() => {
  void ensureInitialized().then(() => sendHeartbeat());
});

setInterval(() => {
  void sendHeartbeat();
}, HEARTBEAT_INTERVAL_MS);

void ensureInitialized();
