"""
Native Lumn-style Ambient Screen-Edge Lighting Overlay (GTK4 + Cairo + XFixes).

Creates 4 ultra-lightweight, click-through, override_redirect edge strips around
each active monitor perimeter so a soft two/three-color luminous glow wraps
every screen edge above open applications cleanly — zero Mutter snapping,
zero strobing, and <1% CPU overhead.
"""

import ctypes
import math
import time
from typing import Callable, Dict, List, Tuple


class _XSetWinAttrsOverride(ctypes.Structure):
    _fields_ = [
        ("background_pixmap", ctypes.c_ulong),
        ("background_pixel", ctypes.c_ulong),
        ("border_pixmap", ctypes.c_ulong),
        ("border_pixel", ctypes.c_ulong),
        ("bit_gravity", ctypes.c_int),
        ("win_gravity", ctypes.c_int),
        ("backing_store", ctypes.c_int),
        ("backing_planes", ctypes.c_ulong),
        ("backing_pixel", ctypes.c_ulong),
        ("save_under", ctypes.c_int),
        ("event_mask", ctypes.c_long),
        ("do_not_propagate_mask", ctypes.c_long),
        ("override_redirect", ctypes.c_int),
        ("colormap", ctypes.c_ulong),
        ("cursor", ctypes.c_ulong),
    ]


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


