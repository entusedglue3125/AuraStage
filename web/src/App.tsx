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
import {
  AudioSpectrum,
  ColorPalette,
  LyricLine,
  LyricStyle,
  NeedleMotionSettings,
  TrackState,
} from './types/needle';

const DEFAULT_SETTINGS: NeedleMotionSettings = {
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

export const App: React.FC = () => {
  const [track, setTrack] = useState<TrackState>(DEMO_TRACK);
  const [lyrics, setLyrics] = useState<LyricLine[]>(DEMO_LYRICS);
  const [spectrum, setSpectrum] = useState<AudioSpectrum>(generateSyntheticSpectrum(0));
  const [palette, setPalette] = useState<ColorPalette>(DEMO_PALETTE);
  const [settings, setSettings] = useState<NeedleMotionSettings>(DEFAULT_SETTINGS);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Subscribe to IPC daemon / simulation streams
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

  // Update palette when track artwork or color preset changes
  useEffect(() => {
    if (settings.colorPreset === 'album') {
      extractPaletteFromImage(track.artwork_url).then(extracted => {
        setPalette(extracted);
        ipcService.setPalette(extracted);
      });
    } else {
      const preset = PRESET_PALETTES[settings.colorPreset];
      if (preset) {
        setPalette(preset);
        ipcService.setPalette(preset);
      }
    }
  }, [track.artwork_url, settings.colorPreset]);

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
          ipcService.seek(track.position + 5);
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) {
          ipcService.previousTrack();
        } else {
          ipcService.seek(Math.max(0, track.position - 5));
        }
      } else if (e.key === 's' || e.key === 'S') {
        setIsSettingsOpen(prev => !prev);
      } else if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        const styleMap: Record<string, LyricStyle> = {
          '1': 'big_words',
          '2': 'lines',
          '3': 'lens',
          '4': 'stars',
          '5': 'terminal',
        };
        const nextStyle = styleMap[e.key];
        if (nextStyle) {
          setSettings(prev => ({ ...prev, style: nextStyle }));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [track.position]);

  const handleUpdateSettings = (newSettings: NeedleMotionSettings) => {
    setSettings(newSettings);
    ipcService.saveSettings(newSettings);
  };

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
        onPlayPause={() => ipcService.playPause()}
        onNext={() => ipcService.nextTrack()}
        onPrevious={() => ipcService.previousTrack()}
        onSeek={sec => ipcService.seek(sec)}
        onToggleSettings={() => setIsSettingsOpen(prev => !prev)}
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
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </main>
  );
};
