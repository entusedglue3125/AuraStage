# AuraStage — Phased Sprint Implementation Plan

> **Document Version**: 1.0.0  
> **Status**: APPROVED & READY FOR SPRINT EXECUTION  
> **Target Release**: AuraStage v1.0.0  
> **Standard**: Zero vague descriptions, concrete Rust types, explicit file paths, and verifiable acceptance criteria for every phase.

---

## Roadmap Overview

```mermaid
gantt
    title AuraStage Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Core Infrastructure
    Phase 0: Workspace Scaffold & CI          :done,    p0, 2026-11-18, 2d
    Phase 1: MPRIS2 Media Engine              :active,  p1, after p0, 3d
    section Ambient Surfaces
    Phase 2: Island HUD (Layer-Shell)         :         p2, after p1, 4d
    Phase 3: System Tray (SNI) & Settings     :         p3, after p2, 3d
    Phase 4: Lock Screen Overlay              :         p4, after p3, 3d
    Phase 5: Desktop Floating Widget          :         p5, after p4, 3d
    section Advanced Engines
    Phase 6: Synced Lyrics Engine             :         p6, after p5, 3d
    Phase 7: Beat Glow Audio Tap & Rim        :         p7, after p6, 4d
    Phase 8: GeoClue2 & MET Norway Weather    :         p8, after p7, 2d
    Phase 9: Browser Extension & Native Host  :         p9, after p8, 3d
    section Companions & Release
    Phase 10: Typing Sounds, Diary, Wallpapers:         p10, after p9, 3d
    Phase 11: Packaging, CI/CD & Verification :         p11, after p10, 3d
```

---

## Phase 0: Project Scaffold, Build Configuration & CI

### 1. Objectives & Scope
Establish the Cargo workspace, cross-cutting error handling, logging, common directories helper, development scripts, and strict GitHub Actions CI workflow.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/Cargo.toml` (Updated root workspace)
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/error.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/dirs.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/events.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/.github/workflows/ci.yml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/scripts/setup-dev.sh`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/rustfmt.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/clippy.toml`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-core/src/error.rs
use thiserror::Error;

#[derive(Error, Debug)]
pub enum AuraStageError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("D-Bus error: {0}")]
    DBus(String),
    #[error("Audio capture error: {0}")]
    AudioCapture(String),
    #[error("Network error: {0}")]
    Network(#[from] reqwest::Error),
    #[error("Configuration error: {0}")]
    Config(String),
}

pub type Result<T> = std::result::Result<T, AuraStageError>;

// crates/aura-core/src/dirs.rs
use std::path::PathBuf;

pub struct AuraStageDirs;

impl AuraStageDirs {
    pub fn config_dir() -> PathBuf;           // ~/.config/aurastage
    pub fn data_dir() -> PathBuf;             // ~/.local/share/aurastage
    pub fn cache_dir() -> PathBuf;            // ~/.cache/aurastage
    pub fn runtime_socket_path() -> PathBuf;  // $XDG_RUNTIME_DIR/aurastage.sock
    pub fn artwork_cache_dir() -> PathBuf;    // ~/.cache/aurastage/artwork
    pub fn wallpaper_cache_dir() -> PathBuf;  // ~/.cache/aurastage/wallpapers
    pub fn ensure_all_exist() -> std::io::Result<()>;
}
```

### 4. Implementation Steps
1. Populate `crates/aura-core/Cargo.toml` with `serde`, `serde_json`, `thiserror`, `tracing`, and `dirs`.
2. Implement directory resolution in `dirs.rs` respecting `$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`, and `$XDG_RUNTIME_DIR`.
3. Create `scripts/setup-dev.sh` to install system development headers (`libgtk-4-dev`, `libadwaita-1-dev`, `libpipewire-0.3-dev`, `libspa-0.2-dev`, `libasound2-dev`).
4. Set up `.github/workflows/ci.yml` testing `cargo check`, `cargo test`, `cargo clippy -- -D warnings`, and `cargo fmt --check`.

