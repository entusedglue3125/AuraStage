"""
Verse Notch Hub Services (Linux / Cross-Platform Python Backend).

Provides local, privacy-preserving backend services for all Dynamic Island / Notch tools:
- System telemetry & Gaming Mode (CPU, RAM, optional NVIDIA GPU/VRAM, TCP ping, history)
- Privacy dots detection (microphone, camera, screen capture)
- System controls (Focus/DND, system volume, per-app mixer, focus playing app window)
- In-memory clipboard history (never written to disk, vault exclusion + 30s auto-clear)
- File Shelf persistence & OS actions (open, reveal, copy, remove)
- File Converter (Pillow images, CSV/JSON/XLSX/MD/HTML/TXT, FFmpeg audio/video)
- Encrypted Vault (AES-256-GCM + PBKDF2 310k, server-side PIN lockout & RFC 6238 TOTP)
- AI Ask streaming SSE proxy (Anthropic, OpenAI, OpenRouter, Gemini, Ollama, Custom)
- Live AI Agents monitor & focus launcher (Antigravity, Hermes, Claude Code, Codex, Gemini CLI, OpenCode, Cursor, Aider, Ollama)
- Trading 212 read-only portfolio summary & Edgrapi SEC/Congress/Insider intel
- Discord local voice IPC status & actions
- Enhanced Open-Meteo weather (current, hourly, 7-day, UV, geocoding search)
- Atomic key-value store for todos, notes, and timer
"""

from __future__ import annotations

import base64
import collections
import concurrent.futures
import csv
import hashlib
import hmac
import html
import io
import json
import math
import mimetypes
import os
import re
import secrets
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Deque, Dict, Iterator, List, Optional, Tuple

try:
    import psutil  # type: ignore
except Exception:
    psutil = None  # type: ignore

try:
    from PIL import Image  # type: ignore
except Exception:
    Image = None  # type: ignore

try:
    import openpyxl  # type: ignore
except Exception:
    openpyxl = None  # type: ignore

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # type: ignore
except Exception:
    AESGCM = None  # type: ignore

try:
    from ui.karaoke_engine import KaraokeManager
except ImportError:
    from karaoke_engine import KaraokeManager


_ALLOWED_STORE_KEYS = frozenset({"todos", "notes", "timer"})
_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".ico", ".gif"}
_AUDIO_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".opus"}
_VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".mov", ".avi"}
_TABLE_EXTS = {".csv", ".json", ".xlsx", ".tsv"}
_DOC_EXTS = {".txt", ".md", ".html", ".htm"}

_PBKDF2_ITERATIONS = 310_000
_CLIPBOARD_MAX_ITEMS = 40
_SHELF_MAX_ITEMS = 30
_HISTORY_MAX_POINTS = 40
_TRADING_HISTORY_MAX = 60
_EDGRAPI_BASE_URL = "https://api.edgrapi.com"
_EDGRAPI_VIEWS = ("congress", "insider", "ticker", "events")
_EDGRAPI_MAX_CACHE_ENTRIES = 25
_EDGRAPI_ACCOUNT_TTL_S = 60.0
_EDGRAPI_VIEW_TTL_S = {"ticker": 21600.0, "congress": 3600.0, "insider": 3600.0, "events": 3600.0}
_TICKER_RE = re.compile(r"[^A-Za-z0-9.\-]")
_CHART_RANGES: Dict[str, Tuple[str, str, float]] = {
    "1d": ("1d", "5m", 120.0),
    "5d": ("5d", "30m", 300.0),
    "1mo": ("1mo", "1d", 300.0),
    "3mo": ("3mo", "1d", 600.0),
}
_CHART_MAX_POINTS = 64
_DEFAULT_WATCHLIST_TICKERS = ("NVDA", "AAPL", "MSFT", "TSLA")
_SECRET_CLEAR_SECONDS = 30.0
_URL_RE = re.compile(r"^https?://\S+$", re.IGNORECASE)
_PIN_RE = re.compile(r"^\d{4}$")

_WMO_SYMBOLS: Dict[int, str] = {
    0: "clearsky_day",
    1: "fair_day",
    2: "partlycloudy_day",
    3: "cloudy",
    45: "fog",
    48: "fog",
    51: "lightrain",
    53: "lightrain",
    55: "rain",
    56: "sleet",
    57: "sleet",
    61: "lightrain",
    63: "rain",
    65: "heavyrain",
    66: "sleet",
    67: "sleet",
    71: "lightsnow",
    73: "snow",
    75: "heavysnow",
    77: "snow",
    80: "lightrainshowers_day",
    81: "rainshowers_day",
    82: "heavyrainshowers_day",
    85: "snowshowers_day",
    86: "heavysnowshowers_day",
    95: "rainandthunder",
    96: "heavyrainandthunder",
    99: "heavyrainandthunder",
}


