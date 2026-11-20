//! CSS stylesheet for the GTK4 UI — dark theme with #FF5500 accent.

use gtk::CssProvider;

pub const AURASTAGE_CSS: &str = r#"
/* ===== Global ===== */
* {
    font-family: 'Geist', 'Inter', 'Noto Sans', sans-serif;
    color: #FFFFFF;
}

/* ===== Island HUD panel ===== */
.island-panel {
    background: rgba(10, 10, 10, 0.88);
    border-radius: 20px;
    border: 1px solid rgba(255,255,255,0.08);
    box-shadow: 0 8px 32px rgba(0,0,0,0.6);
}

.island-panel.glass {
    background: rgba(20, 20, 20, 0.70);
    backdrop-filter: blur(24px);
}

/* ===== Album art ===== */
.album-art {
    border-radius: 8px;
}

/* ===== Track title / artist ===== */
.track-title {
    font-size: 14px;
    font-weight: 600;
    color: #FFFFFF;
}
.track-artist {
    font-size: 12px;
    color: rgba(255,255,255,0.65);
}

/* ===== Progress bar ===== */
.progress-bar trough {
    background: rgba(255,255,255,0.15);
    border-radius: 2px;
    min-height: 3px;
}
.progress-bar progress {
    background: #FFFFFF;
    border-radius: 2px;
}

/* ===== Control buttons ===== */
.ctrl-btn {
    background: transparent;
    border: none;
    padding: 6px;
    border-radius: 8px;
    color: rgba(255,255,255,0.80);
    min-width: 32px;
    min-height: 32px;
}
.ctrl-btn:hover {
    background: rgba(255,255,255,0.10);
    color: #FFFFFF;
}
.ctrl-btn.play-pause {
    background: rgba(255,255,255,0.12);
}
.ctrl-btn.play-pause:hover {
    background: rgba(255,255,255,0.20);
}

/* ===== Like / heart button ===== */
.ctrl-btn.liked {
    color: #FF375F;
}

/* ===== Wave bars (animation via CSS) ===== */
.wave-bar {
    background: rgba(255,255,255,0.80);
    border-radius: 2px;
    min-width: 3px;
}

/* ===== Weather panel ===== */
.weather-temp {
    font-size: 28px;
    font-weight: 300;
}
.weather-condition {
    font-size: 12px;
    color: rgba(255,255,255,0.65);
}
.weather-hour {
    font-size: 11px;
    color: rgba(255,255,255,0.60);
}

/* ===== Vinyl record ===== */
.vinyl {
    border-radius: 50%;
    background: #111111;
}

/* ===== System tray popover ===== */
.tray-popover {
    background: #0A0A0A;
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,0.08);
    padding: 8px;
}

/* ===== Settings window ===== */
.settings-window {
    background: #0A0A0A;
}
.settings-sidebar {
    background: #0D0D0D;
    border-right: 1px solid rgba(255,255,255,0.06);
}
.settings-row {
    padding: 10px 16px;
    border-radius: 10px;
}
.settings-row:hover {
    background: rgba(255,255,255,0.05);
}

/* ===== Accent colour ===== */
.accent {
    color: #FF5500;
}
.accent-bg {
    background: #FF5500;
}

/* ===== Lock screen overlay ===== */
.lock-overlay {
    background: rgba(0,0,0,0.85);
}
.lock-track-title {
    font-size: 20px;
    font-weight: 600;
}
.lock-track-artist {
    font-size: 15px;
    color: rgba(255,255,255,0.70);
}

/* ===== Lyrics overlay ===== */
.lyrics-line {
    font-size: 36px;
    font-weight: 700;
    color: #FFFFFF;
}
.lyrics-line.dim {
    color: rgba(255,255,255,0.30);
}

/* ===== Desktop widget ===== */
.desktop-widget {
    background: transparent;
}
"#;

/// Load and apply the AuraStage CSS provider globally.
pub fn apply_css() {
    let provider = CssProvider::new();
    provider.load_from_string(AURASTAGE_CSS);
    if let Some(display) = gtk::gdk::Display::default() {
        gtk::style_context_add_provider_for_display(
            &display,
            &provider,
            gtk::STYLE_PROVIDER_PRIORITY_APPLICATION,
        );
    }
}
