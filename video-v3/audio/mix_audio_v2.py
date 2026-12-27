#!/usr/bin/env python3
"""Mix Verse v3 rhythmic VO + dynamic duck/swell music bed + exact foley hits & repo .ogg SFX.

- Ducks background music by -5 dB during voice clips
- Swells smoothly (+4 dB over 250ms cosine ramp) in silent gaps
- Exact foley hits:
  * 00:04.0  White-box shatter
  * 00:18.8  Glass shimmer
  * 00:38.8  Bass kick pulse
  * 00:45.2  Turntable needle drop
- Subtle repo .ogg clicks on key switches (1/5/6/8/9/0/B), Studio clicks, and Pause
- Masters final public/audio/mix-master.wav to -14.0 LUFS / TP < -1.0 dB
"""

from __future__ import annotations

import json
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
TOTAL_DURATION_S = 82.300
N_SAMPLES = int(round(TOTAL_DURATION_S * SR))


def load_ogg_stereo(path: Path, gain_db: float = 0.0) -> np.ndarray:
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    if sr != SR:
        g = np.gcd(sr, SR)
        data = np.stack([signal.resample_poly(data[:, c], SR // g, sr // g) for c in range(data.shape[1])], axis=1).astype(np.float32)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    pk = float(np.max(np.abs(data)))
    if pk > 1e-6:
        data = data * (10.0 ** (-1.0 / 20.0) / pk)
    return data * float(10.0 ** (gain_db / 20.0))


def place_stereo(buf: np.ndarray, clip: np.ndarray, t_s: float, gain: float = 1.0) -> None:
    i0 = int(round(t_s * SR))
    if i0 < 0:
        clip = clip[-i0:]
        i0 = 0
    if i0 >= len(buf) or len(clip) == 0:
        return
    i1 = min(len(buf), i0 + len(clip))
    buf[i0:i1] += clip[: i1 - i0] * gain


def build_music_bed(speech_intervals: list[list[float]]) -> np.ndarray:
    """Warm minimalist dark-studio electronic pulse bed (104 BPM, Am9/Fmaj7/Dm7/Em7)."""
    t = np.arange(N_SAMPLES, dtype=np.float64) / SR
    bpm = 104.0
    beat_len = 60.0 / bpm
    bar_len = beat_len * 4.0

    # Deep warm sub-bass progression (A1 -> F1 -> D2 -> E1)
    bass_roots = [55.00, 43.65, 73.42, 41.20]
    pad_chords = [
        [220.00, 261.63, 329.63, 392.00],  # Am7
        [174.61, 220.00, 261.63, 329.63],  # Fmaj7
        [146.83, 220.00, 261.63, 349.23],  # Dm7
        [164.81, 196.00, 246.94, 329.63],  # Em7
    ]

    bar_idx = np.floor(t / bar_len).astype(np.int64) % 4
    beat_phase = (t % beat_len) / beat_len

    # Smooth low sub pulse
    sub_env = np.power(np.maximum(0.0, 1.0 - beat_phase * 1.15), 1.4) * 0.65 + 0.35
    sub_freq = np.take(bass_roots, bar_idx)
    sub_phase = np.cumsum(2.0 * np.pi * sub_freq / SR)
    sub = np.sin(sub_phase) * sub_env * 0.24

    # Soft muffled kick thump every beat (gentle foundation, drops on 00:04.3 & stops on pause ~67-71s)
    kick_env = np.exp(-beat_phase * beat_len * 18.0)
    kick_pitch = 48.0 + 72.0 * np.exp(-beat_phase * beat_len * 42.0)
    kick_phase = np.cumsum(2.0 * np.pi * kick_pitch / SR)
    kick = np.sin(kick_phase) * kick_env * 0.14
    # Drop kick out gently during quiet intro (0..4.0) and during Beat 8 pause (~66.2..71.2)
    kick_mask = np.where((t >= 4.0) & ~((t >= 66.2) & (t < 71.2)) & (t < 79.8), 1.0, 0.25)
    kick *= kick_mask

    # Stereo analog warm pad with slow chorus detune
    pad_l = np.zeros(N_SAMPLES, dtype=np.float64)
    pad_r = np.zeros(N_SAMPLES, dtype=np.float64)
    for c_idx, chord in enumerate(pad_chords):
        w = np.where(bar_idx == c_idx, 1.0, 0.0)
        # Smooth 400ms crossfade between chords
        k_len = int(0.40 * SR)
        win = np.hanning(k_len); win /= win.sum()
        w_sm = signal.fftconvolve(w, win, mode="same")
        for n_i, freq in enumerate(chord):
            det = 0.28 + n_i * 0.11
            pad_l += w_sm * 0.032 * (np.sin(2.0 * np.pi * (freq - det) * t) + 0.25 * np.sin(2.0 * np.pi * 2.0 * freq * t))
            pad_r += w_sm * 0.032 * (np.sin(2.0 * np.pi * (freq + det) * t) + 0.25 * np.sin(2.0 * np.pi * 2.0 * freq * t))

    # Gentle warm analog low-pass on pad (tighter during Beat 8 57.6..72.5)
    sos_pad = signal.butter(3, 920.0, btype="lowpass", fs=SR, output="sos")
    pad_l = signal.sosfilt(sos_pad, pad_l)
    pad_r = signal.sosfilt(sos_pad, pad_r)

    # Restrained muted eighth-note hi-hat tick texture
    rng = np.random.default_rng(77)
    noise = rng.normal(0.0, 1.0, N_SAMPLES)
    sos_hat = signal.butter(2, [4200.0, 9500.0], btype="bandpass", fs=SR, output="sos")
    hat_noise = signal.sosfilt(sos_hat, noise)
    eighth_phase = (t % (beat_len * 0.5)) / (beat_len * 0.5)
    hat_env = np.exp(-eighth_phase * (beat_len * 0.5) * 48.0)
    hat = hat_noise * hat_env * 0.022 * kick_mask

    bed_l = sub + kick + pad_l + hat
    bed_r = sub + kick + pad_r + hat * 0.85
    bed = np.stack([bed_l, bed_r], axis=1).astype(np.float32)

    # Base bed level around -18.5 dBFS RMS before dynamic duck/swell
    rms = float(np.sqrt(np.mean(bed ** 2)))
    if rms > 1e-6:
        bed *= float(10.0 ** (-18.5 / 20.0) / rms)

    # Dynamic ducking (-5 dB during voice clips) and smooth swell (+4 dB over 250ms in gaps)
    # Build per-sample target dB envelope: base 0 dB -> -5 dB during speech, +4 dB relative (i.e. +4 from base? No: -5 dB in speech, swell +4 dB -> -1 dB in gaps, smooth 250ms cosine ramp)
    is_speech = np.zeros(N_SAMPLES, dtype=np.float64)
    for s, e in speech_intervals:
        i0 = max(0, int(round((s - 0.04) * SR)))
        i1 = min(N_SAMPLES, int(round((e + 0.06) * SR)))
        is_speech[i0:i1] = 1.0

    # Smooth 250ms transition using raised-cosine kernel
    ramp_n = int(0.250 * SR)
    ramp_k = np.hanning(ramp_n * 2)
    ramp_k /= ramp_k.sum()
    speech_smooth = signal.fftconvolve(is_speech, ramp_k, mode="same")
    speech_smooth = np.clip(speech_smooth, 0.0, 1.0)

    # Silent gap = +0 dB (swelled), speech = -5 dB; note relative swell from speech -> gap = +5 dB (~+4 to +5 dB clear lift)
    gain_db = -5.0 * speech_smooth + (-1.0) * (1.0 - speech_smooth)  # -5 dB under VO, -1 dB (+4 dB swell) in gaps
    gain_lin = (10.0 ** (gain_db / 20.0)).astype(np.float32)

    # Soft global fade-in (0.4s) and fade-out (1.6s)
    fi = int(0.4 * SR); fo = int(1.6 * SR)
    gain_lin[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    gain_lin[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)

    return bed * gain_lin[:, None]


def make_white_box_shatter(dur_s: float = 0.85) -> np.ndarray:
    """Crisp crystalline shatter + tight transient snap for 00:04.0."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(404)

    # Short sub impact snap
    snap = np.sin(2.0 * np.pi * np.cumsum((190.0 * np.exp(-t * 28.0) + 48.0) / SR)) * np.exp(-t * 14.0) * 0.52

    # Filtered burst of crystalline shards
    raw_n = rng.normal(0.0, 1.0, n)
    sos_hi = signal.butter(3, [2200.0, 13000.0], btype="bandpass", fs=SR, output="sos")
    burst = signal.sosfilt(sos_hi, raw_n) * np.exp(-t * 7.5) * 0.42

    # Discrete glittering glass tinkles staggered 0..320ms
    l_ch = snap + burst
    r_ch = snap + burst * 0.9
    for idx in range(16):
        delay = float(rng.uniform(0.0, 0.34))
        freq = float(rng.uniform(2600.0, 7400.0))
        d_env = np.where(t >= delay, np.exp(-(t - delay) * float(rng.uniform(14.0, 32.0))), 0.0)
        tone = np.sin(2.0 * np.pi * freq * np.maximum(0.0, t - delay)) * d_env * float(rng.uniform(0.04, 0.09))
        pan = float(rng.uniform(0.15, 0.85))
        l_ch += tone * (1.0 - pan)
        r_ch += tone * pan

    return np.stack([l_ch, r_ch], axis=1).astype(np.float32) * 0.55


def make_glass_shimmer(dur_s: float = 1.45) -> np.ndarray:
    """Silky optical liquid glass harmonic shimmer for 00:18.8."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    env = (np.clip(t / 0.14, 0.0, 1.0) ** 1.5) * np.exp(-t * 2.4)
    freqs_l = [1046.5, 1567.98, 2093.0, 2637.0]
    freqs_r = [1049.2, 1564.80, 2098.4, 2631.5]
    amps = [0.36, 0.26, 0.18, 0.10]
    sig_l = np.zeros(n, dtype=np.float64)
    sig_r = np.zeros(n, dtype=np.float64)
    for i, amp in enumerate(amps):
        mod = 0.84 + 0.16 * np.sin(2.0 * np.pi * (3.1 + i * 0.8) * t + i)
        sig_l += amp * mod * np.sin(2.0 * np.pi * freqs_l[i] * t)
        sig_r += amp * mod * np.sin(2.0 * np.pi * freqs_r[i] * t)
    sos = signal.butter(2, 720.0, btype="highpass", fs=SR, output="sos")
    out = np.stack([signal.sosfilt(sos, sig_l * env), signal.sosfilt(sos, sig_r * env)], axis=1)
    return out.astype(np.float32) * 0.28


def make_bass_kick_pulse(dur_s: float = 0.72) -> np.ndarray:
    """Deep physical 52Hz screen-shake kick hit for 00:38.8."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    pitch = 52.0 + 135.0 * np.exp(-t * 36.0)
    phase = np.cumsum(2.0 * np.pi * pitch / SR)
    body = np.sin(phase) * np.exp(-t * 5.8) * 0.85
    punch = np.sin(2.0 * np.pi * 165.0 * t) * np.exp(-t * 42.0) * 0.35
    sig = np.tanh((body + punch) * 1.15) * 0.62
    return np.stack([sig, sig], axis=1).astype(np.float32)


def make_needle_drop(dur_s: float = 0.90) -> np.ndarray:
    """Warm vinyl stylus touch-down click + delicate analog groove dust for 00:45.2."""
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(452)
    thump = np.sin(2.0 * np.pi * 96.0 * t) * np.exp(-t * 28.0) * 0.48
    click = rng.normal(0.0, 1.0, n) * np.exp(-t * 140.0) * 0.36
    sos_bp = signal.butter(2, [450.0, 3800.0], btype="bandpass", fs=SR, output="sos")
    click = signal.sosfilt(sos_bp, click)
    # Soft faint groove crackle tail
    crackle = np.zeros(n, dtype=np.float64)
    for idx in rng.integers(int(0.04 * SR), n, size=18):
        crackle[idx] = float(rng.uniform(-0.12, 0.12))
    sos_cr = signal.butter(2, [1200.0, 5200.0], btype="bandpass", fs=SR, output="sos")
    crackle = signal.sosfilt(sos_cr, crackle) * np.exp(-t * 1.8)
    mono = (thump + click + crackle) * 0.55
    return np.stack([mono, mono * 0.94], axis=1).astype(np.float32)


def main() -> None:
    vo_path = AUDIO_DIR / "voiceover-master.wav"
    si_path = AUDIO_DIR / "speech-intervals.json"
    timings_path = CONTRACTS_DIR / "vo-timings.json"

    vo, sr_vo = sf.read(str(vo_path), dtype="float32", always_2d=True)
    assert sr_vo == SR, f"Expected {SR}Hz VO, got {sr_vo}"
    if len(vo) < N_SAMPLES:
        vo = np.pad(vo, ((0, N_SAMPLES - len(vo)), (0, 0)))
    else:
        vo = vo[:N_SAMPLES]

    si_data = json.loads(si_path.read_text())
    speech_intervals = si_data["speech_intervals"]

    print("=== Synthesizing ducked/swelled music bed (-5 dB VO / +4 dB gap swell over 250ms) ===")
    music = build_music_bed(speech_intervals)
    sf.write(str(PUBLIC_AUDIO_DIR / "music-bed.wav"), music, SR, subtype="PCM_24")

    print("=== Layering exact foley hits & repo .ogg UI SFX ===")
    sfx = np.zeros((N_SAMPLES, 2), dtype=np.float32)

    # Exact requested foley hits
    place_stereo(sfx, make_white_box_shatter(), 4.00, gain=0.92)
    place_stereo(sfx, make_glass_shimmer(), 18.80, gain=0.88)
    place_stereo(sfx, make_bass_kick_pulse(), 38.80, gain=0.95)
    place_stereo(sfx, make_needle_drop(), 45.20, gain=0.95)

    # Subtle real repo .ogg key clicks
    office_ogg = sorted((SOUNDS_DIR / "office").glob("letter-down-*.ogg"))
    key_cues: list[tuple[str, float, float]] = [
        ("key_1", 23.80, -17.0),
        ("key_5", 26.90, -17.0),
        ("key_6", 28.40, -17.0),
        ("key_8", 29.70, -17.0),
        ("key_9", 30.80, -17.0),
        ("key_0", 32.00, -17.0),
        ("tap_b", 42.10, -15.5),
        ("studio_font", 50.80, -18.0),
        ("studio_col", 52.60, -18.0),
        ("pause_click", 66.20, -15.5),
    ]
    cue_log = [
        {"name": "white_box_shatter", "time_s": 4.00},
        {"name": "glass_shimmer", "time_s": 18.80},
        {"name": "bass_kick_pulse", "time_s": 38.80},
        {"name": "needle_drop", "time_s": 45.20},
    ]
    for i, (name, ts, gdb) in enumerate(key_cues):
        if office_ogg:
            clip = load_ogg_stereo(office_ogg[i % len(office_ogg)], gain_db=gdb)
            place_stereo(sfx, clip, ts, gain=1.0)
            cue_log.append({"name": name, "time_s": ts, "file": office_ogg[i % len(office_ogg)].name})

    sf.write(str(AUDIO_DIR / "sfx-stem.wav"), sfx, SR, subtype="PCM_24")
    (AUDIO_DIR / "sfx-cues.json").write_text(json.dumps(cue_log, indent=2))

    # Mix: VO foreground + dynamic music bed + foley/SFX
    mix_raw = vo * 0.96 + music * 0.85 + sfx * 0.82
    peak = float(np.max(np.abs(mix_raw)))
    if peak > 0.96:
        mix_raw *= 0.94 / peak
    raw_mix_path = AUDIO_DIR / "mix-raw.wav"
    sf.write(str(raw_mix_path), mix_raw, SR, subtype="PCM_24")

    final_mix_path = PUBLIC_AUDIO_DIR / "mix-master.wav"
    # Two-pass loudnorm to -14.0 LUFS / TP -1.5 dBTP
    p1 = subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-i", str(raw_mix_path), "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=8.0:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    js = json.loads(p1.stderr[p1.stderr.rfind("{"):p1.stderr.rfind("}") + 1])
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
    # Mirror to audio/
    sf.write(str(AUDIO_DIR / "mix-master.wav"), *sf.read(str(final_mix_path), dtype="float32"), subtype="PCM_24")

    m = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(final_mix_path), "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    )
    for line in m.stderr.splitlines():
        if ("I:" in line and "LUFS" in line) or "mean_volume:" in line or "max_volume:" in line or "LRA:" in line:
            print(" ", line.strip())
    print(f"=== Wrote {final_mix_path} ({TOTAL_DURATION_S:.3f}s / {len(cue_log)} SFX cues) ===")


if __name__ == "__main__":
    main()
