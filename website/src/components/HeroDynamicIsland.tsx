import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  ArrowDown,
  CloudSun,
  Disc3,
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { AsciiRenderMode } from '@/components/ui/ascii-dither-shader';
import { RollingText } from '@/components/ui/danilo-effects';
import { LiquidGlassNavPill } from '@/components/ui/liquid-glass-tab-bar';
import { Component as VerseHeroAccent } from '@/components/ui/modren-and-stunning-hero-section';
import { SunMoonThemeToggle } from '@/components/ui/sun-moon-theme-toggle';
import { RELEASE_CONFIG } from '@/config/creator';
import {
  AudioTelemetry,
  LyricDisplayMode,
  LyricLine,
  StageConfig,
  TrackSourceType,
} from '../types/verse';

gsap.registerPlugin(useGSAP, ScrollTrigger, ScrambleTextPlugin);

interface HeroDynamicIslandProps {
  config: StageConfig;
  telemetry: AudioTelemetry;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  trackSource: TrackSourceType;
  lyrics: LyricLine[];
  strobeEnergy: number;
  asciiMode: AsciiRenderMode;
  onToggleAsciiMode: () => void;
  onTogglePlay: () => void;
  onSelectTrack: (id: TrackSourceType) => void;
  onSeek: (timeSec: number) => void;
  onSetLyricMode: (mode: LyricDisplayMode) => void;
  onJumpToSection: (id: string) => void;
  onOpenGuide: () => void;
}

