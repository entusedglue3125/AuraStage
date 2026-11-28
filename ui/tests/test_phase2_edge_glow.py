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


if __name__ == "__main__":
    unittest.main()
