//! LyricsEngine: fetches and tracks synced lyrics for the current track.

use crate::{fetch::fetch_lyrics, lrc::{parse_lrc, LrcLine}};
use needle_core::track::Track;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{debug, warn};

/// A cached lyrics result keyed by (title, artist, duration).
#[derive(Debug, Clone)]
struct CachedLyrics {
    key: (String, String, u64),
    raw_lrc: String,
    lyricsfile: Option<String>,
    lines: Vec<LrcLine>,
}

/// Engine that fetches and returns the current lyric word for a given position.
pub struct LyricsEngine {
    client: reqwest::Client,
    cache: Arc<RwLock<Option<CachedLyrics>>>,
}

impl LyricsEngine {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("needle-linux/0.1 (github.com/needle-linux)")
            .build()
            .unwrap_or_default();
        Self {
            client,
            cache: Arc::new(RwLock::new(None)),
        }
    }

    /// Ensure lyrics for `track` are loaded. No-op if already cached for this track.
    pub async fn load_for(&self, track: &Track) {
        let Some(title) = &track.title else { return };
        let Some(artist) = &track.artist else { return };
        let key = (title.clone(), artist.clone(), 0u64);

        {
            let cache = self.cache.read().await;
            if let Some(c) = &*cache {
                if c.key.0 == *title && c.key.1 == *artist {
                    return; // already loaded
                }
            }
        }

        // Fetch new lyrics.
        match fetch_lyrics(&self.client, title, artist, track.duration).await {
            Ok(Some(fetched)) => {
                let raw_lrc = fetched.synced_lyrics.unwrap_or_default();
                let lines = parse_lrc(&raw_lrc);
                debug!(count = lines.len(), has_file = fetched.lyricsfile.is_some(), "Lyrics loaded");
                let mut cache = self.cache.write().await;
                *cache = Some(CachedLyrics {
                    key,
                    raw_lrc,
                    lyricsfile: fetched.lyricsfile,
                    lines,
                });
            }
            Ok(None) => {
                debug!("No lyrics found");
                let mut cache = self.cache.write().await;
                *cache = Some(CachedLyrics {
                    key,
                    raw_lrc: String::new(),
                    lyricsfile: None,
                    lines: vec![],
                });
            }
            Err(e) => {
                warn!("Lyrics fetch error: {e}");
            }
        }
    }

    /// Return the raw LRC string if available.
    pub async fn raw_lrc(&self) -> Option<String> {
        let cache = self.cache.read().await;
        Some(cache.as_ref()?.raw_lrc.clone())
    }

    /// Return the raw word-sync lyricsfile YAML if available.
    pub async fn lyricsfile(&self) -> Option<String> {
        let cache = self.cache.read().await;
        cache.as_ref()?.lyricsfile.clone()
    }

    /// Return the current lyric line for a given playback position.
    pub async fn current_line(&self, position: f64) -> Option<String> {
        let cache = self.cache.read().await;
        let lines = &cache.as_ref()?.lines;
        if lines.is_empty() || position < lines[0].time {
            return None;
        }
        // Binary search for the last line whose time <= position
        let idx = lines.partition_point(|l| l.time <= position);
        let idx = idx.saturating_sub(1);
        Some(lines[idx].text.clone())
    }
}

impl Default for LyricsEngine {
    fn default() -> Self {
        Self::new()
    }
}
