# Changelog

All notable changes to **AuraStage** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
