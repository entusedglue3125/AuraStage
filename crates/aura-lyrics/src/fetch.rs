//! Fetch lyrics from lrclib.net.

use crate::sanitize::sanitize_youtube_metadata;
use anyhow::Result;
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
    #[serde(default)]
    pub duration: Option<f64>,
}

#[derive(Debug, Clone, Default)]
pub struct FetchedLyrics {
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub lyricsfile: Option<String>,
    pub duration: Option<f64>,
}

fn is_synced_response(item: &LrclibResponse) -> bool {
    let has_synced = item.synced_lyrics.as_ref().is_some_and(|s| !s.is_empty());
    let has_file = item.lyricsfile.as_ref().is_some_and(|s| !s.is_empty());
    has_synced || has_file
}

fn has_word_sync_data(item: &LrclibResponse) -> bool {
    item.lyricsfile.as_ref().is_some_and(|s| !s.trim().is_empty())
        || item.has_word_sync.unwrap_or(false)
}

fn into_fetched(item: LrclibResponse) -> FetchedLyrics {
    FetchedLyrics {
        synced_lyrics: item.synced_lyrics,
        plain_lyrics: item.plain_lyrics,
        lyricsfile: item.lyricsfile,
        duration: item.duration,
    }
}

/// Choose the best synced candidate: closest duration match when `target_duration > 0`,
/// preferring `lyricsfile`/word-sync when durations tie within 3 seconds.
pub(crate) fn select_best_synced_result(
    list: Vec<LrclibResponse>,
    target_duration: f64,
) -> Option<FetchedLyrics> {
    let candidates: Vec<LrclibResponse> = list.into_iter().filter(is_synced_response).collect();
    if candidates.is_empty() {
        return None;
    }

    if target_duration.is_finite() && target_duration > 0.0 {
        let best_diff = candidates
            .iter()
            .filter_map(|item| item.duration.filter(|d| d.is_finite()))
            .map(|d| (d - target_duration).abs())
            .fold(f64::INFINITY, f64::min);

        let mut best: Option<(bool, f64, LrclibResponse)> = None;
        for item in candidates {
            let diff = item
                .duration
                .filter(|d| d.is_finite())
                .map(|d| (d - target_duration).abs())
                .unwrap_or(f64::INFINITY);
            let within_window = if best_diff.is_finite() {
                diff.is_finite() && diff <= best_diff + 3.0
            } else {
                true
            };
            if !within_window {
                continue;
            }
            let word_sync = has_word_sync_data(&item);
            let replace = match &best {
                None => true,
                Some((best_ws, best_item_diff, _)) => {
                    (word_sync && !*best_ws) || (word_sync == *best_ws && diff < *best_item_diff)
                }
            };
            if replace {
                best = Some((word_sync, diff, item));
            }
        }
        best.map(|(_, _, item)| into_fetched(item))
    } else {
        let best = candidates
            .iter()
            .position(has_word_sync_data)
            .unwrap_or(0);
        candidates.into_iter().nth(best).map(into_fetched)
    }
}

/// Fetch synced LRC lyrics and word-sync lyricsfile from lrclib.net.
pub async fn fetch_lyrics(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: f64,
) -> Result<Option<FetchedLyrics>> {
    fetch_lyrics_with_base(client, LRCLIB_BASE, title, artist, duration).await
}

