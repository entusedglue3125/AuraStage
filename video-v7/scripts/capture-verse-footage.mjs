import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/chakradhar/.local/lib/node_modules/@playwright/mcp/node_modules/playwright');

const CHROME_BIN =
  '/home/chakradhar/.cache/hyperframes/chrome/chrome-headless-shell/linux-158.0.8127.107/chrome-headless-shell-linux64/chrome-headless-shell';
const WEB_DIST = '/home/chakradhar/Downloads/lyrics/web/dist';
const OUT_FOOTAGE = '/home/chakradhar/Downloads/lyrics/video-v7/public/footage';
const OUT_STILLS = '/home/chakradhar/Downloads/lyrics/video-v7/public/stills';
const COVER_MONO_PATH = '/home/chakradhar/Downloads/lyrics/video-v7/public/assets/mono-cover.png';
const COVER_MUTED_PATH = '/home/chakradhar/Downloads/lyrics/video-v7/public/assets/muted-cover.png';
const SFX_CUES_PATH = '/home/chakradhar/Downloads/lyrics/video-v7/contracts/sfx-cues.json';
const ANALYSE_RS = '/home/chakradhar/Downloads/lyrics/crates/aura-beat/src/analyse.rs';

const FPS = 60;
const W = 1920;
const H = 1080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const WORDSYNC_LINES = [
  {
    text: 'Floating through the velvet night,',
    timestamp_ms: 500,
    words: [
      { text: 'Floating', start_ms: 500, end_ms: 1250 },
      { text: 'through', start_ms: 1250, end_ms: 1950 },
      { text: 'the', start_ms: 1950, end_ms: 2650 },
      { text: 'velvet', start_ms: 2650, end_ms: 3450 },
      { text: 'night,', start_ms: 3450, end_ms: 4300 },
    ],
  },
  {
    text: 'chasing signals in the light',
    timestamp_ms: 4400,
    words: [
      { text: 'chasing', start_ms: 4400, end_ms: 5200 },
      { text: 'signals', start_ms: 5200, end_ms: 6000 },
      { text: 'in', start_ms: 6000, end_ms: 6750 },
      { text: 'the', start_ms: 6750, end_ms: 7500 },
      { text: 'light', start_ms: 7500, end_ms: 8400 },
    ],
  },
  {
    text: 'Harmonies across the stars, afar',
    timestamp_ms: 8600,
    words: [
      { text: 'Harmonies', start_ms: 8600, end_ms: 9450 },
      { text: 'across', start_ms: 9450, end_ms: 10250 },
      { text: 'the', start_ms: 10250, end_ms: 11000 },
      { text: 'stars,', start_ms: 11000, end_ms: 11900 },
      { text: 'afar', start_ms: 11900, end_ms: 12800 },
    ],
  },
  {
    text: 'Infinite horizon glows, rhythm flows',
    timestamp_ms: 13000,
    words: [
      { text: 'Infinite', start_ms: 13000, end_ms: 13900 },
      { text: 'horizon', start_ms: 13900, end_ms: 14800 },
      { text: 'glows,', start_ms: 14800, end_ms: 15700 },
      { text: 'rhythm', start_ms: 15700, end_ms: 16450 },
      { text: 'flows', start_ms: 16450, end_ms: 17300 },
    ],
  },
];

const LRC = WORDSYNC_LINES.map((l) => {
  const s = l.timestamp_ms / 1000;
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = (s % 60).toFixed(2).padStart(5, '0');
  return `[${mm}:${ss}] ${l.text}`;
}).join('\n');

const MESSAGES_WORDSYNC_LINES = [
  {
    text: 'Floating through the velvet night,',
    timestamp_ms: 500,
    words: [
      { text: 'Floating', start_ms: 500, end_ms: 1200 },
      { text: 'through', start_ms: 1200, end_ms: 1900 },
      { text: 'the', start_ms: 1900, end_ms: 2600 },
      { text: 'velvet', start_ms: 2600, end_ms: 3300 },
      { text: 'night,', start_ms: 3300, end_ms: 4100 },
    ],
  },
  {
    text: 'chasing signals in the light',
    timestamp_ms: 4300,
    words: [
      { text: 'chasing', start_ms: 4300, end_ms: 4580 },
      { text: 'signals', start_ms: 4580, end_ms: 4860 },
      { text: 'in', start_ms: 4860, end_ms: 5140 },
      { text: 'the', start_ms: 5140, end_ms: 5380 },
      { text: 'light', start_ms: 5380, end_ms: 5620 },
    ],
  },
  {
    text: 'Harmonies across the stars, afar',
    timestamp_ms: 5650,
    words: [
      { text: 'Harmonies', start_ms: 5650, end_ms: 5910 },
      { text: 'across', start_ms: 5910, end_ms: 6170 },
      { text: 'the', start_ms: 6170, end_ms: 6430 },
      { text: 'stars,', start_ms: 6430, end_ms: 6690 },
      { text: 'afar', start_ms: 6690, end_ms: 6950 },
    ],
  },
  {
    text: 'Infinite horizon glows, rhythm flows',
    timestamp_ms: 7150,
    words: [
      { text: 'Infinite', start_ms: 7150, end_ms: 7410 },
      { text: 'horizon', start_ms: 7410, end_ms: 7670 },
      { text: 'glows,', start_ms: 7670, end_ms: 7930 },
      { text: 'rhythm', start_ms: 7930, end_ms: 8190 },
      { text: 'flows', start_ms: 8190, end_ms: 8450 },
    ],
  },
];

