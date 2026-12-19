### Dynamic Island HUD & Studio

<div align="center">

| Compact Dynamic Island | Expanded Player | Verse Settings & Styles |
|:---:|:---:|:---:|
| <img src="assets/screenshots/island_compact.png" width="300" /> | <img src="assets/screenshots/island_expanded.png" width="300" /> | <img src="assets/screenshots/island_settings.png" width="300" /> |

| Verse Studio & Live Preview |
|:---:|
| <img src="assets/screenshots/studio_preview.png" width="760" /> |

</div>

### Synchronized Kinetic Lyrics

<div align="center">

| Big Words Mode | Codestyle (Terminal) Mode |
|:---:|:---:|
| <img src="assets/screenshots/lyrics_big_words.jpg" width="450" /> | <img src="assets/screenshots/lyrics_terminal.jpg" width="450" /> |

| Ship Mode | Branches Mode | Messages Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_ship.jpg" width="300" /> | <img src="assets/screenshots/lyrics_branches.jpg" width="300" /> | <img src="assets/screenshots/lyrics_bubble.jpg" width="300" /> |

| Fisheye (Lens) Mode | Stars Space Mode | Lines Stage Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_lens.jpg" width="300" /> | <img src="assets/screenshots/lyrics_stars.jpg" width="300" /> | <img src="assets/screenshots/lyrics_lines.jpg" width="300" /> |

</div>

### Now Playing Liquid Glass Widgets

<div align="center">

| Minimal Pill | Vinyl Corner | Top Dynamic Island |
|:---:|:---:|:---:|
| <img src="assets/screenshots/widget_minimal_pill.png" width="360" /> | <img src="assets/screenshots/widget_vinyl_corner.png" width="280" /> | <img src="assets/screenshots/island_compact.png" width="260" /> |

</div>

---

## Project Architecture

Verse uses a two-tier client/daemon architecture over an authenticated local bridge:

```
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

---

## Prebuilt Downloads

### Linux (`linux/`)

A self-contained `x86_64` archive is available at [`linux/Verse-Linux-x86_64.tar.xz`](linux/Verse-Linux-x86_64.tar.xz) (includes `aurastaged`, Python GTK4/WebKitGTK host, compiled `web/dist`, Verse icons/desktop entry, and preconfigured settings in `linux/config/`):

```bash
tar -xJf linux/Verse-Linux-x86_64.tar.xz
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

### Windows 10 / 11 (`windows/`)

Prebuilt Windows x64 packages (Electron + `aurastaged.exe`) are available in `windows/`:

- **Installer**: [`windows/AuraStage-Setup-x64.exe`](windows/AuraStage-Setup-x64.exe) (automatically bundles VC++ 2015–2022 Redistributable if needed)
- **Portable**: [`windows/AuraStage-Portable-x64.7z`](windows/AuraStage-Portable-x64.7z)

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
- **Move & Resize Lyrics (`M`)**: Toggle interactive resize handles, drag-box positioning, and size presets (*Compact*, *Medium*, *Large*, *Full*).
- **Playback Shortcuts**: `Space` (play/pause), `ArrowLeft` / `ArrowRight` (`-5s` / `+5s` seek, or `Shift` + Arrow for previous/next track), `E` (expand/collapse), `F` (fullscreen), `1`–`0` (switch lyrics style), `Esc` (close drawer / exit edit mode).

---

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
