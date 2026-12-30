# Changelog

All notable changes to **AuraStage** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.0] - 2026-12-30

### Added
- **17-Tool Dynamic Island / Notch Hub (Linux & Windows Electron)**: Expanded the notch to a `560×400` canvas with `Overview`, `Player`, `Lyrics`, `Stage`, `Timer`, `Todos`, `Notes`, `Clipboard`, `File Shelf`, `AI Ask`, `Convert`, `Weather`, `System / Gaming`, `Discord`, `Trading`, `AI Usage`, and `Encrypted Vault` (AES-256-GCM + PBKDF2 + TOTP).
- **Windows Notch Controls**: Added `Ctrl+Alt+Space` global toggle shortcut and system tray **Notch Focus Mode** toggle.
- **Privacy Dots & Presentation Mode**: Added live mic/camera/screen recording indicators and automatic/manual presentation mode masking.
- **Persistent Global Audio Sync Calibration**: Added global `audioLatencyMs` setting (default `-150 ms`, clamped `-1500..+1500 ms`) with live presets and nudge controls in Control Bar and the Lyrics tab.
- **Core Header Tab Bar**: Moved the three core Verse icons (`Player`, `Lyrics`, `Stage`) exclusively into the expanded notch header right beside Settings, leaving bottom dock and tool manager dedicated to utility tools.

### Fixed
- Fixed expanded notch hover/click regions (`560×400` hit area with grace halo) and smoothed asymmetric spring open/collapse transitions.
- Fixed audio-to-lyrics sync where animated text arrived ahead of audio by removing RTT forward shift, extending natural vocal word pacing, and lowering visual lead-in.
- Hardened Linux bridge against `None` `raw_lrc` values when no lyrics are active.
- Removed stray `globalShortcut.unregisterAll()` calls during Windows drag/resize handlers so dragging overlays no longer disables the `Ctrl+Alt+Space` notch hotkey.

## [1.3.0] - 2026-12-28

### Added
- **Glyphs Kinetic Lyric Mode**: Added the 12th kinetic lyric mode **Glyphs** with semantic inline pictograms.
- **WebGL Liquid Glass**: Added a superellipse + Snell's law optical refraction shader with unified SDF concave notch shoulders across Linux and Windows Electron.
- **Lumn Edge Glow Notch Wraparound**: Added notch wraparound rendering to Lumn Edge Glow.

### Fixed
- Expanded the Rust daemon `LyricsStyle` enum and Linux bridge forwarding to all 13 valid styles, fixing dropped daemon settings updates on both platforms.
- Fixed Windows Electron Liquid Glass notch readability, ear clipping, z-order above Edge Glow/Lyrics, and top-bezel default/reset positioning.
- Fixed Linux Edge Glow top-strip shrink after notch collapse and added a visibility guard on the reassert timer.
- Hardened the Linux updater with `linux_appimage` asset safety, install error propagation, and portable stale asset cleanup.
- Hardened the Windows updater with registry `InstallLocation` checking, silent Inno Setup relaunch (`/LAUNCHAFTER=1`), and a UTF-8 BOM portable ZIP swap script with retry and error logging.
- Updated `linux/package_linux.sh` to perform non-mutating staging sanitization and scrub `license_code`.

### Changed
- Website UI polish and plain-language copy updates.
- Updated `README.md` Prebuilt Downloads links to point directly to GitHub Releases.

## [1.2.3] - 2026-12-24

### Fixed
- Routed Windows seek actions to absolute `set_position` and synchronized `lyrics_sig`.

## [1.2.2] - 2026-12-18

### Added
- Continuous `wordMotion` helpers.

### Fixed
- Playback clock sync and automatic free-port fallback in the bridge.

## [1.2.1] - 2026-12-03

### Fixed
- Styled GTK4 tooltips with a dark background on Linux instead of transparent rendering (`fix(linux)`).
- Updated Linux `.tar.xz` and Windows `.exe` release artifacts.

## [1.2.0] - 2026-12-03

### Added
- **In-App Update Checker & SHA-256 Installer**: Added automated release update checking, SHA-256 verification, and GitHub Actions release workflow (`release.yml`).
- **StandBy Mode**: Added StandBy Mode across both the Linux tarball build and the Windows Electron host.
- **Verse Interactive Website**: Added the Verse landing page and download guide (`website/`).

### Fixed
- Auto-selected XWayland on GNOME Wayland sessions and sanitized portable install configuration (`fix(linux)`).

### Security
- No publicly known vulnerabilities were fixed in `1.2.0` or `1.2.1`.
