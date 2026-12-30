"""Compositor, click-through overlay surface, multi-monitor, and screen-awake helpers.

Supports GNOME Wayland / wlr-layer-shell (dynamic Gtk4LayerShell + GDK4 cairo empty input region)
and X11 / XWayland (XFixes empty ShapeInput + override_redirect + EWMH no-focus hints).
"""

from __future__ import annotations

import ctypes
import os
import subprocess
import sys
import threading
import time
from typing import Any, Dict, Iterable, List, Optional, Protocol, Sequence


def detect_session_type(env: Optional[Dict[str, str]] = None) -> str:
    """Return 'windows', 'wayland', 'xwayland', or 'x11' from environment/platform."""
    if env is None and sys.platform == "win32":
        return "windows"
    src = env if env is not None else os.environ
    xdg = (src.get("XDG_SESSION_TYPE") or "").strip().lower()
    wayland_disp = (src.get("WAYLAND_DISPLAY") or "").strip()
    gdk_backend = (src.get("GDK_BACKEND") or "").split(",")[0].strip().lower()

    if gdk_backend == "x11":
        return "xwayland" if wayland_disp else "x11"
    if gdk_backend == "wayland":
        return "wayland"
    if xdg == "wayland":
        return "wayland"
    if xdg == "x11":
        return "xwayland" if wayland_disp else "x11"
    if wayland_disp:
        return "wayland"
    return "x11"


def filter_enabled_monitors(
    monitors: Sequence[Dict[str, Any]],
    monitor_selection: str = "all",
    enabled_monitors: Optional[Iterable[str]] = None,
) -> List[Dict[str, Any]]:
    """Filter active monitor geometries according to 'all', 'primary', or 'custom'."""
    mon_list = list(monitors or [])
    if not mon_list:
        return []

    mode = (monitor_selection or "all").strip().lower()
    if mode == "primary":
        prim = [m for m in mon_list if m.get("primary")]
        return prim if prim else [mon_list[0]]

    if mode == "custom":
        allowed = {str(name) for name in (enabled_monitors or []) if name}
        if not allowed:
            return []
        return [m for m in mon_list if str(m.get("name", "")) in allowed]

    return mon_list


def should_render_overlay(
    layer_enabled: bool,
    is_playing: bool,
    screen_locked: bool,
    edit_mode: bool = False,
) -> bool:
    """Gate overlay animation/rendering to active unlocked playback (or active edit mode)."""
    if not bool(layer_enabled) or bool(screen_locked):
        return False
    return bool(is_playing) or bool(edit_mode)


def configure_no_focus_window(gtk_win: Any) -> None:
    """Prevent an overlay GTK window from ever accepting keyboard or Alt-Tab focus."""
    for method in ("set_decorated", "set_can_focus", "set_focusable"):
        fn = getattr(gtk_win, method, None)
        if callable(fn):
            fn(False)
    for method in ("set_focus_on_click", "set_receives_default"):
        fn = getattr(gtk_win, method, None)
        if callable(fn):
            try:
                fn(False)
            except Exception:
                pass


