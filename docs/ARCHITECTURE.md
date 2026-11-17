# Needle Linux — System Architecture Specification

> **Document Version**: 1.0.0  
> **Status**: APPROVED & FINALIZED  
> **Target Release**: Needle Linux v1.0.0 (1:1 Native Linux Port of Needle Mac v1.1.1)  
> **Target Platform**: Linux (Wayland primary, X11 fallback)  
> **Target Hardware**: Intel Core i7 13th Gen, 16 GB RAM, NVIDIA GeForce RTX 4050 (8 GB VRAM)  
> **Primary Language**: Rust 1.82+ (2021 Edition)  
> **UI Stack**: GTK4 (4.16+) + Libadwaita (1.6+) + `gtk4-layer-shell`  
> **Reactive Engine**: Tokio 1.40+ (`tokio::sync::watch`) + GLib Main Context  

---

## 1. Executive Summary & Architectural Vision

**Needle Linux** is a zero-compromise, native Linux port of **Needle for Mac** ([needlemac.com](https://needlemac.com)), a companion utility that renders currently playing media (Spotify, local players, browser video) across three ambient visual surfaces:
1. **The Island HUD**: An always-on-top, dynamic notch/capsule anchored to the top of the monitor displaying playback status, track progress, interactive media controls, and weather.
2. **Lock Screen Overlay**: An immersive lock-screen takeover rendering a high-resolution spinning vinyl record, enlarged album artwork, and real-time synchronized lyrics.
3. **Desktop Floating Widget**: A transparent desktop companion propped in one of three selectable modes: 3D-styled Turntable, Vinyl Sleeve, or ambient Aura glow.

Beyond the three core surfaces, the application integrates:
- **Beat Glow**: A hardware-accelerated ambient screen-edge rim lighting effect pulsed to live audio captured from PipeWire.
- **Synced Lyrics**: Word-by-word highlighted lyrics fetched from `lrclib.net` and synchronized to playback position.
- **Michael the Typing Buddy**: An interactive WPM companion with mechanical keyboard audio synthesis (Cherry KC 1000 and Retro sets).
- **Listening Diary**: A privacy-preserving local listening history store with weekly listening analytics.
- **Weather Page**: Hourly forecasts sourced via GeoClue2 and the MET Norway API.
- **Browser Media Integration**: Bi-directional Native Messaging host bridging Chromium and Firefox video sessions.

### Core Architectural Mandates
- **Single Process Model**: The entire application runs as a single, highly concurrent native Rust binary. No external background daemons or microservice swarms. Subsystems execute as isolated Tokio tasks.
- **Strict Separation of Concerns**: Headless core libraries (`needle-core`, `needle-mpris`, `needle-lyrics`, `needle-beat`, `needle-weather`, `needle-diary`, `needle-sounds`) contain zero UI or windowing dependencies and are fully testable in headless CI environments.
- **True Wayland Compositor Integration**: First-class support for `zwlr_layer_shell_v1` to achieve true always-on-top overlaying, custom exclusive zones, and input-region shaping (click-through passthrough), paired with a seamless X11 dock fallback.
- **Resource Footprint**: Idle memory consumption `< 55 MB RSS`, audio capture and rendering CPU overhead `< 1.2%` on an Intel i7-13700H, zero wake-ups when media is paused.

---

## 2. Technology Stack & Trade-Off Analysis

```
+-------------------------------------------------------------------------------+
|                               NEEDLE LINUX                                    |
+-------------------------------------------------------------------------------+
|  UI Layer:           GTK4 (4.16) + Libadwaita (1.6) + gtk4-layer-shell         |
|  Async Runtime:      Tokio (1.40) + Multi-Threaded Scheduler                  |
|  Reactive Bus:       tokio::sync::watch + GLib MainContext integration        |
|  Media Protocol:     MPRIS2 via zbus (5.0)                                    |
|  Audio Tap:          PipeWire (0.3) SPA Loopback + rustfft (6.2)              |
|  Location & System:  GeoClue2 & systemd-logind via zbus D-Bus                 |
|  Audio Synthesis:    rodio (0.19) + symphonia OGG decoder                     |
|  IPC Interface:      Unix Domain Socket (~/.run/needle-linux.sock)            |
+-------------------------------------------------------------------------------+
```

### 2.1 UI Framework Decision: GTK4 + Libadwaita vs. Tauri v2

A primary design decision for the Linux port is selecting between **Tauri v2** (WebKitGTK backend) and **GTK4 + Libadwaita** (`gtk4-layer-shell`).

| Evaluation Criteria | Tauri v2 (WebKitGTK / Tao / Wry) | GTK4 + Libadwaita (`gtk4-layer-shell`) | Architectural Winner |
|---|---|---|---|
| **Wayland Layer-Shell Protocol** | **Unsupported in Tao**. Tao only creates `xdg_toplevel` surfaces. Cannot anchor to screen top layer, cannot negotiate exclusive zones, and cannot stay on top of fullscreen games without compositor hacks. | **First-class via `gtk4-layer-shell`**. Mature C library with direct Rust bindings. Full control of layer (`Overlay`, `Top`, `Bottom`), anchor edges, margins, and keyboard interactivity. | **GTK4 + Libadwaita** |
| **Partial Window Click-Through** | **All-or-nothing**. WebKit cannot punch hollow click-through holes into its OS window. Beat Glow and Desktop Widget would capture mouse clicks, breaking desktop usability. | **Native Support**. `gdk::Surface::set_input_region` takes arbitrary `cairo::Region` shapes. Beat Glow rim overlay is 100% click-through in the center. | **GTK4 + Libadwaita** |
| **Multi-Window Memory Overhead** | Spawns multiple `WebKitWebProcess` and `WebKitNetworkProcess` instances per window. Running 4 simultaneous surfaces (Island, Desktop, Lock, Glow) consumes **1.2 GB – 1.8 GB RSS**. | Shared single-process GSK (GNOME Scene Graph) renderer. Running all 4 surfaces consumes **40 MB – 65 MB RSS**. | **GTK4 + Libadwaita** |
| **NVIDIA Wayland Stability** | Notorious DMABUF and EGL driver regressions on NVIDIA proprietary drivers (RTX 4050). Frequent black rectangles on transparent windows. | Modern GSK NGL/Vulkan renderer maintains clean alpha-compositing on NVIDIA 550+ proprietary drivers with zero tearing. | **GTK4 + Libadwaita** |
| **Desktop Visual Cohesion** | HTML/CSS custom styling. Requires heavy custom CSS to mimic Linux desktop styling. | Libadwaita provides GNOME Human Interface styling out-of-the-box for settings, switches, cards, and system dark/light sync. | **GTK4 + Libadwaita** |

**Architectural Decision**: **GTK4 + Libadwaita + `gtk4-layer-shell` is selected**. Tauri v2 is disqualified due to fundamental Wayland protocol limitations regarding layer-shell surfaces and hollow input masks.

---

## 3. High-Level System Architecture

The following Mermaid diagram illustrates the end-to-end architecture of Needle Linux, tracing inputs from OS buses and protocols to internal reactive processing tasks, ending in the GTK4 presentation surfaces.

```mermaid
flowchart TD
    subgraph Linux_OS_Interfaces ["Linux OS & Hardware Interfaces"]
        DBusSession["D-Bus Session Bus\n(org.mpris.MediaPlayer2.*)"]
        DBusSystem["D-Bus System Bus\n(login1 PrepareForSleep/Lock, GeoClue2)"]
        PipeWireDaemon["PipeWire Audio Server\n(Stream Monitor / Sink Tap)"]
        UDSStream["Unix Domain Socket\n(~/.run/needle-linux.sock)"]
        EvdevInput["Evdev / Global Keyboard\n(/dev/input/event*)"]
        WebAPIs["External HTTP Endpoints\n(lrclib.net, api.met.no, needlemac CDN)"]
    end

    subgraph Core_Tokio_Subsystems ["Tokio Async Subsystems (Background Runtime)"]
        MPRISWatcher["mpris_poller_task\n(zbus 5.0 Discovery & Polling)"]
        BrowserIPC["browser_bridge_task\n(Native Messaging Host Listener)"]
        SessionLock["session_lock_task\n(logind D-Bus Event Listener)"]
        BeatAnalyzer["beat_glow_task\n(PipeWire Tap + FFT 2048 Engine)"]
        WeatherTask["weather_task\n(GeoClue2 + MET Norway Client)"]
        LyricsTask["lyrics_engine_task\n(lrclib Client + LRC Word Parser)"]
        SoundsTask["keyboard_sound_task\n(rodio Sink + WPM Calculator)"]
        DiaryTask["listening_diary_task\n(Play Event Aggregator & JSON Store)"]
        IPCRelay["ipc_socket_server\n(CLI & External JSON RPC Handler)"]
    end

    subgraph Reactive_State_Layer ["Reactive State Layer (tokio::sync::watch)"]
        NowPlayingWatch["watch::Sender<NowPlayingState>"]
        AuraPaletteWatch["watch::Sender<AuraPalette>"]
        LyricsWatch["watch::Sender<LyricsState>"]
        WeatherWatch["watch::Sender<WeatherState>"]
        BeatGlowWatch["watch::Sender<BeatGlowState>"]
        SettingsWatch["watch::Sender<SettingsState>"]
        LockStateWatch["watch::Sender<SessionLockState>"]
    end

    subgraph UI_Presentation_Layer ["GTK4 + Libadwaita Presentation Surfaces (Main Thread)"]
        GLibBridge["GLib MainContext Channel Receiver"]
        IslandHUD["Top-Bar Island HUD Window\n(wlr-layer-shell / X11 Dock)"]
        LockScreenOverlay["Lock Screen Fullscreen Overlay\n(wlr-layer-shell Overlay / ext-session-lock)"]
        DesktopWidget["Desktop Floating Widget\n(Turntable / Sleeve / Aura)"]
        BeatGlowOverlay["Beat Glow Rim Overlay Window\n(Hollow Input Region Screen Border)"]
        SettingsWindow["Libadwaita Settings Window\n(Wallpaper Gallery, Options)"]
        TraySNI["StatusNotifierItem Tray (ksni)\n(AppIndicator Context Menu)"]
    end

    %% Wiring Inputs to Tokio Tasks
    DBusSession -->|PropertiesChanged / Polling| MPRISWatcher
    DBusSystem -->|PrepareForSleep / Location| SessionLock
    DBusSystem -->|GeoClue2 LocationUpdated| WeatherTask
    PipeWireDaemon -->|PCM Ring Buffer| BeatAnalyzer
    UDSStream -->|JSON Stream| BrowserIPC
    UDSStream -->|CLI Commands| IPCRelay
    EvdevInput -->|Raw Key Events| SoundsTask
    WebAPIs -->|HTTP JSON / LRC| LyricsTask
    WebAPIs -->|HTTP Compact Forecast| WeatherTask

    %% Wiring Tokio Tasks to State Layer
    MPRISWatcher -->|Emit Track & Playback| NowPlayingWatch
    BrowserIPC -->|Emit Video Metadata| NowPlayingWatch
    NowPlayingWatch -->|Extract Colors| AuraPaletteWatch
    NowPlayingWatch -->|Trigger Lookup| LyricsTask
    NowPlayingWatch -->|Track Threshold >= 30s| DiaryTask
    LyricsTask -->|Emit Synced Words| LyricsWatch
    WeatherTask -->|Emit Forecast| WeatherWatch
    BeatAnalyzer -->|Emit Amplitude/Bands| BeatGlowWatch
    SessionLock -->|Emit Lock/Unlock| LockStateWatch

    %% Wiring State Layer to UI via GLib Bridge
    NowPlayingWatch --> GLibBridge
    AuraPaletteWatch --> GLibBridge
    LyricsWatch --> GLibBridge
    WeatherWatch --> GLibBridge
    BeatGlowWatch --> GLibBridge
    SettingsWatch --> GLibBridge
    LockStateWatch --> GLibBridge

    %% Wiring GLib Bridge to Surfaces
    GLibBridge --> IslandHUD
    GLibBridge --> LockScreenOverlay
    GLibBridge --> DesktopWidget
    GLibBridge --> BeatGlowOverlay
    GLibBridge --> SettingsWindow
    GLibBridge --> TraySNI
```

---

## 4. Thread & Task Topology

GTK4 requires its event loop (`g_main_loop_run`) to reside strictly on **OS Thread 0** (the main thread). Tokio's async runtime operates on a dedicated multi-threaded worker pool. The design bridges these environments cleanly without blocking either loop.

```
+-------------------------------------------------------------------------------+
|  OS Thread 0: GTK4 / Libadwaita Event Loop                                   |
|                                                                               |
|  - gtk::Application / gdk::Display                                            |
|  - Window Event Handlers (Click, Drag, Seek)                                  |
|  - Render Tick Callbacks (60Hz / 120Hz Animations via GtkSnapshot)            |
|  - glib::Receiver<UiEvent> dispatched onto MainContext                        |
+-------------------------------------------------------------------------------+
                                    ^
                                    | (Unbounded GLib Async Channel)
                                    v
+-------------------------------------------------------------------------------+
|  Tokio Multi-Thread Worker Pool (Worker Threads 1 .. N)                       |
|                                                                               |
|  - Task 1: MPRIS2 D-Bus Poller & Signal Listener (zbus)                       |
|  - Task 2: Unix Domain Socket Server (~/.run/needle-linux.sock)               |
|  - Task 3: PipeWire Audio Stream Capture & FFT Processor (rustfft)            |
|  - Task 4: Synced Lyrics Engine (lrclib HTTP + High-Res Interpolator)        |
|  - Task 5: Weather Service (GeoClue2 + api.met.no Client)                     |
|  - Task 6: Session Lock Monitor (org.freedesktop.login1)                      |
|  - Task 7: Mechanical Keyboard Sound Generator & WPM Counter (rodio)          |
|  - Task 8: Listening Diary Persistence Manager (serde_json)                   |
|  - Task 9: StatusNotifierItem Event Loop (ksni)                               |
+-------------------------------------------------------------------------------+
```

### 4.1 Cross-Thread Communication Protocol
1. **Background to GUI**: `tokio::sync::watch::Receiver<T>` changes trigger an asynchronous dispatch into the GLib context via `glib::MainContext::channel`. When state updates occur, the GLib receiver extracts the latest snapshot without queue backlog and updates GTK widget properties.
2. **GUI to Background**: User actions (e.g., clicking "Next Track", toggling play/pause, seeking) send strongly-typed commands through a `tokio::sync::mpsc::UnboundedSender<MediaCommand>` channel consumed by the relevant Tokio worker task.

---

## 5. Reactive State Management & Data Flow

### 5.1 Media Aggregation Architecture (`NowPlayingState`)

Needle Linux handles two concurrent sources of media:
1. **Desktop Media Players**: Spotify, VLC, Rhythmbox, Firefox MPRIS, Clementine, etc., discovered via the `org.mpris.MediaPlayer2.*` bus names on D-Bus.
2. **Browser Video**: Web media elements from Chrome and Firefox captured by the Needle WebExtension and delivered via the Native Messaging Host over the Unix socket.

```mermaid
sequenceDiagram
    participant MPRIS as MPRIS2 D-Bus Players
    participant Browser as Chrome/Firefox Extension
    participant Aggregator as Media Source Aggregator (needle-core)
    participant Watch as watch::Sender<NowPlayingState>
    participant Palette as Palette Extractor (color-thief)
    participant UI as GTK4 UI Surfaces

    alt Native Player Active
        MPRIS->>Aggregator: PropertiesChanged (Metadata, PlaybackStatus, Position)
        Aggregator->>Aggregator: Reconcile priority (Active playing wins)
    else Browser Video Starts
        Browser->>Aggregator: JSON State { p: true, title: "...", art: "..." }
        Aggregator->>Aggregator: Browser video takes immediate takeover
    end

    Aggregator->>Watch: send(NowPlayingState)
    Watch->>Palette: Trigger async palette extraction from artwork
    Palette-->>Watch: send(AuraPalette)
    Watch->>UI: Dispatch to GLib MainContext
    UI->>UI: Update Island, Lock Screen, Desktop Widget, & Tray
```

### 5.2 Core State Structs (`needle-core`)

```rust
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PlaybackStatus {
    Playing,
    Paused,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TrackInfo {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub art_url: Option<String>,
    pub local_art_path: Option<PathBuf>,
    pub duration: Duration,
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NowPlayingState {
    pub track: Option<TrackInfo>,
    pub status: PlaybackStatus,
    pub position: Duration,
    pub volume: f64,          // 0.0 to 1.0
    pub source_id: String,     // e.g. "spotify", "chromium.instance123"
    pub can_play: bool,
    pub can_pause: bool,
    pub can_skip_next: bool,
    pub can_skip_prev: bool,
    pub can_seek: bool,
    pub is_liked: bool,
    pub last_updated: std::time::Instant,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AuraPalette {
    pub primary: [u8; 4],     // RGBA
    pub secondary: [u8; 4],
    pub accent: [u8; 4],
    pub background: [u8; 4],
    pub is_dark: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LyricWord {
    pub text: String,
    pub start_time: Duration,
    pub end_time: Duration,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LyricLine {
    pub start_time: Duration,
    pub text: String,
    pub words: Vec<LyricWord>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LyricsState {
    pub track_id: Option<String>,
    pub lines: Vec<LyricLine>,
    pub current_line_idx: Option<usize>,
    pub current_word_idx: Option<usize>,
    pub has_synced: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeatherHour {
    pub time_epoch: i64,
    pub temp_c: f32,
    pub symbol_code: String, // e.g. "clearsky_day", "rain"
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeatherState {
    pub temp_c: f32,
    pub condition_text: String,
    pub symbol_code: String,
    pub city_name: String,
    pub temp_high: f32,
    pub temp_low: f32,
    pub hourly: Vec<WeatherHour>,
    pub last_fetch: std::time::Instant,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BeatGlowState {
    pub bass_energy: f32,    // 0.0 to 1.0 (20Hz - 120Hz)
    pub mid_energy: f32,     // 0.0 to 1.0 (120Hz - 2kHz)
    pub treble_energy: f32,  // 0.0 to 1.0 (2kHz - 16kHz)
    pub overall_energy: f32, // Instantaneous RMS
    pub active_palette: AuraPalette,
}
```

---

## 6. Subsystem Architectural Specifications

### 6.1 Subsystem 1: MPRIS2 Media Source (`needle-mpris`)
- **Library**: `zbus 5.0` with Tokio async transport.
- **Discovery**: Subscribes to `org.freedesktop.DBus` signals `NameOwnerChanged`. Filter on prefix `org.mpris.MediaPlayer2.`.
- **Property Monitoring**: Listens to `org.freedesktop.DBus.Properties.PropertiesChanged` on interface `org.mpris.MediaPlayer2.Player`.
- **Polling Algorithm**:
  - While playback status is `Playing`: Poll position every **500ms** to correct position drift and catch players that omit progress events.
  - While playback status is `Paused`: Cease position polling; wake up only on D-Bus property changes.
  - When no players are active: Exponential backoff polling (1s → 2s → 5s max) to discover newly launched players without CPU spin.
- **Art Extraction & Caching**:
  - Remote HTTP/HTTPS URLs: Downloaded asynchronously via `reqwest` into `~/.cache/needle-linux/artwork/{hash}.jpg`.
  - Local `file://` URIs: Normalized and verified on disk.
  - Embedded Art (`mpris:artUrl` data URI): Decoded via `base64` and saved to cache directory.

### 6.2 Subsystem 2: Top-Bar Island HUD (`needle-ui::island`)
- **Protocol**: Wayland `zwlr_layer_shell_v1` via `gtk4-layer-shell`.
- **Layer**: `Layer::Top` (above normal windows, below lock screen).
- **Anchors**: Anchored to `Anchor::Top`. Margins: `top: 0` (Classic Notch mode) or `top: 10px` (Floating Island mode).
- **Exclusive Zone**: `0` (floats above applications without reserving panel space, matching macOS behavior).
- **Keyboard Interactivity**: `KeyboardMode::None` when closed; `KeyboardMode::OnDemand` when expanded.
- **States & Transitions**:
  - `Closed`: Height 32px, Width 180px. Renders miniature vinyl disk (CSS rotating GtkPicture) and 4 animated audio waveform bars.
  - `OpenMusic`: Height 110px, Width 380px. Renders high-res album art (rounded corners), track title, artist name, interactive seek bar, volume control, and playback action buttons (Previous, Play/Pause, Next, Like).
  - `OpenWeather`: Height 110px, Width 380px. Swipe gesture or button navigates from Music to Weather showing current temp, weather icon, location, high/low, and 6-hour forecast pills.
  - `ExpandedBig`: Height 180px, Width 420px. Enlarged artwork view with full scrub timeline.
- **X11 Fallback**: When `GDK_BACKEND=x11`, sets window type hint `gdk::SurfaceType::Toplevel`, applies `_NET_WM_WINDOW_TYPE_DOCK`, and sets `_NET_WM_STATE_STAYS_ON_TOP`.

### 6.3 Subsystem 3: Lock Screen Overlay (`needle-ui::lockscreen`)
- **Session Detection**: Monitors D-Bus `org.freedesktop.login1.Manager` signals:
  - `PrepareForSleep(bool)`: `true` indicates system is suspending; lock overlay is pre-rendered immediately.
  - `Lock`: Emitted by desktop managers (GDM, LightDM, systemd-homed) upon session lock.
- **Wayland Protocol**: `zwlr_layer_shell_v1` with `Layer::Overlay` and full-screen anchors (Top, Bottom, Left, Right). If compositor supports `ext-session-lock-v1`, uses native session lock protocol.
- **Visual Modes**:
  1. *Record Mode (Default)*: Center spinning vinyl record with groove textures rotating at 33 1/3 RPM, track info banner below clock.
  2. *Cover Mode*: Full-screen blurred album artwork backdrop, enlarged centerpiece vinyl sleeve, and expanded controls.
  3. *Lyrics Mode*: Word-by-word synchronized lyrics overlay occupying screen center.
- **Controls**: Media keys and playback buttons function without unlocking the desktop session.

### 6.4 Subsystem 4: Desktop Floating Widget (`needle-ui::desktop`)
- **Window Properties**: Transparent, borderless window placed on Wayland `Layer::Bottom` (directly above wallpaper) or X11 `_NET_WM_WINDOW_TYPE_DESKTOP`.
- **Click-Through Mechanism**:
  - The window surface calls `gdk::Surface::set_input_region(cairo_region)`.
  - The input region is defined *only* over the exact bounding rectangles of interactive buttons (Play, Pause, Skip, Mode Switcher).
  - The transparent surroundings and decorative vinyl area have an empty input mask, allowing desktop icon clicks and mouse selections to pass completely through to the desktop shell.
- **Visual Styles**:
  1. *Turntable*: Custom GSK render nodes drawing a tonearm, spinning platter, and vinyl reflections.
  2. *Sleeve*: Album art jacket angled at 15 degrees with record partially sliding out.
  3. *Aura*: Album cover with radial blur glow extracted from `AuraPalette`.

### 6.5 Subsystem 5: Beat Glow Audio Engine (`needle-beat`)
- **Capture Tap**: Connects to the default PipeWire audio sink monitor stream using `libpipewire` (SPA loopback / stream capture) in floating-point 32-bit interleaved format (`F32LE`) at 48,000 Hz.
- **Digital Signal Processing (DSP)**:
  - Ring buffer accumulates 2,048 samples (~42.6 ms window).
  - Applies Hann window function to eliminate spectral leakage.
  - Computes Forward FFT via `rustfft::FftPlanner`.
  - Calculates frequency bin bands:
    - **Sub-Bass & Bass (20 Hz – 120 Hz)**: Drives primary rim glow pulsation.
    - **Mids (120 Hz – 2,000 Hz)**: Drives rim width flare.
    - **Highs (2,000 Hz – 16,000 Hz)**: Drives shimmer/sparkle intensity.
  - Energy smoothing applied via exponential attack/decay envelope:
    $$\text{Attack} = 0.85, \quad \text{Decay} = 0.20$$
- **Overlay Window (`needle-ui::glow`)**:
  - Fullscreen Wayland `Layer::Overlay` window.
  - **Crucial Input Region Setup**: Sets input region to `cairo::Region::empty()`. 100% of the screen remains completely clickable; the glow overlay never intercepts cursor events.
  - **Edge Drawing**: A 12px outer perimeter border drawn with Cairo/GSK linear gradients, tinted with `AuraPalette::accent` and pulsing in opacity from `0.0` to `0.9` synchronously with bass transients.

### 6.6 Subsystem 6: Synced Lyrics Engine (`needle-lyrics`)
- **API Source**: `https://lrclib.net/api/get`
  - Query parameters: `artist_name`, `track_name`, `duration`.
  - Timeout: 3 seconds. Fallback to `plainLyrics` if `syncedLyrics` is unavailable.
- **LRC Parser**:
  - Standard format: `[mm:ss.xx] Line lyrics`
  - Word-by-word format: `[mm:ss.xx] <mm:ss.xx> word <mm:ss.xx> word`
  - Parses into `Vec<LyricLine>` sorted chronologically.
- **Timing Interpolation**:
  - A 60 Hz ticker computes current time as:
    $$\text{Position}_{\text{current}} = \text{Position}_{\text{MPRIS}} + (t_{\text{now}} - t_{\text{last\_update}})$$
  - Finds active line and active word using binary search (`partition_point`).
- **Visual Styles**:
  1. *Lines*: Multi-line scrolling list, active line highlighted in bold white, surrounding lines dimmed.
  2. *Big Words*: Single prominent center-screen word fading in/out with velocity-based scale transform.
  3. *Lens*: Magnification curve applied over active line with fluid optical distortion.
  4. *Stars*: Words placed at floating coordinates with soft twinkle particles.
  5. *Terminal*: Green-on-black monospace font with typewriter cursor rendering.

### 6.7 Subsystem 7: GeoClue2 & MET Norway Weather (`needle-weather`)
- **Location Acquisition**:
  - Connects to D-Bus `org.freedesktop.GeoClue2` on the system bus.
  - Creates client session, sets desktop ID `needle-linux`, requests accuracy level 4 (City level).
  - Listens to `LocationUpdated` signal returning latitude and longitude.
  - Reverse geocodes nearest city name using offline tz-lookup or MET location metadata.
- **Weather Fetching**:
  - Endpoint: `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:.2f}&lon={lon:.2f}`
  - Mandatory Header: `User-Agent: NeedleLinux/1.0.0 github.com/needle-linux`
  - Refresh Rate: Every 60 minutes or immediately when GeoClue detects a location shift $> 10 \text{ km}$.
  - Caches last valid response to disk (`~/.cache/needle-linux/weather.json`).

### 6.8 Subsystem 8: Browser Media Native Messaging Host (`needle-browser`)
- **Protocol**: Standard Chrome/Firefox WebExtension Native Messaging protocol.
  - 4-byte native endian unsigned integer specifying payload length, followed by UTF-8 JSON.
- **Architecture**:
  - `needle-browser-relay` is a tiny, zero-dependency helper binary registered in:
    - Chrome: `~/.config/google-chrome/NativeMessagingHosts/app.needle.linux.json`
    - Firefox: `~/.mozilla/native-messaging-hosts/app.needle.linux.json`
  - The relay reads from `stdin`, forwards the JSON to the main Needle Unix socket at `~/.run/needle-linux.sock`, and writes the response back to `stdout`.
- **Extension Script Alignment**:
  - `content.js` and `background.js` (from extracted bundle) are updated to specify identifier `app.needle.linux`.
  - Commands supported: `toggle`, `skip` (±15s), `seek` (absolute seconds).

### 6.9 Subsystem 9: Settings & Wallpaper Management
- **Persistence**: `~/.config/needle-linux/settings.json` serialized via `serde_json` with atomic write (`tempfile` + `fs::rename`).
- **Settings Window**: Built with `adw::PreferencesWindow`, `adw::PreferencesGroup`, and `adw::ActionRow`.
- **Wallpaper Gallery**:
  - Queries `https://needlemac.com/wallpapers/` catalog.
  - Downloads thumbnails to `~/.cache/needle-linux/wallpapers/thumb_*.jpg`.
  - Setting wallpaper triggers desktop background change via:
    - GNOME: `gsettings set org.gnome.desktop.background picture-uri 'file://...'`
    - KDE Plasma: D-Bus call to `org.kde.plasmashell` script engine.
    - Hyprland / Sway: `swww img` or `wbg` execution.

### 6.10 Subsystem 10: Listening Diary (`needle-diary`)
- **Data Store**: `~/.local/share/needle-linux/diary.json`
- **Recording Rule**:
  - A track is registered if it plays continuously for at least **30 seconds** or reaches **80% of its duration**.
  - Prevents rapid track skipping from flooding the diary.
- **Record Schema**:
  ```json
  {
    "id": "uuid-v4",
    "timestamp": 1731901200,
    "album": "Golden Hour",
    "artist": "Nova Lane",
    "title": "Solar Wind",
    "duration_seconds": 214,
    "artwork_file": "artwork_hash.jpg"
  }
  ```
- **Weekly Analytics**: Calculates listening hours per day of the week, total play count, and top 5 artists.

### 6.11 Subsystem 11: System Tray (`needle-tray`)
- **Protocol**: StatusNotifierItem (SNI) D-Bus specification via `ksni` crate.
- **Features**:
  - Icon dynamically switches between active playing note icon and idle logo.
  - Context menu: Play/Pause, Next Track, Previous Track, Toggle Island, Toggle Beat Glow, Settings, Quit.
  - Tooltip: Displays `Title — Artist (Player Name)`.

### 6.12 Subsystem 12: Mechanical Keyboard Sounds (`needle-sounds`)
- **Key Monitoring**: Reads raw keyboard scan codes from Linux evdev interface (`/dev/input/event*`) or Wayland global shortcut portal.
- **Sound Synthesis**:
  - `rodio` audio sink initialized with sample files stored in `~/.local/share/needle-linux/sounds/`.
  - Sound Sets: **Office** (Cherry KC 1000) and **Retro** (IBM Model M / Alps style).
  - Separate down-stroke and up-stroke samples with randomized round-robin selection (32 down, 11 up) to prevent machine-gun audio effect.
- **Michael WPM Calculation**:
  - Ring buffer records timestamp of last 60 keypresses.
  - Calculates words per minute:
    $$\text{WPM} = \frac{\text{Keypresses in last 5 seconds} \times 12}{5}$$
  - Drives animated keycap sprite in Island HUD with blinking eyes and smile expressions.

---

## 7. Unix Domain Socket IPC Protocol

Needle Linux exposes an IPC endpoint over a Unix Domain Socket for CLI interaction, external script automation, and browser extension communication.

- **Primary Socket Path**: `$XDG_RUNTIME_DIR/needle-linux.sock`
- **Fallback Socket Path**: `~/.run/needle-linux.sock`
- **Permissions**: `0600` (Read/write exclusively by the running user).
- **Framing**: Newline-delimited JSON (`\n`).

### 7.1 Client Command Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "NeedleIpcCommand",
  "type": "object",
  "required": ["action"],
  "properties": {
    "action": {
      "type": "string",
      "enum": [
        "play_pause",
        "next",
        "previous",
        "seek",
        "set_volume",
        "toggle_island",
        "toggle_beat_glow",
        "toggle_desktop_widget",
        "open_settings",
        "browser_event",
        "get_status"
      ]
    },
    "value_f64": { "type": "number" },
    "value_str": { "type": "string" },
    "browser_media": {
      "type": "object",
      "properties": {
        "p": { "type": "boolean" },
        "t": { "type": "number" },
        "d": { "type": "number" },
        "title": { "type": "string" },
        "artist": { "type": "string" },
        "art": { "type": "string" },
        "site": { "type": "string" },
        "host": { "type": "string" }
      }
    }
  }
}
```

### 7.2 Daemon Response Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "NeedleIpcResponse",
  "type": "object",
  "required": ["success"],
  "properties": {
    "success": { "type": "boolean" },
    "error": { "type": "string" },
    "now_playing": {
      "type": "object",
      "properties": {
        "title": { "type": "string" },
        "artist": { "type": "string" },
        "status": { "type": "string", "enum": ["Playing", "Paused", "Stopped"] },
        "position": { "type": "number" },
        "duration": { "type": "number" }
      }
    }
  }
}
```

---

## 8. Crate Dependency Matrix & Workspace Topology

```
needle-linux/
├── Cargo.toml (Workspace Root)
└── crates/
    ├── needle-core/       # Pure models, state channels, IPC schemas, config
    ├── needle-mpris/      # MPRIS2 D-Bus client, player discovery, polling
    ├── needle-lyrics/     # lrclib client, LRC parser, word-by-word synchronizer
    ├── needle-weather/    # GeoClue2 client, MET Norway API client
    ├── needle-beat/       # PipeWire audio stream tap, FFT analyzer, beat detector
    ├── needle-sounds/     # evdev keyboard monitor, rodio audio player, WPM engine
    ├── needle-diary/      # JSON listening history, analytics, stats
    ├── needle-tray/       # StatusNotifierItem system tray implementation (ksni)
    ├── needle-browser/    # Native messaging host relay & IPC client
    └── needle-ui/         # GTK4 + libadwaita + gtk4-layer-shell UI surfaces & main binary
```

### 8.1 Detailed Dependency Specifications

#### `Cargo.toml` (Workspace Manifest)
```toml
[workspace]
resolver = "2"
members = [
    "crates/needle-core",
    "crates/needle-mpris",
    "crates/needle-lyrics",
    "crates/needle-weather",
    "crates/needle-beat",
    "crates/needle-sounds",
    "crates/needle-diary",
    "crates/needle-tray",
    "crates/needle-browser",
    "crates/needle-ui",
]

[workspace.dependencies]
# Async & Concurrency
tokio = { version = "1.40", features = ["full"] }
tokio-util = { version = "0.7", features = ["codec", "net"] }
futures-util = "0.3"

# Serialization & Protocols
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
zbus = { version = "5.0", default-features = false, features = ["tokio"] }

# HTTP & Web Services
reqwest = { version = "0.12", default-features = false, features = ["json", "rustls-tls"] }
url = "2.5"

# Media & DSP
pipewire = "0.8"
rustfft = "6.2"
rodio = { version = "0.19", default-features = false, features = ["symphonia-vorbis"] }
image = { version = "0.25", default-features = false, features = ["png", "jpeg"] }
color-thief = "0.2"

# Linux Desktop Integration
ksni = "0.2"
evdev = "0.12"
dirs = "5.0"

# GTK4 & GUI
gtk4 = { version = "0.9", features = ["v4_16"] }
libadwaita = { version = "0.7", features = ["v1_6"] }
gtk4-layer-shell = "0.4"
cairo-rs = { version = "0.20", features = ["use_glib"] }

# Observability & Errors
tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["env-filter", "fmt"] }
anyhow = "1.0"
thiserror = "1.0"

[profile.release]
opt-level = 3
lto = "fat"
codegen-units = 1
strip = true
panic = "abort"
```

---

## 9. Hardware & Graphics Architecture (Intel i7 + NVIDIA RTX 4050)

### 9.1 GPU Rendering Pipeline
- **GSK Backend**: Configured to use the **GSK NGL** (Modern OpenGL) or **Vulkan** renderer.
- **Environment Variables**: Needle automatically checks and sets standard Linux desktop hints:
  ```bash
  GSK_RENDERER=ngl
  GDK_DEBUG=gl-prefer-gl
  ```
- **NVIDIA Proprietary Driver Considerations**:
  - The NVIDIA RTX 4050 supports Wayland via GBM (Generic Buffer Management) on driver series 550+.
  - `gtk4-layer-shell` surfaces are submitted as native Wayland subsurfaces.
  - Zero-copy buffer sharing is used for vinyl texture transformations and blur filters.
  - Memory footprint: Transparent surfaces allocate lightweight EGL render buffers directly on the RTX 4050 VRAM without CPU-side pixel copying.

---

## 10. Security, Sandboxing, and System Permissions

1. **D-Bus Isolation**: Access is restricted strictly to necessary endpoints:
   - `org.mpris.MediaPlayer2.*` (Playback queries)
   - `org.freedesktop.login1` (Session lock monitoring)
   - `org.freedesktop.GeoClue2` (Location queries)
   - `org.kde.StatusNotifierWatcher` (System tray registration)
2. **Audio Tap Permissions**: Connecting to PipeWire audio monitor streams requires membership in the `audio` user group or standard PipeWire socket permissions (`$XDG_RUNTIME_DIR/pipewire-0`).
3. **Evdev Permissions**: Reading `/dev/input/event*` for Michael keyboard sounds requires either:
   - Inclusion in the `input` group: `sudo usermod -a -G input $USER`
   - Or falling back cleanly to the X11/Wayland input method if evdev access is unavailable (no crash or panic).
4. **Local Data Security**: All local settings (`settings.json`) and history (`diary.json`) reside in standard user directories (`$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`) with permissions `0600`.

---

## 11. Architecture Decision Records (ADRs)

### ADR-001: Selection of GTK4 + Libadwaita over Tauri v2
- **Context**: Needle requires always-on-top overlays, layer-shell integration, transparent click-through borders, and low memory consumption.
- **Decision**: Adopt GTK4 + Libadwaita with `gtk4-layer-shell`.
- **Consequences**: Direct protocol control, 45MB RAM footprint, complete click-through support; disqualifies HTML/CSS frontend templates.

### ADR-002: PipeWire SPA Stream Tap over PulseAudio Simple API
- **Context**: Real-time audio capture is required for the Beat Glow rim lighting feature.
- **Decision**: Connect directly to PipeWire via `libpipewire` rather than PulseAudio emulation.
- **Consequences**: Sub-5ms capture latency, zero sample conversion overhead on modern Linux distributions (Fedora, Arch, Ubuntu 24.04+).

### ADR-003: Single Process Tokio + GLib Architecture
- **Context**: Needle Mac runs as a single `.app` bundle; Linux users expect single-process binary operation rather than managing multi-process daemons.
- **Decision**: Run a single binary hosting Tokio worker tasks alongside the GTK4 GLib main thread.
- **Consequences**: Trivial process lifecycle, no orphan processes, instant IPC communication via in-memory channels.

### ADR-004: In-Memory Watch Channels for Reactive State
- **Context**: State changes occur frequently (progress updates at 60Hz, audio FFT at 60Hz, MPRIS position at 2Hz).
- **Decision**: Use `tokio::sync::watch` channels to distribute state.
- **Consequences**: Latest-value semantics prevent queue buildup; slow UI renders automatically skip intermediate frames without dropping synchronization.

### ADR-005: Atomic Configuration Storage
- **Context**: Settings and listening diary records must survive crashes and power cuts without file corruption.
- **Decision**: Implement atomic file writing using temporary files followed by atomic `rename` operations.
- **Consequences**: Zero risk of half-written JSON files.

### ADR-006: Dedicated Native Messaging Helper Relay
- **Context**: Chrome and Firefox spawn the native messaging binary upon browser launch.
- **Decision**: Provide `needle-browser-relay`, a 300KB lightweight helper that bridges browser standard I/O to the main Needle Unix socket.
- **Consequences**: Browser does not attempt to launch full GTK4 UI instances; smooth background handover to the active application.

---

## 12. Verification & Architectural Success Metrics

| Dimension | Target Metric | Verification Method |
|---|---|---|
| **Memory Footprint** | `< 55 MB RSS` in full ambient operation | `smem -P needle-linux` under Wayland |
| **CPU Utilization** | `< 1.2%` on Intel Core i7-13700H | `htop` average during 4K 60fps playback |
| **Beat Glow Latency** | `< 25 ms` from audio transient to rim pulse | High-speed camera capture vs audio waveform |
| **Lyrics Synchronization** | Within `± 35 ms` of audio vocal arrival | Visual alignment against acoustic track playback |
| **UI Smoothness** | Consistent 60 FPS (120 FPS on high-refresh displays) | `GTK_DEBUG=interactive` frame cycle timer |
