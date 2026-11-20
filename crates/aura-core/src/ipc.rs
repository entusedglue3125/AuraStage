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
