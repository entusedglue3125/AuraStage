//! aura-beat: audio amplitude analysis for Beat Glow.
//!
//! Captures system playback loopback (PipeWire on Linux, WASAPI loopback on Windows,
//! ScreenCaptureKit on macOS 13+) and computes per-band RMS energy for screen-edge
//! glow animations.

pub mod analyse;
#[cfg(target_os = "linux")]
pub mod capture;
#[cfg(target_os = "macos")]
pub mod macos_capture;
#[cfg(target_os = "windows")]
pub mod wasapi_capture;

pub use analyse::{analyze_pcm_chunk, BeatDetector, BeatFrame, DetectorFrame};
#[cfg(target_os = "linux")]
pub use capture::BeatCapture;
#[cfg(target_os = "macos")]
pub use macos_capture::BeatCapture;
#[cfg(target_os = "windows")]
pub use wasapi_capture::BeatCapture;
