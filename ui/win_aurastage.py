"""Windows Edge WebView2 + Win32 overlay host for AuraStage.

Mirrors the decoupled Linux multi-overlay architecture (`lyrics`, `edge`,
`stage`, `island`, and `preview`) on Windows 10/11 using `pywebview`
(Edge WebView2), `pystray` system tray menus built from `tray_sni`, and
Win32 `ctypes` click-through / z-order / drag-resize / power management.
"""

from __future__ import annotations

import atexit
import json
import logging
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from ui.bridge_server import (
    CONFIG_DIR,
    PORT,
    _parse_wordsync_cached,
    clamp_lyrics_geometry,
    get_current_palette,
    get_displays,
    get_lyrics_edit_mode,
    get_lyrics_window_state,
    get_widget_size,
    load_lyrics_pos,
    load_motion_settings,
    load_widget_pos,
    register_eval_callback,
    register_island_clip_callback,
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
    set_desktop_geometry,
    set_displays,
    set_lyrics_edit_mode,
    set_lyrics_overlays,
    set_lyrics_preset,
    set_power_state,
    set_primary_display_geometry,
    snap_lyrics_fullscreen,
    start_bridge_server,
    update_lyrics_overlay_geometry,
)
from ui.compositor import ScreenAwakeController, filter_enabled_monitors, should_render_overlay
from ui.ipc_client import AuraStageIpcClient
from ui.tray_sni import build_sni_menu_tree
from ui.win32_compositor import (
    TRANSPARENT_COLOR_KEY,
    Win32DragController,
    Win32ScreenAwakeBackend,
    apply_click_through_win32,
    apply_transparency_key_win32,
    clear_window_region_win32,
    create_single_instance_mutex_win32,
    enable_dpi_awareness_win32,
    enum_monitors_win32,
    get_hwnd_rect_win32,
    is_monitor_fullscreen_win32,
    is_windows_screen_locked,
    move_resize_hwnd_win32,
    normalize_monitor_info,
    set_window_round_rect_region_win32,
    set_window_zorder_win32,
)
from ui.win32_edge_glow import Win32EdgeGlowManager
from ui.win32_lyrics import Win32LyricsManager

_SINGLE_INSTANCE_MUTEX_HANDLE: Optional[int] = None


class _NullSafeStream:
    """Fallback text stream for PyInstaller `--windowed` builds where stdio is None."""

    def __init__(self, log_file: Any) -> None:
        self._file = log_file

    def write(self, data: str) -> int:
        try:
            if self._file is not None:
                self._file.write(data)
                self._file.flush()
        except Exception:
            pass
        return len(data)

    def flush(self) -> None:
        try:
            if self._file is not None:
                self._file.flush()
        except Exception:
            pass


def _configure_windows_logging() -> logging.Logger:
    os.makedirs(CONFIG_DIR, exist_ok=True)
    log_path = os.path.join(CONFIG_DIR, "aurastage-win.log")
    log_stream = None
    try:
        log_stream = open(log_path, "a", encoding="utf-8")
    except Exception:
        log_stream = None

    if sys.stdout is None:
        sys.stdout = _NullSafeStream(log_stream)  # type: ignore[assignment]
    if sys.stderr is None:
        sys.stderr = _NullSafeStream(log_stream)  # type: ignore[assignment]

    logger = logging.getLogger("aurastage.windows")
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        try:
            handler = logging.FileHandler(log_path, encoding="utf-8")
            handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
            logger.addHandler(handler)
        except Exception:
            pass
    return logger


def build_view_url(port: int, view: str, monitor_name: Optional[str] = None) -> str:
    """Construct the local bridge URL for a decoupled overlay or Studio view."""
    base = f"http://127.0.0.1:{port}/index.html?view={urllib.parse.quote(str(view))}"
    if monitor_name:
        return f"{base}&mon={urllib.parse.quote(str(monitor_name))}"
    return base


def should_show_island(widget_style: str, screen_locked: bool) -> bool:
    """Return True when the Now Playing widget should be visible."""
    style = (widget_style or "").strip().lower()
    return style not in ("none", "off", "") and not screen_locked