def try_init_wayland_layer_shell(
    gtk_win: Any,
    layer: str = "overlay",
    monitor: Any = None,
    edge_side: Optional[str] = None,
    top_offset: int = 0,
) -> bool:
    """Dynamically attach gtk4-layer-shell with per-edge anchoring on Wayland."""
    try:
        import gi

        gi.require_version("Gtk4LayerShell", "1.0")
        from gi.repository import Gtk4LayerShell  # type: ignore

        if hasattr(Gtk4LayerShell, "is_supported") and not Gtk4LayerShell.is_supported():
            print("[AuraStage] Gtk4LayerShell unsupported by active Wayland compositor; using XDG fallback.")
            return False

        Gtk4LayerShell.init_for_window(gtk_win)
        layer_enum = (
            Gtk4LayerShell.Layer.BACKGROUND
            if layer == "background"
            else Gtk4LayerShell.Layer.OVERLAY
        )
        Gtk4LayerShell.set_layer(gtk_win, layer_enum)
        Gtk4LayerShell.set_namespace(gtk_win, f"aurastage-{layer}")
        Gtk4LayerShell.set_keyboard_mode(gtk_win, Gtk4LayerShell.KeyboardMode.NONE)
        Gtk4LayerShell.set_exclusive_zone(gtk_win, -1)

        if monitor is not None and hasattr(Gtk4LayerShell, "set_monitor"):
            Gtk4LayerShell.set_monitor(gtk_win, monitor)

        E = Gtk4LayerShell.Edge
        if edge_side == "top":
            anchors = (E.TOP, E.LEFT, E.RIGHT)
        elif edge_side == "bottom":
            anchors = (E.BOTTOM, E.LEFT, E.RIGHT)
        elif edge_side == "left":
            anchors = (E.TOP, E.BOTTOM, E.LEFT)
        elif edge_side == "right":
            anchors = (E.TOP, E.BOTTOM, E.RIGHT)
        else:
            anchors = (E.TOP, E.BOTTOM, E.LEFT, E.RIGHT)

        for edge in anchors:
            Gtk4LayerShell.set_anchor(gtk_win, edge, True)

        if top_offset > 0 and E.TOP in anchors and hasattr(Gtk4LayerShell, "set_margin"):
            Gtk4LayerShell.set_margin(gtk_win, E.TOP, int(top_offset))
        return True
    except Exception:
        return False


def apply_empty_gdk_input_region(gtk_win: Any, cairo_mod: Any) -> None:
    """Set an empty GDK4 Cairo input region so all pointer events fall through."""
    try:
        surf = gtk_win.get_surface()
        if surf and hasattr(surf, "set_input_region"):
            surf.set_input_region(cairo_mod.Region())
    except Exception:
        pass


def apply_full_gdk_input_region(gtk_win: Any, cairo_mod: Any, width: int, height: int) -> None:
    """Restore a GDK4 Cairo input region covering the window so drag/resize events arrive."""
    try:
        surf = gtk_win.get_surface()
        if surf and hasattr(surf, "set_input_region"):
            rect = cairo_mod.RectangleInt(0, 0, max(1, int(width)), max(1, int(height)))
            surf.set_input_region(cairo_mod.Region(rect))
    except Exception:
        pass


def clear_x11_input_shape(x11: Any, xfixes: Any, disp: Any, xid: int) -> None:
    """Reset X11 ShapeInput region to None (0) so the window accepts pointer drag/resize."""
    if not (x11 and xfixes and disp and xid):
        return
    try:
        ShapeInput = 2
        xfixes.XFixesSetWindowShapeRegion(disp, xid, ShapeInput, 0, 0, 0)
        x11.XFlush(disp)
    except Exception:
        pass


def update_wayland_layer_shell_geometry(
    gtk_win: Any,
    x: int,
    y: int,
    w: int,
    h: int,
    fullscreen: bool = False,
    monitor_x: int = 0,
    monitor_y: int = 0,
) -> bool:
    """Position and size a Gtk4LayerShell overlay surface on Wayland."""
    try:
        import gi

        gi.require_version("Gtk4LayerShell", "1.0")
        from gi.repository import Gtk4LayerShell  # type: ignore

        if not Gtk4LayerShell.is_layer_window(gtk_win):
            return False
        E = Gtk4LayerShell.Edge
        rel_x = max(0, int(x) - int(monitor_x))
        rel_y = max(0, int(y) - int(monitor_y))
        tw = max(300, int(w))
        th = max(160, int(h))
        if fullscreen:
            for edge in (E.TOP, E.BOTTOM, E.LEFT, E.RIGHT):
                Gtk4LayerShell.set_anchor(gtk_win, edge, True)
            Gtk4LayerShell.set_margin(gtk_win, E.LEFT, 0)
            Gtk4LayerShell.set_margin(gtk_win, E.TOP, rel_y)
        else:
            Gtk4LayerShell.set_anchor(gtk_win, E.TOP, True)
            Gtk4LayerShell.set_anchor(gtk_win, E.LEFT, True)
            Gtk4LayerShell.set_anchor(gtk_win, E.RIGHT, False)
            Gtk4LayerShell.set_anchor(gtk_win, E.BOTTOM, False)
            Gtk4LayerShell.set_margin(gtk_win, E.LEFT, rel_x)
            Gtk4LayerShell.set_margin(gtk_win, E.TOP, rel_y)
        gtk_win.set_size_request(tw, th)
        gtk_win.set_default_size(tw, th)
        return True
    except Exception:
        return False


