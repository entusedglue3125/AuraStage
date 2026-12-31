"""Cross-platform update checker, downloader, SHA-256 verifier, and installer for Verse (Linux)."""

from __future__ import annotations

import hashlib
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, Optional, Tuple

DEFAULT_GITHUB_REPO = "entusedglue3125/AuraStage"
DEFAULT_RELEASE_API_URL = f"https://api.github.com/repos/{DEFAULT_GITHUB_REPO}/releases/latest"
DEFAULT_RELEASES_PAGE = f"https://github.com/{DEFAULT_GITHUB_REPO}/releases"
_SEMVER_RE = re.compile(r"^[vV]?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$")
_SHA256_RE = re.compile(r"^(?:sha256:)?([0-9a-fA-F]{64})$")


def read_app_version(project_root: Optional[str] = None) -> str:
    """Read the canonical Verse version string from VERSION or packaged metadata."""
    candidates = []
    if project_root:
        candidates.append(os.path.join(project_root, "VERSION"))
    appdir = os.environ.get("AURASTAGE_APPDIR")
    if appdir:
        candidates.append(os.path.join(appdir, "usr", "share", "aurastage", "VERSION"))
        candidates.append(os.path.join(appdir, "VERSION"))
    candidates.extend([
        os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "VERSION")),
        os.path.expanduser("~/.local/share/aurastage/VERSION"),
    ])
    for path in candidates:
        try:
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8") as f:
                    ver = f.read().strip()
                if ver:
                    return ver.lstrip("vV")
        except OSError:
            pass
    return "1.1.1"


def parse_semver(raw: str) -> Optional[Tuple[int, int, int, Tuple[Any, ...]]]:
    """Parse a semver string into a comparable tuple."""
    if not isinstance(raw, str):
        return None
    m = _SEMVER_RE.match(raw.strip())
    if not m:
        return None
    major, minor, patch = int(m.group(1)), int(m.group(2)), int(m.group(3))
    pre_raw = m.group(4)
    if not pre_raw:
        # Empty tuple marks stable release; handled explicitly in compare_versions
        return (major, minor, patch, ())
    parts = []
    for tok in pre_raw.split("."):
        if tok.isdigit():
            parts.append((0, int(tok), ""))
        else:
            parts.append((1, 0, tok))
    return (major, minor, patch, tuple(parts))


def compare_versions(a: str, b: str) -> int:
    """Return -1 if a < b, 0 if a == b, 1 if a > b."""
    pa = parse_semver(a)
    pb = parse_semver(b)
    if pa is None or pb is None:
        sa = (a or "").strip().lstrip("vV")
        sb = (b or "").strip().lstrip("vV")
        return -1 if sa < sb else (1 if sa > sb else 0)
    ca, pre_a = pa[:3], pa[3]
    cb, pre_b = pb[:3], pb[3]
    if ca != cb:
        return -1 if ca < cb else 1
    if not pre_a and not pre_b:
        return 0
    if not pre_a:
        return 1
    if not pre_b:
        return -1
    return -1 if pre_a < pre_b else (1 if pre_a > pre_b else 0)


def is_safe_update_url(url: str) -> bool:
    """Allow only HTTPS URLs or loopback HTTP URLs (for local testing)."""
    if not isinstance(url, str) or not url.strip():
        return False
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme == "https" and bool(parsed.netloc):
        return True
    if parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost", "::1"):
        return True
    return False


def _extract_sha256(raw: Optional[str]) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    m = _SHA256_RE.match(raw.strip())
    return m.group(1).lower() if m else None


def _sanitize_filename(name: str) -> str:
    base = os.path.basename((name or "").strip().replace("\\", "/"))
    if not base or base in (".", "..") or "/" in base or "\\" in base:
        return "verse-update.bin"
    return base


