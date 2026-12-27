"""Phase 2 TDD tests for beat-reactive Lumn edge glow colors, geometry, modes, and settings."""

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import lumn_edge  # noqa: E402


class Phase2EdgeGlowTests(unittest.TestCase):
    def test_gradient_mode_1_color_vs_2_colors_and_override(self):
        palette = {"accent": "#FF5500", "secondary": "#00F0FF", "dominant": "#7B2CBF"}

        cols_1 = lumn_edge.resolve_edge_colors(
            palette=palette,
            gradient_mode="1_color",
            override_colors=False,
            color1="#112233",
            color2="#445566",
            brightness=100,
        )
        self.assertEqual(len(cols_1), 2)
        self.assertEqual(cols_1[0], cols_1[1])

        cols_2_override = lumn_edge.resolve_edge_colors(
            palette=palette,
            gradient_mode="2_colors",
            override_colors=True,
            color1="#FF0000",
            color2="#0000FF",
            brightness=100,
        )
        self.assertNotEqual(cols_2_override[0], cols_2_override[1])
        self.assertGreater(cols_2_override[0][0], 0.9)
        self.assertGreater(cols_2_override[1][2], 0.9)

    def test_animation_mode_and_fullscreen_suppression(self):
        cfg = {
            "edgeGlowMode": "music_sync",
            "edgeGradientMode": "2_colors",
            "edgeThickness": 48,
            "edgeBlur": 70,
            "edgeBrightness": 90,
            "edgeShowOverFullscreen": False,
        }
        p_music = lumn_edge.compute_edge_render_params(
            settings=cfg,
            is_playing=True,
            screen_locked=False,
            beat_env=0.8,
            monitor_fullscreen=False,
        )
        self.assertTrue(p_music["visible"])
        self.assertTrue(p_music["animate"])
        self.assertGreater(p_music["alpha"], 0.7)

        # Suppressed on monitor when borderless fullscreen and edgeShowOverFullscreen=False
        p_fs = lumn_edge.compute_edge_render_params(
            settings=cfg,
            is_playing=True,
            screen_locked=False,
            beat_env=0.8,
            monitor_fullscreen=True,
        )
        self.assertFalse(p_fs["visible"])

        # Idle mode stays visible when active/playing OR static? In Phase 2: idle = static glow without loop churn
        p_idle = lumn_edge.compute_edge_render_params(
            settings={**cfg, "edgeGlowMode": "idle"},
            is_playing=True,
            screen_locked=False,
            beat_env=0.0,
            monitor_fullscreen=False,
        )
        self.assertTrue(p_idle["visible"])
        self.assertFalse(p_idle["animate"])

        # Off mode hidden & stopped
        p_off = lumn_edge.compute_edge_render_params(
            settings={**cfg, "edgeGlowMode": "off"},
            is_playing=True,
            screen_locked=False,
            beat_env=0.5,
            monitor_fullscreen=False,
        )
        self.assertFalse(p_off["visible"])

        # Default mode flows steadily without beat reactive pulsing
        p_default = lumn_edge.compute_edge_render_params(
            settings={**cfg, "edgeGlowMode": "default"},
            is_playing=True,
            screen_locked=False,
            beat_env=0.0,
            monitor_fullscreen=False,
        )
        self.assertTrue(p_default["visible"])
        self.assertTrue(p_default["animate"])

        # Paused playback fades glow out cleanly
        p_paused = lumn_edge.compute_edge_render_params(
            settings=cfg,
            is_playing=False,
            screen_locked=False,
            beat_env=0.9,
            monitor_fullscreen=False,
        )
        self.assertFalse(p_paused["visible"])
        self.assertFalse(p_paused["animate"])

    def test_bridge_normalizes_phase2_lumn_settings_bounds(self):
        norm = bridge_server.normalize_motion_settings({
            "edgeGlowMode": "music_sync",
            "edgeGradientMode": "1_color",
            "edgeThickness": 500,
            "edgeBlur": -10,
            "edgeOverrideColors": True,
            "edgeColor1": "#123456",
            "edgeColor2": "invalid",
            "edgeBrightness": 999,
            "edgeShowOverFullscreen": False,
        })
        self.assertEqual(norm["edgeGlowMode"], "music_sync")
        self.assertEqual(norm["edgeGradientMode"], "1_color")
        self.assertLessEqual(norm["edgeThickness"], 96)
        self.assertGreaterEqual(norm["edgeBlur"], 0)
        self.assertTrue(norm["edgeOverrideColors"])
        self.assertEqual(norm["edgeColor1"], "#123456")
        self.assertEqual(norm["edgeColor2"], "#00F0FF")
        self.assertLessEqual(norm["edgeBrightness"], 150)
        self.assertFalse(norm["edgeShowOverFullscreen"])

    def test_notch_local_rect_and_top_strip_height(self):
        # Attached expanded notch centered on 1920x1080 primary monitor (top_offset=28)
        notch = {
            "x": 738.0,
            "y": 0.0,
            "w": 444.0,
            "h": 336.0,
            "r": 28.0,
            "shoulder": 16.0,
            "is_notch": True,
        }
        local = lumn_edge.compute_notch_local_rect(
            notch, sx=0, sy=28, sw=1920, mh=1080, top_offset=28, thickness=40, blur_pct=65
        )
        self.assertIsNotNone(local)
        self.assertEqual(local["x"], 738.0)
        self.assertEqual(local["y"], -28.0)
        self.assertEqual(local["w"], 444.0)
        self.assertEqual(local["h"], 336.0)
        self.assertEqual(local["r"], 28.0)

        h_exp = lumn_edge.compute_top_strip_height(40, 65, 1080, 28, local)
        self.assertGreater(h_exp, 308 + 40)
        self.assertLessEqual(h_exp, 1080 - 28)

        # Secondary monitor at x=1920 does not overlap notch at x=738..1182
        other = lumn_edge.compute_notch_local_rect(
            notch, sx=1920, sy=0, sw=1920, mh=1080, top_offset=0, thickness=40, blur_pct=65
        )
        self.assertIsNone(other)
        self.assertEqual(lumn_edge.compute_top_strip_height(40, 65, 1080, 0, None), 40)

        # Floating pill dragged far below the top glow band should not warp the top strip
        pill_far = {
            "x": 738.0,
            "y": 240.0,
            "w": 312.0,
            "h": 42.0,
            "r": 21.0,
            "shoulder": 0.0,
            "is_notch": False,
        }
        self.assertIsNone(
            lumn_edge.compute_notch_local_rect(
                pill_far, sx=0, sy=28, sw=1920, mh=1080, top_offset=28, thickness=40, blur_pct=65
            )
        )

    def test_lerp_notch_rect_and_controller_sync(self):
        start = {"x": 804.0, "y": 0.0, "w": 312.0, "h": 38.0, "r": 16.0, "shoulder": 10.0, "is_notch": True}
        end = {"x": 738.0, "y": 0.0, "w": 444.0, "h": 336.0, "r": 28.0, "shoulder": 16.0, "is_notch": True}

        # Snaps immediately from None
        snapped, settled = lumn_edge.lerp_notch_rect(None, start, 0.3)
        self.assertTrue(settled)
        self.assertEqual(snapped["w"], 312.0)

        # Mid-transition interpolates smoothly
        mid, settled_mid = lumn_edge.lerp_notch_rect(start, end, 0.5)
        self.assertFalse(settled_mid)
        self.assertAlmostEqual(mid["w"], 378.0)
        self.assertAlmostEqual(mid["h"], 187.0)

        # Close enough settles cleanly to target
        done, settled_done = lumn_edge.lerp_notch_rect(end, end, 0.5)
        self.assertTrue(settled_done)
        self.assertEqual(done, end)

        # Controller triggers sync_notch_fn and redraws only top visible strips
        calls = {"sync": 0, "sync_args": [], "draw": 0, "timer": 0}

        class _FakeWin:
            def get_visible(self):
                return True

            def set_visible(self, _v):
                pass

        class _FakeWidget:
            def queue_draw(self):
                calls["draw"] += 1

        strips = [
            {"side": "top", "monitor_name": "DP-1", "win": _FakeWin(), "widget": _FakeWidget(), "cairo": None},
            {"side": "bottom", "monitor_name": "DP-1", "win": _FakeWin(), "widget": _FakeWidget(), "cairo": None},
        ]
        state = {"target_alpha": 1.0, "fade_alpha": 1.0}
        ctrl = lumn_edge.LumnEdgeController(
            strips=strips,
            state=state,
            start_timer_fn=lambda: calls.__setitem__("timer", calls["timer"] + 1),
            raise_fn=lambda: None,
            sync_notch_fn=lambda allow_shrink=True: (
                calls.__setitem__("sync", calls["sync"] + 1),
                calls["sync_args"].append(allow_shrink),
            ),
        )
        ctrl.set_notch_rect(start)
        self.assertEqual(calls["sync"], 1)
        self.assertEqual(calls["sync_args"][-1], True)
        self.assertEqual(calls["draw"], 1)
        self.assertEqual(calls["timer"], 1)
        # No-op on identical rect
        ctrl.set_notch_rect(start)
        self.assertEqual(calls["sync"], 1)
        # Expanding allows immediate resize and clears pending shrink
        ctrl.set_notch_rect(end)
        self.assertEqual(calls["sync_args"][-1], True)
        self.assertIsNone(state.get("pending_strip_shrink_at"))
        # Collapsing delays shrink via pending_strip_shrink_at, flushed on update_state once expired
        ctrl.set_notch_rect(start)
        self.assertEqual(calls["sync_args"][-1], False)
        self.assertIsNotNone(state.get("pending_strip_shrink_at"))
        state["pending_strip_shrink_at"] = 0.0
        ctrl.update_state(False, False, {"edgeGlowEnabled": False}, [{"name": "DP-1"}])
        self.assertIsNone(state.get("pending_strip_shrink_at"))
        self.assertEqual(calls["sync_args"][-1], True)


if __name__ == "__main__":
    unittest.main()
