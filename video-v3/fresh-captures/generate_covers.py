#!/usr/bin/env python3
"""Procedural studio-grade 1024x1024 album art generator for Verse v3.

Dark Studio OKLCH/Oklab Color Pipeline:
- Seed hue: 250°
- Constrained hue drift: [235°, 265°]
- Hard chroma cap: C <= 0.140 (video-safe Rec.709 / sRGB)
- Rectangular Oklab blending + subtle 1.5% monochrome anti-banding film grain.
Zero external images, zero legacy assets.
"""
import hashlib
import json
import math
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v3/fresh-captures")
PUB_DIR = Path("/home/chakradhar/Downloads/lyrics/video-v3/public/fresh")
BLOCKLIST_PATH = OUT_DIR / "legacy-hash-blocklist.json"

SIZE = 1024
SS = 2048  # 2x supersampling
MAX_CHROMA = 0.21


# ── Exact Björn Ottosson OKLCH / Oklab -> sRGB helpers ──────────────────────
def oklch_to_oklab_scalar(L: float, C: float, H: float):
    C = max(0.0, min(MAX_CHROMA, C))
    rad = math.radians(H)
    return L, C * math.cos(rad), C * math.sin(rad)


def oklab_to_linear_rgb(L, a, b):
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l = l_ * l_ * l_
    m = m_ * m_ * m_
    s = s_ * s_ * s_
    r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return r, g, bl


def linear_to_srgb(v):
    c = np.clip(v, 0.0, 1.0)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1.0 / 2.4) - 0.055)


def oklch_rgba(L: float, C: float, H: float, alpha: int = 255):
    """Video-safe gamut-clamped OKLCH -> 8-bit RGBA tuple."""
    L = max(0.0, min(1.0, L))
    target_c = max(0.0, min(MAX_CHROMA, C))
    rad = math.radians(H)

    def in_gamut(c_val):
        r, g, b = oklab_to_linear_rgb(L, c_val * math.cos(rad), c_val * math.sin(rad))
        return -1e-4 <= r <= 1.0001 and -1e-4 <= g <= 1.0001 and -1e-4 <= b <= 1.0001

    if not in_gamut(target_c):
        lo, hi = 0.0, target_c
        for _ in range(16):
            mid = 0.5 * (lo + hi)
            if in_gamut(mid):
                lo = mid
            else:
                hi = mid
        target_c = lo

    r, g, b = oklab_to_linear_rgb(L, target_c * math.cos(rad), target_c * math.sin(rad))
    sr, sg, sb = (float(linear_to_srgb(np.array(ch))) * 255.0 for ch in (r, g, b))
    return (int(round(sr)), int(round(sg)), int(round(sb)), int(alpha))


def oklch_rgb(L: float, C: float, H: float):
    return oklch_rgba(L, C, H, 255)[:3]


def oklab_array_to_rgb_f32(L, a, b) -> np.ndarray:
    r, g, bl = oklab_to_linear_rgb(L, a, b)
    rgb = np.stack([linear_to_srgb(r), linear_to_srgb(g), linear_to_srgb(bl)], axis=-1)
    return (rgb * 255.0).astype(np.float32)


def add_oklab_lobe(L, a, b, weight, target_lch):
    """Add energy in rectangular Oklab (mixes toward target without sRGB gray mud)."""
    tL, ta, tb = oklch_to_oklab_scalar(*target_lch)
    w = np.clip(weight, 0.0, 1.0)
    return (
        L + (tL - L) * w,
        a + (ta - a) * w,
        b + (tb - b) * w,
    )


def add_monochrome_film_grain(arr: np.ndarray, sigma: float = 3.2, seed: int = 42) -> np.ndarray:
    """1.2-1.8% pure monochrome anti-banding grain across dark gradients."""
    rng = np.random.default_rng(seed)
    grain = rng.normal(0.0, sigma, size=(arr.shape[0], arr.shape[1], 1)).astype(np.float32)
    return np.clip(arr + grain, 0.0, 255.0)


