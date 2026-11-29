"""Unit tests for movable & resizable desktop lyrics overlay and edit-mode controls."""

import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import compositor  # noqa: E402
import tray_sni  # noqa: E402


class LyricsMoveResizeTests(unittest.TestCase):
    def setUp(self):
        self.orig_lyrics_config = bridge_server.LYRICS_CONFIG
        self.orig_settings_file = bridge_server.MOTION_SETTINGS_FILE
        self.orig_cache = bridge_server._cached_motion_settings
        self.orig_edit_mode = bridge_server._lyrics_edit_mode
        self.orig_overlays = dict(bridge_server._lyrics_overlays)
        self.orig_geo_cbs = list(bridge_server._lyrics_geometry_callbacks)
        self.orig_edit_cbs = list(bridge_server._lyrics_edit_callbacks)
        self.tmpdir = tempfile.TemporaryDirectory()
        bridge_server.LYRICS_CONFIG = os.path.join(self.tmpdir.name, "lyrics_window.json")
        bridge_server.MOTION_SETTINGS_FILE = os.path.join(self.tmpdir.name, "motion_settings.json")
        bridge_server._cached_motion_settings = None
        bridge_server._lyrics_edit_mode = False
        bridge_server._lyrics_geometry_callbacks.clear()
        bridge_server._lyrics_edit_callbacks.clear()
        bridge_server.set_lyrics_overlays({
            "eDP-1": {"xid": 12345, "x": 0, "y": 28, "w": 1920, "h": 1052},
        })

    def tearDown(self):
        bridge_server.LYRICS_CONFIG = self.orig_lyrics_config
        bridge_server.MOTION_SETTINGS_FILE = self.orig_settings_file
        bridge_server._cached_motion_settings = self.orig_cache
        bridge_server._lyrics_edit_mode = self.orig_edit_mode
        bridge_server._lyrics_overlays.clear()
        bridge_server._lyrics_overlays.update(self.orig_overlays)
        bridge_server._lyrics_geometry_callbacks[:] = self.orig_geo_cbs
        bridge_server._lyrics_edit_callbacks[:] = self.orig_edit_cbs
        self.tmpdir.cleanup()

    def test_should_render_overlay_allows_paused_when_edit_mode_active(self):
        self.assertTrue(compositor.should_render_overlay(True, False, False, edit_mode=True))
        self.assertFalse(compositor.should_render_overlay(False, False, False, edit_mode=True))
        self.assertFalse(compositor.should_render_overlay(True, True, True, edit_mode=True))

    def test_compute_resized_rect_handles_edges_and_minimum_clamping(self):
        # SE corner expand/shrink
        nx, ny, nw, nh = bridge_server.compute_resized_rect(
            100, 100, 600, 300, "se", -400, -250, 1920, 1080
        )
        self.assertEqual((nx, ny, nw, nh), (100, 100, 300, 160))

        # NW corner drag inward shifts x/y while clamping min size
        nx, ny, nw, nh = bridge_server.compute_resized_rect(
            200, 200, 500, 300, "nw", 150, 100, 1920, 1080
        )
        self.assertEqual((nx, ny, nw, nh), (350, 300, 350, 200))

    def test_move_resize_preset_snap_and_persistence_roundtrip(self):
        events = []
        bridge_server.register_lyrics_geometry_callback(
            lambda snap, sync_gtk: events.append((dict(snap["eDP-1"]), sync_gtk))
        )

        bridge_server.set_lyrics_preset("compact", mon_name="eDP-1")
        loaded = bridge_server.load_lyrics_pos()
        self.assertEqual(loaded["eDP-1"]["w"], 520)
        self.assertEqual(loaded["eDP-1"]["h"], 240)

        bridge_server.move_lyrics_window(45, -20, mon_name="eDP-1")
        bridge_server.save_lyrics_pos()
        loaded2 = bridge_server.load_lyrics_pos()
        self.assertEqual(loaded2["eDP-1"]["x"], loaded["eDP-1"]["x"] + 45)
        self.assertEqual(loaded2["eDP-1"]["y"], loaded["eDP-1"]["y"] - 20)

        bridge_server.snap_lyrics_fullscreen(mon_name="eDP-1")
        loaded3 = bridge_server.load_lyrics_pos()
        self.assertEqual(loaded3["eDP-1"], {"x": 0, "y": 28, "w": 1920, "h": 1052})
        self.assertGreaterEqual(len(events), 3)

    def test_http_lyrics_window_get_and_commands(self):
        edit_events = []
        bridge_server.register_lyrics_edit_callback(lambda flag: edit_events.append(flag))

        class DummyPostHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self, body_obj):
                raw = json.dumps(body_obj).encode("utf-8")
                self.path = "/api/command"
                self.headers = {"Content-Length": str(len(raw))}
                self.rfile = io.BytesIO(raw)
                self.status_code = None
                self.body_bytes = b""

            def _send_json(self, status, payload):
                self.status_code = status
                self.body_bytes = json.dumps(payload).encode("utf-8")

        class DummyGetHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self):
                self.path = "/api/lyrics_window"
                self.headers = {}
                self.rfile = io.BytesIO(b"")
                self.status_code = None
                self.body_bytes = b""

            def _send_json(self, status, payload):
                self.status_code = status
                self.body_bytes = json.dumps(payload).encode("utf-8")

        h_toggle = DummyPostHandler({"action": "toggle_lyrics_edit", "payload": {}})
        h_toggle.do_POST()
        self.assertEqual(h_toggle.status_code, 200)
        self.assertTrue(json.loads(h_toggle.body_bytes)["editMode"])
        self.assertEqual(edit_events, [True])

        h_preset = DummyPostHandler({"action": "set_lyrics_preset", "payload": {"preset": "medium", "mon": "eDP-1"}})
        h_preset.do_POST()
        self.assertEqual(h_preset.status_code, 200)

        h_get = DummyGetHandler()
        h_get.do_GET()
        self.assertEqual(h_get.status_code, 200)
        state = json.loads(h_get.body_bytes)
        self.assertTrue(state["editMode"])
        self.assertEqual(state["overlays"]["eDP-1"]["w"], 760)
        self.assertEqual(state["overlays"]["eDP-1"]["h"], 340)

    def test_sni_menu_includes_move_resize_and_reset_items(self):
        menu = tray_sni.build_sni_menu_tree({}, [], lyrics_edit=True)
        by_action = {n.get("action"): n for n in menu if n.get("action")}
        self.assertIn("toggle_lyrics_edit", by_action)
        self.assertEqual(by_action["toggle_lyrics_edit"]["toggle_state"], 1)
        self.assertIn("reset_lyrics_pos", by_action)


if __name__ == "__main__":
    unittest.main()