### 5. Acceptance Criteria
- [ ] `cargo check --workspace` compiles clean with zero warnings.
- [ ] `cargo test --workspace` passes.
- [ ] `AuraStageDirs::ensure_all_exist()` creates required directories with proper permissions (`0700`).

---

## Phase 1: MPRIS Media Source & NowPlaying State

### 1. Objectives & Scope
Build the headless MPRIS2 client with `zbus 5.0` to discover active desktop players, listen to track changes via D-Bus properties, poll positions at 500ms with exponential idle backoff, download/cache album art, and expose a `watch::Sender<NowPlayingState>`.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/src/client.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/src/discovery.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/src/poller.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/src/metadata.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/palette.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-mpris/tests/mpris_mock_test.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-mpris/src/client.rs
use aura_core::{NowPlayingState, TrackInfo, PlaybackStatus};
use tokio::sync::watch;
use zbus::Connection;

pub struct MprisManager {
    connection: Connection,
    state_tx: watch::Sender<NowPlayingState>,
}

impl MprisManager {
    pub async fn new(state_tx: watch::Sender<NowPlayingState>) -> aura_core::Result<Self>;
    pub async fn run_loop(self) -> aura_core::Result<()>;
    pub async fn play_pause(&self) -> aura_core::Result<()>;
    pub async fn next(&self) -> aura_core::Result<()>;
    pub async fn previous(&self) -> aura_core::Result<()>;
    pub async fn seek(&self, position_micros: i64) -> aura_core::Result<()>;
}

// crates/aura-mpris/src/metadata.rs
use std::collections::HashMap;
use zbus::zvariant::Value;

pub fn parse_mpris_metadata(raw: &HashMap<String, Value>) -> Option<TrackInfo>;
pub async fn resolve_artwork(art_url: Option<&str>) -> Option<std::path::PathBuf>;

// crates/aura-core/src/palette.rs
use crate::AuraPalette;
use std::path::Path;

pub async fn extract_palette(image_path: &Path) -> AuraPalette;
```

### 4. Implementation Steps
1. In `discovery.rs`, query the D-Bus `ListNames` method and filter for `org.mpris.MediaPlayer2.*`.
2. Connect a signal listener for `org.freedesktop.DBus.NameOwnerChanged` to react immediately when players start or exit.
3. In `poller.rs`, implement dynamic polling:
   - Status `Playing`: `tokio::time::interval(Duration::from_millis(500))`.
   - Status `Paused`: Inactive polling; relying purely on `PropertiesChanged`.
   - No players found: Exponential backoff `1s -> 2s -> 5s`.
4. Implement `resolve_artwork` to fetch HTTP/HTTPS art asynchronously to `~/.cache/aurastage/artwork/{sha256}.jpg` using `reqwest`.
5. Connect `extract_palette` using `color-thief` to extract primary, vibrant, and dark colors.

### 5. Acceptance Criteria
- [ ] Playing music in Spotify, VLC, or browser updates `NowPlayingState` within 500ms.
- [ ] Position slider advances smoothly without jumping backwards.
- [ ] Missing players cause no high CPU usage (backoff verified at 5s intervals).
- [ ] Artwork is downloaded, cached, and color palette extracted reliably.
- [ ] `mpris_mock_test.rs` passes on headless CI using a mocked D-Bus session bus.

---

## Phase 2: Top-Bar Island HUD (Layer-Shell Window & Card UI)

### 1. Objectives & Scope
Implement the top-bar Island HUD window using GTK4, Libadwaita, and `gtk4-layer-shell`. The HUD must support closed pill mode (mini-vinyl + wave bars), open music card mode, hover expansion flare, and smooth size transitions.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/app.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/window.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/mini_view.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/card_view.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/waveform.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/island/vinyl.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/resources/style.css`

### 3. Key Rust Types & Signatures

