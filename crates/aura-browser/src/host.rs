//! NativeMessagingHost: reads Chrome/Firefox native messaging protocol from stdin.
//!
//! Protocol: each message is prefixed by a 4-byte little-endian uint32 length,
//! followed by that many bytes of UTF-8 JSON.

use aura_core::{
    ipc::{BrowserMedia, BrowserMessage},
    state::NowPlayingState,
    track::{sanitize_artwork_url, Track},
};
use anyhow::{bail, Result};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::{
    io::{AsyncReadExt, BufWriter},
    sync::watch,
};
use tracing::{debug, warn};

pub struct NativeMessagingHost {
    tx: watch::Sender<NowPlayingState>,
}

impl NativeMessagingHost {
    pub fn new(tx: watch::Sender<NowPlayingState>) -> Self {
        Self { tx }
    }

    /// Run the host, reading messages from stdin forever.
    pub async fn run(self) -> Result<()> {
        let mut stdin = tokio::io::stdin();
        let stdout = tokio::io::stdout();
        let mut _out = BufWriter::new(stdout);

        loop {
            // Read 4-byte length prefix.
            let mut len_buf = [0u8; 4];
            match stdin.read_exact(&mut len_buf).await {
                Ok(_) => {}
                Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
                Err(e) => return Err(e.into()),
            }
            let len = u32::from_le_bytes(len_buf) as usize;
            if len > 1_048_576 {
                warn!("Native message too large: {len} bytes; aborting framing stream");
                bail!("Native message exceeds 1 MiB limit ({len} bytes)");
            }

            // Read JSON payload.
            let mut buf = vec![0u8; len];
            stdin.read_exact(&mut buf).await?;
            let text = std::str::from_utf8(&buf).unwrap_or("");
            debug!(msg = text, "Browser message");

            match serde_json::from_str::<BrowserMessage>(text) {
                Ok(BrowserMessage::State { media: Some(m) }) => {
                    let state = NowPlayingState {
                        track: Some(browser_media_to_track(m)),
                        player_connected: true,
                    };
                    let _ = self.tx.send(state);
                }
                Ok(BrowserMessage::State { media: None }) => {
                    let _ = self.tx.send(NowPlayingState::default());
                }
                Err(e) => {
                    warn!("Bad browser message: {e}");
                }
            }
        }
        Ok(())
    }
}

fn browser_media_to_track(m: BrowserMedia) -> Track {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);
    Track {
        title: Some(m.title),
        artist: if m.artist.is_empty() { Some(m.site) } else { Some(m.artist) },
        album: Some(m.host),
        position: if m.current_time.is_finite() { m.current_time.max(0.0) } else { 0.0 },
        duration: if m.duration.is_finite() { m.duration.max(0.0) } else { 0.0 },
        playing: m.playing,
        artwork_url: sanitize_artwork_url(&m.art),
        volume: 1.0,
        source: "browser".to_string(),
        captured_at: now,
    }
}
