/**
 * NowPlayingWidget — Consolidated Single Now Playing Chrome
 *
 * Replaces overlapping vinyl corner + top pill + notch widgets with one cohesive
 * user-selectable chrome surface (`none` | `minimal_pill` | `vinyl_corner` | `top_island`)
 * supporting auto-hide on inactivity, Play/Pause, Prev/Next, ±15s scrub, and Volume.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  ColorPalette,
  TrackState,
} from '../../types/aurastage';
import { FloatingIsland } from '../Island/FloatingIsland';

interface NowPlayingWidgetProps {
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: AuraStageMotionSettings;
  isExpanded?: boolean;
  isSettingsOpen?: boolean;
  onExpand?: () => void;
  onCollapse?: () => void;
  onOpenSettings?: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (seconds: number) => void;
  onSeekDelta: (deltaSeconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleFullscreen?: () => void;
}

const IDLE_HIDE_MS = 3800;

export const NowPlayingWidget: React.FC<NowPlayingWidgetProps> = ({
  track,
  palette,
  spectrum,
  settings,
  isExpanded,
  isSettingsOpen = false,
  onExpand,
  onCollapse,
  onOpenSettings,
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onSeekDelta,
  onVolumeChange,
  onToggleFullscreen,
}) => {
  const widgetStyle = settings.nowPlayingWidget ?? 'minimal_pill';
  const [awake, setAwake] = useState(true);
  const [hovered, setHovered] = useState(false);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const scheduleHide = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = window.setTimeout(() => {
        setAwake(false);
      }, IDLE_HIDE_MS);
    };

    const handleActivity = () => {
      setAwake(true);
      scheduleHide();
    };

    handleActivity();
    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('mousedown', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('mousedown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('keydown', handleActivity);
    };
  }, []);

  const volume = typeof track.volume === 'number' ? track.volume : 1.0;
  const visible = awake || hovered || isExpanded || isSettingsOpen || !track.playing;

  // ── Mode 1: NONE ──────────────────────────────────────────────────────────
  if (widgetStyle === 'none') {
    if (!onOpenSettings) return null;
    return (
      <button
        onClick={onOpenSettings}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        title="Open Settings (S)"
        className="fixed top-4 right-4 z-30 w-9 h-9 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center text-white/75 hover:text-white transition-all duration-300"
        style={{
          opacity: visible ? 0.72 : 0,
          pointerEvents: visible ? 'auto' : 'none',
          transform: visible ? 'translate3d(0,0,0) scale(1)' : 'translate3d(0,-6px,0) scale(0.9)',
        }}
      >
        <Settings className="w-4 h-4" />
      </button>
    );
  }

  // ── Mode 2: TOP ISLAND ────────────────────────────────────────────────────
  if (widgetStyle === 'top_island') {
    return (
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="transition-opacity duration-300 ease-out"
        style={{ opacity: visible ? 1 : 0.2 }}
      >
        <FloatingIsland
          track={track}
          palette={palette}
          spectrum={spectrum}
          settings={settings}
          isExpanded={isExpanded}
          onExpand={onExpand}
          onCollapse={onCollapse}
          onOpenSettings={onOpenSettings}
          onPlayPause={onPlayPause}
          onNext={onNext}
          onPrevious={onPrevious}
          onSeek={onSeek}
          onSeekDelta={onSeekDelta}
          onVolumeChange={onVolumeChange}
          onToggleFullscreen={onToggleFullscreen}
        />
      </div>
    );
  }

  // ── Mode 3: VINYL CORNER ──────────────────────────────────────────────────
  if (widgetStyle === 'vinyl_corner') {
    const discSpin = (track.position * 96) % 360;
    return (
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="fixed bottom-6 left-6 z-30 select-none flex items-center gap-3.5 px-3.5 py-3 rounded-2xl bg-black/55 backdrop-blur-xl border border-white/15 shadow-2xl transition-[opacity,transform] duration-300 ease-out"
        style={{
          opacity: visible ? 1 : 0,
          pointerEvents: visible ? 'auto' : 'none',
          transform: visible ? 'translate3d(0,0,0) scale(1)' : 'translate3d(0,10px,0) scale(0.96)',
        }}
      >
        {/* Spinning Vinyl / Album Disc */}
        <div
          className="relative w-14 h-14 rounded-full bg-[#0b0b10] border border-white/15 shadow-lg flex items-center justify-center shrink-0"
          style={{ transform: `rotate(${discSpin.toFixed(1)}deg)` }}
        >
          {track.artwork_url ? (
            <div
              className="w-11 h-11 rounded-full bg-cover bg-center border border-white/25"
              style={{ backgroundImage: `url(${track.artwork_url})` }}
            />
          ) : (
            <Disc3 className="w-7 h-7" style={{ color: palette.accent }} />
          )}
          <div className="absolute w-2.5 h-2.5 rounded-full bg-black border border-white/30" />
        </div>

        {/* Metadata + Transport */}
        <div className="flex flex-col min-w-0 max-w-[235px] gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{track.title || 'AuraStage'}</p>
              <p className="text-[11px] text-white/60 truncate">{track.artist || 'Ready'}</p>
            </div>
            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                title="Settings (S)"
                className="p-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => onSeekDelta(-15)}
              title="Back 15s"
              className="px-1.5 py-1 rounded-md text-[10px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              -15s
            </button>
            <button
              onClick={onPrevious}
              title="Previous"
              className="p-1 rounded-md text-white/75 hover:text-white hover:bg-white/10 transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onPlayPause}
              title={track.playing ? 'Pause' : 'Play'}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white shadow transition-transform hover:scale-105 active:scale-95"
              style={{ backgroundColor: palette.accent }}
            >
              {track.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <button
              onClick={onNext}
              title="Next"
              className="p-1 rounded-md text-white/75 hover:text-white hover:bg-white/10 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onSeekDelta(15)}
              title="Forward 15s"
              className="px-1.5 py-1 rounded-md text-[10px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              +15s
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={e => onVolumeChange(Number(e.target.value) / 100)}
              className="w-14 h-1 ml-1 accent-[#FF5500] cursor-pointer"
            />
          </div>
        </div>
      </div>
    );
  }

  // ── Mode 4: MINIMAL PILL (Default cohesive chrome) ────────────────────────
  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed bottom-6 left-1/2 z-30 select-none flex items-center gap-3 px-4 py-2 rounded-full bg-black/55 backdrop-blur-xl border border-white/15 shadow-2xl transition-[opacity,transform] duration-300 ease-out max-w-[94vw]"
      style={{
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transform: visible
          ? 'translate3d(-50%, 0, 0) scale(1)'
          : 'translate3d(-50%, 10px, 0) scale(0.96)',
      }}
    >
      {track.artwork_url ? (
        <div
          className="w-8 h-8 rounded-full bg-cover bg-center border border-white/25 shrink-0"
          style={{ backgroundImage: `url(${track.artwork_url})` }}
        />
      ) : (
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center border border-white/20 shrink-0"
          style={{ backgroundColor: `${palette.accent}33` }}
        >
          <Disc3 className="w-4 h-4" style={{ color: palette.accent }} />
        </div>
      )}

      <div className="min-w-0 max-w-[160px] hidden sm:block pr-1">
        <p className="text-xs font-bold text-white truncate">{track.title || 'AuraStage'}</p>
        <p className="text-[10px] text-white/60 truncate">{track.artist || 'Ambient Player'}</p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onSeekDelta(-15)}
          title="Rewind 15s"
          className="px-1.5 py-1 rounded-full text-[11px] font-mono text-white/65 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden md:inline">15s</span>
        </button>

        <button
          onClick={onPrevious}
          title="Previous Track"
          className="p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 transition-colors"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          onClick={onPlayPause}
          title={track.playing ? 'Pause' : 'Play'}
          className="w-8 h-8 rounded-full flex items-center justify-center text-white shadow-md transition-transform hover:scale-105 active:scale-95"
          style={{ backgroundColor: palette.accent }}
        >
          {track.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          onClick={onNext}
          title="Next Track"
          className="p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 transition-colors"
        >
          <SkipForward className="w-4 h-4" />
        </button>

        <button
          onClick={() => onSeekDelta(15)}
          title="Forward 15s"
          className="px-1.5 py-1 rounded-full text-[11px] font-mono text-white/65 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
        >
          <span className="hidden md:inline">15s</span>
          <RotateCw className="w-3 h-3" />
        </button>
      </div>

      <div className="hidden sm:flex items-center gap-1.5 pl-1 border-l border-white/15 shrink-0">
        <button
          onClick={() => onVolumeChange(volume > 0.01 ? 0 : 1)}
          title={volume > 0.01 ? 'Mute' : 'Unmute'}
          className="p-1 rounded-full text-white/65 hover:text-white transition-colors"
        >
          {volume <= 0.01 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={e => onVolumeChange(Number(e.target.value) / 100)}
          className="w-16 h-1 accent-[#FF5500] cursor-pointer"
        />
      </div>

      {onOpenSettings && (
        <button
          onClick={onOpenSettings}
          title="Settings (S)"
          className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
