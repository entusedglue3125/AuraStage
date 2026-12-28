#!/usr/bin/env python3
"""Generate relaxed ~60s (58-62s) V8 voiceover for Verse (Kokoro v1.0 ONNX af_heart).

Writes directly into video-v7/:
- public/audio/voiceover.wav
- audio/speech-intervals.json
- contracts/vo-timings.json
- audio/voiceover-raw.wav, audio/voiceover-eq.wav, audio/voiceover-master.wav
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

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v7")
AUDIO_DIR = BASE_DIR / "audio"
BEATS_DIR = AUDIO_DIR / "beats-v8"
PUBLIC_AUDIO_DIR = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"

SR_OUT = 48000
FPS = 60
VOICE = "af_heart"

# V8 pacing: trimmed static hook/outro holds, generous breathing room for Notch tabs,
# 4 Kinetic Worlds (~2.5-3.0s each), relaxed 5.5s Verse Studio, ~2.2-2.4s Sound Into Light.
SCENE_SPECS: list[dict[str, Any]] = [
    {
        "index": 1,
        "id": "scene1_hook",
        "label": "Hook",
        "lead_s": 0.14,
        "gap_after_s": 0.24,
        "parts": [
            {"tts": "Your music hits like a live show—so why are your lyrics stuck in a dead white box?", "speed": 1.06},
            {"pause_s": 0.34},
            {"tts": "Meet Verse. Music turned into motion, right on your desktop.", "speed": 1.03},
        ],
    },
    {
        "index": 2,
        "id": "scene2_notch_glass",
        "label": "Dynamic Notch & Liquid Glass",
        "lead_s": 0.22,
        "gap_after_s": 0.26,
        "parts": [
            {"tts": "Up top, a notch that breathes with your queue—quiet while you work, alive the second a track drops.", "speed": 0.94},
            {"pause_s": 0.56},
            {"tts": "Real liquid glass, bending light straight off your cursor.", "speed": 0.95},
        ],
    },
    {
        "index": 3,
        "id": "scene3_kinetic_beat",
        "label": "Kinetic Worlds & Beat Reaction",
        "lead_s": 0.20,
        "gap_after_s": 0.28,
        "parts": [
            {"tts": "One tap unlocks ten {KINETIC} worlds—", "speed": 0.96},
            {"pause_s": 0.62},
            {"tts": "live terminal code,", "speed": 0.92},
            {"pause_s": 0.68},
            {"tts": "drifting star maps,", "speed": 0.92},
            {"pause_s": 0.68},
            {"tts": "even a scrolling text thread, all locked to the beat.", "speed": 0.95},
            {"pause_s": 0.38},
            {"tts": "Words float click-through over your code, and when the kick lands, your whole screen feels it.", "speed": 0.96},
        ],
    },
    {
        "index": 4,
        "id": "scene4_standby_studio",
        "label": "StandBy Deck & Studio",
        "lead_s": 0.14,
        "gap_after_s": 0.42,
        "parts": [
            {"tts": "Step away, tap B, and your monitor becomes a StandBy deck with spinning vinyl locked to the second.", "speed": 1.01},
            {"pause_s": 0.48},
            {"tts": "Open Verse Studio to dial in every shade, font, and millisecond of sync.", "speed": 0.90},
        ],
    },
    {
        "index": 5,
        "id": "scene5_tech_stack",
        "label": "Simplified Tech Stack",
        "lead_s": 0.16,
        "gap_after_s": 0.34,
        "parts": [
            {"tts": "Native speed, instant sync,", "speed": 0.94},
            {"pause_s": 0.38},
            {"tts": "zero C-P-U on pause—", "speed": 0.94},
            {"pause_s": 0.48},
            {"tts": "just pure sound turned into light.", "speed": 0.91},
        ],
    },
    {
        "index": 6,
        "id": "scene6_outro",
        "label": "Outro & CTA",
        "lead_s": 0.12,
        "gap_after_s": 1.65,
        "parts": [
            {"tts": "Free, open source, built for people who actually feel their music. Star Verse on GitHub.", "speed": 0.97},
        ],
    },
]


def to_48k_stereo(samples: np.ndarray, sr: int) -> np.ndarray:
    x = np.asarray(samples, dtype=np.float32)
    if x.ndim == 2:
        x = x.mean(axis=1)
    amp = np.abs(x)
    idx = np.where(amp > 0.004)[0]
    if len(idx) > 0:
        pad_l = int(0.03 * sr)
        pad_r = int(0.05 * sr)
        x = x[max(0, idx[0] - pad_l) : min(len(x), idx[-1] + pad_r)]
    if sr != SR_OUT:
        g = np.gcd(sr, SR_OUT)
        x = signal.resample_poly(x, SR_OUT // g, sr // g).astype(np.float32)
    return np.stack([x, x], axis=1)


def to_16k_mono(stereo: np.ndarray, sr: int) -> np.ndarray:
    mono = stereo.mean(axis=1) if stereo.ndim == 2 else stereo
    if sr != 16000:
        g = np.gcd(sr, 16000)
        mono = signal.resample_poly(mono, 16000 // g, sr // g)
    return mono.astype(np.float32)


def synth_clip(kokoro: Kokoro, text: str, speed: float) -> np.ndarray:
    samples, sr = kokoro.create(text, voice=VOICE, speed=speed, lang="en-us")
    return to_48k_stereo(samples, sr)


def choose_kinetic_pronunciation(kokoro: Kokoro, whisper: WhisperModel) -> str:
    for cand in ["kinetic", "kihnetic", "ki-netic"]:
        audio = synth_clip(kokoro, f"One tap unlocks ten {cand} worlds.", speed=0.98)
        segs, _ = whisper.transcribe(to_16k_mono(audio, SR_OUT), language="en", beam_size=5)
        tx = " ".join(s.text.strip() for s in segs).strip()
        ok = "kinetic" in tx.lower()
        print(f"  kinetic candidate={cand!r:10s} -> whisper={tx!r} (match={ok})")
        if ok:
            return cand
    return "kinetic"


def main() -> None:
    BEATS_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    CONTRACTS_DIR.mkdir(parents=True, exist_ok=True)

    print("=== Loading Kokoro v1.0 ONNX & faster-whisper small.en ===")
    kokoro = Kokoro(str(MODEL_PATH), str(VOICES_PATH))
    whisper = WhisperModel("small.en", device="cpu", compute_type="int8")

    kinetic_token = choose_kinetic_pronunciation(kokoro, whisper)
    print(f"Selected 'kinetic' token: {kinetic_token!r}")

    def render_timeline(speed_mult: float) -> tuple[np.ndarray, list[dict[str, Any]], list[list[float]], float]:
        cursor = 0.0
        chunks: list[tuple[float, np.ndarray]] = []
        speech_intervals: list[list[float]] = []
        scene_meta: list[dict[str, Any]] = []

        for spec in SCENE_SPECS:
            sc_start = cursor
            cursor += spec["lead_s"]
            part_texts: list[str] = []
            for part in spec["parts"]:
                if "pause_s" in part:
                    cursor += part["pause_s"]
                    continue
                tts_txt = part["tts"].replace("{KINETIC}", kinetic_token)
                sp = round(max(0.82, min(1.18, part["speed"] * speed_mult)), 3)
                clip = synth_clip(kokoro, tts_txt, speed=sp)
                dur = len(clip) / SR_OUT
                chunks.append((cursor, clip))
                speech_intervals.append([round(cursor, 3), round(cursor + dur, 3)])
                part_texts.append(part["tts"].replace("{KINETIC}", "kinetic").replace("C-P-U", "CPU"))
                cursor += dur
            cursor += spec["gap_after_s"]
            scene_meta.append({
                "index": spec["index"],
                "id": spec["id"],
                "label": spec["label"],
                "start_s": round(sc_start, 4),
                "end_s": round(cursor, 4),
                "text": " ".join(part_texts),
            })

        total_s = cursor
        total_frames = int(round(total_s * FPS))
        total_s_snapped = total_frames / FPS
        scene_meta[-1]["end_s"] = round(total_s_snapped, 4)

        buf = np.zeros((int(round(total_s_snapped * SR_OUT)), 2), dtype=np.float32)
        for t0, clip in chunks:
            i0 = int(round(t0 * SR_OUT))
            i1 = min(len(buf), i0 + len(clip))
            buf[i0:i1] += clip[: i1 - i0]
        return buf, scene_meta, speech_intervals, total_s_snapped

    print("=== Synthesizing V8 6-scene voiceover (pass 1) ===")
    raw_vo, scene_meta, speech_intervals, total_s = render_timeline(1.00)
    print(f"Pass 1 duration: {total_s:.3f}s")

    if total_s < 58.2:
        mult = max(0.88, total_s / 60.2)
        print(f"Slowing slightly speed_mult={mult:.3f} to hit ~60.2s")
        raw_vo, scene_meta, speech_intervals, total_s = render_timeline(mult)
        print(f"Pass 2 duration: {total_s:.3f}s")
    elif total_s > 61.8:
        mult = min(1.12, total_s / 60.6)
        print(f"Tightening slightly speed_mult={mult:.3f} to hit ~60.6s")
        raw_vo, scene_meta, speech_intervals, total_s = render_timeline(mult)
        print(f"Pass 2 duration: {total_s:.3f}s")

    assert 58.0 <= total_s <= 62.5, f"Duration {total_s:.2f}s out of 58-62s range!"

    for sc in scene_meta:
        i0 = int(round(sc["start_s"] * SR_OUT))
        i1 = min(len(raw_vo), int(round(sc["end_s"] * SR_OUT)))
        sf.write(str(BEATS_DIR / f"{sc['id']}.wav"), raw_vo[i0:i1], SR_OUT, subtype="PCM_24")

    raw_path = AUDIO_DIR / "voiceover-raw.wav"
    sf.write(str(raw_path), raw_vo, SR_OUT, subtype="PCM_24")

    eq_tmp = AUDIO_DIR / "voiceover-eq.wav"
    eq_chain = (
        "volume=-2dB,"
        "highpass=f=80,"
        "equalizer=f=240:t=q:w=1.2:g=1.4,"
        "equalizer=f=3200:t=q:w=1.4:g=1.6,"
        "deesser=i=0.22:m=0.5:f=0.5:s=o,"
        "acompressor=threshold=-20dB:ratio=2.8:attack=12:release=140:makeup=2.2"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "warning", "-i", str(raw_path), "-af", eq_chain, "-ac", "2", "-ar", str(SR_OUT), "-c:a", "pcm_s24le", str(eq_tmp)],
        check=True,
    )

    p1 = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-i", str(eq_tmp), "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=7.0:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    js = json.loads(p1.stderr[p1.stderr.rfind("{") : p1.stderr.rfind("}") + 1])
    af2 = (
        f"loudnorm=I=-14.0:TP=-1.5:LRA=7.0:"
        f"measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
        f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:"
        f"offset={js['target_offset']}:linear=true"
    )
    master_path = AUDIO_DIR / "voiceover-master.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "warning", "-i", str(eq_tmp), "-af", af2, "-ac", "2", "-ar", str(SR_OUT), "-c:a", "pcm_s24le", str(master_path)],
        check=True,
    )
    pub_vo = PUBLIC_AUDIO_DIR / "voiceover.wav"
    sf.write(str(pub_vo), *sf.read(str(master_path), dtype="float32"), subtype="PCM_24")

    print("=== Running faster-whisper small.en verification on voiceover.wav ===")
    m_audio, m_sr = sf.read(str(master_path), dtype="float32", always_2d=True)
    segments, _ = whisper.transcribe(to_16k_mono(m_audio, m_sr), language="en", beam_size=5, word_timestamps=True)
    all_words: list[dict[str, Any]] = []
    full_tx_parts: list[str] = []
    for seg in segments:
        full_tx_parts.append(seg.text.strip())
        if seg.words:
            for w in seg.words:
                all_words.append({
                    "word": w.word.strip(),
                    "start_s": round(float(w.start), 3),
                    "end_s": round(float(w.end), 3),
                    "frame": int(round(float(w.start) * FPS)),
                    "end_frame": int(round(float(w.end) * FPS)),
                })

    full_tx = " ".join(full_tx_parts).strip()
    print(f"TRANSCRIPT:\n  {full_tx}\n")
    assert "kinetic" in full_tx.lower(), "Whisper did not recognize 'kinetic'!"

    total_frames = int(round(total_s * FPS))
    scenes_out: list[dict[str, Any]] = []
    for sc in scene_meta:
        sf0 = int(round(sc["start_s"] * FPS))
        sf1 = int(round(sc["end_s"] * FPS))
        sc_words = [w for w in all_words if w["start_s"] >= sc["start_s"] - 0.12 and w["start_s"] < sc["end_s"] + 0.04]
        scenes_out.append({
            **sc,
            "start_frame": sf0,
            "end_frame": sf1,
            "duration_frames": max(1, sf1 - sf0),
            "words": sc_words,
        })

    max_gap = 0.0
    for i in range(len(speech_intervals) - 1):
        max_gap = max(max_gap, speech_intervals[i + 1][0] - speech_intervals[i][1])

    timings = {
        "voice_engine": f"kokoro-v1.0-onnx/{VOICE}",
        "kinetic_pronunciation": kinetic_token,
        "fps": FPS,
        "sample_rate": SR_OUT,
        "total_duration_s": round(total_s, 4),
        "total_frames": total_frames,
        "max_internal_gap_s": round(max_gap, 3),
        "whisper_transcript": full_tx,
        "scenes": scenes_out,
    }
    (CONTRACTS_DIR / "vo-timings.json").write_text(json.dumps(timings, indent=2))
    (AUDIO_DIR / "speech-intervals.json").write_text(json.dumps({"speech_intervals": speech_intervals}, indent=2))

    print("=== V8 SCENE TIMING MAP ===")
    for sc in scenes_out:
        print(f"  S{sc['index']} {sc['id']:22s} | {sc['start_s']:5.2f}s -> {sc['end_s']:5.2f}s ({sc['end_s'] - sc['start_s']:5.2f}s) | f[{sc['start_frame']:4d}, {sc['end_frame']:4d}) ({sc['duration_frames']:3d}f)")
    print(f"MAX GAP: {max_gap:.3f}s | TOTAL: {total_s:.3f}s / {total_frames} frames @ {FPS}fps")


if __name__ == "__main__":
    main()
