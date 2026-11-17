//! Fetch lyrics from lrclib.net.

use anyhow::{anyhow, Result};
use serde::Deserialize;
use tracing::debug;

const LRCLIB_BASE: &str = "https://lrclib.net";

#[derive(Debug, Deserialize)]
pub struct LrclibResponse {
    #[serde(rename = "syncedLyrics")]
    pub synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    pub plain_lyrics: Option<String>,
}

/// Fetch synced LRC lyrics, falling back to plain lyrics or search query if no synced version is available.
pub async fn fetch_lyrics(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: f64,
) -> Result<Option<String>> {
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
                    if let Some(synced) = data.synced_lyrics.filter(|s| !s.is_empty()) {
                        return Ok(Some(synced));
                    }
                    if let Some(plain) = data.plain_lyrics.filter(|s| !s.is_empty()) {
                        return Ok(Some(plain));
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
                    if let Some(synced) = item.synced_lyrics.filter(|s| !s.is_empty()) {
                        return Ok(Some(synced));
                    }
                    if let Some(plain) = item.plain_lyrics.filter(|s| !s.is_empty()) {
                        return Ok(Some(plain));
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
