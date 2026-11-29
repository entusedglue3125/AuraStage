//! Windows SMTC (System Media Transport Controls) media poller and controller.
//!
//! Reads active playback state from Spotify, Edge, Chrome, Apple Music, VLC, etc.
//! via `GlobalSystemMediaTransportControlsSessionManager`.

use aura_core::{
    state::{channel, NowPlayingState},
    track::Track,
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
    Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Storage::Streams::{Buffer, InputStreamOptions},
};

const POLL_INTERVAL_PLAYING_MS: u64 = 220;
const POLL_INTERVAL_IDLE_MS: u64 = 500;

/// Clamp normalized volume into [0.0, 1.0].
pub fn clamp_volume(volume: f64) -> f64 {
    if volume.is_finite() {
        volume.clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Convert a relative seek delta in seconds to 100-nanosecond ticks / microseconds.
pub fn seek_offset_micros(delta_seconds: f64) -> i64 {
    if delta_seconds.is_finite() {
        (delta_seconds * 1_000_000.0).round() as i64
    } else {
        0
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

        loop {
            let art_dir = self.art_cache_dir.clone();
            let prev_key = last_art_key.clone();
            let prev_url = last_art_url.clone();

            let poll_res = tokio::task::spawn_blocking(move || {
                poll_smtc_blocking(&art_dir, &prev_key, prev_url)
            })
            .await;

            let is_playing = match poll_res {
                Ok(Ok((state, art_key, art_url))) => {
                    last_art_key = art_key;
                    last_art_url = art_url;
                    let playing = state.track.as_ref().is_some_and(|t| t.playing);
                    let _ = self.tx.send(state);
                    playing
                }
                Ok(Err(e)) => {
                    warn!("SMTC poll error: {e}");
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

fn poll_smtc_blocking(
    art_dir: &PathBuf,
    prev_art_key: &str,
    prev_art_url: Option<String>,
) -> anyhow::Result<(NowPlayingState, String, Option<String>)> {
    let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
    let Some(session) = pick_session(&mgr, None) else {
        return Ok((NowPlayingState::default(), String::new(), None));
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

    let source = session
        .SourceAppUserModelId()
        .ok()
        .map(|s| s.to_string_lossy())
        .unwrap_or_else(|| "windows.smtc".to_string());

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

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);

    let track = Track {
        title,
        artist,
        album,
        position: base_pos,
        duration,
        playing,
        artwork_url: artwork_url.clone(),
        volume: 1.0,
        source,
        captured_at: now,
    };

    debug!(?track, "Windows SMTC track");
    Ok((
        NowPlayingState {
            track: Some(track),
            player_connected: true,
        },
        art_key,
        artwork_url,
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

pub async fn seek_relative_to(delta_seconds: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let pref = preferred_app.map(|s| s.to_string());
    let _ = tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
        let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()?.get()?;
        if let Some(session) = pick_session(&mgr, pref.as_deref()) {
            if let Ok(tl) = session.GetTimelineProperties() {
                if let Ok(pos) = tl.Position() {
                    let target_ticks = (pos.Duration + seek_offset_micros(delta_seconds) * 10).max(0);
                    let _ = session.TryChangePlaybackPositionAsync(target_ticks)?.get();
                }
            }
        }
        Ok(())
    })
    .await;
    Ok(())
}

pub async fn set_volume_to(_volume: f64, _preferred_app: Option<&str>) -> anyhow::Result<()> {
    // SMTC does not expose per-session output volume directly on Windows.
    Ok(())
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
}
