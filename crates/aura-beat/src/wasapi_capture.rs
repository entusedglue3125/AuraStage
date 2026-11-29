//! Windows WASAPI system audio loopback capture for Beat Glow.
//!
//! Uses `IAudioClient` with `AUDCLNT_STREAMFLAGS_LOOPBACK` on the default render
//! endpoint (`eRender`, `eConsole`), gated by `playing_rx` for zero idle CPU.

use crate::analyse::{BeatDetector, BeatFrame};
use anyhow::Result;
use std::time::Duration;
use tokio::sync::watch;
use tracing::{debug, info, warn};
use windows::Win32::{
    Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
    },
    System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    },
};

const KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1: u32 = 0x0000_0003;
const WAVE_FORMAT_PCM_TAG: u16 = 1;
const WAVE_FORMAT_IEEE_FLOAT_TAG: u16 = 3;
const WAVE_FORMAT_EXTENSIBLE_TAG: u16 = 0xFFFE;
const CHUNK_SAMPLES: usize = 1024;

pub struct BeatCapture {
    pub tx: watch::Sender<BeatFrame>,
}

fn send_idle_once(tx: &watch::Sender<BeatFrame>) {
    tx.send_if_modified(|cur| {
        if cur.active_capture || cur.beat_env != 0.0 || cur.amplitude != 0.0 || cur.bass != 0.0 {
            *cur = BeatFrame::default();
            true
        } else {
            false
        }
    });
}

impl BeatCapture {
    pub fn new() -> (Self, watch::Receiver<BeatFrame>) {
        let (tx, rx) = watch::channel(BeatFrame::default());
        (Self { tx }, rx)
    }

    pub async fn start(self) -> Result<()> {
        let (_play_tx, play_rx) = watch::channel(true);
        self.start_with_watch(play_rx).await
    }

    pub async fn start_with_watch(self, mut playing_rx: watch::Receiver<bool>) -> Result<()> {
        let tx = self.tx;
        tokio::spawn(async move {
            loop {
                if tx.is_closed() {
                    break;
                }
                if !*playing_rx.borrow_and_update() {
                    send_idle_once(&tx);
                    tokio::select! {
                        changed = playing_rx.changed() => {
                            if changed.is_err() { break; }
                            continue;
                        }
                        _ = tx.closed() => break,
                    }
                }

                let tx_worker = tx.clone();
                let rx_worker = playing_rx.clone();
                let handle = tokio::task::spawn_blocking(move || {
                    run_wasapi_loopback_blocking(&tx_worker, &rx_worker)
                });

                tokio::select! {
                    res = handle => {
                        match res {
                            Ok(Ok(())) => {}
                            Ok(Err(e)) => debug!("WASAPI loopback capture unavailable: {e}"),
                            Err(e) => warn!("WASAPI worker panicked: {e}"),
                        }
                        send_idle_once(&tx);
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_millis(800)) => {}
                            changed = playing_rx.changed() => {
                                if changed.is_err() { break; }
                            }
                            _ = tx.closed() => break,
                        }
                    }
                    _ = tx.closed() => break,
                }
            }
        });
        Ok(())
    }
}

fn run_wasapi_loopback_blocking(
    tx: &watch::Sender<BeatFrame>,
    playing_rx: &watch::Receiver<bool>,
) -> Result<()> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let res = run_wasapi_inner(tx, playing_rx);
        CoUninitialize();
        res
    }
}

unsafe fn run_wasapi_inner(
    tx: &watch::Sender<BeatFrame>,
    playing_rx: &watch::Receiver<bool>,
) -> Result<()> {
    let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
    let audio_client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
    let fmt_ptr = audio_client.GetMixFormat()?;
    if fmt_ptr.is_null() {
        anyhow::bail!("Null WASAPI mix format");
    }

    let fmt: WAVEFORMATEX = *fmt_ptr;
    let channels = (fmt.nChannels as usize).max(1);
    let sample_rate = (fmt.nSamplesPerSec as f32).max(8_000.0);
    let bits = fmt.wBitsPerSample;
    let is_float = if fmt.wFormatTag == WAVE_FORMAT_IEEE_FLOAT_TAG {
        true
    } else if fmt.wFormatTag == WAVE_FORMAT_EXTENSIBLE_TAG {
        let ext = &*(fmt_ptr as *const WAVEFORMATEXTENSIBLE);
        ext.SubFormat.data1 == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1
    } else {
        fmt.wFormatTag != WAVE_FORMAT_PCM_TAG && bits == 32
    };

    // 100ms ring buffer (in 100-ns units)
    audio_client.Initialize(
        AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK,
        1_000_000,
        0,
        fmt_ptr,
        None,
    )?;
    CoTaskMemFree(Some(fmt_ptr as *const _));

    let capture_client: IAudioCaptureClient = audio_client.GetService()?;
    audio_client.Start()?;
    info!("Started Windows WASAPI loopback audio capture ({} Hz, {} ch)", sample_rate, channels);

    let mut detector = BeatDetector::new(0.62, 0.10);
    let mut ring: Vec<f32> = Vec::with_capacity(CHUNK_SAMPLES * 2);

    while !tx.is_closed() && *playing_rx.borrow() {
        let mut packet_len = capture_client.GetNextPacketSize()?;
        if packet_len == 0 {
            std::thread::sleep(Duration::from_millis(12));
            continue;
        }

        while packet_len > 0 {
            let mut data_ptr: *mut u8 = std::ptr::null_mut();
            let mut num_frames: u32 = 0;
            let mut flags: u32 = 0;
            capture_client.GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)?;

            if num_frames > 0 {
                if (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0 || data_ptr.is_null() {
                    ring.resize(ring.len() + num_frames as usize, 0.0);
                } else {
                    append_mono_samples(data_ptr, num_frames as usize, channels, bits, is_float, &mut ring);
                }
            }

            capture_client.ReleaseBuffer(num_frames)?;

            while ring.len() >= CHUNK_SAMPLES {
                let chunk: Vec<f32> = ring.drain(..CHUNK_SAMPLES).collect();
                let df = detector.process(&chunk, sample_rate, true);
                if tx.send(df.frame).is_err() {
                    let _ = audio_client.Stop();
                    return Ok(());
                }
            }

            packet_len = capture_client.GetNextPacketSize()?;
        }
    }

    let _ = audio_client.Stop();
    Ok(())
}

unsafe fn append_mono_samples(
    ptr: *const u8,
    frames: usize,
    channels: usize,
    bits: u16,
    is_float: bool,
    out: &mut Vec<f32>,
) {
    if is_float && bits == 32 {
        let samples = std::slice::from_raw_parts(ptr as *const f32, frames * channels);
        for frame in samples.chunks_exact(channels) {
            let sum: f32 = frame.iter().copied().sum();
            out.push(sum / channels as f32);
        }
    } else if bits == 16 {
        let samples = std::slice::from_raw_parts(ptr as *const i16, frames * channels);
        for frame in samples.chunks_exact(channels) {
            let sum: f32 = frame.iter().map(|&s| (s as f32) / 32768.0).sum();
            out.push(sum / channels as f32);
        }
    } else {
        out.resize(out.len() + frames, 0.0);
    }
}
