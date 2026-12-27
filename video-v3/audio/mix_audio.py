#!/usr/bin/env python3
"""Synthesize warm minimalist analog music bed, layer repo .ogg SFX locked to VO words, and master mix-master.wav."""

from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from scipy import signal

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v3")
AUDIO_DIR = BASE_DIR / "audio"
PUBLIC_AUDIO_DIR = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"
SOUNDS_DIR = Path("/home/chakradhar/Downloads/lyrics/assets/sounds")

SR = 48000
FPS = 60


def find_word_time(beat: dict[str, Any], targets: list[str], occurrence: int = 0) -> float | None:
    """Return abs_start_s for matching word token in beat['words']."""
    norm_targets = [t.lower().strip(".,!?—-…:\"'") for t in targets]
    hits = []
    for w in beat.get("words", []):
        tok = w["word"].lower().strip(".,!?—-…:\"'")
        if any(tok == t or tok.startswith(t) for t in norm_targets):
            hits.append(float(w["abs_start_s"]))
    if len(hits) > occurrence:
        return hits[occurrence]
    return None


def find_phrase_time(beat: dict[str, Any], words_seq: list[str]) -> float | None:
    words = [w["word"].lower().strip(".,!?—-…:\"'") for w in beat.get("words", [])]
    norm_seq = [t.lower().strip(".,!?—-…:\"'") for t in words_seq]
    for i in range(len(words) - len(norm_seq) + 1):
        if all(norm_seq[k] in words[i + k] for k in range(len(norm_seq))):
            return float(beat["words"][i]["abs_start_s"])
    return None


def load_ogg_stereo(path: Path, gain_db: float = 0.0) -> np.ndarray:
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    if sr != SR:
        num = int(round(len(data) * SR / sr))
        resampled = np.stack([signal.resample(data[:, c], num) for c in range(data.shape[1])], axis=1)
        data = resampled.astype(np.float32)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    # Peak-normalize to -1 dB before applying gain_db for predictable levels
    pk = float(np.max(np.abs(data)))
    if pk > 1e-6:
        data = data * (10.0 ** (-1.0 / 20.0) / pk)
    gain = 10.0 ** (gain_db / 20.0)
    return data * gain


def make_glass_shimmer(dur_s: float = 1.35) -> np.ndarray:
    """Delicate crystalline optical glass shimmer (silky sine harmonics, zero laser sweeps)."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    # Smooth soft bell envelope
    attack = np.clip(t / 0.14, 0.0, 1.0) ** 1.6
    decay = np.exp(-t * 2.5)
    env = attack * decay

    # Airy major-9th crystalline overtones (A5, E6, B6, C#7)
    freqs_l = [880.0, 1318.51, 1975.53, 2217.46]
    freqs_r = [882.4, 1315.80, 1979.10, 2213.80]
    sig_l = np.zeros(n, dtype=np.float64)
    sig_r = np.zeros(n, dtype=np.float64)
    amps = [0.42, 0.28, 0.18, 0.10]
    for i, amp in enumerate(amps):
        shimmer_mod = 0.85 + 0.15 * np.sin(2.0 * np.pi * (3.2 + i * 0.9) * t + i)
        sig_l += amp * shimmer_mod * np.sin(2.0 * np.pi * freqs_l[i] * t)
        sig_r += amp * shimmer_mod * np.sin(2.0 * np.pi * freqs_r[i] * t)

    # Gentle highpass to keep shimmer ethereal & out of vocal body
    sos = signal.butter(2, 650.0, btype="highpass", fs=SR, output="sos")
    out = np.stack([
        signal.sosfilt(sos, sig_l * env),
        signal.sosfilt(sos, sig_r * env),
    ], axis=1).astype(np.float32)

    pk = float(np.max(np.abs(out)))
    if pk > 1e-6:
        out = out / pk * 0.72
    return out


def make_vinyl_needle_drop(dur_s: float = 0.95) -> np.ndarray:
    """Soft authentic vinyl needle touchdown thump + whisper of warm groove crackle."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(42)

    # Warm damped thud (pitch drops gently 130Hz -> 58Hz over ~55ms)
    freq_env = 58.0 + 72.0 * np.exp(-t / 0.022)
    phase = 2.0 * np.pi * np.cumsum(freq_env) / SR
    thump = np.sin(phase) * np.exp(-t / 0.055) * np.clip(t / 0.0025, 0.0, 1.0)

    # Tiny contact tick at needle touch
    tick_env = np.exp(-t / 0.0035)
    tick_noise = rng.normal(0.0, 1.0, n) * tick_env
    sos_tick = signal.butter(2, [900.0, 3200.0], btype="bandpass", fs=SR, output="sos")
    tick = signal.sosfilt(sos_tick, tick_noise) * 0.35

    # Warm soft groove noise + 2 micro crackles settling out
    groove_l = rng.normal(0.0, 1.0, n)
    groove_r = rng.normal(0.0, 1.0, n)
    sos_gr = signal.butter(2, [450.0, 4200.0], btype="bandpass", fs=SR, output="sos")
    groove_env = np.clip(t / 0.03, 0.0, 1.0) * np.exp(-t / 0.42)
    crackle_l = signal.sosfilt(sos_gr, groove_l) * groove_env * 0.08
    crackle_r = signal.sosfilt(sos_gr, groove_r) * groove_env * 0.08

    # Subtle micro-pops
    for pop_s, pop_amp in [(0.14, 0.14), (0.31, 0.09), (0.52, 0.07)]:
        idx = int(pop_s * SR)
        if idx + 16 < n:
            pop = np.exp(-np.arange(16) / 2.2) * pop_amp
            crackle_l[idx : idx + 16] += pop
            crackle_r[idx : idx + 16] += pop * 0.85

    out_l = thump * 0.85 + tick + crackle_l
    out_r = thump * 0.85 + tick * 0.92 + crackle_r
    out = np.stack([out_l, out_r], axis=1).astype(np.float32)

    pk = float(np.max(np.abs(out)))
    if pk > 1e-6:
        out = out / pk * 0.78
    return out


