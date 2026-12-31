import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { type LenisRef, ReactLenis, useLenis } from 'lenis/react';
import 'lenis/dist/lenis.css';
import { ArrowUp } from 'lucide-react';
import { AsciiDitherShader, AsciiRenderMode } from '@/components/ui/ascii-dither-shader';
import { DifferenceCursor, VerseCurtainLoader } from '@/components/ui/danilo-effects';
import { GridPulse } from '@/components/ui/grid-pulse';
import { BUILTIN_TRACKS } from './audio/tracks';
import { VerseAudioEngine } from './audio/VerseAudioEngine';
import { EdgeBleedFrame } from './components/EdgeBleedFrame';
import { HeroDynamicIsland } from './components/HeroDynamicIsland';
import { DownloadGuidePage } from './components/pages/DownloadGuidePage';
import { ArchitectureDownloadSection } from './components/sections/ArchitectureDownloadSection';
import { EditorialManifestoSection } from './components/sections/EditorialManifestoSection';
import { PromoVideoSection } from './components/sections/PromoVideoSection';
import { LyricStylesShowcase } from './components/sections/LyricStylesShowcase';
import { VerseVaultSection } from './components/sections/VerseVaultSection';
import { WidgetsShowcase } from './components/sections/WidgetsShowcase';
import { KaraokeSyncSection } from './components/sections/KaraokeSyncSection';
import { useBlockReveal } from './hooks/useBlockReveal';
import {
  AudioTelemetry,
  LyricDisplayMode,
  LyricLine,
  StageConfig,
  TrackSourceType,
  WidgetChromeMode,
} from './types/verse';

gsap.registerPlugin(ScrollTrigger);

interface LenisScrollBridgeProps {
  activePage: 'stage' | 'download';
  scrollProgressBarRef: React.RefObject<HTMLDivElement | null>;
  scrollBoostRef: React.MutableRefObject<number>;
}

/** Syncs Lenis scroll progress with GSAP ScrollTrigger, GPU progress hairline, and shader velocity boost. */
const LenisScrollBridge: React.FC<LenisScrollBridgeProps> = ({
  activePage,
  scrollProgressBarRef,
  scrollBoostRef,
}) => {
  const lenis = useLenis((instance) => {
    ScrollTrigger.update();
    if (scrollProgressBarRef.current) {
      const clamped = Math.max(0, Math.min(1, instance.progress || 0));
      scrollProgressBarRef.current.style.transform = `scaleX(${clamped.toFixed(4)})`;
    }
    const impulse = Math.min(0.42, Math.abs(instance.velocity) * 0.014);
    if (impulse > scrollBoostRef.current) {
      scrollBoostRef.current = impulse;
    }
  });

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    lenis?.scrollTo(0, { immediate: true });
    if (scrollProgressBarRef.current) {
      scrollProgressBarRef.current.style.transform = 'scaleX(0)';
    }
    const rafId = requestAnimationFrame(() => {
      lenis?.resize();
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(rafId);
  }, [activePage, lenis, scrollProgressBarRef]);

  return null;
};

const INITIAL_TELEMETRY: AudioTelemetry = {
  bass: 0,
  mid: 0,
  high: 0,
  rms: 0,
  beatPulse: 0,
  peakFreqHz: 0,
  sampleRate: 48000,
  fftSize: 2048,
  activeBins: 0,
  isPlaying: false,
  currentTimeSec: 0,
  durationSec: BUILTIN_TRACKS[0].durationSec,
};

