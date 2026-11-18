# Needle — Ground-Truth Discovery Document

> **Phase 1 Output** · Source: `https://needlemac.com` live scrape + `/home/chakradhar/Desktop/Needle.dmg` binary inspection  
> **DMG**: APFS volume, 89 files, 15 dirs · **Binary**: Mach-O 64-bit arm64, 13.5 MB, Swift/AppKit/SwiftUI, v1.1.1 (build 13)  
> **Date**: 2026-11-18

---

## 1. Product Summary

**Needle for Mac** is a native macOS music-player companion that shows what is playing (Spotify, Apple Music, Safari video) in three ambient surfaces:

| Surface | Description |
|---|---|
| **Notch Island** | Compact floating HUD that wraps around the MacBook notch |
| **Lock Screen** | Replaces the standard lock screen with vinyl record + cover + lyrics |
| **Desktop** | Drag the cover out of the island onto the desktop as turntable / sleeve / aura |

Additional features: **Beat Glow** (screen-edge light that pulses to audio), **Lyrics** (5 visual styles), **Wallpapers** (90+ oil-paint wallpapers from needlemac.com CDN), **Michael the Typing Buddy** (WPM counter with keyboard sounds), **Face Unlock** (beta, camera-based), **Weather** (hourly forecast in island), **Volume/Brightness Sliders** (edge-screen capsules), **Listening Diary** (private local play history), **Headphones** (AirPods battery in island), **Calendar Events** (in island).

**Pricing**: Free 2-day trial → one-time purchase via `lava.top`, code delivered by email. No subscription, free updates forever.

---

## 2. Tech Stack (from binary + bundle inspection)

### 2.1 Language & Frameworks
| Component | Technology |
|---|---|
| Main app binary | **Swift** (pure native, 13.5 MB arm64 Mach-O) |
| UI Framework | **SwiftUI** + **AppKit** (NSPanel, NSStatusBar, NSImage, NSWindow) |
| Reactive layer | **Combine** (`@Published` observables throughout) |
| Browser integration | **Safari Web Extension** (Manifest V3, `NeedleSafari.appex`) |
| IPC (browser → app) | **Native Messaging** (`app.needle.mac` identifier) |
| Audio capture | **AVFoundation** / macOS audio capture (Beat Glow listens to system audio) |
| Location | **CoreLocation** (for weather) |
| Calendar | **EventKit** (`NSCalendarsFullAccessUsageDescription`) |
| Camera | **AVCaptureDevice** (Face Unlock beta) |
| Keyboard sounds | `.caf` audio files via `AVAudioPlayer` |

### 2.2 Media Source APIs
| Source | Mechanism |
|---|---|
| Spotify | **AppleScript** (`NSAppleScript`, pre-compiled scripts stored in `NowPlaying.compiled` dict) |
| Apple Music | **AppleScript** (same `NowPlaying` class) |
| Safari / browser video | **NeedleSafari extension** → Native Messaging → `SafariBridge` class |

**Key `NowPlaying` class fields** (from binary symbols):  
`artwork`, `position(at:)`, `compiled` (pre-compiled AppleScript dict), `run(_:_:keep:)`

### 2.3 External APIs
| Service | Endpoint | Purpose |
|---|---|---|
| **Weather** | `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=%.2f&lon=%.2f` | Hourly forecast (MET Norway – free, no key required) |
| **Lyrics** | `https://lrclib.net` | Synced lyrics (LRC format, free, no key required) |
| **Wallpapers** | `https://needlemac.com/wallpapers/` | CDN-served wallpaper images |
| **Updates** | `https://needlemac.com/download/update.json` | Auto-update manifest |
| **Purchase** | `lava.top` (payment processor) | License code purchase |

---

## 3. Full Swift Type Inventory (from `strings` + `nm` analysis)

### Core Domain Models
| Type | Role |
|---|---|
| `NowPlaying` | Singleton — polls Spotify/Music via AppleScript, holds `track`, `artwork`, `position`, `duration` |
| `NeedleSettings` | `@Observable` settings store — `weather`, `unlockSound`, island shape/look, etc. |
| `DiaryStore` | Listening diary — `registerPlay(of:artwork:at:)`, persists `DiaryAlbum` records |
| `DiaryAlbum` | Codable value — `id`, `album`, `artist`, `artworkFile` |
| `WallpaperStore` | Fetches/caches wallpapers from CDN |
| `TaskStore` | `IslandTask` queue — pending island activities |
| `TrayStore` | Menu bar / tray state |
| `IslandTimer` | `@Published duration: Double` — times island open/close |
| `NeedleRelease` / `NeedleIdentity` / `NeedlePermission` | Update manifest, license identity, permission model |

