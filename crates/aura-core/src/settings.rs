//! AuraStageSettings: persisted user preferences.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Island display shape.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum IslandShape {
    #[default]
    Classic,
    Floating,
}

/// Island visual look.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum IslandLook {
    #[default]
    Glass,
    Black,
}

/// Lyrics display style.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LyricsStyle {
    Lines,
    #[default]
    BigWords,
    Lens,
    Stars,
    Terminal,
}

/// Desktop widget mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum DesktopMode {
    #[default]
    Turntable,
    Sleeve,
    Aura,
}

/// Full settings schema.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AuraStageSettings {
    pub island_shape: IslandShape,
    pub island_look: IslandLook,
    pub weather_enabled: bool,
    pub lyrics_enabled: bool,
    pub lyrics_style: LyricsStyle,
    pub beat_glow_enabled: bool,
    pub desktop_mode: DesktopMode,
    pub desktop_widget_visible: bool,
    pub face_unlock_enabled: bool,
    pub michael_enabled: bool,
    pub michael_sounds: String,
    pub unlock_sound: bool,
    pub diary_enabled: bool,
    pub license_code: Option<String>,
    pub auto_update: bool,
}

impl Default for AuraStageSettings {
    fn default() -> Self {
        Self {
            island_shape: IslandShape::Classic,
            island_look: IslandLook::Glass,
            weather_enabled: true,
            lyrics_enabled: true,
            lyrics_style: LyricsStyle::BigWords,
            beat_glow_enabled: true,
            desktop_mode: DesktopMode::Turntable,
            desktop_widget_visible: false,
            face_unlock_enabled: false,
            michael_enabled: false,
            michael_sounds: "office".to_string(),
            unlock_sound: true,
            diary_enabled: true,
            license_code: None,
            auto_update: true,
        }
    }
}

impl AuraStageSettings {
    /// Path to the settings file.
    #[must_use]
    pub fn path() -> PathBuf {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("~/.config"))
            .join("aurastage")
            .join("settings.json")
    }

    /// Load settings from disk, returning defaults if the file is absent or corrupt.
    pub fn load() -> Self {
        let path = Self::path();
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    /// Persist settings to disk atomically.
    pub fn save(&self) -> anyhow::Result<()> {
        let path = Self::path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(self)?)?;
        std::fs::rename(tmp, path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_settings_defaults() {
        let s = AuraStageSettings::default();
        assert_eq!(s.island_shape, IslandShape::Classic);
        assert_eq!(s.island_look, IslandLook::Glass);
        assert!(s.weather_enabled);
        assert!(s.lyrics_enabled);
        assert!(s.beat_glow_enabled);
        assert_eq!(s.desktop_mode, DesktopMode::Turntable);
        assert_eq!(s.lyrics_style, LyricsStyle::BigWords);
    }

    #[test]
    fn test_settings_json_roundtrip() {
        let s = AuraStageSettings::default();
        let json = serde_json::to_string(&s).expect("serialize");
        let parsed: AuraStageSettings = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed.island_shape, s.island_shape);
        assert_eq!(parsed.island_look, s.island_look);
    }
}
