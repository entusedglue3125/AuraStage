//! SoundPlayer: plays a randomised key-press or key-release sound from a set.

use anyhow::Result;
use rand::Rng;
use std::path::PathBuf;
use tracing::warn;

/// Sound set configuration from set.json.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct SoundSet {
    pub name: String,
    pub detail: String,
}

pub struct SoundPlayer {
    sounds_dir: PathBuf,
    set_name: String,
    down_count: usize,
    up_count: usize,
}

impl SoundPlayer {
    pub fn new(set_name: &str) -> Result<Self> {
        let primary_dir = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("~/.local/share"))
            .join("aurastage")
            .join("sounds")
            .join(set_name);

        let sounds_dir = if primary_dir.exists() {
            primary_dir
        } else {
            fallback_exe_sounds_dir(set_name).unwrap_or(primary_dir)
        };

        // Count available sounds.
        let down_count = count_sound_files(&sounds_dir, "letter-down");
        let up_count = count_sound_files(&sounds_dir, "letter-up");

        Ok(Self {
            sounds_dir,
            set_name: set_name.to_string(),
            down_count,
            up_count,
        })
    }

    /// Name of the active sound set (e.g. "office" or "retro").
    #[must_use]
    pub fn set_name(&self) -> &str {
        &self.set_name
    }

    /// Play a random key-down sound (non-blocking).
    pub fn play_down(&self) {
        if self.down_count == 0 { return; }
        let idx = rand::thread_rng().gen_range(1..=self.down_count);
        let path = self.sounds_dir.join(format!("letter-down-{idx:02}.ogg"));
        self.play_file(&path);
    }

    /// Play a random key-up sound (non-blocking).
    pub fn play_up(&self) {
        if self.up_count == 0 { return; }
        let idx = rand::thread_rng().gen_range(1..=self.up_count);
        let path = self.sounds_dir.join(format!("letter-up-{idx:02}.ogg"));
        self.play_file(&path);
    }

    fn play_file(&self, path: &PathBuf) {
        if !path.exists() {
            return;
        }
        let path = path.clone();
        // Spawn a quick thread for non-blocking audio playback.
        std::thread::spawn(move || {
            if let Err(e) = play_ogg(&path) {
                warn!("Sound playback error: {e}");
            }
        });
    }
}

fn fallback_exe_sounds_dir(set_name: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let parent = exe.parent()?;
    for candidate in [
        parent.join("assets").join("sounds").join(set_name),
        parent.join("_internal").join("assets").join("sounds").join(set_name),
    ] {
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn count_sound_files(dir: &PathBuf, prefix: &str) -> usize {
    (1..=50)
        .take_while(|i| {
            dir.join(format!("{prefix}-{i:02}.ogg")).exists()
                || dir.join(format!("{prefix}-{i:02}.wav")).exists()
        })
        .count()
}

#[cfg(not(target_os = "windows"))]
fn play_ogg(path: &PathBuf) -> Result<()> {
    // Use `paplay` (PulseAudio) or `pw-play` (PipeWire) or `aplay` as fallback.
    let path_str = path.to_string_lossy();
    for cmd in &["pw-play", "paplay", "aplay"] {
        if std::process::Command::new(cmd)
            .arg(&*path_str)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return Ok(());
        }
    }
    warn!("No audio playback tool found (pw-play, paplay, aplay)");
    Ok(())
}

#[cfg(target_os = "windows")]
fn play_ogg(path: &PathBuf) -> Result<()> {
    // On Windows, attempt silent PowerShell WPF/MediaPlayer or WinMM fallback when .wav exists.
    let wav_path = path.with_extension("wav");
    if wav_path.exists() {
        let ps_cmd = format!(
            "(New-Object Media.SoundPlayer '{}').PlaySync()",
            wav_path.to_string_lossy().replace('\'', "''")
        );
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_cmd])
            .status();
    }
    Ok(())
}
