//! Windows SMTC (System Media Transport Controls) media poller and Core Audio controller.
//!
//! Reads active playback state from Spotify, Edge, Chrome, Apple Music, VLC, etc.
//! via `GlobalSystemMediaTransportControlsSessionManager`, anchors timestamps with
//! `LastUpdatedTime`, and controls/reads session or endpoint volume via WASAPI.

use aura_core::{
    state::{channel, NowPlayingState},
    track::{SmtcTimelineTracker, Track},
};
use std::{
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    sync::watch,
    time::{self, Duration},
};
use tracing::{debug, warn};
use windows::{
    core::{Interface, PWSTR},
    Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Storage::Streams::{Buffer, InputStreamOptions},
    Win32::{
        Foundation::{CloseHandle, HANDLE},
        Media::Audio::{
            eConsole, eRender, Endpoints::IAudioEndpointVolume, IAudioSessionControl2,
            IAudioSessionEnumerator, IAudioSessionManager2, IMMDevice, IMMDeviceEnumerator,
            ISimpleAudioVolume, MMDeviceEnumerator,
        },
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL,
                COINIT_MULTITHREADED,
            },
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
    },
};

const POLL_INTERVAL_PLAYING_MS: u64 = 220;
const POLL_INTERVAL_IDLE_MS: u64 = 500;
const WINDOWS_TO_UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;

struct CoInitGuard(bool);
impl CoInitGuard {
    fn new() -> Self {
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        Self(hr.is_ok())
    }
}
impl Drop for CoInitGuard {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

struct HandleGuard(HANDLE);
impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

/// Clamp normalized volume into [0.0, 1.0].
pub fn clamp_volume(volume: f64) -> f64 {
    if volume.is_finite() {
        volume.clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Convert a relative seek delta in seconds to microseconds.
pub fn seek_offset_micros(delta_seconds: f64) -> i64 {
    if delta_seconds.is_finite() {
        (delta_seconds * 1_000_000.0).round() as i64
    } else {
        0
    }
}

/// Convert a Windows `DateTime.UniversalTime` (100ns ticks since 1601-01-01) to Unix seconds.
fn win_datetime_to_unix_secs(universal_time: i64, now_unix: f64) -> f64 {
    let unix_ticks = universal_time.saturating_sub(WINDOWS_TO_UNIX_EPOCH_TICKS);
    let secs = (unix_ticks as f64) / 10_000_000.0;
    // Accept timestamps from 2020-01-01 through now + 60s; otherwise fall back to `now_unix`.
    if secs > 1_577_836_800.0 && secs <= now_unix + 60.0 {
        secs
    } else {
        now_unix
    }
}

pub struct MprisPoller {
    tx: watch::Sender<NowPlayingState>,
    art_cache_dir: PathBuf,
}

impl MprisPoller {
    pub async fn connect() -> anyhow::Result<(Self, watch::Receiver<NowPlayingState>)> {
        let (tx, rx) = channel();
        let art_cache_dir = dirs::data_local_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("aurastage")
            .join("art_cache");
        let _ = std::fs::create_dir_all(&art_cache_dir);
        Ok((Self { tx, art_cache_dir }, rx))
    }

    pub async fn run(self) {
        let mut last_art_key = String::new();
        let mut last_art_url: Option<String> = None;
        let mut last_active_app: Option<String> = None;
        let mut timeline_tracker = SmtcTimelineTracker::new();

        loop {
            let art_dir = self.art_cache_dir.clone();
            let prev_key = last_art_key.clone();
            let prev_url = last_art_url.clone();
            let prev_app = last_active_app.clone();

            let poll_res = tokio::task::spawn_blocking(move || {
                poll_smtc_blocking(&art_dir, &prev_key, prev_url, prev_app.as_deref())
            })
            .await;

            let is_playing = match poll_res {
                Ok(Ok((mut state, art_key, art_url, active_app))) => {
                    last_art_key = art_key;
                    last_art_url = art_url;
                    if active_app.is_some() {
                        last_active_app = active_app;
                    }
                    let now = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .map(|d| d.as_secs_f64())
                        .unwrap_or(0.0);
                    if let Some(ref mut track) = state.track {
                        timeline_tracker.normalize(track, now);
                    } else {
                        timeline_tracker.clear();
                    }
                    let playing = state.track.as_ref().is_some_and(|t| t.playing);
                    let _ = self.tx.send(state);
                    playing
                }
                Ok(Err(e)) => {
                    warn!("SMTC poll error: {e}");
                    timeline_tracker.clear();
                    let _ = self.tx.send(NowPlayingState::default());
                    false
                }
                Err(e) => {
                    warn!("SMTC worker join error: {e}");
                    false
                }
            };

            let sleep_ms = if is_playing {
                POLL_INTERVAL_PLAYING_MS
            } else {
                POLL_INTERVAL_IDLE_MS
            };
            time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    }
}

fn pick_session(
    mgr: &GlobalSystemMediaTransportControlsSessionManager,
    preferred_app: Option<&str>,
) -> Option<GlobalSystemMediaTransportControlsSession> {
    let sessions = mgr.GetSessions().ok()?;
    let mut preferred_match = None;
    let mut fallback = None;

    for i in 0..sessions.Size().ok()? {
        let Ok(session) = sessions.GetAt(i) else {
            continue;
        };
        let playing = session
            .GetPlaybackInfo()
            .and_then(|p| p.PlaybackStatus())
            .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);
        if playing {
            return Some(session);
        }
        let app_id = session
            .SourceAppUserModelId()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        if preferred_app == Some(app_id.as_str()) {
            preferred_match = Some(session);
        } else if fallback.is_none() {
            fallback = Some(session);
        }
    }
    preferred_match.or(fallback).or_else(|| mgr.GetCurrentSession().ok())
}

fn process_stem_for_pid(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return None;
        };
        let _guard = HandleGuard(handle);
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        if QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_err() {
            return None;
        }
        let path_str = String::from_utf16_lossy(&buf[..len as usize]);
        std::path::Path::new(&path_str)
            .file_stem()
            .map(|s| s.to_string_lossy().to_ascii_lowercase())
    }
}

fn session_matches_app(session_ctl2: &IAudioSessionControl2, preferred_app: &str) -> bool {
    let pref_lower = preferred_app.to_ascii_lowercase();
    if let Ok(pid) = unsafe { session_ctl2.GetProcessId() } {
        if let Some(stem) = process_stem_for_pid(pid) {
            if !stem.is_empty() && (pref_lower.contains(&stem) || stem.contains(pref_lower.trim_end_matches(".exe"))) {
                return true;
            }
        }
    }
    false
}

fn find_matching_session_volume(
    device: &IMMDevice,
    preferred_app: Option<&str>,
) -> Option<ISimpleAudioVolume> {
    let pref = preferred_app?;
    unsafe {
        let mgr: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).ok()?;
        let enumerator: IAudioSessionEnumerator = mgr.GetSessionEnumerator().ok()?;
        let count = enumerator.GetCount().ok()?;
        for i in 0..count {
            let Ok(ctl) = enumerator.GetSession(i) else {
                continue;
            };
            let Ok(ctl2) = ctl.cast::<IAudioSessionControl2>() else {
                continue;
            };
            if session_matches_app(&ctl2, pref) {
                if let Ok(simple) = ctl.cast::<ISimpleAudioVolume>() {
                    return Some(simple);
                }
            }
        }
    }
    None
}