```rust
// crates/aurastage/src/island/window.rs
use gtk4::prelude::*;
use gtk4_layer_shell::{Edge, Layer, LayerShell};
use aura_core::NowPlayingState;
use tokio::sync::watch;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IslandState {
    Closed,
    OpenMusic,
    OpenWeather,
    ExpandedBig,
}

pub struct IslandWindow {
    window: gtk4::ApplicationWindow,
    mini_view: gtk4::Box,
    card_view: gtk4::Box,
    state: IslandState,
}

impl IslandWindow {
    pub fn new(app: &gtk4::Application) -> Self;
    pub fn setup_layer_shell(&self);
    pub fn set_island_state(&mut self, state: IslandState);
    pub fn update_now_playing(&self, state: &NowPlayingState);
}

// crates/aurastage/src/island/waveform.rs
pub struct WaveformWidget {
    container: gtk4::Box,
    bars: [gtk4::Box; 4],
}

impl WaveformWidget {
    pub fn new() -> Self;
    pub fn set_playing(&self, is_playing: bool);
    pub fn tick(&self, energy: f32);
}
```

### 4. Implementation Steps
1. In `window.rs`, initialize `gtk4::ApplicationWindow` and call:
   ```rust
   window.init_layer_shell();
   window.set_layer(Layer::Top);
   window.set_anchor(Edge::Top, true);
   window.set_exclusive_zone(0);
   window.set_margin(Edge::Top, 0); // classic notch mode
   ```
2. Build `style.css` defining the liquid glass blur:
   ```css
   .island-pill {
       background-color: rgba(15, 15, 17, 0.78);
       border: 1px solid rgba(255, 255, 255, 0.12);
       border-radius: 18px;
       box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45);
   }
   ```
3. Implement `mini_view.rs` with the rotating mini-vinyl disk and 4 pulsating waveform bars.
4. Implement `card_view.rs` featuring album art image with rounded corners, title, artist, seek slider, and control buttons (⏮, ⏯, ⏭, ♥).
5. Add click gesture on the mini pill to smoothly resize and swap to `card_view`.

### 5. Acceptance Criteria
- [ ] Island window renders anchored at top center of monitor.
- [ ] Window background is transparent with smooth dark glass styling.
- [ ] Clicking closed pill smoothly expands to open music card.
- [ ] Pressing ⏯ button sends play/pause command to active MPRIS player.
- [ ] Seeking on the progress bar dispatches seek commands accurately.

---

## Phase 3: System Tray (SNI) & Settings Window

### 1. Objectives & Scope
Implement the StatusNotifierItem system tray icon via `ksni` and the full Libadwaita settings window with preferences search, island shape/look toggles, and atomic JSON persistence to `~/.config/aurastage/settings.json`.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-tray/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-tray/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-tray/src/tray.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-core/src/settings.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/settings/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/settings/window.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/settings/general_page.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/settings/island_page.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-core/src/settings.rs
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AuraStageSettings {
    pub island_shape: IslandShape,       // Classic (top-flush) vs Floating
    pub island_look: IslandLook,         // Glass vs Black
    pub beat_glow_enabled: bool,
    pub beat_glow_intensity: f32,
    pub typing_buddy_enabled: bool,
    pub keyboard_sound_set: String,      // "office" | "retro"
    pub lockscreen_mode: String,         // "record" | "cover" | "lyrics"
    pub desktop_widget_mode: String,     // "turntable" | "sleeve" | "aura"
    pub weather_enabled: bool,
}

pub struct SettingsStore {
    path: std::path::PathBuf,
    current: AuraStageSettings,
}

impl SettingsStore {
    pub fn load_or_default() -> Self;
    pub fn save_atomic(&self) -> std::io::Result<()>;
    pub fn get(&self) -> &AuraStageSettings;
    pub fn update<F: FnOnce(&mut AuraStageSettings)>(&mut self, f: F) -> std::io::Result<()>;
}

// crates/aura-tray/src/tray.rs
use ksni::{Tray, MenuItem, Handle};

pub struct AuraStageTrayItem {
    title: String,
    status: String,
    is_playing: bool,
}

