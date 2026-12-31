//! AuraStageSettings: persisted user preferences.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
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
    Ship,
    Visual,
    Branches,
    Web,
    Constellation,
    Bubble,
    Flow,
    Glyphs,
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

fn default_true() -> bool {
    true
}

fn default_monitor_selection() -> String {
    "all".to_string()
}

fn default_font_family() -> String {
    "sf_sans".to_string()
}

fn default_text_scale_pct() -> u32 {
    100
}

fn default_lyric_color() -> String {
    "#FFFFFF".to_string()
}

fn default_highlight_color() -> String {
    "#FF5500".to_string()
}

fn default_secondary_color() -> String {
    "#B8C4D4".to_string()
}

fn default_now_playing_widget() -> String {
    "top_island".to_string()
}

fn default_standby_design() -> String {
    "cover".to_string()
}

fn default_pinned_styles() -> Vec<String> {
    vec![
        "big_words".to_string(),
        "ship".to_string(),
        "branches".to_string(),
        "bubble".to_string(),
    ]
}

fn default_youtube_sync_mode() -> String {
    "auto".to_string()
}

fn default_youtube_caption_lang() -> String {
    "auto".to_string()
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
    #[serde(default = "default_true")]
    pub lyrics_overlay_enabled: bool,
    #[serde(default = "default_true")]
    pub edge_glow_enabled: bool,
    #[serde(default)]
    pub stage_mode_enabled: bool,
    #[serde(default)]
    pub standby_mode_enabled: bool,
    #[serde(default = "default_standby_design")]
    pub standby_design: String,
    #[serde(default = "default_true")]
    pub standby_show_clock: bool,
    #[serde(default = "default_true")]
    pub keep_screen_awake: bool,
    #[serde(default = "default_monitor_selection")]
    pub monitor_selection: String,
    #[serde(default)]
    pub enabled_monitors: Vec<String>,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_text_scale_pct")]
    pub text_scale_pct: u32,
    #[serde(default = "default_true")]
    pub match_album_cover: bool,
    #[serde(default = "default_lyric_color")]
    pub lyric_color: String,
    #[serde(default = "default_highlight_color")]
    pub highlight_color: String,
    #[serde(default = "default_secondary_color")]
    pub secondary_color: String,
    #[serde(default = "default_now_playing_widget")]
    pub now_playing_widget: String,
    #[serde(default = "default_pinned_styles")]
    pub pinned_styles: Vec<String>,
    #[serde(default)]
    pub sync_offset_ms: i32,
    #[serde(default)]
    pub sync_offset_track_key: String,
    #[serde(default = "default_youtube_sync_mode")]
    pub youtube_sync_mode: String,
    #[serde(default = "default_youtube_caption_lang")]
    pub youtube_caption_lang: String,
    pub desktop_mode: DesktopMode,
    pub desktop_widget_visible: bool,
    pub face_unlock_enabled: bool,
    pub michael_enabled: bool,
    pub michael_sounds: String,
    pub unlock_sound: bool,
    pub diary_enabled: bool,
    pub license_code: Option<String>,
    pub auto_update: bool,
    /// Preserve unknown/frontend-specific settings (e.g., edgeGlowMode, colorPreset) across daemon round-trips.
    #[serde(flatten)]
    pub extra: HashMap<String, serde_json::Value>,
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
            lyrics_overlay_enabled: true,
            edge_glow_enabled: true,
            stage_mode_enabled: false,
            standby_mode_enabled: false,
            standby_design: default_standby_design(),
            standby_show_clock: true,
            keep_screen_awake: true,
            monitor_selection: "all".to_string(),
            enabled_monitors: Vec::new(),
            font_family: default_font_family(),
            text_scale_pct: default_text_scale_pct(),
            match_album_cover: true,
            lyric_color: default_lyric_color(),
            highlight_color: default_highlight_color(),
            secondary_color: default_secondary_color(),
            now_playing_widget: default_now_playing_widget(),
            pinned_styles: default_pinned_styles(),
            sync_offset_ms: 0,
            sync_offset_track_key: String::new(),
            youtube_sync_mode: default_youtube_sync_mode(),
            youtube_caption_lang: default_youtube_caption_lang(),
            desktop_mode: DesktopMode::Turntable,
            desktop_widget_visible: false,
            face_unlock_enabled: false,
            michael_enabled: false,
            michael_sounds: "office".to_string(),
            unlock_sound: true,
            diary_enabled: true,
            license_code: None,
            auto_update: true,
            extra: HashMap::new(),
        }
    }
}