class _XWinAttrs(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_int),
        ("y", ctypes.c_int),
        ("width", ctypes.c_int),
        ("height", ctypes.c_int),
        ("border_width", ctypes.c_int),
        ("depth", ctypes.c_int),
        ("visual", ctypes.c_void_p),
        ("root", ctypes.c_ulong),
        ("c_class", ctypes.c_int),
        ("bit_gravity", ctypes.c_int),
        ("win_gravity", ctypes.c_int),
        ("backing_store", ctypes.c_int),
        ("backing_planes", ctypes.c_ulong),
        ("backing_pixel", ctypes.c_ulong),
        ("save_under", ctypes.c_int),
        ("colormap", ctypes.c_ulong),
        ("map_installed", ctypes.c_int),
        ("map_state", ctypes.c_int),
        ("all_event_masks", ctypes.c_long),
        ("your_event_mask", ctypes.c_long),
        ("do_not_propagate_mask", ctypes.c_long),
        ("override_redirect", ctypes.c_int),
        ("screen", ctypes.c_void_p),
    ]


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


class _XWMHints(ctypes.Structure):
    _fields_ = [
        ("flags", ctypes.c_long),
        ("input", ctypes.c_int),
        ("initial_state", ctypes.c_int),
        ("icon_pixmap", ctypes.c_ulong),
        ("icon_window", ctypes.c_ulong),
        ("icon_x", ctypes.c_int),
        ("icon_y", ctypes.c_int),
        ("icon_mask", ctypes.c_ulong),
        ("window_group", ctypes.c_ulong),
    ]


class _XClientMessageEvent(ctypes.Structure):
    class _U(ctypes.Union):
        _fields_ = [
            ("b", ctypes.c_char * 20),
            ("s", ctypes.c_short * 10),
            ("l", ctypes.c_long * 5),
        ]

    _fields_ = [
        ("type", ctypes.c_int),
        ("serial", ctypes.c_ulong),
        ("send_event", ctypes.c_int),
        ("display", ctypes.c_void_p),
        ("window", ctypes.c_ulong),
        ("message_type", ctypes.c_ulong),
        ("format", ctypes.c_int),
        ("data", _U),
    ]


class _XEvent(ctypes.Union):
    _fields_ = [
        ("type", ctypes.c_int),
        ("xclient", _XClientMessageEvent),
        ("pad", ctypes.c_long * 24),
    ]


def ensure_x11_signatures(x11: Any) -> None:
    """Bind explicit 64-bit ctypes argtypes/restypes for X11 FFI safety."""
    if not x11 or getattr(x11, "_aurastage_sig_bound", False):
        return
    x11.XOpenDisplay.restype = ctypes.c_void_p
    x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
    x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
    x11.XDefaultRootWindow.restype = ctypes.c_ulong
    x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    x11.XInternAtom.restype = ctypes.c_ulong
    x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
    x11.XFlush.argtypes = [ctypes.c_void_p]
    if hasattr(x11, "XSync"):
        x11.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
    if hasattr(x11, "XGetWindowAttributes"):
        x11.XGetWindowAttributes.restype = ctypes.c_int
        x11.XGetWindowAttributes.argtypes = [
            ctypes.c_void_p,
            ctypes.c_ulong,
            ctypes.POINTER(_XWinAttrs),
        ]
    x11.XMoveWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int]
    x11.XResizeWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_uint, ctypes.c_uint]
    x11.XMoveResizeWindow.argtypes = [
        ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint
    ]
    x11.XLowerWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
    x11.XRaiseWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
    x11.XSendEvent.restype = ctypes.c_int
    x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
    x11.XChangeWindowAttributes.argtypes = [
        ctypes.c_void_p,
        ctypes.c_ulong,
        ctypes.c_ulong,
        ctypes.POINTER(_XSetWinAttrsOverride),
    ]
    if hasattr(x11, "XSetWMHints"):
        x11.XSetWMHints.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(_XWMHints)]
    if hasattr(x11, "XSetInputFocus"):
        x11.XSetInputFocus.restype = ctypes.c_int
        x11.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
    if hasattr(x11, "XQueryPointer"):
        x11.XQueryPointer.restype = ctypes.c_int
        x11.XQueryPointer.argtypes = [
            ctypes.c_void_p,
            ctypes.c_ulong,
            ctypes.POINTER(ctypes.c_ulong),
            ctypes.POINTER(ctypes.c_ulong),
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_uint),
        ]
    if hasattr(x11, "XTranslateCoordinates"):
        x11.XTranslateCoordinates.restype = ctypes.c_int
        x11.XTranslateCoordinates.argtypes = [
            ctypes.c_void_p,
            ctypes.c_ulong,
            ctypes.c_ulong,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_int),
            ctypes.POINTER(ctypes.c_ulong),
        ]
    x11._aurastage_sig_bound = True


