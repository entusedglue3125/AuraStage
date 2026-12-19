//! aura-mpris: cross-platform system media session source.
//!
//! - On Unix/Linux: polls `org.mpris.MediaPlayer2.*` over D-Bus.
//! - On Windows: polls Windows SMTC (`GlobalSystemMediaTransportControlsSessionManager`).

#[cfg(unix)]
pub mod poller;
#[cfg(unix)]
pub mod proxy;

#[cfg(target_os = "windows")]
pub mod windows_smtc;

#[cfg(unix)]
pub use poller::{
    MprisPoller, clamp_volume, seek_offset_micros, seek_relative_to, send_player_action,
    send_player_action_to, set_position_to, set_volume_to,
};

#[cfg(target_os = "windows")]
pub use windows_smtc::{
    MprisPoller, clamp_volume, seek_offset_micros, seek_relative_to, send_player_action,
    send_player_action_to, set_position_to, set_volume_to,
};
