//! Beat analysis: RMS energy in multiple frequency bands.

/// A single analysed audio frame.
#[derive(Debug, Clone, Default)]
pub struct BeatFrame {
    /// Overall amplitude [0.0, 1.0].
    pub amplitude: f64,
    /// Low-frequency energy (bass) [0.0, 1.0].
    pub bass: f64,
    /// Mid-frequency energy [0.0, 1.0].
    pub mid: f64,
    /// High-frequency energy (treble) [0.0, 1.0].
    pub treble: f64,
}

/// Compute RMS energy of a PCM sample buffer (f32, interleaved, any channel count).
pub fn compute_rms(samples: &[f32]) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    let mean_sq = samples.iter().map(|&s| (s as f64).powi(2)).sum::<f64>() / samples.len() as f64;
    mean_sq.sqrt().min(1.0)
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
