"""Win32 window-management, click-through, monitor, power, and drag helpers.

Pure-Python `ctypes` bindings for Windows overlay windows (pywebview / Edge
WebView2 HWNDs) plus OS-agnostic style/geometry math helpers that can be unit
tested on any platform.
"""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import sys
import threading
import time
from typing import Any, Callable, Dict, Optional, Set, Tuple

# Win32 window style & SetWindowPos constants
GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_NOACTIVATE = 0x08000000

HWND_TOP = 0
HWND_BOTTOM = 1
HWND_TOPMOST = -1
HWND_NOTOPMOST = -2

SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
SWP_SHOWWINDOW = 0x0040

SW_HIDE = 0
SW_SHOWNOACTIVATE = 4
SW_SHOW = 5

GW_HWNDPREV = 3
ERROR_ALREADY_EXISTS = 183

LWA_COLORKEY = 0x00000001
LWA_ALPHA = 0x00000002
TRANSPARENT_COLOR_KEY = 0x00000000  # Color.Black matching pywebview Form.BackColor/TransparencyKey
DWM_BB_ENABLE = 0x00000001

VK_LBUTTON = 0x01
DESKTOP_SWITCHDESKTOP = 0x0100

ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001
ES_DISPLAY_REQUIRED = 0x00000002

_SHELL_WINDOW_CLASSES = frozenset({"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"})


