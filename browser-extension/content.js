// AuraStage, in each page: watches the page's video (or other media) and tells the extension what it's
// doing, at once when it plays, pauses, jumps or ends and twice a second while it plays; and carries
// out what AuraStage asks (play or pause, 15 seconds back or on, a jump). Reads nothing else on the page.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  if (!api?.runtime?.sendMessage || window.__auraWatching) return;
  window.__auraWatching = true;

  let current = null;   // the media last seen playing here
  let last = 0;

  // silent media (a muted preview starting under the pointer, a looping background) isn't what's watched
  const playing = (m) => !m.paused && !m.ended && m.readyState > 2 && !m.muted && m.volume > 0;

  function pick() {
    const all = Array.prototype.slice.call(document.querySelectorAll('video, audio'));
    const now = all.find(playing);
    if (now) return now;
    return current && document.contains(current) ? current : null;
  }

  // the same fields AuraStage reads from a page through AppleScript (BrowserVideo.probe)
  function describe(m) {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const art = md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : '';
    const og = document.querySelector('meta[property="og:image"]');
    const site = document.querySelector('meta[property="og:site_name"]');
    return {
      p: !m.paused && !m.ended, t: m.currentTime, d: isFinite(m.duration) ? m.duration : 0,
      title: (md && md.title) || document.title, artist: (md && md.artist) || '',
      art: art || m.poster || (og ? og.content : ''), site: site ? site.content : '', host: location.hostname,
    };
  }

  function tell(force) {
    const m = pick();
    if (!m) {
      if (current) { current = null; api.runtime.sendMessage({ kind: 'gone' }).catch(() => {}); }
      return;
    }
    current = m;
    const now = Date.now();
    if (!force && now - last < 400) return;
    last = now;
    api.runtime.sendMessage({ kind: 'media', media: describe(m) }).catch(() => {});
  }

  // media events don't bubble, but the document hears them on their way down
  for (const type of ['play', 'playing', 'pause', 'seeked', 'ended', 'loadedmetadata', 'emptied']) {
    document.addEventListener(type, (e) => {
      if (e.target instanceof HTMLMediaElement) tell(true);
    }, true);
  }
  setInterval(() => { if (current && playing(current)) tell(false); }, 500);

  api.runtime.onMessage.addListener((command) => {
    const m = current;
    if (!m || !command || !command.verb) return;
    if (command.verb === 'toggle') {
      if (m.paused) m.play().catch(() => {}); else m.pause();
    } else if (command.verb === 'skip') {
      const end = isFinite(m.duration) ? m.duration : Infinity;
      m.currentTime = Math.max(0, Math.min(end, m.currentTime + command.value));
    } else if (command.verb === 'seek') {
      m.currentTime = Math.max(0, command.value);
    }
    setTimeout(() => tell(true), 120);
  });
})();
