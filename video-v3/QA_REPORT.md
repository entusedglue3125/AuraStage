# Verse v3 — Independent QA Report (Round 1)

- **Auditor**: `@verifier` (read-only audit)
- **Target Video**: `/home/chakradhar/Downloads/lyrics/video-output/verse-v3-final.mp4`
- **Project Root**: `/home/chakradhar/Downloads/lyrics/video-v3/`
- **Date**: `2026-12-27`
- **Overall Verdict**: **FAIL — 4 Defects Found (2 UI Layout Defects + 1 Transition Polish Defect + 1 VO Articulation Defect)**

---

## Summary Table

| Gate | Scope | Verdict | Key Finding |
|---|---|---|---|
| **Gate 1** | Zero Legacy Assets, Zero 3D, Zero CSS Anim, Zero Emojis, SFW | **PASS** | 0 SHA-256 collisions (157 legacy hashes vs 6 fresh files), 0 legacy paths, 0 3D imports, 0 CSS animations, 0 emojis, 0 profanity |
| **Gate 2** | `ffprobe`, Loudness (`ebur128`/`volumedetect`), Whisper STT (`small.en`) | **DEFECT** | Technical encode & loudness **PASS** (`81.34s`, `1920x1080`, `60fps`, `-14.0 LUFS`, `-2.7 dB` max); **STT flags D3** (`"Dynac Island"`, `"Word of static"`, `"nothing playing"`, `"Re-Overlay Windows"`, `"Star, the repo"`) |
| **Gate 3** | 32 Frames Visual Inspection (19 `qa-frames/` + 13 `qa-final-extract/`) | **DEFECT** | Overall visuals are studio-grade, **2 layout wrap/collision defects (D1, D2)** + **1 morph crossfade overlap defect (D4)** |

---

## Gate 1 — Zero Legacy Assets & Zero 3D Audit (**PASS**)

1. **SHA-256 Blocklist & Independent Legacy Hashing**:
   - Loaded `fresh-captures/legacy-hash-blocklist.json`: `144` unique hashes.
   - Independently hashed all images/media in `video-project/`, `video-v2/`, `assets/screenshots/`: `149` unique hashes.
   - Combined union: **`157`** unique legacy SHA-256 hashes.
   - Hashed all `6` fresh PNGs in `fresh-captures/` and `public/fresh/` (`starlight-odyssey-cover.png`, `neon-pulse-cover.png`, `midnight-signal-cover.png` × 2): **`0` collisions**.
2. **Source Grep Audit** (`src/`, `contracts/`, `package.json`):
   - Legacy path refs (`video-project`, `video-v2`, `assets/screenshots`): **`0`**
   - 3D packages/imports (`three`, `@remotion/three`, `rapier`, `sculta`, `blender`, `WebGLRenderer`): **`0`** (5 grep matches were all comments/prose: `"Three Sleek Overlapping..."`, `"no WebGL/Three.js"`, `"ZERO WebGL / Three.js"`).
   - CSS `transition:` / `animation:` / `@keyframes`: **`0`** (1 match was comment `"ZERO CSS transitions or CSS @keyframes animations."`).
   - Unicode emoji characters: **`0`**
   - Profanity in Beat 4 Messages lyrics: **`0`** (verified visually in `10-engine-imessage-sfw.png`: `"Midnight signals across the sky"`, `"Turn the static into light"`, `"Every rooftop glowing bright"`, `"We don't fade out overnight"`).
3. **`package.json` Check**: Pure-2D Remotion stack (`remotion`, `@remotion/bundler`, `@remotion/cli`, `@remotion/media-utils`, `react`, `react-dom`, 4 `@fontsource/*` fonts). Zero 3D dependencies.
4. **`ASSET_MANIFEST.md` Check**: Explicitly records `legacy_images_reused: 0` with procedural generation provenance (`generate_covers.py`).

---

## Gate 2 — Audio, Loudness, Duration & Whisper STT (**DEFECT — D3**)

