# Jitter Motion Spec Sheet (`reanimate` + `hyperframes-registry`)

> **Captured & Reverse-Engineered from Live Jitter Templates:** `https://jitter.video/templates/all/`  
> **Reanimate Evidence Sheets:**  
> - `.reanimate/jitter-stretch/sheet.png` (*Snappy Text Stretch* — `https://jitter.video/template/stretch-snap-text/`)  
> - `.reanimate/jitter-split/sheet.png` (*The Edit: Split Reveal* — `https://jitter.video/template/the-edit-split-reveal/`)  
> - `.reanimate/jitter-img-stretch/sheet.png` (*Image Stretch Transition* — `https://jitter.video/template/image-stretch-transition/`)  
> **Matched HyperFrames Registry Components Installed:** `directional-wipe`, `soft-blur-in`, `press-ripple`, `cursor-text-select` (`compositions/components/`).

---

## 1. Core Easing Curves (GSAP + Cubic-Bezier Equivalents)

| Motion Role | Cubic-Bezier | GSAP Ease | Feel |
| :--- | :--- | :--- | :--- |
| **Snappy Arrival / Pop** | `[0.16, 1, 0.3, 1]` | `expo.out` / `power4.out` | Explosive launch, velvety micro-settle, zero float |
| **Whip / Stretch Transition** | `[0.76, 0, 0.24, 1]` | `expo.inOut` / `power4.inOut` | Fast mid-cut peak velocity for seamless cuts |
| **Exit Acceleration (Vector Law)** | `[0.7, 0, 1, 0.4]` | `power4.in` | Leaves frame mid-motion so next scene inherits velocity |
| **Critically Damped UI Spring** | `stiffness 260, damping 24` | `back.out(1.25)` (subtle 2–3% settle) | Tactile notch expansion, keycap pop, slider lock |

---

## 2. Measured Template Motion Contracts (13 Jitter Archetypes)

### Typography
| Jitter Template | Measured Timing | Exact Transform & Filter Recipe | Used In |
| :--- | :--- | :--- | :--- |
| **Snappy Text Stretch** | `0.34s` in, `0.06s` line stagger, `0.16s` collapse out | `letterSpacing: "0.34em" -> "-0.03em"`, `scaleX: 1.24 -> 1.0`, `y: 26 -> 0`, `opacity: 0 -> 1`, ease `expo.out`. | Beat 1 (Hook) |
| **Morph: Inflating Text** | `0.48s` inflate, `0.04s` per char | `scale: 0.72 -> 1.04 -> 1.0`, `fontWeight: 400 -> 800` (or `letterSpacing: "0.14em" -> "-0.035em"`), `filter: blur(10px) -> blur(0px)`, ease `expo.out`. | Beat 9 (Outro) |
| **Blurry Text Spin** | `0.42s`, `0.05s` stagger | `rotate: -6deg -> 0deg`, `y: 36 -> 0`, `filter: blur(14px) -> blur(0px)`, ease `power4.out`. | Beat 2 / Beat 4 keyword punch |
| **Countdown: Bold** | `0.28s` slam + `0.08s` recoil | Monolithic tabular numerals (`140–180px`) scale `1.32 -> 1.0` with `clip-path: inset(100% 0 0 0) -> inset(0%)`, `power4.out` + `0.06s` white flash peak. | Beat 8 (Under-the-Hood Stats) |

### Product & UI Reveals
| Jitter Template | Measured Timing | Exact Transform & Filter Recipe | Used In |
| :--- | :--- | :--- | :--- |
| **The Track: Product Reveal** | `0.55s` reveal, `0.12s` blur clear | Hero desktop UI rises `y: 64 -> 0`, `scale: 0.92 -> 1.0`, `clip-path: inset(14% 4% 0% 4% round 24px) -> inset(0% round 20px)`, ease `expo.out`. | Beat 2 (Verse Reveal) |
| **The Edit: Split Reveal** | `0.38s` split open, `0.08s` inner zoom | Symmetrical horizontal/vertical curtain masks (`clip-path: inset(0 38% 0 38%) -> inset(0 0% 0 0%)`) + inner UI `scale: 1.10 -> 1.0`, ease `expo.out`. | Beat 3 (Notch & Glass), Beat 7 (Verse Studio) |
| **The Edit: Nested Images** | `0.26s` cut-zoom per frame | Incoming engine punches out from center nested frame (`clip-path: inset(18% 18% 18% 18% round 24px) -> inset(0% round 0px)`, `scale: 1.08 -> 1.0`), ease `power4.out`. | Beat 4 (11 Lyric Engines) |
| **Card Flip** | `0.34s` crisp 2D axis flip | `scaleX: 1 -> 0` (`0.14s`, `power3.in`) swap face → `scaleX: 0 -> 1` (`0.20s`, `power4.out`) — pure 2D optical flip for the `Messages` iMessage punchline! | Beat 4 (Messages Gag) |
| **The Stack** | `0.38s` per layer deal | Full-bleed StandBy cards slide upward from bottom deck (`y: 110 -> 0`, `scale: 0.94 -> 1.0`) while outgoing layer recedes (`scale: 1.0 -> 0.93`, `opacity: 1 -> 0.35`, `y: -28`), ease `expo.out`. | Beat 6 (StandBy Mode) |

### Transitions & Atmosphere
| Jitter Template | Measured Timing | Exact Transform & Filter Recipe | Used In |
| :--- | :--- | :--- | :--- |
| **Image Stretch Transition** | `0.32s` continuous seam | Outgoing compresses `scaleY: 1 -> 1.24`, `y: 0 -> -18%` (`power4.inOut`); incoming rises `clip-path: inset(100% 0 0 0) -> inset(0%)` with `scaleY: 1.24 -> 1.0` (`expo.inOut`). Zero dead frame. | Beat 1→2, Beat 5→6 |
| **Blur: Swirl** | `0.45s` soft optical handoff | Radial soft-blur bloom (`filter: blur(0px) -> blur(22px) -> blur(0px)` + gentle `rotate: -3deg -> 0deg` + `scale: 1.06 -> 1.0`) bridging logo mark into live Verse desktop. | Beat 2 (Logo → Desktop) |
| **Gradient Background Loop** | Continuous smooth drift | Soft radial obsidian glows (`#FF5500` 12–16%, `#7B2CBF` 14%, `#00F0FF` 9%) drifting smoothly via sine functions of timeline `t` (zero harsh borders, zero idle jitter). | Global Backdrop |
| **Ripple Effect** | `0.44s` ring expansion | Concentric hairline rings expand from exact cursor click point (`scale: 0.2 -> 2.8`, `opacity: 0.85 -> 0`, `0.07s` ring stagger), paired with `press-ripple` & `cursor-text-select` registry timing. | Beat 5 (Click-Through + `M` Resize) |
