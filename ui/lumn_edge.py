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


def _edge_rect_for_side(
    side: str,
    mx: int,
    my: int,
    mw: int,
    mh: int,
    top_offset: int,
    thickness: int,
) -> Tuple[int, int, int, int]:
    t = max(8, min(96, int(thickness)))
    if side == "top":
        return (mx, my + top_offset, mw, t)
    if side == "bottom":
        return (mx, my + mh - t, mw, t)
    if side == "left":
        return (mx, my + top_offset, t, max(100, mh - top_offset))
    return (mx + mw - t, my + top_offset, t, max(100, mh - top_offset))


class LumnEdgeController:
    """Lifecycle controller managing per-monitor GPU edge strips with pause-halt."""

    def __init__(
        self,
        strips: List[Dict[str, Any]],
        state: Dict[str, Any],
        start_timer_fn: Callable[[], None],
        raise_fn: Callable[[], None],
        resize_fn: Optional[Callable[[int], None]] = None,
    ) -> None:
        self.strips = strips
        self._state = state
        self._start_timer_fn = start_timer_fn
        self._raise_fn = raise_fn
        self._resize_fn = resize_fn

    def set_beat(self, beat_env: float) -> None:
        self._state["beat_env"] = max(0.0, min(1.0, float(beat_env)))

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
                    if item["win"].get_visible():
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
        "timer_id": None,
        "last_tick": time.monotonic(),
    }

    class _GpuEdgeStrip(Gtk.Widget):
        __gtype_name__ = "AuraStageGpuEdgeStrip"

        def __init__(self, edge_side: str, target_mon: str) -> None:
            super().__init__()
            self._edge_side = edge_side
            self._target_mon = target_mon
            self.set_hexpand(True)
            self.set_vexpand(True)
            self.set_can_target(False)
            self._color_stops = []
            for i in range(7):
                s = Gsk.ColorStop()
                s.offset = i / 6.0
                s.color = Gdk.RGBA()
                self._color_stops.append(s)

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
            win.set_title(f"AuraStage Lumn Edge ({mon_name}:{side})")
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

            strip_widget = _GpuEdgeStrip(side, mon_name)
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
                            x11.XFlush(disp)
                        return False
                    GLib.timeout_add(120, _run)
                return _schedule

            entry["reassert_fn"] = make_reassert()
            strips.append(entry)

    def resize_all(new_thickness: int) -> None:
        t = max(8, min(96, int(new_thickness)))
        if t == state["thickness"]:
            return
        state["thickness"] = t
        for item in strips:
            sx, sy, sw, sh = _edge_rect_for_side(
                item["side"],
                item["mx"],
                item["my"],
                item["mw"],
                item["mh"],
                item["top_offset"],
                t,
            )
            item["sx"], item["sy"], item["sw"], item["sh"] = sx, sy, sw, sh
            item["win"].set_default_size(sw, sh)
            item["win"].set_size_request(sw, sh)
            item["widget"].set_size_request(sw, sh)
            if item["xid"] and disp and x11:
                x11.XMoveResizeWindow(disp, item["xid"], sx, sy, sw, sh)
            apply_empty_gdk_input_region(item["win"], cairo)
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
                x11.XMoveResizeWindow(disp, item["xid"], item["sx"], item["sy"], item["sw"], item["sh"])
                x11.XRaiseWindow(disp, item["xid"])
                moved = True
        if moved:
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
            for item in strips:
                item["win"].set_visible(False)
            state["timer_id"] = None
            return False

        mode = str(settings.get("edgeGlowMode", "music_sync")).lower()
        base_phase_speed = 0.055
        if mode == "idle":
            phase_speed = 0.0
        elif mode == "default":
            phase_speed = base_phase_speed * 0.85
        else:
            phase_speed = base_phase_speed * (0.75 + beat_env * 1.45)
        state["phase"] = (state["phase"] + dt * phase_speed) % 1.0

        gradient_mode = settings.get("edgeGradientMode", "2_colors")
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

        for item in strips:
            if item["monitor_name"] in enabled_mons or (target == 0.0 and item["win"].get_visible()):
                item["widget"].queue_draw()

        # In static Idle mode, halt timer automatically once fade & colors have settled (0% CPU)
        if not params.get("animate") and abs(target - alpha) <= 0.005 and max_col_diff <= 0.005:
            state["fade_alpha"] = target
            state["timer_id"] = None
            return False

        return True

    def start_timer():
        if state["timer_id"] is None:
            state["last_tick"] = time.monotonic()
            state["timer_id"] = GLib.timeout_add(33, animate_step)

    return LumnEdgeController(
        strips=strips,
        state=state,
        start_timer_fn=start_timer,
        raise_fn=raise_all,
        resize_fn=resize_all,
    )
