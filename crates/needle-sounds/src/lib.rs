//! needle-sounds: keyboard sounds (Michael the typing buddy) using rodio + OGG files.

pub mod player;
pub mod wpm;

pub use player::SoundPlayer;
pub use wpm::WpmCounter;
