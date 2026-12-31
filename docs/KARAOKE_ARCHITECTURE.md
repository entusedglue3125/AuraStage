# Verse Karaoke Mode Architecture (Linux PipeWire First, CPU-First Low-RAM)

## Overview

Verse tracks external media players (Spotify, Chromium/Brave, Firefox, VLC, etc.) via MPRIS2/SMTC and does not own the audio playback stream. To remove vocals cleanly while keeping background music and synced lyrics running, **Karaoke Mode** introduces a **process-bound virtual PipeWire audio sink** (`verse_karaoke_sink`) powered by **Studio AI (`ai`)** with two runtime profiles:

- **CPU Profile (Default — `profile="cpu"`, `< 2 GB RAM`, `0 MiB VRAM`)** — Isolated local ONNX Runtime worker running `UVR_MDXNET_1_9703.onnx` (`28.33 MiB`, `N_FFT=6144`, `DIM_F=2048`, `DIM_T=256`, `HOP=1024`, `COMPENSATE=1.035`, `primary_stem="Vocals"`) inside `~/.local/share/aurastage/karaoke-venv`. Forces `CPUExecutionProvider`, skips `ort.preload_dlls()`, disables ORT CPU memory arena & pattern pooling (`enable_cpu_mem_arena=False`, `enable_mem_pattern=False`), caps `intra_op_num_threads = min(4, max(2, cpu_count // 2))`, `inter_op_num_threads = 1`.
  - **Measured on i7-13620H (4T CPU, ORT 1.32.0)**: `194.2 MB` steady RSS, `649.1 MB` peak HWM (`691.0 MB` end of 6 s quality pass), `0 MiB` VRAM, `808.7 ms` ORT / `873.5 ms` full STFT+ORT+iSTFT infer (`RTF 0.136 / 0.147`), `step_hops=55` (`lookahead_hops=8`), **`1483 ms`** end-to-end latency, **`40.67 dB`** mix vocal reduction (`33.88 dB` vocal-only), **`27.95 dB`** instrumental SDR (`cos=0.9992`, `gain=-0.02 dB`).
  - **Spectral subtraction bonus**: Because `primary_stem="Vocals"`, Verse computes `inst_slice = dry_slice - voc_slice * compensate`, leaving all frequencies above `dim_f=2048` (`> 14.7 kHz`) 100% untouched from the dry signal.
  - **Important metadata note**: `sherpa-onnx`'s published copy of `UVR_MDXNET_1_9703.onnx` embeds wrong `n_fft='4096'` metadata in `custom_metadata_map` (costing 12–13 dB vocal reduction). Verse explicitly passes `--n-fft 6144` and never trusts embedded metadata.
  - **Silence skip**: Two consecutive silent steps (`RMS < 1e-4`) bypass `session.run()`, shift the ring buffer cleanly, reset `prev_tail`, and emit zeros (~0% CPU while paused/silent).
  - **Auto-adapted `step_hops`**: After 2 silent warmup passes on CPU, the worker picks the smallest candidate in `(48, 55, 64, 80, 96, 112)` giving `>= 1.40x` headroom over the measured steady-state inference time, emitting `PROVIDER:`, `LATENCY:`, and `STEP_BUDGET:` to stderr.

- **GPU Profile (Optional — `profile="gpu"`, CUDA preferred)** — Runs `UVR-MDX-NET-Inst_HQ_3.onnx` (`63.67 MiB`, `N_FFT=6144`, `DIM_F=3072`, `DIM_T=256`, `HOP=1024`, `COMPENSATE=1.033`, `primary_stem="Instrumental"`, `step_hops=24`, `lookahead_hops=8`, `~763 ms` latency). Calls `ort.preload_dlls()` when available and prefers `CUDAExecutionProvider` with `CPUExecutionProvider` fallback.

## CPU Benchmark Summary (i7-13620H, 0 MiB VRAM)

| Model (config) | Size (MB) | Steady RSS (MB) | Peak HWM (MB) | 4T ORT / Full (ms) | `step_hops` | Latency (ms) | Vocal Red. (dB) | Inst SDR (dB) | Verdict |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **`UVR_MDXNET_1_9703.onnx`** (`n_fft=6144`, `comp=1.035`, `Vocals`) | **28.33** | **194.2** | **649.1 / 691.0** | **808.7 / 873.5** | **55** | **1483** | **40.67** | **27.95** | **Default CPU winner** |
| `UVR_MDXNET_KARA.onnx` (`n_fft=6144`, `comp=1.035`, `Vocals`) | 28.33 | 194.2 | 657.2 / 691.6 | 783.4 / 847.8 | 53 | 1436 | 32.32 | 25.85 | Runner-up |
| `UVR_MDXNET_1_9703.onnx` (`n_fft=4096` wrong meta) | 28.33 | 216.2 | 655.5 / 693.3 | 801.6 / 843.6 | 53 | 1436 | 28.63 | 21.28 | Avoid (wrong `n_fft`) |
| `spleeter-2stems-fp16` (`dual_wiener`) | 37.54 | 228.7 | 323.5 / 345.3 | 159.5 / 264.8 | 17 | 600 | 38.88 | 19.67 | Ultra-light reference |
| `UVR-MDX-NET-Inst_HQ_3.onnx` (`n_fft=6144`, `Instrumental`) | 63.67 | 300.8 | 1329.8 / 1389.0 | 2470.9 / 2537.5 | 159 | 3898 | 57.22 | 29.91 | GPU profile only (`>2s` on CPU) |

## PipeWire Routing Topology

