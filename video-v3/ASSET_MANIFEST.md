# Verse v3 — Asset Manifest

- **Owner**: `@asset-scout` (Wave 1 Foundation)
- **Generated**: `2026-12-27`
- **legacy_images_reused**: `0`
- **legacy_blocklist_path**: `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/legacy-hash-blocklist.json`
- **legacy_blocklist_scanned_dirs**: `video-project/`, `video-v2/`, `assets/screenshots/`
- **legacy_blocklist_file_count**: `204` (`144` unique SHA-256 hashes)

---

## Fresh Generated Assets (`public/fresh/` & `fresh-captures/`)

All raster artwork is generated procedurally from scratch at `2048×2048` (2× supersampling) and downsampled via Lanczos to `1024×1024` using `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/generate_covers.py` (Python + NumPy + Pillow). Zero AI placeholders, zero legacy screenshots/images, zero OS chrome artifacts.

| Asset | Dimensions | Size (bytes) | SHA-256 | Provenance | Legacy Collision |
|---|---|---|---|---|---|
| `starlight-odyssey-cover.png` | `1024×1024` | `1172563` | `07c88008f3241419d92aa962e87c953f3c4c7ca8f32e5391c1c80cc37eb56b81` | fresh procedural generation (`generate_covers.py`, Matte Pale-Black + Dull Slate-Blue + Acid Volt `118°`, `C≤0.21`) | `false` |
| `neon-pulse-cover.png` | `1024×1024` | `1121678` | `b8cb5dc5512580097ecefa029f85ed9c3010ed5b9b2eedc2840322ba0310e6b1` | fresh procedural generation (`generate_covers.py`, Matte Pale-Black + Dull Slate-Blue + Acid Volt `118°`, `C≤0.21`) | `false` |
| `midnight-signal-cover.png` | `1024×1024` | `1115458` | `e9af86390055dd7fe031996a789605e834bc9c7664005ded6978027bd0b87686` | fresh procedural generation (`generate_covers.py`, Matte Pale-Black + Dull Slate-Blue + Acid Volt `118°`, `C≤0.21`) | `false` |
| `mono-grain-256.png` | `256×256` | `149493` | `76741eeec6cb69daa80744a9827d35e40c51ae768a0fa2ad34d4ac094f05bc04` | fresh procedural monochrome Gaussian luma tile (`R=G=B`, mean `128`, std `42`, zero chroma) | `false` |

### Exact Paths
- `starlight-odyssey-cover.png`:
  - `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/starlight-odyssey-cover.png`
  - `/home/chakradhar/Downloads/lyrics/video-v3/public/fresh/starlight-odyssey-cover.png`
  - Usage: primary cover for `"Starlight Odyssey"` (StandBy Cover / Turntable / Vinyl Sleeve / Split, Dynamic Notch, Verse Studio)
- `neon-pulse-cover.png`:
  - `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/neon-pulse-cover.png`
  - `/home/chakradhar/Downloads/lyrics/video-v3/public/fresh/neon-pulse-cover.png`
  - Usage: secondary cover for Beat 2/3 track-change peek alert
- `midnight-signal-cover.png`:
  - `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/midnight-signal-cover.png`
  - `/home/chakradhar/Downloads/lyrics/video-v3/public/fresh/midnight-signal-cover.png`
  - Usage: secondary atmospheric cover for lyric engine showcases

---

## Documentation & Verification Artifacts (`fresh-captures/`)

| File | Path | Purpose |
|---|---|---|
| `legacy-hash-blocklist.json` | `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/legacy-hash-blocklist.json` | SHA-256 blocklist of all 204 legacy image files (144 unique hashes) across `video-project/`, `video-v2/`, and `assets/screenshots/` for automated verification. |
| `ui-blueprint.md` | `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/ui-blueprint.md` | Verified read-only source audit of `web/src/` and `assets/icons/verse-logo.svg` covering brand SVG geometry, Dynamic Notch 4 tabs + MET Norway weather fields/colors, Liquid Glass shader parameters, 6 spoken lyric engines (`1/5/6/8/9/0`), Click-Through + `M` Edit Mode + `BeatGlowRim`, StandBy 4 modes, and Verse Studio + `Starlight Odyssey` demo data. |
| `generate_covers.py` | `/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures/generate_covers.py` | Reproducible procedural generator with built-in legacy hash collision assertions. |

---

## Display & Capture Note
- Primary monitor: `HDMI-1-0 (+1920+0)`; secondary monitor: `eDP-1 (+0+0)`.
- Zero live OS captures were needed: all UI blueprints were extracted directly from Verse source code so Wave 2/3 builders can render crisp, deterministic 60fps programmatic React/SVG artifacts with zero OS chrome artifacts.
