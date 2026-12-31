import React, { memo, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Cpu,
  Globe,
  MicOff,
  Music,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';

interface KaraokeSyncSectionProps {
  primaryColor: string;
}

type KaraokeProfile = 'cpu' | 'gpu';
type BrowserTarget = 'chromium' | 'firefox';
type SyncModeId = 'auto' | 'captions' | 'lyrics';

const KARAOKE_PROFILES: Record<
  KaraokeProfile,
  {
    label: string;
    model: string;
    footprint: string;
    detail: string;
  }
> = {
  cpu: {
    label: 'CPU Default',
    model: 'UVR_MDXNET_1_9703.onnx',
    footprint: '~28 MB · <1 GB RAM · 0 VRAM',
    detail: 'Default local ONNX Runtime streaming profile designed to run smoothly without a discrete GPU.',
  },
  gpu: {
    label: 'NVIDIA CUDA',
    model: 'UVR-MDX-NET-Inst_HQ_3.onnx',
    footprint: 'CUDA · High separation clarity',
    detail: 'Optional GPU-accelerated model downloaded on demand with in-app install progress tracking.',
  },
};

const BROWSER_TARGETS: Record<
  BrowserTarget,
  {
    label: string;
    browsers: string;
    loaderUrl: string;
    detail: string;
  }
> = {
  chromium: {
    label: 'Chromium',
    browsers: 'Chrome · Chromium · Brave · Edge',
    loaderUrl: 'chrome://extensions',
    detail: 'Unpacked or zipped MV3 companion extension bundled inside the desktop release.',
  },
  firefox: {
    label: 'Firefox 128+',
    browsers: 'Firefox Desktop (Gecko ID)',
    loaderUrl: 'about:debugging#/runtime/this-firefox',
    detail: 'Manifest is auto-transformed on export with Gecko ID verse-sync@aurastage.app.',
  },
};

const SYNC_MODES: Record<SyncModeId, { label: string; desc: string }> = {
  auto: {
    label: 'Smart Auto',
    desc: 'Uses synced YouTube captions when clean, falling back to LRCLIB lyrics seamlessly.',
  },
  captions: {
    label: 'Captions First',
    desc: 'Prefers timed YouTube / YT Music tracks (json3, XML, VTT) with manual tracks over ASR.',
  },
  lyrics: {
    label: 'Lyrics First',
    desc: 'Keeps browser playback sync active while prioritizing studio LRC word-sync lyrics.',
  },
};

export const KaraokeSyncSection: React.FC<KaraokeSyncSectionProps> = memo(({ primaryColor }) => {
  const [profile, setProfile] = useState<KaraokeProfile>('cpu');
  const [browser, setBrowser] = useState<BrowserTarget>('chromium');
  const [syncMode, setSyncMode] = useState<SyncModeId>('auto');

  const activeProfile = KARAOKE_PROFILES[profile];
  const activeBrowser = BROWSER_TARGETS[browser];
  const activeSync = SYNC_MODES[syncMode];

  return (
    <section
      id="sync"
      className="mx-auto w-full max-w-[1360px] px-6 py-20 md:px-10 md:py-24"
    >
      <div
        data-reveal="header"
        className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end"
      >
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            Local ONNX · Companion MV3 Extension
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            AI Karaoke &amp; YouTube Browser Sync
          </h2>
        </div>
        <p className="max-w-md text-pretty text-sm text-muted-foreground">
          Real-time local vocal separation on Linux PipeWire and loopback-secured YouTube / YouTube Music caption sync across Chromium and&nbsp;Firefox.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Card: Studio AI Karaoke Vocal Remover */}
        <article
          data-reveal="left"
          className="verse-card flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-6 lg:col-span-6"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] dark:border-white/15 dark:bg-white/[0.06]">
                  <MicOff className="h-4 w-4 text-zinc-900 dark:text-zinc-100" strokeWidth={1.6} />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                    AI Karaoke Mode
                  </h3>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                    Shortcut K · Local ONNX Runtime
                  </p>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="Karaoke model profile"
                className="flex gap-1 rounded-lg border border-zinc-950/15 bg-zinc-200/80 p-0.5 dark:border-white/10 dark:bg-[#09090b]"
              >
                {(['cpu', 'gpu'] as KaraokeProfile[]).map((key) => {
                  const selected = profile === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setProfile(key)}
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        selected
                          ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {KARAOKE_PROFILES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Signal flow diagram (no caption below) */}
            <div className="mt-5 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 border-y border-zinc-950/10 py-4 sm:gap-2 dark:border-white/[0.08]">
              <div className="min-w-0 text-center">
                <AudioLines className="mx-auto h-4 w-4 text-zinc-800 dark:text-zinc-200" strokeWidth={1.6} />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  PipeWire
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              <div className="min-w-0 text-center">
                <Cpu
                  className="mx-auto h-4 w-4"
                  strokeWidth={1.6}
                  style={{ color: primaryColor }}
                />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  ONNX
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              <div className="min-w-0 text-center">
                <Sparkles className="mx-auto h-4 w-4 text-zinc-800 dark:text-zinc-200" strokeWidth={1.6} />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  Instrumental
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-950/10 pb-3 dark:border-white/10">
              <span className="font-mono text-xs font-medium text-zinc-950 dark:text-zinc-100">
                {activeProfile.model}
              </span>
              <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                {activeProfile.footprint}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {activeProfile.detail}
            </p>

            <dl className="mt-5 divide-y divide-zinc-950/10 border-t border-zinc-950/10 text-xs dark:divide-white/[0.08] dark:border-white/[0.08]">
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                  <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Mix &amp; Scope</span>
                </dt>
                <dd className="text-right text-zinc-800 dark:text-zinc-200">
                  0–100% vocal slider, quick Mute, Active Player or All Media
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                  Timing &amp; Telemetry
                </dt>
                <dd className="text-right text-zinc-800 dark:text-zinc-200">
                  Auto lyric latency compensation, live RAM, sink &amp; stream readout
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                  Recovery
                </dt>
                <dd className="text-right text-zinc-800 dark:text-zinc-200">
                  Fail-safe Reset Audio Routing with process-death cleanup
                </dd>
              </div>
            </dl>
          </div>

          <p className="mt-5 border-t border-zinc-950/10 pt-3.5 font-mono text-[11px] text-zinc-600 dark:border-white/[0.08] dark:text-zinc-400">
            Platform note: Linux PipeWire supported today. Windows &amp; macOS show an honest unsupported notice until virtual audio loopback ships.
          </p>
        </article>

        {/* Right Card: YouTube & Browser Extension Sync */}
        <article
          data-reveal="right"
          className="verse-card flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-6 lg:col-span-6"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] dark:border-white/15 dark:bg-white/[0.06]">
                  <Radio className="h-4 w-4 text-zinc-900 dark:text-zinc-100" strokeWidth={1.6} />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                    YouTube &amp; Browser Sync
                  </h3>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                    Verse-Browser-Extension.zip · MV3
                  </p>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="Target browser"
                className="flex gap-1 rounded-lg border border-zinc-950/15 bg-zinc-200/80 p-0.5 dark:border-white/10 dark:bg-[#09090b]"
              >
                {(['chromium', 'firefox'] as BrowserTarget[]).map((key) => {
                  const selected = browser === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setBrowser(key)}
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        selected
                          ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {BROWSER_TARGETS[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Signal flow diagram (no caption below) */}
            <div className="mt-5 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 border-y border-zinc-950/10 py-4 sm:gap-2 dark:border-white/[0.08]">
              <div className="min-w-0 text-center">
                <Globe className="mx-auto h-4 w-4 text-zinc-800 dark:text-zinc-200" strokeWidth={1.6} />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  YouTube
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              <div className="min-w-0 text-center">
                <ShieldCheck
                  className="mx-auto h-4 w-4"
                  strokeWidth={1.6}
                  style={{ color: primaryColor }}
                />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  127.0.0.1
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
              <div className="min-w-0 text-center">
                <Music className="mx-auto h-4 w-4 text-zinc-800 dark:text-zinc-200" strokeWidth={1.6} />
                <div className="mt-1.5 font-mono text-[11px] font-semibold leading-tight text-zinc-950 dark:text-white">
                  Lyrics
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-950/10 pb-3 dark:border-white/10">
              <span className="font-mono text-xs font-medium text-zinc-950 dark:text-zinc-100">
                {activeBrowser.browsers}
              </span>
              <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                {activeBrowser.loaderUrl}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {activeBrowser.detail}
            </p>

            {/* Sync mode switcher */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Sync Mode
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['auto', 'captions', 'lyrics'] as SyncModeId[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSyncMode(mode)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      syncMode === mode
                        ? 'border-zinc-950/35 bg-zinc-950 text-white dark:border-white/30 dark:bg-white/15 dark:text-white'
                        : 'border-zinc-950/15 bg-zinc-950/[0.04] text-zinc-700 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/10 dark:bg-[#09090b]/70 dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-zinc-200'
                    }`}
                  >
                    {SYNC_MODES[mode].label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-xs text-zinc-700 dark:text-zinc-300">{activeSync.desc}</p>

            <dl className="mt-4 divide-y divide-zinc-950/10 border-t border-zinc-950/10 text-xs dark:divide-white/[0.08] dark:border-white/[0.08]">
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                  3-Layer Capture
                </dt>
                <dd className="text-right text-zinc-800 dark:text-zinc-200">
                  /api/timedtext intercept, track API fetch &amp; DOM fallback
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                  Languages &amp; Control
                </dt>
                <dd className="text-right text-zinc-800 dark:text-zinc-200">
                  auto, en, es, fr, de, ja, ko, hi, pt · play/pause, seek &amp; skip
                </dd>
              </div>
            </dl>
          </div>

          <p className="mt-5 border-t border-zinc-950/10 pt-3.5 font-mono text-[11px] text-zinc-600 dark:border-white/[0.08] dark:text-zinc-400">
            Security: 48-hex pairing token (0600 perms), constant-time verification, strictly loopback-only HTTP bridge.
          </p>
        </article>
      </div>
    </section>
  );
});