### Views & Panels
| Type | Role |
|---|---|
| `IslandPanel` | The notch HUD panel (NSPanel, non-activating, level `.floating`) |
| `NotchView` | Closed island — mini vinyl + waveform bars |
| `CardView` | Open island — music page (art, title, artist, progress, controls) |
| `WeatherPanel` | Island weather page |
| `LockView` | Full lock-screen overlay |
| `VinylView` | Spinning vinyl record (rotation driven by playback position) |
| `CoverView` | Album cover display |
| `LyricsView` | Lyrics overlay on lock screen |
| `LensView` | "Lens" lyrics style |
| `WaveView` | Animated sound-wave bars |
| `LikedView` | Heart / like button |
| `CatcherView` | Drop target for cover drag-to-desktop |
| `DesktopSceneView` / `DesktopSceneModel` / `DesktopSceneController` | Desktop widget host |
| `TurntableScene` | 3D turntable on desktop |
| `SleeveScene` | Record sleeve on desktop |
| `AuraScene` / `AuraSource` | Ambient colour glow from album palette |
| `LyricsScene` | Synced lyrics desktop display |
| `WordsScene` | "Big Words" lyrics style |
| `OverlayPanel` | HUD overlays (level, charging) |
| `LevelHUD` / `LevelHUDView` | Volume/brightness capsule sliders |
| `ChargingHUD` | Charging % indicator |
| `HeadphonesPanel` | AirPods battery panel |
| `DiaryPanel` | Listening diary panel |
| `WeekPanel` | Weekly listening bar chart |
| `KeyPanel` | Michael the typing buddy panel |
| `DockWatcher` | Dock icon / minimize handling |
| `WelcomeView` / `WelcomeController` | First-launch onboarding tour |
| `PermissionsModel` | Permission request flow |

### Engine & Services
| Type | Role |
|---|---|
| `LyricsEngine` | Fetches + parses LRC from lrclib.net, tracks word-by-word position |
| `LyricsLookup` | Static: `find(on:title:artist:duration:) async -> Result` |
| `LyricWord` | Struct: word text + timestamp |
| `BeatGlowController` | Captures system audio, extracts beat/level, drives `BeatGlowStatus` |
| `BeatListener` | Low-level audio tap |
| `WeatherModel` | Fetches api.met.no, parses hourly forecasts |
| `CalendarModel` | Reads EventKit calendar events |
| `SafariBridge` | Native messaging host — receives JSON from NeedleSafari extension |
| `KeyListener` | Global keyboard event monitor (CGEvent tap) |
| `KeyRecipe` | Sound recipe for a key press |
| `LockSounds` | Plays unlock / lock sounds |
| `SpeedPanelController` | Michael's WPM calculator |
| `FocusWatcher` | Observes macOS Focus mode changes |
| `PowerWatcher` | Observes battery/charging state |
| `LiquidKnob` | Custom SwiftUI draggable knob control |
| `LiquidLens` | Custom NSView with glass/blur rendering |
| `LineSlider` | Swipe-to-seek progress slider |
| `NeedleCoverDropped` | Drag-and-drop payload for cover → desktop |

---

## 4. All Feature Screens & State Transitions

### 4.1 Island (Notch HUD)
```
Closed state:
  [mini-vinyl spinning] [waveform wave bars]
  → Hover: preview expands slightly (flare glow)
  → Click: open to music page
  → Swipe right: open to weather page

Open — Music page:
  [album art] [title] [artist] [waveform bars]
  [current time] [—progress bar—] [total time]
  [♥ like] [⏮ prev] [▶/⏸ play/pause] [⏭ next] [🔊 output]

Open — Weather page:
  [weather icon] [temp] [condition] [city]
  [hi/lo] [hourly: 6 hours ahead]

Open — Big (expanded):
  Larger version of music page, full artwork

Status indicators (appear as conditions arise):
  [headphones icon + L%/R%/case%]
  [charging % ring]
  [Focus mode icon]
  [battery level]
  [calendar event]
  [mirror (camera)]
```

**Shape modes**: Classic (attached to notch top edge) | Floating (oval below top, like iPhone Dynamic Island)  
**Look modes**: Glass (liquid glass blur) | Black (opaque dark)

