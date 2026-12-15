# Verse 20s HyperFrames Composition Spec

- **Canvas**: `1920x1080`, `60fps`, `20.00s` total (`#000000` background)
- **Typography**: `Inter` (700/600 display `#FFFFFF`) + `JetBrains Mono` (500 micro telemetry `#A78BFA`/`#00F0FF`) via Google Fonts `<link>` in root + scene templates
- **Color Tokens**:
  - `--bg: #000000`
  - `--ink: #FFFFFF`
  - `--cyan: #00F0FF`
  - `--violet: #8B5CF6`
  - `--violet-aa: #A78BFA`
- **Motion Constraints (HyperFrames Lint Safe)**:
  - Animate ONLY `transform` (`x`, `y`, `scale`, `scaleX`, `scaleY`, `rotation`, `rotationX`, `rotationY`), `opacity`, `clipPath`, `filter` (non-video containers or omit on `<video>`), `strokeDashoffset`, and `textShadow`/`color` (snapping back cleanly to `#FFFFFF`).
  - ZERO tweening of `left`, `top`, `right`, `bottom`, `width`, `height`, `margin`, or `padding`.
  - ZERO `display` / `visibility` / `autoAlpha` tweening on `.clip` roots.
  - All `<video>` tags muted (`muted playsinline preload="auto"`), relative paths under `assets/clips/...`.
  - Main `<audio id="bg-music">` muted? No — background music uses `src="assets/music/drop-beat.mp3"` with `data-media-start="26.084"` `data-volume="0.82"` `data-fade-in="0.08"` `data-fade-out="0.6"`; micro SFX use `<audio>` tags at `data-volume="0.22–0.32"`.
