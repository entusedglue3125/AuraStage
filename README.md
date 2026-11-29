# AuraStage

<div align="center">

![AuraStage Hero](assets/screenshots/island_hero.png)

### Fluid Dynamic Island HUD & Ambient Music Stage for Linux

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Rust: 1.80+](https://img.shields.io/badge/Rust-1.80+-orange.svg)](https://www.rust-lang.org)
[![Platform: Linux](https://img.shields.io/badge/Platform-Linux-success.svg)](#)
[![Desktop: Wayland & X11](https://img.shields.io/badge/Desktop-Wayland%20%2F%20X11-purple.svg)](#)

</div>

---

## Overview

**AuraStage** brings a fluid, reactive Dynamic Island HUD and ambient music stage to the Linux desktop. Designed to integrate seamlessly with modern desktop environments (GNOME, KDE Plasma, Sway, Hyprland, and XFCE), AuraStage tracks currently playing media across all MPRIS2-compliant players and web browsers, displaying live album artwork, real-time audio progress, synchronized lyrics, and local weather forecasts.

---

## Key Features

- **Fluid Floating Island**:
  - Interactive top HUD pill with expandable compact, expanded, and settings views.
  - Smooth spring physics transitions powered by CSS transforms and WebKitGTK.
  - Hardware-accurate root-pointer dragging with zero jitter across multiple displays.

- **Deep Music Player Integration**:
  - Full MPRIS2 D-Bus support (`org.mpris.MediaPlayer2.*`) for Spotify, VLC, MPV, Rhythmbox, and local players.
  - Browser media extension for Chrome, Chromium, and Firefox.
  - Dynamic palette extraction: dominant and accent colors computed from album art in real time.

- **Synchronized Lyrics Stage**:
  - High-precision LRC parser synchronized to media playback timestamps.
  - Multiple rendering modes: *Lines*, *Big Words*, *Lens*, *Stars*, and *Terminal*.

- **Ambient Audio & Beat Glow**:
  - Real-time frequency spectrum analysis tap via PipeWire / PulseAudio monitor sinks.
  - Subtle audio-reactive lighting effects responsive to low-end bass and transients.

- **Local Weather Widget**:
  - 6-hour meteorological forecast integration via MET Norway locationforecast API.
  - Automatic geolocation detection via GeoClue2 D-Bus service.

- **High-Performance Architecture**:
  - Lightweight async Rust daemon (`aurastaged`) managing D-Bus polling, sockets, and worker tasks.
  - Bounded memory footprint and minimal CPU idle overhead.

---

## Gallery

### Dynamic Island HUD

<div align="center">

| Compact Pill | Expanded Player | Settings & Styles |
|:---:|:---:|:---:|
| <img src="assets/screenshots/island_compact.png" width="300" /> | <img src="assets/screenshots/island_expanded.png" width="300" /> | <img src="assets/screenshots/island_settings.png" width="300" /> |

</div>

### Synchronized Kinetic Lyrics

<div align="center">

| Big Words Mode | Terminal Mode |
|:---:|:---:|
| <img src="assets/screenshots/lyrics_big_words.jpg" width="450" /> | <img src="assets/screenshots/lyrics_terminal.jpg" width="450" /> |

| Lens Focus Mode | Stars Space Mode | Lines Stage Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_lens.jpg" width="300" /> | <img src="assets/screenshots/lyrics_stars.jpg" width="300" /> | <img src="assets/screenshots/lyrics_lines.jpg" width="300" /> |

</div>

### Ambient Desktop Widgets

<div align="center">

| Turntable Deck | Album Sleeve | Vinyl Glow |
|:---:|:---:|:---:|
| <img src="assets/screenshots/widget_turntable.png" width="220" /> | <img src="assets/screenshots/widget_sleeve.png" width="220" /> | <img src="assets/screenshots/widget_vinyl.png" width="220" /> |

</div>

---

## Project Architecture

AuraStage employs a modular, two-tier client/daemon model connected through an authenticated Unix Domain Socket:

```
┌────────────────────────────────────────────────────────┐
│                   AuraStage Client                     │
│  (GTK4 · WebKitGTK 6.0 · React · Tailwind · Vite)       │
└───────────────────────────▲────────────────────────────┘
                            │ Unix Domain Socket IPC
                            │ JSON-RPC / Bidirectional
┌───────────────────────────▼────────────────────────────┐
│                   aurastaged (Daemon)                  │
│  (Tokio Runtime · MPRIS2 · PipeWire FFT · GeoClue2)    │
└────────────────────────────────────────────────────────┘
```

### Workspace Crates

| Crate | Purpose |
|---|---|
| `crates/aura-core` | Core shared data models, state machines, and IPC protocol definitions. |
| `crates/aura-daemon` | Main system daemon orchestrating background threads and socket listeners. |
| `crates/aura-mpris` | D-Bus MPRIS2 poller and controller. |
| `crates/aura-lyrics` | LRC fetching, timestamp interpolation, and synchronized lyrics parser. |
| `crates/aura-beat` | PipeWire audio monitor tap with 2048-point FFT frequency band analysis. |
| `crates/aura-weather` | GeoClue2 coordinate locator and MET Norway weather client. |
| `crates/aura-tray` | StatusNotifierItem (SNI) system tray integration. |
| `crates/aura-sounds` | Typing companion and feedback sound generator. |
| `crates/aura-diary` | Local listening history and weekly analytics logger. |
| `crates/aura-browser` | Native messaging bridge for browser media extensions. |

---

## Installation & Setup

### Prerequisites

- **OS**: Linux (Ubuntu 22.04+, Fedora 39+, Arch Linux, Debian 12+)
- **Display Server**: X11 or Wayland (with XWayland or layer-shell support)
- **Rust Toolchain**: `rustc` and `cargo` (1.80+)
- **System Libraries**:
  ```bash
  # Debian / Ubuntu
  sudo apt install libgtk-4-dev libwebkitgtk-6.0-dev libpipewire-0.3-dev
  # Fedora
  sudo dnf install gtk4-devel webkit2gtk4.1-devel pipewire-devel
  # Arch Linux
  sudo pacman -S gtk4 webkit2gtk-4.1 pipewire
  ```

### Build from Source

```bash
# Clone the repository
git clone https://github.com/entusedglue3125/AuraStage.git
cd AuraStage

# Build daemon and Rust workspace
cargo build --release --bin aurastaged

# Build frontend UI assets
cd web
npm install
npm run build
cd ..

# Run installer script
./install.sh
```

### AppImage Package

To produce a portable standalone AppImage:

```bash
./package_appimage.sh
```
The compiled AppImage bundle will be generated in `dist/AuraStage-x86_64.AppImage`.

### Windows 10 / 11 Build & Setup

AuraStage also runs natively on Windows 10/11 using **Edge WebView2 (`pywebview`)**, **Win32 layered click-through overlays**, **SMTC (`Windows.Media.Control`)**, **WASAPI loopback FFT**, and local TCP IPC (`127.0.0.1:8766`).

**Prerequisites**:
- **End Users (`AuraStage-Setup-x64.exe`)**: None required manually — the Windows Setup installer bundles and automatically installs **Microsoft Visual C++ 2015-2022 Redistributable (x64)** and **Microsoft Edge WebView2 Runtime** if missing on Windows 10/11.
- **Building from Source on Windows**: Rust toolchain (`rustup`), Node.js 20+, Python 3.11+, and Inno Setup 6 (`winget install JRSoftware.InnoSetup`) for the graphical installer.

**Build & Install (PowerShell)**:
```powershell
# Build Windows Setup Installer (windows\dist\AuraStage-Setup-x64.exe) + portable bundle
./windows/build_windows.ps1

# Or build portable bundle only (without Inno Setup):
./windows/build_windows.ps1 -SkipInstaller

# Or install the portable bundle directly for the current user:
./windows/install.ps1
```

---

## Controls & Usage

- **Click Island**: Toggle between compact status pill and expanded media controls.
- **Drag Island**: Click and drag from the pill to reposition the island on any monitor.
- **Settings Gear**: Open the configuration drawer to adjust background blur, lyrics styles, and widgets.
- **Media Keys**: Fully responsive to hardware multimedia keys via MPRIS2.

---

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
