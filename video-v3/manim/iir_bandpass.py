"""
Pure-2D cinema-grade 3-band single-pole IIR bandpass visualization for Verse v3.

Renders at 1920x1080 @ 60fps on pure obsidian (#000000), duration 6.0s (360 frames).
Designed as the full-bleed oscilloscope backdrop for Beat 8's IIR tail while leaving
the upper canvas completely open for Remotion's overlaid headline.
"""

from __future__ import annotations

import math
import numpy as np
from manim import (
    BLACK,
    CapStyleType,
    Dot,
    Line,
    ManimColor,
    Scene,
    Text,
    VGroup,
    VMobject,
    ValueTracker,
    config,
    linear,
)

# ── Canvas & Video Config ──────────────────────────────────────────────────────
config.pixel_width = 1920
config.pixel_height = 1080
config.frame_rate = 60
config.frame_width = 14.2222222222
config.frame_height = 8.0
config.background_color = BLACK

DURATION_S = 6.0
FPS = 60
TOTAL_FRAMES = int(round(DURATION_S * FPS))  # 360 frames

# ── Dark Studio OKLCH/Oklab Palette (Seed 250°, C <= 0.140, Rec.709 safe) ────
def _oklch_to_hex(L: float, C: float, H: float) -> str:
    L = max(0.0, min(1.0, L))
    target_c = max(0.0, min(0.21, C))
    rad = math.radians(H)

    def _to_lin(cv: float):
        a = cv * math.cos(rad)
        b = cv * math.sin(rad)
        l_ = L + 0.3963377774 * a + 0.2158037573 * b
        m_ = L - 0.1055613458 * a - 0.0638541728 * b
        s_ = L - 0.0894841775 * a - 1.2914855480 * b
        l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
        return (
            +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
        )

    def _in_gamut(cv: float) -> bool:
        r, g, b = _to_lin(cv)
        return -1e-4 <= r <= 1.0001 and -1e-4 <= g <= 1.0001 and -1e-4 <= b <= 1.0001

    if not _in_gamut(target_c):
        lo, hi = 0.0, target_c
        for _ in range(16):
            mid = 0.5 * (lo + hi)
            if _in_gamut(mid):
                lo = mid
            else:
                hi = mid
        target_c = lo

    def _enc(v: float) -> int:
        c = max(0.0, min(1.0, v))
        s = 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055
        return int(round(s * 255.0))

    r, g, b = _to_lin(target_c)
    return f"#{_enc(r):02X}{_enc(g):02X}{_enc(b):02X}"


BG_CANVAS = _oklch_to_hex(0.14, 0.008, 250.0)   # Matte Pale-Black Canvas
config.background_color = ManimColor(BG_CANVAS)

BG_BLACK = BG_CANVAS
AXIS_COLOR = _oklch_to_hex(0.32, 0.024, 250.0)  # Muted Blue Hairline

BASS_CORE = _oklch_to_hex(0.89, 0.205, 118.0)   # High-Pop Acid Volt hero
BASS_GLOW = _oklch_to_hex(0.54, 0.125, 118.0)   # Volt outer bloom
BASS_HOT = _oklch_to_hex(0.96, 0.075, 118.0)    # Hot Volt crest
ENV_COLOR = _oklch_to_hex(0.82, 0.145, 118.0)   # Adaptive envelope
ENV_GLOW = _oklch_to_hex(0.46, 0.085, 118.0)

MID_CORE = _oklch_to_hex(0.66, 0.028, 250.0)    # Dull Slate-Blue mid
MID_GLOW = _oklch_to_hex(0.34, 0.036, 250.0)
MID_LABEL = _oklch_to_hex(0.66, 0.022, 250.0)

TREBLE_CORE = _oklch_to_hex(0.90, 0.012, 250.0) # Crisp Slate-White treble
TREBLE_GLOW = _oklch_to_hex(0.44, 0.028, 250.0)
LABEL_MUTED = _oklch_to_hex(0.66, 0.022, 250.0) # Dull Slate-Blue Secondary

# ── Layout Constants (Manim coords: x in [-7.11, 7.11], y in [-4, 4]) ──────────
X_MIN = -6.25
X_MAX = 6.25
Y_AXIS = -0.22  # Leaves generous clear top band for Remotion headline
LABEL_Y = -3.12  # ~11% from bottom edge (comfortably inside 8% safe margin)

