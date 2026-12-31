#!/usr/bin/env python3
"""
AuraStage: Native GPU-Accelerated Desktop Overlay Suite.

Decouples rendering into three independent, zero-focus, power-efficient layers:
1. Desktop Lyrics Overlay (?view=lyrics) — transparent click-through overlay above apps.
2. Edge Glow Overlay (Lumn Cairo strips) — click-through ambient perimeter lighting.
3. Optional Stage Mode (?view=stage) — behind-windows ambient Fluid/Album wallpaper.
4. Floating Dynamic Island HUD (?view=island) — interactive compact pill & settings.
"""

from __future__ import annotations

import atexit
import ctypes
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ui.bridge_server import (
    PORT,
    clamp_lyrics_geometry,
    get_bridge_port,
    get_current_palette,
    get_default_widget_pos,
    get_displays,
    get_lyrics_edit_mode,
    get_notch_services,
    get_palette_version,
    get_update_manager,
    get_widget_size,
    get_x11_manager,
    load_island_pos,
    load_lyrics_pos,
    load_motion_settings,
    load_widget_pos,
    refresh_island_backdrop,
    refresh_screen_backdrop,
    register_eval_callback,
    register_island_clip_callback,
    register_island_focus_callback,
    register_island_pos_callback,
    register_lyrics_edit_callback,
    register_lyrics_geometry_callback,
    register_open_preview_callback,
    register_quit_callback,
    register_resize_callback,
    register_settings_change_callback,
    register_update_change_callback,
    save_island_pos,
    save_motion_settings,
    set_backdrop_exclude_xids,
    set_displays,
    set_island_mode_state,
    set_island_override_redirect,
    set_island_pos,
    set_island_xid,
    set_lyrics_edit_mode,
    set_lyrics_overlays,
    set_power_state,
    set_primary_display_geometry,
    snap_lyrics_fullscreen,
    start_bridge_server,
)
from ui.compositor import (
    GioScreenSaverBackend,
    ScreenAwakeController,
    _XSetWinAttrsOverride,
    apply_empty_gdk_input_region,
    apply_ewmh_skip_taskbar,
    apply_full_gdk_input_region,
    clear_x11_input_shape,
    configure_no_focus_window,
    configure_x11_overlay_window,
    detect_session_type,
    ensure_x11_signatures,
    filter_enabled_monitors,
    is_monitor_fullscreen,
    should_render_overlay,
    try_init_wayland_layer_shell,
    update_wayland_layer_shell_geometry,
    wait_for_x11_unmapped,
)
from ui.ipc_client import AuraStageIpcClient
from ui.lumn_edge import create_lumn_edge_overlay
from ui.tray_sni import AuraStageSniTray


def _ensure_single_instance(port: int) -> None:
    """Terminate any stale or frozen previous AuraStage UI instance before binding bridge port."""
    config_dir = os.path.expanduser("~/.config/aurastage")
    os.makedirs(config_dir, exist_ok=True)
    pid_file = os.path.join(config_dir, "stage.pid")
    my_pid = os.getpid()

    candidate_pids = set()
    if os.path.exists(pid_file):
        try:
            old_pid = int(open(pid_file, "r", encoding="utf-8").read().strip())
            if old_pid > 0 and old_pid != my_pid:
                candidate_pids.add(old_pid)
        except Exception:
            pass

    try:
        out = subprocess.check_output(["ps", "-eo", "pid,cmd"], text=True, timeout=1.5)
        for line in out.splitlines():
            parts = line.strip().split(None, 1)
            if len(parts) == 2 and parts[0].isdigit():
                pid = int(parts[0])
                cmd = parts[1]
                if pid != my_pid and "/ui/aurastage.py" in cmd and "timeout" not in cmd:
                    candidate_pids.add(pid)
    except Exception:
        pass

    for pid in candidate_pids:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        except Exception:
            pass

    if candidate_pids:
        deadline = time.time() + 1.5
        while time.time() < deadline:
            alive = False
            for pid in candidate_pids:
                try:
                    os.kill(pid, 0)
                    alive = True
                    break
                except ProcessLookupError:
                    pass
                except Exception:
                    pass
            if not alive:
                break
            time.sleep(0.1)

        for pid in candidate_pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except Exception:
                pass

        for _ in range(15):
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                if s.connect_ex(("127.0.0.1", port)) != 0:
                    break
            time.sleep(0.1)

    try:
        with open(pid_file, "w", encoding="utf-8") as f:
            f.write(str(my_pid))
    except Exception:
        pass

    def _cleanup_pid():
        try:
            if os.path.exists(pid_file) and open(pid_file).read().strip() == str(my_pid):
                os.remove(pid_file)
        except Exception:
            pass

    atexit.register(_cleanup_pid)


class _XRectangle(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_short),
        ("y", ctypes.c_short),
        ("width", ctypes.c_ushort),
        ("height", ctypes.c_ushort),
    ]


class XClientMessageEvent(ctypes.Structure):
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


class XEvent(ctypes.Union):
    _fields_ = [
        ("type", ctypes.c_int),
        ("xclient", XClientMessageEvent),
        ("pad", ctypes.c_long * 24),
    ]


def detect_all_monitors(gdk_disp=None) -> List[Dict[str, Any]]:
    """Detect all connected monitors across Wayland and X11 setups."""
    monitors: List[Dict[str, Any]] = []

    if detect_session_type() != "wayland":
        try:
            out = subprocess.check_output(["xrandr", "--current"], text=True, timeout=1.5)
            for line in out.splitlines():
                if " connected" in line:
                    m = re.search(r"(\d+)x(\d+)\+(\d+)\+(\d+)", line)
                    if m:
                        w, h, x, y = map(int, m.groups())
                        if w > 0 and h > 0:
                            name = line.split()[0]
                            monitors.append({
                                "name": name,
                                "x": x,
                                "y": y,
                                "w": w,
                                "h": h,
                                "primary": ("primary" in line),
                            })
            if monitors:
                monitors.sort(key=lambda mon: (mon["x"], mon["y"]))
                return monitors
        except Exception:
            pass

    try:
        if gdk_disp:
            mon_list = gdk_disp.get_monitors()
            if mon_list:
                for i in range(mon_list.get_n_items()):
                    mon = mon_list.get_item(i)
                    geo = mon.get_geometry()
                    if geo.width > 0 and geo.height > 0:
                        connector = mon.get_connector() if hasattr(mon, "get_connector") else f"MON_{i}"
                        monitors.append({
                            "name": connector or f"MON_{i}",
                            "x": geo.x,
                            "y": geo.y,
                            "w": geo.width,
                            "h": geo.height,
                            "primary": (i == 0),
                        })
            if monitors:
                monitors.sort(key=lambda mon: (mon["x"], mon["y"]))
                return monitors
    except Exception:
        pass

    return [{"name": "default", "x": 0, "y": 0, "w": 1920, "h": 1080, "primary": True}]


def get_primary_monitor(monitors: List[Dict[str, Any]]) -> Dict[str, Any]:
    for m in monitors:
        if m.get("primary"):
            return m
    return monitors[0] if monitors else {"name": "default", "x": 0, "y": 0, "w": 1920, "h": 1080, "primary": True}


def _configure_preferred_gdk_backend() -> None:
    """Select XWayland when Wayland lacks wlr-layer-shell (e.g. GNOME/Zorin/Ubuntu)."""
    if sys.platform == "win32":
        return
    if os.environ.get("GDK_BACKEND"):
        return
    wayland_disp = (os.environ.get("WAYLAND_DISPLAY") or "").strip()
    x11_disp = (os.environ.get("DISPLAY") or "").strip()
    if not (wayland_disp and x11_disp):
        return

    desktop = " ".join(
        (
            os.environ.get("XDG_CURRENT_DESKTOP") or "",
            os.environ.get("XDG_SESSION_DESKTOP") or "",
            os.environ.get("DESKTOP_SESSION") or "",
        )
    ).lower()
    mutter_like = any(
        token in desktop for token in ("gnome", "zorin", "ubuntu", "budgie", "pantheon", "cinnamon")
    )
    has_layer_shell = False
    if not mutter_like:
        try:
            ctypes.CDLL("libgtk4-layer-shell.so.0")
            has_layer_shell = True
        except OSError:
            has_layer_shell = False

    if mutter_like or not has_layer_shell:
        os.environ["GDK_BACKEND"] = "x11"
        print("[AuraStage] Wayland without layer-shell detected; using XWayland (GDK_BACKEND=x11)")


def _configure_webkit_renderer() -> None:
    """Disable WebKitGTK DMABUF renderer on hybrid Intel/NVIDIA X11 sessions to prevent stalls."""
    if sys.platform == "win32":
        return
    if "WEBKIT_DISABLE_DMABUF_RENDERER" in os.environ:
        return
    session_env = (os.environ.get("XDG_SESSION_TYPE") or "").lower()
    is_x11 = (
        os.environ.get("GDK_BACKEND") == "x11"
        or session_env == "x11"
        or (bool(os.environ.get("DISPLAY")) and not os.environ.get("WAYLAND_DISPLAY"))
    )
    if is_x11 and (os.path.exists("/dev/nvidia0") or session_env == "x11"):
        os.environ["WEBKIT_DISABLE_DMABUF_RENDERER"] = "1"
        print("[AuraStage] Hybrid/X11 session detected; set WEBKIT_DISABLE_DMABUF_RENDERER=1")


