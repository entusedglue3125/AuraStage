//! Island HUD: a GTK4 layer-shell window pinned to the top-centre of the screen.
//!
//! Uses gtk4-layer-shell to anchor the window to the TOP edge with an exclusive
//! zone equal to its height, so the compositor treats it like a panel.
//!
//! Layout (closed state):
//!   [mini-vinyl] [waveform bars]
//!
//! Layout (open — music):
//!   [album art 48×48] [title / artist]  [wave bars]
//!   [time] [——progress——] [duration]
//!   [♥]  [⏮] [▶/⏸] [⏭]  [🔊]
//!
//! Layout (open — weather):
//!   [icon] [temp] [condition / city]
//!   [hour0] [hour1] [hour2] [hour3] [hour4] [hour5]

use crate::css;
use gtk::{
    glib, prelude::*, Application, ApplicationWindow, Box as GtkBox, Button, Image, Label,
    Orientation, Scale, Separator,
};
use gtk4_layer_shell::{Edge, KeyboardMode, Layer, LayerShell};
use needle_core::{settings::NeedleSettings, state::NowPlayingState};
use std::sync::{Arc, Mutex};
use tokio::sync::watch;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum IslandPage {
    Closed,
    Music,
    Weather,
    Big,
}

pub struct IslandState {
    pub page: IslandPage,
    pub liked: bool,
}

impl Default for IslandState {
    fn default() -> Self {
        Self {
            page: IslandPage::Closed,
            liked: false,
        }
    }
}

/// Build and show the Island HUD window.
pub fn build_island(
    app: &Application,
    state_rx: watch::Receiver<NowPlayingState>,
    settings: Arc<Mutex<NeedleSettings>>,
) -> ApplicationWindow {
    let window = ApplicationWindow::builder()
        .application(app)
        .title("needle-island")
        .default_width(300)
        .default_height(56)
        .decorated(false)
        .resizable(false)
        .build();

    // Wayland layer-shell configuration.
    window.init_layer_shell();
    window.set_layer(Layer::Top);
    window.set_keyboard_mode(KeyboardMode::None);
    window.set_anchor(Edge::Top, true);
    window.set_anchor(Edge::Left, false);
    window.set_anchor(Edge::Right, false);
    window.set_anchor(Edge::Bottom, false);
    window.set_margin(Edge::Top, 4);
    window.set_exclusive_zone(60);
    window.set_namespace("needle-island");

    // Apply CSS class.
    window.add_css_class("island-panel");
    window.add_css_class("glass");

    // Build the closed state content.
    let root = build_closed_view();
    window.set_child(Some(&root));

    // Connect click to toggle open/closed.
    let click = gtk::GestureClick::new();
    let window_ref = window.clone();
    let state_rx_ref = state_rx.clone();
    let island_state = Arc::new(Mutex::new(IslandState::default()));

    click.connect_released({
        let island_state = island_state.clone();
        let window_ref = window_ref.clone();
        move |_, _, _, _| {
            let mut state = island_state.lock().unwrap();
            match state.page {
                IslandPage::Closed => {
                    state.page = IslandPage::Music;
                    // Rebuild as open music view.
                    let track = state_rx_ref.borrow();
                    let view = build_music_view(track.track.as_ref());
                    window_ref.set_child(Some(&view));
                    window_ref.set_default_height(140);
                }
                IslandPage::Music => {
                    state.page = IslandPage::Closed;
                    let view = build_closed_view();
                    window_ref.set_child(Some(&view));
                    window_ref.set_default_height(56);
                }
                _ => {}
            }
        }
    });
    window.add_controller(click);

    // State update timer (100ms).
    let window_weak = window.downgrade();
    let island_state_weak = Arc::downgrade(&island_state);
    glib::timeout_add_local(std::time::Duration::from_millis(100), move || {
        let Some(win) = window_weak.upgrade() else { return glib::ControlFlow::Break };
        let Some(state_arc) = island_state_weak.upgrade() else { return glib::ControlFlow::Break };
        let island = state_arc.lock().unwrap();

        if island.page == IslandPage::Music {
            let now_playing = state_rx.borrow();
            let view = build_music_view(now_playing.track.as_ref());
            win.set_child(Some(&view));
        }

        glib::ControlFlow::Continue
    });

    window
}

