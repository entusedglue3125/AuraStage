# Verse (AuraStage) — 75-Second Video Explainer Script

> **Format:** 75-second (1:15) high-energy launch Reel / Short / X & YouTube demo (works in 16:9 or cropped 9:16)  
> **App Version:** `v1.2.3` (`VERSION`) · MIT License · Linux & Windows 10/11  
> **Vibe:** Witty, fast, conversational — showing off a ridiculous late-night build to a friend. Zero corporate fluff.

---

## Shot Prep

### 1. Local Run Commands
Both `target/release/aurastaged` and `web/dist/` are built in this repo. Pick whichever capture setup fits your screen recorder:

```bash
# Option A — Full Native Linux Desktop Experience (Notch + Click-Through Lyrics + Edge Glow)
# Terminal 1: Start the Rust daemon (binds $XDG_RUNTIME_DIR/aurastage.sock, 0600 perms)
./target/release/aurastaged

# Terminal 2: Launch GTK4 + WebKitGTK 6.0 host & local bridge (http://127.0.0.1:8765)
PYTHONPATH=.:ui python3 ui/aurastage.py
# (Or, if installed via ./install.sh, just run: verse)

# Option B — Clean Browser Capture for Studio / StandBy / Lyric Engine Close-Ups
cd web && npm run dev
# Studio (with looping demo track):  http://127.0.0.1:5173/?view=preview
# StandBy Mode (4 fullscreen views): http://127.0.0.1:5173/?view=standby
# Full Fallback Stage:               http://127.0.0.1:5173/
# Floating Island / Notch HUD:       http://127.0.0.1:5173/?view=island
```

*(On Windows 10/11: launch `windows/AuraStage-Setup-x64.exe` or run `pwsh ./windows/build_windows.ps1 -SkipInstaller`.)*

### 2. Best Window & Screen State
- **Wallpaper:** Clean, dark, low-clutter desktop wallpaper (dark slate or moody gradient) so the click-through lyrics, top-edge Notch, and perimeter glow pop immediately.
- **Background App for Click-Through Shot:** Open VS Code / a terminal window with real code visible behind the transparent `?view=lyrics` overlay — this visually proves lyrics float *over* work without stealing focus.
- **Display & Scale:** `1920×1080` (or `1440×900`) at 100% scaling, 60 fps screen capture, desktop notifications muted, system tray visible if you want to show **Pin to Tray**.
- **Island Shape:** Start in **`classic` (Top-Edge Dynamic Notch)** + **`glass` (WebGL Liquid Glass)** look, with `weatherEnabled: true` so all 4 island tabs (`player`, `lyrics`, `stage`, `weather`) appear when expanded.
- **Audio Capture:** Ensure PipeWire (`pw-record`) or WASAPI loopback is active if recording live beat glow with a track playing.

### 3. Dummy / Safe Data for Clean Recording
- **Copyright-Free Demo Track (Zero Setup):** Open Verse Studio (`?view=preview`) while music is paused — it automatically boots the built-in looping **`Starlight Odyssey` — `Aura Ensemble`** demo track (`web/src/services/demoData.ts`) with synchronized word-level lyrics and a synthetic 128 BPM beat spectrum.
- **Live Playback Shot (Hook + Notch + Browser Bridge):** Queue one copyright-safe track with vibrant album cover art and synced LRC/word-sync lyrics from `lrclib.net` (Spotify, VLC, or a YouTube Music tab via `browser-extension/`). Note: `album` color extraction automatically pulls high-contrast hues from the cover!
- **StandBy Clock Shot:** Record after setting your system clock to a clean time (or leave live) with `standbyShowClock: true`.

---

## Script Table (1:15 Total)

