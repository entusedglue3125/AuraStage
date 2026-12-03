"""Phase 5 TDD tests for SNI System Tray quick-menu, sync offset normalization, and diagnostics."""

import http.server
import io
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import tray_sni  # noqa: E402


class Phase5TrayDiagnosticsTests(unittest.TestCase):
    def test_sni_menu_tree_includes_mid_song_essentials_and_pinned_styles(self):
        settings = {
            "style": "ship",
            "pinnedStyles": ["ship", "branches", "bubble"],
            "lyricsOverlayEnabled": True,
            "edgeGlowEnabled": True,
            "edgeGlowMode": "music_sync",
            "keepScreenAwake": True,
            "textScalePct": 110,
            "monitorSelection": "all",
            "enabledMonitors": [],
        }
        displays = [
            {"name": "eDP-1-1", "primary": True},
            {"name": "HDMI-0", "primary": False},
        ]
        menu = tray_sni.build_sni_menu_tree(settings=settings, displays=displays)
        labels = [item["label"] for item in menu if item.get("type") != "separator"]

        self.assertIn("Open Verse", labels)
        self.assertIn("Pinned Styles", labels)
        self.assertIn("Standby Mode", labels)
        self.assertIn("Standby Design", labels)
        self.assertTrue(any("Lyrics" in lbl for lbl in labels))

        standby_node = next(item for item in menu if item.get("label") == "Standby Design")
        standby_payloads = [c["payload"] for c in standby_node.get("children", [])]
        self.assertEqual(standby_payloads, ["cover", "turntable", "sleeve", "split"])
        self.assertTrue(any("Edge Glow" in lbl for lbl in labels))
        self.assertTrue(any("Keep Screen Awake" in lbl for lbl in labels))
        self.assertIn("Text Size", labels)
        self.assertIn("Displays", labels)
        self.assertIn("Quit", labels)

        pinned_node = next(item for item in menu if item.get("label") == "Pinned Styles")
        pinned_labels = [c["label"] for c in pinned_node.get("children", [])]
        self.assertEqual(len(pinned_labels), 3)
        self.assertTrue(any("Ship" in l for l in pinned_labels))
        self.assertTrue(any("Branches" in l for l in pinned_labels))

        displays_node = next(item for item in menu if item.get("label") == "Displays")
        display_labels = [c["label"] for c in displays_node.get("children", [])]
        self.assertTrue(any("eDP-1-1" in l for l in display_labels))
        self.assertTrue(any("HDMI-0" in l for l in display_labels))

    def test_bridge_normalizes_pinned_styles_sync_offset_and_diagnostics(self):
        norm = bridge_server.normalize_motion_settings({
            "pinnedStyles": ["ship", "invalid_style", "bubble", "ship"],
            "syncOffsetMs": 3200,
            "syncOffsetTrackKey": "Song::Artist",
            "standbyModeEnabled": True,
            "standbyDesign": "sleeve",
            "standbyShowClock": False,
        })
        self.assertEqual(norm["pinnedStyles"], ["ship", "bubble"])
        self.assertEqual(norm["syncOffsetMs"], 2000)
        self.assertEqual(norm["syncOffsetTrackKey"], "Song::Artist")
        self.assertTrue(norm["standbyModeEnabled"])
        self.assertEqual(norm["standbyDesign"], "sleeve")
        self.assertFalse(norm["standbyShowClock"])

        fallback_standby = bridge_server.normalize_motion_settings({"standbyDesign": "bad"})
        self.assertEqual(fallback_standby["standbyDesign"], "cover")
        self.assertFalse(fallback_standby["standbyModeEnabled"])
        self.assertTrue(fallback_standby["standbyShowClock"])

        diag = bridge_server.build_diagnostics_payload(
            state={
                "player_connected": True,
                "track": {
                    "title": "Often",
                    "artist": "The Weeknd",
                    "source": "org.mpris.MediaPlayer2.spotify",
                },
            },
            lyrics_data={"raw_lrc": "[00:05.00]Hello", "lyrics_sync_mode": "line_sync"},
            beat_data={"active_capture": True},
        )
        self.assertTrue(diag["playerConnected"])
        self.assertEqual(diag["mprisPlayerName"], "org.mpris.MediaPlayer2.spotify")
        self.assertEqual(diag["lyricsSyncMode"], "line_sync")
        self.assertTrue(diag["audioCaptureActive"])

    def test_get_sync_offset_route_succeeds_without_body(self):
        class DummyHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self):
                self.path = "/api/sync-offset"
                self.headers = {}
                self.rfile = io.BytesIO(b"")
                self.status_code = None
                self.body_bytes = b""

            def _send_json(self, status, payload):
                self.status_code = status
                self.body_bytes = json.dumps(payload).encode("utf-8")

        handler = DummyHandler()
        with patch.object(
            bridge_server,
            "load_motion_settings",
            return_value={"syncOffsetMs": -150, "syncOffsetTrackKey": "Song::Artist"},
        ):
            handler.do_GET()

        self.assertEqual(handler.status_code, 200)
        parsed = json.loads(handler.body_bytes.decode("utf-8"))
        self.assertEqual(parsed["status"], "ok")
        self.assertEqual(parsed["syncOffsetMs"], -150)
        self.assertEqual(parsed["syncOffsetTrackKey"], "Song::Artist")

    def test_post_command_quit_invokes_quit_callback(self):
        called = []
        cb = lambda: called.append(True)
        bridge_server.register_quit_callback(cb)

        class DummyPostHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self, body_bytes):
                self.path = "/api/command"
                self.headers = {"Content-Length": str(len(body_bytes))}
                self.rfile = io.BytesIO(body_bytes)
                self.status_code = None
                self.body_bytes = b""

            def _send_json(self, status, payload):
                self.status_code = status
                self.body_bytes = json.dumps(payload).encode("utf-8")

        try:
            handler = DummyPostHandler(json.dumps({"action": "quit"}).encode("utf-8"))
            handler.do_POST()
            self.assertEqual(handler.status_code, 200)
            self.assertEqual(called, [True])
        finally:
            with bridge_server._callbacks_lock:
                if cb in bridge_server._quit_callbacks:
                    bridge_server._quit_callbacks.remove(cb)


if __name__ == "__main__":
    unittest.main()
