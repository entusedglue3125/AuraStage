"""
AuraStage: High-Performance Local HTTP & REST Bridge Server.
Serves the compiled React motion graphics stage (web/dist) and provides
instant IPC REST endpoints connecting Spotify/MPRIS and aurastaged daemon.
Features a persistent, thread-safe X11 display management engine with
deque-based FIFO head-coalescing and atomic motion settings persistence.
"""

import atexit
import collections
import ctypes
import errno
import hashlib
import hmac
import http.server
import json
import math
import os
import re
import secrets
import socketserver
import sys
import threading
import time
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Tuple
from ui.backdrop_blur import DesktopBackdropCapturer
from ui.ipc_client import AuraStageIpcClient
try:
    from ui.updater import UpdateManager, is_safe_update_url
except ImportError:
    from updater import UpdateManager, is_safe_update_url
try:
    from ui.notch_services import NotchServicesManager
except ImportError:
    from notch_services import NotchServicesManager
try:
    from ui.browser_link import BrowserLinkManager, is_allowed_extension_origin
except ImportError:
    from browser_link import BrowserLinkManager, is_allowed_extension_origin

_ARTWORK_LOCK = threading.Lock()
_ARTWORK_ALLOWLIST: "collections.OrderedDict[str, str]" = collections.OrderedDict()
_BRIDGE_TOKEN = secrets.token_hex(24)
_MAX_POST_BYTES = 1024 * 1024
_MAX_BROWSER_SYNC_BYTES = 4 * 1024 * 1024
_LOOPBACK_ORIGIN_RE = re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d{1,5})?$")
_CAPTION_LANG_RE = re.compile(r"^[a-zA-Z0-9_-]{2,12}$")
_VALID_YT_SYNC_MODES: Tuple[str, ...] = ("auto", "captions_first", "lyrics_first")
_BROWSER_EXTENSION_PATHS = frozenset({
    "/api/browser/sync",
    "/api/browser/heartbeat",
    "/api/browser/gone",
})
_IPC_CACHE_LOCK = threading.Lock()
_BEAT_CACHE_TTL_S = 0.045
_STATE_CACHE_TTL_S = 0.120
_beat_cache: Optional[Tuple[float, Any, Dict[str, Any]]] = None
_state_cache: Optional[Tuple[float, Any, Any]] = None


def invalidate_ipc_caches() -> None:
    """Clear short-TTL /api/beat and /api/state caches immediately on user commands."""
    global _beat_cache, _state_cache
    with _IPC_CACHE_LOCK:
        _beat_cache = None
        _state_cache = None


def _get_beat_cached(ipc: Any) -> Dict[str, Any]:
    global _beat_cache
    now = time.monotonic()
    ipc_cls = type(ipc)
    with _IPC_CACHE_LOCK:
        cached = _beat_cache
        if cached is not None and cached[1] is ipc_cls and (now - cached[0]) < _BEAT_CACHE_TTL_S:
            return cached[2]
    data = ipc.get_beat()
    with _IPC_CACHE_LOCK:
        _beat_cache = (time.monotonic(), ipc_cls, data)
    return data


def _get_state_cached(ipc: Any) -> Any:
    global _state_cache
    now = time.monotonic()
    ipc_cls = type(ipc)
    with _IPC_CACHE_LOCK:
        cached = _state_cache
        if cached is not None and cached[1] is ipc_cls and (now - cached[0]) < _STATE_CACHE_TTL_S:
            return cached[2]
    data = ipc.get_state()
    with _IPC_CACHE_LOCK:
        _state_cache = (time.monotonic(), ipc_cls, data)
    return data


def _is_loopback_origin(origin: str) -> bool:
    return bool(origin and _LOOPBACK_ORIGIN_RE.match(origin.strip()))


def _is_benign_socket_error(exc: BaseException) -> bool:
    if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError)):
        return True
    if isinstance(exc, OSError) and getattr(exc, "winerror", None) in (10053, 10054, 10058):
        return True
    if isinstance(exc, OSError) and getattr(exc, "errno", None) in (32, 104):
        return True
    return False


def _write_bridge_token() -> None:
    try:
        os.makedirs(CONFIG_DIR, exist_ok=True)
        token_path = os.path.join(CONFIG_DIR, "bridge.token")
        with open(token_path, "w", encoding="utf-8") as f:
            f.write(_BRIDGE_TOKEN)
        if os.name == "posix":
            os.chmod(token_path, 0o600)
    except OSError:
        pass


def _register_artwork_url(raw_url: str) -> str:
    """Rewrite file:// artwork URLs to /api/artwork/<token> so WebView2/Chromium can load them."""
    if not raw_url or not raw_url.startswith("file://"):
        return raw_url
    parsed = urllib.parse.urlparse(raw_url)
    local_path = urllib.request.url2pathname(parsed.path)
    if not local_path:
        return raw_url
    token = hashlib.sha1(local_path.encode("utf-8", errors="ignore")).hexdigest()[:20]
    with _ARTWORK_LOCK:
        _ARTWORK_ALLOWLIST[token] = local_path
        _ARTWORK_ALLOWLIST.move_to_end(token)
        while len(_ARTWORK_ALLOWLIST) > 32:
            _ARTWORK_ALLOWLIST.popitem(last=False)
    return f"/api/artwork/{token}"


def _sniff_image_mime(data: bytes, path: str) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    ext = os.path.splitext(path)[1].lower()
    return {".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}.get(ext, "image/jpeg")

PORT = 8765
_FROZEN_DIST = (
    os.path.join(getattr(sys, "_MEIPASS", ""), "web", "dist")
    if getattr(sys, "frozen", False)
    else ""
)
DEV_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "web", "dist"))
INSTALL_DIST = os.path.expanduser("~/.local/share/aurastage/web/dist")
ENV_DIST = os.environ.get("AURASTAGE_DIST_DIR")
if ENV_DIST and os.path.exists(ENV_DIST):
    DIST_DIR = ENV_DIST
elif _FROZEN_DIST and os.path.exists(_FROZEN_DIST):
    DIST_DIR = _FROZEN_DIST
elif os.path.exists(DEV_DIST):
    DIST_DIR = DEV_DIST
else:
    DIST_DIR = INSTALL_DIST

if sys.platform == "win32":
    CONFIG_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "aurastage")
else:
    CONFIG_DIR = os.path.expanduser("~/.config/aurastage")
try:
    os.makedirs(CONFIG_DIR, exist_ok=True)
except OSError:
    import tempfile

    CONFIG_DIR = os.path.join(tempfile.gettempdir(), "aurastage")
    os.makedirs(CONFIG_DIR, exist_ok=True)
ISLAND_CONFIG = os.path.join(CONFIG_DIR, "island.json")
MOTION_SETTINGS_FILE = os.path.join(CONFIG_DIR, "motion_settings.json")


# ─────────────────────────────────────────────────────────────────────────────
# 1. MOTION GRAPHICS SETTINGS PERSISTENCE & DAEMON FORWARDING
# ─────────────────────────────────────────────────────────────────────────────

VALID_NOTCH_TOOLS: Tuple[str, ...] = (
    "overview", "player", "lyrics", "stage", "timer", "todos", "notes",
    "clipboard", "shelf", "ask", "convert", "weather", "system",
    "discord", "trading", "agents", "vault",
)

DEFAULT_MOTION_SETTINGS: Dict[str, Any] = {
    "style": "big_words",
    "background": "aura",
    "colorPreset": "album",
    "scatter": 45,
    "lean": 30,
    "beatGlowEnabled": True,
    "edgeGlowEnabled": True,
    "lyricsOverlayEnabled": True,
    "stageModeEnabled": False,
    "standbyModeEnabled": False,
    "standbyDesign": "cover",
    "standbyShowClock": True,
    "keepScreenAwake": True,
    "monitorSelection": "all",
    "enabledMonitors": [],
    "turntableMode": "turntable",
    "islandShape": "classic",
    "islandLook": "glass",
    "weatherEnabled": True,
    # Phase 2 – Lumn Edge Glow granular controls
    "edgeGlowMode": "music_sync",
    "edgeGradientMode": "2_colors",
    "edgeThickness": 40,
    "edgeBlur": 65,
    "edgeBrightness": 100,
    "edgeOverrideColors": False,
    "edgeColor1": "#FF5500",
    "edgeColor2": "#00F0FF",
    "edgeShowOverFullscreen": False,
    "edgeAnimationMode": "perimeter",
    # Phase 4 – Typography, Color Overrides & Unified Now Playing Chrome
    "fontFamily": "sf_sans",
    "textScalePct": 100,
    "matchAlbumCover": True,
    "lyricColor": "#FFFFFF",
    "highlightColor": "#FF5500",
    "secondaryColor": "#B8C4D4",
    "nowPlayingWidget": "top_island",
    # Phase 5 – Pinned Tray Styles & Per-Song Sync Offset Nudge
    "pinnedStyles": ["big_words", "ship", "branches", "bubble"],
    "syncOffsetMs": 0,
    "syncOffsetTrackKey": "",
    "audioLatencyMs": -150,
    "autoCheckUpdates": True,
    # L4-NotchBar extra notch hub settings
    "notchToolsOrder": list(VALID_NOTCH_TOOLS),
    "notchEnabledTools": list(VALID_NOTCH_TOOLS),
    "notchFocusMode": False,
    "notchFocusLook": "thin_line",
    "notchPresentationMode": False,
    "notchAutoPresentation": True,
    "notchPrivacyDots": True,
    "notchClockFormat": "24h",
    "notchTempUnit": "c",
    "notchWeatherCity": "",
    "notchWeatherLat": None,
    "notchWeatherLon": None,
    "notchGamingMode": "off",
    "notchAlarmSound": "chime",
    "notchAlarmVolume": 75,
    # Karaoke Mode preferences (karaokeEnabled itself is session-only for Safe Boot)
    "karaokeEngine": "ai",
    "karaokeProfile": "cpu",
    "karaokeVocalLevel": 0,
    "karaokeTargetScope": "active_player",
    # YouTube Browser Sync preferences
    "youtubeSyncMode": "auto",
    "youtubeCaptionLang": "auto",
}

_open_preview_callbacks: List[Callable[[], None]] = []
_quit_callbacks: List[Callable[[], None]] = []
_update_change_callbacks: List[Callable[[Dict[str, Any]], None]] = []

_settings_lock = threading.RLock()
_daemon_forward_lock = threading.Lock()
_cached_motion_settings: Optional[Dict[str, Any]] = None
_palette_lock = threading.Lock()
_palette_version: int = 0
_displays_lock = threading.Lock()
_power_lock = threading.Lock()
_displays_list: List[Dict[str, Any]] = []
_power_state: Dict[str, Any] = {
    "playing": False,
    "screenLocked": False,
    "awakeInhibited": False,
}
_settings_callbacks: List[Callable[[Dict[str, Any]], None]] = []
_current_palette: Dict[str, str] = {
    "dominant": "#7B2CBF",
    "accent": "#FF5500",
    "secondary": "#00F0FF",
    "background": "#07060A",
    "text": "#FFFFFF",
}


def register_settings_change_callback(cb: Callable[[Dict[str, Any]], None]) -> None:
    if callable(cb):
        with _callbacks_lock:
            if cb not in _settings_callbacks:
                _settings_callbacks.append(cb)


def register_open_preview_callback(cb: Callable[[], None]) -> None:
    if callable(cb):
        with _callbacks_lock:
            if cb not in _open_preview_callbacks:
                _open_preview_callbacks.append(cb)


def trigger_open_preview() -> None:
    with _callbacks_lock:
        cbs = list(_open_preview_callbacks)
    for cb in cbs:
        try:
            cb()
        except Exception:
            pass


def register_quit_callback(cb: Callable[[], None]) -> None:
    if callable(cb):
        with _callbacks_lock:
            if cb not in _quit_callbacks:
                _quit_callbacks.append(cb)


def trigger_quit() -> None:
    with _callbacks_lock:
        cbs = list(_quit_callbacks)
    for cb in cbs:
        try:
            cb()
        except Exception:
            pass


def register_update_change_callback(cb: Callable[[Dict[str, Any]], None]) -> None:
    if callable(cb):
        with _callbacks_lock:
            if cb not in _update_change_callbacks:
                _update_change_callbacks.append(cb)


def _notify_update_change(state: Dict[str, Any]) -> None:
    with _callbacks_lock:
        cbs = list(_update_change_callbacks)
    for cb in cbs:
        try:
            cb(state)
        except Exception:
            pass


_update_manager_lock = threading.Lock()
_update_manager: Optional[UpdateManager] = None
_browser_link_lock = threading.Lock()
_browser_link: Optional[BrowserLinkManager] = None


def get_browser_link() -> BrowserLinkManager:
    global _browser_link
    with _browser_link_lock:
        if _browser_link is None:
            _browser_link = BrowserLinkManager(CONFIG_DIR)
        return _browser_link


def get_update_manager() -> UpdateManager:
    global _update_manager
    with _update_manager_lock:
        if _update_manager is None:
            _update_manager = UpdateManager(
                on_quit=trigger_quit,
                on_state_change=_notify_update_change,
            )
        return _update_manager


def open_release_page(url: Optional[str] = None) -> bool:
    import webbrowser
    target = url or get_update_manager().get_state().get("releaseUrl") or ""
    if not is_safe_update_url(target):
        return False
    try:
        webbrowser.open(target)
        return True
    except Exception:
        return False


def set_displays(monitors: List[Dict[str, Any]]) -> None:
    with _displays_lock:
        _displays_list[:] = [dict(m) for m in (monitors or [])]


def get_displays() -> List[Dict[str, Any]]:
    with _displays_lock:
        return [dict(m) for m in _displays_list]


def set_power_state(playing: bool, screen_locked: bool, awake_inhibited: bool) -> None:
    with _power_lock:
        _power_state["playing"] = bool(playing)
        _power_state["screenLocked"] = bool(screen_locked)
        _power_state["awakeInhibited"] = bool(awake_inhibited)


def get_power_state() -> Dict[str, Any]:
    with _power_lock:
        return dict(_power_state)


def set_current_palette(palette: Dict[str, Any]) -> None:
    global _palette_version
    if not isinstance(palette, dict):
        return
    with _palette_lock:
        changed = False
        for k in ("dominant", "accent", "secondary", "background", "text"):
            v = palette.get(k)
            if isinstance(v, str) and v.startswith("#") and _current_palette.get(k) != v:
                _current_palette[k] = v
                changed = True
        if changed:
            _palette_version += 1


def get_current_palette() -> Dict[str, str]:
    with _palette_lock:
        return dict(_current_palette)


def get_palette_version() -> int:
    with _palette_lock:
        return _palette_version


# ─────────────────────────────────────────────────────────────────────────────
# Small normalization helpers used by normalize_motion_settings
# ─────────────────────────────────────────────────────────────────────────────

def _norm_choice(value: Any, valid: tuple, default: str) -> str:
    """Return `value` if it is a valid string in `valid`, else `default`."""
    if isinstance(value, str) and value in valid:
        return value
    return default


def _norm_int(value: Any, lo: int, hi: int, default: int) -> int:
    """Clamp `value` to [lo, hi]. Returns `default` on parse error."""
    try:
        return max(lo, min(hi, int(value)))
    except (TypeError, ValueError):
        return default


def _norm_hex_color(value: Any, default: str) -> str:
    """Return `value` if it looks like a valid #RRGGBB hex color, else `default`."""
    if isinstance(value, str):
        clean = value.strip()
        if clean.startswith("#") and len(clean) in (4, 7):
            try:
                int(clean[1:], 16)
                return clean
            except ValueError:
                pass
    return default


def _norm_caption_lang(value: Any, default: str = "auto") -> str:
    """Sanitize a caption language preference to 2-12 [a-zA-Z0-9_-] chars."""
    if isinstance(value, str):
        clean = value.strip()
        if _CAPTION_LANG_RE.match(clean):
            return clean
    return default


