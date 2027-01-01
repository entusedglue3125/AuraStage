import base64
import json
import os
import tempfile
import unittest

from ui import bridge_server
from ui.notch_services import (
    NotchServicesManager,
    compute_totp,
    parse_otpauth_uri,
)


class NotchServicesTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.svc = NotchServicesManager(self.tmp.name, enable_clipboard_poller=False)

    def tearDown(self):
        self.tmp.cleanup()

    def test_store_roundtrip_and_whitelist(self):
        self.assertIsNone(self.svc.get_store("todos"))
        self.svc.set_store("todos", [{"id": "1", "text": "Test", "done": False}])
        self.assertEqual(self.svc.get_store("todos")[0]["text"], "Test")
        with self.assertRaises(KeyError):
            self.svc.get_store("unknown_key")

    def test_rfc6238_totp_and_otpauth_parser(self):
        # RFC 6238 test vector for SHA1 secret "12345678901234567890" at t=59 -> 94287082 (8 digits)
        secret_b32 = base64.b32encode(b"12345678901234567890").decode("ascii")
        code, rem = compute_totp(secret_b32, timestamp=59, period=30, digits=8, algorithm="SHA1")
        self.assertEqual(code, "94287082")
        self.assertEqual(rem, 1)

        parsed = parse_otpauth_uri(
            "otpauth://totp/GitLab:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitLab"
        )
        self.assertEqual(parsed["issuer"], "GitLab")
        self.assertEqual(parsed["label"], "user@example.com")
        self.assertEqual(parsed["secret"], "JBSWY3DPEHPK3PXP")

    def test_vault_aes_gcm_roundtrip_and_pin_lockout(self):
        st = self.svc.vault_setup("4242")
        self.assertTrue(st["initialized"])
        self.assertTrue(st["unlocked"])

        # Add password & TOTP; ensure raw secret never appears in get_vault_items()
        self.svc.vault_upsert_password("GitHub", "alice", "s3cr3t-pw!")
        self.svc.vault_add_totp(label="GitHub", issuer="GitHub", secret="JBSWY3DPEHPK3PXP")
        items = self.svc.get_vault_items()
        self.assertEqual(len(items["passwords"]), 1)
        self.assertNotIn("password", items["passwords"][0])
        self.assertEqual(len(items["totp"]), 1)
        self.assertNotIn("secret", items["totp"][0])
        self.assertEqual(len(items["totp"][0]["code"]), 6)

        # Reveal password while unlocked
        self.assertEqual(self.svc.vault_reveal_password(items["passwords"][0]["id"]), "s3cr3t-pw!")

        # Lock and verify 5 failed attempts trigger lockout
        self.svc.vault_lock()
        self.assertFalse(self.svc.get_vault_status()["unlocked"])
        for _ in range(5):
            with self.assertRaises(PermissionError):
                self.svc.vault_unlock("0000")
        st_locked = self.svc.get_vault_status()
        self.assertGreater(st_locked["lockedUntilMs"], 0)
        with self.assertRaises(PermissionError):
            self.svc.vault_unlock("4242")

        # Reset lockout timestamp to verify real decryption works after lockout
        self.svc._vault_locked_until_ms = 0
        self.svc.vault_unlock("4242")
        self.assertEqual(len(self.svc.get_vault_items()["passwords"]), 1)

    def test_clipboard_in_memory_and_vault_exclusion(self):
        self.svc._record_clipboard_entry("text", "hello world", "hello world")
        self.svc._record_clipboard_entry("link", "https://example.com", "https://example.com")
        items = self.svc.get_clipboard_items()
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["kind"], "link")

        # Excluded secret should never enter clipboard history
        self.svc._copy_secret_to_clipboard("top-secret-password")
        self.svc._record_clipboard_entry("text", "top-secret-password", "top-secret-password")
        self.assertEqual(len(self.svc.get_clipboard_items()), 2)

        # Delete & clear
        self.svc.delete_clipboard_item(items[0]["id"])
        self.assertEqual(len(self.svc.get_clipboard_items()), 1)
        self.svc.clear_clipboard_items()
        self.assertEqual(self.svc.get_clipboard_items(), [])

    def test_shelf_crud(self):
        sample = os.path.join(self.tmp.name, "note.txt")
        with open(sample, "w", encoding="utf-8") as f:
            f.write("hello")
        items = self.svc.add_shelf_items(paths=[sample])
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["name"], "note.txt")
        res = self.svc.shelf_action(items[0]["id"], "delete")
        self.assertTrue(res["ok"])
        self.assertEqual(res["items"], [])

    def test_converter_csv_json_and_image(self):
        csv_path = os.path.join(self.tmp.name, "sample.csv")
        with open(csv_path, "w", encoding="utf-8") as f:
            f.write("name,score\nalice,10\nbob,20\n")
        res = self.svc.convert_file("json", path=csv_path)
        self.assertTrue(res["ok"])
        with open(res["outputPath"], "r", encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data[0]["name"], "alice")
        self.assertIsNotNone(self.svc.resolve_download_path(res["downloadUrl"].rsplit("/", 1)[-1]))

        # Image conversion via Pillow if installed
        caps = self.svc.get_convert_capabilities()
        if caps["pillow"]:
            from PIL import Image
            img_path = os.path.join(self.tmp.name, "dot.png")
            Image.new("RGBA", (8, 8), (255, 85, 0, 255)).save(img_path)
            img_res = self.svc.convert_file("jpg", path=img_path)
            self.assertTrue(img_res["ok"])
            self.assertTrue(img_res["filename"].endswith(".jpg"))

    def test_bridge_normalizes_notch_settings(self):
        norm = bridge_server.normalize_motion_settings({
            "notchToolsOrder": ["vault", "timer", "bogus"],
            "notchEnabledTools": ["vault", "bogus"],
            "notchFocusMode": True,
            "notchFocusLook": "fade",
            "notchClockFormat": "12h",
            "notchTempUnit": "f",
            "notchGamingMode": "fullscreen",
            "notchAlarmSound": "marimba",
            "notchAlarmVolume": 200,
        })
        self.assertEqual(norm["notchToolsOrder"][:2], ["vault", "timer"])
        self.assertEqual(len(norm["notchToolsOrder"]), 17)
        self.assertEqual(norm["notchEnabledTools"], ["vault"])
        self.assertTrue(norm["notchFocusMode"])
        self.assertEqual(norm["notchFocusLook"], "fade")
        self.assertEqual(norm["notchClockFormat"], "12h")
        self.assertEqual(norm["notchTempUnit"], "f")
        self.assertEqual(norm["notchGamingMode"], "fullscreen")
        self.assertEqual(norm["notchAlarmSound"], "marimba")
        self.assertEqual(norm["notchAlarmVolume"], 100)

    def test_edgrapi_autodetect_summary_and_cached_queries(self):
        from unittest.mock import patch

        cfg = self.svc.save_trading_config({"apiKey": "edgr_mock_key_0000"})
        self.assertTrue(cfg["configured"])
        self.assertEqual(cfg["provider"], "edgrapi")

        calls = []

        def fake_request(path, api_key):
            calls.append((path, api_key))
            if path == "/v1/account":
                return ({"credits_remaining": 49, "credits_granted": 50, "plan": "free"}, {})
            if path.startswith("/v1/congress"):
                return (
                    {
                        "trades": [
                            {
                                "member": "Hon. Jane Doe",
                                "state_district": "CA01",
                                "ticker": "NVDA",
                                "action": "purchase",
                                "amount_low": 15001,
                                "amount_high": 50000,
                                "transaction_date": "2026-12-01",
                                "disclosed_date": "2026-12-10",
                                "owner": "self",
                                "disclosure_url": "https://example.com/ptr.pdf",
                            }
                        ]
                    },
                    {"x-credits-cost": "2", "x-credits-remaining": "47"},
                )
            if path.startswith("/v1/insider/latest"):
                return (
                    {"buys": [{"ticker": "ACME", "owner": "Alice", "officer_title": "CEO", "value": 250000, "filed": "2026-12-12"}]},
                    {"x-credits-cost": "5", "x-credits-remaining": "42"},
                )
            if path.startswith("/v1/insider/AAPL"):
                return (
                    {
                        "ticker": "AAPL",
                        "filings": [
                            {
                                "owner": "Tim Cook",
                                "officer_title": "CEO",
                                "filed": "2026-12-11",
                                "url": "https://example.com/f4.xml",
                                "transactions": [{"code": "S", "shares": 1000, "price": 230.0, "value": 230000, "plan_10b5_1": True}],
                            }
                        ],
                    },
                    {"x-credits-cost": "5", "x-credits-remaining": "37"},
                )
            if path.startswith("/v1/company/AAPL"):
                return (
                    {
                        "ticker": "AAPL",
                        "company": "Apple Inc.",
                        "cik": "0000320193",
                        "sic": "Electronic Computers",
                        "exchanges": ["Nasdaq"],
                        "fiscal_year_end": "0925",
                    },
                    {"x-credits-cost": "1", "x-credits-remaining": "36"},
                )
            if path.startswith("/v1/ratios/AAPL"):
                return (
                    {
                        "ratios": {
                            "period": "2026",
                            "gross_margin": 0.46,
                            "operating_margin": 0.31,
                            "net_margin": 0.25,
                            "return_on_equity": 1.2,
                            "return_on_assets": 0.28,
                            "current_ratio": 1.1,
                            "debt_to_equity": 1.5,
                            "revenue_growth_yoy": 0.08,
                            "altman_z_double_prime": 5.2,
                            "altman_zone": "safe",
                        },
                        "per_share": {"eps_diluted": 6.5, "book_value_per_share": 4.1},
                    },
                    {"x-credits-cost": "3", "x-credits-remaining": "33"},
                )
            if path.startswith("/v1/events/AAPL"):
                return (
                    {
                        "ticker": "AAPL",
                        "company": "Apple Inc.",
                        "events": [
                            {
                                "filed": "2026-12-02",
                                "notable": True,
                                "url": "https://example.com/8k.htm",
                                "items": [{"code": "2.02", "label": "Earnings"}],
                            }
                        ],
                    },
                    {"x-credits-cost": "2", "x-credits-remaining": "31"},
                )
            if path.startswith("/v1/filings/latest"):
                return (
                    {"filings": [{"ticker": "MSFT", "company": "Microsoft", "filed": "2026-12-03", "form": "8-K", "index_url": "https://example.com/msft-8k.htm"}]},
                    {"x-credits-cost": "2", "x-credits-remaining": "29"},
                )
            raise AssertionError(f"Unexpected path: {path}")

        with patch.object(self.svc, "_edgrapi_request", side_effect=fake_request):
            summary = self.svc.get_trading_summary()
            self.assertEqual(summary["provider"], "edgrapi")
            self.assertTrue(summary["configured"])
            self.assertEqual(summary["edgrapi"]["account"]["creditsRemaining"], 49)
            self.assertEqual(calls, [("/v1/account", "edgr_mock_key_0000")])

            # Congress query hits upstream once, then cache on repeat, then upstream on force=True
            r1 = self.svc.query_edgrapi("congress")
            self.assertFalse(r1["cached"])
            self.assertEqual(r1["data"]["trades"][0]["ticker"], "NVDA")
            self.assertEqual(r1["account"]["creditsRemaining"], 47)
            r2 = self.svc.query_edgrapi("congress")
            self.assertTrue(r2["cached"])
            self.assertEqual(len([c for c in calls if c[0].startswith("/v1/congress")]), 1)
            r3 = self.svc.query_edgrapi("congress", force=True)
            self.assertFalse(r3["cached"])
            self.assertEqual(len([c for c in calls if c[0].startswith("/v1/congress")]), 2)

            # Insider market-wide & ticker
            ins_mkt = self.svc.query_edgrapi("insider")
            self.assertEqual(ins_mkt["data"]["items"][0]["ticker"], "ACME")
            ins_aapl = self.svc.query_edgrapi("insider", "aapl")
            self.assertEqual(ins_aapl["data"]["items"][0]["owner"], "Tim Cook")
            self.assertTrue(ins_aapl["data"]["items"][0]["plan10b51"])

            # Ticker profile + ratios
            tk = self.svc.query_edgrapi("ticker", "aapl")
            self.assertEqual(tk["data"]["company"]["name"], "Apple Inc.")
            self.assertEqual(tk["data"]["ratios"]["altmanZone"], "safe")
            self.assertEqual(tk["data"]["ratios"]["epsDiluted"], 6.5)
            self.assertEqual(tk["creditsCost"], 4)

            # Events ticker & market-wide
            ev_aapl = self.svc.query_edgrapi("events", "AAPL")
            self.assertTrue(ev_aapl["data"]["events"][0]["notable"])
            ev_mkt = self.svc.query_edgrapi("events")
            self.assertEqual(ev_mkt["data"]["events"][0]["ticker"], "MSFT")

            # Invalid view / missing ticker for ticker view
            with self.assertRaises(ValueError):
                self.svc.query_edgrapi("badview")
            with self.assertRaises(ValueError):
                self.svc.query_edgrapi("ticker", "")

            # Trading 212 config remains compatible
            t212 = self.svc.save_trading_config({"clear": True})
            self.assertFalse(t212["configured"])
            t212 = self.svc.save_trading_config({"provider": "trading212", "apiKey": "t212_demo_key", "mode": "demo"})
            self.assertEqual(t212["provider"], "trading212")
            self.assertEqual(t212["mode"], "demo")

    def test_trading_charts_and_watchlist_cache(self):
        from unittest.mock import patch

        calls = []

        def fake_fetch(ticker, chart_range="1mo"):
            calls.append((ticker, chart_range))
            if ticker == "BAD":
                raise RuntimeError("Chart not found for BAD")
            pts = [{"t": 1700000000000 + i * 86400000, "v": 100.0 + i} for i in range(10)]
            return {
                "ticker": ticker,
                "name": f"{ticker} Corp",
                "currency": "USD",
                "range": chart_range,
                "price": 109.0,
                "previousClose": 100.0,
                "change": 9.0,
                "changePct": 9.0,
                "high": 109.0,
                "low": 100.0,
                "points": pts,
            }

        with patch.object(self.svc, "_fetch_yahoo_chart", side_effect=fake_fetch):
            c1 = self.svc.get_trading_chart("nvda", "1mo")
            self.assertEqual(c1["ticker"], "NVDA")
            self.assertEqual(c1["changePct"], 9.0)
            c2 = self.svc.get_trading_chart("NVDA", "1mo")
            self.assertEqual(c2["price"], 109.0)
            self.assertEqual(len(calls), 1)  # served from cache

            wl = self.svc.get_trading_watchlist_charts(["NVDA", "BAD", "AAPL"], "5d")
            self.assertEqual([x["ticker"] for x in wl], ["NVDA", "AAPL"])

        # Downsampling keeps exact endpoints and respects max_points
        raw_pts = [{"t": i, "v": float(i)} for i in range(200)]
        ds = self.svc._downsample_chart_points(raw_pts, 64)
        self.assertEqual(len(ds), 64)
        self.assertEqual(ds[0], raw_pts[0])
        self.assertEqual(ds[-1], raw_pts[-1])

    def test_running_agents_grouping_report_and_migration(self):
        from unittest.mock import patch

        # Legacy "usage" slot migrates cleanly to "agents"
        order = bridge_server._norm_notch_tools_order(["overview", "usage", "vault"])
        self.assertIn("agents", order)
        self.assertNotIn("usage", order)
        self.assertEqual(order[:3], ["overview", "agents", "vault"])
        enabled = bridge_server._norm_notch_enabled_tools(["player", "usage"])
        self.assertEqual(enabled, ["player", "agents"])

        fake_procs = [
            {"pid": 100, "ppid": 1, "comm": "antigravity-app", "args": "/opt/antigravity/antigravity-app", "cpuPct": 3.0, "memoryMb": 250.0, "uptimeS": 600.0},
            {"pid": 101, "ppid": 100, "comm": "antigravity-app", "args": "/opt/antigravity/antigravity-app --type=renderer", "cpuPct": 4.0, "memoryMb": 400.0, "uptimeS": 599.0},
            {"pid": 200, "ppid": 1, "comm": "opencode", "args": "/home/u/.opencode/bin/opencode serve --service", "cpuPct": 1.2, "memoryMb": 120.0, "uptimeS": 90.0},
            {"pid": 300, "ppid": 1, "comm": "python3", "args": "python3 /home/u/.local/share/aurastage/ui/aurastage.py", "cpuPct": 5.0, "memoryMb": 80.0, "uptimeS": 900.0},
        ]
        fake_wins = [
            {"windowId": "0x123456", "pid": 100, "wmClass": "antigravity-app", "title": "Verse Notch Task"},
        ]
        with patch.object(self.svc, "_collect_agent_processes", return_value=fake_procs), \
             patch.object(self.svc, "_list_desktop_windows", return_value=fake_wins):
            agents = self.svc.get_running_agents()
            self.assertEqual(len(agents), 2)
            agy = next(a for a in agents if a["agent"] == "antigravity")
            self.assertEqual(agy["processCount"], 2)
            self.assertEqual(agy["pid"], 100)
            self.assertEqual(agy["windowId"], "0x123456")
            self.assertEqual(agy["summary"], "Verse Notch Task")
            self.assertEqual(agy["status"], "working")

            # Push live progress report and verify merge
            self.svc.report_agent({"agent": "antigravity", "status": "working", "summary": "Building AgentsTool", "progress": 75})
            merged = self.svc.get_running_agents()
            agy2 = next(a for a in merged if a["agent"] == "antigravity")
            self.assertEqual(agy2["source"], "merged")
            self.assertEqual(agy2["summary"], "Building AgentsTool")
            self.assertEqual(agy2["progress"], 75)

            # Clear reported entry
            self.svc.report_agent({"agent": "antigravity", "clear": True})
            after = self.svc.get_running_agents()
            agy3 = next(a for a in after if a["agent"] == "antigravity")
            self.assertEqual(agy3["source"], "process")

            # Focus prefers direct X11 window activation
            with patch.object(self.svc, "_activate_x11_window", return_value=True) as mock_act:
                res = self.svc.focus_agent({"windowId": "0x123456", "agent": "antigravity"})
                self.assertTrue(res["focused"])
                self.assertEqual(res["method"], "x11_window")
                mock_act.assert_called_once_with("0x123456")


if __name__ == "__main__":
    unittest.main()
