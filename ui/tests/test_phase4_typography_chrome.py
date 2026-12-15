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
        self.assertEqual(norm["nowPlayingWidget"], "top_island")

    def test_per_widget_geometry_and_saved_positions(self):
        import json
        import tempfile

        self.assertEqual(bridge_server.get_widget_size("top_island"), (360, 112))
        self.assertEqual(bridge_server.get_widget_size("minimal_pill"), (680, 116))
        self.assertEqual(bridge_server.get_widget_size("vinyl_corner"), (400, 150))

        orig_config = bridge_server.ISLAND_CONFIG
        orig_geo = dict(bridge_server._primary_monitor_geo)
        orig_persisted = dict(bridge_server._last_persisted_pos)
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                bridge_server.ISLAND_CONFIG = os.path.join(tmpdir, "island.json")
                bridge_server._last_persisted_pos.clear()
                bridge_server.set_primary_display_geometry(0, 0, 1920, 1080)

                pill_def = bridge_server.get_default_widget_pos("minimal_pill")
                vinyl_def = bridge_server.get_default_widget_pos("vinyl_corner")
                island_def = bridge_server.get_default_widget_pos("top_island")

                self.assertEqual(pill_def, {"x": 620, "y": 940})
                self.assertEqual(vinyl_def, {"x": 24, "y": 906})
                self.assertEqual(island_def, {"x": 780, "y": 14})

                bridge_server.save_island_pos({"x": 100, "y": 900}, widget_style="vinyl_corner")
                bridge_server.save_island_pos({"x": 700, "y": 950}, widget_style="minimal_pill")

                self.assertEqual(bridge_server.load_widget_pos("vinyl_corner"), {"x": 100, "y": 900})
                self.assertEqual(bridge_server.load_widget_pos("minimal_pill"), {"x": 700, "y": 950})
                self.assertEqual(bridge_server.load_widget_pos("top_island"), island_def)

                with open(bridge_server.ISLAND_CONFIG, "r") as f:
                    saved = json.load(f)
                self.assertIn("widgets", saved)
        finally:
            bridge_server.ISLAND_CONFIG = orig_config
            bridge_server._primary_monitor_geo = orig_geo
            bridge_server._last_persisted_pos.clear()
            bridge_server._last_persisted_pos.update(orig_persisted)

    def test_liquid_glass_backdrop_blur_pipeline(self):
        from PIL import Image
        import backdrop_blur  # noqa: E402

        src = Image.new("RGB", (600, 120), (30, 80, 120))
        src.paste((240, 245, 250), (0, 0, 250, 120))
        blurred = backdrop_blur.apply_liquid_glass_blur(src, blur_radius=20.0)
        self.assertEqual(blurred.size, (600, 120))
        # Boundary between bright sky and dark mountain should be smoothly blended
        mid_px = blurred.getpixel((250, 60))
        self.assertGreater(mid_px[0], 60)
        self.assertLess(mid_px[0], 220)

    def test_skip_blur_defers_gaussian_until_non_raw_requested(self):
        import io
        from PIL import Image
        import backdrop_blur  # noqa: E402

        cap = backdrop_blur.DesktopBackdropCapturer()
        try:
            cap._disp = None
            cap._wp_source = Image.new("RGB", (600, 120), (40, 120, 180))
            cap._wp_checked_ts = 1e12
            raw_bytes, ver = cap.capture_and_blur(
                0, 0, 200, 60, monitors=[{"x": 0, "y": 0, "w": 600, "h": 120}], skip_blur=True
            )
            self.assertIsNotNone(raw_bytes)
            self.assertEqual(ver, 1)
            self.assertIsNone(cap._cached_jpeg)
            cached_raw, raw_ver = cap.get_cached(raw=True)
            self.assertEqual(raw_ver, 1)
            self.assertEqual(cached_raw, raw_bytes)
            # Lazily synthesizes blurred JPEG only if get_cached(raw=False) is requested
            cached_blur, blur_ver = cap.get_cached(raw=False)
            self.assertEqual(blur_ver, 1)
            self.assertIsNotNone(cached_blur)
            blur_img = Image.open(io.BytesIO(cached_blur))
            self.assertEqual(blur_img.size, (200, 60))
        finally:
            cap.close()

    def test_capture_screen_snapshot_and_get_screen_cached(self):
        import io
        from PIL import Image
        import backdrop_blur  # noqa: E402

        cap = backdrop_blur.DesktopBackdropCapturer()
        try:
            cap._disp = None
            cap._wp_source = Image.new("RGB", (800, 600), (20, 40, 80))
            cap._wp_checked_ts = 1e12
            mons = [{"name": "eDP-1", "x": 0, "y": 0, "w": 800, "h": 600, "primary": True}]
            jpeg_bytes, meta = cap.capture_screen_snapshot(120, 80, 540, 640, monitors=mons)
            self.assertIsNotNone(jpeg_bytes)
            self.assertEqual(meta["screenW"], 800)
            self.assertEqual(meta["screenH"], 600)
            self.assertEqual(meta["winX"], 120)
            self.assertEqual(meta["winY"], 80)
            self.assertEqual(meta["version"], 1)
            img = Image.open(io.BytesIO(jpeg_bytes))
            self.assertEqual(img.size, (800, 600))

            cached_bytes, cached_meta = cap.get_screen_cached()
            self.assertEqual(cached_bytes, jpeg_bytes)
            self.assertEqual(cached_meta["version"], 1)
        finally:
            cap.close()


if __name__ == "__main__":
    unittest.main()
