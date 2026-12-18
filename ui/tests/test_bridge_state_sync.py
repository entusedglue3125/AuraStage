"""Tests for /api/state lyrics ordering, captured_at interpolation, and lyrics_sig caching."""

import json
import threading
import time
import urllib.request
import unittest
from unittest.mock import patch

from ui import bridge_server


class BridgeStateSyncTests(unittest.TestCase):
    def test_state_samples_after_lyrics_interpolates_captured_at_and_caches_lyrics_sig(self) -> None:
        call_order = []
        now = time.time()

        class FakeIpcClient:
            def get_lyrics(self):
                call_order.append("get_lyrics")
                return {
                    "raw_lrc": "[00:10.00]Hello world\n[00:15.00]Next line",
                    "lyricsfile": None,
                }

            def get_state(self):
                call_order.append("get_state")
                return {
                    "track": {
                        "title": "SyncSong",
                        "artist": "SyncArtist",
                        "album": "SyncAlbum",
                        "duration": 180.0,
                        "position": 10.0,
                        "captured_at": now - 1.5,
                        "playing": True,
                        "artwork_url": "",
                        "volume": 0.8,
                    }
                }

        srv = bridge_server.ThreadedTCPServer(("127.0.0.1", 0), bridge_server.AuraStageBridgeHandler)
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        port = srv.server_address[1]
        try:
            with patch.object(bridge_server, "AuraStageIpcClient", FakeIpcClient):
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/state", timeout=2) as resp:
                    first = json.loads(resp.read().decode("utf-8"))

                self.assertEqual(call_order, ["get_lyrics", "get_state"])
                self.assertGreaterEqual(first["track"]["position"], 11.4)
                self.assertIn("Hello world", first["lrc"])
                sig = first.get("lyrics_sig", "")
                self.assertTrue(bool(sig))

                with urllib.request.urlopen(
                    f"http://127.0.0.1:{port}/api/state?lyrics_sig={sig}",
                    timeout=2,
                ) as resp2:
                    second = json.loads(resp2.read().decode("utf-8"))

                self.assertTrue(second.get("lyrics_unchanged"))
                self.assertEqual(second["lrc"], "")
                self.assertEqual(second["wordsync_lines"], [])
                self.assertEqual(second["lyrics_sig"], sig)
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main()