def compute_click_through_ex_style(
    current_style: int,
    click_through: bool,
    *,
    no_activate: bool = True,
    tool_window: bool = True,
    use_color_key: bool = True,
) -> int:
    """Compute the updated Win32 WS_EX_* bitmask for an overlay window.

    When `use_color_key` or `click_through` is True, keeps `WS_EX_LAYERED`
    enabled alongside LWA_COLORKEY (`TRANSPARENT_COLOR_KEY`) so transparent
    areas remain punched out on Windows 10/11 while toggling only
    `WS_EX_TRANSPARENT` for mouse click-through.
    """
    style = int(current_style)
    if tool_window:
        style = (style | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW
    if click_through or use_color_key:
        style |= WS_EX_LAYERED
    else:
        style &= ~WS_EX_LAYERED
    if click_through:
        style |= WS_EX_TRANSPARENT
    else:
        style &= ~WS_EX_TRANSPARENT
    if no_activate:
        style |= WS_EX_NOACTIVATE
    else:
        style &= ~WS_EX_NOACTIVATE
    return style


def rect_covers_monitor(
    win_rect: Tuple[int, int, int, int],
    mon_rect: Tuple[int, int, int, int],
    tolerance: int = 2,
) -> bool:
    """Return True when (left, top, right, bottom) covers the monitor bounds."""
    wl, wt, wr, wb = win_rect
    ml, mt, mr, mb = mon_rect
    if wr <= wl or wb <= wt or mr <= ml or mb <= mt:
        return False
    return (
        wl <= ml + tolerance
        and wt <= mt + tolerance
        and wr >= mr - tolerance
        and wb >= mb - tolerance
    )


_SIGNATURES_CONFIGURED = False
_SIGNATURES_LOCK = threading.Lock()


def _is_windows() -> bool:
    return sys.platform == "win32"


def _configure_win32_signatures() -> None:
    """Declare explicit 64-bit safe argtypes/restype on ctypes.windll Win32 APIs."""
    global _SIGNATURES_CONFIGURED
    if _SIGNATURES_CONFIGURED or not _is_windows():
        return
    with _SIGNATURES_LOCK:
        if _SIGNATURES_CONFIGURED:
            return
        try:
            user32 = ctypes.windll.user32
            gdi32 = ctypes.windll.gdi32
            kernel32 = ctypes.windll.kernel32
            dwmapi = getattr(ctypes.windll, "dwmapi", None)

            if ctypes.sizeof(ctypes.c_void_p) == 8:
                user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
                user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
                user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
                user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t
            else:
                user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
                user32.GetWindowLongW.restype = ctypes.c_long
                user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
                user32.SetWindowLongW.restype = ctypes.c_long

            user32.SetWindowPos.argtypes = [
                wintypes.HWND,
                wintypes.HWND,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                wintypes.UINT,
            ]
            user32.SetWindowPos.restype = wintypes.BOOL

            user32.SetLayeredWindowAttributes.argtypes = [
                wintypes.HWND,
                wintypes.COLORREF,
                wintypes.BYTE,
                wintypes.DWORD,
            ]
            user32.SetLayeredWindowAttributes.restype = wintypes.BOOL

            user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
            user32.ShowWindow.restype = wintypes.BOOL

            user32.SetWindowRgn.argtypes = [wintypes.HWND, wintypes.HRGN, wintypes.BOOL]
            user32.SetWindowRgn.restype = ctypes.c_int

            user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.c_void_p]
            user32.GetWindowRect.restype = wintypes.BOOL

            user32.GetCursorPos.argtypes = [ctypes.c_void_p]
            user32.GetCursorPos.restype = wintypes.BOOL

            user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
            user32.GetAsyncKeyState.restype = ctypes.c_short

            user32.OpenInputDesktop.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
            user32.OpenInputDesktop.restype = ctypes.c_void_p

            user32.CloseDesktop.argtypes = [ctypes.c_void_p]
            user32.CloseDesktop.restype = wintypes.BOOL

            user32.GetForegroundWindow.argtypes = []
            user32.GetForegroundWindow.restype = wintypes.HWND

            user32.IsWindowVisible.argtypes = [wintypes.HWND]
            user32.IsWindowVisible.restype = wintypes.BOOL

            user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
            user32.GetClassNameW.restype = ctypes.c_int

            user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
            user32.FindWindowW.restype = wintypes.HWND

            user32.FindWindowExW.argtypes = [
                wintypes.HWND,
                wintypes.HWND,
                wintypes.LPCWSTR,
                wintypes.LPCWSTR,
            ]
            user32.FindWindowExW.restype = wintypes.HWND

            user32.GetWindow.argtypes = [wintypes.HWND, wintypes.UINT]
            user32.GetWindow.restype = wintypes.HWND

            user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
            user32.GetMonitorInfoW.restype = wintypes.BOOL

            user32.EnumDisplayMonitors.argtypes = [
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_ssize_t,
            ]
            user32.EnumDisplayMonitors.restype = wintypes.BOOL

            if hasattr(user32, "SetProcessDpiAwarenessContext"):
                user32.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
                user32.SetProcessDpiAwarenessContext.restype = wintypes.BOOL

            gdi32.CreateRoundRectRgn.argtypes = [
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
            ]
            gdi32.CreateRoundRectRgn.restype = wintypes.HRGN

            gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
            gdi32.DeleteObject.restype = wintypes.BOOL

            kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
            kernel32.CreateMutexW.restype = wintypes.HANDLE
            kernel32.GetLastError.argtypes = []
            kernel32.GetLastError.restype = wintypes.DWORD
            kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
            kernel32.CloseHandle.restype = wintypes.BOOL
            kernel32.SetThreadExecutionState.argtypes = [wintypes.DWORD]
            kernel32.SetThreadExecutionState.restype = wintypes.DWORD

            if dwmapi is not None:
                dwmapi.DwmEnableBlurBehindWindow.argtypes = [wintypes.HWND, ctypes.c_void_p]
                dwmapi.DwmEnableBlurBehindWindow.restype = ctypes.c_long

            _SIGNATURES_CONFIGURED = True
        except Exception:
            pass


def _set_window_long_ptr(user32: Any, hwnd: int, index: int, value: int) -> None:
    _configure_win32_signatures()
    if ctypes.sizeof(ctypes.c_void_p) == 8:
        user32.SetWindowLongPtrW(wintypes.HWND(hwnd), index, value)
    else:
        user32.SetWindowLongW(wintypes.HWND(hwnd), index, value)


