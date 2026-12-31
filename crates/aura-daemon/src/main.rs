//! aurastaged: high-performance native daemon for AuraStage (Verse).
//!
//! Hosts the system media listener (MPRIS on Linux, osascript on macOS, SMTC on Windows),
//! lyrics engine, weather monitor, listening diary, asset watcher, and local IPC
//! (Unix Domain Socket on Linux/macOS, loopback TCP on Windows).

use anyhow::Result;
use aura_beat::{BeatCapture, BeatFrame};
use aura_core::{
    ipc::{BrowserCaptionTrack, BrowserSyncPayload},
    settings::AuraStageSettings,
    state::{channel, NowPlayingState},
    track::{sanitize_artwork_url, Track},
};
use aura_diary::DiaryService;
use aura_lyrics::LyricsEngine;
use aura_mpris::MprisPoller;
use aura_sounds::SoundPlayer;
use aura_tray::TrayManager;
use aura_weather::{geoclue::get_location, met::fetch_weather, WeatherForecast};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
#[cfg(any(target_os = "linux", target_os = "macos"))]
use std::{fs::Permissions, os::unix::fs::PermissionsExt};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    signal,
    sync::{watch, Mutex, Notify, RwLock},
    time::{interval, Instant},
};
#[cfg(any(target_os = "linux", target_os = "macos"))]
use tokio::net::UnixListener;
#[cfg(target_os = "windows")]
use tokio::net::TcpListener;
use tracing::{debug, error, info, warn};
use tracing_subscriber::EnvFilter;

/// IPC request sent from client to daemon.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "action", content = "payload", rename_all = "snake_case")]
pub enum IpcRequest {
    GetState,
    GetLyrics,
    GetBeat,
    GetWeather,
    GetDiary,
    GetSettings,
    SaveSettings(AuraStageSettings),
    PlayerAction(String), // "play_pause", "next", "previous"
    SeekDelta(f64),
    SetPosition(f64),
    SetVolume(f64),
    GetDiagnostics,
    PlaySound { key_type: String }, // "down", "up"
    BrowserSync(BrowserSyncPayload),
    ClearBrowserState,
}

pub const BROWSER_STALE_SECS: f64 = 6.0;
const IPC_IO_TIMEOUT: Duration = Duration::from_secs(5);
const WEATHER_POLL_INTERVAL_SECS: u64 = 1800;
const WEATHER_INITIAL_RETRY_SECS: u64 = 60;

/// Latest browser playback and caption state received via `BrowserSync`.
#[derive(Debug, Clone)]
pub struct BrowserSessionState {
    pub track: Track,
    pub updated_at: f64,
    pub last_play_ts: f64,
    pub is_music: bool,
    pub video_id: Option<String>,
    pub browser_name: String,
    pub captions: Option<BrowserCaptionTrack>,
}

/// True if an MPRIS player source identifier belongs to a desktop browser.
#[must_use]
pub fn is_browser_mpris_source(source: &str) -> bool {
    let lower = source.to_lowercase();
    lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .any(|tok| {
            matches!(
                tok,
                "chromium"
                    | "chrome"
                    | "firefox"
                    | "brave"
                    | "edge"
                    | "opera"
                    | "vivaldi"
                    | "zen"
                    | "librewolf"
            )
        })
}

/// Choose between the OS MPRIS state and a browser session snapshot.
#[must_use]
pub fn resolve_effective_state(
    mpris: &NowPlayingState,
    mpris_last_play_ts: f64,
    browser: Option<&BrowserSessionState>,
    now: f64,
) -> (NowPlayingState, Option<BrowserSessionState>) {
    if let Some(b) = browser {
        let fresh = now.is_finite()
            && b.updated_at.is_finite()
            && (now - b.updated_at) <= BROWSER_STALE_SECS;
        if fresh {
            let mpris_playing = mpris.track.as_ref().is_some_and(|t| t.playing);
            let mpris_source = mpris
                .track
                .as_ref()
                .map(|t| t.source.as_str())
                .unwrap_or("");
            let browser_wins = mpris.track.is_none()
                || !mpris_playing
                || is_browser_mpris_source(mpris_source)
                || (b.track.playing && b.last_play_ts >= mpris_last_play_ts);
            if browser_wins {
                let state = NowPlayingState {
                    track: Some(b.track.clone()),
                    player_connected: true,
                };
                return (state, Some(b.clone()));
            }
        }
    }
    (mpris.clone(), None)
}

/// Merge an incoming `BrowserSyncPayload` with the previous browser session,
/// retaining cached captions across heartbeats for the same `video_id`.
#[must_use]
pub fn apply_browser_sync(
    prev: Option<&BrowserSessionState>,
    payload: BrowserSyncPayload,
    now: f64,
) -> BrowserSessionState {
    let host = payload.host.trim();
    let host_or_unknown = if host.is_empty() { "unknown" } else { host };

    let incoming_vid = payload.video_id.filter(|v| !v.is_empty());
    let same_video = match (prev, &incoming_vid) {
        (Some(p), Some(vid)) => p.video_id.as_deref() == Some(vid.as_str()),
        _ => false,
    };

    let incoming_captions = payload.captions.filter(|cap| {
        incoming_vid.is_none()
            || cap.video_id.is_empty()
            || incoming_vid.as_deref() == Some(cap.video_id.as_str())
    });

    let captions = if payload.clear_captions {
        None
    } else if incoming_captions.is_some() {
        incoming_captions
    } else if same_video {
        prev.and_then(|p| p.captions.clone())
    } else {
        None
    };

    let video_id = incoming_vid.or_else(|| {
        captions
            .as_ref()
            .map(|c| c.video_id.clone())
            .filter(|v| !v.is_empty())
    });

    let last_play_ts = if payload.playing {
        if same_video && prev.is_some_and(|p| p.track.playing) {
            prev.map(|p| p.last_play_ts).unwrap_or(now)
        } else {
            now
        }
    } else {
        prev.map(|p| p.last_play_ts).unwrap_or(0.0)
    };

    let track = Track {
        title: (!payload.title.trim().is_empty()).then_some(payload.title),
        artist: (!payload.artist.trim().is_empty()).then_some(payload.artist),
        album: (!payload.album.trim().is_empty()).then_some(payload.album),
        position: if payload.position.is_finite() {
            payload.position.max(0.0)
        } else {
            0.0
        },
        duration: if payload.duration.is_finite() {
            payload.duration.max(0.0)
        } else {
            0.0
        },
        playing: payload.playing,
        artwork_url: sanitize_artwork_url(&payload.artwork_url),
        volume: prev.map(|p| p.track.volume).unwrap_or(1.0),
        source: format!("browser:{host_or_unknown}"),
        captured_at: now,
    };

    BrowserSessionState {
        track,
        updated_at: now,
        last_play_ts,
        is_music: payload.is_music,
        video_id,
        browser_name: payload.browser_name,
        captions,
    }
}

