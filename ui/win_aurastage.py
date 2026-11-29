"""Windows Edge WebView2 + Win32 overlay host for AuraStage.

Mirrors the decoupled Linux multi-overlay architecture (`lyrics`, `edge`,
`stage`, `island`, and lazy `preview`) on Windows 10/11 using `pywebview`
(Edge WebView2), `pystray` system tray menus built from `tray_sni`, and
Win32 `ctypes` click-through / z-order / drag-resize / power management.
"""

from __future__ import annotations

import atexit
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from ui.bridge_server import (
    PORT,
    clamp_lyrics_geometry,
    get_displays,
    get_lyrics_edit_mode,
    get_widget_size,
    load_lyrics_pos,
    load_motion_settings,
    load_widget_pos,
    register_eval_callback,
    register_island_drag_callback,
    register_island_move_callback,
    register_lyrics_drag_callback,
    register_lyrics_edit_callback,
    register_lyrics_geometry_callback,
    register_lyrics_resize_drag_callback,
    register_open_preview_callback,
    register_quit_callback,
    register_resize_callback,
    register_settings_change_callback,
    save_island_pos,
    save_motion_settings,
    set_displays,
    set_lyrics_edit_mode,
    set_lyrics_overlays,
    set_power_state,
    set_primary_display_geometry,
    snap_lyrics_fullscreen,
    start_bridge_server,
)
from ui.compositor import ScreenAwakeController, filter_enabled_monitors, should_render_overlay
from ui.ipc_client import AuraStageIpcClient
from ui.tray_sni import build_sni_menu_tree
from ui.win32_compositor import (
    Win32DragController,
    Win32ScreenAwakeBackend,
    apply_click_through_win32,
    enable_dpi_awareness_win32,
    enum_monitors_win32,
    get_hwnd_rect_win32,
    is_monitor_fullscreen_win32,
    is_windows_screen_locked,
    move_resize_hwnd_win32,
    set_window_zorder_win32,
    show_window_win32,
)


def build_view_url(port: int, view: str, monitor_name: Optional[str] = None) -> str:
    """Construct the local bridge URL for a decoupled overlay or Studio view."""
    base = f"http://127.0.0.1:{port}/index.html?view={view}"
    if monitor_name:
        return f"{base}&monitor={monitor_name}"
    return base


def _is_ipc_port_open(host: str = "127.0.0.1", port: int = 8766, timeout: float = 0.25) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _find_daemon_executable() -> Optional[Path]:
    candidates: List[Path] = []
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir / "aurastaged.exe")
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            candidates.append(Path(meipass) / "aurastaged.exe")

    repo_root = Path(__file__).resolve().parent.parent
    candidates.extend(
        [
            repo_root / "target" / "release" / "aurastaged.exe",
            repo_root / "target" / "debug" / "aurastaged.exe",
            repo_root / "windows" / "dist" / "aurastaged.exe",
        ]
    )

    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        candidates.append(Path(local_app_data) / "aurastage" / "aurastaged.exe")

    for path in candidates:
        if path.is_file():
            return path

    found = shutil.which("aurastaged.exe") or shutil.which("aurastaged")
    return Path(found) if found else None


