"""Phase 1 TDD unit tests for decoupled overlays, compositor detection, multi-monitor filter, and screen awake control."""

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import compositor  # noqa: E402


class FakeScreenSaverProxy:
    """In-memory fake for org.freedesktop.ScreenSaver D-Bus calls."""

    def __init__(self, should_fail: bool = False):
        self.should_fail = should_fail
        self.next_cookie = 100
        self.active_cookies = set()
        self.calls = []

    def inhibit(self, app_name: str, reason: str) -> int:
        self.calls.append(("Inhibit", app_name, reason))
        if self.should_fail:
            raise RuntimeError("D-Bus inhibit unavailable")
        self.next_cookie += 1
        self.active_cookies.add(self.next_cookie)
        return self.next_cookie

    def uninhibit(self, cookie: int) -> None:
        self.calls.append(("UnInhibit", cookie))
        if self.should_fail:
            raise RuntimeError("D-Bus uninhibit unavailable")
        self.active_cookies.discard(cookie)


class Phase1CompositorTests(unittest.TestCase):
    def test_detect_session_type_wayland_and_xwayland(self):
        self.assertEqual(
            compositor.detect_session_type({"XDG_SESSION_TYPE": "wayland", "WAYLAND_DISPLAY": "wayland-0"}),
            "wayland",
        )
        self.assertEqual(
            compositor.detect_session_type({"XDG_SESSION_TYPE": "x11", "WAYLAND_DISPLAY": "wayland-0"}),
            "xwayland",
        )
        self.assertEqual(
            compositor.detect_session_type({"XDG_SESSION_TYPE": "x11", "DISPLAY": ":1"}),
            "x11",
        )
        self.assertEqual(
            compositor.detect_session_type({}),
            "x11",
        )
        self.assertEqual(
            compositor.detect_session_type(
                {"XDG_SESSION_TYPE": "wayland", "WAYLAND_DISPLAY": "wayland-0", "GDK_BACKEND": "x11"}
            ),
            "xwayland",
        )
        self.assertEqual(
            compositor.detect_session_type({"XDG_SESSION_TYPE": "wayland", "GDK_BACKEND": "x11"}),
            "x11",
        )

    def test_filter_enabled_monitors_all_primary_and_custom(self):
        monitors = [
            {"name": "eDP-1-1", "x": 0, "y": 0, "w": 1920, "h": 1080, "primary": True},
            {"name": "HDMI-0", "x": 1920, "y": 0, "w": 1920, "h": 1080, "primary": False},
        ]

        all_mons = compositor.filter_enabled_monitors(monitors, "all", [])
        self.assertEqual([m["name"] for m in all_mons], ["eDP-1-1", "HDMI-0"])

        prim_mons = compositor.filter_enabled_monitors(monitors, "primary", [])
        self.assertEqual([m["name"] for m in prim_mons], ["eDP-1-1"])

        custom_mons = compositor.filter_enabled_monitors(monitors, "custom", ["HDMI-0"])
        self.assertEqual([m["name"] for m in custom_mons], ["HDMI-0"])

        # Empty custom selection safely falls back to none disabled unless explicitly empty
        none_mons = compositor.filter_enabled_monitors(monitors, "custom", [])
        self.assertEqual(none_mons, [])

    def test_should_render_overlay_gates_on_playing_unlocked_and_enabled(self):
        self.assertTrue(compositor.should_render_overlay(layer_enabled=True, is_playing=True, screen_locked=False))
        self.assertFalse(compositor.should_render_overlay(layer_enabled=False, is_playing=True, screen_locked=False))
        self.assertFalse(compositor.should_render_overlay(layer_enabled=True, is_playing=False, screen_locked=False))
        self.assertFalse(compositor.should_render_overlay(layer_enabled=True, is_playing=True, screen_locked=True))

    def test_screen_awake_controller_inhibits_only_while_playing_and_unlocked(self):
        proxy = FakeScreenSaverProxy()
        ctrl = compositor.ScreenAwakeController(backend=proxy)

        # Disabled -> no inhibit
        ctrl.update(keep_screen_awake=False, is_playing=True, screen_locked=False)
        self.assertFalse(ctrl.is_inhibited)
        self.assertEqual(len(proxy.active_cookies), 0)

        # Enabled + playing + unlocked -> acquires exactly 1 cookie
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=False)
        self.assertTrue(ctrl.is_inhibited)
        self.assertEqual(len(proxy.active_cookies), 1)

        # Repeated update while active -> idempotent, no duplicate cookie
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=False)
        self.assertEqual(len(proxy.calls), 1)

        # Paused -> releases cookie immediately
        ctrl.update(keep_screen_awake=True, is_playing=False, screen_locked=False)
        self.assertFalse(ctrl.is_inhibited)
        self.assertEqual(len(proxy.active_cookies), 0)

        # Playing again then screen locks -> inhibits then releases immediately
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=False)
        self.assertTrue(ctrl.is_inhibited)
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=True)
        self.assertFalse(ctrl.is_inhibited)
        self.assertEqual(len(proxy.active_cookies), 0)

        # Release is safe even on shutdown
        ctrl.release()
        self.assertFalse(ctrl.is_inhibited)

    def test_screen_awake_retry_backoff_on_failure(self):
        proxy = FakeScreenSaverProxy(should_fail=True)
        ctrl = compositor.ScreenAwakeController(backend=proxy, retry_backoff_sec=60.0)
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=False)
        ctrl.update(keep_screen_awake=True, is_playing=True, screen_locked=False)
        self.assertEqual(len(proxy.calls), 1)
        self.assertFalse(ctrl.is_inhibited)

    def test_bridge_server_cold_cache_save_motion_settings_does_not_deadlock(self):
        import tempfile
        import bridge_server  # noqa: E402

        orig_file = bridge_server.MOTION_SETTINGS_FILE
        orig_cache = bridge_server._cached_motion_settings
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                bridge_server.MOTION_SETTINGS_FILE = os.path.join(tmpdir, "motion_settings.json")
                bridge_server._cached_motion_settings = None
                saved = bridge_server.save_motion_settings({"lyricsOverlayEnabled": False})
                self.assertFalse(saved["lyricsOverlayEnabled"])
        finally:
            bridge_server.MOTION_SETTINGS_FILE = orig_file
            bridge_server._cached_motion_settings = orig_cache

    def test_wait_for_x11_unmapped_polls_until_map_state_zero(self):
        import ctypes
        calls = {"n": 0}

        class FakeX11:
            def XGetWindowAttributes(self, _disp, _xid, attrs_ptr):
                calls["n"] += 1
                attrs = ctypes.cast(attrs_ptr, ctypes.POINTER(compositor._XWinAttrs)).contents
                attrs.map_state = 0 if calls["n"] >= 2 else 2
                return 1

        fake_x11 = FakeX11()
        fake_x11._aurastage_sig_bound = True
        self.assertTrue(compositor.wait_for_x11_unmapped(fake_x11, 1, 123, timeout_s=0.05))
        self.assertGreaterEqual(calls["n"], 2)

    def test_set_island_pos_does_not_call_sync_backdrop_when_black_look(self):
        from unittest.mock import patch
        import bridge_server  # noqa: E402

        orig_cached = bridge_server._cached_motion_settings
        orig_xid = bridge_server._island_xid
        try:
            bridge_server._island_xid = None
            bridge_server._cached_motion_settings = {
                **bridge_server.DEFAULT_MOTION_SETTINGS,
                "islandLook": "black",
            }
            with patch.object(bridge_server, "refresh_island_backdrop") as mock_sync, \
                 patch.object(bridge_server, "schedule_drag_backdrop_refresh") as mock_async:
                bridge_server.set_island_pos(900, 0)
                mock_sync.assert_not_called()
                mock_async.assert_not_called()
        finally:
            bridge_server._cached_motion_settings = orig_cached
            bridge_server._island_xid = orig_xid


if __name__ == "__main__":
    unittest.main()