fn sync_play_watch(play_tx: &watch::Sender<bool>, is_playing: bool) {
    let _ = play_tx.send_if_modified(|cur| {
        if *cur != is_playing {
            *cur = is_playing;
            true
        } else {
            false
        }
    });
}

fn sync_state_watch(state_tx: &watch::Sender<NowPlayingState>, next: NowPlayingState) {
    let _ = state_tx.send_if_modified(|cur| {
        if *cur != next {
            *cur = next;
            true
        } else {
            false
        }
    });
}

fn browser_expiry_delay(browser: Option<&BrowserSessionState>, now: f64) -> Option<Duration> {
    let b = browser?;
    if !now.is_finite() || !b.updated_at.is_finite() {
        return None;
    }
    let remaining = (b.updated_at + BROWSER_STALE_SECS) - now;
    if remaining >= 0.0 {
        Some(Duration::from_secs_f64(remaining + 0.05))
    } else {
        None
    }
}

fn diary_track_key(track: &Track) -> Option<String> {
    if !track.playing {
        return None;
    }
    let title = track.title.as_deref()?.trim();
    let artist = track.artist.as_deref()?.trim();
    if title.is_empty() || artist.is_empty() {
        return None;
    }
    Some(format!("{artist}::{title}"))
}

/// IPC response sent from daemon to client.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", content = "data", rename_all = "snake_case")]
pub enum IpcResponse {
    Ok(serde_json::Value),
    Error(String),
}

/// Inotify file watcher state tracking SHA-256 hashes of monitored assets.
pub struct AssetWatcher {
    hashes: Arc<RwLock<HashMap<PathBuf, String>>>,
    watch_dir: PathBuf,
}

impl AssetWatcher {
    pub fn new(watch_dir: PathBuf) -> Self {
        Self {
            hashes: Arc::new(RwLock::new(HashMap::new())),
            watch_dir,
        }
    }

    /// Compute SHA-256 hash of a file. Returns hex string.
    pub fn hash_file(path: &Path) -> Result<String> {
        let bytes = std::fs::read(path)?;
        let mut hasher = Sha256::new();
        hasher.update(&bytes);
        Ok(format!("{:x}", hasher.finalize()))
    }

    /// Scan directory and return true if any file was added, removed, or changed.
    pub async fn scan_and_update(&self) -> Result<bool> {
        if !self.watch_dir.exists() {
            return Ok(false);
        }
        let mut new_hashes = HashMap::new();
        for entry in walkdir::WalkDir::new(&self.watch_dir)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file())
        {
            let p = entry.path().to_path_buf();
            // Skip hidden or temp files
            if entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            if let Ok(h) = Self::hash_file(&p) {
                new_hashes.insert(p, h);
            }
        }

        let mut current = self.hashes.write().await;
        let changed = *current != new_hashes;
        if changed {
            *current = new_hashes;
        }
        Ok(changed)
    }
}

