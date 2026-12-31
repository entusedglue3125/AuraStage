// Verse isolated-world content script.
// Watches <video>/<audio> across all pages, integrates with youtube-bridge.js
// on YouTube / YouTube Music for timedtext captions (Layers A/B) with a live DOM
// MutationObserver fallback (Layer C), and dispatches Verse playback commands.
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  if (!api?.runtime?.sendMessage || window.__verseContentWatching) return;
  window.__verseContentWatching = true;

  const parser = globalThis.VerseCaptionParser;
  const HOST = location.hostname.toLowerCase();
  const IS_YT_MUSIC = HOST === 'music.youtube.com';
  const IS_YOUTUBE =
    IS_YT_MUSIC || HOST === 'www.youtube.com' || HOST === 'm.youtube.com';

  const MUSIC_TITLE_HINT_RE =
    /\((?:official\s+(?:music\s+)?video|official\s+audio|official\s+lyric\s+video|lyric\s+video|lyrics|visualizer|m\/?v|audio|full\s+song|video\s+song)\)|\[(?:official\s+(?:music\s+)?video|official\s+audio|lyric\s+video|lyrics|visualizer|m\/?v|audio)\]|\b(?:ft|feat)\.\s+/i;
  const MUSIC_ARTIST_HINT_RE = /(?:\s+-\s+topic|vevo)$/i;

  let current = null;
  let lastSendTs = 0;

  let preferredLang = 'auto';
  let forceTrackRefresh = false;

  let currentVideoId = '';
  let ytPlayerInfo = null;
  let currentCaptionTrack = null;
  let lastSentCaptionSig = '';
  let pendingClearCaptions = false;

  let hasTimedTextForVideo = false;
  let lastFetchedTrackKey = '';
  let failedTrackKeys = new Set();
  let playerInfoTimers = [];

  let liveCues = [];
  let lastLiveText = '';
  let lastLiveTs = 0;
  let liveObserver = null;
  let liveDebounceTimer = null;

  const isMediaPlaying = (m) =>
    !m.paused && !m.ended && m.readyState > 2 && !m.muted && m.volume > 0;

  function loadStoredConfig() {
    try {
      if (!api.storage?.local?.get) return;
      const result = api.storage.local.get(['preferredLang']);
      if (result && typeof result.then === 'function') {
        result
          .then((data) => {
            if (data && typeof data.preferredLang === 'string' && data.preferredLang.trim()) {
              preferredLang = data.preferredLang.trim();
            }
          })
          .catch(() => {});
      }
    } catch (_err) {
      // Ignore storage access errors in restricted frames.
    }
  }

  function captionSignature(track) {
    if (!track || !Array.isArray(track.cues) || track.cues.length === 0) return '';
    const first = track.cues[0];
    const last = track.cues[track.cues.length - 1];
    return [
      track.video_id || '',
      track.source || '',
      track.language || '',
      track.label || '',
      track.is_auto_generated ? '1' : '0',
      track.cues.length,
      first ? first.start_ms : 0,
      last ? last.start_ms : 0,
    ].join('|');
  }

  function readUrlVideoId() {
    if (!IS_YOUTUBE) return '';
    try {
      const params = new URLSearchParams(location.search);
      const v = params.get('v');
      if (v) return v;
      const m = location.pathname.match(/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]{6,})/);
      return m ? m[1] : '';
    } catch (_err) {
      return '';
    }
  }

  function parseCaptionBody(body) {
    if (!parser || !body || typeof body !== 'string') return [];
    const trimmed = body.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return parser.parseJson3Captions(trimmed);
    }
    if (
      trimmed.startsWith('<?xml') ||
      /<timedtext\b/i.test(trimmed) ||
      /<transcript\b/i.test(trimmed) ||
      trimmed.startsWith('<')
    ) {
      const xmlCues = parser.parseXmlCaptions(trimmed);
      if (xmlCues.length) return xmlCues;
    }
    if (/^WEBVTT\b/i.test(trimmed) || trimmed.includes('-->')) {
      const vttCues = parser.parseVttCaptions(trimmed);
      if (vttCues.length) return vttCues;
    }

    const j = parser.parseJson3Captions(trimmed);
    if (j.length) return j;
    const x = parser.parseXmlCaptions(trimmed);
    if (x.length) return x;
    return parser.parseVttCaptions(trimmed);
  }

  function cuesHaveWordTimings(cues) {
    return Array.isArray(cues) && cues.some((c) => Array.isArray(c.words) && c.words.length > 0);
  }

  function normalizeLangCode(lang) {
    return String(lang || '').trim().toLowerCase().replace(/_/g, '-');
  }

  function matchesPreferredLanguage(lang, pref) {
    const p = normalizeLangCode(pref);
    const l = normalizeLangCode(lang);
    if (!l) return false;
    if (!p || p === 'auto') return l === 'en' || l.startsWith('en-');
    return l === p || l.split('-')[0] === p.split('-')[0];
  }

  function shouldAcceptCaptionTrack(nextTrack) {
    if (!nextTrack || !Array.isArray(nextTrack.cues) || nextTrack.cues.length === 0) {
      return false;
    }
    if (!currentCaptionTrack || currentCaptionTrack.video_id !== nextTrack.video_id) {
      return true;
    }
    if (currentCaptionTrack.source === 'youtube_live_dom' && nextTrack.source !== 'youtube_live_dom') {
      return true;
    }
    if (forceTrackRefresh && nextTrack.source !== 'youtube_live_dom') {
      return true;
    }

    const prevAuto = Boolean(currentCaptionTrack.is_auto_generated);
    const nextAuto = Boolean(nextTrack.is_auto_generated);
    const prevPref = matchesPreferredLanguage(currentCaptionTrack.language, preferredLang);
    const nextPref = matchesPreferredLanguage(nextTrack.language, preferredLang);

    // Strongly prefer preferred language if previous didn't match it.
    if (nextPref && !prevPref && nextTrack.source !== 'youtube_live_dom') return true;
    if (!nextPref && prevPref && !prevAuto) return false;

    // Never downgrade a manual track to an ASR track within the same priority.
    if (!prevAuto && nextAuto) return false;
    if (prevAuto && !nextAuto) return true;

    const prevWords = cuesHaveWordTimings(currentCaptionTrack.cues);
    const nextWords = cuesHaveWordTimings(nextTrack.cues);
    if (nextWords && !prevWords) return true;

    if (nextTrack.cues.length > currentCaptionTrack.cues.length + 3) return true;
    return false;
  }

  function applyCaptionTrack(nextTrack) {
    if (!shouldAcceptCaptionTrack(nextTrack)) return false;
    currentCaptionTrack = nextTrack;
    if (nextTrack.source !== 'youtube_live_dom') {
      hasTimedTextForVideo = true;
      forceTrackRefresh = false;
    }
    if (current) {
      tell(true);
    }
    return true;
  }

  function findTrackLabel(lang, isAuto) {
    const norm = normalizeLangCode(lang);
    const tracks = (ytPlayerInfo && ytPlayerInfo.captionTracks) || [];
    const match = tracks.find(
      (t) =>
        normalizeLangCode(t.languageCode) === norm &&
        Boolean(t.isAutoGenerated) === Boolean(isAuto)
    );
    if (match && match.name) return match.name;
    if (lang) return isAuto ? `${lang} (Auto)` : lang;
    return isAuto ? 'Captions (Auto)' : 'Captions';
  }

  function clearPlayerInfoTimers() {
    for (const id of playerInfoTimers) clearTimeout(id);
    playerInfoTimers = [];
  }

  function requestPlayerInfo() {
    if (!IS_YOUTUBE) return;
    window.postMessage(
      {
        __verseYtBridgeReq: true,
        type: 'get_player_info',
        requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      },
      location.origin
    );
  }

  function schedulePlayerInfoRequests() {
    clearPlayerInfoTimers();
    requestPlayerInfo();
    playerInfoTimers.push(setTimeout(requestPlayerInfo, 450));
    playerInfoTimers.push(setTimeout(requestPlayerInfo, 1300));
  }

  function ensureJson3Format(rawUrl) {
    try {
      const parsed = new URL(rawUrl, location.href);
      if (!parsed.searchParams.has('fmt')) {
        parsed.searchParams.set('fmt', 'json3');
      }
      return parsed.href;
    } catch (_err) {
      return rawUrl;
    }
  }

  function maybeFetchBestTrack(info) {
    if (!IS_YOUTUBE || !parser || !info || !Array.isArray(info.captionTracks)) return;
    if (!info.captionTracks.length) return;
    const vid = info.videoId || currentVideoId;
    if (!vid || (currentVideoId && vid !== currentVideoId)) return;

    const best = parser.pickBestCaptionTrack(info.captionTracks, preferredLang);
    if (!best || !best.baseUrl) return;

    const trackKey = [
      vid,
      best.languageCode || '',
      best.kind || '',
      best.vssId || '',
      best.baseUrl,
    ].join(':');

    if (failedTrackKeys.has(trackKey)) return;
    if (!forceTrackRefresh && trackKey === lastFetchedTrackKey && hasTimedTextForVideo) return;

    if (
      !forceTrackRefresh &&
      hasTimedTextForVideo &&
      currentCaptionTrack &&
      currentCaptionTrack.video_id === vid &&
      !currentCaptionTrack.is_auto_generated &&
      normalizeLangCode(currentCaptionTrack.language) === normalizeLangCode(best.languageCode)
    ) {
      return;
    }

    lastFetchedTrackKey = trackKey;
    const url = ensureJson3Format(best.baseUrl);
    window.postMessage(
      {
        __verseYtBridgeReq: true,
        type: 'fetch_caption_url',
        requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        videoId: vid,
        trackKey,
        lang: best.languageCode || '',
        label: best.name || findTrackLabel(best.languageCode || '', Boolean(best.isAutoGenerated)),
        isAuto: Boolean(best.isAutoGenerated),
        url,
      },
      location.origin
    );
  }

  function resetForVideo(newVideoId) {
    if (newVideoId === currentVideoId) return;
    currentVideoId = newVideoId;
    ytPlayerInfo = null;
    currentCaptionTrack = null;
    lastSentCaptionSig = '';
    pendingClearCaptions = true;
    hasTimedTextForVideo = false;
    lastFetchedTrackKey = '';
    failedTrackKeys = new Set();
    liveCues = [];
    lastLiveText = '';
    lastLiveTs = 0;
    if (liveDebounceTimer) {
      clearTimeout(liveDebounceTimer);
      liveDebounceTimer = null;
    }
    if (newVideoId) {
      schedulePlayerInfoRequests();
    }
    if (current) {
      tell(true);
    }
  }

  function checkVideoNavigation() {
    if (!IS_YOUTUBE) return;
    const vid = readUrlVideoId();
    if (vid && vid !== currentVideoId) {
      resetForVideo(vid);
    } else if (!vid && currentVideoId) {
      resetForVideo('');
    }
  }

  function handleBridgeMessage(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.__verseYtBridge !== true) return;

    if (data.type === 'player_info') {
      const urlVid = readUrlVideoId();
      if (urlVid && data.videoId && data.videoId !== urlVid) return;
      if (data.videoId && data.videoId !== currentVideoId) {
        resetForVideo(data.videoId);
      }
      ytPlayerInfo = data;
      maybeFetchBestTrack(data);
      if (current) tell(true);
      return;
    }

    if (data.type === 'timedtext_intercepted') {
      const vid = data.videoId || readUrlVideoId() || currentVideoId;
      if (!vid) return;
      if (currentVideoId && vid !== currentVideoId) {
        const urlVid = readUrlVideoId();
        if (urlVid === vid) {
          resetForVideo(vid);
        } else {
          return;
        }
      } else if (!currentVideoId) {
        currentVideoId = vid;
      }

      const cues = parseCaptionBody(data.body);
      if (!cues.length) return;
      const isAuto = String(data.kind || '').toLowerCase() === 'asr';
      const lang = data.lang || '';
      applyCaptionTrack({
        video_id: vid,
        language: lang,
        label: findTrackLabel(lang, isAuto),
        is_auto_generated: isAuto,
        source: 'youtube_intercepted',
        cues,
      });
      return;
    }

    if (data.type === 'caption_fetched') {
      if (data.error || !data.body) {
        if (data.trackKey) failedTrackKeys.add(data.trackKey);
        return;
      }
      const vid = data.videoId || currentVideoId;
      if (!vid || (currentVideoId && vid !== currentVideoId)) return;
      const cues = parseCaptionBody(data.body);
      if (!cues.length) {
        if (data.trackKey) failedTrackKeys.add(data.trackKey);
        return;
      }
      const lang = data.lang || '';
      const isAuto = Boolean(data.isAuto);
      applyCaptionTrack({
        video_id: vid,
        language: lang,
        label: data.label || findTrackLabel(lang, isAuto),
        is_auto_generated: isAuto,
        source: 'youtube_api',
        cues,
      });
    }
  }

  function handleLiveCaptionMutation() {
    if (!IS_YOUTUBE || hasTimedTextForVideo || !currentVideoId) return;
    const m = pick();
    if (!m) return;

    const nodes = document.querySelectorAll('.ytp-caption-window-container .ytp-caption-segment');
    if (!nodes.length) return;

    const rawText = Array.from(nodes)
      .map((n) => (n.textContent || '').trim())
      .filter(Boolean)
      .join(' ');
    const text = parser ? parser.decodeHtmlEntities(rawText) : rawText.replace(/\s+/g, ' ').trim();
    if (!text) return;

    const nowMs = Date.now();
    if (text === lastLiveText && nowMs - lastLiveTs < 8000) return;

    const posMs = Math.max(0, Math.round((Number(m.currentTime) || 0) * 1000));
    lastLiveText = text;
    lastLiveTs = nowMs;

    if (liveCues.length > 0) {
      const prev = liveCues[liveCues.length - 1];
      if (posMs > prev.start_ms) {
        prev.end_ms = Math.max(prev.start_ms + 120, Math.min(prev.end_ms, posMs));
      }
    }

    liveCues.push({
      start_ms: posMs,
      end_ms: posMs + 3000,
      text,
      words: [],
    });
    if (liveCues.length > 2000) {
      liveCues = liveCues.slice(liveCues.length - 2000);
    }

    currentCaptionTrack = {
      video_id: currentVideoId,
      language:
        preferredLang && preferredLang !== 'auto'
          ? preferredLang
          : document.documentElement?.lang || 'auto',
      label: 'Live Captions',
      is_auto_generated: true,
      source: 'youtube_live_dom',
      cues: liveCues.slice(),
    };

    if (liveDebounceTimer) clearTimeout(liveDebounceTimer);
    liveDebounceTimer = setTimeout(() => {
      liveDebounceTimer = null;
      if (current && !hasTimedTextForVideo) tell(true);
    }, 450);
  }

  function setupLiveCaptionObserver() {
    if (!IS_YOUTUBE || liveObserver || typeof MutationObserver === 'undefined') return;
    liveObserver = new MutationObserver(() => {
      if (hasTimedTextForVideo) return;
      handleLiveCaptionMutation();
    });
    const attachTarget = document.documentElement || document.body;
    if (attachTarget) {
      liveObserver.observe(attachTarget, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
  }

  function readYouTubeMusicMetadata() {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const domTitle = document.querySelector('ytmusic-player-bar .title')?.textContent?.trim() || '';
    const bylineEl = document.querySelector('ytmusic-player-bar .byline');
    let domArtist = '';
    let domAlbum = '';
    if (bylineEl) {
      const text = (bylineEl.textContent || '').trim();
      const parts = text
        .split('•')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts[0]) domArtist = parts[0];
      if (parts[1] && !/^\d{4}$/.test(parts[1]) && !/\bviews?\b|\blikes?\b/i.test(parts[1])) {
        domAlbum = parts[1];
      }
    }
    const domArt = document.querySelector('ytmusic-player-bar .image')?.getAttribute('src') || '';
    const mdArt =
      md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src || '' : '';

    return {
      title: domTitle || (md && md.title) || document.title,
      artist: domArtist || (md && md.artist) || '',
      album: domAlbum || (md && md.album) || '',
      artwork_url: mdArt || domArt || '',
    };
  }

  function looksLikeMusic(title, artist, category) {
    if (IS_YT_MUSIC) return true;
    if (category && String(category).toLowerCase() === 'music') return true;
    if (MUSIC_TITLE_HINT_RE.test(title || '')) return true;
    if (MUSIC_ARTIST_HINT_RE.test(artist || '')) return true;
    return false;
  }

  function pick() {
    const all = Array.prototype.slice.call(document.querySelectorAll('video, audio'));
    const nowPlaying = all.find(isMediaPlaying);
    if (nowPlaying) return nowPlaying;
    return current && document.contains(current) ? current : null;
  }

  function describe(m) {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const mdArt =
      md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src || '' : '';
    const og = document.querySelector('meta[property="og:image"]');
    const fallbackArt = mdArt || m.poster || (og ? og.content : '') || '';

    let title = (md && md.title) || document.title || '';
    let artist = (md && md.artist) || '';
    let album = (md && md.album) || '';
    let artworkUrl = fallbackArt;
    let duration = Number.isFinite(m.duration) && m.duration > 0 ? m.duration : 0;
    let videoId = null;
    let isMusic = false;

    if (IS_YOUTUBE) {
      checkVideoNavigation();
      videoId = currentVideoId || readUrlVideoId() || null;

      if (IS_YT_MUSIC) {
        const ytm = readYouTubeMusicMetadata();
        title = ytm.title || (ytPlayerInfo && ytPlayerInfo.title) || title;
        artist = ytm.artist || (ytPlayerInfo && ytPlayerInfo.author) || artist;
        album = ytm.album || album;
        artworkUrl = ytm.artwork_url || (ytPlayerInfo && ytPlayerInfo.artworkUrl) || artworkUrl;
        isMusic = true;
      } else {
        title = (ytPlayerInfo && ytPlayerInfo.title) || (md && md.title) || document.title || '';
        artist = (ytPlayerInfo && ytPlayerInfo.author) || (md && md.artist) || '';
        artworkUrl = (ytPlayerInfo && ytPlayerInfo.artworkUrl) || artworkUrl;
        isMusic = looksLikeMusic(title, artist, ytPlayerInfo && ytPlayerInfo.category);
      }

      if (!duration && ytPlayerInfo && ytPlayerInfo.duration > 0) {
        duration = ytPlayerInfo.duration;
      }
    }

    const payload = {
      playing: !m.paused && !m.ended,
      position: Number.isFinite(m.currentTime) ? Math.max(0, m.currentTime) : 0,
      duration,
      title,
      artist,
      album,
      artwork_url: artworkUrl,
      host: location.hostname,
      url: location.href,
      video_id: videoId,
      is_music: isMusic,
    };

    let attachedCaptionSig = '';
    if (pendingClearCaptions) {
      payload.clear_captions = true;
      pendingClearCaptions = false;
    }

    if (
      IS_YOUTUBE &&
      currentCaptionTrack &&
      Array.isArray(currentCaptionTrack.cues) &&
      currentCaptionTrack.cues.length > 0 &&
      (!videoId || currentCaptionTrack.video_id === videoId)
    ) {
      const sig = captionSignature(currentCaptionTrack);
      if (sig && sig !== lastSentCaptionSig) {
        payload.captions = currentCaptionTrack;
        attachedCaptionSig = sig;
      }
    }

    return { payload, attachedCaptionSig };
  }

  function tell(force) {
    const m = pick();
    if (!m) {
      if (current) {
        current = null;
        api.runtime.sendMessage({ kind: 'gone' }).catch(() => {});
      }
      return;
    }
    current = m;
    const now = Date.now();
    if (!force && now - lastSendTs < 400) return;
    lastSendTs = now;

    const { payload, attachedCaptionSig } = describe(m);
    if (attachedCaptionSig) {
      lastSentCaptionSig = attachedCaptionSig;
    }

    api.runtime
      .sendMessage({ kind: 'media', media: payload })
      .catch(() => {
        if (attachedCaptionSig && lastSentCaptionSig === attachedCaptionSig) {
          lastSentCaptionSig = '';
        }
      });
  }

  if (IS_YOUTUBE) {
    loadStoredConfig();
    window.addEventListener('message', handleBridgeMessage);
    document.addEventListener(
      'yt-navigate-finish',
      () => {
        checkVideoNavigation();
        schedulePlayerInfoRequests();
      },
      true
    );
    window.addEventListener('popstate', () => {
      checkVideoNavigation();
    });
    currentVideoId = readUrlVideoId();
    if (currentVideoId) {
      schedulePlayerInfoRequests();
    }
    setupLiveCaptionObserver();
  }

  for (const type of ['play', 'playing', 'pause', 'seeked', 'ended', 'loadedmetadata', 'emptied']) {
    document.addEventListener(
      type,
      (e) => {
        if (e.target instanceof HTMLMediaElement) {
          if (type === 'loadedmetadata' && IS_YOUTUBE) {
            checkVideoNavigation();
            if (!ytPlayerInfo || (currentVideoId && ytPlayerInfo.videoId !== currentVideoId)) {
              schedulePlayerInfoRequests();
            }
          }
          tell(true);
        }
      },
      true
    );
  }

  setInterval(() => {
    if (IS_YOUTUBE) checkVideoNavigation();
    if (current && isMediaPlaying(current)) tell(false);
  }, 500);

  api.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return;

    if (message.kind === 'config_updated') {
      const nextLang =
        typeof message.preferredLang === 'string' && message.preferredLang.trim()
          ? message.preferredLang.trim()
          : 'auto';
      if (nextLang !== preferredLang) {
        preferredLang = nextLang;
        forceTrackRefresh = true;
        lastFetchedTrackKey = '';
        if (IS_YOUTUBE) {
          if (ytPlayerInfo && Array.isArray(ytPlayerInfo.captionTracks) && ytPlayerInfo.captionTracks.length) {
            maybeFetchBestTrack(ytPlayerInfo);
          } else {
            schedulePlayerInfoRequests();
          }
        }
      }
      return;
    }

    if (message.kind === 'resend_captions') {
      lastSentCaptionSig = '';
      if (current) tell(true);
      return;
    }

    const m = current;
    if (!m || !message.verb) return;
    if (message.verb === 'toggle') {
      if (m.paused) m.play().catch(() => {});
      else m.pause();
    } else if (message.verb === 'skip') {
      const delta = Number(message.value);
      if (Number.isFinite(delta)) {
        const end = Number.isFinite(m.duration) ? m.duration : Infinity;
        m.currentTime = Math.max(0, Math.min(end, m.currentTime + delta));
      }
    } else if (message.verb === 'seek') {
      const pos = Number(message.value);
      if (Number.isFinite(pos)) {
        const end = Number.isFinite(m.duration) && m.duration > 0 ? m.duration : Infinity;
        m.currentTime = Math.max(0, Math.min(end, pos));
      }
    }
    setTimeout(() => tell(true), 120);
  });
})();