impl Tray for AuraStageTrayItem {
    fn id(&self) -> String;
    fn icon_name(&self) -> String;
    fn title(&self) -> String;
    fn menu(&self) -> Vec<MenuItem<Self>>;
}
```

### 4. Implementation Steps
1. In `settings.rs`, implement `save_atomic` using `tempfile::NamedTempFile` and atomic rename to `~/.config/aurastage/settings.json`.
2. In `tray.rs`, register the SNI item with actions: Play/Pause, Next, Previous, Toggle Island, Open Settings, Quit.
3. In `settings/window.rs`, build an `adw::PreferencesWindow` with searchable sections: Island, Lock Screen, Desktop, Beat Glow, Wallpapers, Michael, Weather.
4. Hook GTK toggle changes directly into `SettingsStore::update` and broadcast updates via `watch::Sender<AuraStageSettings>`.

### 5. Acceptance Criteria
- [ ] Tray icon appears in GNOME / KDE / Waybar system tray.
- [ ] Clicking tray menu items triggers expected playback actions.
- [ ] Settings window displays with full Libadwaita styling and functional search.
- [ ] Toggling settings updates `~/.config/aurastage/settings.json` on disk instantly.

---

## Phase 4: Lock Screen Overlay

### 1. Objectives & Scope
Monitor systemd-logind session lock signals via D-Bus and display a fullscreen, dark-ambient overlay featuring the spinning vinyl record (Record mode), full-screen artwork (Cover mode), and synchronized lyrics (Lyrics mode).

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lockscreen/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lockscreen/overlay.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lockscreen/record_mode.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lockscreen/cover_mode.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/lockscreen/session_watcher.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aurastage/src/lockscreen/session_watcher.rs
use tokio::sync::watch;
use zbus::Connection;

pub struct SessionWatcher {
    lock_tx: watch::Sender<bool>,
}

impl SessionWatcher {
    pub async fn run_monitor(lock_tx: watch::Sender<bool>) -> aura_core::Result<()>;
}

// crates/aurastage/src/lockscreen/overlay.rs
use gtk4_layer_shell::{Layer, LayerShell};

pub enum LockMode {
    Record,
    Cover,
    Lyrics,
}

pub struct LockScreenOverlay {
    window: gtk4::ApplicationWindow,
    current_mode: LockMode,
}

impl LockScreenOverlay {
    pub fn new(app: &gtk4::Application) -> Self;
    pub fn setup_overlay_layer(&self);
    pub fn cycle_mode(&mut self);
    pub fn set_visible(&self, visible: bool);
}
```

### 4. Implementation Steps
1. In `session_watcher.rs`, listen to `org.freedesktop.login1.Manager` signals:
   - `PrepareForSleep(bool)`
   - `Lock`
   - `Unlock`
2. Configure `LockScreenOverlay` with `Layer::Overlay` and all four edge anchors active.
3. Build `record_mode.rs`:
   - Renders a 400px diameter high-resolution vinyl record.
   - Rotates continuously at 33 1/3 RPM using a custom `gtk::TickCallback` that updates CSS rotation angle.
4. Add click gesture on the centerpiece to switch sequentially: `Record -> Cover -> Lyrics -> Record`.

### 5. Acceptance Criteria
- [ ] Running `loginctl lock-session` causes the lock screen overlay to appear immediately.
- [ ] Vinyl record spins fluidly at 60/120 FPS without stuttering.
- [ ] Clicking the vinyl rotates between the 3 lock visual modes.
- [ ] Media control buttons remain responsive on the lock screen.
- [ ] Unlocking the session hides the overlay cleanly.

---

## Phase 5: Desktop Floating Widget (Turntable, Sleeve, Aura)

### 1. Objectives & Scope
Create a transparent, borderless floating desktop companion placed on Wayland `Layer::Bottom` (directly above wallpaper) with shaped input masks allowing click-through except on interactive buttons.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/window.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/turntable.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/sleeve.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/aura.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aurastage/src/desktop/input_mask.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aurastage/src/desktop/window.rs
pub enum DesktopSceneMode {
    Turntable,
    Sleeve,
    Aura,
}

pub struct DesktopWidgetWindow {
    window: gtk4::ApplicationWindow,
    current_mode: DesktopSceneMode,
}

impl DesktopWidgetWindow {
    pub fn new(app: &gtk4::Application) -> Self;
    pub fn set_scene_mode(&mut self, mode: DesktopSceneMode);
    pub fn update_input_mask(&self);
}

