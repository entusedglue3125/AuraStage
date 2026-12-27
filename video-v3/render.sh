#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

CHROME_BIN="/home/chakradhar/.cache/hyperframes/chrome/chrome-headless-shell/linux-158.0.8127.107/chrome-headless-shell-linux64/chrome-headless-shell"
BROWSER_FLAG=()
if [[ -x "$CHROME_BIN" ]]; then
  BROWSER_FLAG=(--browser-executable="$CHROME_BIN")
fi

OUT_DIR="$SCRIPT_DIR/out"
BUNDLE_DIR="$OUT_DIR/bundle"
QA_DIR="$SCRIPT_DIR/qa-frames"
FINAL_DIR="/home/chakradhar/Downloads/lyrics/video-output"
RAW_MP4="$OUT_DIR/verse-v3-raw.mp4"
GRADED_MP4="$OUT_DIR/verse-v3-graded.mp4"
FINAL_MP4="$FINAL_DIR/verse-v3-final.mp4"

mkdir -p "$OUT_DIR" "$QA_DIR" "$FINAL_DIR"

echo "=== [1/5] Bundling Remotion composition (VerseV3) ==="
rm -rf "$BUNDLE_DIR"
node - <<'NODE'
const path = require('node:path');
const { bundle } = require('@remotion/bundler');

const cwd = process.cwd();
(async () => {
  await bundle({
    entryPoint: path.join(cwd, 'src/index.ts'),
    outDir: path.join(cwd, 'out/bundle'),
    publicDir: path.join(cwd, 'public'),
    onProgress: (p) => {
      if (p === 100 || p % 25 === 0) process.stdout.write(`  bundle ${p}%\n`);
    },
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias || {}),
          '@contracts': path.join(cwd, 'contracts'),
          '@src': path.join(cwd, 'src'),
        },
      },
    }),
  });
  console.log('  bundle complete');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE

echo "=== [2/5] Computing 19 dynamic QA frames & rendering stills (--concurrency=1) ==="
QA_LIST=$(python3 - <<'EOF'
import json
d = json.load(open("contracts/vo-timings.json"))
beats = {b["index"]: b for b in d["beats"]}

def clean(w):
    return "".join(ch for ch in w.lower() if ch.isalnum())

def fw_list(b, cands, fallback_frac):
    for c in cands:
        cl = clean(c)
        for w in b["words"]:
            ww = clean(w["word"])
            if ww == cl or ww.startswith(cl):
                return max(0, w["frame"] - b["start_frame"])
    return round((b["end_frame"] - b["start_frame"]) * fallback_frac)

def fw_sub(b, token, fallback_frac, after=0):
    tl = token.lower()
    for w in b["words"]:
        loc = w["frame"] - b["start_frame"]
        if loc >= after and tl in w["word"].lower():
            return max(0, loc)
    return round((b["end_frame"] - b["start_frame"]) * fallback_frac)

def rel_exact(b, token, fallback, occ=0):
    tl = token.lower()
    seen = 0
    for w in b["words"]:
        cw = clean(w["word"])
        if cw == tl:
            if seen == occ:
                return max(0, w["frame"] - b["start_frame"])
            seen += 1
    return fallback

b1, b2, b3 = beats[1], beats[2], beats[3]
b4, b5, b6 = beats[4], beats[5], beats[6]
b7, b8, b9 = beats[7], beats[8], beats[9]

# Exact new-script Acid Volt + 3D/curved QA frames
items = [
    ("01-hook.png",                168),   # 00:02.8 "dead white box" Volt wipe
    ("02-reveal-stage.png",        300),   # 00:05.0 3D extruded VERSE
    ("03-reveal-notch.png",        530),   # 00:08.8 Dynamic Notch HUD
    ("04-reveal-standby.png",      665),   # 00:11.1 StandBy deck
    ("05-notch-weather.png",       1045),  # 00:17.4 Weather tab clicked
    ("06-floating-pill-clean.png", 1152),  # 00:19.2 Curved Liquid Glass
    ("07-engine-key1.png",         1452),  # 00:24.2 "Eleven kinetic worlds" Volt wipe + marquee
    ("08-engine-key5.png",         1632),  # 00:27.2 Terminal neutral 5 + Volt cursor
    ("09-engine-key8.png",         1728),  # 00:28.8 Branches splines
    ("10-engine-imessage-sfw.png", 1960),  # 00:32.7 SFW iMessage true-blue
    ("11-click-through-m.png",     2190),  # 00:36.5 Z-depth parallax click-through
    ("12-standby-sleeve.png",      2690),  # 00:44.8 Vinyl sleeve
    ("13-standby-split-clean.png", 2720),  # 00:45.3 Split clean
    ("14-standby-turntable.png",   2772),  # 00:46.2 Turntable rotating circular text ring
    ("15-studio-popovers.png",     3120),  # 00:52.0 Verse Studio live popovers
    ("16-studio-sync.png",         3320),  # 00:55.3 Sync offset slider
    ("17-flex-0cpu-motion.png",    3540),  # 00:59.0 3D RUST + TOKIO
    ("18-flex-iir-manim.png",      4410),  # 01:13.5 Acid Volt Manim IIR wave
    ("19-outro.png",               4740),  # 01:19.0 Outro circular text stamp
]
for name, fr in items:
    assert 0 <= fr < d["total_frames"], f"Out of bounds: {name} -> {fr}"
    print(f"{name}:{fr}")
EOF
)

