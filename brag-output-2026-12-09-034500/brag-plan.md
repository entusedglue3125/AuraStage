# Verse 20s Launch Promo — Brag Production Plan

## 1. Product & Visual Inventory
- **Application**: Verse (`Meet Verse — where music speaks in words.`), Rust daemon (`aurastaged`), GTK4 + WebKitGTK native Linux UI, React/WebGL Liquid Glass engines, 11 lyric visualizer modes, 2048-pt FFT spectrum.
- **Verified Assets Copied to `composition/assets/`**:
  - Screencasts: `clips/clip-visual-color.mp4`, `clips/clip-codestyle.mp4`, `clips/clip-branches.mp4`, `clips/clip-messages.mp4`, `clips/clip-cosmos.mp4`, `clips/clip-web.mp4`, `clips/clip-visual-gold.mp4`.
  - Screenshots & Icons: `icons/verse-logo.svg`, `icons/256.png`, `screenshots/island_expanded.png`, `screenshots/island_compact.png`, `screenshots/studio_preview.png`.
  - Audio: `music/drop-beat.mp3` (120 BPM electronic drop track; `mediaStart: 26.084s`, `duration: 20.0s`), `audio-reactive.js`, CC0 SFX (`click_001.ogg`, `click_003.ogg`, `switch_002.ogg`, `switch_006.ogg`, `drop_002.ogg`, `bong_001.ogg`).

## 2. 9-Question Brief Summary
1. **Product**: Native real-time music & kinetic lyrics desktop studio built in Rust (`aurastaged`).
2. **Audience**: Music lovers, desktop customizers, Linux/Windows creative listeners.
3. **One big promise**: Music rendered live as typography, waveforms, and glass UI at 60fps.
4. **Key beats**: `"Meet Verse."` -> Mosaic (`0:01.5`) -> `"Feel live."` + Hero UI + Engine Dock (`0:03.3`) -> `"Sync every word."` + 2048-pt FFT & Node Graph (`0:07.1`) -> `"Ship native."` + 8-Handle Boxes & Interactive Preview (`0:11.8`) -> `"Verse / WHERE MUSIC SPEAKS IN WORDS."` Outro (`0:17.4–0:20.0`).
5. **Palette**: Pure `#000000` canvas, `#FFFFFF` Inter geometric sans, `#00F0FF` electric cyan & `#8B5CF6` violet brief transition fills snapping cleanly back to `#FFFFFF`.
6. **Audio**: `drop-beat.mp3` sliced at `26.084s` (`20.0s`, 120 BPM) + crisp micro-SFX below `0 dBFS` with 400ms pre-beat cue headroom.
7. **Target format**: `1920x1080`, `60fps`, `20.00s` (`brag.mp4`) + `brag.jpg` poster (`19.20s` Outro lockup baked on frame `0`).
8. **Verification plan**: HyperFrames `check --json`, `snapshot --review --json`, 2–4 `reanimate` capture-and-compare rounds against `ref/frames` (`±80ms`), local `hyperframes preview`, final high render + `ffprobe`.
9. **Output Isolation**: Written exclusively inside `brag-output-2026-12-09-034500/` leaving `brag-output/` untouched.