/// Shared daemon application state.
pub struct DaemonContext {
    pub state_rx: watch::Receiver<NowPlayingState>,
    pub state_tx: watch::Sender<NowPlayingState>,
    pub mpris_rx: watch::Receiver<NowPlayingState>,
    pub mpris_last_play_ts: Arc<RwLock<f64>>,
    pub browser_state: Arc<RwLock<Option<BrowserSessionState>>>,
    pub browser_notify: Arc<Notify>,
    pub play_tx: watch::Sender<bool>,
    pub beat_rx: watch::Receiver<BeatFrame>,
    pub settings: Arc<RwLock<AuraStageSettings>>,
    pub lyrics: Arc<LyricsEngine>,
    pub weather: Arc<RwLock<Option<WeatherForecast>>>,
    pub diary: Arc<DiaryService>,
    pub sounds: Arc<Mutex<Option<SoundPlayer>>>,
    pub tray: Arc<TrayManager>,
    #[cfg(target_os = "linux")]
    pub mpris_conn: Arc<zbus::Connection>,
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env().add_directive("aurastaged=info".parse().unwrap()),
        )
        .init();

    info!("Starting aurastaged daemon (Verse native)");

    let settings = Arc::new(RwLock::new(AuraStageSettings::load()));
    let (mpris_poller, mpris_rx) = MprisPoller::connect().await?;
    tokio::spawn(mpris_poller.run());
    #[cfg(target_os = "linux")]
    let mpris_conn = Arc::new(zbus::Connection::session().await?);

    let (state_tx, state_rx) = channel();
    let state_tx_clone = state_tx.clone();
    let (play_tx, play_rx) = watch::channel(false);
    let play_tx_listener = play_tx.clone();
    let browser_state: Arc<RwLock<Option<BrowserSessionState>>> = Arc::new(RwLock::new(None));
    let browser_listener = browser_state.clone();
    let browser_notify = Arc::new(Notify::new());
    let browser_notify_listener = browser_notify.clone();
    let mpris_last_play_ts: Arc<RwLock<f64>> = Arc::new(RwLock::new(0.0));
    let mpris_play_ts_listener = mpris_last_play_ts.clone();

    // Forward effective MPRIS/browser state to main channel and gate beat capture on playback.
    // Also arms a one-shot expiry timer ONLY while a fresh browser session exists so stale
    // BrowserSync sessions automatically revert play_tx (beat capture) and state_tx (tray/controls).
    let mut rx_listener = mpris_rx.clone();
    tokio::spawn(async move {
        let mut was_mpris_playing = false;
        let mut last_mpris_track_key = String::new();
        loop {
            let expiry_deadline = {
                let b = browser_listener.read().await;
                browser_expiry_delay(b.as_ref(), unix_now_secs())
                    .map(|d| Instant::now() + d)
            };

            let mpris_changed = tokio::select! {
                res = rx_listener.changed() => {
                    if res.is_err() {
                        break;
                    }
                    true
                }
                _ = browser_notify_listener.notified() => false,
                _ = async {
                    match expiry_deadline {
                        Some(deadline) => tokio::time::sleep_until(deadline).await,
                        None => std::future::pending::<()>().await,
                    }
                } => false,
            };

            let now = unix_now_secs();
            let s = rx_listener.borrow().clone();
            let mpris_ts = if mpris_changed {
                let is_mpris_playing = s.track.as_ref().is_some_and(|t| t.playing);
                let track_key = s
                    .track
                    .as_ref()
                    .map(|t| {
                        format!(
                            "{}::{}::{}",
                            t.source,
                            t.title.as_deref().unwrap_or(""),
                            t.artist.as_deref().unwrap_or("")
                        )
                    })
                    .unwrap_or_default();

                let ts_val = {
                    let mut ts = mpris_play_ts_listener.write().await;
                    if is_mpris_playing && (!was_mpris_playing || track_key != last_mpris_track_key) {
                        *ts = now;
                    }
                    *ts
                };
                was_mpris_playing = is_mpris_playing;
                last_mpris_track_key = track_key;
                ts_val
            } else {
                *mpris_play_ts_listener.read().await
            };

            let browser_snapshot = browser_listener.read().await.clone();
            let (effective, _) =
                resolve_effective_state(&s, mpris_ts, browser_snapshot.as_ref(), now);
            let effective_playing = effective.track.as_ref().is_some_and(|t| t.playing);
            sync_play_watch(&play_tx_listener, effective_playing);
            sync_state_watch(&state_tx_clone, effective);
        }
    });

    let (beat_capture, beat_rx) = BeatCapture::new();
    beat_capture.start_with_watch(play_rx).await?;

    let lyrics = Arc::new(LyricsEngine::new());
    let weather = Arc::new(RwLock::new(None));
    let diary = Arc::new(DiaryService::new().await?);
    let tray = Arc::new(TrayManager::new());
    tokio::spawn(tray.clone().run_sync_loop(state_rx.clone()));

    // Record each newly played track once in the listening diary when enabled.
    let mut diary_state_rx = state_rx.clone();
    let diary_recorder = diary.clone();
    let settings_diary = settings.clone();
    tokio::spawn(async move {
        let mut last_recorded_key: Option<String> = None;
        loop {
            if diary_state_rx.changed().await.is_err() {
                break;
            }
            let track_opt = diary_state_rx.borrow().track.clone();
            let Some(track) = track_opt else {
                continue;
            };
            let Some(key) = diary_track_key(&track) else {
                continue;
            };
            if last_recorded_key.as_deref() == Some(key.as_str()) {
                continue;
            }
            if !settings_diary.read().await.diary_enabled {
                continue;
            }
            last_recorded_key = Some(key);
            if let Err(e) = diary_recorder.record_play(&track).await {
                warn!("Failed to record play in diary: {e}");
            }
        }
    });

    let initial_sound_pack = settings.read().await.michael_sounds.clone();
    let sounds_player = SoundPlayer::new(&initial_sound_pack).ok();
    let sounds = Arc::new(Mutex::new(sounds_player));

    let ctx = Arc::new(DaemonContext {
        state_rx: state_rx.clone(),
        state_tx: state_tx.clone(),
        mpris_rx: mpris_rx.clone(),
        mpris_last_play_ts: mpris_last_play_ts.clone(),
        browser_state: browser_state.clone(),
        browser_notify: browser_notify.clone(),
        play_tx: play_tx.clone(),
        beat_rx: beat_rx.clone(),
        settings: settings.clone(),
        lyrics: lyrics.clone(),
        weather: weather.clone(),
        diary: diary.clone(),
        sounds: sounds.clone(),
        tray: tray.clone(),
        #[cfg(target_os = "linux")]
        mpris_conn: mpris_conn.clone(),
    });

    // Start background weather polling (every 30 mins when healthy, with exponential
    // retry backoff when offline/startup geolocation fails).
    let weather_clone = weather.clone();
    tokio::spawn(async move {
        let client = reqwest::Client::builder()
            .user_agent("aurastage/0.1 contact:aurastage@proton.me")
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(10))
            .build()
            .unwrap_or_default();
        let mut retry_secs = WEATHER_INITIAL_RETRY_SECS;

        async fn ip_geo(client: &reqwest::Client) -> Option<(f64, f64, Option<String>)> {
            fn valid_coords(la: f64, lo: f64) -> bool {
                la.is_finite()
                    && lo.is_finite()
                    && (-90.0..=90.0).contains(&la)
                    && (-180.0..=180.0).contains(&lo)
            }
            // Primary: ipwho.is (supports HTTPS without API key)
            if let Ok(r) = client
                .get("https://ipwho.is/")
                .timeout(Duration::from_secs(5))
                .send()
                .await
            {
                if r.status().is_success() {
                    if let Ok(j) = r.json::<serde_json::Value>().await {
                        if j["success"].as_bool().unwrap_or(true) {
                            if let (Some(la), Some(lo)) =
                                (j["latitude"].as_f64(), j["longitude"].as_f64())
                            {
                                if valid_coords(la, lo) {
                                    let city = j["city"]
                                        .as_str()
                                        .filter(|s| !s.is_empty())
                                        .map(|s| s.to_string());
                                    return Some((la, lo, city));
                                }
                            }
                        }
                    }
                }
            }
            // Secondary: ipapi.co (returns latitude/longitude/city over HTTPS)
            if let Ok(r) = client
                .get("https://ipapi.co/json/")
                .timeout(Duration::from_secs(5))
                .send()
                .await
            {
                if r.status().is_success() {
                    if let Ok(j) = r.json::<serde_json::Value>().await {
                        if let (Some(la), Some(lo)) =
                            (j["latitude"].as_f64(), j["longitude"].as_f64())
                        {
                            if valid_coords(la, lo) {
                                let city = j["city"]
                                    .as_str()
                                    .filter(|s| !s.is_empty())
                                    .map(|s| s.to_string());
                                return Some((la, lo, city));
                            }
                        }
                    }
                }
            }
            None
        }

        loop {
            let mut succeeded = false;
            let coords = match get_location().await {
                Ok(Some(loc)) => Some((loc.latitude, loc.longitude, None)),
                _ => ip_geo(&client).await,
            };

            if let Some((lat, lon, detected_city)) = coords {
                match fetch_weather(&client, lat, lon).await {
                    Ok(mut forecast) => {
                        if forecast.city.is_none() {
                            forecast.city = detected_city;
                        }
                        let temp = forecast.current_temp_c;
                        let mut w = weather_clone.write().await;
                        *w = Some(forecast);
                        info!("Weather forecast updated: {:.1}°C", temp);
                        succeeded = true;
                    }
                    Err(e) => {
                        warn!("Weather fetch failed: {e}");
                    }
                }
            } else {
                warn!("IP geolocation failed — skipping weather cycle");
            }

            let sleep_secs = if succeeded {
                retry_secs = WEATHER_INITIAL_RETRY_SECS;
                WEATHER_POLL_INTERVAL_SECS
            } else {
                let d = retry_secs;
                retry_secs = (retry_secs * 2).min(WEATHER_POLL_INTERVAL_SECS);
                d
            };
            tokio::time::sleep(Duration::from_secs(sleep_secs)).await;
        }
    });

    // Start lightweight settings file watcher (checks settings.json metadata first
    // instead of walking & hashing the entire ~/Library/Application Support/aurastage tree).
    #[cfg(target_os = "windows")]
    let config_dir = AuraStageSettings::path()
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            dirs::config_dir()
                .or_else(|| std::env::var("APPDATA").ok().map(PathBuf::from))
                .unwrap_or_else(std::env::temp_dir)
                .join("aurastage")
        });
    let ctx_watcher = ctx.clone();
    let settings_file_path = AuraStageSettings::path();
    tokio::spawn(async move {
        let mut timer = interval(Duration::from_secs(5));
        let mut last_meta = std::fs::metadata(&settings_file_path)
            .ok()
            .map(|m| (m.len(), m.modified().ok()));
        let mut last_settings_hash = AssetWatcher::hash_file(&settings_file_path).ok();
        loop {
            timer.tick().await;
            let cur_meta = std::fs::metadata(&settings_file_path)
                .ok()
                .map(|m| (m.len(), m.modified().ok()));
            if cur_meta == last_meta {
                continue;
            }
            last_meta = cur_meta;
            let path_for_hash = settings_file_path.clone();
            let cur_hash = tokio::task::spawn_blocking(move || AssetWatcher::hash_file(&path_for_hash).ok())
                .await
                .ok()
                .flatten();
            if cur_hash != last_settings_hash {
                last_settings_hash = cur_hash;
                let reloaded = tokio::task::spawn_blocking(AuraStageSettings::load)
                    .await
                    .unwrap_or_default();
                let prev_sounds = {
                    let mut s = ctx_watcher.settings.write().await;
                    let prev = s.michael_sounds.clone();
                    *s = reloaded.clone();
                    prev
                };
                if prev_sounds != reloaded.michael_sounds {
                    let pack = reloaded.michael_sounds.clone();
                    let next_player = tokio::task::spawn_blocking(move || SoundPlayer::new(&pack).ok())
                        .await
                        .ok()
                        .flatten();
                    let mut snd = ctx_watcher.sounds.lock().await;
                    *snd = next_player;
                }
                info!("Reloaded settings from disk via watcher");
            }
        }
    });

    // Setup IPC server (Unix Domain Socket on Linux/macOS, loopback TCP on Windows)
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    let socket_path = get_socket_path();
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        if socket_path.exists() {
            let _ = std::fs::remove_file(&socket_path);
        }
        if let Some(parent) = socket_path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let listener = UnixListener::bind(&socket_path)?;
        // Enforce 0600 (owner-only) permissions for security
        std::fs::set_permissions(&socket_path, Permissions::from_mode(0o600))?;
        info!(socket = %socket_path.display(), "IPC Unix domain socket listening with 0600 permissions");

        let ctx_ipc = ctx.clone();
        tokio::spawn(async move {
            loop {
                match listener.accept().await {
                    Ok((stream, _)) => {
                        let client_ctx = ctx_ipc.clone();
                        tokio::spawn(async move {
                            if let Err(e) = handle_ipc_client(stream, client_ctx).await {
                                debug!("IPC client handler ended: {e}");
                            }
                        });
                    }
                    Err(e) => {
                        error!("IPC accept error: {e}");
                        break;
                    }
                }
            }
        });
    }

    #[cfg(target_os = "windows")]
    let ipc_port_file = config_dir.join("ipc.port");
    #[cfg(target_os = "windows")]
    {
        let base_port: u16 = std::env::var("AURASTAGE_IPC_PORT")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(8766);

        let mut bound_listener: Option<(TcpListener, u16)> = None;
        let mut last_err: Option<std::io::Error> = None;
        for candidate in base_port..=base_port.saturating_add(2) {
            let addr = format!("127.0.0.1:{candidate}");
            match TcpListener::bind(&addr).await {
                Ok(l) => {
                    bound_listener = Some((l, candidate));
                    break;
                }
                Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
                    warn!(port = candidate, "IPC TCP port in use, trying fallback port");
                    last_err = Some(e);
                }
                Err(e) => return Err(e.into()),
            }
        }
        let (listener, bound_port) = match bound_listener {
            Some(pair) => pair,
            None => {
                return Err(last_err
                    .map(anyhow::Error::from)
                    .unwrap_or_else(|| anyhow::anyhow!("Failed to bind IPC TCP port")));
            }
        };
        let _ = std::fs::create_dir_all(&config_dir);
        let _ = std::fs::write(&ipc_port_file, bound_port.to_string());
        info!(port = bound_port, "IPC loopback TCP socket listening");

        let ctx_ipc = ctx.clone();
        tokio::spawn(async move {
            loop {
                match listener.accept().await {
                    Ok((stream, _)) => {
                        let client_ctx = ctx_ipc.clone();
                        tokio::spawn(async move {
                            if let Err(e) = handle_ipc_client(stream, client_ctx).await {
                                debug!("IPC client handler ended: {e}");
                            }
                        });
                    }
                    Err(e) => {
                        error!("IPC TCP accept error: {e}");
                        break;
                    }
                }
            }
        });
    }

    // Wait for SIGINT or SIGTERM (or parent stdin EOF when managed by Windows GUI)
    info!("aurastaged daemon initialized and running");
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut sigterm = signal(SignalKind::terminate())?;
        tokio::select! {
            _ = signal::ctrl_c() => {},
            _ = sigterm.recv() => {},
        }
    }
    #[cfg(target_os = "windows")]
    {
        let watch_parent_stdin = std::env::var("AURASTAGE_SHUTDOWN_STDIN").ok().as_deref() == Some("1");
        if watch_parent_stdin {
            tokio::select! {
                _ = signal::ctrl_c() => {},
                _ = async {
                    let mut stdin = tokio::io::stdin();
                    let mut tmp = [0u8; 16];
                    loop {
                        match stdin.read(&mut tmp).await {
                            Ok(0) | Err(_) => break,
                            Ok(_) => continue,
                        }
                    }
                } => {
                    info!("Parent GUI closed stdin pipe; shutting down daemon");
                },
            }
        } else {
            signal::ctrl_c().await?;
        }
    }
    info!("Shutting down aurastaged daemon cleanly");
    drop(ctx);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    let _ = std::fs::remove_file(&socket_path);
    #[cfg(target_os = "windows")]
    let _ = std::fs::remove_file(&ipc_port_file);
    Ok(())
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn get_socket_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("AURASTAGE_SOCKET") {
        if !explicit.trim().is_empty() {
            return PathBuf::from(explicit);
        }
    }
    if let Ok(runtime_dir) = std::env::var("XDG_RUNTIME_DIR") {
        if !runtime_dir.trim().is_empty() {
            return PathBuf::from(runtime_dir).join("aurastage.sock");
        }
    }
    let user = std::env::var("USER").unwrap_or_else(|_| "default".to_string());
    PathBuf::from(format!("/tmp/aurastage-{user}.sock"))
}

