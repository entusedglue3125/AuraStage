//! BeatCapture: PipeWire system audio monitor loopback via `pw-record`.
//!
//! Strategy:
//!   1. Spawns `pw-record --latency=25ms --rate=44100 --channels=1 --format=f32 -P stream.capture.sink=true -`
//!      via `tokio::process::Command` with `kill_on_drop(true)` to capture `@DEFAULT_MONITOR@`
//!      system playback audio (never microphone input).
//!   2. Driven asynchronously via `tokio::select!` against `playing_rx` so pausing or
//!      shutdown (`SIGINT` / `SIGTERM`) immediately terminates `pw-record`, even if the
//!      PipeWire stream is corked or stalled, with 0% idle CPU.
//!   3. If `pw-record` / PipeWire is unavailable, gracefully falls back to zero (`active_capture: false`).

use crate::analyse::{BeatDetector, BeatFrame};
use anyhow::Result;
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::process::{Child, Command};
use tokio::sync::watch;
use tracing::{debug, info, warn};

const SAMPLE_RATE: f32 = 44_100.0;
const CHUNK_SAMPLES: usize = 1024;
const CHUNK_BYTES: usize = CHUNK_SAMPLES * std::mem::size_of::<f32>();

pub struct BeatCapture {
    pub tx: watch::Sender<BeatFrame>,
}

fn spawn_pw_monitor() -> Option<Child> {
    Command::new("pw-record")
        .args([
            "--latency=25ms",
            "--rate=44100",
            "--channels=1",
            "--format=f32",
            "-P",
            "stream.capture.sink=true",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()
}

fn decode_f32_samples(byte_buf: &[u8], sample_buf: &mut [f32]) {
    let (chunks, _) = byte_buf.as_chunks::<4>();
    for (dst, &src) in sample_buf.iter_mut().zip(chunks.iter()) {
        *dst = f32::from_le_bytes(src);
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

    /// Start async PipeWire capture loop gated by `playing_rx`.
    /// When `*playing_rx.borrow()` becomes `false` or the task is aborted, `pw-record`
    /// is terminated immediately via `kill_on_drop(true)` and awaited cleanly.
    pub async fn start_with_watch(self, mut playing_rx: watch::Receiver<bool>) -> Result<()> {
        let tx = self.tx;
        tokio::spawn(async move {
            let mut detector = BeatDetector::new(0.62, 0.10);
            let mut byte_buf = vec![0u8; CHUNK_BYTES];
            let mut sample_buf = vec![0.0f32; CHUNK_SAMPLES];
            let mut backoff_ms: u64 = 400;

            loop {
                if tx.is_closed() {
                    break;
                }

                // Wait with zero CPU wakeups until playback starts
                if !*playing_rx.borrow_and_update() {
                    send_idle_once(&tx);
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

                let mut child = match spawn_pw_monitor() {
                    Some(c) => {
                        info!("Started PipeWire sink monitor capture via pw-record");
                        backoff_ms = 400;
                        c
                    }
                    None => {
                        debug!("pw-record unavailable; falling back to zero BeatFrame");
                        send_idle_once(&tx);
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {
                                backoff_ms = (backoff_ms * 2).min(5000);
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

                let Some(mut stdout) = child.stdout.take() else {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    continue;
                };

                loop {
                    tokio::select! {
                        read_res = stdout.read_exact(&mut byte_buf) => {
                            match read_res {
                                Ok(_) => {
                                    decode_f32_samples(&byte_buf, &mut sample_buf);
                                    let df = detector.process(&sample_buf, SAMPLE_RATE, true);
                                    if tx.send(df.frame).is_err() {
                                        let _ = child.kill().await;
                                        let _ = child.wait().await;
                                        return;
                                    }
                                }
                                Err(e) => {
                                    warn!("PipeWire monitor stream ended ({e}); will retry safely");
                                    let _ = child.kill().await;
                                    let _ = child.wait().await;
                                    send_idle_once(&tx);
                                    tokio::select! {
                                        _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {
                                            backoff_ms = (backoff_ms * 2).min(5000);
                                        }
                                        changed = playing_rx.changed() => {
                                            if changed.is_err() { return; }
                                        }
                                        _ = tx.closed() => return,
                                    }
                                    break;
                                }
                            }
                        }
                        changed = playing_rx.changed() => {
                            if changed.is_err() || !*playing_rx.borrow_and_update() {
                                debug!("Playback paused; stopping PipeWire monitor stream");
                                let _ = child.kill().await;
                                let _ = child.wait().await;
                                send_idle_once(&tx);
                                if changed.is_err() {
                                    return;
                                }
                                break;
                            }
                        }
                        _ = tx.closed() => {
                            let _ = child.kill().await;
                            let _ = child.wait().await;
                            return;
                        }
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
