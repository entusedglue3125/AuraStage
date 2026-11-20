//! GTK4 application wrapper.

use crate::{css, island};
use anyhow::Result;
use gtk::prelude::*;
use gtk::Application;
use aura_core::{settings::AuraStageSettings, state::NowPlayingState};
use std::sync::{Arc, Mutex};
use tokio::{runtime::Runtime, sync::watch};

const APP_ID: &str = "io.aurastage.desktop";

pub fn run(
    settings: AuraStageSettings,
    state_rx: watch::Receiver<NowPlayingState>,
    _state_tx: watch::Sender<NowPlayingState>,
    _rt: Runtime,
) -> anyhow::Result<()> {
    let app = Application::builder()
        .application_id(APP_ID)
        .build();

    let settings = Arc::new(Mutex::new(settings));
    let state_rx = state_rx.clone();

    app.connect_activate(move |app| {
        css::apply_css();

        // Build and show the island HUD.
        let island_win = island::build_island(app, state_rx.clone(), settings.clone());
        island_win.present();
    });

    let exit_code = app.run_with_args::<String>(&[]);
    if exit_code != gtk::glib::ExitCode::SUCCESS {
        anyhow::bail!("GTK application exited with error");
    }
    Ok(())
}
