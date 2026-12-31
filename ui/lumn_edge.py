"""
Native Lumn-style Ambient Screen-Edge Lighting Overlay (GTK4 GPU GSK + Wayland/X11).

Uses GTK4 GPU `Gtk.Snapshot` (`Gsk.LinearGradientNode` + `Gsk.MaskMode.ALPHA`) so
gradients, feather blur, thickness, and PipeWire beat reactivity composite directly on
the GPU (~0-2% CPU). Suspends frame callbacks completely when paused, screen-locked,
disabled, settled in static Idle mode, or suppressed over fullscreen windows.
"""

from __future__ import annotations

import math
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from ui.compositor import (
    apply_empty_gdk_input_region,
    configure_no_focus_window,
    configure_x11_overlay_window,
    detect_session_type,
    filter_enabled_monitors,
    should_render_overlay,
    try_init_wayland_layer_shell,
)


def _hex_to_rgb_f(hex_color: str, fallback: Tuple[float, float, float]) -> Tuple[float, float, float]:
    if not hex_color or not isinstance(hex_color, str):
        return fallback
    clean = hex_color.lstrip("#").strip()
    try:
        if len(clean) == 3:
            return (
                int(clean[0] * 2, 16) / 255.0,
                int(clean[1] * 2, 16) / 255.0,
                int(clean[2] * 2, 16) / 255.0,
            )
        if len(clean) >= 6:
            return (
                int(clean[0:2], 16) / 255.0,
                int(clean[2:4], 16) / 255.0,
                int(clean[4:6], 16) / 255.0,
            )
    except Exception:
        pass
    return fallback


def _lift_vibrant(rgb: Tuple[float, float, float], fallback: Tuple[float, float, float]) -> Tuple[float, float, float]:
    luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]
    if luma < 0.28:
        return (
            min(1.0, rgb[0] * 0.4 + fallback[0] * 0.65),
            min(1.0, rgb[1] * 0.4 + fallback[1] * 0.65),
            min(1.0, rgb[2] * 0.4 + fallback[2] * 0.65),
        )
    return rgb


def _lerp_rgb(
    c1: Tuple[float, float, float],
    c2: Tuple[float, float, float],
    t: float,
) -> Tuple[float, float, float]:
    t = max(0.0, min(1.0, t))
    return (
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t,
    )


def _sample_perimeter_color(
    u: float,
    phase: float,
    cols: List[Tuple[float, float, float]],
) -> Tuple[float, float, float]:
    pos = (u + phase) % 1.0
    n = len(cols)
    scaled = pos * n
    i0 = int(scaled) % n
    i1 = (i0 + 1) % n
    frac = scaled - int(scaled)
    w = 0.5 - 0.5 * math.cos(frac * math.pi)
    return _lerp_rgb(cols[i0], cols[i1], w)


# ─────────────────────────────────────────────────────────────────────────────
# Phase 2 public helpers (testable without GTK)
# ─────────────────────────────────────────────────────────────────────────────

_DEFAULT_COLOR1 = (1.0, 0.333, 0.0)   # #FF5500
_DEFAULT_COLOR2 = (0.0, 0.941, 1.0)   # #00F0FF


def resolve_edge_colors(
    palette: Dict[str, str],
    gradient_mode: str,
    override_colors: bool,
    color1: str,
    color2: str,
    brightness: int,
) -> List[Tuple[float, float, float]]:
    """Return 2 vibrant (R,G,B) float-tuples for edge glow, scaled by brightness."""
    scale = max(0.0, min(1.5, brightness / 100.0))

    def _scale(c: Tuple[float, float, float]) -> Tuple[float, float, float]:
        return (min(1.0, c[0] * scale), min(1.0, c[1] * scale), min(1.0, c[2] * scale))

    if override_colors:
        c1 = _hex_to_rgb_f(color1, _DEFAULT_COLOR1)
        c2 = _hex_to_rgb_f(color2, _DEFAULT_COLOR2)
    else:
        accent_hex = palette.get("accent", "#FF5500")
        secondary_hex = palette.get("secondary", "#00F0FF")
        c1 = _lift_vibrant(_hex_to_rgb_f(accent_hex, _DEFAULT_COLOR1), _DEFAULT_COLOR1)
        c2 = _lift_vibrant(_hex_to_rgb_f(secondary_hex, _DEFAULT_COLOR2), _DEFAULT_COLOR2)

    if gradient_mode == "1_color":
        sc = _scale(c1)
        return [sc, sc]
    return [_scale(c1), _scale(c2)]


def compute_edge_render_params(
    settings: Dict[str, Any],
    is_playing: bool,
    screen_locked: bool,
    beat_env: float,
    monitor_fullscreen: bool,
) -> Dict[str, Any]:
    """Compute visibility, animation, alpha, and thickness for edge glow rendering."""
    enabled = bool(settings.get("edgeGlowEnabled", settings.get("beatGlowEnabled", True)))
    mode = str(settings.get("edgeGlowMode", "music_sync")).lower()
    if not enabled:
        mode = "off"

    over_fs = bool(settings.get("edgeShowOverFullscreen", False))
    thickness = max(8, min(96, int(settings.get("edgeThickness", 40))))
    brightness = max(0, min(150, int(settings.get("edgeBrightness", 100))))
    base_alpha = max(0.0, min(1.0, brightness / 100.0))
    clamped_beat = max(0.0, min(1.0, float(beat_env)))

    if mode == "off" or screen_locked or not is_playing:
        return {"visible": False, "animate": False, "alpha": 0.0, "thickness": thickness}

    if monitor_fullscreen and not over_fs:
        return {"visible": False, "animate": False, "alpha": 0.0, "thickness": thickness}

    if mode == "idle":
        return {
            "visible": True,
            "animate": False,
            "alpha": min(1.0, base_alpha * 0.65),
            "thickness": thickness,
        }

    if mode == "default":
        return {
            "visible": True,
            "animate": True,
            "alpha": min(1.0, base_alpha * 0.72),
            "thickness": thickness,
        }

    # music_sync
    alpha = min(1.0, base_alpha * max(0.32, min(1.0, 0.32 + clamped_beat * 0.68)))
    return {
        "visible": True,
        "animate": True,
        "alpha": alpha,
        "thickness": thickness,
    }