### 4.2 Lock Screen
```
Mode 1 — Record (default):
  [spinning vinyl record beneath clock]
  → Click record → Mode 2

Mode 2 — Cover (enlarged):
  [full-screen album cover]
  [card: mini vinyl | title | artist]
  [progress bar | current time | remaining]
  [prev | pause/play | next | AirPlay]
  → Click cover → Mode 3

Mode 3 — Lyrics:
  [current lyric word highlighted, rest dimmed]
  → Click → back to Mode 1

Controls: play/pause, skip — without unlocking
```

### 4.3 Desktop Widget
Three modes (user picks one):
1. **Turntable** — vinyl record spinning on a turntable, sleeve leaning against it
2. **Sleeve** — record inside its sleeve propped on desktop
3. **Aura** — album cover with soft colour-extracted ambient glow

Activation: drag cover image out of island → drops onto desktop → choose mode.

### 4.4 Lyrics (Full Feature)
5 visual styles:
| Style | Description |
|---|---|
| **Lines** | Multi-line, word-by-word fade |
| **Big Words** | Single large word at a time, centre screen |
| **Lens** | Word shown through a magnifying glass lens effect |
| **Stars** | Words scattered across stars/nebula backdrop |
| **Terminal** | Monospace terminal-style output |

Customisation: background (black, white, cover, aura), word color (from album palette or 10 preset colors), scatter, lean/tilt, bulge.

### 4.5 Beat Glow
- Captures system audio output via audio tap (`NSAudioCaptureUsageDescription`)
- Analyses beat/amplitude in real time
- Renders a colour-matched rim of light around the entire screen edge
- Uses album cover palette (`AuraPalette`) for colours
- Works on lock screen too
- `BeatGlowStyle` enum (at least: rim)

### 4.6 Wallpapers
- 90+ oil-paint paintings, CDN-served from `https://needlemac.com/wallpapers/`
- Gallery in settings — click to set as macOS wallpaper
- New wallpapers appear automatically without app update
- 5 available during free trial; all after purchase

### 4.7 Michael the Typing Buddy
- Global keyboard event monitor (`KeyListener`)
- Shows a keycap character in the island with animated eyes and mouth
- Counts words per minute in real time
- Keyboard sounds: 2 sets — **Office** (Cherry KC 1000, CC0) and **Retro** (CC BY 3.0)
- 32 "letter-down" + 11+ "letter-up" sounds per set (randomised per keypress)

### 4.8 Face Unlock (Beta)
- Uses camera (`NSCameraUsageDescription`)
- Face data stored locally in Keychain
- Look at Mac to unlock

### 4.9 Volume & Brightness Capsule Sliders
- Two vertical pill-shaped sliders at screen edge
- `LevelHUD` — drag to adjust volume or brightness
- Haptic feedback (trackpad taptic engine)

### 4.10 Listening Diary
- `DiaryStore` — private, local only
- Records: album, artist, artwork, play timestamp
- Weekly view: bar chart of listening hours per day
- `WeekPanel` shows "14h 32m this week" style summary

### 4.11 Settings
- Search bar
- Sections: Island, Lock Screen, Desktop, Lyrics, Beat Glow, Wallpapers, Michael, Face Unlock, Weather, Headphones, Calendar, General
- General: license code entry, update check, what's new, auto-update toggle
- Close + Minimize buttons on settings window
- Minimize to Dock

---

## 5. Keyboard Shortcuts & Interactions

| Action | Mechanism |
|---|---|
| Open island | Click notch area |
| Swipe to weather | Horizontal swipe on island |
| Close island | Click outside / Escape |
| Play/Pause | Island button or lock screen button |
| Skip track | Island ⏮/⏭ buttons |
| Seek | Drag progress bar |
| Like track | Heart button in island |
| Open big island | Second click on island |
| Drag cover to desktop | Click-drag album art from island |
| Volume/Brightness | Grab capsule slider at screen edge |
| Adjust lyrics style | Swipe/tap in settings |

---

## 6. External APIs — Full Specification

### 6.1 Weather: api.met.no (MET Norway)
```
GET https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:.2f}&lon={lon:.2f}
Headers: User-Agent required (per MET ToS)
Auth: None (free, public)
Response: JSON with timeseries[] → air_temperature, symbol_code (weather icon), precipitation
Polling: On location change or hourly
```

