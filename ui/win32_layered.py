"""Shared Win32 UpdateLayeredWindow (ULW_ALPHA) 32-bit DIB utilities."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import sys
from typing import Any, Dict, Optional

WS_POPUP = 0x80000000
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_TOPMOST = 0x00000008
WS_EX_NOACTIVATE = 0x08000000

SW_HIDE = 0
SW_SHOWNOACTIVATE = 4
HWND_TOPMOST = -1
SWP_NOACTIVATE = 0x0010
SWP_SHOWWINDOW = 0x0040
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002

PM_REMOVE = 0x0001
DIB_RGB_COLORS = 0
BI_RGB = 0
AC_SRC_OVER = 0x00
AC_SRC_ALPHA = 0x01
ULW_ALPHA = 0x00000002


class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class SIZE(ctypes.Structure):
    _fields_ = [("cx", ctypes.c_long), ("cy", ctypes.c_long)]


class BLENDFUNCTION(ctypes.Structure):
    _fields_ = [
        ("BlendOp", ctypes.c_ubyte),
        ("BlendFlags", ctypes.c_ubyte),
        ("SourceConstantAlpha", ctypes.c_ubyte),
        ("AlphaFormat", ctypes.c_ubyte),
    ]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", ctypes.c_long),
        ("biHeight", ctypes.c_long),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", ctypes.c_long),
        ("biYPelsPerMeter", ctypes.c_long),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


class MSG(ctypes.Structure):
    _fields_ = [
        ("hwnd", wintypes.HWND),
        ("message", wintypes.UINT),
        ("wParam", wintypes.WPARAM),
        ("lParam", wintypes.LPARAM),
        ("time", wintypes.DWORD),
        ("pt", POINT),
    ]


def pil_rgba_to_premultiplied_bgra(img: Any) -> bytes:
    """Convert a Pillow RGBA Image into premultiplied 32-bit BGRA bytes for UpdateLayeredWindow."""
    from PIL import Image, ImageChops  # type: ignore

    rgba = img if img.mode == "RGBA" else img.convert("RGBA")
    r_ch, g_ch, b_ch, a_ch = rgba.split()
    rgb = Image.merge("RGB", (r_ch, g_ch, b_ch))
    premult = ImageChops.multiply(rgb, a_ch.convert("RGB"))
    pr, pg, pb = premult.split()
    return Image.merge("RGBA", (pb, pg, pr, a_ch)).tobytes()


def configure_layered_win32_apis() -> Any:
    """Configure 64-bit safe ctypes signatures for UpdateLayeredWindow + DIB APIs."""
    if sys.platform != "win32":
        return None
    user32 = ctypes.windll.user32
    gdi32 = ctypes.windll.gdi32
    kernel32 = ctypes.windll.kernel32

    user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    user32.DefWindowProcW.restype = ctypes.c_ssize_t
    user32.CreateWindowExW.argtypes = [
        wintypes.DWORD,
        wintypes.LPCWSTR,
        wintypes.LPCWSTR,
        wintypes.DWORD,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.HWND,
        wintypes.HMENU,
        wintypes.HINSTANCE,
        wintypes.LPVOID,
    ]
    user32.CreateWindowExW.restype = wintypes.HWND
    user32.DestroyWindow.argtypes = [wintypes.HWND]
    user32.DestroyWindow.restype = wintypes.BOOL
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.ShowWindow.restype = wintypes.BOOL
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
    user32.PeekMessageW.argtypes = [ctypes.c_void_p, wintypes.HWND, wintypes.UINT, wintypes.UINT, wintypes.UINT]
    user32.PeekMessageW.restype = wintypes.BOOL
    user32.UpdateLayeredWindow.argtypes = [
        wintypes.HWND,
        wintypes.HDC,
        ctypes.c_void_p,
        ctypes.c_void_p,
        wintypes.HDC,
        ctypes.c_void_p,
        wintypes.COLORREF,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    user32.UpdateLayeredWindow.restype = wintypes.BOOL

    gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    gdi32.CreateCompatibleDC.restype = wintypes.HDC
    gdi32.DeleteDC.argtypes = [wintypes.HDC]
    gdi32.DeleteDC.restype = wintypes.BOOL
    gdi32.CreateDIBSection.argtypes = [
        wintypes.HDC,
        ctypes.c_void_p,
        wintypes.UINT,
        ctypes.POINTER(ctypes.c_void_p),
        wintypes.HANDLE,
        wintypes.DWORD,
    ]
    gdi32.CreateDIBSection.restype = wintypes.HBITMAP
    gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    gdi32.SelectObject.restype = wintypes.HGDIOBJ
    gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    gdi32.DeleteObject.restype = wintypes.BOOL
    return (user32, gdi32, kernel32)


def ensure_dib_surface(gdi32: Any, entry: Dict[str, Any], w: int, h: int) -> bool:
    """Allocate or reuse a top-down 32-bit DIB section matching `(w, h)`."""
    if entry.get("w") == w and entry.get("h") == h and entry.get("dc") and entry.get("hbmp") and entry.get("bits"):
        return True
    if entry.get("dc") and entry.get("old_bmp"):
        gdi32.SelectObject(entry["dc"], entry["old_bmp"])
    if entry.get("hbmp"):
        gdi32.DeleteObject(entry["hbmp"])
        entry["hbmp"] = None
    if not entry.get("dc"):
        entry["dc"] = gdi32.CreateCompatibleDC(None)
    bmi = BITMAPINFOHEADER(
        biSize=ctypes.sizeof(BITMAPINFOHEADER),
        biWidth=w,
        biHeight=-h,
        biPlanes=1,
        biBitCount=32,
        biCompression=BI_RGB,
        biSizeImage=w * h * 4,
        biXPelsPerMeter=0,
        biYPelsPerMeter=0,
        biClrUsed=0,
        biClrImportant=0,
    )
    bits = ctypes.c_void_p()
    hbmp = gdi32.CreateDIBSection(entry["dc"], ctypes.byref(bmi), DIB_RGB_COLORS, ctypes.byref(bits), None, 0)
    if not hbmp or not bits.value:
        return False
    entry["hbmp"] = hbmp
    entry["old_bmp"] = gdi32.SelectObject(entry["dc"], hbmp)
    entry["bits"] = bits
    entry["w"] = w
    entry["h"] = h
    return True


def free_dib_surface(gdi32: Any, entry: Dict[str, Any]) -> None:
    """Release GDI DC/HBITMAP resources held by a layered surface dict."""
    if entry.get("dc") and entry.get("old_bmp"):
        gdi32.SelectObject(entry["dc"], entry["old_bmp"])
    if entry.get("hbmp"):
        gdi32.DeleteObject(entry["hbmp"])
    if entry.get("dc"):
        gdi32.DeleteDC(entry["dc"])


def blit_layered_bgra(
    user32: Any,
    entry: Dict[str, Any],
    x: int,
    y: int,
    w: int,
    h: int,
    bgra: bytes,
    *,
    topmost: bool = True,
) -> None:
    """Copy `bgra` into the DIB and present it via UpdateLayeredWindow."""
    ctypes.memmove(entry["bits"].value, bgra, len(bgra))
    pt_dst = POINT(int(x), int(y))
    sz = SIZE(int(w), int(h))
    pt_src = POINT(0, 0)
    blend = BLENDFUNCTION(AC_SRC_OVER, 0, 255, AC_SRC_ALPHA)
    user32.UpdateLayeredWindow(
        wintypes.HWND(entry["hwnd"]),
        None,
        ctypes.byref(pt_dst),
        ctypes.byref(sz),
        entry["dc"],
        ctypes.byref(pt_src),
        0,
        ctypes.byref(blend),
        ULW_ALPHA,
    )
    if not entry.get("visible"):
        entry["visible"] = True
        user32.ShowWindow(wintypes.HWND(entry["hwnd"]), SW_SHOWNOACTIVATE)
    if topmost:
        user32.SetWindowPos(
            wintypes.HWND(entry["hwnd"]),
            wintypes.HWND(HWND_TOPMOST),
            int(x),
            int(y),
            int(w),
            int(h),
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        )
