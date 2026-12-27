#!/usr/bin/env python3
"""Generate, silence-tighten, calibrate, and Whisper-verify Verse v3 VO beats."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from kokoro_onnx import Kokoro

MODEL_PATH = Path("/home/chakradhar/motion-tools/kokoro/kokoro-v1.0.onnx")
VOICES_PATH = Path("/home/chakradhar/motion-tools/kokoro/voices-v1.0.bin")
BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v3")
BEATS_RAW_DIR = BASE_DIR / "audio" / "beats_raw"
BEATS_DIR = BASE_DIR / "audio" / "beats"
AUDIO_DIR = BASE_DIR / "audio"
PUBLIC_AUDIO_DIR = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"

FPS = 60

BEATS: list[dict[str, Any]] = [
    {
        "index": 1,
        "id": "beat1_hook",
        "label": "Hook",
        "display_text": "You're still alt-tabbing to a boring white box just to read one lyric line? ... Yeah, I snapped and built this instead.",
        "tts_text": "You're still alt-tabbing to a boring white box just to read one lyric line? ... Yeah, I snapped and built this instead.",
    },
    {
        "index": 2,
        "id": "beat2_reveal",
        "label": "Reveal",
        "display_text": "Meet Verse. It turns Linux and Windows into an audio-reactive lyric stage, a Dynamic Island HUD, and a fullscreen StandBy deck—all running right on top of your desktop.",
        "tts_text": "Meet Verse. It turns Linux and Windows into an audio-reactive lyric stage, a die-nam-ik Island HUD, and a fullscreen StandBy deck—all running right on top of your desktop.",
    },
    {
        "index": 3,
        "id": "beat3_notch_glass",
        "label": "Notch & Liquid Glass",
        "display_text": "First: the notch. It hugs the top bezel, peeks on track changes, and expands into playback, lyrics, and live weather with zero API key. Wait—look at that glass shader. Real optical refraction, chromatic edges, and lighting that literally follows your cursor.",
        "tts_text": "First: the notch. It hugs the top bezel, peeks on track changes, and expands into playback, lyrics, and live weather with zero API key. Wait—look at that glass shader. Real optical refraction, kro-mat-ick edges, and lighting that literally follows your cursor.",
    },
    {
        "index": 4,
        "id": "beat4_engines",
        "label": "Kinetic Engines",
        "display_text": "Bored of static scrolling text? Hit keys one through zero. You get eleven kinetic engines—Big Words, a live-typing code block with a red cursor, a 3D perspective word wall, self-drawing spline branches, a star map—and yes, an actual iMessage thread. It even ditches the album colors to stay true blue.",
        "tts_text": "Bored of stat-ik scrolling text? Hit keys one through zero. You get eleven ki-net-ik engines—Big Words, a live-typing code block with a red cursor, a 3D perspective word wall, self-drawing spline branches, a star map—and yes, an actual iMessage thread. It even ditches the album colors to stay true blue.",
    },
    {
        "index": 5,
        "id": "beat5_clickthrough",
        "label": "Click-Through & Edit Mode",
        "display_text": "Every lyric floats right over your code editor and stays totally click-through. Need it bigger? Hit M, drag a corner, pick a preset, done. And the whole monitor bezel breathes with the kick drum.",
        "tts_text": "Every lyric floats right over your code editor and stays totally click-through. Need it bigger? Hit M, drag a corner, pick a preset, done. And the whole monitor bezel breathes with the kick drum.",
    },
    {
        "index": 6,
        "id": "beat6_standby",
        "label": "StandBy Mode",
        "display_text": "Step away from the keyboard, tap B, and boom—StandBy mode. Big Cover, Vinyl Sleeve, Split Lyrics… and a full turntable where the tonearm drops when you press play and the vinyl spins synced to your track position.",
        "tts_text": "Step away from the keyboard, tap B, and boom—StandBy mode. Big Cover, Vinyl Sleeve, Split Lyrics… and a full turntable where the tonearm drops when you press play and the vinyl spins synced to your track position.",
    },
    {
        "index": 7,
        "id": "beat7_studio",
        "label": "Verse Studio",
        "display_text": "Open Verse Studio and it runs a built-in looping demo track even when nothing's playing—so tweaking fonts, monitors, and colors is instant. And if one song's lyrics are slightly off-beat? Nudge the per-song sync slider up to two seconds. It auto-resets on the next track.",
        "tts_text": "Open Verse Studio and it runs a built-in looping demo track even when nothing's playing—so tweaking fonts, monitors, and colors is instant. And if one song's lyrics are slightly off-beat? Nudge the per-song sync slider up to two seconds. It auto resets on the next track.",
    },
    {
        "index": 8,
        "id": "beat8_underhood",
        "label": "Under the Hood",
        "display_text": "Here's the nerd flex. A native Rust and Tokio daemon handles media, lyrics, and audio—talking over a locked-down Unix socket to a thin React 19 UI inside GTK4 on Linux or Electron on Windows. Every overlay window syncs in under a millisecond via BroadcastChannel. And when you hit pause? PipeWire and WASAPI loopback shut right down. Zero idle CPU. Zero mic access. Just raw IIR bandpass filters driving the bass glow.",
        "tts_text": "Here's the nerd flex. A native Rust and Tokio day-mun handles media, lyrics, and audio—talking over a locked-down Unix socket to a thin React 19 UI inside G-T-K four on Linux or Electron on Windows... Every overlay window syncs in under a millisecond, via BroadcastChannel. And when you hit pause? PipeWire and wah-sah-pee loopback, shut right down. Zero idle CPU. Zero mic access. Just raw I-I-R band pass filters driving the bass glow.",
    },
    {
        "index": 9,
        "id": "beat9_outro",
        "label": "Outro",
        "display_text": "Verse is free and open-source on Linux and Windows. Star the repo on GitHub—and make your desktop feel alive.",
        "tts_text": "Verse is free and open-source on Linux and Windows. Star the repo on GitHub—and make your desktop feel alive.",
    },
]


def trim_and_tighten(
    audio: np.ndarray,
    sr: int,
    edge_thresh_db: float = -58.0,
    edge_pad_ms: float = 40.0,
    internal_thresh_db: float = -48.0,
    max_internal_ms: float = 220.0,
    target_internal_ms: float = 145.0,
    crossfade_ms: float = 8.0,
) -> np.ndarray:
    """Trim dead silence at edges (<=40ms pad to protect plosives) and compress long internal pauses (>220ms -> 145ms)."""
    x = np.asarray(audio, dtype=np.float32).flatten()
    if x.size == 0:
        return x

    peak = float(np.max(np.abs(x)))
    if peak < 1e-6:
        return x

    # Frame-level RMS for stable silence detection (10ms window, 5ms hop)
    win = max(1, int(sr * 0.010))
    hop = max(1, int(sr * 0.005))
    n_frames = max(1, (len(x) - win) // hop + 1)
    rms = np.empty(n_frames, dtype=np.float32)
    for i in range(n_frames):
        seg = x[i * hop : i * hop + win]
        rms[i] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
    rms_db = 20.0 * np.log10(np.maximum(rms, 1e-9) / peak)

    # 1. Edge trim
    edge_active = np.where(rms_db > edge_thresh_db)[0]
    if edge_active.size == 0:
        return x
    pad_samples = int(sr * (edge_pad_ms / 1000.0))
    start_s = max(0, int(edge_active[0] * hop) - pad_samples)
    end_s = min(len(x), int(edge_active[-1] * hop + win) + pad_samples)
    x = x[start_s:end_s]

    # 2. Tighten internal silences > max_internal_ms down to target_internal_ms
    n_frames = max(1, (len(x) - win) // hop + 1)
    rms = np.empty(n_frames, dtype=np.float32)
    for i in range(n_frames):
        seg = x[i * hop : i * hop + win]
        rms[i] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
    rms_db = 20.0 * np.log10(np.maximum(rms, 1e-9) / peak)
    is_silent = rms_db <= internal_thresh_db

    max_len = int(sr * (max_internal_ms / 1000.0))
    target_len = int(sr * (target_internal_ms / 1000.0))
    fade_len = int(sr * (crossfade_ms / 1000.0))

    # Find contiguous silent sample runs
    runs: list[tuple[int, int]] = []
    i = 0
    while i < n_frames:
        if is_silent[i]:
            j = i
            while j < n_frames and is_silent[j]:
                j += 1
            s0 = i * hop
            s1 = min(len(x), j * hop + win)
            # Only compress strictly internal runs
            if s0 > pad_samples and s1 < len(x) - pad_samples and (s1 - s0) > max_len:
                runs.append((s0, s1))
            i = j
        else:
            i += 1

    if not runs:
        return x

    chunks: list[np.ndarray] = []
    cursor = 0
    for s0, s1 in runs:
        keep_left = int(round(target_len * 0.36))
        keep_right = target_len - keep_left
        cut_start = s0 + keep_left
        cut_end = s1 - keep_right
        if cut_end <= cut_start + fade_len:
            continue
        left_part = x[cursor : cut_start + fade_len]
        chunks.append(left_part)
        # Short crossfade overlap handled by attenuating cut boundary
        cursor = cut_end - fade_len

    # Stitch with smooth linear crossfades
    out = chunks[0].copy()
    for next_start_idx, next_chunk in enumerate(chunks[1:], start=1):
        ov = min(fade_len, len(out), len(next_chunk))
        if ov > 0:
            fade_out = np.linspace(1.0, 0.0, ov, dtype=np.float32)
            fade_in = np.linspace(0.0, 1.0, ov, dtype=np.float32)
            out[-ov:] = out[-ov:] * fade_out + next_chunk[:ov] * fade_in
            out = np.concatenate([out, next_chunk[ov:]])
        else:
            out = np.concatenate([out, next_chunk])

    tail = x[cursor:]
    ov = min(fade_len, len(out), len(tail))
    if ov > 0:
        fade_out = np.linspace(1.0, 0.0, ov, dtype=np.float32)
        fade_in = np.linspace(0.0, 1.0, ov, dtype=np.float32)
        out[-ov:] = out[-ov:] * fade_out + tail[:ov] * fade_in
        out = np.concatenate([out, tail[ov:]])
    else:
        out = np.concatenate([out, tail])

    # Tiny 3ms edge fades to avoid clicks
    ef = min(int(sr * 0.003), len(out) // 4)
    if ef > 1:
        out[:ef] *= np.linspace(0.0, 1.0, ef, dtype=np.float32)
        out[-ef:] *= np.linspace(1.0, 0.0, ef, dtype=np.float32)
    return out


def apply_atempo_wav(src: Path, dst: Path, atempo: float) -> None:
    if abs(atempo - 1.0) < 0.001:
        if src != dst:
            subprocess.run(["cp", "-f", str(src), str(dst)], check=True)
        return
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(src),
        "-filter:a", f"atempo={atempo:.5f}",
        "-c:a", "pcm_f32le",
        str(dst),
    ]
    subprocess.run(cmd, check=True)


def peak_db(x: np.ndarray) -> float:
    p = float(np.max(np.abs(x))) if x.size else 0.0
    if p < 1e-9:
        return -99.0
    return round(20.0 * float(np.log10(p)), 2)


def generate_raw_beats(
    kokoro: Kokoro,
    voice: str,
    speed: float,
    only_ids: set[str] | None = None,
) -> int:
    BEATS_RAW_DIR.mkdir(parents=True, exist_ok=True)
    BEATS_DIR.mkdir(parents=True, exist_ok=True)
    sr_out = 24000
    for beat in BEATS:
        bid = beat["id"]
        if only_ids and bid not in only_ids:
            continue
        raw_path = BEATS_RAW_DIR / f"{bid}.wav"
        text = beat["tts_text"]
        samples, sr = kokoro.create(text, voice=voice, speed=speed, lang="en-us")
        sr_out = sr
        samples = np.asarray(samples, dtype=np.float32)
        sf.write(raw_path, samples, sr, subtype="FLOAT")
        trimmed = trim_and_tighten(samples, sr)
        trim_path = BEATS_DIR / f"{bid}_trimmed.wav"
        sf.write(trim_path, trimmed, sr, subtype="FLOAT")
        print(
            f"[GEN] {bid}: raw={len(samples)/sr:.2f}s -> trimmed={len(trimmed)/sr:.2f}s peak={peak_db(trimmed):.2f}dB"
        )
    return sr_out


def build_concat_and_calibrate(
    inter_beat_gap_s: float = 0.16,
    tail_hold_s: float = 1.15,
    lead_in_s: float = 0.08,
    target_min_s: float = 74.0,
    target_max_s: float = 81.5,
    forced_atempo: float | None = None,
) -> tuple[float, list[dict[str, Any]], int]:
    """Calibrate atempo if needed and assemble voiceover-raw.wav at 48kHz."""
    sr_list = []
    trimmed_durs = []
    for beat in BEATS:
        p = BEATS_DIR / f"{beat['id']}_trimmed.wav"
        info = sf.info(p)
        sr_list.append(info.samplerate)
        trimmed_durs.append(info.duration)
    sr = sr_list[0]
    gaps_total = lead_in_s + inter_beat_gap_s * (len(BEATS) - 1) + tail_hold_s
    speech_total = sum(trimmed_durs)
    projected_total = speech_total + gaps_total
    print(f"[TIMING] speech={speech_total:.3f}s gaps={gaps_total:.3f}s projected={projected_total:.3f}s")

    if forced_atempo is not None:
        atempo = forced_atempo
    elif projected_total > target_max_s:
        target_speech = 82.3 - gaps_total
        atempo = speech_total / target_speech
        print(f"[TIMING] projected > {target_max_s}s -> applying atempo={atempo:.4f}")
        if atempo > 1.15:
            print(f"[WARN] atempo={atempo:.4f} exceeds 1.15! Increase Kokoro speed instead.")
    elif projected_total < target_min_s:
        atempo = 1.0
        print(f"[WARN] projected {projected_total:.3f}s < {target_min_s}s!")
    else:
        atempo = 1.0

    # Apply atempo (if != 1.0) and write final per-beat WAVs
    beat_meta: list[dict[str, Any]] = []
    parts: list[np.ndarray] = [np.zeros(int(round(lead_in_s * sr)), dtype=np.float32)]
    cursor_s = lead_in_s

    for idx, beat in enumerate(BEATS):
        src = BEATS_DIR / f"{beat['id']}_trimmed.wav"
        dst = BEATS_DIR / f"{beat['id']}.wav"
        apply_atempo_wav(src, dst, atempo)
        data, d_sr = sf.read(dst, dtype="float32")
        assert d_sr == sr
        dur_s = len(data) / sr

        vo_start_s = cursor_s
        vo_end_s = cursor_s + dur_s

        # Scene boundaries split the inter-beat gap symmetrically
        if idx == 0:
            scene_start_s = 0.0
        else:
            scene_start_s = vo_start_s - inter_beat_gap_s / 2.0

        if idx == len(BEATS) - 1:
            scene_end_s = vo_end_s + tail_hold_s
        else:
            scene_end_s = vo_end_s + inter_beat_gap_s / 2.0

        parts.append(data)
        cursor_s = vo_end_s
        if idx < len(BEATS) - 1:
            gap_n = int(round(inter_beat_gap_s * sr))
            parts.append(np.zeros(gap_n, dtype=np.float32))
            cursor_s += gap_n / sr
        else:
            tail_n = int(round(tail_hold_s * sr))
            parts.append(np.zeros(tail_n, dtype=np.float32))
            cursor_s += tail_n / sr

        beat_meta.append({
            **beat,
            "vo_start_s": round(vo_start_s, 4),
            "vo_duration_s": round(dur_s, 4),
            "scene_start_s": round(scene_start_s, 4),
            "scene_end_s": round(scene_end_s, 4),
            "scene_duration_s": round(scene_end_s - scene_start_s, 4),
            "peak_db": peak_db(data),
        })

    # Snap exact last scene_end_s to total audio length
    full = np.concatenate(parts)
    total_s = len(full) / sr
    beat_meta[-1]["scene_end_s"] = round(total_s, 4)
    beat_meta[-1]["scene_duration_s"] = round(total_s - beat_meta[-1]["scene_start_s"], 4)

    # Ensure contiguous frame boundaries across scenes
    total_frames = int(round(total_s * FPS))
    prev_end_frame = 0
    for idx, bm in enumerate(beat_meta):
        bm["start_frame"] = prev_end_frame
        if idx == len(beat_meta) - 1:
            bm["end_frame"] = total_frames
        else:
            bm["end_frame"] = int(round(bm["scene_end_s"] * FPS))
        prev_end_frame = bm["end_frame"]

    raw_master = AUDIO_DIR / "voiceover-concat-raw.wav"
    sf.write(raw_master, full, sr, subtype="FLOAT")
    print(f"[MASTER] Concatenated raw VO: {total_s:.3f}s ({total_frames} frames @ {FPS}fps) atempo={atempo:.4f}")
    return atempo, beat_meta, sr


def master_voiceover(src: Path, dst: Path) -> dict[str, Any]:
    """Master VO with 80Hz HPF, gentle de-ess, warm vocal compression, and 2-pass loudnorm (-14 LUFS / -1.5 dBTP)."""
    base_chain = (
        "highpass=f=80:poles=2,"
        "equalizer=f=220:width_type=q:width=1.2:g=1.4,"
        "equalizer=f=3200:width_type=q:width=1.6:g=1.0,"
        "equalizer=f=6900:width_type=q:width=2.0:g=-2.8,"
        "highshelf=f=9500:g=-1.2,"
        "acompressor=threshold=-20dB:ratio=3.0:attack=6:release=90:makeup=2.2dB:knee=4"
    )
    # Pass 1: measure loudnorm stats
    p1 = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner",
            "-i", str(src),
            "-af", f"{base_chain},loudnorm=I=-14.0:TP=-1.5:LRA=9.0:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stderr = p1.stderr
    j_start = stderr.rfind("{")
    j_end = stderr.rfind("}")
    stats = json.loads(stderr[j_start : j_end + 1])
    print("[LOUDNORM P1]", stats)

    ln_filter = (
        f"{base_chain},"
        f"loudnorm=I=-14.0:TP=-1.5:LRA=9.0:"
        f"measured_I={stats['input_i']}:"
        f"measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:"
        f"measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:"
        f"linear=true:print_format=json"
    )
    # Pass 2: render 48kHz stereo PCM 24-bit (or 16-bit) WAV
    p2 = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner",
            "-i", str(src),
            "-af", ln_filter,
            "-ar", "48000",
            "-ac", "2",
            "-c:a", "pcm_s24le",
            str(dst),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    # Verify final integrated LUFS & max_volume
    vol = measure_audio(dst)
    print(f"[VO MASTER] {dst.name}: LUFS={vol['input_i']} TP={vol['input_tp']} max_vol={vol['max_volume_db']}dB dur={vol['duration_s']:.3f}s")
    return vol


def measure_audio(path: Path) -> dict[str, Any]:
    p_ln = subprocess.run(
        [
            "ffmpeg", "-hide_banner",
            "-i", str(path),
            "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=11.0:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    st = p_ln.stderr
    ln = json.loads(st[st.rfind("{") : st.rfind("}") + 1])

    p_vd = subprocess.run(
        [
            "ffmpeg", "-hide_banner",
            "-i", str(path),
            "-af", "volumedetect",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    max_vol = None
    mean_vol = None
    for line in p_vd.stderr.splitlines():
        if "max_volume:" in line:
            max_vol = float(line.split("max_volume:")[1].strip().split()[0])
        if "mean_volume:" in line:
            mean_vol = float(line.split("mean_volume:")[1].strip().split()[0])

    info = sf.info(path)
    return {
        "duration_s": round(info.duration, 4),
        "samplerate": info.samplerate,
        "channels": info.channels,
        "input_i": float(ln["input_i"]),
        "input_tp": float(ln["input_tp"]),
        "input_lra": float(ln["input_lra"]),
        "max_volume_db": max_vol,
        "mean_volume_db": mean_vol,
    }


def load_16k_mono(path: Path) -> np.ndarray:
    """Load WAV via soundfile and resample to 16kHz mono float32 (bypasses PyAV)."""
    from scipy.signal import resample_poly
    import math

    audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
    mono = audio.mean(axis=1)
    if sr != 16000:
        g = math.gcd(sr, 16000)
        mono = resample_poly(mono, 16000 // g, sr // g).astype(np.float32)
    return mono


def whisper_verify(
    beat_meta: list[dict[str, Any]],
    master_wav: Path,
    voice: str,
    speed: float,
    atempo: float,
) -> dict[str, Any]:
    print("[WHISPER] Loading faster-whisper small.en (int8, cpu)...")
    model = WhisperModel("small.en", device="cpu", compute_type="int8")

    # 1. Verify each individual beat WAV
    print("\n=== WHISPER PER-BEAT VERIFICATION ===")
    for bm in beat_meta:
        bpath = BEATS_DIR / f"{bm['id']}.wav"
        segs, _ = model.transcribe(
            load_16k_mono(bpath),
            language="en",
            word_timestamps=True,
            beam_size=5,
            vad_filter=False,
        )
        texts = []
        words_out = []
        for s in segs:
            texts.append(s.text.strip())
            if s.words:
                for w in s.words:
                    wt = w.word.strip()
                    if not wt:
                        continue
                    ls = round(float(w.start), 4)
                    le = round(float(w.end), 4)
                    ab_s = round(bm["vo_start_s"] + ls, 4)
                    ab_e = round(bm["vo_start_s"] + le, 4)
                    words_out.append({
                        "word": wt,
                        "abs_start_s": ab_s,
                        "abs_end_s": ab_e,
                        "local_start_s": ls,
                        "local_end_s": le,
                        "frame": int(round(ab_s * FPS)),
                    })
        transcript = " ".join(texts).strip()
        bm["whisper_transcript"] = transcript
        bm["words"] = words_out
        print(f"Beat {bm['index']} ({bm['id']}) [{bm['start_frame']}-{bm['end_frame']}]:")
        print(f"  EXP: {bm['display_text']}")
        print(f"  STT: {transcript}")

    # 2. Verify full voiceover-master.wav
    print("\n=== WHISPER FULL MASTER VERIFICATION ===")
    segs, _ = model.transcribe(
        load_16k_mono(master_wav),
        language="en",
        word_timestamps=True,
        beam_size=5,
        vad_filter=False,
    )
    full_texts = []
    full_words = []
    for s in segs:
        full_texts.append(s.text.strip())
        if s.words:
            for w in s.words:
                wt = w.word.strip()
                if wt:
                    full_words.append({
                        "word": wt,
                        "start": round(float(w.start), 4),
                        "end": round(float(w.end), 4),
                        "frame": int(round(float(w.start) * FPS)),
                    })
    full_transcript = " ".join(full_texts).strip()
    print("FULL MASTER STT:", full_transcript)

    info = sf.info(master_wav)
    total_duration_s = round(info.duration, 4)
    total_frames = int(round(total_duration_s * FPS))

    # Align final beat end_frame/scene_end_s with actual mastered WAV duration
    beat_meta[-1]["scene_end_s"] = total_duration_s
    beat_meta[-1]["scene_duration_s"] = round(total_duration_s - beat_meta[-1]["scene_start_s"], 4)
    beat_meta[-1]["end_frame"] = total_frames

    payload = {
        "voice_engine": "kokoro-onnx v1.0",
        "voice_name": voice,
        "speed": round(speed, 4),
        "atempo": round(atempo, 4),
        "effective_speed": round(speed * atempo, 4),
        "fps": FPS,
        "total_duration_s": total_duration_s,
        "total_frames": total_frames,
        "master_whisper_transcript": full_transcript,
        "master_whisper_word_count": len(full_words),
        "beats": beat_meta,
    }

    CONTRACTS_DIR.mkdir(parents=True, exist_ok=True)
    out_json = CONTRACTS_DIR / "vo-timings.json"
    out_json.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"\n[SAVED] {out_json} ({total_duration_s:.3f}s / {total_frames} frames)")
    return payload


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--voice", default="af_heart")
    parser.add_argument("--speed", type=float, default=1.35)
    parser.add_argument("--gap", type=float, default=0.16)
    parser.add_argument("--tail", type=float, default=1.15)
    parser.add_argument("--lead", type=float, default=0.08)
    parser.add_argument("--atempo", type=float, default=None)
    parser.add_argument("--only", type=str, default="", help="Comma-separated beat IDs to regenerate")
    parser.add_argument("--skip-gen", action="store_true")
    parser.add_argument("--override-tts", type=str, default="", help="JSON dict of beat_id -> new tts_text")
    args = parser.parse_args()

    if args.override_tts:
        overrides = json.loads(args.override_tts)
        for b in BEATS:
            if b["id"] in overrides:
                b["tts_text"] = overrides[b["id"]]

    if not args.skip_gen:
        only_ids = {s.strip() for s in args.only.split(",") if s.strip()} or None
        kokoro = Kokoro(str(MODEL_PATH), str(VOICES_PATH))
        generate_raw_beats(kokoro, args.voice, args.speed, only_ids=only_ids)

    atempo, beat_meta, _ = build_concat_and_calibrate(
        inter_beat_gap_s=args.gap,
        tail_hold_s=args.tail,
        lead_in_s=args.lead,
        forced_atempo=args.atempo,
    )
    raw_master = AUDIO_DIR / "voiceover-concat-raw.wav"
    master_wav = AUDIO_DIR / "voiceover-master.wav"
    vol = master_voiceover(raw_master, master_wav)
    PUBLIC_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    subprocess.run(["cp", "-f", str(master_wav), str(PUBLIC_AUDIO_DIR / "voiceover-master.wav")], check=True)
    payload = whisper_verify(beat_meta, master_wav, args.voice, args.speed, atempo)
    payload["vo_master_metrics"] = vol
    (CONTRACTS_DIR / "vo-timings.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
