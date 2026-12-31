**Project Overview: Verse**

**Introduction**

Verse is a multimedia application designed to enhance your music listening experience by combining audio and visual elements in a seamless and immersive way. The application features a variety of lyric display modes, liquid glass widgets, and customizable settings to tailor the user experience to their preferences. Verse uses a two-tier client/daemon architecture over an authenticated local bridge, allowing for efficient and responsive performance.

**Lyric Display Modes**

Verse supports multiple lyric display modes, including:

- **Fisheye Lens Mode**: A fisheye lens effect that provides a unique visual twist to the lyrics.
- **Stars Space Mode**: A mode that displays the lyrics in a constellation of stars, creating a visually stunning and immersive experience.
- **Lines Stage Mode**: A mode that displays lyrics in a lines stage format, providing a more traditional and visually appealing display.
- **StandBy Cover Mode**: A mode that displays a cover art when no song is playing.
- **StandBy Split Lyrics Mode**: A mode that displays split lyrics when no song is playing.

**Liquid Glass Widgets**

Verse also includes a range of liquid glass widgets, including:

- **Minimal Pill Widget**: A simple and minimalist pill widget that provides quick access to controls.
- **Vinyl Corner Widget**: A widget that displays a vinyl corner, providing a nostalgic and immersive experience.
- **Top Dynamic Island Widget**: A widget that displays a dynamic island at the top of the screen, providing quick access to controls and other information.

**Project Architecture**

Verse uses a two-tier client/daemon architecture over an authenticated local bridge:

```text
┌────────────────────────────────────────────────────────────────────┐
│                         Verse Desktop UI                           │
│  Linux: GTK4 + WebKitGTK 6.0 · Local HTTP Bridge (Python)          │
│  Windows: Electron (Chromium) · Local HTTP Bridge (Node.js)        │
│  macOS: Electron (Chromium) · Local HTTP Bridge (Node.js)          │
│  Frontend: React · TypeScript · Tailwind · WebGL Liquid Glass      │
└───────────────────────────────▲────────────────────────────────────┘
                                │ Unix Domain Socket (Linux / macOS)
                                │ Loopback TCP 127.0.0.1:8766 (Win)
┌───────────────────────────────▼────────────────────────────────────┐
│                       aurastaged (Rust Daemon)                     │
│  Tokio · MPRIS2 / SMTC / osascript · PipeWire / WASAPI / SCK · LRC │
└────────────────────────────────────────────────────────────────────┘
```

The application consists of several crates, each with a specific purpose:

- `aura-core`: Core track/state models, SMTC timeline tracker, settings, and IPC protocol.
- `aura-daemon`: Main async daemon orchestrating pollers, live position snapshots, and IPC listeners.
- `aura-mpris`: D-Bus MPRIS2 poller (Linux), Windows SMTC + Core Audio controller (Windows), and `osascript` Apple Music / Spotify controller (macOS).
- `aura-lyrics`: LRC / word-sync fetching, timestamp interpolation, and synced line matching.
- `aura-beat`: PipeWire (Linux), WASAPI (Windows), and ScreenCaptureKit (macOS 13+) audio loopback tap with frequency band analysis.
- `aura-weather`: GeoClue2 / IP geolocation and MET Norway weather forecast client.
- `aura-tray`: Tray menu state model and action dispatch.
- `aura-sounds`: Typing companion and feedback sound generator (platform-native playback).
- `aura-diary`: Local listening history and weekly analytics logger.
- `aura-browser`: Native messaging bridge for browser media extensions.

**Prebuilt Downloads**

Download the latest prebuilt binaries for **Linux**, **Windows**, and **macOS** (Apple Silicon beta) from [GitHub Releases](https://github.com/entusedglue3125/AuraStage/releases/latest):

| Platform | Asset | Notes |
|---|---|---|
| **Linux (x86_64)** | `Verse-Linux-x86_64.tar.xz` | Self-contained archive (`aurastaged`, Python GTK4/WebKitGTK host, compiled `web/dist`, icons, desktop entry, and default config) |
| **Windows 10 / 11 (x64)** | `AuraStage-Setup-x64.exe` | GUI installer (automatically bundles VC++ 2015–2022 Redistributable if needed) |
| **Windows 10 / 11 (x64)** | `AuraStage-Portable-x64.zip` | Portable Electron + `aurastaged.exe` ZIP bundle |
| **macOS (Apple Silicon, arm64)** | `Verse-<version>-mac-arm64.dmg` | Beta Electron + `aurastaged` DMG bundle (unsigned; see macOS install steps below) |
| **Checksums** | `SHA256SUMS.txt` | SHA-256 verification hashes for Linux, Windows, and macOS release assets |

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

### macOS (Apple Silicon, Beta)

Download **`Verse-<version>-mac-arm64.dmg`** (for example, `Verse-1.5.0-mac-arm64.dmg`) from the [latest release](https://github.com/entusedglue3125/AuraStage/releases/latest), open the `.dmg`, and drag **`Verse.app`** to `/Applications`.

Because the beta `.dmg` is currently unsigned, macOS Gatekeeper may block first launch. Clear the quarantine flag once after copying to `/Applications`:

```bash
xattr -cr /Applications/Verse.app
```

On first use, grant these macOS permissions in **System Settings > Privacy & Security**:

- **Automation**: allows Verse to read now-playing metadata and send playback controls to Apple Music and Spotify via `osascript`.
- **Screen & System Audio Recording**: required for beat-reactive system audio loopback via ScreenCaptureKit (macOS 13+). If not granted, Verse stays running cleanly with beat visualization idle.

User configuration is stored in `~/Library/Application Support/aurastage`, and the daemon communicates over a Unix Domain Socket (`$AURASTAGE_SOCKET`, `$XDG_RUNTIME_DIR/aurastage.sock`, or `/tmp/aurastage-$USER.sock`).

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

./install.sh        # installs `verse` (`aurastaged` symlink), `aurastaged`, desktop entry, icons & systemd unit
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

### macOS (Apple Silicon)

**Prerequisites**: Xcode (with Swift toolchain for `screencapturekit`), Rust 1.82+ with the `aarch64-apple-darwin` target, and Node.js 20+.

```bash
git clone https://github.com/entusedglue3125/AuraStage.git
cd AuraStage

cargo build --release --bin aurastaged --target aarch64-apple-darwin
(cd web && npm ci && npm run build)
(cd windows/electron && npm install --no-audit --no-fund && CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --arm64 --config electron-builder.yml)
```

The packaged disk image is written to `windows/electron/dist-mac/Verse-<version>-mac-arm64.dmg`.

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
