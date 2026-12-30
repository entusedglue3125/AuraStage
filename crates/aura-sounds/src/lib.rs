//! aura-sounds: keyboard sounds (Michael the typing buddy) using platform-native playback.

pub mod player;
pub mod wpm;

pub use player::SoundPlayer;
pub use wpm::WpmCounter;
