# Needle for Linux 🎵

A 1:1 native, Linux-optimized counterpart of [Needle for Mac](https://needlemac.com) (v1.1.1, build 13), engineered specifically for modern Linux desktop environments (Wayland and X11).

Needle turns your top bar into an ambient notch island player, your lock screen into a rotating record and full-size lyrics canvas, and your desktop into an interactive vinyl turntable, sleeve, or glowing album aura.

---

## 🌟 1:1 Feature Counterpart

| macOS Feature | Needle Mac Mechanism | Needle Linux 1:1 Implementation |
|---|---|---|
| **Now Playing** | AppleScript polling Spotify/Music | **MPRIS2 D-Bus** (`org.mpris.MediaPlayer2.*`) with 500ms reactive polling |
| **Browser Video** | Safari Extension via Native Messaging | **Native Messaging Host** for Chrome/Firefox WebExtensions (`content.js` + `background.js`) |
| **Notch Island HUD** | macOS NSPanel floating HUD | **Top-center floating HUD pill** (Classic notch & Floating island modes, Glass & Black looks) |
| **Lock Screen Companion** | Custom Lock Screen overlay | Fullscreen companion: Vinyl rotation under clock, full cover card, and lyrics canvas |
| **Desktop Widget** | Turntable / Sleeve / Aura on desktop | Transparent floating desktop widgets with smooth vinyl rotation and radial ambient aura |
| **Lyrics** | Word-by-word via `lrclib.net` | Millisecond-accurate LRC parser with **5 visual styles**: *Lines*, *Big Words*, *Lens*, *Stars*, and *Terminal* |
| **Beat Glow** | Screen perimeter light pulse | Audio analysis over **PipeWire monitor source** with real-time frequency band envelope |
| **Wallpapers** | 90+ oil paintings from CDN | Built-in gallery fetching from `needlemac.com/wallpapers/` with 1-click desktop background apply |
| **Michael Typing Buddy** | Keycap counting WPM + sound packs | Global keyboard listener + **Office (Cherry KC 1000)** and **Retro** sound effects via audio loop |
| **Weather** | 6-hour forecast via MET Norway | **GeoClue2 D-Bus** location + `api.met.no` locationforecast 2.0 compact |
| **Listening Diary** | Private local play records | `~/.local/share/needle-linux/diary.json` tracking weekly listening hours and albums |
| **System Tray** | macOS NSStatusItem menu | **StatusNotifierItem (SNI)** / System Tray with interactive controls and Settings launcher |

---

## 🏗 Architecture & Hardware Optimization

Needle Linux is architected as a high-performance **Rust daemon (`needled`)** and a lightweight desktop client (`needle-ui`):

```
┌────────────────────────────────────────────────────────┐
│                      needle-ui                         │
│  (Notch Island HUD · Desktop Turntable · Lyrics · Tray)│
└───────────────────────────▲────────────────────────────┘
                            │ Unix Domain Socket IPC
                            │ (< 5ms latency, 0600 mode)
┌───────────────────────────▼────────────────────────────┐
│                       needled                          │
│  (MPRIS2 · lrclib.net · GeoClue2/MET · PipeWire · SHA) │
└───────────────────────────▼────────────────────────────┘
```

- **Target Hardware**:
  - **CPU:** 13th Gen Intel Core i7 (Worker pool bounded to 4 threads; systemd service set to `Nice=19` and `IOSchedulingClass=idle`)
  - **RAM:** Bounded to < 55 MB memory footprint
  - **GPU:** NVIDIA GeForce RTX 4050 (Hardware acceleration on Wayland/X11)
- **Security**:
  - Zero shell injection: Process spawning strictly parameterized without `sh -c`.
  - Unix Domain Socket configured with strict `0600` owner-only permissions.
  - Complete local privacy: No telemetry, no third-party tracking; diary and face data stay on your machine.

---

## 🚀 Quick Start & Installation

### 1. Requirements
- Linux with Wayland or X11
- Rust toolchain (`cargo`, `rustc` 1.80+)
- Python 3.10+ with `PyQt6` or `PyGObject`

### 2. Build and Test
```bash
# Build the workspace daemon and run unit/integration tests
cargo test --workspace

# Build the release daemon binary
cargo build --release --bin needled
```

### 3. Run the Installer
```bash
./install.sh
```
This automatically:
1. Installs `needled` to `~/.local/bin/needled`
2. Installs `needle-ui` launcher to `~/.local/bin/needle-ui`
3. Installs and enables the `needled.service` systemd user service
4. Installs the desktop launcher entry and high-res icon
5. Configures browser native messaging

---

## ⌨ Interactions & Shortcuts

- **Click Island:** Expand/collapse between closed pill and music/weather card.
- **Swipe Island:** Switch between Now-Playing track info and the MET Norway 6-hour weather timeline.
- **Drag Cover:** Drag the album art out of the island onto your desktop to spawn the ambient Turntable widget.
- **Tray Menu:** Right-click the tray record icon to toggle Play/Pause, Skip, Lyrics overlay, Turntable, and Settings.

---

## 📄 License & Attribution

- Keyboard sound packs:
  - *Office* (Cherry KC 1000): CC0 1.0 Public Domain by unicaegames.
  - *Retro* (Vintage Key Press): CC BY 3.0 by eklee & qubodup.
- Needle Linux codebase: MIT License.