def normalize_motion_settings(data: Dict[str, Any]) -> Dict[str, Any]:
    """Strictly normalize and validate all motion settings."""
    style = data.get("style") or data.get("lyrics_style") or DEFAULT_MOTION_SETTINGS["style"]
    valid_styles = (
        "big_words", "lines", "lens", "stars", "terminal",
        "constellation", "flow", "ship", "visual", "branches", "web", "bubble", "glyphs",
    )
    if style not in valid_styles:
        style = DEFAULT_MOTION_SETTINGS["style"]

    background = data.get("background") or DEFAULT_MOTION_SETTINGS["background"]
    if background not in ("aura", "album", "black", "white"):
        background = DEFAULT_MOTION_SETTINGS["background"]

    color_preset = data.get("colorPreset") or data.get("color_preset") or DEFAULT_MOTION_SETTINGS["colorPreset"]
    if color_preset not in ("album", "monochrome", "orange", "neon", "sunset"):
        color_preset = DEFAULT_MOTION_SETTINGS["colorPreset"]

    try:
        scatter = max(0, min(100, int(data.get("scatter", DEFAULT_MOTION_SETTINGS["scatter"]))))
    except (ValueError, TypeError):
        scatter = DEFAULT_MOTION_SETTINGS["scatter"]

    try:
        lean = max(0, min(100, int(data.get("lean", DEFAULT_MOTION_SETTINGS["lean"]))))
    except (ValueError, TypeError):
        lean = DEFAULT_MOTION_SETTINGS["lean"]

    beat_glow = data.get("edgeGlowEnabled")
    if beat_glow is None:
        beat_glow = data.get("beatGlowEnabled")
    if beat_glow is None:
        beat_glow = data.get("edge_glow_enabled", data.get("beat_glow_enabled", DEFAULT_MOTION_SETTINGS["beatGlowEnabled"]))
    beat_glow = bool(beat_glow)

    edge_glow_mode = _norm_choice(
        data.get("edgeGlowMode"),
        ("off", "idle", "default", "music_sync"),
        DEFAULT_MOTION_SETTINGS["edgeGlowMode"],
    )
    if not beat_glow:
        edge_glow_mode = "off"
    elif edge_glow_mode == "off" and data.get("edgeGlowMode") == "off":
        beat_glow = False

    lyrics_overlay = data.get("lyricsOverlayEnabled")
    if lyrics_overlay is None:
        lyrics_overlay = data.get("lyrics_overlay_enabled", DEFAULT_MOTION_SETTINGS["lyricsOverlayEnabled"])
    lyrics_overlay = bool(lyrics_overlay)

    stage_mode = data.get("stageModeEnabled")
    if stage_mode is None:
        stage_mode = data.get("stage_mode_enabled", DEFAULT_MOTION_SETTINGS["stageModeEnabled"])
    stage_mode = bool(stage_mode)

    standby_mode = data.get("standbyModeEnabled")
    if standby_mode is None:
        standby_mode = data.get("standby_mode_enabled", DEFAULT_MOTION_SETTINGS["standbyModeEnabled"])
    standby_mode = bool(standby_mode)

    standby_design = _norm_choice(
        data.get("standbyDesign") or data.get("standby_design"),
        ("cover", "turntable", "sleeve", "split"),
        DEFAULT_MOTION_SETTINGS["standbyDesign"],
    )

    standby_clock = data.get("standbyShowClock")
    if standby_clock is None:
        standby_clock = data.get("standby_show_clock", DEFAULT_MOTION_SETTINGS["standbyShowClock"])
    standby_clock = bool(standby_clock)

    keep_awake = data.get("keepScreenAwake")
    if keep_awake is None:
        keep_awake = data.get("keep_screen_awake", DEFAULT_MOTION_SETTINGS["keepScreenAwake"])
    keep_awake = bool(keep_awake)

    mon_sel = str(data.get("monitorSelection") or data.get("monitor_selection") or DEFAULT_MOTION_SETTINGS["monitorSelection"]).lower()
    if mon_sel not in ("all", "primary", "custom"):
        mon_sel = "all"

    raw_mons = data.get("enabledMonitors")
    if raw_mons is None:
        raw_mons = data.get("enabled_monitors", DEFAULT_MOTION_SETTINGS["enabledMonitors"])
    enabled_mons = [str(m) for m in raw_mons] if isinstance(raw_mons, list) else []

    turntable_mode = data.get("turntableMode") or data.get("desktop_mode") or DEFAULT_MOTION_SETTINGS["turntableMode"]
    if turntable_mode not in ("turntable", "sleeve", "aura"):
        turntable_mode = DEFAULT_MOTION_SETTINGS["turntableMode"]

    island_shape = data.get("islandShape") or data.get("island_shape") or DEFAULT_MOTION_SETTINGS["islandShape"]
    if island_shape not in ("classic", "floating"):
        island_shape = DEFAULT_MOTION_SETTINGS["islandShape"]

    island_look = data.get("islandLook") or data.get("island_look") or DEFAULT_MOTION_SETTINGS["islandLook"]
    if island_look not in ("glass", "black"):
        island_look = DEFAULT_MOTION_SETTINGS["islandLook"]

    weather = data.get("weatherEnabled")
    if weather is None:
        weather = data.get("weather_enabled", DEFAULT_MOTION_SETTINGS["weatherEnabled"])
    weather = bool(weather)

    return {
        "style": style,
        "background": background,
        "colorPreset": color_preset,
        "scatter": scatter,
        "lean": lean,
        "beatGlowEnabled": beat_glow,
        "edgeGlowEnabled": beat_glow,
        "lyricsOverlayEnabled": lyrics_overlay,
        "stageModeEnabled": stage_mode,
        "standbyModeEnabled": standby_mode,
        "standbyDesign": standby_design,
        "standbyShowClock": standby_clock,
        "keepScreenAwake": keep_awake,
        "monitorSelection": mon_sel,
        "enabledMonitors": enabled_mons,
        "turntableMode": turntable_mode,
        "islandShape": island_shape,
        "islandLook": island_look,
        "weatherEnabled": weather,
        # ── Phase 2 Lumn Edge Glow ──────────────────────────────────────────
        "edgeGlowMode": edge_glow_mode,
        "edgeGradientMode": _norm_choice(
            data.get("edgeGradientMode"), ("1_color", "2_colors", "album_gradient"),
            DEFAULT_MOTION_SETTINGS["edgeGradientMode"],
        ),
        "edgeThickness": _norm_int(data.get("edgeThickness"), 8, 96, DEFAULT_MOTION_SETTINGS["edgeThickness"]),
        "edgeBlur":       _norm_int(data.get("edgeBlur"),    0, 100, DEFAULT_MOTION_SETTINGS["edgeBlur"]),
        "edgeBrightness": _norm_int(data.get("edgeBrightness"), 0, 150, DEFAULT_MOTION_SETTINGS["edgeBrightness"]),
        "edgeOverrideColors": bool(data.get("edgeOverrideColors", DEFAULT_MOTION_SETTINGS["edgeOverrideColors"])),
        "edgeColor1": _norm_hex_color(data.get("edgeColor1"), DEFAULT_MOTION_SETTINGS["edgeColor1"]),
        "edgeColor2": _norm_hex_color(data.get("edgeColor2"), DEFAULT_MOTION_SETTINGS["edgeColor2"]),
        "edgeShowOverFullscreen": bool(data.get("edgeShowOverFullscreen", DEFAULT_MOTION_SETTINGS["edgeShowOverFullscreen"])),
        "edgeAnimationMode": _norm_choice(
            data.get("edgeAnimationMode"), ("perimeter", "pulse", "wave"),
            DEFAULT_MOTION_SETTINGS["edgeAnimationMode"],
        ),
        # ── Phase 4 Typography, Color Overrides & Unified Chrome ────────────
        "fontFamily": _norm_choice(
            data.get("fontFamily"),
            ("sf_sans", "rounded", "editorial_serif", "geometric", "mono", "condensed", "expressive"),
            DEFAULT_MOTION_SETTINGS["fontFamily"],
        ),
        "textScalePct": _norm_int(data.get("textScalePct"), 60, 160, DEFAULT_MOTION_SETTINGS["textScalePct"]),
        "matchAlbumCover": (
            bool(data.get("matchAlbumCover"))
            if data.get("matchAlbumCover") is not None
            else DEFAULT_MOTION_SETTINGS["matchAlbumCover"]
        ),
        "lyricColor": _norm_hex_color(data.get("lyricColor"), DEFAULT_MOTION_SETTINGS["lyricColor"]),
        "highlightColor": _norm_hex_color(data.get("highlightColor"), DEFAULT_MOTION_SETTINGS["highlightColor"]),
        "secondaryColor": _norm_hex_color(data.get("secondaryColor"), DEFAULT_MOTION_SETTINGS["secondaryColor"]),
        "nowPlayingWidget": _norm_choice(
            data.get("nowPlayingWidget"),
            ("none", "minimal_pill", "vinyl_corner", "top_island"),
            DEFAULT_MOTION_SETTINGS["nowPlayingWidget"],
        ),
        # ── Phase 5 Pinned Favorites & Per-Song Sync Offset ────────────────
        "pinnedStyles": _norm_pinned_styles(data.get("pinnedStyles")),
        "syncOffsetMs": _norm_int(data.get("syncOffsetMs"), -2000, 2000, DEFAULT_MOTION_SETTINGS["syncOffsetMs"]),
        "syncOffsetTrackKey": str(data.get("syncOffsetTrackKey") or ""),
        "audioLatencyMs": _norm_int(data.get("audioLatencyMs"), -1500, 1500, DEFAULT_MOTION_SETTINGS["audioLatencyMs"]),
        "autoCheckUpdates": (
            bool(data.get("autoCheckUpdates"))
            if data.get("autoCheckUpdates") is not None
            else (
                bool(data.get("auto_update"))
                if data.get("auto_update") is not None
                else DEFAULT_MOTION_SETTINGS["autoCheckUpdates"]
            )
        ),
        # ── L4-NotchBar Extra Notch Hub Settings ───────────────────────────
        "notchToolsOrder": _norm_notch_tools_order(data.get("notchToolsOrder")),
        "notchEnabledTools": _norm_notch_enabled_tools(data.get("notchEnabledTools")),
        "notchFocusMode": bool(data.get("notchFocusMode", DEFAULT_MOTION_SETTINGS["notchFocusMode"])),
        "notchFocusLook": _norm_choice(
            data.get("notchFocusLook"), ("thin_line", "fade"), DEFAULT_MOTION_SETTINGS["notchFocusLook"]
        ),
        "notchPresentationMode": bool(
            data.get("notchPresentationMode", DEFAULT_MOTION_SETTINGS["notchPresentationMode"])
        ),
        "notchAutoPresentation": (
            bool(data.get("notchAutoPresentation"))
            if data.get("notchAutoPresentation") is not None
            else DEFAULT_MOTION_SETTINGS["notchAutoPresentation"]
        ),
        "notchPrivacyDots": (
            bool(data.get("notchPrivacyDots"))
            if data.get("notchPrivacyDots") is not None
            else DEFAULT_MOTION_SETTINGS["notchPrivacyDots"]
        ),
        "notchClockFormat": _norm_choice(
            data.get("notchClockFormat"), ("24h", "12h"), DEFAULT_MOTION_SETTINGS["notchClockFormat"]
        ),
        "notchTempUnit": _norm_choice(
            data.get("notchTempUnit"), ("c", "f"), DEFAULT_MOTION_SETTINGS["notchTempUnit"]
        ),
        "notchWeatherCity": str(data.get("notchWeatherCity") or "")[:100],
        "notchWeatherLat": _norm_opt_float(data.get("notchWeatherLat"), -90.0, 90.0),
        "notchWeatherLon": _norm_opt_float(data.get("notchWeatherLon"), -180.0, 180.0),
        "notchGamingMode": _norm_choice(
            data.get("notchGamingMode"), ("off", "fullscreen", "always"), DEFAULT_MOTION_SETTINGS["notchGamingMode"]
        ),
        "notchAlarmSound": _norm_choice(
            data.get("notchAlarmSound"),
            ("chime", "bell", "pulse", "marimba", "radar", "gentle"),
            DEFAULT_MOTION_SETTINGS["notchAlarmSound"],
        ),
        "notchAlarmVolume": _norm_int(data.get("notchAlarmVolume"), 0, 100, DEFAULT_MOTION_SETTINGS["notchAlarmVolume"]),
        # ── Karaoke Mode Preferences ───────────────────────────────────────
        "karaokeEngine": _norm_choice(
            data.get("karaokeEngine"), ("ai",), DEFAULT_MOTION_SETTINGS["karaokeEngine"]
        ),
        "karaokeProfile": _norm_choice(
            data.get("karaokeProfile"), ("cpu", "gpu"), DEFAULT_MOTION_SETTINGS["karaokeProfile"]
        ),
        "karaokeVocalLevel": _norm_int(data.get("karaokeVocalLevel"), 0, 100, DEFAULT_MOTION_SETTINGS["karaokeVocalLevel"]),
        "karaokeTargetScope": _norm_choice(
            data.get("karaokeTargetScope"),
            ("active_player", "all_media"),
            DEFAULT_MOTION_SETTINGS["karaokeTargetScope"],
        ),
        # ── YouTube Browser Sync Preferences ───────────────────────────────
        "youtubeSyncMode": _norm_choice(
            data.get("youtubeSyncMode") or data.get("youtube_sync_mode"),
            _VALID_YT_SYNC_MODES,
            DEFAULT_MOTION_SETTINGS["youtubeSyncMode"],
        ),
        "youtubeCaptionLang": _norm_caption_lang(
            data.get("youtubeCaptionLang")
            if data.get("youtubeCaptionLang") is not None
            else data.get("youtube_caption_lang"),
            DEFAULT_MOTION_SETTINGS["youtubeCaptionLang"],
        ),
    }


def _norm_opt_float(value: Any, lo: float, hi: float) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return max(lo, min(hi, num))


def _norm_notch_tools_order(raw: Any) -> List[str]:
    if not isinstance(raw, list):
        return list(VALID_NOTCH_TOOLS)
    out: List[str] = []
    for item in raw:
        tid = "agents" if str(item) == "usage" else str(item)
        if tid in VALID_NOTCH_TOOLS and tid not in out:
            out.append(tid)
    for tid in VALID_NOTCH_TOOLS:
        if tid not in out:
            out.append(tid)
    return out


def _norm_notch_enabled_tools(raw: Any) -> List[str]:
    if not isinstance(raw, list):
        return list(VALID_NOTCH_TOOLS)
    out: List[str] = []
    for item in raw:
        tid = "agents" if str(item) == "usage" else str(item)
        if tid in VALID_NOTCH_TOOLS and tid not in out:
            out.append(tid)
    return out if out else ["overview", "player"]


def _norm_pinned_styles(raw: Any) -> List[str]:
    valid_styles = (
        "big_words", "lines", "lens", "stars", "terminal",
        "constellation", "flow", "ship", "visual", "branches", "web", "bubble", "glyphs",
    )
    if not isinstance(raw, list):
        return list(DEFAULT_MOTION_SETTINGS["pinnedStyles"])
    seen = []
    for item in raw:
        s = str(item)
        if s in valid_styles and s not in seen:
            seen.append(s)
    return seen