def quantize_edge_alpha(alpha: float, step: float = 0.03) -> float:
    """Quantize glow alpha into coarse steps so imperceptible jitter skips queue_draw()."""
    if alpha <= 0.005:
        return 0.0
    return round(round(float(alpha) / step) * step, 4)


def _edge_rect_for_side(
    side: str,
    mx: int,
    my: int,
    mw: int,
    mh: int,
    top_offset: int,
    thickness: int,
    top_height_override: Optional[int] = None,
) -> Tuple[int, int, int, int]:
    t = max(8, min(96, int(thickness)))
    if side == "top":
        max_h = max(t, mh - top_offset)
        h = t if top_height_override is None else max(t, min(max_h, int(top_height_override)))
        return (mx, my + top_offset, mw, h)
    if side == "bottom":
        return (mx, my + mh - t, mw, t)
    if side == "left":
        return (mx, my + top_offset, t, max(100, mh - top_offset))
    return (mx + mw - t, my + top_offset, t, max(100, mh - top_offset))


def _edge_blur_radius(thickness: int, blur_pct: int) -> float:
    t = max(8, min(96, int(thickness)))
    b = max(0.0, min(1.0, float(blur_pct) / 100.0))
    return max(4.0, t * (0.48 + 0.34 * b))


def compute_notch_local_rect(
    notch_rect: Optional[Dict[str, Any]],
    sx: int,
    sy: int,
    sw: int,
    mh: int,
    top_offset: int,
    thickness: int,
    blur_pct: int = 65,
) -> Optional[Dict[str, float]]:
    """Convert a screen-space notch rect into top-strip local coords, or None if no overlap."""
    if not notch_rect:
        return None
    nw = float(notch_rect.get("w", 0.0))
    nh = float(notch_rect.get("h", 0.0))
    if nw <= 4.0 or nh <= 4.0:
        return None
    lx = float(notch_rect.get("x", 0.0)) - float(sx)
    ly = float(notch_rect.get("y", 0.0)) - float(sy)
    if lx + nw <= 0.0 or lx >= float(sw):
        return None
    local_bottom = ly + nh
    if local_bottom <= 0.0:
        return None
    is_notch = bool(notch_rect.get("is_notch", True))
    max_y = float(max(thickness, mh - top_offset))
    # Only wrap floating pills that sit right against the top glow band
    if not is_notch and ly > float(thickness) * 1.15:
        return None
    if ly >= max_y:
        return None
    lr = max(0.0, min(float(notch_rect.get("r", 16.0)), nw * 0.5, nh * 0.5))
    shoulder = max(0.0, min(float(notch_rect.get("shoulder", 0.0)), 32.0)) if is_notch else 0.0
    return {
        "x": lx,
        "y": ly,
        "w": nw,
        "h": nh,
        "r": lr,
        "shoulder": shoulder,
        "is_notch": 1.0 if is_notch else 0.0,
    }


def compute_top_strip_height(
    thickness: int,
    blur_pct: int,
    mh: int,
    top_offset: int,
    notch_local: Optional[Dict[str, float]],
) -> int:
    """Compute required height for the top edge strip so glow around the notch never clips."""
    t = max(8, min(96, int(thickness)))
    max_h = max(t, int(mh) - int(top_offset))
    if not notch_local:
        return t
    blur_r = _edge_blur_radius(t, blur_pct)
    pad_tail = math.ceil(blur_r * 1.9)
    needed = math.ceil(notch_local["y"] + notch_local["h"] + pad_tail)
    return max(t, min(max_h, needed))


def lerp_notch_rect(
    cur: Optional[Dict[str, Any]],
    target: Optional[Dict[str, Any]],
    alpha: float,
) -> Tuple[Optional[Dict[str, Any]], bool]:
    """Smoothly interpolate notch geometry; returns (next_rect, settled)."""
    if target is None:
        return (None, True)
    if cur is None:
        return (dict(target), True)
    if bool(cur.get("is_notch", True)) != bool(target.get("is_notch", True)):
        return (dict(target), True)
    a = max(0.0, min(1.0, float(alpha)))
    nxt: Dict[str, Any] = {"is_notch": bool(target.get("is_notch", True))}
    max_diff = 0.0
    for key in ("x", "y", "w", "h", "r", "shoulder"):
        cv = float(cur.get(key, 0.0))
        tv = float(target.get(key, 0.0))
        nv = cv + (tv - cv) * a
        diff = abs(nv - tv)
        if diff > max_diff:
            max_diff = diff
        nxt[key] = tv if diff <= 0.35 else nv
    if max_diff <= 0.35:
        return (dict(target), True)
    return (nxt, False)


