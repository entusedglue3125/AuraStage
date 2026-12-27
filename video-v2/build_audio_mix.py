#!/usr/bin/env python3
"""
Phase 6 Audio Mix: Combine mastered Kokoro human VO (-14 LUFS), a restrained warm
ambient obsidian sub-pulse bed (-22 dB, zero chiptune/lasers), and real repo .ogg
key-click SFX (-16 dB) locked strictly to vo-timings.json timestamps.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

SR = 48000


def load_sfx(path: Path) -> np.ndarray:
    y, _ = librosa.load(str(path), sr=SR, mono=False)
    if y.ndim == 1:
        y = np.stack([y, y], axis=0)
    return y.T.astype(np.float64)


def add_at(buf: np.ndarray, t_sec: float, clip: np.ndarray, gain_db: float) -> None:
    gain = 10.0 ** (gain_db / 20.0)
    idx = int(round(t_sec * SR))
    if idx >= buf.shape[0] or idx + clip.shape[0] <= 0:
        return
    src0 = max(0, -idx)
    dst0 = max(0, idx)
    n = min(clip.shape[0] - src0, buf.shape[0] - dst0)
    if n > 0:
        buf[dst0 : dst0 + n] += clip[src0 : src0 + n] * gain


def synth_glass_shimmer(dur: float = 0.65) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.8 * np.exp(-t * 3.2)
    s = (
        0.50 * np.sin(2 * np.pi * 1046.5 * t)
        + 0.32 * np.sin(2 * np.pi * 1567.98 * t + 0.4)
        + 0.22 * np.sin(2 * np.pi * 2093.0 * t + 1.1)
    ) * env
    return np.stack([s * 0.95, s * 1.05], axis=1)


def synth_vinyl_needle(dur: float = 0.09) -> np.ndarray:
    rng = np.random.default_rng(7)
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    thump = np.sin(2 * np.pi * 115.0 * t) * np.exp(-t * 65.0) * 0.65
    crackle = rng.standard_normal(len(t)) * np.exp(-t * 90.0) * 0.25
    sig = thump + crackle
    return np.stack([sig, sig], axis=1)


def build_warm_ambient_bed(total_dur: float, bmap: dict) -> np.ndarray:
    n = int(round(total_dur * SR))
    t = np.linspace(0, total_dur, n, endpoint=False)

    # Restrained warm obsidian sub-pulse (55 Hz A1 + 82.4 Hz E2 + subtle 110 Hz A2 breath)
    # Slow 120 BPM (2 Hz) gentle warm sub pulse — strictly zero chiptune/arps!
    sub_pulse = 0.58 + 0.42 * (0.5 + 0.5 * np.sin(2 * np.pi * 2.0 * t - np.pi / 2)) ** 2
    sub = 0.60 * np.sin(2 * np.pi * 55.0 * t) * sub_pulse
    fifth = 0.24 * np.sin(2 * np.pi * 82.41 * t + 0.25 * np.sin(0.35 * t))
    warm_air_l = 0.14 * np.sin(2 * np.pi * 110.0 * t + 0.15) + 0.08 * np.sin(2 * np.pi * 164.81 * t)
    warm_air_r = 0.14 * np.sin(2 * np.pi * 110.3 * t) + 0.08 * np.sin(2 * np.pi * 164.5 * t + 0.4)

    # Section-aware tone envelope:
    # - Beat 1 Hook: quiet tension
    # - Beat 2 Reveal & Beat 9 Outro: slight warm swell (+2 dB)
    # - Beat 8 Under the Hood: low-pass mood (roll off upper harmonics so only deep sub stays)
    b2_start = bmap["beat2_reveal"]["scene_start_s"]
    b8_start = bmap["beat8_underhood"]["scene_start_s"]
    b9_start = bmap["beat9_outro"]["scene_start_s"]

    upper_mix = np.ones(n, dtype=np.float64)
    upper_mix[(t >= b8_start) & (t < b9_start)] = 0.22
    upper_mix[t < b2_start] = 0.35

    gain_env = np.ones(n, dtype=np.float64)
    gain_env[t < b2_start] = 0.72
    gain_env[(t >= b2_start) & (t < b2_start + 2.5)] = 1.25
    gain_env[t >= b9_start] = 1.22

    # Smooth fade in/out
    fade_in = np.minimum(1.0, t / 0.6)
    fade_out = np.minimum(1.0, np.maximum(0.0, (total_dur - t) / 1.5))

    l = (sub + (fifth + warm_air_l) * upper_mix) * gain_env * fade_in * fade_out
    r = (sub + (fifth + warm_air_r) * upper_mix) * gain_env * fade_in * fade_out
    bed = np.stack([l, r], axis=1)

    # Normalize bed to -22 dBFS RMS so it sits cleanly underneath -14 LUFS voiceover
    rms = np.sqrt(np.mean(bed ** 2)) + 1e-9
    target_rms = 10.0 ** (-22.0 / 20.0)
    return bed * (target_rms / rms)


def main() -> None:
    root = Path(__file__).resolve().parent
    timings = json.loads((root / "vo-timings.json").read_text(encoding="utf-8"))
    total_dur = float(timings["total_duration_s"])
    bmap = {b["id"]: b for b in timings["beats"]}

    vo, sr_vo = sf.read(str(root / "assets" / "audio" / "vo-master.wav"))
    assert sr_vo == SR
    n_samples = len(vo)
    mix = vo.astype(np.float64).copy()

    # Add restrained warm ambient bed (-22 dB, ducked slightly under active speech)
    bed = build_warm_ambient_bed(n_samples / SR, bmap)[:n_samples]
    vo_env = np.abs(vo.mean(axis=1))
    # Smooth speech detector for gentle -3dB ducking on the bed
    win = int(SR * 0.12)
    kernel = np.ones(win) / win
    smooth_env = np.convolve(vo_env, kernel, mode="same")
    duck = np.where(smooth_env > 0.025, 0.74, 1.0)
    mix += bed * duck[:, None]

    # Load real repo .ogg key sounds!
    sfx_dir = root / "assets" / "sfx"
    k1 = load_sfx(sfx_dir / "office-key-1.ogg")
    k2 = load_sfx(sfx_dir / "office-key-2.ogg")
    k3 = load_sfx(sfx_dir / "office-key-3.ogg")
    kr = load_sfx(sfx_dir / "retro-key-down.ogg")
    shimmer = synth_glass_shimmer()
    needle = synth_vinyl_needle()

    def find_word(beat_id: str, needle_str: str, fallback_offset: float) -> float:
        b = bmap[beat_id]
        for w in b["words"]:
            if needle_str.lower() in w["word"].lower():
                return float(w["abs_start_s"])
        return float(b["scene_start_s"] + fallback_offset)

    # Exact SFX placements locked to vo-timings.json (-16 dB for real repo key clicks)
    sfx_events = [
        (find_word("beat1_hook", "snapped", 3.6), kr, -14.5),
        (find_word("beat3_notch_glass", "glass", 7.5), shimmer, -18.5),
        # Beat 4: 6 real hotkey presses (1, 5, 6, 8, 9, 0)
        (find_word("beat4_engines", "Big", 4.6), k1, -16.0),
        (find_word("beat4_engines", "code", 5.6), k2, -16.0),
        (find_word("beat4_engines", "perspective", 7.2), k3, -16.0),
        (find_word("beat4_engines", "branches", 9.0), k1, -16.0),
        (find_word("beat4_engines", "star", 9.6), k2, -16.0),
        (find_word("beat4_engines", "iMessage", 11.3), kr, -15.0),
        # Beat 5: Click-through + Hit M + presets
        (find_word("beat5_clickthrough", "click-through", 2.4), k1, -17.0),
        (find_word("beat5_clickthrough", "M,", 4.6), kr, -15.5),
        (find_word("beat5_clickthrough", "preset", 5.6), k2, -16.5),
        # Beat 6: Tap B + vinyl needle drop on turntable
        (find_word("beat6_standby", "tap", 1.2), kr, -15.5),
        (find_word("beat6_standby", "tonearm", 6.2), needle, -15.0),
        # Beat 7: Studio nudge click
        (find_word("beat7_studio", "Nudge", 8.1), k3, -16.5),
        # Beat 8: Hit pause key click
        (find_word("beat8_underhood", "pause", 15.4), kr, -15.5),
    ]

    for t_s, clip, db in sfx_events:
        add_at(mix, t_s, clip, db)

    # Soft transparent brickwall protection (zero clipping!)
    peak = float(np.max(np.abs(mix)))
    if peak > 0.92:
        mix = np.tanh(mix / peak * 1.05) * 0.90

    out_wav = root / "assets" / "audio" / "mix-master.wav"
    sf.write(str(out_wav), mix.astype(np.float32), SR, subtype="PCM_16")
    print(f"Mixed master audio -> {out_wav} ({n_samples/SR:.2f}s, peak={float(np.max(np.abs(mix))):.3f}, {len(sfx_events)} SFX cues)")


if __name__ == "__main__":
    main()
