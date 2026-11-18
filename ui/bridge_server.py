"""
Needle Linux: Local HTTP & REST Bridge Server.
Serves the compiled React motion graphics stage (web/dist) and provides
instant IPC REST endpoints connecting Spotify/MPRIS and needled daemon.
"""

import http.server
import json
import os
import socketserver
import threading
import urllib.parse
from typing import Optional
from ui.ipc_client import NeedleIpcClient

PORT = 8765
DEV_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "web", "dist"))
INSTALL_DIST = os.path.expanduser("~/.local/share/needle-linux/web/dist")
DIST_DIR = DEV_DIST if os.path.exists(DEV_DIST) else INSTALL_DIST


class NeedleBridgeHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST_DIR, **kwargs)

    def end_headers(self):
        # Enable CORS and caching headers for 60fps web stage
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/api/state":
            ipc = NeedleIpcClient()
            state = ipc.get_state()
            lyrics_data = ipc.get_lyrics()
            raw_lrc = lyrics_data.get("raw_lrc", "")
            lyricsfile = lyrics_data.get("lyricsfile")

            wordsync_lines = []
            if lyricsfile:
                try:
                    import yaml

                    parsed_yaml = yaml.safe_load(lyricsfile)
                    if isinstance(parsed_yaml, dict) and "lines" in parsed_yaml:
                        for line in parsed_yaml["lines"]:
                            l_start = int(line.get("start_ms", 0))
                            l_end = int(line.get("end_ms", l_start + 4000))
                            raw_words = line.get("words", [])
                            words = []
                            for idx, w in enumerate(raw_words):
                                w_start = int(w.get("start_ms", l_start))
                                if idx + 1 < len(raw_words):
                                    w_end = int(raw_words[idx + 1].get("start_ms", w_start + 300))
                                else:
                                    w_end = l_end
                                words.append({
                                    "text": w.get("text", "").strip(),
                                    "start_ms": w_start,
                                    "end_ms": max(w_start + 120, w_end),
                                })
                            wordsync_lines.append({
                                "text": line.get("text", "").strip(),
                                "timestamp_ms": l_start,
                                "words": words,
                            })
                except Exception:
                    pass

            track_dict = {
                "title": "Needle Linux",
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
                track_dict = {
                    "title": t.get("title") or "Unknown Track",
                    "artist": t.get("artist") or "Unknown Artist",
                    "album": t.get("album") or "",
                    "duration": float(t.get("duration") or 240),
                    "position": float(t.get("position") or 0),
                    "playing": bool(t.get("playing", False)),
                    "artwork_url": t.get("artwork_url") or "",
                    "source": "spotify_mpris",
                }

            payload = json.dumps({
                "status": "ok",
                "track": track_dict,
                "lrc": raw_lrc,
                "wordsync_lines": wordsync_lines,
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        if parsed.path == "/api/lyrics":
            ipc = NeedleIpcClient()
            lyrics_data = ipc.get_lyrics()
            payload = json.dumps({"status": "ok", "data": lyrics_data}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        # Serve static assets or fallback to index.html for SPA
        filepath = os.path.join(DIST_DIR, parsed.path.lstrip("/"))
        if not os.path.exists(filepath) and not parsed.path.startswith("/api/"):
            self.path = "/index.html"

        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/api/command":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            try:
                data = json.loads(body.decode("utf-8"))
                action = data.get("action")
                payload = data.get("payload")

                ipc = NeedleIpcClient()
                if action in ["play_pause", "next", "previous"]:
                    ipc.player_action(action)
                elif action == "seek" and payload is not None:
                    # Seek offset in microseconds
                    ipc.seek(int(float(payload) * 1_000_000))
                elif action == "save_settings" and payload is not None:
                    ipc.save_settings(payload)

                resp = json.dumps({"status": "ok", "dispatched": action}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(resp)))
                self.end_headers()
                self.wfile.write(resp)
            except Exception as e:
                resp = json.dumps({"status": "error", "message": str(e)}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(resp)))
                self.end_headers()
                self.wfile.write(resp)
            return

        self.send_response(404)
        self.end_headers()


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True


_server_instance: Optional[ThreadedTCPServer] = None


def start_bridge_server(port: int = PORT) -> ThreadedTCPServer:
    global _server_instance
    if _server_instance is not None:
        return _server_instance

    server = ThreadedTCPServer(("127.0.0.1", port), NeedleBridgeHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    _server_instance = server
    return server


if __name__ == "__main__":
    print(f"Starting Needle Bridge Server on http://127.0.0.1:{PORT} (Serving {DIST_DIR})")
    srv = start_bridge_server(PORT)
    try:
        import time

        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        srv.shutdown()
