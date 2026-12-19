//! MprisPoller: discovers all MPRIS players and periodically polls the active one.

use crate::proxy::MediaPlayer2PlayerProxy;
use aura_core::{
    state::{NowPlayingState, channel},
    track::Track,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::{sync::watch, time::{self, Duration}};
use tracing::{debug, warn};
use zbus::Connection;

const POLL_INTERVAL_PLAYING_MS: u64 = 220;
const POLL_INTERVAL_IDLE_MS: u64 = 500;
const MPRIS_PREFIX: &str = "org.mpris.MediaPlayer2.";

pub struct MprisPoller {
    conn: Connection,
    tx: watch::Sender<NowPlayingState>,
}

/// Pick the active MPRIS player name & proxy:
/// 1. Any player currently in `"Playing"` status
/// 2. `preferred_dest` if still present on D-Bus
/// 3. First available MPRIS player on D-Bus
async fn pick_active_player<'a>(
    conn: &'a Connection,
    preferred_dest: Option<&str>,
) -> anyhow::Result<Option<(String, MediaPlayer2PlayerProxy<'a>)>> {
    let proxy = zbus::fdo::DBusProxy::new(conn).await?;
    let names = proxy.list_names().await?;

    let players: Vec<String> = names
        .iter()
        .filter(|n| n.starts_with(MPRIS_PREFIX))
        .map(|n| n.to_string())
        .collect();

    let mut preferred_match: Option<(String, MediaPlayer2PlayerProxy<'a>)> = None;
    let mut fallback: Option<(String, MediaPlayer2PlayerProxy<'a>)> = None;
    for name in players {
        if let Ok(builder) = MediaPlayer2PlayerProxy::builder(conn).destination(name.clone()) {
            if let Ok(p) = builder.build().await {
                if let Ok(status) = p.playback_status().await {
                    if status == "Playing" {
                        return Ok(Some((name, p)));
                    }
                    if preferred_dest == Some(name.as_str()) {
                        preferred_match = Some((name, p));
                    } else if fallback.is_none() {
                        fallback = Some((name, p));
                    }
                }
            }
        }
    }
    Ok(preferred_match.or(fallback))
}

impl MprisPoller {
    /// Connect to the session D-Bus and return the poller + state receiver.
    pub async fn connect() -> anyhow::Result<(Self, watch::Receiver<NowPlayingState>)> {
        let conn = Connection::session().await?;
        let (tx, rx) = channel();
        Ok((Self { conn, tx }, rx))
    }

    /// Run the adaptive polling loop forever. Cancel via task handle.
    pub async fn run(self) {
        let mut last_active: Option<String> = None;
        loop {
            let is_playing = match self.poll_once(last_active.as_deref()).await {
                Ok(state) => {
                    let playing = state.track.as_ref().is_some_and(|t| t.playing);
                    if let Some(t) = &state.track {
                        if t.source.starts_with(MPRIS_PREFIX) {
                            last_active = Some(t.source.clone());
                        }
                    }
                    let _ = self.tx.send(state);
                    playing
                }
                Err(e) => {
                    warn!("MPRIS poll error: {e}");
                    let _ = self.tx.send(NowPlayingState::default());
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

    async fn poll_once(&self, preferred_dest: Option<&str>) -> anyhow::Result<NowPlayingState> {
        let Some((player_name, player)) = pick_active_player(&self.conn, preferred_dest).await? else {
            return Ok(NowPlayingState::default());
        };

        let status = player.playback_status().await.unwrap_or_default();
        let playing = status == "Playing";
        let metadata = player.metadata().await.unwrap_or_default();
        let position_us = player.position().await.unwrap_or(0);
        let volume = clamp_volume(player.volume().await.unwrap_or(1.0));

        let title = get_str(&metadata, "xesam:title");
        let artist = get_str_list(&metadata, "xesam:artist").into_iter().next();
        let album = get_str(&metadata, "xesam:album");
        let art = get_str(&metadata, "mpris:artUrl");
        let length_us = get_u64_or_i64(&metadata, "mpris:length");

        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64())
            .unwrap_or(0.0);

        let track = Track {
            title,
            artist,
            album,
            position: (position_us as f64) / 1_000_000.0,
            duration: (length_us as f64) / 1_000_000.0,
            playing,
            artwork_url: art,
            volume,
            source: player_name,
            captured_at: now,
        };

        debug!(?track, "MPRIS track");

        Ok(NowPlayingState {
            track: Some(track),
            player_connected: true,
        })
    }
}

/// Send a playback action to the currently active MPRIS player (preferring Playing).
pub async fn send_player_action(conn: &Connection, action: &str) -> anyhow::Result<()> {
    send_player_action_to(conn, action, None).await
}

/// Clamp normalized volume into [0.0, 1.0].
pub fn clamp_volume(volume: f64) -> f64 {
    if volume.is_finite() {
        volume.clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Convert a relative seek delta in seconds (±15s scrub) to MPRIS microseconds.
pub fn seek_offset_micros(delta_seconds: f64) -> i64 {
    if delta_seconds.is_finite() {
        (delta_seconds * 1_000_000.0).round() as i64
    } else {
        0
    }
}

/// Convert an absolute seek position in seconds to clamped MPRIS microseconds.
pub fn position_micros(position_seconds: f64, duration_seconds: f64) -> i64 {
    if !position_seconds.is_finite() {
        return 0;
    }
    let mut clamped = position_seconds.max(0.0);
    if duration_seconds.is_finite() && duration_seconds > 0.0 {
        clamped = clamped.min(duration_seconds);
    }
    (clamped * 1_000_000.0).round() as i64
}

/// Set absolute playback position (in seconds) on the active/preferred MPRIS player.
///
/// Uses `org.mpris.MediaPlayer2.Player.SetPosition(track_id, pos_us)` when `mpris:trackid`
/// is available, and falls back to relative `Seek(target_us - current_us)` if the player
/// omits `mpris:trackid` or rejects `SetPosition`.
pub async fn set_position_to(
    conn: &Connection,
    position_seconds: f64,
    preferred_dest: Option<&str>,
) -> anyhow::Result<()> {
    if !position_seconds.is_finite() {
        return Ok(());
    }
    if let Some((_name, p)) = pick_active_player(conn, preferred_dest).await? {
        let metadata = p.metadata().await.unwrap_or_default();
        let length_us = get_u64_or_i64(&metadata, "mpris:length");
        let duration_s = if length_us > 0 {
            (length_us as f64) / 1_000_000.0
        } else {
            0.0
        };
        let target_us = position_micros(position_seconds, duration_s);

        let mut used_set_position = false;
        if let Some(track_path) = get_object_path(&metadata, "mpris:trackid") {
            if let Ok(obj_path) = zbus::zvariant::ObjectPath::try_from(track_path.as_str()) {
                match p.set_position(&obj_path, target_us).await {
                    Ok(()) => used_set_position = true,
                    Err(e) => {
                        debug!("MPRIS SetPosition failed ({e}); falling back to relative Seek");
                    }
                }
            }
        }

        if !used_set_position {
            let current_us = p.position().await.unwrap_or(0).max(0);
            let delta_us = target_us.saturating_sub(current_us);
            let _ = p.seek(delta_us).await;
        }
    }
    Ok(())
}

/// Seek relative offset (in seconds) on the active/preferred MPRIS player.
pub async fn seek_relative_to(
    conn: &Connection,
    delta_seconds: f64,
    preferred_dest: Option<&str>,
) -> anyhow::Result<()> {
    if let Some((_name, p)) = pick_active_player(conn, preferred_dest).await? {
        let _ = p.seek(seek_offset_micros(delta_seconds)).await;
    }
    Ok(())
}

/// Set player volume [0.0..=1.0] on the active/preferred MPRIS player.
pub async fn set_volume_to(
    conn: &Connection,
    volume: f64,
    preferred_dest: Option<&str>,
) -> anyhow::Result<()> {
    if let Some((_name, p)) = pick_active_player(conn, preferred_dest).await? {
        let _ = p.set_volume(clamp_volume(volume)).await;
    }
    Ok(())
}

/// Send a playback action preferring `preferred_dest` if no other player is Playing.
pub async fn send_player_action_to(
    conn: &Connection,
    action: &str,
    preferred_dest: Option<&str>,
) -> anyhow::Result<()> {
    if let Some((_name, p)) = pick_active_player(conn, preferred_dest).await? {
        match action {
            "play_pause" | "toggle" => {
                let _ = p.play_pause().await;
            }
            "play" => {
                let _ = p.play().await;
            }
            "pause" => {
                let _ = p.pause().await;
            }
            "previous" => {
                let _ = p.previous().await;
            }
            "next" => {
                let _ = p.next().await;
            }
            "stop" => {
                let _ = p.stop().await;
            }
            _ => {}
        }
    }
    Ok(())
}

fn get_str(map: &std::collections::HashMap<String, zbus::zvariant::OwnedValue>, key: &str) -> Option<String> {
    map.get(key).and_then(|v| {
        let s: Result<&str, _> = v.downcast_ref();
        s.ok().map(|s| s.to_string())
    })
}

fn get_object_path(map: &std::collections::HashMap<String, zbus::zvariant::OwnedValue>, key: &str) -> Option<String> {
    map.get(key).and_then(|v| {
        if let Ok(p) = v.downcast_ref::<zbus::zvariant::ObjectPath<'_>>() {
            return Some(p.as_str().to_string());
        }
        if let Ok(s) = v.downcast_ref::<&str>() {
            return Some(s.to_string());
        }
        None
    })
}

fn get_str_list(map: &std::collections::HashMap<String, zbus::zvariant::OwnedValue>, key: &str) -> Vec<String> {
    map.get(key)
        .and_then(|v| {
            let arr: Result<zbus::zvariant::Array<'_>, _> = v.downcast_ref();
            arr.ok().map(|arr| {
                arr.iter()
                    .filter_map(|e| {
                        let s: Result<&str, _> = e.downcast_ref();
                        s.ok().map(|s| s.to_string())
                    })
                    .collect()
            })
        })
        .unwrap_or_default()
}

fn get_u64_or_i64(map: &std::collections::HashMap<String, zbus::zvariant::OwnedValue>, key: &str) -> i64 {
    map.get(key)
        .and_then(|v| {
            if let Ok(val) = v.downcast_ref::<u64>() {
                return Some(val as i64);
            }
            if let Ok(val) = v.downcast_ref::<i64>() {
                return Some(val);
            }
            if let Ok(val) = v.downcast_ref::<u32>() {
                return Some(val as i64);
            }
            if let Ok(val) = v.downcast_ref::<i32>() {
                return Some(val as i64);
            }
            None
        })
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clamp_volume_and_seek_offset_micros() {
        assert_eq!(clamp_volume(-0.4), 0.0);
        assert_eq!(clamp_volume(1.8), 1.0);
        assert_eq!(clamp_volume(0.75), 0.75);
        assert_eq!(clamp_volume(f64::NAN), 1.0);

        assert_eq!(seek_offset_micros(15.0), 15_000_000);
        assert_eq!(seek_offset_micros(-15.0), -15_000_000);
        assert_eq!(seek_offset_micros(f64::INFINITY), 0);

        assert_eq!(position_micros(-5.0, 180.0), 0);
        assert_eq!(position_micros(90.5, 180.0), 90_500_000);
        assert_eq!(position_micros(250.0, 180.0), 180_000_000);
        assert_eq!(position_micros(42.0, 0.0), 42_000_000);
        assert_eq!(position_micros(f64::NAN, 180.0), 0);
    }
}
