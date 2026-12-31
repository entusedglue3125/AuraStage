//! SoundPlayer: plays a randomised key-press or key-release sound from a set.

use anyhow::{bail, Result};
use rand::Rng;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use tracing::warn;

const MAX_CONCURRENT_SOUNDS: usize = 8;
static ACTIVE_SOUNDS: AtomicUsize = AtomicUsize::new(0);

/// Validate a sound set directory name (ASCII alphanumeric, `-`, `_`; no path traversal).
#[must_use]
pub fn is_valid_sound_set_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

struct ActiveSoundGuard;

impl Drop for ActiveSoundGuard {
    fn drop(&mut self) {
        ACTIVE_SOUNDS.fetch_sub(1, Ordering::AcqRel);
    }
}

fn try_acquire_sound_slot() -> Option<ActiveSoundGuard> {
    let mut cur = ACTIVE_SOUNDS.load(Ordering::Acquire);
    while cur < MAX_CONCURRENT_SOUNDS {
        match ACTIVE_SOUNDS.compare_exchange_weak(
            cur,
            cur + 1,
            Ordering::AcqRel,
            Ordering::Acquire,
        ) {
            Ok(_) => return Some(ActiveSoundGuard),
            Err(next) => cur = next,
        }
    }
    None
}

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

fn default_data_local_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = dirs::data_local_dir()
        .or_else(|| std::env::var("LOCALAPPDATA").ok().map(PathBuf::from))
        .unwrap_or_else(std::env::temp_dir);

    #[cfg(target_os = "linux")]
    let base = dirs::data_local_dir()
        .or_else(|| std::env::var("XDG_DATA_HOME").ok().map(PathBuf::from))
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")))
        .unwrap_or_else(std::env::temp_dir);

    #[cfg(target_os = "macos")]
    let base = dirs::data_local_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join("Library").join("Application Support")))
        .unwrap_or_else(std::env::temp_dir);

    base
}

impl SoundPlayer {
    pub fn new(set_name: &str) -> Result<Self> {
        if !is_valid_sound_set_name(set_name) {
            bail!("Invalid sound set name");
        }

        let primary_dir = default_data_local_dir()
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

        #[cfg(target_os = "macos")]
        if (down_count > 0 || up_count > 0) && !has_macos_playable_sound(&sounds_dir) {
            warn!(
                set = %set_name,
                dir = %sounds_dir.display(),
                "Sound set contains only .ogg files and ffplay is unavailable; macOS afplay requires .caf or .wav"
            );
        }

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
        if self.down_count == 0 {
            return;
        }
        let idx = rand::thread_rng().gen_range(1..=self.down_count);
        let path = self.sounds_dir.join(format!("letter-down-{idx:02}.ogg"));
        self.play_file(&path);
    }

    /// Play a random key-up sound (non-blocking).
    pub fn play_up(&self) {
        if self.up_count == 0 {
            return;
        }
        let idx = rand::thread_rng().gen_range(1..=self.up_count);
        let path = self.sounds_dir.join(format!("letter-up-{idx:02}.ogg"));
        self.play_file(&path);
    }

    fn play_file(&self, path: &Path) {
        let Some(resolved) = resolve_playable_path(path) else {
            return;
        };
        let Some(guard) = try_acquire_sound_slot() else {
            return;
        };
        // Spawn a quick thread for non-blocking audio playback.
        std::thread::spawn(move || {
            let _guard = guard;
            if let Err(e) = play_ogg(&resolved) {
                warn!("Sound playback error: {e}");
            }
        });
    }
}

fn fallback_exe_sounds_dir(set_name: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let parent = exe.parent()?;
    if let Some(found) = [
        parent.join("assets").join("sounds").join(set_name),
        parent
            .join("_internal")
            .join("assets")
            .join("sounds")
            .join(set_name),
    ]
    .into_iter()
    .find(|candidate| candidate.exists())
    {
        return Some(found);
    }
    #[cfg(target_os = "macos")]
    {
        // In packaged Verse.app, aurastaged is at Contents/Resources/bin/aurastaged
        // while extraResources places sounds at Contents/Resources/assets/sounds/<set>.
        if let Some(resources_dir) = parent.parent() {
            let mac_candidate = resources_dir.join("assets").join("sounds").join(set_name);
            if mac_candidate.exists() {
                return Some(mac_candidate);
            }
        }
    }
    None
}

