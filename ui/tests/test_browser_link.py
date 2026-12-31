"""Unit tests for Verse Browser Link Manager and bridge extension endpoints."""

import io
import json
import os
import stat
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import browser_link  # noqa: E402


def _make_fixture_extension(root: str) -> str:
    ext_dir = os.path.join(root, "fixture-ext")
    os.makedirs(os.path.join(ext_dir, "icons"), exist_ok=True)
    os.makedirs(os.path.join(ext_dir, "__pycache__"), exist_ok=True)
    manifest = {
        "manifest_version": 3,
        "name": "Verse — YouTube Lyrics & Captions",
        "version": "1.0.0",
        "background": {"service_worker": "background.js"},
        "content_scripts": [
            {
                "matches": ["https://www.youtube.com/*"],
                "js": ["youtube-bridge.js"],
                "run_at": "document_start",
                "world": "MAIN",
            },
            {
                "matches": ["<all_urls>"],
                "js": ["content.js"],
                "run_at": "document_idle",
            },
        ],
    }
    with open(os.path.join(ext_dir, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f)
    with open(os.path.join(ext_dir, "background.js"), "w", encoding="utf-8") as f:
        f.write("// background\n")
    with open(os.path.join(ext_dir, "content.js"), "w", encoding="utf-8") as f:
        f.write("// content\n")
    with open(os.path.join(ext_dir, "caption-parser.test.mjs"), "w", encoding="utf-8") as f:
        f.write("// skip test file\n")
    with open(os.path.join(ext_dir, ".secret"), "w", encoding="utf-8") as f:
        f.write("dotfile")
    with open(os.path.join(ext_dir, "__pycache__", "mod.pyc"), "wb") as f:
        f.write(b"\x00\x01")
    with open(os.path.join(ext_dir, "icons", "48.png"), "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\nFAKE48")
    return ext_dir


def _http_req(
    url: str,
    method: str = "GET",
    body: bytes = b"",
    headers: dict | None = None,
) -> tuple[int, dict, bytes]:
    req = urllib.request.Request(url, data=body if method == "POST" else None, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read()


class BrowserLinkUnitTests(unittest.TestCase):
    def test_token_generation_permissions_and_constant_time_verify(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mgr = browser_link.BrowserLinkManager(tmp)
            tok = mgr.get_token()
            self.assertEqual(len(tok), 48)
            int(tok, 16)

            state_file = os.path.join(tmp, "browser_link.json")
            self.assertTrue(os.path.isfile(state_file))
            if os.name == "posix":
                mode = stat.S_IMODE(os.stat(state_file).st_mode)
                self.assertEqual(mode, 0o600)

            self.assertTrue(mgr.verify_token(tok))
            self.assertTrue(mgr.verify_token(f"  {tok}  "))
            self.assertFalse(mgr.verify_token("wrong"))
            self.assertFalse(mgr.verify_token(""))
            self.assertFalse(mgr.verify_token(None))
            self.assertFalse(mgr.verify_token("non-ascii-é"))

            mgr.record_heartbeat({"browserName": "Chrome", "extensionVersion": "1.0.0"})
            status_before = mgr.get_status("http://127.0.0.1:8765")
            self.assertTrue(status_before["linked"])
            self.assertTrue(status_before["connected"])
            self.assertEqual(status_before["browserName"], "Chrome")

            new_tok = mgr.regenerate_token()
            self.assertNotEqual(new_tok, tok)
            self.assertEqual(len(new_tok), 48)
            self.assertFalse(mgr.verify_token(tok))
            self.assertTrue(mgr.verify_token(new_tok))
            status_after = mgr.get_status("http://127.0.0.1:8765")
            self.assertFalse(status_after["linked"])
            self.assertFalse(status_after["connected"])

    def test_is_allowed_extension_origin(self) -> None:
        allowed = [
            "",
            None,
            "   ",
            "http://127.0.0.1",
            "http://127.0.0.1:8765",
            "http://localhost",
            "http://localhost:5173",
            "chrome-extension://abcdefghijklmnop",
            "moz-extension://123e4567-e89b-12d3-a456-426614174000",
            "safari-web-extension://com.example.verse",
        ]
        for origin in allowed:
            self.assertTrue(
                browser_link.is_allowed_extension_origin(origin),
                f"Expected origin to be allowed: {origin!r}",
            )

        rejected = [
            "https://evil.example",
            "http://evil.example",
            "https://www.youtube.com",
            "http://127.0.0.1.evil.example",
            "https://127.0.0.1:8765",
            "http://localhost:99999",
            "chrome-extension://",
            "chrome-extension://abc/extra",
            "javascript:alert(1)",
        ]
        for origin in rejected:
            self.assertFalse(
                browser_link.is_allowed_extension_origin(origin),
                f"Expected origin to be rejected: {origin!r}",
            )

    def test_chromium_and_firefox_export_bundle_and_stale_cleanup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ext_dir = _make_fixture_extension(tmp)
            cfg_dir = os.path.join(tmp, "cfg")
            dest_dir = os.path.join(tmp, "downloads")
            stale_dir = os.path.join(dest_dir, "Verse-Browser-Extension")
            os.makedirs(stale_dir, exist_ok=True)
            stale_file = os.path.join(stale_dir, "stale.txt")
            with open(stale_file, "w", encoding="utf-8") as f:
                f.write("old")

            opened = []
            mgr = browser_link.BrowserLinkManager(
                cfg_dir,
                extension_dir=ext_dir,
                open_folder_fn=lambda p: (opened.append(p), True)[1],
                default_downloads_dir=dest_dir,
            )

            cr = mgr.export_extension_bundle("http://127.0.0.1:8765/", "chromium", dest_base_dir=dest_dir)
            self.assertTrue(cr["ok"])
            self.assertEqual(cr["targetBrowser"], "chromium")
            self.assertEqual(cr["extensionUrlHint"], "chrome://extensions")
            self.assertFalse(os.path.exists(stale_file))
            self.assertTrue(os.path.isfile(cr["zipPath"]))
            self.assertTrue(os.path.isfile(os.path.join(cr["dir"], "icons", "48.png")))
            self.assertFalse(os.path.exists(os.path.join(cr["dir"], "caption-parser.test.mjs")))
            self.assertFalse(os.path.exists(os.path.join(cr["dir"], ".secret")))
            self.assertFalse(os.path.exists(os.path.join(cr["dir"], "__pycache__")))

            with zipfile.ZipFile(cr["zipPath"], "r") as zf:
                names = set(zf.namelist())
                self.assertIn("manifest.json", names)
                self.assertIn("config.json", names)
                self.assertIn("icons/48.png", names)
                self.assertNotIn("caption-parser.test.mjs", names)
                cfg = json.loads(zf.read("config.json").decode("utf-8"))
                self.assertEqual(cfg["bridgeUrl"], "http://127.0.0.1:8765")
                self.assertEqual(cfg["token"], mgr.get_token())
                self.assertTrue(cfg["autoLinked"])
                self.assertEqual(cfg["targetBrowser"], "chromium")
                mf = json.loads(zf.read("manifest.json").decode("utf-8"))
                self.assertEqual(mf["background"], {"service_worker": "background.js"})
                self.assertNotIn("browser_specific_settings", mf)

            ff = mgr.export_extension_bundle("http://127.0.0.1:9001", "firefox", dest_base_dir=dest_dir)
            self.assertEqual(ff["targetBrowser"], "firefox")
            self.assertEqual(ff["extensionUrlHint"], "about:debugging#/runtime/this-firefox")
            with zipfile.ZipFile(ff["zipPath"], "r") as zf:
                mf = json.loads(zf.read("manifest.json").decode("utf-8"))
                self.assertEqual(mf["background"], {"scripts": ["background.js"]})
                self.assertEqual(
                    mf["browser_specific_settings"]["gecko"],
                    {"id": "verse-sync@aurastage.app", "strict_min_version": "128.0"},
                )
                self.assertEqual(mf["content_scripts"][0]["world"], "MAIN")
                cfg = json.loads(zf.read("config.json").decode("utf-8"))
                self.assertEqual(cfg["targetBrowser"], "firefox")
                self.assertEqual(cfg["bridgeUrl"], "http://127.0.0.1:9001")

            st = mgr.get_status("http://127.0.0.1:9001")
            self.assertEqual(st["lastExportedDir"], ff["dir"])
            self.assertEqual(st["lastExportedZip"], ff["zipPath"])

            res = mgr.open_extension_folder("http://127.0.0.1:9001")
            self.assertTrue(res["ok"])
            self.assertEqual(opened, [ff["dir"]])

    def test_detect_installed_browsers(self) -> None:
        linux_found = browser_link.detect_installed_browsers(
            which_fn=lambda b: f"/usr/bin/{b}" if b in ("google-chrome", "firefox") else None,
            platform="linux",
        )
        ids = {b["id"]: b["family"] for b in linux_found}
        self.assertEqual(ids.get("chrome"), "chromium")
        self.assertEqual(ids.get("firefox"), "firefox")

        win_found = browser_link.detect_installed_browsers(
            which_fn=lambda b: f"C:\\bin\\{b}" if b in ("msedge.exe", "brave.exe") else None,
            platform="win32",
        )
        win_ids = {b["id"]: b["family"] for b in win_found}
        self.assertEqual(win_ids.get("edge"), "chromium")
        self.assertEqual(win_ids.get("brave"), "chromium")

    def test_command_queue_bounds_and_ttl(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mgr = browser_link.BrowserLinkManager(tmp)
            fake_now = [100.0]
            with patch.object(browser_link.time, "monotonic", side_effect=lambda: fake_now[0]):
                for i in range(10):
                    mgr.enqueue_command("seek", float(i))
                cmds = mgr.pop_commands()
                self.assertEqual(len(cmds), 8)
                self.assertEqual([c["value"] for c in cmds], [float(i) for i in range(2, 10)])
                self.assertEqual(mgr.pop_commands(), [])

                mgr.enqueue_command("toggle")
                fake_now[0] += 6.0
                self.assertEqual(mgr.pop_commands(), [])

    def test_normalize_youtube_sync_settings(self) -> None:
        norm = bridge_server.normalize_motion_settings({
            "youtubeSyncMode": "captions_first",
            "youtubeCaptionLang": "pt-BR",
        })
        self.assertEqual(norm["youtubeSyncMode"], "captions_first")
        self.assertEqual(norm["youtubeCaptionLang"], "pt-BR")

        norm_snake = bridge_server.normalize_motion_settings({
            "youtube_sync_mode": "lyrics_first",
            "youtube_caption_lang": "ja",
        })
        self.assertEqual(norm_snake["youtubeSyncMode"], "lyrics_first")
        self.assertEqual(norm_snake["youtubeCaptionLang"], "ja")

        fallback = bridge_server.normalize_motion_settings({
            "youtubeSyncMode": "invalid",
            "youtubeCaptionLang": "en;rm -rf /",
        })
        self.assertEqual(fallback["youtubeSyncMode"], "auto")
        self.assertEqual(fallback["youtubeCaptionLang"], "auto")

        short = bridge_server.normalize_motion_settings({"youtubeCaptionLang": "x"})
        self.assertEqual(short["youtubeCaptionLang"], "auto")

    def test_bridge_extension_auth_cors_state_and_commands(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ext_dir = _make_fixture_extension(tmp)
            cfg_dir = os.path.join(tmp, "cfg")
            dest_dir = os.path.join(tmp, "downloads")
            opened = []
            bl = browser_link.BrowserLinkManager(
                cfg_dir,
                extension_dir=ext_dir,
                open_folder_fn=lambda p: (opened.append(p), True)[1],
                default_downloads_dir=dest_dir,
            )

            recorded = {
                "browser_sync": [],
                "cleared": 0,
                "mpris_actions": [],
                "mpris_positions": [],
                "mpris_deltas": [],
            }
            active_state = {
                "track": {
                    "title": "Test Video",
                    "artist": "Channel",
                    "album": "",
                    "duration": 200.0,
                    "position": 12.0,
                    "playing": True,
                    "artwork_url": "",
                    "volume": 1.0,
                    "source": "browser:youtube.com",
                }
            }
            active_lyrics = {
                "raw_lrc": "[00:01.00]Line one",
                "lyricsfile": None,
                "wordsync_lines": [
                    {
                        "text": "Line one",
                        "timestamp_ms": 1000,
                        "words": [{"text": "Line", "start_ms": 1000, "end_ms": 1500}],
                    }
                ],
                "lyrics_source": "youtube_captions",
                "caption_label": "English",
            }

            class FakeIpc:
                def get_state(self):
                    return active_state

                def get_lyrics(self):
                    return active_lyrics

                def get_beat(self):
                    return {"active_capture": True}

                def get_diagnostics(self):
                    return None

                def browser_sync(self, payload):
                    recorded["browser_sync"].append(payload)
                    return {"status": "ok"}

                def clear_browser_state(self):
                    recorded["cleared"] += 1
                    return {"status": "ok"}

                def player_action(self, action):
                    recorded["mpris_actions"].append(action)
                    return True

                def set_position(self, pos):
                    recorded["mpris_positions"].append(pos)
                    return True

                def seek_delta(self, delta):
                    recorded["mpris_deltas"].append(delta)
                    return True

            srv = bridge_server.ThreadedTCPServer(("127.0.0.1", 0), bridge_server.AuraStageBridgeHandler)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            port = srv.server_address[1]
            base = f"http://127.0.0.1:{port}"
            aura_token = bridge_server._BRIDGE_TOKEN
            link_token = bl.get_token()

            try:
                with (
                    patch.object(bridge_server, "AuraStageIpcClient", FakeIpc),
                    patch.object(bridge_server, "get_browser_link", return_value=bl),
                    patch.object(
                        bridge_server,
                        "load_motion_settings",
                        return_value={
                            **bridge_server.DEFAULT_MOTION_SETTINGS,
                            "youtubeSyncMode": "captions_first",
                            "youtubeCaptionLang": "en",
                        },
                    ),
                ):
                    # CORS preflight rules
                    st, hdrs, _ = _http_req(
                        f"{base}/api/browser/sync",
                        method="OPTIONS",
                        headers={"Origin": "chrome-extension://abc123"},
                    )
                    self.assertEqual(st, 200)
                    self.assertEqual(hdrs.get("access-control-allow-origin"), "chrome-extension://abc123")
                    self.assertIn("X-Verse-Link-Token", hdrs.get("access-control-allow-headers", ""))

                    st, _, _ = _http_req(
                        f"{base}/api/browser/sync",
                        method="OPTIONS",
                        headers={"Origin": "https://evil.example"},
                    )
                    self.assertEqual(st, 403)

                    # Non-extension route stays strictly loopback-only
                    st, _, _ = _http_req(
                        f"{base}/api/settings",
                        method="OPTIONS",
                        headers={"Origin": "chrome-extension://abc123"},
                    )
                    self.assertEqual(st, 403)

                    # Auth checks on /api/browser/sync
                    st, _, _ = _http_req(
                        f"{base}/api/browser/sync",
                        method="POST",
                        body=b"{}",
                        headers={
                            "Content-Type": "application/json",
                            "Origin": "chrome-extension://abc123",
                            "X-Verse-Link-Token": "bad-token",
                        },
                    )
                    self.assertEqual(st, 401)

                    st, _, _ = _http_req(
                        f"{base}/api/browser/sync",
                        method="POST",
                        body=b"{}",
                        headers={
                            "Content-Type": "application/json",
                            "Origin": "https://evil.example",
                            "X-Verse-Link-Token": link_token,
                        },
                    )
                    self.assertEqual(st, 403)

                    # Queue browser commands via /api/command when source is browser:*
                    for body in (
                        {"action": "play_pause"},
                        {"action": "seek", "payload": 42.5},
                        {"action": "seek_delta", "payload": 10},
                    ):
                        st, _, _ = _http_req(
                            f"{base}/api/command",
                            method="POST",
                            body=json.dumps(body).encode("utf-8"),
                            headers={
                                "Content-Type": "application/json",
                                "X-Aura-Token": aura_token,
                            },
                        )
                        self.assertEqual(st, 200)
                    self.assertEqual(recorded["mpris_actions"], [])
                    self.assertEqual(recorded["mpris_positions"], [])
                    self.assertEqual(recorded["mpris_deltas"], [])

                    # Valid sync pops queued commands and returns settings
                    sync_payload = {
                        "playing": True,
                        "position": 12.0,
                        "duration": 200.0,
                        "title": "Test Video",
                        "artist": "Channel",
                        "host": "youtube.com",
                        "video_id": "abc123",
                        "browser_name": "Brave",
                        "captions": {
                            "video_id": "abc123",
                            "label": "English",
                            "language": "en",
                            "cues": [{"start_ms": 1000, "end_ms": 2000, "text": "Line one"}],
                        },
                    }
                    st, hdrs, raw = _http_req(
                        f"{base}/api/browser/sync",
                        method="POST",
                        body=json.dumps(sync_payload).encode("utf-8"),
                        headers={
                            "Content-Type": "application/json",
                            "Origin": "chrome-extension://abc123",
                            "X-Verse-Link-Token": link_token,
                        },
                    )
                    self.assertEqual(st, 200)
                    self.assertEqual(hdrs.get("access-control-allow-origin"), "chrome-extension://abc123")
                    resp_obj = json.loads(raw.decode("utf-8"))
                    self.assertEqual(resp_obj["status"], "ok")
                    self.assertEqual(
                        resp_obj["commands"],
                        [
                            {"verb": "toggle"},
                            {"verb": "seek", "value": 42.5},
                            {"verb": "skip", "value": 10.0},
                        ],
                    )
                    self.assertEqual(
                        resp_obj["settings"],
                        {"youtubeSyncMode": "captions_first", "youtubeCaptionLang": "en"},
                    )
                    self.assertEqual(len(recorded["browser_sync"]), 1)

                    # /api/state preserves wordsync_lines, browser:* source, lyrics_source, caption_label, and busts sig
                    st, _, raw = _http_req(f"{base}/api/state")
                    self.assertEqual(st, 200)
                    st1 = json.loads(raw.decode("utf-8"))
                    self.assertEqual(st1["track"]["source"], "browser:youtube.com")
                    self.assertEqual(st1["wordsync_lines"], active_lyrics["wordsync_lines"])
                    self.assertEqual(st1["lyrics_source"], "youtube_captions")
                    self.assertEqual(st1["caption_label"], "English")
                    sig1 = st1["lyrics_sig"]

                    active_lyrics["lyrics_source"] = "lrclib"
                    st, _, raw = _http_req(f"{base}/api/state?lyrics_sig={sig1}")
                    st2 = json.loads(raw.decode("utf-8"))
                    self.assertNotEqual(st2["lyrics_sig"], sig1)
                    self.assertFalse(st2.get("lyrics_unchanged", False))

                    # /api/diagnostics reports browser & caption metadata
                    st, _, raw = _http_req(f"{base}/api/diagnostics")
                    self.assertEqual(st, 200)
                    diag = json.loads(raw.decode("utf-8"))["diagnostics"]
                    self.assertTrue(diag["browserConnected"])
                    self.assertEqual(diag["browserName"], "Brave")
                    self.assertEqual(diag["lyricsSource"], "lrclib")
                    self.assertEqual(diag["captionLabel"], "English")

                    # /api/browser/status & /api/browser/extension.zip reject foreign origin
                    st, _, _ = _http_req(
                        f"{base}/api/browser/status",
                        headers={"Origin": "chrome-extension://abc123"},
                    )
                    self.assertEqual(st, 403)

                    st, hdrs, zip_bytes = _http_req(f"{base}/api/browser/extension.zip?browser=firefox")
                    self.assertEqual(st, 200)
                    self.assertEqual(hdrs.get("content-type"), "application/zip")
                    self.assertIn("Verse-Browser-Extension.zip", hdrs.get("content-disposition", ""))
                    with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
                        mf = json.loads(zf.read("manifest.json").decode("utf-8"))
                        self.assertEqual(mf["background"], {"scripts": ["background.js"]})

                    # Download/export & open-folder endpoints
                    st, _, raw = _http_req(
                        f"{base}/api/browser/download-extension",
                        method="POST",
                        body=json.dumps({"targetBrowser": "chromium", "openFolder": True}).encode("utf-8"),
                        headers={"Content-Type": "application/json", "X-Aura-Token": aura_token},
                    )
                    self.assertEqual(st, 200)
                    dl = json.loads(raw.decode("utf-8"))
                    self.assertTrue(dl["ok"])
                    self.assertEqual(len(opened), 1)

                    # Heartbeat and gone
                    st, _, raw = _http_req(
                        f"{base}/api/browser/heartbeat",
                        method="POST",
                        body=json.dumps({"browser_name": "Brave"}).encode("utf-8"),
                        headers={
                            "Content-Type": "application/json",
                            "Origin": "moz-extension://uuid-1",
                            "X-Verse-Link-Token": link_token,
                        },
                    )
                    self.assertEqual(st, 200)

                    st, _, _ = _http_req(
                        f"{base}/api/browser/gone",
                        method="POST",
                        body=b"{}",
                        headers={"Content-Type": "application/json", "X-Verse-Link-Token": link_token},
                    )
                    self.assertEqual(st, 200)
                    self.assertEqual(recorded["cleared"], 1)

                    # MPRIS track still dispatches MPRIS directly
                    active_state["track"]["source"] = "org.mpris.MediaPlayer2.spotify"
                    st, _, _ = _http_req(
                        f"{base}/api/command",
                        method="POST",
                        body=json.dumps({"action": "play_pause"}).encode("utf-8"),
                        headers={"Content-Type": "application/json", "X-Aura-Token": aura_token},
                    )
                    self.assertEqual(st, 200)
                    self.assertEqual(recorded["mpris_actions"], ["play_pause"])

                    # Disconnect clears state & resets connected
                    st, _, raw = _http_req(
                        f"{base}/api/browser/disconnect",
                        method="POST",
                        body=b"{}",
                        headers={"Content-Type": "application/json", "X-Aura-Token": aura_token},
                    )
                    self.assertEqual(st, 200)
                    self.assertFalse(json.loads(raw.decode("utf-8"))["connected"])
                    self.assertEqual(recorded["cleared"], 2)

                    # Regenerate token rotates token
                    st, _, raw = _http_req(
                        f"{base}/api/browser/regenerate-token",
                        method="POST",
                        body=b"{}",
                        headers={"Content-Type": "application/json", "X-Aura-Token": aura_token},
                    )
                    self.assertEqual(st, 200)
                    self.assertNotEqual(json.loads(raw.decode("utf-8"))["pairToken"], link_token)
            finally:
                srv.shutdown()
                srv.server_close()


if __name__ == "__main__":
    unittest.main()
