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
  Mic2,
  MicOff,
  Monitor,
  Move,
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
  BrowserLinkStatus,
  ColorPalette,
  LyricLine,
  TrackState,
} from '../../types/aurastage';
import type { KaraokeStatus } from '../../services/notchApi';
import { ipcService } from '../../services/ipc';
import { formatTrackClock } from '../../services/islandModel';
import { detectHostPlatform, getKaraokeUnsupportedNotice } from '../../services/platform';
import { getContrastingInk } from '../../services/typography';
import { FloatingIsland } from '../Island/FloatingIsland';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { TimelineScrubber } from './TimelineScrubber';

interface NowPlayingWidgetProps {
  track: TrackState;
  lyrics?: LyricLine[];
  currentTimeMs?: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: AuraStageMotionSettings;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
  isStandaloneWindow?: boolean;
  contained?: boolean;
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
  lyricsEditMode?: boolean;
  onToggleLyricsEditMode?: () => void;
  standbyEnabled?: boolean;
  onToggleStandby?: () => void;
  karaokeStatus?: KaraokeStatus | null;
  onToggleKaraoke?: () => void;
  onUpdateKaraoke?: (patch: {
    enabled?: boolean;
    engine?: 'ai';
    profile?: 'cpu' | 'gpu';
    vocalLevel?: number;
    targetScope?: 'active_player' | 'all_media';
  }) => void;
  onInstallKaraokeAi?: (profile?: 'cpu' | 'gpu') => void;
  browserStatus?: BrowserLinkStatus | null;
  onBrowserStatusChange?: (next: BrowserLinkStatus) => void;
}

const IDLE_HIDE_MS = 3800;

