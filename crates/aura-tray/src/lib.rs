//! aura-tray: system tray menu and StatusNotifierItem integration.

use aura_core::state::NowPlayingState;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::sync::{watch, Mutex};
use tracing::{debug, info};

/// Tray menu actions that can be triggered by the user.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrayAction {
    PlayPause,
    Next,
    Previous,
    OpenSettings,
    OpenDiary,
    CheckUpdates,
    Quit,
}

/// A structured representation of the tray menu.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrayMenuState {
    pub title: String,
    pub subtitle: String,
    pub is_playing: bool,
    pub has_player: bool,
    pub items: Vec<TrayMenuItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrayMenuItem {
    pub label: String,
    pub action: Option<TrayAction>,
    pub enabled: bool,
}

/// Tray manager coordinating menu updates from NowPlayingState.
pub struct TrayManager {
    menu_state: Arc<Mutex<TrayMenuState>>,
}

impl TrayManager {
    pub fn new() -> Self {
        let initial_menu = TrayMenuState {
            title: "AuraStage".to_string(),
            subtitle: "Not Playing".to_string(),
            is_playing: false,
            has_player: false,
            items: Self::build_default_items(false, false),
        };
        Self {
            menu_state: Arc::new(Mutex::new(initial_menu)),
        }
    }

    fn build_default_items(has_player: bool, is_playing: bool) -> Vec<TrayMenuItem> {
        vec![
            TrayMenuItem {
                label: if is_playing { "Pause".to_string() } else { "Play".to_string() },
                action: Some(TrayAction::PlayPause),
                enabled: has_player,
            },
            TrayMenuItem {
                label: "Next Track".to_string(),
                action: Some(TrayAction::Next),
                enabled: has_player,
            },
            TrayMenuItem {
                label: "Previous Track".to_string(),
                action: Some(TrayAction::Previous),
                enabled: has_player,
            },
            TrayMenuItem {
                label: "Listening Diary...".to_string(),
                action: Some(TrayAction::OpenDiary),
                enabled: true,
            },
            TrayMenuItem {
                label: "Settings...".to_string(),
                action: Some(TrayAction::OpenSettings),
                enabled: true,
            },
            TrayMenuItem {
                label: "Check for Updates".to_string(),
                action: Some(TrayAction::CheckUpdates),
                enabled: true,
            },
            TrayMenuItem {
                label: "Quit AuraStage".to_string(),
                action: Some(TrayAction::Quit),
                enabled: true,
            },
        ]
    }

    /// Update tray state from NowPlayingState.
    pub async fn update_from_state(&self, state: &NowPlayingState) {
        let mut menu = self.menu_state.lock().await;
        if let Some(track) = &state.track {
            menu.title = track.title.clone().unwrap_or_else(|| "Unknown Title".to_string());
            menu.subtitle = track.artist.clone().unwrap_or_else(|| "Unknown Artist".to_string());
            menu.is_playing = track.playing;
            menu.has_player = true;
            menu.items = Self::build_default_items(true, track.playing);
        } else {
            menu.title = "AuraStage".to_string();
            menu.subtitle = "Not Playing".to_string();
            menu.is_playing = false;
            menu.has_player = false;
            menu.items = Self::build_default_items(false, false);
        }
        debug!(title = %menu.title, subtitle = %menu.subtitle, "Tray menu updated");
    }

    /// Read snapshot of current menu state.
    pub async fn current_menu(&self) -> TrayMenuState {
        self.menu_state.lock().await.clone()
    }

    /// Run the tray synchronization loop listening on state_rx.
    pub async fn run_sync_loop(self: Arc<Self>, mut state_rx: watch::Receiver<NowPlayingState>) {
        info!("Tray sync loop started");
        loop {
            if state_rx.changed().await.is_err() {
                break;
            }
            let state = state_rx.borrow().clone();
            self.update_from_state(&state).await;
        }
    }
}

impl Default for TrayManager {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use aura_core::track::Track;

    #[tokio::test]
    async fn test_tray_manager_initial_state() {
        let tray = TrayManager::new();
        let menu = tray.current_menu().await;
        assert_eq!(menu.title, "AuraStage");
        assert_eq!(menu.subtitle, "Not Playing");
        assert!(!menu.has_player);
        assert!(!menu.is_playing);
        assert_eq!(menu.items.len(), 7);
    }

    #[tokio::test]
    async fn test_tray_manager_update_track() {
        let tray = TrayManager::new();
        let track = Track {
            title: Some("Golden Hour".to_string()),
            artist: Some("Nova Lane".to_string()),
            playing: true,
            ..Default::default()
        };
        let state = NowPlayingState {
            track: Some(track),
            player_connected: true,
        };
        tray.update_from_state(&state).await;

        let menu = tray.current_menu().await;
        assert_eq!(menu.title, "Golden Hour");
        assert_eq!(menu.subtitle, "Nova Lane");
        assert!(menu.is_playing);
        assert!(menu.has_player);
        assert_eq!(menu.items[0].label, "Pause");
        assert!(menu.items[0].enabled);
    }
}
