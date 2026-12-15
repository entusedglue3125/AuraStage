# Verse 20s Launch Promo — Review & Motion Parity Report

- **Output Video**: `brag-output-2026-12-09-034500/brag.mp4` (`1920x1080`, `60fps`, `20.00s`, AAC `48kHz`)
- **Poster Frame**: `brag-output-2026-12-09-034500/brag.jpg` (`19.20s` Outro lockup, also baked onto frame `0`)
- **HyperFrames Verification**: `check --json` passed (`0` lint errors, `0` runtime warnings, `0` layout issues, `23/23` WCAG contrast passed, `0` craft warnings, `0` audio findings)
- **Visual & Audio Checks**: Inspected `review-beats.jpg`, `review-seam-01..04.jpg`, `.spot-strip.jpg`, `brag.jpg`, `reanimate` Round 1 (`compare-1-sync`) & Round 2 (`compare-2`) comparison sheets.
- **Reanimate Motion Deltas**:
  - `0:00–17:40`: Beat peaks, glyph morph timing (`0.13s–0.83s`), 6-tile mosaic burst (`1.54s`), `"Feel live."` push-apart (`3.96s`), 7-tile Dock unfold/bounce/dial (`5.71s–7.12s`), FFT sequencer + stacked tracks (`7.83s–9.67s`), inline `clipPath` expand & zoom (`10.79s–11.82s`), and `Ship native.` 8-handle transform + 3D preview (`11.83s–16.08s`) align within `±41ms`.
  - `17.40s–20.00s` (Intentional Outro Divergence): Reference clip runs ongoing feature cards (`Perform it / Loop it / Select it`) toward `0:20+`; Verse promo intentionally lands cleanly at `17.40s` and holds `"Verse / WHERE MUSIC SPEAKS IN WORDS."` settled cleanly from `18.20s–20.00s` (`-1.917s` end activity delta reflects this intentional closing brand hold).
  - Pixel mismatch (`17.63%` in Round 2 zero-offset check) reflects intentional asset substitution (`#000000` minimal Verse UI & cyan `#00F0FF` / violet `#8B5CF6` palette replacing Apple imagery/gradients).
