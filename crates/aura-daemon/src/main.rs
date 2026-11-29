//! aurastaged: high-performance native Linux daemon for AuraStage.
//!
//! Hosts the MPRIS media listener, lyrics engine, weather monitor,
//! listening diary, inotify watcher, and local Unix Domain Socket IPC.

use anyhow::Result;
use aura_beat::{BeatCapture, BeatFrame};
use aura_core::{
    diary::Diary,
    settings::AuraStageSettings,
    state::{channel, NowPlayingState},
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
#[cfg(unix)]
use std::{fs::Permissions, os::unix::fs::PermissionsExt};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    signal,
    sync::{watch, Mutex, RwLock},
    time::interval,
};
#[cfg(unix)]
use tokio::net::UnixListener;
#[cfg(not(unix))]
use tokio::net::TcpListener;
use tracing::{debug, error, info};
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
    SetVolume(f64),
    GetDiagnostics,
    PlaySound { key_type: String }, // "down", "up"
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
    pub beat_rx: watch::Receiver<BeatFrame>,
    pub settings: Arc<RwLock<AuraStageSettings>>,
    pub lyrics: Arc<LyricsEngine>,
    pub weather: Arc<RwLock<Option<WeatherForecast>>>,
    pub diary: Arc<DiaryService>,
    pub sounds: Arc<Mutex<Option<SoundPlayer>>>,
    pub tray: Arc<TrayManager>,
    #[cfg(unix)]
    pub mpris_conn: Arc<zbus::Connection>,
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env().add_directive("aurastaged=info".parse().unwrap()),
        )
        .init();

    info!("Starting aurastaged daemon (AuraStage v1.1.1 native)");

    let settings = Arc::new(RwLock::new(AuraStageSettings::load()));
    let (mpris_poller, mpris_rx) = MprisPoller::connect().await?;
    tokio::spawn(mpris_poller.run());
    #[cfg(unix)]
    let mpris_conn = Arc::new(zbus::Connection::session().await?);

    let (state_tx, state_rx) = channel();
    let state_tx_clone = state_tx.clone();
    let (play_tx, play_rx) = watch::channel(false);

    // Forward MPRIS state to main channel and gate PipeWire beat capture on playback
    let mut rx_listener = mpris_rx.clone();
    tokio::spawn(async move {
        loop {
            if rx_listener.changed().await.is_err() {
                break;
            }
            let s = rx_listener.borrow().clone();
            let is_playing = s.track.as_ref().map(|t| t.playing).unwrap_or(false);
            let _ = play_tx.send_if_modified(|cur| {
                if *cur != is_playing {
                    *cur = is_playing;
                    true
                } else {
                    false
                }
            });
            let _ = state_tx_clone.send(s);
        }
    });

    let (beat_capture, beat_rx) = BeatCapture::new();
    beat_capture.start_with_watch(play_rx).await?;

    let lyrics = Arc::new(LyricsEngine::new());
    let weather = Arc::new(RwLock::new(None));
    let diary = Arc::new(DiaryService::new().await?);
    let tray = Arc::new(TrayManager::new());
    tokio::spawn(tray.clone().run_sync_loop(state_rx.clone()));

    let sounds_player = SoundPlayer::new("office").ok();
    let sounds = Arc::new(Mutex::new(sounds_player));

    let ctx = Arc::new(DaemonContext {
        state_rx: state_rx.clone(),
        beat_rx: beat_rx.clone(),
        settings: settings.clone(),
        lyrics: lyrics.clone(),
        weather: weather.clone(),
        diary: diary.clone(),
        sounds: sounds.clone(),
        tray: tray.clone(),
        #[cfg(unix)]
        mpris_conn: mpris_conn.clone(),
    });

    // Start background weather polling (every 30 mins)
    let weather_clone = weather.clone();
    tokio::spawn(async move {
        let client = reqwest::Client::builder()
            .user_agent("aurastage/0.1 contact:aurastage@proton.me")
            .build()
            .unwrap_or_default();
        let mut timer = interval(Duration::from_secs(1800));
        loop {
            timer.tick().await;
            let (lat, lon) = match get_location().await {
                Ok(Some(loc)) => (loc.latitude, loc.longitude),
                _ => {
                    // Fallback to IP geolocation or detected coordinates
                    if let Ok(resp) = client.get("http://ip-api.com/json").timeout(Duration::from_secs(3)).send().await {
                        if let Ok(json) = resp.json::<serde_json::Value>().await {
                            let lat = json["lat"].as_f64().unwrap_or(13.0895);
                            let lon = json["lon"].as_f64().unwrap_or(80.2739);
                            (lat, lon)
                        } else {
                            (13.0895, 80.2739)
                        }
                    } else {
                        (13.0895, 80.2739)
                    }
                }
            };
            if let Ok(forecast) = fetch_weather(&client, lat, lon).await {
                let temp = forecast.current_temp_c;
                let mut w = weather_clone.write().await;
                *w = Some(forecast);
                info!("Weather forecast updated: {:.1}°C", temp);
            }
        }
    });

    // Start inotify asset watcher (monitoring config and data dirs)
    let config_dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("~/.config"))
        .join("aurastage");
    let asset_watcher = Arc::new(AssetWatcher::new(config_dir));
    let watcher_clone = asset_watcher.clone();
    tokio::spawn(async move {
        let mut timer = interval(Duration::from_secs(5));
        loop {
            timer.tick().await;
            if let Ok(changed) = watcher_clone.scan_and_update().await {
                if changed {
                    info!("Asset or configuration change detected by watcher");
                }
            }
        }
    });

    // Setup IPC server (Unix Domain Socket on Unix, loopback TCP on Windows)
    #[cfg(unix)]
    let socket_path = get_socket_path();
    #[cfg(unix)]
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

    #[cfg(not(unix))]
    {
        let port: u16 = std::env::var("AURASTAGE_IPC_PORT")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(8766);
        let addr = format!("127.0.0.1:{port}");
        let listener = TcpListener::bind(&addr).await?;
        info!(addr = %addr, "IPC loopback TCP socket listening");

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

    // Wait for SIGINT or SIGTERM so systemd stops & kills exit cleanly with child cleanup
    info!("aurastaged daemon initialized and running");
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut sigterm = signal(SignalKind::terminate())?;
        tokio::select! {
            _ = signal::ctrl_c() => {},
            _ = sigterm.recv() => {},
        }
    }
    #[cfg(not(unix))]
    {
        signal::ctrl_c().await?;
    }
    info!("Shutting down aurastaged daemon cleanly");
    drop(ctx);
    #[cfg(unix)]
    let _ = std::fs::remove_file(&socket_path);
    Ok(())
}