N_BASS = 280
N_MID = 380
N_TREBLE = 520
N_ENV = 180

# Fixed x-grids
XS_BASS = np.linspace(X_MIN, X_MAX, N_BASS)
XS_MID = np.linspace(X_MIN, X_MAX, N_MID)
XS_TREBLE = np.linspace(X_MIN, X_MAX, N_TREBLE)
XS_ENV = np.linspace(X_MIN, X_MAX, N_ENV)


def ease_out_cubic(p: float) -> float:
    p = max(0.0, min(1.0, p))
    return 1.0 - (1.0 - p) ** 3


def ease_in_out_sine(p: float) -> float:
    p = max(0.0, min(1.0, p))
    return 0.5 - 0.5 * math.cos(math.pi * p)


def raised_cosine_window(xs: np.ndarray, edge_frac: float = 0.13) -> np.ndarray:
    """Smoothly tapers wave amplitude to zero at both horizontal ends."""
    u = (xs - X_MIN) / (X_MAX - X_MIN)
    w = np.ones_like(u)
    left = u < edge_frac
    right = u > (1.0 - edge_frac)
    w[left] = 0.5 - 0.5 * np.cos(np.pi * (u[left] / edge_frac))
    w[right] = 0.5 - 0.5 * np.cos(np.pi * ((1.0 - u[right]) / edge_frac))
    return w


WIN_BASS = raised_cosine_window(XS_BASS, 0.14)
WIN_MID = raised_cosine_window(XS_MID, 0.12)
WIN_TREBLE = raised_cosine_window(XS_TREBLE, 0.11)
WIN_ENV = raised_cosine_window(XS_ENV, 0.14)


def kick_pulse_train(t: float) -> float:
    """Musical kick-drum drive envelope with organic accent variation.

    Placed so t=2.50s sits just after a strong crest around t=2.36s, showcasing
    both a tall glowing bass wave and the adaptive peak-hold envelope floating
    cleanly above it.
    """
    hits = [
        (0.28, 0.72, 0.30),
        (0.82, 0.90, 0.28),
        (1.34, 0.78, 0.26),
        (1.86, 0.94, 0.29),
        (2.34, 1.12, 0.34),  # Hero crest right before t=2.5s preview
        (2.88, 0.84, 0.28),
        (3.40, 1.00, 0.31),
        (3.92, 0.80, 0.27),
        (4.44, 1.04, 0.32),
        (4.96, 0.88, 0.29),
        (5.48, 0.96, 0.31),
    ]
    energy = 0.24
    for t0, amp, decay in hits:
        dt = t - t0
        if dt >= 0.0:
            # Smooth fast attack (22 ms) + exponential decay
            attack = 1.0 - math.exp(-dt / 0.022)
            env = amp * attack * math.exp(-dt / decay)
            energy = max(energy, 0.22 + env)
    # Slow breathing phrase contour
    phrase = 0.92 + 0.08 * math.sin(2.0 * math.pi * t / 4.2 + 0.4)
    return energy * phrase


def mid_drive(t: float) -> float:
    """Harmonic mid-band energy swelling around chords and off-beat snares."""
    snares = [1.08, 2.10, 3.14, 4.18, 5.22]
    val = 0.36 + 0.14 * math.sin(2.0 * math.pi * t / 1.9 - 0.5)
    for t0 in snares:
        dt = t - t0
        if dt >= 0.0:
            val += 0.38 * (1.0 - math.exp(-dt / 0.028)) * math.exp(-dt / 0.26)
    return min(1.05, val)


def treble_drive(t: float) -> float:
    """Delicate crisp treble shimmer synced to eighth-note hi-hat pulses."""
    val = 0.26 + 0.09 * math.sin(2.0 * math.pi * t * 1.4 + 0.8)
    period = 0.26
    phase = (t - 0.12) % period
    if t >= 0.12:
        accent = 0.55 + 0.45 * math.sin(2.0 * math.pi * t / 2.1)
        val += 0.34 * accent * (1.0 - math.exp(-phase / 0.012)) * math.exp(-phase / 0.095)
    return min(0.95, val)