def wait_for_x11_unmapped(x11: Any, disp: Any, xid: int, timeout_s: float = 0.08) -> bool:
    """Wait briefly until X11 reports `map_state == IsUnmapped` (0) before mutating override_redirect."""
    if not (x11 and disp and xid) or not hasattr(x11, "XGetWindowAttributes"):
        return False
    ensure_x11_signatures(x11)
    attrs = _XWinAttrs()
    deadline = time.monotonic() + max(0.0, float(timeout_s))
    while time.monotonic() < deadline:
        if x11.XGetWindowAttributes(disp, ctypes.c_ulong(xid), ctypes.byref(attrs)) and attrs.map_state == 0:
            return True
        time.sleep(0.004)
    return bool(x11.XGetWindowAttributes(disp, ctypes.c_ulong(xid), ctypes.byref(attrs)) and attrs.map_state == 0)


def configure_x11_overlay_window(
    x11: Any,
    xfixes: Any,
    disp: Any,
    xid: int,
    apply_click_through_fn: Any,
    x: int,
    y: int,
    w: int,
    h: int,
    override_redirect: bool = True,
) -> None:
    """Apply no-focus override_redirect + empty input shape on an X11 overlay window."""
    if not xid or not disp or not x11:
        return
    ensure_x11_signatures(x11)

    try:
        if override_redirect:
            CWOverrideRedirect = 1 << 9
            attrs = _XSetWinAttrsOverride()
            attrs.override_redirect = 1
            x11.XChangeWindowAttributes(disp, xid, CWOverrideRedirect, ctypes.byref(attrs))

        if hasattr(x11, "XSetWMHints"):
            hints = _XWMHints()
            hints.flags = 1  # InputHint
            hints.input = 0  # False: never accept focus
            x11.XSetWMHints(disp, xid, ctypes.byref(hints))
    except Exception:
        pass

    apply_click_through_fn(xid)
    x11.XMoveResizeWindow(disp, xid, int(x), int(y), max(1, int(w)), max(1, int(h)))
    x11.XFlush(disp)


