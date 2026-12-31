//! NowPlayingState: the application's central reactive state cell.
//! All subsystems read from a `watch::Receiver<NowPlayingState>`.

use crate::track::Track;
use serde::{Deserialize, Serialize};
use tokio::sync::watch;

/// The full application state broadcast to all subsystems.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct NowPlayingState {
    /// Current track, if any player is active.
    pub track: Option<Track>,
    /// Whether any MPRIS player is reachable.
    pub player_connected: bool,
}

/// Create a watch channel pair for distributing NowPlayingState.
pub fn channel() -> (watch::Sender<NowPlayingState>, watch::Receiver<NowPlayingState>) {
    watch::channel(NowPlayingState::default())
}
