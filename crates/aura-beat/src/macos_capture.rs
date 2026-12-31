//! macOS ScreenCaptureKit system audio loopback capture for Beat Glow.
//!
//! Strategy:
//!   1. Requires macOS 13.0+ (checked at runtime via `sw_vers -productVersion` before
//!      invoking ScreenCaptureKit).
//!   2. Configures a minimal `SCStream` (2x2 px, 1 fps, cursor hidden, queue depth 3)
//!      with `captures_audio(true)`, `excludes_current_process_audio(true)`, 48 kHz stereo
//!      so video overhead is negligible while receiving system playback PCM buffers.
//!   3. Feeds decoded mono `f32` chunks into the existing `BeatDetector` / `analyze_pcm_chunk`
//!      pipeline in `crate::analyse`.
//!   4. On missing Screen & System Audio Recording (TCC) permission, macOS < 13, missing
//!      display, or stream start/runtime errors, logs a structured status message, emits an
//!      idle `BeatFrame::default()` (`active_capture: false`), and backs off gracefully so
//!      the daemon stays alive without panicking.

use crate::analyse::{BeatDetector, BeatFrame};
use anyhow::Result;
use screencapturekit::cm::{AudioBuffer, AudioBufferList, CMSampleBuffer};
use screencapturekit::error::{SCError, SCStreamErrorCode};
use screencapturekit::shareable_content::SCShareableContent;
use screencapturekit::stream::configuration::SCStreamConfiguration;
use screencapturekit::stream::content_filter::SCContentFilter;
use screencapturekit::stream::delegate_trait::SCStreamDelegateTrait;
use screencapturekit::stream::output_trait::SCStreamOutputTrait;
use screencapturekit::stream::output_type::SCStreamOutputType;
use screencapturekit::stream::SCStream;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;
use tokio::sync::{watch, Notify};
use tracing::{debug, info, warn};

const DEFAULT_SAMPLE_RATE: f32 = 48_000.0;
const DEFAULT_SAMPLE_RATE_HZ: i32 = 48_000;
const DEFAULT_CHANNELS: i32 = 2;
const CHUNK_SAMPLES: usize = 1024;
const MAX_RING_SAMPLES: usize = CHUNK_SAMPLES * 16;
const MIN_MACOS_MAJOR_FOR_AUDIO: u32 = 13;
const INITIAL_PERMISSION_BACKOFF_SECS: u64 = 30;
const MAX_PERMISSION_BACKOFF_SECS: u64 = 300;

/// Structured outcome when starting or running ScreenCaptureKit audio capture.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CaptureStatus {
    /// macOS version is older than 13.0, which lacks ScreenCaptureKit audio capture.
    UnsupportedMacOsVersion { version: String },
    /// Screen & System Audio Recording permission (TCC) is denied or missing entitlements.
    PermissionRequired { detail: String },
    /// No shareable display is currently available (e.g. headless or display asleep).
    NoDisplay,
    /// Any other ScreenCaptureKit configuration or stream failure.
    StreamError { detail: String },
}

#[derive(Debug, Clone, Copy)]
struct AudioFormat {
    sample_rate: f32,
    channels: usize,
    bits_per_channel: u32,
    is_float: bool,
    is_big_endian: bool,
}

impl Default for AudioFormat {
    fn default() -> Self {
        Self {
            sample_rate: DEFAULT_SAMPLE_RATE,
            channels: DEFAULT_CHANNELS as usize,
            bits_per_channel: 32,
            is_float: true,
            is_big_endian: false,
        }
    }
}

struct AudioProcessorState {
    detector: BeatDetector,
    ring: Vec<f32>,
    chunk: Vec<f32>,
}

struct AudioOutputHandler {
    state: Mutex<AudioProcessorState>,
    tx: watch::Sender<BeatFrame>,
    stopped: Arc<AtomicBool>,
    stop_notify: Arc<Notify>,
}

