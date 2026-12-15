"""Live desktop backdrop capture & frosted Liquid Glass blur compositor.

Samples the region behind the floating Now Playing widget on X11 (desktop
wallpaper + overlapping mapped windows below the widget) and produces a
smoothly blurred, vibrancy-boosted backdrop image for true frosted Liquid Glass
rendering inside transparent GTK/WebKit windows.
"""

from __future__ import annotations

import ctypes
import hashlib
import io
import os
import subprocess
import threading
import time
import urllib.parse
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    from PIL import Image, ImageEnhance, ImageFilter
except ImportError:  # pragma: no cover - optional when headless
    Image = None  # type: ignore[assignment]
    ImageEnhance = None  # type: ignore[assignment]
    ImageFilter = None  # type: ignore[assignment]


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


class _XImage(ctypes.Structure):
    _fields_ = [
        ("width", ctypes.c_int),
        ("height", ctypes.c_int),
        ("xoffset", ctypes.c_int),
        ("format", ctypes.c_int),
        ("data", ctypes.c_void_p),
        ("byte_order", ctypes.c_int),
        ("bitmap_unit", ctypes.c_int),
        ("bitmap_bit_order", ctypes.c_int),
        ("bitmap_pad", ctypes.c_int),
        ("depth", ctypes.c_int),
        ("bytes_per_line", ctypes.c_int),
        ("bits_per_pixel", ctypes.c_int),
        ("red_mask", ctypes.c_ulong),
        ("green_mask", ctypes.c_ulong),
        ("blue_mask", ctypes.c_ulong),
        ("obdata", ctypes.c_void_p),
    ]


_XErrorHandlerType = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)


def _noop_x_error_handler(_disp: Any, _err: Any) -> int:
    return 0


_NOOP_HANDLER_REF = _XErrorHandlerType(_noop_x_error_handler)


def _read_gnome_wallpaper_path() -> Optional[str]:
    """Resolve the active GNOME desktop wallpaper file path from gsettings."""
    scheme = ""
    try:
        scheme = subprocess.check_output(
            ["gsettings", "get", "org.gnome.desktop.interface", "color-scheme"],
            text=True,
            timeout=1.0,
            stderr=subprocess.DEVNULL,
        ).strip().strip("'\"")
    except Exception:
        pass

    keys = ["picture-uri-dark", "picture-uri"] if "dark" in scheme.lower() else ["picture-uri", "picture-uri-dark"]
    for key in keys:
        try:
            raw = subprocess.check_output(
                ["gsettings", "get", "org.gnome.desktop.background", key],
                text=True,
                timeout=1.0,
                stderr=subprocess.DEVNULL,
            ).strip().strip("'\"")
            if raw.startswith("file://"):
                path = urllib.parse.unquote(raw[len("file://") :])
            else:
                path = raw
            if path and os.path.isfile(path):
                return path
        except Exception:
            continue
    return None