const LYRIC_MODES: { id: LyricDisplayMode; label: string }[] = [
  { id: 'pulse_line', label: 'Big Words' },
  { id: 'split_drift', label: 'Split Drift' },
  { id: 'strobe_word', label: 'Strobe Word' },
];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const HeroDynamicIsland: React.FC<HeroDynamicIslandProps> = ({
  config,
  telemetry,
  trackTitle,
  trackArtist,
  trackAlbum,
  trackSource,
  lyrics,
  strobeEnergy,
  asciiMode,
  onToggleAsciiMode,
  onTogglePlay,
  onSelectTrack,
  onSeek,
  onSetLyricMode,
  onJumpToSection,
  onOpenGuide,
}) => {
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroIntroRef = useRef<HTMLDivElement | null>(null);
  const islandWrapperRef = useRef<HTMLDivElement | null>(null);
  const compactCardRef = useRef<HTMLDivElement | null>(null);
  const expandedCardRef = useRef<HTMLDivElement | null>(null);
  const lyricStageRef = useRef<HTMLDivElement | null>(null);
  const stageTagRef = useRef<HTMLSpanElement | null>(null);
  const scrollHintRef = useRef<HTMLDivElement | null>(null);

  const [manualExpanded, setManualExpanded] = useState(false);
  const [islandTab, setIslandTab] = useState<'player' | 'weather'>('player');
  const [scrollPastThreshold, setScrollPastThreshold] = useState(false);
  const [activeNavId, setActiveNavId] = useState<string>('styles');
  const scrollLockUntilRef = useRef<number>(0);

  useEffect(() => {
    const ids = ['promo', 'styles', 'widgets', 'sync', 'vault', 'architecture'];
    const obs = new IntersectionObserver(
      (entries) => {
        if (performance.now() < scrollLockUntilRef.current) return;
        const hit = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (hit?.target?.id) setActiveNavId(hit.target.id);
      },
      { rootMargin: '-25% 0px -45% 0px', threshold: [0.15, 0.4] }
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, []);

  // Scroll-scrubbed Dynamic Island morph choreography (desktop / reduced-motion safe)
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: heroSectionRef.current,
            start: 'top top',
            end: '+=920',
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
            onUpdate: (self) => {
              const past = self.progress >= 0.25;
              setScrollPastThreshold((prev) => (prev === past ? prev : past));
            },
          },
        });

        // 1. Hero headline & composer lift and fade out cleanly
        tl.to(
          heroIntroRef.current,
          {
            y: -58,
            opacity: 0,
            scale: 0.96,
            ease: 'power2.inOut',
            duration: 0.45,
          },
          0
        );

        // 2. Dynamic Island descends smoothly to stage center
        tl.to(
          islandWrapperRef.current,
          {
            y: 42,
            scale: 1.03,
            ease: 'power2.out',
            duration: 0.75,
          },
          0.08
        );

        // 3. Compact pill cross-morphs into Expanded Dynamic Island Player
        tl.to(
          compactCardRef.current,
          {
            opacity: 0,
            scale: 0.92,
            pointerEvents: 'none',
            ease: 'power2.out',
            duration: 0.32,
          },
          0.18
        );

        tl.fromTo(
          expandedCardRef.current,
          {
            opacity: 0,
            scale: 0.9,
            y: -14,
          },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            pointerEvents: 'auto',
            ease: 'power3.out',
            duration: 0.48,
          },
          0.26
        );

        // 4. Kinetic Lyrics stage rises & scales into hero spotlight
        tl.to(
          lyricStageRef.current,
          {
            y: -18,
            scale: 1.06,
            opacity: 1,
            ease: 'power3.out',
            duration: 0.65,
          },
          0.2
        );

        // 5. Scroll cue fades away once morph completes
        tl.to(
          scrollHintRef.current,
          {
            opacity: 0,
            y: 8,
            duration: 0.25,
          },
          0.1
        );
      });

      return () => mm.revert();
    },
    { scope: heroSectionRef }
  );

  const activeIdx = Math.max(
    0,
    lyrics.findIndex(
      (line, idx) =>
        telemetry.currentTimeSec >= line.timeSec &&
        (idx === lyrics.length - 1 || telemetry.currentTimeSec < lyrics[idx + 1].timeSec)
    )
  );
  const activeLine = lyrics[activeIdx] ?? lyrics[0];
  const prevLine = activeIdx > 0 ? lyrics[activeIdx - 1] : null;
  const nextLine = activeIdx < lyrics.length - 1 ? lyrics[activeIdx + 1] : null;

  const lineElapsed = activeLine ? Math.max(0, telemetry.currentTimeSec - activeLine.timeSec) : 0;
  const lineProgress = activeLine
    ? Math.min(1, lineElapsed / Math.max(0.5, activeLine.durationSec))
    : 0;

  const stageTagText = `${activeLine?.tag ?? '00:00 / READY'} · ${config.bpm} BPM`;

  useEffect(() => {
    const el = stageTagRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.to(el, {
      duration: 0.42,
      scrambleText: {
        text: stageTagText,
        chars: 'upperCase',
        speed: 0.75,
      },
    });
  }, [stageTagText]);

  const words = activeLine ? activeLine.text.split(/\s+/) : [];
  const activeWordIdx = Math.min(
    Math.max(0, words.length - 1),
    Math.floor(lineProgress * words.length)
  );

  const beatScale = 1 + telemetry.beatPulse * 0.024 + strobeEnergy * 0.03;

  const cycleTrack = (dir: 1 | -1) => {
    const order: TrackSourceType[] = ['synth_1', 'synth_2', 'synth_3'];
    const cur = order.indexOf(trackSource);
    const nextIdx = cur === -1 ? 0 : (cur + dir + order.length) % order.length;
    onSelectTrack(order[nextIdx]);
  };

  const handleHeroPhraseApply = (phrase: string) => {
    if (phrase.includes('karaoke') || phrase.includes('youtube')) {
      onJumpToSection('sync');
    } else if (phrase.includes('vinyl')) {
      onJumpToSection('widgets');
    } else if (phrase.includes('dither')) {
      onToggleAsciiMode();
    } else {
      setManualExpanded(true);
      onSetLyricMode('split_drift');
    }
    if (!telemetry.isPlaying) {
      onTogglePlay();
    }
  };

  const isExpandedManualOrMobile = manualExpanded && !scrollPastThreshold;

  return (
    <>
      {/* Fixed Minimal Top Navbar */}
      <header className="fixed inset-x-0 top-0 z-40 px-4 py-3.5 md:px-10">
        <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-3">
          <a
            href="#top"
            className="group flex items-center gap-2.5 rounded-full border border-white/12 bg-[#09090b]/95 px-3.5 py-1.5 transition-colors hover:border-white/25"
          >
            <img
              src="./assets/icons/verse-logo.svg"
              alt="Verse logo"
              className="h-5 w-5 rounded transition-transform duration-200 group-hover:scale-105"
            />
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              Verse
            </span>
            <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline">
              v{RELEASE_CONFIG.version}
            </span>
          </a>

          <div className="hidden lg:flex">
            <LiquidGlassNavPill
              items={[
                { id: 'promo', label: 'Promo Film' },
                { id: 'styles', label: 'Lyric Styles' },
                { id: 'widgets', label: 'Glass' },
                { id: 'sync', label: 'Karaoke & Sync' },
                { id: 'architecture', label: 'Daemon' },
                { id: 'guide', label: 'Guide' },
              ]}
              activeId={activeNavId}
              onSelect={(id) => {
                scrollLockUntilRef.current = performance.now() + 1000;
                setActiveNavId(id);
                if (id === 'guide') onOpenGuide();
                else onJumpToSection(id);
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAsciiMode}
              title="Toggle full-page background shader mode"
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/12 bg-[#09090b]/95 px-3 py-1.5 font-mono text-[11px] text-zinc-300 transition-colors hover:border-white/25 hover:text-white sm:flex"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: config.primaryColor }}
              />
              <span>BG: {asciiMode === 'characters' ? 'ASCII' : 'DITHER'}</span>
            </button>

            <SunMoonThemeToggle size={34} defaultTheme="dark" />

            <button
              type="button"
              data-cursor="GET"
              onClick={onOpenGuide}
              className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-all duration-150 hover:bg-white active:translate-y-[1px]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              <RollingText text="Download" />
            </button>
          </div>
        </div>
      </header>

      {/* Scroll-Driven Hero Stage */}
      <section
        id="top"
        ref={heroSectionRef}
        className="relative z-10 flex min-h-[100svh] w-full flex-col justify-between overflow-hidden px-6 pb-8 pt-20 md:px-10"
      >
        <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col items-center justify-center gap-5">
          {/* Dynamic Island Scroll-Morphing Anchor */}
          <div
            ref={islandWrapperRef}
            className="relative z-20 flex w-full max-w-[460px] flex-col items-center"
          >
            {/* Compact Dynamic Island Pill (visible at scroll = 0) */}
            <div
              ref={compactCardRef}
              className={`w-full max-w-[360px] rounded-full border border-white/15 bg-[#09090b]/95 px-3.5 py-2 shadow-[0_18px_50px_rgba(0,0,0,0.85)] transition-all duration-200 ${
                isExpandedManualOrMobile ? 'pointer-events-none scale-95 opacity-0' : ''
              }`}
              style={{
                borderColor: telemetry.isPlaying
                  ? `${config.primaryColor}66`
                  : 'rgba(255,255,255,0.16)',
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15"
                    style={{
                      background: `linear-gradient(135deg, ${config.primaryColor}55, ${config.secondaryColor}55)`,
                    }}
                  >
                    <Disc3
                      className={`h-3.5 w-3.5 text-white ${telemetry.isPlaying ? 'animate-spin' : ''}`}
                      style={{ animationDuration: '3.6s' }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">
                      {trackTitle}
                    </div>
                    <div className="truncate font-mono text-[10px] text-zinc-400">
                      {trackArtist}
                    </div>
                  </div>
                </div>

                {/* Live 5-Bar Equalizer + Expand/Play */}
                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
                    {[0.45, 0.85, 1.0, 0.7, 0.5].map((w, i) => {
                      const band =
                        i < 2 ? telemetry.bass : i < 4 ? telemetry.mid : telemetry.high;
                      const h = telemetry.isPlaying
                        ? Math.max(24, Math.min(100, (0.2 + band * w * 1.15) * 100))
                        : 26;
                      return (
                        <span
                          key={i}
                          className="w-[2px] rounded-full transition-[height] duration-75"
                          style={{
                            height: `${h}%`,
                            backgroundColor:
                              i % 2 === 0 ? config.primaryColor : config.secondaryColor,
                          }}
                        />
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    aria-label={telemetry.isPlaying ? 'Pause' : 'Play'}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition-transform hover:scale-105 active:scale-95"
                  >
                    {telemetry.isPlaying ? (
                      <Pause className="h-3 w-3" />
                    ) : (
                      <Play className="ml-0.5 h-3 w-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setManualExpanded(true)}
                    aria-label="Expand Dynamic Island"
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-zinc-300 hover:bg-white/15"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Expanded Dynamic Island Player (morphs in smoothly on scroll or manual expand) */}
            <div
              ref={expandedCardRef}
              className={`w-full rounded-[26px] border border-white/15 bg-[#0d0e12]/96 p-4 shadow-[0_32px_90px_rgba(0,0,0,0.92)] sm:p-5 ${
                isExpandedManualOrMobile
                  ? 'pointer-events-auto relative mt-0 opacity-100'
                  : 'pointer-events-none absolute top-0 opacity-0'
              }`}
              style={{
                borderColor: `${config.primaryColor}55`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 28px 80px -12px rgba(0,0,0,0.9)`,
              }}
            >
              {/* Island Top Bar */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-0.5">
                  <button
                    type="button"
                    onClick={() => setIslandTab('player')}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                      islandTab === 'player'
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Player
                  </button>
                  <button
                    type="button"
                    onClick={() => setIslandTab('weather')}
                    className={`flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                      islandTab === 'weather'
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <CloudSun className="h-3 w-3" />
                    <span>Weather</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300">
                    {config.bpm} BPM
                  </span>
                  {manualExpanded && (
                    <button
                      type="button"
                      onClick={() => setManualExpanded(false)}
                      aria-label="Collapse Dynamic Island"
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/15"
                    >
                      <Minimize2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {islandTab === 'player' ? (
                <>
                  <div className="flex items-center gap-3.5">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 shadow-inner"
                      style={{
                        background: `linear-gradient(135deg, ${config.primaryColor}, ${config.secondaryColor})`,
                      }}
                    >
                      <Disc3
                        className={`h-6 w-6 text-white ${telemetry.isPlaying ? 'animate-spin' : ''}`}
                        style={{ animationDuration: '4s' }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">
                        {trackTitle}
                      </div>
                      <div className="truncate text-xs text-zinc-300">{trackArtist}</div>
                      <div className="truncate font-mono text-[10px] text-zinc-500">
                        {trackAlbum} · aurastaged FFT
                      </div>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090b] p-0.5">
                      {(['synth_1', 'synth_2', 'synth_3'] as TrackSourceType[]).map(
                        (id, idx) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSelectTrack(id)}
                            className={`rounded-md px-2 py-1 font-mono text-[10px] transition-colors ${
                              trackSource === id
                                ? 'bg-white/15 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            0{idx + 1}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Scrub Progress */}
                  <div className="mt-3.5">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, Math.round(telemetry.durationSec * 10))}
                      value={Math.round(telemetry.currentTimeSec * 10)}
                      onChange={(e) => onSeek(Number(e.target.value) / 10)}
                      aria-label="Seek audio position"
                      className="verse-slider w-full"
                    />
                    <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-zinc-400">
                      <span>{formatTime(telemetry.currentTimeSec)}</span>
                      <span>{formatTime(telemetry.durationSec)}</span>
                    </div>
                  </div>

                  {/* Transport */}
                  <div className="mt-2.5 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSeek(telemetry.currentTimeSec - 15)}
                      aria-label="Rewind 15 seconds"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleTrack(-1)}
                      aria-label="Previous track"
                      className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={telemetry.isPlaying ? 'Pause' : 'Play'}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-950 shadow-lg transition-transform hover:scale-105 active:scale-95"
                      style={{ backgroundColor: config.primaryColor }}
                    >
                      {telemetry.isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleTrack(1)}
                      aria-label="Next track"
                      className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSeek(telemetry.currentTimeSec + 15)}
                      aria-label="Forward 15 seconds"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between py-4 font-mono text-xs text-zinc-300">
                  <div>
                    <div className="text-white">GeoClue2 · MET Norway 6h</div>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Ambient Stage Weather Feed
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold text-white">18°C</div>
                    <div className="text-[11px] text-zinc-400">Clear Night</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Hero Headline + Specular CTA + Composer (lifts/fades cleanly on scroll) */}
          <div
            ref={heroIntroRef}
            className={`w-full transition-opacity duration-200 ${
              isExpandedManualOrMobile ? 'hidden md:block' : ''
            }`}
          >
            <VerseHeroAccent
              primaryColor={config.primaryColor}
              secondaryColor={config.secondaryColor}
              isPlaying={telemetry.isPlaying}
              onPrimaryAction={onTogglePlay}
              onSecondaryAction={onOpenGuide}
              onCompilePhrase={handleHeroPhraseApply}
              className="w-full"
            />
          </div>

          {/* Kinetic Lyric Stage (rises into focus as Dynamic Island expands) */}
          <div
            ref={lyricStageRef}
            className="w-full max-w-[920px] rounded-2xl border border-white/15 bg-[#09090b]/95 px-5 py-5 text-center text-zinc-100 shadow-2xl sm:px-8 sm:py-6"
            style={{
              opacity: 0.96,
              transform: `scale(${beatScale.toFixed(4)})`,
              transition: 'transform 110ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
              <span
                ref={stageTagRef}
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-300"
              >
                {stageTagText}
              </span>

              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0d0e12] p-0.5">
                {LYRIC_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onSetLyricMode(mode.id)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[10px] transition-colors ${
                      config.lyricMode === mode.id
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {prevLine && (
              <p className="mb-1.5 truncate text-xs text-zinc-400 sm:text-sm">
                {prevLine.text}
              </p>
            )}

            {config.lyricMode === 'pulse_line' && activeLine && (
              <div className="text-balance text-xl font-semibold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl">
                {words.map((word, idx) => {
                  const isCurrent = idx === activeWordIdx;
                  const isPast = idx <= activeWordIdx;
                  return (
                    <span
                      key={`${activeLine.id}-${idx}`}
                      className="mr-[0.26em] inline-block transition-all duration-200 ease-out"
                      style={{
                        color: isCurrent
                          ? config.primaryColor
                          : isPast
                            ? '#fafafa'
                            : '#a1a1aa',
                        transform: isCurrent
                          ? `translateY(${(-2 - telemetry.beatPulse * 4).toFixed(1)}px)`
                          : 'translateY(0px)',
                      }}
                    >
                      {word}
                    </span>
                  );
                })}
              </div>
            )}

            {config.lyricMode === 'split_drift' && activeLine && (
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xl font-semibold tracking-tight sm:text-3xl md:text-4xl">
                {words.map((word, idx) => {
                  const isCurrent = idx === activeWordIdx;
                  const driftSign = idx % 2 === 0 ? -1 : 1;
                  const driftOffset = isCurrent ? 0 : driftSign * (4 + telemetry.mid * 8);
                  return (
                    <span
                      key={`${activeLine.id}-drift-${idx}`}
                      className="inline-block transition-all duration-300 ease-out"
                      style={{
                        color: isCurrent
                          ? '#ffffff'
                          : idx < activeWordIdx
                            ? '#d4d4d8'
                            : '#a1a1aa',
                        transform: `translate3d(${driftOffset.toFixed(1)}px, ${(isCurrent ? -3 : driftSign * 2).toFixed(1)}px, 0)`,
                        textShadow: isCurrent ? `0 0 22px ${config.secondaryColor}55` : 'none',
                      }}
                    >
                      {word}
                    </span>
                  );
                })}
              </div>
            )}

            {config.lyricMode === 'strobe_word' && activeLine && (
              <div className="flex flex-col items-center gap-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-300">
                  {activeLine.text}
                </p>
                <div
                  className="text-3xl font-bold uppercase tracking-tighter sm:text-5xl"
                  style={{
                    color:
                      telemetry.beatPulse > 0.45 || strobeEnergy > 0.2
                        ? config.primaryColor
                        : '#fafafa',
                  }}
                >
                  {words[activeWordIdx] ?? 'VERSE'}
                </div>
              </div>
            )}

            {nextLine && (
              <p className="mt-2 truncate text-xs text-zinc-400 sm:text-sm">
                {nextLine.text}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Scroll Indicator */}
        <div
          ref={scrollHintRef}
          className="mx-auto flex w-full max-w-[1360px] items-center justify-between pt-3 text-xs text-muted-foreground"
        >
          <span className="font-mono text-[11px] uppercase tracking-wider">
            Silk {asciiMode === 'characters' ? 'ASCII' : 'Dither'} Background · Lumn Edge Glow
          </span>
          <button
            type="button"
            onClick={() => onJumpToSection('styles')}
            className="group flex items-center gap-2 rounded-full border border-white/12 bg-[#09090b]/95 px-3.5 py-1.5 text-xs text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
          >
            <span>Explore Island animations</span>
            <ArrowDown className="h-3.5 w-3.5 transition-transform group-hover:translate-y-0.5" strokeWidth={1.5} />
          </button>
        </div>
      </section>
    </>
  );
};