### 6.2 Lyrics: lrclib.net
```
GET https://lrclib.net/api/get?artist_name={artist}&track_name={title}&duration={seconds}
Auth: None (free, public)
Response: JSON with syncedLyrics (LRC format: [mm:ss.xx] word)
Fallback: plainLyrics if no synced version
```

### 6.3 Wallpapers: needlemac.com CDN
```
GET https://needlemac.com/wallpapers/{name}.jpg  (full size)
GET https://needlemac.com/wallpapers/t-{name}.jpg  (thumbnail)
Naming convention: kebab-case (e.g. lemons-sea, pagoda-street)
90+ images, dynamically added server-side
```

### 6.4 Auto-Update Manifest
```
GET https://needlemac.com/download/update.json
Response: { "version": "1.1.1", "build": 13, ... }
Download: https://needlemac.com/download/Needle-{version}.zip
```

---

## 7. macOS-Specific APIs → Linux Equivalents

| macOS API | Purpose | Linux Equivalent |
|---|---|---|
| `NSAppleScript` (Spotify/Music poll) | Read now-playing via AppleScript | **MPRIS D-Bus** (`org.mpris.MediaPlayer2`) |
| `NSStatusBar` / `NSStatusItem` | Menu bar / tray icon | **libappindicator** / **StatusNotifierItem** (SNI) / `tray-icon` crate |
| `NSPanel` (level `.floating`) | Always-on-top HUD | **Wayland layer-shell** (`zwlr_layer_shell_v1`) or X11 `_NET_WM_WINDOW_TYPE_DOCK` |
| `CoreLocation` | GPS/WiFi location for weather | **GeoClue2** (D-Bus, `org.freedesktop.GeoClue2`) |
| `EventKit` | Calendar events | **Evolution Data Server** (EDS) / `libecal` |
| `AVFoundation` audio tap | System audio for Beat Glow | **PipeWire** `spa_node` loopback / PulseAudio monitor source |
| `AVCaptureDevice` | Camera (Face Unlock) | **V4L2** + `opencv` or `libcamera` |
| `NSScreen.main` | Screen metrics | **wayland-client** / `xrandr` |
| `AppKit NSWindow` | Window/panel management | **GTK4** / **Tauri v2 WebviewWindow** |
| `Keychain Services` | Secure storage | **libsecret** (`secret_password_store`) |
| `NSWorkspace` (open URL) | Open links in browser | **xdg-open** |
| `NSImage` (artwork) | Image loading/display | **image** crate (Rust) / GdkPixbuf |
| `CGEvent` tap (keyboard) | Global hotkey monitor | **evdev** (`/dev/input`) or X11 `XGrabKey` / Wayland `zwp_virtual_keyboard` |
| `NSUserDefaults` | Settings persistence | **serde_json** to `~/.config/needle-linux/settings.json` |
| `.caf` audio files | Key sounds | Convert to **OGG/Opus** → play via **rodio** / PipeWire |
| Safari Web Extension + Native Messaging | Browser video detection | **Chrome/Firefox WebExtension** (`chrome.runtime.sendNativeMessage`) |
| `HIDManager` trackpad haptics | Haptic feedback | **evemu** / `uinput` rumble (limited on Linux) — graceful skip |

---

## 8. UI Visual Design Tokens

| Token | Value |
|---|---|
| Primary surface | `#050506` |
| Elevated surface | `#141414` |
| Primary text | `#FFFFFF` |
| Secondary text | `#FFFFFF` at 60% opacity |
| Accent (target) | `#FF5500` |
| Island background (glass) | Blur + `rgba(20,20,20,0.6)` |
| Island background (black) | `#000000` |
| Progress bar fill | `#FFFFFF` |
| Like heart active | `#FF375F` |
| Wave bars | `#FFFFFF` at 70-100% opacity |
| Font | **Geist** (sans) + **Instrument Sans** (labels) |
| Island corner radius | ~18px (floating); top-flush (classic) |
| Island padding | ~12px all sides |
| Control icon size | 20×20pt |

---

## 9. Bundle Assets Extracted