def _get_window_long_ptr(user32: Any, hwnd: int, index: int) -> int:
    _configure_win32_signatures()
    if ctypes.sizeof(ctypes.c_void_p) == 8:
        return int(user32.GetWindowLongPtrW(wintypes.HWND(hwnd), index))
    return int(user32.GetWindowLongW(wintypes.HWND(hwnd), index))


def create_single_instance_mutex_win32(name: str = "Local\\AuraStageSingleInstance") -> Tuple[Optional[int], bool]:
    """Create/acquire a named Win32 mutex.

    Returns ``(handle, already_exists)``. Keep ``handle`` alive for the
    process lifetime to preserve the mutex.
    """
    if not _is_windows():
        return None, False
    _configure_win32_signatures()
    try:
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.CreateMutexW(None, False, name)
        already_exists = int(kernel32.GetLastError()) == ERROR_ALREADY_EXISTS
        return int(handle) if handle else None, already_exists
    except Exception:
        return None, False


def enable_dpi_awareness_win32() -> None:
    """Enable per-monitor DPI awareness (v2 fallback to v1) on Windows."""
    if not _is_windows():
        return
    _configure_win32_signatures()
    try:
        user32 = ctypes.windll.user32
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 == -4
        if hasattr(user32, "SetProcessDpiAwarenessContext"):
            if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4 & 0xFFFFFFFF if ctypes.sizeof(ctypes.c_void_p) == 4 else -4 & 0xFFFFFFFFFFFFFFFF)):
                return
    except Exception:
        pass
    try:
        shcore = ctypes.windll.shcore
        # PROCESS_PER_MONITOR_DPI_AWARE = 2
        shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def normalize_monitor_info(
    name: str,
    x: int,
    y: int,
    width: int,
    height: int,
    *,
    primary: bool = False,
    scale_factor: float = 1.0,
) -> Dict[str, Any]:
    """Build monitor dictionary exposing both Linux (`w`/`h`) and Win32 (`width`/`height`) keys."""
    w = max(1, int(width))
    h = max(1, int(height))
    return {
        "name": name,
        "x": int(x),
        "y": int(y),
        "w": w,
        "h": h,
        "width": w,
        "height": h,
        "primary": bool(primary),
        "scale_factor": float(scale_factor),
    }