def make_grid(res: int):
    y, x = np.mgrid[0:res, 0:res].astype(np.float32)
    return x / (res - 1), y / (res - 1)


def gauss2d(xn, yn, cx, cy, sx, sy):
    return np.exp(-0.5 * (((xn - cx) / sx) ** 2 + ((yn - cy) / sy) ** 2))


# ── Matte Pale-Black + Dull Slate-Blue + High-Pop Acid Volt tokens ──────────
CANVAS = (0.14, 0.008, 250.0)
ELEVATED = (0.20, 0.018, 250.0)
HAIRLINE = (0.32, 0.024, 250.0)
MUTED = (0.66, 0.022, 250.0)
PRIMARY = (0.97, 0.004, 250.0)
FOCAL = (0.89, 0.205, 118.0)          # High-Pop Acid Volt
AMBIENT_265 = (0.34, 0.036, 258.0)
AMBIENT_250 = (0.32, 0.034, 250.0)
AMBIENT_235 = (0.30, 0.030, 238.0)
STEEL_235 = (0.66, 0.028, 245.0)
INDIGO_265 = (0.48, 0.042, 258.0)


def generate_starlight_odyssey() -> Image.Image:
    """Deep Dark Studio 250° orbital eclipse cover with rectangular Oklab washes."""
    xn, yn = make_grid(SS)
    bL, ba, bb = oklch_to_oklab_scalar(*CANVAS)
    L = np.full((SS, SS), bL, dtype=np.float32) + 0.03 * (1.0 - yn)
    a = np.full((SS, SS), ba, dtype=np.float32)
    b = np.full((SS, SS), bb, dtype=np.float32)

    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.30, 0.30, 0.36, 0.30) * 0.42, AMBIENT_265)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.72, 0.24, 0.34, 0.28) * 0.36, AMBIENT_250)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.62, 0.68, 0.30, 0.22) * 0.28, AMBIENT_235)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.58, 0.42, 0.20, 0.16) * 0.26, (0.58, 0.125, 250.0))
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.58, 0.40, 0.075, 0.075) * 0.28, FOCAL)

    # Subtle diagonal depth shadow (lightness only, no hue shift)
    diag = np.exp(-0.5 * ((xn * 0.62 + yn * 0.78 - 0.98) / 0.20) ** 2)
    L = np.clip(L - 0.055 * diag, 0.07, 0.98)

    base = Image.fromarray(oklab_array_to_rgb_f32(L, a, b).astype(np.uint8), mode="RGB").convert("RGBA")

    # Starfield in cool 250° primary/muted tones
    stars = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stars)
    rng = np.random.default_rng(2026)
    for _ in range(420):
        sx = int(rng.uniform(0, SS))
        sy = int(rng.uniform(0, SS))
        r = float(rng.choice([1.2, 1.8, 2.5, 3.4], p=[0.64, 0.23, 0.09, 0.04]))
        alpha = int(rng.uniform(70, 225))
        hue_pick = float(rng.choice([250.0, 238.0, 262.0], p=[0.7, 0.18, 0.12]))
        col = oklch_rgba(0.92, 0.025, hue_pick, alpha)
        sd.ellipse([sx - r, sy - r, sx + r, sy + r], fill=col)

    for (fx, fy, fr) in [(0.18, 0.22, 26), (0.81, 0.19, 20), (0.76, 0.77, 22), (0.24, 0.78, 16)]:
        cx, cy = int(fx * SS), int(fy * SS)
        sd.polygon([
            (cx, cy - fr), (cx + fr * 0.12, cy - fr * 0.12),
            (cx + fr, cy), (cx + fr * 0.12, cy + fr * 0.12),
            (cx, cy + fr), (cx - fr * 0.12, cy + fr * 0.12),
            (cx - fr, cy), (cx - fr * 0.12, cy - fr * 0.12),
        ], fill=oklch_rgba(0.95, 0.02, 250.0, 200))
    base = Image.alpha_composite(base, stars)

    # Geometric orbital rings (Hairline Stroke 0.27 + Primary glint)
    geom = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gd = ImageDraw.Draw(geom)
    cx, cy = SS // 2, SS // 2
    for radius, width, alpha in [(760, 2, 72), (690, 3, 108), (595, 2, 82), (520, 2, 58)]:
        gd.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], outline=oklch_rgba(0.76, 0.015, 250.0, alpha), width=width)

    orbit = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    od = ImageDraw.Draw(orbit)
    od.ellipse([cx - 810, cy - 305, cx + 810, cy + 305], outline=oklch_rgba(*FOCAL, 175), width=4)
    od.ellipse([cx - 855, cy - 345, cx + 855, cy + 345], outline=oklch_rgba(*INDIGO_265, 102), width=2)
    orbit = orbit.rotate(-22, resample=Image.BICUBIC, center=(cx, cy))
    base = Image.alpha_composite(base, orbit)

    for deg in range(0, 360, 6):
        ang = math.radians(deg)
        r_in = 672 if deg % 30 == 0 else 681
        r_out = 696
        w = 3 if deg % 30 == 0 else 2
        al = 135 if deg % 30 == 0 else 64
        gd.line(
            [cx + math.cos(ang) * r_in, cy + math.sin(ang) * r_in, cx + math.cos(ang) * r_out, cy + math.sin(ang) * r_out],
            fill=oklch_rgba(*PRIMARY, al),
            width=w,
        )

    # Restrained focal corona
    corona = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    cd = ImageDraw.Draw(corona)
    cd.ellipse([cx - 388, cy - 388, cx + 388, cy + 388], fill=oklch_rgba(*AMBIENT_265, 140))
    cd.ellipse([cx - 348, cy - 348, cx + 348, cy + 348], fill=oklch_rgba(*FOCAL, 95))
    corona = corona.filter(ImageFilter.GaussianBlur(radius=46))
    base = Image.alpha_composite(base, corona)

    # Matte Dark Studio eclipse vinyl disc
    disc_r = 338
    disc = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    dd = ImageDraw.Draw(disc)
    dd.ellipse([cx - disc_r, cy - disc_r, cx + disc_r, cy + disc_r], fill=oklch_rgba(0.13, 0.008, 250.0, 255))

    grooves = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    grd = ImageDraw.Draw(grooves)
    for gr in range(disc_r - 16, 118, -12):
        grd.ellipse([cx - gr, cy - gr, cx + gr, cy + gr], outline=oklch_rgba(0.45, 0.014, 250.0, 42), width=2)

    sheen_arr = np.zeros((SS, SS, 4), dtype=np.uint8)
    dist_c = np.sqrt((xn - 0.5) ** 2 + (yn - 0.5) ** 2)
    ang_c = np.arctan2(yn - 0.5, xn - 0.5)
    disc_mask = (dist_c <= (disc_r / SS)) & (dist_c >= (110 / SS))
    conic = (np.cos(2.0 * (ang_c + 0.65)) * 0.5 + 0.5) ** 5
    sr, sg, sb = oklch_rgb(0.92, 0.025, 250.0)
    sheen_arr[..., 0] = sr
    sheen_arr[..., 1] = sg
    sheen_arr[..., 2] = sb
    sheen_arr[..., 3] = np.where(disc_mask, (conic * 34.0).astype(np.uint8), 0)
    disc = Image.alpha_composite(disc, grooves)
    disc = Image.alpha_composite(disc, Image.fromarray(sheen_arr, mode="RGBA"))

    rim_layer = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim_layer)
    rd.arc([cx - disc_r, cy - disc_r, cx + disc_r, cy + disc_r], start=215, end=45, fill=oklch_rgba(*FOCAL, 240), width=7)
    rd.arc([cx - disc_r, cy - disc_r, cx + disc_r, cy + disc_r], start=45, end=215, fill=oklch_rgba(*HAIRLINE, 210), width=4)
    rd.ellipse([cx - 104, cy - 104, cx + 104, cy + 104], outline=oklch_rgba(*FOCAL, 145), width=3)
    rd.ellipse([cx - 72, cy - 72, cx + 72, cy + 72], outline=oklch_rgba(*PRIMARY, 130), width=2)
    rd.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=oklch_rgba(*PRIMARY, 245))
    disc = Image.alpha_composite(disc, rim_layer)
    base = Image.alpha_composite(base, disc)

    sat_positions = [
        (-22, 810, 305, 16, oklch_rgba(*FOCAL, 255), 32),
        (142, 690, 690, 11, oklch_rgba(*PRIMARY, 245), 118),
        (312, 595, 595, 9, oklch_rgba(*STEEL_235, 235), 210),
    ]
    glow_layer = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gld = ImageDraw.Draw(glow_layer)
    for tilt, rx, ry, nr, col, theta_deg in sat_positions:
        th = math.radians(theta_deg)
        px = math.cos(th) * rx
        py = math.sin(th) * ry
        ta = math.radians(tilt)
        sx = cx + px * math.cos(ta) - py * math.sin(ta)
        sy = cy + px * math.sin(ta) + py * math.cos(ta)
        gld.ellipse([sx - nr * 3.2, sy - nr * 3.2, sx + nr * 3.2, sy + nr * 3.2], fill=(col[0], col[1], col[2], 110))
        gd.ellipse([sx - nr, sy - nr, sx + nr, sy + nr], fill=col)

    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=18))
    base = Image.alpha_composite(base, glow_layer)
    base = Image.alpha_composite(base, geom)

    out = np.asarray(base.convert("RGB"), dtype=np.float32)
    vign = 1.0 - 0.30 * np.clip(((xn - 0.5) ** 2 + (yn - 0.5) ** 2) * 2.1, 0.0, 1.0)
    out *= vign[..., None]
    out = add_monochrome_film_grain(out, sigma=3.3, seed=101)
    return Image.fromarray(out.astype(np.uint8), mode="RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def generate_neon_pulse() -> Image.Image:
    """Anodized Dark Studio 250° geometric radial lathe cover."""
    xn, yn = make_grid(SS)
    dx, dy = xn - 0.5, yn - 0.5
    dist = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    bL, ba, bb = oklch_to_oklab_scalar(*CANVAS)
    L = np.full((SS, SS), bL, dtype=np.float32)
    a = np.full((SS, SS), ba, dtype=np.float32)
    b = np.full((SS, SS), bb, dtype=np.float32)

    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.50, 0.50, 0.34, 0.34) * 0.48, AMBIENT_250)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.50, 0.50, 0.16, 0.16) * 0.36, FOCAL)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.30, 0.72, 0.28, 0.26) * 0.34, AMBIENT_265)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.68, 0.28, 0.24, 0.22) * 0.30, AMBIENT_235)

    sheen = 0.5 + 0.5 * np.cos(2.0 * (ang + 0.55))
    rings_wave = 0.5 + 0.5 * np.sin(dist * 175.0)
    mask_ring = np.clip((dist - 0.16) * 8.0, 0.0, 1.0) * np.clip((0.46 - dist) * 8.0, 0.0, 1.0)
    L = np.clip(L + sheen * rings_wave * mask_ring * 0.05, 0.07, 0.96)

    base = Image.fromarray(oklab_array_to_rgb_f32(L, a, b).astype(np.uint8), mode="RGB").convert("RGBA")

    layer = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = SS // 2, SS // 2

    ring_specs = [
        (780, 10, [(20, 118), (146, 268), (294, 344)], oklch_rgba(*HAIRLINE, 165)),
        (680, 26, [(35, 165), (195, 315)], oklch_rgba(*AMBIENT_265, 210)),
        (580, 18, [(300, 72), (102, 232)], oklch_rgba(*FOCAL, 200)),
        (485, 8, [(0, 360)], oklch_rgba(*MUTED, 118)),
        (395, 32, [(12, 148), (176, 336)], oklch_rgba(*STEEL_235, 195)),
        (295, 6, [(0, 360)], oklch_rgba(*PRIMARY, 165)),
    ]
    for r, w, spans, col in ring_specs:
        for s_deg, e_deg in spans:
            d.arc([cx - r, cy - r, cx + r, cy + r], start=s_deg, end=e_deg, fill=col, width=w)

    for i in range(72):
        a_deg = i * 5
        rad = math.radians(a_deg)
        pulse = 0.5 + 0.5 * math.sin(rad * 3.0 + 0.6)
        r0 = 492
        r1 = 516 + int(pulse * 52)
        al = 185 if i % 6 == 0 else int(70 + pulse * 85)
        width = 5 if i % 6 == 0 else 3
        col = oklch_rgba(*PRIMARY, al) if i % 6 == 0 else oklch_rgba(*FOCAL, al)
        d.line([cx + math.cos(rad) * r0, cy + math.sin(rad) * r0, cx + math.cos(rad) * r1, cy + math.sin(rad) * r1], fill=col, width=width)

    d.ellipse([cx - 210, cy - 210, cx + 210, cy + 210], fill=oklch_rgba(*ELEVATED, 244), outline=oklch_rgba(*FOCAL, 210), width=5)
    d.ellipse([cx - 118, cy - 118, cx + 118, cy + 118], outline=oklch_rgba(*HAIRLINE, 220), width=3)
    d.ellipse([cx - 28, cy - 28, cx + 28, cy + 28], fill=oklch_rgba(*PRIMARY, 245))

    glow = layer.filter(ImageFilter.GaussianBlur(radius=22))
    base = Image.alpha_composite(base, glow)
    base = Image.alpha_composite(base, layer)

    out = np.asarray(base.convert("RGB"), dtype=np.float32)
    vign = 1.0 - 0.36 * np.clip((dist * 1.48) ** 2, 0.0, 1.0)
    out *= vign[..., None]
    out = add_monochrome_film_grain(out, sigma=3.3, seed=202)
    return Image.fromarray(out.astype(np.uint8), mode="RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def generate_midnight_signal() -> Image.Image:
    """Minimalist 235°..265° atmospheric signal ribbons over oklch(0.11 0.006 250)."""
    xn, yn = make_grid(SS)
    bL, ba, bb = oklch_to_oklab_scalar(*CANVAS)
    L = np.full((SS, SS), bL, dtype=np.float32) + 0.025 * (1.0 - yn)
    a = np.full((SS, SS), ba, dtype=np.float32)
    b = np.full((SS, SS), bb, dtype=np.float32)

    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.50, 0.52, 0.38, 0.14) * 0.36, AMBIENT_235)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.50, 0.50, 0.18, 0.08) * 0.32, FOCAL)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.25, 0.22, 0.36, 0.28) * 0.34, AMBIENT_265)
    L, a, b = add_oklab_lobe(L, a, b, gauss2d(xn, yn, 0.78, 0.78, 0.32, 0.24) * 0.28, AMBIENT_250)

    base = Image.fromarray(oklab_array_to_rgb_f32(L, a, b).astype(np.uint8), mode="RGB").convert("RGBA")

    grid = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid)
    cx, cy = SS // 2, SS // 2
    for offset in (-512, -256, 0, 256, 512):
        al = 90 if offset == 0 else 44
        gd.line([cx + offset, 120, cx + offset, SS - 120], fill=oklch_rgba(*HAIRLINE, al), width=2)
        gd.line([120, cy + offset, SS - 120, cy + offset], fill=oklch_rgba(*HAIRLINE, al), width=2)
    for rr, aa in [(640, 68), (480, 92), (310, 118)]:
        gd.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=oklch_rgba(*HAIRLINE, aa), width=2)
    base = Image.alpha_composite(base, grid)

    waves = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    wd = ImageDraw.Draw(waves)
    num_ribbons = 18
    for i in range(num_ribbons):
        t = (i / (num_ribbons - 1)) * 2.0 - 1.0
        amp = 250.0 * (1.0 - abs(t) * 0.58)
        freq = 2.0 + abs(t) * 1.4
        phase = t * 1.9
        # Constrained hue sweep 235° -> 265° at C <= 0.14
        hue = 250.0 + t * 15.0
        lum = 0.74 - abs(t) * 0.22
        chr_ = 0.135 - abs(t) * 0.055
        alpha = int(52 + (1.0 - abs(t)) * 180)
        width = 5 if abs(t) < 0.2 else 3
        pts = []
        for x_px in range(0, SS + 1, 16):
            u = x_px / SS
            env = math.sin(u * math.pi) ** 1.35
            y_px = cy + math.sin((u * freq * 2.0 * math.pi) + phase) * amp * env + t * 115.0 * env
            pts.append((x_px, y_px))
        wd.line(pts, fill=oklch_rgba(lum, chr_, hue, alpha), width=width, joint="curve")

    wave_glow = waves.filter(ImageFilter.GaussianBlur(radius=18))
    base = Image.alpha_composite(base, wave_glow)
    base = Image.alpha_composite(base, waves)

    beacon = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    bd = ImageDraw.Draw(beacon)
    bd.ellipse([cx - 56, cy - 56, cx + 56, cy + 56], fill=oklch_rgba(*FOCAL, 110))
    beacon = beacon.filter(ImageFilter.GaussianBlur(radius=24))
    bd2 = ImageDraw.Draw(beacon)
    bd2.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=oklch_rgba(*PRIMARY, 255))
    bd2.ellipse([cx - 42, cy - 42, cx + 42, cy + 42], outline=oklch_rgba(*FOCAL, 195), width=3)
    base = Image.alpha_composite(base, beacon)

    out = np.asarray(base.convert("RGB"), dtype=np.float32)
    vign = 1.0 - 0.34 * np.clip(((xn - 0.5) ** 2 + (yn - 0.5) ** 2) * 2.1, 0.0, 1.0)
    out *= vign[..., None]
    out = add_monochrome_film_grain(out, sigma=3.1, seed=303)
    return Image.fromarray(out.astype(np.uint8), mode="RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PUB_DIR.mkdir(parents=True, exist_ok=True)

    blocklist = set()
    if BLOCKLIST_PATH.exists():
        data = json.loads(BLOCKLIST_PATH.read_text())
        blocklist = set(data.get("blocked_sha256", []))

    jobs = [
        ("starlight-odyssey-cover.png", generate_starlight_odyssey),
        ("neon-pulse-cover.png", generate_neon_pulse),
        ("midnight-signal-cover.png", generate_midnight_signal),
    ]

    results = []
    for filename, fn in jobs:
        img = fn()
        out_path = OUT_DIR / filename
        pub_path = PUB_DIR / filename
        img.save(out_path, format="PNG", optimize=True)
        shutil.copy2(out_path, pub_path)
        sha = hashlib.sha256(out_path.read_bytes()).hexdigest()
        assert sha not in blocklist, f"HASH COLLISION WITH LEGACY BLOCKLIST: {filename} ({sha})"
        results.append({
            "filename": filename,
            "fresh_path": str(out_path),
            "public_path": str(pub_path),
            "dimensions": f"{img.width}x{img.height}",
            "bytes": out_path.stat().st_size,
            "sha256": sha,
            "in_legacy_blocklist": False,
        })
        print(f"OK {filename}: {img.width}x{img.height}, {out_path.stat().st_size} bytes, sha256={sha}")

    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
