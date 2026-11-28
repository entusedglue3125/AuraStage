"""Phase 4 TDD tests for typography settings normalization and Now Playing chrome options."""

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402


class Phase4TypographyChromeTests(unittest.TestCase):
    def test_bridge_normalizes_typography_colors_and_widget_mode(self):
        norm = bridge_server.normalize_motion_settings({
            "fontFamily": "editorial_serif",
            "textScalePct": 220,
            "matchAlbumCover": False,
            "lyricColor": "#EAEAEA",
            "highlightColor": "#FF3B30",
            "secondaryColor": "not_hex",
            "nowPlayingWidget": "vinyl_corner",
        })
        self.assertEqual(norm["fontFamily"], "editorial_serif")
        self.assertLessEqual(norm["textScalePct"], 160)
        self.assertFalse(norm["matchAlbumCover"])
        self.assertEqual(norm["lyricColor"], "#EAEAEA")
        self.assertEqual(norm["highlightColor"], "#FF3B30")
        self.assertEqual(norm["secondaryColor"], "#B8C4D4")
        self.assertEqual(norm["nowPlayingWidget"], "vinyl_corner")

    def test_bridge_rejects_invalid_font_or_widget_to_defaults(self):
        norm = bridge_server.normalize_motion_settings({
            "fontFamily": "comic_invalid",
            "textScalePct": 10,
            "nowPlayingWidget": "bad_widget",
        })
        self.assertEqual(norm["fontFamily"], "sf_sans")
        self.assertGreaterEqual(norm["textScalePct"], 60)
        self.assertEqual(norm["nowPlayingWidget"], "minimal_pill")


if __name__ == "__main__":
    unittest.main()