def enum_monitors_win32() -> list[Dict[str, Any]]:
    """Enumerate attached monitors via EnumDisplayMonitors on Windows."""
    if not _is_windows():
        return []
    _configure_win32_signatures()

    class RECT(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    class MONITORINFOEXW(ctypes.Structure):
        _fields_ = [
            ("cbSize", ctypes.c_uint),
            ("rcMonitor", RECT),
            ("rcWork", RECT),
            ("dwFlags", ctypes.c_uint),
            ("szDevice", ctypes.c_wchar * 32),
        ]

    user32 = ctypes.windll.user32
    shcore = getattr(ctypes.windll, "shcore", None)
    monitors: list[Dict[str, Any]] = []

    MONITORENUMPROC = ctypes.WINFUNCTYPE(
        ctypes.c_int,
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.POINTER(RECT),
        ctypes.c_ssize_t,
    )

    def _callback(hmonitor: int, _hdc: int, _lprect: Any, _lparam: int) -> int:
        info = MONITORINFOEXW()
        info.cbSize = ctypes.sizeof(MONITORINFOEXW)
        if not user32.GetMonitorInfoW(ctypes.c_void_p(hmonitor), ctypes.byref(info)):
            return 1

        rc = info.rcMonitor
        width = max(1, int(rc.right - rc.left))
        height = max(1, int(rc.bottom - rc.top))
        name = (info.szDevice or f"DISPLAY-{len(monitors) + 1}").strip("\x00")
        if name.startswith("\\\\.\\"):
            name = name[4:]

        scale = 1.0
        if shcore is not None and hasattr(shcore, "GetDpiForMonitor"):
            dpi_x = ctypes.c_uint(96)
            dpi_y = ctypes.c_uint(96)
            try:
                # MDT_EFFECTIVE_DPI = 0
                if shcore.GetDpiForMonitor(
                    ctypes.c_void_p(hmonitor), 0, ctypes.byref(dpi_x), ctypes.byref(dpi_y)
                ) == 0 and dpi_x.value > 0:
                    scale = round(float(dpi_x.value) / 96.0, 2)
            except Exception:
                scale = 1.0

        monitors.append(
            normalize_monitor_info(
                name,
                int(rc.left),
                int(rc.top),
                width,
                height,
                primary=bool(info.dwFlags & 1),
                scale_factor=scale,
            )
        )
        return 1

    cb = MONITORENUMPROC(_callback)
    user32.EnumDisplayMonitors(None, None, ctypes.cast(cb, ctypes.c_void_p), 0)
    monitors.sort(key=lambda m: (not m["primary"], m["x"], m["y"]))
    return monitors


def apply_transparency_key_win32(
    hwnd: int,
    native_form: Any = None,
    *,
    color_key: int = TRANSPARENT_COLOR_KEY,
) -> bool:
    """Switch a click-through WebView2 overlay from DWM blur-behind to LWA_COLORKEY.

    Uses `TRANSPARENT_COLOR_KEY` (`0x00010001`, `#010001`) purely via Win32
    `SetLayeredWindowAttributes` + `DwmEnableBlurBehindWindow(fEnable=False)`.
    Crucially avoids mutating `.NET` `AllowTransparency`/`TransparencyKey` at
    runtime, which would call `Control.RecreateHandle()` and destroy the live
    WebView2 HWND.
    """
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    try:
        class _DWM_BLURBEHIND(ctypes.Structure):
            _fields_ = [
                ("dwFlags", ctypes.c_uint),
                ("fEnable", ctypes.c_int),
                ("hRgnBlur", ctypes.c_void_p),
                ("fTransitionOnMaximized", ctypes.c_int),
            ]

        dwmapi = getattr(ctypes.windll, "dwmapi", None)
        if dwmapi is not None:
            bb = _DWM_BLURBEHIND(dwFlags=DWM_BB_ENABLE, fEnable=0, hRgnBlur=None, fTransitionOnMaximized=0)
            dwmapi.DwmEnableBlurBehindWindow(wintypes.HWND(hwnd), ctypes.byref(bb))

        user32 = ctypes.windll.user32
        current = _get_window_long_ptr(user32, hwnd, GWL_EXSTYLE)
        _set_window_long_ptr(user32, hwnd, GWL_EXSTYLE, current | WS_EX_LAYERED)
        user32.SetLayeredWindowAttributes(wintypes.HWND(hwnd), color_key, 0, LWA_COLORKEY)
        return True
    except Exception:
        return False


def set_window_round_rect_region_win32(
    hwnd: int, x: int, y: int, width: int, height: int, radius: int
) -> bool:
    """Clip a Win32 HWND cleanly to a rounded rectangle via SetWindowRgn."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    try:
        w = max(1, int(width))
        h = max(1, int(height))
        x1 = max(0, int(x))
        y1 = max(0, int(y))
        x2 = x1 + w
        y2 = y1 + h
        dia = max(0, min(int(radius) * 2, min(w, h)))
        hrgn = ctypes.windll.gdi32.CreateRoundRectRgn(x1, y1, x2 + 1, y2 + 1, dia, dia)
        if not hrgn:
            return False
        if not ctypes.windll.user32.SetWindowRgn(wintypes.HWND(hwnd), hrgn, True):
            ctypes.windll.gdi32.DeleteObject(hrgn)
            return False
        return True
    except Exception:
        return False


def clear_window_region_win32(hwnd: int) -> bool:
    """Reset any SetWindowRgn clipping on a Win32 HWND."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    try:
        return bool(ctypes.windll.user32.SetWindowRgn(wintypes.HWND(hwnd), None, True))
    except Exception:
        return False


def apply_click_through_win32(
    hwnd: int,
    click_through: bool,
    *,
    no_activate: bool = True,
    tool_window: bool = True,
    use_color_key: bool = True,
    color_key: int = TRANSPARENT_COLOR_KEY,
) -> bool:
    """Toggle WS_EX_TRANSPARENT (click-through) on a Win32 HWND."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    try:
        user32 = ctypes.windll.user32
        current = _get_window_long_ptr(user32, hwnd, GWL_EXSTYLE)
        had_layered = bool(current & WS_EX_LAYERED)
        updated = compute_click_through_ex_style(
            current,
            click_through,
            no_activate=no_activate,
            tool_window=tool_window,
            use_color_key=use_color_key or had_layered,
        )
        _set_window_long_ptr(user32, hwnd, GWL_EXSTYLE, updated)
        # Preserve pywebview's native TransparencyKey when WS_EX_LAYERED was already active.
        if not had_layered and (click_through or use_color_key):
            user32.SetLayeredWindowAttributes(wintypes.HWND(hwnd), color_key, 0, LWA_COLORKEY)
        user32.SetWindowPos(
            wintypes.HWND(hwnd),
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        )
        return True
    except Exception:
        return False


def _find_desktop_host_hwnd(user32: Any) -> Optional[int]:
    """Return the lowest desktop icon/wallpaper host HWND (`Progman` or `WorkerW`)."""
    progman = user32.FindWindowW("Progman", None)
    worker = user32.FindWindowExW(None, None, "WorkerW", None)
    while worker:
        if user32.FindWindowExW(worker, None, "SHELLDLL_DefView", None):
            return int(worker)
        worker = user32.FindWindowExW(None, worker, "WorkerW", None)
    return int(progman) if progman else None


def lower_above_desktop_win32(hwnd: int) -> bool:
    """Place Stage window just above the Windows desktop shell (not behind wallpaper)."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    try:
        user32 = ctypes.windll.user32
        desktop_hwnd = _find_desktop_host_hwnd(user32)
        insert_after: Any = None
        if desktop_hwnd:
            prev_hwnd = user32.GetWindow(wintypes.HWND(desktop_hwnd), GW_HWNDPREV)
            if prev_hwnd and int(prev_hwnd) == int(hwnd):
                prev_hwnd = user32.GetWindow(prev_hwnd, GW_HWNDPREV)
            if prev_hwnd:
                insert_after = prev_hwnd
        if insert_after is None:
            insert_after = wintypes.HWND(HWND_BOTTOM)
        return bool(
            user32.SetWindowPos(
                wintypes.HWND(hwnd),
                insert_after,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            )
        )
    except Exception:
        return False


def set_window_zorder_win32(hwnd: int, role: str) -> bool:
    """Place a Win32 HWND at top ('top'), stage ('stage'), bottom ('bottom'), or normal."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    if role in ("stage", "bottom"):
        return lower_above_desktop_win32(hwnd)
    insert_after = {
        "top": HWND_TOPMOST,
        "normal": HWND_NOTOPMOST,
    }.get(role, HWND_NOTOPMOST)
    try:
        ctypes.windll.user32.SetWindowPos(
            wintypes.HWND(hwnd),
            wintypes.HWND(insert_after),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        )
        return True
    except Exception:
        return False


def move_resize_hwnd_win32(
    hwnd: int,
    x: int,
    y: int,
    width: Optional[int] = None,
    height: Optional[int] = None,
) -> bool:
    """Move and optionally resize a Win32 HWND without changing Z-order or focus."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    flags = SWP_NOZORDER | SWP_NOACTIVATE
    w = 0
    h = 0
    if width is None or height is None:
        flags |= SWP_NOSIZE
    else:
        w = max(1, int(width))
        h = max(1, int(height))
    try:
        return bool(
            ctypes.windll.user32.SetWindowPos(
                wintypes.HWND(hwnd),
                None,
                int(x),
                int(y),
                w,
                h,
                flags,
            )
        )
    except Exception:
        return False


def show_window_win32(hwnd: int, visible: bool, *, no_activate: bool = True) -> bool:
    """Show or hide a Win32 HWND without stealing focus by default."""
    if not _is_windows() or not hwnd:
        return False
    _configure_win32_signatures()
    cmd = (SW_SHOWNOACTIVATE if no_activate else SW_SHOW) if visible else SW_HIDE
    try:
        return bool(ctypes.windll.user32.ShowWindow(wintypes.HWND(hwnd), cmd))
    except Exception:
        return False


def get_hwnd_rect_win32(hwnd: int) -> Optional[Tuple[int, int, int, int]]:
    """Return (x, y, width, height) for a Win32 HWND, or None if unavailable."""
    if not _is_windows() or not hwnd:
        return None
    _configure_win32_signatures()

    class RECT(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    rect = RECT()
    try:
        if not ctypes.windll.user32.GetWindowRect(wintypes.HWND(hwnd), ctypes.byref(rect)):
            return None
        return (
            int(rect.left),
            int(rect.top),
            max(1, int(rect.right - rect.left)),
            max(1, int(rect.bottom - rect.top)),
        )
    except Exception:
        return None


def get_hwnd_pos_win32(hwnd: int) -> Optional[Tuple[int, int]]:
    rect = get_hwnd_rect_win32(hwnd)
    if rect is None:
        return None
    return (rect[0], rect[1])


def get_cursor_pos_win32() -> Optional[Tuple[int, int]]:
    if not _is_windows():
        return None
    _configure_win32_signatures()

    class POINT(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

    pt = POINT()
    try:
        if ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
            return (int(pt.x), int(pt.y))
    except Exception:
        pass
    return None


def is_left_button_down_win32() -> bool:
    if not _is_windows():
        return False
    _configure_win32_signatures()
    try:
        return bool(ctypes.windll.user32.GetAsyncKeyState(VK_LBUTTON) & 0x8000)
    except Exception:
        return False


def is_windows_screen_locked() -> bool:
    """Return True when the Windows input desktop is unavailable (locked/UAC)."""
    if not _is_windows():
        return False
    _configure_win32_signatures()
    try:
        user32 = ctypes.windll.user32
        hdesk = user32.OpenInputDesktop(0, False, DESKTOP_SWITCHDESKTOP)
        if not hdesk:
            return True
        user32.CloseDesktop(hdesk)
        return False
    except Exception:
        return False


def is_monitor_fullscreen_win32(
    mon_rect: Tuple[int, int, int, int],
    own_hwnds: Optional[Set[int]] = None,
) -> bool:
    """Return True if a non-AuraStage visible foreground app covers `mon_rect`."""
    if not _is_windows():
        return False
    _configure_win32_signatures()
    try:
        user32 = ctypes.windll.user32
        fg = user32.GetForegroundWindow()
        if not fg:
            return False
        fg_int = int(fg)
        if own_hwnds and fg_int in own_hwnds:
            return False
        if not user32.IsWindowVisible(wintypes.HWND(fg_int)):
            return False
        cls_buf = ctypes.create_unicode_buffer(128)
        if user32.GetClassNameW(wintypes.HWND(fg_int), cls_buf, 128):
            if cls_buf.value in _SHELL_WINDOW_CLASSES:
                return False
        win_rect = get_hwnd_rect_win32(fg_int)
        if win_rect is None:
            return False
        x, y, w, h = win_rect
        return rect_covers_monitor((x, y, x + w, y + h), mon_rect)
    except Exception:
        return False


class Win32ScreenAwakeBackend:
    """Screen-awake backend compatible with `compositor.ScreenAwakeController`."""

    def inhibit(self, app_name: str, reason: str) -> int:
        if not _is_windows():
            return 1
        _configure_win32_signatures()
        try:
            ctypes.windll.kernel32.SetThreadExecutionState(
                ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
            )
            return 1
        except Exception:
            return 0

    def uninhibit(self, cookie: int) -> None:
        if not _is_windows() or not cookie:
            return
        _configure_win32_signatures()
        try:
            ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS)
        except Exception:
            pass


class Win32DragController:
    """125 Hz pointer-tracking drag/resize controller for Win32 borderless overlays."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._token = 0

    def cancel(self) -> None:
        with self._lock:
            self._token += 1

    def start_move(
        self,
        hwnd: int,
        *,
        clamp_fn: Optional[Callable[[int, int, int, int], Tuple[int, int]]] = None,
        on_update: Optional[Callable[[int, int], None]] = None,
        on_finish: Optional[Callable[[int, int], None]] = None,
    ) -> bool:
        """Start tracking left-button cursor deltas to reposition `hwnd`."""
        rect = get_hwnd_rect_win32(hwnd)
        cursor = get_cursor_pos_win32()
        if rect is None or cursor is None:
            return False

        orig_x, orig_y, orig_w, orig_h = rect
        start_cx, start_cy = cursor

        with self._lock:
            self._token += 1
            my_token = self._token

        def _loop() -> None:
            cur_x, cur_y = orig_x, orig_y
            while True:
                with self._lock:
                    if my_token != self._token:
                        return
                if not is_left_button_down_win32():
                    break
                pos = get_cursor_pos_win32()
                if pos is not None:
                    nx = orig_x + (pos[0] - start_cx)
                    ny = orig_y + (pos[1] - start_cy)
                    if clamp_fn is not None:
                        nx, ny = clamp_fn(nx, ny, orig_w, orig_h)
                    if nx != cur_x or ny != cur_y:
                        cur_x, cur_y = nx, ny
                        move_resize_hwnd_win32(hwnd, cur_x, cur_y)
                        if on_update is not None:
                            try:
                                on_update(cur_x, cur_y)
                            except Exception:
                                pass
                time.sleep(0.008)

            if on_finish is not None:
                try:
                    on_finish(cur_x, cur_y)
                except Exception:
                    pass

        threading.Thread(target=_loop, daemon=True, name="aurastage-win32-drag").start()
        return True

    def start_resize(
        self,
        hwnd: int,
        edge: str,
        bounds_rect: Tuple[int, int, int, int],
        *,
        min_w: int = 300,
        min_h: int = 160,
        on_update: Optional[Callable[[int, int, int, int], None]] = None,
        on_finish: Optional[Callable[[int, int, int, int], None]] = None,
    ) -> bool:
        """Track cursor deltas to resize an overlay window from one of 8 edges."""
        from ui.bridge_server import compute_resized_rect

        rect = get_hwnd_rect_win32(hwnd)
        cursor = get_cursor_pos_win32()
        if rect is None or cursor is None:
            return False

        orig_x, orig_y, orig_w, orig_h = rect
        bx, by, bw, bh = bounds_rect
        rel_orig_x = orig_x - bx
        rel_orig_y = orig_y - by
        start_cx, start_cy = cursor

        with self._lock:
            self._token += 1
            my_token = self._token

        def _loop() -> None:
            cur_rect = (orig_x, orig_y, orig_w, orig_h)
            while True:
                with self._lock:
                    if my_token != self._token:
                        return
                if not is_left_button_down_win32():
                    break
                pos = get_cursor_pos_win32()
                if pos is not None:
                    dx = pos[0] - start_cx
                    dy = pos[1] - start_cy
                    rx, ry, rw, rh = compute_resized_rect(
                        rel_orig_x,
                        rel_orig_y,
                        orig_w,
                        orig_h,
                        edge,
                        dx,
                        dy,
                        bw,
                        bh,
                        min_w=min_w,
                        min_h=min_h,
                    )
                    abs_rect = (bx + rx, by + ry, rw, rh)
                    if abs_rect != cur_rect:
                        cur_rect = abs_rect
                        move_resize_hwnd_win32(hwnd, *cur_rect)
                        if on_update is not None:
                            try:
                                on_update(*cur_rect)
                            except Exception:
                                pass
                time.sleep(0.008)

            if on_finish is not None:
                try:
                    on_finish(*cur_rect)
                except Exception:
                    pass

        threading.Thread(target=_loop, daemon=True, name="aurastage-win32-resize").start()
        return True