def make_subtle_soft_click(dur_s: float = 0.045) -> np.ndarray:
    """Gentle tactile UI tab detent (clean filtered wood/glass tap)."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.sin(2.0 * np.pi * (420.0 + 380.0 * np.exp(-t / 0.004)) * t) * np.exp(-t / 0.008)
    sig *= np.clip(t / 0.001, 0.0, 1.0)
    out = np.stack([sig, sig], axis=1).astype(np.float32)
    pk = float(np.max(np.abs(out)))
    if pk > 1e-6:
        out = out / pk * 0.65
    return out


def synthesize_music_bed(
    vo_stereo: np.ndarray,
    beats: list[dict[str, Any]],
) -> np.ndarray:
    """Warm, minimalist analog ambient sub-pulse bed (~-22 dB), speech-ducked & beat-automated."""
    n = len(vo_stereo)
    dur_s = n / SR
    t = np.arange(n, dtype=np.float64) / SR

    # 1. Slow dark-modern chord progression (Am9 -> Fmaj7 -> Dm9 -> Esus4) every 8 bars (~10s/chord)
    # Minimalist, warm analog pad using slightly detuned pure sines + soft 2nd harmonic
    chords_hz = [
        [110.00, 164.81, 196.00, 246.94],  # Am9 (A2, E3, G3, B3)
        [87.31, 130.81, 164.81, 220.00],   # Fmaj7 (F2, C3, E3, A3)
        [73.42, 146.83, 174.61, 220.00],   # Dm7 (D2, D3, F3, A3)
        [82.41, 123.47, 164.81, 220.00],   # Esus4 (E2, B2, E3, A3)
    ]
    # Beat boundary indices for organic musical phrasing
    b2_start = float(beats[1]["scene_start_s"])
    b8_start = float(beats[7]["scene_start_s"])
    b8_end = float(beats[7]["scene_end_s"])
    b9_start = float(beats[8]["scene_start_s"])

    # Assign chord intervals smoothly across timeline
    chord_dur = 9.5
    pad_l = np.zeros(n, dtype=np.float64)
    pad_r = np.zeros(n, dtype=np.float64)
    cross = 2.4

    num_chords = int(math.ceil(dur_s / chord_dur)) + 1
    for ci in range(num_chords):
        c_start = ci * chord_dur
        c_end = (ci + 1) * chord_dur + cross
        i0 = max(0, int(c_start * SR))
        i1 = min(n, int(c_end * SR))
        if i1 <= i0:
            continue
        tc = t[i0:i1] - c_start
        seg_dur = c_end - c_start
        fade_in = np.clip(tc / cross, 0.0, 1.0)
        fade_out = np.clip((seg_dur - tc) / cross, 0.0, 1.0)
        env = np.sin(fade_in * np.pi / 2.0) * np.sin(fade_out * np.pi / 2.0)

        # Last chord settles cleanly on Am9 for Beat 9 resolution
        chord = chords_hz[0] if c_start >= b9_start - 2.0 else chords_hz[ci % len(chords_hz)]
        seg_l = np.zeros(i1 - i0, dtype=np.float64)
        seg_r = np.zeros(i1 - i0, dtype=np.float64)
        for vi, f in enumerate(chord):
            det = 0.0028 * (vi - 1.5)
            w_amp = 0.34 if vi == 0 else (0.20 if vi == 1 else 0.14)
            # Slow analog warmth breathing LFO
            lfo = 0.88 + 0.12 * np.sin(2.0 * np.pi * (0.11 + vi * 0.03) * t[i0:i1] + ci)
            seg_l += w_amp * lfo * (
                np.sin(2.0 * np.pi * f * (1.0 - det) * t[i0:i1])
                + 0.16 * np.sin(2.0 * np.pi * f * 2.0 * t[i0:i1])
            )
            seg_r += w_amp * lfo * (
                np.sin(2.0 * np.pi * f * (1.0 + det) * t[i0:i1])
                + 0.16 * np.sin(2.0 * np.pi * f * 2.0 * t[i0:i1] + 0.25)
            )
        pad_l[i0:i1] += seg_l * env
        pad_r[i0:i1] += seg_r * env

    # 2. Restrained analog sub-pulse (96 BPM = 0.625s/beat) — warm soft low sine kick/pulse
    bpm = 96.0
    beat_sec = 60.0 / bpm
    pulse_l = np.zeros(n, dtype=np.float64)
    pulse_r = np.zeros(n, dtype=np.float64)
    total_beats = int(math.ceil(dur_s / beat_sec))
    for bi in range(total_beats):
        bt = bi * beat_sec
        # Keep pulse gentle and sparse in Beat 1, firmer from Beat 2 onward, softer in Beat 9 tail
        if bt > dur_s - 1.1:
            break
        strength = 0.42 if bt < b2_start else (0.72 if bt < b8_end else 0.48)
        # Subtle accent on bar downbeats
        if bi % 4 == 0:
            strength *= 1.18
        p_len = int(0.32 * SR)
        i0 = int(round(bt * SR))
        i1 = min(n, i0 + p_len)
        if i1 <= i0:
            continue
        tp = (np.arange(i1 - i0, dtype=np.float64)) / SR
        # Soft warm analog sub thump (82Hz -> 55Hz, zero click)
        f_sub = 55.0 + 27.0 * np.exp(-tp / 0.032)
        ph = 2.0 * np.pi * np.cumsum(f_sub) / SR
        env_p = np.clip(tp / 0.012, 0.0, 1.0) * np.exp(-tp / 0.13)
        sub_sig = np.sin(ph) * env_p * strength
        # Warm soft harmonic saturation
        sub_sig = np.tanh(sub_sig * 1.15) * 0.65
        pulse_l[i0:i1] += sub_sig
        pulse_r[i0:i1] += sub_sig

    # 3. Delicate warm plucked harmonic shimmer on off-beats (sparse, organic, zero chiptune)
    arp_l = np.zeros(n, dtype=np.float64)
    arp_r = np.zeros(n, dtype=np.float64)
    arp_notes = [220.0, 261.63, 329.63, 392.00, 329.63, 246.94, 293.66, 329.63]
    for bi in range(total_beats):
        bt = bi * beat_sec
        if bt < b2_start - 0.1 or bt > dur_s - 1.4:
            continue
        # Every 2 beats on the upbeat feel
        if bi % 2 != 0:
            continue
        f_n = arp_notes[(bi // 2) % len(arp_notes)]
        p_len = int(0.85 * SR)
        i0 = int(round(bt * SR))
        i1 = min(n, i0 + p_len)
        if i1 <= i0:
            continue
        tp = np.arange(i1 - i0, dtype=np.float64) / SR
        env_a = np.clip(tp / 0.018, 0.0, 1.0) * np.exp(-tp / 0.34)
        tone = np.sin(2.0 * np.pi * f_n * tp) * env_a * 0.12
        pan = 0.38 if (bi // 2) % 2 == 0 else 0.62
        arp_l[i0:i1] += tone * (1.0 - pan) * 1.4
        arp_r[i0:i1] += tone * pan * 1.4

    # Combine pad + pulse + sparse harmonic pluck
    raw_l = pad_l * 0.52 + pulse_l * 0.42 + arp_l * 0.35
    raw_r = pad_r * 0.52 + pulse_r * 0.42 + arp_r * 0.35

    # Gentle warm analog low-pass on the full bed (1.9 kHz)
    sos_warm = signal.butter(2, 1900.0, btype="lowpass", fs=SR, output="sos")
    bed_normal_l = signal.sosfilt(sos_warm, raw_l)
    bed_normal_r = signal.sosfilt(sos_warm, raw_r)

    # Low-pass filtered version for Beat 8 (sleek underwater 620 Hz focus)
    sos_b8 = signal.butter(3, 620.0, btype="lowpass", fs=SR, output="sos")
    bed_lp_l = signal.sosfilt(sos_b8, raw_l)
    bed_lp_r = signal.sosfilt(sos_b8, raw_r)

    # Smooth crossfade mask into/out of Beat 8 low-pass filter
    b8_mask = np.zeros(n, dtype=np.float64)
    xf = 0.45
    i_in0 = max(0, int((b8_start - xf / 2) * SR))
    i_in1 = min(n, int((b8_start + xf / 2) * SR))
    i_out0 = max(0, int((b8_end - xf / 2) * SR))
    i_out1 = min(n, int((b8_end + xf / 2) * SR))
    b8_mask[i_in1:i_out0] = 1.0
    if i_in1 > i_in0:
        b8_mask[i_in0:i_in1] = np.linspace(0.0, 1.0, i_in1 - i_in0)
    if i_out1 > i_out0:
        b8_mask[i_out0:i_out1] = np.linspace(1.0, 0.0, i_out1 - i_out0)

    bed_l = bed_normal_l * (1.0 - b8_mask) + bed_lp_l * b8_mask
    bed_r = bed_normal_r * (1.0 - b8_mask) + bed_lp_r * b8_mask

    # Gentle high-pass at 36 Hz to remove sub-sonic mud
    sos_hp = signal.butter(2, 36.0, btype="highpass", fs=SR, output="sos")
    bed_l = signal.sosfilt(sos_hp, bed_l)
    bed_r = signal.sosfilt(sos_hp, bed_r)

    # 4. Macro section automation:
    # - Subtle lift right at Beat 1 -> Beat 2 transition
    # - Gentle return & warm swell at Beat 9 outro tail
    macro = np.ones(n, dtype=np.float64) * 0.90
    # Beat 1 slightly more intimate
    b2_idx = int(b2_start * SR)
    macro[:b2_idx] = 0.72
    # Lift bump centered at Beat 1->2 transition
    bump_sigma = 0.48
    bump = 0.42 * np.exp(-0.5 * ((t - b2_start) / bump_sigma) ** 2)
    macro += bump
    # Beat 9 warm return & clean tail fade-out
    b9_idx = int(b9_start * SR)
    if b9_idx < n:
        r_len = min(int(0.6 * SR), n - b9_idx)
        macro[b9_idx : b9_idx + r_len] += np.linspace(0.0, 0.22, r_len)
        macro[b9_idx + r_len :] += 0.22
    # Smooth fade-in (0.35s) and fade-out (0.95s)
    fi = min(int(0.35 * SR), n // 4)
    fo = min(int(0.95 * SR), n // 4)
    macro[:fi] *= np.linspace(0.0, 1.0, fi)
    macro[-fo:] *= np.linspace(1.0, 0.0, fo) ** 1.6

    # 5. Speech ducking envelope derived from VO master RMS
    vo_mono = 0.5 * (vo_stereo[:, 0] + vo_stereo[:, 1])
    hop = int(0.010 * SR)  # 10ms frames
    n_env = n // hop + 1
    vo_env = np.zeros(n_env, dtype=np.float64)
    for k in range(n_env):
        seg = vo_mono[k * hop : (k + 1) * hop]
        if seg.size:
            vo_env[k] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
    # Active speech detector (threshold ~-32 dBFS)
    speech_active = np.clip((vo_env - 0.025) / 0.06, 0.0, 1.0)
    # Smooth attack (~35ms) and release (~300ms)
    sm = np.zeros_like(speech_active)
    a_att = 1.0 - math.exp(-0.010 / 0.035)
    a_rel = 1.0 - math.exp(-0.010 / 0.300)
    prev = 0.0
    for k, val in enumerate(speech_active):
        coef = a_att if val > prev else a_rel
        prev = prev + coef * (val - prev)
        sm[k] = prev
    speech_curve = np.interp(np.arange(n) / hop, np.arange(n_env), sm)
    # Duck by ~4.5 dB under active speech (multiplier ~0.59)
    duck_gain = 1.0 - 0.41 * speech_curve

    bed_l *= macro * duck_gain
    bed_r *= macro * duck_gain

    bed = np.stack([bed_l, bed_r], axis=1).astype(np.float32)

    # Calibrate RMS of music bed to roughly -22 dBFS (measured across active bed)
    rms = float(np.sqrt(np.mean(bed * bed) + 1e-12))
    target_rms = 10.0 ** (-22.0 / 20.0)
    if rms > 1e-6:
        bed = bed * (target_rms / rms)
    # Safety peak cap at -12 dBFS
    pk = float(np.max(np.abs(bed)))
    if pk > 10.0 ** (-12.0 / 20.0):
        bed = bed * (10.0 ** (-12.0 / 20.0) / pk)

    return bed


def place_sfx(stem: np.ndarray, clip: np.ndarray, time_s: float) -> None:
    i0 = max(0, int(round(time_s * SR)))
    i1 = min(len(stem), i0 + len(clip))
    if i1 <= i0:
        return
    stem[i0:i1] += clip[: i1 - i0]


def build_sfx_stem(n_samples: int, beats: list[dict[str, Any]]) -> tuple[np.ndarray, list[dict[str, Any]]]:
    stem = np.zeros((n_samples, 2), dtype=np.float32)
    cues: list[dict[str, Any]] = []
    by_id = {b["id"]: b for b in beats}

    def add_cue(label: str, time_s: float, clip: np.ndarray, source: str, gain_note: str = "-16 dB") -> None:
        t_clamped = max(0.0, min(time_s, (n_samples - 1) / SR))
        place_sfx(stem, clip, t_clamped)
        cues.append({
            "label": label,
            "time_s": round(t_clamped, 4),
            "frame": int(round(t_clamped * FPS)),
            "source": source,
            "level": gain_note,
        })

    # Helper to grab real office / retro key clicks at -16 dB peak
    def key_click_pair(down_file: str, up_file: str | None = None, gain_db: float = -16.0) -> np.ndarray:
        d = load_ogg_stereo(down_file, gain_db=gain_db)
        if up_file:
            u = load_ogg_stereo(up_file, gain_db=gain_db - 4.0)
            gap = int(0.042 * SR)
            total = max(len(d), gap + len(u))
            out = np.zeros((total, 2), dtype=np.float32)
            out[: len(d)] += d
            out[gap : gap + len(u)] += u
            return out
        return d

    office_dir = SOUNDS_DIR / "office"
    retro_dir = SOUNDS_DIR / "retro"

    # Beat 3: tab click on "live weather" + subtle glass shimmer on "glass shader"
    b3 = by_id["beat3_notch_glass"]
    t_weather = find_word_time(b3, ["weather"]) or (b3["vo_start_s"] + 4.4)
    add_cue(
        "beat3_weather_tab_click",
        t_weather,
        load_ogg_stereo(office_dir / "letter-down-08.ogg", gain_db=-17.5),
        "assets/sounds/office/letter-down-08.ogg",
        "-17.5 dB",
    )
    t_glass = find_word_time(b3, ["glass"]) or (b3["vo_start_s"] + 6.4)
    shimmer = make_glass_shimmer(1.35) * (10.0 ** (-17.5 / 20.0))
    add_cue("beat3_liquid_glass_shimmer", t_glass, shimmer, "procedural crystalline shimmer", "-17.5 dB")

    # Beat 4: real mechanical key clicks for keys 1 / 5 / 6 / 8 / 9 / 0
    b4 = by_id["beat4_engines"]
    key_specs = [
        ("key_1_big_words", ["big"], "letter-down-01.ogg", "letter-up-01.ogg"),
        ("key_5_codestyle", ["code", "live-typing"], "letter-down-05.ogg", "letter-up-05.ogg"),
        ("key_6_word_wall", ["3d", "perspective", "wall"], "letter-down-06.ogg", "letter-up-06.ogg"),
        ("key_8_branches", ["spline", "branches"], "letter-down-12.ogg", "letter-up-12.ogg"),
        ("key_9_star_map", ["star"], "letter-down-15.ogg", "letter-up-15.ogg"),
        ("key_0_imessage", ["imessage", "eye"], "letter-down-20.ogg", "letter-up-20.ogg"),
    ]
    for label, kws, down_f, up_f in key_specs:
        tw = find_word_time(b4, kws)
        if tw is not None:
            add_cue(
                f"beat4_{label}",
                tw,
                key_click_pair(office_dir / down_f, office_dir / up_f, gain_db=-16.0),
                f"assets/sounds/office/{down_f} + {up_f}",
                "-16.0 dB",
            )

    # Beat 5: key M click + preset detent
    b5 = by_id["beat5_clickthrough"]
    t_m = None
    b5_words = b5.get("words", [])
    for idx, w in enumerate(b5_words):
        if w["word"].lower().strip(".,!?") == "hit" and idx + 1 < len(b5_words):
            t_m = float(b5_words[idx + 1]["abs_start_s"])
            break
    if t_m is None:
        t_m = find_word_time(b5, ["m", "em"]) or (b5["vo_start_s"] + 3.2)
    add_cue(
        "beat5_key_M_edit_mode",
        t_m,
        key_click_pair(retro_dir / "letter-down-01.ogg", retro_dir / "letter-up-01.ogg", gain_db=-16.0),
        "assets/sounds/retro/letter-down-01.ogg + letter-up-01.ogg",
        "-16.0 dB",
    )
    t_preset = find_word_time(b5, ["preset"])
    if t_preset is not None:
        add_cue(
            "beat5_preset_click",
            t_preset,
            load_ogg_stereo(office_dir / "letter-down-03.ogg", gain_db=-17.5),
            "assets/sounds/office/letter-down-03.ogg",
            "-17.5 dB",
        )

    # Beat 6: key B click + soft vinyl needle drop on turntable/tonearm
    b6 = by_id["beat6_standby"]
    t_b = None
    b6_words = b6.get("words", [])
    for idx, w in enumerate(b6_words):
        if w["word"].lower().strip(".,!?") == "tap" and idx + 1 < len(b6_words):
            t_b = float(b6_words[idx + 1]["abs_start_s"])
            break
    if t_b is None:
        t_b = find_word_time(b6, ["b"]) or (b6["vo_start_s"] + 1.1)
    add_cue(
        "beat6_key_B_standby",
        t_b,
        key_click_pair(retro_dir / "letter-down-02.ogg", retro_dir / "letter-up-01.ogg", gain_db=-16.0),
        "assets/sounds/retro/letter-down-02.ogg + letter-up-01.ogg",
        "-16.0 dB",
    )
    t_needle = find_word_time(b6, ["tonearm", "drops", "turntable"]) or (b6["vo_start_s"] + 5.8)
    needle = make_vinyl_needle_drop(0.95) * (10.0 ** (-15.5 / 20.0))
    add_cue("beat6_vinyl_needle_drop", t_needle, needle, "procedural soft vinyl needle drop", "-15.5 dB")

    # Beat 8: crisp pause click on "pause"
    b8 = by_id["beat8_underhood"]
    t_pause = find_word_time(b8, ["pause"]) or (b8["vo_start_s"] + 11.2)
    add_cue(
        "beat8_pause_click",
        t_pause,
        key_click_pair(office_dir / "letter-down-04.ogg", office_dir / "letter-up-04.ogg", gain_db=-15.5),
        "assets/sounds/office/letter-down-04.ogg + letter-up-04.ogg",
        "-15.5 dB",
    )

    cues.sort(key=lambda c: c["time_s"])
    return stem, cues


def master_mix_loudnorm(src: Path, dst: Path) -> dict[str, Any]:
    p1 = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner",
            "-i", str(src),
            "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=10.0:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    st = p1.stderr
    stats = json.loads(st[st.rfind("{") : st.rfind("}") + 1])
    ln = (
        f"loudnorm=I=-14.0:TP=-1.5:LRA=10.0:"
        f"measured_I={stats['input_i']}:"
        f"measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:"
        f"measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:"
        f"linear=true"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(src),
            "-af", ln,
            "-ar", str(SR),
            "-ac", "2",
            "-c:a", "pcm_s24le",
            str(dst),
        ],
        check=True,
    )
    # Verify final integrated LUFS & max_volume
    p_ln = subprocess.run(
        [
            "ffmpeg", "-hide_banner",
            "-i", str(dst),
            "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=11.0:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    st2 = p_ln.stderr
    ln2 = json.loads(st2[st2.rfind("{") : st2.rfind("}") + 1])

    p_vd = subprocess.run(
        [
            "ffmpeg", "-hide_banner",
            "-i", str(dst),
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

    info = sf.info(dst)
    return {
        "duration_s": round(info.duration, 4),
        "samplerate": info.samplerate,
        "channels": info.channels,
        "input_i": float(ln2["input_i"]),
        "input_tp": float(ln2["input_tp"]),
        "input_lra": float(ln2["input_lra"]),
        "max_volume_db": max_vol,
        "mean_volume_db": mean_vol,
    }


def main() -> None:
    timings_path = CONTRACTS_DIR / "vo-timings.json"
    timings = json.loads(timings_path.read_text(encoding="utf-8"))
    beats = timings["beats"]

    vo_path = AUDIO_DIR / "voiceover-master.wav"
    vo, vo_sr = sf.read(vo_path, dtype="float32", always_2d=True)
    assert vo_sr == SR, f"Expected {SR}Hz, got {vo_sr}Hz"
    if vo.shape[1] == 1:
        vo = np.repeat(vo, 2, axis=1)

    print(f"[MIX] Loaded VO master: {len(vo)/SR:.3f}s ({len(vo)} samples @ {SR}Hz)")

    bed = synthesize_music_bed(vo, beats)
    bed_path = AUDIO_DIR / "music-bed.wav"
    sf.write(bed_path, bed, SR, subtype="PCM_24")
    bed_rms_db = 20.0 * math.log10(max(float(np.sqrt(np.mean(bed * bed))), 1e-9))
    print(f"[MIX] Wrote music-bed.wav (RMS={bed_rms_db:.2f} dBFS, peak={20*math.log10(max(float(np.max(np.abs(bed))),1e-9)):.2f} dBFS)")

    sfx, cues = build_sfx_stem(len(vo), beats)
    sfx_path = AUDIO_DIR / "sfx-stem.wav"
    sf.write(sfx_path, sfx, SR, subtype="PCM_24")
    (AUDIO_DIR / "sfx-cues.json").write_text(json.dumps(cues, indent=2) + "\n", encoding="utf-8")
    print(f"[MIX] Placed {len(cues)} SFX cues:")
    for c in cues:
        print(f"  f={c['frame']:4d} ({c['time_s']:6.3f}s) {c['label']} [{c['level']}] <- {c['source']}")

    # Pre-master sum (soft safety clip guard before 2-pass loudnorm)
    raw_mix = vo + bed + sfx
    pk = float(np.max(np.abs(raw_mix)))
    if pk > 0.98:
        raw_mix = raw_mix * (0.98 / pk)
    raw_mix_path = AUDIO_DIR / "mix-raw.wav"
    sf.write(raw_mix_path, raw_mix, SR, subtype="FLOAT")

    master_path = AUDIO_DIR / "mix-master.wav"
    metrics = master_mix_loudnorm(raw_mix_path, master_path)
    print(f"[MIX MASTER] LUFS={metrics['input_i']} TP={metrics['input_tp']} max_vol={metrics['max_volume_db']}dB dur={metrics['duration_s']:.3f}s")

    PUBLIC_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for name in ("mix-master.wav", "voiceover-master.wav", "music-bed.wav"):
        subprocess.run(["cp", "-f", str(AUDIO_DIR / name), str(PUBLIC_AUDIO_DIR / name)], check=True)

    # Save mix metrics alongside vo-timings.json
    timings["mix_master_metrics"] = metrics
    timings["music_bed_rms_db"] = round(bed_rms_db, 2)
    timings["sfx_cue_count"] = len(cues)
    timings_path.write_text(json.dumps(timings, indent=2) + "\n", encoding="utf-8")
    print(f"[DONE] Copied mix-master.wav, voiceover-master.wav, music-bed.wav -> {PUBLIC_AUDIO_DIR}")


if __name__ == "__main__":
    main()