fn count_sound_files(dir: &Path, prefix: &str) -> usize {
    (1..=50)
        .take_while(|i| {
            dir.join(format!("{prefix}-{i:02}.ogg")).exists()
                || dir.join(format!("{prefix}-{i:02}.wav")).exists()
                || (cfg!(target_os = "macos")
                    && dir.join(format!("{prefix}-{i:02}.caf")).exists())
        })
        .count()
}

#[cfg(target_os = "macos")]
fn find_macos_ffplay() -> Option<&'static Path> {
    static FFPLAY: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    FFPLAY
        .get_or_init(|| {
            for candidate in [
                PathBuf::from("/opt/homebrew/bin/ffplay"),
                PathBuf::from("/usr/local/bin/ffplay"),
            ] {
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
            if let Ok(path_var) = std::env::var("PATH") {
                for dir in std::env::split_paths(&path_var) {
                    let candidate = dir.join("ffplay");
                    if candidate.is_file() {
                        return Some(candidate);
                    }
                }
            }
            None
        })
        .as_deref()
}

#[cfg(target_os = "macos")]
fn has_macos_playable_sound(dir: &Path) -> bool {
    if find_macos_ffplay().is_some() {
        return true;
    }
    ["letter-down-01", "letter-up-01"].iter().any(|stem| {
        dir.join(format!("{stem}.caf")).exists() || dir.join(format!("{stem}.wav")).exists()
    })
}

#[cfg(target_os = "linux")]
fn resolve_playable_path(path: &Path) -> Option<PathBuf> {
    for ext in ["ogg", "wav"] {
        let candidate = path.with_extension(ext);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn resolve_playable_path(path: &Path) -> Option<PathBuf> {
    // CoreAudio `afplay` natively decodes .caf and .wav (not .ogg Vorbis).
    for ext in ["caf", "wav"] {
        let candidate = path.with_extension(ext);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    // Only return .ogg on macOS if ffplay is actually installed so we don't spawn dead threads.
    if find_macos_ffplay().is_some() {
        let ogg = path.with_extension("ogg");
        if ogg.exists() {
            return Some(ogg);
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn resolve_playable_path(path: &Path) -> Option<PathBuf> {
    let wav = path.with_extension("wav");
    if wav.exists() {
        return Some(wav);
    }
    None
}

#[cfg(target_os = "linux")]
fn play_ogg(path: &Path) -> Result<()> {
    // Use `pw-play` (PipeWire) or `paplay` (PulseAudio) or `aplay` as fallback.
    for cmd in &["pw-play", "paplay", "aplay"] {
        if std::process::Command::new(cmd)
            .arg(path)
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

#[cfg(target_os = "macos")]
fn play_ogg(path: &Path) -> Result<()> {
    // Use macOS CoreAudio CLI `afplay` for .caf/.wav, and optional `ffplay` for .ogg.
    if !path.exists() {
        return Ok(());
    }

    if path.extension().and_then(|e| e.to_str()) == Some("ogg") {
        let Some(ffplay) = find_macos_ffplay() else {
            return Ok(());
        };
        match std::process::Command::new(ffplay)
            .args(["-nodisp", "-autoexit", "-loglevel", "quiet"])
            .arg(path)
            .status()
        {
            Ok(status) if status.success() => {}
            Ok(status) => warn!(
                status = %status,
                path = %path.display(),
                "ffplay exited with non-zero status"
            ),
            Err(e) => warn!(
                error = %e,
                path = %path.display(),
                "Failed to invoke ffplay for OGG playback"
            ),
        }
        return Ok(());
    }

    match std::process::Command::new("/usr/bin/afplay")
        .arg(path)
        .status()
    {
        Ok(status) if status.success() => {}
        Ok(status) => warn!(
            status = %status,
            path = %path.display(),
            "afplay exited with non-zero status"
        ),
        Err(e) => warn!(
            error = %e,
            path = %path.display(),
            "Failed to invoke afplay for CoreAudio playback"
        ),
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn play_ogg(path: &Path) -> Result<()> {
    // On Windows, attempt silent PowerShell Media.SoundPlayer when .wav exists.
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_sound_set_names() {
        assert!(is_valid_sound_set_name("office"));
        assert!(is_valid_sound_set_name("retro_01-pack"));
        assert!(!is_valid_sound_set_name(""));
        assert!(!is_valid_sound_set_name(".."));
        assert!(!is_valid_sound_set_name("../etc"));
        assert!(!is_valid_sound_set_name("office/sub"));
        assert!(!is_valid_sound_set_name("office\\sub"));
        assert!(!is_valid_sound_set_name(".hidden"));
        assert!(SoundPlayer::new("../etc").is_err());
    }
}