fn get_core_audio_volume(preferred_app: Option<&str>) -> f64 {
    let _co = CoInitGuard::new();
    unsafe {
        let Ok(enumerator): Result<IMMDeviceEnumerator, _> =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        else {
            return 1.0;
        };
        let Ok(device) = enumerator.GetDefaultAudioEndpoint(eRender, eConsole) else {
            return 1.0;
        };
        if let Some(simple) = find_matching_session_volume(&device, preferred_app) {
            if let Ok(v) = simple.GetMasterVolume() {
                return clamp_volume(v as f64);
            }
        }
        if let Ok(ep) = device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) {
            if let Ok(v) = ep.GetMasterVolumeLevelScalar() {
                return clamp_volume(v as f64);
            }
        }
    }
    1.0
}

fn set_core_audio_volume(volume: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let _co = CoInitGuard::new();
    let clamped = clamp_volume(volume) as f32;
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
        if let Some(simple) = find_matching_session_volume(&device, preferred_app) {
            simple.SetMasterVolume(clamped, std::ptr::null())?;
            return Ok(());
        }
        let ep: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        ep.SetMasterVolumeLevelScalar(clamped, std::ptr::null())?;
    }
    Ok(())
}

fn poll_smtc_blocking(
    art_dir: &PathBuf,
    prev_art_key: &str,
    prev_art_url: Option<String>,
    preferred_app: Option<&str>,
) -> anyhow::Result<(NowPlayingState, String, Option<String>, Option<String>)> {
    let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
    let Some(session) = pick_session(&mgr, preferred_app) else {
        return Ok((NowPlayingState::default(), String::new(), None, None));
    };

    let status = session
        .GetPlaybackInfo()
        .and_then(|p| p.PlaybackStatus())
        .unwrap_or(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed);
    let playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;

    let props = session.TryGetMediaPropertiesAsync()?.get()?;
    let title = props.Title().ok().map(|s| s.to_string_lossy()).filter(|s| !s.is_empty());
    let artist = props.Artist().ok().map(|s| s.to_string_lossy()).filter(|s| !s.is_empty());
    let album = props.AlbumTitle().ok().map(|s| s.to_string_lossy()).filter(|s| !s.is_empty());

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);

    let timeline = session.GetTimelineProperties().ok();
    let duration = timeline
        .as_ref()
        .and_then(|t| t.EndTime().ok())
        .map(|ts| (ts.Duration as f64) / 10_000_000.0)
        .unwrap_or(0.0)
        .max(0.0);
    let base_pos = timeline
        .as_ref()
        .and_then(|t| t.Position().ok())
        .map(|ts| (ts.Duration as f64) / 10_000_000.0)
        .unwrap_or(0.0)
        .max(0.0);
    let captured_at = timeline
        .as_ref()
        .and_then(|t| t.LastUpdatedTime().ok())
        .map(|dt| win_datetime_to_unix_secs(dt.UniversalTime, now))
        .unwrap_or(now);

    let source = session
        .SourceAppUserModelId()
        .ok()
        .map(|s| s.to_string_lossy())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "windows.smtc".to_string());
    let active_app = Some(source.clone());

    let art_key = format!(
        "{}::{}::{}",
        title.as_deref().unwrap_or(""),
        artist.as_deref().unwrap_or(""),
        album.as_deref().unwrap_or("")
    );
    let artwork_url = if art_key == prev_art_key && prev_art_url.is_some() {
        prev_art_url.clone()
    } else {
        cache_thumbnail(&props, art_dir, &art_key)
    };

    let volume = get_core_audio_volume(Some(source.as_str()));

    let track = Track {
        title,
        artist,
        album,
        position: base_pos,
        duration,
        playing,
        artwork_url: artwork_url.clone(),
        volume,
        source,
        captured_at,
    };

    debug!(?track, "Windows SMTC track");
    Ok((
        NowPlayingState {
            track: Some(track),
            player_connected: true,
        },
        art_key,
        artwork_url,
        active_app,
    ))
}

