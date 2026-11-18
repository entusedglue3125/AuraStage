//! Fetch lyrics from lrclib.net.

use anyhow::{anyhow, Result};
use serde::Deserialize;
use tracing::debug;

const LRCLIB_BASE: &str = "https://lrclib.net";

#[derive(Debug, Deserialize, Clone)]
pub struct LrclibResponse {
    #[serde(rename = "syncedLyrics")]
    pub synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    pub plain_lyrics: Option<String>,
    #[serde(rename = "hasWordSync")]
    pub has_word_sync: Option<bool>,
    pub lyricsfile: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct FetchedLyrics {
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub lyricsfile: Option<String>,
}

/// Fetch synced LRC lyrics and word-sync lyricsfile from lrclib.net.
pub async fn fetch_lyrics(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: f64,
) -> Result<Option<FetchedLyrics>> {
    let dur_round = duration.round() as u64;

    // 1. Try exact match if duration > 0
    if dur_round > 0 {
        let url = format!(
            "{}/api/get?artist_name={}&track_name={}&duration={}",
            LRCLIB_BASE,
            urlencoding(artist),
            urlencoding(title),
            dur_round,
        );
        debug!(url = %url, "Fetching lyrics via /api/get");
        if let Ok(resp) = client.get(&url).send().await {
            if resp.status().is_success() {
                if let Ok(data) = resp.json::<LrclibResponse>().await {
                    let has_synced = data.synced_lyrics.as_ref().map(|s| !s.is_empty()).unwrap_or(false);
                    let has_file = data.lyricsfile.as_ref().map(|s| !s.is_empty()).unwrap_or(false);
                    if has_synced || has_file {
                        return Ok(Some(FetchedLyrics {
                            synced_lyrics: data.synced_lyrics,
                            plain_lyrics: data.plain_lyrics,
                            lyricsfile: data.lyricsfile,
                        }));
                    }
                }
            }
        }
    }

    // 2. Fallback to /api/search?track_name=...&artist_name=...
    let search_url = format!(
        "{}/api/search?track_name={}&artist_name={}",
        LRCLIB_BASE,
        urlencoding(title),
        urlencoding(artist),
    );
    debug!(url = %search_url, "Searching lyrics via /api/search");
    if let Ok(resp) = client.get(&search_url).send().await {
        if resp.status().is_success() {
            if let Ok(list) = resp.json::<Vec<LrclibResponse>>().await {
                for item in list {
                    let has_synced = item.synced_lyrics.as_ref().map(|s| !s.is_empty()).unwrap_or(false);
                    let has_file = item.lyricsfile.as_ref().map(|s| !s.is_empty()).unwrap_or(false);
                    if has_synced || has_file {
                        return Ok(Some(FetchedLyrics {
                            synced_lyrics: item.synced_lyrics,
                            plain_lyrics: item.plain_lyrics,
                            lyricsfile: item.lyricsfile,
                        }));
                    }
                }
            }
        }
    }

    Ok(None)
}

fn urlencoding(s: &str) -> String {
    s.chars()
        .flat_map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' || c == '~' {
                vec![c]
            } else {
                format!("%{:02X}", c as u32).chars().collect()
            }
        })
        .collect()
}