def run_webkit_gtk_stage() -> None:
    _configure_preferred_gdk_backend()
    _configure_webkit_renderer()
    session_type = detect_session_type()
    x11 = None
    xfixes = None
    if session_type != "wayland":
        try:
            x11 = ctypes.CDLL("libX11.so.6")
            x11.XInitThreads()
            ensure_x11_signatures(x11)

            xfixes = ctypes.CDLL("libXfixes.so.3")
            xfixes.XFixesCreateRegion.restype = ctypes.c_ulong
            xfixes.XFixesCreateRegion.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int]
            xfixes.XFixesDestroyRegion.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            xfixes.XFixesSetWindowShapeRegion.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong
            ]
        except Exception as err:
            print(f"[AuraStage] X11 libraries unavailable ({err}), using Wayland/GDK path")
            x11 = None
            xfixes = None

    import cairo
    import gi

    gi.require_version("Gtk", "4.0")
    gi.require_version("Gdk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Gdk, Gio, GLib, Gtk, WebKit

    _ensure_single_instance(PORT)

    GLib.set_application_name("Verse")
    GLib.set_prgname("verse")
    try:
        gtk_settings = Gtk.Settings.get_default()
        if gtk_settings is not None:
            gtk_settings.set_property("gtk-application-prefer-dark-theme", True)
    except Exception:
        pass
    try:
        Gtk.Window.set_default_icon_name("verse")
    except Exception:
        pass

    srv = start_bridge_server(PORT)
    active_port = int(srv.server_address[1])
    launch_tag = int(time.time())
    lyrics_stage_url = f"http://127.0.0.1:{active_port}/index.html?view=lyrics&v={launch_tag}"
    stage_bg_url = f"http://127.0.0.1:{active_port}/index.html?view=stage&v={launch_tag}"
    standby_stage_url = f"http://127.0.0.1:{active_port}/index.html?view=standby&v={launch_tag}"
    island_stage_url = f"http://127.0.0.1:{active_port}/index.html?view=island&v={launch_tag}"
    preview_stage_url = f"http://127.0.0.1:{active_port}/index.html?view=preview&v={launch_tag}"

    app = Gtk.Application(
        application_id="com.aurastage.desktop",
        flags=Gio.ApplicationFlags.NON_UNIQUE,
    )

    css_provider = Gtk.CssProvider()
    css_data = (
        b"window.transparent, window.transparent.background, .transparent, "
        b".transparent contents, .transparent drawingarea, webview {"
        b"  background-color: transparent;"
        b"  background-image: none;"
        b"  border: none;"
        b"  box-shadow: none;"
        b"}"
        b"tooltip, window.tooltip, tooltip.background {"
        b"  background-color: rgba(16, 16, 24, 0.94);"
        b"  background-image: none;"
        b"  color: #F5F5F7;"
        b"  border: 1px solid rgba(255, 255, 255, 0.18);"
        b"  border-radius: 10px;"
        b"  padding: 5px 10px;"
        b"  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);"
        b"}"
        b"tooltip label, window.tooltip label {"
        b"  color: #F5F5F7;"
        b"  background-color: transparent;"
        b"}"
    )
    css_provider.load_from_data(css_data)
    Gtk.StyleContext.add_provider_for_display(
        Gdk.Display.get_default(),
        css_provider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
    )

    def _create_webview(url: str, label: str, transparent_rgba) -> WebKit.WebView:
        wv_settings = WebKit.Settings()
        wv_settings.set_enable_webgl(True)
        wv_settings.set_enable_developer_extras(False)
        wv_settings.set_enable_smooth_scrolling(True)
        wv_settings.set_hardware_acceleration_policy(WebKit.HardwareAccelerationPolicy.ALWAYS)

        view = WebKit.WebView(settings=wv_settings)
        view.set_background_color(transparent_rgba)
        view.load_uri(url)

        crash_times: List[float] = []

        def on_terminated(v, reason):
            now = time.time()
            crash_times[:] = [t for t in crash_times if now - t < 60.0]
            if len(crash_times) >= 5:
                print(f"[AuraStage] {label} WebProcess crashed repeatedly ({reason}), pausing reload.")
                return True
            crash_times.append(now)
            print(f"[AuraStage] {label} WebProcess terminated ({reason}), reloading...")
            GLib.timeout_add_seconds(1, lambda: (v.reload(), False)[-1])
            return True

        view.connect("web-process-terminated", on_terminated)
        return view

    def on_activate(application):
        disp = x11.XOpenDisplay(None) if (x11 is not None) else None
        root = x11.XDefaultRootWindow(disp) if (disp and x11 is not None) else 0

        gdk_disp = Gdk.Display.get_default()
        monitors = detect_all_monitors(gdk_disp)
        set_displays(monitors)
        primary_mon = get_primary_monitor(monitors)
        gx, gy, gw, gh = primary_mon["x"], primary_mon["y"], primary_mon["w"], primary_mon["h"]

        total_w = max(m["x"] + m["w"] for m in monitors)
        total_h = max(m["y"] + m["h"] for m in monitors)

        mgr = get_x11_manager()
        if mgr:
            mgr.set_desktop_geometry(total_w, total_h)
        set_primary_display_geometry(gx, gy, gw, gh)

        print(f"[AuraStage] Session={session_type} Monitors={monitors}")

        transparent_rgba = Gdk.RGBA()
        transparent_rgba.parse("rgba(0,0,0,0)")

        gdk_mon_list = gdk_disp.get_monitors() if gdk_disp else None
        gdk_mon_map: Dict[str, Any] = {}
        gdk_mon_seq: List[Any] = []
        if gdk_mon_list:
            for i in range(gdk_mon_list.get_n_items()):
                m_obj = gdk_mon_list.get_item(i)
                gdk_mon_seq.append(m_obj)
                cname = m_obj.get_connector() if hasattr(m_obj, "get_connector") else None
                if cname:
                    gdk_mon_map[cname] = m_obj

        def apply_click_through(w_xid: int) -> None:
            if not (x11 and xfixes and disp and w_xid):
                return
            ShapeInput = 2
            empty_region = xfixes.XFixesCreateRegion(disp, None, 0)
            xfixes.XFixesSetWindowShapeRegion(disp, w_xid, ShapeInput, 0, 0, empty_region)
            xfixes.XFixesDestroyRegion(disp, empty_region)
            x11.XFlush(disp)

        def _apply_lyrics_input_mode(entry: Dict[str, Any], edit_mode: bool) -> None:
            win = entry.get("win")
            xid = int(entry.get("xid") or 0)
            w, h = int(entry.get("w", 800)), int(entry.get("h", 400))
            if edit_mode:
                if win:
                    apply_full_gdk_input_region(win, cairo, w, h)
                if xid and disp and x11:
                    clear_x11_input_shape(x11, xfixes, disp, xid)
            else:
                if win:
                    apply_empty_gdk_input_region(win, cairo)
                if xid and disp and x11:
                    apply_click_through(xid)

        # ── 1. DESKTOP LYRICS OVERLAYS (Lazy per enabled monitor; transparent, click-through) ──
        saved_lyrics_map = load_lyrics_pos()
        lyrics_overlays: Dict[str, Dict[str, Any]] = {}
        lyrics_lock = threading.Lock()

        def _build_bridge_overlay_snapshot():
            with lyrics_lock:
                return {
                    name: {
                        "xid": e["xid"],
                        "x": e["x"],
                        "y": e["y"],
                        "w": e["w"],
                        "h": e["h"],
                        "orig_x": e["orig_x"],
                        "orig_y": e["orig_y"],
                        "orig_w": e["orig_w"],
                        "orig_h": e["orig_h"],
                    }
                    for name, e in lyrics_overlays.items()
                }

        def _ensure_lyrics_windows(enabled_names: set) -> None:
            changed = False
            with lyrics_lock:
                for mon_name in list(lyrics_overlays.keys()):
                    if mon_name not in enabled_names:
                        entry = lyrics_overlays.pop(mon_name)
                        changed = True
                        try:
                            entry["win"].destroy()
                        except Exception:
                            pass

            for mon in monitors:
                mon_name = str(mon["name"])
                with lyrics_lock:
                    already_exists = mon_name in lyrics_overlays
                if mon_name not in enabled_names or already_exists:
                    continue
                mx, my, mw, mh = int(mon["x"]), int(mon["y"]), int(mon["w"]), int(mon["h"])
                top_offset = 28 if (mon.get("primary") and mh >= 720) else 0
                oh = max(160, mh - top_offset)
                oy = my + top_offset

                init_x, init_y, init_w, init_h = mx, oy, mw, oh
                if mon_name in saved_lyrics_map:
                    sp = saved_lyrics_map[mon_name]
                    init_x, init_y, init_w, init_h = clamp_lyrics_geometry(
                        sp.get("x", mx),
                        sp.get("y", oy),
                        sp.get("w", mw),
                        sp.get("h", oh),
                        total_w,
                        total_h,
                    )

                win = Gtk.Window(application=application)
                win.set_title(f"Verse Lyrics Overlay ({mon_name})")
                configure_no_focus_window(win)
                win.set_default_size(init_w, init_h)
                win.set_size_request(init_w, init_h)
                win.set_resizable(True)
                win.add_css_class("transparent")

                if session_type == "wayland":
                    is_fs = (init_w >= mw - 4 and init_h >= oh - 4)
                    if try_init_wayland_layer_shell(win, layer="overlay", monitor=gdk_mon_map.get(mon_name)):
                        if not is_fs:
                            update_wayland_layer_shell_geometry(
                                win, init_x, init_y, init_w, init_h,
                                fullscreen=False, monitor_x=mx, monitor_y=my,
                            )

                mon_url = f"{lyrics_stage_url}&mon={urllib.parse.quote(mon_name)}"
                web_view = _create_webview(mon_url, f"Lyrics({mon_name})", transparent_rgba)
                web_view.set_size_request(init_w, init_h)
                win.set_child(web_view)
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
                        x=init_x,
                        y=init_y,
                        w=init_w,
                        h=init_h,
                        override_redirect=True,
                    )

                win.set_visible(False)
                with lyrics_lock:
                    lyrics_overlays[mon_name] = {
                        "win": win,
                        "view": web_view,
                        "xid": xid,
                        "x": init_x,
                        "y": init_y,
                        "w": init_w,
                        "h": init_h,
                        "orig_x": mx,
                        "orig_y": oy,
                        "orig_w": mw,
                        "orig_h": oh,
                        "visible": False,
                        "last_js_state": None,
                    }
                changed = True

            if changed:
                set_lyrics_overlays(_build_bridge_overlay_snapshot())

        init_cfg = load_motion_settings()
        init_enabled_names = {
            str(m["name"])
            for m in filter_enabled_monitors(
                monitors,
                init_cfg.get("monitorSelection", "all"),
                init_cfg.get("enabledMonitors"),
            )
        }
        _ensure_lyrics_windows(init_enabled_names)
        set_lyrics_overlays(_build_bridge_overlay_snapshot())

        def _on_lyrics_geometry(snapshot: Dict[str, Dict[str, Any]], sync_gtk: bool = True):
            """Apply updated (x, y, w, h) to GTK/X11/Wayland lyrics overlay windows."""
            def _do():
                edit_mode = get_lyrics_edit_mode()
                for name, pos in snapshot.items():
                    entry = lyrics_overlays.get(name)
                    if not entry:
                        continue
                    nx = int(pos.get("x", entry["x"]))
                    ny = int(pos.get("y", entry["y"]))
                    nw = max(300, int(pos.get("w", entry["w"])))
                    nh = max(160, int(pos.get("h", entry["h"])))
                    size_changed = (nw != entry["w"] or nh != entry["h"])
                    entry["x"], entry["y"], entry["w"], entry["h"] = nx, ny, nw, nh
                    win = entry.get("win")
                    view = entry.get("view")
                    xid = int(entry.get("xid") or 0)

                    if win and (sync_gtk or size_changed):
                        win.set_size_request(nw, nh)
                        win.set_default_size(nw, nh)
                        if view:
                            view.set_size_request(nw, nh)
                        win.queue_resize()

                    if win and session_type == "wayland":
                        is_fs = (nw >= entry["orig_w"] - 4 and nh >= entry["orig_h"] - 4)
                        update_wayland_layer_shell_geometry(
                            win, nx, ny, nw, nh,
                            fullscreen=is_fs, monitor_x=entry["orig_x"], monitor_y=entry["orig_y"],
                        )

                    m_obj = get_x11_manager()
                    is_dragging_now = bool(m_obj and getattr(m_obj, "_is_dragging", False))
                    if xid and disp and x11 and not is_dragging_now:
                        x11.XMoveResizeWindow(disp, xid, nx, ny, nw, nh)
                        x11.XFlush(disp)

                    _apply_lyrics_input_mode(entry, edit_mode)
                return False

            GLib.idle_add(_do)

        register_lyrics_geometry_callback(_on_lyrics_geometry)

        # ── 2. LUMN EDGE GLOW OVERLAY (4-Edge GPU Perimeter Strips) ──────────────
        island_raise_ref: List[Optional[Any]] = [None]
        edge_controller = create_lumn_edge_overlay(
            application=application,
            Gtk=Gtk,
            GLib=GLib,
            cairo=cairo,
            disp=disp,
            root=root,
            x11=x11,
            xfixes=xfixes,
            _ctypes_mod=ctypes,
            apply_click_through=apply_click_through,
            monitors=monitors,
            get_palette_fn=get_current_palette,
            get_settings_fn=load_motion_settings,
            gdk_monitors_by_name=gdk_mon_map,
            on_after_raise_fn=lambda: island_raise_ref[0]() if island_raise_ref[0] else None,
        )

        # ── 3. OPTIONAL STAGE MODE WALLPAPER LAYER (Lazy spawn / destroy) ──────────
        stage_overlays: Dict[str, Dict[str, Any]] = {}
        stage_lock = threading.Lock()

        def _ensure_stage_windows(enabled_names: set) -> None:
            with stage_lock:
                for mon_name in list(stage_overlays.keys()):
                    if mon_name not in enabled_names:
                        entry = stage_overlays.pop(mon_name)
                        try:
                            entry["win"].destroy()
                        except Exception:
                            pass

            for mon in monitors:
                mon_name = str(mon["name"])
                with stage_lock:
                    already_exists = mon_name in stage_overlays
                if mon_name not in enabled_names or already_exists:
                    continue
                mx, my, mw, mh = int(mon["x"]), int(mon["y"]), int(mon["w"]), int(mon["h"])
                win = Gtk.Window(application=application)
                win.set_title(f"Verse Stage ({mon_name})")
                configure_no_focus_window(win)
                win.set_default_size(mw, mh)
                win.set_size_request(mw, mh)
                win.set_resizable(False)
                win.add_css_class("background")
                win.add_css_class("transparent")

                if session_type == "wayland":
                    try_init_wayland_layer_shell(win, layer="background", monitor=gdk_mon_map.get(mon_name))

                view = _create_webview(stage_bg_url, f"Stage({mon_name})", transparent_rgba)
                win.set_child(view)
                win.realize()
                apply_empty_gdk_input_region(win, cairo)

                surf = win.get_surface()
                xid = surf.get_xid() if (surf and hasattr(surf, "get_xid")) else 0
                if xid and disp and x11:
                    apply_click_through(xid)
                    x11.XMoveResizeWindow(disp, xid, mx, my, mw, mh)
                    x11.XFlush(disp)

                win.present()

                if xid and disp and x11:
                    def _reassert_stage(txid=xid, tx=mx, ty=my, tw=mw, th=mh):
                        apply_click_through(txid)
                        apply_ewmh_skip_taskbar(x11, disp, root, txid, below=True)
                        subprocess.run(
                            [
                                "xprop", "-id", hex(txid), "-f", "_NET_WM_WINDOW_TYPE", "32a",
                                "-set", "_NET_WM_WINDOW_TYPE", "_NET_WM_WINDOW_TYPE_DESKTOP",
                            ],
                            check=False, timeout=1.0, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                        )
                        x11.XMoveResizeWindow(disp, txid, tx, ty, tw, th)
                        x11.XLowerWindow(disp, txid)
                        x11.XFlush(disp)
                        return False

                    _reassert_stage()
                    GLib.timeout_add(150, _reassert_stage)

                with stage_lock:
                    stage_overlays[mon_name] = {
                        "win": win,
                        "view": view,
                        "xid": xid,
                        "x": mx,
                        "y": my,
                        "w": mw,
                        "h": mh,
                    }

        # ── 3b. STANDBY MODE FULLSCREEN LAYER (Album Cover / Turntable / Sleeve / Split)
        standby_overlays: Dict[str, Dict[str, Any]] = {}
        standby_lock = threading.Lock()

        def _ensure_standby_windows(enabled_names: set) -> None:
            with standby_lock:
                for mon_name in list(standby_overlays.keys()):
                    if mon_name not in enabled_names:
                        entry = standby_overlays.pop(mon_name)
                        try:
                            entry["win"].destroy()
                        except Exception:
                            pass

            for mon in monitors:
                mon_name = str(mon["name"])
                with standby_lock:
                    already_exists = mon_name in standby_overlays
                if mon_name not in enabled_names or already_exists:
                    continue
                mx, my, mw, mh = int(mon["x"]), int(mon["y"]), int(mon["w"]), int(mon["h"])
                win = Gtk.Window(application=application)
                win.set_title(f"Verse Standby ({mon_name})")
                win.set_decorated(False)
                win.set_default_size(mw, mh)
                win.set_size_request(mw, mh)
                win.set_resizable(True)

                dark_rgba = Gdk.RGBA()
                dark_rgba.parse("#050508")
                mon_standby_url = f"{standby_stage_url}&mon={urllib.parse.quote(mon_name)}"
                view = _create_webview(mon_standby_url, f"Standby({mon_name})", dark_rgba)
                win.set_child(view)

                def _on_standby_close(_w):
                    save_motion_settings({"standbyModeEnabled": False})
                    return True

                win.connect("close-request", _on_standby_close)
                win.realize()

                surf = win.get_surface()
                xid = surf.get_xid() if (surf and hasattr(surf, "get_xid")) else 0
                if xid and disp and x11:
                    apply_ewmh_skip_taskbar(x11, disp, root, xid, below=False)
                    x11.XMoveResizeWindow(disp, xid, mx, my, mw, mh)
                    x11.XFlush(disp)

                gdk_mon = gdk_mon_map.get(mon_name)
                try:
                    if gdk_mon is not None and hasattr(win, "fullscreen_on_monitor"):
                        win.fullscreen_on_monitor(gdk_mon)
                    else:
                        win.fullscreen()
                except Exception:
                    try:
                        win.fullscreen()
                    except Exception:
                        pass

                win.present()
                if xid and disp and x11:
                    x11.XMoveResizeWindow(disp, xid, mx, my, mw, mh)
                    x11.XRaiseWindow(disp, xid)
                    x11.XFlush(disp)

                with standby_lock:
                    standby_overlays[mon_name] = {
                        "win": win,
                        "view": view,
                        "xid": xid,
                        "x": mx,
                        "y": my,
                        "w": mw,
                        "h": mh,
                    }

        # ── 4. FLOATING NOW PLAYING WIDGET / DYNAMIC ISLAND WINDOW ──────────────────
        init_settings = load_motion_settings()
        init_widget = str(init_settings.get("nowPlayingWidget", "top_island"))
        init_shape = str(init_settings.get("islandShape", "classic"))
        init_w, init_h = (560, 400) if init_widget == "top_island" else get_widget_size(init_widget)

        island_window = Gtk.Window(application=application)
        island_window.set_title("Verse Dynamic Island")
        configure_no_focus_window(island_window)
        island_window.set_default_size(init_w, init_h)
        island_window.set_size_request(init_w, init_h)
        island_window.set_resizable(True)
        island_window.add_css_class("transparent")

        isl_web_view = _create_webview(island_stage_url, "Island", transparent_rgba)
        island_window.set_child(isl_web_view)
        island_window.realize()
        isl_surf = island_window.get_surface()
        isl_xid = isl_surf.get_xid() if (isl_surf and hasattr(isl_surf, "get_xid")) else 0

        island_ui_state: Dict[str, Any] = {
            "mode": "widget",
            "widget_style": init_widget,
            "anchor_pos": None,
            "anchor_widget": None,
            "override_redirect": None,
            "last_clip": None,
            "visual_clip": None,
            "visual_expanded": False,
            "expanded_ts": 0.0,
            "pos": None,
            "native_hover": False,
        }

        def _raise_island_above_edge() -> None:
            if isl_xid and disp and x11 and island_window.get_visible():
                if island_ui_state["mode"] != "settings" or island_ui_state["override_redirect"]:
                    x11.XRaiseWindow(disp, isl_xid)

        island_raise_ref[0] = _raise_island_above_edge

        def _get_cached_island_root_pos() -> Tuple[int, int]:
            pos = island_ui_state.get("pos")
            if pos is not None:
                return (int(pos[0]), int(pos[1]))
            if isl_xid and disp and x11:
                m_obj = get_x11_manager()
                live_pos = m_obj.get_window_root_pos(isl_xid) if m_obj else None
                if live_pos:
                    island_ui_state["pos"] = (int(live_pos[0]), int(live_pos[1]))
                    return island_ui_state["pos"]
            wp = load_widget_pos(island_ui_state["widget_style"])
            return (int(wp.get("x", init_x)), int(wp.get("y", init_y)))

        def _compute_notch_cutout(settings_override: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
            s = settings_override if settings_override is not None else load_motion_settings()
            cur_widget = str(s.get("nowPlayingWidget", "top_island"))
            if (
                cur_widget != "top_island"
                or island_ui_state["mode"] == "settings"
                or bool(s.get("standbyModeEnabled", False))
                or not island_window.get_visible()
            ):
                return None
            is_notch = str(s.get("islandShape", "classic")) != "floating"
            wx, wy = _get_cached_island_root_pos()
            if island_ui_state.get("visual_expanded"):
                if is_notch:
                    nw, nh, nr, sh = 524.0, 386.0, 28.0, 16.0
                    ly = 0.0
                else:
                    nw, nh, nr, sh = 536.0, 380.0, 26.0, 0.0
                    ly = 8.0
                lx = (560.0 - nw) * 0.5
            else:
                vc = island_ui_state.get("visual_clip")
                if vc is not None:
                    lx, ly, nw, nh, nr = (float(vc[0]), float(vc[1]), float(vc[2]), float(vc[3]), float(vc[4]))
                    sh = (16.0 if nh >= 160.0 else 12.0 if nh >= 52.0 else 10.0) if is_notch else 0.0
                else:
                    nw = 312.0
                    nh = 38.0 if is_notch else 42.0
                    nr = 16.0 if is_notch else 21.0
                    lx = (560.0 - nw) * 0.5
                    ly = 0.0 if is_notch else 8.0
                    sh = 10.0 if is_notch else 0.0
            return {
                "x": float(wx) + lx,
                "y": float(wy) + ly,
                "w": nw,
                "h": nh,
                "r": nr,
                "shoulder": sh,
                "is_notch": is_notch,
            }

        def _sync_notch_to_edge(settings_override: Optional[Dict[str, Any]] = None) -> None:
            edge_controller.set_notch_rect(_compute_notch_cutout(settings_override))

        def _set_island_input_rect(rx: int, ry: int, rw: int, rh: int) -> None:
            cw = max(1, int(rw))
            ch = max(1, int(rh))
            if session_type == "wayland":
                try:
                    if isl_surf and hasattr(isl_surf, "set_input_region"):
                        rect = cairo.RectangleInt(int(rx), int(ry), cw, ch)
                        isl_surf.set_input_region(cairo.Region(rect))
                except Exception:
                    pass
                return
            if x11 and xfixes and disp and isl_xid:
                try:
                    xrect = _XRectangle(int(rx), int(ry), cw, ch)
                    reg = xfixes.XFixesCreateRegion(disp, ctypes.byref(xrect), 1)
                    xfixes.XFixesSetWindowShapeRegion(disp, isl_xid, 2, 0, 0, reg)
                    xfixes.XFixesDestroyRegion(disp, reg)
                    x11.XFlush(disp)
                except Exception:
                    pass

        def _clear_island_input_rect() -> None:
            if session_type == "wayland":
                try:
                    w_cur = island_window.get_width() or 540
                    h_cur = island_window.get_height() or 640
                    apply_full_gdk_input_region(island_window, cairo, w_cur, h_cur)
                except Exception:
                    pass
                return
            if x11 and xfixes and disp and isl_xid:
                clear_x11_input_shape(x11, xfixes, disp, isl_xid)

        def _sync_island_override(
            want_override: bool,
            target_w: Optional[int] = None,
            target_h: Optional[int] = None,
        ) -> None:
            if not (x11 and disp and isl_xid):
                return
            if island_ui_state["override_redirect"] == want_override:
                return
            was_visible = island_window.get_visible()
            if was_visible:
                island_window.set_visible(False)
                if gdk_disp:
                    gdk_disp.sync()
                wait_for_x11_unmapped(x11, disp, isl_xid, timeout_s=0.08)
            try:
                CWOverrideRedirect = 1 << 9
                attrs = _XSetWinAttrsOverride()
                attrs.override_redirect = 1 if want_override else 0
                x11.XChangeWindowAttributes(disp, isl_xid, CWOverrideRedirect, ctypes.byref(attrs))
                if hasattr(x11, "XSync"):
                    x11.XSync(disp, False)
                island_ui_state["override_redirect"] = want_override
                set_island_override_redirect(want_override)
            except Exception:
                pass
            if target_w and target_h:
                island_window.set_size_request(int(target_w), int(target_h))
                island_window.set_default_size(int(target_w), int(target_h))
                isl_web_view.set_size_request(int(target_w), int(target_h))
                island_window.queue_resize()
            if was_visible:
                island_window.set_visible(True)
                island_window.present()
                if gdk_disp:
                    gdk_disp.sync()
                apply_ewmh_skip_taskbar(x11, disp, root, isl_xid, below=False)
                if target_w and target_h:
                    x11.XResizeWindow(disp, isl_xid, int(target_w), int(target_h))
                x11.XRaiseWindow(disp, isl_xid)
                x11.XFlush(disp)

        def _clamp_widget_pos(cx: int, cy: int, w: int, h: int, widget_style: Optional[str] = None) -> tuple:
            mon = primary_mon
            for m in monitors:
                if m["x"] <= cx < m["x"] + m["w"]:
                    mon = m
                    break
            style = widget_style or island_ui_state["widget_style"]
            pad_x = 0 if style == "top_island" else 12
            pad_top = 0 if style == "top_island" else (34 if mon.get("primary") else 12)
            clamped_x = max(mon["x"] + pad_x, min(mon["x"] + mon["w"] - w - pad_x, cx))
            clamped_y = max(mon["y"] + pad_top, min(mon["y"] + mon["h"] - h - 12, cy))
            return clamped_x, clamped_y

        def _sanitize_saved_widget_pos(pos: Dict[str, Any], w: int, h: int, widget_style: str) -> tuple:
            rx = int(pos.get("x", -1))
            ry = int(pos.get("y", -1))
            on_monitor = any(
                m["x"] <= rx < m["x"] + m["w"] and m["y"] <= ry < m["y"] + m["h"]
                for m in monitors
            )
            if widget_style == "top_island":
                cur_shape = str(load_motion_settings().get("islandShape", "classic"))
                legacy_def_x = primary_mon["x"] + max(0, (primary_mon["w"] - 360) // 2)
                if rx < 0 or ry < 0 or not on_monitor or abs(rx - legacy_def_x) <= 24:
                    rx = primary_mon["x"] + max(0, (primary_mon["w"] - w) // 2)
                if cur_shape == "classic" and ry <= 34:
                    ry = primary_mon["y"]
                elif ry < 0 or not on_monitor:
                    ry = primary_mon["y"] + (0 if cur_shape == "classic" else 8)
                return _clamp_widget_pos(rx, ry, w, h, widget_style)
            if rx < 0 or ry < 0 or not on_monitor:
                fb = get_default_widget_pos(widget_style)
                rx, ry = int(fb["x"]), int(fb["y"])
            return _clamp_widget_pos(rx, ry, w, h, widget_style)

        saved_pos = load_widget_pos(init_widget)
        init_x, init_y = _sanitize_saved_widget_pos(saved_pos, init_w, init_h, init_widget)
        island_ui_state["pos"] = (int(init_x), int(init_y))

        if init_widget == "top_island":
            _sync_island_override(True)
            _set_island_input_rect(112, 0, 336, 48)

        if init_widget != "none":
            island_window.present()
        else:
            island_window.set_visible(False)

        def on_island_clip_gtk(cx: int, cy: int, cw: int, ch: int, cr: int) -> None:
            def _apply_clip() -> bool:
                if island_ui_state["widget_style"] == "top_island" and island_ui_state["mode"] != "settings":
                    icx, icy, icw, ich, icr = int(cx), int(cy), int(cw), int(ch), int(cr)
                    # Track exact visual notch box (ignore widened 560x400 expanded sentinel and stale pre-expand clips)
                    if island_ui_state.get("mode") == "expanded":
                        if not island_ui_state.get("visual_expanded"):
                            island_ui_state["visual_expanded"] = True
                            island_ui_state["expanded_ts"] = time.monotonic()
                            _sync_notch_to_edge()
                        clip_key = (0, 0, 560, 400)
                        if clip_key != island_ui_state["last_clip"]:
                            island_ui_state["last_clip"] = clip_key
                            _set_island_input_rect(0, 0, 560, 400)
                        return False
                    if icw >= 540 and ich >= 350:
                        if not island_ui_state.get("visual_expanded"):
                            island_ui_state["visual_expanded"] = True
                            island_ui_state["expanded_ts"] = time.monotonic()
                            _sync_notch_to_edge()
                    elif 12 <= icw < 540 and ich >= 6:
                        recently_expanded = (
                            island_ui_state.get("mode") == "expanded"
                            and (time.monotonic() - float(island_ui_state.get("expanded_ts", 0.0))) < 0.16
                            and ich < 120
                        )
                        if not recently_expanded:
                            new_vc = (icx, icy, icw, ich, icr)
                            if island_ui_state.get("visual_expanded") or new_vc != island_ui_state.get("visual_clip"):
                                island_ui_state["visual_expanded"] = False
                                island_ui_state["visual_clip"] = new_vc
                                _sync_notch_to_edge()
                    rx = max(0, icx - 20)
                    ry = max(0, icy)
                    rw = min(560 - rx, icw + 40)
                    rh = min(400 - ry, max(10, ich + 10))
                    clip_key = (rx, ry, rw, rh)
                    if clip_key != island_ui_state["last_clip"]:
                        island_ui_state["last_clip"] = clip_key
                        _set_island_input_rect(rx, ry, rw, rh)
                return False

            GLib.idle_add(_apply_clip)

        register_island_clip_callback(on_island_clip_gtk)

        def on_island_focus_gtk(focused: bool) -> None:
            def _apply_focus() -> bool:
                try:
                    want = bool(focused)
                    island_window.set_can_focus(want)
                    island_window.set_focusable(want)
                    if want:
                        if not island_window.get_visible():
                            island_window.present()
                        if isl_xid and disp and x11 and hasattr(x11, "XSetInputFocus"):
                            # RevertToPointerRoot = 2, CurrentTime = 0
                            x11.XRaiseWindow(disp, isl_xid)
                            x11.XSetInputFocus(disp, isl_xid, 2, 0)
                            x11.XFlush(disp)
                except Exception:
                    pass
                return False

            GLib.idle_add(_apply_focus)

        register_island_focus_callback(on_island_focus_gtk)

        def on_island_resize_gtk(w: int, h: int):
            def _do_resize():
                is_settings = (w == 540 and h == 640)
                is_expanded = (w == 560 and h == 400)
                cur_widget = str(load_motion_settings().get("nowPlayingWidget", "top_island"))
                was_widget = island_ui_state["mode"] == "widget"

                if cur_widget == "top_island" and not is_settings:
                    prev_mode = island_ui_state["mode"]
                    prev_widget = island_ui_state["anchor_widget"] or island_ui_state["widget_style"]
                    island_ui_state["mode"] = "expanded" if is_expanded else "widget"
                    island_ui_state["visual_expanded"] = bool(is_expanded)
                    if is_expanded:
                        island_ui_state["expanded_ts"] = time.monotonic()
                    island_ui_state["widget_style"] = cur_widget
                    set_island_mode_state(island_ui_state["mode"])
                    _sync_island_override(True, 560, 400)
                    if not island_window.get_visible():
                        island_window.set_visible(True)
                        island_window.present()
                    if island_window.get_width() != 560 or island_window.get_height() != 400:
                        island_window.set_size_request(560, 400)
                        island_window.set_default_size(560, 400)
                        isl_web_view.set_size_request(560, 400)
                        island_window.queue_resize()
                        if isl_xid and disp and x11:
                            x11.XResizeWindow(disp, isl_xid, 560, 400)
                            x11.XFlush(disp)
                    anchor_pos = island_ui_state["anchor_pos"]
                    if anchor_pos is not None or prev_mode == "settings" or prev_widget != cur_widget:
                        island_ui_state["anchor_pos"] = None
                        island_ui_state["anchor_widget"] = None
                        if prev_widget != cur_widget or anchor_pos is None:
                            target = load_widget_pos(cur_widget)
                            cx, cy = _sanitize_saved_widget_pos(target, 560, 400, cur_widget)
                        else:
                            cx, cy = _clamp_widget_pos(anchor_pos[0], anchor_pos[1], 560, 400, cur_widget)
                        island_ui_state["pos"] = (int(cx), int(cy))
                        set_island_pos(cx, cy)
                    if is_expanded:
                        island_ui_state["last_clip"] = (0, 0, 560, 400)
                        _set_island_input_rect(0, 0, 560, 400)
                    else:
                        island_ui_state["last_clip"] = (112, 0, 336, 48)
                        _set_island_input_rect(112, 0, 336, 48)
                    _sync_notch_to_edge()
                    if isl_xid and disp and x11:
                        x11.XRaiseWindow(disp, isl_xid)
                        x11.XFlush(disp)
                    return False

                if is_settings or is_expanded:
                    if not island_window.get_visible():
                        island_window.set_visible(True)
                        island_window.present()
                    if island_ui_state["anchor_pos"] is None:
                        m_obj = get_x11_manager()
                        live_pos = m_obj.get_window_root_pos(isl_xid) if (m_obj and isl_xid) else None
                        if live_pos:
                            island_ui_state["anchor_pos"] = live_pos
                        else:
                            wp = load_widget_pos(island_ui_state["widget_style"])
                            island_ui_state["anchor_pos"] = (wp["x"], wp["y"])
                        island_ui_state["anchor_widget"] = island_ui_state["widget_style"]
                    island_ui_state["mode"] = "settings" if is_settings else "expanded"
                    set_island_mode_state(island_ui_state["mode"])
                    if is_settings:
                        island_ui_state["native_hover"] = False
                        island_ui_state["visual_expanded"] = False
                        _sync_notch_to_edge()
                        # Keep override_redirect=True when top_island opens Settings to avoid Mutter
                        # unmap/reparent races that can leave GTK4 surfaces stuck unallocated at 0x0.
                        _sync_island_override(cur_widget == "top_island", w, h)
                        _clear_island_input_rect()
                        if str(load_motion_settings().get("islandLook", "glass")) == "glass":
                            threading.Thread(
                                target=lambda: (refresh_island_backdrop(raw_only=True), refresh_screen_backdrop()),
                                daemon=True,
                                name="AuraStageSettingsBackdropInit",
                            ).start()
                else:
                    was_modal = island_ui_state["mode"] != "widget"
                    prev_widget = island_ui_state["widget_style"]
                    island_ui_state["mode"] = "widget"
                    set_island_mode_state("widget")
                    _sync_island_override(False, w, h)
                    _clear_island_input_rect()

                    if cur_widget == "none":
                        island_ui_state["anchor_pos"] = None
                        island_ui_state["anchor_widget"] = None
                        island_ui_state["widget_style"] = cur_widget
                        island_window.set_visible(False)
                        return False

                    if not island_window.get_visible():
                        island_window.set_visible(True)
                        island_window.present()

                island_window.set_size_request(w, h)
                island_window.set_default_size(w, h)
                isl_web_view.set_size_request(w, h)
                island_window.queue_resize()

                if isl_xid and disp and x11:
                    x11.XResizeWindow(disp, isl_xid, int(w), int(h))
                    x11.XFlush(disp)
                    m_obj = get_x11_manager()
                    live_pos = m_obj.get_window_root_pos(isl_xid) if m_obj else None

                    if not (is_settings or is_expanded):
                        anchor_pos = island_ui_state["anchor_pos"]
                        anchor_widget = island_ui_state["anchor_widget"]
                        island_ui_state["anchor_pos"] = None
                        island_ui_state["anchor_widget"] = None
                        island_ui_state["widget_style"] = cur_widget

                        if cur_widget != (anchor_widget if was_modal else prev_widget):
                            target = load_widget_pos(cur_widget)
                            clamped_x, clamped_y = _sanitize_saved_widget_pos(target, w, h, cur_widget)
                        elif was_modal and anchor_pos is not None:
                            clamped_x, clamped_y = _clamp_widget_pos(anchor_pos[0], anchor_pos[1], w, h, cur_widget)
                        elif live_pos:
                            clamped_x, clamped_y = _clamp_widget_pos(live_pos[0], live_pos[1], w, h, cur_widget)
                        else:
                            target = load_widget_pos(cur_widget)
                            clamped_x, clamped_y = _sanitize_saved_widget_pos(target, w, h, cur_widget)

                        set_island_pos(clamped_x, clamped_y)
                        x11.XRaiseWindow(disp, isl_xid)
                        x11.XFlush(disp)
                    elif is_settings and cur_widget == "top_island" and island_ui_state["anchor_pos"] is not None:
                        ax, ay = island_ui_state["anchor_pos"]
                        centered_x = ax - (w - 560) // 2
                        mon_y = primary_mon["y"]
                        for m in monitors:
                            if m["x"] <= ax < m["x"] + m["w"]:
                                mon_y = m["y"] + (34 if m.get("primary") else 12)
                                break
                        target_y = max(mon_y, ay)
                        clamped_x, clamped_y = _clamp_widget_pos(centered_x, target_y, w, h, cur_widget)
                        set_island_pos(clamped_x, clamped_y)
                        x11.XRaiseWindow(disp, isl_xid)
                        x11.XFlush(disp)
                    elif was_widget and island_ui_state["anchor_pos"] is not None:
                        base_w, _base_h = get_widget_size(cur_widget)
                        ax, ay = island_ui_state["anchor_pos"]
                        centered_x = ax - (w - base_w) // 2
                        clamped_x, clamped_y = _clamp_widget_pos(centered_x, ay, w, h, cur_widget)
                        set_island_pos(clamped_x, clamped_y)
                    elif live_pos:
                        clamped_x, clamped_y = _clamp_widget_pos(live_pos[0], live_pos[1], w, h, cur_widget)
                        if clamped_x != live_pos[0] or clamped_y != live_pos[1]:
                            set_island_pos(clamped_x, clamped_y)
                return False

            GLib.idle_add(_do_resize)

        register_resize_callback(on_island_resize_gtk)

        def on_eval_js_gtk(script: str):
            def _do_eval():
                try:
                    isl_web_view.evaluate_javascript(script, -1, None, None, None, None, None)
                except Exception as err:
                    print(f"[AuraStage] JS eval error: {err}")
                return False

            GLib.idle_add(_do_eval)

        register_eval_callback(on_eval_js_gtk)

        _pos_push_lock = threading.Lock()
        _pos_push_pending = [False]
        _pos_push_latest = [0, 0]

        def on_island_pos_gtk(px: int, py: int):
            with _pos_push_lock:
                _pos_push_latest[0] = int(px)
                _pos_push_latest[1] = int(py)
                if _pos_push_pending[0]:
                    return
                _pos_push_pending[0] = True

            def _do_pos():
                with _pos_push_lock:
                    _pos_push_pending[0] = False
                    tx, ty = _pos_push_latest[0], _pos_push_latest[1]
                island_ui_state["pos"] = (int(tx), int(ty))
                if island_ui_state["widget_style"] == "top_island" and island_ui_state["mode"] != "settings":
                    _sync_notch_to_edge()
                try:
                    isl_web_view.evaluate_javascript(
                        f"window.__verseWindowPos && window.__verseWindowPos({tx}, {ty});",
                        -1, None, None, None, None, None,
                    )
                except Exception:
                    pass
                return False

            GLib.idle_add(_do_pos, priority=GLib.PRIORITY_HIGH_IDLE)

        register_island_pos_callback(on_island_pos_gtk)

        if isl_xid and disp and x11:
            set_island_xid(isl_xid)
            apply_ewmh_skip_taskbar(x11, disp, root, isl_xid, below=False)
            set_island_pos(init_x, init_y)
            x11.XRaiseWindow(disp, isl_xid)
            x11.XFlush(disp)

        # ── 5. POWER-EFFICIENT OVERLAY COORDINATOR & SCREEN AWAKE INHIBITOR ────
        ss_backend = None
        try:
            ss_backend = GioScreenSaverBackend()
        except Exception:
            ss_backend = None

        awake_ctrl = ScreenAwakeController(backend=ss_backend)
        atexit.register(awake_ctrl.release)

        state_lock = threading.Lock()
        runtime_state = {
            "playing": False,
            "screen_locked": ss_backend.query_locked() if ss_backend else False,
        }
        preview_win_ref: List[Any] = [None]

        def sync_overlays() -> bool:
            settings = load_motion_settings()
            with state_lock:
                playing = bool(runtime_state["playing"])
                locked = bool(runtime_state["screen_locked"])

            enabled_mons = filter_enabled_monitors(
                monitors,
                settings.get("monitorSelection", "all"),
                settings.get("enabledMonitors"),
            )
            enabled_names = {str(m["name"]) for m in enabled_mons}

            # Layer 1: Desktop Lyrics Overlay (transparent above windows when playing & unlocked, or edit mode; suppressed during Standby)
            standby_active = bool(settings.get("standbyModeEnabled", False)) and not locked
            edit_mode = get_lyrics_edit_mode()
            want_lyrics = (not standby_active) and should_render_overlay(
                bool(settings.get("lyricsOverlayEnabled", True)),
                playing,
                locked,
                edit_mode=edit_mode,
            )
            power_js = (
                f"window.setPowerState && window.setPowerState("
                f"{{playing: {'true' if playing else 'false'}, screenLocked: {'true' if locked else 'false'}}});"
            )
            edit_js = (
                f"window.setLyricsEditMode && window.setLyricsEditMode("
                f"{'true' if edit_mode else 'false'});"
            )
            _ensure_lyrics_windows(enabled_names)
            for mon_name, entry in list(lyrics_overlays.items()):
                show_this = want_lyrics and (mon_name in enabled_names)
                was_visible = bool(entry["visible"])
                if show_this != was_visible:
                    entry["visible"] = show_this
                    entry["win"].set_visible(show_this)
                if show_this:
                    _apply_lyrics_input_mode(entry, edit_mode)
                    m_obj = get_x11_manager()
                    is_dragging_now = bool(m_obj and getattr(m_obj, "_is_dragging", False))
                    if (not was_visible or edit_mode) and not is_dragging_now and entry["xid"] and disp and x11:
                        x11.XMoveResizeWindow(disp, entry["xid"], entry["x"], entry["y"], entry["w"], entry["h"])
                        x11.XRaiseWindow(disp, entry["xid"])
                eff_playing = playing if show_this else False
                js_state = (eff_playing, locked, edit_mode, show_this)
                if entry.get("last_js_state") != js_state:
                    entry["last_js_state"] = js_state
                    entry_power_js = (
                        f"window.setPowerState && window.setPowerState("
                        f"{{playing: {'true' if eff_playing else 'false'}, screenLocked: {'true' if locked else 'false'}}});"
                    )
                    try:
                        entry["view"].evaluate_javascript(entry_power_js + edit_js, -1, None, None, None, None, None)
                    except Exception:
                        pass
            try:
                isl_web_view.evaluate_javascript(edit_js, -1, None, None, None, None, None)
            except Exception:
                pass
            pwin = preview_win_ref[0]
            if pwin is not None:
                try:
                    pview = pwin.get_child()
                    if pview is not None:
                        pview.evaluate_javascript(edit_js, -1, None, None, None, None, None)
                except Exception:
                    pass

            # Layer 2: Edge Glow Overlay (suppressed during Standby, which renders its own rim)
            edge_settings = {**settings, "edgeGlowEnabled": False} if standby_active else settings
            _sync_notch_to_edge(settings)
            edge_controller.update_state(playing, locked, edge_settings, monitors)

            # Layer 3: Optional Stage Mode Wallpaper (behind windows when enabled)
            want_stage = bool(settings.get("stageModeEnabled", False)) and not locked and not standby_active
            _ensure_stage_windows(enabled_names if want_stage else set())
            for entry in stage_overlays.values():
                if entry.get("last_power_js") != power_js:
                    entry["last_power_js"] = power_js
                    try:
                        entry["view"].evaluate_javascript(power_js, -1, None, None, None, None, None)
                    except Exception:
                        pass

            # Layer 3b: Standby Mode Fullscreen Stage
            _ensure_standby_windows(enabled_names if standby_active else set())
            with standby_lock:
                for entry in standby_overlays.values():
                    if entry.get("last_power_js") != power_js:
                        entry["last_power_js"] = power_js
                        try:
                            entry["view"].evaluate_javascript(power_js, -1, None, None, None, None, None)
                        except Exception:
                            pass

            cur_widget = str(settings.get("nowPlayingWidget", "top_island"))
            if island_ui_state["mode"] == "widget":
                if cur_widget == "none" or standby_active:
                    if cur_widget == "none":
                        island_ui_state["widget_style"] = cur_widget
                    if island_window.get_visible():
                        island_window.set_visible(False)
                else:
                    style_changed = (cur_widget != island_ui_state["widget_style"])
                    if not island_window.get_visible() or style_changed:
                        w, h = (560, 400) if cur_widget == "top_island" else get_widget_size(cur_widget)
                        pos = load_widget_pos(cur_widget)
                        _sync_island_override(cur_widget == "top_island", w, h)
                        if cur_widget == "top_island":
                            _set_island_input_rect(112, 0, 336, 48)
                        else:
                            _clear_island_input_rect()
                        island_window.set_size_request(w, h)
                        island_window.set_default_size(w, h)
                        isl_web_view.set_size_request(w, h)
                        if not island_window.get_visible():
                            island_window.set_visible(True)
                            island_window.present()
                        if isl_xid and disp and x11:
                            x11.XResizeWindow(disp, isl_xid, w, h)
                            cx, cy = _sanitize_saved_widget_pos(pos, w, h, cur_widget)
                            island_ui_state["pos"] = (int(cx), int(cy))
                            set_island_pos(cx, cy)
                        island_ui_state["widget_style"] = cur_widget
                        _sync_notch_to_edge(settings)

            if disp and x11:
                if isl_xid and island_window.get_visible() and island_ui_state["mode"] != "settings":
                    x11.XRaiseWindow(disp, isl_xid)
                x11.XFlush(disp)

            return False

        def _reconcile_power_state(playing_override: Optional[bool] = None, locked_override: Optional[bool] = None):
            settings = load_motion_settings()
            with state_lock:
                if playing_override is not None:
                    runtime_state["playing"] = bool(playing_override)
                if locked_override is not None:
                    runtime_state["screen_locked"] = bool(locked_override)
                playing = bool(runtime_state["playing"])
                locked = bool(runtime_state["screen_locked"])
            inhibited = awake_ctrl.update(
                bool(settings.get("keepScreenAwake", True)),
                playing,
                locked,
            )
            set_power_state(playing, locked, inhibited)
            return playing, locked, settings

        if ss_backend is not None:
            def on_lock_signal(is_locked: bool) -> None:
                _reconcile_power_state(locked_override=is_locked)
                GLib.idle_add(sync_overlays)

            try:
                ss_backend.subscribe_lock_changes(on_lock_signal)
            except Exception:
                pass

        register_settings_change_callback(lambda _s: GLib.idle_add(sync_overlays))
        register_lyrics_edit_callback(lambda _enabled: GLib.idle_add(sync_overlays))

        # ── 6. DEDICATED STUDIO / PREVIEW WINDOW & SYSTEM TRAY QUICK-MENU ──────
        def open_preview_window() -> bool:
            win = preview_win_ref[0]
            if win is None:
                win = Gtk.Window(application=application)
                win.set_title("Verse Studio & Live Preview")
                win.set_default_size(1060, 700)
                win.set_resizable(True)
                dark_rgba = Gdk.RGBA()
                dark_rgba.parse("#0B0B10")
                pview = _create_webview(preview_stage_url, "StudioPreview", dark_rgba)
                win.set_child(pview)
                # Closing Studio hides the window cleanly so tray + overlays remain running
                win.connect("close-request", lambda w: (w.set_visible(False), True)[-1])
                preview_win_ref[0] = win
            win.set_visible(True)
            win.present()
            return False

        register_open_preview_callback(lambda: GLib.idle_add(open_preview_window))
        register_quit_callback(lambda: GLib.idle_add(lambda: (awake_ctrl.release(), application.quit(), False)[-1]))

        def on_tray_action(action: str, payload: Any = None) -> None:
            def _run_action() -> bool:
                s = load_motion_settings()
                if action == "open_preview":
                    open_preview_window()
                elif action == "check_updates":
                    get_update_manager().check_for_updates(background=True)
                    open_preview_window()
                    pwin = preview_win_ref[0]
                    if pwin is not None:
                        try:
                            pview = pwin.get_child()
                            if pview is not None:
                                pview.evaluate_javascript(
                                    "window.openStudioUpdates && window.openStudioUpdates();",
                                    -1, None, None, None, None, None,
                                )
                        except Exception:
                            pass
                elif action == "quit":
                    awake_ctrl.release()
                    application.quit()
                elif action == "set_style" and payload:
                    save_motion_settings({"style": str(payload)})
                elif action == "set_now_playing_widget" and payload:
                    save_motion_settings({"nowPlayingWidget": str(payload)})
                elif action == "toggle_lyrics":
                    save_motion_settings({"lyricsOverlayEnabled": not bool(s.get("lyricsOverlayEnabled", True))})
                elif action == "toggle_lyrics_edit":
                    set_lyrics_edit_mode(not get_lyrics_edit_mode())
                elif action == "reset_lyrics_pos":
                    snap_lyrics_fullscreen()
                elif action == "toggle_edge_glow":
                    cur_on = bool(s.get("edgeGlowEnabled", True)) and str(s.get("edgeGlowMode", "music_sync")) != "off"
                    next_on = not cur_on
                    save_motion_settings({
                        "edgeGlowEnabled": next_on,
                        "beatGlowEnabled": next_on,
                        "edgeGlowMode": "music_sync" if next_on else "off",
                    })
                elif action == "toggle_keep_awake":
                    save_motion_settings({"keepScreenAwake": not bool(s.get("keepScreenAwake", True))})
                elif action == "toggle_notch_focus":
                    save_motion_settings({"notchFocusMode": not bool(s.get("notchFocusMode", False))})
                elif action == "toggle_standby":
                    save_motion_settings({"standbyModeEnabled": not bool(s.get("standbyModeEnabled", False))})
                elif action == "toggle_karaoke":
                    svc = get_notch_services()
                    cur_on = bool(svc.get_karaoke_status().get("enabled", False))
                    next_on = not cur_on
                    if next_on and not bool(s.get("lyricsOverlayEnabled", True)):
                        save_motion_settings({"lyricsOverlayEnabled": True})
                    svc.karaoke.update(
                        enabled=next_on,
                        engine="ai",
                        vocal_level=int(s.get("karaokeVocalLevel", 0)),
                        target_scope=str(s.get("karaokeTargetScope", "active_player")),
                        profile=str(s.get("karaokeProfile", "cpu")),
                    )
                    tray.notify_updated()
                elif action == "set_standby_design" and payload:
                    save_motion_settings({"standbyDesign": str(payload), "standbyModeEnabled": True})
                elif action == "set_text_scale" and payload is not None:
                    save_motion_settings({"textScalePct": int(payload)})
                elif action == "set_monitor_mode" and payload:
                    save_motion_settings({"monitorSelection": str(payload)})
                elif action == "toggle_monitor" and payload:
                    target_mon = str(payload)
                    all_names = [str(m.get("name", "")) for m in get_displays() if m.get("name")]
                    sel = str(s.get("monitorSelection", "all")).lower()
                    cur_list = (
                        list(all_names)
                        if sel == "all"
                        else [str(m.get("name", "")) for m in get_displays() if m.get("primary")]
                        if sel == "primary"
                        else [str(x) for x in (s.get("enabledMonitors") or [])]
                    )
                    if target_mon in cur_list:
                        cur_list = [x for x in cur_list if x != target_mon]
                    else:
                        cur_list.append(target_mon)
                    save_motion_settings({"monitorSelection": "custom", "enabledMonitors": cur_list})
                return False

            GLib.idle_add(_run_action)

        tray = AuraStageSniTray(
            get_settings_fn=load_motion_settings,
            get_displays_fn=get_displays,
            on_action_fn=on_tray_action,
            get_lyrics_edit_fn=get_lyrics_edit_mode,
            get_update_state_fn=lambda: get_update_manager().get_state(),
            get_karaoke_enabled_fn=lambda: bool(get_notch_services().get_karaoke_status().get("enabled", False)),
        )
        tray.start()
        register_settings_change_callback(lambda _s: GLib.idle_add(lambda: (tray.notify_updated(), False)[-1]))
        register_lyrics_edit_callback(lambda _e: GLib.idle_add(lambda: (tray.notify_updated(), False)[-1]))
        register_update_change_callback(lambda _u: GLib.idle_add(lambda: (tray.notify_updated(), False)[-1]))

        def _cleanup_on_shutdown(*_args):
            stop_event.set()
            awake_ctrl.release()
            try:
                get_notch_services().shutdown_karaoke()
            except Exception:
                pass
            tray.stop()
            if disp and x11:
                try:
                    x11.XCloseDisplay(disp)
                except Exception:
                    pass

        application.connect("shutdown", _cleanup_on_shutdown)

        stop_event = threading.Event()
        atexit.register(stop_event.set)

        def _watch_playback_power() -> None:
            ipc = AuraStageIpcClient()
            last_key = None
            last_state_ts = 0.0
            last_fs_ts = 0.0
            last_backdrop_ts = 0.0
            last_screen_ts = 0.0
            cached_playing = False
            cached_fs: Dict[str, bool] = {}
            is_wayland = detect_session_type() == "wayland"

            def _collect_own_xids() -> List[int]:
                xids: List[int] = []
                if isl_xid:
                    xids.append(int(isl_xid))
                with lyrics_lock:
                    for entry in lyrics_overlays.values():
                        if entry.get("xid"):
                            xids.append(int(entry["xid"]))
                with stage_lock:
                    for entry in stage_overlays.values():
                        if entry.get("xid"):
                            xids.append(int(entry["xid"]))
                with standby_lock:
                    for entry in standby_overlays.values():
                        if entry.get("xid"):
                            xids.append(int(entry["xid"]))
                for item in edge_controller.strips:
                    if item.get("xid"):
                        xids.append(int(item["xid"]))
                return xids

            while not stop_event.is_set():
                now = time.monotonic()
                settings = load_motion_settings()

                if now - last_state_ts >= 0.35:
                    last_state_ts = now
                    try:
                        st = ipc.get_state()
                        if st and isinstance(st.get("track"), dict):
                            cached_playing = bool(st["track"].get("playing", False))
                        else:
                            cached_playing = False
                    except Exception:
                        cached_playing = False

                cur_playing, cur_locked, settings = _reconcile_power_state(playing_override=cached_playing)

                edge_mode = str(settings.get("edgeGlowMode", "music_sync")).lower()
                edge_on = bool(settings.get("edgeGlowEnabled", True)) and edge_mode != "off"

                if cur_playing and not cur_locked and edge_on and edge_mode == "music_sync":
                    try:
                        beat = ipc.get_beat()
                        edge_controller.set_beat(float(beat.get("beat_env", 0.0)))
                    except Exception:
                        pass
                else:
                    edge_controller.set_beat(0.0)

                if cur_playing and not cur_locked and edge_on and not is_wayland and not bool(settings.get("edgeShowOverFullscreen", False)):
                    if now - last_fs_ts >= 1.0:
                        last_fs_ts = now
                        try:
                            cached_fs = is_monitor_fullscreen(monitors, _collect_own_xids())
                        except Exception:
                            cached_fs = {}
                elif cached_fs:
                    cached_fs = {}

                cur_key = (
                    cur_playing,
                    cur_locked,
                    get_palette_version(),
                    bool(settings.get("lyricsOverlayEnabled", True)),
                    get_lyrics_edit_mode(),
                    bool(settings.get("edgeGlowEnabled", True)),
                    edge_mode,
                    str(settings.get("edgeGradientMode", "2_colors")),
                    int(settings.get("edgeThickness", 40)),
                    int(settings.get("edgeBlur", 65)),
                    int(settings.get("edgeBrightness", 100)),
                    bool(settings.get("edgeOverrideColors", False)),
                    str(settings.get("edgeColor1", "#FF5500")),
                    str(settings.get("edgeColor2", "#00F0FF")),
                    bool(settings.get("edgeShowOverFullscreen", False)),
                    tuple(sorted(cached_fs.items())),
                    bool(settings.get("stageModeEnabled", False)),
                    bool(settings.get("standbyModeEnabled", False)),
                    str(settings.get("standbyDesign", "cover")),
                    str(settings.get("nowPlayingWidget", "top_island")),
                    settings.get("monitorSelection", "all"),
                    tuple(settings.get("enabledMonitors") or []),
                )
                if cur_key != last_key:
                    last_key = cur_key
                    fs_snapshot = dict(cached_fs)
                    GLib.idle_add(lambda fs=fs_snapshot: (edge_controller.update_fullscreen(fs), sync_overlays(), False)[-1])

                m_obj = get_x11_manager()
                if (
                    now - last_backdrop_ts >= 0.45
                    and not (m_obj and getattr(m_obj, "_is_dragging", False))
                    and str(settings.get("islandLook", "glass")) == "glass"
                    and (str(settings.get("nowPlayingWidget", "top_island")) != "none" or island_ui_state["mode"] == "settings")
                    and island_window.get_visible()
                ):
                    last_backdrop_ts = now
                    try:
                        with lyrics_lock:
                            excl = [int(e["xid"]) for e in lyrics_overlays.values() if e.get("xid")]
                        excl.extend(int(s["xid"]) for s in edge_controller.strips if s.get("xid"))
                        set_backdrop_exclude_xids(excl)
                        refresh_island_backdrop(raw_only=True)
                        if now - last_screen_ts >= 1.2:
                            last_screen_ts = now
                            refresh_screen_backdrop()
                    except Exception:
                        pass

                wait_sec = 0.066 if (cur_playing and not cur_locked and edge_on and edge_mode == "music_sync") else 0.35
                stop_event.wait(wait_sec)

        threading.Thread(target=_watch_playback_power, daemon=True, name="AuraStagePowerWatch").start()
        GLib.idle_add(sync_overlays)

        startup_settled = [False]
        GLib.timeout_add_seconds(3, lambda: (startup_settled.__setitem__(0, True), False)[-1])

        def maintain_layers():
            if disp and x11:
                for entry in stage_overlays.values():
                    if entry.get("xid"):
                        apply_click_through(entry["xid"])
                        x11.XLowerWindow(disp, entry["xid"])
                edit_mode = get_lyrics_edit_mode()
                for entry in lyrics_overlays.values():
                    if entry["visible"] and entry.get("xid"):
                        _apply_lyrics_input_mode(entry, edit_mode)
                        x11.XRaiseWindow(disp, entry["xid"])
                with standby_lock:
                    for entry in standby_overlays.values():
                        if entry.get("xid"):
                            x11.XRaiseWindow(disp, entry["xid"])
                edge_controller.raise_strips()
                if isl_xid and island_window.get_visible() and island_ui_state["mode"] != "settings":
                    x11.XRaiseWindow(disp, isl_xid)
                x11.XFlush(disp)
            if isl_xid and startup_settled[0] and island_ui_state["mode"] == "widget" and island_window.get_visible():
                m_obj = get_x11_manager()
                if m_obj and not getattr(m_obj, "_is_dragging", False):
                    live_pos = m_obj.get_window_root_pos(isl_xid)
                    if live_pos and live_pos[0] >= 0 and live_pos[1] >= 0:
                        save_island_pos(
                            {"x": live_pos[0], "y": live_pos[1]},
                            widget_style=island_ui_state["widget_style"],
                        )
            return True

        GLib.timeout_add_seconds(3, maintain_layers)

        if x11 and disp and isl_xid:
            _hover_root_ret = ctypes.c_ulong()
            _hover_child_ret = ctypes.c_ulong()
            _hover_px = ctypes.c_int()
            _hover_py = ctypes.c_int()
            _hover_wx = ctypes.c_int()
            _hover_wy = ctypes.c_int()
            _hover_mask = ctypes.c_uint()
            _hover_tx = ctypes.c_int()
            _hover_ty = ctypes.c_int()
            _hover_tchild = ctypes.c_ulong()

            def _set_native_hover(inside: bool) -> None:
                if island_ui_state["native_hover"] == inside:
                    return
                island_ui_state["native_hover"] = inside
                js = f"window.__verseNativeHover && window.__verseNativeHover({'true' if inside else 'false'})"
                try:
                    isl_web_view.evaluate_javascript(js, -1, None, None, None, None, None)
                except Exception:
                    pass

            def _schedule_next_hover() -> bool:
                if stop_event.is_set():
                    return False
                with state_lock:
                    is_playing_now = bool(runtime_state["playing"])
                active_hover = (
                    island_ui_state["native_hover"]
                    or island_ui_state["mode"] == "expanded"
                    or bool(island_ui_state.get("visual_expanded"))
                    or (is_playing_now and island_window.get_visible())
                )
                interval_ms = 45 if active_hover else 150
                GLib.timeout_add(interval_ms, _poll_island_hover)
                return False

            def _poll_island_hover() -> bool:
                if (
                    not island_window.get_visible()
                    or island_ui_state["widget_style"] != "top_island"
                    or island_ui_state["mode"] == "settings"
                ):
                    _set_native_hover(False)
                    return _schedule_next_hover()
                try:
                    # Query hardware root pointer so GNOME Shell's y=0..31 top panel composite
                    # overlay window never blocks or steals hover enter/leave from the notch.
                    ok_ptr = x11.XQueryPointer(
                        disp,
                        root,
                        ctypes.byref(_hover_root_ret),
                        ctypes.byref(_hover_child_ret),
                        ctypes.byref(_hover_px),
                        ctypes.byref(_hover_py),
                        ctypes.byref(_hover_wx),
                        ctypes.byref(_hover_wy),
                        ctypes.byref(_hover_mask),
                    )
                    ok_win = x11.XTranslateCoordinates(
                        disp,
                        ctypes.c_ulong(isl_xid),
                        root,
                        0,
                        0,
                        ctypes.byref(_hover_tx),
                        ctypes.byref(_hover_ty),
                        ctypes.byref(_hover_tchild),
                    )
                    if not ok_ptr or not ok_win:
                        return _schedule_next_hover()
                    px = _hover_px.value
                    py = _hover_py.value
                    wx = _hover_tx.value
                    wy = _hover_ty.value
                    if island_ui_state["native_hover"] and (_hover_mask.value & 0x100):
                        return _schedule_next_hover()
                    if island_ui_state["mode"] == "expanded" or island_ui_state.get("visual_expanded"):
                        # Full 560x400 canvas plus a small grace halo so bottom dock & right icons never snap shut.
                        inside = (wx - 6 <= px < wx + 566) and (wy <= py < wy + 408)
                    else:
                        rx, ry, rw, rh = island_ui_state["last_clip"] or (104, 0, 352, 48)
                        inside = (wx + rx <= px < wx + rx + rw) and (wy + ry <= py < wy + ry + rh)
                    _set_native_hover(inside)
                except Exception:
                    pass
                return _schedule_next_hover()

            GLib.timeout_add(150, _poll_island_hover)

    app.connect("activate", on_activate)
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, lambda: (app.quit(), False)[-1])
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, lambda: (app.quit(), False)[-1])
    app.run(sys.argv)


def run_browser_fallback() -> None:
    import webbrowser

    srv = start_bridge_server(PORT)
    active_port = int(srv.server_address[1])
    stage_url = f"http://127.0.0.1:{active_port}/index.html"
    print(f"Launching AuraStage in desktop browser at {stage_url}")
    webbrowser.open(stage_url)


if __name__ == "__main__":
    if sys.platform == "win32":
        try:
            from ui.win_aurastage import run_windows_stage

            run_windows_stage()
        except Exception as e:
            print(f"Windows WebView2 launch failed ({e})")
            try:
                with socket.create_connection(("127.0.0.1", get_bridge_port()), timeout=0.25):
                    bridge_busy = True
            except OSError:
                bridge_busy = False
            if not bridge_busy:
                run_browser_fallback()
    else:
        try:
            run_webkit_gtk_stage()
        except Exception as e:
            print(f"WebKitGTK launch failed ({e}), falling back to desktop browser...")
            run_browser_fallback()
