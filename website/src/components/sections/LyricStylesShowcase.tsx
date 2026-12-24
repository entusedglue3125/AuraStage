import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { animate, createScope, spring, stagger } from 'animejs';

gsap.registerPlugin(Flip, ScrambleTextPlugin);
import {
  AlignJustify,
  Code2,
  Compass,
  Eye,
  Film,
  GitBranch,
  Layers,
  MessageSquare,
  Network,
  Sparkles,
  Type,
  Waves,
} from 'lucide-react';
import { LyricDisplayMode } from '../../types/verse';

interface LyricStylesShowcaseProps {
  onSyncStageMode: (mode: LyricDisplayMode) => void;
}

interface VerseStyleItem {
  id: string;
  label: string;
  shortcut: string;
  screenshot: string;
  stageMode: LyricDisplayMode;
  summary: string;
  reelSeekSec?: number;
  songLabel?: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

const VERSE_STYLES: VerseStyleItem[] = [
  {
    id: 'ship',
    label: 'Ship',
    shortcut: '6',
    screenshot: './assets/screenshots/lyrics_ship.jpg',
    stageMode: 'split_drift',
    summary: 'A 3D perspective word wall with kinetic cutout highlights that glide smoothly across lyrics.',
    reelSeekSec: 0.2,
    songLabel: 'Nicole Kidman',
    icon: Compass,
  },
  {
    id: 'visual',
    label: 'Visual',
    shortcut: '7',
    screenshot: './assets/screenshots/lyrics_visual.jpg',
    stageMode: 'strobe_word',
    summary: 'Spring-morphed highlight card paired with word-matched Lucide icons and album tint.',
    reelSeekSec: 9.5,
    songLabel: 'Earned It',
    icon: Layers,
  },
  {
    id: 'big_words',
    label: 'Big Words',
    shortcut: '1',
    screenshot: './assets/screenshots/lyrics_big_words.jpg',
    stageMode: 'strobe_word',
    summary: 'Full-viewport kinetic word emphasis synchronized to LRC syllable timing and beat glow.',
    reelSeekSec: 21.0,
    songLabel: 'HUMBLE. · Embrace It',
    icon: Type,
  },
  {
    id: 'messages',
    label: 'Messages',
    shortcut: '0',
    screenshot: './assets/screenshots/lyrics_bubble.jpg',
    stageMode: 'pulse_line',
    summary: 'Conversational glass bubbles stepping upward as each synced phrase arrives.',
    reelSeekSec: 36.0,
    songLabel: 'Toosie Slide',
    icon: MessageSquare,
  },
  {
    id: 'branches',
    label: 'Branches',
    shortcut: '8',
    screenshot: './assets/screenshots/lyrics_branches.jpg',
    stageMode: 'split_drift',
    summary: 'Spline timeline path with glowing diamond word nodes and live word-by-word trace.',
    reelSeekSec: 50.4,
    songLabel: 'how deep?',
    icon: GitBranch,
  },
  {
    id: 'codestyle',
    label: 'Codestyle',
    shortcut: '5',
    screenshot: './assets/screenshots/lyrics_terminal.jpg',
    stageMode: 'pulse_line',
    summary: 'Monospace terminal stream rendering active lyrics as annotated console output.',
    reelSeekSec: 64.2,
    songLabel: 'Espresso',
    icon: Code2,
  },
  {
    id: 'web',
    label: 'Web',
    shortcut: '9',
    screenshot: './assets/screenshots/island_hero.png',
    stageMode: 'strobe_word',
    summary: 'Geometric spiderweb constellation synced to word timing and Lumn rim glow.',
    icon: Network,
  },
  {
    id: 'fisheye',
    label: 'Fisheye',
    shortcut: '3',
    screenshot: './assets/screenshots/lyrics_lens.jpg',
    stageMode: 'pulse_line',
    summary: 'Optical lens magnification over the active phrase with soft radial edge falloff.',
    icon: Eye,
  },
  {
    id: 'stars',
    label: 'Stars',
    shortcut: '4',
    screenshot: './assets/screenshots/lyrics_stars.jpg',
    stageMode: 'split_drift',
    summary: 'Deep-field parallax starscape driven by PipeWire and WASAPI high-band energy.',
    icon: Sparkles,
  },
  {
    id: 'lines',
    label: 'Lines',
    shortcut: '2',
    screenshot: './assets/screenshots/lyrics_lines.jpg',
    stageMode: 'pulse_line',
    summary: 'Multi-line vertical scroll stage with spring-damped focus on the active lyric.',
    icon: AlignJustify,
  },
  {
    id: 'cosmos',
    label: 'Cosmos',
    shortcut: '-',
    screenshot: './assets/screenshots/lyrics_stars.jpg',
    stageMode: 'split_drift',
    summary: 'Constellation nodes linking consecutive words across album-extracted color palettes.',
    icon: Waves,
  },
];

const REEL_CHAPTERS = VERSE_STYLES.filter((s) => s.reelSeekSec !== undefined);

export const LyricStylesShowcase: React.FC<LyricStylesShowcaseProps> = memo(({
  onSyncStageMode,
}) => {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const styleTitleRef = useRef<HTMLHeadingElement | null>(null);
  const viewSwitchRef = useRef<HTMLDivElement | null>(null);
  const flipStateRef = useRef<ReturnType<typeof Flip.getState> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [viewMode, setViewMode] = useState<'reel' | 'still'>('reel');
  const [activeId, setActiveId] = useState<string>('ship');
  const activeStyle = VERSE_STYLES.find((s) => s.id === activeId) ?? VERSE_STYLES[0];

  const handleViewModeSwitch = (nextMode: 'reel' | 'still') => {
    if (nextMode === viewMode) return;
    if (
      viewSwitchRef.current &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      flipStateRef.current = Flip.getState(
        viewSwitchRef.current.querySelectorAll('[data-flip-id="view-mode-bg"]')
      );
    }
    setViewMode(nextMode);
  };

  useLayoutEffect(() => {
    if (!flipStateRef.current) return;
    Flip.from(flipStateRef.current, {
      duration: 0.36,
      ease: 'power3.out',
      absolute: true,
    });
    flipStateRef.current = null;
  }, [viewMode]);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let played = false;
    let scope: ReturnType<typeof createScope> | null = null;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (played || !entry?.isIntersecting) return;
        played = true;
        scope = createScope({ root: dock }).add(() => {
          animate('[data-anime-style]', {
            opacity: [0, 1],
            translateY: [14, 0],
            scale: [0.94, 1],
            duration: 500,
            delay: stagger(32, { from: 'center' }),
            ease: 'outQuart',
          });
        });
        obs.disconnect();
      },
      { threshold: 0.15 }
    );
    obs.observe(dock);
    return () => {
      obs.disconnect();
      scope?.revert();
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && viewMode === 'reel') {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [viewMode]);