def detect_install_mode(project_root: Optional[str] = None) -> Tuple[str, bool]:
    """Return (install_mode, can_self_install) for the current Linux runtime."""
    override = os.environ.get("AURASTAGE_INSTALL_MODE", "").strip().lower()
    if override in ("linux_local", "linux_appimage", "linux_portable", "source_checkout"):
        return override, override != "source_checkout"

    appimage_path = os.environ.get("APPIMAGE", "").strip()
    if appimage_path and os.path.isfile(appimage_path):
        writable = os.access(appimage_path, os.W_OK) or os.access(os.path.dirname(appimage_path), os.W_OK)
        return "linux_appimage", writable

    root = os.path.abspath(project_root or os.path.join(os.path.dirname(__file__), ".."))
    install_dir = os.path.abspath(os.path.expanduser("~/.local/share/aurastage"))
    if root == install_dir or root.startswith(install_dir + os.sep):
        return "linux_local", True

    if os.path.isdir(os.path.join(root, ".git")):
        return "source_checkout", False

    # Portable tarball layout: <ROOT>/share/aurastage/ui -> check <ROOT>/bin/aurastaged
    portable_root = os.path.abspath(os.path.join(root, "..", ".."))
    if os.path.isfile(os.path.join(portable_root, "bin", "aurastaged")) and os.path.isfile(
        os.path.join(portable_root, "run.sh")
    ):
        return "linux_portable", os.access(portable_root, os.W_OK)

    return "source_checkout", False


def compute_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest().lower()


def parse_sha256sums(text: str) -> Dict[str, str]:
    """Parse standard sha256sum output (`<hex>  <filename>`) into {basename: hex}."""
    out: Dict[str, str] = {}
    for line in (text or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        digest = _extract_sha256(parts[0])
        if digest:
            fname = _sanitize_filename(parts[1].lstrip("*"))
            out[fname] = digest
    return out


def _select_linux_asset(assets: Dict[str, Dict[str, Any]], install_mode: str) -> Optional[Dict[str, Any]]:
    if install_mode == "linux_appimage":
        return assets.get("linux_appimage")
    if "linux_tarball" in assets:
        return assets["linux_tarball"]
    if "linux_appimage" in assets:
        return assets["linux_appimage"]
    return None


def parse_release_payload(
    payload: Dict[str, Any],
    install_mode: str,
    fetch_text_fn: Optional[Callable[[str], Optional[str]]] = None,
) -> Dict[str, Any]:
    """Normalize either a latest.json manifest or a GitHub Releases API JSON response."""
    # 1. Custom latest.json manifest format
    if isinstance(payload.get("assets"), dict) and payload.get("version"):
        version = str(payload["version"]).strip().lstrip("vV")
        assets = payload.get("assets") or {}
        chosen = _select_linux_asset(assets, install_mode)
        return {
            "version": version,
            "releaseNotes": str(payload.get("notes") or payload.get("releaseNotes") or ""),
            "releaseUrl": str(payload.get("releaseUrl") or DEFAULT_RELEASES_PAGE),
            "publishedAt": payload.get("publishedAt"),
            "assetName": _sanitize_filename(chosen["name"]) if chosen and chosen.get("name") else None,
            "assetUrl": chosen.get("url") if chosen else None,
            "sha256": _extract_sha256(chosen.get("sha256")) if chosen else None,
            "totalBytes": int(chosen.get("size") or 0) if chosen else 0,
        }

    # 2. GitHub Releases API format
    tag = str(payload.get("tag_name") or payload.get("name") or "").strip()
    version = tag.lstrip("vV")
    raw_assets = payload.get("assets") if isinstance(payload.get("assets"), list) else []
    mapped: Dict[str, Dict[str, Any]] = {}
    checksums_url: Optional[str] = None
    manifest_url: Optional[str] = None

    for item in raw_assets:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "")
        url = str(item.get("browser_download_url") or item.get("url") or "")
        size = int(item.get("size") or 0)
        digest = _extract_sha256(item.get("digest"))
        lower = name.lower()
        if lower == "latest.json":
            manifest_url = url
        elif lower in ("sha256sums.txt", "sha256sums"):
            checksums_url = url
        elif lower.endswith(".appimage") and ("x86_64" in lower or "amd64" in lower or "x64" in lower or "aurastage" in lower or "verse" in lower):
            mapped["linux_appimage"] = {"name": name, "url": url, "size": size, "sha256": digest}
        elif lower.endswith(".tar.xz") and ("linux" in lower or "verse" in lower or "aurastage" in lower):
            mapped["linux_tarball"] = {"name": name, "url": url, "size": size, "sha256": digest}

    # Enrich checksums from latest.json or SHA256SUMS.txt if present on the release
    if fetch_text_fn and manifest_url and is_safe_update_url(manifest_url):
        txt = fetch_text_fn(manifest_url)
        if txt:
            try:
                m_json = json.loads(txt)
                if isinstance(m_json.get("assets"), dict):
                    for k, v in m_json["assets"].items():
                        if isinstance(v, dict) and k in mapped and v.get("sha256"):
                            mapped[k]["sha256"] = _extract_sha256(v["sha256"]) or mapped[k].get("sha256")
            except Exception:
                pass
    if fetch_text_fn and checksums_url and is_safe_update_url(checksums_url):
        txt = fetch_text_fn(checksums_url)
        if txt:
            sums = parse_sha256sums(txt)
            for k, entry in mapped.items():
                fname = _sanitize_filename(entry.get("name") or "")
                if fname in sums and not entry.get("sha256"):
                    entry["sha256"] = sums[fname]

    chosen = _select_linux_asset(mapped, install_mode)
    return {
        "version": version,
        "releaseNotes": str(payload.get("body") or ""),
        "releaseUrl": str(payload.get("html_url") or DEFAULT_RELEASES_PAGE),
        "publishedAt": payload.get("published_at"),
        "assetName": _sanitize_filename(chosen["name"]) if chosen and chosen.get("name") else None,
        "assetUrl": chosen.get("url") if chosen else None,
        "sha256": _extract_sha256(chosen.get("sha256")) if chosen else None,
        "totalBytes": int(chosen.get("size") or 0) if chosen else 0,
    }