// crates/aurastage/src/desktop/input_mask.rs
use cairo::Region;
use gtk4::prelude::*;

pub fn compute_interactive_input_region(buttons: &[gtk4::Widget]) -> Region;
```

### 4. Implementation Steps
1. Initialize window on `Layer::Bottom` with transparent visual.
2. In `input_mask.rs`, extract the allocation rectangles of interactive buttons and combine them into a `cairo::Region`. Pass to `surface.set_input_region(&region)`.
3. In `turntable.rs`, render a stylized turntable with tonearm, spinning vinyl platter, and drop shadow.
4. In `sleeve.rs`, render a 3D-angled album sleeve with the vinyl record partially exposed.
5. In `aura.rs`, render the album art surrounded by a diffuse color glow computed from `AuraPalette`.

### 5. Acceptance Criteria
- [ ] Desktop widget resides directly on the desktop surface above wallpaper.
- [ ] Desktop icons behind the widget are selectable and clickable.
- [ ] Playback buttons on the widget intercept mouse clicks properly.
- [ ] Switching between Turntable, Sleeve, and Aura modes renders accurately.

---

## Phase 6: Synced Lyrics Engine (lrclib.net & Word-by-Word Display)

### 1. Objectives & Scope
Implement an asynchronous lyrics client querying `lrclib.net`, an LRC parser supporting both line and word-by-word timestamps, and 5 distinct visual styles in the UI.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/src/client.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/src/parser.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/src/sync.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/lyrics/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/lyrics/view.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/lyrics/styles.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-lyrics/tests/parser_test.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-lyrics/src/parser.rs
use aura_core::{LyricLine, LyricWord};

pub struct LrcParser;

impl LrcParser {
    pub fn parse_synced(lrc_content: &str) -> Vec<LyricLine>;
    pub fn parse_plain(plain_content: &str) -> Vec<LyricLine>;
}

// crates/aura-lyrics/src/client.rs
pub struct LrcLibClient {
    client: reqwest::Client,
}

impl LrcLibClient {
    pub fn new() -> Self;
    pub async fn fetch_lyrics(
        &self,
        artist: &str,
        track: &str,
        duration_secs: u64,
    ) -> aura_core::Result<Option<String>>;
}

// crates/aura-lyrics/src/sync.rs
use aura_core::LyricsState;
use std::time::Duration;

pub struct LyricsSynchronizer {
    lines: Vec<LyricLine>,
}

impl LyricsSynchronizer {
    pub fn new(lines: Vec<LyricLine>) -> Self;
    pub fn get_state_at(&self, position: Duration) -> LyricsState;
}
```

### 4. Implementation Steps
1. In `parser.rs`, handle standard line tags `[01:23.45]` and word tags `[01:23.45] <01:23.45> word <01:23.70> next`.
2. In `sync.rs`, use binary search `lines.partition_point(...)` for sub-microsecond position matching.
3. In `styles.rs`, implement the 5 visual styles:
   - *Lines*: Vertical scrolling list with active line in white, others at 40% opacity.
   - *Big Words*: Single prominent center-screen word scaling on entry.
   - *Lens*: Magnification curve centered on the active word.
   - *Stars*: Words appearing at scattered star positions.
   - *Terminal*: Monospace typewriter presentation with blinking block cursor.

### 5. Acceptance Criteria
- [ ] Successfully queries `lrclib.net` for playing songs.
- [ ] Millisecond timestamps parsed and ordered correctly in unit tests.
- [ ] Active words highlight synchronously with vocal audio (latency < 35ms).
- [ ] All 5 visual styles render correctly and can be selected in settings.

---

## Phase 7: Beat Glow (PipeWire Audio Tap & Screen-Edge Overlay)

### 1. Objectives & Scope
Capture system audio monitor stream from PipeWire, process real-time 2048-sample FFTs to extract sub-bass, mid, and treble energy envelopes, and render an animated, color-matched glow around the outer screen edge with an empty input mask.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-beat/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-beat/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-beat/src/capture.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-beat/src/fft.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/crates/aura-beat/src/envelope.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/glow/mod.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/glow/overlay.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/glow/renderer.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-beat/src/capture.rs
use tokio::sync::watch;
use aura_core::BeatGlowState;

