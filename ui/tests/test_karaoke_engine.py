"""Unit tests for Verse fail-safe Studio AI Karaoke engine, PipeWire routing, privacy/mixer filtering, bridge routes, and tray."""

from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import bridge_server  # noqa: E402
import karaoke_engine  # noqa: E402
import lumn_edge  # noqa: E402
import tray_sni  # noqa: E402
from notch_services import NotchServicesManager  # noqa: E402


def _make_sample_objs():
    return [
        {
            "id": 36,
            "type": "PipeWire:Interface:Metadata",
            "props": {"metadata.name": "default"},
            "metadata": [
                {"subject": 0, "key": "default.audio.sink", "value": {"name": "alsa_output.hw0"}},
                {"subject": 101, "key": "target.object", "value": "999"},  # points to karaoke sink
                {"subject": 102, "key": "target.object", "value": "55555"},  # dead serial
                {"subject": 103, "key": "target.object", "value": "52"},  # valid live hw sink
            ],
        },
        {
            "id": 52,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Audio/Sink",
                    "node.name": "alsa_output.hw0",
                    "node.description": "Built-in Speakers",
                    "object.serial": 52,
                },
            },
        },
        {
            "id": 77,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Audio/Sink",
                    "node.name": "verse_karaoke_sink",
                    "node.description": "Verse Karaoke",
                    "object.serial": 999,
                },
            },
        },
        {
            "id": 101,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Stream/Output/Audio",
                    "application.name": "Spotify",
                    "application.process.binary": "spotify",
                    "node.name": "spotify",
                },
            },
        },
        {
            "id": 104,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Stream/Output/Audio",
                    "application.name": "Antigravity",
                    "node.name": "antigravity",
                },
            },
        },
        {
            "id": 105,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Stream/Output/Audio",
                    "application.name": "Discord",
                    "node.name": "WEBRTC VoiceEngine",
                },
            },
        },
        {
            "id": 106,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Stream/Output/Audio",
                    "application.name": "Verse Karaoke Output",
                    "node.name": "verse_karaoke_output",
                },
            },
        },
        {
            "id": 107,
            "type": "PipeWire:Interface:Node",
            "info": {
                "state": "running",
                "props": {
                    "media.class": "Stream/Output/Audio",
                    "application.name": "VLC media player",
                    "application.process.binary": "vlc",
                    "node.name": "vlc",
                },
            },
        },
    ]


