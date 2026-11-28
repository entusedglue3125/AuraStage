//! LyricsEngine: fetches and tracks synced lyrics for the current track.

use crate::{fetch::fetch_lyrics, lrc::{parse_lrc, LrcLine}};
use aura_core::track::Track;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{debug, warn};

/// A cached lyrics result keyed by (title, artist, duration).
#[derive(Debug, Clone)]
struct CachedLyrics {
    key: (String, String, u64),
    raw_lrc: String,
    plain_lyrics: Option<String>,
    lyricsfile: Option<String>,
    lines: Vec<LrcLine>,
}

fn has_enhanced_word_tags(raw: &str) -> bool {
    let bytes = raw.as_bytes();
    for (i, &b) in bytes.iter().enumerate() {
        if b == b'<' {
            // Check `<DD:DD.` pattern (enhanced word-level LRC timestamp)
            if i + 7 < bytes.len()
                && bytes[i + 1].is_ascii_digit()
                && bytes[i + 2].is_ascii_digit()
                && bytes[i + 3] == b':'
                && bytes[i + 4].is_ascii_digit()
                && bytes[i + 5].is_ascii_digit()
                && bytes[i + 6] == b'.'
            {
                return true;
            }
        }
    }
    false
}

/// Classify lyrics precision mode (`"word_sync"`, `"line_sync"`, `"plain"`, `"none"`).
#[must_use]
pub fn classify_lyrics_sync_mode(
    lyricsfile: Option<&str>,
    raw_lrc: Option<&str>,
    plain_lyrics: Option<&str>,
    parsed_lines_count: usize,
) -> &'static str {
    if lyricsfile.is_some_and(|s| !s.trim().is_empty()) {
        return "word_sync";
    }
    if let Some(raw) = raw_lrc {
        if has_enhanced_word_tags(raw) {
            return "word_sync";
        }
        if parsed_lines_count > 0 || !raw.trim().is_empty() {
            return "line_sync";
        }
    } else if parsed_lines_count > 0 {
        return "line_sync";
    }
    if plain_lyrics.is_some_and(|s| !s.trim().is_empty()) {
        return "plain";
    }
    "none"
}

/// Engine that fetches and returns the current lyric word for a given position.
pub struct LyricsEngine {
    client: reqwest::Client,
    cache: Arc<RwLock<Option<CachedLyrics>>>,
}

impl LyricsEngine {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("aurastage/0.1 (github.com/aurastage)")
            .timeout(std::time::Duration::from_secs(3))
            .build()
            .unwrap_or_default();
        Self {
            client,
            cache: Arc::new(RwLock::new(None)),
        }
    }

    /// Ensure lyrics for `track` are loaded. No-op if already cached for this track.
    pub async fn load_for(&self, track: &Track) {
        let (Some(title), Some(artist)) = (&track.title, &track.artist) else {
            let mut cache = self.cache.write().await;
            *cache = None;
            return;
        };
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
                    plain_lyrics: fetched.plain_lyrics,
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
                    plain_lyrics: None,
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

    /// Return the classified sync precision of the currently cached lyrics.
    pub async fn sync_mode(&self) -> &'static str {
        let cache = self.cache.read().await;
        match &*cache {
            Some(c) => classify_lyrics_sync_mode(
                c.lyricsfile.as_deref(),
                Some(c.raw_lrc.as_str()),
                c.plain_lyrics.as_deref(),
                c.lines.len(),
            ),
            None => "none",
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_classify_lyrics_sync_mode() {
        assert_eq!(classify_lyrics_sync_mode(Some("words: []"), Some("[00:01.00]Hi"), None, 1), "word_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]<00:01.20>Hi"), None, 1), "word_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]<Chorus> Hello"), None, 1), "line_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]Hello"), None, 1), "line_sync");
        assert_eq!(classify_lyrics_sync_mode(None, None, Some("Plain text"), 0), "plain");
        assert_eq!(classify_lyrics_sync_mode(None, Some(""), None, 0), "none");
    }
}
