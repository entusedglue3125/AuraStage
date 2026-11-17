//! WallpaperStore: fetches and caches wallpaper listings from needlemac.com CDN.

use anyhow::Result;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tracing::debug;

pub const WALLPAPER_BASE: &str = "https://needlemac.com/wallpapers";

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
            .user_agent("needle-linux/0.1")
            .build()
            .unwrap_or_default();
        let cache_dir = dirs::cache_dir()
            .unwrap_or_else(|| PathBuf::from("~/.cache"))
            .join("needle-linux")
            .join("wallpapers");
        Self { client, cache_dir }
    }

    /// Set a wallpaper as the current desktop background.
    /// Downloads the full-res image to cache, then calls `feh` or `gsettings`.
    pub async fn set_wallpaper(&self, wallpaper: &Wallpaper) -> Result<()> {
        let cache_path = self.cache_dir.join(format!("{}.jpg", wallpaper.name));
        std::fs::create_dir_all(&self.cache_dir)?;

        // Download if not cached.
        if !cache_path.exists() {
            debug!(url = %wallpaper.full_url, "Downloading wallpaper");
            let bytes = self.client.get(&wallpaper.full_url).send().await?.bytes().await?;
            std::fs::write(&cache_path, &bytes)?;
        }

        // Try gsettings (GNOME), then feh, then xwallpaper.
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

        // Last resort: swaybg (Wayland)
        std::process::Command::new("swaybg")
            .args(["-i", &path_str, "-m", "fill"])
            .spawn()?;

        Ok(())
    }
}

impl Default for WallpaperStore {
    fn default() -> Self {
        Self::new()
    }
}
