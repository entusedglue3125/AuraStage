import React, { memo, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import { useGSAP } from '@gsap/react';
import { Disc3, Layers, PanelTop, Settings2, Sparkles } from 'lucide-react';

gsap.registerPlugin(useGSAP, Draggable, InertiaPlugin);
import { GlassRevealVerse } from '@/components/ui/liquid-glass-logo-reveal';
import { WidgetChromeMode } from '../../types/verse';

interface WidgetsShowcaseProps {
  isDark: boolean;
  isPlaying: boolean;
  primaryColor: string;
  trackTitle: string;
  trackArtist: string;
  onTogglePlay: () => void;
  onSelectWidgetMode: (mode: WidgetChromeMode) => void;
}

const CHROME_VIEWS = [
  {
    id: 'standby_reel',
    label: 'Standby Reel',
    video: './assets/verse-standby-reel.mp4',
    image: './assets/screenshots/standby_split.jpg',
    widgetMode: 'vinyl_corner' as WidgetChromeMode,
    detail: "Previewing 'Do I Wanna Know?' across Split Lyrics, Vinyl Sleeve, Turntable, and Cover Standby views.",
  },
  {
    id: 'standby_cover',
    label: 'Standby Cover',
    image: './assets/screenshots/standby_cover.png',
    widgetMode: 'top_island' as WidgetChromeMode,
    detail: 'Fullscreen FE!N (feat. Playboi Carti) Standby stage with Lumn edge glow, clock, and transport pill.',
  },
  {
    id: 'minimal_pill',
    label: 'Minimal Pill',
    image: './assets/screenshots/widget_minimal_pill.png',
    widgetMode: 'minimal_pill' as WidgetChromeMode,
    detail: 'Compact floating pill with playback scrub, volume slider, and quick-action controls.',
  },
  {
    id: 'vinyl_corner',
    label: 'Vinyl Corner',
    image: './assets/screenshots/widget_vinyl_corner.png',
    widgetMode: 'vinyl_corner' as WidgetChromeMode,
    detail: 'Compact rotating vinyl corner widget with album-matched palette extraction.',
  },
  {
    id: 'vinyl_sleeve',
    label: 'Vinyl Sleeve',
    image: './assets/screenshots/widget_sleeve.png',
    widgetMode: 'vinyl_corner' as WidgetChromeMode,
    detail: 'Standby Jacket & peeking LP view with synced album waveform artwork.',
  },
  {
    id: 'turntable',
    label: 'Turntable',
    image: './assets/screenshots/widget_turntable.png',
    widgetMode: 'vinyl_corner' as WidgetChromeMode,
    detail: '33⅓ RPM turntable platter with tonearm indicator and album center label.',
  },
];

export const WidgetsShowcase: React.FC<WidgetsShowcaseProps> = memo(({
  isDark,
  isPlaying,
  primaryColor,
  trackTitle,
  trackArtist,
  onTogglePlay,
  onSelectWidgetMode,
}) => {
  const [selectedView, setSelectedView] = useState(CHROME_VIEWS[0]);
  const [isScratching, setIsScratching] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const turntableSectionRef = useRef<HTMLElement | null>(null);
  const platterRef = useRef<HTMLDivElement | null>(null);
  const hasVideo = 'video' in selectedView && Boolean(selectedView.video);

  useGSAP(
    () => {
      const platter = platterRef.current;
      if (!platter) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const instances = Draggable.create(platter, {
        type: 'rotation',
        inertia: true,
        dragResistance: 0.08,
        onPress: () => setIsScratching(true),
        onThrowComplete: () => setIsScratching(false),
        onRelease: function () {
          if (!this.isThrowing) setIsScratching(false);
        },
      });

      return () => {
        instances.forEach((d) => d.kill());
      };
    },
    { scope: turntableSectionRef }
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hasVideo) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [hasVideo, selectedView.id]);

  return (
    <section
      id="widgets"
      ref={turntableSectionRef}
      className="mx-auto w-full max-w-[1360px] px-6 py-20 md:px-10 md:py-24"
    >
      <div data-reveal="header" className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            WebGL Liquid Glass Chrome
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Floating Now Playing Widgets &amp; Optical Glass Mark
          </h2>
        </div>
        <p className="max-w-md text-sm text-muted-foreground">
          Real WebGL2 optical dispersion, biconvex edge refraction, and tactile desktop widgets. Click the glass emblem or turntable tonearm to interact.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Real Liquid Glass Widget Gallery */}
        <div data-reveal="left" className="verse-card flex min-w-0 flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <PanelTop className="h-4 w-4 text-zinc-600 dark:text-zinc-400" strokeWidth={1.5} />
              <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">{selectedView.label}</h3>
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg border border-zinc-950/15 bg-zinc-200/80 p-0.5 dark:border-white/10 dark:bg-[#09090b]">
              {CHROME_VIEWS.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => {
                    setSelectedView(view);
                    onSelectWidgetMode(view.widgetMode);
                  }}
                  className={`rounded-md px-2 py-1 font-mono text-[10px] transition-colors ${
                    selectedView.id === view.id
                      ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {view.label}
                </button>
              ))}
            </div>
          </div>

          <p className="mb-4 text-xs text-zinc-600 dark:text-zinc-400">{selectedView.detail}</p>

          <div className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#09090b] p-2">
            {'video' in selectedView && selectedView.video ? (
              <video
                ref={videoRef}
                src={selectedView.video}
                poster={selectedView.image}
                preload="metadata"
                loop
                muted
                playsInline
                controls
                className="h-full w-full rounded-lg object-cover"
              />
            ) : (
              <img
                src={selectedView.image}
                alt={selectedView.label}
                className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-300 ease-out hover:scale-[1.02]"
              />
            )}
          </div>
        </div>

        {/* Middle: WebGL2 Liquid Glass Verse Logo Reveal */}
        <div data-reveal="pop" className="verse-card flex min-w-0 flex-col justify-between rounded-2xl p-6 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-zinc-600 dark:text-zinc-400" strokeWidth={1.5} />
              <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">Glass Refraction</h3>
            </div>
            <span className="font-mono text-[10px] text-zinc-500">Click emblem</span>
          </div>

          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/10"
            style={{ backgroundColor: isDark ? '#09090b' : '#f4f4f6' }}
          >
            <GlassRevealVerse
              look={isDark ? 'dark' : 'light'}
              background={isDark ? '#09090b' : '#f4f4f6'}
              plateColor={isDark ? '#11131a' : '#ffffff'}
              logoColor={isDark ? '#f6f7f9' : '#09090b'}
              tileSize={210}
              className="h-full min-h-[260px] w-full"
            />
          </div>

          <div className="mt-4 flex items-center justify-between font-mono text-[11px] text-zinc-500">
            <span>Chromatic Dispersion</span>
            <span>WebGL2 SDF</span>
          </div>
        </div>

        {/* Right: Interactive Tactile Turntable */}
        <div data-reveal="right" className="verse-card flex min-w-0 flex-col justify-between rounded-2xl p-6 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Disc3 className="h-4 w-4 text-zinc-600 dark:text-zinc-400" strokeWidth={1.5} />
              <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">Interactive Turntable</h3>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              Drag Vinyl · Click Tonearm
            </span>
          </div>

          <div className="relative flex flex-1 flex-col items-center justify-center rounded-xl border border-white/[0.07] bg-[#09090b] p-5">
            <div className="relative flex h-48 w-48 items-center justify-center rounded-2xl border border-white/10 bg-[#12141a] shadow-2xl">
              <div
                ref={platterRef}
                data-cursor="SPIN"
                aria-label="Scratchable vinyl platter"
                className={`relative flex h-36 w-36 cursor-grab items-center justify-center rounded-full border border-white/10 bg-[#070709] shadow-inner active:cursor-grabbing ${
                  isPlaying && !isScratching ? 'animate-spin' : ''
                }`}
                style={{ animationDuration: '3.6s' }}
              >
                <div className="pointer-events-none absolute inset-3 rounded-full border border-white/[0.04]" />
                <div className="pointer-events-none absolute inset-6 rounded-full border border-white/[0.05]" />
                <div className="pointer-events-none absolute left-1/2 top-2 h-2 w-0.5 -translate-x-1/2 rounded-full bg-white/35" />
                <div
                  className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border border-white/20"
                  style={{ backgroundColor: primaryColor }}
                >
                  <div className="h-2 w-2 rounded-full bg-[#09090b]" />
                </div>
              </div>

              <button
                type="button"
                data-cursor={isPlaying ? 'PAUSE' : 'PLAY'}
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Lift tonearm to pause' : 'Drop tonearm to play'}
                className="group absolute right-3.5 top-3.5 origin-top-right cursor-grab rounded-full p-1 transition-transform duration-300 ease-out active:cursor-grabbing motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141a]"
                style={{
                  transform: isPlaying ? 'rotate(24deg)' : 'rotate(-4deg)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="absolute -inset-x-2 -inset-y-1 rounded-full"
                />
                <div className="relative flex h-3.5 w-3.5 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -inset-1.5 rounded-full border transition-[transform,opacity] duration-200 ease-out group-hover:scale-110 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none ${
                      isPlaying ? 'opacity-45' : 'opacity-65'
                    }`}
                    style={{
                      borderColor: `${primaryColor}99`,
                      boxShadow: `0 0 10px ${primaryColor}44`,
                    }}
                  />
                  {!isPlaying && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-2 rounded-full border opacity-35 animate-pulse motion-reduce:animate-none"
                      style={{ borderColor: `${primaryColor}88` }}
                    />
                  )}
                  <div className="relative flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/30 bg-zinc-300 transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95 motion-reduce:transition-none">
                    <span className="h-1 w-1 rounded-full bg-zinc-700" />
                  </div>
                </div>
                <div className="mx-auto h-24 w-[3px] rounded-full bg-zinc-400 opacity-90 transition-opacity duration-200 ease-out group-hover:opacity-100 motion-reduce:transition-none" />
                <div className="relative mx-auto flex h-3.5 w-2.5 flex-col items-center justify-center gap-[2px] rounded-[3px] border border-white/30 bg-zinc-200 transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95 motion-reduce:transition-none">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border transition-[transform,opacity] duration-200 ease-out group-hover:scale-110 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none ${
                      isPlaying ? 'opacity-45' : 'opacity-70'
                    }`}
                    style={{
                      borderColor: `${primaryColor}aa`,
                      boxShadow: `0 0 12px ${primaryColor}55`,
                    }}
                  />
                  {!isPlaying && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border opacity-35 animate-pulse motion-reduce:animate-none"
                      style={{ borderColor: `${primaryColor}88` }}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-full top-1/2 mr-[1px] h-[2px] w-2.5 -translate-y-1/2 rounded-l-full bg-zinc-200 transition-transform duration-200 ease-out group-hover:-translate-x-0.5 motion-reduce:transition-none"
                  />
                  <span aria-hidden="true" className="h-[1px] w-1.5 rounded-full bg-zinc-600/80" />
                  <span aria-hidden="true" className="h-[1px] w-1.5 rounded-full bg-zinc-600/80" />
                  <span
                    aria-hidden="true"
                    className="h-[2px] w-[2px] rounded-full"
                    style={{ backgroundColor: primaryColor }}
                  />
                </div>
              </button>
            </div>

            <div className="mt-4 flex w-full items-center justify-between border-t border-white/[0.07] pt-3 text-xs">
              <div className="min-w-0">
                <div className="truncate font-medium text-zinc-100">{trackTitle}</div>
                <div className="truncate font-mono text-[11px] text-zinc-500">{trackArtist}</div>
              </div>
              <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-zinc-300">
                {isScratching ? 'DJ SPIN' : isPlaying ? 'SPINNING' : 'PARKED'}
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5 font-mono text-[11px]">
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
              X11 / Wayland / Win11 / macOS
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px]">
              <Settings2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              Click-Through Overlay
            </span>
          </div>
        </div>
      </div>
    </section>
  );
});
