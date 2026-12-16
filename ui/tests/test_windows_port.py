"""Cross-platform unit tests for AuraStage's Windows support."""

import gc
import json
import os
import socket
import tempfile
import threading
import unittest
import warnings
from unittest.mock import patch

from ui import bridge_server
from ui.compositor import ScreenAwakeController, detect_session_type
from ui.ipc_client import AuraStageIpcClient
from ui.win_aurastage import (
    _NullSafeStream,
    _to_logical,
    build_view_url,
    compute_virtual_desktop_bounds,
    should_show_island,
    tick_power_state,
)
from ui.win32_compositor import (
    TRANSPARENT_COLOR_KEY,
    WS_EX_APPWINDOW,
    WS_EX_LAYERED,
    WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW,
    WS_EX_TRANSPARENT,
    compute_click_through_ex_style,
    normalize_monitor_info,
    rect_covers_monitor,
)


class WindowsPortTests(unittest.TestCase):
    def test_detect_session_type_reports_windows_on_win32(self) -> None:
        with patch("ui.compositor.sys.platform", "win32"):
            self.assertEqual(detect_session_type(), "windows")

    def test_click_through_ex_style_flags(self) -> None:
        base = WS_EX_APPWINDOW
        ct = compute_click_through_ex_style(base, click_through=True, no_activate=True, tool_window=True)
        self.assertTrue(ct & WS_EX_LAYERED)
        self.assertTrue(ct & WS_EX_TRANSPARENT)
        self.assertTrue(ct & WS_EX_TOOLWINDOW)
        self.assertTrue(ct & WS_EX_NOACTIVATE)
        self.assertFalse(ct & WS_EX_APPWINDOW)

        # Transparent interactive overlays preserve WS_EX_LAYERED for LWA_COLORKEY while dropping WS_EX_TRANSPARENT
        interactive = compute_click_through_ex_style(ct, click_through=False, no_activate=False, tool_window=True)
        self.assertTrue(interactive & WS_EX_LAYERED)
        self.assertFalse(interactive & WS_EX_TRANSPARENT)
        self.assertFalse(interactive & WS_EX_NOACTIVATE)
        self.assertTrue(interactive & WS_EX_TOOLWINDOW)

        # Solid windows (use_color_key=False, click_through=False) clear WS_EX_LAYERED
        solid = compute_click_through_ex_style(ct, click_through=False, no_activate=False, tool_window=False, use_color_key=False)
        self.assertFalse(solid & WS_EX_LAYERED)
        self.assertFalse(solid & WS_EX_TRANSPARENT)

    def test_rect_covers_monitor(self) -> None:
        mon = (0, 0, 1920, 1080)
        self.assertTrue(rect_covers_monitor((0, 0, 1920, 1080), mon))
        self.assertTrue(rect_covers_monitor((1, 1, 1919, 1079), mon, tolerance=2))
        self.assertFalse(rect_covers_monitor((100, 100, 1800, 900), mon))
        self.assertFalse(rect_covers_monitor((0, 0, 0, 0), mon))

    def test_ipc_client_tcp_roundtrip(self) -> None:
        received_requests = []
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.bind(("127.0.0.1", 0))
        srv.listen(2)
        port = srv.getsockname()[1]

        def _serve() -> None:
            conn, _addr = srv.accept()
            with conn:
                chunks = []
                while True:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    chunks.append(chunk)
                req = json.loads(b"".join(chunks).decode("utf-8"))
                received_requests.append(req)
                resp = {"status": "ok", "data": {"track": {"playing": True, "title": "WinTest"}}}
                conn.sendall(json.dumps(resp).encode("utf-8"))

        t = threading.Thread(target=_serve, daemon=True)
        t.start()
        try:
            with patch("ui.ipc_client.sys.platform", "win32"), patch.dict(
                os.environ, {"AURASTAGE_IPC_HOST": "127.0.0.1", "AURASTAGE_IPC_PORT": str(port)}
            ):
                client = AuraStageIpcClient()
                state = client.get_state()
            t.join(timeout=1.5)
        finally:
            srv.close()

        self.assertEqual(len(received_requests), 1)
        self.assertEqual(received_requests[0]["action"], "get_state")
        self.assertEqual(state, {"track": {"playing": True, "title": "WinTest"}})

    def test_bridge_platform_callbacks_fire_when_registered(self) -> None:
        calls = []
        orig_drag = list(bridge_server._lyrics_drag_callbacks)
        orig_resize = list(bridge_server._lyrics_resize_drag_callbacks)
        orig_move = list(bridge_server._island_move_callbacks)
        orig_idrag = list(bridge_server._island_drag_callbacks)
        orig_iclip = list(bridge_server._island_clip_callbacks)
        try:
            bridge_server.register_lyrics_drag_callback(lambda mon: calls.append(("lyr_drag", mon)) or True)
            bridge_server.register_lyrics_resize_drag_callback(
                lambda edge, mon: calls.append(("lyr_resize", edge, mon)) or True
            )
            bridge_server.register_island_move_callback(lambda x, y: calls.append(("isl_move", x, y)))
            bridge_server.register_island_drag_callback(lambda x, y: calls.append(("isl_drag", x, y)))
            bridge_server.register_island_clip_callback(lambda x, y, w, h, r: calls.append(("isl_clip", x, y, w, h, r)))

            self.assertTrue(bridge_server._lyrics_drag_callbacks[-1]("DISPLAY1"))
            self.assertTrue(bridge_server._lyrics_resize_drag_callbacks[-1]("bottom-right", "DISPLAY1"))
            bridge_server._island_move_callbacks[-1](120, 240)
            bridge_server._island_drag_callbacks[-1](10, 20)
            bridge_server.apply_island_clip(80, 12, 480, 54, 27)

            self.assertEqual(
                calls,
                [
                    ("lyr_drag", "DISPLAY1"),
                    ("lyr_resize", "bottom-right", "DISPLAY1"),
                    ("isl_move", 120, 240),
                    ("isl_drag", 10, 20),
                    ("isl_clip", 80, 12, 480, 54, 27),
                ],
            )
        finally:
            bridge_server._lyrics_drag_callbacks[:] = orig_drag
            bridge_server._lyrics_resize_drag_callbacks[:] = orig_resize
            bridge_server._island_move_callbacks[:] = orig_move
            bridge_server._island_drag_callbacks[:] = orig_idrag
            bridge_server._island_clip_callbacks[:] = orig_iclip

    def test_logical_dpi_scaling_and_artwork_rewrite(self) -> None:
        self.assertEqual(_to_logical(1920, 1.5), 1280)
        self.assertEqual(_to_logical(640, 1.0), 640)
        self.assertEqual(build_view_url(8765, "edge", "DISPLAY1"), "http://127.0.0.1:8765/index.html?view=edge&mon=DISPLAY1")
        self.assertEqual(build_view_url(8765, "lyrics", "DP 1"), "http://127.0.0.1:8765/index.html?view=lyrics&mon=DP%201")

        stream = _NullSafeStream(None)
        self.assertEqual(stream.write("hello"), 5)
        stream.flush()

        rewritten = bridge_server._register_artwork_url("file:///tmp/test_album.png")
        self.assertTrue(rewritten.startswith("/api/artwork/"))
        self.assertEqual(bridge_server._register_artwork_url("https://example.com/art.jpg"), "https://example.com/art.jpg")

    def test_windows_host_regressions_and_schemas(self) -> None:
        self.assertTrue(should_show_island("minimal_pill", False))
        self.assertFalse(should_show_island("none", False))
        self.assertFalse(should_show_island("off", False))
        self.assertFalse(should_show_island("minimal_pill", True))

        mon = normalize_monitor_info("DISPLAY1", 0, 0, 2560, 1440, primary=True, scale_factor=1.5)
        self.assertEqual((mon["w"], mon["h"], mon["width"], mon["height"]), (2560, 1440, 2560, 1440))
        mon2 = normalize_monitor_info("DISPLAY2", -1080, 0, 1080, 1920, primary=False, scale_factor=1.0)
        self.assertEqual(compute_virtual_desktop_bounds([mon, mon2]), (3640, 1920))

        self.assertEqual(TRANSPARENT_COLOR_KEY, 0x00000000)

        class _MockAwakeBackend:
            def __init__(self) -> None:
                self.inhibited = False

            def inhibit(self, _app: str, _reason: str) -> int:
                self.inhibited = True
                return 42

            def uninhibit(self, _cookie: int) -> None:
                self.inhibited = False

        backend = _MockAwakeBackend()
        ctrl = ScreenAwakeController(backend=backend)
        self.assertTrue(tick_power_state(ctrl, keep_awake=True, playing=True, locked=False))
        self.assertTrue(ctrl.is_inhibited)
        self.assertTrue(backend.inhibited)
        self.assertFalse(tick_power_state(ctrl, keep_awake=True, playing=True, locked=True))
        self.assertFalse(ctrl.is_inhibited)
        self.assertFalse(backend.inhibited)

    def test_update_lyrics_overlay_geometry_preserves_orig_bounds(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_cfg = os.path.join(tmpdir, "lyrics_window.json")
            orig_overlays = dict(bridge_server._lyrics_overlays)
            orig_cfg_path = bridge_server.LYRICS_CONFIG
            try:
                bridge_server.LYRICS_CONFIG = tmp_cfg
                bridge_server.set_lyrics_overlays(
                    {
                        "DISPLAY1": {
                            "x": 0,
                            "y": 0,
                            "w": 2560,
                            "h": 1440,
                            "orig_x": 0,
                            "orig_y": 0,
                            "orig_w": 2560,
                            "orig_h": 1440,
                        }
                    }
                )
                bridge_server.update_lyrics_overlay_geometry(
                    {"DISPLAY1": {"x": 200, "y": 100, "w": 900, "h": 500}}
                )
                st = bridge_server.get_lyrics_window_state()["overlays"]["DISPLAY1"]
                self.assertEqual((st["x"], st["y"], st["w"], st["h"]), (200, 100, 900, 500))
                self.assertEqual((st["orig_w"], st["orig_h"]), (2560, 1440))
                loaded = bridge_server.load_lyrics_pos()
                self.assertEqual(loaded["DISPLAY1"], {"x": 200, "y": 100, "w": 900, "h": 500})
            finally:
                bridge_server.LYRICS_CONFIG = orig_cfg_path
                bridge_server.set_lyrics_overlays(orig_overlays)

    def test_ipc_is_daemon_running_closes_failed_socket_without_warning(self) -> None:
        probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        probe.bind(("127.0.0.1", 0))
        unused_port = probe.getsockname()[1]
        probe.close()

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", ResourceWarning)
            with patch("ui.ipc_client.sys.platform", "win32"), patch.dict(
                os.environ, {"AURASTAGE_IPC_HOST": "127.0.0.1", "AURASTAGE_IPC_PORT": str(unused_port)}
            ):
                client = AuraStageIpcClient()
                self.assertFalse(client.is_daemon_running())
            gc.collect()

        resource_warnings = [w for w in caught if issubclass(w.category, ResourceWarning)]
        self.assertEqual(resource_warnings, [])

    def test_ipc_port_discovery_and_bridge_security(self) -> None:
        from ui.ipc_client import _discover_windows_ipc_port
        import io

        with tempfile.TemporaryDirectory() as tmpdir:
            with patch("ui.ipc_client._default_config_dir", return_value=tmpdir), patch.dict(
                os.environ, {}, clear=False
            ):
                os.environ.pop("AURASTAGE_IPC_PORT", None)
                self.assertEqual(_discover_windows_ipc_port(8766), 8766)
                with open(os.path.join(tmpdir, "ipc.port"), "w", encoding="utf-8") as f:
                    f.write("8767\n")
                self.assertEqual(_discover_windows_ipc_port(8766), 8767)

        self.assertTrue(bridge_server._is_loopback_origin("http://127.0.0.1:8765"))
        self.assertTrue(bridge_server._is_loopback_origin("http://localhost:5173"))
        self.assertFalse(bridge_server._is_loopback_origin("https://evil.example.com"))
        self.assertTrue(bridge_server._is_benign_socket_error(ConnectionAbortedError("win10053")))

        class _AuthCheckHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self, headers, body_bytes=b'{"action":"open_preview"}'):
                self.path = "/api/command"
                self.client_address = ("127.0.0.1", 51234)
                self.headers = {"Content-Length": str(len(body_bytes)), **headers}
                self.rfile = io.BytesIO(body_bytes)
                self.status_code = None
                self.body_bytes = b""

            def _send_json(self, status, payload):
                self.status_code = status
                self.body_bytes = json.dumps(payload).encode("utf-8")

        h_evil = _AuthCheckHandler({"Origin": "https://evil.example.com"})
        h_evil.do_POST()
        self.assertEqual(h_evil.status_code, 403)

        h_no_tok = _AuthCheckHandler({"Origin": "http://127.0.0.1:8765"})
        h_no_tok.do_POST()
        self.assertEqual(h_no_tok.status_code, 401)

        h_ok = _AuthCheckHandler({
            "Origin": "http://127.0.0.1:8765",
            "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
        })
        h_ok.do_POST()
        self.assertEqual(h_ok.status_code, 200)

        h_bad_len = _AuthCheckHandler({
            "Origin": "http://127.0.0.1:8765",
            "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
            "Content-Length": "not-a-number",
        })
        h_bad_len.do_POST()
        self.assertEqual(h_bad_len.status_code, 400)

        h_neg_len = _AuthCheckHandler({
            "Origin": "http://127.0.0.1:8765",
            "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
            "Content-Length": "-5",
        })
        h_neg_len.do_POST()
        self.assertEqual(h_neg_len.status_code, 400)

        h_too_big = _AuthCheckHandler({
            "Origin": "http://127.0.0.1:8765",
            "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
            "Content-Length": str(bridge_server._MAX_POST_BYTES + 1),
        })
        h_too_big.do_POST()
        self.assertEqual(h_too_big.status_code, 413)

        h_bad_json = _AuthCheckHandler(
            {
                "Origin": "http://127.0.0.1:8765",
                "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
            },
            body_bytes=b"{invalid json",
        )
        h_bad_json.do_POST()
        self.assertEqual(h_bad_json.status_code, 400)

        captured_js = []
        with patch.object(bridge_server, "resize_island_window"), patch.object(
            bridge_server, "eval_island_js", side_effect=captured_js.append
        ):
            h_js = _AuthCheckHandler(
                {
                    "Origin": "http://127.0.0.1:8765",
                    "X-Aura-Token": bridge_server._BRIDGE_TOKEN,
                },
                body_bytes=json.dumps({
                    "action": "set_island_mode",
                    "payload": "compact');alert(1)//",
                }).encode("utf-8"),
            )
            h_js.do_POST()
            self.assertEqual(h_js.status_code, 200)
            self.assertEqual(
                captured_js[0],
                'window.setIslandMode && window.setIslandMode("compact\');alert(1)//");',
            )

    def test_start_bridge_server_falls_back_when_port_is_busy(self) -> None:
        import socketserver

        blocker = socketserver.TCPServer(("127.0.0.1", 0), socketserver.BaseRequestHandler)
        busy_port = int(blocker.server_address[1])
        orig_instance = bridge_server._server_instance
        orig_active_port = bridge_server._active_bridge_port
        srv = None
        try:
            bridge_server._server_instance = None
            with patch.dict(os.environ, {"AURASTAGE_DISABLE_AUTO_UPDATE": "1"}):
                srv = bridge_server.start_bridge_server(busy_port)
            bound_port = int(srv.server_address[1])
            self.assertNotEqual(bound_port, busy_port)
            self.assertEqual(bridge_server.get_bridge_port(), bound_port)
        finally:
            if srv is not None:
                srv.shutdown()
                srv.server_close()
            blocker.server_close()
            bridge_server._server_instance = orig_instance
            bridge_server._active_bridge_port = orig_active_port

    def test_win32_edge_glow_geometry_colors_and_bgra_strips(self) -> None:
        from ui.win32_edge_glow import (
            compute_edge_rim_size,
            compute_monitor_strip_rects,
            render_edge_strip_bgra,
            resolve_edge_colors,
            step_edge_visual_state,
        )

        self.assertEqual(compute_edge_rim_size(40, 65), 89)
        self.assertEqual(compute_edge_rim_size(5, 0), 24)
        self.assertEqual(compute_edge_rim_size(200, 200), 180)

        rects = compute_monitor_strip_rects(100, 50, 1920, 1080, 80)
        self.assertEqual(rects["top"], (100, 50, 1920, 80))
        self.assertEqual(rects["bottom"], (100, 1050, 1920, 80))
        self.assertEqual(rects["left"], (100, 50, 80, 1080))
        self.assertEqual(rects["right"], (1940, 50, 80, 1080))

        c1, c2 = resolve_edge_colors(
            {"edgeOverrideColors": True, "edgeGradientMode": "2_colors", "edgeColor1": "#112233", "edgeColor2": "#445566"},
            {},
        )
        self.assertEqual((c1, c2), ((0x11, 0x22, 0x33), (0x44, 0x55, 0x66)))

        op, sb, ph = step_edge_visual_state("music_sync", 0.8, 0.7, 100, 0.2, 0.0)
        self.assertGreater(op, 0.4)
        self.assertGreater(sb, 0.2)
        self.assertGreater(ph, 0.0)

        top_bytes = render_edge_strip_bgra("top", 120, 24, (255, 100, 20), (0, 200, 255), 0.8, 0.5)
        self.assertEqual(len(top_bytes), 120 * 24 * 4)
        # Outer edge pixel (x=60, y=0) has non-zero alpha; inner pixel (x=60, y=23) decays to 0
        self.assertGreater(top_bytes[(60) * 4 + 3], 100)
        self.assertEqual(top_bytes[(23 * 120 + 60) * 4 + 3], 0)
        # Miter corner pixel (x=0, y=23) is clipped to alpha=0 so left strip owns it
        self.assertEqual(top_bytes[(23 * 120 + 0) * 4 + 3], 0)

    def test_win32_lyrics_parsing_and_transparent_bgra_render(self) -> None:
        from ui.win32_lyrics import parse_lyrics_lines, render_lyrics_frame_bgra

        lines = parse_lyrics_lines("[00:10.00]Hey I was doing just fine\n[00:15.50]Before I met you")
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0]["timestamp_ms"], 10000)
        self.assertGreater(len(lines[0]["words"]), 2)

        for style in ("bubble", "lines", "big_words"):
            bgra, hits = render_lyrics_frame_bgra(
                640,
                320,
                lines,
                10500,
                {"style": style, "fontFamily": "sf_sans"},
                {"accent": "#FF5500", "secondary": "#B8C4D4"},
                edit_mode=False,
            )
            self.assertEqual(len(bgra), 640 * 320 * 4)
            self.assertEqual(hits, {})
            # Top-left corner outside lyrics must remain strictly alpha=0 (never opaque black/gray)
            self.assertEqual(bgra[3], 0)
            # Non-empty glyphs/bubbles must draw non-zero alpha pixels
            self.assertTrue(any(bgra[i] > 0 for i in range(3, len(bgra), 4)))

        bgra_edit, hits_edit = render_lyrics_frame_bgra(
            640,
            320,
            lines,
            10500,
            {"style": "bubble"},
            {"accent": "#FF5500", "secondary": "#B8C4D4"},
            edit_mode=True,
        )
        self.assertEqual(len(bgra_edit), 640 * 320 * 4)
        for key in ("compact", "medium", "large", "full", "done", "_bar"):
            self.assertIn(key, hits_edit)


if __name__ == "__main__":
    unittest.main()
