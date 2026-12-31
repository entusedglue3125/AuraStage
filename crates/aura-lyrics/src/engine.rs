//! LyricsEngine: fetches and tracks synced lyrics and browser captions for the current track.

use crate::{
    fetch::{fetch_lyrics_with_base, FetchedLyrics},
    lrc::{captions_to_lrc_and_wordsync, parse_lrc, LrcLine, WordsyncLine},
};
use aura_core::{ipc::BrowserCaptionTrack, track::Track};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::sync::RwLock;
use tracing::{debug, warn};

const LRCLIB_BASE: &str = "https://lrclib.net";
const OFFLINE_RETRY_COOLDOWN: Duration = Duration::from_secs(15);

#[derive(Debug, Clone, PartialEq, Eq)]
struct CaptionSignature {
    cue_count: usize,
    label: String,
    source: String,
    first_cue_start_ms: u64,
    last_cue_start_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct CacheKey {
    title: String,
    artist: String,
    duration_round: u64,
    video_id: String,
    sync_mode_pref: String,
    is_music: bool,
    caption_sig: Option<CaptionSignature>,
}

/// A cached lyrics result keyed by track identity, sync mode preference, and caption signature.
#[derive(Debug, Clone)]
struct CachedLyrics {
    key: CacheKey,
    raw_lrc: String,
    lyricsfile: Option<String>,
    wordsync_lines: Vec<WordsyncLine>,
    lines: Vec<LrcLine>,
    lyrics_sync_mode: &'static str,
    lyrics_source: &'static str,
    caption_label: Option<String>,
    /// When set, this cache entry was produced by a transient network/offline error
    /// and should expire once `Instant::now() >= retry_after`.
    retry_after: Option<Instant>,
}

fn caption_signature(track: Option<&BrowserCaptionTrack>) -> Option<CaptionSignature> {
    let t = track?;
    Some(CaptionSignature {
        cue_count: t.cues.len(),
        label: t.label.clone(),
        source: t.source.clone(),
        first_cue_start_ms: t.cues.first().map(|c| c.start_ms).unwrap_or(0),
        last_cue_start_ms: t.cues.last().map(|c| c.start_ms).unwrap_or(0),
    })
}

fn has_usable_captions(track: Option<&BrowserCaptionTrack>) -> bool {
    track.is_some_and(|t| t.cues.iter().any(|c| !c.text.trim().is_empty()))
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

fn cached_from_captions(key: CacheKey, cap: &BrowserCaptionTrack) -> CachedLyrics {
    let (raw_lrc, wordsync_lines, mode) = captions_to_lrc_and_wordsync(cap);
    let lines = parse_lrc(&raw_lrc);
    let source = if cap.source == "ytmusic_lyrics" {
        "ytmusic_lyrics"
    } else {
        "youtube_captions"
    };
    let label = if cap.label.trim().is_empty() {
        None
    } else {
        Some(cap.label.clone())
    };
    CachedLyrics {
        key,
        raw_lrc,
        lyricsfile: None,
        wordsync_lines,
        lines,
        lyrics_sync_mode: mode,
        lyrics_source: source,
        caption_label: label,
        retry_after: None,
    }
}

fn cached_from_lrclib(key: CacheKey, fetched: FetchedLyrics) -> CachedLyrics {
    let raw_lrc = fetched.synced_lyrics.unwrap_or_default();
    let lines = parse_lrc(&raw_lrc);
    let lyrics_sync_mode = classify_lyrics_sync_mode(
        fetched.lyricsfile.as_deref(),
        Some(raw_lrc.as_str()),
        fetched.plain_lyrics.as_deref(),
        lines.len(),
    );
    debug!(
        count = lines.len(),
        has_file = fetched.lyricsfile.is_some(),
        "Lyrics loaded from LRCLIB"
    );
    CachedLyrics {
        key,
        raw_lrc,
        lyricsfile: fetched.lyricsfile,
        wordsync_lines: Vec::new(),
        lines,
        lyrics_sync_mode,
        lyrics_source: "lrclib",
        caption_label: None,
        retry_after: None,
    }
}

fn cached_empty(key: CacheKey, retry_after: Option<Instant>) -> CachedLyrics {
    CachedLyrics {
        key,
        raw_lrc: String::new(),
        lyricsfile: None,
        wordsync_lines: Vec::new(),
        lines: Vec::new(),
        lyrics_sync_mode: "none",
        lyrics_source: "none",
        caption_label: None,
        retry_after,
    }
}

fn duration_matches(fetched_duration: Option<f64>, track_duration: f64) -> bool {
    match fetched_duration {
        None => true,
        Some(_) if !track_duration.is_finite() || track_duration <= 0.0 => true,
        Some(d) if !d.is_finite() => true,
        Some(d) => (d - track_duration).abs() <= 10.0,
    }
}

/// Engine that fetches and returns the current lyric line and word-sync data for a given position.
pub struct LyricsEngine {
    client: reqwest::Client,
    base_url: String,
    cache: Arc<RwLock<Option<CachedLyrics>>>,
    generation: AtomicU64,
    retry_cooldown: Duration,
}

impl LyricsEngine {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("aurastage/0.1 (github.com/aurastage)")
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap_or_default();
        Self {
            client,
            base_url: LRCLIB_BASE.to_string(),
            cache: Arc::new(RwLock::new(None)),
            generation: AtomicU64::new(0),
            retry_cooldown: OFFLINE_RETRY_COOLDOWN,
        }
    }

    #[cfg(test)]
    pub(crate) fn with_base_url(base_url: String) -> Self {
        Self::with_base_url_and_cooldown(base_url, OFFLINE_RETRY_COOLDOWN)
    }

    #[cfg(test)]
    pub(crate) fn with_base_url_and_cooldown(base_url: String, retry_cooldown: Duration) -> Self {
        let client = reqwest::Client::builder()
            .user_agent("aurastage-test/0.1")
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(2))
            .build()
            .unwrap_or_default();
        Self {
            client,
            base_url,
            cache: Arc::new(RwLock::new(None)),
            generation: AtomicU64::new(0),
            retry_cooldown,
        }
    }

