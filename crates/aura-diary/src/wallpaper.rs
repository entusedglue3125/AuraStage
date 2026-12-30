//! WallpaperStore: fetches and caches wallpaper listings from aurastage.dev CDN.

use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tracing::debug;

pub const WALLPAPER_BASE: &str = "https://aurastage.dev/wallpapers";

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
    client: Client,
    cache_dir: PathBuf,
}

impl WallpaperStore {
    pub fn new() -> Self {
        let client = Client::builder()
            .user_agent("aurastage/0.1")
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
        let cache_path = self.cache_dir.join(format!("{}.jpg", wallpaper.name));
        std::fs::create_dir_all(&self.cache_dir)?;

        // Download if not cached.
        if !cache_path.exists() {
            debug!(url = %wallpaper.full_url, "Downloading wallpaper");
            let bytes = self.client.get(&wallpaper.full_url).send().await?.bytes().await?;
            std::fs::write(&cache_path, &bytes)?;
        }

        #[cfg(target_os = "linux")]
        {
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

        #[cfg(target_os = "macos")]
        {
            let _ = cache_path;
            anyhow::bail!("Wallpaper switching is not supported on macOS")
        }

        #[cfg(target_os = "windows")]
        {
            let _ = cache_path;
            anyhow::bail!("Wallpaper switching is not supported on Windows")
        }
    }
}

impl Default for WallpaperStore {
    fn default() -> Self {
        Self::new()
    }
}
