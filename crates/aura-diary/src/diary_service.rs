//! DiaryService: persists and queries the listening diary.

use aura_core::{diary::Diary, track::Track};
use std::sync::Arc;
use tokio::sync::Mutex;
use tracing::debug;
use anyhow::Result;

pub struct DiaryService {
    diary: Arc<Mutex<Diary>>,
}

impl DiaryService {
    pub async fn new() -> Result<Self> {
        let diary = Diary::load();
        Ok(Self {
            diary: Arc::new(Mutex::new(diary)),
        })
    }

    /// Record a track play. Called when track changes or first plays.
    pub async fn record_play(&self, track: &Track) -> Result<()> {
        let Some(title) = &track.title else { return Ok(()) };
        let Some(artist) = &track.artist else { return Ok(()) };

        let mut diary = self.diary.lock().await;
        let now = chrono::Utc::now().to_rfc3339();
        let album_id = format!("{artist}::{}", track.album.as_deref().unwrap_or(title));

        // Ensure album is registered.
        if !diary.albums.iter().any(|a| a.id == album_id) {
            diary.albums.push(aura_core::diary::DiaryAlbum {
                id: album_id.clone(),
                album: track.album.clone().unwrap_or_else(|| title.clone()),
                artist: artist.clone(),
                artwork_file: None,
            });
        }

        diary.plays.push(aura_core::diary::PlayRecord {
            album_id,
            played_at: now,
        });

        // Keep only the last 10 000 plays to bound memory.
        let len = diary.plays.len();
        if len > 10_000 {
            diary.plays.drain(0..len - 10_000);
        }

        debug!("Recorded play: {title} by {artist}");
        diary.save()?;
        Ok(())
    }

    /// Total listening minutes in the last 7 days.
    pub async fn week_minutes(&self) -> f64 {
        let (minutes, _, _) = self.stats().await;
        minutes
    }

    /// Return `(week_minutes, total_plays, total_albums)` from in-memory state.
    pub async fn stats(&self) -> (f64, usize, usize) {
        // Each play represents one track (~3.5 min average).
        let diary = self.diary.lock().await;
        let now = chrono::Utc::now();
        let week_ago = now - chrono::Duration::days(7);
        let week_minutes = diary
            .plays
            .iter()
            .filter(|p| {
                chrono::DateTime::parse_from_rfc3339(&p.played_at)
                    .map(|t| t > week_ago)
                    .unwrap_or(false)
            })
            .count() as f64
            * 3.5;
        (week_minutes, diary.plays.len(), diary.albums.len())
    }
}
