"""
Verse Browser Link Manager: pairing token persistence, extension origin checks,
installed browser detection, pre-linked extension ZIP/unpacked export, and
bounded playback command queueing for the companion browser extension.
"""

import collections
import hmac
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from typing import Any, Callable, Deque, Dict, List, Optional, Tuple

_EXT_ORIGIN_RE = re.compile(
    r"^(chrome-extension|moz-extension|safari-web-extension)://[A-Za-z0-9._-]+$"
)
_LOOPBACK_HTTP_ORIGIN_RE = re.compile(
    r"^http://(127\.0\.0\.1|localhost)(?::(\d{1,5}))?$"
)

EXPORT_BASENAME = "Verse-Browser-Extension"
EXPORT_ZIP_NAME = f"{EXPORT_BASENAME}.zip"
FIREFOX_GECKO_ID = "verse-sync@aurastage.app"
FIREFOX_MIN_VERSION = "128.0"
CONNECTION_TTL_SECONDS = 15.0
COMMAND_MAX_ITEMS = 8
COMMAND_TTL_SECONDS = 5.0


def is_allowed_extension_origin(origin: Optional[str]) -> bool:
    """Allow only empty, HTTP loopback, or browser extension origins."""
    if origin is None:
        return True
    cleaned = str(origin).strip()
    if not cleaned:
        return True
    m = _LOOPBACK_HTTP_ORIGIN_RE.match(cleaned)
    if m:
        port_str = m.group(2)
        if port_str is None:
            return True
        port = int(port_str)
        return 1 <= port <= 65535
    return bool(_EXT_ORIGIN_RE.match(cleaned))


def resolve_extension_source_dir() -> Optional[str]:
    """Locate the packaged or repo browser-extension directory containing manifest.json."""
    candidates: List[str] = []
    env_dir = os.environ.get("AURASTAGE_EXTENSION_DIR")
    if env_dir:
        candidates.append(env_dir)

    repo_dir = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "browser-extension")
    )
    candidates.append(repo_dir)

    candidates.append(os.path.expanduser("~/.local/share/aurastage/browser-extension"))

    appdir = os.environ.get("AURASTAGE_APPDIR")
    if appdir:
        candidates.append(
            os.path.join(appdir, "usr", "share", "aurastage", "browser-extension")
        )

    meipass = getattr(sys, "_MEIPASS", "") if getattr(sys, "frozen", False) else ""
    if meipass:
        candidates.append(os.path.join(meipass, "browser-extension"))

    for cand in candidates:
        if cand and os.path.isdir(cand) and os.path.isfile(os.path.join(cand, "manifest.json")):
            return os.path.abspath(cand)
    return None