const MESSAGES_LRC = MESSAGES_WORDSYNC_LINES.map((l) => {
  const s = l.timestamp_ms / 1000;
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = (s % 60).toFixed(2).padStart(5, '0');
  return `[${mm}:${ss}] ${l.text}`;
}).join('\n');

const WEATHER = {
  current_temp_c: 21,
  current_symbol: 'partlycloudy_night',
  high_c: 24,
  low_c: 17,
  city: 'San Francisco',
  hours: [
    { hour_offset: 1, temp_c: 20, symbol: 'partlycloudy_night' },
    { hour_offset: 2, temp_c: 19, symbol: 'clearsky_night' },
    { hour_offset: 3, temp_c: 18, symbol: 'clearsky_night' },
    { hour_offset: 4, temp_c: 17, symbol: 'cloudy' },
  ],
};

function makeBaseSettings(overrides = {}) {
  return {
    style: 'big_words',
    background: 'aura',
    colorPreset: 'monochrome',
    scatter: 10,
    lean: 8,
    beatGlowEnabled: true,
    edgeGlowEnabled: true,
    edgeGlowMode: 'music_sync',
    edgeGradientMode: '2_colors',
    edgeThickness: 40,
    edgeBlur: 65,
    edgeBrightness: 100,
    edgeOverrideColors: true,
    edgeColor1: '#FAFAFC',
    edgeColor2: '#71717A',
    edgeShowOverFullscreen: false,
    lyricsOverlayEnabled: true,
    stageModeEnabled: true,
    standbyModeEnabled: false,
    standbyDesign: 'turntable',
    standbyShowClock: true,
    keepScreenAwake: true,
    monitorSelection: 'all',
    enabledMonitors: [],
    turntableMode: 'turntable',
    islandShape: 'classic',
    islandLook: 'glass',
    weatherEnabled: true,
    fontFamily: 'sf_sans',
    textScalePct: 112,
    matchAlbumCover: false,
    lyricColor: '#FFFFFF',
    highlightColor: '#F4F4F5',
    secondaryColor: '#A1A1AA',
    nowPlayingWidget: 'top_island',
    pinnedStyles: ['big_words', 'terminal', 'constellation', 'bubble'],
    syncOffsetMs: 0,
    syncOffsetTrackKey: 'Starlight Odyssey::Aura Ensemble',
    reduceMotion: false,
    autoCheckUpdates: false,
    ...overrides,
  };
}

function startBridgeServer() {
  const state = {
    playing: true,
    posSec: 0.6,
    settings: makeBaseSettings(),
    title: 'Starlight Odyssey',
    artist: 'Aura Ensemble',
    album: 'Cosmic Horizons',
    duration: 210,
  };

  function currentPosSec() {
    return state.posSec;
  }

  function currentBeat() {
    if (!state.playing) {
      return { amplitude: 0, bass: 0, mid: 0, treble: 0, beat_env: 0, active_capture: true };
    }
    const t = currentPosSec();
    const bpm = 128;
    const phase = (t % (60 / bpm)) / (60 / bpm);
    const kick = Math.pow(Math.max(0, 1 - phase * 1.65), 2.1);
    const mid = 0.42 + 0.32 * Math.abs(Math.sin(t * 5.2));
    const treble = 0.35 + 0.28 * Math.abs(Math.cos(t * 8.4));
    return {
      amplitude: Math.min(1, kick * 0.72 + mid * 0.28),
      bass: Math.min(1, kick * 0.95 + 0.12),
      mid,
      treble,
      beat_env: Math.min(1, kick * 0.96),
      active_capture: true,
    };
  }

  const monoCoverBytes = fs.readFileSync(COVER_MONO_PATH);
  const mutedCoverBytes = fs.readFileSync(COVER_MUTED_PATH);
  const analyseSrc = fs.readFileSync(ANALYSE_RS, 'utf-8');
  state.useMutedCover = false;
  state.useMessagesTimeline = false;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const sendJson = (obj) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    if (u.pathname === '/cover.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache' });
      res.end(state.useMutedCover ? mutedCoverBytes : monoCoverBytes);
      return;
    }
    if (u.pathname === '/api/analyse') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(analyseSrc);
      return;
    }
    if (u.pathname === '/api/weather') {
      return sendJson({ weather: WEATHER });
    }
    if (u.pathname === '/api/beat') {
      return sendJson({ beat: currentBeat() });
    }
    if (u.pathname === '/api/displays') {
      return sendJson({ displays: [{ name: 'HDMI-1', width: 1920, height: 1080, x: 0, y: 0, primary: true, scale: 1 }] });
    }
    if (u.pathname === '/api/diagnostics') {
      return sendJson({
        playerConnected: true,
        mprisPlayerName: 'Spotify',
        trackTitle: state.title,
        trackArtist: state.artist,
        lyricsFound: true,
        lyricsSyncMode: 'word_sync',
        audioLoopbackActive: state.playing,
        daemonVersion: '1.3.0',
      });
    }
    if (u.pathname === '/api/state') {
      return sendJson({
        track: {
          title: state.title,
          artist: state.artist,
          album: state.album,
          duration: state.duration,
          position: currentPosSec(),
          playing: state.playing,
          artwork_url: `http://127.0.0.1:${server.address().port}/cover.png`,
          volume: 0.85,
          source: 'spotify_mpris',
        },
        lrc: state.useMessagesTimeline ? MESSAGES_LRC : LRC,
        wordsync_lines: state.useMessagesTimeline ? MESSAGES_WORDSYNC_LINES : WORDSYNC_LINES,
        lyrics_sig: state.useMessagesTimeline ? 'v9-msg-scroll-sig' : 'v8-demo-sig-1',
        settings: state.settings,
        powerState: { playing: state.playing, screenLocked: false, awakeInhibited: true },
        backdropVersion: 1,
        screenBackdropVersion: 1,
      });
    }
    if (u.pathname === '/api/settings') {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            state.settings = { ...state.settings, ...(parsed.settings || parsed) };
          } catch {}
          sendJson({ ok: true, settings: state.settings });
        });
        return;
      }
      return sendJson({ settings: state.settings });
    }
    if (u.pathname === '/api/command') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (parsed.cmd === 'play_pause') {
            state.playing = !state.playing;
          } else if (parsed.cmd === 'seek' && typeof parsed.position === 'number') {
            state.posSec = parsed.position;
          }
        } catch {}
        sendJson({ ok: true });
      });
      return;
    }

    // Serve static web/dist assets
    let filePath = path.join(WEB_DIST, u.pathname === '/' ? 'index.html' : u.pathname);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(WEB_DIST, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ server, port, url: `http://127.0.0.1:${port}`, state, currentPosSec, setPlaying(p) {
        state.playing = Boolean(p);
      }, setPosition(sec) {
        state.posSec = sec;
      }, setMutedCover(v) {
        state.useMutedCover = Boolean(v);
      }, setMessagesTimeline(v) {
        state.useMessagesTimeline = Boolean(v);
      }, setSettings(patch) {
        state.settings = { ...state.settings, ...patch };
      }});
    });
  });
}