pub struct PipewireStreamTap;

impl PipewireStreamTap {
    pub fn start_tap(beat_tx: watch::Sender<BeatGlowState>) -> aura_core::Result<()>;
}

// crates/aura-beat/src/fft.rs
use rustfft::FftPlanner;
use std::sync::Arc;

pub struct FftProcessor {
    planner: FftPlanner<f32>,
    window: Vec<f32>,
    buffer_size: usize,
}

impl FftProcessor {
    pub fn new(buffer_size: usize) -> Self;
    pub fn compute_bands(&mut self, samples: &[f32]) -> (f32, f32, f32); // (bass, mid, treble)
}

// crates/aurastage/src/glow/overlay.rs
pub struct BeatGlowOverlay {
    window: gtk4::ApplicationWindow,
}

impl BeatGlowOverlay {
    pub fn new(app: &gtk4::Application) -> Self;
    pub fn setup_hollow_input_mask(&self);
    pub fn render_glow(&self, bass_energy: f32, color_rgba: [u8; 4]);
}
```

### 4. Implementation Steps
1. In `capture.rs`, connect to PipeWire default sink monitor stream (`PW_KEY_TARGET_OBJECT` = `@DEFAULT_MONITOR@`) in format `SPA_AUDIO_FORMAT_F32`.
2. Feed audio into a 2048-sample ring buffer and process through `FftProcessor` with Hann window.
3. Compute bass band (20Hz–120Hz) energy and apply smoothing filter ($0.85$ attack, $0.20$ decay).
4. Configure `BeatGlowOverlay` on `Layer::Overlay` anchored to all four monitor edges.
5. Crucial: Call `surface.set_input_region(&cairo::Region::empty())`.
6. Draw 12px outer gradient pulsing in alpha synchronously with bass transients.

### 5. Acceptance Criteria
- [ ] Connects to PipeWire monitor without error or audio glitching.
- [ ] Bass beats trigger visible rim pulse with < 25ms perceptual latency.
- [ ] Entire screen center remains completely clickable (input region empty).
- [ ] CPU utilization of audio tap + FFT remains under 1.2% on Intel i7.

---

## Phase 8: GeoClue2 & MET Norway Weather

### 1. Objectives & Scope
Acquire location coordinates asynchronously from GeoClue2 over D-Bus, query `api.met.no` for hourly forecast timeseries, and render the weather page in the Island HUD with swipe gesture navigation.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aura-weather/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-weather/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-weather/src/geoclue.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-weather/src/met_no.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-weather/src/cache.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/island/weather_view.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-weather/src/geoclue.rs
pub struct GeoClueClient;

impl GeoClueClient {
    pub async fn get_location() -> aura_core::Result<(f64, f64)>; // (lat, lon)
}

// crates/aura-weather/src/met_no.rs
use aura_core::WeatherState;

pub struct MetNoClient {
    client: reqwest::Client,
}

impl MetNoClient {
    pub fn new() -> Self;
    pub async fn fetch_forecast(&self, lat: f64, lon: f64) -> aura_core::Result<WeatherState>;
}

// crates/aurastage/src/island/weather_view.rs
pub struct WeatherViewWidget {
    container: gtk4::Box,
}

impl WeatherViewWidget {
    pub fn new() -> Self;
    pub fn update(&self, state: &WeatherState);
}
```

### 4. Implementation Steps
1. In `geoclue.rs`, connect to `org.freedesktop.GeoClue2` on the system bus. Request City-level accuracy.
2. In `met_no.rs`, query MET Norway API with required `User-Agent: AuraStageLinux/1.0.0` header.
3. Parse hourly timeseries extracting temperature, weather symbol code, and precipitation.
4. Build `weather_view.rs` for the Island displaying current condition icon, temperature, city, high/low, and 6-hour forecast pills.
5. Enable horizontal swipe gesture in the Island to slide between Music and Weather views.