pub(crate) async fn fetch_lyrics_with_base(
    client: &reqwest::Client,
    base_url: &str,
    title: &str,
    artist: &str,
    duration: f64,
) -> Result<Option<FetchedLyrics>> {
    let (clean_title, clean_artist) = sanitize_youtube_metadata(title, artist);
    let dur_round = if duration.is_finite() && duration > 0.0 {
        duration.round() as u64
    } else {
        0
    };

    let mut any_http_reachable = false;
    let mut last_err: Option<anyhow::Error> = None;

    // 1. Try exact match with sanitized metadata if duration > 0
    if dur_round > 0 && !clean_title.is_empty() && !clean_artist.is_empty() {
        let url = format!(
            "{}/api/get?artist_name={}&track_name={}&duration={}",
            base_url,
            urlencoding(&clean_artist),
            urlencoding(&clean_title),
            dur_round,
        );
        debug!(url = %url, "Fetching lyrics via /api/get");
        match client.get(&url).send().await {
            Ok(resp) => {
                let status = resp.status();
                if status.is_success() {
                    any_http_reachable = true;
                    if let Ok(data) = resp.json::<LrclibResponse>().await {
                        if is_synced_response(&data) {
                            return Ok(Some(into_fetched(data)));
                        }
                    }
                } else if status.is_client_error() {
                    any_http_reachable = true;
                } else {
                    last_err = Some(anyhow::anyhow!("LRCLIB /api/get HTTP {status}"));
                }
            }
            Err(e) => {
                last_err = Some(e.into());
            }
        }
    }

    // 2. Fallback to /api/search with sanitized metadata
    match search_lyrics(client, base_url, &clean_title, &clean_artist, duration).await {
        Ok(Some(found)) => return Ok(Some(found)),
        Ok(None) => any_http_reachable = true,
        Err(e) => last_err = Some(e),
    }

    // 3. If sanitization changed title or artist, retry /api/search with raw values
    if clean_title != title || clean_artist != artist {
        match search_lyrics(client, base_url, title, artist, duration).await {
            Ok(Some(found)) => return Ok(Some(found)),
            Ok(None) => any_http_reachable = true,
            Err(e) => last_err = Some(e),
        }
    }

    if !any_http_reachable {
        if let Some(err) = last_err {
            return Err(err);
        }
    }

    Ok(None)
}

async fn search_lyrics(
    client: &reqwest::Client,
    base_url: &str,
    title: &str,
    artist: &str,
    duration: f64,
) -> Result<Option<FetchedLyrics>> {
    let search_url = format!(
        "{}/api/search?track_name={}&artist_name={}",
        base_url,
        urlencoding(title),
        urlencoding(artist),
    );
    debug!(url = %search_url, "Searching lyrics via /api/search");
    let resp = client.get(&search_url).send().await?;
    let status = resp.status();
    if status.is_server_error() {
        return Err(anyhow::anyhow!("LRCLIB /api/search HTTP {status}"));
    }
    if !status.is_success() {
        return Ok(None);
    }
    let list = resp.json::<Vec<LrclibResponse>>().await?;
    Ok(select_best_synced_result(list, duration))
}

fn urlencoding(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_resp(synced: &str, lyricsfile: Option<&str>, duration: Option<f64>) -> LrclibResponse {
        LrclibResponse {
            synced_lyrics: Some(synced.to_string()),
            plain_lyrics: None,
            has_word_sync: None,
            lyricsfile: lyricsfile.map(|s| s.to_string()),
            duration,
        }
    }

    #[test]
    fn urlencoding_encodes_utf8_bytes() {
        assert_eq!(urlencoding("Blinding Lights"), "Blinding%20Lights");
        assert_eq!(urlencoding("a-b_c.d~e"), "a-b_c.d~e");
        assert_eq!(urlencoding("café"), "caf%C3%A9");
        assert_eq!(urlencoding("東京"), "%E6%9D%B1%E4%BA%AC");
        assert_eq!(urlencoding("A&B=C"), "A%26B%3DC");
    }

    #[test]
    fn select_best_synced_result_prefers_duration_and_wordsync_tiebreak() {
        // Word-sync within 3s of closest duration beats line-sync.
        let candidates = vec![
            mk_resp("[00:01.00]close line", None, Some(200.5)),
            mk_resp("[00:01.00]near word", Some("words: []"), Some(203.0)),
            mk_resp("[00:01.00]far word", Some("words: []"), Some(240.0)),
        ];
        let picked = select_best_synced_result(candidates, 200.0).unwrap();
        assert_eq!(picked.synced_lyrics.as_deref(), Some("[00:01.00]near word"));

        // Word-sync farther than 3s from closest does NOT beat close line-sync.
        let candidates2 = vec![
            mk_resp("[00:01.00]close line", None, Some(200.0)),
            mk_resp("[00:01.00]far word", Some("words: []"), Some(204.0)),
        ];
        let picked2 = select_best_synced_result(candidates2, 200.0).unwrap();
        assert_eq!(picked2.synced_lyrics.as_deref(), Some("[00:01.00]close line"));

        // When target duration <= 0, prefers word-sync.
        let candidates3 = vec![
            mk_resp("[00:01.00]line first", None, Some(200.0)),
            mk_resp("[00:01.00]word second", Some("words: []"), Some(210.0)),
        ];
        let picked3 = select_best_synced_result(candidates3, 0.0).unwrap();
        assert_eq!(picked3.synced_lyrics.as_deref(), Some("[00:01.00]word second"));
    }
}
