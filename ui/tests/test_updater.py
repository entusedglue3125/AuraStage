"""Unit and integration tests for Verse Linux updater, bridge update endpoints, and tray menu."""

import hashlib
import http.server
import io
import json
import os
import sys
import tarfile
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import tray_sni  # noqa: E402
import updater  # noqa: E402


class _MockReleaseHandler(http.server.BaseHTTPRequestHandler):
    routes = {}

    def log_message(self, format, *args):
        pass

    def do_GET(self):
        entry = self.routes.get(self.path)
        if not entry:
            self.send_response(404)
            self.end_headers()
            return
        status, ctype, body = entry
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class UpdaterTests(unittest.TestCase):
    def test_compare_versions_handles_semver_and_prereleases(self):
        self.assertEqual(updater.compare_versions("1.1.1", "1.1.1"), 0)
        self.assertEqual(updater.compare_versions("v1.1.1", "1.2.0"), -1)
        self.assertEqual(updater.compare_versions("1.2.0", "1.10.0"), -1)
        self.assertEqual(updater.compare_versions("1.2.0", "1.2.0-rc.1"), 1)
        self.assertEqual(updater.compare_versions("1.2.0-beta.2", "1.2.0-beta.1"), 1)

    def test_is_safe_update_url_filters_schemes_and_hosts(self):
        self.assertTrue(updater.is_safe_update_url("https://github.com/entusedglue3125/AuraStage/releases/latest"))
        self.assertTrue(updater.is_safe_update_url("http://127.0.0.1:8080/latest.json"))
        self.assertFalse(updater.is_safe_update_url("http://example.com/latest.json"))
        self.assertFalse(updater.is_safe_update_url("file:///etc/passwd"))
        self.assertFalse(updater.is_safe_update_url(""))

    def test_parse_github_release_with_sha256sums(self):
        fake_sha = "a" * 64
        gh_payload = {
            "tag_name": "v1.3.0",
            "body": "Added smooth updates",
            "html_url": "https://github.com/entusedglue3125/AuraStage/releases/tag/v1.3.0",
            "published_at": "2026-12-03T10:00:00Z",
            "assets": [
                {
                    "name": "Verse-Linux-x86_64.tar.xz",
                    "browser_download_url": "https://github.com/example/Verse-Linux-x86_64.tar.xz",
                    "size": 123456,
                },
                {
                    "name": "AuraStage-x86_64.AppImage",
                    "browser_download_url": "https://github.com/example/AuraStage-x86_64.AppImage",
                    "size": 234567,
                },
                {
                    "name": "SHA256SUMS.txt",
                    "browser_download_url": "https://github.com/example/SHA256SUMS.txt",
                    "size": 128,
                },
            ],
        }
        sums_text = f"{fake_sha}  Verse-Linux-x86_64.tar.xz\n"
        parsed = updater.parse_release_payload(
            gh_payload,
            "linux_local",
            fetch_text_fn=lambda url: sums_text if url.endswith("SHA256SUMS.txt") else None,
        )
        self.assertEqual(parsed["version"], "1.3.0")
        self.assertEqual(parsed["assetName"], "Verse-Linux-x86_64.tar.xz")
        self.assertEqual(parsed["sha256"], fake_sha)
        self.assertEqual(parsed["totalBytes"], 123456)

        parsed_appimage = updater.parse_release_payload(gh_payload, "linux_appimage")
        self.assertEqual(parsed_appimage["assetName"], "AuraStage-x86_64.AppImage")

        # Never fall back to linux_tarball when running in linux_appimage mode
        tarball_only_gh = {
            **gh_payload,
            "assets": [gh_payload["assets"][0], gh_payload["assets"][2]],
        }
        self.assertIsNone(updater.parse_release_payload(tarball_only_gh, "linux_appimage")["assetName"])
        tarball_only_manifest = {
            "version": "1.3.0",
            "assets": {
                "linux_tarball": {
                    "name": "Verse-Linux-x86_64.tar.xz",
                    "url": "https://github.com/example/Verse-Linux-x86_64.tar.xz",
                    "sha256": fake_sha,
                    "size": 123456,
                }
            },
        }
        self.assertIsNone(updater.parse_release_payload(tarball_only_manifest, "linux_appimage")["assetName"])

    def test_end_to_end_check_download_verify_and_dry_run_install(self):
        with tempfile.TemporaryDirectory() as tmp:
            # Create a real .tar.xz update archive containing Verse/install.sh
            archive_path = os.path.join(tmp, "Verse-Linux-x86_64.tar.xz")
            with tarfile.open(archive_path, "w:xz") as tf:
                script_bytes = b"#!/usr/bin/env bash\necho ok\n"
                info = tarfile.TarInfo("Verse/install.sh")
                info.size = len(script_bytes)
                info.mode = 0o755
                tf.addfile(info, io.BytesIO(script_bytes))

            with open(archive_path, "rb") as af:
                archive_bytes = af.read()
            archive_sha = hashlib.sha256(archive_bytes).hexdigest()

            project_dir = os.path.join(tmp, "app")
            os.makedirs(project_dir, exist_ok=True)
            with open(os.path.join(project_dir, "VERSION"), "w", encoding="utf-8") as f:
                f.write("1.1.1\n")

            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _MockReleaseHandler)
            port = server.server_address[1]
            manifest = {
                "version": "1.2.0",
                "notes": "Bug fixes and updater support",
                "releaseUrl": f"http://127.0.0.1:{port}/release",
                "assets": {
                    "linux_tarball": {
                        "name": "Verse-Linux-x86_64.tar.xz",
                        "url": f"http://127.0.0.1:{port}/Verse-Linux-x86_64.tar.xz",
                        "sha256": archive_sha,
                        "size": len(archive_bytes),
                    }
                },
            }
            _MockReleaseHandler.routes = {
                "/latest.json": (200, "application/json", json.dumps(manifest).encode("utf-8")),
                "/Verse-Linux-x86_64.tar.xz": (200, "application/x-xz", archive_bytes),
            }
            t = threading.Thread(target=server.serve_forever, daemon=True)
            t.start()
            old_mode = os.environ.get("AURASTAGE_INSTALL_MODE")
            os.environ["AURASTAGE_INSTALL_MODE"] = "linux_local"
            try:
                mgr = updater.UpdateManager(
                    project_root=project_dir,
                    cache_dir=os.path.join(tmp, "cache"),
                    feed_url=f"http://127.0.0.1:{port}/latest.json",
                )
                checked = mgr.check_for_updates(background=False)
                self.assertEqual(checked["status"], "available")
                self.assertEqual(checked["latestVersion"], "1.2.0")

                downloaded = mgr.download_update(background=False)
                self.assertEqual(downloaded["status"], "ready")
                self.assertEqual(downloaded["progressPct"], 100)
                self.assertTrue(os.path.isfile(downloaded["downloadedPath"]))

                installed = mgr.install_update(dry_run=True)
                self.assertEqual(installed["status"], "installing")

                local_script = mgr._build_local_install_script("/tmp/ex", "/tmp/st", 123)
                self.assertNotIn("|| true", local_script)
                self.assertIn('if [ "$rc" -eq 0 ]; then', local_script)
                portable_script = mgr._build_portable_swap_script("/tmp/ex", "/tmp/port", "/tmp/st", 123)
                self.assertIn("rm -rf '/tmp/port/share/aurastage/web/dist/assets'", portable_script)

                # Verify checksum mismatch rejects corrupted archive
                bad_manifest = json.loads(json.dumps(manifest))
                bad_manifest["assets"]["linux_tarball"]["sha256"] = "0" * 64
                _MockReleaseHandler.routes["/latest.json"] = (
                    200,
                    "application/json",
                    json.dumps(bad_manifest).encode("utf-8"),
                )
                mgr_bad = updater.UpdateManager(
                    project_root=project_dir,
                    cache_dir=os.path.join(tmp, "cache_bad"),
                    feed_url=f"http://127.0.0.1:{port}/latest.json",
                )
                mgr_bad.check_for_updates(background=False)
                res_bad = mgr_bad.download_update(background=False)
                self.assertEqual(res_bad["status"], "error")
                self.assertIn("SHA-256", res_bad["error"])
                self.assertEqual(os.listdir(os.path.join(tmp, "cache_bad")), [])
            finally:
                if old_mode is None:
                    os.environ.pop("AURASTAGE_INSTALL_MODE", None)
                else:
                    os.environ["AURASTAGE_INSTALL_MODE"] = old_mode
                server.shutdown()
                server.server_close()

    def test_tray_menu_and_bridge_auto_check_normalization(self):
        norm = bridge_server.normalize_motion_settings({"autoCheckUpdates": False})
        self.assertFalse(norm["autoCheckUpdates"])
        norm_default = bridge_server.normalize_motion_settings({})
        self.assertTrue(norm_default["autoCheckUpdates"])

        menu_idle = tray_sni.build_sni_menu_tree({}, [], update_state={"status": "up_to_date"})
        labels_idle = [item.get("label") for item in menu_idle]
        self.assertIn("Check for Updates...", labels_idle)

        menu_avail = tray_sni.build_sni_menu_tree(
            {}, [], update_state={"status": "available", "latestVersion": "1.2.5"}
        )
        labels_avail = [item.get("label") for item in menu_avail]
        self.assertIn("Update Ready (v1.2.5)", labels_avail)


if __name__ == "__main__":
    unittest.main()
