"""Cross-platform unit tests for AuraStage's Windows support."""

import json
import os
import socket
import threading
import unittest
from unittest.mock import patch

from ui import bridge_server
from ui.compositor import detect_session_type
from ui.ipc_client import AuraStageIpcClient
from ui.win_aurastage import _NullSafeStream, _to_logical, build_view_url
from ui.win32_compositor import (
    WS_EX_APPWINDOW,
    WS_EX_LAYERED,
    WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW,
    WS_EX_TRANSPARENT,
    compute_click_through_ex_style,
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
        self.assertEqual(build_view_url(8765, "edge", "DISPLAY1"), "http://127.0.0.1:8765/index.html?view=edge&monitor=DISPLAY1")

        stream = _NullSafeStream(None)
        self.assertEqual(stream.write("hello"), 5)
        stream.flush()

        rewritten = bridge_server._register_artwork_url("file:///tmp/test_album.png")
        self.assertTrue(rewritten.startswith("/api/artwork/"))
        self.assertEqual(bridge_server._register_artwork_url("https://example.com/art.jpg"), "https://example.com/art.jpg")


if __name__ == "__main__":
    unittest.main()
