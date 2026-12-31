//! IPC message schema for the Native Messaging host (browser extension bridge).

use serde::{Deserialize, Serialize};

/// Messages arriving FROM the browser extension.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum BrowserMessage {
    /// Media element state update.
    State { media: Option<BrowserMedia> },
}

/// Browser media element snapshot.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrowserMedia {
    /// Is the media playing (not paused, not ended)?
    #[serde(rename = "p")]
    pub playing: bool,
    /// Current time in seconds.
    #[serde(rename = "t")]
    pub current_time: f64,
    /// Total duration in seconds.
    #[serde(rename = "d")]
    pub duration: f64,
    pub title: String,
    pub artist: String,
    /// Artwork URL (may be empty).
    pub art: String,
    pub site: String,
    pub host: String,
}

/// Commands sent TO the browser extension.
#[derive(Debug, Serialize)]
pub struct BrowserCommand {
    pub command: PlayerCommand,
}

#[derive(Debug, Serialize)]
#[serde(tag = "verb", rename_all = "lowercase")]
pub enum PlayerCommand {
    Toggle,
    Skip { value: f64 },
    Seek { value: f64 },
}

/// Word-level timing inside a browser caption cue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CaptionWord {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

/// A timed caption cue received from the browser bridge.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CaptionCue {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
    #[serde(default)]
    pub words: Vec<CaptionWord>,
}

/// Full caption or lyrics track captured for a browser video.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BrowserCaptionTrack {
    pub video_id: String,
    #[serde(default)]
    pub language: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub is_auto_generated: bool,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub cues: Vec<CaptionCue>,
}

/// Rich playback + caption sync payload pushed from browser bridge to daemon.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BrowserSyncPayload {
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub artwork_url: String,
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub video_id: Option<String>,
    #[serde(default)]
    pub is_music: bool,
    #[serde(default)]
    pub browser_name: String,
    #[serde(default)]
    pub captions: Option<BrowserCaptionTrack>,
    #[serde(default)]
    pub clear_captions: bool,
}