def compute_virtual_desktop_bounds(monitors: List[Dict[str, Any]]) -> Tuple[int, int]:
    """Compute total bounding width and height across attached monitors."""
    if not monitors:
        return (1920, 1080)
    min_x = min(int(m.get("x", 0)) for m in monitors)
    min_y = min(int(m.get("y", 0)) for m in monitors)
    max_r = max(int(m.get("x", 0)) + int(m.get("width", m.get("w", 1920))) for m in monitors)
    max_b = max(int(m.get("y", 0)) + int(m.get("height", m.get("h", 1080))) for m in monitors)
    return (max(640, max_r - min_x), max(480, max_b - min_y))


def tick_power_state(
    awake_ctrl: ScreenAwakeController,
    keep_awake: bool,
    playing: bool,
    locked: bool,
) -> bool:
    """Update ScreenAwakeController with 3-arg signature and push power state."""
    awake_ctrl.update(bool(keep_awake), bool(playing), bool(locked))
    inhibited = bool(awake_ctrl.is_inhibited)
    set_power_state(bool(playing), bool(locked), inhibited)
    return inhibited


def _wake_existing_instance(port: int) -> bool:
    """Signal an already-running AuraStage instance to raise Studio Preview."""
    try:
        headers = {"Content-Type": "application/json"}
        token_path = os.path.join(CONFIG_DIR, "bridge.token")
        if os.path.isfile(token_path):
            try:
                with open(token_path, "r", encoding="utf-8") as f:
                    tok = f.read().strip()
                if tok:
                    headers["X-Aura-Token"] = tok
            except OSError:
                pass
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/command",
            data=json.dumps({"action": "open_preview"}).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            return 200 <= getattr(resp, "status", 200) < 300
    except Exception:
        return False


def _run_on_ui_thread(win: Any, fn: Callable[[], Any], *, wait: bool = False) -> bool:
    """Marshal WinForms / WebView2 calls onto the owning GUI thread safely."""
    native = getattr(win, "native", None)
    if native is not None and getattr(native, "InvokeRequired", False):
        try:
            from System import Action  # type: ignore

            action = Action(fn)
            if wait:
                native.Invoke(action)
            else:
                native.BeginInvoke(action)
            return True
        except Exception:
            pass
    try:
        fn()
        return True
    except Exception:
        return False


def _to_logical(px: int, scale: float) -> int:
    s = scale if scale and scale > 0 else 1.0
    return int(round(float(px) / s))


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
            repo_root / "windows" / "dist" / "AuraStage" / "aurastaged.exe",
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


def _ensure_daemon_running(logger: logging.Logger) -> Optional[subprocess.Popen[Any]]:
    from ui.ipc_client import _discover_windows_ipc_port

    ipc_host = os.environ.get("AURASTAGE_IPC_HOST", "127.0.0.1")
    ipc_port = _discover_windows_ipc_port(8766)

    if _is_ipc_port_open(ipc_host, ipc_port):
        logger.info("Connected to existing aurastaged daemon on %s:%s", ipc_host, ipc_port)
        return None

    exe = _find_daemon_executable()
    if exe is None:
        logger.warning("aurastaged.exe not found; running UI without native daemon")
        return None

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
    child_env = dict(os.environ)
    # Keep stdin pipe open so aurastaged exits automatically if AuraStage.exe crashes/closes.
    child_env["AURASTAGE_SHUTDOWN_STDIN"] = "1"
    try:
        logger.info("Starting daemon: %s", exe)
        proc = subprocess.Popen(
            [str(exe)],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=child_env,
            creationflags=creationflags,
        )
        for _ in range(15):
            cur_port = _discover_windows_ipc_port(ipc_port)
            if _is_ipc_port_open(ipc_host, cur_port, timeout=0.15):
                logger.info("aurastaged daemon ready on %s:%s", ipc_host, cur_port)
                break
            time.sleep(0.1)
        return proc
    except Exception as exc:
        logger.exception("Failed to spawn aurastaged.exe: %s", exc)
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