def apply_ewmh_skip_taskbar(
    x11: Any,
    disp: Any,
    root: int,
    xid: int,
    client_msg_cls: Any = None,
    below: bool = False,
) -> None:
    """Set _NET_WM_STATE_SKIP_TASKBAR / SKIP_PAGER / STICKY and ABOVE or BELOW via 192-byte XEvent."""
    if not xid or not disp or not x11:
        return
    ensure_x11_signatures(x11)
    try:
        net_wm_state = x11.XInternAtom(disp, b"_NET_WM_STATE", False)
        skip_tb = x11.XInternAtom(disp, b"_NET_WM_STATE_SKIP_TASKBAR", False)
        skip_pg = x11.XInternAtom(disp, b"_NET_WM_STATE_SKIP_PAGER", False)
        sticky = x11.XInternAtom(disp, b"_NET_WM_STATE_STICKY", False)
        layer_atom = x11.XInternAtom(
            disp,
            b"_NET_WM_STATE_BELOW" if below else b"_NET_WM_STATE_ABOVE",
            False,
        )
        for a1, a2 in [(layer_atom, sticky), (skip_tb, skip_pg)]:
            ev = _XEvent()
            ev.type = 33
            ev.xclient.type = 33
            ev.xclient.send_event = 1
            ev.xclient.display = disp
            ev.xclient.window = xid
            ev.xclient.message_type = net_wm_state
            ev.xclient.format = 32
            ev.xclient.data.l[0] = 1  # _NET_WM_STATE_ADD
            ev.xclient.data.l[1] = a1
            ev.xclient.data.l[2] = a2
            ev.xclient.data.l[3] = 1
            ev.xclient.data.l[4] = 0
            x11.XSendEvent(disp, root, False, (1 << 19) | (1 << 20), ctypes.byref(ev))
        x11.XFlush(disp)
    except Exception:
        pass


def is_monitor_fullscreen(monitors: Sequence[Dict[str, Any]], excluded_xids: Optional[Iterable[int]] = None) -> Dict[str, bool]:
    """Detect whether an external window covers each monitor fullscreen (X11 _NET_WM_STATE_FULLSCREEN)."""
    result = {str(m.get("name", "")): False for m in monitors}
    if detect_session_type() == "wayland":
        return result

    excluded = {int(x) for x in (excluded_xids or []) if x}
    try:
        out = subprocess.check_output(["xprop", "-root", "_NET_CLIENT_LIST"], text=True, timeout=0.6)
        parts = out.split("#", 1)
        if len(parts) < 2:
            return result
        for tok in parts[1].replace(",", " ").split():
            if not tok.startswith("0x"):
                continue
            try:
                wid = int(tok, 16)
                if wid in excluded:
                    continue
                st = subprocess.check_output(["xprop", "-id", hex(wid), "_NET_WM_STATE"], text=True, timeout=0.4)
                if "_NET_WM_STATE_FULLSCREEN" not in st:
                    continue
                geom = subprocess.check_output(["xwininfo", "-id", hex(wid)], text=True, timeout=0.4)
                ax = ay = aw = ah = None
                for line in geom.splitlines():
                    line = line.strip()
                    if line.startswith("Absolute upper-left X:"):
                        ax = int(line.split(":", 1)[1].strip())
                    elif line.startswith("Absolute upper-left Y:"):
                        ay = int(line.split(":", 1)[1].strip())
                    elif line.startswith("Width:"):
                        aw = int(line.split(":", 1)[1].strip())
                    elif line.startswith("Height:"):
                        ah = int(line.split(":", 1)[1].strip())
                if None not in (ax, ay, aw, ah):
                    cx = ax + aw // 2
                    cy = ay + ah // 2
                    for m in monitors:
                        mx, my, mw, mh = int(m["x"]), int(m["y"]), int(m["w"]), int(m["h"])
                        if mx <= cx < mx + mw and my <= cy < my + mh:
                            result[str(m.get("name", ""))] = True
            except (subprocess.SubprocessError, ValueError, OSError):
                continue
    except Exception:
        pass
    return result


class ScreenSaverBackend(Protocol):
    def inhibit(self, app_name: str, reason: str) -> int: ...
    def uninhibit(self, cookie: int) -> None: ...


