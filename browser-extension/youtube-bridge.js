// Verse MAIN-world YouTube bridge (runs at document_start on YouTube domains).
// Non-invasively observes /api/timedtext responses and answers player/caption
// requests from the isolated-world content script.
(() => {
  'use strict';

  if (window.__verseYtBridgeInstalled) return;
  window.__verseYtBridgeInstalled = true;

  const ALLOWED_CAPTION_ORIGINS = new Set([
    'https://www.youtube.com',
    'https://music.youtube.com',
    'https://m.youtube.com',
  ]);

  const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  const origXhrOpen =
    typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.open : null;
  const origXhrSend =
    typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.send : null;

  function parseUrlSafe(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    try {
      return new URL(rawUrl, location.href);
    } catch (_err) {
      return null;
    }
  }

  function isTimedTextUrl(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    return Boolean(parsed && parsed.pathname.includes('/api/timedtext'));
  }

  function isAllowedFetchUrl(rawUrl) {
    const parsed = parseUrlSafe(rawUrl);
    return Boolean(
      parsed &&
        ALLOWED_CAPTION_ORIGINS.has(parsed.origin) &&
        parsed.pathname.includes('/api/timedtext')
    );
  }

  function postToContent(payload) {
    try {
      window.postMessage({ __verseYtBridge: true, ...payload }, location.origin);
    } catch (_err) {
      // Ignore postMessage failures during navigation/unload.
    }
  }

  function emitTimedText(rawUrl, body) {
    if (!body || typeof body !== 'string' || !body.trim()) return;
    const parsed = parseUrlSafe(rawUrl);
    if (!parsed) return;
    const params = parsed.searchParams;
    postToContent({
      type: 'timedtext_intercepted',
      videoId: params.get('v') || '',
      lang: params.get('lang') || '',
      kind: params.get('kind') || '',
      fmt: params.get('fmt') || '',
      url: parsed.href,
      body,
    });
  }

  function getRequestUrl(input) {
    if (typeof input === 'string') return input;
    if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  if (origFetch) {
    window.fetch = function verseWrappedFetch(...args) {
      const reqUrl = getRequestUrl(args[0]);
      const fetchPromise = origFetch(...args);

      if (isTimedTextUrl(reqUrl)) {
        fetchPromise
          .then((response) => {
            if (!response || !response.ok || typeof response.clone !== 'function') return;
            const resolvedUrl = response.url || reqUrl;
            response
              .clone()
              .text()
              .then((body) => emitTimedText(resolvedUrl, body))
              .catch(() => {});
          })
          .catch(() => {});
      }
      return fetchPromise;
    };
  }

  if (origXhrOpen && origXhrSend) {
    XMLHttpRequest.prototype.open = function verseWrappedXhrOpen(method, url, ...rest) {
      try {
        this.__verseReqUrl = typeof url === 'string' ? url : String(url || '');
      } catch (_err) {
        this.__verseReqUrl = '';
      }
      return origXhrOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function verseWrappedXhrSend(...args) {
      const reqUrl = this.__verseReqUrl || '';
      if (reqUrl && isTimedTextUrl(reqUrl)) {
        this.addEventListener(
          'load',
          function onVerseXhrLoad() {
            try {
              if (this.status < 200 || this.status >= 300) return;
              let body = '';
              if (!this.responseType || this.responseType === 'text') {
                body = this.responseText || '';
              } else if (this.responseType === 'json' && this.response) {
                body = JSON.stringify(this.response);
              } else if (this.responseType === 'arraybuffer' && this.response) {
                body = new TextDecoder().decode(this.response);
              }
              emitTimedText(this.responseURL || reqUrl, body);
            } catch (_err) {
              // Never interfere with YouTube's XHR lifecycle.
            }
          },
          { once: true }
        );
      }
      return origXhrSend.apply(this, args);
    };
  }

  function extractTrackLabel(track) {
    if (!track) return '';
    if (typeof track.displayName === 'string' && track.displayName.trim()) {
      return track.displayName.trim();
    }
    if (typeof track.name === 'string' && track.name.trim()) {
      return track.name.trim();
    }
    if (track.name && typeof track.name.simpleText === 'string' && track.name.simpleText.trim()) {
      return track.name.simpleText.trim();
    }
    if (track.name && Array.isArray(track.name.runs)) {
      const joined = track.name.runs.map((r) => (r && r.text) || '').join('').trim();
      if (joined) return joined;
    }
    return track.languageCode || '';
  }

  function normalizeTrack(track) {
    if (!track || typeof track !== 'object') return null;
    const languageCode = String(track.languageCode || track.lang || '').trim();
    const kind = String(track.kind || '').trim();
    const baseUrl = typeof track.baseUrl === 'string' ? track.baseUrl : '';
    const vssId = typeof track.vssId === 'string' ? track.vssId : '';
    return {
      languageCode,
      kind,
      name: extractTrackLabel(track),
      baseUrl,
      vssId,
      isAutoGenerated: kind.toLowerCase() === 'asr',
    };
  }

  function mergeCaptionTracks(primaryTracks, fallbackTracks) {
    const map = new Map();
    const insert = (raw) => {
      const norm = normalizeTrack(raw);
      if (!norm) return;
      const key = `${norm.languageCode.toLowerCase()}|${norm.kind.toLowerCase()}|${norm.vssId || norm.name}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, norm);
      } else {
        if (!existing.baseUrl && norm.baseUrl) existing.baseUrl = norm.baseUrl;
        if (!existing.name && norm.name) existing.name = norm.name;
      }
    };
    if (Array.isArray(primaryTracks)) primaryTracks.forEach(insert);
    if (Array.isArray(fallbackTracks)) fallbackTracks.forEach(insert);
    return Array.from(map.values());
  }

  function readUrlVideoId() {
    const params = new URLSearchParams(location.search);
    const v = params.get('v');
    if (v) return v;
    const m = location.pathname.match(/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]{6,})/);
    return m ? m[1] : '';
  }

  function getPlayerInfo(requestId) {
    const urlVideoId = readUrlVideoId();
    const player = document.getElementById('movie_player');
    let pr = null;
    try {
      if (player && typeof player.getPlayerResponse === 'function') {
        pr = player.getPlayerResponse();
      }
    } catch (_err) {
      pr = null;
    }

    const initialPr = window.ytInitialPlayerResponse || null;
    const prId = pr && pr.videoDetails && pr.videoDetails.videoId;
    const initId = initialPr && initialPr.videoDetails && initialPr.videoDetails.videoId;
    if (!pr || (urlVideoId && prId && prId !== urlVideoId && initId === urlVideoId)) {
      if (initialPr) pr = initialPr;
    }

    let optionTracklist = [];
    try {
      if (player && typeof player.getOption === 'function') {
        const list = player.getOption('captions', 'tracklist');
        if (Array.isArray(list)) optionTracklist = list;
      }
    } catch (_err) {
      optionTracklist = [];
    }

    const vd = (pr && pr.videoDetails) || {};
    const micro = (pr && pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
    const prTracks =
      (pr &&
        pr.captions &&
        pr.captions.playerCaptionsTracklistRenderer &&
        pr.captions.playerCaptionsTracklistRenderer.captionTracks) ||
      [];

    let duration = Number(vd.lengthSeconds) || 0;
    if (!duration && player && typeof player.getDuration === 'function') {
      try {
        duration = Number(player.getDuration()) || 0;
      } catch (_err) {
        duration = 0;
      }
    }

    const thumbs = (vd.thumbnail && vd.thumbnail.thumbnails) || [];
    const artworkUrl = thumbs.length ? thumbs[thumbs.length - 1].url || '' : '';
    const category = String(micro.category || '');
    const isMusic =
      location.hostname.toLowerCase() === 'music.youtube.com' ||
      category.toLowerCase() === 'music';

    postToContent({
      type: 'player_info',
      requestId,
      videoId: vd.videoId || urlVideoId || '',
      title: vd.title || '',
      author: vd.author || '',
      category,
      isMusic,
      duration,
      artworkUrl,
      captionTracks: mergeCaptionTracks(prTracks, optionTracklist),
    });
  }

  function handleFetchCaptionUrl(data) {
    const rawUrl = data.url || '';
    const requestId = data.requestId || '';
    if (!isAllowedFetchUrl(rawUrl) || !origFetch) {
      postToContent({
        type: 'caption_fetched',
        requestId,
        videoId: data.videoId || '',
        trackKey: data.trackKey || '',
        error: 'disallowed_origin',
      });
      return;
    }

    origFetch(rawUrl, { credentials: 'include' })
      .then((res) => {
        if (!res || !res.ok) {
          throw new Error(`HTTP ${res ? res.status : 0}`);
        }
        return res.text();
      })
      .then((body) => {
        postToContent({
          type: 'caption_fetched',
          requestId,
          videoId: data.videoId || '',
          trackKey: data.trackKey || '',
          lang: data.lang || '',
          label: data.label || '',
          isAuto: Boolean(data.isAuto),
          url: rawUrl,
          body,
        });
      })
      .catch((err) => {
        postToContent({
          type: 'caption_fetched',
          requestId,
          videoId: data.videoId || '',
          trackKey: data.trackKey || '',
          error: String((err && err.message) || err || 'fetch_failed'),
        });
      });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.__verseYtBridgeReq !== true) return;
    if (data.type === 'get_player_info') {
      getPlayerInfo(data.requestId || '');
    } else if (data.type === 'fetch_caption_url') {
      handleFetchCaptionUrl(data);
    }
  });
})();
