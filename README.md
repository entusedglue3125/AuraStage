# Verse

**Verse** is a multimedia listening experience designed to enhance your music and video consumption with interactive visualizations, lyrics, and personalized features. It supports Windows and Linux, providing a rich audio and visual experience through its two-tier client/daemon architecture.

## Features

- **Visualizations**: Real-time audio spectrum and waveform visualizations, including ship, branches, messages, fisheye, stars, and lines modes.
- **Lyrics**: Synced lyrics display with visualizations, available in various styles and formats.
- **Stations**: Custom stations with dynamic updates and analytics.
- **Tray Menu**: Quick access to playback controls and settings.
- **Lyrics Editor**: Edit and add custom lyrics directly within the app.
- **Weather**: Real-time weather updates based on your location.
- **Sounds**: Typing and feedback sounds to enhance the listening experience.
- **History**: Listen history and weekly analytics.
- **Browser Integration**: Native messaging for browser media extensions.

## Screenshots

### Main Modes

<div align="center">

| Visual Lyric Modes | Ship Mode | Branches Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_visual.jpg" alt="Visual lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_ship.jpg" alt="Ship lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_branches.jpg" alt="Branches spline lyric mode" width="300" /> |

| Messages Mode | Fisheye (Lens) Mode | Stars Space Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_bubble.jpg" alt="Messages bubble lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_lens.jpg" alt="Fisheye lens lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_stars.jpg" alt="Stars constellation lyric mode" width="300" /> |

| Lines Stage Mode | StandBy Cover | StandBy Split Lyrics |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_lines.jpg" alt="Lines stage lyric mode" width="300" /> | <img src="assets/screenshots/standby_cover.png" alt="StandBy Cover mode" width="440" /> | <img src="assets/screenshots/standby_split.jpg" alt="StandBy Split Lyrics mode" width="440" /> |

</div>

### Now Playing Liquid Glass Widgets

<div align="center">

| Minimal Pill | Vinyl Corner | Top Dynamic Island |
|:---:|:---:|:---:|
| <img src="assets/screenshots/widget_minimal_pill.png" alt="Minimal Pill widget" width="340" /> | <img src="assets/screenshots/widget_vinyl_corner.png" alt="Vinyl Corner widget" width="260" /> | <img src="assets/screenshots/island_compact.png" alt="Top Dynamic Island pill" width="250" /> |

| Vinyl Sleeve | Turntable | Vinyl Record |
|:---:|:---:|:---:|
| <img src="assets/screenshots/widget_sleeve.png" alt="Vinyl Sleeve widget" width="280" /> | <img src="assets/screenshots/widget_turntable.png" alt="Turntable widget" width="260" /> | <img src="assets/screenshots/widget_vinyl.png" alt="Vinyl Record widget" width="220" /> |

</div>

---

## Project Architecture

Verse uses a two-tier client/daemon architecture over an authenticated local bridge:

```text
┌────────────────────────────────────────────────────────────────────┐
│                         Verse Desktop UI                           │
│  Linux: GTK4 + WebKitGTK 6.0 · Local HTTP Bridge (Python)          │
│  Windows: Electron (Chromium) · Local HTTP Bridge (Node.js)        │
│  Frontend: React · TypeScript · Tailwind · WebGL Liquid Glass      │
└───────────────────────────────▲────────────────────────────────────┘
                                │ Unix Domain Socket (Linux)
                                │ Loopback TCP 127.0.0.1:8766 (Win)
┌───────────────────────────────▼────────────────────────────────────┐
│                       aurastaged (Rust Daemon)                     │
│   Tokio · MPRIS2 / Windows SMTC · PipeWire / WASAPI FFT · LRC      │
└────────────────────────────────────────────────────────────────────┘
```

### Workspace Crates

| Crate | Purpose |
|---|---|
| `crates/aura-core` | Core track/state models, SMTC timeline tracker, settings, and IPC protocol. |
| `crates/aura-daemon` | Main async daemon orchestrating pollers, live position snapshots, and IPC listeners. |
| `crates/aura-mpris` | D-Bus MPRIS2 poller (Linux) and Windows SMTC + Core Audio controller (Windows). |
| `crates/aura-lyrics` | LRC / word-sync fetching, timestamp interpolation, and synced line matching. |
| `crates/aura-beat` | PipeWire / WASAPI audio monitor tap with 2048-point FFT frequency band analysis. |
| `crates/aura-weather` | GeoClue2 / IP geolocation and MET Norway weather forecast client. |
| `crates/aura-tray` | Tray menu state model and action dispatch. |
| `crates/aura-sounds` | Typing companion and feedback sound generator. |
| `crates/aura-diary` | Local listening history and weekly analytics logger. |
| `crates/aura-browser` | Native messaging bridge for browser media extensions. |

