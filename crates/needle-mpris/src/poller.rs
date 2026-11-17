//! MprisPoller: discovers all MPRIS players and periodically polls the active one.

use crate::proxy::MediaPlayer2PlayerProxy;
use needle_core::{
    state::{NowPlayingState, channel},
    track::Track,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::{sync::watch, time::{self, Duration}};
use tracing::{debug, warn};
use zbus::Connection;

const POLL_INTERVAL_MS: u64 = 500;
const MPRIS_PREFIX: &str = "org.mpris.MediaPlayer2.";

pub struct MprisPoller {
    conn: Connection,
    tx: watch::Sender<NowPlayingState>,
}

impl MprisPoller {
    /// Connect to the session D-Bus and return the poller + state receiver.
    pub async fn connect() -> anyhow::Result<(Self, watch::Receiver<NowPlayingState>)> {
        let conn = Connection::session().await?;
        let (tx, rx) = channel();
        Ok((Self { conn, tx }, rx))
    }

    /// Run the polling loop forever. Cancel via task handle.
    pub async fn run(self) {
        let mut interval = time::interval(Duration::from_millis(POLL_INTERVAL_MS));
        interval.set_missed_tick_behavior(time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            match self.poll_once().await {
                Ok(state) => { let _ = self.tx.send(state); }
                Err(e) => {
                    warn!("MPRIS poll error: {e}");
                    let _ = self.tx.send(NowPlayingState::default());
                }
            }
        }
    }

    async fn poll_once(&self) -> anyhow::Result<NowPlayingState> {
        let proxy = zbus::fdo::DBusProxy::new(&self.conn).await?;
        let names = proxy.list_names().await?;

        // Pick the first MPRIS player that is playing; fallback to any MPRIS player.
        let players: Vec<String> = names
            .iter()
            .filter(|n| n.starts_with(MPRIS_PREFIX))
            .map(|n| n.to_string())
            .collect();

        if players.is_empty() {
            return Ok(NowPlayingState::default());
        }

        // Prefer a playing player.
        let mut chosen = None;
        for name in &players {
            let p = MediaPlayer2PlayerProxy::builder(&self.conn)
                .destination(name.as_str())?
                .build()
                .await?;
            if let Ok(status) = p.playback_status().await {
                if status == "Playing" {
                    chosen = Some(p);
                    break;
                }
                if chosen.is_none() {
                    chosen = Some(p);
                }
            }
        }

        let Some(player) = chosen else {
            return Ok(NowPlayingState::default());
        };

        let status = player.playback_status().await.unwrap_or_default();
        let playing = status == "Playing";
        let metadata = player.metadata().await.unwrap_or_default();
        let position_us = player.position().await.unwrap_or(0);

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
            source: "mpris".to_string(),
            captured_at: now,
        };

        debug!(?track, "MPRIS track");

        Ok(NowPlayingState {
            track: Some(track),
            player_connected: true,
        })
    }
}

/// Send a playback action to active MPRIS player(s) (PlayPause, Next, Previous, etc.)
pub async fn send_player_action(conn: &Connection, action: &str) -> anyhow::Result<()> {
    let proxy = zbus::fdo::DBusProxy::new(conn).await?;
    let names = proxy.list_names().await?;

    let players: Vec<String> = names
        .iter()
        .filter(|n| n.starts_with(MPRIS_PREFIX))
        .map(|n| n.to_string())
        .collect();

    for player_name in players {
        if let Ok(player) = MediaPlayer2PlayerProxy::builder(conn)
            .destination(player_name.as_str())
            .map(|b| b.build())
        {
            if let Ok(p) = player.await {
                match action {
                    "play_pause" | "toggle" => {
                        let _ = p.play_pause().await;
                        return Ok(());
                    }
                    "play" => {
                        let _ = p.play().await;
                        return Ok(());
                    }
                    "pause" => {
                        let _ = p.pause().await;
                        return Ok(());
                    }
                    "previous" => {
                        let _ = p.previous().await;
                        return Ok(());
                    }
                    "next" => {
                        let _ = p.next().await;
                        return Ok(());
                    }
                    "stop" => {
                        let _ = p.stop().await;
                        return Ok(());
                    }
                    _ => {}
                }
            }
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