impl SCStreamOutputTrait for AudioOutputHandler {
    fn did_output_sample_buffer(&self, sample: CMSampleBuffer, of_type: SCStreamOutputType) {
        if of_type != SCStreamOutputType::Audio || self.stopped.load(Ordering::Acquire) {
            return;
        }
        if self.tx.is_closed() {
            self.stopped.store(true, Ordering::Release);
            self.stop_notify.notify_one();
            return;
        }

        let fmt = extract_audio_format(&sample);
        let abl = match sample.audio_buffer_list() {
            Ok(list) => list,
            Err(status) => {
                debug!(status, "Failed to read audio buffer list from CMSampleBuffer");
                return;
            }
        };

        let mut guard = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        let prev_len = guard.ring.len();
        append_audio_buffer_list_mono(&abl, fmt, &mut guard.ring);
        if guard.ring.len() == prev_len {
            return;
        }
        // Bound buffered samples if a malformed or oversized callback arrives.
        if guard.ring.len() > MAX_RING_SAMPLES {
            let excess = guard.ring.len() - MAX_RING_SAMPLES;
            guard.ring.drain(..excess);
        }

        while guard.ring.len() >= CHUNK_SAMPLES {
            let state = &mut *guard;
            state.chunk.clear();
            state.chunk.extend(state.ring.drain(..CHUNK_SAMPLES));
            let df = state.detector.process(&state.chunk, fmt.sample_rate, true);
            if self.tx.send(df.frame).is_err() {
                self.stopped.store(true, Ordering::Release);
                self.stop_notify.notify_one();
                return;
            }
        }
    }
}

struct StreamErrorDelegate {
    stopped: Arc<AtomicBool>,
    stop_notify: Arc<Notify>,
}

impl SCStreamDelegateTrait for StreamErrorDelegate {
    fn did_stop_with_error(&self, error: SCError) {
        let status = classify_sc_error(&error);
        match status {
            CaptureStatus::PermissionRequired { detail } => {
                warn!(
                    backend = "screencapturekit",
                    status = "permission_required",
                    detail = %detail,
                    "ScreenCaptureKit audio stream stopped; grant Screen & System Audio Recording permission in System Settings > Privacy & Security"
                );
            }
            CaptureStatus::NoDisplay => {
                debug!(
                    backend = "screencapturekit",
                    status = "no_display",
                    "ScreenCaptureKit audio stream stopped because no display is available"
                );
            }
            CaptureStatus::StreamError { detail }
            | CaptureStatus::UnsupportedMacOsVersion { version: detail } => {
                warn!(
                    backend = "screencapturekit",
                    status = "stream_error",
                    detail = %detail,
                    "ScreenCaptureKit audio stream stopped unexpectedly"
                );
            }
        }
        self.stopped.store(true, Ordering::Release);
        self.stop_notify.notify_one();
    }
}

pub struct BeatCapture {
    pub tx: watch::Sender<BeatFrame>,
}

impl BeatCapture {
    pub fn new() -> (Self, watch::Receiver<BeatFrame>) {
        let (tx, rx) = watch::channel(BeatFrame::default());
        (Self { tx }, rx)
    }

    /// Start continuous capture (backward-compatible entry point).
    pub async fn start(self) -> Result<()> {
        let (_play_tx, play_rx) = watch::channel(true);
        self.start_with_watch(play_rx).await
    }