def _ensure_daemon_running() -> Optional[subprocess.Popen[Any]]:
    ipc_host = os.environ.get("AURASTAGE_IPC_HOST", "127.0.0.1")
    try:
        ipc_port = int(os.environ.get("AURASTAGE_IPC_PORT", "8766"))
    except ValueError:
        ipc_port = 8766

    if _is_ipc_port_open(ipc_host, ipc_port):
        return None

    exe = _find_daemon_executable()
    if exe is None:
        return None

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
    try:
        proc = subprocess.Popen(
            [str(exe)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
        for _ in range(15):
            if _is_ipc_port_open(ipc_host, ipc_port, timeout=0.15):
                break
            time.sleep(0.1)
        return proc
    except Exception:
        return None


def _extract_hwnd(win: Any) -> Optional[int]:
    """Extract a Win32 HWND integer from a pywebview Window safely."""
    native = getattr(win, "native", None)
    if native is None:
        return None
    handle = getattr(native, "Handle", None)
    if handle is None:
        return None
    try:
        if hasattr(handle, "ToInt64"):
            val = int(handle.ToInt64())
        else:
            val = int(handle)
        return val if val != 0 else None
    except Exception:
        return None


def _create_tray_icon_image() -> Any:
    """Render a crisp 64x64 RGBA icon for the Windows notification area."""
    from PIL import Image, ImageDraw

    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((4, 4, 60, 60), radius=16, fill=(14, 17, 26, 255), outline=(66, 211, 255, 220), width=3)
    draw.ellipse((15, 15, 49, 49), outline=(180, 110, 255, 220), width=4)
    draw.ellipse((25, 25, 39, 39), fill=(72, 232, 255, 255))
    return img


def _build_pystray_menu(
    pystray_mod: Any,
    settings: Dict[str, Any],
    displays: List[Dict[str, Any]],
    lyrics_edit: bool,
    on_action: Callable[[str, Any], None],
) -> Any:
    tree = build_sni_menu_tree(settings, displays, lyrics_edit=lyrics_edit)

    def _to_item(node: Dict[str, Any]) -> Any:
        item_type = node.get("type", "standard")
        if item_type == "separator":
            return pystray_mod.Menu.SEPARATOR
        label = str(node.get("label", ""))
        children = node.get("children")
        if children:
            sub = pystray_mod.Menu(*[_to_item(ch) for ch in children])
            return pystray_mod.MenuItem(label, sub)
        action = node.get("action")
        payload = node.get("payload")
        toggle_type = node.get("toggle_type")
        is_checked = bool(node.get("toggle_state", 0))
        handler = (lambda _icon, _item, a=action, p=payload: on_action(str(a), p)) if action else None
        if toggle_type in ("checkmark", "radio"):
            return pystray_mod.MenuItem(
                label,
                handler,
                checked=(lambda _item, val=is_checked: val),
                radio=(toggle_type == "radio"),
            )
        return pystray_mod.MenuItem(label, handler)

    return pystray_mod.Menu(*[_to_item(node) for node in tree])


def run_windows_stage() -> None:
    """Launch AuraStage overlay windows + system tray on Windows."""
    import webview  # type: ignore

    enable_dpi_awareness_win32()
    daemon_proc = _ensure_daemon_running()

    start_bridge_server(PORT)

    monitors = enum_monitors_win32()
    if not monitors:
        monitors = [{"name": "DISPLAY1", "x": 0, "y": 0, "width": 1920, "height": 1080, "primary": True, "scale_factor": 1.0}]

    primary_mon = next((m for m in monitors if m.get("primary")), monitors[0])
    set_displays(monitors)
    set_primary_display_geometry(primary_mon["x"], primary_mon["y"], primary_mon["width"], primary_mon["height"])

    init_settings = load_motion_settings()
    saved_lyrics = load_lyrics_pos()
    init_widget_style = str(init_settings.get("nowPlayingWidget", "minimal_pill"))
    w_w, w_h = get_widget_size(init_widget_style)
    saved_isl = load_widget_pos(init_widget_style)
    isl_x = max(primary_mon["x"], min(primary_mon["x"] + primary_mon["width"] - w_w, int(saved_isl["x"])))
    isl_y = max(primary_mon["y"], min(primary_mon["y"] + primary_mon["height"] - w_h, int(saved_isl["y"])))

    state: Dict[str, Any] = {
        "quitting": False,
        "playing": False,
        "locked": False,
        "fullscreen": {m["name"]: False for m in monitors},
        "widget_style": init_widget_style,
    }
    sync_lock = threading.Lock()
    stop_event = threading.Event()
    drag_ctrl = Win32DragController()
    awake_ctrl = ScreenAwakeController(backend=Win32ScreenAwakeBackend())

    lyrics_windows: Dict[str, Dict[str, Any]] = {}
    edge_windows: Dict[str, Dict[str, Any]] = {}
    stage_windows: Dict[str, Dict[str, Any]] = {}
    init_lyrics_meta: Dict[str, Dict[str, Any]] = {}

    for m in monitors:
        mname = str(m["name"])
        mx, my, mw, mh = int(m["x"]), int(m["y"]), int(m["width"]), int(m["height"])
        pos = saved_lyrics.get(mname)
        if pos:
            lx, ly, lw, lh = clamp_lyrics_geometry(
                int(pos["x"]),
                int(pos["y"]),
                int(pos.get("w", mw)),
                int(pos.get("h", mh)),
                mw,
                mh,
            )
            lx += mx
            ly += my
        else:
            lx, ly, lw, lh = mx, my, mw, mh

        init_lyrics_meta[mname] = {"x": lx - mx, "y": ly - my, "w": lw, "h": lh}

        lyr_win = webview.create_window(
            f"AuraStage Lyrics ({mname})",
            build_view_url(PORT, "lyrics", mname),
            x=lx,
            y=ly,
            width=lw,
            height=lh,
            frameless=True,
            easy_drag=False,
            transparent=True,
            on_top=True,
            hidden=True,
        )
        lyrics_windows[mname] = {"win": lyr_win, "mon": m, "hwnd": None, "visible": False}

        edg_win = webview.create_window(
            f"AuraStage Edge Glow ({mname})",
            build_view_url(PORT, "edge", mname),
            x=mx,
            y=my,
            width=mw,
            height=mh,
            frameless=True,
            easy_drag=False,
            transparent=True,
            on_top=True,
            hidden=True,
        )
        edge_windows[mname] = {"win": edg_win, "mon": m, "hwnd": None, "visible": False}

        stg_win = webview.create_window(
            f"AuraStage Stage ({mname})",
            build_view_url(PORT, "stage", mname),
            x=mx,
            y=my,
            width=mw,
            height=mh,
            frameless=True,
            easy_drag=False,
            transparent=True,
            on_top=False,
            hidden=True,
        )
        stage_windows[mname] = {"win": stg_win, "mon": m, "hwnd": None, "visible": False}

    set_lyrics_overlays(init_lyrics_meta)

    island_win = webview.create_window(
        "AuraStage Now Playing",
        build_view_url(PORT, "island"),
        x=isl_x,
        y=isl_y,
        width=w_w,
        height=w_h,
        frameless=True,
        easy_drag=False,
        transparent=True,
        on_top=True,
        hidden=True,
    )
    island_ref: Dict[str, Any] = {"win": island_win, "hwnd": None, "visible": False}

    preview_win = webview.create_window(
        "AuraStage Studio & Live Preview",
        build_view_url(PORT, "preview"),
        width=1080,
        height=720,
        resizable=True,
        frameless=False,
        transparent=False,
        on_top=False,
        hidden=True,
    )

    def _on_preview_closing() -> bool:
        if state["quitting"]:
            return True
        preview_win.hide()
        return False

    preview_win.events.closing += _on_preview_closing

    def _refresh_hwnds() -> None:
        if island_ref["hwnd"] is None:
            island_ref["hwnd"] = _extract_hwnd(island_ref["win"])
        for group in (lyrics_windows, edge_windows, stage_windows):
            for entry in group.values():
                if entry["hwnd"] is None:
                    entry["hwnd"] = _extract_hwnd(entry["win"])

    def _all_own_hwnds() -> Set[int]:
        hwnds: Set[int] = set()
        if island_ref["hwnd"]:
            hwnds.add(int(island_ref["hwnd"]))
        p_hwnd = _extract_hwnd(preview_win)
        if p_hwnd:
            hwnds.add(int(p_hwnd))
        for group in (lyrics_windows, edge_windows, stage_windows):
            for entry in group.values():
                if entry["hwnd"]:
                    hwnds.add(int(entry["hwnd"]))
        return hwnds

    def _clamp_island_xy(nx: int, ny: int, w: int, h: int) -> Tuple[int, int]:
        px, py, pw, ph = primary_mon["x"], primary_mon["y"], primary_mon["width"], primary_mon["height"]
        cx = max(px, min(px + pw - w, int(nx)))
        cy = max(py, min(py + ph - h, int(ny)))
        return (cx, cy)

    def _save_lyrics_geometry_from_hwnds() -> None:
        meta: Dict[str, Dict[str, int]] = {}
        for mname, entry in lyrics_windows.items():
            hwnd = entry.get("hwnd")
            mon = entry["mon"]
            rect = get_hwnd_rect_win32(hwnd) if hwnd else None
            if rect:
                rx, ry, rw, rh = rect
                meta[mname] = {
                    "x": int(rx - mon["x"]),
                    "y": int(ry - mon["y"]),
                    "w": int(rw),
                    "h": int(rh),
                }
        if meta:
            save_motion_settings({"lyricsPositions": meta})
            set_lyrics_overlays(meta)

    def sync_overlays() -> None:
        with sync_lock:
            if state["quitting"]:
                return
            _refresh_hwnds()
            s = load_motion_settings()
            edit_mode = get_lyrics_edit_mode()
            playing = bool(state["playing"])
            locked = bool(state["locked"])
            widget_style = str(s.get("nowPlayingWidget", "minimal_pill"))
            state["widget_style"] = widget_style

            enabled_set = {
                str(m["name"])
                for m in filter_enabled_monitors(
                    monitors,
                    str(s.get("monitorSelection", "all")),
                    s.get("enabledMonitors"),
                )
            }

            lyrics_on = should_render_overlay(bool(s.get("lyricsOverlayEnabled", True)), playing, locked, edit_mode=edit_mode)
            for mname, entry in lyrics_windows.items():
                hwnd = entry.get("hwnd")
                if not hwnd:
                    continue
                should_show = lyrics_on and (mname in enabled_set)
                apply_click_through_win32(
                    hwnd,
                    click_through=not edit_mode,
                    no_activate=not edit_mode,
                    tool_window=True,
                )
                set_window_zorder_win32(hwnd, "top")
                if should_show != entry["visible"]:
                    entry["visible"] = should_show
                    show_window_win32(hwnd, should_show, no_activate=not edit_mode)

            edge_enabled = bool(s.get("edgeGlowEnabled", True)) and str(s.get("edgeGlowMode", "music_sync")) != "off"
            edge_base_on = should_render_overlay(edge_enabled, playing, locked)
            show_over_fs = bool(s.get("edgeShowOverFullscreen", False))
            for mname, entry in edge_windows.items():
                hwnd = entry.get("hwnd")
                if not hwnd:
                    continue
                fs = bool(state["fullscreen"].get(mname, False))
                should_show = edge_base_on and (mname in enabled_set) and (show_over_fs or not fs)
                apply_click_through_win32(hwnd, click_through=True, no_activate=True, tool_window=True)
                set_window_zorder_win32(hwnd, "top")
                if should_show != entry["visible"]:
                    entry["visible"] = should_show
                    show_window_win32(hwnd, should_show, no_activate=True)

            stage_on = should_render_overlay(bool(s.get("stageModeEnabled", False)), playing, locked)
            for mname, entry in stage_windows.items():
                hwnd = entry.get("hwnd")
                if not hwnd:
                    continue
                should_show = stage_on and (mname in enabled_set)
                apply_click_through_win32(hwnd, click_through=True, no_activate=True, tool_window=True)
                set_window_zorder_win32(hwnd, "bottom")
                if should_show != entry["visible"]:
                    entry["visible"] = should_show
                    show_window_win32(hwnd, should_show, no_activate=True)

            isl_hwnd = island_ref.get("hwnd")
            if isl_hwnd:
                isl_on = (widget_style != "off") and not locked
                apply_click_through_win32(isl_hwnd, click_through=False, no_activate=False, tool_window=True)
                set_window_zorder_win32(isl_hwnd, "top")
                if isl_on != island_ref["visible"]:
                    island_ref["visible"] = isl_on
                    show_window_win32(isl_hwnd, isl_on, no_activate=True)

    # Register bridge callbacks
    def on_island_move(x: int, y: int) -> None:
        hwnd = island_ref.get("hwnd") or _extract_hwnd(island_ref["win"])
        if not hwnd:
            return
        rect = get_hwnd_rect_win32(hwnd)
        w, h = (rect[2], rect[3]) if rect else get_widget_size(state["widget_style"])
        cx, cy = _clamp_island_xy(x, y, w, h)
        move_resize_hwnd_win32(hwnd, cx, cy)
        save_island_pos({"x": cx, "y": cy}, widget_style=state["widget_style"])

    def on_island_drag(_x: int, _y: int) -> None:
        hwnd = island_ref.get("hwnd") or _extract_hwnd(island_ref["win"])
        if not hwnd:
            return
        drag_ctrl.start_move(
            hwnd,
            clamp_fn=_clamp_island_xy,
            on_finish=lambda fx, fy: save_island_pos({"x": fx, "y": fy}, widget_style=state["widget_style"]),
        )

    def on_resize_island(w: int, h: int) -> None:
        hwnd = island_ref.get("hwnd") or _extract_hwnd(island_ref["win"])
        if not hwnd:
            return
        rect = get_hwnd_rect_win32(hwnd)
        cur_x, cur_y = (rect[0], rect[1]) if rect else (isl_x, isl_y)
        cx, cy = _clamp_island_xy(cur_x, cur_y, w, h)
        move_resize_hwnd_win32(hwnd, cx, cy, int(w), int(h))

    def on_lyrics_drag(mon_name: Optional[str]) -> bool:
        if not get_lyrics_edit_mode():
            return False
        target = mon_name or str(primary_mon["name"])
        entry = lyrics_windows.get(target) or next(iter(lyrics_windows.values()), None)
        if not entry:
            return False
        hwnd = entry.get("hwnd") or _extract_hwnd(entry["win"])
        if not hwnd:
            return False
        mon = entry["mon"]

        def _clamp_mon(nx: int, ny: int, w: int, h: int) -> Tuple[int, int]:
            rx, ry, _rw, _rh = clamp_lyrics_geometry(
                nx - mon["x"],
                ny - mon["y"],
                w,
                h,
                mon["width"],
                mon["height"],
            )
            return (mon["x"] + rx, mon["y"] + ry)

        return drag_ctrl.start_move(
            hwnd,
            clamp_fn=_clamp_mon,
            on_finish=lambda _fx, _fy: _save_lyrics_geometry_from_hwnds(),
        )

    def on_lyrics_resize_drag(edge: str, mon_name: Optional[str]) -> bool:
        if not get_lyrics_edit_mode():
            return False
        target = mon_name or str(primary_mon["name"])
        entry = lyrics_windows.get(target) or next(iter(lyrics_windows.values()), None)
        if not entry:
            return False
        hwnd = entry.get("hwnd") or _extract_hwnd(entry["win"])
        if not hwnd:
            return False
        mon = entry["mon"]
        bounds = (int(mon["x"]), int(mon["y"]), int(mon["width"]), int(mon["height"]))
        return drag_ctrl.start_resize(
            hwnd,
            edge,
            bounds,
            on_finish=lambda _x, _y, _w, _h: _save_lyrics_geometry_from_hwnds(),
        )

    def on_lyrics_geometry(positions: Dict[str, Dict[str, Any]], _is_reset: bool) -> None:
        for mname, pos in positions.items():
            entry = lyrics_windows.get(mname)
            if not entry:
                continue
            hwnd = entry.get("hwnd") or _extract_hwnd(entry["win"])
            if not hwnd:
                continue
            mon = entry["mon"]
            rx, ry, rw, rh = clamp_lyrics_geometry(
                int(pos["x"]),
                int(pos["y"]),
                int(pos["w"]),
                int(pos["h"]),
                mon["width"],
                mon["height"],
            )
            move_resize_hwnd_win32(hwnd, mon["x"] + rx, mon["y"] + ry, rw, rh)

    def on_eval_js(js: str) -> None:
        try:
            island_ref["win"].evaluate_js(js)
        except Exception:
            pass

    def open_preview() -> None:
        preview_win.show()
        try:
            preview_win.restore()
        except Exception:
            pass

    tray_ref: Dict[str, Any] = {"icon": None}

    def shutdown_app() -> None:
        if state["quitting"]:
            return
        state["quitting"] = True
        stop_event.set()
        drag_ctrl.cancel()
        awake_ctrl.release()
        if tray_ref["icon"] is not None:
            try:
                tray_ref["icon"].stop()
            except Exception:
                pass
        if daemon_proc is not None and daemon_proc.poll() is None:
            try:
                daemon_proc.terminate()
            except Exception:
                pass
        for win in [
            preview_win,
            island_win,
            *[e["win"] for e in lyrics_windows.values()],
            *[e["win"] for e in edge_windows.values()],
            *[e["win"] for e in stage_windows.values()],
        ]:
            try:
                win.destroy()
            except Exception:
                pass

    atexit.register(lambda: awake_ctrl.release())

    register_island_move_callback(on_island_move)
    register_island_drag_callback(on_island_drag)
    register_resize_callback(on_resize_island)
    register_lyrics_drag_callback(on_lyrics_drag)
    register_lyrics_resize_drag_callback(on_lyrics_resize_drag)
    register_lyrics_geometry_callback(on_lyrics_geometry)
    register_lyrics_edit_callback(lambda _e: (sync_overlays(), _refresh_tray_menu()))
    register_settings_change_callback(lambda _s: (sync_overlays(), _refresh_tray_menu()))
    register_eval_callback(on_eval_js)
    register_open_preview_callback(open_preview)
    register_quit_callback(shutdown_app)

    def on_tray_action(action: str, payload: Any = None) -> None:
        s = load_motion_settings()
        if action == "open_preview":
            open_preview()
        elif action == "quit":
            shutdown_app()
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
            save_motion_settings(
                {
                    "edgeGlowEnabled": next_on,
                    "beatGlowEnabled": next_on,
                    "edgeGlowMode": "music_sync" if next_on else "off",
                }
            )
        elif action == "toggle_keep_awake":
            save_motion_settings({"keepScreenAwake": not bool(s.get("keepScreenAwake", True))})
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

    def _refresh_tray_menu() -> None:
        icon = tray_ref.get("icon")
        if icon is None:
            return
        try:
            import pystray  # type: ignore

            icon.menu = _build_pystray_menu(
                pystray,
                load_motion_settings(),
                get_displays(),
                get_lyrics_edit_mode(),
                on_tray_action,
            )
            icon.update_menu()
        except Exception:
            pass

    def _start_tray() -> None:
        try:
            import pystray  # type: ignore

            icon_img = _create_tray_icon_image()
            menu = _build_pystray_menu(
                pystray,
                load_motion_settings(),
                get_displays(),
                get_lyrics_edit_mode(),
                on_tray_action,
            )
            icon = pystray.Icon("AuraStage", icon_img, "AuraStage", menu)
            tray_ref["icon"] = icon
            icon.run_detached()
        except Exception as e:
            print(f"System tray disabled ({e})")

    def _watch_loop() -> None:
        ipc = AuraStageIpcClient()
        last_key: Any = None
        last_fs_check = 0.0
        cached_fs: Dict[str, bool] = {m["name"]: False for m in monitors}

        # Give WebView2 windows a brief moment to allocate HWNDs
        for _ in range(25):
            if stop_event.is_set():
                return
            _refresh_hwnds()
            if island_ref["hwnd"] is not None:
                break
            time.sleep(0.1)

        sync_overlays()

        while not stop_event.is_set():
            s = load_motion_settings()
            try:
                st = ipc.get_state()
                if st and isinstance(st.get("track"), dict):
                    cur_playing = bool(st["track"].get("playing", False))
                else:
                    cur_playing = False
            except Exception:
                cur_playing = False
            cur_locked = is_windows_screen_locked()

            keep_awake = bool(s.get("keepScreenAwake", True))
            awake_ctrl.update(cur_playing and not cur_locked, keep_awake)
            set_power_state(cur_playing, cur_locked, awake_ctrl.inhibited)

            now = time.monotonic()
            if now - last_fs_check >= 0.45:
                last_fs_check = now
                own = _all_own_hwnds()
                for m in monitors:
                    mx, my, mw, mh = int(m["x"]), int(m["y"]), int(m["width"]), int(m["height"])
                    cached_fs[m["name"]] = is_monitor_fullscreen_win32((mx, my, mx + mw, my + mh), own)

            state["playing"] = cur_playing
            state["locked"] = cur_locked
            state["fullscreen"] = dict(cached_fs)

            cur_key = (
                cur_playing,
                cur_locked,
                bool(s.get("lyricsOverlayEnabled", True)),
                get_lyrics_edit_mode(),
                bool(s.get("edgeGlowEnabled", True)),
                str(s.get("edgeGlowMode", "music_sync")),
                bool(s.get("edgeShowOverFullscreen", False)),
                bool(s.get("stageModeEnabled", False)),
                str(s.get("nowPlayingWidget", "minimal_pill")),
                str(s.get("monitorSelection", "all")),
                tuple(s.get("enabledMonitors") or []),
                tuple(sorted(cached_fs.items())),
            )
            if cur_key != last_key:
                last_key = cur_key
                sync_overlays()
            else:
                # Gently reinforce z-order so stage stays at desktop bottom & overlays stay crisp
                for entry in stage_windows.values():
                    if entry["visible"] and entry["hwnd"]:
                        set_window_zorder_win32(entry["hwnd"], "bottom")

            stop_event.wait(0.25)

    def on_webview_ready() -> None:
        _start_tray()
        threading.Thread(target=_watch_loop, daemon=True, name="AuraStageWinWatch").start()

    try:
        webview.start(on_webview_ready, gui="edgechromium")
    finally:
        shutdown_app()
