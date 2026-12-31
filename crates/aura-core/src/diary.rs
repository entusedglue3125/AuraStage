//! Listening diary: local-only play history.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use anyhow::Result;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiaryAlbum {
    pub id: String,
    pub album: String,
    pub artist: String,
    pub artwork_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayRecord {
    pub album_id: String,
    pub played_at: String,   // ISO 8601
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Diary {
    pub albums: Vec<DiaryAlbum>,
    pub plays: Vec<PlayRecord>,
}

impl Diary {
    #[must_use]
    pub fn path() -> PathBuf {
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

        base.join("aurastage").join("diary.json")
    }

    pub fn load() -> Self {
        let path = Self::path();
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<()> {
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