export const NowPlayingWidget: React.FC<NowPlayingWidgetProps> = ({
  track,
  lyrics,
  currentTimeMs,
  palette,
  spectrum,
  settings,
  onUpdateSettings,
  isStandaloneWindow = false,
  contained = false,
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
  lyricsEditMode = false,
  onToggleLyricsEditMode,
  standbyEnabled = false,
  onToggleStandby,
  karaokeStatus = null,
  onToggleKaraoke,
  onUpdateKaraoke,
  onInstallKaraokeAi,
  browserStatus = null,
  onBrowserStatusChange,
}) => {
  const widgetStyle = settings.nowPlayingWidget ?? 'top_island';
  const [awake, setAwake] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scrubPosSec, setScrubPosSec] = useState<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isStandaloneWindow || contained) {
      setAwake(true);
      return;
    }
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
  }, [isStandaloneWindow, contained]);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const handleStandaloneDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isStandaloneWindow || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"], [role="slider"], [data-no-drag="true"]')) return;

    dragCleanupRef.current?.();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let hasStartedDrag = false;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY);
      if (!hasStartedDrag && dist > 2) {
        hasStartedDrag = true;
        setIsDragging(true);
        ipcService.startWindowDrag(startClientX, startClientY);
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
      dragCleanupRef.current = null;
    };

    const handleMouseUp = () => {
      cleanup();
      setIsDragging(false);
      if (hasStartedDrag) {
        ipcService.saveIslandPos();
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);
  };

  const volume = typeof track.volume === 'number' ? track.volume : 1.0;
  const hostPlatform = detectHostPlatform();
  const karaokeSupported = karaokeStatus ? karaokeStatus.supported : hostPlatform === 'linux';
  const karaokeUnsupportedMsg = karaokeStatus?.error || getKaraokeUnsupportedNotice(hostPlatform);
  const visible = isStandaloneWindow || contained || awake || hovered || isExpanded || isSettingsOpen || !track.playing;
  const useLiquidGlass = settings.islandLook !== 'black';
  const isElectronHost = typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  const isWindowsHost = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '') && !isElectronHost;
  const surfaceClass = useLiquidGlass
    ? ''
    : isStandaloneWindow
    ? `${isWindowsHost ? 'bg-[#0E0E12]' : 'bg-[#0E0E12]/95'} border border-white/15 ${isWindowsHost ? '' : 'shadow-lg'}`
    : 'bg-black/55 backdrop-blur-xl border border-white/15 shadow-2xl';
  const glassVariant = isStandaloneWindow ? 'standalone' : 'stage';
  const artworkBg = track.artwork_url ? `url("${encodeURI(track.artwork_url)}")` : undefined;

  // ── Mode 1: NONE ──────────────────────────────────────────────────────────
  if (widgetStyle === 'none') {
    if (isStandaloneWindow || contained || !onOpenSettings) return null;
    return (
      <LiquidGlassSurface
        enabled={useLiquidGlass}
        variant={glassVariant}
        cornerRadius={999}
        displacementScale={36}
        blurAmount={0.1}
        elasticity={0.1}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`fixed top-4 right-4 z-30 w-9 h-9 rounded-full ${
          useLiquidGlass ? 'border border-white/15' : 'bg-black/55 border border-white/15'
        } transition-all duration-300`}
        style={{
          opacity: visible ? 0.85 : 0,
          pointerEvents: visible ? 'auto' : 'none',
          transform: visible ? 'translate3d(0,0,0) scale(1)' : 'translate3d(0,-6px,0) scale(0.9)',
        }}
      >
        <button
          type="button"
          onClick={onOpenSettings}
          title="Open Settings (S)"
          aria-label="Open Settings"
          className="w-full h-full rounded-full flex items-center justify-center text-white/75 hover:text-white transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>
      </LiquidGlassSurface>
    );
  }

  // ── Mode 2: TOP ISLAND (Isle-inspired Dynamic Island, Default) ───────────
  if (widgetStyle === 'top_island') {
    return (
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="transition-opacity duration-300 ease-out"
        style={{ opacity: visible || isExpanded ? 1 : 0.72 }}
      >
        <FloatingIsland
          track={track}
          lyrics={lyrics}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          isStandaloneWindow={isStandaloneWindow}
          contained={contained}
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
          lyricsEditMode={lyricsEditMode}
          onToggleLyricsEditMode={onToggleLyricsEditMode}
          standbyEnabled={standbyEnabled}
          onToggleStandby={onToggleStandby}
          karaokeStatus={karaokeStatus}
          onToggleKaraoke={onToggleKaraoke}
          onUpdateKaraoke={onUpdateKaraoke}
          onInstallKaraokeAi={onInstallKaraokeAi}
          browserStatus={browserStatus}
          onBrowserStatusChange={onBrowserStatusChange}
        />
      </div>
    );
  }

  // ── Mode 3: VINYL CORNER ──────────────────────────────────────────────────
  if (widgetStyle === 'vinyl_corner') {
    const discSpin = (track.position * 96) % 360;
    const positionClass = isStandaloneWindow
      ? `relative ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`
      : contained
      ? 'absolute bottom-4 left-4 z-30'
      : 'fixed bottom-6 left-6 z-30';
    return (
      <LiquidGlassSurface
        enabled={useLiquidGlass}
        variant={glassVariant}
        cornerRadius={18}
        displacementScale={44}
        blurAmount={0.12}
        elasticity={isDragging || isStandaloneWindow ? 0.03 : 0.1}
        isDragging={isDragging}
        onMouseDown={isStandaloneWindow ? handleStandaloneDrag : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`${positionClass} select-none rounded-2xl ${surfaceClass} transition-[opacity,transform] duration-300 ease-out`}
        contentClassName="w-full h-full flex items-center gap-3.5 px-3.5 py-3"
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
          {artworkBg ? (
            <div
              className="w-11 h-11 rounded-full bg-cover bg-center border border-white/25"
              style={{ backgroundImage: artworkBg }}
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
              <p className="text-xs font-bold text-white truncate">{track.title || 'Verse'}</p>
              <p className="text-[11px] text-white/60 truncate">{track.artist || 'Ready'}</p>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {onToggleKaraoke && (
                <button
                  type="button"
                  disabled={!karaokeSupported}
                  onClick={() => {
                    if (!karaokeSupported) return;
                    onToggleKaraoke();
                  }}
                  title={
                    !karaokeSupported
                      ? karaokeUnsupportedMsg
                      : karaokeStatus?.enabled
                      ? 'Disable Karaoke Mode (K)'
                      : 'Karaoke Mode — Mute Vocals (K)'
                  }
                  aria-label="Toggle Karaoke Mode"
                  aria-pressed={Boolean(karaokeStatus?.enabled)}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                    karaokeStatus?.enabled
                      ? 'bg-[#FF5500] text-white shadow'
                      : 'text-white/55 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {karaokeStatus?.enabled ? <MicOff className="w-3.5 h-3.5" /> : <Mic2 className="w-3.5 h-3.5" />}
                </button>
              )}
              {onToggleStandby && (
                <button
                  onClick={onToggleStandby}
                  title={standbyEnabled ? 'Exit Standby Mode (B)' : 'Enter Standby Mode (B)'}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    standbyEnabled
                      ? 'bg-[#FF5500] text-white shadow'
                      : 'text-white/55 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
              )}
              {onToggleLyricsEditMode && (
                <button
                  onClick={onToggleLyricsEditMode}
                  title={lyricsEditMode ? 'Lock Lyrics Overlay (Done)' : 'Move & Resize Lyrics Overlay (M)'}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    lyricsEditMode
                      ? 'bg-[#FF5500] text-white shadow'
                      : 'text-white/55 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                </button>
              )}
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
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[9.5px] font-mono tabular-nums text-white/45 w-7 text-right shrink-0">
              {formatTrackClock(scrubPosSec ?? track.position)}
            </span>
            <TimelineScrubber
              position={track.position}
              duration={track.duration}
              accentColor={palette.accent}
              trackClassName="bg-white/15 group-hover:bg-white/25 transition-colors"
              onSeek={onSeek}
              onScrubPreview={setScrubPosSec}
              reduceMotion={Boolean(settings.reduceMotion)}
              className="flex-1"
            />
            <span className="text-[9.5px] font-mono tabular-nums text-white/45 w-7 shrink-0">
              {formatTrackClock(track.duration)}
            </span>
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
              className="w-7 h-7 rounded-full flex items-center justify-center shadow transition-transform hover:scale-105 active:scale-95"
              style={{ backgroundColor: palette.accent, color: getContrastingInk(palette.accent) }}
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
      </LiquidGlassSurface>
    );
  }

  // ── Mode 4: MINIMAL PILL (Default cohesive chrome) ────────────────────────
  const pillPositionClass = isStandaloneWindow
    ? `relative ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`
    : contained
    ? 'absolute bottom-4 left-1/2 z-30 max-w-[94%]'
    : 'fixed bottom-6 left-1/2 z-30 max-w-[94vw]';
  const pillTransform = isStandaloneWindow
    ? (visible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 10px, 0) scale(0.96)')
    : (visible ? 'translate3d(-50%, 0, 0) scale(1)' : 'translate3d(-50%, 10px, 0) scale(0.96)');

  return (
    <LiquidGlassSurface
      enabled={useLiquidGlass}
      variant={glassVariant}
      cornerRadius={999}
      displacementScale={46}
      blurAmount={0.12}
      elasticity={isDragging || isStandaloneWindow ? 0.03 : 0.1}
      isDragging={isDragging}
      onMouseDown={isStandaloneWindow ? handleStandaloneDrag : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`${pillPositionClass} select-none rounded-3xl ${surfaceClass} transition-[opacity,transform] duration-300 ease-out`}
      contentClassName="w-full h-full flex flex-col gap-1 px-4 py-2"
      style={{
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transform: pillTransform,
      }}
    >
      <div className="flex items-center gap-3 w-full">
      {artworkBg ? (
        <div
          className="w-8 h-8 rounded-full bg-cover bg-center border border-white/25 shrink-0"
          style={{ backgroundImage: artworkBg }}
        />
      ) : (
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center border border-white/20 shrink-0"
          style={{ backgroundColor: `${palette.accent}33` }}
        >
          <Disc3 className="w-4 h-4" style={{ color: palette.accent }} />
        </div>
      )}

      <div className={`min-w-0 max-w-[116px] ${isStandaloneWindow ? 'block' : 'hidden sm:block'} pr-1`}>
        <p className="text-xs font-bold text-white truncate">{track.title || 'Verse'}</p>
        <p className="text-[10px] text-white/60 truncate">{track.artist || 'Ambient Player'}</p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onSeekDelta(-15)}
          title="Rewind 15s"
          className="px-1.5 py-1 rounded-full text-[11px] font-mono text-white/65 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
        >
          <RotateCcw className="w-3 h-3" />
          <span className={isStandaloneWindow ? 'inline' : 'hidden md:inline'}>15s</span>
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
          className="w-8 h-8 rounded-full flex items-center justify-center shadow-md transition-transform hover:scale-105 active:scale-95"
          style={{ backgroundColor: palette.accent, color: getContrastingInk(palette.accent) }}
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
          <span className={isStandaloneWindow ? 'inline' : 'hidden md:inline'}>15s</span>
          <RotateCw className="w-3 h-3" />
        </button>
      </div>

      <div className={`${isStandaloneWindow ? 'flex' : 'hidden sm:flex'} items-center gap-1.5 pl-1 border-l border-white/15 shrink-0`}>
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

      <div className="flex items-center gap-1 shrink-0">
        {onToggleKaraoke && (
          <button
            type="button"
            disabled={!karaokeSupported}
            onClick={() => {
              if (!karaokeSupported) return;
              onToggleKaraoke();
            }}
            title={
              !karaokeSupported
                ? karaokeUnsupportedMsg
                : karaokeStatus?.enabled
                ? 'Disable Karaoke Mode (K)'
                : 'Karaoke Mode — Mute Vocals (K)'
            }
            aria-label="Toggle Karaoke Mode"
            aria-pressed={Boolean(karaokeStatus?.enabled)}
            className={`p-1.5 rounded-full transition-colors shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
              karaokeStatus?.enabled
                ? 'bg-[#FF5500] text-white shadow'
                : 'text-white/60 hover:text-white hover:bg-white/10'
            }`}
          >
            {karaokeStatus?.enabled ? <MicOff className="w-3.5 h-3.5" /> : <Mic2 className="w-3.5 h-3.5" />}
          </button>
        )}
        {onToggleStandby && (
          <button
            onClick={onToggleStandby}
            title={standbyEnabled ? 'Exit Standby Mode (B)' : 'Enter Standby Mode (B)'}
            className={`p-1.5 rounded-full transition-colors shrink-0 ${
              standbyEnabled
                ? 'bg-[#FF5500] text-white shadow'
                : 'text-white/60 hover:text-white hover:bg-white/10'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
        )}
        {onToggleLyricsEditMode && (
          <button
            onClick={onToggleLyricsEditMode}
            title={lyricsEditMode ? 'Lock Lyrics Overlay (Done)' : 'Move & Resize Lyrics Overlay (M)'}
            className={`p-1.5 rounded-full transition-colors shrink-0 ${
              lyricsEditMode
                ? 'bg-[#FF5500] text-white shadow'
                : 'text-white/60 hover:text-white hover:bg-white/10'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
          </button>
        )}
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
      </div>

      {/* Slim interactive timeline scrubber for Pill mode */}
      <div className="flex items-center gap-2 w-full">
        <span className="text-[10px] font-mono tabular-nums text-white/45 w-7 text-right shrink-0">
          {formatTrackClock(scrubPosSec ?? track.position)}
        </span>
        <TimelineScrubber
          position={track.position}
          duration={track.duration}
          accentColor={palette.accent}
          trackClassName="bg-white/15 group-hover:bg-white/25 transition-colors"
          onSeek={onSeek}
          onScrubPreview={setScrubPosSec}
          reduceMotion={Boolean(settings.reduceMotion)}
          className="flex-1"
        />
        <span className="text-[10px] font-mono tabular-nums text-white/45 w-7 shrink-0">
          {formatTrackClock(track.duration)}
        </span>
      </div>
    </LiquidGlassSurface>
  );
};
