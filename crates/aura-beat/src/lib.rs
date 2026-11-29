//! aura-beat: audio amplitude analysis for Beat Glow.
//!
//! Captures system playback loopback (PipeWire on Linux, WASAPI loopback on Windows)
//! and computes per-band RMS energy for screen-edge glow animations.

#[cfg(not(target_os = "windows"))]
pub mod capture;
#[cfg(target_os = "windows")]
pub mod wasapi_capture;
pub mod analyse;

pub use analyse::{analyze_pcm_chunk, BeatDetector, BeatFrame, DetectorFrame};
#[cfg(not(target_os = "windows"))]
pub use capture::BeatCapture;
#[cfg(target_os = "windows")]
pub use wasapi_capture::BeatCapture;
