import React, { useEffect, useState } from 'react';
import { AlbumCoverBg } from './components/Backgrounds/AlbumCoverBg';
import { AuraShader } from './components/Backgrounds/AuraShader';
import { BeatGlowRim } from './components/Backgrounds/BeatGlowRim';
import { ControlBar } from './components/ControlBar/ControlBar';
import { FloatingIsland } from './components/Island/FloatingIsland';
import { LyricsStage } from './components/LyricsStage/LyricsStage';
import { DesktopWidget } from './components/Turntable/DesktopWidget';
import { extractPaletteFromImage, PRESET_PALETTES } from './services/colorExtractor';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from './services/demoData';
import { ipcService } from './services/ipc';
import { motionSync } from './services/motionSync';
import {
  AudioSpectrum,
  ColorPalette,
  LyricLine,
  LyricStyle,
  AuraStageMotionSettings,
  TrackState,
} from './types/aurastage';

const DEFAULT_SETTINGS: AuraStageMotionSettings = {
  style: 'big_words',
  background: 'aura',
  colorPreset: 'album',
  scatter: 45,
  lean: 30,
  beatGlowEnabled: true,
  turntableMode: 'turntable',
  islandShape: 'floating',
  islandLook: 'glass',
  weatherEnabled: true,
};

export type IslandMode = 'compact' | 'expanded' | 'settings';