def _atomic_write_json(path: str, payload: Any, mode: Optional[int] = None) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.tmp.{os.getpid()}.{threading.get_ident()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    if mode is not None and os.name == "posix":
        os.chmod(tmp, mode)
    os.replace(tmp, path)
    if mode is not None and os.name == "posix":
        try:
            os.chmod(path, mode)
        except OSError:
            pass


def _read_json_file(path: str, default: Any) -> Any:
    try:
        if os.path.isfile(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception:
        pass
    return default


def _run_cmd(args: List[str], timeout: float = 1.8, input_bytes: Optional[bytes] = None) -> Tuple[int, bytes, bytes]:
    try:
        proc = subprocess.run(
            args,
            input=input_bytes,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except Exception as exc:
        return 1, b"", str(exc).encode("utf-8", errors="ignore")


def _safe_filename(name: str, fallback: str = "file") -> str:
    base = os.path.basename(name or "").strip()
    cleaned = re.sub(r"[^A-Za-z0-9._\- ]+", "_", base)
    return cleaned[:120] if cleaned else fallback


def _decode_data_url(data_url: str) -> Tuple[bytes, str]:
    if not isinstance(data_url, str):
        raise ValueError("Invalid data URL")
    if data_url.startswith("data:") and "," in data_url:
        header, b64 = data_url.split(",", 1)
        mime = header[5:].split(";", 1)[0] or "application/octet-stream"
        return base64.b64decode(b64), mime
    return base64.b64decode(data_url), "application/octet-stream"


def _file_kind_from_name(name: str) -> str:
    ext = os.path.splitext(name or "")[1].lower()
    if ext in _IMAGE_EXTS:
        return "image"
    if ext in _AUDIO_EXTS:
        return "audio"
    if ext in _VIDEO_EXTS:
        return "video"
    if ext in _TABLE_EXTS:
        return "table"
    if ext in _DOC_EXTS or ext in {".pdf", ".docx", ".doc"}:
        return "document"
    return "other"


def _make_image_thumbnail_data_url(source: Any, max_dim: int = 240, fmt: str = "WEBP") -> Optional[str]:
    if Image is None:
        return None
    try:
        if isinstance(source, (bytes, bytearray)):
            img = Image.open(io.BytesIO(source))
        else:
            img = Image.open(source)
        img.load()
        img.thumbnail((max_dim, max_dim))
        if fmt.upper() == "JPEG" and img.mode in ("RGBA", "P", "LA"):
            img = img.convert("RGB")
        buf = io.BytesIO()
        save_fmt = "WEBP" if fmt.upper() == "WEBP" else "PNG"
        img.save(buf, format=save_fmt, quality=78 if save_fmt == "WEBP" else None)
        mime = "image/webp" if save_fmt == "WEBP" else "image/png"
        return f"data:{mime};base64,{base64.b64encode(buf.getvalue()).decode('ascii')}"
    except Exception:
        return None


def compute_totp(
    secret_b32: str,
    timestamp: Optional[float] = None,
    period: int = 30,
    digits: int = 6,
    algorithm: str = "SHA1",
) -> Tuple[str, int]:
    """Compute an RFC 6238 TOTP code and remaining seconds without exposing the raw secret."""
    normalized = re.sub(r"[\s\-]+", "", (secret_b32 or "").upper())
    if not normalized:
        raise ValueError("Empty TOTP secret")
    pad_len = (-len(normalized)) % 8
    key = base64.b32decode(normalized + ("=" * pad_len), casefold=True)
    now = float(timestamp if timestamp is not None else time.time())
    safe_period = max(10, min(120, int(period or 30)))
    safe_digits = max(6, min(8, int(digits or 6)))
    counter = int(now // safe_period)
    remaining = safe_period - int(now % safe_period)
    msg = struct.pack(">Q", counter)
    algo = (algorithm or "SHA1").upper()
    digest_mod = {"SHA1": hashlib.sha1, "SHA256": hashlib.sha256, "SHA512": hashlib.sha512}.get(algo, hashlib.sha1)
    h = hmac.new(key, msg, digest_mod).digest()
    offset = h[-1] & 0x0F
    code_int = struct.unpack(">I", h[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10 ** safe_digits)).zfill(safe_digits), remaining


def parse_otpauth_uri(uri: str) -> Dict[str, Any]:
    parsed = urllib.parse.urlparse((uri or "").strip())
    if parsed.scheme.lower() != "otpauth" or parsed.netloc.lower() != "totp":
        raise ValueError("Only otpauth://totp/ URIs are supported")
    raw_label = urllib.parse.unquote(parsed.path.lstrip("/"))
    qs = urllib.parse.parse_qs(parsed.query)
    secret = (qs.get("secret", [""])[0] or "").strip()
    if not secret:
        raise ValueError("Missing secret in otpauth URI")
    issuer = (qs.get("issuer", [""])[0] or "").strip()
    label = raw_label
    if ":" in raw_label:
        prefix, rest = raw_label.split(":", 1)
        if not issuer:
            issuer = prefix.strip()
        label = rest.strip()
    digits = int(qs.get("digits", ["6"])[0] or 6)
    period = int(qs.get("period", ["30"])[0] or 30)
    algorithm = (qs.get("algorithm", ["SHA1"])[0] or "SHA1").upper()
    return {
        "label": label or issuer or "Account",
        "issuer": issuer,
        "secret": secret,
        "digits": max(6, min(8, digits)),
        "period": max(10, min(120, period)),
        "algorithm": algorithm if algorithm in ("SHA1", "SHA256", "SHA512") else "SHA1",
    }


def _derive_vault_key(pin: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, _PBKDF2_ITERATIONS, dklen=32)


def encrypt_vault_payload(pin: str, data: Dict[str, Any]) -> Dict[str, Any]:
    if AESGCM is None:
        raise RuntimeError("cryptography package is required for Vault encryption")
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(12)
    key = _derive_vault_key(pin, salt)
    plaintext = json.dumps(data, ensure_ascii=False).encode("utf-8")
    ciphertext = AESGCM(key).encrypt(nonce, plaintext, None)
    return {
        "version": 1,
        "kdf": "pbkdf2-sha256",
        "iterations": _PBKDF2_ITERATIONS,
        "salt": base64.b64encode(salt).decode("ascii"),
        "nonce": base64.b64encode(nonce).decode("ascii"),
        "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
    }


def decrypt_vault_payload(pin: str, envelope: Dict[str, Any]) -> Tuple[bytes, Dict[str, Any]]:
    if AESGCM is None:
        raise RuntimeError("cryptography package is required for Vault decryption")
    salt = base64.b64decode(envelope["salt"])
    nonce = base64.b64decode(envelope["nonce"])
    ciphertext = base64.b64decode(envelope["ciphertext"])
    iters = int(envelope.get("iterations", _PBKDF2_ITERATIONS))
    key = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, iters, dklen=32)
    plaintext = AESGCM(key).decrypt(nonce, ciphertext, None)
    return key, json.loads(plaintext.decode("utf-8"))


class NotchServicesManager:
    """Thread-safe container for all L4-NotchBar features inside Verse."""

    def __init__(self, config_dir: str, enable_clipboard_poller: bool = True) -> None:
        self.config_dir = config_dir
        os.makedirs(self.config_dir, exist_ok=True)
        self.store_path = os.path.join(config_dir, "notch_store.json")
        self.shelf_path = os.path.join(config_dir, "notch_shelf.json")
        self.shelf_files_dir = os.path.join(config_dir, "shelf_files")
        self.converted_dir = os.path.join(config_dir, "converted")
        self.vault_path = os.path.join(config_dir, "notch_vault.enc")
        self.secrets_path = os.path.join(config_dir, "notch_secrets.json")
        self.trading_history_path = os.path.join(config_dir, "notch_trading_history.json")
        self.edgrapi_cache_path = os.path.join(config_dir, "notch_edgrapi_cache.json")
        self.agents_live_path = os.path.join(config_dir, "agents_live.json")

        self._store_lock = threading.RLock()
        self._shelf_lock = threading.RLock()
        self._secrets_lock = threading.RLock()
        self._trading_lock = threading.RLock()
        self._agents_lock = threading.RLock()
        self._reported_agents: Dict[str, Dict[str, Any]] = {}
        self._agent_cpu_prev: Dict[int, Tuple[float, float]] = {}
        self._edgrapi_account_cache: Optional[Dict[str, Any]] = None
        self._edgrapi_account_cache_ts: float = 0.0
        self._chart_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        self._vault_lock = threading.RLock()
        self._clipboard_lock = threading.RLock()
        self._system_lock = threading.RLock()
        self._privacy_lock = threading.RLock()
        self._weather_lock = threading.RLock()
        self._convert_lock = threading.RLock()
        self._discord_lock = threading.RLock()

        # In-memory clipboard history ONLY (never written to disk)
        self._clipboard_items: Deque[Dict[str, Any]] = collections.deque(maxlen=_CLIPBOARD_MAX_ITEMS)
        self._clipboard_last_sig: str = ""
        self._clipboard_excluded_hashes: Deque[str] = collections.deque(maxlen=32)
        self._clipboard_clear_timer: Optional[threading.Timer] = None
        self._clipboard_last_active_ts: float = 0.0
        self._clipboard_poll_started = False

        # Vault runtime state (PIN & decrypted data live in RAM only while unlocked)
        self._vault_key: Optional[bytes] = None
        self._vault_salt: Optional[bytes] = None
        self._vault_data: Optional[Dict[str, Any]] = None
        self._vault_failed_attempts: int = 0
        self._vault_locked_until_ms: int = 0

        # System telemetry caches
        self._cpu_brand: Optional[str] = None
        self._system_history: Deque[Dict[str, Any]] = collections.deque(maxlen=_HISTORY_MAX_POINTS)
        self._system_cache: Optional[Dict[str, Any]] = None
        self._system_cache_ts: float = 0.0
        self._ping_ms: Optional[float] = None
        self._ping_ts: float = 0.0
        self._gpu_cache: Optional[Dict[str, Any]] = None
        self._gpu_ts: float = 0.0

        # Privacy cache
        self._privacy_cache: Dict[str, Any] = {"mic": False, "camera": False, "screen": False}
        self._privacy_ts: float = 0.0

        # Weather cache
        self._weather_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}

        # Converted file download allowlist (token -> path)
        self._download_tokens: "collections.OrderedDict[str, str]" = collections.OrderedDict()

        # Fail-safe PipeWire Karaoke vocal-removal manager
        self.karaoke = KaraokeManager(config_dir=self.config_dir, enable_recovery=enable_clipboard_poller)

        # Initialize psutil baseline
        if psutil is not None:
            try:
                psutil.cpu_percent(interval=None)
            except Exception:
                pass

        if enable_clipboard_poller:
            self._start_clipboard_poller()

    # ── 1. Persistent KV Store (todos, notes, timer) ────────────────────────

    def get_store(self, key: str) -> Any:
        if key not in _ALLOWED_STORE_KEYS:
            raise KeyError(f"Unsupported store key: {key}")
        with self._store_lock:
            all_data = _read_json_file(self.store_path, {})
            if not isinstance(all_data, dict):
                all_data = {}
            return all_data.get(key)

    def set_store(self, key: str, value: Any) -> Any:
        if key not in _ALLOWED_STORE_KEYS:
            raise KeyError(f"Unsupported store key: {key}")
        with self._store_lock:
            all_data = _read_json_file(self.store_path, {})
            if not isinstance(all_data, dict):
                all_data = {}
            all_data[key] = value
            _atomic_write_json(self.store_path, all_data)
            return value

    # ── 2. System Telemetry & Gaming Mode ───────────────────────────────────

    def _read_cpu_brand(self) -> str:
        if self._cpu_brand is not None:
            return self._cpu_brand
        brand = "CPU"
        try:
            if os.path.isfile("/proc/cpuinfo"):
                with open("/proc/cpuinfo", "r", encoding="utf-8", errors="ignore") as f:
                    for line in f:
                        if line.lower().startswith("model name"):
                            parts = line.split(":", 1)
                            if len(parts) == 2 and parts[1].strip():
                                brand = parts[1].strip()
                                break
        except Exception:
            pass
        self._cpu_brand = brand[:60]
        return self._cpu_brand

    def _probe_ping_ms(self) -> Optional[float]:
        now = time.monotonic()
        if now - self._ping_ts < 3.0:
            return self._ping_ms
        self._ping_ts = now
        start = time.monotonic()
        sock = None
        try:
            sock = socket.create_connection(("1.1.1.1", 443), timeout=0.6)
            self._ping_ms = round((time.monotonic() - start) * 1000.0, 1)
        except Exception:
            self._ping_ms = None
        finally:
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass
        return self._ping_ms

    def _probe_gpu(self) -> Optional[Dict[str, Any]]:
        now = time.monotonic()
        if now - self._gpu_ts < 2.0:
            return self._gpu_cache
        self._gpu_ts = now
        if not shutil.which("nvidia-smi"):
            self._gpu_cache = None
            return None
        rc, out, _ = _run_cmd(
            [
                "nvidia-smi",
                "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
                "--format=csv,noheader,nounits",
            ],
            timeout=1.2,
        )
        if rc != 0 or not out:
            return self._gpu_cache
        try:
            line = out.decode("utf-8", errors="ignore").strip().splitlines()[0]
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 4:
                self._gpu_cache = {
                    "name": parts[0],
                    "utilPct": float(parts[1]),
                    "vramUsedMb": float(parts[2]),
                    "vramTotalMb": float(parts[3]),
                    "tempC": float(parts[4]) if len(parts) >= 5 and parts[4].replace(".", "").isdigit() else None,
                }
        except Exception:
            pass
        return self._gpu_cache

    def _is_fullscreen_active(self) -> bool:
        if not shutil.which("xprop"):
            return False
        rc, out, _ = _run_cmd(["xprop", "-root", "_NET_ACTIVE_WINDOW"], timeout=0.6)
        if rc != 0:
            return False
        m = re.search(r"0x[0-9a-fA-F]+", out.decode("utf-8", errors="ignore"))
        if not m or m.group(0) == "0x0":
            return False
        rc2, out2, _ = _run_cmd(["xprop", "-id", m.group(0), "_NET_WM_STATE"], timeout=0.6)
        if rc2 != 0:
            return False
        return b"_NET_WM_STATE_FULLSCREEN" in out2

    def get_system_stats(self) -> Dict[str, Any]:
        with self._system_lock:
            now = time.monotonic()
            if self._system_cache is not None and now - self._system_cache_ts < 1.0:
                return self._system_cache
            cpu_pct = 0.0
            ram_used_gb = 0.0
            ram_total_gb = 0.0
            ram_pct = 0.0
            if psutil is not None:
                try:
                    cpu_pct = float(psutil.cpu_percent(interval=None))
                    vm = psutil.virtual_memory()
                    ram_used_gb = round((vm.total - vm.available) / (1024 ** 3), 1)
                    ram_total_gb = round(vm.total / (1024 ** 3), 1)
                    ram_pct = float(vm.percent)
                except Exception:
                    pass
            gpu = self._probe_gpu()
            ping = self._probe_ping_ms()
            fs = self._is_fullscreen_active()
            point = {
                "t": int(time.time() * 1000),
                "cpu": round(cpu_pct, 1),
                "ram": round(ram_pct, 1),
                "gpu": round(gpu["utilPct"], 1) if gpu else 0.0,
                "ping": round(ping, 1) if ping is not None else None,
            }
            self._system_history.append(point)
            payload: Dict[str, Any] = {
                "cpuName": self._read_cpu_brand(),
                "cpuPct": point["cpu"],
                "ramUsedGb": ram_used_gb,
                "ramTotalGb": ram_total_gb,
                "ramPct": point["ram"],
                "gpu": gpu,
                "pingMs": point["ping"],
                "fps": None,
                "fullscreen": fs,
                "history": list(self._system_history),
            }
            self._system_cache = payload
            self._system_cache_ts = now
            return payload

    # ── 3. Privacy Dots (mic, camera, screen capture) ───────────────────────

    def get_privacy_status(self) -> Dict[str, Any]:
        with self._privacy_lock:
            now = time.monotonic()
            if now - self._privacy_ts < 1.5:
                return dict(self._privacy_cache)
            self._privacy_ts = now
            mic = False
            camera = False
            screen = False

            # Mic detection via pactl or wpctl (ignore Verse Karaoke virtual sink/tap)
            if shutil.which("pactl"):
                rc, out, _ = _run_cmd(["pactl", "list", "source-outputs", "short"], timeout=0.8)
                if rc == 0 and out.strip():
                    lines = [
                        ln for ln in out.decode("utf-8", errors="ignore").splitlines()
                        if ln.strip() and "verse_karaoke" not in ln.lower() and "verse karaoke" not in ln.lower()
                    ]
                    if lines:
                        mic = True
            elif shutil.which("wpctl"):
                rc, out, _ = _run_cmd(["wpctl", "status"], timeout=0.8)
                if rc == 0:
                    text = out.decode("utf-8", errors="ignore")
                    in_streams = False
                    skip_stream = False
                    for line in text.splitlines():
                        if "Streams:" in line:
                            in_streams = True
                            skip_stream = False
                            continue
                        if in_streams:
                            stripped = line.strip()
                            if not stripped or (stripped.startswith("Video") or stripped.startswith("Settings")):
                                in_streams = False
                                skip_stream = False
                                continue
                            low = stripped.lower()
                            is_header = bool(re.match(r"^\d+\.\s+", stripped)) and "<" not in stripped and ">" not in stripped
                            if is_header and not stripped.startswith(">"):
                                # Distinguish stream header (e.g. "80. verse_karaoke_sink") from port lines ("81. input_FL < ...")
                                if "input_" not in low and "output_" not in low and "monitor_" not in low:
                                    skip_stream = "verse_karaoke" in low or "verse karaoke" in low
                                    continue
                            if skip_stream or "verse_karaoke" in low or "verse karaoke" in low:
                                continue
                            if "input_" in line or "[active]" in line and "capture" in low:
                                mic = True

            # Camera detection via open /dev/video* fds
            if os.path.isdir("/proc"):
                my_pid = str(os.getpid())
                try:
                    for entry in os.scandir("/proc"):
                        if not entry.name.isdigit() or entry.name == my_pid:
                            continue
                        fd_dir = os.path.join(entry.path, "fd")
                        try:
                            for fd in os.scandir(fd_dir):
                                try:
                                    target = os.readlink(fd.path)
                                    if target.startswith("/dev/video"):
                                        camera = True
                                        break
                                except OSError:
                                    continue
                        except OSError:
                            continue
                        if camera:
                            break
                except OSError:
                    pass

            # Screen recording detection via known capture processes
            capture_names = {"obs", "obs-studio", "wf-recorder", "simplescreenrecorder", "kazam", "kooha", "gpu-screen-recorder"}
            if psutil is not None:
                try:
                    for proc in psutil.process_iter(["name", "cmdline"]):
                        name = (proc.info.get("name") or "").lower()
                        if name in capture_names:
                            screen = True
                            break
                        if name == "ffmpeg":
                            cmd = " ".join(proc.info.get("cmdline") or []).lower()
                            if "x11grab" in cmd or "pipewire" in cmd:
                                screen = True
                                break
                except Exception:
                    pass

            self._privacy_cache = {"mic": mic, "camera": camera, "screen": screen}
            return dict(self._privacy_cache)

    # ── 4. System Controls, Per-App Mixer & Focus Playing App ───────────────

    def get_focus_state(self) -> Dict[str, Any]:
        if shutil.which("gsettings"):
            rc, out, _ = _run_cmd(
                ["gsettings", "get", "org.gnome.desktop.notifications", "show-banners"],
                timeout=0.8,
            )
            if rc == 0:
                val = out.decode("utf-8", errors="ignore").strip().lower()
                if val in ("true", "false"):
                    return {"supported": True, "active": val == "false", "kind": "dnd"}
        return {"supported": False, "active": False, "kind": "dnd"}

    def set_focus_state(self, active: bool) -> Dict[str, Any]:
        if shutil.which("gsettings"):
            show_banners = "false" if active else "true"
            rc, _, _ = _run_cmd(
                ["gsettings", "set", "org.gnome.desktop.notifications", "show-banners", show_banners],
                timeout=0.8,
            )
            if rc == 0:
                return {"supported": True, "active": bool(active), "kind": "dnd"}
        return {"supported": False, "active": False, "kind": "dnd"}

    def get_system_volume(self) -> Dict[str, Any]:
        if shutil.which("wpctl"):
            rc, out, _ = _run_cmd(["wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@"], timeout=0.8)
            if rc == 0:
                text = out.decode("utf-8", errors="ignore").strip()
                m = re.search(r"([0-9]+(?:\.[0-9]+)?)", text)
                level = max(0.0, min(1.0, float(m.group(1)))) if m else 1.0
                muted = "[MUTED]" in text.upper()
                return {"supported": True, "level": round(level, 3), "muted": muted}
        if shutil.which("pactl"):
            rc, out, _ = _run_cmd(["pactl", "get-sink-volume", "@DEFAULT_SINK@"], timeout=0.8)
            rc_m, out_m, _ = _run_cmd(["pactl", "get-sink-mute", "@DEFAULT_SINK@"], timeout=0.8)
            if rc == 0:
                m = re.search(r"(\d+)%", out.decode("utf-8", errors="ignore"))
                level = max(0.0, min(1.0, int(m.group(1)) / 100.0)) if m else 1.0
                muted = rc_m == 0 and b"yes" in out_m.lower()
                return {"supported": True, "level": round(level, 3), "muted": muted}
        return {"supported": False, "level": 1.0, "muted": False}

    def set_system_volume(self, level: Optional[float] = None, muted: Optional[bool] = None) -> Dict[str, Any]:
        if shutil.which("wpctl"):
            if level is not None:
                lvl = max(0.0, min(1.0, float(level)))
                _run_cmd(["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", f"{lvl:.3f}"], timeout=0.8)
            if muted is not None:
                _run_cmd(["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "1" if muted else "0"], timeout=0.8)
            return self.get_system_volume()
        if shutil.which("pactl"):
            if level is not None:
                pct = max(0, min(100, int(round(float(level) * 100))))
                _run_cmd(["pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{pct}%"], timeout=0.8)
            if muted is not None:
                _run_cmd(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "1" if muted else "0"], timeout=0.8)
            return self.get_system_volume()
        return self.get_system_volume()

    def list_mixer_apps(self) -> Dict[str, Any]:
        apps: List[Dict[str, Any]] = []
        sys_vol = self.get_system_volume()

        if shutil.which("pactl"):
            rc, out, _ = _run_cmd(["pactl", "list", "sink-inputs"], timeout=1.0)
            if rc == 0 and out:
                text = out.decode("utf-8", errors="ignore")
                for block in re.split(r"(?=Sink Input #\d+)", text):
                    m_id = re.search(r"Sink Input #(\d+)", block)
                    if not m_id:
                        continue
                    sid = m_id.group(1)
                    m_name = re.search(r'application\.name\s*=\s*"([^"]+)"', block) or re.search(
                        r'media\.name\s*=\s*"([^"]+)"', block
                    )
                    app_name = (m_name.group(1) if m_name else f"App {sid}")[:40]
                    if "verse_karaoke" in app_name.lower() or "verse karaoke" in app_name.lower():
                        continue
                    m_vol = re.search(r"(\d+)%", block)
                    m_mute = re.search(r"Mute:\s*(yes|no)", block, re.IGNORECASE)
                    m_cork = re.search(r"Corked:\s*(yes|no)", block, re.IGNORECASE)
                    apps.append(
                        {
                            "id": f"pa:{sid}",
                            "name": app_name,
                            "level": round(max(0.0, min(1.0, int(m_vol.group(1)) / 100.0)), 3) if m_vol else 1.0,
                            "muted": bool(m_mute and m_mute.group(1).lower() == "yes"),
                            "active": not (m_cork and m_cork.group(1).lower() == "yes"),
                        }
                    )
        elif shutil.which("wpctl"):
            rc, out, _ = _run_cmd(["wpctl", "status"], timeout=1.0)
            if rc == 0 and out:
                text = out.decode("utf-8", errors="ignore")
                in_streams = False
                skip_stream = False
                for line in text.splitlines():
                    if "Streams:" in line:
                        in_streams = True
                        skip_stream = False
                        continue
                    if in_streams:
                        stripped = line.strip()
                        if not stripped or stripped.startswith("Video") or stripped.startswith("Settings"):
                            in_streams = False
                            skip_stream = False
                            continue
                        low = stripped.lower()
                        if "<" in stripped or ">" in stripped or "input_" in low or "output_" in low or "monitor_" in low:
                            continue
                        m = re.match(r"(\d+)\.\s+(.+?)(?:\s+\[.*\])?$", stripped)
                        if m and not stripped.startswith(">"):
                            wid, wname = m.group(1), m.group(2).strip()
                            if "verse_karaoke" in wname.lower() or "verse karaoke" in wname.lower():
                                skip_stream = True
                                continue
                            skip_stream = False
                            rc_v, out_v, _ = _run_cmd(["wpctl", "get-volume", wid], timeout=0.6)
                            lvl, muted = 1.0, False
                            if rc_v == 0:
                                vt = out_v.decode("utf-8", errors="ignore")
                                mv = re.search(r"([0-9]+(?:\.[0-9]+)?)", vt)
                                lvl = max(0.0, min(1.0, float(mv.group(1)))) if mv else 1.0
                                muted = "[MUTED]" in vt.upper()
                            apps.append(
                                {
                                    "id": f"wp:{wid}",
                                    "name": wname[:40],
                                    "level": round(lvl, 3),
                                    "muted": muted,
                                    "active": True,
                                }
                            )
        return {"system": sys_vol, "apps": apps}

    def set_mixer_app(self, app_id: str, level: Optional[float] = None, muted: Optional[bool] = None) -> Dict[str, Any]:
        if app_id == "system":
            return {"system": self.set_system_volume(level, muted), "apps": self.list_mixer_apps()["apps"]}
        if app_id.startswith("pa:") and shutil.which("pactl"):
            sid = app_id[3:]
            if sid.isdigit():
                if level is not None:
                    pct = max(0, min(100, int(round(float(level) * 100))))
                    _run_cmd(["pactl", "set-sink-input-volume", sid, f"{pct}%"], timeout=0.8)
                if muted is not None:
                    _run_cmd(["pactl", "set-sink-input-mute", sid, "1" if muted else "0"], timeout=0.8)
        elif app_id.startswith("wp:") and shutil.which("wpctl"):
            wid = app_id[3:]
            if wid.isdigit():
                if level is not None:
                    lvl = max(0.0, min(1.0, float(level)))
                    _run_cmd(["wpctl", "set-volume", wid, f"{lvl:.3f}"], timeout=0.8)
                if muted is not None:
                    _run_cmd(["wpctl", "set-mute", wid, "1" if muted else "0"], timeout=0.8)
        return self.list_mixer_apps()

    def focus_playing_app(self, source: str = "", title: str = "") -> bool:
        hints = [h.strip() for h in (title, source, "Spotify", "Chrome", "Firefox", "VLC") if h and h.strip()]
        if shutil.which("wmctrl"):
            rc, out, _ = _run_cmd(["wmctrl", "-l"], timeout=0.8)
            if rc == 0:
                lines = out.decode("utf-8", errors="ignore").splitlines()
                for hint in hints:
                    hl = hint.lower()
                    for line in lines:
                        if hl in line.lower():
                            wid = line.split()[0]
                            _run_cmd(["wmctrl", "-ia", wid], timeout=0.8)
                            return True
        if shutil.which("xdotool"):
            for hint in hints:
                rc, out, _ = _run_cmd(["xdotool", "search", "--name", hint], timeout=0.8)
                if rc == 0 and out.strip():
                    wid = out.decode("utf-8", errors="ignore").strip().splitlines()[0]
                    _run_cmd(["xdotool", "windowactivate", wid], timeout=0.8)
                    return True
        return False

    # ── 5. In-Memory Clipboard History (Never Written to Disk) ──────────────

    def _read_os_clipboard(self) -> Optional[Tuple[str, str, Optional[str]]]:
        """Return (kind, content, preview_data_url) or None if unavailable."""
        # Prefer wl-paste on Wayland, xclip/xsel on X11
        if os.environ.get("WAYLAND_DISPLAY") and shutil.which("wl-paste"):
            rc_t, out_t, _ = _run_cmd(["wl-paste", "--list-types"], timeout=0.6)
            types = out_t.decode("utf-8", errors="ignore").splitlines() if rc_t == 0 else []
            if any(t.startswith("image/") for t in types):
                rc_i, out_i, _ = _run_cmd(["wl-paste", "--type", "image/png"], timeout=0.8)
                if rc_i == 0 and out_i:
                    thumb = _make_image_thumbnail_data_url(out_i, max_dim=320, fmt="WEBP")
                    return "image", hashlib.sha1(out_i).hexdigest(), thumb or ""
            rc_x, out_x, _ = _run_cmd(["wl-paste", "--no-newline"], timeout=0.6)
            if rc_x == 0 and out_x:
                return self._classify_clipboard_text(out_x.decode("utf-8", errors="ignore"))
        elif shutil.which("xclip"):
            rc_t, out_t, _ = _run_cmd(["xclip", "-selection", "clipboard", "-o", "-t", "TARGETS"], timeout=0.6)
            types = out_t.decode("utf-8", errors="ignore").splitlines() if rc_t == 0 else []
            if "image/png" in types:
                rc_i, out_i, _ = _run_cmd(["xclip", "-selection", "clipboard", "-o", "-t", "image/png"], timeout=0.8)
                if rc_i == 0 and out_i:
                    thumb = _make_image_thumbnail_data_url(out_i, max_dim=320, fmt="WEBP")
                    return "image", hashlib.sha1(out_i).hexdigest(), thumb or ""
            rc_x, out_x, _ = _run_cmd(["xclip", "-selection", "clipboard", "-o"], timeout=0.6)
            if rc_x == 0 and out_x:
                return self._classify_clipboard_text(out_x.decode("utf-8", errors="ignore"))
        elif shutil.which("xsel"):
            rc_x, out_x, _ = _run_cmd(["xsel", "--clipboard", "--output"], timeout=0.6)
            if rc_x == 0 and out_x:
                return self._classify_clipboard_text(out_x.decode("utf-8", errors="ignore"))
        return None

    def _classify_clipboard_text(self, text: str) -> Optional[Tuple[str, str, Optional[str]]]:
        s = (text or "").strip()
        if not s:
            return None
        lines = [ln.strip() for ln in s.splitlines() if ln.strip()]
        if lines and all(ln.startswith("file://") for ln in lines):
            return "files", "\n".join(lines), None
        if _URL_RE.match(s):
            return "link", s, None
        return "text", text, None

    def _write_os_clipboard(self, text: str) -> bool:
        data = (text or "").encode("utf-8")
        if os.environ.get("WAYLAND_DISPLAY") and shutil.which("wl-copy"):
            rc, _, _ = _run_cmd(["wl-copy"], timeout=0.8, input_bytes=data)
            return rc == 0
        if shutil.which("xclip"):
            rc, _, _ = _run_cmd(["xclip", "-selection", "clipboard", "-i"], timeout=0.8, input_bytes=data)
            return rc == 0
        if shutil.which("xsel"):
            rc, _, _ = _run_cmd(["xsel", "--clipboard", "--input"], timeout=0.8, input_bytes=data)
            return rc == 0
        return False

    def _record_clipboard_entry(self, kind: str, content: str, preview: Optional[str] = None) -> None:
        digest = hashlib.sha256(f"{kind}:{content}".encode("utf-8", errors="ignore")).hexdigest()
        text_hash = hashlib.sha256(content.encode("utf-8", errors="ignore")).hexdigest()
        with self._clipboard_lock:
            if digest == self._clipboard_last_sig:
                return
            self._clipboard_last_sig = digest
            if text_hash in self._clipboard_excluded_hashes:
                return
            # Remove duplicates of the same content before moving to top
            existing = [x for x in self._clipboard_items if x.get("hash") != digest]
            item = {
                "id": secrets.token_hex(6),
                "kind": kind,
                "content": content if kind != "image" else "[Image]",
                "preview": preview if kind == "image" else (content[:260] if kind != "files" else content),
                "hash": digest,
                "size": len(content),
                "createdAt": int(time.time() * 1000),
            }
            self._clipboard_items = collections.deque([item] + existing, maxlen=_CLIPBOARD_MAX_ITEMS)

    def _copy_secret_to_clipboard(self, secret_text: str) -> bool:
        """Copy a vault password or TOTP code while excluding it from history and auto-clearing after 30s."""
        text_hash = hashlib.sha256(secret_text.encode("utf-8", errors="ignore")).hexdigest()
        with self._clipboard_lock:
            self._clipboard_excluded_hashes.append(text_hash)
            if self._clipboard_clear_timer is not None:
                self._clipboard_clear_timer.cancel()
                self._clipboard_clear_timer = None
        ok = self._write_os_clipboard(secret_text)

        def _clear_if_match() -> None:
            cur = self._read_os_clipboard()
            if cur is not None:
                cur_hash = hashlib.sha256(cur[1].encode("utf-8", errors="ignore")).hexdigest()
                if cur_hash == text_hash:
                    self._write_os_clipboard("")

        timer = threading.Timer(_SECRET_CLEAR_SECONDS, _clear_if_match)
        timer.daemon = True
        with self._clipboard_lock:
            self._clipboard_clear_timer = timer
        timer.start()
        return ok

    def _start_clipboard_poller(self) -> None:
        if self._clipboard_poll_started:
            return
        self._clipboard_poll_started = True

        def _loop() -> None:
            while True:
                # Poll faster when recently viewed, slower when idle
                idle = (time.monotonic() - self._clipboard_last_active_ts) > 20.0
                time.sleep(3.5 if idle else 1.5)
                try:
                    entry = self._read_os_clipboard()
                    if entry is not None:
                        self._record_clipboard_entry(entry[0], entry[1], entry[2])
                except Exception:
                    pass

        t = threading.Thread(target=_loop, daemon=True, name="VerseClipboardPoller")
        t.start()

    def get_clipboard_items(self) -> List[Dict[str, Any]]:
        self._clipboard_last_active_ts = time.monotonic()
        with self._clipboard_lock:
            return [
                {k: v for k, v in item.items() if k != "hash"}
                for item in self._clipboard_items
            ]

    def copy_clipboard_item(self, item_id: str) -> bool:
        with self._clipboard_lock:
            target = next((x for x in self._clipboard_items if x["id"] == item_id), None)
        if not target or target["kind"] == "image":
            return False
        return self._write_os_clipboard(str(target["content"]))

    def delete_clipboard_item(self, item_id: str) -> List[Dict[str, Any]]:
        with self._clipboard_lock:
            self._clipboard_items = collections.deque(
                [x for x in self._clipboard_items if x["id"] != item_id],
                maxlen=_CLIPBOARD_MAX_ITEMS,
            )
        return self.get_clipboard_items()

    def clear_clipboard_items(self) -> List[Dict[str, Any]]:
        with self._clipboard_lock:
            self._clipboard_items.clear()
            self._clipboard_last_sig = ""
        return []

    # ── 6. File Shelf ───────────────────────────────────────────────────────

    def get_shelf_items(self) -> List[Dict[str, Any]]:
        with self._shelf_lock:
            items = _read_json_file(self.shelf_path, [])
            if not isinstance(items, list):
                return []
            return items

    def _save_shelf_items(self, items: List[Dict[str, Any]]) -> None:
        _atomic_write_json(self.shelf_path, items[:_SHELF_MAX_ITEMS])

    def add_shelf_items(
        self,
        paths: Optional[List[str]] = None,
        uploads: Optional[List[Dict[str, Any]]] = None,
    ) -> List[Dict[str, Any]]:
        added: List[Dict[str, Any]] = []
        for raw_path in paths or []:
            p = os.path.abspath(str(raw_path))
            if not os.path.exists(p):
                continue
            name = os.path.basename(p)
            kind = _file_kind_from_name(name)
            size = os.path.getsize(p) if os.path.isfile(p) else 0
            preview = _make_image_thumbnail_data_url(p, max_dim=140, fmt="WEBP") if kind == "image" else None
            added.append(
                {
                    "id": secrets.token_hex(6),
                    "name": name,
                    "path": p,
                    "kind": kind,
                    "size": size,
                    "preview": preview,
                    "addedAt": int(time.time() * 1000),
                }
            )
        if uploads:
            os.makedirs(self.shelf_files_dir, exist_ok=True)
            for up in uploads:
                name = _safe_filename(str(up.get("name") or "file"), "file")
                data_url = up.get("dataUrl")
                if not data_url:
                    continue
                raw, _mime = _decode_data_url(str(data_url))
                dest_name = f"{secrets.token_hex(4)}_{name}"
                dest_path = os.path.join(self.shelf_files_dir, dest_name)
                with open(dest_path, "wb") as f:
                    f.write(raw)
                kind = _file_kind_from_name(name)
                preview = _make_image_thumbnail_data_url(raw, max_dim=140, fmt="WEBP") if kind == "image" else None
                added.append(
                    {
                        "id": secrets.token_hex(6),
                        "name": name,
                        "path": dest_path,
                        "kind": kind,
                        "size": len(raw),
                        "preview": preview,
                        "addedAt": int(time.time() * 1000),
                    }
                )
        with self._shelf_lock:
            existing = self.get_shelf_items()
            existing_paths = {x.get("path") for x in existing}
            fresh = [a for a in added if a.get("path") not in existing_paths]
            merged = (fresh + existing)[:_SHELF_MAX_ITEMS]
            self._save_shelf_items(merged)
            return merged

    def shelf_action(self, item_id: str, action: str) -> Dict[str, Any]:
        with self._shelf_lock:
            items = self.get_shelf_items()
            target = next((x for x in items if x.get("id") == item_id), None)
        if action == "clear":
            with self._shelf_lock:
                self._save_shelf_items([])
            return {"ok": True, "items": []}
        if not target:
            return {"ok": False, "error": "Item not found", "items": items}
        path = str(target.get("path") or "")
        if action == "delete":
            with self._shelf_lock:
                remaining = [x for x in items if x.get("id") != item_id]
                self._save_shelf_items(remaining)
            return {"ok": True, "items": remaining}
        if action == "copy":
            return {"ok": self._write_os_clipboard(path), "items": items}
        if action == "open" and os.path.exists(path):
            if shutil.which("xdg-open"):
                subprocess.Popen(["xdg-open", path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {"ok": True, "items": items}
        if action == "reveal" and os.path.exists(path):
            folder = os.path.dirname(path) or path
            if shutil.which("xdg-open"):
                subprocess.Popen(["xdg-open", folder], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return {"ok": True, "items": items}
        return {"ok": False, "error": "Action unavailable", "items": items}

    # ── 7. File Converter ───────────────────────────────────────────────────

    def get_convert_capabilities(self) -> Dict[str, Any]:
        has_pillow = Image is not None
        has_openpyxl = openpyxl is not None
        has_ffmpeg = bool(shutil.which("ffmpeg"))
        return {
            "pillow": has_pillow,
            "openpyxl": has_openpyxl,
            "ffmpeg": has_ffmpeg,
            "targets": {
                "image": ["png", "jpg", "webp", "bmp", "ico", "gif"] if has_pillow else [],
                "table": ["csv", "json", "md", "html"] + (["xlsx"] if has_openpyxl else []),
                "document": ["txt", "md", "html"],
                "audio": ["mp3", "wav", "flac", "ogg", "m4a"] if has_ffmpeg else [],
                "video": ["mp4", "webm", "gif", "mp3", "wav"] if has_ffmpeg else [],
            },
        }

    def _register_download(self, file_path: str) -> str:
        token = secrets.token_hex(12)
        with self._convert_lock:
            self._download_tokens[token] = file_path
            self._download_tokens.move_to_end(token)
            while len(self._download_tokens) > 32:
                self._download_tokens.popitem(last=False)
        return token

    def resolve_download_path(self, token: str) -> Optional[str]:
        with self._convert_lock:
            p = self._download_tokens.get(token)
        if p and os.path.isfile(p):
            return p
        return None

    def convert_file(
        self,
        target_format: str,
        path: Optional[str] = None,
        upload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        fmt = re.sub(r"[^a-z0-9]", "", (target_format or "").lower())
        if not fmt:
            raise ValueError("Missing target format")
        os.makedirs(self.converted_dir, exist_ok=True)
        temp_in: Optional[str] = None
        try:
            if upload and upload.get("dataUrl"):
                raw_name = _safe_filename(str(upload.get("name") or "input"), "input")
                raw_bytes, _ = _decode_data_url(str(upload["dataUrl"]))
                fd, temp_in = tempfile.mkstemp(prefix="verse_conv_", suffix=os.path.splitext(raw_name)[1])
                os.close(fd)
                with open(temp_in, "wb") as f:
                    f.write(raw_bytes)
                src_path = temp_in
                stem = os.path.splitext(raw_name)[0] or "converted"
            elif path and os.path.isfile(str(path)):
                src_path = str(path)
                stem = os.path.splitext(os.path.basename(src_path))[0] or "converted"
            else:
                raise ValueError("Source file missing")

            out_name = f"{_safe_filename(stem, 'converted')}.{fmt}"
            out_path = os.path.join(self.converted_dir, out_name)
            counter = 1
            while os.path.exists(out_path):
                out_name = f"{_safe_filename(stem, 'converted')}_{counter}.{fmt}"
                out_path = os.path.join(self.converted_dir, out_name)
                counter += 1

            src_ext = os.path.splitext(src_path)[1].lower()
            kind = _file_kind_from_name(src_path)

            if kind == "image" and fmt in ("png", "jpg", "jpeg", "webp", "bmp", "ico", "gif"):
                if Image is None:
                    raise RuntimeError("Pillow is not installed")
                with Image.open(src_path) as img:
                    save_fmt = "JPEG" if fmt in ("jpg", "jpeg") else fmt.upper()
                    out_img = img
                    if save_fmt == "JPEG" and img.mode in ("RGBA", "P", "LA"):
                        out_img = img.convert("RGB")
                    if save_fmt == "ICO":
                        out_img = img.convert("RGBA")
                        out_img.save(out_path, format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32)])
                    else:
                        out_img.save(out_path, format=save_fmt)
            elif kind == "table" and fmt in ("csv", "json", "xlsx", "md", "html"):
                rows = self._read_table_rows(src_path, src_ext)
                self._write_table_rows(out_path, fmt, rows)
            elif kind == "document" and fmt in ("txt", "md", "html"):
                with open(src_path, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read()
                self._write_doc(out_path, src_ext, fmt, content)
            elif kind in ("audio", "video") and shutil.which("ffmpeg"):
                rc, _, err = _run_cmd(["ffmpeg", "-y", "-i", src_path, out_path], timeout=90.0)
                if rc != 0:
                    raise RuntimeError(err.decode("utf-8", errors="ignore")[-240:] or "ffmpeg conversion failed")
            else:
                raise ValueError(f"Unsupported conversion: {src_ext} -> .{fmt}")

            token = self._register_download(out_path)
            return {
                "ok": True,
                "outputPath": out_path,
                "filename": out_name,
                "size": os.path.getsize(out_path),
                "downloadUrl": f"/api/notch/convert/download/{token}",
            }
        finally:
            if temp_in and os.path.exists(temp_in):
                try:
                    os.remove(temp_in)
                except OSError:
                    pass

    def _read_table_rows(self, path: str, ext: str) -> List[List[str]]:
        if ext in (".csv", ".tsv"):
            delim = "\t" if ext == ".tsv" else ","
            with open(path, "r", encoding="utf-8", errors="ignore", newline="") as f:
                return [[str(c) for c in row] for row in csv.reader(f, delimiter=delim)]
        if ext == ".json":
            with open(path, "r", encoding="utf-8", errors="ignore") as f:
                obj = json.load(f)
            if isinstance(obj, list) and obj:
                if isinstance(obj[0], dict):
                    keys = list(obj[0].keys())
                    return [keys] + [[str(r.get(k, "")) for k in keys] for r in obj]
                if isinstance(obj[0], list):
                    return [[str(c) for c in r] for r in obj]
            return [["key", "value"]] + [[str(k), str(v)] for k, v in (obj.items() if isinstance(obj, dict) else [])]
        if ext == ".xlsx":
            if openpyxl is None:
                raise RuntimeError("openpyxl is required to read XLSX")
            wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
            ws = wb.active
            rows = [["" if v is None else str(v) for v in row] for row in ws.iter_rows(values_only=True)]
            wb.close()
            return rows
        raise ValueError(f"Unsupported table format: {ext}")

    def _write_table_rows(self, out_path: str, fmt: str, rows: List[List[str]]) -> None:
        if fmt == "csv":
            with open(out_path, "w", encoding="utf-8", newline="") as f:
                csv.writer(f).writerows(rows)
        elif fmt == "json":
            if len(rows) >= 2:
                headers = rows[0]
                objs = [dict(zip(headers, r + [""] * (len(headers) - len(r)))) for r in rows[1:]]
                payload: Any = objs
            else:
                payload = rows
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
        elif fmt == "xlsx":
            if openpyxl is None:
                raise RuntimeError("openpyxl is required to write XLSX")
            wb = openpyxl.Workbook()
            ws = wb.active
            for r in rows:
                ws.append(r)
            wb.save(out_path)
        elif fmt == "md":
            lines = []
            if rows:
                lines.append("| " + " | ".join(rows[0]) + " |")
                lines.append("| " + " | ".join("---" for _ in rows[0]) + " |")
                for r in rows[1:]:
                    lines.append("| " + " | ".join(r) + " |")
            with open(out_path, "w", encoding="utf-8") as f:
                f.write("\n".join(lines))
        elif fmt == "html":
            buf = ["<!doctype html><html><body><table border='1'>"]
            for i, r in enumerate(rows):
                tag = "th" if i == 0 else "td"
                buf.append("<tr>" + "".join(f"<{tag}>{html.escape(c)}</{tag}>" for c in r) + "</tr>")
            buf.append("</table></body></html>")
            with open(out_path, "w", encoding="utf-8") as f:
                f.write("\n".join(buf))

    def _write_doc(self, out_path: str, src_ext: str, fmt: str, content: str) -> None:
        if fmt == "html":
            if src_ext in (".html", ".htm"):
                out = content
            else:
                out = f"<!doctype html><html><body><pre>{html.escape(content)}</pre></body></html>"
        elif fmt == "txt":
            out = re.sub(r"<[^>]+>", "", content) if src_ext in (".html", ".htm") else content
        else:
            out = content
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(out)

    # ── 8. Encrypted Vault (AES-256-GCM + Server-Side PIN + TOTP) ───────────

    def _load_vault_envelope(self) -> Optional[Dict[str, Any]]:
        data = _read_json_file(self.vault_path, None)
        return data if isinstance(data, dict) and "ciphertext" in data else None

    def _save_unlocked_vault(self) -> None:
        if self._vault_key is None or self._vault_salt is None or self._vault_data is None:
            raise RuntimeError("Vault is locked")
        if AESGCM is None:
            raise RuntimeError("cryptography package is required")
        nonce = secrets.token_bytes(12)
        plaintext = json.dumps(self._vault_data, ensure_ascii=False).encode("utf-8")
        ciphertext = AESGCM(self._vault_key).encrypt(nonce, plaintext, None)
        envelope = {
            "version": 1,
            "kdf": "pbkdf2-sha256",
            "iterations": _PBKDF2_ITERATIONS,
            "salt": base64.b64encode(self._vault_salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
        }
        _atomic_write_json(self.vault_path, envelope, mode=0o600)

    def get_vault_status(self) -> Dict[str, Any]:
        with self._vault_lock:
            env = self._load_vault_envelope()
            unlocked = self._vault_data is not None and self._vault_key is not None
            data = self._vault_data if unlocked else None
            return {
                "available": AESGCM is not None,
                "initialized": env is not None,
                "unlocked": unlocked,
                "lockedUntilMs": self._vault_locked_until_ms,
                "failedAttempts": self._vault_failed_attempts,
                "requirePinPasswords": bool(data.get("requirePinPasswords", True)) if data else True,
                "requirePinTotp": bool(data.get("requirePinTotp", True)) if data else True,
                "passwordCount": len(data.get("passwords", [])) if data else 0,
                "totpCount": len(data.get("totp", [])) if data else 0,
            }

    def vault_setup(self, pin: str) -> Dict[str, Any]:
        if not _PIN_RE.match(str(pin or "")):
            raise ValueError("PIN must be exactly 4 digits")
        with self._vault_lock:
            if self._load_vault_envelope() is not None:
                raise ValueError("Vault is already initialized")
            data: Dict[str, Any] = {
                "requirePinPasswords": True,
                "requirePinTotp": True,
                "passwords": [],
                "totp": [],
            }
            env = encrypt_vault_payload(pin, data)
            _atomic_write_json(self.vault_path, env, mode=0o600)
            self._vault_salt = base64.b64decode(env["salt"])
            self._vault_key = _derive_vault_key(pin, self._vault_salt)
            self._vault_data = data
            self._vault_failed_attempts = 0
            self._vault_locked_until_ms = 0
            return self.get_vault_status()

    def vault_unlock(self, pin: str) -> Dict[str, Any]:
        with self._vault_lock:
            now_ms = int(time.time() * 1000)
            if self._vault_locked_until_ms > now_ms:
                wait_s = max(1, (self._vault_locked_until_ms - now_ms + 999) // 1000)
                raise PermissionError(f"Vault locked for {wait_s}s")
            env = self._load_vault_envelope()
            if env is None:
                raise ValueError("Vault not initialized")
            try:
                key, data = decrypt_vault_payload(str(pin or ""), env)
            except Exception as exc:
                self._vault_failed_attempts += 1
                if self._vault_failed_attempts >= 5:
                    exp = self._vault_failed_attempts - 5
                    lock_s = min(3600, 30 * (2 ** exp))
                    self._vault_locked_until_ms = now_ms + lock_s * 1000
                raise PermissionError("Incorrect PIN") from exc
            self._vault_key = key
            self._vault_salt = base64.b64decode(env["salt"])
            self._vault_data = data
            self._vault_failed_attempts = 0
            self._vault_locked_until_ms = 0
            return self.get_vault_status()

    def vault_lock(self) -> Dict[str, Any]:
        with self._vault_lock:
            self._vault_key = None
            self._vault_salt = None
            self._vault_data = None
            return self.get_vault_status()

    def vault_reset(self) -> Dict[str, Any]:
        with self._vault_lock:
            self._vault_key = None
            self._vault_salt = None
            self._vault_data = None
            self._vault_failed_attempts = 0
            self._vault_locked_until_ms = 0
            if os.path.exists(self.vault_path):
                os.remove(self.vault_path)
            return self.get_vault_status()

    def vault_update_settings(
        self,
        pin: str,
        require_pin_passwords: Optional[bool] = None,
        require_pin_totp: Optional[bool] = None,
        new_pin: Optional[str] = None,
    ) -> Dict[str, Any]:
        # Always verify PIN before changing vault security settings
        self.vault_unlock(pin)
        with self._vault_lock:
            assert self._vault_data is not None
            if require_pin_passwords is not None:
                self._vault_data["requirePinPasswords"] = bool(require_pin_passwords)
            if require_pin_totp is not None:
                self._vault_data["requirePinTotp"] = bool(require_pin_totp)
            if new_pin is not None and new_pin != "":
                if not _PIN_RE.match(str(new_pin)):
                    raise ValueError("New PIN must be exactly 4 digits")
                env = encrypt_vault_payload(str(new_pin), self._vault_data)
                _atomic_write_json(self.vault_path, env, mode=0o600)
                self._vault_salt = base64.b64decode(env["salt"])
                self._vault_key = _derive_vault_key(str(new_pin), self._vault_salt)
            else:
                self._save_unlocked_vault()
            return self.get_vault_status()

    def get_vault_items(self) -> Dict[str, Any]:
        with self._vault_lock:
            if self._vault_data is None:
                return {"locked": True, "passwords": [], "totp": []}
            passwords = [
                {
                    "id": p["id"],
                    "name": p["name"],
                    "username": p.get("username", ""),
                    "updatedAt": p.get("updatedAt", 0),
                }
                for p in self._vault_data.get("passwords", [])
            ]
            totp_list = []
            for item in self._vault_data.get("totp", []):
                try:
                    code, remaining = compute_totp(
                        item["secret"],
                        period=int(item.get("period", 30)),
                        digits=int(item.get("digits", 6)),
                        algorithm=str(item.get("algorithm", "SHA1")),
                    )
                except Exception:
                    code, remaining = "------", 30
                totp_list.append(
                    {
                        "id": item["id"],
                        "label": item.get("label", "Account"),
                        "issuer": item.get("issuer", ""),
                        "code": code,
                        "remaining": remaining,
                        "period": int(item.get("period", 30)),
                    }
                )
            return {"locked": False, "passwords": passwords, "totp": totp_list}

    def vault_upsert_password(self, name: str, username: str, password: str, item_id: Optional[str] = None) -> Dict[str, Any]:
        if not name or not password:
            raise ValueError("Name and password are required")
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            pw_list = self._vault_data.setdefault("passwords", [])
            now_ms = int(time.time() * 1000)
            if item_id:
                existing = next((x for x in pw_list if x["id"] == item_id), None)
                if existing:
                    existing["name"] = name.strip()[:80]
                    existing["username"] = (username or "").strip()[:120]
                    existing["password"] = password
                    existing["updatedAt"] = now_ms
                else:
                    raise KeyError("Password entry not found")
            else:
                pw_list.insert(
                    0,
                    {
                        "id": secrets.token_hex(6),
                        "name": name.strip()[:80],
                        "username": (username or "").strip()[:120],
                        "password": password,
                        "updatedAt": now_ms,
                    },
                )
            self._save_unlocked_vault()
        return self.get_vault_items()

    def vault_reveal_password(self, item_id: str) -> str:
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            existing = next((x for x in self._vault_data.get("passwords", []) if x["id"] == item_id), None)
            if not existing:
                raise KeyError("Password entry not found")
            return str(existing["password"])

    def vault_copy_password(self, item_id: str, field: str = "password") -> bool:
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            existing = next((x for x in self._vault_data.get("passwords", []) if x["id"] == item_id), None)
            if not existing:
                raise KeyError("Password entry not found")
            val = str(existing.get("username", "") if field == "username" else existing.get("password", ""))
        if field == "username":
            return self._write_os_clipboard(val)
        return self._copy_secret_to_clipboard(val)

    def vault_delete_password(self, item_id: str) -> Dict[str, Any]:
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            self._vault_data["passwords"] = [x for x in self._vault_data.get("passwords", []) if x["id"] != item_id]
            self._save_unlocked_vault()
        return self.get_vault_items()

    def vault_add_totp(
        self,
        label: str = "",
        issuer: str = "",
        secret: str = "",
        otpauth_uri: str = "",
    ) -> Dict[str, Any]:
        if otpauth_uri:
            parsed = parse_otpauth_uri(otpauth_uri)
            entry_label = label.strip() or parsed["label"]
            entry_issuer = issuer.strip() or parsed["issuer"]
            entry_secret = parsed["secret"]
            digits = parsed["digits"]
            period = parsed["period"]
            algorithm = parsed["algorithm"]
        else:
            entry_label = (label or "Account").strip()[:80]
            entry_issuer = (issuer or "").strip()[:80]
            entry_secret = re.sub(r"[\s\-]+", "", (secret or "").upper())
            digits, period, algorithm = 6, 30, "SHA1"
        # Validate secret parses cleanly before saving
        compute_totp(entry_secret, period=period, digits=digits, algorithm=algorithm)
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            self._vault_data.setdefault("totp", []).append(
                {
                    "id": secrets.token_hex(6),
                    "label": entry_label,
                    "issuer": entry_issuer,
                    "secret": entry_secret,
                    "digits": digits,
                    "period": period,
                    "algorithm": algorithm,
                }
            )
            self._save_unlocked_vault()
        return self.get_vault_items()

    def vault_copy_totp(self, item_id: str) -> bool:
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            item = next((x for x in self._vault_data.get("totp", []) if x["id"] == item_id), None)
            if not item:
                raise KeyError("TOTP entry not found")
            code, _ = compute_totp(
                item["secret"],
                period=int(item.get("period", 30)),
                digits=int(item.get("digits", 6)),
                algorithm=str(item.get("algorithm", "SHA1")),
            )
        return self._copy_secret_to_clipboard(code)

    def vault_delete_totp(self, item_id: str) -> Dict[str, Any]:
        with self._vault_lock:
            if self._vault_data is None:
                raise PermissionError("Vault is locked")
            self._vault_data["totp"] = [x for x in self._vault_data.get("totp", []) if x["id"] != item_id]
            self._save_unlocked_vault()
        return self.get_vault_items()

    # ── 9. Secrets Store (AI Keys, Trading 212, Discord) ────────────────────

    def _load_secrets(self) -> Dict[str, Any]:
        data = _read_json_file(self.secrets_path, {})
        return data if isinstance(data, dict) else {}

    def _save_secrets(self, data: Dict[str, Any]) -> None:
        _atomic_write_json(self.secrets_path, data, mode=0o600)

    # ── 10. AI Ask Streaming Chat ───────────────────────────────────────────

    def get_ask_config(self) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            ask = sec.get("ask") if isinstance(sec.get("ask"), dict) else {}
            keys = ask.get("keys") if isinstance(ask.get("keys"), dict) else {}
            return {
                "provider": ask.get("provider", "openai"),
                "model": ask.get("model", ""),
                "baseUrl": ask.get("baseUrl", ""),
                "effort": ask.get("effort", "medium"),
                "hasKeys": {
                    p: bool(keys.get(p))
                    for p in ("openai", "anthropic", "openrouter", "gemini", "ollama", "custom")
                },
            }

    def save_ask_config(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            ask = sec.get("ask") if isinstance(sec.get("ask"), dict) else {}
            keys = ask.get("keys") if isinstance(ask.get("keys"), dict) else {}
            provider = str(payload.get("provider") or ask.get("provider") or "openai").lower()
            if provider not in ("openai", "anthropic", "openrouter", "gemini", "ollama", "custom"):
                provider = "openai"
            ask["provider"] = provider
            if "model" in payload:
                ask["model"] = str(payload["model"] or "")[:120]
            if "baseUrl" in payload:
                ask["baseUrl"] = str(payload["baseUrl"] or "").strip()[:240]
            if "effort" in payload and payload["effort"] in ("low", "medium", "high"):
                ask["effort"] = payload["effort"]
            if "apiKey" in payload and payload["apiKey"] is not None:
                key_val = str(payload["apiKey"]).strip()
                if key_val:
                    keys[provider] = key_val
                elif payload.get("clearKey"):
                    keys.pop(provider, None)
            ask["keys"] = keys
            sec["ask"] = ask
            self._save_secrets(sec)
        return self.get_ask_config()

    def stream_ask_chat(
        self,
        messages: List[Dict[str, str]],
        provider: Optional[str] = None,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        effort: Optional[str] = None,
    ) -> Iterator[str]:
        with self._secrets_lock:
            sec = self._load_secrets()
            ask = sec.get("ask") if isinstance(sec.get("ask"), dict) else {}
            keys = ask.get("keys") if isinstance(ask.get("keys"), dict) else {}
        prov = str(provider or ask.get("provider") or "openai").lower()
        api_key = str(keys.get(prov) or "")
        mdl = str(model or ask.get("model") or "").strip()
        burl = str(base_url or ask.get("baseUrl") or "").strip().rstrip("/")
        eff = str(effort or ask.get("effort") or "medium")

        if prov == "anthropic":
            if not api_key:
                raise PermissionError("no-key")
            url = (burl or "https://api.anthropic.com") + "/v1/messages"
            body = {
                "model": mdl or "claude-sonnet-4-5",
                "max_tokens": 1024,
                "stream": True,
                "messages": [{"role": m["role"], "content": m["content"]} for m in messages],
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
                method="POST",
            )
            yield from self._iter_sse_deltas(req, "anthropic")
            return

        if prov == "gemini":
            if not api_key:
                raise PermissionError("no-key")
            gm = mdl or "gemini-2.5-flash"
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(gm)}:streamGenerateContent?alt=sse&key={urllib.parse.quote(api_key)}"
            contents = [
                {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
                for m in messages
            ]
            req = urllib.request.Request(
                url,
                data=json.dumps({"contents": contents}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            yield from self._iter_sse_deltas(req, "gemini")
            return

        if prov == "ollama":
            url = (burl or "http://127.0.0.1:11434") + "/v1/chat/completions"
            body = {"model": mdl or "llama3.2", "messages": messages, "stream": True}
            headers = {"Content-Type": "application/json"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"
            req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
            yield from self._iter_sse_deltas(req, "openai")
            return

        if prov == "openrouter":
            if not api_key:
                raise PermissionError("no-key")
            url = "https://openrouter.ai/api/v1/chat/completions"
            default_model = "anthropic/claude-sonnet-4-5"
        elif prov == "custom":
            if not burl:
                raise ValueError("Custom base URL is required")
            url = burl if burl.endswith("/chat/completions") else burl + "/v1/chat/completions"
            default_model = mdl or "gpt-4o-mini"
        else:
            if not api_key:
                raise PermissionError("no-key")
            url = "https://api.openai.com/v1/chat/completions"
            default_model = "gpt-4o-mini"

        body_oa: Dict[str, Any] = {
            "model": mdl or default_model,
            "messages": messages,
            "stream": True,
        }
        if prov == "openai" and (mdl or "").startswith(("o1", "o3", "o4")):
            body_oa["reasoning_effort"] = eff
        headers_oa = {"Content-Type": "application/json"}
        if api_key:
            headers_oa["Authorization"] = f"Bearer {api_key}"
        req = urllib.request.Request(url, data=json.dumps(body_oa).encode("utf-8"), headers=headers_oa, method="POST")
        yield from self._iter_sse_deltas(req, "openai")

    def _iter_sse_deltas(self, req: urllib.request.Request, mode: str) -> Iterator[str]:
        with urllib.request.urlopen(req, timeout=60.0) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    continue
                try:
                    obj = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if mode == "anthropic":
                    if obj.get("type") == "content_block_delta":
                        delta = (obj.get("delta") or {}).get("text")
                        if delta:
                            yield str(delta)
                elif mode == "gemini":
                    cands = obj.get("candidates") or []
                    if cands:
                        parts = ((cands[0].get("content") or {}).get("parts") or [])
                        for pt in parts:
                            if pt.get("text"):
                                yield str(pt["text"])
                else:
                    choices = obj.get("choices") or []
                    if choices:
                        delta = (choices[0].get("delta") or {}).get("content")
                        if delta:
                            yield str(delta)

    # ── 11. Live AI Agents Monitor & Focus Launcher ────────────────────────

    _AGENT_SPECS: Tuple[Dict[str, Any], ...] = (
        {
            "key": "antigravity",
            "name": "Antigravity",
            "tokens": ("antigravity-app", "/opt/antigravity/", "override_ide_name antigravity", "antigravity"),
            "wm_hints": ("antigravity",),
            "app_names": ("Antigravity", "antigravity-app"),
            "is_helper": ("--type=renderer", "--type=gpu-process", "--type=zygote", "--type=utility", "sidecar_sdk", "mcp_entry"),
            "exclude": ("aurastage", "verse", "notch_services", "bridge_server", "grep ", "tail ", "less ", "cat "),
        },
        {
            "key": "hermes",
            "name": "Hermes Agent",
            "tokens": ("hermes-agent", "/.hermes/", "hermes"),
            "wm_hints": ("hermes",),
            "app_names": ("Hermes", "hermes"),
            "is_helper": ("mcp-server-",),
            "exclude": ("aurastage", "obsidian", "grep "),
        },
        {
            "key": "claude",
            "name": "Claude Code",
            "tokens": ("@anthropic-ai/claude-code", "/bin/claude", "claude-code", "claude "),
            "wm_hints": ("claude",),
            "app_names": ("Claude", "claude"),
            "is_helper": (),
            "exclude": ("grep ", "claude-desktop-not-matching-empty"),
        },
        {
            "key": "codex",
            "name": "Codex CLI",
            "tokens": ("@openai/codex", "/bin/codex", "codex "),
            "wm_hints": ("codex",),
            "app_names": ("Codex", "codex"),
            "is_helper": (),
            "exclude": ("grep ",),
        },
        {
            "key": "gemini",
            "name": "Gemini CLI",
            "tokens": ("@google/gemini-cli", "/bin/gemini", "gemini-cli"),
            "wm_hints": ("gemini cli",),
            "app_names": ("Gemini CLI",),
            "is_helper": (),
            "exclude": ("brave", "chrome", "firefox", "google-chrome", "language_server", "antigravity", "grep "),
        },
        {
            "key": "opencode",
            "name": "OpenCode",
            "tokens": ("/.opencode/", "/bin/opencode", "opencode serve", "opencode "),
            "wm_hints": ("opencode",),
            "app_names": ("OpenCode", "opencode"),
            "is_helper": (),
            "exclude": ("grep ",),
        },
        {
            "key": "cursor",
            "name": "Cursor",
            "tokens": ("/cursor/", "cursor.appimage", "cursor "),
            "wm_hints": ("cursor",),
            "app_names": ("Cursor", "cursor"),
            "is_helper": ("--type=renderer", "--type=gpu-process", "--type=zygote", "--type=utility"),
            "exclude": ("grep ", "cursor-theme", "xcursor"),
        },
        {
            "key": "aider",
            "name": "Aider",
            "tokens": ("/bin/aider", "aider-chat", "python -m aider"),
            "wm_hints": ("aider",),
            "app_names": ("Aider", "aider"),
            "is_helper": (),
            "exclude": ("grep ",),
        },
        {
            "key": "ollama",
            "name": "Ollama",
            "tokens": ("/bin/ollama", "ollama serve", "ollama run"),
            "wm_hints": ("ollama",),
            "app_names": ("Ollama", "ollama"),
            "is_helper": (),
            "exclude": ("grep ",),
        },
    )

    _AGENT_TTL_SECONDS: float = 300.0
    _VALID_AGENT_STATUSES: Tuple[str, ...] = ("running", "working", "idle", "waiting", "done", "error")

    @staticmethod
    def _format_uptime(seconds: float) -> str:
        s = max(0, int(seconds))
        if s < 60:
            return f"{s}s"
        m, s = divmod(s, 60)
        if m < 60:
            return f"{m}m {s}s" if m < 10 else f"{m}m"
        h, m = divmod(m, 60)
        if h < 24:
            return f"{h}h {m}m"
        d, h = divmod(h, 24)
        return f"{d}d {h}h"

    @classmethod
    def _classify_agent_process(cls, comm: str, args: str) -> Optional[Tuple[Dict[str, Any], bool]]:
        """Return (agent_spec, is_helper) for a process command line, or None."""
        comm_l = (comm or "").lower().strip()
        args_l = (args or "").lower().strip()
        # Ignore Verse's own processes and generic shells/inspectors
        if any(skip in args_l for skip in ("aurastage.py", "bridge_server.py", "notch_services.py", "aurastaged")):
            return None
        if comm_l in ("sh", "bash", "zsh", "fish", "grep", "rg", "ps", "xprop", "wmctrl", "xdotool"):
            return None
        # Ignore MCP server helpers spawned under agents unless matched to parent agent later
        for spec in cls._AGENT_SPECS:
            if any(ex in args_l for ex in spec["exclude"]):
                continue
            matched = False
            for tok in spec["tokens"]:
                if tok == comm_l or tok in args_l:
                    # For short bare names ("hermes", "antigravity"), guard against substring noise
                    if " " not in tok and "/" not in tok and "." not in tok:
                        pat = rf"(?:^|[\s/_\-]){re.escape(tok)}(?:$|[\s/_\-\.:])"
                        if not (comm_l.startswith(tok) or re.search(pat, args_l)):
                            continue
                    matched = True
                    break
            if matched:
                is_helper = any(h in args_l for h in spec["is_helper"])
                # Treat standalone MCP servers as helpers of their parent
                if "mcp-server" in comm_l or "mcp_server" in args_l:
                    is_helper = True
                return spec, is_helper
        return None

    def _list_desktop_windows(self) -> List[Dict[str, Any]]:
        """Enumerate top-level X11 windows with PID, class, and title using xprop."""
        if os.name == "nt" or not shutil.which("xprop"):
            return []
        rc, out, _ = _run_cmd(["xprop", "-root", "_NET_CLIENT_LIST"], timeout=1.0)
        if rc != 0 or not out:
            return []
        wids = re.findall(r"0x[0-9a-fA-F]+", out.decode("utf-8", errors="ignore"))
        windows: List[Dict[str, Any]] = []
        for wid in wids[:64]:
            rc_w, out_w, _ = _run_cmd(
                ["xprop", "-id", wid, "_NET_WM_PID", "WM_CLASS", "_NET_WM_NAME", "WM_NAME"],
                timeout=0.5,
            )
            if rc_w != 0 or not out_w:
                continue
            txt = out_w.decode("utf-8", errors="ignore")
            pid_val: Optional[int] = None
            m_pid = re.search(r"_NET_WM_PID\(CARDINAL\)\s*=\s*(\d+)", txt)
            if m_pid:
                try:
                    pid_val = int(m_pid.group(1))
                except ValueError:
                    pid_val = None
            wm_class = ""
            m_cls = re.search(r"WM_CLASS\([^)]+\)\s*=\s*(.+)", txt)
            if m_cls:
                wm_class = m_cls.group(1).strip().lower()
            title = ""
            m_title = re.search(r'_NET_WM_NAME\([^)]+\)\s*=\s*"((?:[^"\\]|\\.)*)"', txt)
            if not m_title:
                m_title = re.search(r'WM_NAME\([^)]+\)\s*=\s*"((?:[^"\\]|\\.)*)"', txt)
            if m_title:
                title = m_title.group(1).replace('\\"', '"').strip()
            # Skip desktop icons / wallpaper layers / Verse's own windows
            if any(skip in wm_class for skip in ("fresco-wallpaper", "aurastage", "verse")) or title.startswith("Desktop Icons"):
                continue
            windows.append({
                "windowId": wid,
                "pid": pid_val,
                "wmClass": wm_class,
                "title": title,
            })
        return windows

    @staticmethod
    def _activate_x11_window(window_id: str) -> bool:
        """Activate an X11 window via EWMH _NET_ACTIVE_WINDOW using libX11 directly."""
        if not re.fullmatch(r"0x[0-9a-fA-F]+", str(window_id or "").strip()):
            return False
        wid = int(window_id, 16)
        if wid <= 0:
            return False
        # Fast path: wmctrl / xdotool if installed
        if shutil.which("wmctrl"):
            rc, _, _ = _run_cmd(["wmctrl", "-ia", window_id], timeout=0.8)
            if rc == 0:
                return True
        if shutil.which("xdotool"):
            rc, _, _ = _run_cmd(["xdotool", "windowactivate", str(wid)], timeout=0.8)
            if rc == 0:
                return True
        # Zero-dependency fallback: direct libX11 EWMH _NET_ACTIVE_WINDOW message
        if os.name == "nt":
            return False
        try:
            import ctypes

            class _XData(ctypes.Union):
                _fields_ = [("b", ctypes.c_char * 20), ("s", ctypes.c_short * 10), ("l", ctypes.c_long * 5)]

            class _XClientMsg(ctypes.Structure):
                _fields_ = [
                    ("type", ctypes.c_int),
                    ("serial", ctypes.c_ulong),
                    ("send_event", ctypes.c_int),
                    ("display", ctypes.c_void_p),
                    ("window", ctypes.c_ulong),
                    ("message_type", ctypes.c_ulong),
                    ("format", ctypes.c_int),
                    ("data", _XData),
                ]

            class _XEvent(ctypes.Union):
                _fields_ = [("type", ctypes.c_int), ("xclient", _XClientMsg), ("pad", ctypes.c_long * 24)]

            x11 = ctypes.CDLL("libX11.so.6")
            x11.XOpenDisplay.restype = ctypes.c_void_p
            x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
            x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
            x11.XDefaultRootWindow.restype = ctypes.c_ulong
            x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
            x11.XInternAtom.restype = ctypes.c_ulong
            x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_bool]
            x11.XSendEvent.restype = ctypes.c_int
            x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_bool, ctypes.c_long, ctypes.POINTER(_XEvent)]
            x11.XMapRaised.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            x11.XFlush.argtypes = [ctypes.c_void_p]

            disp = x11.XOpenDisplay(None)
            if not disp:
                return False
            try:
                root = x11.XDefaultRootWindow(disp)
                atom = x11.XInternAtom(disp, b"_NET_ACTIVE_WINDOW", False)
                ev = _XEvent()
                ev.xclient.type = 33  # ClientMessage
                ev.xclient.serial = 0
                ev.xclient.send_event = 1
                ev.xclient.display = disp
                ev.xclient.window = wid
                ev.xclient.message_type = atom
                ev.xclient.format = 32
                ev.xclient.data.l[0] = 2  # pager / user-initiated activation
                ev.xclient.data.l[1] = 0  # CurrentTime
                ev.xclient.data.l[2] = 0
                ev.xclient.data.l[3] = 0
                ev.xclient.data.l[4] = 0
                mask = (1 << 20) | (1 << 19)  # SubstructureRedirectMask | SubstructureNotifyMask
                x11.XSendEvent(disp, root, False, mask, ctypes.byref(ev))
                x11.XMapRaised(disp, wid)
                x11.XFlush(disp)
                return True
            finally:
                x11.XCloseDisplay(disp)
        except Exception:
            return False

    def _collect_agent_processes(self) -> List[Dict[str, Any]]:
        """Collect raw process records using psutil (preferred) or ps fallback."""
        records: List[Dict[str, Any]] = []
        now = time.time()
        if psutil is not None:
            try:
                next_cpu_prev: Dict[int, Tuple[float, float]] = {}
                for proc in psutil.process_iter(["pid", "ppid", "name", "cmdline", "cpu_times", "memory_info", "create_time"]):
                    try:
                        info = proc.info
                        pid = int(info.get("pid") or 0)
                        if pid <= 0:
                            continue
                        cmdline = info.get("cmdline") or []
                        args = " ".join(str(x) for x in cmdline)
                        comm = str(info.get("name") or "")
                        mem_info = info.get("memory_info")
                        rss_mb = (float(mem_info.rss) / (1024.0 * 1024.0)) if mem_info is not None else 0.0
                        ctime = float(info.get("create_time") or now)
                        uptime_s = max(0.0, now - ctime)
                        cpu_pct = 0.0
                        ctimes = info.get("cpu_times")
                        if ctimes is not None:
                            total_cpu = float(getattr(ctimes, "user", 0.0) or 0.0) + float(getattr(ctimes, "system", 0.0) or 0.0)
                            next_cpu_prev[pid] = (total_cpu, now)
                            prev = self._agent_cpu_prev.get(pid)
                            if prev is not None and (now - prev[1]) > 0.1:
                                delta_cpu = max(0.0, total_cpu - prev[0])
                                cpu_pct = min(100.0 * (os.cpu_count() or 1), (delta_cpu / (now - prev[1])) * 100.0)
                            elif uptime_s > 1.0 and total_cpu > 0.0:
                                cpu_pct = min(100.0 * (os.cpu_count() or 1), (total_cpu / uptime_s) * 100.0)
                        records.append({
                            "pid": pid,
                            "ppid": int(info.get("ppid") or 0),
                            "comm": comm,
                            "args": args,
                            "cpuPct": cpu_pct,
                            "memoryMb": rss_mb,
                            "uptimeS": uptime_s,
                        })
                    except Exception:
                        continue
                if records:
                    self._agent_cpu_prev = next_cpu_prev
                    return records
            except Exception:
                pass
        # Fallback: `ps`
        rc, out, _ = _run_cmd(["ps", "-eo", "pid,ppid,pcpu,rss,etimes,comm,args"], timeout=1.5)
        if rc != 0 or not out:
            return records
        for line in out.decode("utf-8", errors="ignore").splitlines()[1:]:
            parts = line.strip().split(None, 6)
            if len(parts) < 6:
                continue
            try:
                pid = int(parts[0])
                ppid = int(parts[1])
                cpu = float(parts[2])
                rss_mb = float(parts[3]) / 1024.0
                uptime_s = float(parts[4])
                comm = parts[5]
                args = parts[6] if len(parts) > 6 else comm
                records.append({
                    "pid": pid,
                    "ppid": ppid,
                    "comm": comm,
                    "args": args,
                    "cpuPct": cpu,
                    "memoryMb": rss_mb,
                    "uptimeS": uptime_s,
                })
            except ValueError:
                continue
        return records

    def _load_live_reported_agents(self) -> List[Dict[str, Any]]:
        """Merge in-memory reported agents with optional local heartbeat file (TTL-pruned)."""
        now_ms = int(time.time() * 1000)
        ttl_ms = int(self._AGENT_TTL_SECONDS * 1000)
        merged: Dict[str, Dict[str, Any]] = {}

        with self._agents_lock:
            stale = [k for k, v in self._reported_agents.items() if (now_ms - int(v.get("updatedAt") or 0)) > ttl_ms]
            for k in stale:
                self._reported_agents.pop(k, None)
            for k, v in self._reported_agents.items():
                merged[k] = dict(v)

        if os.path.isfile(self.agents_live_path):
            raw = _read_json_file(self.agents_live_path, None)
            items: List[Any] = []
            if isinstance(raw, list):
                items = raw
            elif isinstance(raw, dict):
                if isinstance(raw.get("agents"), list):
                    items = raw["agents"]
                else:
                    items = list(raw.values())
            for item in items:
                if not isinstance(item, dict):
                    continue
                rid = str(item.get("id") or item.get("agent") or "").strip()[:80]
                if not rid:
                    continue
                updated = int(item.get("updatedAt") or 0)
                if updated > 0 and (now_ms - updated) > ttl_ms:
                    continue
                if rid not in merged or updated >= int(merged[rid].get("updatedAt") or 0):
                    merged[rid] = self._normalize_reported_agent(item, updated or now_ms)
        return list(merged.values())

    def _normalize_reported_agent(self, payload: Dict[str, Any], updated_at: Optional[int] = None) -> Dict[str, Any]:
        now_ms = int(time.time() * 1000)
        agent_key = str(payload.get("agent") or payload.get("id") or "custom").strip().lower()[:40]
        raw_id = str(payload.get("id") or f"reported:{agent_key}").strip()[:80]
        status = str(payload.get("status") or "working").strip().lower()
        if status not in self._VALID_AGENT_STATUSES:
            status = "working"
        progress_raw = payload.get("progress")
        progress: Optional[int] = None
        if progress_raw is not None:
            try:
                progress = max(0, min(100, int(round(float(progress_raw)))))
            except (TypeError, ValueError):
                progress = None
        pid_val: Optional[int] = None
        if payload.get("pid") is not None:
            try:
                p = int(payload["pid"])
                if p > 0:
                    pid_val = p
            except (TypeError, ValueError):
                pid_val = None
        raw_url = str(payload.get("url") or "").strip()[:400]
        safe_url = raw_url if re.match(r"^(https?|antigravity)://\S+$", raw_url, re.I) else ""
        return {
            "id": raw_id,
            "agent": agent_key,
            "name": str(payload.get("name") or agent_key.title()).strip()[:60],
            "status": status,
            "summary": str(payload.get("summary") or payload.get("task") or "").strip()[:160],
            "progress": progress,
            "pid": pid_val,
            "windowTitle": str(payload.get("windowTitle") or "").strip()[:120],
            "cwd": str(payload.get("cwd") or "").strip()[:200],
            "url": safe_url,
            "updatedAt": int(updated_at or now_ms),
        }

    def report_agent(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Accept live task/progress updates pushed by local AI agents or hooks."""
        if not isinstance(payload, dict):
            raise ValueError("Invalid agent payload")
        raw_id = str(payload.get("id") or payload.get("agent") or "").strip()[:80]
        if payload.get("clear"):
            with self._agents_lock:
                if raw_id:
                    self._reported_agents.pop(raw_id, None)
                    self._reported_agents.pop(f"reported:{raw_id}", None)
                else:
                    self._reported_agents.clear()
            return {"cleared": True, "agents": self.get_running_agents()}
        entry = self._normalize_reported_agent(payload)
        with self._agents_lock:
            self._reported_agents[entry["id"]] = entry
        return {"entry": entry, "agents": self.get_running_agents()}

    def get_running_agents(self) -> List[Dict[str, Any]]:
        """Detect live running AI agent processes, group helpers, and match desktop windows."""
        now_ms = int(time.time() * 1000)
        procs = self._collect_agent_processes()
        ppid_map: Dict[int, int] = {int(p["pid"]): int(p["ppid"]) for p in procs}
        windows = self._list_desktop_windows()

        def _is_descendant(child_pid: int, ancestor_pids: set) -> bool:
            cur = child_pid
            for _ in range(10):
                if cur in ancestor_pids:
                    return True
                nxt = ppid_map.get(cur, 0)
                if nxt <= 1 or nxt == cur:
                    return False
                cur = nxt
            return False

        # Group processes by canonical agent key
        grouped: Dict[str, Dict[str, Any]] = {}
        spec_by_key = {s["key"]: s for s in self._AGENT_SPECS}

        for p in procs:
            hit = self._classify_agent_process(p["comm"], p["args"])
            if not hit:
                continue
            spec, is_helper = hit
            key = spec["key"]
            g = grouped.get(key)
            if g is None:
                g = {
                    "key": key,
                    "name": spec["name"],
                    "pids": set(),
                    "primaryPid": int(p["pid"]),
                    "primaryIsHelper": is_helper,
                    "primaryUptime": float(p["uptimeS"]),
                    "primaryCpu": float(p["cpuPct"]),
                    "processCount": 0,
                    "cpuPct": 0.0,
                    "memoryMb": 0.0,
                    "uptimeS": float(p["uptimeS"]),
                    "cmdHint": p["args"],
                }
                grouped[key] = g
            g["pids"].add(int(p["pid"]))
            g["processCount"] += 1
            g["cpuPct"] += float(p["cpuPct"])
            g["memoryMb"] += float(p["memoryMb"])
            if float(p["uptimeS"]) > g["uptimeS"]:
                g["uptimeS"] = float(p["uptimeS"])
            # Prefer a non-helper root/main process as the primary PID
            if (g["primaryIsHelper"] and not is_helper) or (
                g["primaryIsHelper"] == is_helper and float(p["uptimeS"]) > g["primaryUptime"]
            ):
                g["primaryPid"] = int(p["pid"])
                g["primaryIsHelper"] = is_helper
                g["primaryUptime"] = float(p["uptimeS"])
                g["primaryCpu"] = float(p["cpuPct"])
                g["cmdHint"] = p["args"]

        # Merge live reported agent heartbeats
        reported_list = self._load_live_reported_agents()
        reported_by_key: Dict[str, Dict[str, Any]] = {}
        extra_reported: List[Dict[str, Any]] = []
        for rep in reported_list:
            ak = rep["agent"]
            if ak in grouped and ak not in reported_by_key:
                reported_by_key[ak] = rep
            else:
                extra_reported.append(rep)

        results: List[Dict[str, Any]] = []
        for key, g in grouped.items():
            spec = spec_by_key.get(key, {})
            matched_win: Optional[Dict[str, Any]] = None
            pids = g["pids"]
            # 1. Exact PID or ancestor match against X11 windows
            for w in windows:
                wpid = w.get("pid")
                if wpid and (wpid in pids or _is_descendant(wpid, pids)):
                    matched_win = w
                    break
            # 2. Fallback WM_CLASS / title hint match
            if matched_win is None:
                hints = spec.get("wm_hints") or ()
                for w in windows:
                    blob = f"{w.get('wmClass', '')} {w.get('title', '')}".lower()
                    if any(h in blob for h in hints):
                        matched_win = w
                        break

            rep = reported_by_key.get(key)
            cpu_val = round(g["cpuPct"], 1)
            mem_val = int(round(g["memoryMb"]))
            status = rep["status"] if rep else ("working" if cpu_val >= 5.0 else "running")
            win_title = (matched_win.get("title") if matched_win else "") or (rep["windowTitle"] if rep else "")
            summary = (rep["summary"] if rep and rep["summary"] else "") or win_title
            if not summary:
                summary = "Background service active" if "serve" in g["cmdHint"].lower() else "Running locally"
            window_id = matched_win.get("windowId") if matched_win else None
            results.append({
                "id": f"{key}:{g['primaryPid']}",
                "agent": key,
                "name": rep["name"] if rep and rep["name"] else g["name"],
                "status": status,
                "summary": summary[:160],
                "pid": g["primaryPid"],
                "processCount": g["processCount"],
                "cpuPct": cpu_val,
                "memoryMb": mem_val,
                "uptime": self._format_uptime(g["uptimeS"]),
                "windowId": window_id,
                "windowTitle": win_title[:120],
                "canFocus": bool(window_id or (rep and rep.get("url")) or g["primaryPid"]),
                "source": "merged" if rep else "process",
                "progress": rep["progress"] if rep else None,
                "cwd": rep["cwd"] if rep else "",
                "url": rep["url"] if rep else "",
                "updatedAt": rep["updatedAt"] if rep else now_ms,
            })

        # Add standalone reported entries (e.g., extra conversations or remote tasks)
        for rep in extra_reported:
            win_title = rep.get("windowTitle") or ""
            matched_win = None
            if rep.get("pid"):
                for w in windows:
                    if w.get("pid") == rep["pid"]:
                        matched_win = w
                        break
            if matched_win is None and win_title:
                tl = win_title.lower()
                for w in windows:
                    if tl in w.get("title", "").lower():
                        matched_win = w
                        break
            window_id = matched_win.get("windowId") if matched_win else None
            results.append({
                "id": rep["id"],
                "agent": rep["agent"],
                "name": rep["name"],
                "status": rep["status"],
                "summary": rep["summary"] or win_title or "Reported active",
                "pid": rep.get("pid"),
                "processCount": 1 if rep.get("pid") else 0,
                "cpuPct": 0.0,
                "memoryMb": 0,
                "uptime": "",
                "windowId": window_id,
                "windowTitle": (matched_win.get("title") if matched_win else win_title)[:120],
                "canFocus": bool(window_id or rep.get("url") or rep.get("pid")),
                "source": "reported",
                "progress": rep.get("progress"),
                "cwd": rep.get("cwd") or "",
                "url": rep.get("url") or "",
                "updatedAt": rep["updatedAt"],
            })

        # Sort: active working/error/waiting first, then desktop-focusable windows, then CPU
        status_rank = {"working": 0, "waiting": 1, "error": 2, "running": 3, "idle": 4, "done": 5}
        results.sort(
            key=lambda a: (
                status_rank.get(a["status"], 4),
                0 if a.get("windowId") else 1,
                -float(a.get("cpuPct") or 0.0),
                a["name"].lower(),
            )
        )
        return results

    def focus_agent(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Focus or open the running AI agent's desktop window or URL."""
        window_id = str(payload.get("windowId") or "").strip()
        agent_key = str(payload.get("agent") or "").strip().lower()
        win_title = str(payload.get("windowTitle") or "").strip()
        raw_url = str(payload.get("url") or "").strip()
        pid_val: Optional[int] = None
        if payload.get("pid") is not None:
            try:
                p = int(payload["pid"])
                if p > 0:
                    pid_val = p
            except (TypeError, ValueError):
                pid_val = None

        # 1. Direct X11 window ID activation (zero external deps via libX11)
        if window_id and self._activate_x11_window(window_id):
            return {"focused": True, "method": "x11_window", "windowId": window_id}

        # 2. Resolve window dynamically from PID, title, or agent WM_CLASS hints
        windows = self._list_desktop_windows()
        if pid_val:
            for w in windows:
                if w.get("pid") == pid_val and self._activate_x11_window(w["windowId"]):
                    return {"focused": True, "method": "pid_window", "windowId": w["windowId"]}
        if win_title:
            tl = win_title.lower()
            for w in windows:
                if tl in w.get("title", "").lower() and self._activate_x11_window(w["windowId"]):
                    return {"focused": True, "method": "title_window", "windowId": w["windowId"]}
        if agent_key:
            spec = next((s for s in self._AGENT_SPECS if s["key"] == agent_key), None)
            hints = spec["wm_hints"] if spec else (agent_key,)
            for w in windows:
                blob = f"{w.get('wmClass', '')} {w.get('title', '')}".lower()
                if any(h in blob for h in hints) and self._activate_x11_window(w["windowId"]):
                    return {"focused": True, "method": "class_window", "windowId": w["windowId"]}

        # 3. Safe URL fallback (for agents exposing a web/protocol deep link)
        if raw_url and re.match(r"^(https?|antigravity)://\S+$", raw_url, re.I):
            if os.name == "nt":
                try:
                    os.startfile(raw_url)  # type: ignore[attr-defined]
                    return {"focused": True, "method": "url"}
                except Exception:
                    pass
            elif shutil.which("xdg-open"):
                try:
                    subprocess.Popen(["xdg-open", raw_url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return {"focused": True, "method": "url"}
                except Exception:
                    pass

        # 4. Generic wmctrl / xdotool title fallback
        if self.focus_playing_app(source=agent_key, title=win_title):
            return {"focused": True, "method": "wm_hint"}

        return {"focused": False, "method": "none"}

    # ── 12. Trading 212 & Edgrapi (SEC EDGAR / Insider / Congress) ──────────

    @staticmethod
    def _detect_trading_provider(tr: Dict[str, Any]) -> str:
        api_key = str(tr.get("apiKey") or "").strip()
        if api_key.startswith("edgr_"):
            return "edgrapi"
        prov = str(tr.get("provider") or "").lower()
        if prov in ("edgrapi", "trading212"):
            return prov
        return "trading212"

    def _load_edgrapi_cache(self) -> Dict[str, Any]:
        raw = _read_json_file(self.edgrapi_cache_path, {})
        if not isinstance(raw, dict):
            return {"lastView": "congress", "lastTicker": "", "entries": {}}
        entries = raw.get("entries")
        if not isinstance(entries, dict):
            entries = {}
        last_view = str(raw.get("lastView") or "congress")
        if last_view not in _EDGRAPI_VIEWS:
            last_view = "congress"
        return {
            "lastView": last_view,
            "lastTicker": str(raw.get("lastTicker") or ""),
            "entries": entries,
        }

    def _save_edgrapi_cache(self, cache: Dict[str, Any]) -> None:
        entries = cache.get("entries") if isinstance(cache.get("entries"), dict) else {}
        if len(entries) > _EDGRAPI_MAX_CACHE_ENTRIES:
            ordered = sorted(
                entries.items(),
                key=lambda kv: float((kv[1] or {}).get("fetchedAt", 0)) if isinstance(kv[1], dict) else 0.0,
            )
            entries = dict(ordered[-_EDGRAPI_MAX_CACHE_ENTRIES:])
            cache["entries"] = entries
        _atomic_write_json(self.edgrapi_cache_path, cache)

    @staticmethod
    def _edgrapi_request(path: str, api_key: str) -> Tuple[Any, Dict[str, str]]:
        req = urllib.request.Request(
            f"{_EDGRAPI_BASE_URL}{path}",
            headers={
                "X-API-Key": api_key,
                "Accept": "application/json",
                "User-Agent": "Verse-Desktop/1.3",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                body = resp.read().decode("utf-8")
                hdrs = {k.lower(): v for k, v in resp.headers.items()}
                return json.loads(body), hdrs
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise RuntimeError("Invalid Edgrapi API key") from exc
            if exc.code == 402:
                raise RuntimeError("Edgrapi credits exhausted") from exc
            if exc.code == 404:
                raise RuntimeError("Ticker or data not found on SEC EDGAR") from exc
            if exc.code == 429:
                raise RuntimeError("Edgrapi rate limit reached — retry shortly") from exc
            raise RuntimeError(f"Edgrapi HTTP {exc.code}") from exc

    def _get_edgrapi_account(self, api_key: str, force: bool = False) -> Dict[str, Any]:
        with self._trading_lock:
            now = time.time()
            if (
                not force
                and self._edgrapi_account_cache is not None
                and (now - self._edgrapi_account_cache_ts) < _EDGRAPI_ACCOUNT_TTL_S
            ):
                return dict(self._edgrapi_account_cache)
        data, _ = self._edgrapi_request("/v1/account", api_key)
        account = {
            "creditsRemaining": int(data.get("credits_remaining", 0) or 0),
            "creditsGranted": int(data.get("credits_granted", 0) or 0),
            "plan": str(data.get("plan") or "free"),
        }
        with self._trading_lock:
            self._edgrapi_account_cache = dict(account)
            self._edgrapi_account_cache_ts = time.time()
        return account

    @staticmethod
    def _parse_int_header(headers: Dict[str, str], name: str) -> Optional[int]:
        raw = headers.get(name.lower())
        if raw is None:
            return None
        try:
            return int(str(raw).strip())
        except ValueError:
            return None

    def get_trading_config(self) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            tr = sec.get("trading") if isinstance(sec.get("trading"), dict) else {}
            return {
                "configured": bool(tr.get("apiKey")),
                "provider": self._detect_trading_provider(tr),
                "mode": tr.get("mode", "demo"),
            }

    def save_trading_config(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            tr = sec.get("trading") if isinstance(sec.get("trading"), dict) else {}
            if payload.get("clear"):
                sec.pop("trading", None)
                with self._trading_lock:
                    self._edgrapi_account_cache = None
                    self._edgrapi_account_cache_ts = 0.0
                try:
                    if os.path.exists(self.edgrapi_cache_path):
                        os.remove(self.edgrapi_cache_path)
                except OSError:
                    pass
            else:
                prev_key = str(tr.get("apiKey") or "").strip()
                new_key = str(payload["apiKey"]).strip() if payload.get("apiKey") else prev_key
                if payload.get("apiKey"):
                    tr["apiKey"] = new_key
                raw_provider = str(payload.get("provider") or "").lower()
                if new_key.startswith("edgr_"):
                    provider = "edgrapi"
                elif raw_provider in ("edgrapi", "trading212"):
                    provider = raw_provider
                elif str(tr.get("provider") or "").lower() in ("edgrapi", "trading212"):
                    provider = str(tr["provider"]).lower()
                else:
                    provider = "trading212"
                tr["provider"] = provider
                mode = str(payload.get("mode") or tr.get("mode") or ("live" if provider == "edgrapi" else "demo")).lower()
                tr["mode"] = "live" if mode == "live" else "demo"
                if payload.get("apiSecret") is not None:
                    tr["apiSecret"] = str(payload["apiSecret"]).strip()
                sec["trading"] = tr
                if new_key != prev_key:
                    with self._trading_lock:
                        self._edgrapi_account_cache = None
                        self._edgrapi_account_cache_ts = 0.0
            self._save_secrets(sec)
        return self.get_trading_config()

    def get_trading_summary(self) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            tr = sec.get("trading") if isinstance(sec.get("trading"), dict) else {}
        api_key = str(tr.get("apiKey") or "").strip()
        api_secret = str(tr.get("apiSecret") or "")
        provider = self._detect_trading_provider(tr)
        if provider == "edgrapi":
            if not api_key:
                return {
                    "configured": False,
                    "provider": "edgrapi",
                    "mode": "live",
                    "currency": "USD",
                    "total": 0,
                    "invested": 0,
                    "free": 0,
                    "ppl": 0,
                    "pplPct": 0,
                    "positions": [],
                    "history": [],
                    "edgrapi": None,
                    "error": None,
                }
            account: Optional[Dict[str, Any]] = None
            err: Optional[str] = None
            try:
                account = self._get_edgrapi_account(api_key)
            except Exception as exc:
                err = str(exc)[:180]
            with self._trading_lock:
                cache = self._load_edgrapi_cache()
            return {
                "configured": True,
                "provider": "edgrapi",
                "mode": "live",
                "currency": "USD",
                "total": 0,
                "invested": 0,
                "free": 0,
                "ppl": 0,
                "pplPct": 0,
                "positions": [],
                "history": [],
                "edgrapi": {
                    "account": account,
                    "lastView": cache["lastView"],
                    "lastTicker": cache["lastTicker"],
                    "entries": cache["entries"],
                },
                "error": err,
            }

        mode = "live" if tr.get("mode") == "live" else "demo"
        history = _read_json_file(self.trading_history_path, [])
        if not isinstance(history, list):
            history = []
        if not api_key:
            return {
                "configured": False,
                "provider": "trading212",
                "mode": mode,
                "currency": "USD",
                "total": 0,
                "invested": 0,
                "free": 0,
                "ppl": 0,
                "pplPct": 0,
                "positions": [],
                "history": history,
                "error": None,
            }
        host = "live.trading212.com" if mode == "live" else "demo.trading212.com"
        headers = {"Accept": "application/json"}
        if api_secret:
            tok = base64.b64encode(f"{api_key}:{api_secret}".encode("utf-8")).decode("ascii")
            headers["Authorization"] = f"Basic {tok}"
        else:
            headers["Authorization"] = api_key
        try:
            def _get(ep: str) -> Any:
                req = urllib.request.Request(f"https://{host}/api/v0{ep}", headers=headers, method="GET")
                with urllib.request.urlopen(req, timeout=8.0) as r:
                    return json.loads(r.read().decode("utf-8"))

            cash = _get("/equity/account/cash")
            pos_raw = _get("/equity/portfolio")
            total = float(cash.get("total", 0) or 0)
            invested = float(cash.get("invested", 0) or 0)
            free = float(cash.get("free", 0) or 0)
            ppl = float(cash.get("ppl", 0) or 0)
            ppl_pct = (ppl / invested * 100.0) if invested > 0 else 0.0
            positions = [
                {
                    "ticker": str(p.get("ticker", "")),
                    "quantity": float(p.get("quantity", 0) or 0),
                    "averagePrice": float(p.get("averagePrice", 0) or 0),
                    "currentPrice": float(p.get("currentPrice", 0) or 0),
                    "ppl": float(p.get("ppl", 0) or 0),
                }
                for p in (pos_raw if isinstance(pos_raw, list) else [])
            ]
            positions.sort(key=lambda x: abs(x["ppl"]), reverse=True)
            history.append({"t": int(time.time() * 1000), "total": round(total, 2)})
            history = history[-_TRADING_HISTORY_MAX:]
            _atomic_write_json(self.trading_history_path, history)
            return {
                "configured": True,
                "provider": "trading212",
                "mode": mode,
                "currency": "USD",
                "total": round(total, 2),
                "invested": round(invested, 2),
                "free": round(free, 2),
                "ppl": round(ppl, 2),
                "pplPct": round(ppl_pct, 2),
                "positions": positions[:12],
                "history": history,
                "error": None,
            }
        except Exception as exc:
            return {
                "configured": True,
                "provider": "trading212",
                "mode": mode,
                "currency": "USD",
                "total": 0,
                "invested": 0,
                "free": 0,
                "ppl": 0,
                "pplPct": 0,
                "positions": [],
                "history": history,
                "error": str(exc)[:180],
            }

    def query_edgrapi(self, view: str, ticker: str = "", force: bool = False) -> Dict[str, Any]:
        view_key = str(view or "").strip().lower()
        if view_key not in _EDGRAPI_VIEWS:
            raise ValueError("Unsupported Edgrapi view")
        clean_ticker = _TICKER_RE.sub("", str(ticker or "").upper())[:12]
        if view_key == "ticker" and not clean_ticker:
            raise ValueError("Enter a stock ticker (e.g. AAPL, NVDA)")

        with self._secrets_lock:
            sec = self._load_secrets()
            tr = sec.get("trading") if isinstance(sec.get("trading"), dict) else {}
        api_key = str(tr.get("apiKey") or "").strip()
        if not api_key or self._detect_trading_provider(tr) != "edgrapi":
            raise ValueError("Edgrapi API key not configured")

        cache_key = f"{view_key}:{clean_ticker or 'MARKET'}"
        ttl_s = _EDGRAPI_VIEW_TTL_S[view_key]
        now_s = time.time()

        with self._trading_lock:
            cache = self._load_edgrapi_cache()
            cached_entry = cache["entries"].get(cache_key)
            if (
                not force
                and isinstance(cached_entry, dict)
                and (now_s - float(cached_entry.get("fetchedAt", 0)) / 1000.0) < ttl_s
            ):
                cache["lastView"] = view_key
                cache["lastTicker"] = clean_ticker
                self._save_edgrapi_cache(cache)
                acct_copy = dict(self._edgrapi_account_cache) if self._edgrapi_account_cache else None
                if acct_copy is not None:
                    return {**cached_entry, "cached": True, "account": acct_copy}
                need_acct = True
            else:
                need_acct = False

        if need_acct:
            try:
                acct_copy = self._get_edgrapi_account(api_key)
            except Exception:
                acct_copy = None
            return {**cached_entry, "cached": True, "account": acct_copy}

        total_cost = 0
        last_remaining: Optional[int] = None
        q_ticker = urllib.parse.quote(clean_ticker, safe="")

        def _track_headers(hdrs: Dict[str, str]) -> None:
            nonlocal total_cost, last_remaining
            c = self._parse_int_header(hdrs, "x-credits-cost")
            if c is not None:
                total_cost += c
            rem = self._parse_int_header(hdrs, "x-credits-remaining")
            if rem is not None:
                last_remaining = rem

        if view_key == "congress":
            ep = f"/v1/congress/{q_ticker}?limit=15" if clean_ticker else "/v1/congress?limit=15"
            raw, hdrs = self._edgrapi_request(ep, api_key)
            _track_headers(hdrs)
            trades = []
            for t in (raw.get("trades") if isinstance(raw, dict) and isinstance(raw.get("trades"), list) else []):
                if not isinstance(t, dict):
                    continue
                trades.append({
                    "member": str(t.get("member") or ""),
                    "stateDistrict": str(t.get("state_district") or ""),
                    "ticker": str(t.get("ticker") or ""),
                    "action": str(t.get("action") or "").lower(),
                    "amountLow": float(t["amount_low"]) if t.get("amount_low") is not None else None,
                    "amountHigh": float(t["amount_high"]) if t.get("amount_high") is not None else None,
                    "transactionDate": str(t.get("transaction_date") or ""),
                    "disclosedDate": str(t.get("disclosed_date") or ""),
                    "owner": str(t.get("owner") or ""),
                    "url": t.get("disclosure_url") or None,
                })
            normalized_data: Dict[str, Any] = {"trades": trades}

        elif view_key == "insider":
            items: List[Dict[str, Any]] = []
            if clean_ticker:
                raw, hdrs = self._edgrapi_request(f"/v1/insider/{q_ticker}?limit=10", api_key)
                _track_headers(hdrs)
                filings = raw.get("filings") if isinstance(raw, dict) and isinstance(raw.get("filings"), list) else []
                for f in filings:
                    if not isinstance(f, dict):
                        continue
                    txs = f.get("transactions") if isinstance(f.get("transactions"), list) else []
                    for tx in txs:
                        if not isinstance(tx, dict):
                            continue
                        items.append({
                            "ticker": str(raw.get("ticker") or clean_ticker),
                            "owner": str(f.get("owner") or ""),
                            "role": str(f.get("officer_title") or ""),
                            "code": str(tx.get("code") or ""),
                            "shares": float(tx["shares"]) if tx.get("shares") is not None else None,
                            "price": float(tx["price"]) if tx.get("price") is not None else None,
                            "value": float(tx["value"]) if tx.get("value") is not None else None,
                            "filed": str(f.get("filed") or ""),
                            "plan10b51": bool(tx.get("plan_10b5_1")),
                            "url": f.get("url") or None,
                        })
                        if len(items) >= 20:
                            break
                    if len(items) >= 20:
                        break
            else:
                raw, hdrs = self._edgrapi_request("/v1/insider/latest?min_value=100000&limit=15", api_key)
                _track_headers(hdrs)
                buys = raw.get("buys") if isinstance(raw, dict) and isinstance(raw.get("buys"), list) else []
                for b in buys[:20]:
                    if not isinstance(b, dict):
                        continue
                    items.append({
                        "ticker": str(b.get("ticker") or ""),
                        "owner": str(b.get("owner") or ""),
                        "role": str(b.get("officer_title") or ""),
                        "code": str(b.get("code") or "P"),
                        "shares": None,
                        "price": None,
                        "value": float(b["value"]) if b.get("value") is not None else None,
                        "filed": str(b.get("filed") or ""),
                        "plan10b51": False,
                        "url": b.get("url") or None,
                    })
            normalized_data = {"items": items}

        elif view_key == "ticker":
            comp_raw, comp_hdrs = self._edgrapi_request(f"/v1/company/{q_ticker}", api_key)
            _track_headers(comp_hdrs)
            company = {
                "ticker": str(comp_raw.get("ticker") or clean_ticker),
                "name": str(comp_raw.get("company") or clean_ticker),
                "cik": str(comp_raw.get("cik") or ""),
                "sic": str(comp_raw.get("sic") or ""),
                "exchanges": [str(x) for x in (comp_raw.get("exchanges") or []) if x],
                "fiscalYearEnd": str(comp_raw.get("fiscal_year_end") or ""),
            }
            ratios: Optional[Dict[str, Any]] = None
            try:
                rat_raw, rat_hdrs = self._edgrapi_request(f"/v1/ratios/{q_ticker}", api_key)
                _track_headers(rat_hdrs)
                r = rat_raw.get("ratios") if isinstance(rat_raw, dict) and isinstance(rat_raw.get("ratios"), dict) else {}
                ps = rat_raw.get("per_share") if isinstance(rat_raw, dict) and isinstance(rat_raw.get("per_share"), dict) else {}
                ratios = {
                    "period": str(r.get("period") or ""),
                    "grossMargin": r.get("gross_margin"),
                    "operatingMargin": r.get("operating_margin"),
                    "netMargin": r.get("net_margin"),
                    "roe": r.get("return_on_equity"),
                    "roa": r.get("return_on_assets"),
                    "currentRatio": r.get("current_ratio"),
                    "debtToEquity": r.get("debt_to_equity"),
                    "revenueGrowthYoy": r.get("revenue_growth_yoy"),
                    "altmanZ": r.get("altman_z_double_prime"),
                    "altmanZone": r.get("altman_zone"),
                    "epsDiluted": ps.get("eps_diluted") if ps.get("eps_diluted") is not None else r.get("eps_diluted"),
                    "bookValuePerShare": ps.get("book_value_per_share") if ps.get("book_value_per_share") is not None else r.get("book_value_per_share"),
                }
            except Exception:
                ratios = None
            normalized_data = {"company": company, "ratios": ratios}

        else:  # events
            events_list: List[Dict[str, Any]] = []
            if clean_ticker:
                raw, hdrs = self._edgrapi_request(f"/v1/events/{q_ticker}?limit=12", api_key)
                _track_headers(hdrs)
                raw_events = raw.get("events") if isinstance(raw, dict) and isinstance(raw.get("events"), list) else []
                for e in raw_events:
                    if not isinstance(e, dict):
                        continue
                    events_list.append({
                        "ticker": str(raw.get("ticker") or clean_ticker),
                        "company": str(raw.get("company") or ""),
                        "filed": str(e.get("filed") or ""),
                        "form": "8-K",
                        "notable": bool(e.get("notable")),
                        "items": [
                            {"code": str(it.get("code") or ""), "label": str(it.get("label") or "")}
                            for it in (e.get("items") or [])
                            if isinstance(it, dict)
                        ],
                        "url": e.get("url") or None,
                    })
            else:
                raw, hdrs = self._edgrapi_request("/v1/filings/latest?form=8-K&limit=15", api_key)
                _track_headers(hdrs)
                raw_filings = raw.get("filings") if isinstance(raw, dict) and isinstance(raw.get("filings"), list) else []
                for f in raw_filings:
                    if not isinstance(f, dict):
                        continue
                    events_list.append({
                        "ticker": str(f.get("ticker") or ""),
                        "company": str(f.get("company") or ""),
                        "filed": str(f.get("filed") or ""),
                        "form": str(f.get("form") or "8-K"),
                        "notable": False,
                        "items": [],
                        "url": f.get("index_url") or f.get("txt_url") or None,
                    })
            normalized_data = {"events": events_list}

        entry: Dict[str, Any] = {
            "view": view_key,
            "ticker": clean_ticker,
            "fetchedAt": int(time.time() * 1000),
            "creditsCost": total_cost,
            "data": normalized_data,
        }

        with self._trading_lock:
            cache = self._load_edgrapi_cache()
            cache["entries"][cache_key] = entry
            cache["lastView"] = view_key
            cache["lastTicker"] = clean_ticker
            self._save_edgrapi_cache(cache)

            if last_remaining is not None:
                if self._edgrapi_account_cache is not None:
                    self._edgrapi_account_cache["creditsRemaining"] = last_remaining
                    self._edgrapi_account_cache_ts = time.time()
                else:
                    self._edgrapi_account_cache = {
                        "creditsRemaining": last_remaining,
                        "creditsGranted": last_remaining,
                        "plan": "free",
                    }
                    self._edgrapi_account_cache_ts = time.time()
            acct_out = dict(self._edgrapi_account_cache) if self._edgrapi_account_cache is not None else None

        if acct_out is None:
            try:
                acct_out = self._get_edgrapi_account(api_key)
            except Exception:
                acct_out = None

        return {**entry, "cached": False, "account": acct_out}

    @staticmethod
    def _downsample_chart_points(points: List[Dict[str, Any]], max_points: int = _CHART_MAX_POINTS) -> List[Dict[str, Any]]:
        if len(points) <= max_points or max_points < 2:
            return points
        out: List[Dict[str, Any]] = []
        step = (len(points) - 1) / float(max_points - 1)
        for i in range(max_points):
            idx = round(i * step)
            if idx >= len(points):
                idx = len(points) - 1
            out.append(points[idx])
        return out

    @staticmethod
    def _fetch_yahoo_chart(ticker: str, chart_range: str = "1mo") -> Dict[str, Any]:
        clean_ticker = _TICKER_RE.sub("", str(ticker or "").upper())[:12]
        if not clean_ticker:
            raise ValueError("Ticker is required")
        rng_key = str(chart_range or "1mo").strip().lower()
        if rng_key not in _CHART_RANGES:
            rng_key = "1mo"
        rng, interval, _ttl = _CHART_RANGES[rng_key]
        url = (
            f"https://query1.finance.yahoo.com/v8/finance/chart/"
            f"{urllib.parse.quote(clean_ticker, safe='')}?range={rng}&interval={interval}"
        )
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0",
                "Accept": "application/json",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=8.0) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise RuntimeError(f"Chart not found for {clean_ticker}") from exc
            if exc.code == 429:
                raise RuntimeError("Chart rate limit reached — retry shortly") from exc
            raise RuntimeError(f"Chart HTTP {exc.code}") from exc

        results = ((payload or {}).get("chart") or {}).get("result") or []
        if not results or not isinstance(results[0], dict):
            raise RuntimeError(f"No chart data for {clean_ticker}")
        res0 = results[0]
        meta = res0.get("meta") if isinstance(res0.get("meta"), dict) else {}
        timestamps = res0.get("timestamp") if isinstance(res0.get("timestamp"), list) else []
        quotes = (res0.get("indicators") or {}).get("quote") or []
        closes = quotes[0].get("close") if quotes and isinstance(quotes[0], dict) and isinstance(quotes[0].get("close"), list) else []

        raw_points: List[Dict[str, Any]] = []
        for ts, val in zip(timestamps, closes):
            if ts is None or val is None:
                continue
            try:
                fval = float(val)
                fts = float(ts)
            except (TypeError, ValueError):
                continue
            if not math.isfinite(fval) or not math.isfinite(fts):
                continue
            raw_points.append({"t": int(fts * 1000), "v": round(fval, 4)})

        if not raw_points:
            raise RuntimeError(f"No price history for {clean_ticker}")

        points = NotchServicesManager._downsample_chart_points(raw_points, _CHART_MAX_POINTS)
        vals = [p["v"] for p in raw_points]
        raw_price = meta.get("regularMarketPrice")
        price = float(raw_price) if isinstance(raw_price, (int, float)) and math.isfinite(float(raw_price)) else raw_points[-1]["v"]
        raw_prev = meta.get("chartPreviousClose")
        if not (isinstance(raw_prev, (int, float)) and math.isfinite(float(raw_prev)) and float(raw_prev) > 0):
            raw_prev = meta.get("previousClose")
        prev_close = float(raw_prev) if isinstance(raw_prev, (int, float)) and math.isfinite(float(raw_prev)) and float(raw_prev) > 0 else raw_points[0]["v"]
        change = price - prev_close
        change_pct = (change / prev_close * 100.0) if prev_close > 0 else 0.0

        return {
            "ticker": str(meta.get("symbol") or clean_ticker),
            "name": str(meta.get("shortName") or meta.get("longName") or clean_ticker),
            "currency": str(meta.get("currency") or "USD"),
            "range": rng_key,
            "price": round(price, 4),
            "previousClose": round(prev_close, 4),
            "change": round(change, 4),
            "changePct": round(change_pct, 2),
            "high": round(max(vals), 4),
            "low": round(min(vals), 4),
            "points": points,
        }

    def get_trading_chart(self, ticker: str, chart_range: str = "1mo") -> Dict[str, Any]:
        clean_ticker = _TICKER_RE.sub("", str(ticker or "").upper())[:12]
        if not clean_ticker:
            raise ValueError("Ticker is required")
        rng_key = str(chart_range or "1mo").strip().lower()
        if rng_key not in _CHART_RANGES:
            rng_key = "1mo"
        ttl = _CHART_RANGES[rng_key][2]
        cache_key = f"{clean_ticker}:{rng_key}"
        now = time.time()
        with self._trading_lock:
            cached = self._chart_cache.get(cache_key)
            if cached and (now - cached[0]) < ttl:
                return dict(cached[1])
        data = self._fetch_yahoo_chart(clean_ticker, rng_key)
        with self._trading_lock:
            self._chart_cache[cache_key] = (time.time(), dict(data))
            if len(self._chart_cache) > 60:
                oldest_key = min(self._chart_cache.keys(), key=lambda k: self._chart_cache[k][0])
                self._chart_cache.pop(oldest_key, None)
        return data

    def get_trading_watchlist_charts(self, tickers: Optional[List[str]] = None, chart_range: str = "5d") -> List[Dict[str, Any]]:
        cleaned: List[str] = []
        for raw in (tickers or list(_DEFAULT_WATCHLIST_TICKERS)):
            sym = _TICKER_RE.sub("", str(raw or "").upper())[:12]
            if sym and sym not in cleaned:
                cleaned.append(sym)
            if len(cleaned) >= 6:
                break
        if not cleaned:
            cleaned = list(_DEFAULT_WATCHLIST_TICKERS)
        rng_key = str(chart_range or "5d").strip().lower()
        if rng_key not in _CHART_RANGES:
            rng_key = "5d"

        results_map: Dict[str, Dict[str, Any]] = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, len(cleaned))) as pool:
            futs = {pool.submit(self.get_trading_chart, sym, rng_key): sym for sym in cleaned}
            for fut in concurrent.futures.as_completed(futs):
                sym = futs[fut]
                try:
                    results_map[sym] = fut.result()
                except Exception:
                    pass
        return [results_map[sym] for sym in cleaned if sym in results_map]

    # ── 13. Discord Local Voice RPC Status ──────────────────────────────────

    def get_discord_config(self) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            dc = sec.get("discord") if isinstance(sec.get("discord"), dict) else {}
            return {
                "configured": bool(dc.get("clientId")),
                "clientId": str(dc.get("clientId") or ""),
            }

    def save_discord_config(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._secrets_lock:
            sec = self._load_secrets()
            if payload.get("clear"):
                sec.pop("discord", None)
            else:
                dc = sec.get("discord") if isinstance(sec.get("discord"), dict) else {}
                if "clientId" in payload:
                    dc["clientId"] = str(payload["clientId"] or "").strip()[:64]
                if payload.get("clientSecret"):
                    dc["clientSecret"] = str(payload["clientSecret"]).strip()[:128]
                sec["discord"] = dc
            self._save_secrets(sec)
        return self.get_discord_config()

    def _find_discord_ipc_socket(self) -> Optional[str]:
        candidates = []
        for env_name in ("XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"):
            base = os.environ.get(env_name)
            if base:
                candidates.append(base)
                candidates.append(os.path.join(base, "app", "com.discordapp.Discord"))
                candidates.append(os.path.join(base, "snap.discord"))
        candidates.append("/tmp")
        for base in candidates:
            for idx in range(10):
                p = os.path.join(base, f"discord-ipc-{idx}")
                if os.path.exists(p):
                    return p
        return None

    def get_discord_status(self) -> Dict[str, Any]:
        cfg = self.get_discord_config()
        sock_path = self._find_discord_ipc_socket()
        return {
            "configured": cfg["configured"],
            "clientId": cfg["clientId"],
            "discordRunning": sock_path is not None,
            "connected": False,
            "inCall": False,
            "channelName": None,
            "mute": False,
            "deaf": False,
            "speaking": False,
            "members": [],
        }

    def discord_action(self, action: str) -> Dict[str, Any]:
        status = self.get_discord_status()
        status["lastAction"] = action
        return status

    # ── 14. Enhanced Open-Meteo Weather & Geocoding ─────────────────────────

    def search_weather_cities(self, query: str) -> List[Dict[str, Any]]:
        q = (query or "").strip()
        if len(q) < 2:
            return []
        url = (
            "https://geocoding-api.open-meteo.com/v1/search?"
            + urllib.parse.urlencode({"name": q, "count": 6, "language": "en", "format": "json"})
        )
        try:
            with urllib.request.urlopen(url, timeout=5.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            results = data.get("results") or []
            return [
                {
                    "name": str(r.get("name", "")),
                    "admin1": str(r.get("admin1", "")),
                    "country": str(r.get("country", "")),
                    "lat": float(r["latitude"]),
                    "lon": float(r["longitude"]),
                }
                for r in results
                if "latitude" in r and "longitude" in r
            ]
        except Exception:
            return []

    def _geolocate_ip(self) -> Optional[Tuple[float, float, str]]:
        try:
            with urllib.request.urlopen("https://ipwho.is/", timeout=4.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if data.get("success", True) and "latitude" in data and "longitude" in data:
                return float(data["latitude"]), float(data["longitude"]), str(data.get("city") or "")
        except Exception:
            pass
        return None

    def get_enhanced_weather(
        self,
        lat: Optional[float] = None,
        lon: Optional[float] = None,
        city: str = "",
        unit: str = "c",
    ) -> Dict[str, Any]:
        use_f = (unit or "c").lower() == "f"
        cache_key = f"{lat}:{lon}:{city}:{'f' if use_f else 'c'}"
        with self._weather_lock:
            hit = self._weather_cache.get(cache_key)
            if hit and time.monotonic() - hit[0] < 600.0:
                return hit[1]

        resolved_city = (city or "").strip()
        if lat is None or lon is None:
            geo = self._geolocate_ip()
            if geo is None:
                return {"error": "Location unavailable", "unit": "f" if use_f else "c"}
            lat, lon, auto_city = geo
            if not resolved_city:
                resolved_city = auto_city

        params = {
            "latitude": f"{float(lat):.4f}",
            "longitude": f"{float(lon):.4f}",
            "current": "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day",
            "hourly": "temperature_2m,weather_code",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,uv_index_max",
            "temperature_unit": "fahrenheit" if use_f else "celsius",
            "wind_speed_unit": "mph" if use_f else "kmh",
            "forecast_days": 7,
            "timezone": "auto",
        }
        url = "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(params)
        try:
            with urllib.request.urlopen(url, timeout=6.0) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            return {"error": str(exc)[:120], "unit": "f" if use_f else "c"}

        cur = raw.get("current") or {}
        hourly = raw.get("hourly") or {}
        daily = raw.get("daily") or {}
        cur_code = int(cur.get("weather_code", 0) or 0)
        cur_sym = _WMO_SYMBOLS.get(cur_code, "partlycloudy_day")

        h_times = hourly.get("time") or []
        h_temps = hourly.get("temperature_2m") or []
        h_codes = hourly.get("weather_code") or []
        cur_time_str = str(cur.get("time") or "")
        start_idx = 0
        if cur_time_str and h_times:
            prefix = cur_time_str[:13]
            for i, t in enumerate(h_times):
                if str(t).startswith(prefix):
                    start_idx = i
                    break
        hours = []
        for i in range(start_idx, min(len(h_times), start_idx + 12)):
            code = int(h_codes[i] if i < len(h_codes) else 0)
            hours.append(
                {
                    "time": str(h_times[i])[11:16] if len(str(h_times[i])) >= 16 else str(h_times[i]),
                    "temp": round(float(h_temps[i] if i < len(h_temps) else 0), 1),
                    "code": code,
                    "symbol": _WMO_SYMBOLS.get(code, "cloudy"),
                }
            )

        d_times = daily.get("time") or []
        d_max = daily.get("temperature_2m_max") or []
        d_min = daily.get("temperature_2m_min") or []
        d_codes = daily.get("weather_code") or []
        d_uv = daily.get("uv_index_max") or []
        days = []
        for i in range(min(len(d_times), 7)):
            code = int(d_codes[i] if i < len(d_codes) else 0)
            days.append(
                {
                    "date": str(d_times[i]),
                    "high": round(float(d_max[i] if i < len(d_max) else 0), 1),
                    "low": round(float(d_min[i] if i < len(d_min) else 0), 1),
                    "code": code,
                    "symbol": _WMO_SYMBOLS.get(code, "cloudy"),
                    "uvMax": round(float(d_uv[i] if i < len(d_uv) else 0), 1),
                }
            )

        result = {
            "city": resolved_city or "Local",
            "lat": round(float(lat), 4),
            "lon": round(float(lon), 4),
            "unit": "f" if use_f else "c",
            "windUnit": "mph" if use_f else "km/h",
            "temp": round(float(cur.get("temperature_2m", 0)), 1),
            "feelsLike": round(float(cur.get("apparent_temperature", cur.get("temperature_2m", 0))), 1),
            "humidity": int(cur.get("relative_humidity_2m", 0) or 0),
            "windSpeed": round(float(cur.get("wind_speed_10m", 0)), 1),
            "uvIndex": days[0]["uvMax"] if days else 0.0,
            "code": cur_code,
            "symbol": cur_sym,
            "high": days[0]["high"] if days else round(float(cur.get("temperature_2m", 0)), 1),
            "low": days[0]["low"] if days else round(float(cur.get("temperature_2m", 0)), 1),
            "hours": hours,
            "days": days,
            "error": None,
        }
        with self._weather_lock:
            self._weather_cache[cache_key] = (time.monotonic(), result)
        return result

    # ── Karaoke Mode (Fail-Safe PipeWire Vocal Removal) ─────────────────────

    def get_karaoke_status(self) -> Dict[str, Any]:
        return self.karaoke.get_status()

    def set_karaoke_state(
        self,
        enabled: Optional[bool] = None,
        engine: Optional[str] = None,
        vocal_level: Optional[int] = None,
        target_scope: Optional[str] = None,
        active_source: Optional[str] = None,
    ) -> Dict[str, Any]:
        return self.karaoke.update(
            enabled=enabled,
            engine=engine,
            vocal_level=vocal_level,
            target_scope=target_scope,
            active_source=active_source,
        )

    def install_karaoke_ai(self, background: bool = True) -> Dict[str, Any]:
        return self.karaoke.install_ai_runtime(background=background)

    def recover_karaoke(self) -> Dict[str, Any]:
        return self.karaoke.recover()

    def shutdown_karaoke(self) -> None:
        self.karaoke.stop()
