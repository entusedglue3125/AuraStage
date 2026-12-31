<div align="center">

<img src="public/assets/icons/verse-logo.svg" alt="Verse logo" width="64" height="64" />

# Verse Website

**Interactive product showcase and download site for [Verse (AuraStage)](../README.md).**

[![Version](https://img.shields.io/badge/version-1.5.0-111111?style=flat-square)](../CHANGELOG.md)
[![Stack](https://img.shields.io/badge/stack-React%2019%20%C2%B7%20Vite%206%20%C2%B7%20Tailwind-3b82f6?style=flat-square)](#tech-stack)
[![Deploy](https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square)](vercel.json)

[Promo Film](#promo-film--media) · [Sections](#page-sections) · [Development](#local-development) · [Deployment](#deployment) · [Main Repo](../README.md)

</div>

---

## Promo Film & Media

<div align="center">

<a href="public/assets/verse-promo.mp4">
  <img src="../assets/promo/verse-promo-preview.gif" alt="Verse 33-second launch promo preview — click to watch the full 1080p 60fps video with sound" width="760" />
</a>

**Click the preview above to watch the full 1080p 60fps promo with sound (`0:33`).**

| Media File | Purpose | Details |
|---|---|---|
| [`public/assets/verse-promo.mp4`](public/assets/verse-promo.mp4) | `#promo` Launch Film | `1920×1080` · 60 fps · H.264 + AAC (`faststart`) · `7.4 MB` |
| [`public/assets/verse-promo-poster.jpg`](public/assets/verse-promo-poster.jpg) | Launch Film Poster | `1920×1080` frame shown prior to playback |
| [`public/assets/verse-lyrics-reel.mp4`](public/assets/verse-lyrics-reel.mp4) | `#styles` Lyric Reel | `16:9` recorded multi-song cycle · `2.6 MB` |
| [`public/assets/verse-standby-reel.mp4`](public/assets/verse-standby-reel.mp4) | `#widgets` StandBy Reel | `16:9` Split, Sleeve, Turntable & Cover · `684 KB` |
| [`public/assets/screenshots/`](public/assets/screenshots) | App Screenshots | 22 synced captures shared with root [`assets/screenshots/`](../assets/screenshots) |

</div>

### Featured Captures

<div align="center">

<img src="public/assets/screenshots/island_notch.png" alt="Verse Top-Edge Dynamic Notch HUD" width="420" />

**Top-Edge Dynamic Notch (`classic` shape)** — Docked flush to the top center edge with concave shoulders, live album art, track title, timestamp, and audio-reactive equalizer bars. Expands into the full transport & weather drawer or toggles to the draggable **Floating Pill**.

| StandBy Cover | StandBy Split Lyrics | Visual Mode |
|:---:|:---:|:---:|
| <img src="public/assets/screenshots/standby_cover.png" alt="StandBy Cover mode" width="260" /> | <img src="public/assets/screenshots/standby_split.jpg" alt="StandBy Split Lyrics mode" width="260" /> | <img src="public/assets/screenshots/lyrics_visual.jpg" alt="Visual kinetic lyric mode" width="260" /> |

| Minimal Pill | Vinyl Sleeve | Turntable |
|:---:|:---:|:---:|
| <img src="public/assets/screenshots/widget_minimal_pill.png" alt="Minimal Pill widget" width="260" /> | <img src="public/assets/screenshots/widget_sleeve.png" alt="Vinyl Sleeve widget" width="220" /> | <img src="public/assets/screenshots/widget_turntable.png" alt="Turntable widget" width="210" /> |

</div>

---

## Page Sections

| Section / Route | Component | Highlights |
|---|---|---|
| Hero (`#top`) | `src/components/HeroDynamicIsland.tsx` | Scroll-morphing Dynamic Island pill, live Web Audio synth demo, kinetic lyric stage, ASCII/Dither toggle, theme switch, and `v1.5.0` badge |
| Promo Film (`#promo`) | `src/components/sections/PromoVideoSection.tsx` | 33-second `1080p60` promo video with 6 chapter jump pills (`0:00`–`0:29`), `loadedmetadata` seek guard, mute toggle, and auto-pause off-screen |
| 11 Lyric Styles (`#styles`) | `src/components/sections/LyricStylesShowcase.tsx` | Multi-song lyric reel + still switcher for all 11 kinetic lyric modes |
| Editorial Manifesto | `src/components/sections/EditorialManifestoSection.tsx` | Opposite-direction typographic scroll drift, masked `SplitText` statement, and 3-column parallax screenshot grid |
| Liquid Glass & Turntable (`#widgets`) | `src/components/sections/WidgetsShowcase.tsx` | StandBy reel, Cover, Minimal Pill, Vinyl Corner, Vinyl Sleeve, **Turntable** capture, WebGL2 glass emblem refraction, and draggable platter |
| AI Karaoke & Browser Sync (`#sync`) | `src/components/sections/KaraokeSyncSection.tsx` | Local ONNX vocal separation (Linux PipeWire, CPU/GPU profile toggle) and MV3 YouTube / YouTube Music browser extension sync (Chromium & Firefox) |
| Preset Vault (`#vault`) | `src/components/sections/VerseVaultSection.tsx` | Interactive frosted glass folder cards for lyric styles, HUD chrome, and audio decks |
| Architecture & Downloads (`#architecture`, `#download`) | `src/components/sections/ArchitectureDownloadSection.tsx` | 10 Rust crate overview, OS-aware direct release downloads for Linux, Windows & macOS Apple Silicon (`src/config/creator.ts`), and copyable shell commands |
| Install Guide (`#/download`) | `src/components/pages/DownloadGuidePage.tsx` | Full Linux / Windows / macOS (unsigned arm64 DMG + Gatekeeper) setup walkthrough and creator details |

---

## Tech Stack

- **Framework**: React 19 + TypeScript 5.7 + Vite 6
- **Styling**: Tailwind CSS 3 + custom frosted optical glass variables (`src/index.css`), dark & light mode polarity
- **Graphics & Motion**: Three.js / WebGL2 shaders, GSAP 3.15 (`ScrollTrigger`, `SplitText`, `Flip`, `Draggable`, `ScrambleText`, `DrawSVG`), Lenis smooth scroll, Anime.js 5, Lucide icons

---

## Local Development

```bash
cd website
npm ci
npm run dev       # start Vite dev server
npm run build     # type-check (tsc) and build production bundle to dist/
npm run preview   # serve dist/ locally with HTTP Range support for video seeking
```

---

## Deployment

Configured for static hosting on Vercel via [`vercel.json`](vercel.json):

- **Install Command**: `npm ci`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Headers**: Security headers including CSP with `media-src 'self';` for same-origin promo and reel video playback.
- **Rewrites**: SPA fallback to `/index.html` while serving `/assets/*` directly.

### Keeping Assets in Sync

When refreshing desktop screenshots, update `website/public/assets/screenshots/` and copy them to root `../assets/screenshots/` so both this site and the main repository README stay aligned.

To re-encode the web promo from the Remotion master (`../verse-remotion/out/verse-promo.mp4`):

```bash
ffmpeg -y -i ../verse-remotion/out/verse-promo.mp4 \
  -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p \
  -c:a aac -b:a 160k -movflags +faststart \
  public/assets/verse-promo.mp4
```

---

## License

Distributed under the MIT License. See [`../LICENSE`](../LICENSE).
