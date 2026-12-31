import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, createScope, createTimeline, spring, stagger, svg } from 'animejs';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useLenis } from 'lenis/react';
import { RollingText } from '@/components/ui/danilo-effects';

gsap.registerPlugin(useGSAP, ScrollTrigger, Flip, ScrambleTextPlugin);
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  Download,
  FolderGit2,
  Github,
  Globe,
  History,
  Instagram,
  Keyboard,
  Linkedin,
  Mail,
  Send,
  Terminal,
  User,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/glass-card';
import { LiquidGlassNavPill } from '@/components/ui/liquid-glass-tab-bar';
import { SunMoonThemeToggle } from '@/components/ui/sun-moon-theme-toggle';
import { AsciiRenderMode } from '@/components/ui/ascii-dither-shader';
import { CREATOR_CONFIG, RECENT_UPDATES, RELEASE_CONFIG, ReleaseArtifact, detectClientPlatform } from '@/config/creator';

interface DownloadGuidePageProps {
  primaryColor: string;
  asciiMode: AsciiRenderMode;
  onToggleAsciiMode: () => void;
  onNavigateHome: () => void;
}

type PlatformKey = 'linux' | 'windows' | 'macos' | 'source';

interface InstallStep {
  step: string;
  title: string;
  detail: string;
  command: string;
}

const PLATFORM_GUIDES: Record<
  PlatformKey,
  {
    label: string;
    badge: string;
    summary: string;
    artifactPath: string;
    primaryDownload?: ReleaseArtifact;
    secondaryDownload?: ReleaseArtifact;
    requirements: string[];
    steps: InstallStep[];
  }
> = {
  linux: {
    label: 'Linux x86_64',
    badge: 'Wayland · X11 · GTK4 + WebKitGTK 6.0',
    summary:
      'Self-contained Linux release bundling the aurastaged Rust daemon, Python GTK4 desktop overlay host, compiled React/WebGL UI, icons, and systemd user service.',
    artifactPath: RELEASE_CONFIG.linuxTarball.filename,
    primaryDownload: RELEASE_CONFIG.linuxTarball,
    requirements: [
      'Debian/Ubuntu: sudo apt install libgtk-4-dev libwebkitgtk-6.0-dev libpipewire-0.3-dev python3-gi',
      'Fedora: sudo dnf install gtk4-devel webkitgtk6.0-devel pipewire-devel python3-gobject',
      'Arch Linux: sudo pacman -S gtk4 webkitgtk-6.0 pipewire python-gobject',
    ],
    steps: [
      {
        step: '01',
        title: 'Extract Release Archive',
        detail: 'Download or unpack the Linux release tarball from GitHub Releases.',
        command: `tar -xJf ${RELEASE_CONFIG.linuxTarball.filename}\ncd Verse`,
      },
      {
        step: '02',
        title: 'Install Daemon, Runner & Desktop Entry',
        detail:
          'Installs aurastaged to ~/.local/bin, seeds ~/.config/aurastage/, and registers the systemd user unit.',
        command: `./install.sh`,
      },
      {
        step: '03',
        title: 'Launch Verse or Check Service Status',
        detail:
          'Run portable mode with ./run.sh or start the installed verse command and verify MPRIS2 + PipeWire.',
        command: `verse\nsystemctl --user status aurastaged.service`,
      },
    ],
  },
  windows: {
    label: 'Windows 10 / 11',
    badge: 'SMTC · WASAPI FFT · Loopback 127.0.0.1:8766',
    summary:
      'Native Electron overlay paired with aurastaged.exe using Windows SMTC timeline stabilization, WASAPI loopback 2048-point FFT, YouTube browser sync, and native tray auto-update.',
    artifactPath: `${RELEASE_CONFIG.windowsExe.filename} (${RELEASE_CONFIG.windowsExe.size})`,
    primaryDownload: RELEASE_CONFIG.windowsExe,
    secondaryDownload: RELEASE_CONFIG.windowsPortable,
    requirements: [
      'Windows 10 (1903+) or Windows 11 x64',
      'VC++ 2015-2022 Redistributable (auto-bundled in Setup installer)',
      'Note: AI Karaoke vocal removal currently requires Linux PipeWire',
    ],
    steps: [
      {
        step: '01',
        title: 'Download & Run Windows Setup (.exe)',
        detail: `Download ${RELEASE_CONFIG.windowsExe.filename} directly below and run the installer (or extract the portable .zip).`,
        command: `# Run downloaded Setup Installer:\n.\\${RELEASE_CONFIG.windowsExe.filename}`,
      },
      {
        step: '02',
        title: 'Build Locally from PowerShell (Optional)',
        detail: 'Compile both aurastaged.exe and the Electron tray shell cleanly from repo root.',
        command: `.\\windows\\build_windows.ps1\n\n# Or portable-only without Inno Setup:\n.\\windows\\build_windows.ps1 -SkipInstaller`,
      },
      {
        step: '03',
        title: 'Verify SMTC & WASAPI Connection',
        detail: 'Play any track in Spotify, browser, or local player; tray connects on 127.0.0.1:8766.',
        command: `netstat -ano | findstr 8766`,
      },
    ],
  },
  macos: {
    label: 'macOS (Apple Silicon)',
    badge: 'ScreenCaptureKit · osascript · Ad-hoc arm64 DMG',
    summary:
      'Electron + aurastaged desktop app for Apple Silicon (arm64) using ScreenCaptureKit system audio FFT, osascript (Apple Music & Spotify), afplay feedback, IP geolocation weather, and bundled YouTube browser sync.',
    artifactPath: `${RELEASE_CONFIG.macosDmg.filename} (${RELEASE_CONFIG.macosDmg.size})`,
    primaryDownload: RELEASE_CONFIG.macosDmg,
    requirements: [
      'macOS 13.0 (Ventura) or newer on Apple Silicon (arm64)',
      'Ad-hoc signed DMG (no Apple Developer ID): first launch may require Gatekeeper approval or xattr -cr',
      'Screen Recording permission required for ScreenCaptureKit audio capture (in-app updater checks macOS DMGs; auto-install is Windows-only; Karaoke requires Linux PipeWire)',
    ],
    steps: [
      {
        step: '01',
        title: 'Download DMG & Drag to Applications',
        detail: `Open ${RELEASE_CONFIG.macosDmg.filename} from GitHub Releases and drag Verse.app into /Applications.`,
        command: `# After downloading ${RELEASE_CONFIG.macosDmg.filename}:\nopen ${RELEASE_CONFIG.macosDmg.filename}`,
      },
      {
        step: '02',
        title: 'Clear Quarantine Flag (Unsigned First Launch)',
        detail: 'Because the arm64 DMG is currently unsigned, either Right-click → Open or remove the quarantine attribute once.',
        command: `xattr -cr /Applications/Verse.app\nopen /Applications/Verse.app`,
      },
      {
        step: '03',
        title: 'Grant Screen Recording & Play Media',
        detail: 'Approve Screen & System Audio Recording for FFT reactivity, then play music in Apple Music, Spotify, or YouTube (with the bundled MV3 extension).',
        command: `# Check ScreenCaptureKit permission in System Settings:\nopen "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"`,
      },
    ],
  },
  source: {
    label: 'Build from Source',
    badge: 'Rust 1.80+ · Cargo · Node.js 20+ · AppImage',
    summary:
      'Clone the full multi-crate Rust workspace and TypeScript WebGL frontend directly from GitHub and build optimized release binaries.',
    artifactPath: 'github.com/entusedglue3125/AuraStage',
    requirements: [
      'Rust toolchain (rustc / cargo 1.80+) and Cargo workspace dependencies',
      'Node.js 20+ and npm for building web/dist',
      'Python 3.11+ with PyGObject (Linux) or Electron (Windows)',
    ],
    steps: [
      {
        step: '01',
        title: 'Clone Repository',
        detail: 'Fetch the Verse / AuraStage monorepo with all 10 Rust daemon crates.',
        command: `git clone ${CREATOR_CONFIG.githubRepo}.git\ncd AuraStage`,
      },
      {
        step: '02',
        title: 'Compile Rust Daemon & React WebGL UI',
        detail: 'Build aurastaged in release mode and bundle the frontend workspace.',
        command: `cargo build --release --bin aurastaged\n(cd web && npm ci && npm run build)`,
      },
      {
        step: '03',
        title: 'Install or Package AppImage',
        detail: 'Install locally via ./install.sh or generate a standalone Linux AppImage.',
        command: `./install.sh\n# Optional standalone AppImage:\n./package_appimage.sh`,
      },
    ],
  },
};

