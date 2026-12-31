//! aura-mpris: cross-platform system media session source.
//!
//! - On Linux: polls `org.mpris.MediaPlayer2.*` over D-Bus.
//! - On macOS: polls Apple Music (`Music`) and Spotify via `osascript`.
//! - On Windows: polls Windows SMTC (`GlobalSystemMediaTransportControlsSessionManager`).

#[cfg(target_os = "linux")]
pub mod poller;
#[cfg(target_os = "linux")]
pub mod proxy;

#[cfg(target_os = "macos")]
pub mod macos_media;

#[cfg(target_os = "windows")]
pub mod windows_smtc;

#[cfg(target_os = "linux")]
pub use poller::{
    MprisPoller, clamp_volume, seek_offset_micros, seek_relative_to, send_player_action,
    send_player_action_to, set_position_to, set_volume_to,
};

#[cfg(target_os = "macos")]
pub use macos_media::{
    MprisPoller, clamp_volume, seek_offset_micros, seek_relative_to, send_player_action,
    send_player_action_to, set_position_to, set_volume_to,
};

#[cfg(target_os = "windows")]
pub use windows_smtc::{
    MprisPoller, clamp_volume, seek_offset_micros, seek_relative_to, send_player_action,
    send_player_action_to, set_position_to, set_volume_to,
};

// Compile-check and execute macOS parser/script unit tests when running `cargo test` on Linux.
#[cfg(all(test, target_os = "linux"))]
#[allow(dead_code)]
mod macos_media;
