//! needle-linux: main entry point.
//!
//! Starts the Tokio async runtime, initialises all subsystems, then hands
//! control to the GTK4 application loop. All subsystem state is shared via
//! `tokio::sync::watch` channels.

mod app;
mod island;
mod tray;
mod css;
mod lock_overlay;
mod desktop_widget;
mod settings_window;
mod lyrics_overlay;
mod beat_glow;

use anyhow::Result;
use needle_core::{settings::NeedleSettings, state::NowPlayingState};
use needle_mpris::poller::MprisPoller;
use needle_beat::BeatCapture;
use tokio::sync::watch;
use tracing::{info, warn};
use tracing_subscriber::EnvFilter;

fn main() -> Result<()> {
    // Initialise structured logging.
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env()
                .add_directive("needle_linux=info".parse().unwrap()),
        )
        .init();

    info!("Needle Linux starting");

    // Load settings from disk.
    let settings = NeedleSettings::load();

    // Build the Tokio runtime (multi-threaded, bounded to 4 workers).
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()?;

    // Start all async subsystems.
    let (state_tx, state_rx) = rt.block_on(async { start_subsystems(&settings).await })?;

    // Hand off to GTK4.
    app::run(settings, state_rx, state_tx, rt)
}

/// Initialise all async subsystems and return the shared state channel pair.
async fn start_subsystems(
    settings: &NeedleSettings,
) -> Result<(watch::Sender<NowPlayingState>, watch::Receiver<NowPlayingState>)> {
    // MPRIS poller — primary media source.
    let (poller, mpris_rx) = MprisPoller::connect().await?;
    tokio::spawn(poller.run());
    info!("MPRIS poller started");

    // Beat capture (optional).
    if settings.beat_glow_enabled {
        let (beat_capture, _beat_rx) = BeatCapture::new();
        tokio::spawn(beat_capture.start());
        info!("Beat capture started");
    }

    // Create the main broadcast state channel.
    let (state_tx, state_rx) = watch::channel(NowPlayingState::default());
    let state_tx_clone = state_tx.clone();

    // Forward MPRIS state → main state channel.
    let mut mpris_rx = mpris_rx;
    tokio::spawn(async move {
        loop {
            if mpris_rx.changed().await.is_err() {
                break;
            }
            let s = mpris_rx.borrow().clone();
            let _ = state_tx_clone.send(s);
        }
    });

    Ok((state_tx, state_rx))
}
