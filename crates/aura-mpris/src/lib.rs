//! aura-mpris: MPRIS2 D-Bus media source.
//!
//! Polls all `org.mpris.MediaPlayer2.*` D-Bus services at 500 ms intervals and
//! broadcasts the active track via a `watch::Sender<NowPlayingState>`.

pub mod poller;
pub mod proxy;

pub use poller::{MprisPoller, send_player_action, send_player_action_to};