function openFfmpegPipe(outPath, { monochrome = true } = {}) {
  const vf = monochrome ? 'fps=60,hue=s=0,eq=contrast=1.04' : 'fps=60';
  const proc = spawn('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS),
    '-i', 'pipe:0',
    '-vf', vf,
    '-g', '1', '-bf', '0',
    '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-movflags', '+faststart',
    outPath,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  return proc;
}

async function captureClip({ page, cdp, bridge, startPosSec, advanceClock = true, monochrome = true, outFile, frames, stillAt, stillFile, onFrame }) {
  const ff = openFfmpegPipe(outFile, { monochrome });
  if (typeof startPosSec === 'number') {
    bridge.setPosition(startPosSec);
  }
  await page.evaluate(() => window.__v9EnableVirtualClock?.());

  for (let i = 0; i < frames; i++) {
    if (advanceClock && typeof startPosSec === 'number') {
      bridge.setPosition(startPosSec + i / FPS);
    }
    if (i > 0) {
      await page.evaluate((dt) => window.__v9StepFrame?.(dt), 1000 / FPS);
    }
    if (onFrame) await onFrame(i, i / FPS);
    // Wait 1 rAF so React paints the exact deterministic virtual frame timestamp without double-ticking
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(r)));
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 94,
    });
    const buf = Buffer.from(data, 'base64');
    if (stillAt !== undefined && i === stillAt && stillFile) {
      const png = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const tmpStill = `${stillFile}.tmp.png`;
      fs.writeFileSync(tmpStill, Buffer.from(png.data, 'base64'));
      const args = monochrome
        ? ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmpStill, '-vf', 'hue=s=0,eq=contrast=1.04', stillFile]
        : ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmpStill, stillFile];
      const res = spawnSync('ffmpeg', args, { stdio: 'inherit' });
      fs.rmSync(tmpStill, { force: true });
      if (res.status !== 0) throw new Error(`ffmpeg still conversion failed (${res.status})`);
    }
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
  }
  ff.stdin.end();
  await new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
  const kb = (fs.statSync(outFile).size / 1024).toFixed(0);
  console.log(`  [OK] ${path.basename(outFile)} (${frames}f / ${(frames / FPS).toFixed(2)}s, ${kb} KB, mono=${monochrome}, all-intra)`);
}

function cubicEase(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

async function waitForApp(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1100);
}