fn cache_thumbnail(
    props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    art_dir: &PathBuf,
    art_key: &str,
) -> Option<String> {
    let thumb_ref = props.Thumbnail().ok()?;
    let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()? as u32;
    if size == 0 || size > 8 * 1024 * 1024 {
        return None;
    }
    let buffer = Buffer::Create(size).ok()?;
    let read_buf = stream
        .ReadAsync(&buffer, size, InputStreamOptions::None)
        .ok()?
        .get()
        .ok()?;
    let len = read_buf.Length().ok()? as usize;
    if len == 0 {
        return None;
    }
    let mut bytes = vec![0u8; len];
    let reader = windows::Storage::Streams::DataReader::FromBuffer(&read_buf).ok()?;
    reader.ReadBytes(&mut bytes).ok()?;

    let mut hash: u64 = 0xcbf29ce484222325;
    for b in art_key.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let path = art_dir.join(format!("art_{hash:016x}.img"));
    std::fs::write(&path, &bytes).ok()?;

    // Evict old cache entries: keep only the 50 most-recently-modified files,
    // and delete anything older than 7 days, to prevent unbounded growth.
    if let Ok(entries) = std::fs::read_dir(art_dir) {
        let seven_days = std::time::Duration::from_secs(7 * 24 * 3600);
        let now = std::time::SystemTime::now();
        let mut files: Vec<(std::time::SystemTime, std::path::PathBuf)> = entries
            .flatten()
            .filter(|e| {
                e.path().extension().map(|x| x == "img").unwrap_or(false)
                    && e.file_name().to_string_lossy().starts_with("art_")
            })
            .filter_map(|e| {
                let mtime = e.metadata().ok()?.modified().ok()?;
                Some((mtime, e.path()))
            })
            .collect();
        // Delete files older than 7 days
        files.retain(|(mtime, p)| {
            let old = now.duration_since(*mtime).map(|d| d > seven_days).unwrap_or(false);
            if old { let _ = std::fs::remove_file(p); }
            !old
        });
        // If still over 50 entries, delete the oldest ones
        if files.len() > 50 {
            files.sort_by_key(|(mtime, _)| *mtime);
            for (_, p) in files.iter().take(files.len() - 50) {
                let _ = std::fs::remove_file(p);
            }
        }
    }

    let normalized = path.to_string_lossy().replace('\\', "/");
    Some(format!("file:///{normalized}"))
}

