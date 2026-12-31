"""
AuraStage IPC Client: connects to aurastaged daemon.
- On Unix/Linux: Unix Domain Socket ($XDG_RUNTIME_DIR/aurastage.sock) + optional D-Bus fallback.
- On Windows: Loopback TCP socket (127.0.0.1:8766 or AURASTAGE_IPC_PORT).
"""

import json
import os
import socket
import sys
from typing import Any, Dict, Optional


def _default_config_dir() -> str:
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
        return os.path.join(base, "aurastage")
    return os.path.expanduser("~/.config/aurastage")


def _discover_windows_ipc_port(default_port: int = 8766) -> int:
    """Resolve the daemon IPC TCP port from AURASTAGE_IPC_PORT or ipc.port."""
    env_port = os.environ.get("AURASTAGE_IPC_PORT")
    if env_port:
        try:
            return int(env_port)
        except ValueError:
            pass
    port_file = os.path.join(_default_config_dir(), "ipc.port")
    if os.path.isfile(port_file):
        try:
            with open(port_file, "r", encoding="utf-8") as f:
                val = int(f.read().strip())
                if 1 <= val <= 65535:
                    return val
        except (OSError, ValueError):
            pass
    return default_port


class AuraStageIpcClient:
    """Cross-platform client for communicating with the aurastaged daemon."""

    def __init__(self, socket_path: Optional[str] = None, tcp_port: Optional[int] = None):
        self.is_windows = sys.platform == "win32"
        self.tcp_host = os.environ.get("AURASTAGE_IPC_HOST", "127.0.0.1")
        self.tcp_port = int(tcp_port) if tcp_port is not None else _discover_windows_ipc_port(8766)

        if socket_path:
            self.socket_path = socket_path
        elif self.is_windows:
            self.socket_path = ""
        elif "XDG_RUNTIME_DIR" in os.environ:
            self.socket_path = os.path.join(
                os.environ["XDG_RUNTIME_DIR"], "aurastage.sock"
            )
        else:
            user = os.environ.get("USER", "default")
            self.socket_path = f"/tmp/aurastage-{user}.sock"

    def _connect_socket(self, timeout: float = 0.5) -> socket.socket:
        if self.is_windows or not self.socket_path:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            target: Any = (self.tcp_host, self.tcp_port)
        else:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            target = self.socket_path
        try:
            s.settimeout(timeout)
            s.connect(target)
            return s
        except Exception:
            s.close()
            raise

    def is_daemon_running(self) -> bool:
        """Check if daemon socket/port is accepting connections."""
        if not self.is_windows and self.socket_path and not os.path.exists(self.socket_path):
            return False
        try:
            with self._connect_socket(timeout=0.15):
                return True
        except Exception:
            return False

    def send_request(self, action: str, payload: Any = None) -> Dict[str, Any]:
        """Send a JSON request to aurastaged and return the response."""
        req = {"action": action}
        if payload is not None:
            req["payload"] = payload

        if not self.is_windows and self.socket_path and not os.path.exists(self.socket_path):
            return {"status": "error", "data": "Daemon not running"}

        try:
            with self._connect_socket(timeout=0.5) as s:
                req_bytes = json.dumps(req).encode("utf-8")
                s.sendall(req_bytes)
                s.shutdown(socket.SHUT_WR)
                chunks = []
                while True:
                    part = s.recv(65536)
                    if not part:
                        break
                    chunks.append(part)
                data = b"".join(chunks)
                if not data:
                    return {"status": "error", "data": "Empty response"}
                return json.loads(data.decode("utf-8"))
        except Exception as e:
            return {"status": "error", "data": str(e)}

    def get_state(self) -> Optional[Dict[str, Any]]:
        """Fetch current NowPlaying state."""
        resp = self.send_request("get_state")
        if resp.get("status") == "ok":
            return resp.get("data")
        return None

    def get_lyrics(self) -> Dict[str, Any]:
        """Fetch current lyrics line and timing."""
        resp = self.send_request("get_lyrics")
        if resp.get("status") == "ok":
            return resp.get("data", {})
        return {}

    def get_beat(self) -> Dict[str, Any]:
        """Fetch real-time audio beat telemetry."""
        resp = self.send_request("get_beat")
        if resp.get("status") == "ok" and isinstance(resp.get("data"), dict):
            return resp["data"]
        return {
            "amplitude": 0.0,
            "bass": 0.0,
            "mid": 0.0,
            "treble": 0.0,
            "beat_env": 0.0,
            "active_capture": False,
        }

    def get_diagnostics(self) -> Optional[Dict[str, Any]]:
        """Fetch media, lyrics sync mode, and audio diagnostics from daemon."""
        resp = self.send_request("get_diagnostics")
        if resp.get("status") == "ok" and isinstance(resp.get("data"), dict):
            return resp["data"]
        return None

    def get_weather(self) -> Optional[Dict[str, Any]]:
        """Fetch cached weather forecast."""
        resp = self.send_request("get_weather")
        if resp.get("status") == "ok":
            return resp.get("data")
        return None

    def get_diary(self) -> Dict[str, Any]:
        """Fetch listening diary statistics."""
        resp = self.send_request("get_diary")
        if resp.get("status") == "ok":
            return resp.get("data", {})
        return {}

    def get_settings(self) -> Dict[str, Any]:
        """Fetch application settings with disk fallback when daemon is offline."""
        resp = self.send_request("get_settings")
        if resp.get("status") == "ok":
            return resp.get("data", {})

        settings_path = os.path.join(_default_config_dir(), "settings.json")
        if os.path.exists(settings_path):
            try:
                with open(settings_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {}

    def save_settings(self, settings: Dict[str, Any]) -> bool:
        """Save application settings."""
        resp = self.send_request("save_settings", settings)
        return resp.get("status") == "ok"

    def player_action(self, action: str) -> bool:
        """Trigger a player action (e.g. 'play_pause', 'next', 'previous')."""
        resp = self.send_request("player_action", action)
        if resp.get("status") == "ok":
            return True
        if self.is_windows:
            return False

        action_map = {
            "play_pause": "PlayPause",
            "play": "Play",
            "pause": "Pause",
            "next": "Next",
            "previous": "Previous",
            "stop": "Stop",
        }
        method = action_map.get(action)
        if method:
            dest = self._resolve_active_mpris_dest()
            if dest:
                import subprocess
                try:
                    subprocess.run(
                        [
                            "dbus-send",
                            "--session",
                            "--type=method_call",
                            f"--dest={dest}",
                            "/org/mpris/MediaPlayer2",
                            f"org.mpris.MediaPlayer2.Player.{method}",
                        ],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=0.3,
                    )
                    return True
                except Exception:
                    pass
        return False

    def _resolve_active_mpris_dest(self) -> Optional[str]:
        state = self.get_state()
        if state and isinstance(state.get("track"), dict):
            src = state["track"].get("source", "")
            if isinstance(src, str) and src.startswith("org.mpris.MediaPlayer2."):
                return src
        return "org.mpris.MediaPlayer2.spotify"

    def seek(self, offset_us: int) -> bool:
        """Seek player by offset microseconds."""
        if self.is_windows:
            return self.seek_delta(offset_us / 1_000_000.0)
        dest = self._resolve_active_mpris_dest() or "org.mpris.MediaPlayer2.spotify"
        import subprocess
        try:
            subprocess.run(
                [
                    "dbus-send",
                    "--session",
                    "--type=method_call",
                    f"--dest={dest}",
                    "/org/mpris/MediaPlayer2",
                    "org.mpris.MediaPlayer2.Player.Seek",
                    f"int64:{offset_us}",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=0.3,
            )
            return True
        except Exception:
            return False

    def set_position(self, position_seconds: float) -> bool:
        """Seek player to an absolute playback position in seconds."""
        import math
        try:
            pos = float(position_seconds)
        except (TypeError, ValueError):
            return False
        if not math.isfinite(pos):
            return False
        target = max(0.0, pos)
        resp = self.send_request("set_position", target)
        if resp.get("status") == "ok":
            return True
        if self.is_windows:
            return False
        # Fallback for older daemons: compute relative delta against current reported position
        state = self.get_state()
        current_pos = 0.0
        if state and isinstance(state.get("track"), dict):
            try:
                dur = float(state["track"].get("duration") or 0.0)
                if dur > 0.0:
                    target = min(target, dur)
                current_pos = max(0.0, float(state["track"].get("position") or 0.0))
            except (TypeError, ValueError):
                current_pos = 0.0
        delta_us = int(round((target - current_pos) * 1_000_000))
        return self.seek(delta_us)

    def seek_delta(self, delta_seconds: float) -> bool:
        """Seek player by relative delta in seconds."""
        import math
        try:
            delta = float(delta_seconds)
        except (TypeError, ValueError):
            return False
        if not math.isfinite(delta):
            return False
        resp = self.send_request("seek_delta", delta)
        if resp.get("status") == "ok":
            return True
        if self.is_windows:
            return False
        return self.seek(int(delta * 1_000_000))

    def set_volume(self, volume: float) -> bool:
        """Set normalized player volume [0.0, 1.0]."""
        import math
        try:
            v = float(volume)
        except (TypeError, ValueError):
            return False
        if not math.isfinite(v):
            return False
        clamped = max(0.0, min(1.0, v))
        resp = self.send_request("set_volume", clamped)
        if resp.get("status") == "ok":
            return True
        if self.is_windows:
            return False
        dest = self._resolve_active_mpris_dest() or "org.mpris.MediaPlayer2.spotify"
        import subprocess
        try:
            subprocess.run(
                [
                    "dbus-send",
                    "--session",
                    "--type=method_call",
                    f"--dest={dest}",
                    "/org/mpris/MediaPlayer2",
                    "org.freedesktop.DBus.Properties.Set",
                    "string:org.mpris.MediaPlayer2.Player",
                    "string:Volume",
                    f"variant:double:{clamped:.3f}",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=0.3,
            )
            return True
        except Exception:
            return False

    def play_sound(self, key_type: str = "down") -> bool:
        """Trigger a keycap sound effect ('down' or 'up')."""
        resp = self.send_request("play_sound", {"key_type": key_type})
        return resp.get("status") == "ok"

    def browser_sync(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Forward active browser playback and optional captions to aurastaged."""
        return self.send_request("browser_sync", payload)

    def clear_browser_state(self) -> Dict[str, Any]:
        """Clear active browser playback state inside aurastaged."""
        return self.send_request("clear_browser_state")
