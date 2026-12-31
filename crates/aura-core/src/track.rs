//! Track: the canonical now-playing data model.

use serde::{Deserialize, Serialize};

fn default_volume() -> f64 {
    1.0
}

/// Validate and normalize an artwork URL, allowing only `https://`, `http://`,
/// and safe raster `data:image/` URIs (rejecting `javascript:`, `file:`, SVG, and control chars).
#[must_use]
pub fn sanitize_artwork_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2_097_152 {
        return None;
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("https://") || lower.starts_with("http://") {
        return Some(trimmed.to_string());
    }
    if let Some(rest) = lower.strip_prefix("data:image/") {
        let safe_raster = rest.starts_with("png;")
            || rest.starts_with("jpeg;")
            || rest.starts_with("jpg;")
            || rest.starts_with("webp;")
            || rest.starts_with("gif;")
            || rest.starts_with("avif;");
        if safe_raster {
            return Some(trimmed.to_string());
        }
    }
    None
}

/// A snapshot of what is currently playing. All fields are optional because
/// a player may be known but paused with no metadata yet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Track {
    /// Song title.
    pub title: Option<String>,
    /// Artist name.
    pub artist: Option<String>,
    /// Album name.
    pub album: Option<String>,
    /// Playback position in seconds.
    pub position: f64,
    /// Total duration in seconds (0 if unknown).
    pub duration: f64,
    /// Whether the player is actively playing.
    pub playing: bool,
    /// URL or data-URI of the album artwork (may be empty).
    pub artwork_url: Option<String>,
    /// Normalized player volume [0.0, 1.0].
    #[serde(default = "default_volume")]
    pub volume: f64,
    /// Source identifier (e.g. "spotify", "mpris:rhythmbox", "browser").
    pub source: String,
    /// Monotonic timestamp when this snapshot was taken (seconds since epoch).
    pub captured_at: f64,
}

impl Default for Track {
    fn default() -> Self {
        Self {
            title: None,
            artist: None,
            album: None,
            position: 0.0,
            duration: 0.0,
            playing: false,
            artwork_url: None,
            volume: 1.0,
            source: String::new(),
            captured_at: 0.0,
        }
    }
}

impl Track {
    /// True if there is meaningful content to display.
    #[must_use]
    pub fn has_content(&self) -> bool {
        self.title.is_some() || self.artist.is_some()
    }

    /// Estimated current position accounting for elapsed real time since capture.
    #[must_use]
    pub fn live_position(&self, now: f64) -> f64 {
        let base = if self.position.is_finite() {
            self.position.max(0.0)
        } else {
            0.0
        };
        if !self.playing || self.captured_at <= 0.0 || !self.captured_at.is_finite() || !now.is_finite() {
            return if self.duration > 0.0 && self.duration.is_finite() {
                base.min(self.duration)
            } else {
                base
            };
        }
        let elapsed = (now - self.captured_at).max(0.0);
        let advanced = base + elapsed;
        if self.duration > 0.0 && self.duration.is_finite() {
            advanced.min(self.duration)
        } else {
            advanced
        }
    }
}

/// Stabilizes discrete OS media timeline snapshots (such as Windows SMTC, where
/// `Position` and `LastUpdatedTime` only update on discrete events like play, pause,
/// seek, or track switch) into monotonic `(position, captured_at)` anchors.
#[derive(Debug, Default, Clone)]
pub struct SmtcTimelineTracker {
    last_track_key: String,
    last_playing: bool,
    last_raw_pos: f64,
    last_raw_captured_at: f64,
    anchor_pos: f64,
    anchor_at: f64,
}

impl SmtcTimelineTracker {
    /// Create a fresh timeline tracker.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Normalize a polled `Track` in-place so `track.position` + `track.captured_at`
    /// form an accurate real-time anchor at `now`.
    pub fn normalize(&mut self, track: &mut Track, now: f64) {
        let track_key = format!(
            "{}::{}::{}",
            track.title.as_deref().unwrap_or(""),
            track.artist.as_deref().unwrap_or(""),
            track.source
        );
        let raw_pos = if track.position.is_finite() {
            track.position.max(0.0)
        } else {
            0.0
        };
        let raw_cap = if track.captured_at > 0.0 && track.captured_at.is_finite() {
            track.captured_at
        } else {
            now
        };
        let duration = if track.duration.is_finite() {
            track.duration.max(0.0)
        } else {
            0.0
        };

        let track_changed = track_key != self.last_track_key;
        let same_raw_snapshot = !track_changed
            && (raw_pos - self.last_raw_pos).abs() < 0.001
            && (raw_cap - self.last_raw_captured_at).abs() < 0.001;

        if track_changed {
            self.anchor_pos = raw_pos;
            self.anchor_at = raw_cap;
        } else if !track.playing {
            if self.last_playing && same_raw_snapshot {
                // Player paused without refreshing Position: freeze at current interpolated position.
                let frozen = Track {
                    position: self.anchor_pos,
                    duration,
                    playing: true,
                    captured_at: self.anchor_at,
                    ..Default::default()
                }
                .live_position(now);
                self.anchor_pos = frozen;
                self.anchor_at = now;
            } else {
                self.anchor_pos = raw_pos;
                self.anchor_at = now;
            }
        } else if !self.last_playing {
            // Resumed from pause: trust player's updated snapshot if it actually bumped Position/LastUpdatedTime,
            // otherwise re-anchor to `now` at the paused position so pause duration isn't added to playback.
            if !same_raw_snapshot {
                self.anchor_pos = raw_pos;
                self.anchor_at = raw_cap;
            } else {
                self.anchor_at = now;
            }
        } else if !same_raw_snapshot {
            // Continuous playback where player pushed an explicit seek or timeline refresh.
            self.anchor_pos = raw_pos;
            self.anchor_at = raw_cap;
        }

        self.last_track_key = track_key;
        self.last_playing = track.playing;
        self.last_raw_pos = raw_pos;
        self.last_raw_captured_at = raw_cap;

        track.position = self.anchor_pos;
        track.captured_at = self.anchor_at;
    }

