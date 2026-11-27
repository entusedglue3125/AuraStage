#!/usr/bin/env python3
"""
AuraStage: Native GPU-Accelerated Desktop Stage.
Runs the 1:1 motion graphics lyrics & turntable engine inside a dual-window
GTK4 + WebKitGTK 6.0 native architecture:
1. Low-level override_redirect background wallpaper window (layer 0, 100% click-through, true ARGB).
2. Floating Dynamic Island window (utility, always-on-top, movable, zero-latency resizing).
"""

import atexit
import ctypes
import os
import signal
import socket
import subprocess
import sys
import time

# Ensure project root is on PYTHONPATH
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ui.bridge_server import (
    PORT,
    get_current_palette,
    get_x11_manager,
    load_island_pos,
    load_motion_settings,
    register_eval_callback,
    register_resize_callback,
    save_island_pos,
    set_island_pos,
    set_island_xid,
    set_primary_display_geometry,
    start_bridge_server,
)
from ui.lumn_edge import create_lumn_edge_overlay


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

    # Wait briefly for loopback port release after terminating old instance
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


class XSetWindowAttributes(ctypes.Structure):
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


def detect_all_monitors(gdk_disp=None):
    """
    Detect all active connected monitors across multi-monitor setups.
    Returns list of dicts:
    [{'name': 'eDP-1', 'x': 0, 'y': 0, 'w': 1920, 'h': 1080, 'primary': False},
     {'name': 'HDMI-1-0', 'x': 1920, 'y': 0, 'w': 1920, 'h': 1080, 'primary': True}]
    """
    import re
    monitors = []

    # 1. Query xrandr for active connected monitors
    try:
        out = subprocess.check_output(["xrandr", "--current"], text=True, timeout=1.5)
        for line in out.splitlines():
            if " connected" in line:
                m = re.search(r"(\d+)x(\d+)\+(\d+)\+(\d+)", line)
                if m:
                    w, h, x, y = map(int, m.groups())
                    if w > 0 and h > 0:
                        name = line.split()[0]
                        is_primary = "primary" in line
                        monitors.append({
                            "name": name,
                            "x": x,
                            "y": y,
                            "w": w,
                            "h": h,
                            "primary": is_primary,
                        })
        if monitors:
            monitors.sort(key=lambda m: (m["x"], m["y"]))
            return monitors
    except Exception:
        pass

    # 2. Fallback: GDK Display monitors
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
                            "primary": (geo.x == 1920),
                        })
            if monitors:
                monitors.sort(key=lambda m: (m["x"], m["y"]))
                return monitors
    except Exception:
        pass

    # 3. Default single root fallback
    return [{"name": "default", "x": 1920, "y": 0, "w": 1920, "h": 1080, "primary": True}]


def get_primary_monitor(monitors):
    for m in monitors:
        if m.get("primary"):
            return m
    for m in monitors:
        if m.get("x") == 1920:
            return m
    return monitors[0] if monitors else {"name": "default", "x": 1920, "y": 0, "w": 1920, "h": 1080, "primary": True}