def compute_wave_frame(t: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """Evaluates the 3 continuous bandpass waves and bass drive at time t."""
    k = kick_pulse_train(t)
    m = mid_drive(t)
    h = treble_drive(t)

    # Spatial coordinate normalized to [0, 1]
    ub = (XS_BASS - X_MIN) / (X_MAX - X_MIN)
    um = (XS_MID - X_MIN) / (X_MAX - X_MIN)
    ut = (XS_TREBLE - X_MIN) / (X_MAX - X_MIN)

    # Silky infinitely-differentiable bell profile (zero kinks or tent apex)
    bell_b = 0.56 + 0.44 * (np.sin(np.pi * ub) ** 1.4)
    bell_m = 0.50 + 0.50 * (np.sin(np.pi * um) ** 1.3)
    bell_t = 0.46 + 0.54 * (np.sin(np.pi * ut) ** 1.2)

    # Band 1 — Bass (20–250 Hz): bold slow low-frequency fundamental + slight 2nd harmonic
    bass_y = (
        1.56
        * k
        * WIN_BASS
        * bell_b
        * (
            0.84 * np.sin(2.0 * np.pi * (2.15 * ub - 0.92 * t))
            + 0.18 * np.sin(2.0 * np.pi * (3.65 * ub - 1.38 * t + 0.35))
        )
    )

    # Band 2 — Mid (250–4000 Hz): refined harmonic interference wave
    mid_carrier = (
        0.72 * np.sin(2.0 * np.pi * (6.2 * um - 1.65 * t + 0.12))
        + 0.28 * np.sin(2.0 * np.pi * (8.9 * um - 2.35 * t - 0.4))
    )
    mid_mod = 0.72 + 0.28 * np.sin(2.0 * np.pi * (1.8 * um + 0.45 * t))
    mid_y = 1.08 * m * WIN_MID * bell_m * mid_carrier * mid_mod

    # Band 3 — Treble (4000–20000 Hz): delicate crisp high-frequency shimmer ripple
    treb_carrier = (
        0.65 * np.sin(2.0 * np.pi * (18.5 * ut - 3.45 * t))
        + 0.35 * np.sin(2.0 * np.pi * (24.0 * ut - 4.70 * t + 0.9))
    )
    treb_mod = 0.58 + 0.42 * np.sin(2.0 * np.pi * (3.1 * ut - 0.85 * t + 0.2))
    treb_y = 0.64 * h * WIN_TREBLE * bell_t * treb_carrier * treb_mod

    return bass_y, mid_y, treb_y, k


def precompute_adaptive_envelopes() -> list[tuple[np.ndarray, np.ndarray]]:
    """Simulates a real single-pole IIR adaptive peak follower along the bass wave.

    Fast attack tracks rising crests immediately; slow exponential release holds
    a smooth luminous rim slightly above the decaying waveform.
    """
    dt = 1.0 / FPS
    alpha_attack = 1.0 - math.exp(-dt / 0.032)   # ~32 ms fast attack
    alpha_release = 1.0 - math.exp(-dt / 0.58)   # ~580 ms silky release

    # Evaluate bass spatial envelope on XS_ENV using the same smooth bell
    u = (XS_ENV - X_MIN) / (X_MAX - X_MIN)
    bell = 0.56 + 0.44 * (np.sin(np.pi * u) ** 1.4)

    # Wider Gaussian kernel for velvety analog oscilloscope arc (no center kink)
    gx = np.linspace(-2.0, 2.0, 11)
    kernel = np.exp(-0.5 * gx ** 2)
    kernel /= kernel.sum()

    # First pass: compute smooth theoretical crest + local instantaneous bass peaks
    raw_frames = []
    for f in range(TOTAL_FRAMES + 4):
        t = f / FPS
        bass_y, _, _, k = compute_wave_frame(t)
        abs_b = np.abs(bass_y)
        interp_abs = np.interp(XS_ENV, XS_BASS, abs_b)
        spatial_bound = 1.56 * k * WIN_ENV * bell * 0.97
        target = np.maximum(spatial_bound, interp_abs)
        raw_frames.append(target)

    # Second pass: apply real single-pole IIR attack/release follower per sample
    env_state = raw_frames[0] * 0.35
    envelopes: list[tuple[np.ndarray, np.ndarray]] = []
    for f in range(TOTAL_FRAMES + 4):
        target = raw_frames[f]
        rising = target > env_state
        alpha = np.where(rising, alpha_attack, alpha_release)
        env_state = env_state + alpha * (target - env_state)

        padded = np.pad(env_state, 5, mode="edge")
        smoothed = np.convolve(padded, kernel, mode="valid")
        upper = smoothed + 0.08 * WIN_ENV
        lower = -(smoothed + 0.08 * WIN_ENV)
        envelopes.append((upper, lower))
    return envelopes


def points_from_xy(xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
    pts = np.zeros((len(xs), 3), dtype=float)
    pts[:, 0] = xs
    pts[:, 1] = ys
    return pts


def build_dashed_segments(
    xs: np.ndarray,
    ys: np.ndarray,
    n_dashes: int = 56,
    duty: float = 0.56,
    reveal_x: float = X_MAX,
) -> list[np.ndarray]:
    """Splits a polyline into jitter-free x-locked dash segments."""
    span = X_MAX - X_MIN
    period = span / n_dashes
    dash_w = period * duty
    segments: list[np.ndarray] = []
    for i in range(n_dashes):
        x0 = X_MIN + i * period
        x1 = x0 + dash_w
        if x0 >= reveal_x:
            break
        x1_clamped = min(x1, reveal_x)
        if x1_clamped - x0 < 0.015:
            continue
        seg_xs = np.linspace(x0, x1_clamped, 5)
        seg_ys = np.interp(seg_xs, xs, ys)
        segments.append(points_from_xy(seg_xs, seg_ys))
    return segments


class GlowingCurve(VGroup):
    """Layered crisp core + soft additive-style bloom strokes (pure 2D)."""

    def __init__(self, layers: list[tuple[str, float, float]], **kwargs):
        super().__init__(**kwargs)
        self.layer_specs = layers
        self.strokes: list[VMobject] = []
        for color, width, opacity in layers:
            m = VMobject()
            m.set_fill(opacity=0.0)
            m.set_stroke(
                color=ManimColor(color),
                width=width,
                opacity=opacity,
            )
            m.cap_style = CapStyleType.ROUND
            self.strokes.append(m)
            self.add(m)

    def update_curve(self, pts: np.ndarray, opacity_scale: float = 1.0) -> None:
        if len(pts) < 2:
            for m in self.strokes:
                m.set_stroke(opacity=0.0)
            return
        # Compute smooth Bezier spline once and share points across all glow layers
        primary = self.strokes[0]
        primary.set_points_smoothly(pts)
        shared_points = primary.points.copy()
        for idx, (m, (_, _, base_op)) in enumerate(zip(self.strokes, self.layer_specs)):
            if idx > 0:
                m.set_points(shared_points.copy())
            m.set_stroke(opacity=base_op * opacity_scale)


class DashedGlowCurve(VGroup):
    """Stable x-locked dashed peak envelope curve with subtle warm glow."""

    def __init__(
        self,
        n_dashes: int,
        color: str,
        glow_color: str,
        width: float,
        opacity: float,
        glow_width: float,
        glow_opacity: float,
        **kwargs,
    ):
        super().__init__(**kwargs)
        self.n_dashes = n_dashes
        self.base_opacity = opacity
        self.glow_base_opacity = glow_opacity
        self.glow_mobs: list[VMobject] = []
        self.core_mobs: list[VMobject] = []
        for _ in range(n_dashes):
            g = VMobject()
            g.set_fill(opacity=0.0)
            g.set_stroke(
                color=ManimColor(glow_color),
                width=glow_width,
                opacity=0.0,
            )
            g.cap_style = CapStyleType.ROUND
            self.glow_mobs.append(g)
            self.add(g)
        for _ in range(n_dashes):
            c = VMobject()
            c.set_fill(opacity=0.0)
            c.set_stroke(
                color=ManimColor(color),
                width=width,
                opacity=0.0,
            )
            c.cap_style = CapStyleType.ROUND
            self.core_mobs.append(c)
            self.add(c)

    def update_envelope(
        self,
        xs: np.ndarray,
        ys: np.ndarray,
        reveal_x: float,
        opacity_scale: float,
    ) -> None:
        segs = build_dashed_segments(
            xs, ys, n_dashes=self.n_dashes, duty=0.58, reveal_x=reveal_x
        )
        n_active = len(segs)
        for i in range(self.n_dashes):
            if i < n_active:
                pts = segs[i]
                self.glow_mobs[i].set_points_as_corners(pts)
                self.glow_mobs[i].set_stroke(opacity=self.glow_base_opacity * opacity_scale)
                self.core_mobs[i].set_points_as_corners(pts)
                self.core_mobs[i].set_stroke(opacity=self.base_opacity * opacity_scale)
            else:
                self.glow_mobs[i].set_stroke(opacity=0.0)
                self.core_mobs[i].set_stroke(opacity=0.0)


def make_band_label(
    freq_text: str,
    name_text: str,
    accent_hex: str,
    name_hex: str,
) -> VGroup:
    """Minimal pure-typography oscilloscope legend item with tiny phosphor dot."""
    dot_halo = Dot(radius=0.095, color=accent_hex, fill_opacity=0.22, stroke_width=0)
    dot_core = Dot(radius=0.042, color=accent_hex, fill_opacity=0.98, stroke_width=0)
    dot = VGroup(dot_halo, dot_core)

    freq = Text(
        freq_text,
        font="JetBrains Mono",
        font_size=19,
        weight="MEDIUM",
        color=accent_hex,
    )
    name = Text(
        name_text,
        font="JetBrains Mono",
        font_size=17,
        weight="SEMIBOLD",
        color=name_hex,
    )
    freq.next_to(dot, buff=0.14)
    name.next_to(freq, buff=0.20)
    # Align text baselines optically
    name.align_to(freq, direction=np.array([0, -1, 0]))
    name.shift(np.array([0, 0.012, 0]))
    dot.set_y(freq.get_center()[1])
    return VGroup(dot, freq, name)


class IIRBandpassScene(Scene):
    def construct(self):
        # Precompute true single-pole IIR adaptive peak envelope across all frames
        envelopes = precompute_adaptive_envelopes()

        # ── Subtle horizontal zero-axis & precision micro-ticks ───────────────
        axis = Line(
            start=np.array([X_MIN - 0.15, Y_AXIS, 0.0]),
            end=np.array([X_MAX + 0.15, Y_AXIS, 0.0]),
            stroke_color=ManimColor(AXIS_COLOR),
            stroke_width=1.5,
            stroke_opacity=0.0,
        )
        ticks = VGroup()
        for tx in np.linspace(X_MIN, X_MAX, 13):
            tick = Line(
                start=np.array([tx, Y_AXIS - 0.045, 0.0]),
                end=np.array([tx, Y_AXIS + 0.045, 0.0]),
                stroke_color=ManimColor(AXIS_COLOR),
                stroke_width=1.1,
                stroke_opacity=0.0,
            )
            ticks.add(tick)

        # ── Band 3: Treble (4–20 kHz, delicate cyan shimmer — back layer) ─────
        treble_curve = GlowingCurve(
            layers=[
                (TREBLE_GLOW, 13.0, 0.065),
                (TREBLE_GLOW, 5.2, 0.24),
                (TREBLE_CORE, 1.55, 0.94),
            ]
        )

        # ── Band 2: Mid (250–4k Hz, luminous violet harmonic wave) ────────────
        mid_curve = GlowingCurve(
            layers=[
                (MID_GLOW, 18.0, 0.075),
                (MID_GLOW, 9.2, 0.20),
                (MID_LABEL, 4.4, 0.40),
                (MID_CORE, 2.25, 0.96),
            ]
        )

        # ── Adaptive Peak Envelope (upper prominent + subtle mirrored lower) ──
        env_upper = DashedGlowCurve(
            n_dashes=56,
            color=ENV_COLOR,
            glow_color=ENV_GLOW,
            width=1.85,
            opacity=0.80,
            glow_width=6.5,
            glow_opacity=0.16,
        )
        env_lower = DashedGlowCurve(
            n_dashes=56,
            color=ENV_COLOR,
            glow_color=ENV_GLOW,
            width=1.35,
            opacity=0.44,
            glow_width=4.8,
            glow_opacity=0.08,
        )

        # ── Band 1: Bass (20–250 Hz, bold luminous ember hero — front layer) ──
        bass_curve = GlowingCurve(
            layers=[
                (BASS_GLOW, 30.0, 0.065),
                (BASS_GLOW, 16.0, 0.17),
                (BASS_GLOW, 7.6, 0.38),
                (BASS_CORE, 3.6, 1.0),
                (BASS_HOT, 1.25, 0.62),
            ]
        )

        # ── Minimal bottom-row labels ONLY (zero top title, zero boxes) ───────
        label_bass = make_band_label("20–250 Hz", "BASS", BASS_CORE, LABEL_MUTED)
        label_mid = make_band_label("250–4k Hz", "MID", MID_LABEL, LABEL_MUTED)
        label_treble = make_band_label("4–20 kHz", "TREBLE", TREBLE_CORE, LABEL_MUTED)

        label_bass.move_to(np.array([-4.30, LABEL_Y - 0.10, 0.0]))
        label_mid.move_to(np.array([0.00, LABEL_Y - 0.10, 0.0]))
        label_treble.move_to(np.array([4.30, LABEL_Y - 0.10, 0.0]))

        # Start labels transparent for clean staggered entrance
        label_specs = [
            (label_bass, -4.30, 0.18),
            (label_mid, 0.00, 0.28),
            (label_treble, 4.30, 0.38),
        ]
        for lbl, _, _ in label_specs:
            lbl.set_opacity(0.0)

        scene_group = VGroup(
            axis,
            ticks,
            treble_curve,
            mid_curve,
            env_lower,
            env_upper,
            bass_curve,
            label_bass,
            label_mid,
            label_treble,
        )
        self.add(scene_group)

        # ── Continuous single-pass frame-exact updater ────────────────────────
        def slice_reveal(xs: np.ndarray, ys: np.ndarray, rx: float) -> np.ndarray:
            mask = xs <= rx
            if np.count_nonzero(mask) < 2:
                return np.empty((0, 3), dtype=float)
            sub_x = xs[mask]
            sub_y = ys[mask]
            # Taper tip gently during sweep for soft oscilloscope beam feel
            tip_dist = rx - sub_x
            if rx < X_MAX - 0.01:
                tip_env = np.clip(tip_dist / 0.55, 0.0, 1.0)
                tip_env = np.sin(0.5 * np.pi * tip_env)
                sub_y = sub_y * tip_env
            return points_from_xy(sub_x, sub_y + Y_AXIS)

        t_tracker = ValueTracker(0.0)

        def update_scene(_mob, _dt: float = 0.0):
            t = float(t_tracker.get_value())
            f_idx = min(TOTAL_FRAMES, max(0, int(round(t * FPS))))

            # Quick crisp entrance sweep (~0.55s)
            sweep_p = ease_out_cubic(t / 0.55)
            reveal_x = X_MIN + (X_MAX - X_MIN) * sweep_p

            # Axis & micro-ticks fade in cleanly first
            axis_op = ease_out_cubic(t / 0.32)
            axis.set_stroke(opacity=0.95 * axis_op)
            for tick in ticks:
                tick.set_stroke(opacity=0.55 * axis_op)

            # Evaluate 3 bands + single-pole IIR adaptive envelope
            bass_y, mid_y, treb_y, _ = compute_wave_frame(t)
            env_hi, env_lo = envelopes[f_idx]

            # Wave opacity ramps fast so the beam glows right away
            wave_op = ease_out_cubic(t / 0.28)
            env_op = ease_in_out_sine((t - 0.14) / 0.50)

            treble_curve.update_curve(slice_reveal(XS_TREBLE, treb_y, reveal_x), wave_op)
            mid_curve.update_curve(slice_reveal(XS_MID, mid_y, reveal_x), wave_op)
            bass_curve.update_curve(slice_reveal(XS_BASS, bass_y, reveal_x), wave_op)

            env_upper.update_envelope(XS_ENV, env_hi + Y_AXIS, reveal_x, env_op)
            env_lower.update_envelope(XS_ENV, env_lo + Y_AXIS, reveal_x, env_op)

            # Labels glide up gently & fade in cleanly
            for lbl, lx, delay in label_specs:
                lp = ease_out_cubic((t - delay) / 0.40)
                lbl.move_to(np.array([lx, LABEL_Y - 0.10 * (1.0 - lp), 0.0]))
                # Preserve relative dot halo opacity vs crisp dot/text opacity
                dot_halo = lbl[0][0]
                dot_core = lbl[0][1]
                freq_t = lbl[1]
                name_t = lbl[2]
                dot_halo.set_fill(opacity=0.22 * lp)
                dot_core.set_fill(opacity=0.98 * lp)
                freq_t.set_fill(opacity=0.96 * lp)
                name_t.set_fill(opacity=0.72 * lp)

        # Prime frame 0, then attach updater directly to scene_group so CairoRenderer
        # redraws every curve, envelope, axis, and label on every frame.
        update_scene(scene_group, 0.0)
        scene_group.add_updater(update_scene)
        self.add(t_tracker)
        self.play(
            t_tracker.animate.set_value(DURATION_S),
            run_time=DURATION_S,
            rate_func=linear,
        )