const SHORTCUTS = [
  { keys: 'Space', desc: 'Play / Pause media playback' },
  { keys: 'K', desc: 'Toggle AI Karaoke Mode (Linux PipeWire)' },
  { keys: 'E', desc: 'Expand or collapse Dynamic Island' },
  { keys: 'M', desc: 'Move & 8-way resize lyrics overlay' },
  { keys: 'S', desc: 'Toggle Quick Settings / Verse Studio' },
  { keys: '1 - 0', desc: 'Switch across kinetic lyric engines' },
];

const DOWNLOAD_NAV_ITEMS = [
  { id: 'install-guide', label: 'Install Guide' },
  { id: 'recent-updates', label: 'Recent Updates' },
  { id: 'repo-release', label: 'GitHub Repo' },
  { id: 'creator', label: 'About Creator' },
  { id: 'contact', label: 'Contact Me' },
];

export const DownloadGuidePage: React.FC<DownloadGuidePageProps> = memo(
  ({ primaryColor, asciiMode, onToggleAsciiMode, onNavigateHome }) => {
    const pageRootRef = useRef<HTMLDivElement | null>(null);
    const guideUnderlineRef = useRef<SVGPathElement | null>(null);
    const badgePillRef = useRef<HTMLSpanElement | null>(null);
    const platformBarRef = useRef<HTMLDivElement | null>(null);
    const platformFlipStateRef = useRef<ReturnType<typeof Flip.getState> | null>(null);
    const stampBtnRef = useRef<HTMLButtonElement | null>(null);
    const stepsListRef = useRef<HTMLDivElement | null>(null);
    const creatorLinksRef = useRef<HTMLDivElement | null>(null);
    const [platform, setPlatform] = useState<PlatformKey>(() => detectClientPlatform());
    const [selectedReleaseVersion, setSelectedReleaseVersion] = useState<string>(
      () => RECENT_UPDATES[0]?.version ?? RELEASE_CONFIG.version
    );
    const [activeNavId, setActiveNavId] = useState<string>('install-guide');
    const scrollLockUntilRef = useRef<number>(0);
    const lenis = useLenis();
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [contactName, setContactName] = useState('');
    const [contactSubject, setContactSubject] = useState('Verse App Inquiry');
    const [contactMessage, setContactMessage] = useState('');

    const guide = PLATFORM_GUIDES[platform];
    const selectedUpdate =
      RECENT_UPDATES.find((entry) => entry.version === selectedReleaseVersion) ?? RECENT_UPDATES[0];

    useEffect(() => {
      const root = pageRootRef.current;
      const line = guideUnderlineRef.current;
      if (!root) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const scope = createScope({ root }).add(() => {
        const tl = createTimeline({ defaults: { ease: 'outQuart' } });
        tl.add('[data-guide-hero]', {
          opacity: [0, 1],
          translateY: [16, 0],
          duration: 540,
          delay: stagger(55),
        });
        if (line) {
          tl.add(
            svg.createDrawable(line),
            {
              draw: ['0 0', '0 1'],
              duration: 820,
              ease: 'outExpo',
            },
            180
          );
        }
      });
      return () => scope.revert();
    }, []);

    useGSAP(
      () => {
        const mm = gsap.matchMedia();
        mm.add('(prefers-reduced-motion: no-preference)', () => {
          gsap.fromTo(
            '[data-guide-drift="left"]',
            { xPercent: -3 },
            {
              xPercent: 4,
              ease: 'none',
              scrollTrigger: {
                trigger: '.guide-editorial-band',
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.7,
              },
            }
          );
          gsap.fromTo(
            '[data-guide-drift="right"]',
            { xPercent: 4 },
            {
              xPercent: -3,
              ease: 'none',
              scrollTrigger: {
                trigger: '.guide-editorial-band',
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.7,
              },
            }
          );
          if (stampBtnRef.current) {
            gsap.to(stampBtnRef.current, {
              rotation: 360,
              duration: 18,
              repeat: -1,
              ease: 'none',
            });
          }
        });
        return () => mm.revert();
      },
      { scope: pageRootRef }
    );

    useEffect(() => {
      const container = stepsListRef.current;
      if (!container) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const scope = createScope({ root: container }).add(() => {
        animate('[data-anime-step]', {
          opacity: [0, 1],
          translateY: [14, 0],
          duration: 420,
          delay: stagger(65),
          ease: 'outQuart',
        });
      });
      if (badgePillRef.current) {
        animate(badgePillRef.current, {
          scale: [0.9, 1],
          duration: 420,
          ease: spring({ stiffness: 280, damping: 15 }),
        });
        gsap.to(badgePillRef.current, {
          duration: 0.45,
          scrambleText: {
            text: guide.badge,
            chars: 'upperCase',
            speed: 0.7,
          },
        });
      }
      return () => scope.revert();
    }, [platform, guide.badge]);

    const handlePlatformChange = (nextKey: PlatformKey) => {
      if (nextKey === platform) return;
      if (
        platformBarRef.current &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        platformFlipStateRef.current = Flip.getState(
          platformBarRef.current.querySelectorAll('[data-flip-id="dl-platform-bg"]')
        );
      }
      setPlatform(nextKey);
    };

    useLayoutEffect(() => {
      if (!platformFlipStateRef.current) return;
      Flip.from(platformFlipStateRef.current, {
        duration: 0.38,
        ease: 'power3.out',
        absolute: true,
      });
      platformFlipStateRef.current = null;
    }, [platform]);

    useEffect(() => {
      const container = creatorLinksRef.current;
      if (!container) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      let played = false;
      let scope: ReturnType<typeof createScope> | null = null;
      const obs = new IntersectionObserver(
        ([entry]) => {
          if (played || !entry?.isIntersecting) return;
          played = true;
          scope = createScope({ root: container }).add(() => {
            animate('[data-anime-social]', {
              opacity: [0, 1],
              translateY: [14, 0],
              duration: 480,
              delay: stagger(55),
              ease: 'outQuart',
            });
          });
          obs.disconnect();
        },
        { threshold: 0.15 }
      );
      obs.observe(container);
      return () => {
        obs.disconnect();
        scope?.revert();
      };
    }, []);

    useEffect(() => {
      const obs = new IntersectionObserver(
        (entries) => {
          if (performance.now() < scrollLockUntilRef.current) return;
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
          if (visible?.target?.id) {
            setActiveNavId(visible.target.id);
          }
        },
        { rootMargin: '-25% 0px -45% 0px', threshold: [0.15, 0.4] }
      );
      for (const item of DOWNLOAD_NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (el) obs.observe(el);
      }
      return () => obs.disconnect();
    }, []);

    const copyText = async (key: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
      } catch {
        // clipboard permission fallback
      }
    };

    const handleNavSelect = (id: string) => {
      scrollLockUntilRef.current = performance.now() + 1000;
      setActiveNavId(id);
      const target = document.getElementById(id);
      if (!target) return;
      if (lenis) {
        lenis.scrollTo(target, { offset: -88, duration: 0.95 });
      } else {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    };

    const handleSendMail = (e: React.FormEvent) => {
      e.preventDefault();
      const subj = encodeURIComponent(contactSubject.trim() || 'Verse Contact');
      const bodyLines = [
        contactName.trim() ? `From: ${contactName.trim()}` : '',
        '',
        contactMessage.trim() || 'Hi Chakradhar, reaching out regarding Verse.',
      ]
        .filter(Boolean)
        .join('\n');
      window.location.href = `mailto:${CREATOR_CONFIG.gmail}?subject=${subj}&body=${encodeURIComponent(bodyLines)}`;
    };

    const socialCards = [
      {
        id: 'github',
        label: 'GitHub Repository',
        handle: 'entusedglue3125/AuraStage',
        desc: 'Full Rust workspace, Linux/Windows packagers, releases & issue tracker.',
        href: CREATOR_CONFIG.githubRepo,
        icon: Github,
        configured: true,
      },
      {
        id: 'portfolio',
        label: 'Portfolio Website',
        handle: 'chakradhar-portfolio-hazel.vercel.app',
        desc: 'Robotics simulations, CAD hardware mechanisms, AI agents & software builds.',
        href: CREATOR_CONFIG.portfolioUrl,
        icon: Globe,
        configured: Boolean(CREATOR_CONFIG.portfolioUrl),
      },
      {
        id: 'instagram',
        label: 'Instagram',
        handle: CREATOR_CONFIG.instagramHandle,
        desc: 'Desktop setups, shader experiments, hardware builds & behind-the-scenes clips.',
        href: CREATOR_CONFIG.instagramUrl,
        icon: Instagram,
        configured: Boolean(CREATOR_CONFIG.instagramUrl),
      },
      {
        id: 'linkedin',
        label: 'LinkedIn',
        handle: 'in/chakradhar-peela-231b64218',
        desc: 'Engineering profile, robotics projects, optical simulation work & collaborations.',
        href: CREATOR_CONFIG.linkedinUrl,
        icon: Linkedin,
        configured: Boolean(CREATOR_CONFIG.linkedinUrl),
      },
    ];

    return (
      <div ref={pageRootRef} className="relative min-h-screen overflow-x-clip text-foreground">
        {/* Connected Minimal Top Navbar */}
        <header className="fixed inset-x-0 top-0 z-40 px-4 py-3.5 md:px-10">
          <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-cursor="HOME"
                onClick={onNavigateHome}
                className="group flex items-center gap-2 rounded-full border border-white/15 bg-[#09090b]/85 px-3.5 py-1.5 text-xs font-medium text-zinc-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                <RollingText text="Back to Stage" />
              </button>

              <div className="hidden items-center gap-2 rounded-full border border-white/12 bg-[#09090b]/85 px-3 py-1.5 backdrop-blur-md sm:flex">
                <img
                  src="./assets/icons/verse-logo.svg"
                  alt="Verse logo"
                  className="h-4 w-4 rounded"
                />
                <span className="text-xs font-semibold text-zinc-100">
                  Verse · Install &amp; Creator
                </span>
              </div>
            </div>

            <div className="hidden md:flex">
              <LiquidGlassNavPill
                items={DOWNLOAD_NAV_ITEMS}
                activeId={activeNavId}
                onSelect={handleNavSelect}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleAsciiMode}
                title="Toggle background shader mode"
                className="hidden items-center gap-1.5 rounded-full border border-white/12 bg-[#09090b]/85 px-3 py-1.5 font-mono text-[11px] text-zinc-300 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white sm:flex"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: primaryColor }}
                />
                <span>BG: {asciiMode === 'characters' ? 'ASCII' : 'DITHER'}</span>
              </button>
              <SunMoonThemeToggle size={34} defaultTheme="dark" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] px-6 pb-20 pt-24 md:px-10">
          {/* Top Hero + Integrated LiquidGlassTabBar Switcher */}
          <section className="mb-14">
            <div className="verse-card overflow-hidden rounded-3xl p-6 md:p-10">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-6">
                  <p data-guide-hero className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                    Connected Verse Portal · Downloads, Docs &amp; Creator
                  </p>
                  <h1 data-guide-hero className="mt-3 text-balance text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-4xl md:text-5xl">
                    Download &amp;{' '}
                    <span className="relative inline-block">
                      Install Guide
                      <svg
                        viewBox="0 0 360 18"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                        className="absolute -bottom-2 left-0 h-[12px] w-full overflow-visible"
                      >
                        <defs>
                          <linearGradient id="guide-underline-grad" x1="0" x2="1">
                            <stop stopColor="#4d9cff" />
                            <stop offset="0.55" stopColor={primaryColor} />
                            <stop offset="1" stopColor="#a855f7" />
                          </linearGradient>
                        </defs>
                        <path
                          ref={guideUnderlineRef}
                          d="M4 12C90 3 220 3 356 11"
                          className="fill-none stroke-[4] [stroke:url(#guide-underline-grad)] [stroke-linecap:round]"
                        />
                      </svg>
                    </span>
                  </h1>
                  <p data-guide-hero className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                    Deploy Verse across Linux (Wayland / X11 with GTK4 + PipeWire AI Karaoke), Windows 10/11 (Electron + WASAPI SMTC), or macOS 13+ Apple Silicon (ScreenCaptureKit), explore the GitHub repository, or connect with{' '}
                    <span className="font-semibold text-zinc-950 dark:text-white">{CREATOR_CONFIG.name}</span>.
                  </p>

                  <div data-guide-hero className="mt-6 flex flex-wrap items-center gap-3">
                    {(() => {
                      const primary =
                        platform === 'macos'
                          ? RELEASE_CONFIG.macosDmg
                          : platform === 'linux'
                            ? RELEASE_CONFIG.linuxTarball
                            : RELEASE_CONFIG.windowsExe;
                      return (
                        <a
                          href={primary.url}
                          download={primary.filename}
                          data-cursor={platform === 'macos' ? 'DMG' : platform === 'linux' ? 'TAR' : 'EXE'}
                          className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white transition-transform duration-150 hover:bg-zinc-800 active:translate-y-[1px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <RollingText
                            text={
                              platform === 'macos'
                                ? 'Download macOS (.dmg)'
                                : platform === 'linux'
                                  ? 'Download Linux (.tar.xz)'
                                  : 'Download Windows (.exe)'
                            }
                          />
                        </a>
                      );
                    })()}
                    <a
                      href={CREATOR_CONFIG.githubRepo}
                      target="_blank"
                      rel="noreferrer noopener"
                      data-cursor="REPO"
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-4 text-xs font-medium text-zinc-900 transition hover:border-zinc-950/30 hover:bg-zinc-950/[0.1] dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-100 dark:hover:border-white/30 dark:hover:bg-white/[0.12]"
                    >
                      <Github className="h-4 w-4" />
                      <RollingText text="View GitHub Repo" />
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={`${CREATOR_CONFIG.githubRepo}/releases`}
                      target="_blank"
                      rel="noreferrer noopener"
                      data-cursor="TAG"
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-4 text-xs font-medium text-zinc-900 transition hover:border-zinc-950/30 hover:bg-zinc-950/[0.1] dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-100 dark:hover:border-white/30 dark:hover:bg-white/[0.12]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <RollingText text="All Releases" />
                    </a>
                    <a
                      href={`mailto:${CREATOR_CONFIG.gmail}`}
                      data-cursor="MAIL"
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.04] px-4 font-mono text-xs text-zinc-800 transition hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>{CREATOR_CONFIG.gmail}</span>
                    </a>
                  </div>
                </div>

                {/* Right Frosted Glass Release & Daemon Overview Card */}
                <div data-guide-hero className="min-w-0 lg:col-span-6">
                  <div className="verse-glass-inset rounded-2xl p-5 sm:p-6">
                    <div className="flex items-center justify-between border-b border-zinc-950/10 pb-3 dark:border-white/10">
                      <div className="flex items-center gap-2 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                        <Cpu className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                        <span>Verse Runtime Matrix</span>
                      </div>
                      <span className="rounded-full border border-zinc-950/15 bg-zinc-950/[0.05] px-2.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-300">
                        v{RELEASE_CONFIG.version} · MIT
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-zinc-950/10 bg-zinc-950/[0.04] p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
                        <div className="font-mono text-[11px] font-semibold text-zinc-950 dark:text-white">
                          Linux x86_64
                        </div>
                        <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                          GTK4 · PipeWire FFT · ONNX Karaoke · MPRIS2
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-950/10 bg-zinc-950/[0.04] p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
                        <div className="font-mono text-[11px] font-semibold text-zinc-950 dark:text-white">
                          Windows 10 / 11
                        </div>
                        <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                          Electron · WASAPI FFT · SMTC · Auto-update
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-950/10 bg-zinc-950/[0.04] p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
                        <div className="font-mono text-[11px] font-semibold text-zinc-950 dark:text-white">
                          macOS 13+ arm64
                        </div>
                        <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                          Unsigned DMG · ScreenCaptureKit · osascript
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-950/[0.12] bg-zinc-950/[0.05] px-3.5 py-2.5 font-mono text-[11px] text-zinc-700 dark:border-white/10 dark:bg-black/30 dark:text-zinc-300">
                      <span>Quick Jump:</span>
                      <div className="flex flex-wrap gap-2">
                        {DOWNLOAD_NAV_ITEMS.map((nav) => (
                          <button
                            key={nav.id}
                            type="button"
                            onClick={() => handleNavSelect(nav.id)}
                            className="rounded-md bg-zinc-950/10 px-2 py-0.5 text-[10px] text-zinc-800 hover:bg-zinc-950/20 hover:text-zinc-950 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/15 dark:hover:text-white"
                          >
                            {nav.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section: Step-by-Step Platform Installation Guide */}
          <section id="install-guide" className="mb-16 scroll-mt-24">
            <div data-reveal="header" className="mb-6 flex flex-col justify-between gap-4 border-b border-zinc-950/10 pb-5 dark:border-white/10 md:flex-row md:items-end">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  aurastaged + Desktop Overlay Setup
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
                  Platform Installation Guide
                </h2>
              </div>

              <div
                ref={platformBarRef}
                className="flex flex-wrap gap-1 rounded-xl border border-zinc-950/15 bg-zinc-200/80 p-1 backdrop-blur-md dark:border-white/15 dark:bg-[#09090b]/70"
              >
                {(['linux', 'windows', 'macos', 'source'] as PlatformKey[]).map((key) => {
                  const isActive = platform === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handlePlatformChange(key)}
                      className={`relative rounded-lg px-3.5 py-1.5 font-mono text-xs transition-colors ${
                        isActive
                          ? 'text-white dark:text-zinc-950'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      {isActive && (
                        <span
                          data-flip-id="dl-platform-bg"
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-zinc-950 dark:bg-zinc-100"
                        />
                      )}
                      <span className="relative z-10">{PLATFORM_GUIDES[key].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Summary + Requirements */}
              <div data-reveal="left" className="verse-card flex min-w-0 flex-col justify-between gap-5 rounded-2xl p-6 lg:col-span-5">
                <div>
                  <span
                    ref={badgePillRef}
                    className="inline-flex rounded-full border border-zinc-950/15 bg-zinc-950/[0.05] px-2.5 py-1 font-mono text-[10px] text-zinc-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200"
                  >
                    {guide.badge}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-zinc-950 dark:text-white">{guide.label}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{guide.summary}</p>

                  <div className="mt-5">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                      System Prerequisites
                    </div>
                    <ul className="mt-2.5 space-y-2">
                      {guide.requirements.map((req) => (
                        <li
                          key={req}
                          className="verse-glass-inset rounded-xl px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-zinc-800 dark:text-zinc-200"
                        >
                          {req}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="verse-glass-inset flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                      {guide.primaryDownload ? 'Direct Installer Download' : 'Artifact / Repository'}
                    </div>
                    <div className="truncate font-mono text-xs text-zinc-950 dark:text-zinc-100">
                      {guide.artifactPath}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {guide.primaryDownload ? (
                      <>
                        <a
                          href={guide.primaryDownload.url}
                          download={guide.primaryDownload.filename}
                          data-guide-download={platform}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition-transform duration-150 hover:bg-zinc-800 active:translate-y-[1px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                        >
                          <Download className="h-3 w-3" />
                          <span>{guide.primaryDownload.label}</span>
                        </a>
                        {guide.secondaryDownload && (
                          <a
                            href={guide.secondaryDownload.url}
                            download={guide.secondaryDownload.filename}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] px-2.5 py-1.5 font-mono text-[11px] text-zinc-800 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                          >
                            <Download className="h-3 w-3" />
                            <span>{guide.secondaryDownload.label}</span>
                          </a>
                        )}
                      </>
                    ) : (
                      <a
                        href={CREATOR_CONFIG.githubRepo}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-950 px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                      >
                        <span>Open Repo</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Step-by-step Commands */}
              <div ref={stepsListRef} className="flex min-w-0 flex-col gap-4 lg:col-span-7">
                {guide.steps.map((s) => {
                  const k = `${platform}-${s.step}`;
                  const isCopied = copiedKey === k;
                  return (
                    <div key={k} data-anime-step className="verse-card rounded-2xl p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-semibold text-zinc-950"
                            style={{ backgroundColor: primaryColor }}
                          >
                            {s.step}
                          </span>
                          <h4 className="text-sm font-semibold text-zinc-950 dark:text-white">{s.title}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyText(k, s.command)}
                          className="flex items-center gap-1.5 rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] px-2.5 py-1 font-mono text-[11px] text-zinc-800 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                        >
                          {isCopied ? (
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
                      <p className="mt-2 text-xs text-zinc-700 dark:text-zinc-300">{s.detail}</p>
                      {s.step === '01' && guide.primaryDownload && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <a
                            href={guide.primaryDownload.url}
                            download={guide.primaryDownload.filename}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition-transform duration-150 hover:bg-zinc-800 active:translate-y-[1px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{guide.primaryDownload.label}</span>
                            <span className="text-[10px] font-normal text-zinc-300 dark:text-zinc-600">
                              {guide.primaryDownload.size}
                            </span>
                          </a>
                          {guide.secondaryDownload && (
                            <a
                              href={guide.secondaryDownload.url}
                              download={guide.secondaryDownload.filename}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] px-3 py-1.5 font-mono text-[11px] text-zinc-800 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>{guide.secondaryDownload.label}</span>
                              <span className="text-[10px] text-zinc-600 dark:text-zinc-400">
                                {guide.secondaryDownload.size}
                              </span>
                            </a>
                          )}
                        </div>
                      )}
                      <pre className="verse-glass-inset mt-3 overflow-x-auto rounded-xl p-3.5 font-mono text-xs leading-relaxed text-zinc-900 dark:text-zinc-100">
                        <code>{s.command}</code>
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section: Recent Updates & Release Logs */}
          <section id="recent-updates" className="mb-16 scroll-mt-24">
            <div
              data-reveal="header"
              className="mb-6 flex flex-col justify-between gap-4 border-b border-zinc-950/10 pb-5 dark:border-white/10 md:flex-row md:items-end"
            >
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  Release Changelog · v{RELEASE_CONFIG.version} Latest
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
                  Recent Updates
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Release versions"
                className="flex flex-wrap gap-1 rounded-xl border border-zinc-950/15 bg-zinc-200/80 p-1 backdrop-blur-md dark:border-white/15 dark:bg-[#09090b]/70"
              >
                {RECENT_UPDATES.map((entry) => {
                  const isActive = entry.version === selectedUpdate.version;
                  return (
                    <button
                      key={entry.version}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSelectedReleaseVersion(entry.version)}
                      className={`relative rounded-lg px-3 py-1.5 font-mono text-xs transition-colors ${
                        isActive
                          ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      v{entry.version}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Version Summary Card */}
              <div
                data-reveal="left"
                className="verse-card flex min-w-0 flex-col justify-between gap-5 rounded-2xl p-6 lg:col-span-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-zinc-950 dark:text-white">
                      <History className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                      <span>v{selectedUpdate.version}</span>
                    </div>
                    <span
                      className="rounded-full border border-zinc-950/15 bg-zinc-950/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-medium text-zinc-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200"
                      style={
                        selectedUpdate.latest
                          ? { borderColor: primaryColor, color: primaryColor }
                          : undefined
                      }
                    >
                      {selectedUpdate.latest ? 'Latest · ' : ''}
                      {selectedUpdate.date}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-semibold text-zinc-950 dark:text-white">
                    {selectedUpdate.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {selectedUpdate.summary}
                  </p>

                  <div className="mt-5 flex flex-wrap gap-1.5">
                    {selectedUpdate.platforms.map((plat) => (
                      <span
                        key={plat}
                        className="verse-glass-inset rounded-lg px-2.5 py-1 font-mono text-[10px] text-zinc-800 dark:text-zinc-200"
                      >
                        {plat}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <a
                    href={`${CREATOR_CONFIG.githubRepo}/releases/tag/v${selectedUpdate.version}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 font-mono text-[11px] font-semibold text-white transition-transform duration-150 hover:bg-zinc-800 active:translate-y-[1px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                  >
                    <span>Release v{selectedUpdate.version}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={`${CREATOR_CONFIG.githubRepo}/blob/main/CHANGELOG.md`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-3 py-2 font-mono text-[11px] text-zinc-800 transition hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
                  >
                    <span>Full Log</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Right Structured Release Notes */}
              <div
                role="tabpanel"
                aria-label={`Verse v${selectedUpdate.version} release notes`}
                className="verse-card flex min-w-0 flex-col gap-4 rounded-2xl p-6 lg:col-span-8"
              >
                {selectedUpdate.sections.map((sec) => (
                  <div key={`${selectedUpdate.version}-${sec.label}`}>
                    <div className="mb-2.5 flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            sec.label === 'Added'
                              ? '#10b981'
                              : sec.label === 'Fixed'
                                ? primaryColor
                                : '#60a5fa',
                        }}
                      />
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-700 dark:text-zinc-300">
                        {sec.label}
                      </span>
                    </div>
                    <ul className="space-y-2">
                      {sec.items.map((item) => (
                        <li
                          key={item}
                          className="verse-glass-inset rounded-xl px-3.5 py-2.5 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Section: GitHub Repository & Desktop Shortcuts */}
          <section id="repo-release" className="mb-16 scroll-mt-24">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div data-reveal="left" className="verse-card verse-card-interactive flex min-w-0 flex-col justify-between rounded-2xl p-6 lg:col-span-6">
                <div>
                  <div className="flex items-center gap-2.5 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                    <FolderGit2 className="h-4 w-4 text-zinc-800 dark:text-zinc-200" />
                    <span>Open Source GitHub Repository</span>
                  </div>
                  <h3 className="mt-3 text-xl font-semibold text-zinc-950 dark:text-white">
                    entusedglue3125/AuraStage
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                    Explore all 10 Rust daemon crates (aura-core, aura-daemon, aura-beat, aura-lyrics, aura-mpris, aura-weather, aura-tray, aura-sounds, aura-diary, aura-browser), AI Karaoke &amp; YouTube browser-sync bridges, packaging scripts, and MIT source code.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href={CREATOR_CONFIG.githubRepo}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 font-mono text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                  >
                    <Github className="h-4 w-4" />
                    <span>github.com/entusedglue3125/AuraStage</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText('clone-url', `git clone ${CREATOR_CONFIG.githubRepo}.git`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-3.5 py-2 font-mono text-xs text-zinc-800 hover:border-zinc-950/30 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30"
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    <span>{copiedKey === 'clone-url' ? 'Clone URL Copied' : 'Copy git clone'}</span>
                  </button>
                </div>
              </div>

              <div data-reveal="right" className="verse-card min-w-0 rounded-2xl p-6 lg:col-span-6">
                <div className="mb-4 flex items-center gap-2.5 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                  <Keyboard className="h-4 w-4 text-zinc-800 dark:text-zinc-200" />
                  <span>Desktop Controls &amp; Shortcuts</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SHORTCUTS.map((sc) => (
                    <div
                      key={sc.keys}
                      data-reveal="up"
                      className="verse-glass-inset flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                    >
                      <span className="text-xs text-zinc-700 dark:text-zinc-300">{sc.desc}</span>
                      <kbd className="shrink-0 rounded-md border border-zinc-950/20 bg-zinc-950/[0.07] px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-950 dark:border-white/20 dark:bg-white/10 dark:text-white">
                        {sc.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Editorial Kinetic Typography & Polarity Transition into About Creator */}
          <section className="guide-editorial-band mb-16 -mx-6 overflow-x-clip md:-mx-10">
            <div className="mx-auto max-w-[1440px] px-6 pb-10 md:px-10">
              <div className="flex select-none flex-col gap-1.5 text-[clamp(1.75rem,4.6vw,4rem)] font-semibold uppercase leading-[0.98] tracking-[-0.03em] text-zinc-900 dark:text-zinc-100">
                <div
                  data-guide-drift="left"
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 whitespace-nowrap"
                >
                  <span>10 Rust Crates</span>
                  <span className="inline-flex h-[0.78em] w-[1.6em] overflow-hidden rounded-lg border border-zinc-950/20 align-middle dark:border-white/20">
                    <img
                      src="./assets/screenshots/island_settings.png"
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">Open Source Stack</span>
                </div>
                <div
                  data-guide-drift="right"
                  className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 whitespace-nowrap text-zinc-500 dark:text-zinc-400"
                >
                  <span>Crafted by</span>
                  <span className="inline-flex h-[0.78em] w-[1.6em] overflow-hidden rounded-lg border border-zinc-950/20 align-middle dark:border-white/20">
                    <img
                      src="./assets/screenshots/widget_sleeve.png"
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <span className="text-zinc-950 dark:text-white">{CREATOR_CONFIG.name}</span>
                </div>
              </div>
            </div>

            <div data-reveal="up" className="border-y border-white/10 bg-[#4d9cff] text-zinc-950">
              <div className="mx-auto grid w-full max-w-[1360px] grid-cols-1 items-center gap-6 px-6 py-10 md:grid-cols-12 md:px-10">
                <div className="md:col-span-3">
                  <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-zinc-950/80">
                    Creator · Robotics &amp; Systems
                  </span>
                </div>
                <div className="md:col-span-6">
                  <p className="text-xl font-medium leading-tight tracking-tight text-zinc-950 sm:text-2xl">
                    Built at the intersection of robotics simulation, CAD hardware, AI tooling, and low-latency native desktop graphics.
                  </p>
                </div>
                <div className="flex justify-start md:col-span-3 md:justify-end">
                  <button
                    ref={stampBtnRef}
                    type="button"
                    data-cursor="OPEN"
                    onClick={() => handleNavSelect('creator')}
                    aria-label="Jump to creator profile"
                    className="relative flex h-24 w-24 items-center justify-center rounded-full border border-zinc-950/35 bg-zinc-950/10 font-mono text-[8.5px] font-bold uppercase tracking-[0.16em] text-zinc-950 transition-transform hover:scale-105"
                  >
                    <svg viewBox="0 0 120 120" className="h-full w-full p-1" aria-hidden="true">
                      <defs>
                        <path
                          id="guide-stamp-circle"
                          d="M 60, 60 m -44, 0 a 44,44 0 1,1 88,0 a 44,44 0 1,1 -88,0"
                        />
                      </defs>
                      <text className="fill-zinc-950 text-[9.5px] font-semibold uppercase tracking-[2.2px]">
                        <textPath href="#guide-stamp-circle">
                          CHAKRADHAR PEELA • VERSE • OPEN SOURCE •
                        </textPath>
                      </text>
                    </svg>
                    <ArrowUpRight className="absolute h-4 w-4 text-zinc-950" strokeWidth={2} />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Section: About Creator (featuring integrated 3D GlassCard + Portfolio / Instagram / LinkedIn / GitHub) */}
          <section id="creator" className="mb-16 scroll-mt-24">
            <div data-reveal="header" className="mb-8 flex flex-col justify-between gap-4 border-b border-zinc-950/10 pb-5 dark:border-white/10 md:flex-row md:items-end">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                  About the Creator
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
                  Built by {CREATOR_CONFIG.name}
                </h2>
              </div>
              <p className="max-w-md text-sm text-zinc-700 dark:text-zinc-300">{CREATOR_CONFIG.role}</p>
            </div>

            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              {/* Integrated 3D Tilt GlassCard */}
              <div data-reveal="pop" className="flex justify-center lg:col-span-4">
                <GlassCard
                  title={CREATOR_CONFIG.name}
                  description="Robotics, AI/ML & Systems Engineer building Verse, aurastaged & spatial audio tools."
                  ctaLabel="Contact"
                  onCtaClick={() => handleNavSelect('contact')}
                  socialActions={[
                    {
                      label: 'Instagram',
                      icon: Instagram,
                      href: CREATOR_CONFIG.instagramUrl,
                    },
                    {
                      label: 'LinkedIn',
                      icon: Linkedin,
                      href: CREATOR_CONFIG.linkedinUrl,
                    },
                    {
                      label: 'GitHub',
                      icon: Github,
                      href: CREATOR_CONFIG.githubRepo,
                    },
                  ]}
                  badgeNode={
                    <img
                      src="./assets/icons/verse-logo.svg"
                      alt="Verse emblem"
                      className="h-6 w-6 rounded-full"
                    />
                  }
                />
              </div>

              {/* Bio + Social & Portfolio Grid */}
              <div id="creator-links" ref={creatorLinksRef} className="flex min-w-0 flex-col gap-4 lg:col-span-8">
                <div data-reveal="right" className="verse-card rounded-2xl p-6">
                  <div className="flex items-center gap-2.5 text-xs font-mono text-zinc-700 dark:text-zinc-300">
                    <User className="h-4 w-4 text-zinc-800 dark:text-zinc-200" />
                    <span>Engineering Profile</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                    {CREATOR_CONFIG.bio}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {socialCards.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.id}
                        data-anime-social
                        className="verse-card verse-card-interactive flex min-w-0 flex-col justify-between rounded-2xl p-5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-950/15 bg-zinc-950/[0.06] dark:border-white/15 dark:bg-white/[0.08]">
                                <Icon className="h-4 w-4 text-zinc-950 dark:text-white" />
                              </span>
                              <span className="text-sm font-semibold text-zinc-950 dark:text-white">
                                {item.label}
                              </span>
                            </div>
                            {item.configured ? (
                              <a
                                href={item.href}
                                target="_blank"
                                rel="noreferrer noopener"
                                aria-label={`Open ${item.label}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-950/15 bg-zinc-950/[0.05] text-zinc-700 hover:bg-zinc-950/15 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/15 dark:hover:text-white"
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <span className="rounded-full border border-zinc-950/15 bg-zinc-950/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-600 dark:border-white/15 dark:bg-white/[0.05] dark:text-zinc-400">
                                Pending URL
                              </span>
                            )}
                          </div>
                          <div className="mt-3 truncate font-mono text-xs text-zinc-700 dark:text-zinc-300">
                            {item.handle}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {item.desc}
                          </p>
                        </div>

                        {item.configured ? (
                          <a
                            href={item.href}
                            target="_blank"
                            rel="noreferrer noopener"
                            data-cursor="VISIT"
                            className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs font-medium text-zinc-950 hover:underline dark:text-white"
                          >
                            <RollingText text={`Visit ${item.label}`} />
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="mt-4 font-mono text-[11px] text-zinc-500">
                            Set URL in src/config/creator.ts
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Section: Contact Me (Gmail) */}
          <section id="contact" className="scroll-mt-24">
            <div data-reveal="pop" className="verse-card rounded-3xl p-6 md:p-8">
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div data-reveal="left" className="flex min-w-0 flex-col justify-between lg:col-span-5">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-600 dark:text-zinc-400">
                      Direct Contact
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
                      Contact Me
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                      Questions about Verse installation, Wayland/X11 multi-monitor setups, Rust contributions, or collaborations? Reach out directly via Gmail.
                    </p>
                  </div>

                  <div className="verse-glass-inset mt-6 flex flex-col gap-3 rounded-2xl p-4">
                    <div className="flex items-center gap-2.5 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                      <Mail className="h-4 w-4 text-zinc-950 dark:text-white" />
                      <span className="truncate">{CREATOR_CONFIG.gmail}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`mailto:${CREATOR_CONFIG.gmail}`}
                        data-cursor="MAIL"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 font-mono text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <RollingText text="Open Email Client" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyText('gmail', CREATOR_CONFIG.gmail)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-950/15 bg-zinc-950/[0.05] px-3.5 py-2 font-mono text-xs text-zinc-800 hover:border-zinc-950/30 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:border-white/30"
                      >
                        {copiedKey === 'gmail' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Gmail Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Gmail</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSendMail}
                  data-reveal="right"
                  className="flex min-w-0 flex-col gap-4 lg:col-span-7"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
                      >
                        Your Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Alex / Contributor"
                        className="verse-glass-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-zinc-950/35 focus:outline-none dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-subject"
                        className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
                      >
                        Subject
                      </label>
                      <input
                        id="contact-subject"
                        type="text"
                        value={contactSubject}
                        onChange={(e) => setContactSubject(e.target.value)}
                        className="verse-glass-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-zinc-950/35 focus:outline-none dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
                    >
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Write your message for Chakradhar Peela..."
                      className="verse-glass-inset w-full resize-none rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-zinc-950/35 focus:outline-none dark:text-white dark:focus:border-white/30"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                      Sends directly to {CREATOR_CONFIG.gmail}
                    </span>
                    <button
                      type="submit"
                      data-cursor="SEND"
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-950 px-5 font-mono text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <RollingText text="Compose in Mail" />
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }
);
