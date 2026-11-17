//! needle-lyrics: lrclib.net lyrics fetcher and LRC parser.

pub mod fetch;
pub mod lrc;
pub mod engine;

pub use engine::LyricsEngine;
pub use lrc::{LrcLine, parse_lrc};
