import React, { useEffect, useRef, useState } from 'react';
import { animate, createScope, stagger } from 'animejs';
import { ArrowRight, Check, Copy, Cpu, Download, Github, Terminal } from 'lucide-react';
import { CREATOR_CONFIG, RELEASE_CONFIG, ReleaseArtifact, detectClientPlatform } from '@/config/creator';

interface ArchitectureDownloadSectionProps {
  onOpenGuide?: () => void;
}

const CRATES = [
  { name: 'aura-core', desc: 'Track/state models, BrowserSync payloads, settings, and IPC protocol' },
  { name: 'aura-daemon', desc: 'Main Tokio async daemon with browser/MPRIS arbitration and IPC listeners' },
  { name: 'aura-mpris', desc: 'D-Bus MPRIS2 (Linux), Windows SMTC + Core Audio, and macOS osascript poller' },
  { name: 'aura-lyrics', desc: 'LRC / word-sync fetching, YouTube caption sanitization, and latency offset' },
  { name: 'aura-beat', desc: 'PipeWire / WASAPI / ScreenCaptureKit audio tap with 2048-point FFT analysis' },
  { name: 'aura-weather', desc: 'GeoClue2 (Linux) / IP geolocation fallback and MET Norway 6-hour forecast' },
  { name: 'aura-tray', desc: 'SNI D-Bus & native Electron tray menu state and action dispatch' },
  { name: 'aura-sounds', desc: 'Typing companion and feedback sound player (afplay on macOS)' },
  { name: 'aura-diary', desc: 'Local listening history and weekly analytics logger' },
  { name: 'aura-browser', desc: 'Authenticated loopback bridge for Chromium & Firefox companion extension' },
];

type PlatformTab = 'linux' | 'windows' | 'macos' | 'source';

const INSTALL_SNIPPETS: Record<
  PlatformTab,
  {
    title: string;
    subtitle: string;
    commands: string;
    artifact: string;
    primaryDownload?: ReleaseArtifact;
    secondaryDownload?: ReleaseArtifact;
  }
> = {
  linux: {
    title: 'Linux x86_64 (Wayland & X11)',
    subtitle: 'Includes aurastaged, GTK4 + WebKitGTK 6.0 host, compiled web/dist, bundled browser extension, AI Karaoke (PipeWire), and systemd user unit.',
    artifact: RELEASE_CONFIG.linuxTarball.filename,
    primaryDownload: RELEASE_CONFIG.linuxTarball,
    commands: `tar -xJf ${RELEASE_CONFIG.linuxTarball.filename}\ncd Verse\n./install.sh   # installs verse, aurastaged, desktop entry & systemd service`,
  },
  windows: {
    title: 'Windows 10 / 11 (x64)',
    subtitle: 'Bundles Electron UI, aurastaged.exe over loopback TCP 127.0.0.1:8766, SMTC + WASAPI FFT, YouTube browser sync, and native tray auto-update.',
    artifact: `${RELEASE_CONFIG.windowsExe.filename} (${RELEASE_CONFIG.windowsExe.size})`,
    primaryDownload: RELEASE_CONFIG.windowsExe,
    secondaryDownload: RELEASE_CONFIG.windowsPortable,
    commands: `# Run downloaded Setup Installer:\n.\\${RELEASE_CONFIG.windowsExe.filename}\n\n# Or build portable + setup from source:\n.\\windows\\build_windows.ps1`,
  },
  macos: {
    title: 'macOS 13+ (Apple Silicon · arm64)',
    subtitle: 'Ad-hoc signed Electron + aurastaged DMG using ScreenCaptureKit system audio FFT, osascript (Apple Music & Spotify), and YouTube browser sync. In-app updater checks for new macOS DMGs (auto-install is Windows-only; Karaoke requires Linux PipeWire).',
    artifact: `${RELEASE_CONFIG.macosDmg.filename} (${RELEASE_CONFIG.macosDmg.size})`,
    primaryDownload: RELEASE_CONFIG.macosDmg,
    commands: `# 1. Open ${RELEASE_CONFIG.macosDmg.filename} and drag Verse.app to /Applications\n# 2. First launch (unsigned DMG Gatekeeper clearance):\nxattr -cr /Applications/Verse.app\nopen /Applications/Verse.app`,
  },
  source: {
    title: 'Build from Source (Rust 1.80+ · Node 20+)',
    subtitle: 'Compile the async Rust daemon and React/WebGL desktop overlay directly from the repository.',
    artifact: 'github.com/entusedglue3125/AuraStage',
    commands: `git clone https://github.com/entusedglue3125/AuraStage.git\ncd AuraStage\ncargo build --release --bin aurastaged\n(cd web && npm ci && npm run build)\n./install.sh`,
  },
};

