# Brag Plan: Verse

## What is this app?
Verse (formerly AuraStage) is a native Dynamic Island HUD, 11-mode kinetic lyrics stage, and PipeWire/WASAPI 2048-point FFT ambient lighting companion for Linux and Windows desktops.

## Creative reference & motion grammar
Modeled on Apple's Creator Studio launch film (`ISYIEmQxs2M`) with **monochrome black-and-white framing surrounding full-color main feature visuals** (zero edge glow): pure `#000000` obsidian stage, `60fps` fluid `expo.out` / `sine.inOut` kinetics aligned to a peak 120 BPM drop, `64px` technical hairline grid (`#bw-tech-grid`) + beat-triggered axis scan beams, live beat-reactive ASCII art HUD & scene telemetry, 16 nearest-neighbor B&W pixel-art sprites, inverted B&W keyword pills, `grid-pixelate-wipe` scene transitions, 6-screen full-color live-video mosaic burst, monochrome dock assembly, inline Dynamic Island pill expansion, bounding-box transform reveal into full-color Visual/Gold footage, and monochrome centered end card.

## Real screencast clips integrated (from `/home/chakradhar/Videos/Screencasts/test.webm`, in full color)
All desktop pauses and settings-popup overlaps were stripped out, yielding 7 popup-free 1080p 30fps live Verse clips inside `brag-output/composition/assets/clips/` displayed in vivid full color (`contrast(1.06) saturate(1.18)`):
- `clip-visual-color.mp4` (`34.8s + 5.6s`) — Visual/Highlight purple-blue kinetic tags
- `clip-branches.mp4` (`20.1s + 3.3s`) — Branches glowing curve trajectory + Dynamic Island pill
- `clip-messages.mp4` (`78.5s + 7.0s`) — Messages live chat bubbles
- `clip-codestyle.mp4` (`159.5s + 7.0s`) — Codestyle character-by-character typing with red cursor
- `clip-cosmos.mp4` (`203.4s + 8.6s`) — Cosmos star constellation path
- `clip-web.mp4` (`275.0s + 11.0s`) — Web octagonal radar + Dynamic Island pill
- `clip-visual-gold.mp4` (`243.5s + 16.5s`) — Visual/Highlight warm amber-pink kinetic lyrics

## Storyboard (24.0s · 1920x1080 @ 60fps · User Drop Beat Track `26.084s → 50.084s`, 120 BPM · Reanimated `ISYIEmQxs2M` Effects)
1. **Scene 1 (`0.00s – 3.50s`)**: Centered `[Logo] Verse` enters with a **per-letter glyph-morph settle** + B&W ASCII wave & pixel note, then snaps at `0.98s` into a **center Z-depth radial burst** expanding into the 3×2 full-color mosaic (`Visual`, `Codestyle`, `Branches`, `Messages`, `Cosmos`, `Web`) with `96px` B&W cell grids.
2. **Scene 2 (`3.50s – 7.00s`)**: **Word push-apart kerning slide** (`"One stage."` → `"Every lyric [alive.]"`) over ASCII block waves → **center-core dock unfold** (`Big`, `Code`, `Flow`, `[Verse]`, `Msg`, `Star`, `Web`) → **sequential wave bounce** → **accordion squeeze collapse** into a **radial ring dial wipe** (`6.74s–7.00s`).
3. **Scene 3 (`7.00s – 12.00s`)**: Dial settle → `"Feel the [beat.]"` DAW track stems + stepping ASCII DSP meter → `"Sync every [Island Pill] word."` (**mid-sentence pill expansion pushing flanking words out + zoom-through transition**) → `"Take / it / anywhere."` **multi-box 8-handle word assembly** over a 3D-tilted full-color `clip-visual-gold.mp4` stage.
4. **Scene 4 (`12.00s – 19.00s`)**: `> Type it.|` (**sequential typewriter chars + caret** over color `clip-codestyle.mp4`) → `Curve it.` (**SVG `<textPath>` bend & glide** along drawn curve over color `clip-branches.mp4`) → `Text [it.]` (**scattered-letter baseline snap** + `[ ● ● ● ] REPLY SYNC` typing pill over color `clip-messages.mp4`) → `Pulse [it.]` (**blur-to-sharp vertical scanner wipe** + white FFT ripples + `2048-PT FFT // [ ░ ▒ ▓ █ ▓ ▒ ░ ]` over color `clip-web.mp4`) → `Built native. [Zero Electron.]`.
5. **Scene 5 (`19.00s – 24.00s`)**: **3D cylindrical perspective drum 6-mode roll** (`Visual`, `Messages`, `Codestyle`, `Branches`, `Cosmos`, `Web`) flanked by ASCII waterfall rails (`19.00s–20.00s`) snaps on `20.00s` (`46.084s` climax bell) with a **closing glyph-morph lockup** into the monochrome **Verse** squircle, `V E R S E`, B&W pixel sparkles, and `WHERE MUSIC SPEAKS IN WORDS.`.

## Audio direction
- Music bed: `assets/music/drop-beat.mp3` (user-supplied track, peak drop window `data-media-start="26.084"`, `120.00 BPM`, 4.0s bars aligned to `0/4/8/12/16/20s` with peak `46.084s` hit landing dead on `20.00s`, `data-volume="0.38"`, `0.12s` fade-in, `1.4s` fade-out)
- Audio-reactive choreography: `1440`-sample (`60fps`) smoothed `rms`, `bass`, `treble`, and `impact` envelopes (`window.__VERSE_AUDIO`) driving `#bw-tech-grid` breathing, white axis scans (`#grid-scan-h/v`), live ASCII spectrum meters (`#ascii-hud-tl/br`), B&W pixel sprites, and `grid-pixelate-wipe` transitions (`3.50s`, `12.00s`, `19.00s`). Zero `#global-rim` edge glow.
- Motion-matched SFX (`0.38–0.60` volume): mosaic impact (`1.00s`), dock icon drops (`5.98/6.28/6.58s`), Dynamic Island click (`8.70s`), box snap (`10.98s`), 3 Codestyle keypress ticks (`12.25/12.50/12.75s`), Branches (`13.50s`), Messages double bubble drops (`15.00/15.50s`), Web pulse (`16.50s`), native stack (`17.85s`), and closing logo bell (`20.00s`).
