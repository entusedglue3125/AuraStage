//! Track: the canonical now-playing data model.

use serde::{Deserialize, Serialize};

fn default_volume() -> f64 {
    1.0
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
        if self.playing {
            (self.position + (now - self.captured_at)).min(self.duration)
        } else {
            self.position
        }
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
    }
}