### 5. Acceptance Criteria
- [ ] Retrieves latitude and longitude from GeoClue2.
- [ ] Successfully fetches and parses `api.met.no` JSON forecast.
- [ ] Caches forecast locally to prevent redundant network requests.
- [ ] Swiping on the Island transitions smoothly to the weather page.

---

## Phase 9: Browser Extension & Native Messaging Host

### 1. Objectives & Scope
Implement the lightweight `aura-browser-relay` binary, deploy native messaging host manifests for Chrome and Firefox, and adapt `background.js` and `content.js` to communicate video states and playback commands bi-directionally over the Unix domain socket.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aura-browser/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-browser/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-browser/src/bin/relay.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-browser/src/protocol.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/scripts/install-browser-host.sh`
- Updated `/home/chakradhar/.gemini/antigravity/scratch/aurastage/browser-extension/manifest.json`
- Updated `/home/chakradhar/.gemini/antigravity/scratch/aurastage/browser-extension/background.js`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-browser/src/protocol.rs
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct NativeMessageIn {
    pub kind: String,
    pub media: Option<BrowserMedia>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BrowserMedia {
    pub p: bool,          // is_playing
    pub t: f64,           // current_time
    pub d: f64,           // duration
    pub title: String,
    pub artist: String,
    pub art: String,
    pub site: String,
    pub host: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct NativeMessageOut {
    pub command: Option<BrowserCommand>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BrowserCommand {
    pub verb: String,     // "toggle" | "skip" | "seek"
    pub value: Option<f64>,
}
```

### 4. Implementation Steps
1. Build `aura-browser-relay` to read length-prefixed JSON from `std::io::stdin`, forward to `~/.run/aurastage.sock`, and return responses to `stdout`.
2. Write `scripts/install-browser-host.sh` installing:
   - Chrome: `~/.config/google-chrome/NativeMessagingHosts/app.aurastage.linux.json`
   - Firefox: `~/.mozilla/native-messaging-hosts/app.aurastage.linux.json`
3. In `background.js`, set `api.runtime.sendNativeMessage('app.aurastage.linux', message)`.
4. Handle incoming browser video in `aura-core` media aggregator with immediate takeover priority when playing.

### 5. Acceptance Criteria
- [ ] `aura-browser-relay` successfully connects to the daemon Unix socket.
- [ ] Playing YouTube or Twitch in Chrome/Firefox updates Island HUD with video title, channel, and thumbnail.
- [ ] Clicking Play/Pause or Skip in the Island immediately controls the browser video tab.

---

## Phase 10: Typing Sounds (Michael), Listening Diary & Wallpapers

### 1. Objectives & Scope
Integrate mechanical keyboard audio synthesis with `rodio`, real-time WPM calculation for Michael the Typing Buddy, local listening diary storage in `diary.json`, and the CDN wallpaper gallery.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aura-sounds/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-sounds/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-sounds/src/keyboard.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-sounds/src/player.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-sounds/src/wpm.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-diary/Cargo.toml`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-diary/src/lib.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-diary/src/store.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aura-diary/src/stats.rs`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/src/settings/wallpapers.rs`

### 3. Key Rust Types & Signatures

```rust
// crates/aura-sounds/src/player.rs
pub struct KeySoundPlayer {
    sink: rodio::Sink,
    office_down_samples: Vec<Vec<u8>>,
    office_up_samples: Vec<Vec<u8>>,
    retro_down_samples: Vec<Vec<u8>>,
    retro_up_samples: Vec<Vec<u8>>,
}

impl KeySoundPlayer {
    pub fn new() -> aura_core::Result<Self>;
    pub fn play_key_down(&self, sound_set: &str);
    pub fn play_key_up(&self, sound_set: &str);
}

// crates/aura-sounds/src/wpm.rs
pub struct WpmCalculator {
    timestamps: std::collections::VecDeque<std::time::Instant>,
}

impl WpmCalculator {
    pub fn record_keystroke(&mut self);
    pub fn current_wpm(&self) -> u32;
}

