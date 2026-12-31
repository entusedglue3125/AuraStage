"""
Verse Fail-Safe Studio AI Karaoke Engine (Linux PipeWire First, CPU-First Low-RAM).

Provides:
1. MdxOnnxStreamingProcessor — Local ONNX Runtime streaming vocal remover.
   - Default CPU profile ("cpu"): UVR_MDXNET_1_9703.onnx (28.3 MB, N_FFT=6144, DIM_F=2048,
     DIM_T=256, HOP=1024, COMPENSATE=1.035, primary_stem="Vocals", 0 VRAM, ~194 MB steady /
     649-691 MB peak RAM, ~1483 ms latency on 4T CPU, 40.67 dB vocal reduction, 27.95 dB SDR).
   - Optional GPU profile ("gpu"): UVR-MDX-NET-Inst_HQ_3.onnx (63.7 MB, CUDA preferred).
2. PipeWireGraph — Safe PipeWire/WirePlumber node discovery, denylisted stream routing,
   hardware default-sink tracking, and stale-route cleanup (never uses pactl or set-default).
3. KaraokeManager — Thread-safe supervisor enforcing all fail-safe invariants,
   PR_SET_PDEATHSIG(SIGKILL) helper binding, and automatic clean stop/restore on AI failure.

CLI Worker Mode:
  python3 ui/karaoke_engine.py --ai-worker --model <path.onnx> --control-file <path.json>
"""

from __future__ import annotations

import argparse
import atexit
import ctypes
import json
import os
import queue
import re
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

try:
    import numpy as np
except Exception:  # pragma: no cover - numpy is standard on desktop Linux
    np = None  # type: ignore


KARAOKE_SINK_NAME = "verse_karaoke_sink"
KARAOKE_SINK_DESC = "Verse Karaoke"
KARAOKE_OUTPUT_NAME = "verse_karaoke_output"
SAMPLE_RATE = 44100
CHANNELS = 2
FRAME_BYTES = CHANNELS * 4  # stereo float32

# Audio pump chunk size (frames per unbuffered pipe read; 2048 ≈ 46 ms cuts GIL wakeups 4x)
PUMP_CHUNK_FRAMES = 2048

DEFAULT_KARAOKE_PROFILE = "cpu"
CPU_STEP_CANDIDATES: Tuple[int, ...] = (48, 55, 64, 80, 96, 112)

KARAOKE_MODELS: Dict[str, Dict[str, Any]] = {
    "cpu": {
        "filename": "UVR_MDXNET_1_9703.onnx",
        "url": (
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
            "source-separation-models/UVR_MDXNET_1_9703.onnx"
        ),
        # NOTE: sherpa-onnx's copy embeds wrong n_fft='4096' metadata; always pass 6144 explicitly.
        "n_fft": 6144,
        "dim_f": 2048,
        "dim_t": 256,
        "hop": 1024,
        "compensate": 1.035,
        "primary_stem": "Vocals",
        "step_hops": 55,
        "lookahead_hops": 8,
        "min_bytes": 20 * 1024 * 1024,
        "size_label": "~28 MB",
    },
    "gpu": {
        "filename": "UVR-MDX-NET-Inst_HQ_3.onnx",
        "url": (
            "https://github.com/TRvlvr/model_repo/releases/download/"
            "all_public_uvr_models/UVR-MDX-NET-Inst_HQ_3.onnx"
        ),
        "n_fft": 6144,
        "dim_f": 3072,
        "dim_t": 256,
        "hop": 1024,
        "compensate": 1.033,
        "primary_stem": "Instrumental",
        "step_hops": 24,
        "lookahead_hops": 8,
        "min_bytes": 50 * 1024 * 1024,
        "size_label": "~67 MB",
    },
}

# Default (CPU-first) Studio AI parameters
_DEFAULT_SPEC = KARAOKE_MODELS[DEFAULT_KARAOKE_PROFILE]
AI_MODEL_FILENAME = _DEFAULT_SPEC["filename"]
AI_MODEL_URL = _DEFAULT_SPEC["url"]
AI_N_FFT = _DEFAULT_SPEC["n_fft"]
AI_DIM_F = _DEFAULT_SPEC["dim_f"]
AI_DIM_T = _DEFAULT_SPEC["dim_t"]
AI_HOP = _DEFAULT_SPEC["hop"]
AI_COMPENSATE = _DEFAULT_SPEC["compensate"]
AI_PRIMARY_STEM = _DEFAULT_SPEC["primary_stem"]
AI_STEP_HOPS = _DEFAULT_SPEC["step_hops"]
AI_LOOKAHEAD_HOPS = _DEFAULT_SPEC["lookahead_hops"]
AI_LATENCY_MS = int(round(((AI_STEP_HOPS + AI_LOOKAHEAD_HOPS) * AI_HOP / SAMPLE_RATE) * 1000)) + 20
AI_STEP_BUDGET_S = (AI_STEP_HOPS * AI_HOP / SAMPLE_RATE) * 0.97
AI_EXIT_SLOW = 42
AI_MIN_MODEL_BYTES = _DEFAULT_SPEC["min_bytes"]

DEFAULT_DATA_DIR = os.path.expanduser("~/.local/share/aurastage")
AI_VENV_DIR = os.path.join(DEFAULT_DATA_DIR, "karaoke-venv")
AI_MODEL_DIR = os.path.join(DEFAULT_DATA_DIR, "models", "karaoke")
AI_MODEL_PATH = os.path.join(AI_MODEL_DIR, AI_MODEL_FILENAME)


def _normalize_profile(profile: Optional[str]) -> str:
    return "gpu" if str(profile or "").strip().lower() == "gpu" else "cpu"


_GPU_CACHE_LOCK = threading.Lock()
_NVIDIA_GPU_AVAILABLE: Optional[bool] = None


def _detect_nvidia_gpu() -> bool:
    """Detect presence of an NVIDIA GPU without importing CUDA or loading drivers."""
    global _NVIDIA_GPU_AVAILABLE
    with _GPU_CACHE_LOCK:
        if _NVIDIA_GPU_AVAILABLE is not None:
            return _NVIDIA_GPU_AVAILABLE
        detected = False
        if sys.platform.startswith("linux") and os.path.exists("/dev/nvidia0"):
            detected = True
        else:
            smi = shutil.which("nvidia-smi")
            if smi:
                try:
                    rc = subprocess.run(
                        [smi, "-L"],
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=1.0,
                        check=False,
                    ).returncode
                    detected = rc == 0
                except Exception:
                    detected = False
        _NVIDIA_GPU_AVAILABLE = detected
        return detected


def _read_proc_memory_mb(pid: Optional[int]) -> Tuple[Optional[int], Optional[int]]:
    """Parse VmRSS and VmHWM (in MB) from /proc/<pid>/status on Linux."""
    if not pid or pid <= 0 or not sys.platform.startswith("linux"):
        return None, None
    status_path = f"/proc/{int(pid)}/status"
    rss_kb: Optional[int] = None
    hwm_kb: Optional[int] = None
    try:
        with open(status_path, "r", encoding="utf-8") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    parts = line.split()
                    if len(parts) >= 2 and parts[1].isdigit():
                        rss_kb = int(parts[1])
                elif line.startswith("VmHWM:"):
                    parts = line.split()
                    if len(parts) >= 2 and parts[1].isdigit():
                        hwm_kb = int(parts[1])
                if rss_kb is not None and hwm_kb is not None:
                    break
    except OSError:
        return None, None
    rss_mb = int(round(rss_kb / 1024.0)) if rss_kb is not None else None
    hwm_mb = int(round(hwm_kb / 1024.0)) if hwm_kb is not None else None
    return rss_mb, hwm_mb

STREAM_DENYLIST: Tuple[str, ...] = (
    "verse_karaoke",
    "verse karaoke",
    "aurastage",
    "antigravity",
    "discord",
    "zoom",
    "teams",
    "slack",
    "skype",
    "telegram",
    "webrtc",
    "speech-dispatcher",
    "orca",
    "gnome-shell",
    "pipewire",
    "wireplumber",
    "canberra",
    "pavucontrol",
)

KNOWN_MEDIA_TOKENS: Tuple[str, ...] = (
    "spotify",
    "brave",
    "chromium",
    "chrome",
    "firefox",
    "vlc",
    "rhythmbox",
    "cider",
    "tidal",
    "mpv",
    "elisa",
    "amberol",
    "lollypop",
    "strawberry",
    "audacious",
    "celluloid",
    "totem",
    "music",
    "youtube",
    "netflix",
    "apple music",
)

WINDOWS_UNSUPPORTED_MSG = (
    "Live system vocal removal requires Linux PipeWire "
    "(Windows WASAPI requires a virtual audio cable such as VB-Cable)."
)

_PR_SET_PDEATHSIG = 1


def _set_pdeathsig() -> None:
    """Ask the Linux kernel to SIGKILL helper subprocesses if Verse dies (even via SIGKILL)."""
    if not sys.platform.startswith("linux"):
        return
    try:
        libc = ctypes.CDLL("libc.so.6")
        libc.prctl(_PR_SET_PDEATHSIG, signal.SIGKILL, 0, 0, 0)
    except Exception:
        pass


