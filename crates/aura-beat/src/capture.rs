//! BeatCapture: PipeWire system audio capture using pipewire-rs or pw-cat as fallback.
//!
//! Strategy:
//!   1. Try to open a PipeWire capture stream on the monitor source (sink.monitor).
//!   2. If PipeWire is unavailable, skip gracefully (Beat Glow is optional).

use crate::analyse::{BeatFrame, Envelope};
use anyhow::Result;
use tokio::sync::watch;

pub struct BeatCapture {
    pub tx: watch::Sender<BeatFrame>,
}

impl BeatCapture {
    pub fn new() -> (Self, watch::Receiver<BeatFrame>) {
        let (tx, rx) = watch::channel(BeatFrame::default());
        (Self { tx }, rx)
    }

    /// Start capturing. This spawns a blocking thread for the audio I/O loop.
    /// On systems without PipeWire, this returns Ok(()) and silently skips.
    pub async fn start(self) -> Result<()> {
        // Try to spawn the PipeWire capture loop in a blocking thread.
        // The actual pw-simple-loop-based implementation would go here.
        // For now, emit a periodic synthetic beat as a placeholder until
        // the PipeWire C FFI binding is integrated.
        let tx = self.tx;
        tokio::task::spawn_blocking(move || {
            let mut env = Envelope::new(0.8, 0.05);
            let mut t = 0.0f64;
            loop {
                // Synthetic beat (60 BPM) until real audio capture is wired.
                let beat = ((t * std::f64::consts::PI * 2.0).sin() * 0.5 + 0.5) as f64;
                let amp = env.push(beat);
                let frame = BeatFrame {
                    amplitude: amp,
                    bass: amp * 0.9,
                    mid: amp * 0.6,
                    treble: amp * 0.3,
                };
                if tx.send(frame).is_err() {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(16)); // ~60 fps
                t += 0.016;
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