// crates/aura-diary/src/store.rs
#[derive(Debug, Serialize, Deserialize)]
pub struct DiaryRecord {
    pub id: String,
    pub timestamp: i64,
    pub album: String,
    pub artist: String,
    pub title: String,
    pub duration_seconds: u64,
    pub artwork_file: Option<String>,
}

pub struct DiaryStore {
    path: std::path::PathBuf,
    records: Vec<DiaryRecord>,
}

impl DiaryStore {
    pub fn load_or_create() -> Self;
    pub fn register_play(&mut self, track: &aura_core::TrackInfo) -> std::io::Result<()>;
    pub fn weekly_hours_chart(&self) -> [f32; 7];
}
```

### 4. Implementation Steps
1. In `player.rs`, load bundled OGG sound samples from `~/.local/share/aurastage/sounds/`.
2. In `keyboard.rs`, listen to evdev events (`/dev/input/event*`) or Wayland key portal, triggering randomized sample playback.
3. In `wpm.rs`, calculate typing speed over a sliding 5-second window; update Michael sprite animation in the Island.
4. In `diary/store.rs`, record songs played continuously for >= 30 seconds into `~/.local/share/aurastage/diary.json`.
5. In `settings/wallpapers.rs`, query CDN wallpapers, display preview grid, and apply selected wallpaper to GNOME/KDE/Hyprland.

### 5. Acceptance Criteria
- [ ] Keystrokes trigger Cherry KC 1000 or Retro sounds without audio delay or click artifacts.
- [ ] Michael character in the Island shows real-time WPM count and blinking animations.
- [ ] Tracks played for >= 30 seconds are appended to `diary.json`.
- [ ] Wallpapers download from CDN and apply to the desktop background.

---

## Phase 11: Packaging, Install Script, Desktop Entry & CI/CD

### 1. Objectives & Scope
Assemble release packaging, XDG desktop entry, D-Bus service declarations, an interactive `install.sh` installation script, and automated GitHub release pipelines producing release tarballs and Arch PKGBUILDs.

### 2. Files to Create
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/aurastage.desktop`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/app.aurastage.linux.metainfo.xml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/install.sh`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/uninstall.sh`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/PKGBUILD`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/packaging/systemd/aurastage.service`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/.github/workflows/release.yml`
- `/home/chakradhar/.gemini/antigravity/scratch/aurastage/tests/integration_tests.rs`

### 3. Desktop Entry Specification (`packaging/aurastage.desktop`)

```ini
[Desktop Entry]
Name=AuraStage
GenericName=Music Companion
Comment=Ambient music companion showing now-playing media in an island HUD, lock screen, and desktop widgets
Exec=aurastage
Icon=aurastage
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Player;Utility;
Keywords=music;nowplaying;mpris;spotify;island;lyrics;lockscreen;
StartupNotify=true
X-GNOME-Autostart-enabled=true
```

### 4. Implementation Steps
1. Write `install.sh`:
   - Builds release binaries with `cargo build --release`.
   - Copies `aurastage` and `aura-browser-relay` to `~/.local/bin/`.
   - Installs desktop entry to `~/.local/share/applications/`.
   - Installs icons to `~/.local/share/icons/hicolor/`.
   - Copies audio sound sets to `~/.local/share/aurastage/sounds/`.
   - Registers native messaging hosts for Chrome, Chromium, Brave, and Firefox.
2. Set up `systemd/aurastage.service` for user session auto-start:
   ```ini
   [Unit]
   Description=AuraStage Music Companion
   PartOf=graphical-session.target

   [Service]
   ExecStart=%h/.local/bin/aurastage
   Restart=on-failure

   [Install]
   WantedBy=graphical-session.target
   ```
3. Implement `tests/integration_tests.rs` running automated end-to-end checks across all subsystem watch channels.

### 5. Acceptance Criteria
- [ ] `./packaging/install.sh` runs cleanly without root privileges, installing to user paths.
- [ ] AuraStage launches from application launchers (Rofi, Wofi, GNOME Shell).
- [ ] User systemd service starts and restarts cleanly.
- [ ] Full end-to-end integration tests pass on GitHub Actions CI.
