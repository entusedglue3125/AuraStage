//! Beat analysis: RMS energy in multiple frequency bands via IIR bandpass filters.

use serde::{Deserialize, Serialize};

/// A single analysed audio frame.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BeatFrame {
    /// Overall amplitude [0.0, 1.0].
    pub amplitude: f64,
    /// Low-frequency energy (bass) [0.0, 1.0].
    pub bass: f64,
    /// Mid-frequency energy [0.0, 1.0].
    pub mid: f64,
    /// High-frequency energy (treble) [0.0, 1.0].
    pub treble: f64,
    /// Smoothed attack/release beat envelope [0.0, 1.0].
    #[serde(default)]
    pub beat_env: f64,
    /// Whether real PipeWire audio capture is active.
    #[serde(default)]
    pub active_capture: bool,
}

/// Compute RMS energy of a PCM sample buffer (f32, interleaved, any channel count).
pub fn compute_rms(samples: &[f32]) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    let mean_sq = samples.iter().map(|&s| (s as f64).powi(2)).sum::<f64>() / samples.len() as f64;
    mean_sq.sqrt().min(1.0)
}

/// Single-pole IIR low-pass filter: returns filtered sample buffer.
fn lowpass_buf(samples: &[f32], cutoff_hz: f32, sample_rate: f32) -> Vec<f64> {
    use std::f64::consts::PI;
    let rc = 1.0 / (2.0 * PI * cutoff_hz as f64);
    let dt = 1.0 / sample_rate as f64;
    let alpha = dt / (rc + dt);
    let mut prev = 0.0f64;
    samples.iter().map(|&s| {
        prev = alpha * s as f64 + (1.0 - alpha) * prev;
        prev
    }).collect()
}

/// Single-pole IIR high-pass filter applied to a f64 buffer.
fn highpass_f64(buf: &[f64], cutoff_hz: f32, sample_rate: f32) -> Vec<f64> {
    use std::f64::consts::PI;
    let rc = 1.0 / (2.0 * PI * cutoff_hz as f64);
    let dt = 1.0 / sample_rate as f64;
    let alpha = rc / (rc + dt);
    let mut prev_x = 0.0f64;
    let mut prev_y = 0.0f64;
    buf.iter().map(|&x| {
        let y = alpha * (prev_y + x - prev_x);
        prev_x = x;
        prev_y = y;
        y
    }).collect()
}

/// Compute RMS of a f64 buffer, normalised to [0, 1].
fn rms_f64(buf: &[f64]) -> f64 {
    if buf.is_empty() { return 0.0; }
    let ms = buf.iter().map(|&v| v * v).sum::<f64>() / buf.len() as f64;
    ms.sqrt().min(1.0)
}

/// Analyse a PCM chunk and split energy into bass / mid / treble bands via IIR filters.
///
/// * Bass:   20–250 Hz   (LP@250 → HP@20)
/// * Mid:    250–4000 Hz (LP@4000 → HP@250)
/// * Treble: 4000–20000 Hz (HP@4000)
///
/// Each field is in [0.0, 1.0]; overall amplitude is wideband RMS.
pub fn analyze_pcm_chunk(samples: &[f32], sample_rate: f32) -> BeatFrame {
    if samples.is_empty() {
        return BeatFrame::default();
    }
    // Bass: LP@250 → HP@20
    let lp250 = lowpass_buf(samples, 250.0, sample_rate);
    let bass_buf = highpass_f64(&lp250, 20.0, sample_rate);
    let bass = rms_f64(&bass_buf);

    // Mid: LP@4000 → HP@250 (cascade: start from LP@4000 of original)
    let lp4k = lowpass_buf(samples, 4000.0, sample_rate);
    let mid_buf = highpass_f64(&lp4k, 250.0, sample_rate);
    let mid = rms_f64(&mid_buf);

    // Treble: HP@4000
    let lp4k_f64: Vec<f64> = samples.iter().map(|&s| s as f64).collect();
    let treble_buf = highpass_f64(&lp4k_f64, 4000.0, sample_rate);
    let treble = rms_f64(&treble_buf);

    let amplitude = compute_rms(samples);
    BeatFrame {
        amplitude,
        bass,
        mid,
        treble,
        beat_env: bass,
        active_capture: false,
    }
}

/// Output of one `BeatDetector::process()` call.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DetectorFrame {
    /// Smoothed beat envelope [0.0, 1.0].
    pub beat_env: f64,
    /// Whether audio capture is considered active (not silenced/disabled).
    pub active_capture: bool,
    /// Full analysed frequency-band frame.
    pub frame: BeatFrame,
}