def run_webkit_gtk_stage():
    x11 = ctypes.CDLL("libX11.so.6")
    x11.XInitThreads()
    x11.XOpenDisplay.restype = ctypes.c_void_p
    x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
    x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
    x11.XFlush.argtypes = [ctypes.c_void_p]
    x11.XMoveWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int]
    x11.XResizeWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_uint, ctypes.c_uint]
    x11.XMoveResizeWindow.argtypes = [
        ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint
    ]
    x11.XLowerWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
    x11.XRaiseWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong]

    # Explicit 64-bit signatures for libXfixes to eliminate truncation/crashes
    xfixes = ctypes.CDLL("libXfixes.so.3")
    xfixes.XFixesCreateRegion.restype = ctypes.c_ulong
    xfixes.XFixesCreateRegion.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int]
    xfixes.XFixesDestroyRegion.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
    xfixes.XFixesSetWindowShapeRegion.argtypes = [
        ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong
    ]

    import gi

    gi.require_version("Gtk", "4.0")
    gi.require_version("Gdk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Gdk, Gio, GLib, Gtk, WebKit

    _ensure_single_instance(PORT)

    GLib.set_application_name("AuraStage")
    GLib.set_prgname("aurastage")

    # Start local REST & static bridge server
    start_bridge_server(PORT)
    launch_tag = int(time.time())
    bg_stage_url = f"http://127.0.0.1:{PORT}/index.html?view=background&v={launch_tag}"
    island_stage_url = f"http://127.0.0.1:{PORT}/index.html?view=island&v={launch_tag}"

    app = Gtk.Application(
        application_id="com.aurastage.desktop",
        flags=Gio.ApplicationFlags.NON_UNIQUE,
    )

    # Global CSS for ARGB transparent window support across GTK4 layers
    css_provider = Gtk.CssProvider()
    css_data = (
        b"window, window.background, .background, .transparent, contents, webview, widget {"
        b"  background-color: transparent;"
        b"  background-image: none;"
        b"  border: none;"
        b"  box-shadow: none;"
        b"}"
    )
    css_provider.load_from_data(css_data)
    Gtk.StyleContext.add_provider_for_display(
        Gdk.Display.get_default(),
        css_provider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
    )

    def on_activate(application):
        disp = x11.XOpenDisplay(None)
        if not disp:
            print("[AuraStage] Failed to open X11 display")
            return
        root = x11.XDefaultRootWindow(disp)

        gdk_disp = Gdk.Display.get_default()
        monitors = detect_all_monitors(gdk_disp)
        primary_mon = get_primary_monitor(monitors)
        gx, gy, gw, gh = primary_mon["x"], primary_mon["y"], primary_mon["w"], primary_mon["h"]

        total_w = max(m["x"] + m["w"] for m in monitors)
        total_h = max(m["y"] + m["h"] for m in monitors)

        mgr = get_x11_manager()
        if mgr:
            mgr.set_desktop_geometry(total_w, total_h)
        set_primary_display_geometry(gx, gy, gw, gh)

        print(f"[AuraStage] Detected {len(monitors)} monitor(s): {monitors}")
        print(f"[AuraStage] Virtual desktop bounds: {total_w}x{total_h}, Primary at x={gx}, y={gy}, w={gw}, h={gh}")

        # Shared transparent RGBA color object
        transparent_rgba = Gdk.RGBA()
        transparent_rgba.parse("rgba(0,0,0,0)")

        # ── 1. BACKGROUND WALLPAPER WINDOWS (One per connected monitor) ───────
        bg_windows = []
        bg_xids = []

        def apply_click_through(w_xid):
            """Apply 100% click-through using empty XFixes input shape region."""
            ShapeInput = 2
            empty_region = xfixes.XFixesCreateRegion(disp, None, 0)
            xfixes.XFixesSetWindowShapeRegion(disp, w_xid, ShapeInput, 0, 0, empty_region)
            xfixes.XFixesDestroyRegion(disp, empty_region)
            x11.XFlush(disp)

        net_wm_state = x11.XInternAtom(disp, b"_NET_WM_STATE", False)
        below_atom = x11.XInternAtom(disp, b"_NET_WM_STATE_BELOW", False)

        gdk_mon_list = gdk_disp.get_monitors()
        n_mons = gdk_mon_list.get_n_items() if gdk_mon_list else len(monitors)

        for idx in range(n_mons):
            m = gdk_mon_list.get_item(idx) if gdk_mon_list else None
            mon_name = m.get_connector() if m and hasattr(m, "get_connector") else f"Display-{idx}"
            geo = m.get_geometry() if m else None
            mw = geo.width if geo else 1920
            mh = geo.height if geo else 1080
            mx = geo.x if geo else (idx * 1920)
            my = geo.y if geo else 0

            bg_win = Gtk.Window(application=application)
            bg_win.set_title(f"AuraStage Desktop Background ({mon_name})")
            bg_win.set_decorated(False)
            bg_win.set_default_size(mw, mh)
            bg_win.set_size_request(mw, mh)
            bg_win.add_css_class("background")
            bg_win.add_css_class("transparent")

            bg_settings = WebKit.Settings()
            bg_settings.set_enable_webgl(True)
            bg_settings.set_enable_developer_extras(False)
            bg_settings.set_enable_smooth_scrolling(True)
            bg_settings.set_hardware_acceleration_policy(
                WebKit.HardwareAccelerationPolicy.ALWAYS
            )

            bg_web_view = WebKit.WebView(settings=bg_settings)
            bg_web_view.set_background_color(transparent_rgba)
            bg_web_view.load_uri(bg_stage_url)

            def make_recovery_handler(name):
                crash_times = []

                def on_bg_webprocess_terminated(view, reason):
                    now = time.time()
                    crash_times[:] = [t for t in crash_times if now - t < 60.0]
                    if len(crash_times) >= 5:
                        print(f"[AuraStage] Background WebProcess on {name} crashed too often ({reason}), pausing reload.")
                        return True
                    crash_times.append(now)
                    print(f"[AuraStage] Background WebProcess on {name} terminated ({reason}), reloading...")
                    GLib.timeout_add_seconds(1, lambda: (view.reload(), False)[-1])
                    return True

                return on_bg_webprocess_terminated

            bg_web_view.connect("web-process-terminated", make_recovery_handler(mon_name))
            bg_win.set_child(bg_web_view)

            bg_win.present()
            bg_surf = bg_win.get_surface()
            cur_xid = bg_surf.get_xid() if bg_surf else 0

            if cur_xid:
                # 1. Apply click-through and position cleanly over target monitor without _NET_WM_STATE_FULLSCREEN
                apply_click_through(cur_xid)
                x11.XMoveResizeWindow(disp, cur_xid, mx, my, mw, mh)
                x11.XFlush(disp)

                skip_tb = x11.XInternAtom(disp, b"_NET_WM_STATE_SKIP_TASKBAR", False)
                skip_pg = x11.XInternAtom(disp, b"_NET_WM_STATE_SKIP_PAGER", False)
                sticky_atom = x11.XInternAtom(disp, b"_NET_WM_STATE_STICKY", False)

                # 2. Add _NET_WM_STATE_BELOW / SKIP_TASKBAR / STICKY and lower window to bottom of desktop stack
                def set_desktop_layer(target_xid=cur_xid, tx=mx, ty=my, tw=mw, th=mh):
                    for a1, a2 in [(below_atom, sticky_atom), (skip_tb, skip_pg)]:
                        ev = XClientMessageEvent()
                        ev.type = 33
                        ev.send_event = 1
                        ev.display = disp
                        ev.window = target_xid
                        ev.message_type = net_wm_state
                        ev.format = 32
                        ev.data.l[0] = 1  # _NET_WM_STATE_ADD
                        ev.data.l[1] = a1
                        ev.data.l[2] = a2
                        ev.data.l[3] = 1
                        ev.data.l[4] = 0
                        x11.XSendEvent(disp, root, False, (1 << 19) | (1 << 20), ctypes.byref(ev))
                    subprocess.run(
                        [
                            "xprop",
                            "-id",
                            hex(target_xid),
                            "-f",
                            "_NET_WM_WINDOW_TYPE",
                            "32a",
                            "-set",
                            "_NET_WM_WINDOW_TYPE",
                            "_NET_WM_WINDOW_TYPE_DESKTOP",
                        ],
                        check=False,
                        timeout=1.0,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    x11.XMoveResizeWindow(disp, target_xid, tx, ty, tw, th)
                    x11.XLowerWindow(disp, target_xid)
                    x11.XFlush(disp)
                    return False

                GLib.timeout_add(150, set_desktop_layer)
                bg_xids.append(cur_xid)
                bg_windows.append(bg_win)
                print(f"[AuraStage] Spawned background wallpaper window {hex(cur_xid)} on {mon_name} ({mw}x{mh}+{mx}+{my})")

        # ── 1b. NATIVE LUMN AMBIENT PERIMETER EDGE GLOW (Click-through, Above) ─
        try:
            import cairo
            create_lumn_edge_overlay(
                application=application,
                Gtk=Gtk,
                GLib=GLib,
                cairo=cairo,
                disp=disp,
                root=root,
                x11=x11,
                XEvent=XEvent,
                _ctypes_mod=ctypes,
                apply_click_through=apply_click_through,
                monitors=monitors,
                get_palette_fn=get_current_palette,
                get_settings_fn=load_motion_settings,
            )
            print(f"[AuraStage] Spawned Lumn perimeter ambient edge glow across {len(monitors)} monitor(s)")
        except Exception as edge_err:
            print(f"[AuraStage] Lumn edge glow skipped: {edge_err}")

        # ── 2. FLOATING DYNAMIC ISLAND WINDOW (Always On Top, Movable, Resizable)
        island_window = Gtk.Window(application=application)
        island_window.set_title("AuraStage Dynamic Island")
        island_window.set_decorated(False)
        island_window.set_default_size(320, 76)
        island_window.set_size_request(320, 76)
        island_window.set_resizable(True)
        island_window.add_css_class("transparent")

        isl_settings = WebKit.Settings()
        isl_settings.set_enable_webgl(True)
        isl_settings.set_enable_developer_extras(False)
        isl_settings.set_enable_smooth_scrolling(True)
        isl_settings.set_hardware_acceleration_policy(
            WebKit.HardwareAccelerationPolicy.ALWAYS
        )

        isl_web_view = WebKit.WebView(settings=isl_settings)
        isl_web_view.set_background_color(transparent_rgba)
        isl_web_view.load_uri(island_stage_url)

        isl_crash_times = []

        def on_isl_webprocess_terminated(view, reason):
            now = time.time()
            isl_crash_times[:] = [t for t in isl_crash_times if now - t < 60.0]
            if len(isl_crash_times) >= 5:
                print(f"[AuraStage] Island WebProcess crashed too often ({reason}), pausing reload.")
                return True
            isl_crash_times.append(now)
            print(f"[AuraStage] Island WebProcess terminated ({reason}), reloading island...")
            GLib.timeout_add_seconds(1, lambda: (view.reload(), False)[-1])
            return True

        isl_web_view.connect("web-process-terminated", on_isl_webprocess_terminated)
        island_window.set_child(isl_web_view)

        island_window.realize()
        isl_surf = island_window.get_surface()
        isl_xid = isl_surf.get_xid() if isl_surf else 0

        # Resolve target coordinates BEFORE presenting so initial WM placement never overwrites saved pos
        saved_pos = load_island_pos()
        raw_x = int(saved_pos.get("x", -1))
        raw_y = int(saved_pos.get("y", -1))
        if 0 <= raw_x <= max(100, total_w - 120) and 0 <= raw_y <= max(100, total_h - 50):
            init_x, init_y = raw_x, raw_y
        else:
            init_x = gx + int((gw - 320) / 2)
            init_y = gy + 14

        island_window.present()

        if isl_xid:
            set_island_xid(isl_xid)

            # Resize exclusively via GTK4 sizing APIs and keep expanded Settings within monitor bounds
            compact_anchor = [None]

            def on_island_resize_gtk(w: int, h: int):
                def _do_resize():
                    island_window.set_size_request(w, h)
                    island_window.set_default_size(w, h)
                    isl_web_view.set_size_request(w, h)

                    mgr = get_x11_manager()
                    live_pos = mgr.get_window_root_pos(isl_xid) if mgr else None
                    if live_pos:
                        cx, cy = live_pos
                        if w > 350 and compact_anchor[0] is None:
                            compact_anchor[0] = (cx, cy)
                        elif w <= 350 and compact_anchor[0] is not None:
                            ax, ay = compact_anchor[0]
                            compact_anchor[0] = None
                            set_island_pos(ax, ay)
                            return False

                        # Find containing monitor and keep window fully onscreen
                        mon = primary_mon
                        for m in monitors:
                            if m["x"] <= cx < m["x"] + m["w"]:
                                mon = m
                                break
                        pad_x = 12
                        pad_top = 34 if mon.get("primary") else 12
                        clamped_x = max(mon["x"] + pad_x, min(mon["x"] + mon["w"] - w - pad_x, cx))
                        clamped_y = max(mon["y"] + pad_top, min(mon["y"] + mon["h"] - h - 12, cy))
                        if clamped_x != cx or clamped_y != cy:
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

            # EWMH ClientMessage to set Always-On-Top, Sticky, Skip Taskbar & Pager
            def get_atom(name):
                return x11.XInternAtom(disp, name.encode(), False)

            net_wm_state = get_atom("_NET_WM_STATE")
            above = get_atom("_NET_WM_STATE_ABOVE")
            sticky = get_atom("_NET_WM_STATE_STICKY")
            skip_tb = get_atom("_NET_WM_STATE_SKIP_TASKBAR")
            skip_pg = get_atom("_NET_WM_STATE_SKIP_PAGER")

            def send_state(atom1, atom2):
                ev = XEvent()
                ev.type = 33
                ev.xclient.type = 33
                ev.xclient.serial = 0
                ev.xclient.send_event = 1
                ev.xclient.display = disp
                ev.xclient.window = isl_xid
                ev.xclient.message_type = net_wm_state
                ev.xclient.format = 32
                ev.xclient.data.l[0] = 1  # _NET_WM_STATE_ADD
                ev.xclient.data.l[1] = atom1
                ev.xclient.data.l[2] = atom2
                ev.xclient.data.l[3] = 1
                ev.xclient.data.l[4] = 0
                x11.XSendEvent(
                    disp,
                    root,
                    False,
                    (1 << 19) | (1 << 20),
                    ctypes.byref(ev),
                )
                x11.XFlush(disp)

            send_state(above, sticky)
            send_state(skip_tb, skip_pg)

            subprocess.run(
                [
                    "xprop",
                    "-id",
                    hex(isl_xid),
                    "-f",
                    "_NET_WM_WINDOW_TYPE",
                    "32a",
                    "-set",
                    "_NET_WM_WINDOW_TYPE",
                    "_NET_WM_WINDOW_TYPE_UTILITY",
                ],
                check=False,
                timeout=1.0,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

            set_island_pos(init_x, init_y)
            x11.XRaiseWindow(disp, isl_xid)
            x11.XFlush(disp)

        startup_settled = [False]
        GLib.timeout_add_seconds(3, lambda: (startup_settled.__setitem__(0, True), False)[-1])

        # Periodic check to ensure all background windows stay lowered and island pos is persisted
        def maintain_layers():
            for xid in bg_xids:
                x11.XLowerWindow(disp, xid)
            if bg_xids:
                x11.XFlush(disp)
            if isl_xid and startup_settled[0]:
                mgr = get_x11_manager()
                if mgr and not getattr(mgr, "_is_dragging", False):
                    live_pos = mgr.get_window_root_pos(isl_xid)
                    if live_pos and live_pos[0] >= 0 and live_pos[1] >= 0:
                        save_island_pos({"x": live_pos[0], "y": live_pos[1]})
            return True

        GLib.timeout_add_seconds(3, maintain_layers)

    app.connect("activate", on_activate)
    # Handle Ctrl+C gracefully
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, lambda: app.quit())
    app.run(sys.argv)


def run_browser_fallback():
    import webbrowser

    start_bridge_server(PORT)
    stage_url = f"http://127.0.0.1:{PORT}/index.html"
    print(f"Launching AuraStage in desktop browser at {stage_url}")
    webbrowser.open(stage_url)


if __name__ == "__main__":
    try:
        run_webkit_gtk_stage()
    except Exception as e:
        print(f"WebKitGTK launch failed ({e}), falling back to desktop browser...")
        run_browser_fallback()
