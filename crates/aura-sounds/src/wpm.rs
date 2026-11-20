//! WpmCounter: words-per-minute counter for Michael the Typing Buddy.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

const WINDOW_SECS: f64 = 60.0;

/// Counts words per minute using a sliding 60-second window.
pub struct WpmCounter {
    keystrokes: VecDeque<Instant>,
    chars_per_word: f64,
}

impl WpmCounter {
    pub fn new() -> Self {
        Self {
            keystrokes: VecDeque::new(),
            chars_per_word: 5.0, // Standard: 5 chars = 1 word
        }
    }

    /// Call on each key-down event.
    pub fn record_keystroke(&mut self) {
        let now = Instant::now();
        self.keystrokes.push_back(now);
        // Trim old keystrokes outside the window.
        while let Some(&front) = self.keystrokes.front() {
            if now.duration_since(front) > Duration::from_secs_f64(WINDOW_SECS) {
                self.keystrokes.pop_front();
            } else {
                break;
            }
        }
    }

    /// Current WPM.
    pub fn wpm(&self) -> f64 {
        let count = self.keystrokes.len() as f64;
        (count / self.chars_per_word) * (60.0 / WINDOW_SECS)
    }
}

impl Default for WpmCounter {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zero_on_empty() {
        let counter = WpmCounter::new();
        assert_eq!(counter.wpm(), 0.0);
    }

    #[test]
    fn counts_keystrokes() {
        let mut counter = WpmCounter::new();
        for _ in 0..100 {
            counter.record_keystroke();
        }
        // 100 keystrokes / 5 chars_per_word = 20 words in 60s = 20 WPM
        assert!((counter.wpm() - 20.0).abs() < 1.0);
    }
}