    /// Reset tracker when no active media session exists.
    pub fn clear(&mut self) {
        *self = Self::default();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_track_has_content() {
        let empty = Track::default();
        assert!(!empty.has_content());

        let with_title = Track {
            title: Some("Song".to_string()),
            ..Default::default()
        };
        assert!(with_title.has_content());
    }

    #[test]
    fn test_live_position_interpolation() {
        let paused = Track {
            position: 10.0,
            duration: 100.0,
            playing: false,
            captured_at: 1000.0,
            ..Default::default()
        };
        assert_eq!(paused.live_position(1005.0), 10.0);

        let playing = Track {
            position: 10.0,
            duration: 100.0,
            playing: true,
            captured_at: 1000.0,
            ..Default::default()
        };
        assert_eq!(playing.live_position(1005.0), 15.0);
        // Does not exceed duration
        assert_eq!(playing.live_position(1200.0), 100.0);
        // Unknown duration (0.0) should not clamp live playback down to 0.0
        let unknown_dur = Track {
            position: 10.0,
            duration: 0.0,
            playing: true,
            captured_at: 1000.0,
            ..Default::default()
        };
        assert_eq!(unknown_dur.live_position(1005.0), 15.0);
        // Slight clock skew where captured_at is marginally ahead of now should not rewind
        assert_eq!(playing.live_position(999.9), 10.0);
    }

    #[test]
    fn test_smtc_timeline_tracker_handles_stale_snapshots_and_pause_resume() {
        let mut tracker = SmtcTimelineTracker::new();

        // Mid-song start: Spotify reports raw_pos=0 at LastUpdatedTime=1000 while now=1042
        let mut t = Track {
            title: Some("Song A".into()),
            artist: Some("Artist".into()),
            source: "Spotify.exe".into(),
            position: 0.0,
            duration: 200.0,
            playing: true,
            captured_at: 1000.0,
            ..Default::default()
        };
        tracker.normalize(&mut t, 1042.0);
        assert_eq!(t.live_position(1042.0), 42.0);

        // User pauses without SMTC updating Position: freezes at ~45s
        t.playing = false;
        t.position = 0.0;
        t.captured_at = 1000.0;
        tracker.normalize(&mut t, 1045.0);
        assert_eq!(t.live_position(1100.0), 45.0);

        // User resumes at t=1100 and SMTC fails to bump LastUpdatedTime: must resume at 45s, not 145s
        t.playing = true;
        t.position = 0.0;
        t.captured_at = 1000.0;
        tracker.normalize(&mut t, 1100.0);
        assert_eq!(t.live_position(1103.0), 48.0);

        // User explicitly seeks to 90s at t=1105
        t.position = 90.0;
        t.captured_at = 1105.0;
        tracker.normalize(&mut t, 1105.0);
        assert_eq!(t.live_position(1107.0), 92.0);
    }

    #[test]
    fn test_sanitize_artwork_url() {
        assert_eq!(
            sanitize_artwork_url("  https://i.scdn.co/image/abc123  ").as_deref(),
            Some("https://i.scdn.co/image/abc123")
        );
        assert_eq!(
            sanitize_artwork_url("http://127.0.0.1:8080/cover.jpg").as_deref(),
            Some("http://127.0.0.1:8080/cover.jpg")
        );
        assert_eq!(
            sanitize_artwork_url("data:image/png;base64,iVBORw0KGgo=").as_deref(),
            Some("data:image/png;base64,iVBORw0KGgo=")
        );
        assert_eq!(sanitize_artwork_url(""), None);
        assert_eq!(sanitize_artwork_url("   "), None);
        assert_eq!(sanitize_artwork_url("javascript:alert(1)"), None);
        assert_eq!(sanitize_artwork_url("file:///etc/passwd"), None);
        assert_eq!(sanitize_artwork_url("data:text/html,<script>alert(1)</script>"), None);
        assert_eq!(sanitize_artwork_url("data:image/svg+xml;base64,PHN2Zz4="), None);
        assert_eq!(sanitize_artwork_url("https://example.com/a\nb.png"), None);
    }
}