def detect_installed_browsers(
    which_fn: Optional[Callable[[str], Optional[str]]] = None,
    platform: Optional[str] = None,
) -> List[Dict[str, str]]:
    """Detect installed Chromium- and Firefox-family browsers."""
    which = which_fn or shutil.which
    plat = platform or sys.platform
    detected: List[Dict[str, str]] = []
    seen: set = set()

    def _add(browser_id: str, label: str, family: str) -> None:
        if browser_id not in seen:
            seen.add(browser_id)
            detected.append({"id": browser_id, "label": label, "family": family})

    if plat == "win32":
        roots = [
            os.environ.get("PROGRAMFILES", r"C:\Program Files"),
            os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
            os.environ.get("LOCALAPPDATA", ""),
        ]
        win_specs = [
            ("chrome", "Google Chrome", "chromium", ["chrome.exe"], [r"Google\Chrome\Application\chrome.exe"]),
            ("edge", "Microsoft Edge", "chromium", ["msedge.exe"], [r"Microsoft\Edge\Application\msedge.exe"]),
            ("brave", "Brave", "chromium", ["brave.exe"], [r"BraveSoftware\Brave-Browser\Application\brave.exe"]),
            ("chromium", "Chromium", "chromium", ["chromium.exe"], [r"Chromium\Application\chrome.exe"]),
            ("firefox", "Firefox", "firefox", ["firefox.exe"], [r"Mozilla Firefox\firefox.exe"]),
        ]
        for bid, label, family, bins, rel_paths in win_specs:
            found = any(which(b) for b in bins)
            if not found:
                for root in roots:
                    if not root:
                        continue
                    if any(os.path.isfile(os.path.join(root, rel)) for rel in rel_paths):
                        found = True
                        break
            if found:
                _add(bid, label, family)
    else:
        linux_specs = [
            ("chrome", "Google Chrome", "chromium", ["google-chrome", "google-chrome-stable"], ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome"]),
            ("chromium", "Chromium", "chromium", ["chromium", "chromium-browser"], ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"]),
            ("brave", "Brave", "chromium", ["brave-browser", "brave"], ["/usr/bin/brave-browser", "/opt/brave.com/brave/brave-browser"]),
            ("edge", "Microsoft Edge", "chromium", ["microsoft-edge", "microsoft-edge-stable"], ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable", "/opt/microsoft/msedge/msedge"]),
            ("firefox", "Firefox", "firefox", ["firefox"], ["/usr/bin/firefox", "/snap/bin/firefox"]),
        ]
        for bid, label, family, bins, abs_paths in linux_specs:
            found = any(which(b) for b in bins) or any(os.path.isfile(p) for p in abs_paths)
            if found:
                _add(bid, label, family)

    return detected


def _normalize_target_browser(target_browser: Optional[str]) -> str:
    return "firefox" if str(target_browser or "").strip().lower() == "firefox" else "chromium"


def _extension_url_hint(target_browser: str) -> str:
    return (
        "about:debugging#/runtime/this-firefox"
        if target_browser == "firefox"
        else "chrome://extensions"
    )


def _should_skip_entry(rel_parts: Tuple[str, ...]) -> bool:
    for part in rel_parts:
        if part.startswith(".") or part == "__pycache__":
            return True
    name = rel_parts[-1]
    lower = name.lower()
    if ".test." in lower or lower.endswith((".pyc", ".pyo")):
        return True
    if len(rel_parts) == 1 and lower == "config.json":
        return True
    return False


def _transform_manifest_for_browser(raw_bytes: bytes, target_browser: str) -> bytes:
    if target_browser != "firefox":
        return raw_bytes
    manifest = json.loads(raw_bytes.decode("utf-8"))
    manifest["background"] = {"scripts": ["background.js"]}
    bss = manifest.get("browser_specific_settings")
    if not isinstance(bss, dict):
        bss = {}
    bss["gecko"] = {
        "id": FIREFOX_GECKO_ID,
        "strict_min_version": FIREFOX_MIN_VERSION,
    }
    manifest["browser_specific_settings"] = bss
    return (json.dumps(manifest, indent=2) + "\n").encode("utf-8")


def _atomic_write_bytes(path: str, data: bytes, mode: Optional[int] = None) -> None:
    parent = os.path.dirname(os.path.abspath(path))
    os.makedirs(parent, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".tmp-", dir=parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        if os.name == "posix" and mode is not None:
            os.chmod(tmp_path, mode)
        os.replace(tmp_path, path)
        if os.name == "posix" and mode is not None:
            os.chmod(path, mode)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
        except OSError:
            pass
        raise


def _clear_export_dir_safely(export_dir: str, dest_base: str) -> None:
    abs_base = os.path.abspath(dest_base)
    abs_target = os.path.abspath(export_dir)
    if (
        os.path.basename(abs_target) != EXPORT_BASENAME
        or os.path.dirname(abs_target) != abs_base
    ):
        raise ValueError(f"Refusing to clear unexpected directory: {export_dir}")
    if os.path.islink(export_dir):
        os.unlink(export_dir)
    elif os.path.isdir(export_dir):
        shutil.rmtree(export_dir)
    elif os.path.exists(export_dir):
        os.unlink(export_dir)


def _default_state() -> Dict[str, Any]:
    return {
        "token": secrets.token_hex(24),
        "createdAt": time.time(),
        "lastSeenAt": 0.0,
        "browserName": "",
        "extensionVersion": "",
        "activeHost": "",
        "activeTitle": "",
        "activeVideoId": "",
        "captionLabel": "",
        "captionCount": 0,
        "lastExportedDir": "",
        "lastExportedZip": "",
    }


def _open_dir_default(target_dir: str) -> bool:
    if sys.platform == "win32":
        try:
            os.startfile(target_dir)  # type: ignore[attr-defined]
            return True
        except OSError:
            return False
    try:
        subprocess.Popen(
            ["xdg-open", target_dir],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return True
    except OSError:
        return False


class BrowserLinkManager:
    """Thread-safe pairing, export, status, and command-queue manager."""

    def __init__(
        self,
        config_dir: str,
        *,
        extension_dir: Optional[str] = None,
        open_folder_fn: Optional[Callable[[str], bool]] = None,
        which_fn: Optional[Callable[[str], Optional[str]]] = None,
        default_downloads_dir: Optional[str] = None,
    ) -> None:
        self.config_dir = os.path.abspath(config_dir)
        self.state_path = os.path.join(self.config_dir, "browser_link.json")
        self._explicit_extension_dir = extension_dir
        self._open_folder_fn = open_folder_fn
        self._which_fn = which_fn
        self._default_downloads_dir = default_downloads_dir
        self._lock = threading.RLock()
        self._commands: Deque[Tuple[str, Any, float]] = collections.deque()
        self._state = self._load_or_init()

    def _load_or_init(self) -> Dict[str, Any]:
        os.makedirs(self.config_dir, exist_ok=True)
        loaded: Optional[Dict[str, Any]] = None
        if os.path.isfile(self.state_path):
            try:
                with open(self.state_path, "r", encoding="utf-8") as f:
                    raw = json.load(f)
                if isinstance(raw, dict):
                    loaded = raw
            except (OSError, json.JSONDecodeError):
                loaded = None

        defaults = _default_state()
        if loaded is None:
            self._save_state_unlocked(defaults)
            return defaults

        state = dict(defaults)
        tok = loaded.get("token")
        if isinstance(tok, str) and len(tok.strip()) >= 16:
            state["token"] = tok.strip()
        else:
            state["token"] = secrets.token_hex(24)

        for key in ("createdAt", "lastSeenAt"):
            val = loaded.get(key)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                state[key] = float(val)
        for key in (
            "browserName",
            "extensionVersion",
            "activeHost",
            "activeTitle",
            "activeVideoId",
            "captionLabel",
            "lastExportedDir",
            "lastExportedZip",
        ):
            val = loaded.get(key)
            if isinstance(val, str):
                state[key] = val
        count = loaded.get("captionCount")
        if isinstance(count, int) and not isinstance(count, bool) and count >= 0:
            state["captionCount"] = count

        if not (isinstance(tok, str) and len(tok.strip()) >= 16):
            self._save_state_unlocked(state)
        return state

    def _save_state_unlocked(self, state: Optional[Dict[str, Any]] = None) -> None:
        target = state if state is not None else self._state
        data = (json.dumps(target, indent=2) + "\n").encode("utf-8")
        _atomic_write_bytes(self.state_path, data, mode=0o600)

    def _resolve_source_dir(self) -> Optional[str]:
        if self._explicit_extension_dir is not None:
            cand = os.path.abspath(self._explicit_extension_dir)
            if os.path.isdir(cand) and os.path.isfile(os.path.join(cand, "manifest.json")):
                return cand
            return None
        return resolve_extension_source_dir()

    def get_token(self) -> str:
        with self._lock:
            return str(self._state["token"])

    def verify_token(self, candidate: Optional[str]) -> bool:
        if not isinstance(candidate, str):
            return False
        cleaned = candidate.strip()
        if not cleaned:
            return False
        with self._lock:
            expected = str(self._state["token"])
        return hmac.compare_digest(
            cleaned.encode("utf-8"),
            expected.encode("utf-8"),
        )

    def detect_installed_browsers(self) -> List[Dict[str, str]]:
        return detect_installed_browsers(which_fn=self._which_fn)

    def _collect_extension_entries(
        self,
        bridge_url: str,
        target_browser: str,
    ) -> List[Tuple[str, bytes]]:
        src_dir = self._resolve_source_dir()
        if not src_dir:
            raise FileNotFoundError("Browser extension source directory not found")

        entries: List[Tuple[str, bytes]] = []
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = sorted(
                d for d in dirs if not d.startswith(".") and d != "__pycache__"
            )
            rel_root = os.path.relpath(root, src_dir)
            root_parts: Tuple[str, ...] = () if rel_root == "." else tuple(rel_root.split(os.sep))
            for fname in sorted(files):
                rel_parts = root_parts + (fname,)
                if _should_skip_entry(rel_parts):
                    continue
                full_path = os.path.join(root, fname)
                if not os.path.isfile(full_path):
                    continue
                arcname = "/".join(rel_parts)
                with open(full_path, "rb") as f:
                    data = f.read()
                if arcname == "manifest.json":
                    data = _transform_manifest_for_browser(data, target_browser)
                entries.append((arcname, data))

        config_obj = {
            "bridgeUrl": str(bridge_url or "").rstrip("/"),
            "token": self.get_token(),
            "autoLinked": True,
            "targetBrowser": target_browser,
        }
        entries.append(("config.json", (json.dumps(config_obj, indent=2) + "\n").encode("utf-8")))
        return entries

    def build_extension_zip_bytes(
        self,
        bridge_url: str,
        target_browser: str = "chromium",
    ) -> bytes:
        target = _normalize_target_browser(target_browser)
        entries = self._collect_extension_entries(bridge_url, target)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for arcname, data in entries:
                info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                zf.writestr(info, data)
        return buf.getvalue()

    def _resolve_dest_base(self, dest_base_dir: Optional[str]) -> str:
        if dest_base_dir:
            base = os.path.abspath(os.path.expanduser(dest_base_dir))
            os.makedirs(base, exist_ok=True)
            return base
        downloads = (
            os.path.abspath(os.path.expanduser(self._default_downloads_dir))
            if self._default_downloads_dir
            else os.path.expanduser("~/Downloads")
        )
        try:
            os.makedirs(downloads, exist_ok=True)
            return downloads
        except OSError:
            os.makedirs(self.config_dir, exist_ok=True)
            return self.config_dir

    def export_extension_bundle(
        self,
        bridge_url: str,
        target_browser: str = "chromium",
        dest_base_dir: Optional[str] = None,
    ) -> Dict[str, Any]:
        target = _normalize_target_browser(target_browser)
        zip_bytes = self.build_extension_zip_bytes(bridge_url, target_browser=target)
        dest_base = self._resolve_dest_base(dest_base_dir)
        zip_path = os.path.join(dest_base, EXPORT_ZIP_NAME)
        export_dir = os.path.join(dest_base, EXPORT_BASENAME)

        _atomic_write_bytes(zip_path, zip_bytes, mode=0o600)
        _clear_export_dir_safely(export_dir, dest_base)
        os.makedirs(export_dir, exist_ok=True)

        abs_export = os.path.abspath(export_dir)
        with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
            for member in zf.infolist():
                if member.is_dir():
                    continue
                member_name = member.filename.replace("\\", "/")
                out_path = os.path.abspath(os.path.join(abs_export, member_name))
                if not out_path.startswith(abs_export + os.sep):
                    raise ValueError(f"Unsafe zip member path: {member.filename}")
                os.makedirs(os.path.dirname(out_path), exist_ok=True)
                mode = 0o600 if member_name == "config.json" else 0o644
                _atomic_write_bytes(out_path, zf.read(member), mode=mode)

        with self._lock:
            self._state["lastExportedDir"] = export_dir
            self._state["lastExportedZip"] = zip_path
            self._save_state_unlocked()

        return {
            "ok": True,
            "dir": export_dir,
            "zipPath": zip_path,
            "targetBrowser": target,
            "detectedBrowsers": self.detect_installed_browsers(),
            "extensionUrlHint": _extension_url_hint(target),
        }

    def open_extension_folder(self, bridge_url: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            target_dir = str(self._state.get("lastExportedDir") or "")
        if not target_dir or not os.path.isdir(target_dir):
            exported = self.export_extension_bundle(bridge_url or "http://127.0.0.1:8765")
            target_dir = exported["dir"]
        opener = self._open_folder_fn or _open_dir_default
        ok = bool(opener(target_dir))
        return {"ok": ok, "dir": target_dir}

    def record_heartbeat(self, info: Optional[Dict[str, Any]] = None) -> None:
        with self._lock:
            self._state["lastSeenAt"] = time.time()
            if isinstance(info, dict):
                bname = info.get("browserName") or info.get("browser_name")
                if isinstance(bname, str) and bname.strip():
                    self._state["browserName"] = bname.strip()[:64]
                ver = (
                    info.get("extensionVersion")
                    or info.get("extension_version")
                    or info.get("version")
                )
                if isinstance(ver, str) and ver.strip():
                    self._state["extensionVersion"] = ver.strip()[:32]
            self._save_state_unlocked()

    def record_sync(self, payload: Optional[Dict[str, Any]] = None) -> None:
        with self._lock:
            self._state["lastSeenAt"] = time.time()
            if isinstance(payload, dict):
                bname = payload.get("browser_name") or payload.get("browserName")
                if isinstance(bname, str) and bname.strip():
                    self._state["browserName"] = bname.strip()[:64]
                ver = payload.get("extension_version") or payload.get("extensionVersion")
                if isinstance(ver, str) and ver.strip():
                    self._state["extensionVersion"] = ver.strip()[:32]
                host = payload.get("host") if "host" in payload else payload.get("activeHost")
                if isinstance(host, str):
                    self._state["activeHost"] = host.strip()[:128]
                title = payload.get("title") if "title" in payload else payload.get("activeTitle")
                if isinstance(title, str):
                    self._state["activeTitle"] = title.strip()[:256]

                prev_vid = self._state.get("activeVideoId", "")
                new_vid = payload.get("video_id") if "video_id" in payload else payload.get("activeVideoId")
                vid_str = str(new_vid or "").strip()[:64] if new_vid is not None else prev_vid
                vid_changed = vid_str != prev_vid
                self._state["activeVideoId"] = vid_str

                if payload.get("clear_captions"):
                    self._state["captionLabel"] = ""
                    self._state["captionCount"] = 0
                elif isinstance(payload.get("captions"), dict):
                    caps = payload["captions"]
                    label = str(caps.get("label") or caps.get("language") or "").strip()[:120]
                    cues = caps.get("cues")
                    if isinstance(cues, list):
                        count = len(cues)
                    else:
                        raw_count = caps.get("count", 0)
                        count = int(raw_count) if isinstance(raw_count, int) and raw_count >= 0 else 0
                    self._state["captionLabel"] = label
                    self._state["captionCount"] = count
                elif vid_changed:
                    self._state["captionLabel"] = ""
                    self._state["captionCount"] = 0
            self._save_state_unlocked()

    def record_gone(self, *, reset_seen: bool = False) -> None:
        with self._lock:
            self._state["activeHost"] = ""
            self._state["activeTitle"] = ""
            self._state["activeVideoId"] = ""
            self._state["captionLabel"] = ""
            self._state["captionCount"] = 0
            if reset_seen:
                self._state["lastSeenAt"] = 0.0
            self._save_state_unlocked()

    def regenerate_token(self) -> str:
        with self._lock:
            token = secrets.token_hex(24)
            self._state["token"] = token
            self._state["createdAt"] = time.time()
            self._state["lastSeenAt"] = 0.0
            self._state["browserName"] = ""
            self._state["extensionVersion"] = ""
            self._state["activeHost"] = ""
            self._state["activeTitle"] = ""
            self._state["activeVideoId"] = ""
            self._state["captionLabel"] = ""
            self._state["captionCount"] = 0
            self._save_state_unlocked()
            return token

    def enqueue_command(self, verb: str, value: Any = None) -> None:
        cleaned = str(verb or "").strip()
        if not cleaned:
            return
        now = time.monotonic()
        with self._lock:
            self._prune_expired_unlocked(now)
            while len(self._commands) >= COMMAND_MAX_ITEMS:
                self._commands.popleft()
            self._commands.append((cleaned, value, now))

    def pop_commands(self) -> List[Dict[str, Any]]:
        now = time.monotonic()
        with self._lock:
            self._prune_expired_unlocked(now)
            out: List[Dict[str, Any]] = []
            while self._commands:
                verb, value, _ts = self._commands.popleft()
                item: Dict[str, Any] = {"verb": verb}
                if value is not None:
                    item["value"] = value
                out.append(item)
            return out

    def _prune_expired_unlocked(self, now: float) -> None:
        while self._commands and (now - self._commands[0][2]) > COMMAND_TTL_SECONDS:
            self._commands.popleft()

    def get_status(self, bridge_url: str) -> Dict[str, Any]:
        with self._lock:
            state = dict(self._state)
        now = time.time()
        last_seen = float(state.get("lastSeenAt") or 0.0)
        linked = last_seen > 0.0
        connected = linked and (now - last_seen) <= CONNECTION_TTL_SECONDS
        token = str(state["token"])
        preview = f"{token[:6]}...{token[-4:]}" if len(token) >= 12 else token
        return {
            "connected": connected,
            "linked": linked,
            "pairToken": token,
            "tokenPreview": preview,
            "bridgeUrl": str(bridge_url or "").rstrip("/"),
            "browserName": state["browserName"],
            "extensionVersion": state["extensionVersion"],
            "activeHost": state["activeHost"],
            "activeTitle": state["activeTitle"],
            "activeVideoId": state["activeVideoId"],
            "captionLabel": state["captionLabel"],
            "captionCount": state["captionCount"],
            "lastSeenAt": last_seen,
            "detectedBrowsers": self.detect_installed_browsers(),
            "extensionAvailable": self._resolve_source_dir() is not None,
            "lastExportedDir": state["lastExportedDir"],
            "lastExportedZip": state["lastExportedZip"],
        }