class GioScreenSaverBackend:
    """Session D-Bus client for org.freedesktop.ScreenSaver & org.gnome.ScreenSaver."""

    def __init__(self) -> None:
        from gi.repository import Gio, GLib  # type: ignore

        self._Gio = Gio
        self._GLib = GLib
        self._bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)

    def inhibit(self, app_name: str, reason: str) -> int:
        res = self._bus.call_sync(
            "org.freedesktop.ScreenSaver",
            "/org/freedesktop/ScreenSaver",
            "org.freedesktop.ScreenSaver",
            "Inhibit",
            self._GLib.Variant("(ss)", (app_name, reason)),
            self._GLib.VariantType.new("(u)"),
            self._Gio.DBusCallFlags.NONE,
            1500,
            None,
        )
        return int(res.unpack()[0])

    def uninhibit(self, cookie: int) -> None:
        self._bus.call_sync(
            "org.freedesktop.ScreenSaver",
            "/org/freedesktop/ScreenSaver",
            "org.freedesktop.ScreenSaver",
            "UnInhibit",
            self._GLib.Variant("(u)", (int(cookie),)),
            None,
            self._Gio.DBusCallFlags.NONE,
            1500,
            None,
        )

    def subscribe_lock_changes(self, on_lock_change: Any) -> List[int]:
        """Listen to both org.gnome.ScreenSaver and org.freedesktop.ScreenSaver ActiveChanged."""
        def _on_signal(_conn, _sender, _path, _iface, _signal, params):
            try:
                locked = bool(params.unpack()[0])
                on_lock_change(locked)
            except Exception:
                pass

        sub_ids: List[int] = []
        for iface, path in (
            ("org.gnome.ScreenSaver", "/org/gnome/ScreenSaver"),
            ("org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver"),
        ):
            sid = self._bus.signal_subscribe(
                None,
                iface,
                "ActiveChanged",
                path,
                None,
                self._Gio.DBusSignalFlags.NONE,
                _on_signal,
            )
            if sid:
                sub_ids.append(sid)
        return sub_ids

    def query_locked(self) -> bool:
        for bus_name, path, iface in (
            ("org.gnome.ScreenSaver", "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver"),
            ("org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver", "org.freedesktop.ScreenSaver"),
        ):
            try:
                res = self._bus.call_sync(
                    bus_name,
                    path,
                    iface,
                    "GetActive",
                    None,
                    self._GLib.VariantType.new("(b)"),
                    self._Gio.DBusCallFlags.NONE,
                    800,
                    None,
                )
                return bool(res.unpack()[0])
            except Exception:
                continue
        return False


class ScreenAwakeController:
    """Thread-safe state-machine managing org.freedesktop.ScreenSaver.Inhibit strictly while playing."""

    def __init__(
        self,
        backend: Optional[ScreenSaverBackend] = None,
        app_name: str = "Verse",
        reason: str = "Playing music with synchronized desktop lyrics",
        retry_backoff_sec: float = 15.0,
    ) -> None:
        self._lock = threading.Lock()
        self._backend = backend
        self._app_name = app_name
        self._reason = reason
        self._cookie: Optional[int] = None
        self._retry_backoff_sec = retry_backoff_sec
        self._last_error_ts = 0.0
        self.screen_locked: bool = False

    @property
    def is_inhibited(self) -> bool:
        with self._lock:
            return self._cookie is not None

    def _ensure_backend(self) -> Optional[ScreenSaverBackend]:
        if self._backend is None:
            try:
                self._backend = GioScreenSaverBackend()
            except Exception:
                return None
        return self._backend

    def update(self, keep_screen_awake: bool, is_playing: bool, screen_locked: bool) -> bool:
        with self._lock:
            self.screen_locked = bool(screen_locked)
            want_inhibit = bool(keep_screen_awake) and bool(is_playing) and not self.screen_locked
            backend = self._ensure_backend()
            if backend is None:
                return False

            if want_inhibit and self._cookie is None:
                now = time.monotonic()
                if self._last_error_ts > 0.0 and (now - self._last_error_ts) < self._retry_backoff_sec:
                    return False
                try:
                    self._cookie = int(backend.inhibit(self._app_name, self._reason))
                    self._last_error_ts = 0.0
                except Exception:
                    self._cookie = None
                    self._last_error_ts = now
            elif not want_inhibit and self._cookie is not None:
                cookie = self._cookie
                self._cookie = None
                try:
                    backend.uninhibit(cookie)
                except Exception:
                    pass
            return self._cookie is not None

    def release(self) -> None:
        with self._lock:
            if self._cookie is None:
                return
            cookie = self._cookie
            self._cookie = None
            backend = self._ensure_backend()
            if backend is not None:
                try:
                    backend.uninhibit(cookie)
                except Exception:
                    pass