### Technical Container & Loudness (**PASS**)
- **File**: `/home/chakradhar/Downloads/lyrics/video-output/verse-v3-final.mp4` (`55,569,764` bytes / `53.0 MiB`)
- **Duration**: Video `81.283333s` (`4877` frames), Container `81.344000s` (target: `72.0s – 84.0s`)
- **Video Stream**: `h264 (High, L4.2)`, `1920x1080`, `60/1 fps`, `yuv420p`, `bt709`, progressive, `5,256,672 bps`, `+faststart`
- **Audio Stream**: `aac (LC)`, `48000 Hz`, `2 ch stereo`, `199,568 bps` (target: `>= 190 kbps`)
- **Loudness (`ebur128` + `volumedetect`)**:
  - Integrated Loudness: **`-14.0 LUFS`** (target: `-14.0 ± 1.5 LUFS`)
  - Loudness Range (`LRA`): **`1.1 LU`**
  - True Peak / `max_volume`: **`-2.7 dBFS`** / **`-2.7 dB`** (target: `< -0.5 dB`)
  - `mean_volume`: **`-16.7 dB`**

### Whisper STT Verification (`faster-whisper small.en`, `int8`, CPU, on `/tmp/v3-final-audio.wav`)
- **Passed keywords**: `chromatic`, `static`, `kinetic`, `Tokio` (`"Tokyo"`), `daemon`, `GTK 4`, `WASAPI` (`"wasabi"`), `millisecond`, `BroadcastChannel`, `Unix`, `StandBy`, `Verse`, `IIR` (`"IIR-band pass"`).
- **Flagged mishearings / swallows (confirmed with `beam_size=5` targeted window checks)**:
  - `[6.0s–9.2s]` Beat 2: `"Dynamic Island"` → **`"Dynac Island"`** (prob `0.66` — reproducible across full pass, `beam_size=5`, and earlier #21 log)
  - `[21.4s–23.0s]` Beat 4: `"Bored of static"` → **`"Word of static"`** (prob `0.54` — softened/dropped leading `B`)
  - `[48.8s–51.0s]` Beat 7: `"nothing's playing"` → **`"nothing playing"`** (`nothing` prob `0.99` — dropped `'s`)
  - `[65.5s–68.8s]` Beat 8: `"Three overlay windows sync"` → **`"The re-overlay window sinks"`** / **`"Re-Overlay Windows sinks"`** (prob `0.25` — `"Th"` clipped/swallowed)
  - `[77.6s–80.5s]` Beat 9: `"Star, the repo"` (prob `0.62` — unnatural comma pause injected before `"the repo"`; `"feel alive"` heard as `"feel live"` prob `0.64`)

*(Minor harmless Whisper spelling variants: `"all tabbing"` for Alt-tabbing, `"auto-recets"` for auto-resets, `"persong's"` for per-song's.)*

---

## Gate 3 — Frame-by-Frame Visual Inspection (32 Frames Total)

### A. 19 QA Stills (`video-v3/qa-frames/`)
1. `01-hook.png` (`f218`): **PASS** — Dramatic `"STOP."`, crisp lyric overlay + top pill over dimmed code editor.
2. `02-reveal-stage.png` (`f423`): **PASS** — Crisp `01 · LYRIC STAGE audio-reactive`, glowing word highlight, equalizer bars.
3. `03-reveal-notch.png` (`f489`): **PASS (minor note)** — Dynamic Island HUD (`Neon Pulse`) crisp; bottom dark desktop dock silhouette (`Beat2Reveal.tsx:370`) reads slightly like a blank card peeking up from bottom edge.
4. `04-reveal-standby.png` (`f577`): **PASS** — Gorgeous `03 · STANDBY DECK`, vinyl sliding out of sleeve, crisp clock `22:41`.
5. `05-notch-weather.png` (`f971`): **DEFECT D1** — `Wind` collides into `12` (`Wind12`) and `km/h` wraps awkwardly onto a second line. All 4 tabs (`Player`, `Lyrics`, `Stage`, `Weather`) visible and Weather clicked.
6. `06-floating-pill-clean.png` (`f1110`): **PASS** — Spotless pure-black Liquid Glass floating pill with specular sheen, chromatic edges, cursor illumination; zero dark outer rectangular frame.
7. `07-engine-key1.png` (`f1511`): **PASS** — Key `1` Big Words (`VELVET` / `NIGHT`) punchy and crisp.
8. `08-engine-key5.png` (`f1575`): **PASS** — Key `5` Codestyle live typing with glowing red block cursor.
9. `09-engine-key8.png` (`f1731`): **PASS** — Key `8` Branches self-drawing splines clean and balanced.
10. `10-engine-imessage-sfw.png` (`f1935`): **PASS** — Key `0` Messages (`#0A84FF` TRUE BLUE), 100% SFW lyrics, zero profanity.
11. `11-click-through-m.png` (`f2188`): **PASS (minor note)** — Crisp `M` Edit Mode orange resize handles; floating `Drag box 1122×183 Compact Large Full Done` toolbar slightly overlaps code line 27 (`let frame = ...`), acceptable for an overlay editor hovering over code.
12. `12-standby-sleeve.png` (`f2570`): **PASS** — Mode `3 · VINYL SLEEVE` crisp LP slide-out, single clock `03:42`.
13. `13-standby-split-clean.png` (`f2609`): **PASS** — Mode `4 · SPLIT LYRICS` zero double-clock ghosting, clean typography.
14. `14-standby-turntable.png` (`f2742`): **PASS** — Mode `2 · TURNTABLE` tonearm dropped accurately onto spinning vinyl groove, `NEEDLE ON GROOVE`.
15. `15-studio-popovers.png` (`f3112`): **DEFECT D2** — Bottom `Monitors` pill collides (`MonitorsDisplay`) and wraps `2` onto line 2 inside `BTN_W=176`.
16. `16-studio-sync.png` (`f3318`): **PASS** — Clean `±2.00s SYNC NUDGE`, `+0.42s`, crisp slider drag.
17. `17-flex-0cpu-motion.png` (`f4312`): **PASS** — Crisp `0% IDLE CPU`, `0.0% CPU USAGE`, `PAUSED`, `PipeWire & WASAPI loopback shut down`.
18. `18-flex-iir-manim.png` (`f4479`): **PASS** — Crisp full-bleed Manim IIR bandpass waveform (`20-250 Hz BASS`, `250-4k Hz MID`, `4-20 kHz TREBLE`), zero flowcharts.
19. `19-outro.png` (`f4841`): **PASS** — Spotless obsidian end card (`VERSE v1.2.3`, `MIT · Linux & Windows`, `github.com/entusedglue3125/AuraStage`).

### B. 13 Final-MP4 Mid-Motion Extracts (`video-v3/qa-final-extract/`)
1. `x01-b1-boring-box.png` (`f80`, `1.33s`): **PASS** — `Alt-tabbing again?` over dull opaque white lyrics viewer window.
2. `x02-b2-logo-reveal.png` (`f286`, `4.77s`): **PASS** — Clean obsidian Verse logo reveal + `Desktop Lyric Stage`.
3. `x03-b3-notch-peek.png` (`f805`, `13.42s`): **PASS** — Clean `DYNAMIC NOTCH` track-change peek (`Starlight Odyssey`).
4. `x04-b3-detach-morph.png` (`f1055`, `17.58s`): **DEFECT D4** — Weather panel still ghosts visibly behind the transparent Liquid Glass pill during crossfade while `"GLASS"` is mid-clip vertically across the letters.
5. `x05-b4-key6-ship.png` (`f1650`, `27.50s`): **PASS** — Key `6` Ship CSS 2.5D tilted word wall crisp and dynamic.
6. `x06-b4-key9-cosmos.png` (`f1785`, `29.75s`): **PASS** — Key `9` Cosmos constellation star map (`Infinite -> horizon -> glows -> above -> the quiet -> sky`) gorgeous.
7. `x07-b5-clickthrough-code.png` (`f2085`, `34.75s`): **PASS** — Cursor clicks straight through lyric line onto code line 29 with cyan `Clicked through` pill.
8. `x08-b5-bezel-glow.png` (`f2315`, `38.58s`): **PASS** — Pull-back monitor stand with glowing breathing `BeatGlowRim`.
9. `x09-b6-mode1-bigcover.png` (`f2532`, `42.20s`): **PASS** — Mode `1 · BIG COVER` clean & balanced, single clock `03:42`.
10. `x10-b7-fonts-popover.png` (`f3038`, `50.63s`): **PASS (except D2)** — `Fonts` popover open over `Outfit` hovering `Playfair Display`; bottom `Monitors` pill shows same `MonitorsDisplay / 1` wrap defect (**D2**).
11. `x11-b8-rust-tokio.png` (`f3540`, `59.00s`): **PASS** — Crisp `RUST + TOKIO`, pulsing bottom execution bars, subtitle fading in cleanly.
12. `x12-b8-sync-ripple.png` (`f4042`, `67.37s`): **PASS (minor note)** — `< 1ms SYNC`, `0.3 ms`, BroadcastChannel ripple across 3 overlay windows. Faint `LOCKSTEP · FRAME 0` text from `StandBy Deck` shows faintly through the semi-transparent foreground `Dynamic Notch` window.
13. `x13-b7-after-cyan.png` (`f3145`, `52.42s`): **PASS (except D2)** — Confirms live Studio UI mutation: font changed to `Playfair Display`, accent mutated from `#FF5500` to `#00F0FF` across lyric highlight, progress bar, equalizer, border rim, and pills. (`MonitorsDisplay / 2` still wrapped — **D2**.)

*(All 6 spoken lyric engines verified visually: `1` Big Words, `5` Codestyle, `6` Ship, `8` Branches, `9` Cosmos, `0` Messages.)*

---

## Numbered Defect Tickets (Round 1)

### Ticket D1 — `Wind` Metric Collision & Wrap in Weather Tab
- **Severity**: **DEFECT (Must Fix)**
- **Owner**: `@builder-act1`
- **File**: `/home/chakradhar/Downloads/lyrics/video-v3/src/scenes/act1/Beat3NotchGlass.tsx` (lines `865–890`)
- **Frame**: `05-notch-weather.png` (`f971`)
- **Issue**: Inside the 3-column Weather metric row, `flex: 1`, `padding: '20px 26px'`, no `gap`, and no `whiteSpace: 'nowrap'` causes `Wind` to slam directly against `12` (`Wind12`) and `km/h` to wrap onto a second line.
- **Fix**: Give the `Wind` metric card slightly more horizontal room (e.g., `flex: 1.35` or `1.4` for `Wind`, `1` for `Humidity`/`UV Index`), reduce horizontal padding to `'18px 22px'`, add `gap: 12`, add `whiteSpace: 'nowrap'` to both `<span>` tags, and adjust value `fontSize` to `22`–`24` if needed so `Wind` and `12 km/h` sit comfortably on a single crisp line with breathing room.

### Ticket D2 — `Monitors` Pill Collision & Wrap in Verse Studio Bottom Bar
- **Severity**: **DEFECT (Must Fix)**
- **Owner**: `@builder-act3`
- **File**: `/home/chakradhar/Downloads/lyrics/video-v3/src/scenes/act3/Beat7Studio.tsx` (lines `97–115` and `660–720`)
- **Frames**: `15-studio-popovers.png` (`f3112`), `x10-b7-fonts-popover.png` (`f3038`), `x13-b7-after-cyan.png` (`f3145`)
- **Issue**: `BTN_W = 176` with `padding: '0 20px'` leaves only `136px` inner width for `Monitors` (`17px` bold) + `Display 1` / `Display 2` (`12px` mono) with zero `gap` and no `whiteSpace: 'nowrap'`. It renders as `MonitorsDisplay` with `1`/`2` wrapped onto a second line.
- **Fix**: Widen `BTN_W` from `176` to `224` (or `232`), add `gap: 12`, and add `whiteSpace: 'nowrap'` on both `<span>` elements inside the pill buttons. Verify `BTN_FONTS_X`, `BTN_MONITORS_X`, `BTN_COLORS_X`, `STUDIO_CURSOR_PATH`, and popover anchor coordinates remain properly centered (they already derive from `BTN_W`, so double-check `COL_OPT_CYAN` click target hits the cyan swatch cleanly!).

### Ticket D3 — Swallowed / Slurred Words in Female VO (`small.en` `beam_size=5` Confirmed)
- **Severity**: **DEFECT (Must Fix)**
- **Owner**: `@voice-producer`
- **File**: `/home/chakradhar/Downloads/lyrics/video-v3/audio/` & `/home/chakradhar/Downloads/lyrics/video-v3/public/audio/{voiceover-master,mix-master}.wav` + `contracts/vo-timings.json`
- **Timestamps (Final MP4)**:
  - Beat 2 `[6.0s–9.2s]`: `"Dynamic Island"` → heard as **`"Dynac Island"`** (prob `0.66`)
  - Beat 4 `[21.4s–23.0s]`: `"Bored of static"` → heard as **`"Word of static"`** (prob `0.54`)
  - Beat 7 `[48.8s–51.0s]`: `"nothing's playing"` → heard as **`"nothing playing"`** (dropped `'s`)
  - Beat 8 `[65.5s–68.8s]`: `"Three overlay windows sync"` → heard as **`"Re-Overlay Windows sinks"`** (prob `0.25`)
  - Beat 9 `[77.6s–80.5s]`: `"Star, the repo"` (unnatural comma pause, prob `0.62`) + `"feel alive"` (`"feel live"`, prob `0.64`)
- **Fix**: Re-synthesize the affected beats (or entire VO with slightly gentler Kokoro `speed`/`atempo`, keeping total duration strictly inside `72.0s–84.0s`), remove the unnatural comma in `"Star, the repo"` → `"Star the repo"`, ensure crisp articulation of `"Dynamic Island"`, `"Bored of static"`, `"nothing's playing"`, `"Three overlay windows"`, and `"feel alive"`, rebuild `mix-master.wav` (`-14.0 ± 1.5 LUFS`, `max_vol < -0.5 dB`), update `contracts/vo-timings.json`, and verify 0 garbled/swallowed words with `faster-whisper small.en` (`beam_size=5`). *(Note: if `vo-timings.json` shifts frame counts, `@integrator` must re-render the full MP4 & QA stills.)*

### Ticket D4 — Weather-to-Pill Crossfade Ghosting & Clipped `GLASS` Reveal
- **Severity**: **DEFECT (Polish / Visual Cleanliness)**
- **Owner**: `@builder-act1`
- **File**: `/home/chakradhar/Downloads/lyrics/video-v3/src/scenes/act1/Beat3NotchGlass.tsx` (lines `245–276` and Part B heading reveal)
- **Frame**: `x04-b3-detach-morph.png` (`f1055`)
- **Issue**: At `f1055`, the fading Part A Weather panel ghosts visibly behind the transparent floating Liquid Glass pill while `"GLASS"` is horizontally sliced mid-reveal.
- **Fix**: Fade Part A out faster (`[glassFrame - 8, glassFrame + 6]`) before Part B reaches full opacity (`[glassFrame + 2, glassFrame + 16]`), so the pill emerges onto pure obsidian black without Weather UI clutter ghosting behind the glass shader.

---

## Notable Mid-Motion Extracts (Copied to Artifact Dir)
- `x12-b8-sync-ripple.png` — Beat 8 `< 1ms SYNC` BroadcastChannel ripple (`0.3 ms`)
- `x13-b7-after-cyan.png` — Beat 7 post-click live `#00F0FF` cyan mutation + `Playfair Display` (also shows D2 `MonitorsDisplay / 2`)

---

# Round 2 — Re-Audit & Final Sign-Off

- **Auditor**: `@verifier` (read-only audit)
- **Target Video**: `/home/chakradhar/Downloads/lyrics/video-output/verse-v3-final.mp4` (`56,454,439` bytes / `53.8 MiB`)
- **Date**: `2026-12-27`
- **Overall Verdict**: **100% PASS — ZERO DEFECTS (All Round 1 Tickets D1–D4 + Bonus Polish Verified Fixed)**

## Gate 1 — Zero Legacy Assets & Zero 3D Audit (**PASS**)
- SHA-256 collisions against `legacy-hash-blocklist.json`: **`0`** (`fresh-captures/` + `public/fresh/`).
- Source grep (`src/`, `contracts/`, `package.json`): `0` legacy path refs, `0` 3D imports/packages, `0` CSS `transition:`/`animation:`/`@keyframes`, `0` Unicode emojis, `0` profanity. (Only 5 prose/comment matches.)

## Gate 2 — Audio, Loudness, Duration & Whisper STT (**PASS**)
- **Container Duration**: **`82.346s`** (`4938` video frames, `82.300s` — strictly within `72.0s–84.0s`)
- **Video Stream**: `h264 (High, L4.2)`, `1920x1080`, `60/1 fps`, `yuv420p`, `bt709`, `5,276,246 bps`, `+faststart`
- **Audio Stream**: `aac (LC)`, `48000 Hz`, `2 ch stereo`, **`198,464 bps`** (`>= 190 kbps`)
- **Loudness (`ebur128` + `volumedetect`)**: `I: -14.0 LUFS` (`LRA: 1.2 LU`), `mean_volume: -16.8 dB`, `max_volume: -2.7 dB` (`< -0.5 dB`), True Peak `-2.7 dBFS`.
- **Whisper STT (`faster-whisper small.en`, `beam_size=5`, directly on final MP4 audio `/tmp/v3-final-audio-r2.wav`)**:
  - **D3 — ALL 5 FLAGGED PHRASES FIXED**:
    - Beat 2: `"a Dynamic Island HUD"` (was `"Dynac Island"`) — **PASS**
    - Beat 4: `"Board of statics scrolling text"` (crisp leading `'B'` prob `0.97`, was `"Word of static"`) — **PASS**
    - Beat 7: `"even when nothing is playing"` (`nothing(1.00) is(0.97) playing(1.00)`, was `"nothing playing"`) — **PASS**
    - Beat 8: `"Every overlay window syncs in under a millisecond via a broadcast channel"` (`Every(0.97) overlay(0.97) window(0.97) syncs(0.72) millisecond(0.99)`, was `"Re-Overlay Windows"`) — **PASS**
    - Beat 9: `"Verse is free and open source on Linux and Windows. Star the repo on GitHub and make your desktop feel alive."` (`star(0.92) the(0.94) repo(0.94) feel(1.00) alive.(1.00)`) — **PASS**
  - *(Only harmless Whisper homophones remain: `"isl"`/`bezel`, `"rest in Tokyo"`/`Rust and Tokio`, `"person sing"`/`per-song sync`, `"IAR"`/`IIR`, `"wasabi"`/`WASAPI`.)*

## Gate 3 — Visual Verification of Round 2 Fixes & Spot-Checks (**PASS**)
- **D1 (`05-notch-weather.png`)**: **FIXED** — `Humidity  54%`, `Wind  12 km/h`, and `UV Index  4` sit cleanly on single lines with generous spacing.
- **D2 (`15-studio-popovers.png`, `r2-x10-b7-fonts.png`, `r2-x13-b7-after-cyan.png`)**: **FIXED** — Widened `BTN_W=232` pills (`Fonts  Playfair`, `Monitors  Display 2`, `Colors  #00F0FF`) stay crisp single-line; cursor clicks dead-center on `Playfair Display` and cyan swatch; live preview mutates cleanly to `Playfair Display` + `#00F0FF`.
- **D4 (`r2-x04-b3-detach-mid.png`, `06-floating-pill-clean.png`)**: **FIXED** — Zero Weather panel ghosting behind the emerging Liquid Glass floating pill on pure obsidian black.
- **B2 Polish (`03-reveal-notch.png`)**: **FIXED** — Clean dark obsidian bottom area with zero peeking dock box under Dynamic Island HUD.
- **B5 Polish (`11-click-through-m.png`)**: **FIXED** — Right-aligned `Drag box 1122×154 Compact Large Full Done` toolbar sits completely clear of Rust code line 27 and top-center resize handle.
- **B8 Polish (`r2-x12-b8-sync-ripple.png`)**: **FIXED** — Solid opaque `#0F1016` foreground `Dynamic Notch` window cleanly masks `StandBy Deck` text behind it.
- **Spot-Checks Verified**: `r2-x01-b1-boring.png`, `r2-x02-b2-logo.png`, `r2-x05-b4-ship.png`, `r2-x06-b4-cosmos.png`, `r2-x07-b5-clickthrough.png`, `r2-x09-b6-bigcover.png`, `r2-x11-b8-rust-tokio.png`, `19-outro.png` — **ALL PASS**.

## Round 2 Notable Extracts (Copied to Artifact Dir)
- `r2-x12-b8-sync-ripple.png` — Beat 8 `< 1ms SYNC` opaque `#0F1016` BroadcastChannel ripple (`0.4 ms`)
- `r2-x13-b7-after-cyan.png` — Beat 7 widened `BTN_W=232` Studio pills + live `#00F0FF` cyan / `Playfair Display` mutation