while IFS=: read -r NAME FRAME; do
  echo "  -> $NAME (frame $FRAME)"
  npx remotion still "$BUNDLE_DIR" VerseV3 "$QA_DIR/$NAME" \
    --frame="$FRAME" \
    --concurrency=1 \
    "${BROWSER_FLAG[@]}" \
    --log=error
done <<< "$QA_LIST"

echo "=== [3/5] Rendering raw 1080p@60fps MP4 (--concurrency=1, CRF 14 yuv444p intermediate) ==="
npx remotion render "$BUNDLE_DIR" VerseV3 "$RAW_MP4" \
  --concurrency=1 \
  --codec=h264 \
  --crf=14 \
  --pixel-format=yuv444p \
  --audio-codec=aac \
  --audio-bitrate=192k \
  --overwrite \
  "${BROWSER_FLAG[@]}"

echo "=== [4/5] Finishing pass: video-safe color-grading + monochrome anti-banding grain ==="
CG_REQ=$(cat <<JSON
{
  "schema": "color-grading/request@1",
  "project": {
    "project_id": "verse-v3-oklch-finishing",
    "source": {
      "source_id": "raw-master",
      "path": "$RAW_MP4"
    },
    "operations": [
      {
        "op_id": "primary",
        "type": "PRIMARY_CORRECTION",
        "input": "source",
        "parameters": {
          "contrast": 1.01,
          "saturation": 1.00,
          "gamma": 1.00,
          "crf": 14,
          "preset": "medium"
        }
      }
    ],
    "outputs": [
      {
        "output_id": "graded",
        "operation": "op:primary",
        "path": "$GRADED_MP4",
        "format": "mp4",
        "overwrite": true
      }
    ]
  }
}
JSON
)

printf '%s\n' "$CG_REQ" | color-grading run - \
  --workspace "$OUT_DIR" \
  --allowed-input "$OUT_DIR" \
  --no-reuse \
  --json

# Pure luma-only monochrome film grain (1-2% anti-banding, zero chroma noise)
ffmpeg -y -hide_banner -loglevel warning \
  -i "$GRADED_MP4" \
  -vf "noise=c0s=3:c0f=t+u:c1s=0:c2s=0" \
  -c:v libx264 -crf 15 -preset medium -pix_fmt yuv420p -r 60 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -ac 2 -ar 48000 \
  -movflags +faststart \
  "$FINAL_MP4"

echo "=== [5/5] Verification: ffprobe + volumedetect + EBU R128 LUFS ==="
ffprobe -v error -show_format -show_streams "$FINAL_MP4"
echo "--- FILE SIZE ---"
ls -lh "$FINAL_MP4"
echo "--- VOLUMEDETECT ---"
ffmpeg -hide_banner -nostats -i "$FINAL_MP4" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"
echo "--- LOUDNORM / EBU R128 ---"
ffmpeg -hide_banner -nostats -i "$FINAL_MP4" -af ebur128=framelog=verbose -f null - 2>&1 | tail -n 12
echo "=== DONE: $FINAL_MP4 ==="