class KaraokeEngineTests(unittest.TestCase):
    def test_pipewire_graph_routing_denylist_and_stale_recovery(self):
        objs = _make_sample_objs()

        hw = karaoke_engine.PipeWireGraph.get_default_hw_sink(objs)
        self.assertIsNotNone(hw)
        self.assertEqual(hw["name"], "alsa_output.hw0")

        # Active MPRIS Spotify -> routes ONLY Spotify
        targets_spotify = karaoke_engine.PipeWireGraph.find_target_streams(
            objs, active_mpris_source="org.mpris.MediaPlayer2.spotify", scope="active_player"
        )
        self.assertEqual([t["id"] for t in targets_spotify], [101])

        # all_media -> excludes Antigravity, Discord, Verse Karaoke Output
        targets_all = karaoke_engine.PipeWireGraph.find_target_streams(
            objs, active_mpris_source="", scope="all_media"
        )
        self.assertEqual(sorted(t["id"] for t in targets_all), [101, 107])

        restored_ids = []
        with patch.object(karaoke_engine.PipeWireGraph, "dump_objects", return_value=objs), patch.object(
            karaoke_engine.PipeWireGraph, "restore_stream", side_effect=lambda sid: restored_ids.append(sid)
        ):
            cleared = karaoke_engine.PipeWireGraph.recover_stale_routing()

        # 101 (karaoke sink) and 102 (dead serial) cleared; 103 (live hw sink 52) untouched
        self.assertEqual(cleared, 2)
        self.assertEqual(sorted(restored_ids), [101, 102])

    def test_karaoke_manager_requires_studio_ai_when_not_installed(self):
        with tempfile.TemporaryDirectory() as tmp:
            mgr = karaoke_engine.KaraokeManager(
                config_dir=tmp,
                enable_recovery=False,
                ai_venv_dir=os.path.join(tmp, "missing-venv"),
                ai_model_path=os.path.join(tmp, "missing.onnx"),
            )
            self.assertFalse(mgr.is_ai_installed())
            with patch.object(
                karaoke_engine.PipeWireGraph, "is_supported", return_value=(True, None)
            ), patch.object(mgr, "_spawn_record") as mock_rec, patch.object(
                mgr, "_spawn_play"
            ) as mock_play:
                st = mgr.start()
            mock_rec.assert_not_called()
            mock_play.assert_not_called()
            self.assertFalse(st["enabled"])
            self.assertEqual(st["engine"], "ai")
            self.assertEqual(st["activeEngine"], "ai")
            self.assertIn("not installed", str(st["error"]).lower())

    def test_privacy_and_mixer_ignore_verse_karaoke_streams(self):
        with tempfile.TemporaryDirectory() as tmp:
            svc = NotchServicesManager(tmp, enable_clipboard_poller=False)
            fake_wpctl = """Audio
 ├─ Sinks:
 │  *   52. Built-in Audio Analog Stereo        [vol: 1.00]
 │      77. Verse Karaoke                        [vol: 1.00]
 └─ Streams:
        80. verse_karaoke_sink
             81. input_FL < monitor
        82. Spotify
             83. output_FL > Built-in Audio:playback_FL [active]
        84. Verse Karaoke Output
             85. output_FL > Built-in Audio:playback_FL [active]
Video
"""
            with patch("notch_services.shutil.which", side_effect=lambda name: "/usr/bin/wpctl" if name == "wpctl" else None), patch(
                "notch_services._run_cmd",
                side_effect=lambda args, timeout=1.0: (
                    (0, fake_wpctl.encode(), b"")
                    if args[:2] == ["wpctl", "status"]
                    else (0, b"Volume: 0.80", b"")
                ),
            ):
                priv = svc.get_privacy_status()
                self.assertFalse(priv["mic"])
                mixer = svc.list_mixer_apps()
                names = [a["name"] for a in mixer["apps"]]
                self.assertEqual(names, ["Spotify"])

    def test_bridge_karaoke_normalization_routes_and_tray_item(self):
        norm = bridge_server.normalize_motion_settings({
            "karaokeEngine": "ai",
            "karaokeVocalLevel": 140,
            "karaokeTargetScope": "all_media",
        })
        self.assertEqual(norm["karaokeEngine"], "ai")
        self.assertEqual(norm["karaokeVocalLevel"], 100)
        self.assertEqual(norm["karaokeTargetScope"], "all_media")

        bad = bridge_server.normalize_motion_settings({
            "karaokeEngine": "invalid",
            "karaokeVocalLevel": -20,
            "karaokeTargetScope": "bad",
        })
        self.assertEqual(bad["karaokeEngine"], "ai")
        self.assertEqual(bad["karaokeVocalLevel"], 0)
        self.assertEqual(bad["karaokeTargetScope"], "active_player")

        legacy_dsp = bridge_server.normalize_motion_settings({"karaokeEngine": "dsp"})
        self.assertEqual(legacy_dsp["karaokeEngine"], "ai")

        menu = tray_sni.build_sni_menu_tree({}, [], karaoke_on=True)
        k_item = next(item for item in menu if item.get("label") == "Karaoke Mode")
        self.assertEqual(k_item["action"], "toggle_karaoke")
        self.assertEqual(k_item["toggle_state"], 1)

        class DummyHandler(bridge_server.AuraStageBridgeHandler):
            def __init__(self, path, body=b""):
                self.path = path
                self.headers = {"Content-Length": str(len(body))}
                self.rfile = io.BytesIO(body)
                self.status_code = None
                self.payload = None

            def _send_json(self, status, payload):
                self.status_code = status
                self.payload = payload

        with tempfile.TemporaryDirectory() as tmp:
            svc = NotchServicesManager(tmp, enable_clipboard_poller=False)
            h_get = DummyHandler("/api/notch/karaoke/status")
            with patch.object(bridge_server, "get_notch_services", return_value=svc):
                h_get.do_GET()
            self.assertEqual(h_get.status_code, 200)
            self.assertEqual(h_get.payload["karaoke"]["engine"], "ai")
            self.assertEqual(h_get.payload["karaoke"]["activeEngine"], "ai")
            self.assertFalse(h_get.payload["karaoke"]["enabled"])

    @unittest.skipUnless(sys.platform == "linux", "PR_SET_PDEATHSIG is Linux-only")
    def test_spawner_pdeathsig_survives_short_lived_caller_thread(self):
        with tempfile.TemporaryDirectory() as tmp:
            mgr = karaoke_engine.KaraokeManager(config_dir=tmp, enable_recovery=False)
            holder = {}

            def _short_lived_caller():
                holder["proc"] = mgr._spawner.popen(
                    [sys.executable, "-c", "import time; time.sleep(10)"],
                    preexec_fn=karaoke_engine._set_pdeathsig,
                )

            t = threading.Thread(target=_short_lived_caller)
            t.start()
            t.join(timeout=2.0)
            self.assertFalse(t.is_alive())
            proc = holder["proc"]
            try:
                time.sleep(0.4)
                self.assertIsNone(
                    proc.poll(),
                    "Child spawned with PR_SET_PDEATHSIG died when caller thread exited",
                )
            finally:
                mgr._kill_proc(proc)
            self.assertIsNotNone(proc.poll())

    def test_pipewire_dump_multi_doc_and_restore_uses_double_dash(self):
        multi_doc = b'[{"id": 1, "v": 1}]\n[{"id": 2, "v": 2}]'
        with patch.object(karaoke_engine, "_run_cmd", return_value=(0, multi_doc, b"")):
            objs = karaoke_engine.PipeWireGraph.dump_objects()
        self.assertEqual(objs, [{"id": 1, "v": 1}, {"id": 2, "v": 2}])

        calls = []

        def _fake_cmd(args, timeout=1.0):
            calls.append(args)
            return 0, b"", b""

        with patch.object(karaoke_engine, "_run_cmd", side_effect=_fake_cmd):
            karaoke_engine.PipeWireGraph.restore_stream(71)
        self.assertEqual(
            calls,
            [
                ["pw-metadata", "-n", "default", "--", "71", "target.object", "-1"],
                ["pw-metadata", "-n", "default", "-d", "71", "target.object"],
            ],
        )

    def test_mpris_chromium_matches_brave_stream(self):
        objs = _make_sample_objs() + [
            {
                "id": 108,
                "type": "PipeWire:Interface:Node",
                "info": {
                    "state": "running",
                    "props": {
                        "media.class": "Stream/Output/Audio",
                        "application.name": "Brave",
                        "node.name": "Brave",
                    },
                },
            }
        ]
        targets = karaoke_engine.PipeWireGraph.find_target_streams(
            objs,
            active_mpris_source="org.mpris.MediaPlayer2.chromium.instance999",
            scope="active_player",
        )
        self.assertEqual([t["id"] for t in targets], [108])

    def _make_fake_ort(self, pred_value=0.0):
        import types

        captured = {"preload_called": 0, "providers": None, "sess_opts": None, "run_calls": 0}

        class FakeSessionOptions:
            def __init__(self):
                self.graph_optimization_level = None
                self.enable_cpu_mem_arena = True
                self.enable_mem_pattern = True
                self.intra_op_num_threads = 0
                self.inter_op_num_threads = 0

        class FakeTensorMeta:
            def __init__(self, name, shape):
                self.name = name
                self.shape = shape

        class FakeSession:
            def __init__(self, model_path, sess_options=None, providers=None):
                captured["model_path"] = model_path
                captured["sess_opts"] = sess_options
                captured["providers"] = list(providers or [])
                self._providers = list(providers or ["CPUExecutionProvider"])

            def get_providers(self):
                return self._providers

            def get_inputs(self):
                return [FakeTensorMeta("input", [1, 4, 2048, 256])]

            def get_outputs(self):
                return [FakeTensorMeta("output", [1, 4, 2048, 256])]

            def run(self, _out_names, feed):
                captured["run_calls"] += 1
                inp = feed["input"]
                out = np.full_like(inp, pred_value, dtype=np.float32)
                return [out]

        mod = types.ModuleType("onnxruntime")
        mod.SessionOptions = FakeSessionOptions
        mod.GraphOptimizationLevel = types.SimpleNamespace(ORT_ENABLE_ALL=99)
        mod.InferenceSession = FakeSession
        mod.get_available_providers = lambda: ["CUDAExecutionProvider", "CPUExecutionProvider"]

        def _preload():
            captured["preload_called"] += 1

        mod.preload_dlls = _preload
        return mod, captured

    def test_cpu_session_options_no_preload_dlls(self):
        fake_ort, captured = self._make_fake_ort()
        with patch.dict(sys.modules, {"onnxruntime": fake_ort}):
            proc = karaoke_engine.MdxOnnxStreamingProcessor(
                model_path="dummy.onnx",
                n_fft=6144,
                dim_f=2048,
                dim_t=256,
                hop=1024,
                compensate=1.035,
                step_hops=55,
                lookahead_hops=8,
                primary_stem="Vocals",
                device="cpu",
            )
        self.assertEqual(proc.device, "cpu")
        self.assertEqual(proc.primary_stem, "Vocals")
        self.assertEqual(proc.n_fft, 6144)
        self.assertEqual(proc.dim_f, 2048)
        self.assertEqual(captured["preload_called"], 0)
        self.assertEqual(captured["providers"], ["CPUExecutionProvider"])
        self.assertFalse(captured["sess_opts"].enable_cpu_mem_arena)
        self.assertFalse(captured["sess_opts"].enable_mem_pattern)
        self.assertEqual(captured["sess_opts"].inter_op_num_threads, 1)
        self.assertGreaterEqual(captured["sess_opts"].intra_op_num_threads, 2)
        self.assertLessEqual(captured["sess_opts"].intra_op_num_threads, 4)

    def test_primary_stem_vocals_subtraction_and_set_step_hops(self):
        fake_ort, _ = self._make_fake_ort()
        with patch.dict(sys.modules, {"onnxruntime": fake_ort}):
            proc = karaoke_engine.MdxOnnxStreamingProcessor(
                model_path="dummy.onnx",
                n_fft=6144,
                dim_f=2048,
                dim_t=256,
                hop=1024,
                compensate=1.035,
                step_hops=55,
                lookahead_hops=8,
                primary_stem="Vocals",
                device="cpu",
            )
            # Clamp lower and upper bounds cleanly
            self.assertEqual(proc.set_step_hops(4), 16)
            self.assertEqual(proc.step_samples, 16 * 1024)
            self.assertEqual(proc.xfade_samples, min(2048, proc.step_samples // 4))
            self.assertEqual(proc.set_step_hops(999), 256 - 2 * 8 - 8)
            self.assertEqual(proc.set_step_hops(55), 55)

            # Force known vocal prediction = 0.25 * dry_ctx, verify inst = dry - 0.25 * compensate * dry
            t = np.arange(proc.step_samples, dtype=np.float32)
            tone = 0.4 * np.sin(2.0 * np.pi * 440.0 * t / karaoke_engine.SAMPLE_RATE)
            stereo = np.stack([tone, tone], axis=1).astype(np.float32)
            # Push 2 steps so the output slice aligns inside the populated ring
            with patch.object(proc, "_istft_unpack", side_effect=lambda _p: proc.ring * 0.25):
                # Warm ring using 3 pushes (lookahead + n_fft//2 tail fits inside step 1..3)
                proc.process_step(stereo, vocal_level=0.0)
                proc.process_step(stereo, vocal_level=0.0)
                out_inst, _ = proc.process_step(stereo, vocal_level=0.0)

            pad_tail = proc.n_fft // 2
            end_idx = proc.ctx_samples - pad_tail - proc.lookahead_samples
            start_idx = end_idx - proc.step_samples
            expected_dry = proc.ring[start_idx:end_idx]
            expected_inst = expected_dry * (1.0 - 0.25 * 1.035)
            # Compare interior (after crossfade region)
            np.testing.assert_allclose(
                out_inst[proc.xfade_samples :],
                expected_inst[proc.xfade_samples :],
                atol=1e-5,
            )

    def test_silence_skip_bypasses_session_run_after_two_silent_steps(self):
        fake_ort, captured = self._make_fake_ort()
        with patch.dict(sys.modules, {"onnxruntime": fake_ort}):
            proc = karaoke_engine.MdxOnnxStreamingProcessor(
                model_path="dummy.onnx",
                n_fft=6144,
                dim_f=2048,
                dim_t=256,
                hop=1024,
                compensate=1.035,
                step_hops=55,
                lookahead_hops=8,
                primary_stem="Vocals",
                device="cpu",
            )
        silent = np.zeros((proc.step_samples, 2), dtype=np.float32)
        loud = np.full((proc.step_samples, 2), 0.1, dtype=np.float32)

        # Warmup override forces session.run even on silence
        proc.process_step(silent, allow_silence_skip=False)
        self.assertEqual(captured["run_calls"], 1)
        proc.reset()
        captured["run_calls"] = 0

        # Step 1 silent: flushes tail (runs session.run)
        proc.process_step(silent)
        self.assertEqual(captured["run_calls"], 1)
        # Step 2 & 3 silent: skipped, outputs zeros
        out2, dt2 = proc.process_step(silent)
        out3, dt3 = proc.process_step(silent)
        self.assertEqual(captured["run_calls"], 1)
        self.assertEqual(dt2, 0.0)
        self.assertEqual(dt3, 0.0)
        self.assertEqual(float(np.max(np.abs(out2))), 0.0)
        self.assertEqual(float(np.max(np.abs(out3))), 0.0)
        # Loud step resumes inference immediately
        proc.process_step(loud)
        self.assertEqual(captured["run_calls"], 2)

    def test_karaoke_profile_normalization_and_status_fields(self):
        self.assertEqual(bridge_server.normalize_motion_settings({})["karaokeProfile"], "cpu")
        self.assertEqual(
            bridge_server.normalize_motion_settings({"karaokeProfile": "gpu"})["karaokeProfile"],
            "gpu",
        )
        self.assertEqual(
            bridge_server.normalize_motion_settings({"karaokeProfile": "tpu"})["karaokeProfile"],
            "cpu",
        )

        with tempfile.TemporaryDirectory() as tmp:
            mgr = karaoke_engine.KaraokeManager(
                config_dir=tmp,
                enable_recovery=False,
                ai_venv_dir=os.path.join(tmp, "missing-venv"),
                ai_model_path=os.path.join(tmp, "missing-cpu.onnx"),
                profile="gpu",
            )
            with patch.object(
                karaoke_engine.PipeWireGraph, "is_supported", return_value=(True, None)
            ), patch.object(mgr, "is_profile_installed", return_value=False), patch.object(
                mgr, "_spawn_record"
            ) as mock_rec:
                st = mgr.start()
            mock_rec.assert_not_called()
            self.assertFalse(st["enabled"])
            self.assertEqual(st["profile"], "gpu")
            for key in ("cpuInstalled", "gpuInstalled", "gpuAvailable", "memoryMb", "peakMemoryMb"):
                self.assertIn(key, st)
            self.assertIn("not installed", str(st["error"]).lower())

    def test_read_proc_memory_mb_and_cpu_step_selection(self):
        if sys.platform == "linux":
            rss_mb, hwm_mb = karaoke_engine._read_proc_memory_mb(os.getpid())
            self.assertIsNotNone(rss_mb)
            self.assertGreater(rss_mb, 0)
            self.assertIsNotNone(hwm_mb)
            self.assertGreaterEqual(hwm_mb, rss_mb)
        self.assertEqual(karaoke_engine._read_proc_memory_mb(None), (None, None))
        self.assertEqual(karaoke_engine._read_proc_memory_mb(99999999), (None, None))

        # 0.8735s steady infer @ 44100/1024 -> 1.40*0.8735=1.223s -> 55 hops (1.277s >= 1.223s)
        self.assertEqual(karaoke_engine._select_cpu_step_hops(0.8735, 1024, 256, 8), 55)
        # Fast CPU -> smallest candidate (48)
        self.assertEqual(karaoke_engine._select_cpu_step_hops(0.4, 1024, 256, 8), 48)
        # Very slow CPU -> capped at max candidate (112)
        self.assertEqual(karaoke_engine._select_cpu_step_hops(5.0, 1024, 256, 8), 112)

    def test_bridge_beat_cache_invalidation_and_edge_alpha_quantize(self):
        calls = {"beat": 0}

        class FakeBeatIpc:
            def get_beat(self):
                calls["beat"] += 1
                return {"beat_env": float(calls["beat"]) / 10.0}

        bridge_server.invalidate_ipc_caches()
        ipc = FakeBeatIpc()
        b1 = bridge_server._get_beat_cached(ipc)
        b2 = bridge_server._get_beat_cached(ipc)
        self.assertEqual(calls["beat"], 1)
        self.assertEqual(b1, b2)
        bridge_server.invalidate_ipc_caches()
        b3 = bridge_server._get_beat_cached(ipc)
        self.assertEqual(calls["beat"], 2)
        self.assertNotEqual(b1, b3)

        self.assertEqual(lumn_edge.quantize_edge_alpha(0.002), 0.0)
        self.assertEqual(lumn_edge.quantize_edge_alpha(0.50), lumn_edge.quantize_edge_alpha(0.51))
        self.assertNotEqual(lumn_edge.quantize_edge_alpha(0.50), lumn_edge.quantize_edge_alpha(0.54))


if __name__ == "__main__":
    unittest.main()