class _SubprocessSpawner:
    """
    Runs all Popen(..., preexec_fn=_set_pdeathsig) calls on one immortal daemon thread.

    On Linux, prctl(PR_SET_PDEATHSIG, SIGKILL) binds to the *creating OS thread*
    (task_struct), not the parent process. Spawning from short-lived HTTP request
    threads causes the kernel to immediately SIGKILL pw-record/pw-play/--ai-worker
    when the request thread exits.
    """

    def __init__(self) -> None:
        self._req_q: "queue.Queue[Tuple[Tuple[Any, ...], Dict[str, Any], threading.Event, Dict[str, Any]]]" = (
            queue.Queue()
        )
        self._thread = threading.Thread(
            target=self._loop,
            daemon=True,
            name="VerseKaraokeSpawner",
        )
        self._thread.start()

    def _loop(self) -> None:
        while True:
            args, kwargs, done, box = self._req_q.get()
            try:
                box["proc"] = subprocess.Popen(*args, **kwargs)
            except BaseException as exc:
                box["exc"] = exc
            finally:
                done.set()

    def popen(self, *args: Any, **kwargs: Any) -> subprocess.Popen[bytes]:
        if threading.current_thread() is self._thread:
            return subprocess.Popen(*args, **kwargs)
        done = threading.Event()
        box: Dict[str, Any] = {}
        self._req_q.put((args, kwargs, done, box))
        done.wait()
        if "exc" in box:
            raise box["exc"]
        return box["proc"]


def _read_exact(stream: Any, n_bytes: int, stop_event: threading.Event) -> bytes:
    """Read up to n_bytes from an unbuffered binary pipe, handling short reads cleanly."""
    if stream is None or n_bytes <= 0:
        return b""
    buf = bytearray()
    while len(buf) < n_bytes and not stop_event.is_set():
        chunk = stream.read(n_bytes - len(buf))
        if not chunk:
            break
        buf.extend(chunk)
    return bytes(buf)


def _write_fd_all(fd: int, data: bytes) -> None:
    """Write all bytes to a file descriptor, handling short writes cleanly."""
    view = memoryview(data)
    written = 0
    total = len(data)
    while written < total:
        n = os.write(fd, view[written:])
        if n <= 0:
            raise BrokenPipeError("Pipe write returned 0 bytes")
        written += n


def _write_all(proc: Optional[subprocess.Popen[bytes]], data: bytes) -> bool:
    """Write all bytes to proc.stdin safely for unbuffered bufsize=0 pipes."""
    if not data or proc is None or proc.stdin is None or proc.poll() is not None:
        return False
    try:
        _write_fd_all(proc.stdin.fileno(), data)
        return True
    except Exception:
        return False


def _soft_limit_np(x: Any) -> Any:
    """Smooth soft limiter above 0.95 to prevent hard clipping."""
    abs_x = np.abs(x)
    over = abs_x > 0.95
    if not np.any(over):
        return x
    out = x.copy()
    out[over] = np.sign(x[over]) * (0.95 + 0.05 * np.tanh((abs_x[over] - 0.95) / 0.05))
    return out