class LumnEdgeController:
    """Lifecycle controller managing per-monitor GPU edge strips with pause-halt."""

    def __init__(
        self,
        strips: List[Dict[str, Any]],
        state: Dict[str, Any],
        start_timer_fn: Callable[[], None],
        raise_fn: Callable[[], None],
        resize_fn: Optional[Callable[[int], None]] = None,
        sync_notch_fn: Optional[Callable[[], None]] = None,
    ) -> None:
        self.strips = strips
        self._state = state
        self._start_timer_fn = start_timer_fn
        self._raise_fn = raise_fn
        self._resize_fn = resize_fn
        self._sync_notch_fn = sync_notch_fn

    def set_beat(self, beat_env: float) -> None:
        self._state["beat_env"] = max(0.0, min(1.0, float(beat_env)))

    def set_notch_rect(self, notch_rect: Optional[Dict[str, Any]]) -> None:
        """Update the screen-space notch cutout rect so the top glow wraps around it."""
        clean: Optional[Dict[str, Any]] = None
        if notch_rect and float(notch_rect.get("w", 0.0)) > 4.0 and float(notch_rect.get("h", 0.0)) > 4.0:
            clean = {
                "x": float(notch_rect.get("x", 0.0)),
                "y": float(notch_rect.get("y", 0.0)),
                "w": float(notch_rect.get("w", 0.0)),
                "h": float(notch_rect.get("h", 0.0)),
                "r": float(notch_rect.get("r", 16.0)),
                "shoulder": float(notch_rect.get("shoulder", 0.0)),
                "is_notch": bool(notch_rect.get("is_notch", True)),
            }

        prev_target = self._state.get("target_notch")
        if prev_target == clean:
            return
        self._state["target_notch"] = clean
        # Snap immediately so the cached mask never churns mid-transition while WebKit animates
        self._state["cur_notch"] = dict(clean) if clean is not None else None

        prev_h = float(prev_target.get("h", 0.0)) if prev_target else 0.0
        new_h = float(clean.get("h", 0.0)) if clean else 0.0
        if new_h < prev_h:
            self._state["pending_strip_shrink_at"] = time.monotonic() + 0.45
        else:
            self._state["pending_strip_shrink_at"] = None

        if self._sync_notch_fn:
            # Delay shrink slightly when collapsing so the CSS transition isn't clipped
            self._sync_notch_fn(allow_shrink=(new_h >= prev_h))

        for item in self.strips:
            if item["side"] == "top" and item["win"].get_visible() and item["monitor_name"] in self._state.get("enabled_monitors", {item["monitor_name"]}):
                item["widget"].queue_draw()

        if self._state.get("target_alpha", 0.0) > 0.005 or self._state.get("fade_alpha", 0.0) > 0.005:
            self._start_timer_fn()

    def update_fullscreen(self, fullscreen_by_monitor: Dict[str, bool]) -> None:
        self._state["fullscreen_by_monitor"] = dict(fullscreen_by_monitor or {})

    def update_state(
        self,
        is_playing: bool,
        screen_locked: bool,
        settings: Dict[str, Any],
        monitors: List[Dict[str, Any]],
        fullscreen_by_monitor: Optional[Dict[str, bool]] = None,
    ) -> None:
        if fullscreen_by_monitor is not None:
            self._state["fullscreen_by_monitor"] = dict(fullscreen_by_monitor)

        edge_enabled = bool(settings.get("edgeGlowEnabled", settings.get("beatGlowEnabled", True)))
        mode = str(settings.get("edgeGlowMode", "music_sync")).lower()
        if mode == "off":
            edge_enabled = False

        mon_mode = str(settings.get("monitorSelection", "all"))
        enabled_names = {
            str(m.get("name", ""))
            for m in filter_enabled_monitors(monitors, mon_mode, settings.get("enabledMonitors"))
        }

        self._state["playing"] = bool(is_playing)
        self._state["screen_locked"] = bool(screen_locked)
        self._state["layer_enabled"] = edge_enabled
        self._state["enabled_monitors"] = enabled_names
        self._state["settings"] = dict(settings)

        target_thickness = max(8, min(96, int(settings.get("edgeThickness", 40))))
        if self._resize_fn and target_thickness != self._state.get("thickness", 40):
            self._resize_fn(target_thickness)

        pending_shrink_at = self._state.get("pending_strip_shrink_at")
        if pending_shrink_at is not None and time.monotonic() >= pending_shrink_at:
            self._state["pending_strip_shrink_at"] = None
            if self._sync_notch_fn:
                self._sync_notch_fn(allow_shrink=True)

        fs_map = self._state.get("fullscreen_by_monitor", {})
        any_visible = False
        any_animating = False
        for item in self.strips:
            mon_name = item["monitor_name"]
            if mon_name not in enabled_names:
                item["win"].set_visible(False)
                continue
            mon_fs = bool(fs_map.get(mon_name, False))
            params = compute_edge_render_params(
                settings=settings,
                is_playing=bool(is_playing),
                screen_locked=bool(screen_locked),
                beat_env=float(self._state.get("beat_env", 0.0)),
                monitor_fullscreen=mon_fs,
            )
            if params["visible"]:
                any_visible = True
                if params.get("animate"):
                    any_animating = True
                was_visible = item["win"].get_visible()
                item["win"].set_visible(True)
                apply_empty_gdk_input_region(item["win"], item["cairo"])
                if not was_visible and item.get("reassert_fn"):
                    item["reassert_fn"]()
            elif mon_fs and not bool(settings.get("edgeShowOverFullscreen", False)):
                # Immediately unmap fullscreen-suppressed monitors so override_redirect
                # windows never sit raised over fullscreen apps/videos.
                item["win"].set_visible(False)
            elif self._state.get("fade_alpha", 0.0) <= 0.005:
                item["win"].set_visible(False)

        self._state["target_alpha"] = 1.0 if any_visible else 0.0
        if any_visible or self._state.get("fade_alpha", 0.0) > 0.01:
            if any_visible:
                self._raise_fn()
            # Ensure settled idle strips still redraw once if palette/settings updated
            if not any_animating and self._state.get("timer_id") is None:
                for item in self.strips:
                    if item["win"].get_visible() and item["monitor_name"] in enabled_names:
                        item["widget"].queue_draw()
            self._start_timer_fn()

    def raise_strips(self) -> None:
        if should_render_overlay(
            self._state.get("layer_enabled", True),
            self._state.get("playing", False),
            self._state.get("screen_locked", False),
        ):
            self._raise_fn()


def _build_fade_stops(Gsk, Gdk, reverse: bool, blur_pct: int = 65):
    """Build GPU alpha feather stops shaped by Glow Spill / Blur (0-100)."""
    blur = max(0.0, min(1.0, blur_pct / 100.0))
    # Higher blur spreads the exponential tail softly across the full thickness;
    # lower blur concentrates alpha near the screen outer edge cleanly.
    p1 = 0.14 + blur * 0.18
    p2 = 0.36 + blur * 0.30
    a0 = 0.88 - blur * 0.14
    a1 = 0.56 - blur * 0.16
    a2 = 0.08 + blur * 0.10
    profile = [(0.0, a0), (p1, a1), (p2, a2), (1.0, 0.0)]
    stops = []
    for off, alpha in profile:
        stop = Gsk.ColorStop()
        stop.offset = (1.0 - off) if reverse else off
        rgba = Gdk.RGBA()
        rgba.red, rgba.green, rgba.blue, rgba.alpha = 1.0, 1.0, 1.0, alpha
        stop.color = rgba
        stops.append(stop)
    if reverse:
        stops.reverse()
    return stops