    /// Start async ScreenCaptureKit loopback capture gated by `playing_rx`.
    /// When `*playing_rx.borrow()` becomes `false` or the receiver side is dropped,
    /// the capture stream is stopped cleanly off the Tokio worker thread.
    pub async fn start_with_watch(self, mut playing_rx: watch::Receiver<bool>) -> Result<()> {
        let tx = self.tx;
        tokio::spawn(async move {
            let mut logged_permission_warning = false;
            let mut backoff_ms: u64 = 1_000;
            let mut perm_backoff_secs: u64 = INITIAL_PERMISSION_BACKOFF_SECS;

            if let Some(version) = tokio::task::spawn_blocking(unsupported_macos_version)
                .await
                .ok()
                .flatten()
            {
                warn!(
                    backend = "screencapturekit",
                    status = "unsupported_macos_version",
                    macos_version = %version,
                    min_required = MIN_MACOS_MAJOR_FOR_AUDIO,
                    "System audio loopback via ScreenCaptureKit requires macOS 13.0 or later; Beat Glow will stay idle"
                );
                send_idle_once(&tx);
                let _ = tx.closed().await;
                return;
            }

            loop {
                if tx.is_closed() {
                    break;
                }

                // Wait with zero CPU wakeups until playback starts.
                if !*playing_rx.borrow_and_update() {
                    send_idle_once(&tx);
                    perm_backoff_secs = INITIAL_PERMISSION_BACKOFF_SECS;
                    tokio::select! {
                        changed = playing_rx.changed() => {
                            if changed.is_err() {
                                break;
                            }
                            continue;
                        }
                        _ = tx.closed() => break,
                    }
                }

                let stopped = Arc::new(AtomicBool::new(false));
                let stop_notify = Arc::new(Notify::new());
                let tx_handler = tx.clone();
                let stopped_handler = stopped.clone();
                let notify_handler = stop_notify.clone();

                let start_res = tokio::task::spawn_blocking(move || {
                    create_and_start_stream(tx_handler, stopped_handler, notify_handler)
                })
                .await;

                let stream = match start_res {
                    Ok(Ok(s)) => {
                        info!(
                            backend = "screencapturekit",
                            status = "active",
                            sample_rate = DEFAULT_SAMPLE_RATE_HZ,
                            channels = DEFAULT_CHANNELS,
                            "Started macOS ScreenCaptureKit system audio loopback capture"
                        );
                        logged_permission_warning = false;
                        backoff_ms = 1_000;
                        perm_backoff_secs = INITIAL_PERMISSION_BACKOFF_SECS;
                        s
                    }
                    Ok(Err(status)) => {
                        send_idle_once(&tx);
                        let retry_delay = match status {
                            CaptureStatus::UnsupportedMacOsVersion { version } => {
                                warn!(
                                    backend = "screencapturekit",
                                    status = "unsupported_macos_version",
                                    macos_version = %version,
                                    "ScreenCaptureKit audio capture is unavailable on this macOS version; staying idle"
                                );
                                let _ = tx.closed().await;
                                return;
                            }
                            CaptureStatus::PermissionRequired { detail } => {
                                if !logged_permission_warning {
                                    warn!(
                                        backend = "screencapturekit",
                                        status = "permission_required",
                                        detail = %detail,
                                        "Screen & System Audio Recording permission not granted; Beat Glow will stay idle until permission is enabled in System Settings > Privacy & Security"
                                    );
                                    logged_permission_warning = true;
                                } else {
                                    debug!(
                                        backend = "screencapturekit",
                                        status = "permission_required",
                                        detail = %detail,
                                        "ScreenCaptureKit permission still unavailable; keeping Beat Glow idle"
                                    );
                                }
                                // Exponentially back off so denied TCC never spams prompts/tccd.
                                let d = Duration::from_secs(perm_backoff_secs);
                                perm_backoff_secs = (perm_backoff_secs * 2).min(MAX_PERMISSION_BACKOFF_SECS);
                                d
                            }
                            CaptureStatus::NoDisplay => {
                                debug!(
                                    backend = "screencapturekit",
                                    status = "no_display",
                                    "No shareable display found for ScreenCaptureKit audio capture; will retry"
                                );
                                let d = Duration::from_millis(backoff_ms);
                                backoff_ms = (backoff_ms * 2).min(10_000);
                                d
                            }
                            CaptureStatus::StreamError { detail } => {
                                warn!(
                                    backend = "screencapturekit",
                                    status = "stream_error",
                                    detail = %detail,
                                    "Failed to start ScreenCaptureKit audio loopback; falling back to idle"
                                );
                                let d = Duration::from_millis(backoff_ms);
                                backoff_ms = (backoff_ms * 2).min(10_000);
                                d
                            }
                        };

                        tokio::select! {
                            _ = tokio::time::sleep(retry_delay) => continue,
                            changed = playing_rx.changed() => {
                                if changed.is_err() { break; }
                                continue;
                            }
                            _ = tx.closed() => break,
                        }
                    }
                    Err(join_err) => {
                        warn!(
                            backend = "screencapturekit",
                            status = "task_join_error",
                            error = %join_err,
                            "ScreenCaptureKit setup task failed unexpectedly"
                        );
                        send_idle_once(&tx);
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {
                                backoff_ms = (backoff_ms * 2).min(10_000);
                                continue;
                            }
                            changed = playing_rx.changed() => {
                                if changed.is_err() { break; }
                                continue;
                            }
                            _ = tx.closed() => break,
                        }
                    }
                };

                let mut should_exit = false;
                let mut stream_failed = false;

                loop {
                    if stopped.load(Ordering::Acquire) {
                        stream_failed = true;
                        break;
                    }
                    tokio::select! {
                        _ = stop_notify.notified() => {
                            stream_failed = true;
                            break;
                        }
                        changed = playing_rx.changed() => {
                            if changed.is_err() {
                                should_exit = true;
                                break;
                            }
                            if !*playing_rx.borrow_and_update() {
                                debug!(
                                    backend = "screencapturekit",
                                    status = "paused",
                                    "Playback paused; stopping ScreenCaptureKit audio stream"
                                );
                                break;
                            }
                        }
                        _ = tx.closed() => {
                            should_exit = true;
                            break;
                        }
                    }
                }

                // Gate audio callbacks BEFORE stopping the stream so no late CoreAudio
                // callback can overwrite the idle BeatFrame after stop_capture().
                stopped.store(true, Ordering::Release);
                // Always stop capture on a blocking worker thread so Tokio is never stalled.
                let _ = tokio::task::spawn_blocking(move || {
                    let _ = stream.stop_capture();
                })
                .await;
                send_idle_once(&tx);

                if should_exit {
                    break;
                }

                if stream_failed {
                    tokio::select! {
                        _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {
                            backoff_ms = (backoff_ms * 2).min(10_000);
                        }
                        changed = playing_rx.changed() => {
                            if changed.is_err() { break; }
                        }
                        _ = tx.closed() => break,
                    }
                }
            }
        });
        Ok(())
    }
}