class MdxOnnxStreamingProcessor:
    """
    Streaming MDX-Net ONNX vocal remover (CPU-first Vocals-subtraction & GPU Instrumental).

    Maintains a rolling stereo window with lookahead and crossfades consecutive
    step outputs to produce seamless real-time instrumental audio.
    """

    def __init__(
        self,
        model_path: str = AI_MODEL_PATH,
        n_fft: int = AI_N_FFT,
        dim_f: int = AI_DIM_F,
        dim_t: int = AI_DIM_T,
        hop: int = AI_HOP,
        compensate: float = AI_COMPENSATE,
        step_hops: int = AI_STEP_HOPS,
        lookahead_hops: int = AI_LOOKAHEAD_HOPS,
        primary_stem: str = AI_PRIMARY_STEM,
        device: str = DEFAULT_KARAOKE_PROFILE,
    ) -> None:
        if np is None:
            raise RuntimeError("NumPy is required for Studio AI inference")
        import onnxruntime as ort  # type: ignore

        self.device = _normalize_profile(device)
        self.primary_stem = "Vocals" if str(primary_stem).strip().lower() == "vocals" else "Instrumental"

        sess_opts = ort.SessionOptions()
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        if self.device == "cpu":
            # Never preload CUDA/cuDNN libraries in CPU mode (keeps VRAM at 0 MiB & RAM low).
            providers: List[str] = ["CPUExecutionProvider"]
            sess_opts.enable_cpu_mem_arena = False
            sess_opts.enable_mem_pattern = False
            sess_opts.intra_op_num_threads = min(4, max(2, (os.cpu_count() or 4) // 2))
            sess_opts.inter_op_num_threads = 1
        else:
            if hasattr(ort, "preload_dlls"):
                try:
                    ort.preload_dlls()
                except Exception:
                    pass
            available = ort.get_available_providers()
            providers = []
            if "CUDAExecutionProvider" in available:
                providers.append("CUDAExecutionProvider")
            providers.append("CPUExecutionProvider")

        self.session = ort.InferenceSession(model_path, sess_options=sess_opts, providers=providers)
        active_providers = self.session.get_providers()
        self.provider = active_providers[0] if active_providers else "CPUExecutionProvider"

        inp = self.session.get_inputs()[0]
        out = self.session.get_outputs()[0]
        self.input_name = inp.name
        self.output_name = out.name

        # Read model dimensions when static (never read n_fft from custom_metadata_map).
        shape = inp.shape
        if len(shape) == 4:
            if isinstance(shape[2], int) and shape[2] > 0:
                dim_f = shape[2]
            if isinstance(shape[3], int) and shape[3] > 0:
                dim_t = shape[3]

        self.n_fft = int(n_fft)
        self.dim_f = int(dim_f)
        self.dim_t = int(dim_t)
        self.hop = int(hop)
        self.compensate = float(compensate)
        self.lookahead_hops = int(lookahead_hops)
        self.lookahead_samples = self.lookahead_hops * self.hop
        self.ctx_samples = (self.dim_t - 1) * self.hop + self.n_fft
        self.n_bins_full = self.n_fft // 2 + 1

        # Periodic Hann window matching PyTorch torch.hann_window(n_fft, periodic=True)
        n = np.arange(self.n_fft, dtype=np.float32)
        self.win = (0.5 - 0.5 * np.cos(2.0 * np.pi * n / self.n_fft)).astype(np.float32)
        self.win_sq = (self.win * self.win).astype(np.float32)

        self.ring = np.zeros((self.ctx_samples, 2), dtype=np.float32)
        self._silent_streak = 0
        self.set_step_hops(step_hops)

    def set_step_hops(self, step_hops: int) -> int:
        """Clamp step size safely to model context, rebuild crossfade buffers, and reset state."""
        max_step = max(16, self.dim_t - 2 * self.lookahead_hops - 8)
        clamped = max(16, min(max_step, int(step_hops)))
        self.step_hops = clamped
        self.step_samples = self.step_hops * self.hop
        self.xfade_samples = min(2048, max(1, self.step_samples // 4))
        self.prev_tail = np.zeros((self.xfade_samples, 2), dtype=np.float32)
        self.fade_in = np.linspace(0.0, 1.0, self.xfade_samples, dtype=np.float32)[:, None]
        self.fade_out = 1.0 - self.fade_in
        self.reset()
        return clamped

    def reset(self) -> None:
        """Clear rolling context, crossfade tail, and silence-skip counter."""
        self.ring.fill(0.0)
        self.prev_tail.fill(0.0)
        self.have_prev = False
        self._silent_streak = 0

    def _stft_pack(self, buf: Any) -> Any:
        # buf shape: (ctx_samples, 2) -> (1, 4, dim_f, dim_t)
        # Build (dim_t, n_fft) framed matrix per channel via stride tricks
        l_ch = buf[:, 0]
        r_ch = buf[:, 1]
        s0 = l_ch.strides[0]
        l_frames = np.lib.stride_tricks.as_strided(
            l_ch, shape=(self.dim_t, self.n_fft), strides=(self.hop * s0, s0)
        )
        r_frames = np.lib.stride_tricks.as_strided(
            r_ch, shape=(self.dim_t, self.n_fft), strides=(self.hop * s0, s0)
        )
        l_spec = np.fft.rfft(l_frames * self.win[None, :], axis=1)[:, : self.dim_f].T
        r_spec = np.fft.rfft(r_frames * self.win[None, :], axis=1)[:, : self.dim_f].T

        packed = np.empty((1, 4, self.dim_f, self.dim_t), dtype=np.float32)
        packed[0, 0] = l_spec.real
        packed[0, 1] = l_spec.imag
        packed[0, 2] = r_spec.real
        packed[0, 3] = r_spec.imag
        return packed

    def _istft_unpack(self, spec: Any) -> Any:
        # spec shape: (1, 4, dim_f, dim_t) -> (ctx_samples, 2)
        l_full = np.zeros((self.dim_t, self.n_bins_full), dtype=np.complex64)
        r_full = np.zeros((self.dim_t, self.n_bins_full), dtype=np.complex64)
        l_full[:, : self.dim_f] = (spec[0, 0] + 1j * spec[0, 1]).T
        r_full[:, : self.dim_f] = (spec[0, 2] + 1j * spec[0, 3]).T

        l_frames = np.fft.irfft(l_full, n=self.n_fft, axis=1).astype(np.float32) * self.win[None, :]
        r_frames = np.fft.irfft(r_full, n=self.n_fft, axis=1).astype(np.float32) * self.win[None, :]

        out_l = np.zeros(self.ctx_samples, dtype=np.float32)
        out_r = np.zeros(self.ctx_samples, dtype=np.float32)
        norm = np.zeros(self.ctx_samples, dtype=np.float32)
        for t in range(self.dim_t):
            st = t * self.hop
            ed = st + self.n_fft
            out_l[st:ed] += l_frames[t]
            out_r[st:ed] += r_frames[t]
            norm[st:ed] += self.win_sq
        norm = np.maximum(norm, 1e-8)
        return np.stack([out_l / norm, out_r / norm], axis=1)

    def process_step(
        self,
        new_stereo: Any,
        vocal_level: float = 0.0,
        allow_silence_skip: bool = True,
    ) -> Tuple[Any, float]:
        """Push exactly `step_samples` stereo frames; returns (output_chunk, infer_seconds)."""
        x = np.asarray(new_stereo, dtype=np.float32)
        if x.shape != (self.step_samples, 2):
            raise ValueError(f"Expected ({self.step_samples}, 2), got {x.shape}")

        rms = float(np.sqrt(np.mean(x * x)))
        if rms < 1e-4:
            self._silent_streak += 1
        else:
            self._silent_streak = 0

        self.ring[: -self.step_samples] = self.ring[self.step_samples :]
        self.ring[-self.step_samples :] = x

        if allow_silence_skip and self._silent_streak >= 2:
            self.prev_tail.fill(0.0)
            self.have_prev = False
            return np.zeros((self.step_samples, 2), dtype=np.float32), 0.0

        t0 = time.monotonic()
        packed = self._stft_pack(self.ring)
        pred = self.session.run([self.output_name], {self.input_name: packed})[0]
        infer_s = time.monotonic() - t0

        pred_full = self._istft_unpack(pred)

        # Take window ending `lookahead_samples + n_fft//2` before right edge for edge stability
        pad_tail = self.n_fft // 2
        end_idx = self.ctx_samples - pad_tail - self.lookahead_samples
        start_idx = end_idx - self.step_samples
        pred_slice = pred_full[start_idx : end_idx + self.xfade_samples]
        dry_slice = self.ring[start_idx : end_idx + self.xfade_samples]

        if self.primary_stem == "Vocals":
            # Subtract predicted vocals so >14.7 kHz (above dim_f=2048) stays 100% intact from dry_slice
            inst_slice = dry_slice - pred_slice * self.compensate
        else:
            inst_slice = pred_slice * self.compensate

        vl = max(0.0, min(1.0, float(vocal_level)))
        blended = inst_slice + vl * (dry_slice - inst_slice)
        out = blended[: self.step_samples].copy()
        if self.have_prev:
            out[: self.xfade_samples] = (
                self.prev_tail * self.fade_out + out[: self.xfade_samples] * self.fade_in
            )
        self.prev_tail = blended[self.step_samples : self.step_samples + self.xfade_samples].copy()
        self.have_prev = True
        return _soft_limit_np(out), infer_s


def _run_cmd(args: List[str], timeout: float = 1.5) -> Tuple[int, bytes, bytes]:
    try:
        proc = subprocess.run(
            args,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except Exception as exc:
        return 1, b"", str(exc).encode("utf-8", errors="ignore")


def _extract_mpris_tokens(mpris_source: str) -> List[str]:
    if not mpris_source:
        return []
    raw = mpris_source.strip().lower()
    if raw.startswith("org.mpris.mediaplayer2."):
        raw = raw[len("org.mpris.mediaplayer2.") :]
    ignore = {"instance", "media", "player", "org", "mpris", "www", "desktop", "app"}
    tokens: List[str] = []
    for part in re.split(r"[.\-_/:\s]+", raw):
        if not part or part.isdigit() or part.startswith("instance") or part in ignore:
            continue
        if len(part) >= 3 and part not in tokens:
            tokens.append(part)
    # Chrome/Chromium browser aliases (e.g. Brave exposes chromium on MPRIS)
    if "chrome" in tokens and "chromium" not in tokens:
        tokens.append("chromium")
    if "chromium" in tokens:
        for alias in ("chrome", "brave", "vivaldi", "msedge", "opera"):
            if alias not in tokens:
                tokens.append(alias)
    return tokens


def _stream_blob(props: Dict[str, Any]) -> str:
    parts = [
        str(props.get("application.name") or ""),
        str(props.get("application.process.binary") or ""),
        str(props.get("node.name") or ""),
        str(props.get("node.description") or ""),
        str(props.get("media.name") or ""),
    ]
    return " ".join(parts).lower()


def _is_denylisted(props: Dict[str, Any]) -> bool:
    blob = _stream_blob(props)
    return any(tok in blob for tok in STREAM_DENYLIST)


def _node_label(props: Dict[str, Any], node_id: int) -> str:
    return (
        str(props.get("application.name") or "").strip()
        or str(props.get("node.description") or "").strip()
        or str(props.get("node.name") or "").strip()
        or f"Stream {node_id}"
    )[:48]


class PipeWireGraph:
    """Safe PipeWire/WirePlumber routing helper using pw-dump and pw-metadata only."""

    _support_cache: Optional[Tuple[float, str, bool, Tuple[bool, str]]] = None
    _support_ttl_s: float = 10.0

    @classmethod
    def clear_support_cache(cls) -> None:
        cls._support_cache = None

    @classmethod
    def is_supported(cls) -> Tuple[bool, str]:
        now = time.monotonic()
        has_np = np is not None
        cached = cls._support_cache
        if (
            cached is not None
            and (now - cached[0]) < cls._support_ttl_s
            and cached[1] == sys.platform
            and cached[2] == has_np
        ):
            return cached[3]

        if not sys.platform.startswith("linux"):
            res = (False, WINDOWS_UNSUPPORTED_MSG)
        elif not has_np:
            res = (False, "NumPy is required for Karaoke vocal removal on Linux.")
        else:
            required = ("pw-record", "pw-play", "pw-dump", "pw-metadata")
            missing = [tool for tool in required if not shutil.which(tool)]
            if missing:
                res = (False, f"Missing PipeWire tools: {', '.join(missing)}")
            else:
                res = (True, "")
        cls._support_cache = (now, sys.platform, has_np, res)
        return res

    @staticmethod
    def dump_objects() -> List[Dict[str, Any]]:
        rc, out, _ = _run_cmd(["pw-dump", "-N"], timeout=1.5)
        if rc != 0 or not out:
            return []
        try:
            text = out.decode("utf-8", errors="ignore")
            dec = json.JSONDecoder()
            pos = 0
            length = len(text)
            docs: List[List[Dict[str, Any]]] = []
            while pos < length:
                while pos < length and text[pos].isspace():
                    pos += 1
                if pos >= length:
                    break
                obj, pos = dec.raw_decode(text, pos)
                if isinstance(obj, list):
                    docs.append(obj)
            if not docs:
                return []
            if len(docs) == 1:
                return docs[0]
            # PipeWire can emit multiple JSON arrays if the graph mutates mid-dump.
            merged: Dict[Any, Dict[str, Any]] = {}
            order: List[Any] = []
            extras: List[Dict[str, Any]] = []
            for doc in docs:
                for item in doc:
                    if not isinstance(item, dict):
                        continue
                    oid = item.get("id")
                    if oid is None:
                        extras.append(item)
                        continue
                    if oid not in merged:
                        order.append(oid)
                    merged[oid] = item
            return [merged[oid] for oid in order] + extras
        except Exception:
            return []

    @staticmethod
    def get_default_metadata_entries(objs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        for obj in objs:
            if obj.get("type") == "PipeWire:Interface:Metadata":
                props = obj.get("props") or {}
                if props.get("metadata.name") == "default":
                    entries = obj.get("metadata")
                    return entries if isinstance(entries, list) else []
        return []

    @classmethod
    def get_default_hw_sink(
        cls, objs: List[Dict[str, Any]], exclude_name: str = KARAOKE_SINK_NAME
    ) -> Optional[Dict[str, Any]]:
        entries = cls.get_default_metadata_entries(objs)
        default_name = ""
        for entry in entries:
            if entry.get("key") == "default.audio.sink":
                val = entry.get("value")
                if isinstance(val, dict):
                    default_name = str(val.get("name") or "")
                elif isinstance(val, str):
                    try:
                        default_name = str(json.loads(val).get("name") or "")
                    except Exception:
                        default_name = val
                break

        sinks: List[Dict[str, Any]] = []
        for obj in objs:
            if obj.get("type") != "PipeWire:Interface:Node":
                continue
            info = obj.get("info") or {}
            props = info.get("props") or {}
            if props.get("media.class") != "Audio/Sink":
                continue
            name = str(props.get("node.name") or "")
            if not name or name == exclude_name or "verse_karaoke" in name.lower():
                continue
            item = {
                "id": int(obj.get("id", 0)),
                "serial": int(props.get("object.serial", 0) or 0),
                "name": name,
                "description": str(props.get("node.description") or name),
                "state": str(info.get("state") or ""),
            }
            if default_name and name == default_name:
                return item
            sinks.append(item)

        if not sinks:
            return None
        # Fallback: prefer running sink, then first non-karaoke sink
        for s in sinks:
            if s["state"] == "running":
                return s
        return sinks[0]

    @staticmethod
    def find_sink_by_name(objs: List[Dict[str, Any]], sink_name: str) -> Optional[Dict[str, Any]]:
        for obj in objs:
            if obj.get("type") != "PipeWire:Interface:Node":
                continue
            info = obj.get("info") or {}
            props = info.get("props") or {}
            if props.get("media.class") == "Audio/Sink" and props.get("node.name") == sink_name:
                return {
                    "id": int(obj.get("id", 0)),
                    "serial": int(props.get("object.serial", 0) or 0),
                    "name": sink_name,
                    "description": str(props.get("node.description") or sink_name),
                }
        return None

    @staticmethod
    def find_target_streams(
        objs: List[Dict[str, Any]],
        active_mpris_source: str = "",
        scope: str = "active_player",
        karaoke_sink_name: str = KARAOKE_SINK_NAME,
    ) -> List[Dict[str, Any]]:
        candidates: List[Dict[str, Any]] = []
        for obj in objs:
            if obj.get("type") != "PipeWire:Interface:Node":
                continue
            info = obj.get("info") or {}
            props = info.get("props") or {}
            if props.get("media.class") != "Stream/Output/Audio":
                continue
            if str(props.get("node.name") or "") == karaoke_sink_name:
                continue
            if _is_denylisted(props):
                continue
            nid = int(obj.get("id", 0))
            if nid <= 0:
                continue
            candidates.append(
                {
                    "id": nid,
                    "name": _node_label(props, nid),
                    "state": str(info.get("state") or ""),
                    "blob": _stream_blob(props),
                }
            )

        if scope == "all_media":
            return [{"id": c["id"], "name": c["name"]} for c in candidates]

        # active_player scope: prefer MPRIS-matched player streams first
        tokens = _extract_mpris_tokens(active_mpris_source)
        if tokens:
            matched = [c for c in candidates if any(t in c["blob"] for t in tokens)]
            if matched:
                return [{"id": c["id"], "name": c["name"]} for c in matched]

        # Fallback: running known media players only (never blindly hijack arbitrary apps)
        media_running = [
            c
            for c in candidates
            if c["state"] == "running" and any(mt in c["blob"] for mt in KNOWN_MEDIA_TOKENS)
        ]
        if media_running:
            return [{"id": c["id"], "name": c["name"]} for c in media_running]

        media_any = [c for c in candidates if any(mt in c["blob"] for mt in KNOWN_MEDIA_TOKENS)]
        return [{"id": c["id"], "name": c["name"]} for c in media_any]

    @staticmethod
    def route_stream_to_sink(stream_id: int, sink_serial: int) -> bool:
        if stream_id <= 0 or sink_serial <= 0:
            return False
        rc, _, _ = _run_cmd(
            ["pw-metadata", "-n", "default", str(int(stream_id)), "target.object", str(int(sink_serial))],
            timeout=1.0,
        )
        return rc == 0

    @staticmethod
    def restore_stream(stream_id: int) -> None:
        if stream_id <= 0:
            return
        _run_cmd(["pw-metadata", "-n", "default", "--", str(int(stream_id)), "target.object", "-1"], timeout=1.0)
        _run_cmd(["pw-metadata", "-n", "default", "-d", str(int(stream_id)), "target.object"], timeout=1.0)

    @classmethod
    def recover_stale_routing(cls, karaoke_sink_name: str = KARAOKE_SINK_NAME) -> int:
        """Clear any target.object metadata pointing to a karaoke sink or a dead serial."""
        objs = cls.dump_objects()
        if not objs:
            return 0
        entries = cls.get_default_metadata_entries(objs)
        if not entries:
            return 0

        valid_non_karaoke_serials: Set[str] = set()
        karaoke_serials: Set[str] = set()
        for obj in objs:
            if obj.get("type") != "PipeWire:Interface:Node":
                continue
            props = (obj.get("info") or {}).get("props") or {}
            serial = str(props.get("object.serial") or "")
            if not serial:
                continue
            name = str(props.get("node.name") or "")
            if name == karaoke_sink_name or "verse_karaoke" in name.lower():
                karaoke_serials.add(serial)
            elif str(props.get("media.class") or "").startswith("Audio/Sink"):
                valid_non_karaoke_serials.add(serial)

        cleared = 0
        for entry in entries:
            if entry.get("key") != "target.object":
                continue
            subject = entry.get("subject")
            raw_val = str(entry.get("value") if entry.get("value") is not None else "")
            if not isinstance(subject, int) or subject <= 0:
                continue
            if raw_val in ("", "-1"):
                continue
            is_karaoke = raw_val in karaoke_serials or "verse_karaoke" in raw_val.lower()
            is_dead_numeric = raw_val.isdigit() and raw_val not in valid_non_karaoke_serials
            if is_karaoke or is_dead_numeric:
                cls.restore_stream(subject)
                cleared += 1
        return cleared


class KaraokeManager:
    """Thread-safe lifecycle supervisor for Verse's Hybrid Karaoke Mode."""

    def __init__(
        self,
        config_dir: str,
        enable_recovery: bool = True,
        ai_venv_dir: str = AI_VENV_DIR,
        ai_model_path: Optional[str] = None,
        profile: str = DEFAULT_KARAOKE_PROFILE,
    ) -> None:
        self.config_dir = config_dir
        self.ai_venv_dir = ai_venv_dir
        self._custom_model_path = ai_model_path
        self._profile = _normalize_profile(profile)
        self.ai_model_path = self._model_path_for(self._profile)
        self._control_file = os.path.join(self.config_dir, "karaoke_control.json")

        self._lock = threading.RLock()
        self._stop_event = threading.Event()
        self._ai_ready = threading.Event()
        self._spawner = _SubprocessSpawner()
        self._pump_thread: Optional[threading.Thread] = None
        self._supervisor_thread: Optional[threading.Thread] = None
        self._install_thread: Optional[threading.Thread] = None

        self._rec_proc: Optional[subprocess.Popen[bytes]] = None
        self._play_proc: Optional[subprocess.Popen[bytes]] = None
        self._ai_proc: Optional[subprocess.Popen[bytes]] = None
        self._ai_provider: Optional[str] = None
        self._ai_latency_ms: Optional[int] = None
        self._ai_step_budget_s: Optional[float] = None
        self._ai_stderr_lines: List[str] = []

        self._enabled = False
        self._engine = "ai"
        self._active_engine = "ai"
        self._vocal_level = 0
        self._target_scope = "active_player"
        self._active_source = ""
        self._target_sink_name = ""
        self._target_sink_desc = ""
        self._karaoke_sink_serial = 0
        self._routed_ids: Set[int] = set()
        self._routed_streams: List[Dict[str, Any]] = []
        self._fallback_reason: Optional[str] = None
        self._error: Optional[str] = None
        self._install_state: Dict[str, Any] = {
            "status": "idle",
            "progressPct": 0,
            "message": "",
        }
        self._source_getter: Optional[Callable[[], str]] = None

        atexit.register(self.stop)
        if enable_recovery and PipeWireGraph.is_supported()[0]:
            threading.Thread(
                target=self._safe_startup_recovery,
                daemon=True,
                name="VerseKaraokeRecovery",
            ).start()

    def _model_spec(self, profile: Optional[str] = None) -> Dict[str, Any]:
        return KARAOKE_MODELS[_normalize_profile(self._profile if profile is None else profile)]

    def _model_path_for(self, profile: Optional[str] = None) -> str:
        prof = _normalize_profile(self._profile if profile is None else profile)
        if self._custom_model_path is not None and prof == DEFAULT_KARAOKE_PROFILE:
            return self._custom_model_path
        return os.path.join(AI_MODEL_DIR, KARAOKE_MODELS[prof]["filename"])

    def _default_latency_ms(self, profile: Optional[str] = None) -> int:
        spec = self._model_spec(profile)
        return int(round(((spec["step_hops"] + spec["lookahead_hops"]) * spec["hop"] / SAMPLE_RATE) * 1000)) + 20

    def _safe_startup_recovery(self) -> None:
        try:
            PipeWireGraph.recover_stale_routing()
        except Exception:
            pass

    def set_source_getter(self, fn: Callable[[], str]) -> None:
        self._source_getter = fn

    def _venv_python(self) -> str:
        return os.path.join(self.ai_venv_dir, "bin", "python")

    def is_profile_installed(self, profile: str) -> bool:
        prof = _normalize_profile(profile)
        py = self._venv_python()
        model_path = self._model_path_for(prof)
        min_bytes = int(KARAOKE_MODELS[prof]["min_bytes"])
        if not os.path.isfile(py) or not os.path.isfile(model_path):
            return False
        try:
            return os.path.getsize(model_path) >= min_bytes
        except OSError:
            return False

    def is_ai_installed(self, profile: Optional[str] = None) -> bool:
        return self.is_profile_installed(self._profile if profile is None else profile)

    def _write_control_file(self) -> None:
        try:
            os.makedirs(self.config_dir, exist_ok=True)
            tmp = f"{self._control_file}.tmp"
            payload = {"vocal_level": round(self._vocal_level / 100.0, 4)}
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(payload, f)
            os.replace(tmp, self._control_file)
        except OSError:
            pass

    def _compute_latency_ms(self) -> int:
        if not self._enabled or not self._ai_ready.is_set():
            return 0
        if self._ai_latency_ms is not None and self._ai_latency_ms > 0:
            return int(self._ai_latency_ms)
        return self._default_latency_ms(self._profile)

    def get_status(self) -> Dict[str, Any]:
        supported, unsupported_reason = PipeWireGraph.is_supported()
        gpu_available = _detect_nvidia_gpu()
        with self._lock:
            profile = self._profile
            ai_pid = self._ai_proc.pid if (self._ai_proc is not None and self._ai_proc.poll() is None) else None
            cpu_installed = self.is_profile_installed("cpu")
            gpu_installed = self.is_profile_installed("gpu")
            ai_installed = gpu_installed if profile == "gpu" else cpu_installed
            inst = dict(self._install_state)
            if ai_installed and inst["status"] == "idle":
                inst["status"] = "ready"
                inst["progressPct"] = 100
            enabled = self._enabled
            vocal_level = self._vocal_level
            target_scope = self._target_scope
            latency_ms = self._compute_latency_ms()
            warming_up = bool(self._enabled and not self._ai_ready.is_set())
            routed_streams = list(self._routed_streams)
            target_sink = self._target_sink_desc or self._target_sink_name
            ai_provider = self._ai_provider
            fallback_reason = self._fallback_reason
            error = self._error if supported else unsupported_reason

        mem_mb, peak_mem_mb = _read_proc_memory_mb(ai_pid)
        return {
            "supported": supported,
            "enabled": enabled,
            "engine": "ai",
            "activeEngine": "ai",
            "profile": profile,
            "cpuInstalled": cpu_installed,
            "gpuInstalled": gpu_installed,
            "gpuAvailable": gpu_available,
            "vocalLevel": vocal_level,
            "targetScope": target_scope,
            "latencyMs": latency_ms,
            "warmingUp": warming_up,
            "routedStreams": routed_streams,
            "targetSink": target_sink,
            "aiInstalled": ai_installed,
            "aiProvider": ai_provider,
            "memoryMb": mem_mb,
            "peakMemoryMb": peak_mem_mb,
            "installState": inst,
            "fallbackReason": fallback_reason,
            "error": error,
        }

    def update(
        self,
        enabled: Optional[bool] = None,
        engine: Optional[str] = None,
        vocal_level: Optional[int] = None,
        target_scope: Optional[str] = None,
        active_source: Optional[str] = None,
        profile: Optional[str] = None,
    ) -> Dict[str, Any]:
        del engine  # Studio AI is the sole vocal-removal engine
        supported, reason = PipeWireGraph.is_supported()
        profile_changed = False
        with self._lock:
            self._engine = "ai"
            self._active_engine = "ai"
            if profile is not None:
                new_profile = _normalize_profile(profile)
                if new_profile != self._profile:
                    self._profile = new_profile
                    self.ai_model_path = self._model_path_for(new_profile)
                    profile_changed = True
            cur_profile = self._profile
            if vocal_level is not None:
                try:
                    self._vocal_level = max(0, min(100, int(round(float(vocal_level)))))
                except (TypeError, ValueError):
                    pass
                self._write_control_file()
            if target_scope in ("active_player", "all_media"):
                self._target_scope = target_scope
            if active_source is not None:
                self._active_source = str(active_source)
            want_enabled = self._enabled if enabled is None else bool(enabled)

        if not supported:
            with self._lock:
                self._enabled = False
                self._error = reason
            return self.get_status()

        if want_enabled:
            if not self._enabled:
                self.start()
            elif profile_changed:
                if not self.is_profile_installed(cur_profile):
                    self.stop()
                    with self._lock:
                        self._error = (
                            f"Studio AI ({cur_profile.upper()}) model not installed yet — install it first."
                        )
                else:
                    self._restart_ai_worker(cur_profile)
                    self._route_once()
            else:
                self._ensure_ai_worker()
                self._route_once()
        else:
            if self._enabled:
                self.stop()
            else:
                with self._lock:
                    self._active_engine = "ai"
                    self._fallback_reason = None
        return self.get_status()

    def recover(self) -> Dict[str, Any]:
        self.stop()
        cleared = 0
        if PipeWireGraph.is_supported()[0]:
            cleared = PipeWireGraph.recover_stale_routing()
        with self._lock:
            self._error = None
            self._fallback_reason = (
                f"Cleared {cleared} stale audio route(s)." if cleared > 0 else None
            )
        return self.get_status()

    def _spawn_record(self) -> subprocess.Popen[bytes]:
        props = {
            "node.name": KARAOKE_SINK_NAME,
            "node.description": KARAOKE_SINK_DESC,
            "application.name": KARAOKE_SINK_DESC,
            "media.class": "Audio/Sink",
            "priority.session": 0,
            "priority.driver": 0,
            "state.restore-target": False,
        }
        return self._spawner.popen(
            [
                "pw-record",
                "--target=0",
                f"--rate={SAMPLE_RATE}",
                f"--channels={CHANNELS}",
                "--channel-map=FL,FR",
                "--format=f32",
                "--latency=20ms",
                "-P",
                json.dumps(props),
                "-",
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=0,
            preexec_fn=_set_pdeathsig,
        )

    def _spawn_play(self, hw_sink_name: str) -> subprocess.Popen[bytes]:
        props = {
            "node.name": KARAOKE_OUTPUT_NAME,
            "node.description": "Verse Karaoke Output",
            "application.name": "Verse Karaoke Output",
            "media.class": "Stream/Output/Audio",
            "state.restore-target": False,
        }
        return self._spawner.popen(
            [
                "pw-play",
                f"--target={hw_sink_name}",
                f"--rate={SAMPLE_RATE}",
                f"--channels={CHANNELS}",
                "--channel-map=FL,FR",
                "--format=f32",
                "--latency=20ms",
                "-P",
                json.dumps(props),
                "-",
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            bufsize=0,
            preexec_fn=_set_pdeathsig,
        )

    def _spawn_ai_worker(self, profile: Optional[str] = None) -> Optional[subprocess.Popen[bytes]]:
        prof = _normalize_profile(self._profile if profile is None else profile)
        if not self.is_profile_installed(prof):
            return None
        spec = self._model_spec(prof)
        model_path = self._model_path_for(prof)
        self._write_control_file()
        self._ai_ready.clear()
        self._ai_provider = None
        self._ai_latency_ms = None
        self._ai_step_budget_s = None
        self._ai_stderr_lines.clear()
        script_path = os.path.abspath(__file__)
        proc = self._spawner.popen(
            [
                self._venv_python(),
                script_path,
                "--ai-worker",
                "--model",
                model_path,
                "--control-file",
                self._control_file,
                "--device",
                prof,
                "--n-fft",
                str(spec["n_fft"]),
                "--dim-f",
                str(spec["dim_f"]),
                "--dim-t",
                str(spec["dim_t"]),
                "--hop",
                str(spec["hop"]),
                "--compensate",
                str(spec["compensate"]),
                "--primary-stem",
                str(spec["primary_stem"]),
                "--step-hops",
                str(spec["step_hops"]),
                "--lookahead-hops",
                str(spec["lookahead_hops"]),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=0,
            preexec_fn=_set_pdeathsig,
        )

        def _drain_stderr() -> None:
            if not proc.stderr:
                return
            try:
                for raw in iter(proc.stderr.readline, b""):
                    line = raw.decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    with self._lock:
                        self._ai_stderr_lines.append(line)
                        if len(self._ai_stderr_lines) > 20:
                            self._ai_stderr_lines.pop(0)
                        if self._ai_proc is proc:
                            if line.startswith("PROVIDER:"):
                                self._ai_provider = line.split(":", 1)[1].strip()
                                self._ai_ready.set()
                            elif line.startswith("LATENCY:"):
                                try:
                                    self._ai_latency_ms = int(round(float(line.split(":", 1)[1].strip())))
                                except ValueError:
                                    pass
                            elif line.startswith("STEP_BUDGET:"):
                                try:
                                    self._ai_step_budget_s = float(line.split(":", 1)[1].strip())
                                except ValueError:
                                    pass
            except Exception:
                pass

        threading.Thread(target=_drain_stderr, daemon=True, name="VerseKaraokeAiLog").start()
        return proc

    def _restart_ai_worker(self, profile: str) -> bool:
        """Swap AI worker live for profile switching while passing clean raw audio during warmup."""
        prof = _normalize_profile(profile)
        if not self.is_profile_installed(prof):
            return False
        try:
            new_proc = self._spawn_ai_worker(prof)
            if new_proc is None:
                return False
            with self._lock:
                old = self._ai_proc
                self._ai_proc = new_proc
                self._active_engine = "ai"
                self._fallback_reason = None
                self._error = None
            self._kill_proc(old)
            return True
        except Exception as exc:
            with self._lock:
                self._error = f"Studio AI switch failed: {exc}"
            return False

    def _kill_proc(self, proc: Optional[subprocess.Popen[bytes]]) -> None:
        if proc is None:
            return
        # Close pipes before terminate() so pw-record doesn't block in write(1, ...)
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            if pipe is not None:
                try:
                    pipe.close()
                except Exception:
                    pass
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=0.5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=0.5)
        except Exception:
            pass

    def _ensure_ai_worker(self) -> bool:
        with self._lock:
            if self._ai_proc is not None and self._ai_proc.poll() is None:
                return True
        if not self.is_ai_installed():
            with self._lock:
                self._error = "Studio AI model not installed yet — install Studio AI first."
            return False
        try:
            ai_proc = self._spawn_ai_worker()
            if ai_proc is None:
                with self._lock:
                    self._error = "Studio AI unavailable."
                return False
            with self._lock:
                old = self._ai_proc
                self._ai_proc = ai_proc
                self._active_engine = "ai"
                self._fallback_reason = None
                self._error = None
            self._kill_proc(old)
            return True
        except Exception as exc:
            with self._lock:
                self._error = f"Studio AI failed to start: {exc}"
            return False

    def start(self) -> Dict[str, Any]:
        supported, reason = PipeWireGraph.is_supported()
        if not supported:
            with self._lock:
                self._error = reason
            return self.get_status()

        if not self.is_ai_installed():
            with self._lock:
                self._enabled = False
                self._error = "Studio AI model not installed yet — install Studio AI first."
            return self.get_status()

        with self._lock:
            if self._enabled:
                return self.get_status()
            self._error = None
            self._fallback_reason = None
            self._stop_event.clear()

        objs = PipeWireGraph.dump_objects()
        hw_sink = PipeWireGraph.get_default_hw_sink(objs)
        if not hw_sink:
            with self._lock:
                self._error = "No hardware audio output sink found."
            return self.get_status()

        try:
            rec = self._spawn_record()
            play = self._spawn_play(hw_sink["name"])
        except Exception as exc:
            with self._lock:
                self._error = f"Failed to start PipeWire karaoke sink: {exc}"
            return self.get_status()

        # Wait briefly for verse_karaoke_sink to register in PipeWire graph
        karaoke_serial = 0
        for _ in range(25):
            if rec.poll() is not None:
                break
            time.sleep(0.06)
            sink_node = PipeWireGraph.find_sink_by_name(PipeWireGraph.dump_objects(), KARAOKE_SINK_NAME)
            if sink_node and sink_node.get("serial"):
                karaoke_serial = int(sink_node["serial"])
                break

        if karaoke_serial <= 0:
            self._kill_proc(rec)
            self._kill_proc(play)
            with self._lock:
                self._error = "PipeWire virtual sink did not register in time."
            return self.get_status()

        if not self._ensure_ai_worker():
            self._kill_proc(rec)
            self._kill_proc(play)
            return self.get_status()

        with self._lock:
            self._rec_proc = rec
            self._play_proc = play
            self._target_sink_name = hw_sink["name"]
            self._target_sink_desc = hw_sink["description"]
            self._karaoke_sink_serial = karaoke_serial
            self._enabled = True
            self._engine = "ai"
            self._active_engine = "ai"
            self._routed_ids.clear()
            self._routed_streams.clear()

        self._route_once()

        self._pump_thread = threading.Thread(target=self._audio_pump_loop, daemon=True, name="VerseKaraokePump")
        self._supervisor_thread = threading.Thread(
            target=self._supervisor_loop, daemon=True, name="VerseKaraokeSupervisor"
        )
        self._pump_thread.start()
        self._supervisor_thread.start()
        return self.get_status()

    def stop(self) -> Dict[str, Any]:
        self._stop_event.set()
        with self._lock:
            was_enabled = self._enabled
            ids_to_restore = list(self._routed_ids)
            rec = self._rec_proc
            play = self._play_proc
            ai = self._ai_proc
            self._rec_proc = None
            self._play_proc = None
            self._ai_proc = None
            self._ai_ready.clear()
            self._enabled = False
            self._engine = "ai"
            self._active_engine = "ai"
            self._karaoke_sink_serial = 0
            self._routed_ids.clear()
            self._routed_streams.clear()
            self._ai_provider = None
            self._ai_latency_ms = None
            self._ai_step_budget_s = None

        # Restore stream targets BEFORE terminating virtual sink for zero glitch
        for sid in ids_to_restore:
            try:
                PipeWireGraph.restore_stream(sid)
            except Exception:
                pass

        self._kill_proc(ai)
        self._kill_proc(rec)
        self._kill_proc(play)

        if self._pump_thread and self._pump_thread is not threading.current_thread():
            self._pump_thread.join(timeout=1.2)
        if self._supervisor_thread and self._supervisor_thread is not threading.current_thread():
            self._supervisor_thread.join(timeout=1.2)
        self._pump_thread = None
        self._supervisor_thread = None

        if was_enabled and PipeWireGraph.is_supported()[0]:
            try:
                PipeWireGraph.recover_stale_routing()
            except Exception:
                pass
        return self.get_status()

    def _route_once(self) -> None:
        with self._lock:
            if not self._enabled or self._karaoke_sink_serial <= 0:
                return
            sink_serial = self._karaoke_sink_serial
            scope = self._target_scope
            active_source = self._active_source
            prev_sink_name = self._target_sink_name
            prev_ids = set(self._routed_ids)

        if self._source_getter is not None:
            try:
                live_src = self._source_getter()
                if live_src:
                    active_source = live_src
            except Exception:
                pass

        objs = PipeWireGraph.dump_objects()
        if not objs:
            return

        # 1. Follow hardware default sink switches cleanly (e.g. headphones / Bluetooth)
        hw_sink = PipeWireGraph.get_default_hw_sink(objs)
        if hw_sink and hw_sink["name"] != prev_sink_name:
            try:
                new_play = self._spawn_play(hw_sink["name"])
                with self._lock:
                    old_play = self._play_proc
                    self._play_proc = new_play
                    self._target_sink_name = hw_sink["name"]
                    self._target_sink_desc = hw_sink["description"]
                self._kill_proc(old_play)
            except Exception:
                pass

        # 2. Route matching playback streams (strictly excluding denylisted apps)
        targets = PipeWireGraph.find_target_streams(objs, active_source, scope)
        target_ids = {t["id"] for t in targets}

        for removed_id in prev_ids - target_ids:
            PipeWireGraph.restore_stream(removed_id)

        meta_targets: Dict[int, str] = {}
        for entry in PipeWireGraph.get_default_metadata_entries(objs):
            if entry.get("key") == "target.object":
                subj = entry.get("subject")
                if isinstance(subj, int):
                    meta_targets[subj] = str(entry.get("value") if entry.get("value") is not None else "")

        sink_serial_str = str(sink_serial)
        routed_ok: List[Dict[str, Any]] = []
        routed_id_set: Set[int] = set()
        for t in targets:
            sid = t["id"]
            if meta_targets.get(sid) == sink_serial_str or PipeWireGraph.route_stream_to_sink(sid, sink_serial):
                routed_id_set.add(sid)
                routed_ok.append({"id": sid, "name": t["name"]})

        with self._lock:
            self._routed_ids = routed_id_set
            self._routed_streams = routed_ok

    def _supervisor_loop(self) -> None:
        while not self._stop_event.wait(3.0):
            with self._lock:
                if not self._enabled:
                    return
                rec_dead = self._rec_proc is None or self._rec_proc.poll() is not None
                play_dead = self._play_proc is None or self._play_proc.poll() is not None
                ai_proc = self._ai_proc
                hw_name = self._target_sink_name

            if rec_dead:
                with self._lock:
                    self._error = "PipeWire virtual sink stopped unexpectedly."
                threading.Thread(target=self.stop, daemon=True).start()
                return

            if play_dead and hw_name:
                try:
                    new_play = self._spawn_play(hw_name)
                    with self._lock:
                        self._play_proc = new_play
                except Exception as exc:
                    with self._lock:
                        self._error = f"Audio output restart failed: {exc}"
                    threading.Thread(target=self.stop, daemon=True).start()
                    return

            if ai_proc is None or ai_proc.poll() is not None:
                rc = ai_proc.returncode if ai_proc is not None else None
                with self._lock:
                    self._error = (
                        "Studio AI too slow for real-time — Karaoke turned off."
                        if rc == AI_EXIT_SLOW
                        else "Studio AI worker stopped unexpectedly — restored normal audio."
                    )
                threading.Thread(target=self.stop, daemon=True).start()
                return

            self._route_once()

    def _audio_pump_loop(self) -> None:
        chunk_bytes = PUMP_CHUNK_FRAMES * FRAME_BYTES  # 16384 bytes = 2048 stereo f32 frames (~46 ms)
        spec = self._model_spec(self._profile)
        ai_step_bytes = spec["step_hops"] * spec["hop"] * FRAME_BYTES
        ai_reader_stop = threading.Event()
        ai_out_proc_ref: List[Optional[subprocess.Popen[bytes]]] = [None]

        def _stop_on_ai_error(msg: str) -> None:
            with self._lock:
                if self._stop_event.is_set() or not self._enabled:
                    return
                self._error = msg
            threading.Thread(target=self.stop, daemon=True).start()

        def _ai_stdin_writer(proc: subprocess.Popen[bytes], in_q: "queue.Queue[bytes]") -> None:
            if not proc.stdin:
                return
            fd = proc.stdin.fileno()
            while not self._stop_event.is_set() and not ai_reader_stop.is_set():
                if ai_out_proc_ref[0] is not proc:
                    return
                try:
                    data = in_q.get(timeout=0.1)
                except queue.Empty:
                    if proc.poll() is not None:
                        return
                    continue
                if not data:
                    continue
                try:
                    _write_fd_all(fd, data)
                except Exception:
                    if ai_out_proc_ref[0] is proc and not self._stop_event.is_set():
                        _stop_on_ai_error("Studio AI stream interrupted — restored normal audio.")
                    return

        def _ai_stdout_reader(proc: subprocess.Popen[bytes], out_q: "queue.Queue[bytes]") -> None:
            if not proc.stdout:
                return
            fd = proc.stdout.fileno()
            while not self._stop_event.is_set() and not ai_reader_stop.is_set():
                if ai_out_proc_ref[0] is not proc:
                    return
                try:
                    r, _, _ = select.select([fd], [], [], 0.1)
                    if not r:
                        if proc.poll() is not None:
                            return
                        continue
                    data = os.read(fd, 32768)
                    if not data:
                        if ai_out_proc_ref[0] is proc and not self._stop_event.is_set():
                            _stop_on_ai_error("Studio AI stream interrupted — restored normal audio.")
                        return
                    while not self._stop_event.is_set() and not ai_reader_stop.is_set():
                        if ai_out_proc_ref[0] is not proc:
                            return
                        try:
                            out_q.put(data, timeout=0.1)
                            break
                        except queue.Full:
                            continue
                except Exception:
                    if ai_out_proc_ref[0] is proc and not self._stop_event.is_set():
                        _stop_on_ai_error("Studio AI stream interrupted — restored normal audio.")
                    return

        def _ai_play_writer(proc: subprocess.Popen[bytes], out_q: "queue.Queue[bytes]") -> None:
            slice_size = 16384
            while not self._stop_event.is_set() and not ai_reader_stop.is_set():
                if ai_out_proc_ref[0] is not proc:
                    return
                try:
                    data = out_q.get(timeout=0.1)
                except queue.Empty:
                    if proc.poll() is not None:
                        return
                    continue
                for off in range(0, len(data), slice_size):
                    if self._stop_event.is_set() or ai_reader_stop.is_set() or ai_out_proc_ref[0] is not proc:
                        return
                    with self._lock:
                        play = self._play_proc
                    _write_all(play, data[off : off + slice_size])

        active_ai_pumped: Optional[subprocess.Popen[bytes]] = None
        ai_in_q: Optional["queue.Queue[bytes]"] = None
        ai_buf = bytearray()

        while not self._stop_event.is_set():
            with self._lock:
                rec = self._rec_proc
                play = self._play_proc
                ai_proc = self._ai_proc
            ai_is_ready = self._ai_ready.is_set()

            if rec is None or rec.stdout is None or rec.poll() is not None:
                break

            try:
                raw = _read_exact(rec.stdout, chunk_bytes, self._stop_event)
            except Exception:
                break
            if not raw:
                if self._stop_event.is_set():
                    break
                time.sleep(0.01)
                continue

            if len(raw) % FRAME_BYTES != 0:
                raw = raw[: len(raw) - (len(raw) % FRAME_BYTES)]
            if not raw:
                continue

            # Studio AI path: stream chunks to isolated ONNX worker once warmup completes
            if ai_is_ready and ai_proc is not None and ai_proc.poll() is None and ai_proc.stdin:
                if active_ai_pumped is not ai_proc:
                    ai_buf.clear()
                    ai_in_q = queue.Queue(maxsize=24)
                    ai_out_q: "queue.Queue[bytes]" = queue.Queue(maxsize=64)
                    active_ai_pumped = ai_proc
                    ai_out_proc_ref[0] = ai_proc
                    threading.Thread(
                        target=_ai_stdin_writer,
                        args=(ai_proc, ai_in_q),
                        daemon=True,
                        name="VerseKaraokeAiIn",
                    ).start()
                    threading.Thread(
                        target=_ai_stdout_reader,
                        args=(ai_proc, ai_out_q),
                        daemon=True,
                        name="VerseKaraokeAiOut",
                    ).start()
                    threading.Thread(
                        target=_ai_play_writer,
                        args=(ai_proc, ai_out_q),
                        daemon=True,
                        name="VerseKaraokeAiPlay",
                    ).start()
                if ai_in_q is not None:
                    ai_buf.extend(raw)
                    if len(ai_buf) >= 16384 or len(ai_buf) >= ai_step_bytes:
                        payload = bytes(ai_buf)
                        ai_buf.clear()
                        try:
                            ai_in_q.put_nowait(payload)
                        except queue.Full:
                            try:
                                ai_in_q.get_nowait()
                            except queue.Empty:
                                pass
                            try:
                                ai_in_q.put_nowait(payload)
                            except queue.Full:
                                pass
                    continue

            # Clean raw audio passthrough during ~1.8s CUDA warmup (zero silence/stutter)
            if active_ai_pumped is not None:
                active_ai_pumped = None
                ai_out_proc_ref[0] = None
                ai_in_q = None
                ai_buf.clear()

            _write_all(play, raw)

        ai_reader_stop.set()
        ai_out_proc_ref[0] = None

    def install_ai_runtime(self, background: bool = True, profile: str = DEFAULT_KARAOKE_PROFILE) -> Dict[str, Any]:
        prof = _normalize_profile(profile)
        spec = KARAOKE_MODELS[prof]
        target_model_path = self._model_path_for(prof)
        min_bytes = int(spec["min_bytes"])

        with self._lock:
            if self.is_profile_installed(prof):
                self._install_state = {
                    "status": "ready",
                    "progressPct": 100,
                    "message": f"Studio AI ({prof.upper()}) ready.",
                }
                return self.get_status()
            if self._install_state["status"] == "installing":
                return self.get_status()
            self._install_state = {
                "status": "installing",
                "progressPct": 5,
                "message": "Creating isolated Python environment...",
            }

        def _worker() -> None:
            try:
                os.makedirs(os.path.dirname(target_model_path), exist_ok=True)
                os.makedirs(os.path.dirname(self.ai_venv_dir), exist_ok=True)

                uv_bin = shutil.which("uv")
                py_bin = self._venv_python()
                if not os.path.isfile(py_bin):
                    if uv_bin:
                        cmd = [uv_bin, "venv", self.ai_venv_dir, "--python", "3.12"]
                    else:
                        cmd = [sys.executable, "-m", "venv", self.ai_venv_dir]
                    rc, _, err = _run_cmd(cmd, timeout=90.0)
                    if rc != 0:
                        raise RuntimeError(f"venv creation failed: {err.decode(errors='ignore')[:200]}")

                def _pip_install(pkgs: List[str]) -> Tuple[int, bytes, bytes]:
                    if uv_bin:
                        return _run_cmd(
                            [uv_bin, "pip", "install", "--python", py_bin, *pkgs],
                            timeout=300.0,
                        )
                    return _run_cmd([py_bin, "-m", "pip", "install", *pkgs], timeout=300.0)

                if prof == "cpu":
                    # Skip pip when numpy + onnxruntime are already importable in the isolated venv
                    chk_rc, _, _ = _run_cmd(
                        [py_bin, "-c", "import numpy, onnxruntime"],
                        timeout=10.0,
                    )
                    if chk_rc != 0:
                        with self._lock:
                            self._install_state = {
                                "status": "installing",
                                "progressPct": 20,
                                "message": "Installing lightweight CPU ONNX Runtime & NumPy...",
                            }
                        rc, _, err = _pip_install(["numpy<2", "onnxruntime"])
                        if rc != 0:
                            raise RuntimeError(
                                f"ONNX install failed: {err.decode(errors='ignore')[:200]}"
                            )
                else:
                    chk_rc, _, _ = _run_cmd(
                        [
                            py_bin,
                            "-c",
                            "import numpy, onnxruntime as ort; "
                            "assert 'CUDAExecutionProvider' in ort.get_available_providers()",
                        ],
                        timeout=10.0,
                    )
                    if chk_rc != 0:
                        with self._lock:
                            self._install_state = {
                                "status": "installing",
                                "progressPct": 20,
                                "message": "Installing ONNX Runtime (GPU) & NumPy...",
                            }
                        rc, _, err = _pip_install(["numpy<2", "onnxruntime-gpu[cuda,cudnn]"])
                        if rc != 0:
                            rc, _, err = _pip_install(["numpy<2", "onnxruntime-gpu"])
                        if rc != 0:
                            with self._lock:
                                self._install_state["message"] = (
                                    "GPU runtime unavailable; installing CPU ONNX Runtime..."
                                )
                            rc2, _, err2 = _pip_install(["numpy<2", "onnxruntime"])
                            if rc2 != 0:
                                raise RuntimeError(
                                    f"ONNX install failed: {err2.decode(errors='ignore')[:200]}"
                                )

                if not os.path.isfile(target_model_path) or os.path.getsize(target_model_path) < min_bytes:
                    with self._lock:
                        self._install_state = {
                            "status": "installing",
                            "progressPct": 55,
                            "message": f"Downloading {spec['filename']} ({spec['size_label']})...",
                        }
                    tmp_path = f"{target_model_path}.part"
                    req = urllib.request.Request(
                        spec["url"],
                        headers={"User-Agent": "Verse-Karaoke/1.5"},
                    )
                    with urllib.request.urlopen(req, timeout=180.0) as resp:
                        total = int(resp.headers.get("Content-Length") or 0)
                        done = 0
                        with open(tmp_path, "wb") as out_f:
                            while True:
                                buf = resp.read(262144)
                                if not buf:
                                    break
                                out_f.write(buf)
                                done += len(buf)
                                if total > 0:
                                    pct = 55 + int(min(40, (done / total) * 40))
                                    with self._lock:
                                        self._install_state["progressPct"] = pct
                    if os.path.getsize(tmp_path) < min_bytes:
                        os.remove(tmp_path)
                        raise RuntimeError("Downloaded model file appears incomplete.")
                    os.replace(tmp_path, target_model_path)

                with self._lock:
                    self._install_state = {
                        "status": "ready",
                        "progressPct": 100,
                        "message": f"Studio AI ({prof.upper()}) ready.",
                    }
            except Exception as exc:
                with self._lock:
                    self._install_state = {
                        "status": "error",
                        "progressPct": 0,
                        "message": str(exc)[:220],
                    }

        if background:
            t = threading.Thread(target=_worker, daemon=True, name="VerseKaraokeAiInstall")
            self._install_thread = t
            t.start()
        else:
            _worker()
        return self.get_status()


def _read_control_vocal_level(control_file: Optional[str], default: float = 0.0) -> float:
    if not control_file or not os.path.isfile(control_file):
        return default
    try:
        with open(control_file, "r", encoding="utf-8") as f:
            data = json.load(f)
        val = float(data.get("vocal_level", default))
        return max(0.0, min(1.0, val))
    except Exception:
        return default


def _select_cpu_step_hops(steady_s: float, hop: int, dim_t: int, lookahead_hops: int) -> int:
    """Pick smallest CPU step_hops giving >= 1.40x headroom over steady_s within context bounds."""
    max_step = max(16, int(dim_t) - 2 * int(lookahead_hops) - 8)
    for cand in CPU_STEP_CANDIDATES:
        step_c = min(max_step, cand)
        if (step_c * hop / SAMPLE_RATE) >= steady_s * 1.40:
            return max(16, step_c)
    return max(16, min(max_step, CPU_STEP_CANDIDATES[-1]))


def _run_ai_worker(
    model_path: str,
    control_file: Optional[str],
    device: str = DEFAULT_KARAOKE_PROFILE,
    n_fft: int = AI_N_FFT,
    dim_f: int = AI_DIM_F,
    dim_t: int = AI_DIM_T,
    hop: int = AI_HOP,
    compensate: float = AI_COMPENSATE,
    primary_stem: str = AI_PRIMARY_STEM,
    step_hops: int = AI_STEP_HOPS,
    lookahead_hops: int = AI_LOOKAHEAD_HOPS,
) -> int:
    _set_pdeathsig()
    prof = _normalize_profile(device)
    try:
        processor = MdxOnnxStreamingProcessor(
            model_path=model_path,
            n_fft=n_fft,
            dim_f=dim_f,
            dim_t=dim_t,
            hop=hop,
            compensate=compensate,
            step_hops=step_hops,
            lookahead_hops=lookahead_hops,
            primary_stem=primary_stem,
            device=prof,
        )
        # Warm up kernels on silence before announcing readiness so live audio never
        # stalls or trips the real-time slow-step watchdog on step 0.
        warmup_passes = 2 if prof == "cpu" else 1
        steady_s = 0.0
        silent_step = np.zeros((processor.step_samples, 2), dtype=np.float32)
        for _ in range(warmup_passes):
            _, steady_s = processor.process_step(
                silent_step,
                vocal_level=0.0,
                allow_silence_skip=False,
            )
        if prof == "cpu":
            chosen = _select_cpu_step_hops(steady_s, processor.hop, processor.dim_t, processor.lookahead_hops)
            processor.set_step_hops(chosen)
        else:
            processor.reset()
    except Exception as exc:
        sys.stderr.write(f"ERROR:{exc}\n")
        sys.stderr.flush()
        return 1

    latency_ms = int(round(((processor.step_hops + processor.lookahead_hops) * processor.hop / SAMPLE_RATE) * 1000)) + 20
    step_budget_s = (processor.step_samples / SAMPLE_RATE) * 0.97

    sys.stderr.write(f"PROVIDER:{processor.provider}\n")
    sys.stderr.write(f"LATENCY:{latency_ms}\n")
    sys.stderr.write(f"STEP_BUDGET:{step_budget_s:.3f}\n")
    sys.stderr.flush()

    step_bytes = processor.step_samples * FRAME_BYTES
    in_fd = sys.stdin.fileno()
    out_fd = sys.stdout.fileno()
    buf = bytearray()
    slow_streak = 0
    vocal_level = _read_control_vocal_level(control_file, 0.0)
    last_ctrl_ts = 0.0

    while True:
        chunk = os.read(in_fd, step_bytes)
        if not chunk:
            break
        buf.extend(chunk)
        while len(buf) >= step_bytes:
            now = time.monotonic()
            if now - last_ctrl_ts >= 0.25:
                last_ctrl_ts = now
                vocal_level = _read_control_vocal_level(control_file, vocal_level)

            raw_step = bytes(buf[:step_bytes])
            del buf[:step_bytes]
            stereo = np.frombuffer(raw_step, dtype=np.float32).reshape(processor.step_samples, 2)
            out, infer_s = processor.process_step(stereo, vocal_level=vocal_level)
            try:
                _write_fd_all(out_fd, out.astype(np.float32, copy=False).tobytes())
            except (BrokenPipeError, OSError):
                return 0

            if infer_s > step_budget_s:
                slow_streak += 1
                if slow_streak >= 3:
                    sys.stderr.write(f"SLOW:{infer_s:.3f}s\n")
                    sys.stderr.flush()
                    return AI_EXIT_SLOW
            else:
                slow_streak = 0
    return 0


def _cli_main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Verse Karaoke Audio Worker")
    parser.add_argument("--ai-worker", action="store_true", help="Run MDX-Net ONNX streaming worker")
    parser.add_argument("--model", default=AI_MODEL_PATH, help="Path to ONNX model")
    parser.add_argument("--control-file", default=None, help="JSON file with live vocal_level")
    parser.add_argument("--device", choices=("cpu", "gpu"), default=DEFAULT_KARAOKE_PROFILE)
    parser.add_argument("--n-fft", type=int, default=AI_N_FFT)
    parser.add_argument("--dim-f", type=int, default=AI_DIM_F)
    parser.add_argument("--dim-t", type=int, default=AI_DIM_T)
    parser.add_argument("--hop", type=int, default=AI_HOP)
    parser.add_argument("--compensate", type=float, default=AI_COMPENSATE)
    parser.add_argument("--primary-stem", choices=("Vocals", "Instrumental"), default=AI_PRIMARY_STEM)
    parser.add_argument("--step-hops", type=int, default=AI_STEP_HOPS)
    parser.add_argument("--lookahead-hops", type=int, default=AI_LOOKAHEAD_HOPS)
    args = parser.parse_args(argv)
    if args.ai_worker:
        return _run_ai_worker(
            model_path=args.model,
            control_file=args.control_file,
            device=args.device,
            n_fft=args.n_fft,
            dim_f=args.dim_f,
            dim_t=args.dim_t,
            hop=args.hop,
            compensate=args.compensate,
            primary_stem=args.primary_stem,
            step_hops=args.step_hops,
            lookahead_hops=args.lookahead_hops,
        )
    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(_cli_main())
