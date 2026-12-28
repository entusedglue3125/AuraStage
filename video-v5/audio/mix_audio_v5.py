#!/usr/bin/env python3
"""Build V5 3-layer audio master (Narrator + 116 BPM indie-electronic groove + frame-locked SFX).

- Layer 1: Mastered Kokoro af_heart VO (lead)
- Layer 2: Crisp 116 BPM modern electronic/indie-groove bed (tight kick, bassline, chords, muted hats),
           sidechain-ducked smoothly -6 dB under narrator, swelling +4 dB in transitions,
           cutting cleanly on Scene 5 Motion 2 ("0% CPU on Pause") and dropping back on Motion 3.
- Layer 3: Frame-locked SFX cues synced to exact vo-timings.json words:
  * Scene 1: Flat UI error thud -> crisp whip-whoosh + deep bass drop
  * Scene 2: Soft pneumatic expand -> delicate glass chime shimmer glide
  * Scene 3: Mechanical keycap thock -> rapid card-flip whooshes -> message pop -> sub-bass kick thump
  * Scene 4: Heavy "B" keycap clack -> warm vinyl needle drop + soft crackle -> magnetic UI ticks
  * Scene 5: Twin crisp pops -> mechanical toggle click -> deep bass thump + rising swell
  * Scene 6: Satisfying tactile final click + warm chime decay
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from scipy import signal

BASE_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v5")
AUDIO_DIR = BASE_DIR / "audio"
PUBLIC_AUDIO_DIR = BASE_DIR / "public" / "audio"
CONTRACTS_DIR = BASE_DIR / "contracts"
SOUNDS_DIR = Path("/home/chakradhar/Downloads/lyrics/assets/sounds")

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


def load_ogg_stereo(path: Path, gain_db: float = 0.0) -> np.ndarray:
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    if sr != SR:
        g = np.gcd(sr, SR)
        data = np.stack([signal.resample_poly(data[:, c], SR // g, sr // g) for c in range(data.shape[1])], axis=1).astype(np.float32)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    pk = float(np.max(np.abs(data)))
    if pk > 1e-6:
        data = data * (10.0 ** (-1.0 / 20.0) / pk)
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


# ── Synthesized tactile foley & SFX primitives ─────────────────────────────
def sfx_error_thud(dur: float = 0.22) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    sig = (np.sin(2 * np.pi * 150 * t) * np.exp(-t * 28) * 0.55 +
           np.sin(2 * np.pi * 112 * t) * np.exp(-t * 20) * 0.45)
    sig = np.tanh(sig * 1.4) * 0.45
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_whoosh(dur: float = 0.34, f_start: float = 380.0, f_end: float = 2800.0, seed: int = 11, amp: float = 0.34) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, 1.0, n)
    # Time-varying bandpass via simple two-band crossfade
    sos_lo = signal.butter(2, [min(f_start, 900.0), max(f_start * 2.2, 1200.0)], btype="bandpass", fs=SR, output="sos")
    sos_hi = signal.butter(2, [max(800.0, f_end * 0.45), min(12000.0, f_end * 1.25)], btype="bandpass", fs=SR, output="sos")
    lo = signal.sosfilt(sos_lo, noise)
    hi = signal.sosfilt(sos_hi, noise)
    u = t / dur
    env = np.sin(np.pi * np.clip(u, 0, 1)) ** 1.6
    sig_l = ((1 - u) * lo + u * hi) * env * amp
    sig_r = ((1 - u) * lo * 0.9 + u * hi * 1.08) * env * amp
    return np.stack([sig_l, sig_r], axis=1).astype(np.float32)


def sfx_bass_drop(dur: float = 0.65, f0: float = 175.0, f1: float = 46.0, amp: float = 0.58) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = f1 + (f0 - f1) * np.exp(-t * 28.0)
    phase = np.cumsum(2 * np.pi * freq / SR)
    body = np.sin(phase) * np.exp(-t * 5.6) * 0.85
    punch = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 48.0) * 0.28
    sig = np.tanh((body + punch) * 1.2) * amp
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_pneumatic_expand(dur: float = 0.48) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(22)
    sos = signal.butter(2, [600, 3200], btype="bandpass", fs=SR, output="sos")
    air = signal.sosfilt(sos, rng.normal(0, 1, n)) * (np.sin(np.pi * t / dur) ** 1.4) * 0.14
    tone = np.sin(2 * np.pi * (240 + 180 * (t / dur)) * t) * np.exp(-t * 9.0) * 0.10
    sig = air + tone
    return np.stack([sig, sig * 0.96], axis=1).astype(np.float32)


def sfx_glass_shimmer(dur: float = 1.15) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    env = (np.clip(t / 0.12, 0, 1) ** 1.4) * np.exp(-t * 2.8)
    freqs_l = [1174.66, 1760.0, 2349.32, 3135.96]
    freqs_r = [1177.2, 1756.5, 2354.0, 3129.0]
    amps = [0.32, 0.24, 0.16, 0.09]
    l_ch = np.zeros(n, dtype=np.float64)
    r_ch = np.zeros(n, dtype=np.float64)
    for i, a in enumerate(amps):
        mod = 0.85 + 0.15 * np.sin(2 * np.pi * (3.2 + i * 0.7) * t + i)
        l_ch += a * mod * np.sin(2 * np.pi * freqs_l[i] * t)
        r_ch += a * mod * np.sin(2 * np.pi * freqs_r[i] * t)
    return np.stack([l_ch * env, r_ch * env], axis=1).astype(np.float32) * 0.26


def sfx_msg_pop(dur: float = 0.14) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    freq = 440.0 + 480.0 * np.exp(-t * 36.0)
    sig = np.sin(np.cumsum(2 * np.pi * freq / SR)) * np.exp(-t * 30.0) * 0.34
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_pill_pop(freq_base: float = 520.0, dur: float = 0.13) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    freq = freq_base + 220.0 * np.exp(-t * 45.0)
    sig = np.sin(np.cumsum(2 * np.pi * freq / SR)) * np.exp(-t * 32.0) * 0.28
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_toggle_click(dur: float = 0.11) -> np.ndarray:
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    rng = np.random.default_rng(52)
    c1 = np.sin(2 * np.pi * 880 * t) * np.exp(-t * 95.0) * 0.26
    c2 = np.sin(2 * np.pi * 310 * t) * np.exp(-t * 60.0) * 0.32
    crisp = signal.sosfilt(signal.butter(2, [1200, 6000], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, len(t))) * np.exp(-t * 140.0) * 0.20
    sig = c1 + c2 + crisp
    return np.stack([sig, sig], axis=1).astype(np.float32)


def sfx_needle_drop(dur: float = 1.65) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(452)
    thump = np.sin(2 * np.pi * 92.0 * t) * np.exp(-t * 24.0) * 0.50
    click = signal.sosfilt(signal.butter(2, [500, 4200], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * np.exp(-t * 130.0) * 0.35
    crackle = np.zeros(n, dtype=np.float64)
    for idx in rng.integers(int(0.05 * SR), n, size=28):
        crackle[idx] = float(rng.uniform(-0.10, 0.10))
    crackle = signal.sosfilt(signal.butter(2, [1100, 5600], btype="bandpass", fs=SR, output="sos"), crackle) * np.exp(-t * 1.1)
    mono = (thump + click + crackle) * 0.56
    return np.stack([mono, mono * 0.94], axis=1).astype(np.float32)


def sfx_riser(dur: float = 1.15) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    u = t / dur
    env = (u ** 2.2) * np.where(u > 0.94, np.clip((1.0 - u) / 0.06, 0, 1), 1.0)
    f = 180.0 * (4.5 ** u)
    tone = np.sin(np.cumsum(2 * np.pi * f / SR)) * env * 0.16
    rng = np.random.default_rng(91)
    air = signal.sosfilt(signal.butter(2, [900, 6800], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n)) * env * 0.16
    return np.stack([tone + air, tone * 0.96 + air * 1.04], axis=1).astype(np.float32)


def sfx_final_chime(dur: float = 2.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.exp(-t * 2.1) * np.clip(t / 0.015, 0, 1)
    notes = [523.25, 659.25, 783.99, 1046.50]  # warm Cmaj7/add9 feel
    l_ch = np.zeros(n, dtype=np.float64)
    r_ch = np.zeros(n, dtype=np.float64)
    for i, f in enumerate(notes):
        l_ch += np.sin(2 * np.pi * (f - 0.6) * t) * (0.28 / (i * 0.4 + 1))
        r_ch += np.sin(2 * np.pi * (f + 0.6) * t) * (0.28 / (i * 0.4 + 1))
    return np.stack([l_ch * env, r_ch * env], axis=1).astype(np.float32) * 0.30


def build_music_bed(n_samples: int, speech_intervals: list[list[float]], pause_t: float, drop_t: float, bass_return_t: float) -> np.ndarray:
    """Crisp 116 BPM modern electronic/indie-groove bed with sidechain ducking."""
    t = np.arange(n_samples, dtype=np.float64) / SR
    bpm = 116.0
    beat_len = 60.0 / bpm
    bar_len = beat_len * 4.0

    # Modern indie-electronic progression (Em9 -> Cmaj7 -> Gmaj7 -> D6)
    bass_roots = [82.41, 65.41, 98.00, 73.42]
    chords = [
        [164.81, 196.00, 246.94, 293.66],
        [130.81, 164.81, 196.00, 246.94],
        [196.00, 246.94, 293.66, 369.99],
        [146.83, 185.00, 220.00, 246.94],
    ]
    bar_idx = np.floor(t / bar_len).astype(np.int64) % 4
    beat_phase = (t % beat_len) / beat_len

    # Tight punchy kick
    kick_env = np.exp(-beat_phase * beat_len * 22.0)
    kick_pitch = 48.0 + 96.0 * np.exp(-beat_phase * beat_len * 48.0)
    kick = np.sin(np.cumsum(2 * np.pi * kick_pitch / SR)) * kick_env * 0.24
    # Mute kick in brief hook intro before drop, during Scene 5 Pause cutout, and final 1.2s outro ring
    outro_fade_start = n_samples / SR - 1.35
    kick_gate = np.where((t >= drop_t) & ~((t >= pause_t) & (t < bass_return_t)) & (t < outro_fade_start), 1.0, 0.0)
    # Smooth 40ms edges on kick gate
    k_win = np.hanning(int(0.04 * SR)); k_win /= k_win.sum()
    kick_gate = signal.fftconvolve(kick_gate, k_win, mode="same")
    kick *= kick_gate

    # Sidechained bassline (ducks gently under every kick)
    sc_env = 0.42 + 0.58 * np.clip(beat_phase * 2.2, 0, 1)
    bass_freq = np.take(bass_roots, bar_idx)
    bass_phase = np.cumsum(2 * np.pi * bass_freq / SR)
    bass = (np.sin(bass_phase) + 0.28 * np.sin(2 * bass_phase)) * sc_env * 0.17
    bass *= np.where((t >= drop_t) & ~((t >= pause_t) & (t < bass_return_t)), 1.0, 0.22)

    # Warm stereo indie-synth pad
    pad_l = np.zeros(n_samples, dtype=np.float64)
    pad_r = np.zeros(n_samples, dtype=np.float64)
    win = np.hanning(int(0.32 * SR)); win /= win.sum()
    for c_i, ch in enumerate(chords):
        w = signal.fftconvolve(np.where(bar_idx == c_i, 1.0, 0.0), win, mode="same")
        for n_i, f in enumerate(ch):
            det = 0.35 + n_i * 0.12
            pad_l += w * 0.032 * (np.sin(2 * np.pi * (f - det) * t) + 0.20 * np.sin(2 * np.pi * 2 * f * t))
            pad_r += w * 0.032 * (np.sin(2 * np.pi * (f + det) * t) + 0.20 * np.sin(2 * np.pi * 2 * f * t))
    sos_pad = signal.butter(3, 1350.0, btype="lowpass", fs=SR, output="sos")
    pad_l = signal.sosfilt(sos_pad, pad_l) * sc_env
    pad_r = signal.sosfilt(sos_pad, pad_r) * sc_env
    pad_gate = np.where((t >= pause_t) & (t < bass_return_t), 0.15, 1.0)
    pad_gate = signal.fftconvolve(pad_gate, k_win, mode="same")
    pad_l *= pad_gate
    pad_r *= pad_gate

    # Crisp muted eighth-note hat groove
    rng = np.random.default_rng(116)
    hat_src = signal.sosfilt(signal.butter(2, [4800, 10800], btype="bandpass", fs=SR, output="sos"), rng.normal(0, 1, n_samples))
    eighth_p = (t % (beat_len * 0.5)) / (beat_len * 0.5)
    hat = hat_src * np.exp(-eighth_p * (beat_len * 0.5) * 52.0) * 0.032 * kick_gate

    stereo = np.stack([kick + bass + pad_l + hat, kick + bass + pad_r + hat * 0.92], axis=1)

    # Smooth sidechain duck under narrator speech (-6 dB) and +4 dB swell in transition gaps
    speech_mask = np.zeros(n_samples, dtype=np.float64)
    for s0, s1 in speech_intervals:
        i0 = max(0, int(round((s0 - 0.06) * SR)))
        i1 = min(n_samples, int(round((s1 + 0.08) * SR)))
        speech_mask[i0:i1] = 1.0
    sm_len = int(0.22 * SR)
    sm_win = np.hanning(sm_len); sm_win /= sm_win.sum()
    smooth_mask = np.clip(signal.fftconvolve(speech_mask, sm_win, mode="same"), 0.0, 1.0)
    gain_db = -6.0 * smooth_mask + 1.5 * (1.0 - smooth_mask)
    duck_gain = np.power(10.0, gain_db / 20.0)
    stereo *= duck_gain[:, None] * 0.62

    # Gentle fade-in (120ms) and fade-out (900ms)
    fi = int(0.12 * SR)
    fo = int(0.90 * SR)
    stereo[:fi] *= np.linspace(0, 1, fi)[:, None]
    stereo[-fo:] *= np.linspace(1, 0, fo)[:, None]
    return stereo.astype(np.float32)


def main() -> None:
    timings = json.loads((CONTRACTS_DIR / "vo-timings.json").read_text())
    si = json.loads((AUDIO_DIR / "speech-intervals.json").read_text())["speech_intervals"]
    scenes = {s["id"]: s for s in timings["scenes"]}
    total_s = float(timings["total_duration_s"])
    n_samples = int(round(total_s * SR))

    vo, sr_vo = sf.read(str(AUDIO_DIR / "voiceover-master.wav"), dtype="float32", always_2d=True)
    assert sr_vo == SR
    vo = vo[:n_samples] if len(vo) >= n_samples else np.pad(vo, ((0, n_samples - len(vo)), (0, 0)))

    s1, s2, s3 = scenes["scene1_hook"], scenes["scene2_notch_glass"], scenes["scene3_kinetic_beat"]
    s4, s5, s6 = scenes["scene4_standby_studio"], scenes["scene5_tech_stack"], scenes["scene6_outro"]

    # Frame-locked cue timestamps driven directly by Whisper word timings
    cues: dict[str, float] = {
        "s1_error_thud": find_word_t(s1, ["stuck", "dead"], 0.36),
        "s1_white_punch": find_word_t(s1, ["dead"], 0.44),
        "s1_shatter_drop": find_word_t(s1, ["meet", "verse"], 0.54),
        "s2_notch_expand": find_word_t(s2, ["track", "drops", "alive"], 0.42),
        "s2_glass_shimmer": find_word_t(s2, ["liquid", "glass", "bending"], 0.65),
        "s3_key_thock": find_word_t(s3, ["one", "tap", "unlocks"], 0.04),
        "s3_flip_terminal": find_word_t(s3, ["terminal", "code"], 0.22),
        "s3_flip_stars": find_word_t(s3, ["star", "drifting"], 0.34),
        "s3_msg_pop": find_word_t(s3, ["thread", "text", "scrolling"], 0.48),
        "s3_click_through": find_word_t(s3, ["click", "words"], 0.68),
        "s3_kick_pulse": find_word_t(s3, ["kick", "lands"], 0.85),
        "s4_tap_b": find_word_t(s4, ["b", "tap"], 0.09),
        "s4_needle_drop": find_word_t(s4, ["vinyl", "spinning"], 0.32),
        "s4_studio_cut": find_word_t(s4, ["studio", "open"], 0.56),
        "s4_swatch_tick": find_word_t(s4, ["shade", "every"], 0.72),
        "s4_font_tick": find_word_t(s4, ["font"], 0.80),
        "s4_sync_tick": find_word_t(s4, ["millisecond", "sync"], 0.90),
        "s5_pill_1": find_word_t(s5, ["native"], 0.04),
        "s5_pill_2": find_word_t(s5, ["instant"], 0.24),
        "s5_pause_click": find_word_t(s5, ["zero", "cpu", "pause"], 0.44),
        "s5_bass_spike": find_word_t(s5, ["sound", "pure"], 0.76),
        "s6_star_click": find_word_t(s6, ["star", "github"], 0.68),
    }

    print("=== Synthesizing 116 BPM indie-electronic groove bed ===")
    music = build_music_bed(n_samples, si, cues["s5_pause_click"], cues["s1_shatter_drop"], cues["s5_bass_spike"])
    sf.write(str(PUBLIC_AUDIO_DIR / "music-bed.wav"), music, SR, subtype="PCM_24")

    print("=== Layering frame-locked SFX stem ===")
    sfx = np.zeros((n_samples, 2), dtype=np.float32)
    office_ogg = sorted((SOUNDS_DIR / "office").glob("letter-down-*.ogg"))
    retro_ogg = sorted((SOUNDS_DIR / "retro").glob("letter-down-*.ogg"))
    thock_clip = load_ogg_stereo(retro_ogg[0], gain_db=-9.0) if retro_ogg else sfx_toggle_click()
    tick_clip = load_ogg_stereo(office_ogg[0], gain_db=-12.0) if office_ogg else sfx_toggle_click()
    tick2_clip = load_ogg_stereo(office_ogg[3 % len(office_ogg)], gain_db=-12.0) if office_ogg else sfx_toggle_click()

    # Scene 1
    place(sfx, sfx_error_thud(), cues["s1_error_thud"], 0.85)
    place(sfx, sfx_whoosh(0.32, 320, 3200, seed=1), cues["s1_shatter_drop"] - 0.14, 0.90)
    place(sfx, sfx_bass_drop(0.70, 175, 44), cues["s1_shatter_drop"], 0.95)
    # Scene 2
    place(sfx, sfx_pneumatic_expand(), cues["s2_notch_expand"], 0.90)
    place(sfx, sfx_glass_shimmer(), cues["s2_glass_shimmer"], 0.90)
    # Scene 3
    place(sfx, thock_clip, cues["s3_key_thock"], 0.95)
    place(sfx, sfx_whoosh(0.24, 520, 2600, seed=31, amp=0.28), cues["s3_flip_terminal"] - 0.08, 0.85)
    place(sfx, sfx_whoosh(0.24, 620, 3100, seed=32, amp=0.28), cues["s3_flip_stars"] - 0.08, 0.85)
    place(sfx, sfx_msg_pop(), cues["s3_msg_pop"], 0.85)
    place(sfx, sfx_whoosh(0.26, 400, 2200, seed=33, amp=0.24), cues["s3_click_through"] - 0.08, 0.78)
    place(sfx, sfx_bass_drop(0.78, 160, 40, amp=0.68), cues["s3_kick_pulse"], 1.0)
    # Scene 4
    place(sfx, thock_clip, cues["s4_tap_b"], 1.05)
    place(sfx, sfx_needle_drop(), cues["s4_needle_drop"], 0.95)
    place(sfx, sfx_whoosh(0.28, 420, 2400, seed=41, amp=0.26), cues["s4_studio_cut"] - 0.10, 0.82)
    place(sfx, tick_clip, cues["s4_swatch_tick"], 0.88)
    place(sfx, tick2_clip, cues["s4_font_tick"], 0.88)
    place(sfx, tick_clip, cues["s4_sync_tick"], 0.92)
    # Scene 5
    place(sfx, sfx_pill_pop(540), cues["s5_pill_1"], 0.90)
    place(sfx, sfx_pill_pop(680), cues["s5_pill_2"], 0.90)
    place(sfx, sfx_toggle_click(), cues["s5_pause_click"], 0.96)
    place(sfx, sfx_bass_drop(0.68, 175, 42, amp=0.62), cues["s5_bass_spike"], 0.98)
    place(sfx, sfx_riser(max(0.65, s6["start_s"] - cues["s5_bass_spike"] + 0.18)), cues["s5_bass_spike"], 0.82)
    # Scene 6
    place(sfx, tick2_clip, cues["s6_star_click"], 0.95)
    place(sfx, sfx_final_chime(), cues["s6_star_click"] + 0.03, 0.85)

    sf.write(str(AUDIO_DIR / "sfx-stem.wav"), sfx, SR, subtype="PCM_24")
    cues_frames = {k: {"time_s": round(v, 3), "frame": int(round(v * FPS))} for k, v in cues.items()}
    (CONTRACTS_DIR / "sfx-cues.json").write_text(json.dumps(cues_frames, indent=2))

    # Mix 3 layers
    mix_raw = vo * 0.98 + music * 0.86 + sfx * 0.84
    pk = float(np.max(np.abs(mix_raw)))
    if pk > 0.95:
        mix_raw *= 0.93 / pk
    raw_mix_path = AUDIO_DIR / "mix-raw.wav"
    sf.write(str(raw_mix_path), mix_raw, SR, subtype="PCM_24")

    final_mix_path = PUBLIC_AUDIO_DIR / "mix-master.wav"
    p1 = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-i", str(raw_mix_path), "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=8.0:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    js = json.loads(p1.stderr[p1.stderr.rfind("{") : p1.stderr.rfind("}") + 1])
    af2 = (
        f"loudnorm=I=-14.0:TP=-1.5:LRA=8.0:"
        f"measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
        f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:"
        f"offset={js['target_offset']}:linear=true"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "warning", "-i", str(raw_mix_path), "-af", af2, "-ac", "2", "-ar", str(SR), "-c:a", "pcm_s24le", str(final_mix_path)],
        check=True,
    )

    m = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(final_mix_path), "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    for line in m.stderr.splitlines():
        if ("I:" in line and "LUFS" in line) or "mean_volume:" in line or "max_volume:" in line or "LRA:" in line:
            print(" ", line.strip())
    print(f"=== Wrote {final_mix_path} ({total_s:.3f}s, {len(cues_frames)} synced SFX cues) ===")


if __name__ == "__main__":
    main()
