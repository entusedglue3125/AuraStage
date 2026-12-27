# Verse (AuraStage v1.2.3) — Verified UI Blueprint for Video v3

> Read-only audit of `/home/chakradhar/Downloads/lyrics/web/src/` and `/home/chakradhar/Downloads/lyrics/assets/icons/verse-logo.svg`.
> All names, dimensions, labels, colors, and shortcut mappings reflect real shipped source code.

---

## 1. Brand Mark (`assets/icons/verse-logo.svg`)
- **Canvas**: `viewBox="0 0 512 512"`, rounded squircle `rx="118"` inset 20px (`472×472`).
- **Squircle fill**: linear vertical gradient `#121215` → `#070709`; rim stroke `2px` white gradient (`0.28 → 0.10 → 0.22`).
- **Outer circle**: `cx=256 cy=256 r=176`, stroke `#F6F7F9`, `stroke-width="2.6"`.
- **Crescent moon**: asymmetric sweeping outer arc `R=176` (`M 272 80.7 A 176 176 0 1 0 344 408.4` with inward cubic bezier bay cradling inner mark), fill `#F6F7F9`.
- **Geometric "V" mark**: polygon `214,142 234,142 265,222 296,142 316,142 273,246 257,246`, fill `#F6F7F9`.
- **6-bar acoustic soundwave** beneath V (`y=269..331`, width `8.5`, `rx=4.25`, fill `#F6F7F9`):
  - `x=223, y=294, h=16`
  - `x=237.5, y=283, h=36`
  - `x=252, y=287, h=28`
  - `x=266.5, y=269, h=62`
  - `x=281, y=282, h=38`
  - `x=295.5, y=293, h=17`

---

## 2. Dynamic Island / Notch (`FloatingIsland.tsx`, `islandModel.ts`)
- **Spring physics**: `cubic-bezier(0.22, 1.12, 0.36, 1)`, `380ms` (`stiffness 155, damping 18`). Hover delay `95ms`, leave close `280ms`, track-change peek `3200ms`.
- **Presentation sizes**:
  - Compact notch: `312×38px` (`248×38px` idle), bottom radius `16px`, concave ears `shoulderPx=10` (flat top bezel).
  - Compact floating pill: `312×42px`, radius `999px`.
  - Track-change Peek alert: `342×64px`, radius `20px`, `shoulderPx=12` — badge `"Now Playing"`, title/artist, 36px album art, 2px bottom progress bar.
  - Expanded notch: `444×324px` (`336px` Linux top notch), bottom radius `28px`, `shoulderPx=16` (expanded pill: `460×324px`, radius `26px`).
- **Compact state chrome**: 24px circular rotating album art (`pos * 48 deg/s`), song title (`max-w 146px`), tabular `HH:MM` clock, 4-bar accent equalizer.
- **4 Tabs** (`resolveIslandTabs(weatherEnabled)`):
  1. `player` (**Music**): 64px rounded-2xl cover, title/artist/album, seekbar + tabular timestamps, `-15s`, prev, accent play/pause circle (40px), next, `+15s`, volume slider.
  2. `lyrics` (**Lyrics**): auto-scrolling synced lyric list (active line highlighted with `palette.accent` + `bg-white/10`), quick-switch strip of 4 pinned styles, overlay eye toggle, `M` edit toggle.
  3. `stage` (**Stage**): 2×2 toggle grid — `Desktop Lyrics`, `Lumn Edge Glow`, `Stage Wallpaper`, `Standby Stage (Shortcut: B)`; utility bar: `Open Studio`, reset pos, pin behind windows, `Quit`.
  4. `weather` (**Weather** — `api.met.no` Locationforecast 2.0 compact, zero API key):
     - Backend model (`crates/aura-weather/src/met.rs` & `model.rs`): `current_temp_c`, `current_symbol` (`WeatherSymbol::from_code` → formatted title case), `city`, `high_c`, `low_c`, `hours[]` (5 slots: `NOW`, `+3h`, `+6h`, `+9h`, `+12h`).
     - UI colors: Amber condition badge (`text-amber-300 bg-amber-400/15 border-amber-400/30`), `CloudSun` `text-amber-400`, `Sun` `text-amber-300`, rain `Cloud` `text-sky-300`, `Droplets` `text-sky-400`, `Wind` `text-teal-300`, `UV Index` `text-amber-400`.
     - Note: Humidity / Wind / UV Index cards render `—` in the current UI when MET compact does not supply them; builders can depict realistic clean slots with temperature + condition + city + H/L + 5-slot hourly forecast prominently featured.

---