export const ArchitectureDownloadSection: React.FC<ArchitectureDownloadSectionProps> = React.memo(({ onOpenGuide }) => {
  const cratesGridRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<PlatformTab>(() => detectClientPlatform());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const grid = cratesGridRef.current;
    if (!grid) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let played = false;
    let scope: ReturnType<typeof createScope> | null = null;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (played || !entry?.isIntersecting) return;
        played = true;
        scope = createScope({ root: grid }).add(() => {
          animate('[data-anime-crate]', {
            opacity: [0, 1],
            translateY: [12, 0],
            duration: 460,
            delay: stagger(35, { from: 'first' }),
            ease: 'outQuart',
          });
        });
        obs.disconnect();
      },
      { threshold: 0.15 }
    );
    obs.observe(grid);
    return () => {
      obs.disconnect();
      scope?.revert();
    };
  }, []);

  const activeSnippet = INSTALL_SNIPPETS[tab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet.commands);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <>
      {/* Architecture & Crates */}
      <section
        id="architecture"
        className="mx-auto w-full max-w-[1360px] px-6 py-20 md:px-10 md:py-24"
      >
        <div data-reveal="header" className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Two-Tier Client / Rust Daemon
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Powered by aurastaged &amp; 10 Modular Rust Crates
            </h2>
          </div>
          <p className="max-w-md text-sm text-muted-foreground">
            Zero-latency IPC over Unix Domain Sockets on Linux/macOS and authenticated loopback TCP (127.0.0.1:8766) on Windows.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div data-reveal="left" className="verse-card min-w-0 rounded-2xl p-6 lg:col-span-5">
            <div className="mb-4 flex items-center gap-2.5">
              <Cpu className="h-4 w-4 text-zinc-600 dark:text-zinc-400" strokeWidth={1.5} />
              <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">Platform Pipelines</h3>
            </div>

            <div className="flex flex-col gap-3">
              <div data-reveal="up" className="verse-glass-inset rounded-xl p-4">
                <div className="font-mono text-xs font-semibold text-zinc-950 dark:text-white">
                  Linux · Wayland &amp; X11
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  GTK4 + WebKitGTK 6.0 host, Python HTTP bridge, MPRIS2 D-Bus media tracking, PipeWire 2048-pt FFT, local ONNX AI Karaoke, and SNI tray.
                </p>
              </div>
              <div data-reveal="up" className="verse-glass-inset rounded-xl p-4">
                <div className="font-mono text-xs font-semibold text-zinc-950 dark:text-white">
                  Windows 10 / 11 · x64
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  Electron shell, Node.js bridge on 127.0.0.1:8766, SMTC timeline tracker, WASAPI loopback FFT, Core Audio volume, and native auto-update.
                </p>
              </div>
              <div data-reveal="up" className="verse-glass-inset rounded-xl p-4">
                <div className="font-mono text-xs font-semibold text-zinc-950 dark:text-white">
                  macOS 13+ · Apple Silicon (arm64)
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  Electron + unsigned DMG, ScreenCaptureKit system audio FFT, osascript (Apple Music &amp; Spotify), afplay feedback, and IP geolocation fallback.
                </p>
              </div>
              <div data-reveal="up" className="verse-glass-inset rounded-xl p-4">
                <div className="font-mono text-xs font-semibold text-zinc-950 dark:text-white">
                  Desktop Shortcuts
                </div>
                <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                  Space Play/Pause · K Karaoke · M Edit · S Settings · E Expand · 1–0 Styles
                </p>
              </div>
            </div>
          </div>

          <div data-reveal="right" className="verse-card min-w-0 rounded-2xl p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Terminal className="h-4 w-4 text-zinc-700 dark:text-zinc-300" strokeWidth={1.5} />
                <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">Rust Workspace Crates</h3>
              </div>
              <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">Rust 1.80+ · Tokio</span>
            </div>

            <div ref={cratesGridRef} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CRATES.map((c) => (
                <div
                  key={c.name}
                  data-anime-crate
                  className="verse-glass-inset rounded-xl p-3"
                >
                  <div className="font-mono text-xs font-medium text-zinc-950 dark:text-zinc-100">
                    crates/{c.name}
                  </div>
                  <div className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">{c.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Downloads & Install */}
      <section
        id="download"
        className="mx-auto w-full max-w-[1360px] px-6 pb-24 pt-6 md:px-10"
      >
        <div data-reveal="pop" className="verse-card min-w-0 rounded-2xl p-6 md:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-950/10 pb-5 dark:border-white/[0.08]">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] dark:border-white/10 dark:bg-[#09090b]">
                <Download className="h-4 w-4 text-zinc-800 dark:text-zinc-200" strokeWidth={1.5} />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-zinc-950 dark:text-white">
                  Install AuraStage Desktop
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Linux, Windows 10/11, macOS (Apple Silicon) releases and source build instructions.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg border border-zinc-950/15 bg-zinc-200/80 p-1 dark:border-white/10 dark:bg-[#09090b]">
              {(['linux', 'windows', 'macos', 'source'] as PlatformTab[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setTab(p)}
                  className={`rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                    tab === p
                      ? 'border-zinc-950/20 bg-zinc-950/10 text-zinc-950 dark:border-white/20 dark:bg-white/[0.12] dark:text-white'
                      : 'border-transparent text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {p === 'macos' ? 'macOS' : p.charAt(0).toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div data-reveal="left" className="flex min-w-0 flex-col justify-between gap-4 lg:col-span-5">
              <div>
                <h3 className="text-base font-medium text-zinc-950 dark:text-white">{activeSnippet.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {activeSnippet.subtitle}
                </p>
              </div>
              <div className="verse-glass-inset truncate rounded-xl px-4 py-3 font-mono text-xs text-zinc-900 dark:text-zinc-200">
                Package: {activeSnippet.artifact}
              </div>
              <div className="flex flex-wrap gap-2.5 pt-1">
                {activeSnippet.primaryDownload && (
                  <a
                    href={activeSnippet.primaryDownload.url}
                    download={activeSnippet.primaryDownload.filename}
                    data-download-platform={tab}
                    className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 font-mono text-xs font-semibold text-white transition-transform duration-150 hover:bg-zinc-800 active:translate-y-[1px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{activeSnippet.primaryDownload.label}</span>
                    <span className="text-[10px] font-normal text-zinc-300 dark:text-zinc-600">
                      {activeSnippet.primaryDownload.size}
                    </span>
                  </a>
                )}
                {activeSnippet.secondaryDownload && (
                  <a
                    href={activeSnippet.secondaryDownload.url}
                    download={activeSnippet.secondaryDownload.filename}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-4 py-2 font-mono text-xs text-zinc-800 transition hover:border-zinc-950/30 hover:text-zinc-950 active:translate-y-[1px] dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{activeSnippet.secondaryDownload.label}</span>
                  </a>
                )}
                {onOpenGuide && (
                  <button
                    type="button"
                    onClick={onOpenGuide}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 font-mono text-xs transition ${
                      activeSnippet.primaryDownload
                        ? 'border border-zinc-950/15 bg-zinc-950/[0.05] text-zinc-800 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white'
                        : 'bg-zinc-950 font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white'
                    }`}
                  >
                    <span>Open Install Guide &amp; Creator</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <a
                  href={CREATOR_CONFIG.githubRepo}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-4 py-2 font-mono text-xs text-zinc-800 transition hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                >
                  <Github className="h-3.5 w-3.5" />
                  <span>GitHub Repo</span>
                </a>
              </div>
            </div>

            <div data-reveal="right" className="relative min-w-0 lg:col-span-7">
              <div className="flex items-center justify-between rounded-t-xl border border-b-0 border-zinc-950/15 bg-zinc-950/[0.05] px-4 py-2 dark:border-white/15 dark:bg-white/[0.06]">
                <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300">Shell</span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex items-center gap-1.5 rounded-md border border-zinc-950/15 bg-white/80 px-2.5 py-1 font-mono text-[11px] text-zinc-800 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.08] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="verse-glass-inset overflow-x-auto rounded-b-xl border-t-0 p-4 font-mono text-xs leading-relaxed text-zinc-900 dark:text-zinc-100">
                <code>{activeSnippet.commands}</code>
              </pre>
            </div>
          </div>
        </div>
      </section>
    </>
  );
});
