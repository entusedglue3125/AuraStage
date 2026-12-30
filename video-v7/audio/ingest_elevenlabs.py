#!/usr/bin/env python3
"""Ingest ElevenLabs voiceover (/home/chakradhar/Desktop/sampleaudio1.mp3):

- Decode to 48kHz stereo PCM (pcm_s16le) with ZERO time-stretching / pitch-shifting.
- Split slightly fused "Star Verse" cleanly at the exact r/v zero-crossing trough
  and insert 110ms of clean room tone sampled from the same recording.
- Slice the 11 natural speech cues at verified silence midpoints (4ms micro-fades)
  and place them onto the V9 timeline so every visual cut & footage clip aligns cleanly.
- Apply gentle 80Hz high-pass + 2-pass loudnorm (-14 LUFS / -1.5 dBTP) and save
  uncompressed 48kHz stereo pcm_s16le WAV to public/audio/voiceover_elevenlabs.wav.
- Verify transcript & word-level timestamps with faster-whisper small.en (numpy decode).
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

SRC_MP3 = Path("/home/chakradhar/Desktop/sampleaudio1.mp3")
TMP_RAW = Path("/tmp/elevenlabs-raw.wav")
TMP_POLISHED = Path("/tmp/elevenlabs-aligned-raw.wav")
TMP_HP = Path("/tmp/elevenlabs-hp.wav")

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v7")
AUDIO_DIR = BASE_DIR / "audio"
PUB_AUDIO = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"

SR = 48000
FPS = 60


def raised_cosine_fade_in(arr: np.ndarray, n: int) -> np.ndarray:
    n = min(n, len(arr))
    if n <= 0:
        return arr
    out = arr.copy()
    ramp = 0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, n, dtype=np.float32))
    out[:n] *= ramp[:, None]
    return out


def raised_cosine_fade_out(arr: np.ndarray, n: int) -> np.ndarray:
    n = min(n, len(arr))
    if n <= 0:
        return arr
    out = arr.copy()
    ramp = 0.5 + 0.5 * np.cos(np.linspace(0.0, np.pi, n, dtype=np.float32))
    out[-n:] *= ramp[:, None]
    return out


def slice_cue(raw: np.ndarray, t0: float, t1: float, fade_ms: float = 4.0) -> np.ndarray:
    i0 = max(0, int(round(t0 * SR)))
    i1 = min(len(raw), int(round(t1 * SR)))
    seg = raw[i0:i1].copy()
    fn = int(round((fade_ms / 1000.0) * SR))
    seg = raised_cosine_fade_in(seg, fn)
    seg = raised_cosine_fade_out(seg, fn)
    return seg


def find_zero_crossing_trough(raw: np.ndarray, t_lo: float, t_hi: float) -> int:
    """Find minimum 5ms RMS trough in [t_lo, t_hi], then snap to nearest positive zero-crossing."""
    mono = raw.mean(axis=1)
    i_lo = int(round(t_lo * SR))
    i_hi = int(round(t_hi * SR))
    win = int(round(0.005 * SR))
    best_i = i_lo
    best_rms = 1e9
    step = int(round(0.001 * SR))
    for i in range(i_lo, max(i_lo + 1, i_hi - win), step):
        rms = float(np.sqrt(np.mean(mono[i : i + win] ** 2)))
        if rms < best_rms:
            best_rms = rms
            best_i = i + win // 2
    # Search +/- 8ms around trough center for positive-going zero crossing
    sr_lo = max(1, best_i - int(0.008 * SR))
    sr_hi = min(len(mono) - 1, best_i + int(0.008 * SR))
    candidates = []
    for k in range(sr_lo, sr_hi):
        if mono[k - 1] <= 0.0 and mono[k] >= 0.0:
            candidates.append(k)
    if candidates:
        z = min(candidates, key=lambda k: abs(k - best_i))
    else:
        z = int(sr_lo + np.argmin(np.abs(mono[sr_lo:sr_hi])))
    print(f"  [r/v split] trough={best_i/SR:.4f}s (rms={best_rms:.6f}), zero_crossing={z/SR:.4f}s (sample={mono[z]:.6f})")
    return z


def split_star_verse(cue: np.ndarray, cue_start_s: float, raw_full: np.ndarray) -> tuple[np.ndarray, dict[str, Any]]:
    """Split 'Star' and 'Verse' inside Cue 11 and insert 110ms clean room tone."""
    t_lo = 62.18 - cue_start_s
    t_hi = 62.28 - cue_start_s
    z = find_zero_crossing_trough(cue, t_lo, t_hi)

    # Sample clean room tone from quietest floor stretch [61.60s, 61.78s] of raw recording
    rt_src = raw_full[int(61.60 * SR) : int(61.78 * SR)].copy()
    n_room = int(round(0.110 * SR))
    room = rt_src[:n_room].copy()
    room = raised_cosine_fade_in(room, int(0.004 * SR))
    room = raised_cosine_fade_out(room, int(0.004 * SR))

    head = raised_cosine_fade_out(cue[:z], int(0.008 * SR))
    tail = raised_cosine_fade_in(cue[z:], int(0.006 * SR))

    delta_head = float(np.max(np.abs(head[-1] - room[0])))
    delta_tail = float(np.max(np.abs(room[-1] - tail[0])))
    print(f"  [r/v split] inserted 110ms room tone | boundary deltas: head={delta_head:.6f}, tail={delta_tail:.6f}")
    assert delta_head < 0.01 and delta_tail < 0.01, f"Boundary click risk: {delta_head}, {delta_tail}"

    joined = np.concatenate([head, room, tail], axis=0)
    info = {
        "original_split_s": round(cue_start_s + z / SR, 4),
        "inserted_room_tone_ms": 110,
        "boundary_delta_head": round(delta_head, 6),
        "boundary_delta_tail": round(delta_tail, 6),
    }
    return joined, info


def to_16k_mono(audio_path: Path) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(audio_path), "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1"]
    )
    return np.frombuffer(raw, dtype=np.float32)


def main() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    PUB_AUDIO.mkdir(parents=True, exist_ok=True)
    CONTRACTS_DIR.mkdir(parents=True, exist_ok=True)

    print("=== 1. Decoding sampleaudio1.mp3 -> 48kHz stereo PCM s16le (zero stretch) ===")
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(SRC_MP3),
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            str(TMP_RAW),
        ],
        check=True,
    )
    raw, sr = sf.read(str(TMP_RAW), dtype="float32", always_2d=True)
    assert sr == SR
    print(f"  Source decoded: {len(raw)} samples ({len(raw)/SR:.3f}s), {raw.shape[1]}ch @ {sr}Hz")

    # Exact scene boundaries (69.65s total = 4179 frames @ 60fps)
    total_s = 69.65
    total_frames = int(round(total_s * FPS))
    total_s = total_frames / FPS
    scene_defs = [
        {"index": 1, "id": "scene1_hook", "label": "Hook", "start_s": 0.0, "end_s": 11.15,
         "text": "Your music hits like a live show. So why are your lyrics stuck in a dead white box? Meet Verse. Music turned into motion, right on your desktop."},
        {"index": 2, "id": "scene2_notch_glass", "label": "Dynamic Notch & Liquid Glass", "start_s": 11.15, "end_s": 22.85,
         "text": "Up top, a notch that breathes with your queue. Quiet while you work, alive the second a track drops. Real liquid glass, bending light straight off your cursor."},
        {"index": 3, "id": "scene3_kinetic_beat", "label": "Kinetic Worlds & Beat Reaction", "start_s": 22.85, "end_s": 41.15,
         "text": "One tap unlocks ten kinetic worlds. Live terminal code, drifting star maps, even a scrolling text thread, all locked to the beat. Words float click-through over your code. And when the kick lands, your whole screen feels it."},
        {"index": 4, "id": "scene4_standby_studio", "label": "StandBy Deck & Studio", "start_s": 41.15, "end_s": 54.05,
         "text": "Step away, tap B, and your monitor becomes a StandBy deck with spinning vinyl locked to the second. Open Verse Studio to dial in every shade, font, and millisecond of sync."},
        {"index": 5, "id": "scene5_tech_stack", "label": "Simplified Tech Stack", "start_s": 54.05, "end_s": 61.15,
         "text": "Native speed, instant sync, zero CPU on pause. Just pure sound turned into light."},
        {"index": 6, "id": "scene6_outro", "label": "Outro & CTA", "start_s": 61.15, "end_s": total_s,
         "text": "Free, open source, built for people who actually feel their music. Star Verse, on GitHub."},
    ]

    # (label, src_start, src_end, dst_start, is_cue11)
    placements: list[tuple[str, float, float, float, bool]] = [
        ("cue01_hook",        0.000,  5.790,  0.000, False),
        ("cue02_meet_verse",  6.380, 10.960,  6.100, False),
        ("cue03_notch",      11.440, 18.230, 11.250, False),
        ("cue04_glass",      18.880, 22.570, 18.550, False),
        ("cue05_ten_worlds", 23.200, 25.850, 22.950, False),
        ("cue06a_terminal",  26.250, 27.560, 27.450, False),
        ("cue06b_starmap",   27.680, 28.970, 29.650, False),
        ("cue06c_messages",  29.200, 32.280, 31.800, False),
        ("cue07_clickthru",  32.680, 37.980, 35.350, False),
        ("cue08_standby",    38.450, 44.720, 41.250, False),
        ("cue09a_shade",     45.150, 47.880, 47.720, False),
        ("cue09b_font",      47.880, 48.410, 50.830, False),
        ("cue09c_sync",      48.410, 49.900, 51.740, False),
        ("cue10_stack",      50.250, 56.530, 54.150, False),
        ("cue11_outro",      56.920, 63.660, 61.250, True),
    ]

    print("=== 2. Placing 11 natural speech cues on 48kHz stereo timeline (zero stretch) ===")
    timeline = np.zeros((int(round(total_s * SR)), 2), dtype=np.float32)
    speech_intervals: list[list[float]] = []
    split_info: dict[str, Any] = {}
    prev_end = -1.0

    for label, s0, s1, d0, is_c11 in placements:
        seg = slice_cue(raw, s0, s1, fade_ms=4.0)
        if is_c11:
            seg, split_info = split_star_verse(seg, s0, raw)
        dur = len(seg) / SR
        d1 = d0 + dur
        assert d0 >= prev_end - 0.002, f"Overlap at {label}: {d0:.3f} < {prev_end:.3f}"
        prev_end = d1
        i0 = int(round(d0 * SR))
        i1 = min(len(timeline), i0 + len(seg))
        timeline[i0:i1] += seg[: i1 - i0]
        speech_intervals.append([round(d0, 3), round(d1, 3)])
        print(f"  {label:18s} | src [{s0:6.3f}, {s1:6.3f}] -> dst [{d0:6.3f}, {d1:6.3f}] ({dur:.3f}s)")

    sf.write(str(TMP_POLISHED), timeline, SR, subtype="PCM_16")

    print("=== 3. Gentle 80Hz high-pass + 2-pass loudnorm (-14.0 LUFS / -1.5 dBTP) ===")
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(TMP_POLISHED),
            "-af", "highpass=f=80",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s24le",
            str(TMP_HP),
        ],
        check=True,
    )
    p1 = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-i", str(TMP_HP), "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=7.0:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    js = json.loads(p1.stderr[p1.stderr.rfind("{") : p1.stderr.rfind("}") + 1])
    af2 = (
        f"loudnorm=I=-14.0:TP=-1.5:LRA=7.0:"
        f"measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
        f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:"
        f"offset={js['target_offset']}:linear=true"
    )
    pub_vo = PUB_AUDIO / "voiceover_elevenlabs.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(TMP_HP),
            "-af", af2,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            str(pub_vo),
        ],
        check=True,
    )
    print(f"  Wrote {pub_vo} ({pub_vo.stat().st_size / 1024:.0f} KB, 48kHz stereo pcm_s16le)")

    print("=== 4. Verifying word-level timestamps via faster-whisper small.en ===")
    audio16 = to_16k_mono(pub_vo)
    whisper = WhisperModel("small.en", device="cpu", compute_type="int8")
    segments, _ = whisper.transcribe(audio16, language="en", beam_size=5, word_timestamps=True)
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
    print(f"  TRANSCRIPT:\n  {full_tx}\n")
    tail_words = [w for w in all_words if w["start_s"] >= 66.0]
    print("  OUTRO TAIL WORDS:", tail_words)

    scenes_out: list[dict[str, Any]] = []
    for sc in scene_defs:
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

    timings = {
        "voice_engine": "elevenlabs/sampleaudio1.mp3",
        "kinetic_pronunciation": "kinetic",
        "fps": FPS,
        "sample_rate": SR,
        "total_duration_s": round(total_s, 4),
        "total_frames": total_frames,
        "star_verse_split": split_info,
        "whisper_transcript": full_tx,
        "scenes": scenes_out,
    }
    (CONTRACTS_DIR / "vo-timings.json").write_text(json.dumps(timings, indent=2))
    (AUDIO_DIR / "speech-intervals.json").write_text(json.dumps({"speech_intervals": speech_intervals}, indent=2))

    print("\n=== ELEVENLABS ALIGNED SCENE MAP ===")
    for sc in scenes_out:
        print(f"  S{sc['index']} {sc['id']:22s} | {sc['start_s']:6.2f}s -> {sc['end_s']:6.2f}s ({sc['end_s'] - sc['start_s']:5.2f}s) | f[{sc['start_frame']:4d}, {sc['end_frame']:4d}) ({sc['duration_frames']:4d}f)")
    print(f"TOTAL: {total_s:.3f}s / {total_frames} frames @ {FPS}fps")


if __name__ == "__main__":
    main()
