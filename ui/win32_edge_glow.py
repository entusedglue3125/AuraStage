"""Native Win32 4-strip UpdateLayeredWindow Edge Glow for Windows 10/11.

Avoids fullscreen WebView2 LWA_COLORKEY black-screen issues on Windows 11
DirectComposition by rendering 4 slim perimeter strips (`top`, `bottom`,
`left`, `right`) using 32-bit premultiplied ARGB DIBs + `UpdateLayeredWindow`
(`ULW_ALPHA`). The center of the monitor has no HWND covering it at all.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import math
import sys
import threading
import time
from typing import Any, Dict, List, Optional, Set, Tuple

from ui.win32_layered import (
    MSG,
    PM_REMOVE,
    SW_HIDE,
    WS_EX_LAYERED,
    WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST,
    WS_EX_TRANSPARENT,
    WS_POPUP,
    blit_layered_bgra,
    configure_layered_win32_apis,
    ensure_dib_surface,
    free_dib_surface,
)


def parse_hex_rgb(hex_str: Any, fallback: Tuple[int, int, int] = (255, 85, 0)) -> Tuple[int, int, int]:
    """Parse '#RGB' or '#RRGGBB' into an (r, g, b) 0..255 tuple."""
    if not isinstance(hex_str, str):
        return fallback
    clean = hex_str.strip().lstrip("#")
    if len(clean) == 3:
        try:
            return (
                int(clean[0] * 2, 16),
                int(clean[1] * 2, 16),
                int(clean[2] * 2, 16),
            )
        except ValueError:
            return fallback
    if len(clean) >= 6:
        try:
            return (
                int(clean[0:2], 16),
                int(clean[2:4], 16),
                int(clean[4:6], 16),
            )
        except ValueError:
            return fallback
    return fallback


def get_vibrant_rgb(
    hex_str: Any,
    fallback: Tuple[int, int, int] = (255, 85, 0),
    min_luma: float = 0.28,
) -> Tuple[int, int, int]:
    """Return parsed RGB or fallback when luminance is below `min_luma`."""
    r, g, b = parse_hex_rgb(hex_str, fallback=fallback)
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    return fallback if luma < min_luma else (r, g, b)


def resolve_edge_colors(
    settings: Dict[str, Any],
    palette: Dict[str, str],
) -> Tuple[Tuple[int, int, int], Tuple[int, int, int]]:
    """Resolve primary and secondary RGB glow colors matching BeatGlowRim.tsx."""
    override = bool(settings.get("edgeOverrideColors", False))
    grad_mode = str(settings.get("edgeGradientMode", "2_colors"))
    if override:
        c1 = parse_hex_rgb(settings.get("edgeColor1", "#FF5500"), (255, 85, 0))
        c2 = c1 if grad_mode == "1_color" else parse_hex_rgb(settings.get("edgeColor2", "#00F0FF"), (0, 240, 255))
    else:
        c1 = get_vibrant_rgb(palette.get("accent"), (255, 85, 0))
        c2 = c1 if grad_mode == "1_color" else get_vibrant_rgb(palette.get("secondary"), (0, 240, 255))
    return (c1, c2)


def compute_edge_rim_size(thickness: Any, blur: Any) -> int:
    """Compute physical perimeter strip depth in pixels."""
    try:
        t = max(8, min(120, int(thickness)))
    except (TypeError, ValueError):
        t = 40
    try:
        b = max(0, min(140, int(blur)))
    except (TypeError, ValueError):
        b = 65
    return max(24, min(180, int(round(t + b * 0.75))))


def step_edge_visual_state(
    mode: str,
    beat_env: float,
    bass: float,
    brightness: Any,
    smooth_bass: float,
    phase: float,
) -> Tuple[float, float, float]:
    """Advance BeatGlowRim opacity and color-wave phase smoothly."""
    try:
        br = max(0.0, min(1.5, float(brightness) / 100.0))
    except (TypeError, ValueError):
        br = 1.0

    m = str(mode or "music_sync")
    if m == "music_sync":
        target = max(float(beat_env or 0.0), float(bass or 0.0))
        smooth_bass = smooth_bass + (target - smooth_bass) * 0.22
        opacity = min(1.0, max(0.26, (0.35 + smooth_bass * 0.65) * br))
        phase = (phase + 0.03 + smooth_bass * 0.05) % (math.pi * 2.0)
    elif m == "default":
        opacity = min(1.0, (0.62 + 0.12 * math.sin(phase)) * br)
        phase = (phase + 0.024) % (math.pi * 2.0)
    else:
        opacity = min(1.0, 0.65 * br)
    return (opacity, smooth_bass, phase)


def _lerp_rgb(
    a: Tuple[int, int, int],
    b: Tuple[int, int, int],
    t: float,
) -> Tuple[int, int, int]:
    u = max(0.0, min(1.0, t))
    return (
        int(round(a[0] + (b[0] - a[0]) * u)),
        int(round(a[1] + (b[1] - a[1]) * u)),
        int(round(a[2] + (b[2] - a[2]) * u)),
    )


def render_edge_strip_bgra(
    side: str,
    width: int,
    height: int,
    c1: Tuple[int, int, int],
    c2: Tuple[int, int, int],
    opacity: float,
    phase: float,
) -> bytes:
    """Render one mitered perimeter edge strip as premultiplied 32-bit BGRA."""
    w = max(1, int(width))
    h = max(1, int(height))
    depth = h if side in ("top", "bottom") else w
    op = max(0.0, min(1.0, float(opacity)))
    if op <= 0.001:
        return b"\x00" * (w * h * 4)

    # Swap stops cyclically with phase for subtle living edge shimmer
    mix_t = 0.5 + 0.5 * math.sin(phase)
    left_c = _lerp_rgb(c1, c2, mix_t)
    mid_c = _lerp_rgb(c2, c1, mix_t)
    right_c = left_c
    if side in ("bottom", "right"):
        left_c, mid_c, right_c = mid_c, left_c, mid_c

    # Smooth exponential alpha falloff from outer monitor border to transparent interior
    alpha_lut: List[int] = []
    denom = max(1, depth - 1)
    for i in range(depth):
        dist_frac = i / denom if side in ("top", "left") else (denom - i) / denom
        # Quadratic + gentle Gaussian tail ensures zero hard inner cutoff line
        falloff = (1.0 - dist_frac) ** 2.2
        alpha_lut.append(max(0, min(255, int(round(falloff * op * 235.0)))))

    try:
        from PIL import Image, ImageChops, ImageDraw  # type: ignore

        # Build 1D gradient ramp in C via tiny 3-pixel bilinear resize
        if side in ("top", "bottom"):
            ramp_1d = Image.new("RGB", (3, 1))
            ramp_1d.putdata([left_c, mid_c, right_c])
            rgb_img = ramp_1d.resize((w, 1), Image.Resampling.BILINEAR).resize((w, h), Image.Resampling.NEAREST)
            alpha_1d = Image.new("L", (1, h))
            alpha_1d.putdata(alpha_lut)
            alpha_mask = alpha_1d.resize((w, h), Image.Resampling.NEAREST)
        else:
            ramp_1d = Image.new("RGB", (1, 3))
            ramp_1d.putdata([left_c, mid_c, right_c])
            rgb_img = ramp_1d.resize((1, h), Image.Resampling.BILINEAR).resize((w, h), Image.Resampling.NEAREST)
            alpha_1d = Image.new("L", (w, 1))
            alpha_1d.putdata(alpha_lut)
            alpha_mask = alpha_1d.resize((w, h), Image.Resampling.NEAREST)

        # Clip 45-degree corner miters so adjacent strips meet cleanly with zero corner double-alpha
        if depth >= 4:
            draw = ImageDraw.Draw(alpha_mask)
            m = depth
            if side == "top":
                draw.polygon([(0, 1), (0, h - 1), (min(w - 1, m - 2), h - 1)], fill=0)
                draw.polygon([(w - 1, 1), (max(0, w - m + 1), h - 1), (w - 1, h - 1)], fill=0)
            elif side == "bottom":
                draw.polygon([(0, 0), (0, h - 2), (min(w - 1, m - 2), 0)], fill=0)
                draw.polygon([(w - 1, 0), (max(0, w - m + 1), 0), (w - 1, h - 2)], fill=0)
            elif side == "left":
                draw.polygon([(1, 0), (w - 1, 0), (w - 1, min(h - 1, m - 2))], fill=0)
                draw.polygon([(1, h - 1), (w - 1, max(0, h - m + 1)), (w - 1, h - 1)], fill=0)
            elif side == "right":
                draw.polygon([(0, 0), (w - 2, 0), (0, min(h - 1, m - 2))], fill=0)
                draw.polygon([(0, h - 1), (w - 2, h - 1), (0, max(0, h - m + 1))], fill=0)

        premult = ImageChops.multiply(rgb_img, alpha_mask.convert("RGB"))
        r_ch, g_ch, b_ch = premult.split()
        return Image.merge("RGBA", (b_ch, g_ch, r_ch, alpha_mask)).tobytes()
    except ImportError:
        # Lightweight pure-Python fallback (premultiplied average color)
        avg_r = (left_c[0] + mid_c[0]) // 2
        avg_g = (left_c[1] + mid_c[1]) // 2
        avg_b = (left_c[2] + mid_c[2]) // 2
        buf = bytearray(w * h * 4)
        for y in range(h):
            row_off = y * w * 4
            if side in ("top", "bottom"):
                a = alpha_lut[y]
                if a == 0:
                    continue
                pr = (avg_r * a) // 255
                pg = (avg_g * a) // 255
                pb = (avg_b * a) // 255
                px = bytes((pb, pg, pr, a))
                buf[row_off : row_off + w * 4] = px * w
            else:
                for x in range(w):
                    a = alpha_lut[x]
                    if a:
                        idx = row_off + x * 4
                        buf[idx] = (avg_b * a) // 255
                        buf[idx + 1] = (avg_g * a) // 255
                        buf[idx + 2] = (avg_r * a) // 255
                        buf[idx + 3] = a
        return bytes(buf)


def compute_monitor_strip_rects(
    mx: int, my: int, mw: int, mh: int, rim_px: int
) -> Dict[str, Tuple[int, int, int, int]]:
    """Compute (x, y, w, h) rectangles for the 4 edge strips of a monitor."""
    r = max(1, min(int(rim_px), max(1, min(mw, mh) // 2)))
    return {
        "top": (int(mx), int(my), int(mw), r),
        "bottom": (int(mx), int(my + mh - r), int(mw), r),
        "left": (int(mx), int(my), r, int(mh)),
        "right": (int(mx + mw - r), int(my), r, int(mh)),
    }


class Win32EdgeGlowManager:
    """Dedicated-thread Win32 UpdateLayeredWindow 4-strip edge glow renderer."""

    def __init__(
        self,
        monitors: List[Dict[str, Any]],
        *,
        beat_fn: Optional[Any] = None,
    ) -> None:
        self._monitors: Dict[str, Dict[str, Any]] = {str(m["name"]): dict(m) for m in monitors}
        self._beat_fn = beat_fn
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._visible_monitors: Dict[str, bool] = {}
        self._settings: Dict[str, Any] = {}
        self._palette: Dict[str, str] = {"accent": "#FF5500", "secondary": "#00F0FF"}
        self._beat: Dict[str, Any] = {"bass": 0.0, "beat_env": 0.0}
        self._strips: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self._own_hwnds: Set[int] = set()
        self._thread: Optional[threading.Thread] = None
        self._smooth_bass = 0.2
        self._phase = 0.0

    def start(self) -> None:
        if sys.platform != "win32" or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run_loop, daemon=True, name="AuraStageEdgeGlow")
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=1.5)
            self._thread = None

    def own_hwnds(self) -> Set[int]:
        with self._lock:
            return set(self._own_hwnds)

    def update_state(
        self,
        visible_monitors: Dict[str, bool],
        settings: Dict[str, Any],
        palette: Optional[Dict[str, str]] = None,
        beat: Optional[Dict[str, Any]] = None,
    ) -> None:
        with self._lock:
            self._visible_monitors = dict(visible_monitors)
            self._settings = dict(settings)
            if palette:
                self._palette = dict(palette)
            if beat:
                self._beat = dict(beat)

    def _run_loop(self) -> None:
        apis = configure_layered_win32_apis()
        if apis is None:
            return
        user32, gdi32, kernel32 = apis

        WNDPROC = ctypes.WINFUNCTYPE(
            ctypes.c_ssize_t,
            wintypes.HWND,
            wintypes.UINT,
            wintypes.WPARAM,
            wintypes.LPARAM,
        )

        class _WNDCLASSEXW(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.UINT),
                ("style", wintypes.UINT),
                ("lpfnWndProc", WNDPROC),
                ("cbClsExtra", ctypes.c_int),
                ("cbWndExtra", ctypes.c_int),
                ("hInstance", wintypes.HINSTANCE),
                ("hIcon", wintypes.HICON),
                ("hCursor", wintypes.HANDLE),
                ("hbrBackground", wintypes.HBRUSH),
                ("lpszMenuName", wintypes.LPCWSTR),
                ("lpszClassName", wintypes.LPCWSTR),
                ("hIconSm", wintypes.HICON),
            ]

        def _wnd_proc(hwnd: Any, msg: int, wparam: int, lparam: int) -> int:
            return int(user32.DefWindowProcW(hwnd, msg, wparam, lparam))

        wnd_proc_ref = WNDPROC(_wnd_proc)
        hinstance = kernel32.GetModuleHandleW(None)
        cls_name = f"AuraStageEdgeStrip_{id(self)}"
        wc = _WNDCLASSEXW(
            cbSize=ctypes.sizeof(_WNDCLASSEXW),
            style=0,
            lpfnWndProc=wnd_proc_ref,
            cbClsExtra=0,
            cbWndExtra=0,
            hInstance=hinstance,
            hIcon=None,
            hCursor=None,
            hbrBackground=None,
            lpszMenuName=None,
            lpszClassName=cls_name,
            hIconSm=None,
        )
        atom = user32.RegisterClassExW(ctypes.byref(wc))

        ex_style = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE
        msg = MSG()

        def _ensure_strip(mname: str, side: str, x: int, y: int, w: int, h: int) -> Optional[Dict[str, Any]]:
            key = (mname, side)
            entry = self._strips.get(key)
            if entry is None:
                hwnd = user32.CreateWindowExW(
                    ex_style,
                    cls_name,
                    f"AuraStage Edge {side}",
                    WS_POPUP,
                    x,
                    y,
                    w,
                    h,
                    None,
                    None,
                    hinstance,
                    None,
                )
                if not hwnd:
                    return None
                entry = {
                    "hwnd": int(hwnd),
                    "visible": False,
                    "w": 0,
                    "h": 0,
                    "dc": None,
                    "hbmp": None,
                    "old_bmp": None,
                    "bits": None,
                }
                self._strips[key] = entry
                with self._lock:
                    self._own_hwnds.add(int(hwnd))
            return entry

        try:
            while not self._stop_event.is_set():
                while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, PM_REMOVE):
                    user32.TranslateMessage(ctypes.byref(msg))
                    user32.DispatchMessageW(ctypes.byref(msg))

                with self._lock:
                    vis_map = dict(self._visible_monitors)
                    settings = dict(self._settings)
                    palette = dict(self._palette)
                    beat = dict(self._beat)

                any_visible = any(vis_map.values())
                if not any_visible:
                    for entry in self._strips.values():
                        if entry["visible"]:
                            entry["visible"] = False
                            user32.ShowWindow(wintypes.HWND(entry["hwnd"]), SW_HIDE)
                    self._stop_event.wait(0.20)
                    continue

                if self._beat_fn is not None and str(settings.get("edgeGlowMode", "music_sync")) == "music_sync":
                    try:
                        live_beat = self._beat_fn()
                        if isinstance(live_beat, dict):
                            beat = live_beat
                    except Exception:
                        pass

                rim_px = compute_edge_rim_size(settings.get("edgeThickness", 40), settings.get("edgeBlur", 65))
                c1, c2 = resolve_edge_colors(settings, palette)
                opacity, self._smooth_bass, self._phase = step_edge_visual_state(
                    str(settings.get("edgeGlowMode", "music_sync")),
                    float(beat.get("beat_env", 0.0) or 0.0),
                    float(beat.get("bass", 0.0) or 0.0),
                    settings.get("edgeBrightness", 100),
                    self._smooth_bass,
                    self._phase,
                )

                for mname, mon in self._monitors.items():
                    want = bool(vis_map.get(mname, False))
                    mx = int(mon.get("x", 0))
                    my = int(mon.get("y", 0))
                    mw = int(mon.get("width", mon.get("w", 1920)))
                    mh = int(mon.get("height", mon.get("h", 1080)))
                    rects = compute_monitor_strip_rects(mx, my, mw, mh, rim_px)

                    for side, (sx, sy, sw, sh) in rects.items():
                        entry = self._strips.get((mname, side))
                        if not want:
                            if entry and entry["visible"]:
                                entry["visible"] = False
                                user32.ShowWindow(wintypes.HWND(entry["hwnd"]), SW_HIDE)
                            continue
                        entry = _ensure_strip(mname, side, sx, sy, sw, sh)
                        if not entry or not ensure_dib_surface(gdi32, entry, sw, sh):
                            continue
                        bgra = render_edge_strip_bgra(side, sw, sh, c1, c2, opacity, self._phase)
                        blit_layered_bgra(user32, entry, sx, sy, sw, sh, bgra, topmost=True)

                self._stop_event.wait(0.033)
        finally:
            for entry in self._strips.values():
                free_dib_surface(gdi32, entry)
                if entry["hwnd"]:
                    user32.DestroyWindow(wintypes.HWND(entry["hwnd"]))
            self._strips.clear()
            with self._lock:
                self._own_hwnds.clear()
            if atom:
                user32.UnregisterClassW(cls_name, hinstance)
