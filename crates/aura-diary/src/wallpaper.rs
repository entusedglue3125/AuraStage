//! WallpaperStore: fetches and caches wallpaper listings from aurastage.dev CDN.

use anyhow::{bail, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
#[cfg(target_os = "linux")]
use tracing::debug;

pub const WALLPAPER_BASE: &str = "https://aurastage.dev/wallpapers";
#[cfg(target_os = "linux")]
const MAX_WALLPAPER_BYTES: usize = 50 * 1024 * 1024;

/// Returns `true` if `name` is a safe single-component wallpaper identifier
/// (ASCII alphanumeric, `-`, `_`, max 128 chars; no path separators or `..`).
#[must_use]
pub fn is_valid_wallpaper_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Construct full wallpaper image URL from name.
#[must_use]
pub fn wallpaper_url(name: &str) -> String {
    format!("{WALLPAPER_BASE}/{name}.jpg")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Wallpaper {
    pub name: String,
    pub title: String,
    pub thumbnail_url: String,
    pub full_url: String,
}

pub struct WallpaperStore {
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    client: Client,
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    cache_dir: PathBuf,
}

impl WallpaperStore {
    pub fn new() -> Self {
        let client = Client::builder()
            .user_agent("aurastage/0.1")
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(20))
            .build()
            .unwrap_or_default();
        #[cfg(target_os = "windows")]
        let base = dirs::cache_dir()
            .or_else(|| std::env::var("LOCALAPPDATA").ok().map(PathBuf::from))
            .unwrap_or_else(std::env::temp_dir);

        #[cfg(target_os = "linux")]
        let base = dirs::cache_dir()
            .or_else(|| std::env::var("XDG_CACHE_HOME").ok().map(PathBuf::from))
            .or_else(|| dirs::home_dir().map(|h| h.join(".cache")))
            .unwrap_or_else(std::env::temp_dir);

        #[cfg(target_os = "macos")]
        let base = dirs::cache_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join("Library").join("Caches")))
            .unwrap_or_else(std::env::temp_dir);

        let cache_dir = base.join("aurastage").join("wallpapers");
        Self { client, cache_dir }
    }

    /// Set a wallpaper as the current desktop background.
    /// Downloads the full-res image to cache, then applies it on Linux via `gsettings`, `feh`, or `swaybg`.
    pub async fn set_wallpaper(&self, wallpaper: &Wallpaper) -> Result<()> {
        if !is_valid_wallpaper_name(&wallpaper.name) {
            bail!("Invalid wallpaper name");
        }

        #[cfg(target_os = "macos")]
        {
            let _ = wallpaper;
            bail!("Wallpaper switching is not supported on macOS")
        }

        #[cfg(target_os = "windows")]
        {
            let _ = wallpaper;
            bail!("Wallpaper switching is not supported on Windows")
        }

        #[cfg(target_os = "linux")]
        {
            let url_lower = wallpaper.full_url.trim().to_ascii_lowercase();
            if !(url_lower.starts_with("https://") || url_lower.starts_with("http://")) {
                bail!("Invalid wallpaper URL scheme");
            }

            let cache_path = self.cache_dir.join(format!("{}.jpg", wallpaper.name));
            std::fs::create_dir_all(&self.cache_dir)?;

            // Download if not cached.
            if !cache_path.exists() {
                debug!(url = %wallpaper.full_url, "Downloading wallpaper");
                let resp = self
                    .client
                    .get(wallpaper.full_url.trim())
                    .send()
                    .await?
                    .error_for_status()?;
                if let Some(len) = resp.content_length() {
                    if len as usize > MAX_WALLPAPER_BYTES {
                        bail!("Wallpaper exceeds maximum allowed size");
                    }
                }
                let bytes = resp.bytes().await?;
                if bytes.len() > MAX_WALLPAPER_BYTES {
                    bail!("Wallpaper exceeds maximum allowed size");
                }
                std::fs::write(&cache_path, &bytes)?;
            }

            // Try gsettings (GNOME), then feh, then swaybg (Wayland).
            let path_str = cache_path.to_string_lossy();
            if std::process::Command::new("gsettings")
                .args(["set", "org.gnome.desktop.background", "picture-uri", &format!("file://{path_str}")])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
            {
                return Ok(());
            }

            if std::process::Command::new("feh")
                .args(["--bg-scale", &path_str])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
            {
                return Ok(());
            }

            std::process::Command::new("swaybg")
                .args(["-i", &path_str, "-m", "fill"])
                .spawn()?;

            Ok(())
        }
    }
}

impl Default for WallpaperStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_traversal_wallpaper_names() {
        assert!(is_valid_wallpaper_name("alpine-sunset_01"));
        assert!(!is_valid_wallpaper_name(""));
        assert!(!is_valid_wallpaper_name(".."));
        assert!(!is_valid_wallpaper_name("../etc/passwd"));
        assert!(!is_valid_wallpaper_name("dir/file"));
        assert!(!is_valid_wallpaper_name("dir\\file"));
        assert!(!is_valid_wallpaper_name("name.jpg"));
    }
}
