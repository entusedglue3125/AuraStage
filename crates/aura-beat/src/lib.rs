//! aura-beat: audio amplitude analysis for Beat Glow.
//!
//! Captures the PipeWire monitor source (system audio loopback) and computes
//! per-band RMS energy for screen-edge glow animations.

pub mod capture;
pub mod analyse;

pub use analyse::{analyze_pcm_chunk, BeatDetector, BeatFrame, DetectorFrame};
pub use capture::BeatCapture;