  const handleSelect = (item: VerseStyleItem) => {
    setActiveId(item.id);
    onSyncStageMode(item.stageMode);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (badgeRef.current) {
        animate(badgeRef.current, {
          scale: [0.88, 1],
          duration: 420,
          ease: spring({ stiffness: 280, damping: 16 }),
        });
      }
      if (styleTitleRef.current) {
        gsap.to(styleTitleRef.current, {
          duration: 0.48,
          scrambleText: {
            text: item.label,
            chars: 'upperAndLowerCase',
            speed: 0.65,
          },
        });
      }
    }
    if (item.reelSeekSec !== undefined && videoRef.current) {
      handleViewModeSwitch('reel');
      videoRef.current.currentTime = item.reelSeekSec;
      void videoRef.current.play().catch(() => {});
    } else {
      handleViewModeSwitch('still');
    }
  };

  return (
    <section
      id="styles"
      className="mx-auto w-full max-w-[1360px] px-6 py-20 md:px-10 md:py-24"
    >
      <div data-reveal="header" className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            aura-lyrics · LRCLIB Word-Sync
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            11 Synchronized Kinetic Lyric Engines
          </h2>
        </div>
        <p className="max-w-md text-sm text-muted-foreground">
          Watch Verse cycle live across 6 songs and kinetic lyric engines in the recorded studio reel, or inspect any of the 11 modes directly.
        </p>
      </div>

      <div data-reveal="pop" className="verse-card overflow-hidden rounded-2xl p-4 sm:p-6">
        <div className="mb-3.5 border-b border-zinc-950/10 pb-3.5 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span
                ref={badgeRef}
                className="rounded-md border border-zinc-950/15 bg-zinc-950/[0.06] px-2.5 py-1 font-mono text-[11px] text-zinc-900 dark:border-white/15 dark:bg-[#09090b] dark:text-zinc-200"
              >
                Key {activeStyle.shortcut}
              </span>
              <h3 ref={styleTitleRef} className="text-base font-medium text-zinc-950 dark:text-white">
                {activeStyle.label}
              </h3>
            </div>

            <div
              ref={viewSwitchRef}
              className="relative flex items-center gap-1 rounded-lg border border-zinc-950/15 bg-zinc-200/80 p-0.5 dark:border-white/10 dark:bg-[#09090b]"
            >
              <button
                type="button"
                onClick={() => handleViewModeSwitch('reel')}
                className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  viewMode === 'reel'
                    ? 'text-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {viewMode === 'reel' && (
                  <span
                    data-flip-id="view-mode-bg"
                    className="absolute inset-0 rounded-md bg-zinc-950 dark:bg-zinc-100"
                  />
                )}
                <Film className="relative z-10 h-3 w-3" />
                <span className="relative z-10">Multi-Song Video</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewModeSwitch('still')}
                className={`relative rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  viewMode === 'still'
                    ? 'text-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {viewMode === 'still' && (
                  <span
                    data-flip-id="view-mode-bg"
                    className="absolute inset-0 rounded-md bg-zinc-950 dark:bg-zinc-100"
                  />
                )}
                <span className="relative z-10">Style Still</span>
              </button>
            </div>
          </div>

          <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {activeStyle.summary}
          </p>
        </div>

        {/* Song Chapters Strip (seeks the real multi-song recording) */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-600 dark:text-zinc-500">
            Recorded Songs:
          </span>
          {REEL_CHAPTERS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => handleSelect(ch)}
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors ${
                activeId === ch.id && viewMode === 'reel'
                  ? 'border-zinc-950/35 bg-zinc-950 text-white dark:border-white/30 dark:bg-white/15 dark:text-white'
                  : 'border-zinc-950/15 bg-zinc-950/[0.05] text-zinc-700 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/10 dark:bg-[#09090b]/70 dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-zinc-200'
              }`}
            >
              {ch.songLabel} · {ch.label}
            </button>
          ))}
        </div>

        {/* Video Reel or Style Still Frame (zero text captions underneath) */}
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-white/10 bg-[#09090b]">
          <video
            ref={videoRef}
            src="./assets/verse-lyrics-reel.mp4"
            poster="./assets/screenshots/lyrics_ship.jpg"
            preload="metadata"
            loop
            muted
            playsInline
            controls
            className={`h-full w-full object-cover ${viewMode === 'reel' ? 'block' : 'hidden'}`}
          />
          {viewMode === 'still' && (
            <img
              src={activeStyle.screenshot}
              alt={`${activeStyle.label} kinetic lyric overlay`}
              className="h-full w-full object-cover transition-transform duration-300 ease-out hover:scale-[1.015]"
            />
          )}
        </div>

        {/* 11-Style Verse Studio Dock */}
        <div ref={dockRef} className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-11">
          {VERSE_STYLES.map((item) => {
            const Icon = item.icon;
            const isSelected = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                data-anime-style
                onClick={() => handleSelect(item)}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 transition-all duration-150 ${
                  isSelected
                    ? 'border-zinc-950/35 bg-zinc-950 text-white dark:border-white/30 dark:bg-white/12 dark:text-white'
                    : 'border-zinc-950/10 bg-zinc-950/[0.04] text-zinc-700 hover:border-zinc-950/25 hover:text-zinc-950 dark:border-white/[0.07] dark:bg-[#09090b]/70 dark:text-zinc-400 dark:hover:border-white/15 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
                <span className="truncate font-mono text-[10px]">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});