    /// Ensure lyrics for `track` are loaded. No-op if already cached for this track.
    pub async fn load_for(&self, track: &Track) {
        self.load_for_with_browser(track, None, true, "auto").await;
    }

    /// Ensure lyrics/captions for `track` are loaded according to `sync_mode_pref`
    /// (`"auto"`, `"captions_first"`, or `"lyrics_first"`).
    pub async fn load_for_with_browser(
        &self,
        track: &Track,
        browser_captions: Option<&BrowserCaptionTrack>,
        is_music: bool,
        sync_mode_pref: &str,
    ) {
        let Some(title) = track.title.as_deref().filter(|s| !s.trim().is_empty()) else {
            let mut cache = self.cache.write().await;
            *cache = None;
            return;
        };
        let artist = match track.artist.as_deref() {
            Some(a) => a,
            None if track.source.starts_with("browser:") || browser_captions.is_some() => "",
            None => {
                let mut cache = self.cache.write().await;
                *cache = None;
                return;
            }
        };

        let mode = match sync_mode_pref {
            "captions_first" => "captions_first",
            "lyrics_first" => "lyrics_first",
            _ => "auto",
        };
        let duration_round = if track.duration.is_finite() && track.duration > 0.0 {
            track.duration.round() as u64
        } else {
            0
        };
        let video_id = browser_captions
            .map(|c| c.video_id.clone())
            .unwrap_or_default();
        let key = CacheKey {
            title: title.to_string(),
            artist: artist.to_string(),
            duration_round,
            video_id,
            sync_mode_pref: mode.to_string(),
            is_music,
            caption_sig: caption_signature(browser_captions),
        };

        {
            let cache = self.cache.read().await;
            if let Some(c) = &*cache {
                if c.key == key {
                    let expired = c.retry_after.is_some_and(|until| Instant::now() >= until);
                    if !expired {
                        return;
                    }
                }
            }
        }

        // Bump generation so an older in-flight HTTP fetch cannot overwrite a newer track/caption load.
        let req_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;

        let captions_opt = if has_usable_captions(browser_captions) {
            browser_captions
        } else {
            None
        };

        let resolved: CachedLyrics = match mode {
            "captions_first" => {
                if let Some(cap) = captions_opt {
                    cached_from_captions(key, cap)
                } else {
                    self.fetch_cached(key, title, artist, track.duration).await
                }
            }
            "lyrics_first" => match fetch_lyrics_with_base(
                &self.client,
                &self.base_url,
                title,
                artist,
                track.duration,
            )
            .await
            {
                Ok(Some(fetched)) => cached_from_lrclib(key, fetched),
                Ok(None) => {
                    if let Some(cap) = captions_opt {
                        cached_from_captions(key, cap)
                    } else {
                        cached_empty(key, None)
                    }
                }
                Err(e) => {
                    warn!("Lyrics fetch error: {e}");
                    if let Some(cap) = captions_opt {
                        let mut entry = cached_from_captions(key, cap);
                        entry.retry_after = Some(Instant::now() + self.retry_cooldown);
                        entry
                    } else {
                        cached_empty(key, Some(Instant::now() + self.retry_cooldown))
                    }
                }
            },
            _ => {
                // "auto"
                if let Some(cap) = captions_opt {
                    if cap.source == "ytmusic_lyrics" {
                        if self.generation.load(Ordering::SeqCst) == req_gen {
                            let mut cache = self.cache.write().await;
                            *cache = Some(cached_from_captions(key, cap));
                        }
                        return;
                    }
                }

                if track.source.starts_with("browser:") {
                    if is_music {
                        match fetch_lyrics_with_base(
                            &self.client,
                            &self.base_url,
                            title,
                            artist,
                            track.duration,
                        )
                        .await
                        {
                            Ok(Some(fetched)) => {
                                if captions_opt.is_none()
                                    || duration_matches(fetched.duration, track.duration)
                                {
                                    cached_from_lrclib(key, fetched)
                                } else if let Some(cap) = captions_opt {
                                    cached_from_captions(key, cap)
                                } else {
                                    cached_empty(key, None)
                                }
                            }
                            Ok(None) => {
                                if let Some(cap) = captions_opt {
                                    cached_from_captions(key, cap)
                                } else {
                                    debug!("No lyrics or captions found");
                                    cached_empty(key, None)
                                }
                            }
                            Err(e) => {
                                warn!("Lyrics fetch error: {e}");
                                if let Some(cap) = captions_opt {
                                    let mut entry = cached_from_captions(key, cap);
                                    entry.retry_after = Some(Instant::now() + self.retry_cooldown);
                                    entry
                                } else {
                                    cached_empty(key, Some(Instant::now() + self.retry_cooldown))
                                }
                            }
                        }
                    } else if let Some(cap) = captions_opt {
                        cached_from_captions(key, cap)
                    } else {
                        self.fetch_cached(key, title, artist, track.duration).await
                    }
                } else {
                    self.fetch_cached(key, title, artist, track.duration).await
                }
            }
        };

        if self.generation.load(Ordering::SeqCst) == req_gen {
            let mut cache = self.cache.write().await;
            *cache = Some(resolved);
        }
    }