| Asset | Path in bundle | Linux target |
|---|---|---|
| AirPods spin image | `Resources/airpods-spin.png` | Copy to `assets/` |
| Needle app icon | `Resources/Needle.icns` | Extract as `needle.png` via `icns2png` |
| KeySounds/office | `Resources/KeySounds/office/*.caf` | Convert to OGG |
| KeySounds/retro | `Resources/KeySounds/retro/*.caf` | Convert to OGG |
| WhatsNew.json | `Resources/WhatsNew.json` | Copy as-is |
| SafariBridge JS | `PlugIns/NeedleSafari.appex/Resources/{background,content}.js` | Reuse for Chrome/Firefox extension |
| Safari manifest.json | `PlugIns/NeedleSafari.appex/Resources/manifest.json` | Adapt (icons already PNG) |

---

## 10. Listening Diary Data Model

```json
// DiaryAlbum (Codable)
{
  "id": "<unique string>",
  "album": "Golden Hour",
  "artist": "Nova Lane",
  "artworkFile": "optional-filename.jpg"
}

// DiaryStore.Saved — array of DiaryAlbum, keyed by date
// DiaryStore.Record — play event: album + timestamp
```

---

## 11. Update Mechanism

From `WhatsNew.json` (bundled) + `update.json` (remote):
```json
{
  "version": "1.1.1",
  "build": 13,
  "highlights": [
    {"symbol": "capsule.fill", "title": "A New Island", "text": "..."}
  ],
  "added": [],
  "fixed": ["A few small things under the hood"]
}
```
- App checks `update.json` on launch and periodically
- New version notification appears in the island
- One-click install: downloads `.zip`, replaces app, relaunches

---

## 12. Browser Extension Architecture

### macOS (NeedleSafari)
```
content.js  →  background.js  →  Native Messaging (app.needle.mac)
  ↑ DOM media events              ↑ relay()                ↓
  ↓ commands (play/pause/seek)                      SafariBridge class
```

### Linux Port Target (Chrome/Firefox)
- Reuse `content.js` and `background.js` verbatim (already Manifest V3, cross-browser `browser ?? chrome`)
- Replace Native Messaging host: `app.needle.linux` → Unix socket or D-Bus
- Register host manifest at `~/.config/google-chrome/NativeMessagingHosts/app.needle.linux.json`

---

## 13. Permissions Required

| Permission | macOS | Linux Equivalent |
|---|---|---|
| AppleEvents (Spotify/Music) | `NSAppleEventsUsageDescription` | MPRIS D-Bus (no extra permission needed) |
| Audio capture (Beat Glow) | `NSAudioCaptureUsageDescription` | PipeWire permission token |
| Location (Weather) | `NSLocationWhenInUseUsageDescription` | GeoClue2 agent prompt |
| Calendar | `NSCalendarsFullAccessUsageDescription` | EDS polkit rule |
| Camera (Face Unlock) | `NSCameraUsageDescription` | V4L2 group membership |

---

## 14. What's NOT in Needle (confirmed from binary + website)

- ❌ No Electron / Tauri / web runtime — pure native Swift
- ❌ No embedded ML model files (no CoreML `.mlmodelc`, no ONNX)
- ❌ No SQLite database (diary persisted as JSON files)
- ❌ No Genius / Musixmatch — only lrclib.net for lyrics
- ❌ No app store listing — distributed directly via DMG
- ❌ No telemetry / analytics (confirmed in privacy policy)
- ❌ No background daemon process — single-process `.app`

---

## 15. Version History Summary

| Version | Date | Key Feature |
|---|---|---|
| 1.0 | 2026-11-02 | Initial: island, lock screen, desktop, Beat Glow, Michael, Face Unlock (beta), diary |
| 1.0.3 | 2026-11-02 | Floating island shape (non-notch Macs) |
| 1.0.5 | 2026-11-09 | Wallpaper gallery (90+ paintings) |
| 1.0.6 | 2026-11-09 | Lyrics (5 styles), Beat Glow Rim, screen-stay-awake during lyrics |
| 1.0.7 | 2026-11-11 | In-notch auto-update, what's new |
| 1.0.8 | 2026-11-11 | 5 wallpapers in trial, update window |
| 1.0.9 | 2026-11-13 | Open from Applications/Spotlight → settings |
| 1.1 | 2026-11-14 | Liquid glass island, new settings UI with search, haptic feedback, lock screen glass |
| **1.1.1** | **2026-11-14** | **Small bug fixes (current)** |

---

## 16. Motion Graphics Engine & Shader Specifications (Extracted from Live Source)

