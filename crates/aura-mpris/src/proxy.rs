//! Minimal MPRIS2 D-Bus proxy types using zbus.

use zbus::proxy;

/// MPRIS2 `org.mpris.MediaPlayer2.Player` interface.
#[proxy(
    interface = "org.mpris.MediaPlayer2.Player",
    default_path = "/org/mpris/MediaPlayer2"
)]
pub trait MediaPlayer2Player {
    /// Current playback status: "Playing", "Paused", or "Stopped".
    #[zbus(property)]
    fn playback_status(&self) -> zbus::Result<String>;

    /// Metadata dict (artist, title, album, art, length, etc.).
    #[zbus(property)]
    fn metadata(&self) -> zbus::Result<std::collections::HashMap<String, zbus::zvariant::OwnedValue>>;

    /// Current position in microseconds.
    #[zbus(property)]
    fn position(&self) -> zbus::Result<i64>;

    /// Normalized player volume (0.0 ..= 1.0).
    #[zbus(property)]
    fn volume(&self) -> zbus::Result<f64>;

    /// Set normalized player volume (0.0 ..= 1.0).
    #[zbus(property)]
    fn set_volume(&self, volume: f64) -> zbus::Result<()>;

    fn play_pause(&self) -> zbus::Result<()>;
    fn play(&self) -> zbus::Result<()>;
    fn pause(&self) -> zbus::Result<()>;
    fn stop(&self) -> zbus::Result<()>;
    fn previous(&self) -> zbus::Result<()>;
    fn next(&self) -> zbus::Result<()>;
    fn seek(&self, offset: i64) -> zbus::Result<()>;
    fn set_position(&self, track_id: &zbus::zvariant::ObjectPath<'_>, position: i64) -> zbus::Result<()>;
}
