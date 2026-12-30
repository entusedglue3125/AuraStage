#!/usr/bin/env python3
"""Build cleanly separated V7 modular audio stems in public/audio/:

- public/audio/voiceover.wav  (lead — already copied, easily swappable w/ ElevenLabs/human VO)
- public/audio/music.wav      (116 BPM indie-electronic groove ducked cleanly under VO)
- public/audio/sfx/*.wav      (14 individual named SFX clips)
- public/audio/sfx-master.wav (frame-locked combined SFX stem)
- contracts/sfx-cues.json
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from scipy import signal

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v7")
AUDIO_DIR = BASE_DIR / "audio"
PUB_AUDIO = BASE_DIR / "public" / "audio"
SFX_DIR = PUB_AUDIO / "sfx"
CONTRACTS_DIR = BASE_DIR / "contracts"
REPO_SOUNDS = Path("/home/chakradhar/Downloads/lyrics/assets/sounds")

SR = 48000
FPS = 60


def clean_tok(s: str) -> str:
    return "".join(ch for ch in s.lower() if ch.isalnum())


def find_word_t(scene: dict[str, Any], candidates: list[str], fallback_frac: float) -> float:
    for c in candidates:
        cl = clean_tok(c)
        for w in scene.get("words", []):
            wl = clean_tok(w["word"])
            if wl == cl or wl.startswith(cl):
                return float(w["start_s"])
    return scene["start_s"] + (scene["end_s"] - scene["start_s"]) * fallback_frac


def load_ogg(path: Path, gain_db: float = 0.0) -> np.ndarray:
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    if sr != SR:
        g = np.gcd(sr, SR)
        data = np.stack([signal.resample_poly(data[:, c], SR // g, sr // g) for c in range(data.shape[1])], axis=1).astype(np.float32)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    pk = float(np.max(np.abs(data)))
    if pk > 1e-6:
        data *= (10.0 ** (-1.0 / 20.0)) / pk
    return data * float(10.0 ** (gain_db / 20.0))


def place(buf: np.ndarray, clip: np.ndarray, t_s: float, gain: float = 1.0) -> None:
    i0 = int(round(t_s * SR))
    if i0 < 0:
        clip = clip[-i0:]
        i0 = 0
    if i0 >= len(buf) or len(clip) == 0:
        return
    i1 = min(len(buf), i0 + len(clip))
    buf[i0:i1] += clip[: i1 - i0] * gain


def sfx_error_thud(dur: float = 0.22) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = np.tanh((np.sin(2 * np.pi * 150 * t) * np.exp(-t * 28) * 0.55 + np.sin(2 * np.pi * 112 * t) * np.exp(-t * 20) * 0.45) * 1.4) * 0.45
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_whoosh(dur: float = 0.30, f_start: float = 380.0, f_end: float = 2900.0, seed: int = 11, amp: float = 0.34) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, 1.0, n)
    lo = signal.sosfilt(signal.butter(2, [min(f_start, 900), max(f_start * 2.2, 1200)], btype="bandpass", fs=SR, output="sos"), noise)
    hi = signal.sosfilt(signal.butter(2, [max(800, f_end * 0.45), min(12000, f_end * 1.25)], btype="bandpass", fs=SR, output="sos"), noise)
    u = t / dur
    env = np.sin(np.pi * np.clip(u, 0, 1)) ** 1.6
    return np.stack([((1 - u) * lo + u * hi) * env * amp, ((1 - u) * lo * 0.9 + u * hi * 1.08) * env * amp], axis=1).astype(np.float32)


def sfx_bass_drop(dur: float = 0.78, f0: float = 185.0, f1: float = 40.0, amp: float = 0.68) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = f1 + (f0 - f1) * np.exp(-t * 26.0)
    body = np.sin(np.cumsum(2 * np.pi * freq / SR)) * np.exp(-t * 4.8) * 0.90
    punch = np.sin(2 * np.pi * 170 * t) * np.exp(-t * 44.0) * 0.34
    sig = np.tanh((body + punch) * 1.25) * amp
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_pneumatic_expand(dur: float = 0.48) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(22)
    air = signal.sosfilt(signal.butter(2, [600, 3200], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * (np.sin(np.pi * t / dur) ** 1.4) * 0.14
    tone = np.sin(2 * np.pi * (240 + 180 * (t / dur)) * t) * np.exp(-t * 9.0) * 0.10
    return np.stack([air + tone, (air + tone) * 0.96], axis=1).astype(np.float32)


def sfx_glass_shimmer(dur: float = 1.25) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    env = (np.clip(t / 0.12, 0, 1) ** 1.4) * np.exp(-t * 2.6)
    fl = [1174.66, 1760.0, 2349.32, 3135.96]
    fr = [1177.2, 1756.5, 2354.0, 3129.0]
    amps = [0.32, 0.24, 0.16, 0.09]
    l_ch = sum(a * (0.85 + 0.15 * np.sin(2 * np.pi * (3.2 + i * 0.7) * t + i)) * np.sin(2 * np.pi * fl[i] * t) for i, a in enumerate(amps))
    r_ch = sum(a * (0.85 + 0.15 * np.sin(2 * np.pi * (3.2 + i * 0.7) * t + i)) * np.sin(2 * np.pi * fr[i] * t) for i, a in enumerate(amps))
    return np.stack([l_ch * env, r_ch * env], axis=1).astype(np.float32) * 0.28


def sfx_msg_pop(dur: float = 0.14) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = np.sin(np.cumsum(2 * np.pi * (440 + 480 * np.exp(-t * 36)) / SR)) * np.exp(-t * 30) * 0.34
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_pill_pop(f0: float = 540.0, dur: float = 0.13) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = np.sin(np.cumsum(2 * np.pi * (f0 + 220 * np.exp(-t * 45)) / SR)) * np.exp(-t * 32) * 0.30
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_toggle_click(dur: float = 0.11) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    rng = np.random.default_rng(52)
    c = np.sin(2 * np.pi * 880 * t) * np.exp(-t * 95) * 0.26 + np.sin(2 * np.pi * 310 * t) * np.exp(-t * 60) * 0.32
    crisp = signal.sosfilt(signal.butter(2, [1200, 6000], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, len(t))) * np.exp(-t * 140) * 0.20
    return np.stack([c + crisp, c + crisp], axis=1).astype(np.float32)


def sfx_needle_drop(dur: float = 1.65) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(452)
    thump = np.sin(2 * np.pi * 92 * t) * np.exp(-t * 24) * 0.50
    click = signal.sosfilt(signal.butter(2, [500, 4200], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * np.exp(-t * 130) * 0.35
    crackle = np.zeros(n, dtype=np.float64)
    for idx in rng.integers(int(0.05 * SR), n, size=28):
        crackle[idx] = float(rng.uniform(-0.10, 0.10))
    crackle = signal.sosfilt(signal.butter(2, [1100, 5600], btype="bandpass", fs=SR, output="sos"), crackle) * np.exp(-t * 1.1)
    m = (thump + click + crackle) * 0.56
    return np.stack([m, m * 0.94], axis=1).astype(np.float32)


def sfx_riser(dur: float = 1.35) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    u = t / dur
    env = (u ** 2.2) * np.where(u > 0.94, np.clip((1.0 - u) / 0.06, 0, 1), 1.0)
    tone = np.sin(np.cumsum(2 * np.pi * (180 * (4.5 ** u)) / SR)) * env * 0.16
    rng = np.random.default_rng(91)
    air = signal.sosfilt(signal.butter(2, [900, 6800], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * env * 0.16
    return np.stack([tone + air, tone * 0.96 + air * 1.04], axis=1).astype(np.float32)


def sfx_star_chime(dur: float = 2.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.exp(-t * 2.0) * np.clip(t / 0.015, 0, 1)
    notes = [523.25, 659.25, 783.99, 1046.50]
    l_ch = sum(np.sin(2 * np.pi * (f - 0.6) * t) * (0.28 / (i * 0.4 + 1)) for i, f in enumerate(notes))
    r_ch = sum(np.sin(2 * np.pi * (f + 0.6) * t) * (0.28 / (i * 0.4 + 1)) for i, f in enumerate(notes))
    return np.stack([l_ch * env, r_ch * env], axis=1).astype(np.float32) * 0.34


def build_music_bed(n_samples: int, speech_intervals: list[list[float]], pause_t: float, drop_t: float, bass_return_t: float) -> np.ndarray:
    t = np.arange(n_samples, dtype=np.float64) / SR
    bpm = 116.0
    beat_len = 60.0 / bpm
    bar_len = beat_len * 4.0
    bass_roots = [82.41, 65.41, 98.00, 73.42]
    chords = [
        [164.81, 196.00, 246.94, 293.66],
        [130.81, 164.81, 196.00, 246.94],
        [196.00, 246.94, 293.66, 369.99],
        [146.83, 185.00, 220.00, 246.94],
    ]
    bar_idx = np.floor(t / bar_len).astype(np.int64) % 4
    beat_phase = (t % beat_len) / beat_len
    kick_env = np.exp(-beat_phase * beat_len * 22.0)
    kick = np.sin(np.cumsum(2 * np.pi * (48.0 + 96.0 * np.exp(-beat_phase * beat_len * 48.0)) / SR)) * kick_env * 0.25
    outro_fade_start = n_samples / SR - 1.35
    k_win = np.hanning(int(0.04 * SR)); k_win /= k_win.sum()
    kick_gate = signal.fftconvolve(np.where((t >= drop_t) & ~((t >= pause_t) & (t < bass_return_t)) & (t < outro_fade_start), 1.0, 0.0), k_win, mode="same")
    kick *= kick_gate

    sc_env = 0.42 + 0.58 * np.clip(beat_phase * 2.2, 0, 1)
    bass_phase = np.cumsum(2 * np.pi * np.take(bass_roots, bar_idx) / SR)
    bass = (np.sin(bass_phase) + 0.28 * np.sin(2 * bass_phase)) * sc_env * 0.17 * np.where((t >= drop_t) & ~((t >= pause_t) & (t < bass_return_t)), 1.0, 0.22)

    pad_l = np.zeros(n_samples, dtype=np.float64)
    pad_r = np.zeros(n_samples, dtype=np.float64)
    win = np.hanning(int(0.32 * SR)); win /= win.sum()
    for c_i, ch in enumerate(chords):
        w = signal.fftconvolve(np.where(bar_idx == c_i, 1.0, 0.0), win, mode="same")
        for n_i, f in enumerate(ch):
            det = 0.35 + n_i * 0.12
            pad_l += w * 0.032 * (np.sin(2 * np.pi * (f - det) * t) + 0.20 * np.sin(2 * np.pi * 2 * f * t))
            pad_r += w * 0.032 * (np.sin(2 * np.pi * (f + det) * t) + 0.20 * np.sin(2 * np.pi * 2 * f * t))
    sos_pad = signal.butter(3, 1380.0, btype="lowpass", fs=SR, output="sos")
    pad_gate = signal.fftconvolve(np.where((t >= pause_t) & (t < bass_return_t), 0.14, 1.0), k_win, mode="same")
    pad_l = signal.sosfilt(sos_pad, pad_l) * sc_env * pad_gate
    pad_r = signal.sosfilt(sos_pad, pad_r) * sc_env * pad_gate

    rng = np.random.default_rng(116)
    hat_src = signal.sosfilt(signal.butter(2, [4800, 10800], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n_samples))
    eighth_p = (t % (beat_len * 0.5)) / (beat_len * 0.5)
    hat = hat_src * np.exp(-eighth_p * (beat_len * 0.5) * 52.0) * 0.034 * kick_gate

    stereo = np.stack([kick + bass + pad_l + hat, kick + bass + pad_r + hat * 0.92], axis=1)
    speech_mask = np.zeros(n_samples, dtype=np.float64)
    for s0, s1 in speech_intervals:
        speech_mask[max(0, int((s0 - 0.06) * SR)):min(n_samples, int((s1 + 0.08) * SR))] = 1.0
    sm_win = np.hanning(int(0.22 * SR)); sm_win /= sm_win.sum()
    smooth = np.clip(signal.fftconvolve(speech_mask, sm_win, mode="same"), 0.0, 1.0)
    duck = np.power(10.0, (-6.2 * smooth + 1.4 * (1.0 - smooth)) / 20.0)
    stereo *= duck[:, None] * 0.60
    fi, fo = int(0.12 * SR), int(0.90 * SR)
    stereo[:fi] *= np.linspace(0, 1, fi)[:, None]
    stereo[-fo:] *= np.linspace(1, 0, fo)[:, None]
    return stereo.astype(np.float32)


def main() -> None:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    timings = json.loads((CONTRACTS_DIR / "vo-timings.json").read_text())
    si = json.loads((AUDIO_DIR / "speech-intervals.json").read_text())["speech_intervals"]
    scenes = {s["id"]: s for s in timings["scenes"]}
    total_s = float(timings["total_duration_s"])
    n_samples = int(round(total_s * SR))

    office_ogg = sorted((REPO_SOUNDS / "office").glob("letter-down-*.ogg"))
    retro_ogg = sorted((REPO_SOUNDS / "retro").glob("letter-down-*.ogg"))

    # Save 14 individual named SFX files inside public/audio/sfx/
    lib: dict[str, np.ndarray] = {
        "error_thud": sfx_error_thud(),
        "whip_whoosh": sfx_whoosh(),
        "bass_drop": sfx_bass_drop(),
        "pneumatic_expand": sfx_pneumatic_expand(),
        "glass_shimmer": sfx_glass_shimmer(),
        "key_thock": load_ogg(retro_ogg[0], -8.0) if retro_ogg else sfx_toggle_click(),
        "msg_pop": sfx_msg_pop(),
        "kick_thump": sfx_bass_drop(0.86, 170, 38, 0.78),
        "needle_drop": sfx_needle_drop(),
        "ui_tick": load_ogg(office_ogg[0], -11.5) if office_ogg else sfx_toggle_click(),
        "pill_pop": sfx_pill_pop(540),
        "toggle_click": sfx_toggle_click(),
        "riser": sfx_riser(1.45),
        "star_chime": sfx_star_chime(),
    }
    for name, wav in lib.items():
        sf.write(str(SFX_DIR / f"{name}.wav"), wav, SR, subtype="PCM_24")

    s1, s2, s3 = scenes["scene1_hook"], scenes["scene2_notch_glass"], scenes["scene3_kinetic_beat"]
    s4, s5, s6 = scenes["scene4_standby_studio"], scenes["scene5_tech_stack"], scenes["scene6_outro"]

    cues: dict[str, float] = {
        "s1_error_thud": max(1.6, find_word_t(s1, ["stuck", "lyrics"], 0.30) - 0.14),
        "s1_white_punch": find_word_t(s1, ["dead"], 0.40),
        "s1_shatter_drop": find_word_t(s1, ["meet", "verse"], 0.56),
        "s2_notch_expand": s2["start_s"] + 0.38,
        "s2_glass_shimmer": find_word_t(s2, ["real", "liquid"], 0.64),
        "s3_key_thock": find_word_t(s3, ["one", "tap"], 0.03),
        "s3_cut_stage": round(si[4][1], 3),      # Exact end of "One tap unlocks ten kinetic worlds." (25.60s)
        "s3_cut_terminal": round(si[5][0], 3),   # Exact onset of "Live terminal code," (27.45s)
        "s3_cut_starmap": round(si[6][0], 3),    # Exact onset of "drifting star maps," (29.65s)
        "s3_cut_messages": round(si[7][0], 3),   # Exact onset of "even a scrolling text thread," (31.80s)
        "s3_click_through": round(si[8][0], 3),  # Exact onset of "Words float click-through" (35.35s)
        "s3_kick_pulse": find_word_t(s3, ["kick"], 0.85),
        "s4_tap_b": find_word_t(s4, ["b", "tap"], 0.10),
        "s4_needle_drop": find_word_t(s4, ["standby", "spinning", "vinyl"], 0.30),
        "s4_studio_cut": round(si[10][0], 3),    # Exact onset of "Open Verse Studio" (47.72s)
        "s4_shade_t": find_word_t(s4, ["shade"], 0.66),
        "s4_font_t": round(si[11][0], 3),        # Exact onset of "font," (50.83s)
        "s4_sync_t": round(si[12][0], 3),        # Exact onset of "and millisecond of sync." (51.74s)
        "s4_swatch_1": find_word_t(s4, ["shade"], 0.66) - 0.10,
        "s4_swatch_2": find_word_t(s4, ["shade"], 0.66) + 0.40,
        "s4_swatch_3": find_word_t(s4, ["shade"], 0.66) + 0.90,
        "s4_swatch_4": round(si[11][0], 3) + 0.02,
        "s4_font_tick": round(si[12][0], 3),
        "s5_pill_1": s5["start_s"] + 0.08,
        "s5_pill_2": find_word_t(s5, ["instant", "sync"], 0.19),
        "s5_pause_click": find_word_t(s5, ["zero"], 0.30),
        "s5_bass_spike": find_word_t(s5, ["just"], 0.65),
        "s6_cursor_enter": max(s6["start_s"] + 2.0, find_word_t(s6, ["star"], 0.65) - 0.60),
        "s6_star_click": find_word_t(s6, ["github"], 0.80),
    }

    vinyl_dur = cues["s4_studio_cut"] - (cues["s4_tap_b"] + 0.25)
    assert vinyl_dur <= 4.96, f"StandBy vinyl window {vinyl_dur:.3f}s exceeds 4.96s safety margin!"

    music = build_music_bed(n_samples, si, cues["s5_pause_click"], cues["s1_shatter_drop"], cues["s5_bass_spike"])
    music = np.clip(music, -0.82, 0.82)
    sf.write(str(PUB_AUDIO / "music.wav"), music, SR, subtype="PCM_24")

    sfx = np.zeros((n_samples, 2), dtype=np.float32)
    place(sfx, lib["error_thud"], cues["s1_error_thud"], 0.78)
    place(sfx, lib["whip_whoosh"], cues["s1_shatter_drop"] - 0.14, 0.82)
    place(sfx, lib["bass_drop"], cues["s1_shatter_drop"], 0.82)
    place(sfx, lib["pneumatic_expand"], cues["s2_notch_expand"], 0.82)
    place(sfx, lib["glass_shimmer"], cues["s2_glass_shimmer"], 0.86)
    place(sfx, lib["key_thock"], cues["s3_key_thock"], 0.88)
    place(sfx, lib["whip_whoosh"], cues["s3_cut_terminal"] - 0.08, 0.74)
    place(sfx, lib["whip_whoosh"], cues["s3_cut_starmap"] - 0.08, 0.74)
    place(sfx, lib["msg_pop"], cues["s3_cut_messages"], 0.82)
    place(sfx, lib["whip_whoosh"], cues["s3_click_through"] - 0.08, 0.72)
    place(sfx, lib["kick_thump"], cues["s3_kick_pulse"], 0.86)
    place(sfx, lib["key_thock"], cues["s4_tap_b"], 0.90)
    place(sfx, lib["needle_drop"], cues["s4_needle_drop"], 0.88)
    place(sfx, lib["whip_whoosh"], cues["s4_studio_cut"] - 0.08, 0.76)
    for k in ("s4_swatch_1", "s4_swatch_2", "s4_swatch_3", "s4_swatch_4", "s4_font_tick"):
        place(sfx, lib["ui_tick"], cues[k], 0.82)
    place(sfx, lib["pill_pop"], cues["s5_pill_1"], 0.84)
    place(sfx, sfx_pill_pop(700), cues["s5_pill_2"], 0.84)
    place(sfx, lib["toggle_click"], cues["s5_pause_click"], 0.88)
    place(sfx, lib["bass_drop"], cues["s5_bass_spike"], 0.84)
    place(sfx, lib["riser"], cues["s5_bass_spike"], 0.76)
    place(sfx, lib["ui_tick"], cues["s6_star_click"], 0.88)
    place(sfx, lib["star_chime"], cues["s6_star_click"] + 0.03, 0.82)

    sfx = np.tanh(sfx * 1.15) * 0.76
    sf.write(str(PUB_AUDIO / "sfx-master.wav"), sfx, SR, subtype="PCM_24")

    # Combined Music + SFX stem for external delivery
    out_dir = BASE_DIR / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = np.tanh((music + sfx) * 1.0) * 0.89
    stem = np.clip(stem, -0.89, 0.89).astype(np.float32)
    stem_path = out_dir / "Verse_Music_SFX_Stem.wav"
    sf.write(str(stem_path), stem, SR, subtype="PCM_24")

    cues_out = {k: {"time_s": round(v, 3), "frame": int(round(v * FPS))} for k, v in cues.items()}
    (CONTRACTS_DIR / "sfx-cues.json").write_text(json.dumps(cues_out, indent=2))
    print(f"Wrote modular V7 audio stems: voiceover_elevenlabs.wav (external), music.wav, sfx-master.wav, out/Verse_Music_SFX_Stem.wav + {len(lib)} individual clips in public/audio/sfx/")


if __name__ == "__main__":
    main()
