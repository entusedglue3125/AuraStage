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
        dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("~/.local/share"))
            .join("needle-linux")
            .join("diary.json")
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
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string_pretty(self)?)?;
        std::fs::rename(tmp, path)?;
        Ok(())
    }
}
