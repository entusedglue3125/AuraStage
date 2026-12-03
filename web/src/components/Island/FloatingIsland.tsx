import React, { useState, useEffect } from 'react';
import {
  Cloud,
  CloudSun,
  Droplets,
  GripHorizontal,
  Layers,
  Maximize2,
  Monitor,
  Move,
  Music2,
  Pause,
  Play,
  Power,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Volume2,
  Wind,
} from 'lucide-react';
import { getBridgeOrigin, ipcService } from '../../services/ipc';
import { motionSync } from '../../services/motionSync';
import { AudioSpectrum, ColorPalette, AuraStageMotionSettings, TrackState } from '../../types/aurastage';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';

interface FloatingIslandProps {
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: AuraStageMotionSettings;
  isStandaloneWindow?: boolean;
  contained?: boolean;
  isExpanded?: boolean;
  onExpand?: () => void;
  onCollapse?: () => void;
  onOpenSettings?: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (seconds: number) => void;
  onSeekDelta?: (deltaSeconds: number) => void;
  onVolumeChange?: (volume: number) => void;
  onToggleFullscreen?: () => void;
  lyricsEditMode?: boolean;
  onToggleLyricsEditMode?: () => void;
  standbyEnabled?: boolean;
  onToggleStandby?: () => void;
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const FloatingIsland: React.FC<FloatingIslandProps> = ({
  track,
  palette,
  spectrum,
  settings,
  isStandaloneWindow = false,
  contained = false,
  isExpanded,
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
}) => {
  const [localExpanded, setLocalExpanded] = useState(false);
  const isControlledExpanded = isExpanded !== undefined;
  const expanded = isControlledExpanded ? isExpanded : localExpanded;

  const setExpanded = (val: boolean) => {
    if (isControlledExpanded || isStandaloneWindow) {
      if (val) onExpand?.();
      else onCollapse?.();
    } else {
      setLocalExpanded(val);
    }
  };

  const [activeTab, setActiveTab] = useState<'player' | 'weather'>(() => {
    try {
      const p = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
      if (p.get('tab') === 'weather') return 'weather';
    } catch {}
    return 'player';
  });

  // Live weather data fetched from the daemon via /api/weather
  interface WeatherData {
    current_temp_c: number;
    current_symbol: string;
    high_c: number;
    low_c: number;
    city: string | null;
    hours: Array<{ hour_offset: number; temp_c: number; symbol: string }>;
  }
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);

  useEffect(() => {
    if (!settings.weatherEnabled) return;
    const fetchWeather = () => {
      fetch(`${getBridgeOrigin()}/api/weather`)
        .then(r => r.ok ? r.json() : null)
        .then(json => {
          if (json?.weather) setWeatherData(json.weather);
        })
        .catch(() => {});
    };
    fetchWeather();
    const id = setInterval(fetchWeather, 10 * 60 * 1000); // refresh every 10 mins
    return () => clearInterval(id);
  }, [settings.weatherEnabled]);