def build_diagnostics_payload(
    state: Optional[Dict[str, Any]],
    lyrics_data: Optional[Dict[str, Any]],
    beat_data: Optional[Dict[str, Any]],
    browser_status: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Assemble live MPRIS, metadata, lyrics precision, and audio capture diagnostics."""
    state = state or {}
    lyrics_data = lyrics_data or {}
    beat_data = beat_data or {}
    browser_status = browser_status or {}
    track = state.get("track") if isinstance(state.get("track"), dict) else {}
    title = str(track.get("title") or "")
    artist = str(track.get("artist") or "")
    src = str(track.get("source") or "")
    player_connected = (
        bool(state.get("player_connected"))
        or bool(src.startswith("org.mpris.MediaPlayer2."))
        or bool(src.startswith("browser:"))
    )

    sync_mode = str(lyrics_data.get("lyrics_sync_mode") or "")
    if sync_mode not in ("word_sync", "line_sync", "plain", "none"):
        if lyrics_data.get("lyricsfile"):
            sync_mode = "word_sync"
        elif lyrics_data.get("raw_lrc"):
            sync_mode = "line_sync"
        else:
            sync_mode = "none"

    return {
        "playerConnected": player_connected,
        "mprisPlayerName": src,
        "trackTitle": title,
        "trackArtist": artist,
        "lyricsSyncMode": sync_mode,
        "lyricsSource": str(lyrics_data.get("lyrics_source") or "none"),
        "captionLabel": lyrics_data.get("caption_label"),
        "browserConnected": bool(browser_status.get("connected", False)) or bool(src.startswith("browser:")),
        "browserName": str(browser_status.get("browserName") or ""),
        "audioCaptureActive": bool(beat_data.get("active_capture", False)),
    }


def load_motion_settings() -> Dict[str, Any]:
    """Load settings from ~/.config/aurastage/motion_settings.json with thread-safe caching."""
    global _cached_motion_settings
    with _settings_lock:
        if _cached_motion_settings is not None:
            return dict(_cached_motion_settings)

        if os.path.exists(MOTION_SETTINGS_FILE):
            try:
                with open(MOTION_SETTINGS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        _cached_motion_settings = normalize_motion_settings(data)
                        return dict(_cached_motion_settings)
            except Exception:
                pass

        # Seed from aurastaged settings.json if present
        daemon_settings_file = os.path.join(CONFIG_DIR, "settings.json")
        daemon_seed = {}
        if os.path.exists(daemon_settings_file):
            try:
                with open(daemon_settings_file, "r", encoding="utf-8") as f:
                    daemon_seed = json.load(f)
            except Exception:
                pass

        _cached_motion_settings = normalize_motion_settings(daemon_seed)
        return dict(_cached_motion_settings)


def forward_settings_to_daemon(motion_settings: Dict[str, Any]):
    """Forward compatible settings subset to aurastaged using its snake_case schema."""
    with _daemon_forward_lock:
        try:
            ipc = AuraStageIpcClient()
            if not ipc.is_daemon_running():
                return
            daemon_settings = ipc.get_settings() or {}
            daemon_style = motion_settings["style"]
            valid_styles = (
                "big_words", "lines", "lens", "stars", "terminal",
                "constellation", "flow", "ship", "visual", "branches", "web", "bubble", "glyphs",
            )
            if daemon_style not in valid_styles:
                daemon_style = "big_words"
            daemon_settings.update({
                "island_shape": motion_settings["islandShape"],
                "island_look": motion_settings["islandLook"],
                "lyrics_style": daemon_style,
                "beat_glow_enabled": motion_settings["beatGlowEnabled"],
                "edge_glow_enabled": motion_settings["edgeGlowEnabled"],
                "lyrics_overlay_enabled": motion_settings["lyricsOverlayEnabled"],
                "stage_mode_enabled": motion_settings["stageModeEnabled"],
                "standby_mode_enabled": motion_settings["standbyModeEnabled"],
                "standby_design": motion_settings["standbyDesign"],
                "standby_show_clock": motion_settings["standbyShowClock"],
                "keep_screen_awake": motion_settings["keepScreenAwake"],
                "monitor_selection": motion_settings["monitorSelection"],
                "enabled_monitors": motion_settings["enabledMonitors"],
                "font_family": motion_settings["fontFamily"],
                "text_scale_pct": motion_settings["textScalePct"],
                "match_album_cover": motion_settings["matchAlbumCover"],
                "lyric_color": motion_settings["lyricColor"],
                "highlight_color": motion_settings["highlightColor"],
                "secondary_color": motion_settings["secondaryColor"],
                "now_playing_widget": motion_settings["nowPlayingWidget"],
                "pinned_styles": motion_settings["pinnedStyles"],
                "sync_offset_ms": motion_settings["syncOffsetMs"],
                "sync_offset_track_key": motion_settings["syncOffsetTrackKey"],
                "desktop_mode": motion_settings["turntableMode"],
                "weather_enabled": motion_settings["weatherEnabled"],
                "youtube_sync_mode": motion_settings["youtubeSyncMode"],
                "youtube_caption_lang": motion_settings["youtubeCaptionLang"],
            })
            ipc.save_settings(daemon_settings)
        except Exception:
            pass


def save_motion_settings(raw_settings: Dict[str, Any]) -> Dict[str, Any]:
    """Persist settings to disk atomically, update cache, and notify daemon."""
    global _cached_motion_settings
    with _settings_lock:
        current = _cached_motion_settings or load_motion_settings()
        merged = dict(current)
        if "beatGlowEnabled" in raw_settings and "edgeGlowEnabled" not in raw_settings:
            raw_settings = dict(raw_settings)
            raw_settings["edgeGlowEnabled"] = bool(raw_settings["beatGlowEnabled"])
        elif "edgeGlowEnabled" in raw_settings and "beatGlowEnabled" not in raw_settings:
            raw_settings = dict(raw_settings)
            raw_settings["beatGlowEnabled"] = bool(raw_settings["edgeGlowEnabled"])
        merged.update(raw_settings)
        normalized = normalize_motion_settings(merged)
        _cached_motion_settings = normalized

        tmp_file = MOTION_SETTINGS_FILE + ".tmp"
        try:
            with open(tmp_file, "w", encoding="utf-8") as f:
                json.dump(normalized, f, indent=2)
            os.replace(tmp_file, MOTION_SETTINGS_FILE)
        except Exception:
            if os.path.exists(tmp_file):
                try:
                    os.remove(tmp_file)
                except Exception:
                    pass

    forward_settings_to_daemon(normalized)
    with _callbacks_lock:
        callbacks = list(_settings_callbacks)
    for cb in callbacks:
        try:
            cb(dict(normalized))
        except Exception:
            pass
    return normalized


# ─────────────────────────────────────────────────────────────────────────────
# 2. PERSISTENT X11 DISPLAY MANAGER & COMMAND BATCHING ENGINE
# ─────────────────────────────────────────────────────────────────────────────

class _U(ctypes.Union):
    _fields_ = [
        ("b", ctypes.c_char * 20),
        ("s", ctypes.c_short * 10),
        ("l", ctypes.c_long * 5),
    ]


class XClientMessageEvent(ctypes.Structure):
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


class X11DisplayManager:
    def __init__(self):
        self._lock = threading.RLock()
        self._disp = None
        self._x11 = None
        self.screen_width = 3840
        self.screen_height = 1080
        self._init_xlib()

    def _init_xlib(self):
        if os.name == "nt":
            self._disp = None
            self._x11 = None
            return
        try:
            self._x11 = ctypes.CDLL("libX11.so.6")
            self._x11.XInitThreads()
            self._x11.XOpenDisplay.restype = ctypes.c_void_p
            self._x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
            self._x11.XCloseDisplay.restype = ctypes.c_int
            self._x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
            self._x11.XFlush.restype = ctypes.c_int
            self._x11.XFlush.argtypes = [ctypes.c_void_p]
            self._x11.XMoveWindow.restype = ctypes.c_int
            self._x11.XMoveWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int]
            self._x11.XResizeWindow.restype = ctypes.c_int
            self._x11.XResizeWindow.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_uint, ctypes.c_uint]
            self._x11.XMoveResizeWindow.restype = ctypes.c_int
            self._x11.XMoveResizeWindow.argtypes = [
                ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint
            ]
            self._x11.XDefaultScreen.restype = ctypes.c_int
            self._x11.XDefaultScreen.argtypes = [ctypes.c_void_p]
            self._x11.XDisplayWidth.restype = ctypes.c_int
            self._x11.XDisplayWidth.argtypes = [ctypes.c_void_p, ctypes.c_int]
            self._x11.XDisplayHeight.restype = ctypes.c_int
            self._x11.XDisplayHeight.argtypes = [ctypes.c_void_p, ctypes.c_int]
            self._x11.XDefaultRootWindow.restype = ctypes.c_ulong
            self._x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
            self._x11.XInternAtom.restype = ctypes.c_ulong
            self._x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
            self._x11.XSendEvent.restype = ctypes.c_int
            self._x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
            self._x11.XTranslateCoordinates.restype = ctypes.c_int
            self._x11.XTranslateCoordinates.argtypes = [
                ctypes.c_void_p,
                ctypes.c_ulong,
                ctypes.c_ulong,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
            ]

            self._x11.XQueryPointer.restype = ctypes.c_int
            self._x11.XQueryPointer.argtypes = [
                ctypes.c_void_p,
                ctypes.c_ulong,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
                ctypes.c_void_p,
            ]

            self._disp = self._x11.XOpenDisplay(None)
            if self._disp:
                screen = self._x11.XDefaultScreen(self._disp)
                dw = self._x11.XDisplayWidth(self._disp, screen)
                dh = self._x11.XDisplayHeight(self._disp, screen)
                if dw > 0 and dh > 0:
                    self.screen_width = dw
                    self.screen_height = dh
        except Exception:
            self._disp = None
            self._x11 = None

    def move_window(self, xid: int, x: int, y: int):
        with self._lock:
            if not self._disp or not self._x11 or not xid:
                return
            try:
                target_x = int(x)
                target_y = int(y)
                # 1. Direct XMoveWindow (fallback for non-reparenting / override_redirect)
                self._x11.XMoveWindow(self._disp, ctypes.c_ulong(xid), ctypes.c_int(target_x), ctypes.c_int(target_y))

                # 2. EWMH _NET_MOVERESIZE_WINDOW (authoritative for Mutter / GNOME, KWin, XFWM)
                root = self._x11.XDefaultRootWindow(self._disp)
                net_move_resize = self._x11.XInternAtom(self._disp, b"_NET_MOVERESIZE_WINDOW", False)
                ev = XEvent()
                ev.type = 33
                ev.xclient.type = 33
                ev.xclient.serial = 0
                ev.xclient.send_event = 1
                ev.xclient.display = self._disp
                ev.xclient.window = ctypes.c_ulong(xid)
                ev.xclient.message_type = net_move_resize
                ev.xclient.format = 32
                # (1 << 8) | (1 << 9) | 1 = 0x0301 (x, y present, NorthWest gravity)
                ev.xclient.data.l[0] = (1 << 8) | (1 << 9) | 1
                ev.xclient.data.l[1] = target_x
                ev.xclient.data.l[2] = target_y
                ev.xclient.data.l[3] = 0
                ev.xclient.data.l[4] = 0
                self._x11.XSendEvent(self._disp, root, False, (1 << 19) | (1 << 20), ctypes.byref(ev))
                self._x11.XFlush(self._disp)
            except Exception:
                pass

    def resize_window(self, xid: int, w: int, h: int):
        with self._lock:
            if not self._disp or not self._x11 or not xid:
                return
            try:
                self._x11.XResizeWindow(self._disp, ctypes.c_ulong(xid), ctypes.c_uint(int(w)), ctypes.c_uint(int(h)))
                self._x11.XFlush(self._disp)
            except Exception:
                pass

    def start_server_drag_loop(
        self,
        xid: int,
        click_x: Optional[int] = None,
        click_y: Optional[int] = None,
        on_step: Optional[Callable[[int, int], None]] = None,
        on_done: Optional[Callable[[int, int], None]] = None,
    ):
        """
        High-precision hardware pointer drag tracking engine running on a dedicated X11 display.
        Uses pure root window pointer coordinates from XQueryPointer to eliminate all WebKitGTK
        screenX/window.screenX limitations and asynchronous ConfigureNotify rubber-banding.
        """
        if getattr(self, "_is_dragging", False):
            return
        self._is_dragging = True

        def _drag_worker():
            drag_disp = None
            last_x = -9999
            last_y = -9999
            last_reported = (-9999, -9999)
            try:
                if not self._x11 or not xid:
                    return
                # Dedicated X11 connection exclusively for this drag session (zero lock contention)
                drag_disp = self._x11.XOpenDisplay(None)
                if not drag_disp:
                    return

                root = self._x11.XDefaultRootWindow(drag_disp)
                net_move_resize = self._x11.XInternAtom(drag_disp, b"_NET_MOVERESIZE_WINDOW", False)

                root_ret = ctypes.c_ulong()
                child_ret = ctypes.c_ulong()
                rx, ry = ctypes.c_int(), ctypes.c_int()
                wx, wy = ctypes.c_int(), ctypes.c_int()
                mask = ctypes.c_uint()
                tx, ty = ctypes.c_int(), ctypes.c_int()
                tchild = ctypes.c_ulong()

                # Initial query to obtain current hardware pointer position
                self._x11.XQueryPointer(
                    drag_disp,
                    root,
                    ctypes.byref(root_ret),
                    ctypes.byref(child_ret),
                    ctypes.byref(rx),
                    ctypes.byref(ry),
                    ctypes.byref(wx),
                    ctypes.byref(wy),
                    ctypes.byref(mask),
                )

                # Clamp click grab offsets cleanly across wide widgets (e.g. 680px pill)
                off_x = int(click_x) if click_x is not None else 50
                off_y = int(click_y) if click_y is not None else 20
                if off_x < 0 or off_x > 2400:
                    off_x = 50
                if off_y < 0 or off_y > 1600:
                    off_y = 20

                ev = XEvent()
                ev.type = 33
                ev.xclient.type = 33
                ev.xclient.serial = 0
                ev.xclient.send_event = 1
                ev.xclient.display = drag_disp
                ev.xclient.window = ctypes.c_ulong(xid)
                ev.xclient.message_type = net_move_resize
                ev.xclient.format = 32
                # (1 << 12) | (1 << 8) | (1 << 9) | 1 = (source app, x, y, NorthWest gravity)
                ev.xclient.data.l[0] = (1 << 12) | (1 << 8) | (1 << 9) | 1
                ev.xclient.data.l[3] = 0
                ev.xclient.data.l[4] = 0

                # Drag loop: tracks hardware pointer while mouse button 1 is pressed (mask & 0x100)
                start_time = time.time()
                while getattr(self, "_is_dragging", False) and (time.time() - start_time < 45.0):
                    time.sleep(0.004)  # ~250Hz low-latency pointer tracking
                    self._x11.XQueryPointer(
                        drag_disp,
                        root,
                        ctypes.byref(root_ret),
                        ctypes.byref(child_ret),
                        ctypes.byref(rx),
                        ctypes.byref(ry),
                        ctypes.byref(wx),
                        ctypes.byref(wy),
                        ctypes.byref(mask),
                    )

                    # Button 1 released! (0x100 is Button1Mask)
                    if not (mask.value & (1 << 8)):
                        break

                    target_x = rx.value - off_x
                    target_y = ry.value - off_y

                    # Clamp to virtual desktop boundaries
                    target_x = max(0, min(self.screen_width - 100, target_x))
                    target_y = max(0, min(self.screen_height - 40, target_y))

                    if target_x != last_x or target_y != last_y:
                        ev.xclient.data.l[1] = target_x
                        ev.xclient.data.l[2] = target_y
                        self._x11.XSendEvent(drag_disp, root, False, (1 << 19) | (1 << 20), ctypes.byref(ev))
                        self._x11.XFlush(drag_disp)
                        last_x, last_y = target_x, target_y

                    # Query authoritative WM-placed root position (accounts for GNOME panel clamping)
                    if self._x11.XTranslateCoordinates(
                        drag_disp, ctypes.c_ulong(xid), root, 0, 0,
                        ctypes.byref(tx), ctypes.byref(ty), ctypes.byref(tchild),
                    ):
                        actual = (int(tx.value), int(ty.value))
                        if actual != last_reported:
                            last_reported = actual
                            with _pos_lock:
                                _island_pos["x"] = actual[0]
                                _island_pos["y"] = actual[1]
                            if on_step:
                                on_step(actual[0], actual[1])
                            else:
                                schedule_drag_backdrop_refresh(actual[0], actual[1])

                # Final backdrop sync and persistence on pointer release
                final_x, final_y = last_reported if last_reported[0] != -9999 else (last_x, last_y)
                if final_x != -9999 and final_y != -9999:
                    if on_done:
                        on_done(final_x, final_y)
                    else:
                        schedule_drag_backdrop_refresh(final_x, final_y)
                        save_island_pos({"x": final_x, "y": final_y})
            except Exception:
                pass
            finally:
                self._is_dragging = False
                if drag_disp and self._x11:
                    try:
                        self._x11.XCloseDisplay(drag_disp)
                    except Exception:
                        pass

        threading.Thread(target=_drag_worker, daemon=True, name="AuraStageDragWorker").start()

    def stop_server_drag(self):
        self._is_dragging = False

    def start_window_drag(
        self,
        xid: int,
        root_x: int,
        root_y: int,
        on_step: Optional[Callable[[int, int], None]] = None,
        on_done: Optional[Callable[[int, int], None]] = None,
    ):
        self.start_server_drag_loop(xid, root_x, root_y, on_step=on_step, on_done=on_done)

    def start_override_drag_loop(
        self,
        xid: int,
        orig_x: int,
        orig_y: int,
        win_w: int,
        win_h: int,
        on_step: Optional[Callable[[int, int], None]] = None,
        on_done: Optional[Callable[[int, int], None]] = None,
    ) -> bool:
        """Hardware-pointer drag loop for override_redirect X11 windows (zero WebKit lag)."""
        if getattr(self, "_is_dragging", False) or not self._x11 or not xid:
            return False
        self._is_dragging = True

        def _worker():
            drag_disp = None
            last_x, last_y = int(orig_x), int(orig_y)
            try:
                drag_disp = self._x11.XOpenDisplay(None)
                if not drag_disp:
                    return
                root = self._x11.XDefaultRootWindow(drag_disp)
                root_ret, child_ret = ctypes.c_ulong(), ctypes.c_ulong()
                rx0, ry0 = ctypes.c_int(), ctypes.c_int()
                rx, ry = ctypes.c_int(), ctypes.c_int()
                wx, wy = ctypes.c_int(), ctypes.c_int()
                mask = ctypes.c_uint()

                self._x11.XQueryPointer(
                    drag_disp, root,
                    ctypes.byref(root_ret), ctypes.byref(child_ret),
                    ctypes.byref(rx0), ctypes.byref(ry0),
                    ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask),
                )
                start_rx, start_ry = rx0.value, ry0.value
                max_x = max(200, self.screen_width - 100)
                max_y = max(200, self.screen_height - 60)
                min_x = -max(0, int(win_w) - 100)

                start_ts = time.time()
                while getattr(self, "_is_dragging", False) and (time.time() - start_ts < 45.0):
                    time.sleep(0.008)
                    self._x11.XQueryPointer(
                        drag_disp, root,
                        ctypes.byref(root_ret), ctypes.byref(child_ret),
                        ctypes.byref(rx), ctypes.byref(ry),
                        ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask),
                    )
                    if not (mask.value & (1 << 8)):
                        break
                    nx = max(min_x, min(max_x, int(orig_x) + (rx.value - start_rx)))
                    ny = max(0, min(max_y, int(orig_y) + (ry.value - start_ry)))
                    if nx != last_x or ny != last_y:
                        self._x11.XMoveWindow(drag_disp, ctypes.c_ulong(xid), ctypes.c_int(nx), ctypes.c_int(ny))
                        self._x11.XFlush(drag_disp)
                        last_x, last_y = nx, ny
                        if on_step:
                            on_step(nx, ny)
            except Exception:
                pass
            finally:
                self._is_dragging = False
                if drag_disp and self._x11:
                    try:
                        self._x11.XCloseDisplay(drag_disp)
                    except Exception:
                        pass
                if on_done:
                    on_done(last_x, last_y)

        threading.Thread(target=_worker, daemon=True, name="AuraStageLyricsDrag").start()
        return True

    def start_override_resize_loop(
        self,
        xid: int,
        edge: str,
        orig_x: int,
        orig_y: int,
        orig_w: int,
        orig_h: int,
        min_w: int = 300,
        min_h: int = 160,
        on_step: Optional[Callable[[int, int, int, int], None]] = None,
        on_done: Optional[Callable[[int, int, int, int], None]] = None,
    ) -> bool:
        """Hardware-pointer 8-edge resize loop for override_redirect X11 windows."""
        if getattr(self, "_is_dragging", False) or not self._x11 or not xid:
            return False
        self._is_dragging = True

        def _worker():
            drag_disp = None
            last_rect = (int(orig_x), int(orig_y), int(orig_w), int(orig_h))
            last_gtk_sync = 0.0
            try:
                drag_disp = self._x11.XOpenDisplay(None)
                if not drag_disp:
                    return
                root = self._x11.XDefaultRootWindow(drag_disp)
                root_ret, child_ret = ctypes.c_ulong(), ctypes.c_ulong()
                rx0, ry0 = ctypes.c_int(), ctypes.c_int()
                rx, ry = ctypes.c_int(), ctypes.c_int()
                wx, wy = ctypes.c_int(), ctypes.c_int()
                mask = ctypes.c_uint()

                self._x11.XQueryPointer(
                    drag_disp, root,
                    ctypes.byref(root_ret), ctypes.byref(child_ret),
                    ctypes.byref(rx0), ctypes.byref(ry0),
                    ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask),
                )
                start_rx, start_ry = rx0.value, ry0.value

                start_ts = time.time()
                while getattr(self, "_is_dragging", False) and (time.time() - start_ts < 45.0):
                    time.sleep(0.008)
                    self._x11.XQueryPointer(
                        drag_disp, root,
                        ctypes.byref(root_ret), ctypes.byref(child_ret),
                        ctypes.byref(rx), ctypes.byref(ry),
                        ctypes.byref(wx), ctypes.byref(wy), ctypes.byref(mask),
                    )
                    if not (mask.value & (1 << 8)):
                        break

                    dx = rx.value - start_rx
                    dy = ry.value - start_ry
                    nx, ny, nw, nh = compute_resized_rect(
                        orig_x, orig_y, orig_w, orig_h,
                        edge, dx, dy,
                        self.screen_width, self.screen_height,
                        min_w, min_h,
                    )
                    if (nx, ny, nw, nh) != last_rect:
                        self._x11.XMoveResizeWindow(
                            drag_disp,
                            ctypes.c_ulong(xid),
                            ctypes.c_int(nx),
                            ctypes.c_int(ny),
                            ctypes.c_uint(nw),
                            ctypes.c_uint(nh),
                        )
                        self._x11.XFlush(drag_disp)
                        last_rect = (nx, ny, nw, nh)
                        now = time.monotonic()
                        if on_step and (now - last_gtk_sync >= 0.032):
                            last_gtk_sync = now
                            on_step(nx, ny, nw, nh)
            except Exception:
                pass
            finally:
                self._is_dragging = False
                if drag_disp and self._x11:
                    try:
                        self._x11.XCloseDisplay(drag_disp)
                    except Exception:
                        pass
                if on_done:
                    on_done(*last_rect)

        threading.Thread(target=_worker, daemon=True, name="AuraStageLyricsResize").start()
        return True

    def get_window_root_pos(self, xid: int) -> Optional[Tuple[int, int]]:
        with self._lock:
            if not self._disp or not self._x11 or not xid:
                return None
            try:
                root = self._x11.XDefaultRootWindow(self._disp)
                dest_x = ctypes.c_int()
                dest_y = ctypes.c_int()
                child = ctypes.c_ulong()
                res = self._x11.XTranslateCoordinates(
                    self._disp,
                    ctypes.c_ulong(xid),
                    root,
                    0,
                    0,
                    ctypes.byref(dest_x),
                    ctypes.byref(dest_y),
                    ctypes.byref(child),
                )
                if res != 0:
                    return dest_x.value, dest_y.value
            except Exception:
                pass
            return None

    def set_desktop_geometry(self, width: int, height: int):
        """Update total bounding virtual desktop dimensions across all monitors."""
        with self._lock:
            if width > 0 and height > 0:
                self.screen_width = int(width)
                self.screen_height = int(height)

    def close(self):
        with self._lock:
            if self._disp and self._x11:
                try:
                    self._x11.XCloseDisplay(self._disp)
                except Exception:
                    pass
                self._disp = None


_x11_mgr = X11DisplayManager()
atexit.register(_x11_mgr.close)


class ThreadSafeX11Worker(threading.Thread):
    """Worker thread using deque with head-coalescing to guarantee FIFO command ordering."""
    def __init__(self, mgr: X11DisplayManager):
        super().__init__(daemon=True, name="AuraStageX11Worker")
        self.mgr = mgr
        self._lock = threading.Lock()
        self._cond = threading.Condition(self._lock)
        self._queue = collections.deque()
        self.running = True

    def post(self, cmd: tuple):
        with self._lock:
            self._queue.append(cmd)
            self._cond.notify()

    def run(self):
        while self.running:
            with self._lock:
                while self.running and not self._queue:
                    self._cond.wait(timeout=0.5)
                if not self.running:
                    break

                cmd = self._queue.popleft()
                # Coalesce consecutive move commands for the same xid from the front of the queue
                if cmd[0] == "move":
                    _, xid, x, y = cmd
                    while self._queue and self._queue[0][0] == "move" and self._queue[0][1] == xid:
                        next_cmd = self._queue.popleft()
                        x, y = next_cmd[2], next_cmd[3]
                    cmd = ("move", xid, x, y)

            action = cmd[0]
            if action == "move":
                self.mgr.move_window(cmd[1], cmd[2], cmd[3])
            elif action == "resize":
                self.mgr.resize_window(cmd[1], cmd[2], cmd[3])


_x11_worker = ThreadSafeX11Worker(_x11_mgr)
_x11_worker.start()


# ─────────────────────────────────────────────────────────────────────────────
# 3. ISLAND POSITION & RESIZE COORDINATION
# ─────────────────────────────────────────────────────────────────────────────

_primary_monitor_geo: Dict[str, int] = {"x": 1920, "y": 0, "w": 1920, "h": 1080}

WIDGET_GEOMETRIES: Dict[str, Tuple[int, int]] = {
    "top_island": (360, 112),
    "minimal_pill": (680, 116),
    "vinyl_corner": (400, 150),
    "none": (360, 112),
}


def get_widget_size(widget_style: Optional[str] = None) -> Tuple[int, int]:
    """Return the standalone window (width, height) for a Now Playing widget style."""
    style = str(widget_style or load_motion_settings().get("nowPlayingWidget", "top_island"))
    return WIDGET_GEOMETRIES.get(style, WIDGET_GEOMETRIES["top_island"])


def get_default_widget_pos(widget_style: Optional[str] = None) -> Dict[str, int]:
    """Return the default primary-monitor coordinates for a Now Playing widget style."""
    style = str(widget_style or load_motion_settings().get("nowPlayingWidget", "top_island"))
    px = _primary_monitor_geo.get("x", 0)
    py = _primary_monitor_geo.get("y", 0)
    pw = _primary_monitor_geo.get("w", 1920)
    ph = _primary_monitor_geo.get("h", 1080)
    w, h = get_widget_size(style)
    if style == "minimal_pill":
        return {"x": px + max(0, (pw - w) // 2), "y": py + max(14, ph - h - 24)}
    if style == "vinyl_corner":
        return {"x": px + 24, "y": py + max(14, ph - h - 24)}
    return {"x": px + max(0, (pw - w) // 2), "y": py + 14}


def set_primary_display_geometry(x: int, y: int, w: int, h: int):
    """Register primary display bounds so reset and centering stay anchored correctly."""
    global _primary_monitor_geo, _island_pos
    _primary_monitor_geo = {"x": int(x), "y": int(y), "w": int(w), "h": int(h)}
    if not os.path.exists(ISLAND_CONFIG):
        with _pos_lock:
            _island_pos = load_island_pos()


def load_widget_pos(widget_style: Optional[str] = None) -> Dict[str, int]:
    """Load saved coordinates for the given widget style, or fall back to its canonical anchor."""
    style = str(widget_style or load_motion_settings().get("nowPlayingWidget", "top_island"))
    try:
        if os.path.exists(ISLAND_CONFIG):
            with open(ISLAND_CONFIG, "r") as f:
                d = json.load(f)
                widgets = d.get("widgets")
                if isinstance(widgets, dict) and isinstance(widgets.get(style), dict):
                    wp = widgets[style]
                    if "x" in wp and "y" in wp and int(wp["x"]) >= 0 and int(wp["y"]) >= 0:
                        return {"x": int(wp["x"]), "y": int(wp["y"])}
                if style == "top_island" and "x" in d and "y" in d and int(d["x"]) >= 0 and int(d["y"]) >= 0:
                    return {"x": int(d["x"]), "y": int(d["y"])}
    except Exception:
        pass
    return get_default_widget_pos(style)


def load_island_pos():
    return load_widget_pos()


_pos_lock = threading.RLock()
_island_xid: Optional[int] = None
_island_size: Tuple[int, int] = WIDGET_GEOMETRIES["top_island"]
_island_pos = load_island_pos()
_island_override_redirect: bool = False
_island_mode: str = "widget"
_backdrop_capturer: Optional[DesktopBackdropCapturer] = None
_backdrop_lock = threading.Lock()
_drag_backdrop_lock = threading.Lock()
_drag_backdrop_event = threading.Event()
_drag_backdrop_target: Optional[Tuple[int, int]] = None
_drag_backdrop_worker_started: bool = False
_backdrop_exclude_xids: List[int] = []


def _drag_backdrop_worker_loop() -> None:
    while True:
        _drag_backdrop_event.wait()
        while True:
            with _drag_backdrop_lock:
                _drag_backdrop_event.clear()
                target = _drag_backdrop_target
                globals()["_drag_backdrop_target"] = None
            if target is None:
                break
            try:
                refresh_island_backdrop(target[0], target[1], raw_only=True)
            except Exception:
                pass
            time.sleep(0.01)


def schedule_drag_backdrop_refresh(x: int, y: int) -> None:
    """Coalesce drag-time backdrop captures on an async worker so pointer dragging never stalls."""
    global _drag_backdrop_target, _drag_backdrop_worker_started
    with _drag_backdrop_lock:
        _drag_backdrop_target = (int(x), int(y))
        if not _drag_backdrop_worker_started:
            _drag_backdrop_worker_started = True
            threading.Thread(
                target=_drag_backdrop_worker_loop,
                daemon=True,
                name="AuraStageDragBackdrop",
            ).start()
        _drag_backdrop_event.set()


def _get_backdrop_capturer() -> DesktopBackdropCapturer:
    global _backdrop_capturer
    with _backdrop_lock:
        if _backdrop_capturer is None:
            _backdrop_capturer = DesktopBackdropCapturer()
            atexit.register(_backdrop_capturer.close)
        return _backdrop_capturer


def set_backdrop_exclude_xids(xids: List[int]) -> None:
    global _backdrop_exclude_xids
    with _backdrop_lock:
        _backdrop_exclude_xids = [int(x) for x in xids if x]


def refresh_island_backdrop(
    x: Optional[int] = None,
    y: Optional[int] = None,
    raw_only: bool = False,
) -> int:
    with _pos_lock:
        xid = _island_xid
        ww, wh = _island_size
        if x is None and y is None and xid and _x11_mgr and not getattr(_x11_mgr, "_is_dragging", False):
            live = _x11_mgr.get_window_root_pos(xid)
            if live and live[0] >= 0 and live[1] >= 0:
                _island_pos["x"], _island_pos["y"] = live
        wx = int(x if x is not None else _island_pos.get("x", 0))
        wy = int(y if y is not None else _island_pos.get("y", 0))
    with _backdrop_lock:
        excl = list(_backdrop_exclude_xids)
    monitors = get_displays()
    _, ver = _get_backdrop_capturer().capture_and_blur(
        wx, wy, ww, wh, monitors=monitors, exclude_xids=excl, island_xid=xid, skip_blur=raw_only
    )
    return ver


def get_backdrop_version() -> int:
    with _backdrop_lock:
        if _backdrop_capturer is None:
            return 0
    _, ver = _backdrop_capturer.get_cached(raw=True)
    return ver


def get_backdrop_jpeg(raw: bool = False) -> Optional[bytes]:
    data, _ = _get_backdrop_capturer().get_cached(raw=raw)
    if data is None:
        refresh_island_backdrop(raw_only=raw)
        data, _ = _get_backdrop_capturer().get_cached(raw=raw)
    return data


def refresh_screen_backdrop(
    x: Optional[int] = None,
    y: Optional[int] = None,
) -> Dict[str, int]:
    with _pos_lock:
        xid = _island_xid
        ww, wh = _island_size
        if x is None and y is None and xid and _x11_mgr and not getattr(_x11_mgr, "_is_dragging", False):
            live = _x11_mgr.get_window_root_pos(xid)
            if live and live[0] >= 0 and live[1] >= 0:
                _island_pos["x"], _island_pos["y"] = live
        wx = int(x if x is not None else _island_pos.get("x", 0))
        wy = int(y if y is not None else _island_pos.get("y", 0))
    with _backdrop_lock:
        excl = list(_backdrop_exclude_xids)
    monitors = get_displays()
    _, meta = _get_backdrop_capturer().capture_screen_snapshot(
        wx, wy, ww, wh, monitors=monitors, exclude_xids=excl, island_xid=xid
    )
    return meta


def get_screen_backdrop_version() -> int:
    with _backdrop_lock:
        if _backdrop_capturer is None:
            return 0
    _, meta = _backdrop_capturer.get_screen_cached()
    return int(meta.get("version", 0))


def get_screen_backdrop_jpeg() -> Tuple[Optional[bytes], Dict[str, int]]:
    data, meta = _get_backdrop_capturer().get_screen_cached()
    if data is None:
        meta = refresh_screen_backdrop()
        data, meta = _get_backdrop_capturer().get_screen_cached()
    return data, meta
_callbacks_lock = threading.RLock()
_resize_callbacks: List[Callable[[int, int], None]] = []
_eval_callbacks: List[Callable[[str], None]] = []
_island_move_callbacks: List[Callable[[int, int], None]] = []
_island_drag_callbacks: List[Callable[[int, int], None]] = []
_lyrics_drag_callbacks: List[Callable[[Optional[str]], bool]] = []
_lyrics_resize_drag_callbacks: List[Callable[[str, Optional[str]], bool]] = []


def register_island_move_callback(cb: Callable[[int, int], None]):
    with _callbacks_lock:
        if cb not in _island_move_callbacks:
            _island_move_callbacks.append(cb)


def register_island_drag_callback(cb: Callable[[int, int], None]):
    with _callbacks_lock:
        if cb not in _island_drag_callbacks:
            _island_drag_callbacks.append(cb)


def register_lyrics_drag_callback(cb: Callable[[Optional[str]], bool]):
    with _callbacks_lock:
        if cb not in _lyrics_drag_callbacks:
            _lyrics_drag_callbacks.append(cb)


def register_lyrics_resize_drag_callback(cb: Callable[[str, Optional[str]], bool]):
    with _callbacks_lock:
        if cb not in _lyrics_resize_drag_callbacks:
            _lyrics_resize_drag_callbacks.append(cb)


def register_resize_callback(cb: Callable[[int, int], None]):
    global _resize_callbacks
    with _callbacks_lock:
        if cb not in _resize_callbacks:
            _resize_callbacks.append(cb)


def register_eval_callback(cb: Callable[[str], None]):
    global _eval_callbacks
    with _callbacks_lock:
        if cb not in _eval_callbacks:
            _eval_callbacks.append(cb)


_notch_services_lock = threading.Lock()
_notch_services: Optional[NotchServicesManager] = None


def _current_mpris_source() -> str:
    try:
        st = AuraStageIpcClient().get_state()
        if st and isinstance(st.get("track"), dict):
            return str(st["track"].get("source") or "")
    except Exception:
        pass
    return ""


def get_notch_services() -> NotchServicesManager:
    global _notch_services
    with _notch_services_lock:
        if _notch_services is None:
            enable_poller = os.environ.get("AURASTAGE_DISABLE_CLIPBOARD_POLLER") != "1"
            _notch_services = NotchServicesManager(CONFIG_DIR, enable_clipboard_poller=enable_poller)
            _notch_services.karaoke.set_source_getter(_current_mpris_source)
            cur = load_motion_settings()
            _notch_services.karaoke.update(
                enabled=False,
                engine="ai",
                vocal_level=cur.get("karaokeVocalLevel", 0),
                target_scope=cur.get("karaokeTargetScope", "active_player"),
                profile=cur.get("karaokeProfile", "cpu"),
            )
            atexit.register(_notch_services.shutdown_karaoke)
        return _notch_services


_island_clip_callbacks: List[Callable[[int, int, int, int, int], None]] = []
_island_pos_callbacks: List[Callable[[int, int], None]] = []
_island_focus_callbacks: List[Callable[[bool], None]] = []


def register_island_clip_callback(cb: Callable[[int, int, int, int, int], None]):
    with _callbacks_lock:
        if cb not in _island_clip_callbacks:
            _island_clip_callbacks.append(cb)


def register_island_pos_callback(cb: Callable[[int, int], None]):
    with _callbacks_lock:
        if cb not in _island_pos_callbacks:
            _island_pos_callbacks.append(cb)


def register_island_focus_callback(cb: Callable[[bool], None]):
    with _callbacks_lock:
        if cb not in _island_focus_callbacks:
            _island_focus_callbacks.append(cb)


def apply_island_focus(focused: bool) -> None:
    with _callbacks_lock:
        cbs = list(_island_focus_callbacks)
    for cb in cbs:
        try:
            cb(bool(focused))
        except Exception:
            pass


def notify_island_pos(x: int, y: int) -> None:
    with _callbacks_lock:
        cbs = list(_island_pos_callbacks)
    for cb in cbs:
        try:
            cb(int(x), int(y))
        except Exception:
            pass


def apply_island_clip(x: int, y: int, width: int, height: int, radius: int):
    with _callbacks_lock:
        cbs = list(_island_clip_callbacks)
    for cb in cbs:
        try:
            cb(int(x), int(y), int(width), int(height), int(radius))
        except Exception:
            pass


def eval_island_js(script: str):
    with _callbacks_lock:
        cbs = list(_eval_callbacks)
    for cb in cbs:
        try:
            cb(script)
        except Exception:
            pass


_last_persisted_pos: Dict[str, Tuple[int, int]] = {}


def save_island_pos(pos=None, widget_style: Optional[str] = None):
    global _island_pos, _pos_lock, _island_xid, _x11_mgr, _last_persisted_pos
    if _x11_mgr:
        _x11_mgr._is_dragging = False
    style = str(widget_style or load_motion_settings().get("nowPlayingWidget", "top_island"))
    with _pos_lock:
        if pos is not None:
            target = {"x": int(pos.get("x", _island_pos.get("x", 0))), "y": int(pos.get("y", _island_pos.get("y", 14)))}
            _island_pos["x"] = target["x"]
            _island_pos["y"] = target["y"]
        else:
            if _island_xid and _x11_mgr:
                live = _x11_mgr.get_window_root_pos(_island_xid)
                if live and (live[0] >= 0 and live[1] >= 0):
                    _island_pos["x"], _island_pos["y"] = live
            target = {"x": int(_island_pos.get("x", 0)), "y": int(_island_pos.get("y", 14))}
        schedule_drag_backdrop_refresh(target["x"], target["y"])

        coord = (target["x"], target["y"])
        if _last_persisted_pos.get(style) == coord:
            return
        _last_persisted_pos[style] = coord

    existing: Dict[str, Any] = {}
    try:
        if os.path.exists(ISLAND_CONFIG):
            with open(ISLAND_CONFIG, "r") as f:
                loaded = json.load(f)
                if isinstance(loaded, dict):
                    existing = loaded
    except Exception:
        existing = {}

    widgets = existing.get("widgets")
    if not isinstance(widgets, dict):
        widgets = {}
    widgets[style] = target
    existing["widgets"] = widgets
    if style == "top_island":
        existing["x"] = target["x"]
        existing["y"] = target["y"]

    tmp_file = ISLAND_CONFIG + ".tmp"
    try:
        with open(tmp_file, "w") as f:
            json.dump(existing, f)
        os.replace(tmp_file, ISLAND_CONFIG)
    except Exception:
        if os.path.exists(tmp_file):
            try:
                os.remove(tmp_file)
            except Exception:
                pass


def set_island_xid(xid: int):
    global _island_xid
    with _pos_lock:
        _island_xid = int(xid) if xid else None


def set_island_override_redirect(enabled: bool):
    global _island_override_redirect
    with _pos_lock:
        _island_override_redirect = bool(enabled)


def set_island_mode_state(mode: str):
    global _island_mode
    with _pos_lock:
        _island_mode = str(mode or "widget")


def get_island_xid():
    with _pos_lock:
        return _island_xid


def get_island_pos():
    global _island_xid, _island_pos, _pos_lock, _x11_mgr
    with _pos_lock:
        if _island_xid and _x11_mgr:
            live = _x11_mgr.get_window_root_pos(_island_xid)
            if live:
                _island_pos["x"], _island_pos["y"] = live
        return dict(_island_pos)


def start_island_window_drag(screen_x: int, screen_y: int):
    global _island_xid, _x11_mgr, _pos_lock, _island_override_redirect, _island_mode
    with _pos_lock:
        xid = _island_xid
        is_override = _island_override_redirect
        is_settings = (_island_mode == "settings")
        cur_w, cur_h = _island_size
        orig_x = int(_island_pos.get("x", 0))
        orig_y = int(_island_pos.get("y", 0))
    if xid and _x11_mgr and _x11_mgr._disp:
        # Ensure a screen-space backdrop exists for instant GPU cropping during drag
        if str(load_motion_settings().get("islandLook", "glass")) == "glass":
            try:
                if get_screen_backdrop_version() == 0:
                    threading.Thread(
                        target=lambda: refresh_screen_backdrop(orig_x, orig_y),
                        daemon=True,
                        name="AuraStageDragScreenInit",
                    ).start()
            except Exception:
                pass

        def _on_step(nx: int, ny: int) -> None:
            with _pos_lock:
                _island_pos["x"] = nx
                _island_pos["y"] = ny
            notify_island_pos(nx, ny)

        def _on_done(fx: int, fy: int) -> None:
            with _pos_lock:
                _island_pos["x"] = fx
                _island_pos["y"] = fy
            notify_island_pos(fx, fy)
            if str(load_motion_settings().get("islandLook", "glass")) == "glass":
                schedule_drag_backdrop_refresh(fx, fy)
            if not is_settings:
                save_island_pos({"x": fx, "y": fy})

        if is_override:
            live = _x11_mgr.get_window_root_pos(xid)
            if live:
                orig_x, orig_y = live
            _x11_mgr.start_override_drag_loop(
                xid, orig_x, orig_y, cur_w, cur_h, on_step=_on_step, on_done=_on_done
            )
            return
        _x11_mgr.start_window_drag(xid, int(screen_x), int(screen_y), on_step=_on_step, on_done=_on_done)
        return
    with _callbacks_lock:
        cbs = list(_island_drag_callbacks)
    for cb in cbs:
        try:
            cb(int(screen_x), int(screen_y))
        except Exception:
            pass


def set_island_pos(x: int, y: int):
    global _island_xid, _island_pos, _pos_lock, _x11_mgr, _x11_worker
    with _pos_lock:
        xid = _island_xid
        max_x = max(1920, _x11_mgr.screen_width) - 100
        max_y = max(1080, _x11_mgr.screen_height) - 40
        _island_pos["x"] = max(0, min(max_x, int(x)))
        _island_pos["y"] = max(0, min(max_y, int(y)))
        target_x, target_y = _island_pos["x"], _island_pos["y"]

    if xid and _x11_mgr and _x11_mgr._disp:
        _x11_worker.post(("move", xid, target_x, target_y))
    notify_island_pos(target_x, target_y)
    if str(load_motion_settings().get("islandLook", "glass")) == "glass":
        try:
            schedule_drag_backdrop_refresh(target_x, target_y)
        except Exception:
            pass
    with _callbacks_lock:
        cbs = list(_island_move_callbacks)
    for cb in cbs:
        try:
            cb(target_x, target_y)
        except Exception:
            pass


def move_island_window_delta(dx: int, dy: int):
    global _island_xid, _island_pos, _pos_lock, _x11_mgr, _x11_worker
    with _pos_lock:
        xid = _island_xid
        max_x = max(1920, _x11_mgr.screen_width) - 100
        max_y = max(1080, _x11_mgr.screen_height) - 40
        _island_pos["x"] = max(0, min(max_x, _island_pos["x"] + int(dx)))
        _island_pos["y"] = max(0, min(max_y, _island_pos["y"] + int(dy)))
        target_x, target_y = _island_pos["x"], _island_pos["y"]

    if xid and _x11_mgr and _x11_mgr._disp:
        _x11_worker.post(("move", xid, target_x, target_y))
    notify_island_pos(target_x, target_y)
    if str(load_motion_settings().get("islandLook", "glass")) == "glass":
        try:
            schedule_drag_backdrop_refresh(target_x, target_y)
        except Exception:
            pass
    with _callbacks_lock:
        cbs = list(_island_move_callbacks)
    for cb in cbs:
        try:
            cb(target_x, target_y)
        except Exception:
            pass


def resize_island_window(w: int, h: int):
    global _island_xid, _island_size, _x11_worker, _resize_callbacks
    target_w = max(120, int(w))
    target_h = max(32, int(h))
    with _pos_lock:
        xid = _island_xid
        _island_size = (target_w, target_h)

    with _callbacks_lock:
        callbacks = list(_resize_callbacks)

    if callbacks:
        for cb in callbacks:
            try:
                cb(target_w, target_h)
            except Exception:
                pass
    elif xid:
        _x11_worker.post(("resize", xid, target_w, target_h))


def reset_island_window():
    style = str(load_motion_settings().get("nowPlayingWidget", "top_island"))
    if style == "top_island" and _island_override_redirect:
        px = _primary_monitor_geo.get("x", 0)
        py = _primary_monitor_geo.get("y", 0)
        pw = _primary_monitor_geo.get("w", 1920)
        shape = str(load_motion_settings().get("islandShape", "classic"))
        target = {"x": px + max(0, (pw - 560) // 2), "y": py + (0 if shape == "classic" else 8)}
        set_island_pos(target["x"], target["y"])
        save_island_pos(target, widget_style=style)
        return
    default_pos = get_default_widget_pos(style)
    set_island_pos(default_pos["x"], default_pos["y"])
    save_island_pos(default_pos, widget_style=style)


def get_x11_manager() -> X11DisplayManager:
    return _x11_mgr


def set_desktop_geometry(width: int, height: int) -> None:
    """Update virtual desktop bounds used for island & lyrics coordinate clamping."""
    _x11_mgr.set_desktop_geometry(max(640, int(width)), max(480, int(height)))


# ─────────────────────────────────────────────────────────────────────────────
# 3b. LYRICS OVERLAY POSITION, RESIZE & EDIT-MODE COORDINATION
# ─────────────────────────────────────────────────────────────────────────────

LYRICS_CONFIG = os.path.join(CONFIG_DIR, "lyrics_window.json")
LYRICS_MIN_W = 300
LYRICS_MIN_H = 160
LYRICS_PRESETS: Dict[str, Tuple[int, int]] = {
    "compact": (520, 240),
    "medium": (760, 340),
    "large": (1080, 500),
}

_lyrics_lock = threading.RLock()
# Map of monitor_name -> {"xid": int, "x": int, "y": int, "w": int, "h": int, "orig_...": ...}
_lyrics_overlays: Dict[str, Dict[str, Any]] = {}
_lyrics_edit_mode: bool = False
_lyrics_geometry_callbacks: List[Callable[[Dict[str, Dict[str, Any]], bool], None]] = []
_lyrics_edit_callbacks: List[Callable[[bool], None]] = []


def compute_resized_rect(
    orig_x: int,
    orig_y: int,
    orig_w: int,
    orig_h: int,
    edge: str,
    dx: int,
    dy: int,
    desktop_w: int,
    desktop_h: int,
    min_w: int = LYRICS_MIN_W,
    min_h: int = LYRICS_MIN_H,
) -> Tuple[int, int, int, int]:
    """Compute clamped (x, y, w, h) for 8-edge/corner window resize."""
    nx, ny, nw, nh = int(orig_x), int(orig_y), int(orig_w), int(orig_h)
    e = (edge or "se").lower()
    max_w = max(min_w, int(desktop_w))
    max_h = max(min_h, int(desktop_h))

    if "e" in e:
        nw = max(min_w, min(max_w - max(0, nx), orig_w + int(dx)))
    if "s" in e:
        nh = max(min_h, min(max_h - max(0, ny), orig_h + int(dy)))
    if "w" in e:
        right = orig_x + orig_w
        cand_w = max(min_w, min(right, orig_w - int(dx)))
        nx = right - cand_w
        nw = cand_w
    if "n" in e:
        bottom = orig_y + orig_h
        cand_h = max(min_h, min(bottom, orig_h - int(dy)))
        ny = bottom - cand_h
        nh = cand_h

    return clamp_lyrics_geometry(nx, ny, nw, nh, max_w, max_h, min_w, min_h)


def clamp_lyrics_geometry(
    x: int,
    y: int,
    w: int,
    h: int,
    desktop_w: int,
    desktop_h: int,
    min_w: int = LYRICS_MIN_W,
    min_h: int = LYRICS_MIN_H,
) -> Tuple[int, int, int, int]:
    """Clamp lyrics overlay box to desktop boundaries with minimum dimensions."""
    dw = max(min_w, int(desktop_w))
    dh = max(min_h, int(desktop_h))
    cw = max(min_w, min(dw, int(w)))
    ch = max(min_h, min(dh, int(h)))
    cx = max(-max(0, cw - 100), min(max(0, dw - 100), int(x)))
    cy = max(0, min(max(0, dh - 60), int(y)))
    return cx, cy, cw, ch


def register_lyrics_geometry_callback(cb: Callable[[Dict[str, Dict[str, Any]], bool], None]) -> None:
    """Register callback(snapshot, sync_gtk) invoked when any lyrics overlay moves/resizes."""
    with _callbacks_lock:
        if cb not in _lyrics_geometry_callbacks:
            _lyrics_geometry_callbacks.append(cb)


def register_lyrics_edit_callback(cb: Callable[[bool], None]) -> None:
    """Register callback(enabled) invoked when lyrics Move/Resize Edit Mode toggles."""
    with _callbacks_lock:
        if cb not in _lyrics_edit_callbacks:
            _lyrics_edit_callbacks.append(cb)


def _notify_lyrics_geometry(snapshot: Dict[str, Dict[str, Any]], sync_gtk: bool = True) -> None:
    with _callbacks_lock:
        cbs = list(_lyrics_geometry_callbacks)
    for cb in cbs:
        try:
            cb(snapshot, sync_gtk)
        except Exception:
            pass


def get_lyrics_edit_mode() -> bool:
    with _lyrics_lock:
        return bool(_lyrics_edit_mode)


def set_lyrics_edit_mode(enabled: bool) -> bool:
    """Toggle interactive Move/Resize Edit Mode for the desktop lyrics overlay."""
    global _lyrics_edit_mode
    next_val = bool(enabled)
    with _lyrics_lock:
        _lyrics_edit_mode = next_val
    # If turning edit mode on while Desktop Lyrics was off, enable Desktop Lyrics so the user sees it.
    if next_val and not bool(load_motion_settings().get("lyricsOverlayEnabled", True)):
        save_motion_settings({"lyricsOverlayEnabled": True})
    if not next_val:
        save_lyrics_pos()
    with _callbacks_lock:
        cbs = list(_lyrics_edit_callbacks)
    for cb in cbs:
        try:
            cb(next_val)
        except Exception:
            pass
    return next_val


def set_lyrics_overlays(overlays: Dict[str, Dict[str, Any]]) -> None:
    """Register realized lyrics overlays with the bridge (preserves orig_* bounds)."""
    with _lyrics_lock:
        _lyrics_overlays.clear()
        for name, entry in overlays.items():
            item = dict(entry)
            item.setdefault("orig_x", item.get("x", 0))
            item.setdefault("orig_y", item.get("y", 0))
            item.setdefault("orig_w", item.get("w", 1920))
            item.setdefault("orig_h", item.get("h", 1080))
            _lyrics_overlays[name] = item


def update_lyrics_overlay_geometry(geometries: Dict[str, Dict[str, int]]) -> None:
    """Update x/y/w/h of registered lyrics overlays while preserving orig_* bounds."""
    with _lyrics_lock:
        for name, geom in geometries.items():
            if not isinstance(geom, dict):
                continue
            entry = _lyrics_overlays.get(name)
            if entry is None:
                entry = {
                    "orig_x": int(geom.get("x", 0)),
                    "orig_y": int(geom.get("y", 0)),
                    "orig_w": max(LYRICS_MIN_W, int(geom.get("w", 1920))),
                    "orig_h": max(LYRICS_MIN_H, int(geom.get("h", 1080))),
                }
                _lyrics_overlays[name] = entry
            entry["x"] = int(geom.get("x", entry.get("x", 0)))
            entry["y"] = int(geom.get("y", entry.get("y", 0)))
            entry["w"] = max(LYRICS_MIN_W, int(geom.get("w", entry.get("w", 1920))))
            entry["h"] = max(LYRICS_MIN_H, int(geom.get("h", entry.get("h", 1080))))
    save_lyrics_pos()


def load_lyrics_pos() -> Dict[str, Dict[str, int]]:
    """Load persisted per-monitor lyrics box geometries from disk."""
    try:
        if os.path.exists(LYRICS_CONFIG):
            with open(LYRICS_CONFIG, "r", encoding="utf-8") as f:
                raw = json.load(f)
                if isinstance(raw, dict):
                    out: Dict[str, Dict[str, int]] = {}
                    for k, v in raw.items():
                        if isinstance(v, dict) and all(fld in v for fld in ("x", "y", "w", "h")):
                            out[str(k)] = {
                                "x": int(v["x"]),
                                "y": int(v["y"]),
                                "w": max(LYRICS_MIN_W, int(v["w"])),
                                "h": max(LYRICS_MIN_H, int(v["h"])),
                            }
                    return out
    except Exception:
        pass
    return {}


def save_lyrics_pos() -> None:
    """Atomically persist current per-monitor lyrics box geometries."""
    tmp = f"{LYRICS_CONFIG}.tmp.{os.getpid()}"
    try:
        snapshot: Dict[str, Dict[str, int]] = {}
        with _lyrics_lock:
            for name, entry in _lyrics_overlays.items():
                snapshot[name] = {
                    "x": int(entry.get("x", 0)),
                    "y": int(entry.get("y", 0)),
                    "w": int(entry.get("w", 1920)),
                    "h": int(entry.get("h", 1080)),
                }
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(snapshot, f)
        os.replace(tmp, LYRICS_CONFIG)
    except Exception:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except Exception:
            pass


def get_lyrics_window_state() -> Dict[str, Any]:
    """Return current lyrics editMode flag and overlay geometries."""
    with _lyrics_lock:
        overlays = {
            name: {
                "x": int(e.get("x", 0)),
                "y": int(e.get("y", 0)),
                "w": int(e.get("w", 1920)),
                "h": int(e.get("h", 1080)),
                "orig_x": int(e.get("orig_x", 0)),
                "orig_y": int(e.get("orig_y", 0)),
                "orig_w": int(e.get("orig_w", 1920)),
                "orig_h": int(e.get("orig_h", 1080)),
            }
            for name, e in _lyrics_overlays.items()
        }
        return {"editMode": bool(_lyrics_edit_mode), "overlays": overlays}


def _target_monitor_names(mon_name: Optional[str]) -> List[str]:
    if mon_name and mon_name in _lyrics_overlays:
        return [mon_name]
    return list(_lyrics_overlays.keys())


def start_lyrics_window_drag(mon_name: Optional[str] = None) -> bool:
    """Start hardware-pointer drag loop for the target lyrics overlay (X11 or platform hook)."""
    with _lyrics_lock:
        names = _target_monitor_names(mon_name)
        if not names:
            return False
        target_name = names[0]
        entry = _lyrics_overlays.get(target_name)
        if not entry:
            return False
        xid = int(entry.get("xid") or 0)
        ox, oy = int(entry["x"]), int(entry["y"])
        ow, oh = int(entry["w"]), int(entry["h"])

    if not xid or not _x11_mgr._disp:
        with _callbacks_lock:
            cbs = list(_lyrics_drag_callbacks)
        for cb in cbs:
            try:
                if cb(mon_name):
                    return True
            except Exception:
                pass
        return False

    def _on_step(nx: int, ny: int) -> None:
        with _lyrics_lock:
            if target_name in _lyrics_overlays:
                _lyrics_overlays[target_name]["x"] = nx
                _lyrics_overlays[target_name]["y"] = ny

    def _on_done(fx: int, fy: int) -> None:
        with _lyrics_lock:
            if target_name in _lyrics_overlays:
                _lyrics_overlays[target_name]["x"] = fx
                _lyrics_overlays[target_name]["y"] = fy
                snap = {target_name: dict(_lyrics_overlays[target_name])}
            else:
                snap = {}
        save_lyrics_pos()
        if snap:
            _notify_lyrics_geometry(snap, sync_gtk=False)

    return _x11_mgr.start_override_drag_loop(xid, ox, oy, ow, oh, on_step=_on_step, on_done=_on_done)


def start_lyrics_window_resize(edge: str = "se", mon_name: Optional[str] = None) -> bool:
    """Start hardware-pointer 8-edge resize loop for the target lyrics overlay (X11 or platform hook)."""
    with _lyrics_lock:
        names = _target_monitor_names(mon_name)
        if not names:
            return False
        target_name = names[0]
        entry = _lyrics_overlays.get(target_name)
        if not entry:
            return False
        xid = int(entry.get("xid") or 0)
        ox, oy = int(entry["x"]), int(entry["y"])
        ow, oh = int(entry["w"]), int(entry["h"])

    if not xid or not _x11_mgr._disp:
        with _callbacks_lock:
            cbs = list(_lyrics_resize_drag_callbacks)
        for cb in cbs:
            try:
                if cb(edge, mon_name):
                    return True
            except Exception:
                pass
        return False

    def _on_step(nx: int, ny: int, nw: int, nh: int) -> None:
        with _lyrics_lock:
            if target_name in _lyrics_overlays:
                _lyrics_overlays[target_name].update({"x": nx, "y": ny, "w": nw, "h": nh})
                snap = {target_name: dict(_lyrics_overlays[target_name])}
            else:
                snap = {}
        if snap:
            _notify_lyrics_geometry(snap, sync_gtk=True)

    def _on_done(fx: int, fy: int, fw: int, fh: int) -> None:
        with _lyrics_lock:
            if target_name in _lyrics_overlays:
                _lyrics_overlays[target_name].update({"x": fx, "y": fy, "w": fw, "h": fh})
                snap = {target_name: dict(_lyrics_overlays[target_name])}
            else:
                snap = {}
        save_lyrics_pos()
        if snap:
            _notify_lyrics_geometry(snap, sync_gtk=True)

    return _x11_mgr.start_override_resize_loop(
        xid, edge, ox, oy, ow, oh, LYRICS_MIN_W, LYRICS_MIN_H, on_step=_on_step, on_done=_on_done
    )


def move_lyrics_window(delta_x: int, delta_y: int, mon_name: Optional[str] = None) -> None:
    """Shift target lyrics overlay(s) by (delta_x, delta_y) and notify callbacks."""
    dw = max(1920, _x11_mgr.screen_width)
    dh = max(1080, _x11_mgr.screen_height)
    with _lyrics_lock:
        snapshot: Dict[str, Dict[str, Any]] = {}
        for name in _target_monitor_names(mon_name):
            entry = _lyrics_overlays[name]
            cx, cy, cw, ch = clamp_lyrics_geometry(
                int(entry.get("x", 0)) + int(delta_x),
                int(entry.get("y", 0)) + int(delta_y),
                int(entry.get("w", 1920)),
                int(entry.get("h", 1080)),
                dw,
                dh,
            )
            entry.update({"x": cx, "y": cy, "w": cw, "h": ch})
            snapshot[name] = dict(entry)
    if snapshot:
        _notify_lyrics_geometry(snapshot, sync_gtk=False)


def resize_lyrics_window(
    width: int,
    height: int,
    x: Optional[int] = None,
    y: Optional[int] = None,
    mon_name: Optional[str] = None,
) -> None:
    """Resize target lyrics overlay(s) to (width, height) and optional (x, y)."""
    dw = max(1920, _x11_mgr.screen_width)
    dh = max(1080, _x11_mgr.screen_height)
    with _lyrics_lock:
        snapshot: Dict[str, Dict[str, Any]] = {}
        for name in _target_monitor_names(mon_name):
            entry = _lyrics_overlays[name]
            nx = int(x) if x is not None else int(entry.get("x", 0))
            ny = int(y) if y is not None else int(entry.get("y", 0))
            cx, cy, cw, ch = clamp_lyrics_geometry(nx, ny, int(width), int(height), dw, dh)
            entry.update({"x": cx, "y": cy, "w": cw, "h": ch})
            snapshot[name] = dict(entry)
    if snapshot:
        _notify_lyrics_geometry(snapshot, sync_gtk=True)
        save_lyrics_pos()


def set_lyrics_preset(preset: str, mon_name: Optional[str] = None) -> None:
    """Apply a quick size preset ('compact', 'medium', 'large', 'fullscreen')."""
    key = (preset or "").strip().lower()
    if key == "fullscreen":
        snap_lyrics_fullscreen(mon_name=mon_name)
        return
    dims = LYRICS_PRESETS.get(key)
    if not dims:
        return
    pw, ph = dims
    dw = max(1920, _x11_mgr.screen_width)
    dh = max(1080, _x11_mgr.screen_height)
    with _lyrics_lock:
        snapshot: Dict[str, Dict[str, Any]] = {}
        for name in _target_monitor_names(mon_name):
            entry = _lyrics_overlays[name]
            ox = int(entry.get("orig_x", 0))
            oy = int(entry.get("orig_y", 0))
            ow = int(entry.get("orig_w", 1920))
            oh = int(entry.get("orig_h", 1080))
            # Center around current box center (or monitor center if currently fullscreen)
            cur_w = int(entry.get("w", ow))
            cur_h = int(entry.get("h", oh))
            if cur_w >= ow - 20 and cur_h >= oh - 20:
                cx_center = ox + ow // 2
                cy_center = oy + int(oh * 0.52)
            else:
                cx_center = int(entry.get("x", ox)) + cur_w // 2
                cy_center = int(entry.get("y", oy)) + cur_h // 2
            nx, ny, nw, nh = clamp_lyrics_geometry(
                cx_center - pw // 2,
                cy_center - ph // 2,
                pw,
                ph,
                dw,
                dh,
            )
            entry.update({"x": nx, "y": ny, "w": nw, "h": nh})
            snapshot[name] = dict(entry)
    if snapshot:
        _notify_lyrics_geometry(snapshot, sync_gtk=True)
        save_lyrics_pos()


def snap_lyrics_fullscreen(mon_name: Optional[str] = None) -> None:
    """Restore target lyrics overlay(s) to original full-screen monitor geometry."""
    with _lyrics_lock:
        snapshot: Dict[str, Dict[str, Any]] = {}
        for name in _target_monitor_names(mon_name):
            entry = _lyrics_overlays[name]
            entry["x"] = int(entry.get("orig_x", entry.get("x", 0)))
            entry["y"] = int(entry.get("orig_y", entry.get("y", 0)))
            entry["w"] = int(entry.get("orig_w", entry.get("w", 1920)))
            entry["h"] = int(entry.get("orig_h", entry.get("h", 1080)))
            snapshot[name] = dict(entry)
    if snapshot:
        _notify_lyrics_geometry(snapshot, sync_gtk=True)
        save_lyrics_pos()


# ─────────────────────────────────────────────────────────────────────────────
# 4. HTTP REQUEST HANDLER & REST BRIDGE
# ─────────────────────────────────────────────────────────────────────────────

_wordsync_cache_lock = threading.Lock()
_wordsync_cache_key: Optional[str] = None
_wordsync_cache_lines: List[Dict[str, Any]] = []


def _parse_wordsync_cached(lyricsfile: Optional[str]) -> List[Dict[str, Any]]:
    """Parse word-sync YAML once per track change instead of every HTTP poll."""
    global _wordsync_cache_key, _wordsync_cache_lines
    if not lyricsfile:
        return []
    with _wordsync_cache_lock:
        if lyricsfile == _wordsync_cache_key:
            return _wordsync_cache_lines

    parsed_lines: List[Dict[str, Any]] = []
    try:
        import yaml
        loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
        parsed_yaml = yaml.load(lyricsfile, Loader=loader)
        if isinstance(parsed_yaml, dict) and "lines" in parsed_yaml:
            for line in parsed_yaml["lines"]:
                l_start = int(line.get("start_ms", 0))
                l_end = int(line.get("end_ms", l_start + 4000))
                raw_words = line.get("words", [])
                words = []
                for idx, w in enumerate(raw_words):
                    w_start = int(w.get("start_ms", l_start))
                    w_end = int(raw_words[idx + 1].get("start_ms", w_start + 300)) if idx + 1 < len(raw_words) else l_end
                    words.append({
                        "text": w.get("text", "").strip(),
                        "start_ms": w_start,
                        "end_ms": max(w_start + 120, w_end),
                    })
                parsed_lines.append({
                    "text": line.get("text", "").strip(),
                    "timestamp_ms": l_start,
                    "words": words,
                })
    except Exception:
        parsed_lines = []

    with _wordsync_cache_lock:
        _wordsync_cache_key = lyricsfile
        _wordsync_cache_lines = parsed_lines
    return parsed_lines


class AuraStageBridgeHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST_DIR, **kwargs)

    def setup(self):
        self.request.settimeout(5.0)
        super().setup()

    def log_message(self, format, *args):
        pass

    def _req_path(self) -> str:
        return urllib.parse.urlparse(getattr(self, "path", "") or "").path

    def _bridge_url(self) -> str:
        srv = getattr(self, "server", None)
        if srv is not None and getattr(srv, "server_address", None):
            try:
                return f"http://127.0.0.1:{int(srv.server_address[1])}"
            except Exception:
                pass
        return f"http://127.0.0.1:{get_bridge_port()}"

    def end_headers(self):
        origin = self.headers.get("Origin", "")
        is_ext_path = self._req_path() in _BROWSER_EXTENSION_PATHS
        if is_ext_path:
            if origin and is_allowed_extension_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Content-Type, X-Verse-Link-Token, X-Aura-Token, Authorization",
            )
        else:
            if _is_loopback_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Content-Type, X-Aura-Token, Authorization",
            )
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Expose-Headers", "X-Backdrop-Meta")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Connection", "close")
        self.close_connection = True
        super().end_headers()

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        is_ext_path = self._req_path() in _BROWSER_EXTENSION_PATHS
        allowed = is_allowed_extension_origin(origin) if is_ext_path else (not origin or _is_loopback_origin(origin))
        if not allowed:
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _send_json(self, status_code: int, data: Any):
        payload = json.dumps(data).encode("utf-8")
        try:
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except OSError as exc:
            if not _is_benign_socket_error(exc):
                raise

    def _authorize_post(self) -> bool:
        """Enforce loopback Origin and per-process bridge token for real HTTP POSTs."""
        if not hasattr(self, "client_address"):
            return True
        origin = self.headers.get("Origin", "")
        if origin and not _is_loopback_origin(origin):
            self._send_json(403, {"status": "error", "message": "Forbidden origin"})
            return False
        token = self.headers.get("X-Aura-Token", "").strip()
        if not token:
            auth = self.headers.get("Authorization", "").strip()
            if auth.lower().startswith("bearer "):
                token = auth[7:].strip()
        if not token or not hmac.compare_digest(token, _BRIDGE_TOKEN):
            self._send_json(401, {"status": "error", "message": "Unauthorized"})
            return False
        return True

    def _authorize_loopback_get(self) -> bool:
        origin = self.headers.get("Origin", "")
        if origin and not _is_loopback_origin(origin):
            self._send_json(403, {"status": "error", "message": "Forbidden origin"})
            return False
        return True

    def _authorize_extension_post(self) -> bool:
        origin = self.headers.get("Origin", "")
        if origin and not is_allowed_extension_origin(origin):
            self._send_json(403, {"status": "error", "message": "Forbidden origin"})
            return False
        token = self.headers.get("X-Verse-Link-Token", "").strip()
        if not get_browser_link().verify_token(token):
            self._send_json(401, {"status": "error", "message": "Unauthorized"})
            return False
        return True

    def _extension_settings_payload(self) -> Dict[str, str]:
        cur = load_motion_settings()
        return {
            "youtubeSyncMode": cur["youtubeSyncMode"],
            "youtubeCaptionLang": cur["youtubeCaptionLang"],
        }

    def _read_json_body(self, default_empty: bool = False, max_bytes: int = _MAX_POST_BYTES) -> Optional[Any]:
        """Parse a bounded JSON request body, returning None after sending an error response."""
        raw_len = self.headers.get("Content-Length", "0")
        try:
            content_length = int(raw_len)
        except (TypeError, ValueError):
            self._send_json(400, {"status": "error", "message": "Invalid Content-Length"})
            return None
        if content_length < 0:
            self._send_json(400, {"status": "error", "message": "Invalid Content-Length"})
            return None
        if content_length > max_bytes:
            self._send_json(413, {"status": "error", "message": "Payload too large"})
            return None
        if content_length == 0 and default_empty:
            return {}
        body = self.rfile.read(content_length)
        if not body and default_empty:
            return {}
        try:
            return json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send_json(400, {"status": "error", "message": f"Invalid JSON: {exc}"})
            return None

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/api/state":
            qs = urllib.parse.parse_qs(parsed.query)
            is_lite = qs.get("lite", ["0"])[0] == "1"
            client_lyrics_sig = qs.get("lyrics_sig", [""])[0]
            ipc = AuraStageIpcClient()

            raw_lrc = ""
            wordsync_lines: List[Dict[str, Any]] = []
            lyrics_source = "none"
            caption_label: Optional[str] = None
            if not is_lite:
                # Fetch lyrics BEFORE sampling state so slow remote LRC lookups never make track.position stale.
                lyrics_data = ipc.get_lyrics()
                raw_lrc = lyrics_data.get("raw_lrc") or ""
                raw_ws = lyrics_data.get("wordsync_lines")
                if isinstance(raw_ws, list) and len(raw_ws) > 0:
                    wordsync_lines = raw_ws
                else:
                    wordsync_lines = _parse_wordsync_cached(lyrics_data.get("lyricsfile"))
                lyrics_source = str(lyrics_data.get("lyrics_source") or "none")
                caption_label = lyrics_data.get("caption_label")

            state = _get_state_cached(ipc)

            track_dict = {
                "title": "Verse",
                "artist": "Ambient Record Player",
                "album": "Ready for Spotify",
                "duration": 240,
                "position": 0,
                "playing": False,
                "artwork_url": "",
                "source": "mpris",
            }

            if state and "track" in state and state["track"]:
                t = state["track"]
                dur = float(t.get("duration") or 240)
                pos = max(0.0, float(t.get("position") or 0))
                playing = bool(t.get("playing", False))
                captured_at = t.get("captured_at")
                if (
                    playing
                    and isinstance(captured_at, (int, float))
                    and not isinstance(captured_at, bool)
                    and math.isfinite(captured_at)
                    and captured_at > 0
                ):
                    elapsed = max(0.0, time.time() - float(captured_at))
                    if elapsed < 300.0:
                        pos = min(dur, pos + elapsed) if dur > 0 else pos + elapsed
                raw_src = str(t.get("source") or "")
                track_source = raw_src if raw_src.startswith("browser:") else "spotify_mpris"
                track_dict = {
                    "title": t.get("title") or "Unknown Track",
                    "artist": t.get("artist") or "Unknown Artist",
                    "album": t.get("album") or "",
                    "duration": dur,
                    "position": pos,
                    "playing": playing,
                    "artwork_url": _register_artwork_url(t.get("artwork_url") or ""),
                    "volume": float(t.get("volume", 1.0)),
                    "source": track_source,
                }

            lyrics_sig = ""
            lyrics_unchanged = False
            if not is_lite:
                sig_src = (
                    f"{track_dict['title']}::{track_dict['artist']}::"
                    f"{lyrics_source}::{caption_label or ''}::"
                    f"{len(raw_lrc)}::{len(wordsync_lines)}::"
                    f"{raw_lrc[:64]}::{raw_lrc[-64:]}"
                )
                lyrics_sig = hashlib.md5(sig_src.encode("utf-8", errors="ignore")).hexdigest()[:12]
                if client_lyrics_sig and client_lyrics_sig == lyrics_sig:
                    lyrics_unchanged = True
                    raw_lrc = ""
                    wordsync_lines = []

            payload: Dict[str, Any] = {
                "status": "ok",
                "track": track_dict,
                "lrc": raw_lrc,
                "wordsync_lines": wordsync_lines,
                "lyrics_source": lyrics_source,
                "caption_label": caption_label,
                "lyrics_sig": lyrics_sig,
                "settings": load_motion_settings(),
                "powerState": get_power_state(),
                "backdropVersion": get_backdrop_version(),
                "screenBackdropVersion": get_screen_backdrop_version(),
            }
            if lyrics_unchanged:
                payload["lyrics_unchanged"] = True

            # Return state WITH the full persisted motion settings and power state
            self._send_json(200, payload)
            return

        if parsed.path == "/api/backdrop":
            qs = urllib.parse.parse_qs(parsed.query)
            mode_arg = qs.get("mode", [""])[0]
            if mode_arg == "screen":
                data, meta = get_screen_backdrop_jpeg()
                if not data:
                    self.send_error(404, "Backdrop unavailable")
                    return
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("X-Backdrop-Meta", json.dumps(meta))
                self.end_headers()
                self.wfile.write(data)
                return
            want_raw = mode_arg == "raw"
            data = get_backdrop_jpeg(raw=want_raw)
            if not data:
                self.send_error(404, "Backdrop unavailable")
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if parsed.path.startswith("/api/artwork/"):
            token = parsed.path[len("/api/artwork/"):].strip("/")
            with _ARTWORK_LOCK:
                local_path = _ARTWORK_ALLOWLIST.get(token)
            if not local_path or not os.path.isfile(local_path):
                self.send_error(404, "Artwork not found")
                return
            try:
                with open(local_path, "rb") as f:
                    data = f.read()
                mime = _sniff_image_mime(data, local_path)
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except Exception:
                self.send_error(404, "Artwork unreadable")
            return

        if parsed.path == "/api/displays":
            self._send_json(200, {
                "status": "ok",
                "displays": get_displays(),
            })
            return

        if parsed.path == "/api/weather":
            ipc = AuraStageIpcClient()
            weather_data = ipc.get_weather()
            self._send_json(200, {
                "status": "ok",
                "weather": weather_data,
            })
            return

        if parsed.path == "/api/power-state":
            self._send_json(200, {
                "status": "ok",
                "powerState": get_power_state(),
            })
            return

        if parsed.path == "/api/beat":
            ipc = AuraStageIpcClient()
            self._send_json(200, {
                "status": "ok",
                "beat": _get_beat_cached(ipc),
            })
            return

        if parsed.path == "/api/settings":
            self._send_json(200, {
                "status": "ok",
                "settings": load_motion_settings(),
            })
            return

        if parsed.path == "/api/lyrics":
            ipc = AuraStageIpcClient()
            self._send_json(200, {"status": "ok", "data": ipc.get_lyrics()})
            return

        if parsed.path == "/api/diagnostics":
            ipc = AuraStageIpcClient()
            diag = ipc.get_diagnostics()
            bl_status = get_browser_link().get_status(self._bridge_url())
            if isinstance(diag, dict) and "player_connected" in diag:
                payload = {
                    "playerConnected": bool(diag.get("player_connected", False)),
                    "mprisPlayerName": str(diag.get("mpris_player_name") or ""),
                    "trackTitle": str(diag.get("track_title") or ""),
                    "trackArtist": str(diag.get("track_artist") or ""),
                    "lyricsSyncMode": str(diag.get("lyrics_sync_mode") or "none"),
                    "lyricsSource": str(diag.get("lyrics_source") or "none"),
                    "captionLabel": diag.get("caption_label"),
                    "browserConnected": bool(diag.get("browser_connected", False)) or bool(bl_status.get("connected", False)),
                    "browserName": str(diag.get("browser_name") or bl_status.get("browserName") or ""),
                    "audioCaptureActive": bool(diag.get("audio_capture_active", False)),
                }
            else:
                payload = build_diagnostics_payload(
                    ipc.get_state(),
                    ipc.get_lyrics(),
                    ipc.get_beat(),
                    browser_status=bl_status,
                )
            self._send_json(200, {"status": "ok", "diagnostics": payload})
            return

        if parsed.path == "/api/browser/status":
            if not self._authorize_loopback_get():
                return
            status_payload = get_browser_link().get_status(self._bridge_url())
            self._send_json(200, {"status": "ok", **status_payload})
            return

        if parsed.path == "/api/browser/extension.zip":
            if not self._authorize_loopback_get():
                return
            qs = urllib.parse.parse_qs(parsed.query)
            target_browser = qs.get("browser", ["chromium"])[0]
            try:
                zip_bytes = get_browser_link().build_extension_zip_bytes(
                    self._bridge_url(),
                    target_browser=target_browser,
                )
            except FileNotFoundError as exc:
                self._send_json(404, {"status": "error", "message": str(exc)})
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header(
                "Content-Disposition",
                'attachment; filename="Verse-Browser-Extension.zip"',
            )
            self.send_header("Content-Length", str(len(zip_bytes)))
            self.end_headers()
            self.wfile.write(zip_bytes)
            return

        if parsed.path == "/api/sync-offset":
            s = load_motion_settings()
            self._send_json(200, {
                "status": "ok",
                "syncOffsetMs": s["syncOffsetMs"],
                "syncOffsetTrackKey": s["syncOffsetTrackKey"],
            })
            return

        if parsed.path == "/api/island_pos":
            self._send_json(200, {"status": "ok", "pos": get_island_pos()})
            return

        if parsed.path == "/api/lyrics_window":
            self._send_json(200, {"status": "ok", **get_lyrics_window_state()})
            return

        if parsed.path == "/api/update/status":
            self._send_json(200, {"status": "ok", "update": get_update_manager().get_state()})
            return

        if parsed.path.startswith("/api/notch/"):
            self._handle_notch_get(parsed)
            return

        filepath = os.path.join(DIST_DIR, parsed.path.lstrip("/"))
        if not os.path.exists(filepath) and not parsed.path.startswith("/api/"):
            self.path = "/index.html"

        req_path = urllib.parse.urlparse(self.path).path
        if req_path in ("/", "/index.html"):
            index_path = os.path.join(DIST_DIR, "index.html")
            if os.path.isfile(index_path):
                try:
                    with open(index_path, "r", encoding="utf-8") as f:
                        html = f.read()
                    token_script = f"<script>window.__AURASTAGE_TOKEN={json.dumps(_BRIDGE_TOKEN)};</script>"
                    if "</head>" in html:
                        html = html.replace("</head>", f"{token_script}</head>", 1)
                    else:
                        html = token_script + html
                    body = html.encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                except OSError as exc:
                    if _is_benign_socket_error(exc):
                        return

        try:
            super().do_GET()
        except OSError as exc:
            if not _is_benign_socket_error(exc):
                raise

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in _BROWSER_EXTENSION_PATHS:
            if not self._authorize_extension_post():
                return
            self._handle_browser_extension_post(parsed)
            return
        if not self._authorize_post():
            return

        if parsed.path == "/api/browser/download-extension":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            if not isinstance(data, dict):
                self._send_json(400, {"status": "error", "message": "Expected JSON object"})
                return
            try:
                bl = get_browser_link()
                bridge_url = self._bridge_url()
                target_browser = data.get("targetBrowser", "chromium")
                result = bl.export_extension_bundle(bridge_url, target_browser=target_browser)
                if data.get("openFolder"):
                    bl.open_extension_folder(bridge_url)
                self._send_json(200, {"status": "ok", **result})
            except FileNotFoundError as exc:
                self._send_json(404, {"status": "error", "message": str(exc)})
            except Exception as exc:
                self._send_json(500, {"status": "error", "message": str(exc)})
            return

        if parsed.path == "/api/browser/open-folder":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            try:
                res = get_browser_link().open_extension_folder(self._bridge_url())
                self._send_json(200, {"status": "ok", **res})
            except FileNotFoundError as exc:
                self._send_json(404, {"status": "error", "message": str(exc)})
            except Exception as exc:
                self._send_json(500, {"status": "error", "message": str(exc)})
            return

        if parsed.path == "/api/browser/regenerate-token":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            bl = get_browser_link()
            bl.regenerate_token()
            self._send_json(200, {"status": "ok", **bl.get_status(self._bridge_url())})
            return

        if parsed.path == "/api/browser/disconnect":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            AuraStageIpcClient().clear_browser_state()
            invalidate_ipc_caches()
            bl = get_browser_link()
            bl.record_gone(reset_seen=True)
            self._send_json(200, {"status": "ok", **bl.get_status(self._bridge_url())})
            return

        if parsed.path == "/api/sync-offset":
            data = self._read_json_body()
            if data is None:
                return
            try:
                updated = save_motion_settings({
                    "syncOffsetMs": data.get("syncOffsetMs", 0),
                    "syncOffsetTrackKey": data.get("syncOffsetTrackKey", ""),
                })
                self._send_json(200, {"status": "ok", "settings": updated})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path == "/api/settings":
            data = self._read_json_body()
            if data is None:
                return
            try:
                target = data.get("settings", data)
                updated = save_motion_settings(target)
                self._send_json(200, {"status": "ok", "settings": updated})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path == "/api/update/check":
            try:
                state = get_update_manager().check_for_updates(background=True)
                self._send_json(200, {"status": "ok", "update": state})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path == "/api/update/download":
            try:
                state = get_update_manager().download_update(background=True)
                self._send_json(200, {"status": "ok", "update": state})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path == "/api/update/install":
            try:
                state = get_update_manager().install_update()
                self._send_json(200, {"status": "ok", "update": state})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path == "/api/update/open-release":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            try:
                opened = open_release_page(data.get("url"))
                self._send_json(200, {"status": "ok", "opened": opened})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        if parsed.path.startswith("/api/notch/"):
            self._handle_notch_post(parsed)
            return

        if parsed.path == "/api/command":
            data = self._read_json_body()
            if data is None:
                return
            try:
                action = data.get("action")
                payload = data.get("payload")
                if payload is None:
                    payload = data.get("value")

                if action == "debug_log":
                    debug_log_path = os.path.join(CONFIG_DIR, "aurastage_debug.log")
                    try:
                        with open(debug_log_path, "a", encoding="utf-8") as f:
                            f.write(f"{json.dumps(payload)}\n")
                    except OSError:
                        pass
                    self._send_json(200, {"status": "ok"})
                    return

                if action == "start_window_drag" and payload is not None:
                    off_x = int(payload.get("offsetX", payload.get("screenX", 50)))
                    off_y = int(payload.get("offsetY", payload.get("screenY", 20)))
                    start_island_window_drag(off_x, off_y)
                elif action == "move_island" and payload is not None:
                    move_island_window_delta(int(payload.get("deltaX", 0)), int(payload.get("deltaY", 0)))
                elif action == "set_island_pos" and payload is not None:
                    set_island_pos(payload.get("x", 2650), payload.get("y", 14))
                elif action == "save_island_pos":
                    with _pos_lock:
                        is_settings_mode = (_island_mode == "settings")
                    if not is_settings_mode:
                        save_island_pos()
                elif action == "resize_island" and payload is not None:
                    resize_island_window(int(payload.get("width", 440)), int(payload.get("height", 290)))
                elif action == "set_island_clip" and payload is not None:
                    apply_island_clip(
                        int(round(float(payload.get("x", 0)))),
                        int(round(float(payload.get("y", 0)))),
                        int(round(float(payload.get("width", 0)))),
                        int(round(float(payload.get("height", 0)))),
                        int(round(float(payload.get("radius", 24)))),
                    )
                elif action == "reset_island":
                    reset_island_window()
                elif action == "set_island_focus" and payload is not None:
                    focused = bool(payload.get("focused", False)) if isinstance(payload, dict) else bool(payload)
                    apply_island_focus(focused)
                elif action == "set_island_mode" and payload is not None:
                    mode = payload if isinstance(payload, str) else payload.get("mode", "compact")
                    if mode == "settings":
                        resize_island_window(540, 640)
                    elif mode == "expanded":
                        resize_island_window(560, 400)
                    else:
                        resize_island_window(320, 76)
                    eval_island_js(f"window.setIslandMode && window.setIslandMode({json.dumps(mode)});")
                elif action == "set_island_tab" and payload is not None:
                    tab = payload if isinstance(payload, str) else payload.get("tab", "player")
                    eval_island_js(f"window.setIslandTab && window.setIslandTab({json.dumps(tab)});")
                elif action == "eval_js" and payload is not None:
                    script = payload if isinstance(payload, str) else payload.get("script", "")
                    eval_island_js(script)
                elif action == "open_preview":
                    trigger_open_preview()
                elif action == "quit":
                    trigger_quit()
                elif action == "play_pause":
                    ipc = AuraStageIpcClient()
                    st = ipc.get_state()
                    src = str(((st or {}).get("track") or {}).get("source") or "")
                    if src.startswith("browser:"):
                        get_browser_link().enqueue_command("toggle")
                    else:
                        ipc.player_action(action)
                    invalidate_ipc_caches()
                elif action in ["next", "previous"]:
                    ipc = AuraStageIpcClient()
                    ipc.player_action(action)
                    invalidate_ipc_caches()
                elif action == "seek" and payload is not None:
                    ipc = AuraStageIpcClient()
                    st = ipc.get_state()
                    src = str(((st or {}).get("track") or {}).get("source") or "")
                    if src.startswith("browser:"):
                        get_browser_link().enqueue_command("seek", float(payload))
                    else:
                        ipc.set_position(float(payload))
                    invalidate_ipc_caches()
                elif action == "seek_delta" and payload is not None:
                    ipc = AuraStageIpcClient()
                    st = ipc.get_state()
                    src = str(((st or {}).get("track") or {}).get("source") or "")
                    if src.startswith("browser:"):
                        get_browser_link().enqueue_command("skip", float(payload))
                    else:
                        ipc.seek_delta(float(payload))
                    invalidate_ipc_caches()
                elif action == "set_volume" and payload is not None:
                    ipc = AuraStageIpcClient()
                    ipc.set_volume(float(payload))
                    invalidate_ipc_caches()
                elif action == "save_settings" and payload is not None:
                    updated = save_motion_settings(payload)
                    self._send_json(200, {"status": "ok", "dispatched": action, "settings": updated})
                    return
                elif action == "set_palette" and payload is not None:
                    set_current_palette(payload)
                    self._send_json(200, {"status": "ok", "dispatched": action})
                    return
                elif action == "set_window_level":
                    level = payload or "below"
                    try:
                        import subprocess
                        out = subprocess.check_output(["xwininfo", "-root", "-tree"], timeout=1.0).decode()
                        win_ids = [line.strip().split()[0] for line in out.splitlines() if "aurastage" in line or "AuraStage" in line]
                        for wid in win_ids:
                            if level == "below":
                                subprocess.run(["xprop", "-id", wid, "-f", "_NET_WM_STATE", "32a", "-set", "_NET_WM_STATE", "_NET_WM_STATE_BELOW"], check=False, timeout=1.0)
                            else:
                                subprocess.run(["xprop", "-id", wid, "-remove", "_NET_WM_STATE"], check=False, timeout=1.0)
                    except Exception:
                        pass

                # ── Lyrics overlay edit mode, move, resize, presets, snap ──
                elif action == "set_lyrics_edit":
                    enabled = bool(payload.get("enabled", False)) if isinstance(payload, dict) else bool(payload)
                    cur = set_lyrics_edit_mode(enabled)
                    self._send_json(200, {"status": "ok", "dispatched": action, "editMode": cur})
                    return
                elif action == "toggle_lyrics_edit":
                    cur = set_lyrics_edit_mode(not get_lyrics_edit_mode())
                    self._send_json(200, {"status": "ok", "dispatched": action, "editMode": cur})
                    return
                elif action == "start_lyrics_drag":
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    started = start_lyrics_window_drag(mon_name=mon)
                    self._send_json(200, {"status": "ok", "dispatched": action, "started": started})
                    return
                elif action == "start_lyrics_resize" and payload is not None:
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    edge = str(payload.get("edge", "se")) if isinstance(payload, dict) else "se"
                    started = start_lyrics_window_resize(edge=edge, mon_name=mon)
                    self._send_json(200, {"status": "ok", "dispatched": action, "started": started})
                    return
                elif action == "move_lyrics" and payload is not None:
                    dx = int(payload.get("deltaX", 0))
                    dy = int(payload.get("deltaY", 0))
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    move_lyrics_window(dx, dy, mon_name=mon)
                elif action == "resize_lyrics" and payload is not None:
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    resize_lyrics_window(
                        int(payload.get("width", 800)),
                        int(payload.get("height", 400)),
                        x=payload.get("x"),
                        y=payload.get("y"),
                        mon_name=mon,
                    )
                elif action == "set_lyrics_preset" and payload is not None:
                    preset = payload.get("preset", "medium") if isinstance(payload, dict) else str(payload)
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    set_lyrics_preset(str(preset), mon_name=mon)
                elif action == "save_lyrics_pos":
                    save_lyrics_pos()
                elif action == "snap_lyrics_fullscreen":
                    mon = payload.get("mon") if isinstance(payload, dict) else None
                    snap_lyrics_fullscreen(mon_name=mon)
                elif action == "check_updates":
                    self._send_json(200, {"status": "ok", "dispatched": action, "update": get_update_manager().check_for_updates(background=True)})
                    return
                elif action == "download_update":
                    self._send_json(200, {"status": "ok", "dispatched": action, "update": get_update_manager().download_update(background=True)})
                    return
                elif action == "install_update":
                    self._send_json(200, {"status": "ok", "dispatched": action, "update": get_update_manager().install_update()})
                    return
                elif action == "open_release_page":
                    url = payload.get("url") if isinstance(payload, dict) else (payload if isinstance(payload, str) else None)
                    self._send_json(200, {"status": "ok", "dispatched": action, "opened": open_release_page(url)})
                    return

                self._send_json(200, {"status": "ok", "dispatched": action})
            except Exception as e:
                self._send_json(500, {"status": "error", "message": str(e)})
            return

        self.send_response(404)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _handle_browser_extension_post(self, parsed: urllib.parse.ParseResult) -> None:
        bl = get_browser_link()
        path = parsed.path
        if path == "/api/browser/sync":
            data = self._read_json_body(max_bytes=_MAX_BROWSER_SYNC_BYTES)
            if data is None:
                return
            if not isinstance(data, dict):
                self._send_json(400, {"status": "error", "message": "Expected JSON object"})
                return
            bl.record_sync(data)
            AuraStageIpcClient().browser_sync(data)
            invalidate_ipc_caches()
            self._send_json(200, {
                "status": "ok",
                "commands": bl.pop_commands(),
                "settings": self._extension_settings_payload(),
            })
            return

        if path == "/api/browser/heartbeat":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            if not isinstance(data, dict):
                self._send_json(400, {"status": "error", "message": "Expected JSON object"})
                return
            bl.record_heartbeat(data)
            this_cmds = bl.pop_commands()
            self._send_json(200, {
                "status": "ok",
                "commands": this_cmds,
                "settings": self._extension_settings_payload(),
            })
            return

        if path == "/api/browser/gone":
            data = self._read_json_body(default_empty=True)
            if data is None:
                return
            bl.record_gone()
            AuraStageIpcClient().clear_browser_state()
            invalidate_ipc_caches()
            self._send_json(200, {"status": "ok"})
            return

        self._send_json(404, {"status": "error", "message": "Not found"})

    def _handle_notch_get(self, parsed: urllib.parse.ParseResult) -> None:
        svc = get_notch_services()
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)
        try:
            if path == "/api/notch/system":
                self._send_json(200, {"status": "ok", "system": svc.get_system_stats()})
                return
            if path == "/api/notch/privacy":
                self._send_json(200, {"status": "ok", "privacy": svc.get_privacy_status()})
                return
            if path == "/api/notch/controls/focus":
                self._send_json(200, {"status": "ok", "focus": svc.get_focus_state()})
                return
            if path == "/api/notch/controls/volume":
                self._send_json(200, {"status": "ok", "volume": svc.get_system_volume()})
                return
            if path == "/api/notch/mixer":
                self._send_json(200, {"status": "ok", **svc.list_mixer_apps()})
                return
            if path == "/api/notch/karaoke/status":
                self._send_json(200, {"status": "ok", "karaoke": svc.get_karaoke_status()})
                return
            if path == "/api/notch/clipboard":
                self._send_json(200, {"status": "ok", "items": svc.get_clipboard_items()})
                return
            if path == "/api/notch/shelf":
                self._send_json(200, {"status": "ok", "items": svc.get_shelf_items()})
                return
            if path == "/api/notch/convert/capabilities":
                self._send_json(200, {"status": "ok", "capabilities": svc.get_convert_capabilities()})
                return
            if path.startswith("/api/notch/convert/download/"):
                token = path[len("/api/notch/convert/download/"):].strip("/")
                fpath = svc.resolve_download_path(token)
                if not fpath:
                    self.send_error(404, "File not found")
                    return
                with open(fpath, "rb") as f:
                    data = f.read()
                fname = os.path.basename(fpath)
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/notch/vault/status":
                self._send_json(200, {"status": "ok", "vault": svc.get_vault_status()})
                return
            if path == "/api/notch/vault/items":
                self._send_json(200, {"status": "ok", **svc.get_vault_items()})
                return
            if path == "/api/notch/ask/config":
                self._send_json(200, {"status": "ok", "config": svc.get_ask_config()})
                return
            if path == "/api/notch/agents":
                self._send_json(200, {"status": "ok", "agents": svc.get_running_agents(), "checkedAt": int(time.time() * 1000)})
                return
            if path == "/api/notch/agents/focus":
                self._send_json(200, {"status": "ok", **svc.focus_agent(data)})
                return
            if path == "/api/notch/agents/report":
                self._send_json(200, {"status": "ok", **svc.report_agent(data)})
                return
            if path == "/api/notch/trading/config":
                self._send_json(200, {"status": "ok", "config": svc.get_trading_config()})
                return
            if path == "/api/notch/trading/summary":
                self._send_json(200, {"status": "ok", "trading": svc.get_trading_summary()})
                return
            if path == "/api/notch/trading/edgrapi":
                view = qs.get("view", ["congress"])[0]
                ticker = qs.get("ticker", [""])[0]
                force = qs.get("force", ["0"])[0].lower() in ("1", "true", "yes")
                self._send_json(200, {"status": "ok", "result": svc.query_edgrapi(view, ticker, force)})
                return
            if path == "/api/notch/trading/chart":
                ticker = qs.get("ticker", [""])[0]
                rng = qs.get("range", ["1mo"])[0]
                self._send_json(200, {"status": "ok", "chart": svc.get_trading_chart(ticker, rng)})
                return
            if path == "/api/notch/trading/charts":
                raw_tickers = qs.get("tickers", [""])[0]
                tickers_list = [t.strip() for t in raw_tickers.split(",") if t.strip()] if raw_tickers else None
                rng = qs.get("range", ["5d"])[0]
                self._send_json(200, {"status": "ok", "charts": svc.get_trading_watchlist_charts(tickers_list, rng)})
                return
            if path == "/api/notch/discord/config":
                self._send_json(200, {"status": "ok", "config": svc.get_discord_config()})
                return
            if path == "/api/notch/discord/status":
                self._send_json(200, {"status": "ok", "discord": svc.get_discord_status()})
                return
            if path == "/api/notch/weather/search":
                q = qs.get("q", [""])[0]
                self._send_json(200, {"status": "ok", "results": svc.search_weather_cities(q)})
                return
            if path == "/api/notch/weather":
                raw_lat = qs.get("lat", [None])[0]
                raw_lon = qs.get("lon", [None])[0]
                lat = float(raw_lat) if raw_lat not in (None, "") else None
                lon = float(raw_lon) if raw_lon not in (None, "") else None
                city = qs.get("city", [""])[0]
                unit = qs.get("unit", ["c"])[0]
                self._send_json(200, {"status": "ok", "weather": svc.get_enhanced_weather(lat, lon, city, unit)})
                return
            if path.startswith("/api/notch/store/"):
                key = path[len("/api/notch/store/"):].strip("/")
                self._send_json(200, {"status": "ok", "value": svc.get_store(key)})
                return
            self._send_json(404, {"status": "error", "message": "Not found"})
        except ValueError as exc:
            self._send_json(400, {"status": "error", "message": str(exc)})
        except KeyError as exc:
            self._send_json(404, {"status": "error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"status": "error", "message": str(exc)})

    def _handle_notch_post(self, parsed: urllib.parse.ParseResult) -> None:
        svc = get_notch_services()
        path = parsed.path
        large_upload = path in ("/api/notch/shelf/add", "/api/notch/convert")
        data = self._read_json_body(
            default_empty=True,
            max_bytes=(16 * 1024 * 1024) if large_upload else _MAX_POST_BYTES,
        )
        if data is None:
            return
        if not isinstance(data, dict):
            self._send_json(400, {"status": "error", "message": "Expected JSON object"})
            return
        try:
            if path == "/api/notch/controls/focus":
                self._send_json(200, {"status": "ok", "focus": svc.set_focus_state(bool(data.get("active", False)))})
                return
            if path == "/api/notch/controls/volume":
                lvl = float(data["level"]) if data.get("level") is not None else None
                muted = bool(data["muted"]) if data.get("muted") is not None else None
                self._send_json(200, {"status": "ok", "volume": svc.set_system_volume(lvl, muted)})
                return
            if path == "/api/notch/mixer":
                lvl = float(data["level"]) if data.get("level") is not None else None
                muted = bool(data["muted"]) if data.get("muted") is not None else None
                res = svc.set_mixer_app(str(data.get("id") or "system"), lvl, muted)
                self._send_json(200, {"status": "ok", **res})
                return
            if path == "/api/notch/karaoke":
                cur_settings = load_motion_settings()
                patch_settings: Dict[str, Any] = {}
                if "engine" in data and data.get("engine") is not None:
                    patch_settings["karaokeEngine"] = "ai"
                if "profile" in data and data.get("profile") in ("cpu", "gpu"):
                    patch_settings["karaokeProfile"] = data["profile"]
                if "vocalLevel" in data and data.get("vocalLevel") is not None:
                    patch_settings["karaokeVocalLevel"] = _norm_int(data.get("vocalLevel"), 0, 100, 0)
                if "targetScope" in data and data.get("targetScope") in ("active_player", "all_media"):
                    patch_settings["karaokeTargetScope"] = data["targetScope"]
                enabled_arg = bool(data["enabled"]) if "enabled" in data and data.get("enabled") is not None else None
                if enabled_arg is True and not bool(cur_settings.get("lyricsOverlayEnabled", True)):
                    patch_settings["lyricsOverlayEnabled"] = True
                if patch_settings:
                    cur_settings = save_motion_settings(patch_settings)
                active_src = str(data.get("activeSource") or "") or _current_mpris_source()
                selected_profile = patch_settings.get("karaokeProfile", cur_settings.get("karaokeProfile", "cpu"))
                if hasattr(svc, "karaoke") and svc.karaoke is not None:
                    status = svc.karaoke.update(
                        enabled=enabled_arg,
                        engine="ai",
                        vocal_level=patch_settings.get("karaokeVocalLevel", cur_settings.get("karaokeVocalLevel", 0)),
                        target_scope=patch_settings.get("karaokeTargetScope", cur_settings.get("karaokeTargetScope", "active_player")),
                        active_source=active_src,
                        profile=selected_profile,
                    )
                else:
                    status = svc.set_karaoke_state(
                        enabled=enabled_arg,
                        engine="ai",
                        vocal_level=patch_settings.get("karaokeVocalLevel", cur_settings.get("karaokeVocalLevel", 0)),
                        target_scope=patch_settings.get("karaokeTargetScope", cur_settings.get("karaokeTargetScope", "active_player")),
                        active_source=active_src,
                    )
                self._send_json(200, {"status": "ok", "karaoke": status, "settings": cur_settings})
                return
            if path == "/api/notch/karaoke/install-ai":
                req_profile = _norm_choice(
                    data.get("profile"),
                    ("cpu", "gpu"),
                    load_motion_settings().get("karaokeProfile", "cpu"),
                )
                if hasattr(svc, "karaoke") and svc.karaoke is not None:
                    status = svc.karaoke.install_ai_runtime(background=True, profile=req_profile)
                else:
                    status = svc.install_karaoke_ai(background=True)
                self._send_json(200, {"status": "ok", "karaoke": status})
                return
            if path == "/api/notch/karaoke/recover":
                self._send_json(200, {"status": "ok", "karaoke": svc.recover_karaoke()})
                return
            if path == "/api/notch/media/focus-app":
                ok = svc.focus_playing_app(str(data.get("source") or ""), str(data.get("title") or ""))
                self._send_json(200, {"status": "ok", "focused": ok})
                return
            if path == "/api/notch/clipboard/copy":
                ok = svc.copy_clipboard_item(str(data.get("id") or ""))
                self._send_json(200, {"status": "ok", "copied": ok})
                return
            if path == "/api/notch/clipboard/delete":
                self._send_json(200, {"status": "ok", "items": svc.delete_clipboard_item(str(data.get("id") or ""))})
                return
            if path == "/api/notch/clipboard/clear":
                self._send_json(200, {"status": "ok", "items": svc.clear_clipboard_items()})
                return
            if path == "/api/notch/shelf/add":
                items = svc.add_shelf_items(paths=data.get("paths"), uploads=data.get("uploads"))
                self._send_json(200, {"status": "ok", "items": items})
                return
            if path in (
                "/api/notch/shelf/open",
                "/api/notch/shelf/reveal",
                "/api/notch/shelf/copy",
                "/api/notch/shelf/delete",
                "/api/notch/shelf/clear",
            ):
                act = path.rsplit("/", 1)[1]
                self._send_json(200, {"status": "ok", **svc.shelf_action(str(data.get("id") or ""), act)})
                return
            if path == "/api/notch/convert":
                res = svc.convert_file(
                    target_format=str(data.get("targetFormat") or ""),
                    path=data.get("path"),
                    upload=data.get("upload"),
                )
                self._send_json(200, {"status": "ok", **res})
                return
            if path == "/api/notch/vault/setup":
                self._send_json(200, {"status": "ok", "vault": svc.vault_setup(str(data.get("pin") or ""))})
                return
            if path == "/api/notch/vault/unlock":
                self._send_json(200, {"status": "ok", "vault": svc.vault_unlock(str(data.get("pin") or ""))})
                return
            if path == "/api/notch/vault/lock":
                self._send_json(200, {"status": "ok", "vault": svc.vault_lock()})
                return
            if path == "/api/notch/vault/reset":
                self._send_json(200, {"status": "ok", "vault": svc.vault_reset()})
                return
            if path == "/api/notch/vault/settings":
                res = svc.vault_update_settings(
                    pin=str(data.get("pin") or ""),
                    require_pin_passwords=data.get("requirePinPasswords"),
                    require_pin_totp=data.get("requirePinTotp"),
                    new_pin=data.get("newPin"),
                )
                self._send_json(200, {"status": "ok", "vault": res})
                return
            if path == "/api/notch/vault/passwords":
                res = svc.vault_upsert_password(
                    name=str(data.get("name") or ""),
                    username=str(data.get("username") or ""),
                    password=str(data.get("password") or ""),
                    item_id=data.get("id"),
                )
                self._send_json(200, {"status": "ok", **res})
                return
            if path == "/api/notch/vault/passwords/reveal":
                pw = svc.vault_reveal_password(str(data.get("id") or ""))
                self._send_json(200, {"status": "ok", "password": pw})
                return
            if path == "/api/notch/vault/passwords/copy":
                ok = svc.vault_copy_password(str(data.get("id") or ""), str(data.get("field") or "password"))
                self._send_json(200, {"status": "ok", "copied": ok})
                return
            if path == "/api/notch/vault/passwords/delete":
                self._send_json(200, {"status": "ok", **svc.vault_delete_password(str(data.get("id") or ""))})
                return
            if path == "/api/notch/vault/totp":
                res = svc.vault_add_totp(
                    label=str(data.get("label") or ""),
                    issuer=str(data.get("issuer") or ""),
                    secret=str(data.get("secret") or ""),
                    otpauth_uri=str(data.get("otpauthUri") or ""),
                )
                self._send_json(200, {"status": "ok", **res})
                return
            if path == "/api/notch/vault/totp/copy":
                ok = svc.vault_copy_totp(str(data.get("id") or ""))
                self._send_json(200, {"status": "ok", "copied": ok})
                return
            if path == "/api/notch/vault/totp/delete":
                self._send_json(200, {"status": "ok", **svc.vault_delete_totp(str(data.get("id") or ""))})
                return
            if path == "/api/notch/ask/config":
                self._send_json(200, {"status": "ok", "config": svc.save_ask_config(data)})
                return
            if path == "/api/notch/ask/chat":
                msgs = data.get("messages") or []
                if not isinstance(msgs, list) or not msgs:
                    self._send_json(400, {"status": "error", "message": "Messages required"})
                    return
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "close")
                self.end_headers()
                try:
                    for delta in svc.stream_ask_chat(
                        messages=msgs,
                        provider=data.get("provider"),
                        model=data.get("model"),
                        base_url=data.get("baseUrl"),
                        effort=data.get("effort"),
                    ):
                        chunk = f"data: {json.dumps({'delta': delta})}\n\n".encode("utf-8")
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    self.wfile.write(b'data: {"done": true}\n\n')
                    self.wfile.flush()
                except Exception as exc:
                    err_chunk = f"data: {json.dumps({'error': str(exc)})}\n\n".encode("utf-8")
                    try:
                        self.wfile.write(err_chunk)
                        self.wfile.flush()
                    except OSError:
                        pass
                return
            if path == "/api/notch/agents/focus":
                self._send_json(200, {"status": "ok", **svc.focus_agent(data)})
                return
            if path == "/api/notch/agents/report":
                self._send_json(200, {"status": "ok", **svc.report_agent(data)})
                return
            if path == "/api/notch/trading/config":
                self._send_json(200, {"status": "ok", "config": svc.save_trading_config(data)})
                return
            if path == "/api/notch/discord/config":
                self._send_json(200, {"status": "ok", "config": svc.save_discord_config(data)})
                return
            if path == "/api/notch/discord/action":
                self._send_json(200, {"status": "ok", "discord": svc.discord_action(str(data.get("action") or ""))})
                return
            if path.startswith("/api/notch/store/"):
                key = path[len("/api/notch/store/"):].strip("/")
                val = svc.set_store(key, data.get("value"))
                self._send_json(200, {"status": "ok", "value": val})
                return
            self._send_json(404, {"status": "error", "message": "Not found"})
        except PermissionError as exc:
            self._send_json(403, {"status": "error", "message": str(exc)})
        except ValueError as exc:
            self._send_json(400, {"status": "error", "message": str(exc)})
        except KeyError as exc:
            self._send_json(404, {"status": "error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"status": "error", "message": str(exc)})


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = sys.platform != "win32"
    daemon_threads = True

    def handle_error(self, request, client_address):
        _exc_type, exc, _tb = sys.exc_info()
        if exc is not None and _is_benign_socket_error(exc):
            return
        super().handle_error(request, client_address)


_server_lock = threading.Lock()
_server_instance: Optional[ThreadedTCPServer] = None
_active_bridge_port: int = PORT


def get_bridge_port() -> int:
    """Return the active bound bridge port, or the configured default before startup."""
    srv = _server_instance
    if srv is not None:
        try:
            return int(srv.server_address[1])
        except Exception:
            pass
    return _active_bridge_port


def _is_addr_in_use_error(exc: OSError) -> bool:
    return getattr(exc, "errno", None) in (errno.EADDRINUSE, 48, 98, 10048) or getattr(exc, "winerror", None) in (10048, 10013)


def _candidate_bridge_ports(port: int, allow_fallback: bool = True) -> List[int]:
    if port <= 0 or not allow_fallback:
        return [max(0, int(port))]
    candidates = [p for p in range(int(port), min(65536, int(port) + 20))]
    candidates.append(0)
    return candidates


def start_bridge_server(port: int = PORT, allow_fallback: bool = True) -> ThreadedTCPServer:
    global _server_instance, _active_bridge_port
    with _server_lock:
        if _server_instance is not None:
            return _server_instance
        _write_bridge_token()
        server: Optional[ThreadedTCPServer] = None
        candidates = _candidate_bridge_ports(port, allow_fallback=allow_fallback)
        for idx, candidate in enumerate(candidates):
            try:
                server = ThreadedTCPServer(("127.0.0.1", candidate), AuraStageBridgeHandler)
                break
            except OSError as exc:
                if not _is_addr_in_use_error(exc) or idx == len(candidates) - 1:
                    raise
        assert server is not None
        bound_port = int(server.server_address[1])
        _active_bridge_port = bound_port
        if port > 0 and bound_port != port:
            print(f"[AuraStage] Port {port} busy; bound bridge server on http://127.0.0.1:{bound_port}")
        thread = threading.Thread(target=server.serve_forever, daemon=True, name="AuraStageBridgeServer")
        thread.start()
        _server_instance = server
        if bound_port != 0 and os.environ.get("AURASTAGE_DISABLE_AUTO_UPDATE") != "1":
            def _auto_check():
                try:
                    if load_motion_settings().get("autoCheckUpdates", True):
                        get_update_manager().check_for_updates(background=True)
                except Exception:
                    pass
            timer = threading.Timer(5.0, _auto_check)
            timer.daemon = True
            timer.start()
        return server


if __name__ == "__main__":
    srv = start_bridge_server(PORT)
    active_port = int(srv.server_address[1])
    print(f"Starting Verse Bridge Server on http://127.0.0.1:{active_port} (Serving {DIST_DIR})")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        srv.shutdown()