impl AuraStageSettings {
    /// Path to the settings file.
    #[must_use]
    pub fn path() -> PathBuf {
        #[cfg(target_os = "windows")]
        let base = dirs::config_dir()
            .or_else(|| std::env::var("APPDATA").ok().map(PathBuf::from))
            .unwrap_or_else(std::env::temp_dir);

        #[cfg(target_os = "linux")]
        let base = dirs::config_dir()
            .or_else(|| std::env::var("XDG_CONFIG_HOME").ok().map(PathBuf::from))
            .unwrap_or_else(std::env::temp_dir);

        #[cfg(target_os = "macos")]
        let base = dirs::config_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join("Library").join("Application Support")))
            .unwrap_or_else(std::env::temp_dir);

        base.join("aurastage").join("settings.json")
    }

    /// Load settings from disk, returning defaults if the file is absent or corrupt.
    pub fn load() -> Self {
        let path = Self::path();
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    /// Persist settings to disk atomically with owner-only permissions on Unix.
    pub fn save(&self) -> anyhow::Result<()> {
        let path = Self::path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let tmp = path.with_extension(format!("json.{}.tmp", std::process::id()));
        std::fs::write(&tmp, serde_json::to_string_pretty(self)?)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
        }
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

    #[test]
    fn test_phase1_overlay_migration_defaults_from_legacy_json() {
        let legacy = r#"{"island_shape":"floating","lyrics_enabled":true}"#;
        let parsed: AuraStageSettings = serde_json::from_str(legacy).expect("migrate legacy json");
        assert!(parsed.lyrics_overlay_enabled);
        assert!(!parsed.stage_mode_enabled);
        assert!(!parsed.standby_mode_enabled);
        assert_eq!(parsed.standby_design, "cover");
        assert!(parsed.standby_show_clock);
        assert!(parsed.keep_screen_awake);
        assert_eq!(parsed.monitor_selection, "all");
        assert!(parsed.enabled_monitors.is_empty());
        assert_eq!(parsed.font_family, "sf_sans");
        assert_eq!(parsed.text_scale_pct, 100);
        assert!(parsed.match_album_cover);
        assert_eq!(parsed.now_playing_widget, "top_island");
        assert_eq!(parsed.pinned_styles, default_pinned_styles());
        assert_eq!(parsed.sync_offset_ms, 0);
    }

    #[test]
    fn test_youtube_settings_migration_and_roundtrip() {
        let legacy = r#"{"island_shape":"classic","lyrics_enabled":true}"#;
        let parsed: AuraStageSettings = serde_json::from_str(legacy).expect("migrate legacy json");
        assert_eq!(parsed.youtube_sync_mode, "auto");
        assert_eq!(parsed.youtube_caption_lang, "auto");

        let custom = AuraStageSettings {
            youtube_sync_mode: "captions_first".to_string(),
            youtube_caption_lang: "en".to_string(),
            ..Default::default()
        };
        let encoded = serde_json::to_string(&custom).expect("serialize");
        let roundtrip: AuraStageSettings = serde_json::from_str(&encoded).expect("deserialize");
        assert_eq!(roundtrip.youtube_sync_mode, "captions_first");
        assert_eq!(roundtrip.youtube_caption_lang, "en");
    }

    #[test]
    fn test_settings_preserves_unknown_frontend_fields() {
        let raw = r#"{
            "island_shape": "floating",
            "colorPreset": "album",
            "edgeGlowMode": "music_sync",
            "edgeThickness": 6,
            "reduceMotion": true
        }"#;
        let parsed: AuraStageSettings = serde_json::from_str(raw).expect("parse with extra fields");
        let reserialized = serde_json::to_value(&parsed).expect("serialize");
        assert_eq!(reserialized["colorPreset"], "album");
        assert_eq!(reserialized["edgeGlowMode"], "music_sync");
        assert_eq!(reserialized["edgeThickness"], 6);
        assert_eq!(reserialized["reduceMotion"], true);
    }

    #[test]
    fn test_lyrics_style_json_roundtrip() {
        let cases = [
            ("lines", LyricsStyle::Lines),
            ("big_words", LyricsStyle::BigWords),
            ("lens", LyricsStyle::Lens),
            ("stars", LyricsStyle::Stars),
            ("terminal", LyricsStyle::Terminal),
            ("ship", LyricsStyle::Ship),
            ("visual", LyricsStyle::Visual),
            ("branches", LyricsStyle::Branches),
            ("web", LyricsStyle::Web),
            ("constellation", LyricsStyle::Constellation),
            ("bubble", LyricsStyle::Bubble),
            ("flow", LyricsStyle::Flow),
            ("glyphs", LyricsStyle::Glyphs),
        ];
        for (raw, expected) in cases {
            let quoted = format!("\"{raw}\"");
            let parsed: LyricsStyle = serde_json::from_str(&quoted)
                .unwrap_or_else(|e| panic!("deserialize {raw}: {e}"));
            assert_eq!(parsed, expected);
            let encoded = serde_json::to_string(&parsed)
                .unwrap_or_else(|e| panic!("serialize {raw}: {e}"));
            assert_eq!(encoded, quoted);
        }
    }
}