```text
[Active Music Player (e.g. Spotify / Brave)]
           │  (pw-metadata target.object -> verse_karaoke_sink serial)
           ▼
 [verse_karaoke_sink]  (Audio/Sink, priority.session=0, never default)
           │  (raw stereo f32 @ 44.1 kHz, 2048-frame chunks ≈ 46 ms)
           ▼
 [Karaoke Engine Pump] ─── Studio AI (--ai-worker subprocess, ONNX Runtime)
           │            ├─ CPU default: UVR_MDXNET_1_9703.onnx (0 VRAM, ~650 MB peak)
           │            ├─ GPU optional: UVR-MDX-NET-Inst_HQ_3.onnx (CUDA)
           │            └─ Clean raw passthrough during warmup (zero silence/stutter)
           ▼
 [verse_karaoke_output] (pw-play --target=<real_hw_sink_name>)
           │
           ▼
 [Real Hardware Sink (Speakers / Headphones / Bluetooth)]
```

## 10 Mandatory Fail-Safe Invariants

1. **Never mutate `default.audio.sink` or `default.configured.audio.sink`**: `wpctl set-default` is never called.
2. **Process-bound virtual sink (`PR_SET_PDEATHSIG`)**: The virtual sink `verse_karaoke_sink` is created directly by `pw-record` (`media.class="Audio/Sink"`, `priority.session=0`, `priority.driver=0`, `--target=0`), and every helper subprocess (`pw-record`, `pw-play`, AI worker) is spawned from one immortal `_SubprocessSpawner` thread with `prctl(PR_SET_PDEATHSIG, SIGKILL)`. Even on `SIGKILL` of Verse, the kernel immediately reaps the helpers, PipeWire destroys `verse_karaoke_sink`, and WirePlumber reconnects apps straight back to the hardware sink in milliseconds.
3. **Zero feedback loop by construction**: The sink capture never reads from microphones or hardware monitors, and `verse_karaoke_output` explicitly targets the real hardware sink while being excluded by the stream denylist.
4. **Strict stream denylist**: Never routes `verse_karaoke`, `aurastage`, `antigravity`, `discord`, `zoom`, `teams`, `slack`, `skype`, `telegram`, `webrtc`, `speech-dispatcher`, `orca`, `gnome-shell`, `pipewire`, `wireplumber`, `canberra`, or `pavucontrol`.
5. **WirePlumber `restore-stream.lua` hygiene**: On disable and on startup stale recovery, every routed stream gets `pw-metadata -n default -- <id> target.object -1` and `pw-metadata -n default -d <id> target.object`.
6. **Session-only `karaokeEnabled` (Safe Boot)**: Preferences (`karaokeEngine`, `karaokeProfile`, `karaokeVocalLevel`, `karaokeTargetScope`) persist in `motion_settings.json`, while `karaokeEnabled` always resets to `false` on fresh launch.
7. **Live output-device tracking**: Supervisor polls `pw-dump` every `3.0s` (reduced GIL/subprocess churn) to route newly spawned player streams and retarget `verse_karaoke_output` if the user switches hardware outputs (e.g., plugging in headphones or connecting Bluetooth).
8. **Fail-safe AI error handling**: Missing runtime/model for the selected profile refuses to start before touching PipeWire routing. Worker crash, broken pipe, or 3 consecutive inference stalls beyond `step_budget_s` cleanly stops Karaoke Mode and restores normal playback straight to the hardware sink.
9. **Privacy dots & mixer isolation**: `NotchServicesManager.get_privacy_status()` and `list_mixer_apps()` ignore `verse_karaoke` entries so Karaoke Mode never lights up the green mic indicator or clutters the mixer.
10. **Graceful Windows fallback**: Windows Electron bridge preserves settings and status schema parity (`karaokeProfile`, `profile`, `cpuInstalled`, `gpuInstalled`, `gpuAvailable`, `memoryMb`, `peakMemoryMb`) and returns `supported: false` with a clear setup note (WASAPI requires a virtual cable such as VB-Cable).

## REST API (`/api/notch/karaoke/*`)

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/notch/karaoke/status` | Live engine status, `profile`, `cpuInstalled`, `gpuInstalled`, `gpuAvailable`, `memoryMb`, `peakMemoryMb`, `routedStreams`, `targetSink`, `latencyMs`, `warmingUp`, `aiInstalled`, `aiProvider`, `installState`, `fallbackReason`, `error` |
| `POST` | `/api/notch/karaoke` | Update `{ enabled?, engine?, profile?, vocalLevel?, targetScope?, activeSource? }` (supports live `cpu` ↔ `gpu` swap with raw passthrough during warmup) |
| `POST` | `/api/notch/karaoke/install-ai` | Install `{ profile?: "cpu" \| "gpu" }`. CPU installs only `numpy<2` + `onnxruntime` (skipped if already present) + `UVR_MDXNET_1_9703.onnx` (~28 MB, zero CUDA). GPU installs `onnxruntime-gpu[cuda,cudnn]` + `UVR-MDX-NET-Inst_HQ_3.onnx` (~67 MB). |
| `POST` | `/api/notch/karaoke/recover` | Clear any stale PipeWire `target.object` routing metadata pointing to a missing/karaoke sink |

## Prerequisites (Linux)

- PipeWire 1.0+ with WirePlumber (`pw-record`, `pw-play`, `pw-dump`, `pw-metadata`). No `pactl` required.
- Python 3.11+ with `numpy`.
- **CPU Studio AI (default)**: `uv` (or `python3 -m venv`), lightweight `numpy<2` + `onnxruntime` (zero CUDA wheels), and `~28.3 MB` model download (`UVR_MDXNET_1_9703.onnx`) in `~/.local/share/aurastage/models/karaoke/`.
- **Optional GPU Studio AI**: `~63.7 MB` model download (`UVR-MDX-NET-Inst_HQ_3.onnx`) plus isolated CUDA/cuDNN wheels inside `~/.local/share/aurastage/karaoke-venv`.