impl Default for BeatCapture {
    fn default() -> Self {
        let (s, _) = Self::new();
        s
    }
}

fn send_idle_once(tx: &watch::Sender<BeatFrame>) {
    tx.send_if_modified(|cur| {
        if cur.active_capture || cur.beat_env != 0.0 || cur.amplitude != 0.0 || cur.bass != 0.0 {
            *cur = BeatFrame::default();
            true
        } else {
            false
        }
    });
}

fn create_and_start_stream(
    tx: watch::Sender<BeatFrame>,
    stopped: Arc<AtomicBool>,
    stop_notify: Arc<Notify>,
) -> std::result::Result<SCStream, CaptureStatus> {
    let content = SCShareableContent::get().map_err(|e| classify_sc_error(&e))?;
    let display = content
        .displays()
        .into_iter()
        .next()
        .ok_or(CaptureStatus::NoDisplay)?;

    let filter = SCContentFilter::create()
        .with_display(&display)
        .with_excluding_windows(&[])
        .build()
        .map_err(|e| classify_sc_error(&e))?;

    // Minimal video footprint: audio loopback only needs system audio buffers.
    let config = SCStreamConfiguration::new()
        .with_width(2)
        .with_height(2)
        .with_fps(1)
        .with_queue_depth(3)
        .with_shows_cursor(false)
        .with_captures_audio(true)
        .with_excludes_current_process_audio(true)
        .with_sample_rate(DEFAULT_SAMPLE_RATE_HZ)
        .with_channel_count(DEFAULT_CHANNELS);

    let delegate = StreamErrorDelegate {
        stopped: stopped.clone(),
        stop_notify: stop_notify.clone(),
    };
    let mut stream =
        SCStream::new_with_delegate(&filter, &config, delegate).map_err(|e| classify_sc_error(&e))?;

    let handler = AudioOutputHandler {
        state: Mutex::new(AudioProcessorState {
            detector: BeatDetector::new(0.62, 0.10),
            ring: Vec::with_capacity(CHUNK_SAMPLES * 2),
            chunk: Vec::with_capacity(CHUNK_SAMPLES),
        }),
        tx,
        stopped,
        stop_notify,
    };

    stream
        .add_output_handler(handler, SCStreamOutputType::Audio)
        .map_err(|e| classify_sc_error(&e))?;

    stream
        .start_capture()
        .map_err(|e| classify_sc_error(&e))?;

    Ok(stream)
}

fn classify_sc_error(err: &SCError) -> CaptureStatus {
    match err {
        SCError::PermissionDenied(msg) | SCError::NoShareableContent(msg) => {
            CaptureStatus::PermissionRequired {
                detail: msg.clone(),
            }
        }
        SCError::DisplayNotFound(_) => CaptureStatus::NoDisplay,
        SCError::SCStreamError { code, message } => {
            let detail = message
                .clone()
                .unwrap_or_else(|| code.to_string());
            match code {
                SCStreamErrorCode::UserDeclined | SCStreamErrorCode::MissingEntitlements => {
                    CaptureStatus::PermissionRequired { detail }
                }
                SCStreamErrorCode::NoDisplayList | SCStreamErrorCode::NoCaptureSource => {
                    CaptureStatus::NoDisplay
                }
                _ => CaptureStatus::StreamError { detail },
            }
        }
        SCError::FeatureNotAvailable {
            required_version, ..
        } => CaptureStatus::UnsupportedMacOsVersion {
            version: format!("< {required_version}"),
        },
        other => {
            let detail = other.to_string();
            let lower = detail.to_ascii_lowercase();
            if lower.contains("declined")
                || lower.contains("permission")
                || lower.contains("not authorized")
                || lower.contains("tcc")
                || lower.contains("-3801")
                || lower.contains("-3803")
            {
                CaptureStatus::PermissionRequired { detail }
            } else if lower.contains("no display") || lower.contains("-3814") {
                CaptureStatus::NoDisplay
            } else {
                CaptureStatus::StreamError { detail }
            }
        }
    }
}

