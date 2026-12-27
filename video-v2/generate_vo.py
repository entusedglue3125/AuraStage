#!/usr/bin/env python3
"""
Phase B: Generate natural, expressive conversational human voiceover using local
Kokoro v1.0 ONNX neural TTS (`am_michael` at 1.06x speed) for all 9 Verse beats.
Extracts exact clip durations and word-level timestamps aligned to the speech envelope
into `./video-v2/vo-timings.json`, masters each clip (-14 LUFS, 80Hz HPF, warm EQ &
compression), and assembles `assets/audio/vo-master.wav`.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL_PATH = Path.home() / "motion-tools" / "kokoro" / "kokoro-v1.0.onnx"
VOICES_PATH = Path.home() / "motion-tools" / "kokoro" / "voices-v1.0.bin"
VOICE = "am_michael"
SPEED = 1.38
FPS = 60

BEATS = [
    {
        "id": "beat1_hook",
        "label": "Beat 1: The Hook",
        "pause_after_s": 0.22,
        "text": "You're still alt-tabbing to a boring white box just to read one lyric line? ... Yeah, I snapped and built this instead.",
    },
    {
        "id": "beat2_reveal",
        "label": "Beat 2: The Reveal",
        "pause_after_s": 0.22,
        "text": "Meet Verse. It turns Linux and Windows into an audio-reactive lyric stage, a Dynamic Island HUD, and a fullscreen StandBy deck—all running right on top of your desktop.",
    },
    {
        "id": "beat3_notch_glass",
        "label": "Beat 3: Dynamic Notch & Liquid Glass",
        "pause_after_s": 0.20,
        "text": "First: the notch. It hugs the top bezel, peeks on track changes, and expands into playback, lyrics, and live weather with zero API key. Wait—look at that glass shader. Real optical refraction, chromatic edges, and lighting that literally follows your cursor.",
    },
    {
        "id": "beat4_engines",
        "label": "Beat 4: 11 Kinetic Lyric Engines",
        "pause_after_s": 0.25,
        "text": "Bored of static scrolling text? Hit keys one through zero. You get eleven kinetic engines—Big Words, a live-typing code block with a red cursor, a 3D perspective word wall, self-drawing spline branches, a star map—and yes, an actual iMessage thread. It even ditches the album colors to stay true blue.",
    },
    {
        "id": "beat5_clickthrough",
        "label": "Beat 5: Click-Through Stage + M Edit Mode",
        "pause_after_s": 0.20,
        "text": "Every lyric floats right over your code editor and stays totally click-through. Need it bigger? Hit M, drag a corner, pick a preset, done. And the whole monitor bezel breathes with the kick drum.",
    },
    {
        "id": "beat6_standby",
        "label": "Beat 6: StandBy Mode (B)",
        "pause_after_s": 0.20,
        "text": "Step away from the keyboard, tap B, and boom—StandBy mode. Big Cover, Vinyl Sleeve, Split Lyrics… and a full turntable where the tonearm drops when you press play and the vinyl spins synced to your track position.",
    },
    {
        "id": "beat7_studio",
        "label": "Beat 7: Verse Studio & Sync Offset",
        "pause_after_s": 0.22,
        "text": "Open Verse Studio and it runs a built-in looping demo track even when nothing's playing—so tweaking fonts, monitors, and colors is instant. And if one song's lyrics are slightly off-beat? Nudge the per-song sync slider up to two seconds. It auto-resets on the next track.",
    },
    {
        "id": "beat8_underhood",
        "label": "Beat 8: Under the Hood Flex",
        "pause_after_s": 0.24,
        "text": "Here's the nerd flex. A native Rust and Tokio daemon handles media, lyrics, and audio—talking over a locked-down Unix socket to a thin React 19 UI inside GTK4 on Linux or Electron on Windows. Every overlay window syncs in under a millisecond via BroadcastChannel. And when you hit pause? PipeWire and WASAPI loopback shut right down. Zero idle CPU. Zero mic access. Just raw IIR bandpass filters driving the bass glow.",
    },
    {
        "id": "beat9_outro",
        "label": "Beat 9: Punchy Outro & CTA",
        "pause_after_s": 1.35,
        "text": "Verse is free and open-source on Linux and Windows. Star the repo on GitHub—and make your desktop feel alive.",
    },
]


def trim_silence_and_master(src_wav: Path, dst_wav: Path) -> tuple[float, float]:
    # Trim leading/trailing dead air, apply 80Hz HPF + warm vocal presence EQ + compression + -14 LUFS norm
    af = (
        "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-46dB,"
        "areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-46dB,areverse,"
        "highpass=f=80,"
        "equalizer=f=190:t=q:w=1.2:g=1.5,"
        "equalizer=f=3200:t=q:w=1.4:g=1.8,"
        "acompressor=threshold=-18dB:ratio=2.6:attack=10:release=140:makeup=2dB,"
        "loudnorm=I=-14:TP=-1.5:LRA=8"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(src_wav),
            "-af", af,
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le",
            str(dst_wav),
        ],
        check=True,
    )
    data, sr = sf.read(str(dst_wav))
    peak = float(np.max(np.abs(data)))
    return float(len(data) / sr), peak


def align_words_to_speech(wav_path: Path, text: str) -> list[dict]:
    """
    Compute speech-envelope-aligned word timestamps using librosa non-silent phrase intervals
    and syllable/punctuation-weighted duration distribution within each spoken clause.
    """
    y, sr = librosa.load(str(wav_path), sr=24000, mono=True)
    total_dur = len(y) / sr
    # Detect active speech intervals (clauses separated by pauses)
    intervals = librosa.effects.split(y, top_db=32, frame_length=1024, hop_length=256)
    speech_spans = [(float(s / sr), float(e / sr)) for s, e in intervals if (e - s) / sr >= 0.06]
    if not speech_spans:
        speech_spans = [(0.0, total_dur)]

    # Tokenize words preserving trailing punctuation for pause weights
    raw_tokens = [tok for tok in re.split(r"\s+", text.replace("—", " — ").replace("...", " ... ").strip()) if tok and tok not in ("—", "...")]
    weights = []
    for tok in raw_tokens:
        clean = re.sub(r"[^A-Za-z0-9]", "", tok)
        base = max(2.2, len(clean) * 0.85 + 1.4)
        pause = 0.0
        if tok.endswith((".", "?", "!")):
            pause = 4.2
        elif tok.endswith((",", ":", ";", "…")):
            pause = 2.0
        weights.append((tok, base, pause))

    # Map cumulative speech weight onto actual active speech time (skipping silent gaps cleanly!)
    active_total = sum(e - s for s, e in speech_spans)
    weight_total = sum(b + p * 0.35 for _, b, p in weights)

    def speech_time_at(cum_active: float) -> float:
        rem = cum_active
        for s, e in speech_spans:
            span = e - s
            if rem <= span:
                return s + rem
            rem -= span
        return speech_spans[-1][1]

    words = []
    acc = 0.0
    for tok, base, pause in weights:
        w_start = speech_time_at((acc / max(weight_total, 1e-6)) * active_total)
        acc += base
        w_end = speech_time_at((acc / max(weight_total, 1e-6)) * active_total)
        acc += pause * 0.35
        words.append(
            {
                "word": tok,
                "local_start_s": round(w_start, 4),
                "local_end_s": round(max(w_start + 0.05, w_end), 4),
            }
        )
    return words


def main() -> None:
    root = Path(__file__).resolve().parent
    vo_dir = root / "assets" / "audio" / "vo"
    vo_dir.mkdir(parents=True, exist_ok=True)

    kokoro = Kokoro(str(MODEL_PATH), str(VOICES_PATH))

    lead_in_s = 0.25
    cursor_s = lead_in_s
    timeline_beats = []
    filter_parts = []
    input_args = []

    for idx, beat in enumerate(BEATS):
        raw_wav = vo_dir / f"{beat['id']}_raw.wav"
        dst_wav = vo_dir / f"{beat['id']}.wav"

        # Convert script punctuation to crisp Kokoro phrasing
        spoken = beat["text"].replace("...", ". ").replace("—", ", ").replace("…", ", ")
        print(f"[{idx+1}/9] Kokoro ({VOICE}, {SPEED}x) -> {beat['id']}...")
        samples, sample_rate = kokoro.create(spoken, voice=VOICE, speed=SPEED, lang="en-us")
        sf.write(str(raw_wav), samples, sample_rate)

        dur_s, peak = trim_silence_and_master(raw_wav, dst_wav)
        words = align_words_to_speech(dst_wav, beat["text"])

        start_s = round(cursor_s, 4)
        end_s = round(cursor_s + dur_s + beat["pause_after_s"], 4)
        scene_start = 0.0 if idx == 0 else start_s

        abs_words = []
        for w in words:
            ws = round(start_s + w["local_start_s"], 4)
            we = round(start_s + w["local_end_s"], 4)
            abs_words.append(
                {
                    "word": w["word"],
                    "local_start_s": w["local_start_s"],
                    "local_end_s": w["local_end_s"],
                    "abs_start_s": ws,
                    "abs_end_s": we,
                    "frame": int(round(ws * FPS)),
                }
            )

        timeline_beats.append(
            {
                "index": idx + 1,
                "id": beat["id"],
                "label": beat["label"],
                "audio_file": f"assets/audio/vo/{beat['id']}.wav",
                "text": beat["text"],
                "vo_start_s": start_s,
                "vo_duration_s": round(dur_s, 4),
                "peak_linear": round(peak, 4),
                "scene_start_s": round(scene_start, 4),
                "scene_end_s": round(end_s, 4),
                "scene_duration_s": round(end_s - scene_start, 4),
                "start_frame": int(round(scene_start * FPS)),
                "end_frame": int(round(end_s * FPS)),
                "words": abs_words,
            }
        )

        delay_ms = int(round(start_s * 1000))
        input_args.extend(["-i", str(dst_wav)])
        filter_parts.append(f"[{idx}:a]adelay={delay_ms}|{delay_ms},apad=whole_dur={end_s + 2.0}[a{idx}]")
        cursor_s = end_s

    total_duration_s = round(cursor_s, 4)
    total_frames = int(round(total_duration_s * FPS))

    mix_inputs = "".join(f"[a{i}]" for i in range(len(BEATS)))
    filter_complex = (
        ";".join(filter_parts)
        + f";{mix_inputs}amix=inputs={len(BEATS)}:duration=longest:normalize=0,"
        + f"atrim=0:{total_duration_s},alimiter=limit=0.95[out]"
    )
    vo_master = root / "assets" / "audio" / "vo-master.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            *input_args,
            "-filter_complex", filter_complex,
            "-map", "[out]",
            "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le",
            str(vo_master),
        ],
        check=True,
    )

    out_json = {
        "voice_engine": "Kokoro v1.0 ONNX (Local Neural TTS)",
        "voice_name": VOICE,
        "speed": SPEED,
        "fps": FPS,
        "total_duration_s": total_duration_s,
        "total_frames": total_frames,
        "vo_master": "assets/audio/vo-master.wav",
        "beats": timeline_beats,
    }
    (root / "vo-timings.json").write_text(json.dumps(out_json, indent=2), encoding="utf-8")

    print("\n=== KOKORO NEURAL VOICEOVER SUMMARY ===")
    print(f"Engine: {out_json['voice_engine']} · voice={VOICE} · speed={SPEED}x")
    print(f"Total Duration: {total_duration_s:.2f}s ({total_frames} frames @ {FPS}fps)")
    for b in timeline_beats:
        print(
            f"  {b['index']}. {b['id']:18s}  scene={b['scene_start_s']:6.2f}s..{b['scene_end_s']:6.2f}s  "
            f"(vo={b['vo_duration_s']:5.2f}s, peak={b['peak_linear']:.3f}, words={len(b['words']):2d})"
        )


if __name__ == "__main__":
    main()
