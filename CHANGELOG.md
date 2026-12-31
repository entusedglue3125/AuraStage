# Changelog

All notable changes to **AuraStage** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.1] - 2026-12-31

### Fixed
- **macOS Overlay Z-Order & System Dialogs**: Lowered `lyricsWins` from `'screen-saver'` to `'floating'` on macOS so Screen Recording TCC alerts and system sheets are never obscured, and automatically suppressed desktop lyrics while Verse Studio is visible and focused.
- **macOS StandBy Fullscreen Exit**: Deferred `hide()` to Electron's `leave-full-screen` event on macOS so exiting StandBy Mode no longer leaves a stuck fullscreen window over the desktop.
- **Idle CPU & Memory Usage**: Removed global Chromium `disable-renderer-backgrounding` / `disable-background-timer-throttling` switches, deferred hidden `previewWin` loading under `--background`, paused Studio's demo `requestAnimationFrame`/shader loops when hidden, blurred, paused, or idle (25 s), paced active demo frames to ~30 fps, and throttled hidden status polls.
- **macOS Bundle-ID Ad-Hoc Signing for TCC**: Added ad-hoc `codesign` binding `com.verse.aurastage`, `Info.plist`, and `build/entitlements.mac.plist` in `after-pack.js` for unsigned `.dmg` builds to avoid `tccd -67062` attribution failures.
- **Native Menu Bar, Contrast & Security Polish**: Set `productName: "Verse"` and explicit `About Verse` / `Hide Verse` / `Quit Verse` macOS menu labels, added automatic dark-ink contrast (`#111111` / `#4B5563`) on the `Pure White` background across lyric modes, mapped `syncOffsetMs` → `sync_offset_ms` for `aurastaged`, validated weather lat/lon bounds locally before network requests, and tightened `motion_settings.json` permissions to `0600`.
- **Rust macOS Reliability**: Fixed Rust 1.101 `clippy::chunks_exact_to_as_chunks` errors in `crates/aura-beat/src/macos_capture.rs` and wired deduplicated `DiaryService::record_play()` tracking in `aurastaged`.

### Changed
- **Website Recent Updates Log**: Added a dedicated **Recent Updates** tab inside the Install & Platform Guide (`/download`) showing versioned release notes matching the site's design system.
- **In-App macOS Update Metadata**: `latest.json` now ships `macos_dmg` for `Verse-1.5.1-mac-arm64.dmg` so Verse's in-app updater detects new macOS `.dmg` releases directly.

## [1.5.0] - 2026-12-31

### Added
- **macOS Apple Silicon Port & Unsigned DMG (Beta)**: Added native macOS daemon backends (`ScreenCaptureKit` system audio capture on macOS 13+, `osascript` playback control for Apple Music & Spotify, `/usr/bin/afplay` sound playback, IP geolocation fallback), Electron DMG packaging (`Verse-1.5.0-mac-arm64.dmg` with `build/entitlements.mac.plist`), and unified GitHub Actions release publishing (`SHA256SUMS.txt` and `latest.json` now include `macos_dmg`).
- **Studio AI Karaoke Mode (Linux PipeWire)**: Added on-demand local ONNX Runtime streaming vocal removal (`UVR_MDXNET_1_9703.onnx` CPU default, optional CUDA GPU `UVR-MDX-NET-Inst_HQ_3.onnx` profile), vocal level slider (`0–100%`), `active_player` / `all_media` scope toggle, `K` shortcut, live routing telemetry, automatic lyrics latency compensation, and graceful unsupported notices on Windows/macOS.
- **YouTube & YouTube Music Browser Extension Sync**: Added companion MV3 extension (Chromium & auto-transformed Firefox ZIP export) with 48-hex pairing token, loopback-only bridge validation, 3-layer caption capture (`/api/timedtext`, player track API, live DOM fallback), **Smart Auto / Captions First / Lyrics First** sync modes, caption language selector, generic media playback sync, and `BrowserSyncPanel` UI.
- **Render Performance Pass**: Added `React.memo` comparators across all 12 lyric modes and `AlbumCoverBg`, GPU-only `scaleX`/transform sweeps, rAF frame pacing, collapsed-island throttling, and `BroadcastChannel('aurastage_beat_v1')` beat sharing.

### Fixed
- Hardened `browser-extension/` with loopback-only Bridge URL validation (`isLoopbackBridgeUrl()`), `event.origin` checks on `window` message listeners, and inline error feedback in the extension popup.
- Fixed `openBrowserExtensionFolder()` in `web/src/services/ipc.ts` to read `data?.opened ?? data?.ok`, matching both Python and Electron bridge responses.
- Guarded global keyboard shortcuts in `web/src/App.tsx` when interacting with `<select>` dropdowns (e.g., Caption Language).
- Unified `release.yml` and `release-mac.yml` via `workflow_call` on Node.js 22 to eliminate parallel `action-gh-release` races and include macOS DMG checksums/metadata atomically in every release.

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
