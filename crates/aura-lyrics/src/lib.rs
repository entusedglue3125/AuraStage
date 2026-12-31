//! aura-lyrics: lrclib.net lyrics fetcher and LRC parser.

pub mod fetch;
pub mod lrc;
pub mod engine;
pub mod sanitize;

pub use engine::LyricsEngine;
pub use lrc::{captions_to_lrc_and_wordsync, parse_lrc, LrcLine, WordsyncLine, WordsyncWord};
pub use sanitize::sanitize_youtube_metadata;