## 3. Liquid Glass Shader Cues (`LiquidGlassSurface.tsx`, `WebGLLiquidGlass.ts`)
- **Physical optical parameters** (passed from `FloatingIsland.tsx`):
  - `glassStyle="liquid"` (superellipse + Snell's law SDF)
  - `ior={1.72}` (high refraction index at curved bezel rim)
  - `profileN={3.4}` compact / `4.0` expanded (crisp meniscus rim, flat clear center)
  - `displacementPx={20}` compact / `28` expanded, `maxZ={18}` compact / `24` expanded
  - `rimWidth={2.8}` compact / `3.4` expanded, `shininess={28}`, `lightAngleDeg={315}`
  - `saturation={178}`, `contrast={1.08}`, `sheenIntensity={0.14}`, `aoIntensity={0.08}`
  - `scrimTopAlpha={0.08..0.11}`, `scrimBottomAlpha={0.16..0.36}`
- **Visual cues for 2D recreation**:
  - 9-tap separable Gaussian blur interior with clear center legibility
  - Rim-only RGB chromatic dispersion (red/cyan micro-fringe along curved outer edge)
  - Cursor-tracked Blinn-Phong specular highlight (`L1` shifts with pointer `x,y`) + soft radial pointer sheen inside glass
  - Top-biased crisp `1.1px` inner rim stroke (`0.35 → 1.0` top bias) + faint accent drop-glow (`palette.accent` at ~15–20% alpha)
  - Seamless concave top shoulders fused into the notch silhouette (NO rectangular outer box around the floating pill!).

---

## 4. 6 Featured Spoken Lyric Engines (`LyricsStage/` & `App.tsx`)
All lyrics shown in video MUST be 100% SFW clean lyrics (e.g., `DEMO_LYRICS` from `demoData.ts`).

| Key | Style ID | Display Label | Source File | Visual Signature |
|---|---|---|---|---|
| `1` | `big_words` | Big Words | `BigWordsMode.tsx` | Massive centered active word (`clamp 4.5..13rem`, weight 900), subtle scatter/lean, beat-scaled pop (`1.0 → 1.048` + bass `0.018`), soft next-word preview below, full-line uppercase subtitle strip at bottom with current word lit in accent. |
| `5` | `terminal` | Codestyle | `TerminalMode.tsx` | Monospace dark code typing (`JetBrains Mono`). Subtle comment header `// Artist — Title`, dim previous line with line number, active line starting with `>` in secondary color, progressive character-by-character typing of active word in accent, signature `#FF3B30` red block cursor (`0.36em × 0.92em`) with red glow. |
| `6` | `ship` | Ship | `ShipMode.tsx` | 3D perspective drifting word wall (`perspective: 900px`, gentle sinusoidal `rotateY ±14° / rotateX ±7.5°`). Shows 5 stacked staggered words (`indentPx = ((idx%3)-1)*26`). Active word sits in front of a crisp white/light spring-morphed highlight cutout box (`#F4F7FB`, `rx=6px`) with contrasting dark ink (`#08101A`) and deep shadow + accent halo. |
| `8` | `branches` | Branches | `BranchesMode.tsx` | Botanical organic self-drawing SVG cubic-bezier spline vine (`viewBox 1000×520`, path `M 145 380 ...` sweeping upward left-to-right). Alternating twigs grow above/below spine, glowing node halo at tip, camera smoothly glides to center active word node. |
| `9` | `constellation` | Cosmos | `ConstellationMode.tsx` | Celestial star map (`viewBox 1000×560`). Dashed faint guide lines (`rgba(255,255,255,0.22)`, `4 6`) connect asymmetric star positions; active constellation edges trace continuously in accent/secondary glow; 4-point sparkle stars (`#FFFFFF` active, accent past) with glowing radial aura and floating word labels. |
| `0` | `bubble` | Messages | `BubbleMode.tsx` | Authentic iOS/macOS thread (`max-w 600px`). **Strictly ignores album palette** → `MESSAGES_NATIVE_PALETTE`: outgoing true blue `#0A84FF` (right-aligned, glow `rgba(10,132,255,0.42)`), incoming dark gray `#26262B` (left-aligned, `1px rgba(255,255,255,0.1)` border). Cycle: 3 outgoing / 2 incoming, crisp curved SVG speech tail on group's last bubble, `rounded-[20px]`, word opacity `0.56/0.64 → 1.0`. |

*(Total engines shipped in `LyricsStage.tsx`: 12 components / 11 exposed style keys — `1` Big Words, `2` Lines, `3` Fisheye, `4` Stars, `5` Codestyle, `6` Ship, `7` Visual, `8` Branches, `9` Cosmos, `0` Messages, plus Glyphs/Web.)*

---

## 5. Click-Through, M Edit Mode & Beat Glow Rim (`LyricsDragShell.tsx`, `BeatGlowRim.tsx`)
- **Normal state**: `pointer-events: none` (100% click-through over IDE/desktop windows).
- **Edit Mode (`M`)**: translucent dark backing `rgba(11,12,16,0.34)`, `backdrop-filter: blur(6px)`, crisp `1.5px` inset accent border (`${accent}99`), `rounded-2xl`.
  - **8 resize handles**: `n, s, w, e, nw, ne, sw, se` (corners `w-6 h-6`).
  - **Floating top pill toolbar**: move icon + `"Drag box"` + monospace live dimensions (`WxH`), **4 preset pills**: `Compact`, `Medium`, `Large`, `Full` (`compact`, `medium`, `large`, `fullscreen`), plus accent `Done` check button.
- **Lumn Edge Glow (`BeatGlowRim.tsx`)**: 4 directional edge strips (`top, bottom, left, right`), `thickness` default `40px` (range `8..96px`), `blur` default `65%`, `brightness` default `100%`, masked `linear-gradient(to dir, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.38) mid%, transparent 100%)`. Alternates accent & secondary (`#FF5500` / `#00F0FF` or album palette) pulsing opacity `0.28..1.0` with bass energy.

---

## 6. StandBy 4 Modes (`StandbyStage.tsx`)
- **Top bar**: Optional live clock left (`dateString` muted + large bold tabular `HH:MM` — **single unified clock!**); right floating glass pill switcher with 4 modes + clock toggle + Exit (`Esc`):
  1. `cover` (**Big Cover** / `Cover`): Centered large rounded-`[24px]` square album art with 3px glass border frame, subtle bass-reactive breathing scale (`1.0 → 1.025`), title + artist below. No lyrics.
  2. `turntable` (**Turntable**): Rounded-`[30px]` dark brushed plinth (`#1b1c24 → #0d0e13`), recessed circular platter well, grooved rotating vinyl LP (`discAngle = pos * 96 deg % 360`), 39% circular album-art center label, metallic spindle, fixed conic specular sheen, **articulated metallic tonearm** pivoted top-right (`rotate(16deg)` when playing, `-16deg` when paused) with counterweight, arm wand, and accent headshell cartridge. Corner indicator LED + `"33⅓ RPM"`.
  3. `sleeve` (**Vinyl Sleeve** / `Sleeve`): Cardboard square album jacket (`rounded-[16px]`, left spine crease sheen, shifts `-18% X` when playing) with grooved spinning vinyl LP peeking out from right (`+48% X` playing / `+20% X` paused).
  4. `split` (**Cover & Lyrics** / `Split`): 12-column grid — left 5 cols: album cover + title/artist/album; right 7 cols: vertically masked auto-scrolling synchronized lyrics. Keep ONE unified clock in the header only.

---

## 7. Verse Studio & Demo Data (`PreviewWindow.tsx`, `demoData.ts`)
- **Window shell**: `bg-[#0B0B10]`, top glass bar (`rounded-2xl`), brand mark + `"Verse Studio"`, status pill (`Player Ready` emerald `#34d399` dot / `Check Sync` amber), mode badge (`Demo (Paused)` / `Demo Track` / `Live Sync`), `Lyrics | Standby` segmented switcher.
- **Top bar popovers**: `Size` (60–160% slider + 80/100/120/140% + Reset), `Font` (`7 Curated Typefaces`: Clean Sans, Soft Rounded, Editorial Serif, Geometric, Studio Mono, Poster Condensed, Acoustic Hand), `Screen` (Desktop Lyrics, Lumn Edge Glow, Stage Wallpaper, Keep Screen Awake toggles; Monitor selection `all | primary | custom`; Now Playing widget `None | Pill | Vinyl | Island`), `Aesthetics` (`Album Match: ON`, bg modes `aura | album | black | white`, Lyric/Highlight/Secondary color pickers, Edge Glow mode `music sync | default | idle | off`), `Updates`, `Quit`.
- **Diagnostics & Sync Nudge popover**: 4-item checklist + **Per-Song Sync Offset** slider (`-2000ms` to `+2000ms`, step `50ms`, display `+0.00s` in `#FF5500` monospace, quick buttons `-100ms`, `0ms`, `+100ms`).
- **Built-in Demo Track (`demoData.ts`)**:
  - Title: **`Starlight Odyssey`**
  - Artist: **`Aura Ensemble`**
  - Album: **`Cosmic Horizons`**
  - Duration: **`210s`** (`3:30`), `128 BPM` synthetic spectrum
  - Palette: `dominant #7B2CBF`, `accent #FF5500`, `secondary #FF007F`, `background #07060A`, `text #FFFFFF`
  - **100% SFW Demo Lyrics** (verbatim from `demoData.ts`):
    1. `"Floating through the velvet night, chasing signals in the light"` (`1000..5500ms`)
    2. `"Harmonies across the stars, distant echoes from afar"` (`5800..10000ms`)
    3. `"Infinite horizon glows, everywhere the rhythm flows"` (`10400..15000ms`)