/// Build the closed island: mini vinyl + wave bars.
fn build_closed_view() -> GtkBox {
    let hbox = GtkBox::new(Orientation::Horizontal, 8);
    hbox.set_margin_start(16);
    hbox.set_margin_end(16);
    hbox.set_margin_top(10);
    hbox.set_margin_bottom(10);
    hbox.set_halign(gtk::Align::Center);

    // Mini vinyl disc.
    let vinyl_label = Label::new(Some("⏺"));
    vinyl_label.add_css_class("vinyl");
    vinyl_label.set_margin_end(4);
    hbox.append(&vinyl_label);

    // Wave bars (5 bars).
    for _ in 0..5 {
        let bar = Label::new(Some("|"));
        bar.add_css_class("wave-bar");
        hbox.append(&bar);
    }

    hbox
}

/// Build the open music page.
fn build_music_view(track: Option<&needle_core::track::Track>) -> GtkBox {
    let vbox = GtkBox::new(Orientation::Vertical, 6);
    vbox.set_margin_start(14);
    vbox.set_margin_end(14);
    vbox.set_margin_top(10);
    vbox.set_margin_bottom(10);

    // Top row: art + titles + wave.
    let top_row = GtkBox::new(Orientation::Horizontal, 10);

    // Album art placeholder (48×48).
    let art = Image::from_icon_name("audio-x-generic");
    art.set_pixel_size(48);
    art.add_css_class("album-art");
    top_row.append(&art);

    // Titles.
    let titles = GtkBox::new(Orientation::Vertical, 2);
    let title_text = track
        .and_then(|t| t.title.as_deref())
        .unwrap_or("Not Playing");
    let artist_text = track
        .and_then(|t| t.artist.as_deref())
        .unwrap_or("—");

    let title_label = Label::new(Some(title_text));
    title_label.add_css_class("track-title");
    title_label.set_ellipsize(pango::EllipsizeMode::End);
    title_label.set_max_width_chars(22);
    title_label.set_xalign(0.0);

    let artist_label = Label::new(Some(artist_text));
    artist_label.add_css_class("track-artist");
    artist_label.set_ellipsize(pango::EllipsizeMode::End);
    artist_label.set_max_width_chars(22);
    artist_label.set_xalign(0.0);

    titles.append(&title_label);
    titles.append(&artist_label);
    titles.set_hexpand(true);
    top_row.append(&titles);

    vbox.append(&top_row);

    // Progress row.
    let prog_row = GtkBox::new(Orientation::Horizontal, 6);
    let (pos, dur) = track
        .map(|t| (t.position, t.duration))
        .unwrap_or((0.0, 0.0));

    let pos_label = Label::new(Some(&fmt_time(pos)));
    pos_label.add_css_class("track-artist");
    prog_row.append(&pos_label);

    let progress = Scale::new(Orientation::Horizontal, None::<&gtk::Adjustment>);
    progress.add_css_class("progress-bar");
    progress.set_range(0.0, dur.max(1.0));
    progress.set_value(pos);
    progress.set_hexpand(true);
    progress.set_draw_value(false);
    prog_row.append(&progress);

    let dur_label = Label::new(Some(&fmt_time(dur)));
    dur_label.add_css_class("track-artist");
    prog_row.append(&dur_label);

    vbox.append(&prog_row);

    // Controls row.
    let ctrl_row = GtkBox::new(Orientation::Horizontal, 4);
    ctrl_row.set_halign(gtk::Align::Center);

    for (icon, label) in &[
        ("media-skip-backward-symbolic", "⏮"),
        ("media-playback-start-symbolic", "▶"),
        ("media-skip-forward-symbolic", "⏭"),
    ] {
        let btn = Button::new();
        btn.add_css_class("ctrl-btn");
        btn.set_icon_name(icon);
        btn.set_tooltip_text(Some(label));
        ctrl_row.append(&btn);
    }

    vbox.append(&ctrl_row);
    vbox
}

fn fmt_time(secs: f64) -> String {
    let s = secs as u64;
    format!("{}:{:02}", s / 60, s % 60)
}