    async fn fetch_cached(
        &self,
        key: CacheKey,
        title: &str,
        artist: &str,
        duration: f64,
    ) -> CachedLyrics {
        match fetch_lyrics_with_base(&self.client, &self.base_url, title, artist, duration).await {
            Ok(Some(fetched)) => cached_from_lrclib(key, fetched),
            Ok(None) => {
                debug!("No lyrics found");
                cached_empty(key, None)
            }
            Err(e) => {
                warn!("Lyrics fetch error: {e}");
                cached_empty(key, Some(Instant::now() + self.retry_cooldown))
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

    /// Return structured word-sync lines when populated from browser captions.
    pub async fn wordsync_lines(&self) -> Vec<WordsyncLine> {
        let cache = self.cache.read().await;
        cache
            .as_ref()
            .map(|c| c.wordsync_lines.clone())
            .unwrap_or_default()
    }

    /// Return the classified sync precision of the currently cached lyrics.
    pub async fn sync_mode(&self) -> &'static str {
        let cache = self.cache.read().await;
        cache.as_ref().map(|c| c.lyrics_sync_mode).unwrap_or("none")
    }

    /// Return the active lyrics source (`"lrclib"`, `"youtube_captions"`, `"ytmusic_lyrics"`, `"none"`).
    pub async fn lyrics_source(&self) -> &'static str {
        let cache = self.cache.read().await;
        cache.as_ref().map(|c| c.lyrics_source).unwrap_or("none")
    }

    /// Return the active browser caption track label, if any.
    pub async fn caption_label(&self) -> Option<String> {
        let cache = self.cache.read().await;
        cache.as_ref()?.caption_label.clone()
    }

    /// Return the current lyric line for a given playback position.
    pub async fn current_line(&self, position: f64) -> Option<String> {
        if !position.is_finite() {
            return None;
        }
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
    use aura_core::ipc::{CaptionCue, CaptionWord};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    async fn spawn_mock_lrclib(body: String) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_bg = hits.clone();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                hits_bg.fetch_add(1, Ordering::SeqCst);
                let mut buf = [0u8; 2048];
                let _ = sock.read(&mut buf).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        });
        (format!("http://{addr}"), hits)
    }

    fn sample_captions(video_id: &str, source: &str, label: &str) -> BrowserCaptionTrack {
        BrowserCaptionTrack {
            video_id: video_id.into(),
            language: "en".into(),
            label: label.into(),
            is_auto_generated: false,
            source: source.into(),
            cues: vec![CaptionCue {
                start_ms: 1000,
                end_ms: 3000,
                text: "Caption hello world".into(),
                words: vec![
                    CaptionWord { text: "Caption".into(), start_ms: 1000, end_ms: 1500 },
                    CaptionWord { text: "hello".into(), start_ms: 1500, end_ms: 2100 },
                    CaptionWord { text: "world".into(), start_ms: 2100, end_ms: 3000 },
                ],
            }],
        }
    }

    fn browser_track(duration: f64) -> Track {
        Track {
            title: Some("Blinding Lights".into()),
            artist: Some("The Weeknd".into()),
            duration,
            playing: true,
            source: "browser:www.youtube.com".into(),
            ..Default::default()
        }
    }

    #[test]
    fn test_classify_lyrics_sync_mode() {
        assert_eq!(classify_lyrics_sync_mode(Some("words: []"), Some("[00:01.00]Hi"), None, 1), "word_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]<00:01.20>Hi"), None, 1), "word_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]<Chorus> Hello"), None, 1), "line_sync");
        assert_eq!(classify_lyrics_sync_mode(None, Some("[00:01.00]Hello"), None, 1), "line_sync");
        assert_eq!(classify_lyrics_sync_mode(None, None, Some("Plain text"), 0), "plain");
        assert_eq!(classify_lyrics_sync_mode(None, Some(""), None, 0), "none");
    }

    #[tokio::test]
    async fn auto_uses_captions_when_lrclib_duration_mismatch_exceeds_10s() {
        let body = r#"{"syncedLyrics":"[00:01.00]LRCLIB line","duration":200.0}"#.to_string();
        let (base_url, _) = spawn_mock_lrclib(body).await;
        let engine = LyricsEngine::with_base_url(base_url);
        let caps = sample_captions("vid1", "youtube_captions", "English");

        // Diff = 15s (> 10s) -> prefer captions
        engine
            .load_for_with_browser(&browser_track(215.0), Some(&caps), true, "auto")
            .await;
        assert_eq!(engine.lyrics_source().await, "youtube_captions");
        assert_eq!(engine.sync_mode().await, "word_sync");
        assert_eq!(engine.caption_label().await.as_deref(), Some("English"));
        assert_eq!(engine.wordsync_lines().await.len(), 1);

        // Diff = 8s (<= 10s) -> prefer LRCLIB
        engine
            .load_for_with_browser(&browser_track(208.0), Some(&caps), true, "auto")
            .await;
        assert_eq!(engine.lyrics_source().await, "lrclib");
        assert_eq!(engine.sync_mode().await, "line_sync");
        assert_eq!(engine.caption_label().await, None);
        assert!(engine.wordsync_lines().await.is_empty());
    }

    #[tokio::test]
    async fn respects_captions_first_lyrics_first_and_ytmusic_lyrics() {
        let body = r#"{"syncedLyrics":"[00:01.00]LRCLIB line","duration":200.0}"#.to_string();
        let (base_url, hits) = spawn_mock_lrclib(body).await;
        let engine = LyricsEngine::with_base_url(base_url);
        let caps = sample_captions("vid2", "youtube_captions", "English CC");

        engine
            .load_for_with_browser(&browser_track(200.0), Some(&caps), true, "captions_first")
            .await;
        assert_eq!(engine.lyrics_source().await, "youtube_captions");
        assert_eq!(hits.load(Ordering::SeqCst), 0);

        engine
            .load_for_with_browser(&browser_track(200.0), Some(&caps), true, "lyrics_first")
            .await;
        assert_eq!(engine.lyrics_source().await, "lrclib");
        assert!(hits.load(Ordering::SeqCst) >= 1);

        let ytm = sample_captions("vid2", "ytmusic_lyrics", "YT Music Lyrics");
        engine
            .load_for_with_browser(&browser_track(200.0), Some(&ytm), true, "auto")
            .await;
        assert_eq!(engine.lyrics_source().await, "ytmusic_lyrics");
        assert_eq!(engine.caption_label().await.as_deref(), Some("YT Music Lyrics"));
    }

    #[tokio::test]
    async fn invalidates_cache_when_captions_arrive_or_change() {
        let body = r#"{"syncedLyrics":"[00:01.00]LRCLIB line","duration":200.0}"#.to_string();
        let (base_url, _) = spawn_mock_lrclib(body).await;
        let engine = LyricsEngine::with_base_url(base_url);
        let track = browser_track(220.0);

        // First load without captions -> falls back to LRCLIB
        engine.load_for_with_browser(&track, None, true, "auto").await;
        assert_eq!(engine.lyrics_source().await, "lrclib");

        // Captions arrive later for same track -> cache invalidates immediately
        let caps = sample_captions("vid3", "youtube_captions", "English");
        engine
            .load_for_with_browser(&track, Some(&caps), true, "auto")
            .await;
        assert_eq!(engine.lyrics_source().await, "youtube_captions");
        assert_eq!(engine.caption_label().await.as_deref(), Some("English"));

        // Updated caption track (different cue count) -> cache invalidates immediately
        let mut caps2 = caps.clone();
        caps2.label = "Spanish".into();
        caps2.cues.push(CaptionCue {
            start_ms: 4000,
            end_ms: 6000,
            text: "Hola mundo".into(),
            words: vec![],
        });
        engine
            .load_for_with_browser(&track, Some(&caps2), true, "auto")
            .await;
        assert_eq!(engine.caption_label().await.as_deref(), Some("Spanish"));
    }

    #[tokio::test]
    async fn offline_error_clears_stale_track_and_retries_after_cooldown() {
        use std::sync::atomic::AtomicBool;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let fail_mode = Arc::new(AtomicBool::new(false));
        let fail_bg = fail_mode.clone();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = [0u8; 2048];
                let _ = sock.read(&mut buf).await;
                let resp = if fail_bg.load(Ordering::SeqCst) {
                    "HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                        .to_string()
                } else {
                    let body = r#"{"syncedLyrics":"[00:01.00]Recovered line","duration":200.0}"#;
                    format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    )
                };
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        });

        let engine = LyricsEngine::with_base_url_and_cooldown(
            format!("http://{addr}"),
            Duration::from_millis(40),
        );

        let track_a = Track {
            title: Some("Song A".into()),
            artist: Some("Artist A".into()),
            duration: 200.0,
            playing: true,
            source: "music".into(),
            ..Default::default()
        };
        engine.load_for(&track_a).await;
        assert_eq!(engine.lyrics_source().await, "lrclib");
        assert_eq!(engine.current_line(f64::NAN).await, None);

        // Go offline and switch to Song B: must NOT keep showing Song A's lyrics.
        fail_mode.store(true, Ordering::SeqCst);
        let track_b = Track {
            title: Some("Song B".into()),
            artist: Some("Artist B".into()),
            duration: 200.0,
            playing: true,
            source: "music".into(),
            ..Default::default()
        };
        engine.load_for(&track_b).await;
        assert_eq!(engine.lyrics_source().await, "none");

        // Come back online and wait past cooldown -> Song B recovers automatically.
        fail_mode.store(false, Ordering::SeqCst);
        tokio::time::sleep(Duration::from_millis(60)).await;
        engine.load_for(&track_b).await;
        assert_eq!(engine.lyrics_source().await, "lrclib");
        assert_eq!(
            engine.current_line(2.0).await.as_deref(),
            Some("Recovered line")
        );
    }
}