/// Returns `Some(version)` if the detected macOS version is older than 13.0.
/// Returns `None` if macOS >= 13.0 or if version probing fails (letting ScreenCaptureKit
/// perform its own runtime check).
fn unsupported_macos_version() -> Option<String> {
    let output = Command::new("sw_vers").arg("-productVersion").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let major = parse_macos_major_version(&version)?;
    (major < MIN_MACOS_MAJOR_FOR_AUDIO).then_some(version)
}

fn parse_macos_major_version(raw: &str) -> Option<u32> {
    raw.trim().split('.').next()?.trim().parse().ok()
}

fn extract_audio_format(sample: &CMSampleBuffer) -> AudioFormat {
    let mut fmt = AudioFormat::default();
    if let Some(desc) = sample.format_description() {
        if let Some(rate) = desc.audio_sample_rate() {
            if rate >= 8_000.0 && rate.is_finite() {
                fmt.sample_rate = rate as f32;
            }
        }
        if let Some(ch) = desc.audio_channel_count() {
            if ch > 0 {
                fmt.channels = ch as usize;
            }
        }
        if let Some(bits) = desc.audio_bits_per_channel() {
            if bits > 0 {
                fmt.bits_per_channel = bits;
            }
        }
        fmt.is_float = desc.audio_is_float();
        fmt.is_big_endian = desc.audio_is_big_endian();
    }
    fmt
}

fn decode_sample_slice(bytes: &[u8], fmt: AudioFormat, out: &mut Vec<f32>) {
    out.clear();
    match (fmt.is_float, fmt.bits_per_channel) {
        (true, 32) => {
            let (chunks, _) = bytes.as_chunks::<4>();
            out.reserve(chunks.len());
            for &raw in chunks {
                let s = if fmt.is_big_endian {
                    f32::from_be_bytes(raw)
                } else {
                    f32::from_le_bytes(raw)
                };
                out.push(if s.is_finite() { s } else { 0.0 });
            }
        }
        (false, 32) => {
            let (chunks, _) = bytes.as_chunks::<4>();
            out.reserve(chunks.len());
            for &raw in chunks {
                let s = if fmt.is_big_endian {
                    i32::from_be_bytes(raw)
                } else {
                    i32::from_le_bytes(raw)
                };
                out.push((s as f32) / 2_147_483_648.0);
            }
        }
        (false, 16) => {
            let (chunks, _) = bytes.as_chunks::<2>();
            out.reserve(chunks.len());
            for &raw in chunks {
                let s = if fmt.is_big_endian {
                    i16::from_be_bytes(raw)
                } else {
                    i16::from_le_bytes(raw)
                };
                out.push((s as f32) / 32_768.0);
            }
        }
        _ => {}
    }
}

fn resolve_interleaved_channels(buffer_channels: u32, format_channels: usize) -> usize {
    if buffer_channels > 0 {
        buffer_channels as usize
    } else {
        format_channels.max(1)
    }
}

fn append_audio_buffer_list_mono(abl: &AudioBufferList, fmt: AudioFormat, out: &mut Vec<f32>) {
    let num_buffers = abl.num_buffers();
    if num_buffers == 0 {
        return;
    }

    if num_buffers == 1 {
        let Some(buf) = abl.get(0) else { return };
        let channels = resolve_interleaved_channels(buf.number_channels, fmt.channels);
        append_interleaved_buffer_mono(buf, channels, fmt, out);
    } else {
        // Non-interleaved (planar): ScreenCaptureKit normally delivers one f32 buffer per channel.
        let mut planes: Vec<Vec<f32>> = Vec::with_capacity(num_buffers);
        let mut min_frames = usize::MAX;
        for buf in abl.iter() {
            let mut decoded = Vec::new();
            decode_sample_slice(buf.data(), fmt, &mut decoded);
            if decoded.is_empty() {
                continue;
            }
            min_frames = min_frames.min(decoded.len());
            planes.push(decoded);
        }
        if planes.is_empty() || min_frames == usize::MAX || min_frames == 0 {
            return;
        }
        let inv = 1.0 / planes.len() as f32;
        out.reserve(min_frames);
        for i in 0..min_frames {
            let sum: f32 = planes.iter().map(|p| p[i]).sum();
            out.push(sum * inv);
        }
    }
}