/// Stateful beat detector: wraps `analyze_pcm_chunk` with adaptive gain and an
/// attack/decay envelope applied to bass energy so edge glow reacts cleanly without jitter.
pub struct BeatDetector {
    env: Envelope,
    peak_bass: f64,
}

impl BeatDetector {
    /// Create a detector with given attack (0–1) and decay (0–1) coefficients.
    /// Recommended: `attack ≈ 0.65`, `decay ≈ 0.08`.
    pub fn new(attack: f64, decay: f64) -> Self {
        Self {
            env: Envelope::new(attack, decay),
            peak_bass: 0.16,
        }
    }

    /// Process one PCM chunk. `active` should be `false` when capture is paused/disabled.
    pub fn process(&mut self, samples: &[f32], sample_rate: f32, active: bool) -> DetectorFrame {
        if !active || samples.is_empty() {
            let beat_env = self.env.push(0.0);
            let mut frame = BeatFrame::default();
            frame.beat_env = beat_env;
            frame.active_capture = false;
            return DetectorFrame {
                beat_env,
                active_capture: false,
                frame,
            };
        }

        let mut frame = analyze_pcm_chunk(samples, sample_rate);
        // Track slow adaptive bass peak so low/medium desktop volume still pulses clearly,
        // while pure silence (bass ~= 0.0) stays at 0.0.
        self.peak_bass = (self.peak_bass * 0.992).max(frame.bass).max(0.14);
        let normalized_bass = if frame.bass < 0.002 {
            0.0
        } else {
            (frame.bass / self.peak_bass).clamp(0.0, 1.0)
        };
        let beat_env = self.env.push(normalized_bass);
        frame.beat_env = beat_env;
        frame.active_capture = true;

        DetectorFrame {
            beat_env,
            active_capture: true,
            frame,
        }
    }
}

/// Apply a simple attack/decay envelope to smooth amplitude changes.
pub struct Envelope {
    pub value: f64,
    pub attack: f64,   // 0.0 – 1.0 per frame (fast attack)
    pub decay: f64,    // 0.0 – 1.0 per frame (slow decay)
}

impl Envelope {
    pub fn new(attack: f64, decay: f64) -> Self {
        Self { value: 0.0, attack, decay }
    }

    pub fn push(&mut self, input: f64) -> f64 {
        if input > self.value {
            self.value = self.value + (input - self.value) * self.attack;
        } else {
            self.value = self.value * (1.0 - self.decay);
        }
        self.value
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    fn gen_sine(freq_hz: f32, sample_rate: f32, len: usize, amp: f32) -> Vec<f32> {
        (0..len)
            .map(|i| amp * (2.0 * PI * freq_hz * (i as f32) / sample_rate).sin())
            .collect()
    }

    #[test]
    fn fft_isolates_bass_from_treble_cleanly() {
        let bass_pcm = gen_sine(75.0, 44100.0, 1024, 0.8);
        let treble_pcm = gen_sine(6000.0, 44100.0, 1024, 0.8);

        let bass_frame = analyze_pcm_chunk(&bass_pcm, 44100.0);
        let treble_frame = analyze_pcm_chunk(&treble_pcm, 44100.0);

        assert!(bass_frame.bass > 0.35, "expected high bass energy, got {}", bass_frame.bass);
        assert!(bass_frame.treble < 0.08, "expected low treble bleed, got {}", bass_frame.treble);
        assert!(treble_frame.treble > 0.35, "expected high treble energy, got {}", treble_frame.treble);
        assert!(treble_frame.bass < 0.08, "expected low bass bleed, got {}", treble_frame.bass);
    }

    #[test]
    fn beat_envelope_smooths_attack_release_and_decays_to_silence() {
        let mut detector = BeatDetector::new(0.65, 0.08);
        let silence = vec![0.0f32; 1024];
        let kick = gen_sine(65.0, 44100.0, 1024, 0.9);

        let f_kick = detector.process(&kick, 44100.0, true);
        assert!(f_kick.beat_env > 0.25);
        assert!(f_kick.active_capture);

        let f_decay1 = detector.process(&silence, 44100.0, true);
        let f_decay2 = detector.process(&silence, 44100.0, true);
        assert!(f_decay1.beat_env < f_kick.beat_env);
        assert!(f_decay2.beat_env < f_decay1.beat_env);
        assert!(f_decay2.beat_env >= 0.0);
    }
}