def create_lumn_edge_overlay(
    application,
    Gtk,
    GLib,
    cairo,
    disp,
    root,
    x11,
    XEvent,
    _ctypes_mod,
    apply_click_through: Callable[[int], None],
    monitors: List[Dict[str, int]],
    get_palette_fn: Callable[[], Dict[str, str]],
    get_settings_fn: Callable[[], Dict[str, object]],
):
    """Spawn click-through, override_redirect 4-edge Lumn glow strips on every monitor."""
    # Ensure CWOverrideRedirect X11 call signature
    CWOverrideRedirect = 1 << 9
    x11.XChangeWindowAttributes.argtypes = [
        ctypes.c_void_p,
        ctypes.c_ulong,
        ctypes.c_ulong,
        ctypes.POINTER(_XSetWinAttrsOverride),
    ]

    thickness = 40
    strips = []
    state = {
        "phase": 0.0,
        "cur_cols": [
            (1.0, 0.33, 0.0),
            (0.48, 0.17, 0.75),
            (0.0, 0.85, 1.0),
        ],
        "visible": True,
        "last_tick": time.monotonic(),
    }

    for mon_idx, m in enumerate(monitors):
        mx = int(m.get("x", 0))
        my = int(m.get("y", 0))
        mw = int(m.get("w", 1920))
        mh = int(m.get("h", 1080))
        is_primary = bool(m.get("primary", False))
        # Respect GNOME top panel (28px) on primary monitor cleanly, full edge on secondary
        top_offset = 28 if (is_primary and mh >= 720) else 0

        edge_specs = [
            ("top", mx, my + top_offset, mw, thickness),
            ("bottom", mx, my + mh - thickness, mw, thickness),
            ("left", mx, my + top_offset, thickness, max(100, mh - top_offset)),
            ("right", mx + mw - thickness, my + top_offset, thickness, max(100, mh - top_offset)),
        ]

        for side, sx, sy, sw, sh in edge_specs:
            win = Gtk.Window(application=application)
            win.set_title(f"AuraStage Lumn Edge ({mon_idx}:{side})")
            win.set_decorated(False)
            win.set_default_size(sw, sh)
            win.set_size_request(sw, sh)
            win.set_resizable(False)
            win.set_can_focus(False)
            win.set_focusable(False)
            win.add_css_class("transparent")

            area = Gtk.DrawingArea()
            area.set_content_width(sw)
            area.set_content_height(sh)

            def make_draw(edge_side: str):
                def on_draw(_area, cr, width, height):
                    if not state["visible"]:
                        return

                    cols = state["cur_cols"]
                    phase = state["phase"]

                    cr.set_operator(cairo.OPERATOR_SOURCE)
                    cr.set_source_rgba(0, 0, 0, 0)
                    cr.paint()
                    cr.set_operator(cairo.OPERATOR_OVER)

                    if edge_side in ("top", "bottom"):
                        long_grad = cairo.LinearGradient(0, 0, width, 0)
                        stops = 7
                        for i in range(stops):
                            t = i / (stops - 1)
                            u = (0.0 + t * 0.28) if edge_side == "top" else (0.78 - t * 0.28)
                            r, g, b = _sample_perimeter_color(u, phase, cols)
                            long_grad.add_color_stop_rgba(t, r, g, b, 1.0)

                        fade = cairo.LinearGradient(0, 0, 0, height)
                        if edge_side == "top":
                            fade.add_color_stop_rgba(0.0, 1, 1, 1, 0.78)
                            fade.add_color_stop_rgba(0.24, 1, 1, 1, 0.42)
                            fade.add_color_stop_rgba(0.58, 1, 1, 1, 0.14)
                            fade.add_color_stop_rgba(1.0, 1, 1, 1, 0.0)
                        else:
                            fade.add_color_stop_rgba(0.0, 1, 1, 1, 0.0)
                            fade.add_color_stop_rgba(0.42, 1, 1, 1, 0.14)
                            fade.add_color_stop_rgba(0.76, 1, 1, 1, 0.42)
                            fade.add_color_stop_rgba(1.0, 1, 1, 1, 0.78)

                        cr.set_source(long_grad)
                        cr.mask(fade)
                    else:
                        long_grad = cairo.LinearGradient(0, 0, 0, height)
                        stops = 7
                        for i in range(stops):
                            t = i / (stops - 1)
                            u = (0.28 + t * 0.22) if edge_side == "right" else ((1.0 - t * 0.22) % 1.0)
                            r, g, b = _sample_perimeter_color(u, phase, cols)
                            long_grad.add_color_stop_rgba(t, r, g, b, 1.0)

                        fade = cairo.LinearGradient(0, 0, width, 0)
                        if edge_side == "left":
                            fade.add_color_stop_rgba(0.0, 1, 1, 1, 0.78)
                            fade.add_color_stop_rgba(0.24, 1, 1, 1, 0.42)
                            fade.add_color_stop_rgba(0.58, 1, 1, 1, 0.14)
                            fade.add_color_stop_rgba(1.0, 1, 1, 1, 0.0)
                        else:
                            fade.add_color_stop_rgba(0.0, 1, 1, 1, 0.0)
                            fade.add_color_stop_rgba(0.42, 1, 1, 1, 0.14)
                            fade.add_color_stop_rgba(0.76, 1, 1, 1, 0.42)
                            fade.add_color_stop_rgba(1.0, 1, 1, 1, 0.78)

                        cr.set_source(long_grad)
                        cr.mask(fade)

                return on_draw

            area.set_draw_func(make_draw(side))
            win.set_child(area)
            win.realize()

            surf = win.get_surface()
            xid = surf.get_xid() if surf else 0
            if xid:
                attrs = _XSetWinAttrsOverride()
                attrs.override_redirect = 1
                x11.XChangeWindowAttributes(disp, xid, CWOverrideRedirect, ctypes.byref(attrs))
                apply_click_through(xid)
                x11.XMoveResizeWindow(disp, xid, sx, sy, sw, sh)
                x11.XFlush(disp)

            win.present()

            if xid:
                x11.XMoveResizeWindow(disp, xid, sx, sy, sw, sh)
                x11.XRaiseWindow(disp, xid)
                x11.XFlush(disp)

                def reassert_pos(target_xid=xid, tx=sx, ty=sy, tw=sw, th=sh):
                    apply_click_through(target_xid)
                    x11.XMoveResizeWindow(disp, target_xid, tx, ty, tw, th)
                    x11.XRaiseWindow(disp, target_xid)
                    x11.XFlush(disp)
                    return False

                GLib.timeout_add(200, reassert_pos)

            strips.append((win, area, xid, sx, sy, sw, sh))

    def animate_step():
        now = time.monotonic()
        dt = min(0.25, max(0.01, now - state["last_tick"]))
        state["last_tick"] = now

        settings = get_settings_fn() or {}
        want_visible = bool(settings.get("beatGlowEnabled", True))

        if want_visible != state["visible"]:
            state["visible"] = want_visible
            for win, area, xid, sx, sy, sw, sh in strips:
                win.set_visible(want_visible)
                if want_visible and xid:
                    apply_click_through(xid)
                    x11.XMoveResizeWindow(disp, xid, sx, sy, sw, sh)
                    x11.XRaiseWindow(disp, xid)
                    area.queue_draw()

        if not want_visible:
            return True

        state["phase"] = (state["phase"] + dt * 0.062) % 1.0

        pal = get_palette_fn() or {}
        t0 = _lift_vibrant(_hex_to_rgb_f(pal.get("accent", "#FF5500"), (1.0, 0.33, 0.0)), (1.0, 0.33, 0.0))
        t1 = _lift_vibrant(_hex_to_rgb_f(pal.get("secondary", "#00F0FF"), (0.0, 0.85, 1.0)), (0.0, 0.85, 1.0))
        t2 = _lift_vibrant(_hex_to_rgb_f(pal.get("dominant", "#7B2CBF"), (0.48, 0.17, 0.75)), (0.48, 0.17, 0.75))

        targets = [t0, t1, t2]
        lerp_alpha = min(1.0, dt * 1.6)
        for i in range(3):
            state["cur_cols"][i] = _lerp_rgb(state["cur_cols"][i], targets[i], lerp_alpha)

        for _win, area, _xid, _sx, _sy, _sw, _sh in strips:
            area.queue_draw()
        return True

    GLib.timeout_add(65, animate_step)
    return strips