| Time & Visual / B-Roll | On-Screen Text / Kinetic Callout | Voiceover |
| :--- | :--- | :--- |
| **0:00–0:05 · The Hook**<br>Split-second shot of a boring default music player minimized in a corner — cursor hovers over a tiny grey progress bar. Hard snap-cut + zoom out to the user's dark desktop suddenly erupting with full-screen glowing edge light, synced lyrics floating over VS Code, and a sleek top-edge Notch pulsing to the beat. | `Alt-tabbing again?` → **`STOP.`** | `[deadpan]` You're still alt-tabbing to a boring white box just to read one lyric line? `[beat]` `[grinning, energy jumps]` Yeah, I snapped and built this instead. |
| **0:05–0:15 · The Reveal**<br>Clean full-desktop hero shot of **Verse** running live: Top-Edge Dynamic Notch docked flush at top center, transparent lyrics gliding across the middle of the screen, subtle album-tinted edge glow breathing along all four bezels. Quick pop to the Verse SVG logo for 1s. | **`VERSE`**<br>`Desktop Lyric Stage` | Meet **Verse**. It turns Linux and Windows into an audio-reactive lyric stage, a Dynamic Island HUD, and a fullscreen StandBy deck—all running right on top of your desktop. |
| **0:15–0:23 · Walkthrough 1: Dynamic Notch & Liquid Glass**<br>Close-up on top-center screen: track changes, Notch auto-peeks for a beat showing miniature art, title, and live EQ bars. Move cursor over it — expands smoothly with spring physics. Click through **`player` → `lyrics` → `stage` → `weather`** tabs (showing MET Norway forecast). Drag it detached into a **Floating Pill** and swirl the cursor so the specular highlight tracks the pointer. | `DYNAMIC NOTCH`<br>`+ LIQUID GLASS` | `[snappy]` First: the notch. It hugs the top bezel, peeks on track changes, and expands into playback, lyrics, and live weather with **zero** API key. `[impressed]` Wait—look at that glass shader. Real optical refraction, chromatic edges, and lighting that literally follows your cursor. |
| **0:23–0:34 · Walkthrough 2: 11 Kinetic Lyric Engines**<br>Fast rhythmic montage firing keyboard keys **`1` → `5` → `6` → `7` → `8` → `9` → `0`**, cutting on each beat across engines:<br>• **`Big Words`** (`1`)<br>• **`Codestyle`** (`5` — `const lyric = "..."` typing with `#FF3B30` red cursor)<br>• **`Ship`** (`6` — 3D `preserve-3d` word wall + morphing cutout pill)<br>• **`Visual`** (`7` — tilted card + matched Lucide icon)<br>• **`Branches`** (`8` — self-drawing SVG splines with spring camera)<br>• **`Cosmos`** (`9` — constellation map)<br>• **`Messages`** (`0` — iMessage blue `#0A84FF` bubbles!)<br>Hold 1 extra beat on **`Messages`** so the joke lands. | `11 LYRIC ENGINES`<br>`KEYS 1 – 0`<br>`const lyric = ...`<br>`Wait—iMessage?!` | `[speed up]` Bored of static scrolling text? Hit keys one through zero. You get **eleven** kinetic engines—`Big Words`, a live-typing code block with a red cursor, a 3D perspective word wall, self-drawing spline branches, a star map—`[pause for beat]` `[cracking up]` and yes, an actual iMessage thread. It even ditches the album colors to stay true blue. |
| **0:34–0:41 · Walkthrough 3: Click-Through Stage + `M` Edit Mode**<br>Click straight *through* the floating lyrics into VS Code and highlight text underneath to prove zero focus steal. Press **`M`**: resize handles & box outline appear. Drag corner handle, tap **`Compact` → `Large` → `Full`**, press **`Esc`**. Zoom to the screen bezel pulsing gently with **BeatGlowRim** / Lumn glow. | `CLICK-THROUGH`<br>`PRESS M: RESIZE`<br>`BEAT GLOW` | Every lyric floats right over your code editor and stays totally click-through. Need it bigger? Hit `M`, drag a corner, pick a preset, done. And the whole monitor bezel breathes with the kick drum. |
| **0:41–0:48 · Walkthrough 4: StandBy Mode (`B`)**<br>Press **`B`** — desktop dissolves into fullscreen StandBy Mode. Rapid-fire **`1` → `2` → `3` → `4`**:<br>• **`Cover`** (`1` — glowing framed album art + clock)<br>• **`Turntable`** (`2` — spinning 33⅓ RPM grooved vinyl + articulated tonearm swinging onto the record on play!)<br>• **`Sleeve`** (`3` — cardboard jacket with peeking sliding LP)<br>• **`Split`** (`4` — art left, clickable synced lyrics right; click a line to jump playback). | `STANDBY MODE`<br>`PRESS B`<br>`33⅓ RPM SYNC` | `[warm, hyped]` Step away from the keyboard, tap `B`, and boom—StandBy mode. Big Cover, Vinyl Sleeve, Split Lyrics… `[wait-that's-sick tone]` and a full turntable where the tonearm drops when you press play and the vinyl spins *synced* to your track position. |
| **0:48–0:55 · Walkthrough 5: Verse Studio & Sync Offset**<br>Open **Verse Studio** (`?view=preview`) with music paused — point out the **`Demo (Paused)`** badge playing **`Starlight Odyssey`**. Rapid-click top popovers (**`Size`**, **`Font`**, **`Screen`**, **`Aesthetics`**). Click the status dot to open the **4-item Diagnostics Checklist** and slide **`Per-Song Sync Offset`** (`+0.30s` / `-0.20s`). Mention pinning favorites to tray. | `VERSE STUDIO`<br>`DEMO LOOP`<br>`±2.00s SYNC NUDGE` | Open **Verse Studio** and it runs a built-in looping demo track even when nothing's playing—so tweaking fonts, monitors, and colors is instant. And if one song's lyrics are slightly off-beat? Nudge the per-song sync slider up to two seconds. It auto-resets on the next track. |
| **0:55–1:08 · The "Under the Hood" Flex**<br>Fast overlay card / split-screen: terminal showing `aurastaged` running smoothly on the left, DevTools / `htop` showing near-zero CPU when paused on the right. Quick flashes of real code files:<br>• `Cargo.toml` (10 Rust crates)<br>• `crates/aura-beat/src/analyse.rs` (IIR bandpass filters)<br>• `web/src/components/Chrome/WebGLLiquidGlass.ts` (SDF refraction shader)<br>• `web/src/services/motionSync.ts` (`BroadcastChannel`) | `RUST + TOKIO`<br>`< 1ms SYNC`<br>`0% IDLE CPU` | `[locked-in, brisk]` Here's the nerd flex. A native **Rust and Tokio daemon** handles media, lyrics, and audio—talking over a locked-down Unix socket to a thin React 19 UI inside GTK4 on Linux or Electron on Windows. Every overlay window syncs in **under a millisecond** via `BroadcastChannel`. And when you hit pause? PipeWire and WASAPI loopback shut right down. **Zero** idle CPU. Zero mic access. Just raw IIR bandpass filters driving the bass glow. |
| **1:08–1:15 · Punchy Outro & CTA**<br>Return to full glory hero shot: Notch + `Branches` lyrics + StandBy vinyl vignette + subtle beat drop. End card fades in cleanly with **Verse** logo, MIT badge, `Linux .tar.xz | Windows .exe`, and GitHub repo URL (`github.com/entusedglue3125/AuraStage`). | **`VERSE v1.2.3`**<br>`MIT · Linux & Windows`<br>**`STAR & TRY IT`** | `[smile, crisp]` Oh, and there's even a browser extension, typing sound packs, and SHA-256 verified updates baked in. Free, MIT-licensed, Linux and Windows. Star the repo, grab the build, and make your music look illegal. |

