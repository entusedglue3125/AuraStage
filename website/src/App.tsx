import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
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
import { LyricStylesShowcase } from './components/sections/LyricStylesShowcase';
import { VerseVaultSection } from './components/sections/VerseVaultSection';
import { WidgetsShowcase } from './components/sections/WidgetsShowcase';
import {
  AudioTelemetry,
  LyricDisplayMode,
  LyricLine,
  StageConfig,
  TrackSourceType,
  WidgetChromeMode,
} from './types/verse';

gsap.registerPlugin(ScrollTrigger);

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

  const lenisRef = useRef<Lenis | null>(null);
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

  // Lenis + GSAP ScrollTrigger sync (rebinds cleanly when returning to stage view)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({ autoRaf: false });
    lenisRef.current = lenis;
    lenis.on('scroll', ScrollTrigger.update);

    const onTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    if (activePage === 'stage') {
      ScrollTrigger.refresh();
    }

    return () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [activePage]);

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
      audioBoostRef.current = next.bass * 0.8 + next.beatPulse * 0.45;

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
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el, { duration: 0.9 });
    } else {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  const handleOpenGuide = useCallback(() => {
    window.location.hash = '#/download';
    setActivePage('download');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenStage = useCallback(() => {
    window.location.hash = '#/';
    setActivePage('stage');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-clip text-foreground">
      {/* Full-Website Animated Silk ASCII / Dither Shader + Pixel Mouse GridPulse */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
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
      <div className="relative z-10">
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

            {/* Section 2: 11 Synchronized Kinetic Lyric Engines */}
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

            {/* Section 4: Interactive Glass Folder Vault & GridPulse Backdrop */}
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
        <footer className="border-t border-zinc-950/10 bg-white/80 backdrop-blur-md dark:border-white/10 dark:bg-[#09090b]/80">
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
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