def _cover_resize(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Scale and center-crop `img` to fill `(target_w, target_h)` (GNOME zoom mode)."""
    sw, sh = img.size
    if sw <= 0 or sh <= 0 or target_w <= 0 or target_h <= 0:
        return img.resize((max(1, target_w), max(1, target_h)), Image.Resampling.BILINEAR)
    scale = max(target_w / sw, target_h / sh)
    nw = max(1, int(round(sw * scale)))
    nh = max(1, int(round(sh * scale)))
    resized = img.resize((nw, nh), Image.Resampling.BILINEAR)
    left = max(0, (nw - target_w) // 2)
    top = max(0, (nh - target_h) // 2)
    return resized.crop((left, top, left + target_w, top + target_h))


def apply_liquid_glass_blur(
    region: Image.Image,
    blur_radius: float = 20.0,
    saturation: float = 1.48,
    brightness: float = 1.0,
) -> Image.Image:
    """Apply fast downsampled Gaussian blur + vibrancy boost matching Liquid Glass."""
    w, h = region.size
    if w <= 0 or h <= 0:
        return region
    rgb = region.convert("RGB")
    scale = 4
    sw = max(8, w // scale)
    sh = max(8, h // scale)
    down = rgb.resize((sw, sh), Image.Resampling.BILINEAR)
    blurred = down.filter(ImageFilter.GaussianBlur(radius=max(1.0, blur_radius / scale)))
    if saturation != 1.0:
        blurred = ImageEnhance.Color(blurred).enhance(saturation)
    if brightness != 1.0:
        blurred = ImageEnhance.Brightness(blurred).enhance(brightness)
    return blurred.resize((w, h), Image.Resampling.BICUBIC)


class DesktopBackdropCapturer:
    """Captures and blurs the desktop region beneath the floating widget on X11."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._x11 = None
        self._xcomp = None
        self._disp = None
        self._root = 0
        self._atom_stacking = 0
        self._atom_win_type = 0
        self._atom_desktop_type = 0
        self._atom_state = 0
        self._atom_hidden_state = 0
        self._init_x11()

        self._wp_path: Optional[str] = None
        self._wp_checked_ts: float = 0.0
        self._wp_source: Optional[Image.Image] = None
        self._wp_by_size: Dict[Tuple[int, int], Image.Image] = {}

        self._last_hash: Optional[bytes] = None
        self._last_rect: Optional[Tuple[int, int, int, int]] = None
        self._cached_jpeg: Optional[bytes] = None
        self._cached_raw_jpeg: Optional[bytes] = None
        self._cached_raw_image: Optional[Image.Image] = None
        self._version: int = 0

        self._screen_hash: Optional[bytes] = None
        self._screen_rect: Optional[Tuple[int, int, int, int]] = None
        self._screen_jpeg: Optional[bytes] = None
        self._screen_version: int = 0
        self._last_win_pos: Tuple[int, int] = (0, 0)

    def _init_x11(self) -> None:
        try:
            x11 = ctypes.CDLL("libX11.so.6")
            xcomp = ctypes.CDLL("libXcomposite.so.1")
            x11.XInitThreads()
            x11.XSetErrorHandler(_NOOP_HANDLER_REF)

            x11.XOpenDisplay.restype = ctypes.c_void_p
            x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
            x11.XCloseDisplay.restype = ctypes.c_int
            x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
            x11.XDefaultRootWindow.restype = ctypes.c_ulong
            x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
            x11.XInternAtom.restype = ctypes.c_ulong
            x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
            x11.XGetWindowProperty.restype = ctypes.c_int
            x11.XGetWindowProperty.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong,
                ctypes.c_long, ctypes.c_long, ctypes.c_int, ctypes.c_ulong,
                ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
            ]
            x11.XFree.argtypes = [ctypes.c_void_p]
            x11.XGetWindowAttributes.restype = ctypes.c_int
            x11.XGetWindowAttributes.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(_XWinAttrs)]
            x11.XTranslateCoordinates.restype = ctypes.c_int
            x11.XTranslateCoordinates.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong,
                ctypes.c_int, ctypes.c_int,
                ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_ulong),
            ]
            x11.XGetImage.restype = ctypes.POINTER(_XImage)
            x11.XGetImage.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong,
                ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint,
                ctypes.c_ulong, ctypes.c_int,
            ]
            x11.XDestroyImage.argtypes = [ctypes.c_void_p]
            x11.XFreePixmap.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            xcomp.XCompositeNameWindowPixmap.restype = ctypes.c_ulong
            xcomp.XCompositeNameWindowPixmap.argtypes = [ctypes.c_void_p, ctypes.c_ulong]

            disp = x11.XOpenDisplay(None)
            if not disp:
                return
            self._x11 = x11
            self._xcomp = xcomp
            self._disp = disp
            self._root = x11.XDefaultRootWindow(disp)
            self._atom_stacking = x11.XInternAtom(disp, b"_NET_CLIENT_LIST_STACKING", False)
            self._atom_win_type = x11.XInternAtom(disp, b"_NET_WM_WINDOW_TYPE", False)
            self._atom_desktop_type = x11.XInternAtom(disp, b"_NET_WM_WINDOW_TYPE_DESKTOP", False)
            self._atom_state = x11.XInternAtom(disp, b"_NET_WM_STATE", False)
            self._atom_hidden_state = x11.XInternAtom(disp, b"_NET_WM_STATE_HIDDEN", False)
        except Exception:
            self._disp = None

    def close(self) -> None:
        with self._lock:
            if self._disp and self._x11:
                try:
                    self._x11.XCloseDisplay(self._disp)
                except Exception:
                    pass
                self._disp = None

    def _get_atom_list_prop(self, wid: int, prop_atom: int) -> List[int]:
        if not (self._disp and self._x11 and prop_atom):
            return []
        actual_type = ctypes.c_ulong()
        actual_fmt = ctypes.c_int()
        nitems = ctypes.c_ulong()
        bytes_after = ctypes.c_ulong()
        prop_ptr = ctypes.c_void_p()
        res = self._x11.XGetWindowProperty(
            self._disp,
            ctypes.c_ulong(wid),
            ctypes.c_ulong(prop_atom),
            0,
            4096,
            False,
            0,  # AnyPropertyType
            ctypes.byref(actual_type),
            ctypes.byref(actual_fmt),
            ctypes.byref(nitems),
            ctypes.byref(bytes_after),
            ctypes.byref(prop_ptr),
        )
        if res != 0 or not prop_ptr.value:
            return []
        try:
            count = int(nitems.value)
            arr = (ctypes.c_ulong * count).from_address(prop_ptr.value)
            return [int(arr[i]) for i in range(count)]
        finally:
            self._x11.XFree(prop_ptr)

    def _get_wallpaper_crop(
        self,
        rx: int,
        ry: int,
        rw: int,
        rh: int,
        monitors: Sequence[Dict[str, Any]],
    ) -> Image.Image:
        now = time.monotonic()
        if now - self._wp_checked_ts > 10.0:
            self._wp_checked_ts = now
            new_path = _read_gnome_wallpaper_path()
            if new_path != self._wp_path:
                self._wp_path = new_path
                self._wp_by_size.clear()
                try:
                    self._wp_source = Image.open(new_path).convert("RGB") if new_path else None
                except Exception:
                    self._wp_source = None

        base = Image.new("RGBA", (rw, rh), (18, 22, 30, 255))
        if self._wp_source is None:
            return base

        mon_list = list(monitors or []) or [{"x": 0, "y": 0, "w": 1920, "h": 1080}]
        for mon in mon_list:
            mx, my = int(mon.get("x", 0)), int(mon.get("y", 0))
            mw, mh = max(1, int(mon.get("w", 1920))), max(1, int(mon.get("h", 1080)))
            ix0 = max(rx, mx)
            iy0 = max(ry, my)
            ix1 = min(rx + rw, mx + mw)
            iy1 = min(ry + rh, my + mh)
            if ix1 <= ix0 or iy1 <= iy0:
                continue
            cached = self._wp_by_size.get((mw, mh))
            if cached is None:
                cached = _cover_resize(self._wp_source, mw, mh).convert("RGBA")
                self._wp_by_size[(mw, mh)] = cached
            patch = cached.crop((ix0 - mx, iy0 - my, ix1 - mx, iy1 - my))
            base.paste(patch, (ix0 - rx, iy0 - ry))
        return base

    def _capture_x11_window_patch(
        self,
        wid: int,
        src_x: int,
        src_y: int,
        w: int,
        h: int,
    ) -> Optional[Image.Image]:
        if not (self._disp and self._x11 and self._xcomp and w > 0 and h > 0):
            return None
        pm = self._xcomp.XCompositeNameWindowPixmap(self._disp, ctypes.c_ulong(wid))
        if not pm:
            return None
        ximg = None
        try:
            ximg = self._x11.XGetImage(
                self._disp,
                ctypes.c_ulong(pm),
                int(src_x),
                int(src_y),
                int(w),
                int(h),
                0xFFFFFFFF,
                2,  # ZPixmap
            )
            if not ximg:
                return None
            xi = ximg.contents
            if not xi.data or xi.width <= 0 or xi.height <= 0 or xi.bits_per_pixel != 32:
                return None
            buf_size = xi.bytes_per_line * xi.height
            raw = ctypes.string_at(xi.data, buf_size)
            if xi.depth == 32:
                im = Image.frombuffer("RGBA", (xi.width, xi.height), raw, "raw", "BGRa", xi.bytes_per_line, 1).copy()
            else:
                im = Image.frombuffer("RGB", (xi.width, xi.height), raw, "raw", "BGRX", xi.bytes_per_line, 1).convert("RGBA")
            return im
        except Exception:
            return None
        finally:
            if ximg:
                try:
                    self._x11.XDestroyImage(ctypes.cast(ximg, ctypes.c_void_p))
                except Exception:
                    pass
            try:
                self._x11.XFreePixmap(self._disp, ctypes.c_ulong(pm))
            except Exception:
                pass

    def _composite_region(
        self,
        rx: int,
        ry: int,
        rw: int,
        rh: int,
        monitors: Sequence[Dict[str, Any]],
        exclude_xids: Iterable[int] = (),
        island_xid: Optional[int] = None,
    ) -> Image.Image:
        """Composite visible windows and wallpaper over `(rx, ry, rw, rh)` top-to-bottom with opaque early exit."""
        excluded = {int(xid) for xid in exclude_xids if xid}
        if island_xid:
            excluded.add(int(island_xid))

        layers: List[Tuple[Image.Image, int, int]] = []
        fully_covered = False

        if self._disp and self._x11 and self._root:
            stack = self._get_atom_list_prop(self._root, self._atom_stacking)
            if island_xid and int(island_xid) in stack:
                stack = stack[: stack.index(int(island_xid))]

            for wid in reversed(stack):
                if wid in excluded:
                    continue
                win_types = self._get_atom_list_prop(wid, self._atom_win_type)
                if self._atom_desktop_type and self._atom_desktop_type in win_types:
                    continue
                win_states = self._get_atom_list_prop(wid, self._atom_state)
                if self._atom_hidden_state and self._atom_hidden_state in win_states:
                    continue

                attrs = _XWinAttrs()
                if not self._x11.XGetWindowAttributes(self._disp, ctypes.c_ulong(wid), ctypes.byref(attrs)):
                    continue
                if attrs.map_state != 2 or attrs.width <= 0 or attrs.height <= 0:
                    continue

                wx_c = ctypes.c_int()
                wy_c = ctypes.c_int()
                child = ctypes.c_ulong()
                if not self._x11.XTranslateCoordinates(
                    self._disp, ctypes.c_ulong(wid), self._root, 0, 0,
                    ctypes.byref(wx_c), ctypes.byref(wy_c), ctypes.byref(child),
                ):
                    continue
                wx, wy = wx_c.value, wy_c.value

                ix0 = max(rx, wx)
                iy0 = max(ry, wy)
                ix1 = min(rx + rw, wx + attrs.width)
                iy1 = min(ry + rh, wy + attrs.height)
                if ix1 <= ix0 or iy1 <= iy0:
                    continue

                patch = self._capture_x11_window_patch(wid, ix0 - wx, iy0 - wy, ix1 - ix0, iy1 - iy0)
                if patch is None:
                    continue

                layers.append((patch, ix0 - rx, iy0 - ry))
                if ix0 <= rx and iy0 <= ry and ix1 >= rx + rw and iy1 >= ry + rh:
                    if attrs.depth == 24 or patch.getextrema()[3][0] == 255:
                        fully_covered = True
                        break

        if fully_covered and layers:
            top_patch, px, py = layers.pop()
            canvas = top_patch if (px == 0 and py == 0 and top_patch.size == (rw, rh)) else Image.new("RGBA", (rw, rh), (18, 22, 30, 255))
            if canvas is not top_patch:
                canvas.paste(top_patch, (px, py))
        else:
            canvas = self._get_wallpaper_crop(rx, ry, rw, rh, monitors)

        for patch, dx, dy in reversed(layers):
            canvas.alpha_composite(patch, dest=(dx, dy))
        return canvas

    def capture_and_blur(
        self,
        x: int,
        y: int,
        w: int,
        h: int,
        monitors: Sequence[Dict[str, Any]],
        exclude_xids: Iterable[int] = (),
        island_xid: Optional[int] = None,
        skip_blur: bool = False,
    ) -> Tuple[Optional[bytes], int]:
        """Composite region `(x, y, w, h)` beneath `island_xid` and cache raw/blurred JPEG bytes."""
        rw = max(1, int(w))
        rh = max(1, int(h))
        rx = int(x)
        ry = int(y)

        with self._lock:
            self._last_win_pos = (rx, ry)
            canvas = self._composite_region(rx, ry, rw, rh, monitors, exclude_xids, island_xid)

            # Fast perceptual hash on a 24x8 thumbnail to avoid re-encoding identical frames
            thumb = canvas.convert("RGB").resize((24, 8), Image.Resampling.BILINEAR)
            digest = hashlib.blake2b(thumb.tobytes(), digest_size=16).digest()
            rect = (rx, ry, rw, rh)
            if digest == self._last_hash and rect == self._last_rect:
                if skip_blur and self._cached_raw_jpeg is not None:
                    return self._cached_raw_jpeg, self._version
                if not skip_blur and self._cached_jpeg is not None:
                    return self._cached_jpeg, self._version

            raw_rgb = canvas.convert("RGB")
            raw_buf = io.BytesIO()
            raw_rgb.save(raw_buf, format="JPEG", quality=84 if skip_blur else 90)
            self._cached_raw_jpeg = raw_buf.getvalue()
            self._cached_raw_image = raw_rgb
            self._last_hash = digest
            self._last_rect = rect
            self._version += 1

            if skip_blur:
                # Defer CPU Gaussian blur until a non-raw consumer actually requests get_cached(raw=False).
                self._cached_jpeg = None
                return self._cached_raw_jpeg, self._version

            blurred = apply_liquid_glass_blur(raw_rgb)
            buf = io.BytesIO()
            blurred.save(buf, format="JPEG", quality=88)
            self._cached_jpeg = buf.getvalue()
            return self._cached_jpeg, self._version

    def capture_screen_snapshot(
        self,
        win_x: int,
        win_y: int,
        win_w: int,
        win_h: int,
        monitors: Sequence[Dict[str, Any]],
        exclude_xids: Iterable[int] = (),
        island_xid: Optional[int] = None,
    ) -> Tuple[Optional[bytes], Dict[str, int]]:
        """Capture and cache the active monitor backdrop once so GPU drag shaders can crop at 120Hz."""
        cx = int(win_x) + max(1, int(win_w)) // 2
        cy = int(win_y) + max(1, int(win_h)) // 2
        mon_list = list(monitors or []) or [{"x": 0, "y": 0, "w": 1920, "h": 1080}]
        mon = mon_list[0]
        for m in mon_list:
            mx, my = int(m.get("x", 0)), int(m.get("y", 0))
            mw, mh = int(m.get("w", 1920)), int(m.get("h", 1080))
            if mx <= cx < mx + mw and my <= cy < my + mh:
                mon = m
                break
        rx, ry = int(mon.get("x", 0)), int(mon.get("y", 0))
        rw, rh = max(1, int(mon.get("w", 1920))), max(1, int(mon.get("h", 1080)))

        with self._lock:
            self._last_win_pos = (int(win_x), int(win_y))
            canvas = self._composite_region(rx, ry, rw, rh, mon_list, exclude_xids, island_xid)
            thumb = canvas.convert("RGB").resize((24, 14), Image.Resampling.BILINEAR)
            digest = hashlib.blake2b(thumb.tobytes(), digest_size=16).digest()
            rect = (rx, ry, rw, rh)
            if digest == self._screen_hash and rect == self._screen_rect and self._screen_jpeg is not None:
                return self._screen_jpeg, {
                    "screenX": rx,
                    "screenY": ry,
                    "screenW": rw,
                    "screenH": rh,
                    "winX": int(win_x),
                    "winY": int(win_y),
                    "version": self._screen_version,
                }

            raw_rgb = canvas.convert("RGB")
            if rw > 1920 or rh > 1080:
                scale = min(1920 / rw, 1080 / rh)
                raw_rgb = raw_rgb.resize(
                    (max(1, int(round(rw * scale))), max(1, int(round(rh * scale)))),
                    Image.Resampling.BILINEAR,
                )
            buf = io.BytesIO()
            raw_rgb.save(buf, format="JPEG", quality=82)
            self._screen_jpeg = buf.getvalue()
            self._screen_hash = digest
            self._screen_rect = rect
            self._screen_version += 1
            return self._screen_jpeg, {
                "screenX": rx,
                "screenY": ry,
                "screenW": rw,
                "screenH": rh,
                "winX": int(win_x),
                "winY": int(win_y),
                "version": self._screen_version,
            }

    def get_screen_cached(self) -> Tuple[Optional[bytes], Dict[str, int]]:
        with self._lock:
            rx, ry, rw, rh = self._screen_rect or (0, 0, 1920, 1080)
            wx, wy = self._last_win_pos
            return self._screen_jpeg, {
                "screenX": rx,
                "screenY": ry,
                "screenW": rw,
                "screenH": rh,
                "winX": wx,
                "winY": wy,
                "version": self._screen_version,
            }

    def get_cached(self, raw: bool = False) -> Tuple[Optional[bytes], int]:
        with self._lock:
            if raw:
                return self._cached_raw_jpeg, self._version
            if self._cached_jpeg is None and self._cached_raw_image is not None:
                blurred = apply_liquid_glass_blur(self._cached_raw_image)
                buf = io.BytesIO()
                blurred.save(buf, format="JPEG", quality=88)
                self._cached_jpeg = buf.getvalue()
            return self._cached_jpeg, self._version