async function run() {
  fs.mkdirSync(OUT_FOOTAGE, { recursive: true });
  fs.mkdirSync(OUT_STILLS, { recursive: true });

  const bridge = await startBridgeServer();
  console.log(`Bridge server live at ${bridge.url}`);

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_BIN,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-gpu-sandbox',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  const makePage = async (scale = 1, bg = '#09090B') => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.log('    [console.error]', m.text().slice(0, 140)); });
    await page.addInitScript(() => {
      try { localStorage.clear(); } catch {}
      // V9 root-cause fix: hook performance.now, Date.now, AND requestAnimationFrame timestamp
      // so ipc.ts PlaybackClock.tick(now - lastTime) advances strictly 16.6667ms/frame (zero backward snaps!)
      const origPerfNow = performance.now.bind(performance);
      const origDateNow = Date.now.bind(Date);
      const origRAF = window.requestAnimationFrame.bind(window);
      let active = false;
      let vPerf = 0;
      let vDate = 0;
      window.__v9EnableVirtualClock = () => {
        if (!active) {
          vPerf = origPerfNow();
          vDate = origDateNow();
          active = true;
        }
      };
      window.__v9StepFrame = (dtMs) => {
        if (!active) return;
        vPerf += dtMs;
        vDate += dtMs;
      };
      Object.defineProperty(performance, 'now', {
        configurable: true,
        value: () => (active ? vPerf : origPerfNow()),
      });
      Object.defineProperty(Date, 'now', {
        configurable: true,
        value: () => (active ? Math.floor(vDate) : origDateNow()),
      });
      window.requestAnimationFrame = (cb) =>
        origRAF((realTs) => cb(active ? vPerf : realTs));
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 9, g: 9, b: 11, a: 1 } });
    await page.emulateMedia({ colorScheme: 'dark' });
    return { ctx, page, cdp, setDarkBg: () => page.evaluate((c) => {
      const s = document.getElementById('v7-bg-override') || document.createElement('style');
      s.id = 'v7-bg-override';
      s.textContent = `html, body { background-color: ${c} !important; background: ${c} !important; margin: 0 !important; overflow: hidden !important; } #root { background-color: transparent !important; position: relative; z-index: 2; }`;
      if (!s.parentNode) document.head.appendChild(s);
    }, bg) };
  };

  async function installObsidianWall(page, opts = {}) {
    const coverUrl = `${bridge.url}/cover.png`;
    await page.evaluate(({ url, orbOpacity, topBias }) => {
      const s = document.getElementById('v7-bg-override') || document.createElement('style');
      s.id = 'v7-bg-override';
      s.textContent = `
        html, body {
          background-color: #09090B !important;
          background: #09090B !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: hidden !important;
        }
        #root {
          background-color: transparent !important;
          position: relative !important;
          z-index: 2 !important;
        }
      `;
      if (!s.parentNode) document.head.appendChild(s);

      document.getElementById('v7-wall')?.remove();
      const wall = document.createElement('div');
      wall.id = 'v7-wall';
      wall.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;background:#09090B;overflow:hidden;';

      // Subtle dark atmospheric mesh (blurred album art so liquid glass refracts real dark color, never white glare)
      const art = document.createElement('div');
      art.style.cssText = `
        position:absolute;
        left:50%;
        top:${topBias ? '18%' : '50%'};
        width:${topBias ? '1150px' : '1280px'};
        height:${topBias ? '680px' : '820px'};
        transform:translate(-50%,-50%);
        background-image:url("${url}");
        background-size:cover;
        background-position:center;
        filter:blur(95px) saturate(1.35) brightness(0.62);
        opacity:${orbOpacity};
        border-radius:50%;
      `;
      wall.appendChild(art);

      // Subtle dark vignette keeping outer edges deep #09090B
      const vig = document.createElement('div');
      vig.style.cssText = 'position:absolute;inset:0;background:radial-gradient(ellipse 72% 68% at 50% ' + (topBias ? '22%' : '50%') + ', transparent 0%, rgba(9,9,11,0.72) 62%, #09090B 95%);';
      wall.appendChild(vig);

      // Ultra-subtle geometric hairlines for glass refraction contrast
      const grid = document.createElement('div');
      grid.style.cssText = 'position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,0.03) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.03) 1px,transparent 1px);background-size:64px 64px;mask-image:radial-gradient(ellipse 55% 48% at 50% ' + (topBias ? '20%' : '50%') + ', rgba(0,0,0,0.85) 0%, transparent 80%);';
      wall.appendChild(grid);

      document.body.insertBefore(wall, document.body.firstChild);
    }, { url: coverUrl, orbOpacity: opts.orbOpacity ?? 0.42, topBias: Boolean(opts.topBias) });
  }

  const only = process.argv.slice(2);
  const want = (id) => only.length === 0 || only.includes(id);

  // ── CLIP 01: Dynamic Notch Expand (selective muted cover color, mono UI) ──
  if (want('01')) {
    console.log('\n=== Capturing 01_notch_expand.mp4 (8.5s, selective muted cover) ===');
    bridge.setMutedCover(true);
    bridge.setSettings(makeBaseSettings({ islandLook: 'glass', islandShape: 'classic', nowPlayingWidget: 'top_island', weatherEnabled: true }));
    bridge.setPlaying(true);
    bridge.setPosition(0.8);
    const { ctx, page, cdp } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=island&mode=compact`);
    await waitForApp(page);
    await installObsidianWall(page, { orbOpacity: 0.34, topBias: true });
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = `
        #root main {
          display: flex !important;
          justify-content: center !important;
          align-items: flex-start !important;
          padding-top: 0 !important;
          background: transparent !important;
        }
        #root main > div {
          transform: scale(1.28);
          transform-origin: top center;
        }
        input[type="range"] { accent-color: #E4E4E7 !important; }
      `;
      document.head.appendChild(s);
    });
    await page.waitForTimeout(200);
    await captureClip({
      page, cdp, bridge, startPosSec: 0.8, monochrome: false,
      outFile: path.join(OUT_FOOTAGE, '01_notch_expand.mp4'),
      frames: 510,
      stillAt: 220,
      stillFile: path.join(OUT_STILLS, '01_notch_expand.png'),
      onFrame: async (i) => {
        if (i === 24) {
          await page.evaluate(() => window.setIslandMode?.('expanded'));
        } else if (i === 156) {
          await page.evaluate(() => window.setIslandTab?.('lyrics'));
        } else if (i === 294) {
          await page.evaluate(() => window.setIslandTab?.('stage'));
        } else if (i === 444) {
          await page.evaluate(() => window.setIslandTab?.('weather'));
        }
      },
    });
    await ctx.close();
  }

  // ── CLIP 02: Liquid Glass Continuous Smooth Cursor Glide + Specular Sheen ──
  if (want('02')) {
    console.log('\n=== Capturing 02_liquid_glass.mp4 (5s, live cursor glide + muted cover) ===');
    bridge.setMutedCover(true);
    bridge.setSettings(makeBaseSettings({ islandLook: 'glass', islandShape: 'floating', nowPlayingWidget: 'top_island', weatherEnabled: true }));
    bridge.setPlaying(true);
    bridge.setPosition(1.6);
    const { ctx, page, cdp } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=island&mode=expanded`);
    await waitForApp(page);
    await installObsidianWall(page, { orbOpacity: 0.44, topBias: false });
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = `
        #root main {
          width: 1920px !important;
          height: 1080px !important;
          display: flex !important;
          justify-content: center !important;
          align-items: center !important;
          padding: 0 !important;
          background: transparent !important;
        }
        #root main > div {
          transform: scale(1.22);
          transform-origin: center center;
        }
        input[type="range"] { accent-color: #E4E4E7 !important; }
      `;
      document.head.appendChild(s);
      const sheen = document.createElement('div');
      sheen.id = 'v9-glass-sheen';
      sheen.style.cssText = 'position:fixed;width:290px;height:230px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,0.34) 0%,rgba(228,228,231,0.14) 40%,transparent 72%);pointer-events:none;z-index:99990;transform:translate(-50%,-50%);mix-blend-mode:screen;filter:blur(10px);';
      document.body.appendChild(sheen);
      const cur = document.createElement('div');
      cur.id = 'v9-glass-cursor';
      cur.style.cssText = 'position:fixed;pointer-events:none;z-index:99999;transform:translate(-4px,-3px);';
      cur.innerHTML = '<svg width="32" height="32" viewBox="0 0 28 28" style="filter:drop-shadow(0 4px 12px rgba(0,0,0,0.78))"><path d="M4 3L4 23L9.4 17.8L13.4 25.5L16.5 23.9L12.6 16.2L20.4 16.2Z" fill="#FAFAFC" stroke="#09090B" stroke-width="2" stroke-linejoin="round"/></svg>';
      document.body.appendChild(cur);
    });
    await page.waitForTimeout(350);
    const cardBox = await page.evaluate(() => {
      const el = document.querySelector('#root main > div');
      const r = el ? el.getBoundingClientRect() : { x: 560, y: 280, width: 800, height: 500 };
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    console.log(`  [02 cardBox] x=${cardBox.x.toFixed(0)} y=${cardBox.y.toFixed(0)} w=${cardBox.w.toFixed(0)} h=${cardBox.h.toFixed(0)}`);
    await captureClip({
      page, cdp, bridge, startPosSec: 1.6, monochrome: false,
      outFile: path.join(OUT_FOOTAGE, '02_liquid_glass.mp4'),
      frames: 300,
      stillAt: 135,
      stillFile: path.join(OUT_STILLS, '02_liquid_glass.png'),
      onFrame: async (i) => {
        // Single smooth continuous left -> right glide across 0.31 -> 0.89 (never hovers album cover, never stalls!)
        const u = i / 299;
        const ease = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, u * 1.15));
        const mx = cardBox.x + cardBox.w * (0.31 + ease * 0.58);
        const my = cardBox.y + cardBox.h * (0.44 - Math.sin(ease * Math.PI) * 0.16);
        await page.mouse.move(mx, my);
        await page.evaluate(({ x, y }) => {
          const sh = document.getElementById('v9-glass-sheen');
          const cu = document.getElementById('v9-glass-cursor');
          if (sh) { sh.style.left = x + 'px'; sh.style.top = y + 'px'; }
          if (cu) { cu.style.left = x + 'px'; cu.style.top = y + 'px'; }
        }, { x: mx, y: my });
      },
    });
    await ctx.close();
  }

  // ── CLIP 03a-d: Real Kinetic Worlds (4.0s each, 1.0x deterministic, all-intra) ─
  if (want('03') || want('03c')) {
    console.log('\n=== Capturing 03a..d Kinetic Worlds (4.0s each, all-intra) ===');
    bridge.setMutedCover(false);
    const allWorlds = [
      { id: '03d_stage', style: 'big_words', bg: 'aura', preset: 'monochrome', pos: 0.6, scale: 112, mono: true },
      { id: '03a_terminal', style: 'terminal', bg: 'aura', preset: 'monochrome', pos: 4.4, scale: 112, mono: true },
      { id: '03b_starmap', style: 'constellation', bg: 'aura', preset: 'monochrome', pos: 8.6, scale: 114, mono: true },
      { id: '03c_messages', style: 'bubble', bg: 'black', preset: 'monochrome', pos: 4.55, scale: 112, mono: false },
    ];
    const worlds = want('03') ? allWorlds : allWorlds.filter((w) => w.id === '03c_messages');
    for (const w of worlds) {
      bridge.setMessagesTimeline(w.id === '03c_messages');
      bridge.setSettings(makeBaseSettings({
        style: w.style,
        background: w.bg,
        colorPreset: w.preset,
        lyricsOverlayEnabled: true,
        stageModeEnabled: true,
        standbyModeEnabled: false,
        textScalePct: w.scale,
        lean: 6,
        scatter: 8,
      }));
      bridge.setPlaying(true);
      bridge.setPosition(w.pos);
      const { ctx, page, cdp } = await makePage(1, '#09090B');
      await page.goto(`${bridge.url}/?view=lyrics`);
      await waitForApp(page);
      await page.evaluate(({ modeBg, isMsg }) => {
        document.documentElement.style.background = modeBg;
        document.body.style.background = modeBg;
        if (isMsg) {
          // Restrained selective color: ONLY the active bubble is soft True Blue oklch(0.64 0.14 250)
          const st = document.createElement('style');
          st.textContent = `
            #root .animate-bubble-enter {
              background-color: #1C1C22 !important;
              border: 1px solid rgba(255,255,255,0.08) !important;
              box-shadow: 0 4px 18px rgba(0,0,0,0.48) !important;
            }
            #root .animate-bubble-enter svg path {
              fill: #1C1C22 !important;
            }
            #root [style*="opacity: 1"] > .animate-bubble-enter {
              background-color: oklch(0.64 0.14 250) !important;
              border: none !important;
              box-shadow: 0 12px 30px -6px oklch(0.64 0.14 250 / 0.45) !important;
            }
            #root [style*="opacity: 1"] > .animate-bubble-enter svg path {
              fill: oklch(0.64 0.14 250) !important;
            }
          `;
          document.head.appendChild(st);
        }
      }, {
        modeBg: w.id === '03a_terminal'
          ? 'radial-gradient(ellipse 70% 60% at 50% 48%, rgba(250,250,252,0.10) 0%, #09090B 72%)'
          : w.id === '03b_starmap'
            ? 'radial-gradient(ellipse 70% 60% at 50% 48%, rgba(212,212,216,0.12) 0%, #09090B 74%)'
            : w.id === '03c_messages'
              ? '#09090B'
              : 'radial-gradient(ellipse 70% 60% at 45% 45%, rgba(250,250,252,0.13) 0%, rgba(113,113,122,0.09) 45%, #09090B 78%)',
        isMsg: w.id === '03c_messages',
      });
      await page.waitForTimeout(350);
      await captureClip({
        page, cdp, bridge, startPosSec: w.pos, monochrome: w.mono,
        outFile: path.join(OUT_FOOTAGE, `${w.id}.mp4`),
        frames: 240,
        stillAt: 120,
        stillFile: path.join(OUT_STILLS, `${w.id}.png`),
      });
      await ctx.close();
    }
    bridge.setMessagesTimeline(false);

    // Concat 03_worlds_cut.mp4
    if (worlds.length === 4) {
      const listFile = '/tmp/capture-qa/worlds-concat.txt';
      fs.mkdirSync('/tmp/capture-qa', { recursive: true });
      fs.writeFileSync(listFile, worlds.map((w) => `file '${path.join(OUT_FOOTAGE, `${w.id}.mp4`)}'`).join('\n'));
      await new Promise((resolve, reject) => {
        const ff = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', path.join(OUT_FOOTAGE, '03_worlds_cut.mp4')], { stdio: 'inherit' });
        ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`concat exit ${c}`))));
      });
      console.log('  [OK] 03_worlds_cut.mp4 (concat)');
    }
  }

  // ── CLIP 04: Real Click-Through Lyrics (~20% smaller, no bottom caption clash!) ──
  if (want('04')) {
    console.log('\n=== Capturing 04_clickthrough_code.mp4 (6s, pure mono, no bottom caption) ===');
    bridge.setMutedCover(false);
    bridge.setSettings(makeBaseSettings({
      style: 'big_words',
      colorPreset: 'monochrome',
      lyricsOverlayEnabled: true,
      standbyModeEnabled: false,
      textScalePct: 72,
      lean: 4,
      scatter: 6,
    }));
    bridge.setPlaying(true);
    bridge.setPosition(0.6);
    const { ctx, page, cdp } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=lyrics`);
    await waitForApp(page);
    const analyseLines = fs.readFileSync(ANALYSE_RS, 'utf-8').split('\n').slice(0, 72);
    await page.evaluate((lines) => {
      document.documentElement.style.background = '#0B0D12';
      document.body.style.background = '#0B0D12';
      const s = document.createElement('style');
      s.textContent = `
        #root .aura-word { text-shadow: 0 6px 36px rgba(9,9,11,0.96), 0 2px 14px rgba(9,9,11,0.88) !important; }
        #root .absolute.bottom-14 { display: none !important; }
      `;
      document.head.appendChild(s);
      const ide = document.createElement('div');
      ide.id = 'v7-ide-bg';
      ide.style.cssText = 'position:fixed;inset:0;z-index:0;background:#0C0E14;font-family:"JetBrains Mono",ui-monospace,monospace;display:flex;flex-direction:column;overflow:hidden;';
      const bar = document.createElement('div');
      bar.style.cssText = 'height:46px;background:#131620;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:space-between;padding:0 28px;color:#94A3B8;font-size:14px;';
      bar.innerHTML = '<span>● ● ● &nbsp;&nbsp; aurastage / crates / aura-beat / src / analyse.rs</span><span style="color:#E4E4E7;font-weight:700;">RUST · LIVE</span>';
      const scroller = document.createElement('div');
      scroller.id = 'v7-code-scroll';
      scroller.style.cssText = 'flex:1;padding:34px 56px;font-size:22px;line-height:1.82;color:#CBD5E1;overflow:hidden;position:relative;';
      const inner = document.createElement('div');
      inner.id = 'v7-code-inner';
      lines.forEach((ln, idx) => {
        const row = document.createElement('div');
        row.className = 'code-row';
        row.dataset.line = String(idx + 1);
        row.style.cssText = 'display:flex;gap:28px;padding:0 16px;border-radius:6px;white-space:pre;';
        const safe = ln.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const hi = safe
          .replace(/\b(pub|fn|let|mut|if|else|return|struct|impl|use|self|for|in)\b/g, '<span style="color:#FAFAFC;font-weight:600;">$1</span>')
          .replace(/\b(f64|f32|usize|bool|BeatFrame)\b/g, '<span style="color:#D4D4D8;">$1</span>')
          .replace(/(\/\/.*$)/g, '<span style="color:#71717A;">$1</span>');
        row.innerHTML = `<span style="color:#475569;min-width:34px;text-align:right;user-select:none;">${idx + 1}</span><span>${hi || ' '}</span>`;
        inner.appendChild(row);
      });
      scroller.appendChild(inner);
      ide.appendChild(bar);
      ide.appendChild(scroller);
      document.body.insertBefore(ide, document.body.firstChild);

      // Stronger soft dark radial scrim strictly behind floating lyrics
      const scrim = document.createElement('div');
      scrim.style.cssText = 'position:fixed;inset:0;z-index:1;pointer-events:none;background:radial-gradient(ellipse 46% 24% at 50% 50%, rgba(9,9,11,0.86) 0%, transparent 100%);';
      document.body.insertBefore(scrim, document.getElementById('root'));

      const root = document.getElementById('root');
      if (root) {
        root.style.position = 'relative';
        root.style.zIndex = '5';
        root.style.pointerEvents = 'none';
      }
      const cur = document.createElement('div');
      cur.id = 'v7-ide-cursor';
      cur.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;transform:translate(-4px,-4px);';
      cur.innerHTML = '<svg width="32" height="32" viewBox="0 0 28 28"><path d="M4 3L4 23L9.4 17.8L13.4 25.5L16.5 23.9L12.6 16.2L20.4 16.2Z" fill="#FAFAFC" stroke="#09090B" stroke-width="2" stroke-linejoin="round"/></svg>';
      document.body.appendChild(cur);
    }, analyseLines);

    await captureClip({
      page, cdp, bridge, startPosSec: 0.6, monochrome: true,
      outFile: path.join(OUT_FOOTAGE, '04_clickthrough_code.mp4'),
      frames: 360,
      stillAt: 185,
      stillFile: path.join(OUT_STILLS, '04_clickthrough_code.png'),
      onFrame: async (i) => {
        const u = i / 359;
        const scrollPx = Math.round(cubicEase(u) * 380);
        const hiRow = 10 + Math.floor(u * 12);
        const cx = 560 + Math.sin(u * Math.PI * 1.4) * 320;
        const cy = 460 + Math.cos(u * Math.PI) * 90;
        await page.evaluate(({ s, hi, x, y }) => {
          const inner = document.getElementById('v7-code-inner');
          if (inner) inner.style.transform = `translate3d(0, -${s}px, 0)`;
          document.querySelectorAll('.code-row').forEach((el) => {
            const isHi = Number(el.dataset.line) === hi;
            el.style.background = isHi ? 'rgba(250,250,252,0.14)' : 'transparent';
            el.style.boxShadow = isHi ? 'inset 3px 0 0 #FAFAFC' : 'none';
          });
          const cur = document.getElementById('v7-ide-cursor');
          if (cur) { cur.style.left = x + 'px'; cur.style.top = y + 'px'; }
        }, { s: scrollPx, hi: hiRow, x: cx, y: cy });
      },
    });
    await ctx.close();
  }

  // ── CLIP 05: Real StandBy Vinyl Deck (muted label color, mono chrome, 5s) ──
  if (want('05')) {
    console.log('\n=== Capturing 05_standby_vinyl.mp4 (5s, muted vinyl center label) ===');
    bridge.setMutedCover(true);
    bridge.setSettings(makeBaseSettings({
      standbyModeEnabled: true,
      standbyDesign: 'turntable',
      standbyShowClock: true,
      colorPreset: 'monochrome',
    }));
    bridge.setPlaying(true);
    bridge.setPosition(1.0);
    const { ctx, page, cdp, setDarkBg } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=standby`);
    await waitForApp(page);
    await setDarkBg();
    await page.waitForTimeout(400);
    await captureClip({
      page, cdp, bridge, startPosSec: 1.0, monochrome: false,
      outFile: path.join(OUT_FOOTAGE, '05_standby_vinyl.mp4'),
      frames: 300,
      stillAt: 150,
      stillFile: path.join(OUT_STILLS, '05_standby_vinyl.png'),
    });
    await ctx.close();
  }

  // ── CLIP 06: Real Verse Studio (VO-synced shade -> font -> Live Sync ±ms!) ──
  if (want('06')) {
    console.log('\n=== Capturing 06_studio_live.mp4 (7.5s, selective swatch + sync nudge) ===');
    const cues = JSON.parse(fs.readFileSync(SFX_CUES_PATH, 'utf-8'));
    const studioT0 = cues.s4_studio_cut.time_s;
    const fShade = Math.max(12, Math.round((cues.s4_shade_t.time_s - studioT0 - 0.55) * FPS));
    const fFont = Math.max(fShade + 82, Math.round((cues.s4_font_t.time_s - studioT0 - 0.20) * FPS));
    const fSync = Math.max(fFont + 62, Math.round((cues.s4_sync_t.time_s - studioT0 - 0.25) * FPS));
    console.log(`  [06 Studio triggers] fShade=${fShade}, fFont=${fFont}, fSync=${fSync}`);

    bridge.setMutedCover(true);
    bridge.setSettings(makeBaseSettings({
      style: 'big_words',
      background: 'aura',
      colorPreset: 'monochrome',
      standbyModeEnabled: false,
      matchAlbumCover: false,
      lyricColor: '#FFFFFF',
      highlightColor: '#F4F4F5',
      edgeOverrideColors: true,
      edgeColor1: '#E4E4E7',
      edgeColor2: '#71717A',
      lean: 5,
      scatter: 6,
    }));
    bridge.setPlaying(true);
    bridge.setPosition(0.6);
    const { ctx, page, cdp, setDarkBg } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=preview`);
    await waitForApp(page);
    await setDarkBg();
    const swatchColors = ['#538DF0', '#A78BFA', '#38BDF8'];
    await captureClip({
      page, cdp, bridge, startPosSec: 0.6, monochrome: false,
      outFile: path.join(OUT_FOOTAGE, '06_studio_live.mp4'),
      frames: 450,
      stillAt: fShade + 38,
      stillFile: path.join(OUT_STILLS, '06_studio_live.png'),
      onFrame: async (i) => {
        if (i === fShade) {
          await page.getByRole('button', { name: 'Aesthetics' }).click().catch(() => {});
        } else if (i === fShade + 22 || i === fShade + 46 || i === fShade + 68) {
          const idx = { [fShade + 22]: 0, [fShade + 46]: 1, [fShade + 68]: 2 }[i];
          const hex = swatchColors[idx];
          // Subtle color on the small swatch button + gentle edge-light tint only; big lyrics stay white
          bridge.setSettings({ edgeOverrideColors: true, edgeColor1: hex, edgeColor2: '#3F3F46' });
          await page.evaluate((c) => {
            const labels = Array.from(document.querySelectorAll('label'));
            const hl = labels.find((l) => l.textContent?.includes('Highlight'));
            const inp = hl?.querySelector('input[type="color"]');
            if (inp) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
              setter.call(inp, c);
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              inp.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }, hex);
        } else if (i === fFont) {
          await page.getByRole('button', { name: 'Font' }).click().catch(() => {});
        } else if (i === fFont + 24) {
          await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button'));
            btns.find((b) => /serif|playfair|editorial/i.test(b.textContent || ''))?.click();
          });
        } else if (i === fFont + 46) {
          await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button'));
            btns.find((b) => /mono|code|jetbrains/i.test(b.textContent || ''))?.click();
          });
        } else if (i === fSync) {
          await page.evaluate(() => {
            const btn = document.querySelector('button[title="Player Sync & Audio Diagnostics"], button[title*="Diagnostics" i]');
            if (btn) btn.click();
          });
        } else if (i >= fSync + 14 && i <= fSync + 89) {
          const u = (i - (fSync + 14)) / 75;
          // Smooth animated ±ms nudge: 0 -> +350 -> -150 -> +100
          const val = u < 0.35
            ? Math.round((u / 0.35) * 350)
            : u < 0.72
              ? Math.round(350 - ((u - 0.35) / 0.37) * 500)
              : Math.round(-150 + ((u - 0.72) / 0.28) * 250);
          await page.evaluate((v) => {
            const rng = document.querySelector('input[type="range"][min="-2000"]');
            if (rng) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
              setter.call(rng, String(v));
              rng.dispatchEvent(new Event('input', { bubbles: true }));
              rng.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }, val);
        }
      },
    });
    await ctx.close();
  }

  // ── CLIP 07: Real Pause -> Equalizer Drops Cleanly (muted cover, 4s) ──────
  if (want('07')) {
    console.log('\n=== Capturing 07_pause_idle.mp4 (4s, muted cover) ===');
    bridge.setMutedCover(true);
    bridge.setSettings(makeBaseSettings({ islandLook: 'glass', islandShape: 'floating', nowPlayingWidget: 'top_island' }));
    bridge.setPlaying(true);
    bridge.setPosition(1.4);
    const { ctx, page, cdp } = await makePage(1, '#09090B');
    await page.goto(`${bridge.url}/?view=island&mode=expanded`);
    await waitForApp(page);
    await installObsidianWall(page, { orbOpacity: 0.30, topBias: false });
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = `
        #root main {
          width: 1920px !important;
          height: 1080px !important;
          display: flex !important;
          justify-content: center !important;
          align-items: center !important;
          padding: 0 !important;
          background: transparent !important;
        }
        #root main > div {
          transform: scale(1.22);
          transform-origin: center center;
        }
        input[type="range"] { accent-color: #E4E4E7 !important; }
      `;
      document.head.appendChild(s);
    });
    await page.waitForTimeout(300);
    await captureClip({
      page, cdp, bridge, startPosSec: 1.4, advanceClock: false, monochrome: false,
      outFile: path.join(OUT_FOOTAGE, '07_pause_idle.mp4'),
      frames: 240,
      stillAt: 165,
      stillFile: path.join(OUT_STILLS, '07_pause_idle.png'),
      onFrame: async (i) => {
        if (i < 60) {
          bridge.setPosition(1.4 + i / FPS);
        } else if (i === 60) {
          bridge.setPlaying(false);
          await page.evaluate(() => {
            window.setPowerState?.({ playing: false, screenLocked: false, awakeInhibited: false });
            const pauseBtn = document.querySelector('button[aria-label*="Pause" i], button[title*="Pause" i]');
            if (pauseBtn) pauseBtn.click();
          });
        }
      },
    });
    await ctx.close();
  }

  await browser.close();
  bridge.server.close();
  console.log('\n=== ALL REQUESTED CAPTURES COMPLETE ===');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