def create_lumn_edge_overlay(
    application,
    Gtk,
    GLib,
    cairo,
    disp,
    root,
    x11,
    xfixes,
    _ctypes_mod,
    apply_click_through: Callable[[int], None],
    monitors: List[Dict[str, Any]],
    get_palette_fn: Callable[[], Dict[str, str]],
    get_settings_fn: Callable[[], Dict[str, Any]],
    gdk_monitors_by_name: Optional[Dict[str, Any]] = None,
    on_after_raise_fn: Optional[Callable[[], None]] = None,
) -> LumnEdgeController:
    """Spawn click-through 4-edge GPU Lumn glow strips on every monitor."""
    import gi

    gi.require_version("Gsk", "4.0")
    gi.require_version("Graphene", "1.0")
    from gi.repository import Gdk, Graphene, Gsk

    init_settings = get_settings_fn() or {}
    session_type = detect_session_type()
    thickness = max(8, min(96, int(init_settings.get("edgeThickness", 40))))
    blur_pct = max(0, min(100, int(init_settings.get("edgeBlur", 65))))

    strips: List[Dict[str, Any]] = []
    state: Dict[str, Any] = {
        "phase": 0.0,
        "beat_env": 0.0,
        "cur_cols": [
            (1.0, 0.33, 0.0),
            (0.48, 0.17, 0.75),
            (0.0, 0.85, 1.0),
        ],
        "playing": False,
        "screen_locked": False,
        "layer_enabled": True,
        "enabled_monitors": {str(m.get("name", "")) for m in monitors},
        "fullscreen_by_monitor": {},
        "settings": dict(init_settings),
        "thickness": thickness,
        "blur": blur_pct,
        "fade_stops_forward": _build_fade_stops(Gsk, Gdk, reverse=False, blur_pct=blur_pct),
        "fade_stops_reverse": _build_fade_stops(Gsk, Gdk, reverse=True, blur_pct=blur_pct),
        "target_alpha": 0.0,
        "fade_alpha": 0.0,
        "cur_notch": None,
        "target_notch": None,
        "pending_strip_shrink_at": None,
        "timer_id": None,
        "last_tick": time.monotonic(),
    }

    _white_rgba = Gdk.RGBA()
    _white_rgba.red = _white_rgba.green = _white_rgba.blue = _white_rgba.alpha = 1.0
    _zero_size = Graphene.Size().init(0.0, 0.0)
    _zero_vec4 = Graphene.Vec4().init(0.0, 0.0, 0.0, 0.0)

    def _build_notch_rounded_rect(local: Dict[str, float], top_pad: float) -> Tuple[Any, Any]:
        is_notch = local["is_notch"] >= 0.5
        nx = local["x"]
        nw = local["w"]
        nh = local["h"]
        ny = local["y"]
        bottom = ny + nh
        r = local["r"]
        if is_notch:
            top_y = min(ny, -top_pad)
            rect = Graphene.Rect().init(nx, top_y, nw, max(1.0, bottom - top_y))
            bot_sz = Graphene.Size().init(r, r)
            rr = Gsk.RoundedRect()
            rr.init(rect, _zero_size, _zero_size, bot_sz, bot_sz)
            return rect, rr
        rect = Graphene.Rect().init(nx, ny, nw, nh)
        all_sz = Graphene.Size().init(r, r)
        rr = Gsk.RoundedRect()
        rr.init(rect, all_sz, all_sz, all_sz, all_sz)
        return rect, rr

    def _build_patch_mask_texture(
        patch_w: float,
        patch_h: float,
        local_in_patch: Dict[str, float],
        thickness_px: int,
        blur_pct_cur: int,
    ):
        """Render the notch-neighborhood glow alpha mask into a small LRU-cached Gdk.MemoryTexture."""
        scale = 0.5 if patch_h <= 140.0 else 0.35
        tw = max(16, int(math.ceil(patch_w * scale)))
        th = max(8, int(math.ceil(patch_h * scale)))
        sx = tw / max(1.0, patch_w)
        sy = th / max(1.0, patch_h)
        blur_01 = float(blur_pct_cur) / 100.0
        blur_r = _edge_blur_radius(thickness_px, blur_pct_cur)
        br_s = blur_r * min(sx, sy)
        pad = max(12.0, br_s * 3.0)
        boost = min(2.0, max(1.0, (0.88 - 0.14 * blur_01) * 2.0))

        scaled_local = {
            "x": local_in_patch["x"] * sx,
            "y": local_in_patch["y"] * sy,
            "w": local_in_patch["w"] * sx,
            "h": local_in_patch["h"] * sy,
            "r": local_in_patch["r"] * min(sx, sy),
            "is_notch": local_in_patch["is_notch"],
        }
        n_rect, n_rr = _build_notch_rounded_rect(scaled_local, top_pad=pad)
        top_bar_rect = Graphene.Rect().init(-pad, -pad, tw + 2.0 * pad, pad)

        mat = Graphene.Matrix()
        mat.init_from_float([
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            0.0, 0.0, 0.0, boost,
        ])

        off_snap = Gtk.Snapshot()
        off_snap.push_color_matrix(mat, _zero_vec4)
        off_snap.push_blur(br_s)
        off_snap.append_color(_white_rgba, top_bar_rect)
        off_snap.push_rounded_clip(n_rr)
        off_snap.append_color(_white_rgba, n_rect)
        off_snap.pop()
        off_snap.pop()
        off_snap.pop()
        node = off_snap.to_node()

        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, tw, th)
        cr = cairo.Context(surf)
        if node is not None:
            node.draw(cr)

        # Bake the exact rounded notch cutout into the cached texture (eliminates live INVERTED_ALPHA mask)
        nx = scaled_local["x"]
        ny = scaled_local["y"]
        nw = scaled_local["w"]
        nh = scaled_local["h"]
        nr = max(0.0, min(scaled_local["r"], nw * 0.5, nh * 0.5))
        is_notch = scaled_local["is_notch"] >= 0.5
        cr.set_operator(cairo.OPERATOR_CLEAR)
        cr.new_path()
        if is_notch:
            cr.move_to(nx, min(ny, -2.0))
            cr.line_to(nx + nw, min(ny, -2.0))
            cr.line_to(nx + nw, ny + nh - nr)
            cr.arc(nx + nw - nr, ny + nh - nr, nr, 0.0, math.pi * 0.5)
            cr.line_to(nx + nr, ny + nh)
            cr.arc(nx + nr, ny + nh - nr, nr, math.pi * 0.5, math.pi)
        else:
            cr.arc(nx + nw - nr, ny + nr, nr, -math.pi * 0.5, 0.0)
            cr.arc(nx + nw - nr, ny + nh - nr, nr, 0.0, math.pi * 0.5)
            cr.arc(nx + nr, ny + nh - nr, nr, math.pi * 0.5, math.pi)
            cr.arc(nx + nr, ny + nr, nr, math.pi, math.pi * 1.5)
        cr.close_path()
        cr.fill()

        # Extract column 0 as a 1px-wide texture so flat left/right bars match the center patch bit-for-bit
        stride = surf.get_stride()
        raw = bytes(surf.get_data())
        col0 = b"".join(raw[row * stride : row * stride + 4] for row in range(th))
        tex_patch = Gdk.MemoryTexture.new(
            tw,
            th,
            Gdk.MemoryFormat.B8G8R8A8_PREMULTIPLIED,
            GLib.Bytes.new(raw),
            stride,
        )
        tex_edge = Gdk.MemoryTexture.new(
            1,
            th,
            Gdk.MemoryFormat.B8G8R8A8_PREMULTIPLIED,
            GLib.Bytes.new(col0),
            4,
        )
        return (tex_patch, tex_edge)

    class _GpuEdgeStrip(Gtk.Widget):
        __gtype_name__ = "AuraStageGpuEdgeStrip"

        def __init__(self, edge_side: str, target_mon: str, mon_meta: Dict[str, Any], top_offset_px: int) -> None:
            super().__init__()
            self._edge_side = edge_side
            self._target_mon = target_mon
            self._mx = int(mon_meta.get("x", 0))
            self._my = int(mon_meta.get("y", 0))
            self._mw = int(mon_meta.get("w", 1920))
            self._mh = int(mon_meta.get("h", 1080))
            self._top_offset = int(top_offset_px)
            self.set_hexpand(True)
            self.set_vexpand(True)
            self.set_can_target(False)
            self._color_stops = []
            for i in range(7):
                s = Gsk.ColorStop()
                s.offset = i / 6.0
                s.color = Gdk.RGBA()
                self._color_stops.append(s)
            self._solid_fade_stops = []
            for _ in range(4):
                s = Gsk.ColorStop()
                s.color = Gdk.RGBA()
                self._solid_fade_stops.append(s)
            self._tint_matrix = Graphene.Matrix()
            self._mask_cache: Dict[Tuple[int, ...], Any] = {}

        def _get_patch_mask_texture(
            self,
            patch_w: float,
            patch_h: float,
            local_in_patch: Dict[str, float],
            t_px: int,
            blur_pct_cur: int,
        ):
            key = (
                int(round(patch_w)),
                int(round(patch_h)),
                int(round(local_in_patch["x"])),
                int(round(local_in_patch["y"])),
                int(round(local_in_patch["w"])),
                int(round(local_in_patch["h"])),
                int(round(local_in_patch["r"])),
                int(round(local_in_patch["is_notch"])),
                int(t_px),
                int(blur_pct_cur),
            )
            tex = self._mask_cache.get(key)
            if tex is None:
                if len(self._mask_cache) >= 8:
                    self._mask_cache.clear()
                tex = _build_patch_mask_texture(
                    patch_w=patch_w,
                    patch_h=patch_h,
                    local_in_patch=local_in_patch,
                    thickness_px=t_px,
                    blur_pct_cur=blur_pct_cur,
                )
                self._mask_cache[key] = tex
            return tex

        def _fill_solid_fade_stops(self, base_stops, r: float, g: float, b: float, alpha: float):
            for idx, src in enumerate(base_stops):
                dst = self._solid_fade_stops[idx]
                dst.offset = src.offset
                rgba = dst.color
                rgba.red = r
                rgba.green = g
                rgba.blue = b
                rgba.alpha = src.color.alpha * alpha
                dst.color = rgba
            return self._solid_fade_stops

        def do_snapshot(self, snapshot) -> None:
            alpha = state["fade_alpha"]
            if alpha <= 0.005 or self._target_mon not in state["enabled_monitors"]:
                return

            settings = state.get("settings") or get_settings_fn() or {}
            fs_map = state.get("fullscreen_by_monitor", {})
            if fs_map.get(self._target_mon, False) and not bool(settings.get("edgeShowOverFullscreen", False)):
                return

            width = float(self.get_width())
            height = float(self.get_height())
            if width <= 1.0 or height <= 1.0:
                return

            cols = state["cur_cols"]
            phase = state["phase"]
            side = self._edge_side
            is_single_color = str(settings.get("edgeGradientMode", "2_colors")) == "1_color"

            if is_single_color:
                r0, g0, b0 = cols[0]
            else:
                for i, stop in enumerate(self._color_stops):
                    t = i / 6.0
                    if side == "top":
                        u = t * 0.28
                    elif side == "bottom":
                        u = 0.78 - t * 0.28
                    elif side == "right":
                        u = 0.28 + t * 0.22
                    else:
                        u = (1.0 - t * 0.22) % 1.0
                    r, g, b = _sample_perimeter_color(u, phase, cols)
                    rgba = stop.color
                    rgba.red, rgba.green, rgba.blue, rgba.alpha = r, g, b, alpha
                    stop.color = rgba

            rect = Graphene.Rect().init(0.0, 0.0, width, height)
            f_fwd = state["fade_stops_forward"]
            f_rev = state["fade_stops_reverse"]

            if side == "top":
                notch_local = compute_notch_local_rect(
                    state.get("cur_notch"),
                    sx=self._mx,
                    sy=self._my + self._top_offset,
                    sw=self._mw,
                    mh=self._mh,
                    top_offset=self._top_offset,
                    thickness=state["thickness"],
                    blur_pct=state["blur"],
                )
                if notch_local is not None:
                    t_px = max(8, min(96, int(state["thickness"])))
                    blur_pct_cur = max(0, min(100, int(state["blur"])))
                    blur_r = _edge_blur_radius(t_px, blur_pct_cur)
                    pad_x = float(math.ceil(blur_r * 2.3))
                    px0 = max(0.0, math.floor(notch_local["x"] - pad_x))
                    px1 = min(width, math.ceil(notch_local["x"] + notch_local["w"] + pad_x))
                    patch_w = max(1.0, px1 - px0)
                    patch_rect = Graphene.Rect().init(px0, 0.0, patch_w, height)
                    local_in_patch = {
                        "x": notch_local["x"] - px0,
                        "y": notch_local["y"],
                        "w": notch_local["w"],
                        "h": notch_local["h"],
                        "r": notch_local["r"],
                        "is_notch": notch_local["is_notch"],
                    }
                    mask_tex, edge_tex = self._get_patch_mask_texture(patch_w, height, local_in_patch, t_px, blur_pct_cur)

                    if is_single_color:
                        # Zero-mask fast path: bit-exact 1D side bars + single tinted center patch
                        self._tint_matrix.init_from_float([
                            r0, 0.0, 0.0, 0.0,
                            0.0, g0, 0.0, 0.0,
                            0.0, 0.0, b0, 0.0,
                            0.0, 0.0, 0.0, alpha,
                        ])
                        snapshot.push_color_matrix(self._tint_matrix, _zero_vec4)
                        if px0 > 0.0:
                            snapshot.append_scaled_texture(
                                edge_tex, Gsk.ScalingFilter.LINEAR, Graphene.Rect().init(0.0, 0.0, px0, height)
                            )
                        snapshot.append_scaled_texture(mask_tex, Gsk.ScalingFilter.LINEAR, patch_rect)
                        if px1 < width:
                            snapshot.append_scaled_texture(
                                edge_tex, Gsk.ScalingFilter.LINEAR, Graphene.Rect().init(px1, 0.0, width - px1, height)
                            )
                        snapshot.pop()
                        return

                    # 2-color path: single ALPHA mask using matching edge/patch textures
                    c0 = Graphene.Point().init(0.0, 0.0)
                    c1 = Graphene.Point().init(width, 0.0)
                    snapshot.push_mask(Gsk.MaskMode.ALPHA)
                    if px0 > 0.0:
                        snapshot.append_scaled_texture(
                            edge_tex, Gsk.ScalingFilter.LINEAR, Graphene.Rect().init(0.0, 0.0, px0, height)
                        )
                    snapshot.append_scaled_texture(mask_tex, Gsk.ScalingFilter.LINEAR, patch_rect)
                    if px1 < width:
                        snapshot.append_scaled_texture(
                            edge_tex, Gsk.ScalingFilter.LINEAR, Graphene.Rect().init(px1, 0.0, width - px1, height)
                        )
                    snapshot.pop()
                    snapshot.append_linear_gradient(rect, c0, c1, self._color_stops)
                    snapshot.pop()
                    return

            if is_single_color:
                f_stops = f_fwd if side in ("top", "left") else f_rev
                fade_c = self._fill_solid_fade_stops(f_stops, r0, g0, b0, alpha)
                if side in ("top", "bottom"):
                    f0 = Graphene.Point().init(0.0, 0.0)
                    f1 = Graphene.Point().init(0.0, height)
                else:
                    f0 = Graphene.Point().init(0.0, 0.0)
                    f1 = Graphene.Point().init(width, 0.0)
                snapshot.append_linear_gradient(rect, f0, f1, fade_c)
                return

            if side in ("top", "bottom"):
                c0 = Graphene.Point().init(0.0, 0.0)
                c1 = Graphene.Point().init(width, 0.0)
                f0 = Graphene.Point().init(0.0, 0.0)
                f1 = Graphene.Point().init(0.0, height)
                f_stops = f_fwd if side == "top" else f_rev
            else:
                c0 = Graphene.Point().init(0.0, 0.0)
                c1 = Graphene.Point().init(0.0, height)
                f0 = Graphene.Point().init(0.0, 0.0)
                f1 = Graphene.Point().init(width, 0.0)
                f_stops = f_fwd if side == "left" else f_rev

            snapshot.push_mask(Gsk.MaskMode.ALPHA)
            snapshot.append_linear_gradient(rect, f0, f1, f_stops)
            snapshot.pop()
            snapshot.append_linear_gradient(rect, c0, c1, self._color_stops)
            snapshot.pop()

    for mon_idx, m in enumerate(monitors):
        mon_name = str(m.get("name", f"Display-{mon_idx}"))
        mx = int(m.get("x", 0))
        my = int(m.get("y", 0))
        mw = int(m.get("w", 1920))
        mh = int(m.get("h", 1080))
        is_primary = bool(m.get("primary", False))
        top_offset = 28 if (is_primary and mh >= 720) else 0
        gdk_mon = gdk_monitors_by_name.get(mon_name) if gdk_monitors_by_name else None

        for side in ("top", "bottom", "left", "right"):
            sx, sy, sw, sh = _edge_rect_for_side(side, mx, my, mw, mh, top_offset, thickness)
            win = Gtk.Window(application=application)
            win.set_title(f"Verse Lumn Edge ({mon_name}:{side})")
            configure_no_focus_window(win)
            win.set_default_size(sw, sh)
            win.set_size_request(sw, sh)
            win.set_resizable(False)
            win.add_css_class("transparent")

            if session_type == "wayland":
                try_init_wayland_layer_shell(
                    win,
                    layer="overlay",
                    monitor=gdk_mon,
                    edge_side=side,
                    top_offset=top_offset,
                )

            strip_widget = _GpuEdgeStrip(side, mon_name, m, top_offset)
            strip_widget.set_size_request(sw, sh)
            win.set_child(strip_widget)
            win.realize()
            apply_empty_gdk_input_region(win, cairo)

            surf = win.get_surface()
            xid = surf.get_xid() if (surf and hasattr(surf, "get_xid")) else 0
            if xid and disp and x11:
                configure_x11_overlay_window(
                    x11=x11,
                    xfixes=xfixes,
                    disp=disp,
                    xid=xid,
                    apply_click_through_fn=apply_click_through,
                    x=sx,
                    y=sy,
                    w=sw,
                    h=sh,
                    override_redirect=True,
                )

            win.set_visible(False)

            entry: Dict[str, Any] = {
                "monitor_name": mon_name,
                "side": side,
                "mx": mx,
                "my": my,
                "mw": mw,
                "mh": mh,
                "top_offset": top_offset,
                "win": win,
                "widget": strip_widget,
                "xid": xid,
                "sx": sx,
                "sy": sy,
                "sw": sw,
                "sh": sh,
                "cairo": cairo,
            }

            def make_reassert(item_ref=entry):
                def _schedule():
                    def _run():
                        if not item_ref["win"].get_visible():
                            return False
                        apply_empty_gdk_input_region(item_ref["win"], cairo)
                        if item_ref["xid"] and disp and x11:
                            apply_click_through(item_ref["xid"])
                            x11.XMoveResizeWindow(
                                disp,
                                item_ref["xid"],
                                item_ref["sx"],
                                item_ref["sy"],
                                item_ref["sw"],
                                item_ref["sh"],
                            )
                            x11.XRaiseWindow(disp, item_ref["xid"])
                            if on_after_raise_fn:
                                on_after_raise_fn()
                            x11.XFlush(disp)
                        return False
                    GLib.timeout_add(120, _run)
                return _schedule

            entry["reassert_fn"] = make_reassert()
            strips.append(entry)

    def _compute_top_height_for_item(item: Dict[str, Any]) -> int:
        t = state["thickness"]
        b = state["blur"]
        sy = item["my"] + item["top_offset"]
        cur_local = compute_notch_local_rect(
            state.get("cur_notch"),
            sx=item["mx"], sy=sy, sw=item["mw"], mh=item["mh"],
            top_offset=item["top_offset"], thickness=t, blur_pct=b,
        )
        tgt_local = compute_notch_local_rect(
            state.get("target_notch"),
            sx=item["mx"], sy=sy, sw=item["mw"], mh=item["mh"],
            top_offset=item["top_offset"], thickness=t, blur_pct=b,
        )
        h_cur = compute_top_strip_height(t, b, item["mh"], item["top_offset"], cur_local)
        h_tgt = compute_top_strip_height(t, b, item["mh"], item["top_offset"], tgt_local)
        return max(h_cur, h_tgt)

    def _sync_top_strip_heights(allow_shrink: bool = True) -> None:
        changed = False
        for item in strips:
            if item["side"] != "top":
                continue
            target_h = _compute_top_height_for_item(item)
            if target_h == item["sh"]:
                continue
            # Never shrink mid-animation: only grow immediately on expand and shrink once settled
            if target_h < item["sh"] and not allow_shrink:
                continue
            sx, sy, sw, sh = _edge_rect_for_side(
                "top",
                item["mx"],
                item["my"],
                item["mw"],
                item["mh"],
                item["top_offset"],
                state["thickness"],
                top_height_override=target_h,
            )
            item["sx"], item["sy"], item["sw"], item["sh"] = sx, sy, sw, sh
            item["win"].set_default_size(sw, sh)
            item["win"].set_size_request(sw, sh)
            item["widget"].set_size_request(sw, sh)
            if item["xid"] and disp and x11:
                x11.XMoveResizeWindow(disp, item["xid"], sx, sy, sw, sh)
                apply_click_through(item["xid"])
                changed = True
            apply_empty_gdk_input_region(item["win"], cairo)
            if item["win"].get_visible() and item["monitor_name"] in state["enabled_monitors"]:
                item["widget"].queue_draw()
        if changed and disp and x11:
            if on_after_raise_fn:
                on_after_raise_fn()
            x11.XFlush(disp)

    def resize_all(new_thickness: int) -> None:
        t = max(8, min(96, int(new_thickness)))
        if t == state["thickness"]:
            return
        state["thickness"] = t
        for item in strips:
            top_h = _compute_top_height_for_item(item) if item["side"] == "top" else None
            sx, sy, sw, sh = _edge_rect_for_side(
                item["side"],
                item["mx"],
                item["my"],
                item["mw"],
                item["mh"],
                item["top_offset"],
                t,
                top_height_override=top_h,
            )
            item["sx"], item["sy"], item["sw"], item["sh"] = sx, sy, sw, sh
            item["win"].set_default_size(sw, sh)
            item["win"].set_size_request(sw, sh)
            item["widget"].set_size_request(sw, sh)
            if item["xid"] and disp and x11:
                x11.XMoveResizeWindow(disp, item["xid"], sx, sy, sw, sh)
                apply_click_through(item["xid"])
            apply_empty_gdk_input_region(item["win"], cairo)
            if item["win"].get_visible() and item["monitor_name"] in state["enabled_monitors"]:
                item["widget"].queue_draw()
        if disp and x11:
            x11.XFlush(disp)

    def raise_all():
        if not disp or not x11:
            return
        moved = False
        for item in strips:
            if item["monitor_name"] in state["enabled_monitors"] and item["win"].get_visible() and item["xid"]:
                apply_click_through(item["xid"])
                x11.XRaiseWindow(disp, item["xid"])
                moved = True
        if moved:
            if on_after_raise_fn:
                on_after_raise_fn()
            x11.XFlush(disp)

    def animate_step():
        now = time.monotonic()
        dt = min(0.25, max(0.01, now - state["last_tick"]))
        state["last_tick"] = now

        settings = get_settings_fn() or {}
        state["settings"] = settings
        palette = get_palette_fn() or {}

        target_thickness = max(8, min(96, int(settings.get("edgeThickness", 40))))
        if target_thickness != state["thickness"]:
            resize_all(target_thickness)

        target_blur = max(0, min(100, int(settings.get("edgeBlur", 65))))
        if target_blur != state["blur"]:
            state["blur"] = target_blur
            state["fade_stops_forward"] = _build_fade_stops(Gsk, Gdk, reverse=False, blur_pct=target_blur)
            state["fade_stops_reverse"] = _build_fade_stops(Gsk, Gdk, reverse=True, blur_pct=target_blur)
            _sync_top_strip_heights()

        notch_settled = True
        cur_n = state.get("cur_notch")
        tgt_n = state.get("target_notch")
        if cur_n != tgt_n:
            state["cur_notch"] = dict(tgt_n) if tgt_n is not None else None
            state["pending_strip_shrink_at"] = None
            _sync_top_strip_heights(allow_shrink=True)
        pending_shrink_at = state.get("pending_strip_shrink_at")
        if pending_shrink_at is not None:
            if now >= pending_shrink_at:
                state["pending_strip_shrink_at"] = None
                _sync_top_strip_heights(allow_shrink=True)
            else:
                notch_settled = False

        beat_env = float(state.get("beat_env", 0.0))
        is_playing = bool(state.get("playing", False))
        screen_locked = bool(state.get("screen_locked", False))
        fs_map = state.get("fullscreen_by_monitor", {})
        enabled_mons = state.get("enabled_monitors", set())
        all_fs = bool(enabled_mons) and all(bool(fs_map.get(name, False)) for name in enabled_mons)

        params = compute_edge_render_params(
            settings=settings,
            is_playing=is_playing,
            screen_locked=screen_locked,
            beat_env=beat_env,
            monitor_fullscreen=all_fs,
        )

        target = params["alpha"] if params["visible"] else 0.0
        state["target_alpha"] = target

        alpha = state["fade_alpha"]
        # Respond faster on rising beats in music_sync mode, smooth release otherwise
        if params.get("animate") and str(settings.get("edgeGlowMode", "music_sync")).lower() == "music_sync":
            rate = 10.0 if target > alpha else 4.5
        else:
            rate = 3.2 if target > alpha else 2.8
        step = dt * rate
        if target > alpha:
            alpha = min(target, alpha + step)
        else:
            alpha = max(target, alpha - step)
        state["fade_alpha"] = alpha

        if target == 0.0 and alpha <= 0.005:
            state["fade_alpha"] = 0.0
            if state.get("pending_strip_shrink_at") is not None:
                state["pending_strip_shrink_at"] = None
                _sync_top_strip_heights(allow_shrink=True)
            for item in strips:
                item["win"].set_visible(False)
            state["timer_id"] = None
            return False

        mode = str(settings.get("edgeGlowMode", "music_sync")).lower()
        gradient_mode = settings.get("edgeGradientMode", "2_colors")
        base_phase_speed = 0.055
        if mode == "idle" or gradient_mode == "1_color":
            phase_speed = 0.0
        elif mode == "default":
            phase_speed = base_phase_speed * 0.85
        else:
            phase_speed = base_phase_speed * (0.75 + beat_env * 1.45)
        state["phase"] = (state["phase"] + dt * phase_speed) % 1.0

        override_colors = bool(settings.get("edgeOverrideColors", False))
        color1 = settings.get("edgeColor1", "#FF5500")
        color2 = settings.get("edgeColor2", "#00F0FF")
        brightness = int(settings.get("edgeBrightness", 100))

        resolved = resolve_edge_colors(
            palette=palette,
            gradient_mode=gradient_mode,
            override_colors=override_colors,
            color1=color1,
            color2=color2,
            brightness=brightness,
        )
        t0 = resolved[0]
        t1 = resolved[1]
        t2 = _lerp_rgb(t0, t1, 0.5)

        targets = [t0, t1, t2]
        lerp_alpha = min(1.0, dt * 2.2)
        max_col_diff = 0.0
        for i in range(3):
            prev = state["cur_cols"][i]
            nxt = _lerp_rgb(prev, targets[i], lerp_alpha)
            state["cur_cols"][i] = nxt
            max_col_diff = max(
                max_col_diff,
                abs(nxt[0] - targets[i][0]),
                abs(nxt[1] - targets[i][1]),
                abs(nxt[2] - targets[i][2]),
            )

        render_key = (
            quantize_edge_alpha(alpha, 0.03),
            0.0 if gradient_mode == "1_color" else round(state["phase"], 2),
            tuple(round(v, 2) for c in state["cur_cols"] for v in c),
            state["thickness"],
            state["blur"],
            gradient_mode,
        )
        if render_key != state.get("last_render_key"):
            state["last_render_key"] = render_key
            for item in strips:
                if item["win"].get_visible() and (item["monitor_name"] in enabled_mons or target == 0.0):
                    item["widget"].queue_draw()

        # In static Idle mode, halt timer automatically once fade, colors & notch transition settle (0% CPU)
        if not params.get("animate") and abs(target - alpha) <= 0.005 and max_col_diff <= 0.005 and notch_settled:
            state["fade_alpha"] = target
            state["timer_id"] = None
            return False

        return True

    def start_timer():
        if state["timer_id"] is None:
            state["last_tick"] = time.monotonic()
            state["timer_id"] = GLib.timeout_add(66, animate_step)

    return LumnEdgeController(
        strips=strips,
        state=state,
        start_timer_fn=start_timer,
        raise_fn=raise_all,
        resize_fn=resize_all,
        sync_notch_fn=_sync_top_strip_heights,
    )
