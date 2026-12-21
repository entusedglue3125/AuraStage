<div align="center">

<img src="assets/icons/verse-logo.svg" alt="Verse logo" width="76" height="76" />

# Verse (AuraStage)

**Audio-reactive desktop lyric stage, Dynamic Island HUD, and StandBy display for Linux & Windows.**

[![Version](https://img.shields.io/badge/version-1.2.2-111111?style=flat-square)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-3b82f6?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20Windows%2010%2F11-22c55e?style=flat-square)](#prebuilt-downloads)
[![Rust](https://img.shields.io/badge/daemon-Rust%20%2B%20Tokio-f97316?style=flat-square)](#project-architecture)

[Promo Film](#launch-promo-video) · [Showcase](#visual-showcase) · [Architecture](#project-architecture) · [Website](#interactive-website-website) · [Downloads](#prebuilt-downloads) · [Build](#building-from-source) · [Shortcuts](#controls--shortcuts)

</div>

---

## Launch Promo Video

<div align="center">

<a href="website/public/assets/verse-promo.mp4">
  <img src="assets/promo/verse-promo-preview.gif" alt="Verse 33-second launch promo preview — click to watch the full 1080p 60fps video with sound" width="840" />
</a>

**Click the preview above to watch the full 1080p 60fps promo with sound (`0:33`).**

| Asset | Format | Resolution | Size / Notes |
|---|---|---|---|
| [Promo Film (Web)](website/public/assets/verse-promo.mp4) | MP4 (H.264 + AAC, faststart) | `1920×1080` · 60 fps | `7.4 MB` — used on the website |
| [Promo Film (Master)](verse-remotion/out/verse-promo.mp4) | MP4 (H.264 + AAC) | `1920×1080` · 60 fps | `33 MB` — full Remotion render |
| [Promo Film (Vertical)](verse-remotion/out/verse-promo-whatsapp.mp4) | MP4 (H.264 + AAC) | `1080×1920` · 60 fps | `33 MB` — 9:16 mobile / WhatsApp cut |
| [Multi-Song Lyric Reel](website/public/assets/verse-lyrics-reel.mp4) | MP4 | `16:9` | Recorded cycle across 6 tracks & modes |
| [StandBy Mode Reel](website/public/assets/verse-standby-reel.mp4) | MP4 | `16:9` | Split Lyrics, Sleeve, Turntable & Cover |

<sub>Promo chapters: `0:00` Meet Verse · `0:03` Audio & FFT · `0:09` Live Studio · `0:15` 11 Engines · `0:23` Rust Core · `0:29` Outro</sub>

</div>

---

## Highlights

- **11 Synchronized Kinetic Lyric Engines**: *Big Words*, *Visual*, *Codestyle*, *Ship*, *Branches*, *Messages*, *Fisheye (Lens)*, *Stars*, *Lines*, *Web*, and *Cosmos* — driven by LRC / word-sync timestamps with album-extracted color tints.
- **Dynamic Notch & Floating Pill HUD**: Classic top-edge **Notch** docked flush to the top center with concave shoulders, miniature album art, track title, timestamp, and live equalizer bars — or detachable **Floating Pill** you can drag anywhere. Both expand smoothly into a full transport & weather deck alongside Verse Studio.
- **StandBy Mode**: Fullscreen ambient listening views (*Cover*, *Split Lyrics*, *Vinyl Sleeve*, and *Turntable*) with clock, Lumn perimeter glow, and transport pill.
- **Liquid Glass Now Playing Widgets**: Repositionable *Minimal Pill*, *Vinyl Corner*, *Vinyl*, *Turntable*, and *Sleeve* widgets with persistent placement.
- **Real-Time Audio Reactivity**: PipeWire (Linux) and WASAPI (Windows) loopback monitoring with a 2048-point FFT driving beat pulses and edge glow.
- **Extras**: GeoClue2 / MET Norway weather forecasts, typing feedback sounds, local listening diary, and browser media extension bridge.

---

## Visual Showcase

### Dynamic Notch, Island HUD & Studio

<div align="center">

<img src="assets/screenshots/island_notch.png" alt="Verse Top-Edge Dynamic Notch HUD" width="460" />

**Top-Edge Dynamic Notch (`classic` shape)** — Docks flush to the top center edge of your display with concave shoulders, displaying miniature album art, the active track title, live timestamp, and audio-reactive equalizer bars. Switch between **Notch** and **Floating Pill** modes anytime; hovering or clicking expands smoothly into the full **Player & Weather** HUD.

| Compact Floating Pill | Expanded Player | Verse Settings & Styles |
|:---:|:---:|:---:|
| <img src="assets/screenshots/island_compact.png" alt="Compact Dynamic Island" width="300" /> | <img src="assets/screenshots/island_expanded.png" alt="Expanded Dynamic Island Player" width="300" /> | <img src="assets/screenshots/island_settings.png" alt="Verse Settings Drawer" width="300" /> |

| Dynamic Island Desktop Stage | Verse Studio & Live Preview |
|:---:|:---:|
| <img src="assets/screenshots/island_hero.png" alt="Verse Dynamic Island Hero Stage" width="440" /> | <img src="assets/screenshots/studio_preview.png" alt="Verse Studio Live Preview" width="440" /> |

</div>

### Synchronized Kinetic Lyrics

<div align="center">

| Big Words Mode | Visual Mode | Codestyle (Terminal) Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_big_words.jpg" alt="Big Words lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_visual.jpg" alt="Visual lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_terminal.jpg" alt="Codestyle terminal lyric mode" width="300" /> |

| Ship Mode | Branches Mode | Messages Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_ship.jpg" alt="Ship lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_branches.jpg" alt="Branches spline lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_bubble.jpg" alt="Messages bubble lyric mode" width="300" /> |

| Fisheye (Lens) Mode | Stars Space Mode | Lines Stage Mode |
|:---:|:---:|:---:|
| <img src="assets/screenshots/lyrics_lens.jpg" alt="Fisheye lens lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_stars.jpg" alt="Stars constellation lyric mode" width="300" /> | <img src="assets/screenshots/lyrics_lines.jpg" alt="Lines stage lyric mode" width="300" /> |

</div>

### StandBy Mode

<div align="center">

| StandBy Cover | StandBy Split Lyrics |
|:---:|:---:|
| <img src="assets/screenshots/standby_cover.png" alt="StandBy Cover mode" width="440" /> | <img src="assets/screenshots/standby_split.jpg" alt="StandBy Split Lyrics mode" width="440" /> |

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

## Interactive Website (`website/`)

The project showcase and download site lives in [`website/`](website/) (see [`website/README.md`](website/README.md)) and is configured for static deployment on Vercel ([`website/vercel.json`](website/vercel.json)).

- **Stack**: React 19, Vite 6, TypeScript, Tailwind CSS, Three.js / WebGL2, GSAP 3.15 (`ScrollTrigger`, `SplitText`, `Flip`, `Draggable`), Lenis smooth scroll, and Anime.js.
- **Sections**:
  - **Dynamic Island Hero**: Scroll-driven morph from compact pill to expanded player with live Web Audio synth demo & lyric stage.
  - **Launch Promo Film (`#promo`)**: Interactive 33-second `1080p60` promo video with chapter scrubbing (`0:00`–`0:29`), sound toggle, and poster frame.
  - **11 Kinetic Lyric Engines (`#styles`)**: Recorded multi-song reel plus individual mode stills synced to the live stage.
  - **Editorial Manifesto & Parallax Showcase**: Scroll-linked typographic manifesto and 3-column screenshot gallery.
  - **Liquid Glass Widgets & Turntable (`#widgets`)**: Standby reel, Standby Cover, Minimal Pill, Vinyl Corner, Vinyl Sleeve, Turntable screenshot, WebGL2 glass emblem refraction, and draggable turntable.
  - **Interactive Preset Vault (`#vault`)**: Frosted acrylic folder cards for lyric modes, HUD chrome, and demo tracks.
  - **Architecture & Downloads (`#architecture`, `#download`)**: Crate overview, OS-aware direct release downloads, and copyable install commands.
  - **Install Guide & Creator (`#/download`)**: Step-by-step Linux/Windows setup guide.

### Run the Website Locally

```bash
cd website
npm ci
npm run dev       # local dev server
npm run build     # type-check (tsc) and build production bundle to website/dist/
npm run preview   # preview the production build locally
```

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

## Community & License

- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
