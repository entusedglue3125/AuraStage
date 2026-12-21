import React, { memo, useEffect, useRef, useState } from 'react';
import { Film, Play, Volume2, VolumeX } from 'lucide-react';

interface PromoChapter {
  id: string;
  label: string;
  timeSec: number;
  stamp: string;
}

const PROMO_CHAPTERS: PromoChapter[] = [
  { id: 'intro', label: 'Meet Verse', timeSec: 0, stamp: '0:00' },
  { id: 'audio', label: 'Audio & FFT', timeSec: 3, stamp: '0:03' },
  { id: 'studio', label: 'Live Studio', timeSec: 9, stamp: '0:09' },
  { id: 'engines', label: '11 Engines', timeSec: 15, stamp: '0:15' },
  { id: 'core', label: 'Rust Core', timeSec: 23, stamp: '0:23' },
  { id: 'outro', label: 'Outro', timeSec: 29, stamp: '0:29' },
];

interface PromoVideoSectionProps {
  primaryColor: string;
}

export const PromoVideoSection: React.FC<PromoVideoSectionProps> = memo(({ primaryColor }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string>('intro');

  // Pause automatically when scrolled away so audio never lingers off-screen
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && !video.paused) {
          video.pause();
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const handlePlayToggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {
        // Fallback to muted playback if browser blocks audio autoplay
        video.muted = true;
        setIsMuted(true);
        void video.play().catch(() => {});
      });
    } else {
      video.pause();
    }
  };

  const handleMuteToggle = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleSeekChapter = (chapter: PromoChapter) => {
    const video = videoRef.current;
    if (!video) return;
    setActiveChapterId(chapter.id);
    if (video.readyState >= 1) {
      video.currentTime = chapter.timeSec;
    } else {
      pendingSeekRef.current = chapter.timeSec;
    }
    if (video.paused) {
      void video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        void video.play().catch(() => {});
      });
    }
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video || pendingSeekRef.current === null) return;
    video.currentTime = pendingSeekRef.current;
    pendingSeekRef.current = null;
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const t = video.currentTime;
    let current = PROMO_CHAPTERS[0];
    for (const ch of PROMO_CHAPTERS) {
      if (t >= ch.timeSec) current = ch;
    }
    setActiveChapterId((prev) => (prev === current.id ? prev : current.id));
  };

  return (
    <section
      id="promo"
      className="mx-auto w-full max-w-[1360px] px-6 py-12 md:px-10 md:py-16"
    >
      <div
        data-reveal="header"
        className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-5 md:flex-row md:items-end"
      >
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            Launch Film · 1080p 60fps
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Verse in 33 Seconds
          </h2>
        </div>
        <p className="max-w-md text-sm text-muted-foreground">
          A guided look at kinetic word-sync, multi-script timing, the live Dynamic Island notch, and StandBy mode powered by aurastaged.
        </p>
      </div>

      <div data-reveal="pop" className="verse-card overflow-hidden rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Chapters</span>
            </span>
            {PROMO_CHAPTERS.map((ch) => {
              const isActive = ch.id === activeChapterId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSeekChapter(ch)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors ${
                    isActive
                      ? 'border-zinc-950/35 bg-zinc-950 text-white dark:border-white/30 dark:bg-white/15 dark:text-white'
                      : 'border-zinc-950/15 bg-zinc-950/[0.04] text-zinc-700 hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/10 dark:bg-[#09090b]/70 dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-40'
                    }`}
                    style={{ backgroundColor: isActive ? primaryColor : 'currentColor' }}
                  />
                  <span>{ch.stamp}</span>
                  <span>{ch.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleMuteToggle}
            aria-label={isMuted ? 'Unmute promo video' : 'Mute promo video'}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-950/15 bg-zinc-950/[0.04] px-3 py-1 font-mono text-[10px] text-zinc-700 transition-colors hover:border-zinc-950/30 hover:text-zinc-950 dark:border-white/12 dark:bg-[#09090b]/80 dark:text-zinc-300 dark:hover:border-white/25 dark:hover:text-white"
          >
            {isMuted ? (
              <>
                <VolumeX className="h-3 w-3" strokeWidth={1.75} />
                <span>Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3 w-3" strokeWidth={1.75} />
                <span>Sound On</span>
              </>
            )}
          </button>
        </div>

        {/* 16:9 Launch Promo Frame (zero text captions underneath) */}
        <div className="relative mx-auto aspect-[16/9] w-full max-w-[920px] overflow-hidden rounded-xl border border-white/10 bg-[#09090b] shadow-2xl">
          <video
            ref={videoRef}
            src="./assets/verse-promo.mp4"
            poster="./assets/verse-promo-poster.jpg"
            preload="metadata"
            playsInline
            controls
            onLoadedMetadata={handleLoadedMetadata}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onVolumeChange={(e) => setIsMuted(e.currentTarget.muted || e.currentTarget.volume === 0)}
            className="h-full w-full object-cover"
          />

          {!isPlaying && (
            <button
              type="button"
              data-cursor="PLAY"
              onClick={handlePlayToggle}
              aria-label="Play Verse launch promo video"
              className="group absolute inset-0 flex items-center justify-center bg-[#09090b]/25 transition-opacity duration-200 ease-out hover:bg-[#09090b]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-[#09090b]/80 text-white shadow-[0_18px_50px_rgba(0,0,0,0.7)] backdrop-blur-md transition-transform duration-200 ease-out group-hover:scale-105 group-active:scale-95 sm:h-20 sm:w-20">
                <Play className="ml-1 h-7 w-7 sm:h-8 sm:w-8" fill="currentColor" strokeWidth={1.5} />
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
});
