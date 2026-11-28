"""
AuraStage IPC Client: connects to aurastaged Unix Domain Socket.
Provides low-latency IPC requests to the aurastaged daemon and redundant
direct D-Bus fallback to Spotify/MPRIS.
"""

import json
import os
import socket
from typing import Any, Dict, Optional


class AuraStageIpcClient:
    """Client for communicating with the aurastaged daemon over a Unix Domain Socket."""

    def __init__(self, socket_path: Optional[str] = None):
        if socket_path:
            self.socket_path = socket_path
        elif "XDG_RUNTIME_DIR" in os.environ:
            self.socket_path = os.path.join(
                os.environ["XDG_RUNTIME_DIR"], "aurastage.sock"
            )
        else:
            user = os.environ.get("USER", "default")
            self.socket_path = f"/tmp/aurastage-{user}.sock"

    def is_daemon_running(self) -> bool:
        """Check if daemon socket exists and is accepting connections."""
        if not os.path.exists(self.socket_path):
            return False
        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                s.settimeout(0.15)
                s.connect(self.socket_path)
                return True
        except Exception:
            return False

    def send_request(self, action: str, payload: Any = None) -> Dict[str, Any]:
        """Send a JSON request to aurastaged and return the response."""
        req = {"action": action}
        if payload is not None:
            req["payload"] = payload

        if not os.path.exists(self.socket_path):
            return {"status": "error", "data": "Daemon not running"}

        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                s.settimeout(0.5)
                s.connect(self.socket_path)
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
        """Fetch real-time PipeWire audio beat telemetry."""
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
        """Fetch MPRIS, lyrics sync mode, and audio diagnostics from daemon (None if unsupported/offline)."""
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

        # Fallback to direct reading of settings.json
        settings_path = os.path.expanduser("~/.config/aurastage/settings.json")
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
        # Try daemon IPC request
        resp = self.send_request("player_action", action)
        if resp.get("status") == "ok":
            return True

        # Redundant D-Bus fallback directly to MPRIS player(s)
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
        return self.seek(int(delta * 1_000_000))

    def set_volume(self, volume: float) -> bool:
        """Set normalized MPRIS player volume [0.0, 1.0]."""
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