fn append_interleaved_buffer_mono(
    buf: &AudioBuffer,
    channels: usize,
    fmt: AudioFormat,
    out: &mut Vec<f32>,
) {
    let mut decoded = Vec::new();
    decode_sample_slice(buf.data(), fmt, &mut decoded);
    if decoded.is_empty() {
        return;
    }
    if channels <= 1 {
        out.extend_from_slice(&decoded);
    } else {
        let inv = 1.0 / channels as f32;
        out.reserve(decoded.len() / channels);
        for frame in decoded.chunks_exact(channels) {
            let sum: f32 = frame.iter().copied().sum();
            out.push(sum * inv);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_macos_major_versions() {
        assert_eq!(parse_macos_major_version("13.6.1"), Some(13));
        assert_eq!(parse_macos_major_version("14.5\n"), Some(14));
        assert_eq!(parse_macos_major_version("12.7.6"), Some(12));
        assert_eq!(parse_macos_major_version("15.0"), Some(15));
        assert_eq!(parse_macos_major_version(""), None);
        assert_eq!(parse_macos_major_version("invalid"), None);
    }

    #[test]
    fn classifies_permission_and_display_errors() {
        assert!(matches!(
            classify_sc_error(&SCError::PermissionDenied("tcc".into())),
            CaptureStatus::PermissionRequired { .. }
        ));
        assert!(matches!(
            classify_sc_error(&SCError::NoShareableContent("denied".into())),
            CaptureStatus::PermissionRequired { .. }
        ));
        assert!(matches!(
            classify_sc_error(&SCError::SCStreamError {
                code: SCStreamErrorCode::UserDeclined,
                message: None,
            }),
            CaptureStatus::PermissionRequired { .. }
        ));
        assert!(matches!(
            classify_sc_error(&SCError::SCStreamError {
                code: SCStreamErrorCode::MissingEntitlements,
                message: None,
            }),
            CaptureStatus::PermissionRequired { .. }
        ));
        assert!(matches!(
            classify_sc_error(&SCError::SCStreamError {
                code: SCStreamErrorCode::NoDisplayList,
                message: None,
            }),
            CaptureStatus::NoDisplay
        ));
        assert!(matches!(
            classify_sc_error(&SCError::CaptureStartFailed(
                "user declined screen recording (-3801)".into()
            )),
            CaptureStatus::PermissionRequired { .. }
        ));
        assert!(matches!(
            classify_sc_error(&SCError::StreamError("transient".into())),
            CaptureStatus::StreamError { .. }
        ));
    }

    #[test]
    fn decodes_f32_le_and_be_samples_safely() {
        let vals = [0.25f32, -0.5, f32::NAN, 0.75];
        let mut le_bytes = Vec::new();
        let mut be_bytes = Vec::new();
        for v in vals {
            le_bytes.extend_from_slice(&v.to_le_bytes());
            be_bytes.extend_from_slice(&v.to_be_bytes());
        }

        let mut out = Vec::new();
        decode_sample_slice(
            &le_bytes,
            AudioFormat {
                is_float: true,
                bits_per_channel: 32,
                is_big_endian: false,
                ..AudioFormat::default()
            },
            &mut out,
        );
        assert_eq!(out, vec![0.25, -0.5, 0.0, 0.75]);

        decode_sample_slice(
            &be_bytes,
            AudioFormat {
                is_float: true,
                bits_per_channel: 32,
                is_big_endian: true,
                ..AudioFormat::default()
            },
            &mut out,
        );
        assert_eq!(out, vec![0.25, -0.5, 0.0, 0.75]);
    }

    #[test]
    fn prefers_buffer_channel_count_over_format_default() {
        assert_eq!(resolve_interleaved_channels(1, 2), 1);
        assert_eq!(resolve_interleaved_channels(2, 1), 2);
        assert_eq!(resolve_interleaved_channels(0, 2), 2);
        assert_eq!(resolve_interleaved_channels(0, 0), 1);
    }
}