### 16.1 Aura Liquid Mesh Shader (GLSL)
Extracted directly from `https://needlemac.com/in.js`:
```glsl
// A room of nothing but light: slow glows in an album's colours on its far wall, mirrored dimly in a dark floor
vec3 auraRoom(vec2 s, float uAsp, float uSkyT) {
  float fl = 1.0 - smoothstep(0.3, 0.33, s.y);   // 1 on the floor
  vec2 p = vec2(s.x * uAsp / 1.6, mix(s.y, 0.63 - s.y, fl));
  float t = uSkyT * 0.07;
  vec3 col = vec3(0.1, 0.06, 0.26);
  col = mix(col, vec3(0.34, 0.2, 0.86), 1.0 - smoothstep(0.0, 0.85, length((p - vec2(0.18 + 0.1 * sin(t), 0.82)) * vec2(1.0, 1.25))));
  col = mix(col, vec3(0.92, 0.24, 0.62), (1.0 - smoothstep(0.0, 0.7, length((p - vec2(0.8 + 0.08 * cos(t * 1.3), 0.62)) * vec2(1.0, 1.2)))) * 0.92);
  col = mix(col, vec3(1.0, 0.64, 0.32), (1.0 - smoothstep(0.0, 0.5, length((p - vec2(0.5 + 0.14 * sin(t * 0.7 + 1.0), 0.36)) * vec2(0.6, 1.7)))) * 0.9);
  col *= mix(1.0, 0.42, fl);
  return col * (1.0 - 0.3 * exp(-abs(s.y - 0.315) * 70.0));   // seam where wall meets floor
}
```

### 16.2 Beat Glow Rim Specification
- **Perimeter Ring:** Fixed border 1.5–2px, runs around the outer display edges.
- **Audio Reactivity:** Driven by sub-bass energy ($20\text{Hz}-120\text{Hz}$) from live system audio FFT.
- **Glow Blur:** `filter: blur(1.5cqw); opacity: calc(0.55 + var(--beat) * 0.35);`.
- **Dynamic Wave:** Color gradient sampled from album dominant & accent palette orbiting clockwise at 360° per 4 bars.

### 16.3 The 5 Kinetic Word-by-Word Lyric Styles
1. **`Big Words`:**
   - Massive kinetic typography filling the screen one word at a time.
   - **Scatter Slider (0–100%):** Controls spatial random offset $\Delta x \in [-\text{scatter} \cdot 180\text{px}, \text{scatter} \cdot 180\text{px}]$, $\Delta y \in [-\text{scatter} \cdot 90\text{px}, \text{scatter} \cdot 90\text{px}]$.
   - **Lean Slider (0–100%):** Controls rotation angle $\theta \in [-\text{lean} \cdot 15^\circ, \text{lean} \cdot 15^\circ]$.
   - **Spring Physics:** Stiffness $k=300$, damping $d=24$, mass $m=1$. Word scales from 0.82 to 1.05 and settles at 1.0 on beat.
2. **`Lines`:**
   - Smooth Apple Music-style vertical scrolling list.
   - Active line: $100\%$ opacity, crisp focus, word fill sweep.
   - Inactive lines: blurred depth-of-field (`blur(4px)` to `blur(12px)`), opacity scaling from $0.25$ to $0.45$.
3. **`Lens`:**
   - Focal optical magnifying lens centered on active word.
   - Chromatic aberration shader: separates RGB channels by $3-6\text{px}$ at lens perimeter.
   - Magnification scale $1.25\times-1.4\times$.
4. **`Stars`:**
   - 3D parallax cosmic starfield/particle system (Three.js / WebGL).
   - Lyrics spawn as glowing constellation text blocks floating in Z-depth.
   - Bass beats send ripple pulses through the starfield.
5. **`Terminal`:**
   - Monospace cybernetic prompt (`JetBrains Mono` / `Courier`).
   - Glitch typewriter effect with blinking block cursor `█`.
   - Real-time telemetry: timestamp `[00:02:14.300]`, bitrate, sample rate, track duration.

### 16.4 Key Sounds & Audio Parameters
From `https://needlemac.com/keys.js`:
- **Office Pack:** Cherry KC 1000 mechanical switch (`letter-down`: 12 variants, `letter-up`: 8 variants, gain: 0.75, space/enter pitch shift: 0.86).
- **Retro Pack:** Vintage Typewriter (`letter-down`: 5 variants, `letter-up`: 1 variant, gain: 0.6).
- **WPM Tracker:** Sliding window of 6 seconds, 5 keystrokes per word.