def _show_fatal_error_box(title: str, body: str) -> None:
    if sys.platform != "win32":
        return
    try:
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, body, title, 0x00000010)
    except Exception:
        pass


def run_windows_stage() -> None:
    """Launch AuraStage overlay windows + system tray on Windows."""
    global _SINGLE_INSTANCE_MUTEX_HANDLE
    logger = _configure_windows_logging()
    logger.info("=== AuraStage Windows starting (frozen=%s) ===", getattr(sys, "frozen", False))

    mutex_handle, already_running = create_single_instance_mutex_win32("Local\\AuraStageSingleInstance")
    if mutex_handle:
        _SINGLE_INSTANCE_MUTEX_HANDLE = mutex_handle
    if already_running:
        logger.info("Existing AuraStage instance detected; waking preview window and exiting duplicate launch.")
        _wake_existing_instance(PORT)
        return

    os.environ.setdefault("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "0")
    try:
        import webview  # type: ignore
    except Exception as exc:
        logger.exception("Failed to import pywebview: %s", exc)
        _show_fatal_error_box("Verse Error", f"Failed to initialize WebView2 runtime:\n{exc}")
        raise

    try:
        enable_dpi_awareness_win32()
        daemon_proc = _ensure_daemon_running(logger)

        srv = start_bridge_server(PORT)
        active_port = int(srv.server_address[1])
        logger.info("Bridge server listening on http://127.0.0.1:%s", active_port)

        monitors = enum_monitors_win32()
        if not monitors:
            monitors = [normalize_monitor_info("DISPLAY1", 0, 0, 1920, 1080, primary=True, scale_factor=1.0)]
        logger.info("Detected monitors: %s", monitors)

        primary_mon = next((m for m in monitors if m.get("primary")), monitors[0])
        primary_scale = float(primary_mon.get("scale_factor", 1.0) or 1.0)
        set_displays(monitors)
        set_primary_display_geometry(primary_mon["x"], primary_mon["y"], primary_mon["width"], primary_mon["height"])
        virt_w, virt_h = compute_virtual_desktop_bounds(monitors)
        set_desktop_geometry(virt_w, virt_h)

        init_settings = load_motion_settings()
        saved_lyrics = load_lyrics_pos()
        init_widget_style = str(init_settings.get("nowPlayingWidget", "top_island"))
        w_w, w_h = get_widget_size(init_widget_style)
        phys_w_init = int(round(w_w * primary_scale))
        phys_h_init = int(round(w_h * primary_scale))
        saved_isl = load_widget_pos(init_widget_style)
        isl_x = max(primary_mon["x"], min(primary_mon["x"] + primary_mon["width"] - phys_w_init, int(saved_isl["x"])))
        isl_y = max(primary_mon["y"], min(primary_mon["y"] + primary_mon["height"] - phys_h_init, int(saved_isl["y"])))

        start_in_background = "--background" in sys.argv or "--minimized" in sys.argv
        show_island_on_start = should_show_island(init_widget_style, False)

        state: Dict[str, Any] = {
            "quitting": False,
            "playing": False,
            "locked": False,
            "fullscreen": {m["name"]: False for m in monitors},
            "widget_style": init_widget_style,
        }
        sync_lock = threading.RLock()
        stop_event = threading.Event()
        drag_ctrl = Win32DragController()
        awake_ctrl = ScreenAwakeController(backend=Win32ScreenAwakeBackend())

        # Create Studio Preview FIRST as master window so interactive app launches
        # always present visible UI cleanly (unless started with --background).
        preview_win = webview.create_window(
            "Verse Studio & Live Preview",
            build_view_url(active_port, "preview"),
            width=1060,
            height=700,
            resizable=True,
            frameless=False,
            transparent=False,
            background_color="#0B0B10",
            on_top=False,
            hidden=start_in_background,
        )

        # Create Now Playing Island next using WebView2 transparent=True + WEBVIEW2_DEFAULT_BACKGROUND_COLOR=0
        # + SetWindowRgn pill clip, paired with opaque dark smoked-glass surface in LiquidGlassSurface
        # (avoids WinForms transparent=False DirectComposition blackouts AND backdropFilter white washout).
        island_win = webview.create_window(
            "Verse Now Playing",
            build_view_url(active_port, "island"),
            x=_to_logical(isl_x, primary_scale),
            y=_to_logical(isl_y, primary_scale),
            width=int(w_w),
            height=int(w_h),
            frameless=True,
            easy_drag=False,
            transparent=True,
            background_color="#000000",
            on_top=True,
            focus=False,
            hidden=not show_island_on_start,
        )
        island_ref: Dict[str, Any] = {
            "win": island_win,
            "hwnd": None,
            "visible": show_island_on_start,
            "desired_visible": show_island_on_start,
            "loaded": False,
            "color_key_applied": False,
            "last_clip": None,
        }

        # Desktop Lyrics and Edge Glow both render via native Win32 UpdateLayeredWindow
        # (ULW_ALPHA) so background pixels outside text/bubbles/glow are true alpha=0.
        # Stage Mode WebView2 windows remain lazy-created when Stage Mode is enabled.
        monitors_by_name: Dict[str, Dict[str, Any]] = {str(m["name"]): m for m in monitors}
        lyrics_windows: Dict[str, Dict[str, Any]] = {}
        stage_windows: Dict[str, Dict[str, Any]] = {}
        edge_beat_ipc = AuraStageIpcClient()
        edge_glow_mgr = Win32EdgeGlowManager(monitors, beat_fn=edge_beat_ipc.get_beat)
        lyrics_ipc = AuraStageIpcClient()
        lyrics_mgr = Win32LyricsManager(
            monitors,
            state_fn=lyrics_ipc.get_state,
            lyrics_fn=lyrics_ipc.get_lyrics,
            wordsync_fn=_parse_wordsync_cached,
            geometry_fn=lambda: get_lyrics_window_state().get("overlays", {}),
            on_drag_geometry=update_lyrics_overlay_geometry,
            on_preset=lambda preset, mname: set_lyrics_preset(preset, mon_name=mname),
            on_done_edit=lambda: set_lyrics_edit_mode(False),
        )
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
            else:
                lx, ly, lw, lh = 0, 0, mw, mh
            init_lyrics_meta[mname] = {
                "x": lx,
                "y": ly,
                "w": lw,
                "h": lh,
                "orig_x": 0,
                "orig_y": 0,
                "orig_w": mw,
                "orig_h": mh,
            }

        set_lyrics_overlays(init_lyrics_meta)

        def _ensure_overlay_window(kind: str, mname: str) -> Optional[Dict[str, Any]]:
            m = monitors_by_name.get(mname)
            if not m:
                return None
            store = {"lyrics": lyrics_windows, "stage": stage_windows}[kind]
            if mname in store:
                return store[mname]

            mscale = float(m.get("scale_factor", 1.0) or 1.0)
            mx, my, mw, mh = int(m["x"]), int(m["y"]), int(m["width"]), int(m["height"])
            if kind == "lyrics":
                cur_meta = load_lyrics_pos().get(mname) or init_lyrics_meta.get(mname) or {"x": 0, "y": 0, "w": mw, "h": mh}
                rx, ry, rw, rh = clamp_lyrics_geometry(
                    int(cur_meta["x"]),
                    int(cur_meta["y"]),
                    int(cur_meta["w"]),
                    int(cur_meta["h"]),
                    mw,
                    mh,
                )
                wx, wy, ww, wh = mx + rx, my + ry, rw, rh
                title = f"Verse Lyrics ({mname})"
                on_top = True
                is_transparent = True
                bg_color = "#000000"
            else:
                wx, wy, ww, wh = mx, my, mw, mh
                title = f"Verse Stage ({mname})"
                on_top = False
                is_transparent = False
                bg_color = "#08080C"

            logger.info("Creating lazy overlay %s for %s (%sx%s+%s+%s)", kind, mname, ww, wh, wx, wy)
            win = webview.create_window(
                title,
                build_view_url(active_port, kind, mname),
                x=_to_logical(wx, mscale),
                y=_to_logical(wy, mscale),
                width=_to_logical(ww, mscale),
                height=_to_logical(wh, mscale),
                frameless=True,
                easy_drag=False,
                transparent=is_transparent,
                background_color=bg_color,
                on_top=on_top,
                focus=False,
                hidden=False,
            )
            entry: Dict[str, Any] = {
                "win": win,
                "mon": m,
                "hwnd": None,
                "visible": True,
                "desired_visible": True,
                "loaded": False,
                "color_key_applied": False,
            }
            store[mname] = entry
            _attach_loaded_handler(entry, f"{kind}:{mname}", use_color_key=False)
            return entry

        def _on_preview_closing() -> bool:
            if state["quitting"]:
                return True
            threading.Timer(0.01, lambda: _run_on_ui_thread(preview_win, preview_win.hide)).start()
            return False

        preview_win.events.closing += _on_preview_closing

        def _refresh_hwnds() -> None:
            if island_ref["hwnd"] is None:
                island_ref["hwnd"] = _extract_hwnd(island_ref["win"])
            for group in (lyrics_windows, stage_windows):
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
            for group in (lyrics_windows, stage_windows):
                for entry in group.values():
                    if entry["hwnd"]:
                        hwnds.add(int(entry["hwnd"]))
            hwnds.update(edge_glow_mgr.own_hwnds())
            hwnds.update(lyrics_mgr.own_hwnds())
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
                update_lyrics_overlay_geometry(meta)

        def _apply_overlay_entry(
            entry: Dict[str, Any],
            should_show: bool,
            *,
            click_through: bool,
            no_activate: bool,
            zorder: str,
            use_color_key: bool = True,
        ) -> None:
            win = entry["win"]
            hwnd = _extract_hwnd(win) or entry.get("hwnd")
            entry["hwnd"] = hwnd
            entry["desired_visible"] = should_show
            if should_show:
                if not entry["visible"]:
                    entry["visible"] = True
                    _run_on_ui_thread(win, win.show)
                    hwnd = _extract_hwnd(win) or entry.get("hwnd")
                    entry["hwnd"] = hwnd
                if hwnd:
                    if use_color_key and not entry.get("color_key_applied"):
                        entry["color_key_applied"] = apply_transparency_key_win32(
                            hwnd, color_key=TRANSPARENT_COLOR_KEY
                        )
                    apply_click_through_win32(
                        hwnd,
                        click_through=click_through,
                        no_activate=no_activate,
                        tool_window=True,
                        use_color_key=use_color_key,
                        color_key=TRANSPARENT_COLOR_KEY,
                    )
                    set_window_zorder_win32(hwnd, zorder)
            else:
                if entry["visible"]:
                    entry["visible"] = False
                    _run_on_ui_thread(win, win.hide)

        def sync_overlays() -> None:
            with sync_lock:
                if state["quitting"]:
                    return
                _refresh_hwnds()
                s = load_motion_settings()
                edit_mode = get_lyrics_edit_mode()
                playing = bool(state["playing"])
                locked = bool(state["locked"])
                prev_style = str(state.get("widget_style", init_widget_style))
                widget_style = str(s.get("nowPlayingWidget", "top_island"))
                state["widget_style"] = widget_style

                if widget_style != prev_style and widget_style not in ("none", "off", ""):
                    ihwnd = island_ref.get("hwnd") or _extract_hwnd(island_ref["win"])
                    if ihwnd:
                        clear_window_region_win32(ihwnd)
                        nw, nh = get_widget_size(widget_style)
                        p_w = int(round(nw * primary_scale))
                        p_h = int(round(nh * primary_scale))
                        spos = load_widget_pos(widget_style)
                        cx, cy = _clamp_island_xy(int(spos["x"]), int(spos["y"]), p_w, p_h)
                        move_resize_hwnd_win32(ihwnd, cx, cy, p_w, p_h)

                enabled_set = {
                    str(m["name"])
                    for m in filter_enabled_monitors(
                        monitors,
                        str(s.get("monitorSelection", "all")),
                        s.get("enabledMonitors"),
                    )
                }

                cur_palette = get_current_palette()
                lyrics_on = should_render_overlay(bool(s.get("lyricsOverlayEnabled", True)), playing, locked, edit_mode=edit_mode)
                lyrics_vis: Dict[str, bool] = {}
                for mname in monitors_by_name:
                    lyrics_vis[mname] = lyrics_on and (mname in enabled_set)
                lyrics_mgr.update_state(lyrics_vis, s, edit_mode=edit_mode, palette=cur_palette)

                edge_enabled = bool(s.get("edgeGlowEnabled", True)) and str(s.get("edgeGlowMode", "music_sync")) != "off"
                edge_base_on = should_render_overlay(edge_enabled, playing, locked)
                show_over_fs = bool(s.get("edgeShowOverFullscreen", False))
                edge_vis: Dict[str, bool] = {}
                for mname in monitors_by_name:
                    fs = bool(state["fullscreen"].get(mname, False))
                    edge_vis[mname] = edge_base_on and (mname in enabled_set) and (show_over_fs or not fs)
                edge_glow_mgr.update_state(edge_vis, s, palette=cur_palette)

                stage_on = should_render_overlay(bool(s.get("stageModeEnabled", False)), playing, locked)
                for mname in monitors_by_name:
                    want_stage = stage_on and (mname in enabled_set)
                    entry = _ensure_overlay_window("stage", mname) if want_stage else stage_windows.get(mname)
                    if entry is not None:
                        _apply_overlay_entry(
                            entry,
                            want_stage,
                            click_through=True,
                            no_activate=True,
                            zorder="stage",
                            use_color_key=False,
                        )
                        if want_stage and entry.get("hwnd"):
                            smon = entry["mon"]
                            move_resize_hwnd_win32(
                                entry["hwnd"],
                                int(smon["x"]),
                                int(smon["y"]),
                                int(smon["width"]),
                                int(smon["height"]),
                            )

                isl_on = should_show_island(widget_style, locked)
                _apply_overlay_entry(
                    island_ref,
                    isl_on,
                    click_through=False,
                    no_activate=False,
                    zorder="top",
                    use_color_key=False,
                )
                if isl_on and island_ref.get("hwnd") and island_ref.get("last_clip"):
                    cx, cy, cw, ch, cr = island_ref["last_clip"]
                    ihwnd = island_ref["hwnd"]
                    _run_on_ui_thread(
                        island_ref["win"],
                        lambda h=ihwnd, rx=cx, ry=cy, rw=cw, rh=ch, rr=cr: set_window_round_rect_region_win32(
                            h,
                            int(round(rx * primary_scale)),
                            int(round(ry * primary_scale)),
                            int(round(rw * primary_scale)),
                            int(round(rh * primary_scale)),
                            int(round(rr * primary_scale)),
                        ),
                    )

        def _attach_loaded_handler(entry: Dict[str, Any], role: str, *, use_color_key: bool = True) -> None:
            def _on_loaded() -> None:
                entry["loaded"] = True
                hwnd = _extract_hwnd(entry["win"])
                entry["hwnd"] = hwnd
                if hwnd and use_color_key:
                    entry["color_key_applied"] = apply_transparency_key_win32(
                        hwnd, color_key=TRANSPARENT_COLOR_KEY
                    )
                logger.info("WebView2 loaded (%s, hwnd=%s)", role, hwnd)
                sync_overlays()

            def _on_shown() -> None:
                hwnd = _extract_hwnd(entry["win"]) or entry.get("hwnd")
                entry["hwnd"] = hwnd
                if hwnd and use_color_key and not entry.get("color_key_applied"):
                    entry["color_key_applied"] = apply_transparency_key_win32(
                        hwnd, color_key=TRANSPARENT_COLOR_KEY
                    )
                if entry.get("desired_visible") is False:
                    entry["visible"] = False
                    _run_on_ui_thread(entry["win"], entry["win"].hide)

            try:
                entry["win"].events.loaded += _on_loaded
                entry["win"].events.shown += _on_shown
            except Exception:
                pass

        _attach_loaded_handler(island_ref, "island", use_color_key=False)

        # Register bridge callbacks
        def on_island_move(x: int, y: int) -> None:
            hwnd = _extract_hwnd(island_ref["win"]) or island_ref.get("hwnd")
            if not hwnd:
                return
            rect = get_hwnd_rect_win32(hwnd)
            w, h = (rect[2], rect[3]) if rect else get_widget_size(state["widget_style"])
            cx, cy = _clamp_island_xy(x, y, w, h)
            move_resize_hwnd_win32(hwnd, cx, cy)
            save_island_pos({"x": cx, "y": cy}, widget_style=state["widget_style"])

        def on_island_drag(_x: int, _y: int) -> None:
            hwnd = _extract_hwnd(island_ref["win"]) or island_ref.get("hwnd")
            if not hwnd:
                return
            drag_ctrl.start_move(
                hwnd,
                clamp_fn=_clamp_island_xy,
                on_finish=lambda fx, fy: save_island_pos({"x": fx, "y": fy}, widget_style=state["widget_style"]),
            )

        def on_resize_island(w: int, h: int) -> None:
            hwnd = _extract_hwnd(island_ref["win"]) or island_ref.get("hwnd")
            if not hwnd:
                return
            rect = get_hwnd_rect_win32(hwnd)
            cur_x, cur_y, cur_w, cur_h = (
                (rect[0], rect[1], rect[2], rect[3])
                if rect
                else (isl_x, isl_y, phys_w_init, phys_h_init)
            )
            phys_w = int(round(w * primary_scale))
            phys_h = int(round(h * primary_scale))
            if rect and cur_w == phys_w and cur_h == phys_h:
                return
            centered_x = cur_x - (phys_w - cur_w) // 2
            cx, cy = _clamp_island_xy(centered_x, cur_y, phys_w, phys_h)

            def _apply_resize() -> None:
                clear_window_region_win32(hwnd)
                move_resize_hwnd_win32(hwnd, cx, cy, phys_w, phys_h)

            _run_on_ui_thread(island_ref["win"], _apply_resize)

        def on_island_clip(x: int, y: int, width: int, height: int, radius: int) -> None:
            island_ref["last_clip"] = (int(x), int(y), int(width), int(height), int(radius))
            hwnd = _extract_hwnd(island_ref["win"]) or island_ref.get("hwnd")
            if not hwnd:
                return
            rx, ry, rw, rh, rr = (
                int(round(x * primary_scale)),
                int(round(y * primary_scale)),
                int(round(width * primary_scale)),
                int(round(height * primary_scale)),
                int(round(radius * primary_scale)),
            )
            _run_on_ui_thread(
                island_ref["win"],
                lambda: set_window_round_rect_region_win32(hwnd, rx, ry, rw, rh, rr),
            )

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

        def _safe_eval(win: Any, js: str) -> None:
            try:
                win.evaluate_js(js)
            except Exception:
                pass

        def on_eval_js(js: str) -> None:
            targets = [
                island_ref["win"],
                preview_win,
                *[e["win"] for e in lyrics_windows.values()],
                *[e["win"] for e in stage_windows.values()],
            ]
            for win in targets:
                _run_on_ui_thread(win, lambda w=win: _safe_eval(w, js))

        def open_preview() -> None:
            def _show() -> None:
                preview_win.show()
                preview_win.restore()

            _run_on_ui_thread(preview_win, _show)

        tray_ref: Dict[str, Any] = {"icon": None}

        def shutdown_app() -> None:
            if state["quitting"]:
                return
            state["quitting"] = True
            logger.info("Shutting down AuraStage Windows")
            stop_event.set()
            lyrics_mgr.stop()
            edge_glow_mgr.stop()
            drag_ctrl.cancel()
            awake_ctrl.release()
            if tray_ref["icon"] is not None:
                try:
                    tray_ref["icon"].stop()
                except Exception:
                    pass
            if daemon_proc is not None:
                if daemon_proc.stdin is not None:
                    try:
                        daemon_proc.stdin.close()
                    except Exception:
                        pass
                if daemon_proc.poll() is None:
                    try:
                        daemon_proc.wait(timeout=1.0)
                    except Exception:
                        try:
                            daemon_proc.terminate()
                        except Exception:
                            pass
            for win in [
                *[e["win"] for e in lyrics_windows.values()],
                *[e["win"] for e in stage_windows.values()],
                island_win,
                preview_win,
            ]:
                _run_on_ui_thread(win, win.destroy)

        atexit.register(lambda: awake_ctrl.release())

        register_island_move_callback(on_island_move)
        register_island_drag_callback(on_island_drag)
        register_island_clip_callback(on_island_clip)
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
                icon = pystray.Icon("Verse", icon_img, "Verse", menu)
                tray_ref["icon"] = icon
                icon.run_detached()
                logger.info("System tray icon started")
            except Exception as exc:
                logger.warning("System tray disabled (%s)", exc)

        def _watch_loop() -> None:
            ipc = AuraStageIpcClient()
            last_key: Any = None
            last_fs_check = 0.0
            cached_fs: Dict[str, bool] = {m["name"]: False for m in monitors}

            for _ in range(30):
                if stop_event.is_set():
                    return
                _refresh_hwnds()
                if island_ref["hwnd"] is not None:
                    break
                time.sleep(0.1)

            sync_overlays()

            while not stop_event.is_set():
                try:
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
                    tick_power_state(awake_ctrl, keep_awake, cur_playing, cur_locked)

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

                    cur_palette = get_current_palette()
                    cur_key = (
                        cur_playing,
                        cur_locked,
                        bool(s.get("lyricsOverlayEnabled", True)),
                        get_lyrics_edit_mode(),
                        bool(s.get("edgeGlowEnabled", True)),
                        str(s.get("edgeGlowMode", "music_sync")),
                        str(s.get("edgeGradientMode", "2_colors")),
                        int(s.get("edgeThickness", 40)),
                        int(s.get("edgeBlur", 65)),
                        int(s.get("edgeBrightness", 100)),
                        bool(s.get("edgeOverrideColors", False)),
                        str(s.get("edgeColor1", "#FF5500")),
                        str(s.get("edgeColor2", "#00F0FF")),
                        bool(s.get("edgeShowOverFullscreen", False)),
                        bool(s.get("stageModeEnabled", False)),
                        str(s.get("nowPlayingWidget", "top_island")),
                        str(s.get("monitorSelection", "all")),
                        tuple(s.get("enabledMonitors") or []),
                        tuple(sorted(cached_fs.items())),
                        tuple(sorted(cur_palette.items())),
                    )
                    if cur_key != last_key:
                        last_key = cur_key
                        sync_overlays()
                    else:
                        for entry in stage_windows.values():
                            if entry["visible"] and entry["hwnd"]:
                                set_window_zorder_win32(entry["hwnd"], "stage")
                except Exception:
                    logger.exception("Unhandled error in _watch_loop tick")

                stop_event.wait(0.25)

        def on_webview_ready() -> None:
            logger.info("Edge WebView2 GUI loop started cleanly")
            edge_glow_mgr.start()
            lyrics_mgr.start()
            _start_tray()
            threading.Thread(target=_watch_loop, daemon=True, name="AuraStageWinWatch").start()

        try:
            webview.start(on_webview_ready, gui="edgechromium")
        finally:
            shutdown_app()
    except Exception as exc:
        logger.error("Fatal Windows startup error:\n%s", traceback.format_exc())
        _show_fatal_error_box(
            "Verse Startup Error",
            f"Verse encountered an error while starting:\n\n{exc}\n\nCheck {os.path.join(CONFIG_DIR, 'aurastage-win.log')}",
        )
        raise