  useEffect(() => {
    (window as any).setIslandTab = (tab: 'player' | 'weather') => {
      setActiveTab(tab);
    };
    const unsub = motionSync.onIslandTabChange(newTab => {
      setActiveTab(newTab);
    });
    return () => unsub();
  }, []);
  const [isDesktopMode, setIsDesktopMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const isFloating = settings.islandShape === 'floating';
  const isGlass = settings.islandLook !== 'black';
  const progressPercent = track.duration > 0 ? (track.position / track.duration) * 100 : 0;
  const dragCleanupRef = React.useRef<(() => void) | null>(null);
  const artworkBg = track.artwork_url ? `url("${encodeURI(track.artwork_url)}")` : undefined;

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  // Freely movable Dynamic Island position (with persistent localStorage memory)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem('aurastage_island_position');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed;
        }
      }
    } catch {}
    return {
      x: typeof window !== 'undefined' ? window.innerWidth / 2 : 600,
      y: isFloating ? 16 : 0,
    };
  });

  // Query native window coordinates on mount if running as standalone floating window
  useEffect(() => {
    if (isStandaloneWindow) {
      ipcService.getIslandPos().then(remotePos => {
        if (remotePos) setPos(remotePos);
      });
    }
  }, [isStandaloneWindow]);


  // Native Mutter / X11 window dragging with hardware pointer tracking
  const handleStartDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Don't drag if clicking buttons, inputs, slider, etc.
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;

    dragCleanupRef.current?.();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let lastClientX = e.clientX;
    let lastClientY = e.clientY;
    let hasStartedDrag = false;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY);
      if (!hasStartedDrag && dist > 2) {
        hasStartedDrag = true;
        setIsDragging(true);

        if (isStandaloneWindow) {
          ipcService.startWindowDrag(startClientX, startClientY);
        }
      }

      const dx = moveEvent.clientX - lastClientX;
      const dy = moveEvent.clientY - lastClientY;
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;

      if (hasStartedDrag && !isStandaloneWindow && !contained && (dx !== 0 || dy !== 0)) {
        // Fallback for browser preview mode (incremental delta)
        setPos(prev => ({
          x: Math.max(100, Math.min(window.innerWidth - 100, prev.x + dx)),
          y: Math.max(10, Math.min(window.innerHeight - 70, prev.y + dy)),
        }));
      }
    };

    const cleanupDragListeners = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleBlurOrCancel);
      dragCleanupRef.current = null;
    };

    const handleMouseUp = (upEvent: MouseEvent) => {
      cleanupDragListeners();
      setIsDragging(false);

      if (!hasStartedDrag) {
        // Plain tap/click without moving
        if (!expanded) {
          setExpanded(true);
        } else if ((upEvent.target as HTMLElement)?.closest('.grip-handle, [data-grip]')) {
          setExpanded(false);
        }
      } else if (!contained) {
        if (isStandaloneWindow) {
          ipcService.saveIslandPos();
        } else {
          setPos(currentPos => {
            try {
              localStorage.setItem('aurastage_island_position', JSON.stringify(currentPos));
            } catch {}
            return currentPos;
          });
        }
      }
    };

    const handleBlurOrCancel = () => {
      cleanupDragListeners();
      setIsDragging(false);
      if (hasStartedDrag && isStandaloneWindow) {
        ipcService.saveIslandPos();
      }
    };

    dragCleanupRef.current = cleanupDragListeners;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleBlurOrCancel);
  };

  // Reset Island position back to top-center
  const handleResetPosition = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStandaloneWindow) {
      ipcService.resetIsland();
      setPos({ x: 2720, y: 14 });
    } else {
      const defaultPos = {
        x: window.innerWidth / 2,
        y: isFloating ? 16 : 0,
      };
      setPos(defaultPos);
      try {
        localStorage.removeItem('aurastage_island_position');
      } catch {}
    }
  };

  // Toggle Desktop Background / Wallpaper Mode (Pins AuraStage below all windows)
  const toggleDesktopMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !isDesktopMode;
    setIsDesktopMode(next);
    ipcService.setWindowLevel(next ? 'below' : 'normal');
  };

  return (
    <div
      onMouseDown={handleStartDrag}
      className={`${
        isStandaloneWindow
          ? 'relative'
          : contained
          ? 'absolute top-3 left-1/2 -translate-x-1/2 z-30'
          : 'fixed z-50'
      } select-none ${contained ? 'cursor-pointer' : isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      style={
        isStandaloneWindow || contained
          ? {
              transition: isDragging
                ? 'none'
                : 'box-shadow 250ms ease-out, border-color 250ms ease-out',
            }
          : {
              left: `${pos.x}px`,
              top: `${pos.y}px`,
              transform: 'translateX(-50%) translateZ(0)',
              transition: isDragging
                ? 'none'
                : 'box-shadow 250ms ease-out, border-color 250ms ease-out',
            }
      }
    >
      <LiquidGlassSurface
        enabled={isGlass}
        variant={isStandaloneWindow ? 'standalone' : 'stage'}
        cornerRadius={expanded ? 28 : 22}
        displacementScale={52}
        blurAmount={0.12}
        saturation={150}
        elasticity={isDragging || isStandaloneWindow ? 0.03 : 0.1}
        isDragging={isDragging}
        className={`relative overflow-hidden transition-[width,height,border-radius,box-shadow,background-color] duration-[350ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          expanded
            ? 'w-[420px] h-[286px] rounded-[28px]'
            : 'w-[290px] h-11 rounded-full'
        } ${
          isGlass
            ? ''
            : 'bg-[#0E0E12] border border-white/10'
        }`}
        style={
          isGlass
            ? {
                willChange: isDragging ? 'auto' : 'width, height, border-radius, box-shadow',
                transform: 'translateZ(0)',
                backfaceVisibility: 'hidden',
              }
            : {
                boxShadow: expanded
                  ? `0 24px 60px -12px rgba(0, 0, 0, 0.65), 0 12px 28px -6px rgba(0, 0, 0, 0.4), 0 0 36px -4px ${palette.accent}28, inset 0 1px 0 rgba(255, 255, 255, 0.24)`
                  : isDragging
                  ? `0 18px 40px -6px rgba(0, 0, 0, 0.55), 0 8px 20px -4px rgba(0, 0, 0, 0.35), 0 0 24px -2px ${palette.accent}30, inset 0 1px 0 rgba(255, 255, 255, 0.28)`
                  : `0 10px 30px -4px rgba(0, 0, 0, 0.45), 0 4px 12px -2px rgba(0, 0, 0, 0.3), 0 0 16px -2px ${palette.accent}20, inset 0 1px 0 rgba(255, 255, 255, 0.24)`,
                willChange: isDragging ? 'auto' : 'width, height, border-radius, box-shadow',
                transform: 'translateZ(0)',
                backfaceVisibility: 'hidden',
              }
        }
      >
        {/* COMPACT ISLAND STATE (Apple-style Cross-fade / Scale) */}
        <div
          className={`absolute inset-x-0 top-0 h-11 px-3.5 flex items-center space-x-2.5 transition-[opacity,transform] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            expanded
              ? 'opacity-0 scale-90 pointer-events-none duration-[150ms]'
              : 'opacity-100 scale-100 pointer-events-auto delay-[90ms] duration-[250ms]'
          }`}
          style={{ willChange: 'opacity, transform' }}
        >
          {/* Subtle drag handle grip indicator */}
          <div
            className="text-white/30 group-hover:text-white/60 transition-colors pr-0.5"
            title="Drag Dynamic Island anywhere"
          >
            <GripHorizontal className="w-3.5 h-3.5" />
          </div>

          {/* Mini vinyl thumbnail (position-synced to avoid 144Hz CSS keyframe compositing) */}
          <div
            className="w-7 h-7 rounded-full overflow-hidden bg-cover bg-center border border-white/20 flex-shrink-0 bg-[#1a1b24]"
            style={{
              backgroundImage: artworkBg,
              transform: `rotate(${(track.position * 60) % 360}deg)`,
            }}
          />

          {/* Track Info */}
          <div className="flex flex-col justify-center max-w-[150px] overflow-hidden whitespace-nowrap">
            <span className="text-xs font-semibold text-white tracking-tight truncate">
              {track.title}
            </span>
            <span className="text-[10px] text-white/50 tracking-wide truncate">
              {track.artist}
            </span>
          </div>

          {/* Mini Equalizer audio bars */}
          <div className="flex items-end space-x-1 h-3.5 pl-1 flex-shrink-0">
            {[0, 1, 2, 3].map(i => {
              const bandVal = spectrum.bands[i * 4] || 0.2;
              return (
                <span
                  key={i}
                  className="aura-eq-bar w-0.5 rounded-full"
                  style={{
                    height: `${Math.max(3, bandVal * 18)}px`,
                    backgroundColor: palette.accent,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* EXPANDED ISLAND STATE (Apple-style Cross-fade / Scale) */}
        <div
          className={`absolute inset-0 p-5 flex flex-col justify-between transition-[opacity,transform] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            expanded
              ? 'opacity-100 scale-100 delay-[80ms] duration-[280ms] pointer-events-auto'
              : 'opacity-0 scale-95 duration-[140ms] pointer-events-none'
          }`}
          style={{ willChange: 'opacity, transform' }}
          onClick={e => e.stopPropagation()}
        >
          {/* Top Drag Grip Bar (outer div handles mousedown drag so we don't register twice) */}
          <div
            data-grip="true"
            className="grip-handle w-full flex items-center justify-center -mt-1 pb-1 cursor-grab active:cursor-grabbing text-white/25 hover:text-white/60 transition-colors"
            title="Drag to move, click to minimize"
          >
            <GripHorizontal className="w-5 h-4" />
          </div>

          {/* Top row: Tab Switcher & Action Buttons */}
          <div className="flex items-center justify-between pb-1 border-b border-white/10">
              <div className="flex space-x-2">
                <button
                  onClick={() => setActiveTab('player')}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-colors ${
                    activeTab === 'player'
                      ? 'bg-white/20 text-white'
                      : 'text-white/40 hover:text-white/70'
                  }`}
                >
                  <Music2 className="w-3.5 h-3.5 inline mr-1" />
                  Player
                </button>
                {settings.weatherEnabled && (
                  <button
                    onClick={() => setActiveTab('weather')}
                    className={`px-3 py-1 text-xs font-medium rounded-full transition-colors ${
                      activeTab === 'weather'
                        ? 'bg-white/20 text-white'
                        : 'text-white/40 hover:text-white/70'
                    }`}
                  >
                    <CloudSun className="w-3.5 h-3.5 inline mr-1" />
                    Weather
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-1.5">
                {onToggleStandby && (
                  <button
                    onClick={onToggleStandby}
                    title={standbyEnabled ? 'Exit Standby Mode (B)' : 'Enter Standby Mode (B)'}
                    className={`p-1.5 rounded-full transition-colors ${
                      standbyEnabled
                        ? 'bg-[#FF5500] text-white shadow'
                        : 'hover:bg-white/10 text-white/40 hover:text-white'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                )}
                {onToggleLyricsEditMode && (
                  <button
                    onClick={onToggleLyricsEditMode}
                    title={
                      lyricsEditMode
                        ? 'Lock Lyrics Position & Size (Done)'
                        : 'Move & Resize Desktop Lyrics (M)'
                    }
                    className={`p-1.5 rounded-full transition-colors ${
                      lyricsEditMode
                        ? 'bg-[#FF5500] text-white shadow'
                        : 'hover:bg-white/10 text-white/40 hover:text-white'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Reset to top-center button */}
                <button
                  onClick={handleResetPosition}
                  title="Reset Position to Top Center"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                {/* Desktop Background Mode (Pin below windows) */}
                <button
                  onClick={toggleDesktopMode}
                  title={
                    isDesktopMode
                      ? 'Desktop Wallpaper Mode: ON (Verse is behind desktop windows)'
                      : 'Set as Desktop Wallpaper (Pin behind windows)'
                  }
                  className={`p-1.5 rounded-full transition-colors ${
                    isDesktopMode
                      ? 'bg-emerald-500/30 text-emerald-300 border border-emerald-400/40'
                      : 'hover:bg-white/10 text-white/40 hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={onToggleFullscreen}
                  title="Fullscreen (F)"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={onOpenSettings}
                  title="Settings (S)"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => ipcService.quitApp()}
                  title="Quit Verse"
                  className="p-1.5 rounded-full hover:bg-red-500/20 text-white/45 hover:text-red-300 transition-colors"
                >
                  <Power className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => setExpanded(false)}
                  title="Minimize Island"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors text-xs"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* TAB CONTENT */}
            {activeTab === 'player' ? (
              <>
                {/* Artwork + Title + Artist */}
                <div className="flex items-center space-x-4">
                  <div
                    className="relative w-16 h-16 rounded-2xl overflow-hidden shadow-lg border border-white/20 flex-shrink-0 bg-cover bg-center bg-[#1a1b24]"
                    style={{ backgroundImage: artworkBg }}
                  >
                    <div
                      className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                      onClick={onPlayPause}
                    >
                      {track.playing ? (
                        <Pause className="w-6 h-6 text-white" />
                      ) : (
                        <Play className="w-6 h-6 text-white" />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-center overflow-hidden">
                    <span className="text-sm font-bold text-white tracking-tight truncate">
                      {track.title}
                    </span>
                    <span className="text-xs text-white/60 tracking-wide truncate">
                      {track.artist}
                    </span>
                    <span className="text-[11px] text-white/40 tracking-wider truncate mt-0.5">
                      {track.album}
                    </span>
                  </div>
                </div>

                {/* Interactive Seek Bar */}
                <div className="flex flex-col space-y-1.5 pt-1">
                  <div
                    className="relative h-2 w-full bg-white/10 hover:bg-white/20 rounded-full cursor-pointer overflow-hidden transition-colors"
                    onClick={e => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const clickX = e.clientX - rect.left;
                      const pct = Math.max(0, Math.min(1, clickX / rect.width));
                      onSeek(pct * track.duration);
                    }}
                  >
                    <div
                      className="absolute top-0 left-0 h-full rounded-full transition-all duration-75"
                      style={{
                        width: `${progressPercent}%`,
                        backgroundColor: palette.accent,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-white/40 font-mono">
                    <span>{formatTime(track.position)}</span>
                    <span>{formatTime(track.duration)}</span>
                  </div>
                </div>

                {/* Playback Controls (±15s scrub, Prev/Play/Next, Volume) */}
                <div className="flex flex-col space-y-2 pt-1">
                  <div className="flex items-center justify-center space-x-3">
                    <button
                      onClick={() => (onSeekDelta ? onSeekDelta(-15) : onSeek(Math.max(0, track.position - 15)))}
                      className="px-2 py-1 rounded-lg text-[11px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                      title="Back 15s"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>15s</span>
                    </button>

                    <button
                      onClick={onPrevious}
                      className="p-2 text-white/70 hover:text-white transition-all transform hover:scale-110 active:scale-95"
                      title="Previous Track"
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>

                    <button
                      onClick={onPlayPause}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-white shadow-lg transition-all transform hover:scale-105 active:scale-95"
                      style={{
                        backgroundColor: palette.accent,
                        boxShadow: `0 0 20px ${palette.accent}66`,
                      }}
                      title={track.playing ? 'Pause' : 'Play'}
                    >
                      {track.playing ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      onClick={onNext}
                      className="p-2 text-white/70 hover:text-white transition-all transform hover:scale-110 active:scale-95"
                      title="Next Track"
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>

                    <button
                      onClick={() => (onSeekDelta ? onSeekDelta(15) : onSeek(track.position + 15))}
                      className="px-2 py-1 rounded-lg text-[11px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                      title="Forward 15s"
                    >
                      <span>15s</span>
                      <RotateCw className="w-3 h-3" />
                    </button>
                  </div>

                  {onVolumeChange && (
                    <div className="flex items-center gap-2 px-3">
                      <Volume2 className="w-3.5 h-3.5 text-white/50 shrink-0" />
                      <input
                        type="range"
                        aria-label="Volume"
                        min={0}
                        max={100}
                        value={Math.round((track.volume ?? 1) * 100)}
                        onChange={e => onVolumeChange(Number(e.target.value) / 100)}
                        className="w-full h-1 accent-[#FF5500] cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* WEATHER VIEW — data from /api/weather via daemon; falls back to placeholder */
              (() => {
                const wtemp = weatherData ? `${Math.round(weatherData.current_temp_c)}°` : '—';
                const wcond = weatherData
                  ? weatherData.current_symbol.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
                  : 'Loading…';
                const wcity = weatherData?.city ?? '—';
                const whigh = weatherData ? `${Math.round(weatherData.high_c)}°` : '—';
                const wlow = weatherData ? `${Math.round(weatherData.low_c)}°` : '—';
                // Build 5 hourly forecast slots from live data, or fallback placeholders
                const hourSlots: Array<{ time: string; temp: string; icon: React.ReactNode }> =
                  weatherData && weatherData.hours.length > 0
                    ? weatherData.hours.slice(0, 5).map((h, i) => {
                        const sym = h.symbol || '';
                        const isRainy = /rain|sleet|snow|thunder/i.test(sym);
                        const isCloudy = /cloud|partly/i.test(sym);
                        const icon = isRainy
                          ? <Cloud className="w-4 h-4 text-sky-300" />
                          : isCloudy
                          ? <CloudSun className="w-4 h-4 text-amber-400" />
                          : <Sun className="w-4 h-4 text-amber-300" />;
                        const label = i === 0
                          ? 'NOW'
                          : (() => {
                              const d = new Date();
                              d.setHours(d.getHours() + h.hour_offset);
                              return `${String(d.getHours()).padStart(2,'0')}:00`;
                            })();
                        return { time: label, temp: `${Math.round(h.temp_c)}°`, icon };
                      })
                    : [
                        { time: 'NOW', temp: wtemp, icon: <CloudSun className="w-4 h-4 text-amber-400" /> },
                        { time: '+3h', temp: '—', icon: <Sun className="w-4 h-4 text-amber-300" /> },
                        { time: '+6h', temp: '—', icon: <Sun className="w-4 h-4 text-amber-300" /> },
                        { time: '+9h', temp: '—', icon: <CloudSun className="w-4 h-4 text-amber-400" /> },
                        { time: '+12h', temp: '—', icon: <Cloud className="w-4 h-4 text-slate-300" /> },
                      ];
                return (
                  <div className="flex-1 flex flex-col justify-between pt-2 pb-0.5 text-white animate-fadeIn">
                    {/* 1. Hero Section */}
                    <div className="flex items-center justify-between px-1">
                      <div className="flex flex-col">
                        <div className="flex items-baseline space-x-2.5">
                          <span className="text-3xl font-bold tracking-tight text-white drop-shadow-sm">{wtemp}</span>
                          <span className="text-xs font-semibold text-amber-300 bg-amber-400/15 px-2.5 py-0.5 rounded-full border border-amber-400/30">
                            {wcond}
                          </span>
                        </div>
                        <div className="flex items-center space-x-2 text-xs text-white/60 mt-1">
                          <span className="font-medium text-white/85">{wcity}</span>
                          <span>•</span>
                          <span>H: {whigh} L: {wlow}</span>
                        </div>
                      </div>
                      <div className="relative flex items-center justify-center p-2.5 rounded-2xl bg-white/5 border border-white/10 shadow-lg group">
                        <div className="absolute inset-0 rounded-2xl opacity-25 blur-md pointer-events-none transition-opacity duration-500 group-hover:opacity-40" style={{ backgroundColor: '#FBBF24' }} />
                        <CloudSun className="relative w-8 h-8 text-amber-400 transition-transform duration-500 ease-out group-hover:scale-110" />
                      </div>
                    </div>

                    {/* 2. Metrics row (static — API doesn't expose humidity/wind/UV yet) */}
                    <div className="grid grid-cols-3 gap-2 px-0.5">
                      {[
                        { icon: <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />, label: 'Humidity', value: '—' },
                        { icon: <Wind className="w-3.5 h-3.5 text-teal-300 shrink-0" />, label: 'Wind', value: '—' },
                        { icon: <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />, label: 'UV Index', value: '—' },
                      ].map(m => (
                        <div key={m.label} className="flex items-center space-x-2 py-1.5 px-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                          {m.icon}
                          <div className="flex flex-col min-w-0">
                            <span className="text-[9px] uppercase font-semibold text-white/40 tracking-wider truncate">{m.label}</span>
                            <span className="text-xs font-semibold text-white/90">{m.value}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* 3. Hourly Forecast Row */}
                    <div className="p-2 rounded-2xl bg-white/5 border border-white/10 shadow-sm">
                      <div className="flex items-center justify-between text-center px-1">
                        {hourSlots.map((slot, idx) => (
                          <div key={idx} className="flex flex-col items-center space-y-0.5">
                            <span className="text-[10px] font-medium tracking-wider text-white/45">{slot.time}</span>
                            <div className="py-0.5">{slot.icon}</div>
                            <span className="text-xs font-semibold text-white/90">{slot.temp}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
      </LiquidGlassSurface>
    </div>
  );
};