Additional docs: [Architecture](docs/ARCHITECTURE.md) · [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)

---

## Prebuilt Downloads

Download the latest prebuilt binaries for **Linux** and **Windows** from [GitHub Releases](https://github.com/entusedglue3125/AuraStage/releases/latest):

| Platform | Asset | Notes |
|---|---|---|
| **Linux (x86_64)** | `Verse-Linux-x86_64.tar.xz` | Self-contained archive (`aurastaged`, Python GTK4/WebKitGTK host, compiled `web/dist`, icons, desktop entry, and default config) |
| **Windows 10 / 11 (x64)** | `AuraStage-Setup-x64.exe` | GUI installer (automatically bundles VC++ 2015–2022 Redistributable if needed) |
| **Windows 10 / 11 (x64)** | `AuraStage-Portable-x64.zip` | Portable Electron + `aurastaged.exe` ZIP bundle |
| **Checksums** | `SHA256SUMS.txt` | SHA-256 verification hashes for all release assets |

### Linux

After downloading `Verse-Linux-x86_64.tar.xz` from the [latest release](https://github.com/entusedglue3125/AuraStage/releases/latest):

```bash
tar -xJf Verse-Linux-x86_64.tar.xz
cd Verse

# Option 1: Run directly (portable)
./run.sh            # seeds missing ~/.config/aurastage files (use --apply-config to overwrite)

# Option 2: Install binaries, desktop entry, icons, systemd user service & settings
./install.sh        # backs up existing ~/.config/aurastage/*.json to *.bak
```

To rebuild the Linux `.tar.xz` archive from source:

```bash
./linux/package_linux.sh
```

### Windows 10 / 11

Download **`AuraStage-Setup-x64.exe`** (installer) or **`AuraStage-Portable-x64.zip`** (portable) from the [latest release](https://github.com/entusedglue3125/AuraStage/releases/latest), and optionally verify the checksum against **`SHA256SUMS.txt`**.

---

## Building from Source

### Linux

**Prerequisites**:
- Rust toolchain (`rustc` / `cargo` 1.80+), Node.js 20+, Python 3.11+
- System libraries:
  ```bash
  # Debian / Ubuntu
  sudo apt install libgtk-4-dev libwebkitgtk-6.0-dev libpipewire-0.3-dev python3-gi
  # Fedora
  sudo dnf install gtk4-devel webkitgtk6.0-devel pipewire-devel python3-gobject
  # Arch Linux
  sudo pacman -S gtk4 webkitgtk-6.0 pipewire python-gobject
  ```

**Build & Install**:
```bash
git clone https://github.com/entusedglue3125/AuraStage.git
cd AuraStage

cargo build --release --bin aurastaged
(cd web && npm ci && npm run build)

./install.sh        # installs `verse` (`aurastage` symlink), `aurastaged`, desktop entry, icons & systemd unit
```

**AppImage**:
```bash
./package_appimage.sh
```

### Windows 10 / 11

**Prerequisites**: Rust (`rustup`), Node.js 20+, and Inno Setup 6 (`winget install JRSoftware.InnoSetup`) for the setup `.exe`.

```powershell
# Build portable Electron + Rust bundle + Setup installer (windows\dist\AuraStage-Setup-x64.exe)
./windows/build_windows.ps1

# Or build portable bundle only:
./windows/build_windows.ps1 -SkipInstaller
```

---

## Controls & Shortcuts

- **Drag Pill / Island**: Reposition the floating widget anywhere on screen; position persists per widget style.
- **Settings Gear (`S`)**: Open the quick settings drawer or launch **Verse Studio** from the drawer / system tray.
- **Move & Resize Lyrics (`M`)**: Adjust the position and size of the lyrics display.
- **Play/Pause (`Space`)**: Control playback.
- **Next/Previous (`Left/Right`)**: Navigate between tracks.
- **Volume (`Up/Down`)**: Adjust the volume.
- **Fullscreen (`F11`)**: Toggle fullscreen mode.

## Contributing

Contributions are welcome! Please read the [CONTRIBUTING.md](CONTRIBUTING.md) file for details on how to contribute.

## License

Verse is licensed under the MIT License. See the [LICENSE](LICENSE) file for more information.

---

Verse aims to provide a seamless and immersive multimedia experience, combining audio and visual elements to enhance your entertainment. Whether you're a casual listener or a music enthusiast, Verse offers a range of features to make your listening experience more enjoyable.