pub async fn send_player_action(action: &str) -> anyhow::Result<()> {
    send_player_action_to(action, None).await
}

pub async fn send_player_action_to(action: &str, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let action = action.to_string();
    let pref = preferred_app.map(|s| s.to_string());
    let _ = tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
        let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
        if let Some(session) = pick_session(&mgr, pref.as_deref()) {
            match action.as_str() {
                "play_pause" | "toggle" => {
                    let _ = session.TryTogglePlayPauseAsync()?.get();
                }
                "play" => {
                    let _ = session.TryPlayAsync()?.get();
                }
                "pause" => {
                    let _ = session.TryPauseAsync()?.get();
                }
                "previous" => {
                    let _ = session.TrySkipPreviousAsync()?.get();
                }
                "next" => {
                    let _ = session.TrySkipNextAsync()?.get();
                }
                "stop" => {
                    let _ = session.TryStopAsync()?.get();
                }
                _ => {}
            }
        }
        Ok(())
    })
    .await;
    Ok(())
}

pub async fn set_position_to(position_seconds: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    if !position_seconds.is_finite() {
        return Ok(());
    }
    let pref = preferred_app.map(|s| s.to_string());
    let _ = tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
        let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
        if let Some(session) = pick_session(&mgr, pref.as_deref()) {
            let mut target_ticks = (position_seconds.max(0.0) * 10_000_000.0).round() as i64;
            if let Ok(tl) = session.GetTimelineProperties() {
                if let Ok(end) = tl.EndTime() {
                    if end.Duration > 0 {
                        target_ticks = target_ticks.min(end.Duration);
                    }
                }
            }
            let _ = session.TryChangePlaybackPositionAsync(target_ticks)?.get();
        }
        Ok(())
    })
    .await;
    Ok(())
}

pub async fn seek_relative_to(delta_seconds: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let pref = preferred_app.map(|s| s.to_string());
    let _ = tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
        let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
        if let Some(session) = pick_session(&mgr, pref.as_deref()) {
            if let Ok(tl) = session.GetTimelineProperties() {
                if let Ok(pos) = tl.Position() {
                    let mut target_ticks = (pos.Duration + seek_offset_micros(delta_seconds) * 10).max(0);
                    if let Ok(end) = tl.EndTime() {
                        if end.Duration > 0 {
                            target_ticks = target_ticks.min(end.Duration);
                        }
                    }
                    let _ = session.TryChangePlaybackPositionAsync(target_ticks)?.get();
                }
            }
        }
        Ok(())
    })
    .await;
    Ok(())
}

pub async fn set_volume_to(volume: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let pref = preferred_app.map(|s| s.to_string());
    match tokio::task::spawn_blocking(move || set_core_audio_volume(volume, pref.as_deref())).await {
        Ok(Ok(())) => Ok(()),
        Ok(Err(e)) => {
            tracing::warn!("WASAPI volume change failed: {e}");
            Err(e)
        }
        Err(e) => {
            tracing::warn!("WASAPI volume task panicked/cancelled: {e}");
            Err(anyhow::anyhow!("WASAPI volume task failed: {e}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clamp_volume_and_seek_offset_micros() {
        assert_eq!(clamp_volume(1.4), 1.0);
        assert_eq!(clamp_volume(-0.2), 0.0);
        assert_eq!(clamp_volume(f64::NAN), 1.0);
        assert_eq!(seek_offset_micros(15.0), 15_000_000);
        assert_eq!(seek_offset_micros(-15.0), -15_000_000);
    }

    #[test]
    fn test_win_datetime_to_unix_secs_handles_valid_and_zero() {
        let now = 1_750_000_000.0;
        assert_eq!(win_datetime_to_unix_secs(0, now), now);
        let ticks = WINDOWS_TO_UNIX_EPOCH_TICKS + (1_749_999_990 * 10_000_000);
        assert!((win_datetime_to_unix_secs(ticks, now) - 1_749_999_990.0).abs() < 1e-6);
    }
}