fn unix_now_secs() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

fn live_state_at(mut state: NowPlayingState, now: f64) -> NowPlayingState {
    if let Some(ref mut track) = state.track {
        if track.playing {
            track.position = track.live_position(now);
            track.captured_at = now;
        }
    }
    state
}

async fn effective_now(
    ctx: &DaemonContext,
    now: f64,
) -> (NowPlayingState, Option<BrowserSessionState>, Option<BrowserSessionState>) {
    let mpris = ctx.mpris_rx.borrow().clone();
    let mpris_ts = *ctx.mpris_last_play_ts.read().await;
    let browser_snapshot = ctx.browser_state.read().await.clone();
    let (effective, active_browser) =
        resolve_effective_state(&mpris, mpris_ts, browser_snapshot.as_ref(), now);
    (effective, active_browser, browser_snapshot)
}

async fn handle_ipc_client<S>(mut stream: S, ctx: Arc<DaemonContext>) -> Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let mut buf = Vec::with_capacity(4096);
    tokio::time::timeout(
        IPC_IO_TIMEOUT,
        (&mut stream).take(1_048_576).read_to_end(&mut buf),
    )
    .await
    .map_err(|_| anyhow::anyhow!("IPC read timed out"))??;
    if buf.is_empty() {
        return Ok(());
    }

    let req_str = std::str::from_utf8(&buf)?;
    let req: IpcRequest = match serde_json::from_str(req_str) {
        Ok(r) => r,
        Err(e) => {
            let resp = IpcResponse::Error(format!("Malformed JSON request: {e}"));
            let bytes = serde_json::to_vec(&resp)?;
            stream.write_all(&bytes).await?;
            return Ok(());
        }
    };

    let response = match req {
        IpcRequest::GetState => {
            let now = unix_now_secs();
            let (effective, _, _) = effective_now(&ctx, now).await;
            let state = live_state_at(effective, now);
            IpcResponse::Ok(serde_json::to_value(&state)?)
        }
        IpcRequest::GetLyrics => {
            let now = unix_now_secs();
            let (effective, active_browser, _) = effective_now(&ctx, now).await;
            let state = live_state_at(effective, now);
            if let Some(track) = &state.track {
                let sync_mode_pref = ctx.settings.read().await.youtube_sync_mode.clone();
                let (session_captions, is_music) = match &active_browser {
                    Some(b) => (b.captions.as_ref(), b.is_music),
                    None => (None, true),
                };
                ctx.lyrics
                    .load_for_with_browser(track, session_captions, is_music, &sync_mode_pref)
                    .await;
                let current_line = ctx.lyrics.current_line(track.position).await;
                let raw_lrc = ctx.lyrics.raw_lrc().await;
                let lyricsfile = ctx.lyrics.lyricsfile().await;
                let wordsync_lines = ctx.lyrics.wordsync_lines().await;
                let lyrics_sync_mode = ctx.lyrics.sync_mode().await;
                let lyrics_source = ctx.lyrics.lyrics_source().await;
                let caption_label = ctx.lyrics.caption_label().await;
                IpcResponse::Ok(serde_json::json!({
                    "current_line": current_line,
                    "position": track.position,
                    "raw_lrc": raw_lrc,
                    "lyricsfile": lyricsfile,
                    "wordsync_lines": wordsync_lines,
                    "lyrics_sync_mode": lyrics_sync_mode,
                    "lyrics_source": lyrics_source,
                    "caption_label": caption_label,
                }))
            } else {
                IpcResponse::Ok(serde_json::json!({
                    "current_line": null,
                    "position": 0.0,
                    "raw_lrc": null,
                    "lyricsfile": null,
                    "wordsync_lines": [],
                    "lyrics_sync_mode": "none",
                    "lyrics_source": "none",
                    "caption_label": null,
                }))
            }
        }
        IpcRequest::GetDiagnostics => {
            let now = unix_now_secs();
            let (state, _, browser_snapshot) = effective_now(&ctx, now).await;
            let beat = ctx.beat_rx.borrow().clone();
            // Non-blocking read of cached lyrics status (never stalls UDS IPC behind HTTP retries)
            let (lyrics_sync_mode, lyrics_source, caption_label) = if state.track.is_some() {
                (
                    ctx.lyrics.sync_mode().await,
                    ctx.lyrics.lyrics_source().await,
                    ctx.lyrics.caption_label().await,
                )
            } else {
                ("none", "none", None)
            };
            let browser_connected = browser_snapshot.as_ref().is_some_and(|b| {
                now.is_finite()
                    && b.updated_at.is_finite()
                    && (now - b.updated_at) <= BROWSER_STALE_SECS
            });
            let browser_name = if browser_connected {
                browser_snapshot
                    .as_ref()
                    .map(|b| b.browser_name.clone())
                    .unwrap_or_default()
            } else {
                String::new()
            };
            let track = state.track.as_ref();
            IpcResponse::Ok(serde_json::json!({
                "player_connected": state.player_connected,
                "mpris_player_name": track.map(|t| t.source.clone()).unwrap_or_default(),
                "track_title": track.and_then(|t| t.title.clone()).unwrap_or_default(),
                "track_artist": track.and_then(|t| t.artist.clone()).unwrap_or_default(),
                "lyrics_sync_mode": lyrics_sync_mode,
                "lyrics_source": lyrics_source,
                "caption_label": caption_label,
                "browser_connected": browser_connected,
                "browser_name": browser_name,
                "audio_capture_active": beat.active_capture,
            }))
        }
        IpcRequest::BrowserSync(payload) => {
            let now = unix_now_secs();
            let updated = {
                let mut guard = ctx.browser_state.write().await;
                let next = apply_browser_sync(guard.as_ref(), payload, now);
                *guard = Some(next.clone());
                next
            };
            let mpris = ctx.mpris_rx.borrow().clone();
            let mpris_ts = *ctx.mpris_last_play_ts.read().await;
            let (effective, _) = resolve_effective_state(&mpris, mpris_ts, Some(&updated), now);
            sync_play_watch(&ctx.play_tx, effective.track.as_ref().is_some_and(|t| t.playing));
            sync_state_watch(&ctx.state_tx, effective);
            ctx.browser_notify.notify_one();
            IpcResponse::Ok(serde_json::json!({
                "status": "synced",
                "has_captions": updated.captions.as_ref().is_some_and(|c| !c.cues.is_empty()),
            }))
        }
        IpcRequest::ClearBrowserState => {
            let now = unix_now_secs();
            {
                let mut guard = ctx.browser_state.write().await;
                *guard = None;
            }
            let mpris = ctx.mpris_rx.borrow().clone();
            let mpris_ts = *ctx.mpris_last_play_ts.read().await;
            let (effective, _) = resolve_effective_state(&mpris, mpris_ts, None, now);
            sync_play_watch(&ctx.play_tx, effective.track.as_ref().is_some_and(|t| t.playing));
            sync_state_watch(&ctx.state_tx, effective);
            ctx.browser_notify.notify_one();
            IpcResponse::Ok(serde_json::json!({"status": "cleared"}))
        }
        IpcRequest::GetBeat => {
            let beat = ctx.beat_rx.borrow().clone();
            IpcResponse::Ok(serde_json::to_value(&beat)?)
        }
        IpcRequest::GetWeather => {
            let w = ctx.weather.read().await;
            IpcResponse::Ok(serde_json::to_value(&*w)?)
        }
        IpcRequest::GetDiary => {
            let (minutes, total_plays, total_albums) = ctx.diary.stats().await;
            IpcResponse::Ok(serde_json::json!({
                "week_minutes": minutes,
                "total_plays": total_plays,
                "total_albums": total_albums,
            }))
        }
        IpcRequest::GetSettings => {
            let s = ctx.settings.read().await;
            IpcResponse::Ok(serde_json::to_value(&*s)?)
        }
        IpcRequest::SaveSettings(new_settings) => {
            {
                let mut s = ctx.settings.write().await;
                new_settings.save()?;
                *s = new_settings.clone();
            }
            let mut snd = ctx.sounds.lock().await;
            *snd = SoundPlayer::new(&new_settings.michael_sounds).ok();
            IpcResponse::Ok(serde_json::json!({"status": "saved"}))
        }
        IpcRequest::PlayerAction(action) => {
            debug!(action = %action, "Dispatching player action");
            let (effective, _, _) = effective_now(&ctx, unix_now_secs()).await;
            let preferred = effective.track.as_ref().map(|t| t.source.clone());
            #[cfg(target_os = "linux")]
            let _ = aura_mpris::send_player_action_to(&ctx.mpris_conn, &action, preferred.as_deref()).await;
            #[cfg(target_os = "macos")]
            let _ = aura_mpris::send_player_action_to(&action, preferred.as_deref()).await;
            #[cfg(target_os = "windows")]
            let _ = aura_mpris::send_player_action_to(&action, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"action": action, "status": "dispatched"}))
        }
        IpcRequest::SeekDelta(delta_seconds) => {
            let (effective, _, _) = effective_now(&ctx, unix_now_secs()).await;
            let preferred = effective.track.as_ref().map(|t| t.source.clone());
            #[cfg(target_os = "linux")]
            let _ = aura_mpris::seek_relative_to(&ctx.mpris_conn, delta_seconds, preferred.as_deref()).await;
            #[cfg(target_os = "macos")]
            let _ = aura_mpris::seek_relative_to(delta_seconds, preferred.as_deref()).await;
            #[cfg(target_os = "windows")]
            let _ = aura_mpris::seek_relative_to(delta_seconds, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"seek_delta": delta_seconds, "status": "dispatched"}))
        }
        IpcRequest::SetPosition(position_seconds) => {
            let (effective, _, _) = effective_now(&ctx, unix_now_secs()).await;
            let preferred = effective.track.as_ref().map(|t| t.source.clone());
            #[cfg(target_os = "linux")]
            let _ = aura_mpris::set_position_to(&ctx.mpris_conn, position_seconds, preferred.as_deref()).await;
            #[cfg(target_os = "macos")]
            let _ = aura_mpris::set_position_to(position_seconds, preferred.as_deref()).await;
            #[cfg(target_os = "windows")]
            let _ = aura_mpris::set_position_to(position_seconds, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"set_position": position_seconds, "status": "dispatched"}))
        }
        IpcRequest::SetVolume(volume) => {
            let (effective, _, _) = effective_now(&ctx, unix_now_secs()).await;
            let preferred = effective.track.as_ref().map(|t| t.source.clone());
            #[cfg(target_os = "linux")]
            let _ = aura_mpris::set_volume_to(&ctx.mpris_conn, volume, preferred.as_deref()).await;
            #[cfg(target_os = "macos")]
            let _ = aura_mpris::set_volume_to(volume, preferred.as_deref()).await;
            #[cfg(target_os = "windows")]
            let _ = aura_mpris::set_volume_to(volume, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"volume": aura_mpris::clamp_volume(volume), "status": "dispatched"}))
        }
        IpcRequest::PlaySound { key_type } => {
            let sounds = ctx.sounds.lock().await;
            if let Some(player) = &*sounds {
                if key_type == "down" {
                    player.play_down();
                } else {
                    player.play_up();
                }
            }
            IpcResponse::Ok(serde_json::json!({"sound_played": key_type}))
        }
    };

    let resp_bytes = serde_json::to_vec(&response)?;
    tokio::time::timeout(IPC_IO_TIMEOUT, stream.write_all(&resp_bytes))
        .await
        .map_err(|_| anyhow::anyhow!("IPC write timed out"))??;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use aura_core::track::Track;

    #[test]
    fn test_live_state_at_advances_playing_snapshot_without_double_counting() {
        let state = NowPlayingState {
            track: Some(Track {
                title: Some("Song".into()),
                position: 5.0,
                duration: 200.0,
                playing: true,
                captured_at: 1000.0,
                ..Default::default()
            }),
            player_connected: true,
        };
        let first = live_state_at(state, 1020.0);
        let t1 = first.track.as_ref().unwrap();
        assert_eq!(t1.position, 25.0);
        assert_eq!(t1.captured_at, 1020.0);

        // Calling again with same timestamp is idempotent
        let second = live_state_at(first.clone(), 1020.0);
        assert_eq!(second.track.as_ref().unwrap().position, 25.0);

        // Paused track does not advance
        let paused = NowPlayingState {
            track: Some(Track {
                title: Some("Song".into()),
                position: 25.0,
                duration: 200.0,
                playing: false,
                captured_at: 1020.0,
                ..Default::default()
            }),
            player_connected: true,
        };
        assert_eq!(live_state_at(paused, 1060.0).track.unwrap().position, 25.0);
    }

    fn mk_mpris(source: &str, title: &str, playing: bool) -> NowPlayingState {
        NowPlayingState {
            track: Some(Track {
                title: Some(title.into()),
                playing,
                source: source.into(),
                ..Default::default()
            }),
            player_connected: true,
        }
    }

    fn mk_browser_payload(video_id: Option<&str>, playing: bool, captions: Option<BrowserCaptionTrack>, clear_captions: bool) -> BrowserSyncPayload {
        BrowserSyncPayload {
            playing,
            position: 12.0,
            duration: 210.0,
            title: "Video Title".into(),
            artist: "Channel".into(),
            album: String::new(),
            artwork_url: String::new(),
            host: "www.youtube.com".into(),
            url: "https://www.youtube.com/watch?v=abc".into(),
            video_id: video_id.map(str::to_string),
            is_music: true,
            browser_name: "Chrome".into(),
            captions,
            clear_captions,
        }
    }

    #[test]
    fn test_is_browser_mpris_source() {
        for s in [
            "chromium",
            "org.mpris.MediaPlayer2.chromium.instance42",
            "google-chrome",
            "firefox",
            "brave",
            "microsoft-edge",
            "opera",
            "vivaldi",
            "zen-browser",
            "librewolf",
        ] {
            assert!(is_browser_mpris_source(s), "expected browser match for {s}");
        }
        assert!(!is_browser_mpris_source("spotify"));
        assert!(!is_browser_mpris_source("vlc"));
        assert!(!is_browser_mpris_source("knowledge-player"));
    }

    #[test]
    fn test_resolve_effective_state_arbitration_and_expiry() {
        let browser = apply_browser_sync(None, mk_browser_payload(Some("vid1"), true, None, false), 100.0);
        assert_eq!(browser.track.source, "browser:www.youtube.com");

        // Fresh browser overrides playing Chromium MPRIS.
        let chromium = mk_mpris("chromium.instance99", "Raw Tab", true);
        let (eff, active) = resolve_effective_state(&chromium, 150.0, Some(&browser), 102.0);
        assert_eq!(eff.track.unwrap().source, "browser:www.youtube.com");
        assert!(active.is_some());

        // Playing Spotify overrides paused browser.
        let paused_browser = apply_browser_sync(Some(&browser), mk_browser_payload(Some("vid1"), false, None, false), 102.0);
        let spotify = mk_mpris("spotify", "Spotify Song", true);
        let (eff2, active2) = resolve_effective_state(&spotify, 100.0, Some(&paused_browser), 103.0);
        assert_eq!(eff2.track.unwrap().source, "spotify");
        assert!(active2.is_none());

        // Playing Spotify started AFTER browser overrides browser; newer browser play overrides Spotify.
        let (eff3, _) = resolve_effective_state(&spotify, 105.0, Some(&browser), 104.0);
        assert_eq!(eff3.track.unwrap().source, "spotify");
        let (eff4, _) = resolve_effective_state(&spotify, 90.0, Some(&browser), 104.0);
        assert_eq!(eff4.track.unwrap().source, "browser:www.youtube.com");

        // Stale browser (> 6.0s) expires back to MPRIS.
        let (eff5, active5) = resolve_effective_state(&chromium, 90.0, Some(&browser), 106.1);
        assert_eq!(eff5.track.unwrap().source, "chromium.instance99");
        assert!(active5.is_none());
    }

    #[test]
    fn test_browser_sync_retains_captions_for_same_video_id() {
        let caps = BrowserCaptionTrack {
            video_id: "vid1".into(),
            language: "en".into(),
            label: "English".into(),
            is_auto_generated: false,
            source: "youtube_captions".into(),
            cues: vec![aura_core::ipc::CaptionCue {
                start_ms: 1000,
                end_ms: 2000,
                text: "Hello".into(),
                words: vec![],
            }],
        };

        let s1 = apply_browser_sync(None, mk_browser_payload(Some("vid1"), true, Some(caps), false), 100.0);
        assert!(s1.captions.is_some());

        // Subsequent heartbeat with captions: None retains cached captions and keeps last_play_ts.
        let s2 = apply_browser_sync(Some(&s1), mk_browser_payload(Some("vid1"), true, None, false), 101.0);
        assert!(s2.captions.is_some());
        assert_eq!(s2.last_play_ts, 100.0);

        // clear_captions: true wipes them.
        let s3 = apply_browser_sync(Some(&s2), mk_browser_payload(Some("vid1"), true, None, true), 102.0);
        assert!(s3.captions.is_none());

        // Changing video_id drops previous video's captions.
        let s4 = apply_browser_sync(Some(&s2), mk_browser_payload(Some("vid2"), true, None, false), 103.0);
        assert!(s4.captions.is_none());
        assert_eq!(s4.last_play_ts, 103.0);
    }

    #[test]
    fn test_browser_sync_sanitizes_artwork_url_and_computes_expiry() {
        let mut payload = mk_browser_payload(Some("vid1"), true, None, false);
        payload.artwork_url = "javascript:alert(1)".into();
        let s1 = apply_browser_sync(None, payload, 100.0);
        assert_eq!(s1.track.artwork_url, None);

        let mut payload2 = mk_browser_payload(Some("vid1"), true, None, false);
        payload2.artwork_url = "https://i.ytimg.com/vi/abc/hqdefault.jpg".into();
        let s2 = apply_browser_sync(None, payload2, 100.0);
        assert_eq!(
            s2.track.artwork_url.as_deref(),
            Some("https://i.ytimg.com/vi/abc/hqdefault.jpg")
        );

        let delay = browser_expiry_delay(Some(&s2), 102.0).expect("active session should arm timer");
        assert!(delay >= Duration::from_secs(4) && delay <= Duration::from_millis(4100));
        assert!(browser_expiry_delay(Some(&s2), 107.0).is_none());
        assert!(browser_expiry_delay(None, 102.0).is_none());

        assert_eq!(diary_track_key(&s2.track).as_deref(), Some("Channel::Video Title"));
        let mut paused = s2.track.clone();
        paused.playing = false;
        assert_eq!(diary_track_key(&paused), None);
    }
}