class UpdateManager:
    """Thread-safe update state machine for Verse on Linux."""

    def __init__(
        self,
        project_root: Optional[str] = None,
        cache_dir: Optional[str] = None,
        feed_url: Optional[str] = None,
        on_quit: Optional[Callable[[], None]] = None,
        on_state_change: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> None:
        self._project_root = os.path.abspath(
            project_root or os.path.join(os.path.dirname(__file__), "..")
        )
        self._cache_dir = cache_dir or os.path.expanduser("~/.cache/aurastage/updates")
        self._feed_url = (feed_url or os.environ.get("AURASTAGE_UPDATE_URL") or DEFAULT_RELEASE_API_URL).strip()
        self._on_quit = on_quit
        self._on_state_change = on_state_change
        self._lock = threading.RLock()
        self._worker: Optional[threading.Thread] = None

        install_mode, can_self_install = detect_install_mode(self._project_root)
        self._state: Dict[str, Any] = {
            "currentVersion": read_app_version(self._project_root),
            "status": "idle",
            "latestVersion": None,
            "releaseNotes": None,
            "releaseUrl": DEFAULT_RELEASES_PAGE,
            "publishedAt": None,
            "assetName": None,
            "assetUrl": None,
            "sha256": None,
            "bytesDownloaded": 0,
            "totalBytes": 0,
            "progressPct": 0,
            "installMode": install_mode,
            "canSelfInstall": can_self_install,
            "downloadedPath": None,
            "lastCheckedAt": None,
            "error": None,
        }

    def set_quit_callback(self, cb: Callable[[], None]) -> None:
        with self._lock:
            self._on_quit = cb

    def set_state_change_callback(self, cb: Callable[[Dict[str, Any]], None]) -> None:
        with self._lock:
            self._on_state_change = cb

    def get_state(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self._state)

    def _emit_change(self) -> None:
        cb = self._on_state_change
        if callable(cb):
            try:
                cb(self.get_state())
            except Exception:
                pass

    @staticmethod
    def _open_url(req: urllib.request.Request, timeout: float):
        parsed = urllib.parse.urlparse(req.full_url)
        if parsed.hostname in ("127.0.0.1", "localhost", "::1"):
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            return opener.open(req, timeout=timeout)
        return urllib.request.urlopen(req, timeout=timeout)

    def _fetch_text(self, url: str, timeout: float = 12.0) -> Optional[str]:
        if not is_safe_update_url(url):
            return None
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": f"Verse/{self._state['currentVersion']} (Linux)",
                "Accept": "application/vnd.github+json, application/json, text/plain",
            },
        )
        with self._open_url(req, timeout=timeout) as resp:
            return resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")

    def check_for_updates(self, background: bool = False) -> Dict[str, Any]:
        with self._lock:
            if self._state["status"] in ("checking", "downloading", "installing"):
                return dict(self._state)
            self._state["status"] = "checking"
            self._state["error"] = None
        self._emit_change()

        def _run() -> None:
            try:
                if not is_safe_update_url(self._feed_url):
                    raise ValueError("Invalid update feed URL")
                raw_text = self._fetch_text(self._feed_url)
                if not raw_text:
                    raise RuntimeError("Empty response from update server")
                payload = json.loads(raw_text)
                with self._lock:
                    install_mode = self._state["installMode"]
                    current_ver = self._state["currentVersion"]
                parsed = parse_release_payload(payload, install_mode, fetch_text_fn=self._fetch_text)
                latest_ver = parsed.get("version") or ""
                if not latest_ver:
                    raise RuntimeError("Release metadata did not include a valid version")

                has_newer = compare_versions(current_ver, latest_ver) < 0
                with self._lock:
                    self._state.update({
                        "status": "available" if has_newer else "up_to_date",
                        "latestVersion": latest_ver,
                        "releaseNotes": parsed.get("releaseNotes") or "",
                        "releaseUrl": parsed.get("releaseUrl") or DEFAULT_RELEASES_PAGE,
                        "publishedAt": parsed.get("publishedAt"),
                        "assetName": parsed.get("assetName"),
                        "assetUrl": parsed.get("assetUrl"),
                        "sha256": parsed.get("sha256"),
                        "totalBytes": int(parsed.get("totalBytes") or 0),
                        "bytesDownloaded": 0,
                        "progressPct": 0,
                        "downloadedPath": None,
                        "lastCheckedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "error": None,
                    })
            except Exception as exc:
                with self._lock:
                    self._state["status"] = "error"
                    self._state["error"] = f"Update check failed: {exc}"
                    self._state["lastCheckedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            self._emit_change()

        if background:
            t = threading.Thread(target=_run, daemon=True, name="VerseUpdateCheck")
            self._worker = t
            t.start()
            return self.get_state()

        _run()
        return self.get_state()

    def download_update(self, background: bool = True) -> Dict[str, Any]:
        with self._lock:
            if self._state["status"] in ("downloading", "installing"):
                return dict(self._state)
            asset_url = self._state.get("assetUrl")
            asset_name = self._state.get("assetName")
            if not asset_url or not asset_name:
                self._state["status"] = "error"
                self._state["error"] = "No downloadable package available for this platform"
                return dict(self._state)
            if not is_safe_update_url(asset_url):
                self._state["status"] = "error"
                self._state["error"] = "Blocked unsafe update download URL"
                return dict(self._state)

            self._state["status"] = "downloading"
            self._state["bytesDownloaded"] = 0
            self._state["progressPct"] = 0
            self._state["error"] = None
            expected_sha = self._state.get("sha256")
            known_total = int(self._state.get("totalBytes") or 0)
        self._emit_change()

        def _run() -> None:
            safe_name = _sanitize_filename(str(asset_name))
            os.makedirs(self._cache_dir, exist_ok=True)
            part_path = os.path.join(self._cache_dir, f"{safe_name}.part")
            final_path = os.path.join(self._cache_dir, safe_name)
            try:
                req = urllib.request.Request(
                    str(asset_url),
                    headers={"User-Agent": f"Verse/{self._state['currentVersion']} (Linux)"},
                )
                hasher = hashlib.sha256()
                downloaded = 0
                with self._open_url(req, timeout=60.0) as resp:
                    header_len = resp.headers.get("Content-Length")
                    total = int(header_len) if (header_len and header_len.isdigit()) else known_total
                    with self._lock:
                        self._state["totalBytes"] = total
                    with open(part_path, "wb") as out:
                        while True:
                            chunk = resp.read(65536)
                            if not chunk:
                                break
                            out.write(chunk)
                            hasher.update(chunk)
                            downloaded += len(chunk)
                            pct = int(round((downloaded / total) * 100)) if total > 0 else 0
                            with self._lock:
                                self._state["bytesDownloaded"] = downloaded
                                self._state["progressPct"] = min(100, pct)

                actual_sha = hasher.hexdigest().lower()
                if expected_sha and actual_sha != expected_sha.lower():
                    try:
                        os.remove(part_path)
                    except OSError:
                        pass
                    raise ValueError(
                        f"SHA-256 verification failed (expected {expected_sha[:12]}..., got {actual_sha[:12]}...)"
                    )

                os.replace(part_path, final_path)
                with self._lock:
                    self._state["status"] = "ready"
                    self._state["downloadedPath"] = final_path
                    self._state["sha256"] = expected_sha or actual_sha
                    self._state["progressPct"] = 100
                    self._state["error"] = None
            except Exception as exc:
                try:
                    if os.path.exists(part_path):
                        os.remove(part_path)
                except OSError:
                    pass
                with self._lock:
                    self._state["status"] = "error"
                    self._state["error"] = f"Download failed: {exc}"
            self._emit_change()

        if background:
            t = threading.Thread(target=_run, daemon=True, name="VerseUpdateDownload")
            self._worker = t
            t.start()
            return self.get_state()

        _run()
        return self.get_state()

    def install_update(self, dry_run: bool = False) -> Dict[str, Any]:
        with self._lock:
            if not self._state["canSelfInstall"]:
                self._state["status"] = "error"
                self._state["error"] = "Self-install is unavailable in this mode; open the GitHub release page."
                return dict(self._state)
            if self._state["status"] != "ready" or not self._state.get("downloadedPath"):
                self._state["status"] = "error"
                self._state["error"] = "Update package is not downloaded yet."
                return dict(self._state)
            pkg_path = str(self._state["downloadedPath"])
            expected_sha = self._state.get("sha256")
            install_mode = self._state["installMode"]

        if not os.path.isfile(pkg_path):
            with self._lock:
                self._state["status"] = "error"
                self._state["error"] = "Downloaded update file is missing."
                return dict(self._state)

        if expected_sha and compute_sha256(pkg_path) != str(expected_sha).lower():
            with self._lock:
                self._state["status"] = "error"
                self._state["error"] = "SHA-256 verification failed before install."
                return dict(self._state)

        stage_dir: Optional[str] = None
        keep_stage_dir = False
        try:
            if install_mode == "linux_appimage":
                target_appimage = os.environ.get("APPIMAGE", "")
                if not target_appimage:
                    raise RuntimeError("APPIMAGE path is missing")
                if not pkg_path.lower().endswith(".appimage"):
                    raise RuntimeError("AppImage update package must end with .AppImage")
                script_body = self._build_appimage_swap_script(pkg_path, target_appimage, os.getpid())
            elif install_mode in ("linux_local", "linux_portable"):
                stage_dir = tempfile.mkdtemp(prefix="verse_update_stage_")
                subprocess.run(["tar", "-xJf", pkg_path, "-C", stage_dir], check=True)
                extracted_root = os.path.join(stage_dir, "Verse")
                if not os.path.isdir(extracted_root):
                    # Fall back to first directory inside stage_dir
                    entries = [os.path.join(stage_dir, x) for x in os.listdir(stage_dir)]
                    dirs_only = [d for d in entries if os.path.isdir(d)]
                    if not dirs_only:
                        raise RuntimeError("Extracted archive did not contain Verse directory")
                    extracted_root = dirs_only[0]

                if install_mode == "linux_local":
                    installer = os.path.join(extracted_root, "install.sh")
                    if not os.path.isfile(installer):
                        raise RuntimeError("Extracted release archive is missing install.sh")
                    script_body = self._build_local_install_script(extracted_root, stage_dir, os.getpid())
                else:
                    portable_root = os.path.abspath(os.path.join(self._project_root, "..", ".."))
                    script_body = self._build_portable_swap_script(extracted_root, portable_root, stage_dir, os.getpid())
            else:
                raise RuntimeError(f"Unsupported install mode: {install_mode}")

            with self._lock:
                self._state["status"] = "installing"
                self._state["error"] = None
            self._emit_change()

            if not dry_run:
                script_fd, script_path = tempfile.mkstemp(prefix="verse_apply_update_", suffix=".sh")
                with os.fdopen(script_fd, "w", encoding="utf-8") as f:
                    f.write(script_body)
                os.chmod(script_path, 0o700)
                subprocess.Popen(
                    ["/usr/bin/env", "bash", script_path],
                    start_new_session=True,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                keep_stage_dir = True
                if callable(self._on_quit):
                    threading.Timer(0.15, self._on_quit).start()
        except Exception as exc:
            with self._lock:
                self._state["status"] = "error"
                self._state["error"] = f"Install failed: {exc}"
            self._emit_change()
        finally:
            if stage_dir and not keep_stage_dir:
                shutil.rmtree(stage_dir, ignore_errors=True)

        return self.get_state()

    @staticmethod
    def _q(val: str) -> str:
        return "'" + val.replace("'", "'\"'\"'") + "'"

    def _build_local_install_script(self, extracted_root: str, stage_dir: str, pid: int) -> str:
        return f"""#!/usr/bin/env bash
OLD_PID={int(pid)}
for _ in $(seq 1 50); do
    if ! kill -0 "$OLD_PID" 2>/dev/null; then break; fi
    sleep 0.1
done
set +e
bash {self._q(posixpath.join(extracted_root, 'install.sh'))} --keep-existing-config >/tmp/verse-update.log 2>&1
rc=$?
set -e
rm -rf {self._q(stage_dir)}
if [ "$rc" -eq 0 ]; then
    nohup "$HOME/.local/bin/verse" >/dev/null 2>&1 &
fi
rm -f "$0"
"""

    def _build_portable_swap_script(self, extracted_root: str, portable_root: str, stage_dir: str, pid: int) -> str:
        return f"""#!/usr/bin/env bash
set -e
OLD_PID={int(pid)}
for _ in $(seq 1 50); do
    if ! kill -0 "$OLD_PID" 2>/dev/null; then break; fi
    sleep 0.1
done
pkill -u "$(id -u)" -x "aurastaged" 2>/dev/null || true
sleep 0.2
rm -rf {self._q(posixpath.join(portable_root, 'share', 'aurastage', 'web', 'dist', 'assets'))}
cp -rf {self._q(extracted_root)}/. {self._q(portable_root)}/
rm -rf {self._q(stage_dir)}
nohup {self._q(posixpath.join(portable_root, 'run.sh'))} >/dev/null 2>&1 &
rm -f "$0"
"""

    def _build_appimage_swap_script(self, new_appimage: str, target_appimage: str, pid: int) -> str:
        return f"""#!/usr/bin/env bash
set -e
OLD_PID={int(pid)}
for _ in $(seq 1 50); do
    if ! kill -0 "$OLD_PID" 2>/dev/null; then break; fi
    sleep 0.1
done
pkill -u "$(id -u)" -x "aurastaged" 2>/dev/null || true
sleep 0.2
chmod +x {self._q(new_appimage)}
mv -f {self._q(new_appimage)} {self._q(target_appimage)}
nohup {self._q(target_appimage)} >/dev/null 2>&1 &
rm -f "$0"
"""