---

## Pacing & Edit Note

- **Music & Beat Drops:** Use an instrumental **120–128 BPM** synthwave / electronic-pop bed (matches the Studio's built-in 128 BPM `generateSyntheticSpectrum()` pulse!). Drop the bass right on **`0:05` ("STOP." → Reveal)**, hit a mini riser into **`0:23` (11 lyric engines montage)**, cut the music to a filtered low-pass pad during **`0:55` ("Here's the nerd flex")**, and bring the full drum drop back at **`1:08` (Outro)**.
- **Speed Ramps & Match Cuts:**
  - `0:00–0:04`: Keep sluggish/flat (100% speed, muted saturation) to sell the "boring box" pain, then snap to full vibrance at `0:04.5`.
  - `0:23–0:34`: Cut **strictly on quarter/half-notes** across `1` → `5` → `6` → `7` → `8` → `9` → `0`. Give **`Codestyle`** (`5`) and **`Messages`** (`0`) a tiny 1.3× slow-mo pop so viewers actually read the joke.
  - `0:35–0:40`: Brief 1.5× speed ramp while dragging resize handles with `M` (`Compact` → `Large` → `Full`) so it feels effortless.
- **Sound Design (SFX):** Layer subtle mechanical click SFX (you can literally sample the repo's own `assets/sounds/office/` or `assets/sounds/retro/` `.ogg` files!) on every hotkey press (`1`–`0`, `M`, `B`), a soft glass shimmer on the Liquid Glass hover shot, and a tiny vinyl needle drop click at `0:44` when the Turntable tonearm swings in.
- **60-Second Strict Short/Reel Trim:** If posting somewhere capped at 60 seconds, cut **Walkthrough 5 (Verse Studio, `0:48–0:55`)** down to a 2-second flash tucked inside the `0:34` section and shave 3 seconds off each lyric engine montage cut—every other beat stays intact.
- **Codebase Accuracy Note:** The Beat Glow engine in `crates/aura-beat/src/analyse.rs` uses single-pole **IIR bandpass filters** (bass 20–250 Hz, mid 250–4000 Hz, treble 4000–20000 Hz) with an adaptive bass peak envelope rather than a heavy FFT buffer—this script intentionally spotlights the real implementation.
