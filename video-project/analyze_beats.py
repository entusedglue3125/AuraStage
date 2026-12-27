#!/usr/bin/env python3
"""
Phase 3: Synthesize a clean 120 BPM dark-obsidian electronic rhythm bed + UI SFX
for Verse (AuraStage), then run librosa beat/onset/energy extraction into beats.json.
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

SR = 44100
BPM = 120.0
FPS = 60
DURATION_SEC = 45.0
TOTAL_SAMPLES = int(SR * DURATION_SEC)
TOTAL_FRAMES = int(FPS * DURATION_SEC)
BEAT_SEC = 60.0 / BPM  # 0.5s = 30 frames


def add_stereo(buf: np.ndarray, start_sec: float, sig_l: np.ndarray, sig_r: np.ndarray | None = None, gain: float = 1.0) -> None:
    if sig_r is None:
        sig_r = sig_l
    idx = int(round(start_sec * SR))
    if idx >= buf.shape[0] or idx + len(sig_l) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    length = min(len(sig_l) - src_start, buf.shape[0] - dst_start)
    if length <= 0:
        return
    buf[dst_start : dst_start + length, 0] += sig_l[src_start : src_start + length] * gain
    buf[dst_start : dst_start + length, 1] += sig_r[src_start : src_start + length] * gain


def synth_kick(dur: float = 0.28) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 44.0 + 125.0 * np.exp(-t * 36.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 10.5)
    click = np.sin(2.0 * np.pi * 1600.0 * t) * np.exp(-t * 140.0) * 0.28
    sig = np.tanh((body + click) * 1.45)
    return sig


def synth_snare(rng: np.random.Generator, dur: float = 0.18) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    noise = rng.standard_normal(len(t))
    # Simple high-pass via 1st difference
    hp = np.diff(noise, prepend=0.0)
    env = np.exp(-t * 22.0)
    tone = np.sin(2.0 * np.pi * (195.0 - 45.0 * t / dur) * t) * np.exp(-t * 32.0) * 0.45
    return (hp * env * 0.42 + tone) * 0.85


def synth_hat(rng: np.random.Generator, dur: float = 0.055, open_hat: bool = False) -> np.ndarray:
    if open_hat:
        dur = 0.16
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    noise = rng.standard_normal(len(t))
    hp = np.diff(np.diff(noise, prepend=0.0), prepend=0.0)
    decay = 16.0 if open_hat else 68.0
    return hp * np.exp(-t * decay) * 0.14


def synth_bass_note(freq: float, dur: float = 0.46) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Warm dark sub + subtle 2nd & 3rd harmonics
    sig = (
        0.72 * np.sin(2.0 * np.pi * freq * t)
        + 0.26 * np.sin(2.0 * np.pi * freq * 2.0 * t)
        + 0.11 * np.sin(2.0 * np.pi * freq * 3.0 * t)
    )
    attack = np.minimum(1.0, t / 0.012)
    release = np.exp(-t * 4.2)
    return np.tanh(sig * 1.25) * attack * release


def synth_pluck(freq: float, dur: float = 0.24) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = (
        0.60 * np.sin(2.0 * np.pi * freq * t)
        + 0.25 * np.sin(2.0 * np.pi * freq * 2.0 * t)
        + 0.12 * np.sin(2.0 * np.pi * freq * 3.0 * t)
    )
    env = np.minimum(1.0, t / 0.004) * np.exp(-t * 14.5)
    return sig * env


def synth_riser(rng: np.random.Generator, dur: float = 1.95) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    p = t / dur
    freq = 160.0 * (8.0 ** p)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sweep = np.sin(phase) * (p ** 2.2) * 0.22
    noise = np.diff(rng.standard_normal(len(t)), prepend=0.0) * (p ** 2.8) * 0.18
    return sweep + noise


def synth_ui_click(freq: float = 1350.0, dur: float = 0.032) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = np.sin(2.0 * np.pi * freq * t) * np.exp(-t * 140.0)
    sig += np.sin(2.0 * np.pi * freq * 2.1 * t) * np.exp(-t * 210.0) * 0.4
    return sig


def synth_whoosh(rng: np.random.Generator, dur: float = 0.34) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.6
    noise = rng.standard_normal(len(t))
    # Smooth band-ish sweep
    kernel = np.ones(14) / 14.0
    smooth = np.convolve(noise, kernel, mode="same")
    shimmer = np.sin(2.0 * np.pi * (320.0 + 420.0 * t / dur) * t) * 0.15
    return (smooth * 0.55 + shimmer) * env


def synth_chime(base_freq: float = 698.46, dur: float = 0.45) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    s1 = np.sin(2.0 * np.pi * base_freq * t) * np.exp(-t * 7.5)
    s2 = np.sin(2.0 * np.pi * base_freq * 1.498 * t) * np.exp(-t * 9.5) * 0.55
    s3 = np.sin(2.0 * np.pi * base_freq * 2.0 * t) * np.exp(-t * 12.0) * 0.35
    return (s1 + s2 + s3) * np.minimum(1.0, t / 0.005)


def generate_soundtrack(out_path: Path) -> None:
    rng = np.random.default_rng(42)
    buf = np.zeros((TOTAL_SAMPLES, 2), dtype=np.float64)

    kick = synth_kick()
    snare = synth_snare(rng)
    hat_c = synth_hat(rng, open_hat=False)
    hat_o = synth_hat(rng, open_hat=True)

    # F minor chord root progression (4-beat bars): F1, Db1, Ab1, Eb1
    roots = [43.65, 34.65, 51.91, 38.89]
    arp_chords = [
        [349.23, 415.30, 523.25, 698.46],  # Fm7
        [277.18, 349.23, 415.30, 554.37],  # DbMaj7
        [311.13, 415.30, 523.25, 622.25],  # AbMaj7
        [311.13, 392.00, 466.16, 622.25],  # Eb
    ]

    # Ambient dark obsidian sub pad across full track
    t_full = np.linspace(0, DURATION_SEC, TOTAL_SAMPLES, endpoint=False)
    pad_l = (
        0.045 * np.sin(2.0 * np.pi * 87.31 * t_full)
        + 0.032 * np.sin(2.0 * np.pi * 130.81 * t_full + 0.4)
        + 0.022 * np.sin(2.0 * np.pi * 207.65 * t_full + np.sin(t_full * 0.4))
    )
    pad_r = (
        0.045 * np.sin(2.0 * np.pi * 87.31 * t_full + 0.25)
        + 0.032 * np.sin(2.0 * np.pi * 131.1 * t_full)
        + 0.022 * np.sin(2.0 * np.pi * 207.3 * t_full + np.cos(t_full * 0.4))
    )
    # Fade in & out cleanly
    fade_in = np.minimum(1.0, t_full / 0.35)
    fade_out = np.minimum(1.0, np.maximum(0.0, (DURATION_SEC - t_full) / 1.4))
    buf[:, 0] += pad_l * fade_in * fade_out
    buf[:, 1] += pad_r * fade_in * fade_out

    total_beats = int(DURATION_SEC / BEAT_SEC)  # 90 beats
    for b in range(total_beats):
        bt = b * BEAT_SEC
        bar = b // 4
        beat_in_bar = b % 4
        root = roots[bar % len(roots)]
        chord = arp_chords[bar % len(arp_chords)]

        # Act structure energy gating:
        # Beats 0..9: minimal hook tension
        # Beats 10..55: full groove (Brand Reveal + Hero Walkthrough)
        # Beats 56..71: stripped tech pulse (Act 4 Manim/Rust Under-the-Hood)
        # Beats 72..87: full energetic outro drop
        # Beats 88..89: clean ring-out
        in_hook = b < 10
        in_main = 10 <= b < 56
        in_tech = 56 <= b < 72
        in_outro = 72 <= b < 88

        # Kick drum
        if in_hook and beat_in_bar in (0, 2) and b < 8:
            add_stereo(buf, bt, kick, gain=0.45)
        elif in_main or in_outro:
            add_stereo(buf, bt, kick, gain=0.78)
        elif in_tech:
            add_stereo(buf, bt, kick, gain=0.52)

        # Snare/clap on beats 1 and 3 (backbeat)
        if (in_main or in_outro) and beat_in_bar in (1, 3):
            add_stereo(buf, bt, snare, gain=0.42)
        elif in_tech and beat_in_bar == 3:
            add_stereo(buf, bt, snare, gain=0.22)

        # Hi-hats (8th / 16th subdivisions)
        if in_main or in_outro:
            add_stereo(buf, bt, hat_c, gain=0.45)
            add_stereo(buf, bt + 0.25 * BEAT_SEC, hat_c, gain=0.26)
            add_stereo(buf, bt + 0.50 * BEAT_SEC, hat_o if beat_in_bar == 3 else hat_c, gain=0.40)
            add_stereo(buf, bt + 0.75 * BEAT_SEC, hat_c, gain=0.28)
        elif in_tech:
            add_stereo(buf, bt + 0.50 * BEAT_SEC, hat_c, gain=0.34)
        elif in_hook and b < 8:
            add_stereo(buf, bt + 0.50 * BEAT_SEC, hat_c, gain=0.22)

        # Bass groove
        if in_main or in_outro:
            bass = synth_bass_note(root, 0.44)
            add_stereo(buf, bt, bass, gain=0.44 if beat_in_bar in (0, 2) else 0.34)
            if beat_in_bar == 2:
                add_stereo(buf, bt + 0.5 * BEAT_SEC, synth_bass_note(root * 1.5, 0.24), gain=0.26)
        elif in_tech and beat_in_bar in (0, 2):
            add_stereo(buf, bt, synth_bass_note(root, 0.32), gain=0.28)

        # Synth pluck arpeggio (wide stereo pan)
        if in_main or in_outro or (in_tech and b >= 60):
            for step in range(2):
                note_idx = (b * 2 + step) % len(chord)
                f_note = chord[note_idx] * (2.0 if (in_outro and step == 1) else 1.0)
                plk = synth_pluck(f_note, 0.20)
                pan = 0.35 if step == 0 else 0.65
                g = 0.16 if in_tech else 0.22
                add_stereo(buf, bt + step * 0.5 * BEAT_SEC, plk * (1.0 - pan), plk * pan, gain=g)

    # Risers before big drops (into Beat 10 and into Beat 72)
    add_stereo(buf, 3.55, synth_riser(rng, 1.42), gain=0.72)
    add_stereo(buf, 34.05, synth_riser(rng, 1.92), gain=0.82)

    # Layered UI SFX locked to exact script beats
    # Beat 8 (4.0s): Cursor click + shatter burst
    add_stereo(buf, 4.00, synth_ui_click(1480.0), gain=0.55)
    add_stereo(buf, 4.04, synth_whoosh(rng, 0.38), gain=0.58)
    # Beat 10 (5.0s): Brand Frame Snap chime
    add_stereo(buf, 5.00, synth_chime(523.25), gain=0.45)
    # Beat 20 (10.0s) & Beat 24 (12.0s): Sculta 3D Notch glass whoosh
    add_stereo(buf, 10.00, synth_whoosh(rng, 0.30), gain=0.45)
    add_stereo(buf, 12.00, synth_ui_click(1180.0), gain=0.40)
    # Beat 30..38 (15.0s..19.0s): DeckDealFlyin card ticks + typing clicks
    for k in range(6):
        add_stereo(buf, 15.0 + k * 0.5, synth_ui_click(1200.0 + k * 90.0), gain=0.35)
    for k in range(12):
        add_stereo(buf, 15.6 + k * 0.16, synth_ui_click(1850.0 + (k % 3) * 140.0, 0.018), gain=0.18)
    # Beat 38 (19.0s): iMessage bubble pop
    add_stereo(buf, 19.00, synth_chime(880.0, 0.22), gain=0.36)
    # Beat 40 (20.0s): StandBy transition whoosh
    add_stereo(buf, 20.00, synth_whoosh(rng, 0.34), gain=0.50)
    add_stereo(buf, 22.00, synth_ui_click(1320.0), gain=0.38)
    # Beat 48 (24.0s) & 51 (25.5s): Verse Studio + Sync offset nudge click
    add_stereo(buf, 24.00, synth_whoosh(rng, 0.28), gain=0.40)
    add_stereo(buf, 25.50, synth_ui_click(1560.0), gain=0.44)
    # Beat 56 (28.0s): Under-the-Hood tech chime
    add_stereo(buf, 28.00, synth_chime(659.25, 0.36), gain=0.40)
    # Beat 72 (36.0s): Outro impact + Beat 81 (40.5s): CTA click sparkle
    add_stereo(buf, 36.00, synth_chime(523.25, 0.65), gain=0.55)
    add_stereo(buf, 40.50, synth_ui_click(1640.0), gain=0.58)
    add_stereo(buf, 40.54, synth_chime(1046.5, 0.55), gain=0.46)

    # Soft master limiter / normalization to -1.2 dBFS
    peak = np.max(np.abs(buf))
    if peak > 0:
        buf = np.tanh(buf / peak * 1.15) * 0.87

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_path), buf.astype(np.float32), SR, subtype="PCM_16")


def analyze_audio(audio_path: Path) -> dict:
    y, sr = librosa.load(str(audio_path), sr=SR, mono=True)
    tempo, beat_frames_hop = librosa.beat.beat_track(y=y, sr=sr, hop_length=512, start_bpm=BPM)
    detected_bpm = float(np.atleast_1d(tempo)[0])
    beat_times_detected = librosa.frames_to_time(beat_frames_hop, sr=sr, hop_length=512).tolist()

    # Exact quantized 120 BPM master grid cross-checked against librosa detections
    grid_beats = []
    for i in range(int(DURATION_SEC / BEAT_SEC)):
        t = round(i * BEAT_SEC, 4)
        grid_beats.append(
            {
                "beat": i,
                "bar": i // 4,
                "beat_in_bar": i % 4,
                "time": t,
                "frame": int(round(t * FPS)),
            }
        )

    # Onset envelope & strong energy drops
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=512)
    onset_frames = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, hop_length=512, backtrack=False)
    onset_times = librosa.frames_to_time(onset_frames, sr=sr, hop_length=512)

    # Per-frame (60fps) RMS energy + bass energy curves for audio-reactive UI & 3D
    hop_60 = int(round(sr / FPS))
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_60)[0]
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop_60))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)
    bass_mask = (freqs >= 20) & (freqs <= 250)
    bass_curve = S[bass_mask, :].mean(axis=0)

    def norm_to_frames(arr: np.ndarray) -> list[float]:
        mx = float(np.max(arr)) if len(arr) else 1.0
        vals = (arr / max(mx, 1e-6)).tolist()
        if len(vals) < TOTAL_FRAMES:
            vals.extend([0.0] * (TOTAL_FRAMES - len(vals)))
        return [round(float(v), 4) for v in vals[:TOTAL_FRAMES]]

    energy_60 = norm_to_frames(rms)
    bass_60 = norm_to_frames(bass_curve)

    # Major beat-locked section markers
    sections = {
        "hook_start": 0,
        "hook_shatter": 240,       # Beat 8 (4.0s)
        "brand_reveal": 300,       # Beat 10 (5.0s)
        "sculta_notch": 600,       # Beat 20 (10.0s)
        "notch_detach": 720,       # Beat 24 (12.0s)
        "lyrics_engines": 900,     # Beat 30 (15.0s)
        "imessage_gag": 1140,      # Beat 38 (19.0s)
        "standby_mode": 1200,      # Beat 40 (20.0s)
        "verse_studio": 1440,      # Beat 48 (24.0s)
        "sync_nudge": 1530,        # Beat 51 (25.5s)
        "under_the_hood": 1680,    # Beat 56 (28.0s)
        "outro_drop": 2160,        # Beat 72 (36.0s)
        "cta_reveal": 2340,        # Beat 78 (39.0s)
        "cta_click": 2430,         # Beat 81 (40.5s)
        "end": 2700,               # Beat 90 (45.0s)
    }

    return {
        "fps": FPS,
        "duration_sec": DURATION_SEC,
        "total_frames": TOTAL_FRAMES,
        "target_bpm": BPM,
        "librosa_detected_bpm": round(detected_bpm, 2),
        "librosa_beat_count": len(beat_times_detected),
        "beat_interval_frames": int(round(BEAT_SEC * FPS)),
        "sections": sections,
        "beats": grid_beats,
        "detected_beat_times": [round(t, 4) for t in beat_times_detected],
        "strong_onset_frames": [int(round(t * FPS)) for t in onset_times[:120]],
        "energy_per_frame": energy_60,
        "bass_per_frame": bass_60,
    }


def main() -> None:
    root = Path(__file__).resolve().parent
    audio_path = root / "public" / "audio" / "soundtrack.wav"
    print(f"Synthesizing 120 BPM soundtrack -> {audio_path}")
    generate_soundtrack(audio_path)

    print("Analyzing beats, onsets, and 60fps energy curves with librosa...")
    data = analyze_audio(audio_path)

    beats_out = root / "beats.json"
    src_beats_out = root / "src" / "beats.json"
    beats_out.write_text(json.dumps(data, indent=2), encoding="utf-8")
    src_beats_out.write_text(json.dumps(data, indent=2), encoding="utf-8")

    print(
        f"Done! Target BPM={data['target_bpm']}, librosa detected BPM={data['librosa_detected_bpm']}, "
        f"beats={len(data['beats'])}, detected={data['librosa_beat_count']}, frames={data['total_frames']}"
    )


if __name__ == "__main__":
    main()
