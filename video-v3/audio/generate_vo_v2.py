#!/usr/bin/env python3
"""Generate brand-new rhythmic Verse v3 voiceover (bypassing old cached TTS).

- Voice: Kokoro v1.0 ONNX `af_heart` (warm, charismatic, close-mic creative delivery)
- Target pace: 130-140 WPM (~0.90x default, per-beat micro-adjust ONLY if a beat overflows its slot)
- Places each spoken phrase at exact user timestamps on an 82.300s (4938f @ 60fps) stereo 48kHz timeline
- Masters close-mic VO to -14.0 LUFS / TP -1.5 dBTP
- Verifies every beat & full master with faster-whisper small.en (beam_size=5)
- Exports:
  * audio/voiceover-master.wav
  * public/audio/voiceover-master.wav
  * audio/speech-intervals.json (exact active speech spans for music duck/swell)
  * contracts/vo-timings.json (word-level frame-accurate timings)
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from kokoro_onnx import Kokoro
from scipy import signal

MODEL_PATH = Path("/home/chakradhar/motion-tools/kokoro/kokoro-v1.0.onnx")
VOICES_PATH = Path("/home/chakradhar/motion-tools/kokoro/voices-v1.0.bin")

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v3")
BEATS_V2_DIR = BASE_DIR / "audio" / "beats_v2"
AUDIO_DIR = BASE_DIR / "audio"
PUBLIC_AUDIO_DIR = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"

SR_OUT = 48000
FPS = 60
TOTAL_DURATION_S = 82.300
TOTAL_FRAMES = 4938  # exact 82.300s * 60fps
TOTAL_SAMPLES = int(round(TOTAL_DURATION_S * SR_OUT))
VOICE = "af_heart"

# Each beat lists exact timeline window [scene_start_s, scene_end_s], VO start_s,
# and segments (either {"tts": ..., "display": ..., "speed": optional} or {"pause_s": float}).
BEAT_SPECS: list[dict[str, Any]] = [
    {
        "index": 1,
        "id": "beat1_hook",
        "label": "Hook",
        "scene_start_s": 0.00,
        "scene_end_s": 4.30,
        "vo_start_s": 0.20,
        "slot_end_s": 4.18,
        "segments": [
            {"tts": "Your music hits like a live show.", "display": "Your music hits like a live show."},
            {"pause_s": 0.40},
            {"tts": "Why are your lyrics stuck in a dead white box?", "display": "Why are your lyrics stuck in a dead white box?"},
        ],
    },
    {
        "index": 2,
        "id": "beat2_reveal",
        "label": "Reveal",
        "scene_start_s": 4.30,
        "scene_end_s": 12.20,
        "vo_start_s": 4.30,
        "slot_end_s": 12.00,
        "segments": [
            {"tts": "This is Verse.", "display": "This is Verse."},
            {"pause_s": 0.60},
            {"tts": "Music, turned into motion—right on your desktop. Built natively for Linux and Windows.", "display": "Music, turned into motion—right on your desktop. Built natively for Linux and Windows."},
        ],
    },
    {
        "index": 3,
        "id": "beat3_notch_glass",
        "label": "Notch & Liquid Glass",
        "scene_start_s": 12.20,
        "scene_end_s": 23.00,
        "vo_start_s": 12.20,
        "slot_end_s": 22.80,
        "parts": [
            {
                "start_s": 12.20,
                "slot_end_s": 18.02,
                "segments": [
                    {"tts": "Up top, a notch that breathes with your queue.", "display": "Up top, a notch that breathes with your queue."},
                    {"pause_s": 0.40},
                    {"tts": "Quiet while you work. Alive the second a track drops.", "display": "Quiet while you work. Alive the second a track drops."},
                ],
            },
            {
                "start_s": 18.20,
                "slot_end_s": 22.80,
                "segments": [
                    {"tts": "Real liquid glass—bending light straight off your cursor.", "display": "Real liquid glass—bending light straight off your cursor."},
                ],
            },
        ],
    },
    {
        "index": 4,
        "id": "beat4_engines",
        "label": "Kinetic Engines",
        "scene_start_s": 23.00,
        "scene_end_s": 34.20,
        "vo_start_s": 23.00,
        "slot_end_s": 34.00,
        "segments": [
            {"tts": "One tap. Eleven ki-net-ik worlds.", "display": "One tap. Eleven kinetic worlds."},
            {"pause_s": 0.50},
            {"tts": "Live terminal code. Drifting star maps. Even a scrolling text thread—all locked to the beat.", "display": "Live terminal code. Drifting star maps. Even a scrolling text thread—all locked to the beat."},
        ],
    },
    {
        "index": 5,
        "id": "beat5_clickthrough",
        "label": "Click-Through & Beat Glow",
        "scene_start_s": 34.20,
        "scene_end_s": 40.60,
        "vo_start_s": 34.20,
        "slot_end_s": 40.42,
        "segments": [
            {"tts": "Words float click-through over your code.", "display": "Words float click-through over your code."},
            {"pause_s": 0.40},
            {"tts": "And when the kick lands… your whole screen feels it.", "display": "And when the kick lands… your whole screen feels it."},
        ],
    },
    {
        "index": 6,
        "id": "beat6_standby",
        "label": "StandBy Mode",
        "scene_start_s": 40.60,
        "scene_end_s": 48.50,
        "vo_start_s": 40.60,
        "slot_end_s": 48.32,
        "segments": [
            {"tts": "Step away from the keyboard. Tap B.", "display": "Step away from the keyboard. Tap B."},
            {"pause_s": 0.50},
            {"tts": "Your monitor becomes a StandBy deck—spinning vinyl, needle locked to the second.", "display": "Your monitor becomes a StandBy deck—spinning vinyl, needle locked to the second."},
        ],
    },
    {
        "index": 7,
        "id": "beat7_studio",
        "label": "Verse Studio",
        "scene_start_s": 48.50,
        "scene_end_s": 57.60,
        "vo_start_s": 48.50,
        "slot_end_s": 57.42,
        "segments": [
            {"tts": "Open Verse Studio to dial in every shade, font, and millisecond of sync—even with nothing playing.", "display": "Open Verse Studio to dial in every shade, font, and millisecond of sync—even with nothing playing."},
        ],
    },
    {
        "index": 8,
        "id": "beat8_underhood",
        "label": "Under the Hood",
        "scene_start_s": 57.60,
        "scene_end_s": 75.80,
        "vo_start_s": 57.60,
        "slot_end_s": 75.55,
        "segments": [
            {"tts": "Under the hood? Pure Rust and Tokyo.", "display": "Under the hood? Pure Rust and Tokyo."},
            {"pause_s": 0.50},
            {"tts": "Under one millisecond of sync.", "display": "Under one millisecond of sync."},
            {"pause_s": 0.50},
            {"tts": "Zero C-P-U the moment you hit pause.", "display": "Zero CPU the moment you hit pause."},
            {"pause_s": 0.60},
            {"tts": "Just raw bandpass audio math… turning sound into light.", "display": "Just raw bandpass audio math… turning sound into light."},
        ],
    },
    {
        "index": 9,
        "id": "beat9_outro",
        "label": "Outro",
        "scene_start_s": 75.80,
        "scene_end_s": 82.30,
        "vo_start_s": 75.80,
        "slot_end_s": 82.05,
        "segments": [
            {"tts": "Free. Open source. Built for people who actually feel their music.", "display": "Free. Open source. Built for people who actually feel their music."},
            {"pause_s": 0.60},
            {"tts": "Star Verse on GitHub.", "display": "Star Verse on GitHub."},
        ],
    },
]


def trim_edges(wav: np.ndarray, sr: int, thresh_db: float = -54.0, pad_ms: float = 28.0) -> np.ndarray:
    """Gentle edge trim preserving leading consonants and trailing releases."""
    if len(wav) == 0:
        return wav
    thresh = 10.0 ** (thresh_db / 20.0)
    win = max(1, int(sr * 0.008))
    rms = np.sqrt(np.convolve(wav * wav, np.ones(win) / win, mode="same"))
    idx = np.where(rms > thresh)[0]
    if len(idx) == 0:
        return wav
    pad = int(sr * pad_ms / 1000.0)
    lo = max(0, int(idx[0]) - pad)
    hi = min(len(wav), int(idx[-1]) + pad)
    return wav[lo:hi].astype(np.float32)


def resample_48k(wav: np.ndarray, sr_in: int) -> np.ndarray:
    if sr_in == SR_OUT:
        return wav.astype(np.float32)
    g = np.gcd(sr_in, SR_OUT)
    return signal.resample_poly(wav, SR_OUT // g, sr_in // g).astype(np.float32)


def synth_segments_fit(
    kokoro: Kokoro,
    segments: list[dict[str, Any]],
    max_dur_s: float,
    tag: str,
    base_speed: float = 0.90,
) -> tuple[np.ndarray, float, list[tuple[float, float]]]:
    """Synthesize segments at natural 0.90x, gently raising speed ONLY if overflowing max_dur_s."""
    speed_candidates = [base_speed, 0.96, 1.02, 1.08, 1.15, 1.22, 1.30]
    chosen_wav = np.zeros(0, dtype=np.float32)
    chosen_speed = base_speed
    chosen_rel_spans: list[tuple[float, float]] = []

    for spd in speed_candidates:
        chunks: list[np.ndarray] = []
        rel_spans: list[tuple[float, float]] = []
        cursor = 0
        for seg in segments:
            if "pause_s" in seg:
                p_n = int(round(float(seg["pause_s"]) * SR_OUT))
                chunks.append(np.zeros(p_n, dtype=np.float32))
                cursor += p_n
            else:
                raw, sr_k = kokoro.create(seg["tts"], voice=VOICE, speed=spd, lang="en-us")
                clean = trim_edges(np.asarray(raw, dtype=np.float32), sr_k)
                w48 = resample_48k(clean, sr_k)
                # Subtle 8ms micro-fade to avoid any splice click
                fade = min(len(w48) // 4, int(0.008 * SR_OUT))
                if fade > 0:
                    w48[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
                    w48[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
                rel_spans.append((cursor / SR_OUT, (cursor + len(w48)) / SR_OUT))
                chunks.append(w48)
                cursor += len(w48)
        dur = cursor / SR_OUT
        chosen_wav = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
        chosen_speed = spd
        chosen_rel_spans = rel_spans
        if dur <= max_dur_s:
            print(f"  [{tag}] speed={spd:.2f} -> {dur:.3f}s (fits <= {max_dur_s:.2f}s)")
            break
        else:
            print(f"  [{tag}] speed={spd:.2f} -> {dur:.3f}s > {max_dur_s:.2f}s, nudging up")
    return chosen_wav, chosen_speed, chosen_rel_spans


def master_vo_ffmpeg(in_wav: Path, out_wav: Path) -> dict[str, float]:
    """Close-mic creative polish: 80Hz HPF, warmth @ 180Hz, gentle de-ess @ 7kHz, compression, 2-pass loudnorm."""
    af_base = (
        "volume=-3dB,"
        "highpass=f=80,"
        "equalizer=f=180:width_type=o:width=1.2:g=1.4,"
        "equalizer=f=3200:width_type=o:width=1.5:g=1.2,"
        "equalizer=f=7000:width_type=o:width=1.0:g=-2.0,"
        "acompressor=threshold=-20dB:ratio=2.8:attack=12:release=160:makeup=2.0"
    )
    probe_cmd = [
        "ffmpeg", "-y", "-hide_banner", "-i", str(in_wav),
        "-af", f"{af_base},loudnorm=I=-14.0:TP=-1.5:LRA=8.0:print_format=json",
        "-f", "null", "-",
    ]
    res = subprocess.run(probe_cmd, capture_output=True, text=True, check=True)
    stderr = res.stderr
    j_start = stderr.rfind("{")
    j_end = stderr.rfind("}") + 1
    stats = json.loads(stderr[j_start:j_end])

    af_pass2 = (
        f"{af_base},"
        f"loudnorm=I=-14.0:TP=-1.5:LRA=8.0:"
        f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true"
    )
    enc_cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "warning",
        "-i", str(in_wav),
        "-af", af_pass2,
        "-ac", "2", "-ar", str(SR_OUT), "-c:a", "pcm_s24le",
        str(out_wav),
    ]
    subprocess.run(enc_cmd, check=True)

    # Measure output loudness
    m_cmd = [
        "ffmpeg", "-hide_banner", "-nostats", "-i", str(out_wav),
        "-af", "ebur128=peak=true,volumedetect",
        "-f", "null", "-",
    ]
    m_res = subprocess.run(m_cmd, capture_output=True, text=True, check=True)
    lufs = None
    max_vol = None
    for line in m_res.stderr.splitlines():
        if "I:" in line and "LUFS" in line:
            parts = line.split("I:")[1].strip().split()
            lufs = float(parts[0])
        if "max_volume:" in line:
            max_vol = float(line.split("max_volume:")[1].strip().split()[0])
    return {"lufs": lufs or 0.0, "max_volume_db": max_vol or 0.0}


def merge_intervals(intervals: list[tuple[float, float]], merge_gap: float = 0.06) -> list[list[float]]:
    if not intervals:
        return []
    ordered = sorted(intervals)
    merged: list[list[float]] = [[ordered[0][0], ordered[0][1]]]
    for s, e in ordered[1:]:
        if s <= merged[-1][1] + merge_gap:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return [[round(s, 4), round(e, 4)] for s, e in merged]


def main() -> None:
    BEATS_V2_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    CONTRACTS_DIR.mkdir(parents=True, exist_ok=True)

    print(f"=== Loading Kokoro v1.0 ONNX ({VOICE}) ===")
    kokoro = Kokoro(str(MODEL_PATH), str(VOICES_PATH))

    timeline = np.zeros(TOTAL_SAMPLES, dtype=np.float32)
    speech_intervals: list[tuple[float, float]] = []
    beat_meta: list[dict[str, Any]] = []

    print("=== Synthesizing fresh beat clips into audio/beats_v2/ ===")
    for spec in BEAT_SPECS:
        bid = spec["id"]
        parts = spec.get("parts") or [
            {
                "start_s": spec["vo_start_s"],
                "slot_end_s": spec["slot_end_s"],
                "segments": spec["segments"],
            }
        ]
        all_display_parts: list[str] = []
        all_tts_parts: list[str] = []
        speeds_used: list[float] = []
        part_clips: list[np.ndarray] = []

        for p_idx, part in enumerate(parts):
            max_dur = part["slot_end_s"] - part["start_s"]
            tag = f"{bid}_p{p_idx + 1}" if len(parts) > 1 else bid
            wav, spd, rel_spans = synth_segments_fit(kokoro, part["segments"], max_dur, tag, base_speed=0.90)
            speeds_used.append(spd)
            part_clips.append(wav)

            place_idx = int(round(part["start_s"] * SR_OUT))
            end_idx = min(TOTAL_SAMPLES, place_idx + len(wav))
            timeline[place_idx:end_idx] += wav[: end_idx - place_idx]

            for rs, re_s in rel_spans:
                speech_intervals.append((part["start_s"] + rs, part["start_s"] + re_s))

            sf.write(str(BEATS_V2_DIR / f"{tag}.wav"), wav, SR_OUT, subtype="PCM_24")
            all_display_parts.append(" ".join(s["display"] for s in part["segments"] if "display" in s))
            all_tts_parts.append(" ".join(s["tts"] for s in part["segments"] if "tts" in s))

        # Compute actual VO end for metadata
        last_start = parts[-1]["start_s"]
        vo_end_s = last_start + len(part_clips[-1]) / SR_OUT
        beat_meta.append({
            "index": spec["index"],
            "id": bid,
            "label": spec["label"],
            "display_text": " ".join(all_display_parts),
            "tts_text": " ".join(all_tts_parts),
            "speed": speeds_used[0] if len(speeds_used) == 1 else speeds_used,
            "vo_start_s": round(parts[0]["start_s"], 4),
            "vo_duration_s": round(vo_end_s - parts[0]["start_s"], 4),
            "scene_start_s": spec["scene_start_s"],
            "scene_end_s": spec["scene_end_s"],
            "scene_duration_s": round(spec["scene_end_s"] - spec["scene_start_s"], 4),
            "start_frame": int(round(spec["scene_start_s"] * FPS)),
            "end_frame": int(round(spec["scene_end_s"] * FPS)),
        })

    raw_out = AUDIO_DIR / "voiceover-v2-raw.wav"
    sf.write(str(raw_out), np.stack([timeline, timeline], axis=1), SR_OUT, subtype="PCM_24")

    vo_master = AUDIO_DIR / "voiceover-master.wav"
    vo_pub = PUBLIC_AUDIO_DIR / "voiceover-master.wav"
    print("=== Mastering close-mic voiceover (-14.0 LUFS) ===")
    vo_stats = master_vo_ffmpeg(raw_out, vo_master)
    sf.write(str(vo_pub), *sf.read(str(vo_master), dtype="float32"), subtype="PCM_24")
    print(f"  VO master: LUFS={vo_stats['lufs']:.2f}, max_volume={vo_stats['max_volume_db']:.2f} dB")

    merged_speech = merge_intervals(speech_intervals)
    (AUDIO_DIR / "speech-intervals.json").write_text(
        json.dumps({"total_duration_s": TOTAL_DURATION_S, "speech_intervals": merged_speech}, indent=2)
    )

    print("=== Running faster-whisper small.en (beam_size=5) word alignment ===")
    w_audio, w_sr = sf.read(str(vo_master), dtype="float32", always_2d=True)
    w_mono = w_audio.mean(axis=1)
    if w_sr != 16000:
        g = np.gcd(w_sr, 16000)
        w_mono = signal.resample_poly(w_mono, 16000 // g, w_sr // g).astype(np.float32)
    wmodel = WhisperModel("small.en", device="cpu", compute_type="int8")
    segments_w, _ = wmodel.transcribe(w_mono, word_timestamps=True, beam_size=5, vad_filter=False)
    all_words: list[dict[str, Any]] = []
    full_text_parts: list[str] = []
    for seg in segments_w:
        full_text_parts.append(seg.text.strip())
        if seg.words:
            for w in seg.words:
                tok = w.word.strip()
                if not tok:
                    continue
                all_words.append({
                    "word": tok,
                    "abs_start_s": round(float(w.start), 4),
                    "abs_end_s": round(float(w.end), 4),
                    "prob": round(float(w.probability), 3),
                })

    print(f"  FULL TRANSCRIPT:\n  {' '.join(full_text_parts)}\n")

    # Bucket Whisper words into exact beat windows
    for bm in beat_meta:
        s0, s1 = bm["scene_start_s"], bm["scene_end_s"]
        b_words = []
        for w in all_words:
            mid = 0.5 * (w["abs_start_s"] + w["abs_end_s"])
            if s0 - 0.08 <= mid < s1 - 0.02 or (bm["index"] == 9 and mid >= s0 - 0.08):
                b_words.append({
                    "word": w["word"],
                    "abs_start_s": w["abs_start_s"],
                    "abs_end_s": w["abs_end_s"],
                    "local_start_s": round(max(0.0, w["abs_start_s"] - s0), 4),
                    "local_end_s": round(max(0.0, w["abs_end_s"] - s0), 4),
                    "frame": int(round(w["abs_start_s"] * FPS)),
                })
        bm["words"] = b_words
        bm["whisper_transcript"] = " ".join(w["word"] for w in b_words)
        bm["peak_db"] = vo_stats["max_volume_db"]
        print(f"  B{bm['index']} [{bm['start_frame']},{bm['end_frame']}) {bm['vo_start_s']:.2f}s..{bm['vo_start_s']+bm['vo_duration_s']:.2f}s | {bm['whisper_transcript']}")

    contract = {
        "voice_engine": "Kokoro v1.0 ONNX (Local Neural TTS)",
        "voice_name": VOICE,
        "target_wpm": "130-140",
        "fps": FPS,
        "total_duration_s": TOTAL_DURATION_S,
        "total_frames": TOTAL_FRAMES,
        "vo_lufs": vo_stats["lufs"],
        "vo_max_volume_db": vo_stats["max_volume_db"],
        "full_whisper_transcript": " ".join(full_text_parts),
        "beats": beat_meta,
    }
    (CONTRACTS_DIR / "vo-timings.json").write_text(json.dumps(contract, indent=2))
    print(f"=== Wrote {CONTRACTS_DIR / 'vo-timings.json'} ({TOTAL_FRAMES}f / {TOTAL_DURATION_S}s) ===")


if __name__ == "__main__":
    main()
