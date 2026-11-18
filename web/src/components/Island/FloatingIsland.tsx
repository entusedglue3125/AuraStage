import React, { useState } from 'react';
import {
  CloudSun,
  Maximize2,
  Music2,
  Pause,
  Play,
  Settings,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { AudioSpectrum, ColorPalette, NeedleMotionSettings, TrackState } from '../../types/needle';

interface FloatingIslandProps {
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: NeedleMotionSettings;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (seconds: number) => void;
  onToggleSettings: () => void;
  onToggleFullscreen?: () => void;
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
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onToggleSettings,
  onToggleFullscreen,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'player' | 'weather'>('player');

  const progressPercent = track.duration > 0 ? (track.position / track.duration) * 100 : 0;
  const isFloating = settings.islandShape === 'floating';
  const isGlass = settings.islandLook === 'glass';

  return (
    <div
      className={`fixed z-50 left-1/2 -translate-x-1/2 transition-all duration-300 ease-out select-none ${
        isFloating ? 'top-3' : 'top-0'
      }`}
    >
      <div
        onClick={() => !expanded && setExpanded(true)}
        className={`relative transition-all duration-300 ease-out cursor-pointer ${
          expanded
            ? 'w-[420px] rounded-3xl p-5 shadow-2xl'
            : 'h-11 px-4 flex items-center space-x-3 rounded-full hover:scale-105 shadow-lg'
        } ${
          isGlass
            ? 'bg-black/40 backdrop-blur-2xl border border-white/15'
            : 'bg-[#0E0E12] border border-white/10'
        }`}
        style={{
          boxShadow: expanded
            ? `0 20px 50px rgba(0,0,0,0.8), 0 0 30px ${palette.accent}22`
            : `0 10px 25px rgba(0,0,0,0.5)`,
        }}
      >
        {/* COMPACT ISLAND STATE */}
        {!expanded ? (
          <>
            {/* Spinning mini vinyl thumbnail */}
            <div
              className={`w-7 h-7 rounded-full overflow-hidden bg-cover bg-center border border-white/20 ${
                track.playing ? 'animate-spin' : ''
              }`}
              style={{
                backgroundImage: `url(${track.artwork_url})`,
                animationDuration: '6s',
              }}
            />

            {/* Track Info */}
            <div className="flex flex-col justify-center max-w-[170px] overflow-hidden whitespace-nowrap">
              <span className="text-xs font-semibold text-white tracking-tight truncate">
                {track.title}
              </span>
              <span className="text-[10px] text-white/50 tracking-wide truncate">
                {track.artist}
              </span>
            </div>

            {/* Mini Equalizer audio bars */}
            <div className="flex items-end space-x-1 h-3.5 pl-1">
              {[0, 1, 2, 3].map(i => {
                const bandVal = spectrum.bands[i * 4] || 0.2;
                return (
                  <span
                    key={i}
                    className="w-0.5 rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(3, bandVal * 14)}px`,
                      backgroundColor: palette.accent,
                    }}
                  />
                );
              })}
            </div>
          </>
        ) : (
          /* EXPANDED ISLAND STATE */
          <div className="flex flex-col space-y-4 w-full" onClick={e => e.stopPropagation()}>
            {/* Top row: Tab Switcher & Collapse Button */}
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

              <div className="flex items-center space-x-2">
                <button
                  onClick={onToggleFullscreen}
                  title="Fullscreen (F)"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={onToggleSettings}
                  title="Settings (S)"
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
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
                    className="relative w-16 h-16 rounded-2xl overflow-hidden shadow-lg border border-white/20 flex-shrink-0 bg-cover bg-center"
                    style={{ backgroundImage: `url(${track.artwork_url})` }}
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

                {/* Playback Controls */}
                <div className="flex items-center justify-center space-x-6 pt-1">
                  <button
                    onClick={onPrevious}
                    className="p-2 text-white/70 hover:text-white transition-all transform hover:scale-110 active:scale-95"
                    title="Previous Track"
                  >
                    <SkipBack className="w-5 h-5" />
                  </button>

                  <button
                    onClick={onPlayPause}
                    className="w-12 h-12 rounded-full flex items-center justify-center text-white shadow-lg transition-all transform hover:scale-105 active:scale-95"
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
                </div>
              </>
            ) : (
              /* WEATHER VIEW */
              <div className="flex flex-col space-y-3 py-2 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-3xl font-light">22°C</div>
                    <div className="text-xs text-white/60">Partly Cloudy • Mumbai</div>
                  </div>
                  <CloudSun className="w-10 h-10 text-amber-300" />
                </div>
                <div className="flex justify-between text-center pt-2 border-t border-white/10 text-xs text-white/70">
                  <div>
                    <div className="text-white/40 text-[10px]">NOW</div>
                    <div className="font-semibold">22°</div>
                  </div>
                  <div>
                    <div className="text-white/40 text-[10px]">12:00</div>
                    <div className="font-semibold">24°</div>
                  </div>
                  <div>
                    <div className="text-white/40 text-[10px]">15:00</div>
                    <div className="font-semibold">26°</div>
                  </div>
                  <div>
                    <div className="text-white/40 text-[10px]">18:00</div>
                    <div className="font-semibold">23°</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