export const App: React.FC = () => {
  const [track, setTrack] = useState<TrackState>(DEMO_TRACK);
  const [lyrics, setLyrics] = useState<LyricLine[]>(DEMO_LYRICS);
  const [spectrum, setSpectrum] = useState<AudioSpectrum>(generateSyntheticSpectrum(0));
  const [palette, setPalette] = useState<ColorPalette>(() => motionSync.getStoredPalette() || DEMO_PALETTE);
  const [settings, setSettings] = useState<AuraStageMotionSettings>(() => motionSync.getStoredSettings() || DEFAULT_SETTINGS);
  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const viewMode = urlParams.get('view'); // 'background' | 'island' | null
  const initialMode = (urlParams.get('mode') as IslandMode) || 'compact';
  const [islandMode, setIslandMode] = useState<IslandMode>(initialMode);

  // Expose global controller for programmatic IPC control
  useEffect(() => {
    (window as any).setIslandMode = (mode: IslandMode) => {
      setIslandMode(mode);
    };
  }, []);
  useEffect(() => {
    const unsubTrack = ipcService.onTrackChange(t => setTrack(t));
    const unsubLyrics = ipcService.onLyricsChange(l => setLyrics(l));
    const unsubSpectrum = ipcService.onSpectrumUpdate(s => setSpectrum(s));

    return () => {
      unsubTrack();
      unsubLyrics();
      unsubSpectrum();
    };
  }, []);

  // Zero-latency cross-window synchronization via BroadcastChannel (< 1ms) and HTTP bridge
  useEffect(() => {
    // Initial fetch from backend bridge
    fetch('http://127.0.0.1:8765/api/settings')
      .then(res => res.json())
      .then(data => {
        if (data.settings) {
          setSettings(data.settings);
          motionSync.broadcastSettings(data.settings);
        }
      })
      .catch(() => {});

    const unsubMotionSettings = motionSync.onSettingsChange(newSettings => {
      setSettings(newSettings);
    });
    const unsubMotionPalette = motionSync.onPaletteChange(newPalette => {
      setPalette(newPalette);
    });
    const unsubIpcSettings = ipcService.onSettingsChange(newSettings => {
      setSettings(newSettings);
    });
    const unsubMotionMode = motionSync.onIslandModeChange(newMode => {
      setIslandMode(newMode);
    });

    return () => {
      unsubMotionSettings();
      unsubMotionPalette();
      unsubIpcSettings();
      unsubMotionMode();
    };
  }, []);

  // Update palette when track artwork or color preset changes
  useEffect(() => {
    if (settings.colorPreset === 'album') {
      extractPaletteFromImage(track.artwork_url).then(extracted => {
        setPalette(extracted);
        motionSync.broadcastPalette(extracted);
        ipcService.setPalette(extracted);
      });
    } else {
      const preset = PRESET_PALETTES[settings.colorPreset];
      if (preset) {
        setPalette(preset);
        motionSync.broadcastPalette(preset);
        ipcService.setPalette(preset);
      }
    }
  }, [track.artwork_url, settings.colorPreset]);

  // Centralized window geometry manager for standalone dynamic island window
  useEffect(() => {
    if (viewMode === 'island') {
      if (islandMode === 'settings') {
        ipcService.resizeIsland(540, 640);
      } else if (islandMode === 'expanded') {
        ipcService.resizeIsland(480, 350);
      } else {
        // Delayed resize on collapse allows React modal and pill transitions to animate cleanly
        const timer = window.setTimeout(() => {
          ipcService.resizeIsland(320, 76);
        }, 330);
        return () => window.clearTimeout(timer);
      }
    }
  }, [islandMode, viewMode]);

  const handleToggleSettings = () => {
    setIslandMode(prev => (prev === 'settings' ? 'compact' : 'settings'));
  };

  const handleCloseSettings = () => {
    setIslandMode('compact');
  };

  const trackPosRef = React.useRef(track.position);
  trackPosRef.current = track.position;

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if typing inside an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        ipcService.playPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) {
          ipcService.nextTrack();
        } else {
          ipcService.seek(trackPosRef.current + 5);
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) {
          ipcService.previousTrack();
        } else {
          ipcService.seek(Math.max(0, trackPosRef.current - 5));
        }
      } else if (e.key === 'Escape') {
        setIslandMode('compact');
      } else if (e.key === 'e' || e.key === 'E') {
        setIslandMode(prev => (prev === 'expanded' ? 'compact' : 'expanded'));
      } else if (e.key === 's' || e.key === 'S') {
        handleToggleSettings();
      } else if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      } else if (['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].includes(e.key)) {
        const styleMap: Record<string, LyricStyle> = {
          '1': 'big_words',
          '2': 'lines',
          '3': 'lens',
          '4': 'stars',
          '5': 'terminal',
          '6': 'ship',
          '7': 'visual',
          '8': 'branches',
          '9': 'constellation',
          '0': 'bubble',
        };
        const nextStyle = styleMap[e.key];
        if (nextStyle) {
          const updated = { ...settings, style: nextStyle };
          setSettings(updated);
          motionSync.broadcastSettings(updated);
          ipcService.saveSettings(updated);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settings, viewMode, islandMode]);

  const handleUpdateSettings = (newSettings: AuraStageMotionSettings) => {
    setSettings(newSettings);
    motionSync.broadcastSettings(newSettings);
    ipcService.saveSettings(newSettings);
  };

  // ── VIEW 1: STANDALONE FLOATING DYNAMIC ISLAND ────────────────────────────
  if (viewMode === 'island') {
    const isSettingsOpen = islandMode === 'settings';
    return (
      <main className="relative w-screen h-screen overflow-hidden select-none bg-transparent flex items-start justify-center pt-3 px-2 pb-2">
        {/* Always mounted — cross-fade via CSS opacity/scale/pointer-events for buttery transition */}
        <div
          className="transition-[opacity,transform] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] origin-top"
          style={{
            opacity: isSettingsOpen ? 0 : 1,
            transform: isSettingsOpen ? 'scale(0.92) translateY(-8px)' : 'scale(1) translateY(0)',
            pointerEvents: isSettingsOpen ? 'none' : 'auto',
            willChange: 'opacity, transform',
          }}
        >
          <FloatingIsland
            track={track}
            palette={palette}
            spectrum={spectrum}
            settings={settings}
            isStandaloneWindow={true}
            isExpanded={islandMode === 'expanded'}
            onExpand={() => setIslandMode('expanded')}
            onCollapse={() => setIslandMode('compact')}
            onOpenSettings={() => setIslandMode('settings')}
            onPlayPause={() => ipcService.playPause()}
            onNext={() => ipcService.nextTrack()}
            onPrevious={() => ipcService.previousTrack()}
            onSeek={sec => ipcService.seek(sec)}
          />
        </div>
        <ControlBar
          settings={settings}
          palette={palette}
          onUpdateSettings={handleUpdateSettings}
          isOpen={isSettingsOpen}
          onClose={handleCloseSettings}
        />
      </main>
    );
  }

  // ── VIEW 2: DESKTOP WALLPAPER BACKGROUND LAYER (No island) ────────────────
  if (viewMode === 'background') {
    return (
      <main
        className="relative w-screen h-screen overflow-hidden select-none"
        style={{
          background: `radial-gradient(ellipse at 50% 40%, ${palette.dominant}55 0%, ${palette.secondary}22 55%, #050508 100%)`,
        }}
      >
        {settings.background === 'aura' && (
          <AuraShader palette={palette} spectrum={spectrum} />
        )}
        {settings.background === 'album' && (
          <AlbumCoverBg
            artworkUrl={track.artwork_url}
            palette={palette}
            spectrum={spectrum}
          />
        )}
        {settings.background === 'black' && (
          <div className="absolute inset-0 bg-[#050505]" />
        )}
        {settings.background === 'white' && (
          <div className="absolute inset-0 bg-white" />
        )}
        <BeatGlowRim
          palette={palette}
          spectrum={spectrum}
          enabled={settings.beatGlowEnabled}
        />
        <LyricsStage
          lines={lyrics}
          currentTimeMs={track.position * 1000}
          track={track}
          settings={settings}
          palette={palette}
          spectrum={spectrum}
          onSeek={sec => ipcService.seek(sec)}
        />
        <DesktopWidget
          track={track}
          palette={palette}
          spectrum={spectrum}
          mode={settings.turntableMode}
          onPlayPause={() => ipcService.playPause()}
          onNext={() => ipcService.nextTrack()}
          visible={settings.turntableMode !== 'aura' || true}
        />
      </main>
    );
  }

  // ── VIEW 3: STANDARD FULL STAGE ───────────────────────────────────────────
  return (
    <main className="relative w-screen h-screen overflow-hidden select-none bg-black">
      {/* 1. DYNAMIC BACKGROUND ENGINE */}
      {settings.background === 'aura' && (
        <AuraShader palette={palette} spectrum={spectrum} />
      )}

      {settings.background === 'album' && (
        <AlbumCoverBg
          artworkUrl={track.artwork_url}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.background === 'black' && (
        <div className="absolute inset-0 bg-[#050505]" />
      )}

      {settings.background === 'white' && (
        <div className="absolute inset-0 bg-white" />
      )}

      {/* 2. BEAT GLOW RIM (Audio-reactive perimeter light wave) */}
      <BeatGlowRim
        palette={palette}
        spectrum={spectrum}
        enabled={settings.beatGlowEnabled}
      />

      {/* 3. KINETIC WORD-BY-WORD LYRICS STAGE (5 Styles) */}
      <LyricsStage
        lines={lyrics}
        currentTimeMs={track.position * 1000}
        track={track}
        settings={settings}
        palette={palette}
        spectrum={spectrum}
        onSeek={sec => ipcService.seek(sec)}
      />

      {/* 4. NOTCH / FLOATING ISLAND PLAYER */}
      <FloatingIsland
        track={track}
        palette={palette}
        spectrum={spectrum}
        settings={settings}
        isExpanded={islandMode === 'expanded'}
        onExpand={() => setIslandMode('expanded')}
        onCollapse={() => setIslandMode('compact')}
        onOpenSettings={() => setIslandMode('settings')}
        onPlayPause={() => ipcService.playPause()}
        onNext={() => ipcService.nextTrack()}
        onPrevious={() => ipcService.previousTrack()}
        onSeek={sec => ipcService.seek(sec)}
        onToggleFullscreen={() => {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
          } else {
            document.exitFullscreen().catch(() => {});
          }
        }}
      />

      {/* 5. DRAGGABLE DESKTOP TURNTABLE WIDGET */}
      <DesktopWidget
        track={track}
        palette={palette}
        spectrum={spectrum}
        mode={settings.turntableMode}
        onPlayPause={() => ipcService.playPause()}
        onNext={() => ipcService.nextTrack()}
        visible={settings.turntableMode !== 'aura' || true}
      />

      {/* 6. SETTINGS & STYLES MODAL */}
      <ControlBar
        settings={settings}
        palette={palette}
        onUpdateSettings={handleUpdateSettings}
        isOpen={islandMode === 'settings'}
        onClose={handleCloseSettings}
      />
    </main>
  );
};