#[cfg(unix)]
fn get_socket_path() -> PathBuf {
    if let Ok(runtime_dir) = std::env::var("XDG_RUNTIME_DIR") {
        PathBuf::from(runtime_dir).join("aurastage.sock")
    } else {
        let user = std::env::var("USER").unwrap_or_else(|_| "default".to_string());
        PathBuf::from(format!("/tmp/aurastage-{user}.sock"))
    }
}

async fn handle_ipc_client<S>(mut stream: S, ctx: Arc<DaemonContext>) -> Result<()>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let mut buf = Vec::with_capacity(4096);
    (&mut stream).take(1_048_576).read_to_end(&mut buf).await?;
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
            let state = ctx.state_rx.borrow().clone();
            IpcResponse::Ok(serde_json::to_value(&state)?)
        }
        IpcRequest::GetLyrics => {
            let state = ctx.state_rx.borrow().clone();
            if let Some(track) = &state.track {
                ctx.lyrics.load_for(track).await;
                let current_line = ctx.lyrics.current_line(track.position).await;
                let raw_lrc = ctx.lyrics.raw_lrc().await;
                let lyricsfile = ctx.lyrics.lyricsfile().await;
                let lyrics_sync_mode = ctx.lyrics.sync_mode().await;
                IpcResponse::Ok(serde_json::json!({
                    "current_line": current_line,
                    "position": track.position,
                    "raw_lrc": raw_lrc,
                    "lyricsfile": lyricsfile,
                    "lyrics_sync_mode": lyrics_sync_mode,
                }))
            } else {
                IpcResponse::Ok(serde_json::json!({
                    "current_line": null,
                    "position": 0.0,
                    "raw_lrc": null,
                    "lyricsfile": null,
                    "lyrics_sync_mode": "none",
                }))
            }
        }
        IpcRequest::GetDiagnostics => {
            let state = ctx.state_rx.borrow().clone();
            let beat = ctx.beat_rx.borrow().clone();
            // Non-blocking read of cached lyrics status (never stalls UDS IPC behind HTTP retries)
            let lyrics_sync_mode = if state.track.is_some() {
                ctx.lyrics.sync_mode().await
            } else {
                "none"
            };
            let track = state.track.as_ref();
            IpcResponse::Ok(serde_json::json!({
                "player_connected": state.player_connected,
                "mpris_player_name": track.map(|t| t.source.clone()).unwrap_or_default(),
                "track_title": track.and_then(|t| t.title.clone()).unwrap_or_default(),
                "track_artist": track.and_then(|t| t.artist.clone()).unwrap_or_default(),
                "lyrics_sync_mode": lyrics_sync_mode,
                "audio_capture_active": beat.active_capture,
            }))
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
            let minutes = ctx.diary.week_minutes().await;
            let diary = Diary::load();
            IpcResponse::Ok(serde_json::json!({
                "week_minutes": minutes,
                "total_plays": diary.plays.len(),
                "total_albums": diary.albums.len(),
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
            let preferred = ctx
                .state_rx
                .borrow()
                .track
                .as_ref()
                .map(|t| t.source.clone());
            #[cfg(unix)]
            let _ = aura_mpris::send_player_action_to(&ctx.mpris_conn, &action, preferred.as_deref()).await;
            #[cfg(not(unix))]
            let _ = aura_mpris::send_player_action_to(&action, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"action": action, "status": "dispatched"}))
        }
        IpcRequest::SeekDelta(delta_seconds) => {
            let preferred = ctx
                .state_rx
                .borrow()
                .track
                .as_ref()
                .map(|t| t.source.clone());
            #[cfg(unix)]
            let _ = aura_mpris::seek_relative_to(&ctx.mpris_conn, delta_seconds, preferred.as_deref()).await;
            #[cfg(not(unix))]
            let _ = aura_mpris::seek_relative_to(delta_seconds, preferred.as_deref()).await;
            IpcResponse::Ok(serde_json::json!({"seek_delta": delta_seconds, "status": "dispatched"}))
        }
        IpcRequest::SetVolume(volume) => {
            let preferred = ctx
                .state_rx
                .borrow()
                .track
                .as_ref()
                .map(|t| t.source.clone());
            #[cfg(unix)]
            let _ = aura_mpris::set_volume_to(&ctx.mpris_conn, volume, preferred.as_deref()).await;
            #[cfg(not(unix))]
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
    stream.write_all(&resp_bytes).await?;
    Ok(())
}