export const App: React.FC = () => {
  const engineRef = useRef<VerseAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new VerseAudioEngine();
  }
  const audioEngine = engineRef.current;

  const lenisRef = useRef<LenisRef>(null);
  const foregroundRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressBarRef = useRef<HTMLDivElement | null>(null);
  const scrollBoostRef = useRef<number>(0);
  const audioBoostRef = useRef<number>(0);

  const [isDark, setIsDark] = useState(true);
  const [asciiMode, setAsciiMode] = useState<AsciiRenderMode>('characters');
  const [activePage, setActivePage] = useState<'stage' | 'download'>(() => {
    if (typeof window === 'undefined') return 'stage';
    return window.location.hash.startsWith('#/download') ||
      window.location.pathname.endsWith('/download')
      ? 'download'
      : 'stage';
  });
  const [activeTrackId, setActiveTrackId] = useState<TrackSourceType>('synth_1');
  const [trackTitle, setTrackTitle] = useState(BUILTIN_TRACKS[0].title);
  const [trackArtist, setTrackArtist] = useState(BUILTIN_TRACKS[0].artist);
  const [trackAlbum, setTrackAlbum] = useState(BUILTIN_TRACKS[0].album);
  const [lyrics, setLyrics] = useState<LyricLine[]>(BUILTIN_TRACKS[0].lyrics);

  const [config, setConfig] = useState<StageConfig>({
    primaryColor: BUILTIN_TRACKS[0].primaryColor,
    secondaryColor: BUILTIN_TRACKS[0].secondaryColor,
    edgeBleedIntensity: 0.78,
    shaderPreset: BUILTIN_TRACKS[0].shaderPreset,
    shaderSpeed: 0.85,
    lyricMode: 'pulse_line',
    widgetMode: 'top_island',
    bpm: BUILTIN_TRACKS[0].bpm,
  });

  const [telemetry, setTelemetry] = useState<AudioTelemetry>(INITIAL_TELEMETRY);
  const telemetryRef = useRef<AudioTelemetry>(INITIAL_TELEMETRY);
  const [strobeEnergy, setStrobeEnergy] = useState(0);

  // Sync .dark polarity on <html>
  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--verse-accent', config.primaryColor);
    document.documentElement.style.setProperty('--verse-accent-2', config.secondaryColor);
  }, [config.primaryColor, config.secondaryColor]);

  // Drive ReactLenis exclusively from GSAP's ticker with lagSmoothing(0)
  useEffect(() => {
    const update = (time: number) => {
      lenisRef.current?.lenis?.raf(time * 1000);
    };
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(update);
    };
  }, []);

  useBlockReveal(foregroundRef, [activePage]);

  useEffect(() => {
    const onHashOrPop = () => {
      const next =
        window.location.hash.startsWith('#/download') ||
        window.location.pathname.endsWith('/download')
          ? 'download'
          : 'stage';
      setActivePage(next);
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  // Audio telemetry & shader boost loop (throttled & idle when paused to prevent React re-render lag)
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = 0;
    let wasPlaying = false;
    let lastTimeSec = -1;

    const loop = (now: number) => {
      const next = audioEngine.tick(now);
      telemetryRef.current = next;
      scrollBoostRef.current *= 0.9;
      audioBoostRef.current = Math.min(
        1.25,
        next.bass * 0.8 + next.beatPulse * 0.45 + scrollBoostRef.current
      );

      const playStateChanged = next.isPlaying !== wasPlaying;
      const timeChangedWhilePaused =
        !next.isPlaying && Math.abs(next.currentTimeSec - lastTimeSec) > 0.05;

      if (
        playStateChanged ||
        timeChangedWhilePaused ||
        (next.isPlaying && now - lastUiSync >= 85)
      ) {
        lastUiSync = now;
        wasPlaying = next.isPlaying;
        lastTimeSec = next.currentTimeSec;
        setTelemetry(next);
        setStrobeEnergy((prev) =>
          prev <= 0 ? 0 : Math.max(0, prev * 0.88 - 0.02)
        );
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [audioEngine]);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, [audioEngine]);

  const handleTogglePlay = useCallback(() => {
    void audioEngine.togglePlay();
  }, [audioEngine]);

  const handleSelectTrack = useCallback(
    (id: TrackSourceType) => {
      const found = BUILTIN_TRACKS.find((t) => t.id === id);
      if (!found) return;
      setActiveTrackId(id);
      setTrackTitle(found.title);
      setTrackArtist(found.artist);
      setTrackAlbum(found.album);
      setLyrics(found.lyrics);
      setConfig((prev) => ({
        ...prev,
        primaryColor: found.primaryColor,
        secondaryColor: found.secondaryColor,
        shaderPreset: found.shaderPreset,
        bpm: found.bpm,
      }));
      audioEngine.setTrack(id, found.bpm, found.durationSec);
      void audioEngine.play();
    },
    [audioEngine]
  );

  const handleSeek = useCallback(
    (timeSec: number) => {
      audioEngine.seekTo(timeSec);
    },
    [audioEngine]
  );

  const handleSetLyricMode = useCallback((mode: LyricDisplayMode) => {
    setConfig((prev) => ({ ...prev, lyricMode: mode }));
  }, []);

  const handleSetWidgetMode = useCallback((mode: WidgetChromeMode) => {
    setConfig((prev) => ({ ...prev, widgetMode: mode }));
  }, []);

  const handleToggleAsciiMode = useCallback(() => {
    setAsciiMode((m) => (m === 'characters' ? 'dither' : 'characters'));
  }, []);

  const handleJumpToSection = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const lenis = lenisRef.current?.lenis;
    if (lenis) {
      lenis.scrollTo(el, { offset: -84, duration: 0.95 });
    } else {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  const handleBackToTop = useCallback(() => {
    const lenis = lenisRef.current?.lenis;
    if (lenis) {
      lenis.scrollTo(0, { duration: 1.05 });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenGuide = useCallback(() => {
    window.location.hash = '#/download';
    setActivePage('download');
  }, []);

  const handleOpenStage = useCallback(() => {
    window.location.hash = '#/';
    setActivePage('stage');
  }, []);

  // Smooth multi-stop radial mask to attenuate ASCII/dither glyphs behind the central reading column
  // while keeping full matrix intensity around viewport edges and corners.
  const asciiRadialMask = isDark
    ? 'radial-gradient(ellipse 56% 64% at 50% 50%, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.15) 22%, rgba(0,0,0,0.26) 40%, rgba(0,0,0,0.48) 58%, rgba(0,0,0,0.74) 76%, rgba(0,0,0,0.92) 90%, rgba(0,0,0,1) 100%)'
    : 'radial-gradient(ellipse 56% 64% at 50% 50%, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.2) 22%, rgba(0,0,0,0.34) 40%, rgba(0,0,0,0.56) 58%, rgba(0,0,0,0.8) 76%, rgba(0,0,0,0.94) 90%, rgba(0,0,0,1) 100%)';

  return (
    <ReactLenis
      root
      ref={lenisRef}
      options={{
        autoRaf: false,
        lerp: 0.085,
        wheelMultiplier: 0.95,
        anchors: { offset: -88 },
        allowNestedScroll: 'smooth',
        stopInertiaOnNavigate: true,
        respectReducedMotion: true,
      }}
    >
      <LenisScrollBridge
        activePage={activePage}
        scrollProgressBarRef={scrollProgressBarRef}
        scrollBoostRef={scrollBoostRef}
      />

      {/* GPU-composited Lenis scroll progress hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 right-0 top-0 z-[60] h-[2px] overflow-hidden"
      >
        <div
          ref={scrollProgressBarRef}
          className="h-full w-full origin-left scale-x-0"
          style={{
            background: `linear-gradient(90deg, ${config.primaryColor}, ${config.secondaryColor})`,
          }}
        />
      </div>

      <div className="relative min-h-screen overflow-x-clip text-foreground">
      {/* Full-Website Animated Silk ASCII / Dither Shader + Pixel Mouse GridPulse */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-0 transition-colors duration-500 ${
          isDark ? 'bg-[#09090b]' : 'bg-[#f4f5f7]'
        }`}
      >
        <div
          className="h-full w-full"
          style={{
            WebkitMaskImage: asciiRadialMask,
            maskImage: asciiRadialMask,
          }}
        >
          <AsciiDitherShader
            renderMode={asciiMode}
            cellSize={18}
            coverage={100}
            contrast={158}
            density={22}
            colors={['#0B1026', '#3D46E8', '#B18CFF', '#FFD6E7']}
            animStyle="pulse"
            animSpeed={100}
            animIntensity={60}
            audioBoostRef={audioBoostRef}
            isDark={isDark}
          />
        </div>
        <div
          className={`absolute inset-0 transition-colors duration-500 ${
            isDark
              ? 'bg-gradient-to-b from-[#09090b]/45 via-[#09090b]/55 to-[#09090b]/70'
              : 'bg-gradient-to-b from-[#f4f5f7]/60 via-[#f4f5f7]/70 to-[#f4f5f7]/80'
          }`}
        />
      </div>

      {/* Global Pixel Mouse Trail (above scrim, below foreground UI) */}
      <GridPulse
        cell={26}
        reach={2.4}
        ambient={1}
        maxLit={90}
        className="fixed inset-0 z-[1] [mask-image:none]"
      />

      {/* Lumn Beat-Synced Perimeter Edge Lighting */}
      <EdgeBleedFrame
        config={config}
        telemetry={telemetry}
        strobeEnergy={strobeEnergy}
      />

      {/* Opening Curtain Preloader + mix-blend-mode: difference Magnetic Cursor */}
      <VerseCurtainLoader primaryColor={config.primaryColor} />
      <DifferenceCursor />

      {/* Foreground Content Layer */}
      <div ref={foregroundRef} className="relative z-10">
        {activePage === 'download' ? (
          <DownloadGuidePage
            primaryColor={config.primaryColor}
            asciiMode={asciiMode}
            onToggleAsciiMode={handleToggleAsciiMode}
            onNavigateHome={handleOpenStage}
          />
        ) : (
          <>
            {/* Section 1: Scroll-Animated Dynamic Island Hero */}
            <HeroDynamicIsland
              config={config}
              telemetry={telemetry}
              trackTitle={trackTitle}
              trackArtist={trackArtist}
              trackAlbum={trackAlbum}
              trackSource={activeTrackId}
              lyrics={lyrics}
              strobeEnergy={strobeEnergy}
              asciiMode={asciiMode}
              onToggleAsciiMode={handleToggleAsciiMode}
              onTogglePlay={handleTogglePlay}
              onSelectTrack={handleSelectTrack}
              onSeek={handleSeek}
              onSetLyricMode={handleSetLyricMode}
              onJumpToSection={handleJumpToSection}
              onOpenGuide={handleOpenGuide}
            />

            {/* Section 2: 33s Launch Promo Film */}
            <PromoVideoSection primaryColor={config.primaryColor} />

            {/* Section 3: 11 Synchronized Kinetic Lyric Engines */}
            <LyricStylesShowcase onSyncStageMode={handleSetLyricMode} />

            {/* Editorial Inline-Image Manifesto & Multi-Speed Scroll Parallax */}
            <EditorialManifestoSection
              primaryColor={config.primaryColor}
              onJumpToSection={handleJumpToSection}
              onOpenGuide={handleOpenGuide}
            />

            {/* Section 3: Liquid Glass Chrome, Glass Logo Reveal & Interactive Turntable */}
            <WidgetsShowcase
              isDark={isDark}
              isPlaying={telemetry.isPlaying}
              primaryColor={config.primaryColor}
              trackTitle={trackTitle}
              trackArtist={trackArtist}
              onTogglePlay={handleTogglePlay}
              onSelectWidgetMode={handleSetWidgetMode}
            />

            {/* Section 4: AI Karaoke Vocal Remover & YouTube Browser Sync */}
            <KaraokeSyncSection primaryColor={config.primaryColor} />

            {/* Section 5: Interactive Glass Folder Vault & GridPulse Backdrop */}
            <VerseVaultSection
              isDark={isDark}
              config={config}
              onSelectLyricMode={handleSetLyricMode}
              onSelectWidgetMode={handleSetWidgetMode}
              onSelectTrack={handleSelectTrack}
              onJumpToSection={handleJumpToSection}
            />

            {/* Section 5: Rust Daemon Architecture & Linux / Windows Downloads */}
            <ArchitectureDownloadSection onOpenGuide={handleOpenGuide} />
          </>
        )}

        {/* Precision Glass Footer */}
        <footer
          data-reveal="up"
          className="border-t border-zinc-950/10 bg-white/80 backdrop-blur-md dark:border-white/10 dark:bg-[#09090b]/80"
        >
          <div className="mx-auto flex w-full max-w-[1360px] flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center md:px-10">
            <div className="flex flex-wrap items-center gap-3">
              <img
                src="./assets/icons/verse-logo.svg"
                alt="Verse logo"
                className="h-5 w-5 rounded"
              />
              <span className="text-sm font-semibold text-zinc-950 dark:text-white">Verse</span>
              <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400">
                Built by Chakradhar Peela · MIT License
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-zinc-600 dark:text-zinc-400">
              <button
                type="button"
                onClick={activePage === 'download' ? handleOpenStage : handleOpenGuide}
                className="text-zinc-900 hover:text-zinc-950 hover:underline dark:text-zinc-200 dark:hover:text-white"
              >
                {activePage === 'download' ? '← Verse Stage' : 'Install Guide & Creator →'}
              </button>
              <a
                href="https://github.com/entusedglue3125/AuraStage"
                target="_blank"
                rel="noreferrer noopener"
                className="hover:text-zinc-950 dark:hover:text-white"
              >
                GitHub
              </a>
              <a
                href="mailto:peelachakradhar9116@gmail.com"
                className="hover:text-zinc-950 dark:hover:text-white"
              >
                peelachakradhar9116@gmail.com
              </a>
              <button
                type="button"
                onClick={handleBackToTop}
                aria-label="Scroll back to top"
                className="inline-flex items-center gap-1 rounded-full border border-zinc-950/15 bg-zinc-950/[0.04] px-2.5 py-1 text-zinc-800 transition hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-white"
              >
                <ArrowUp className="h-3 w-3" />
                <span>Top</span>
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
    </ReactLenis>
  );
};
