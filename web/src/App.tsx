import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlbumCoverBg } from './components/Backgrounds/AlbumCoverBg';
import { AuraShader } from './components/Backgrounds/AuraShader';
import { BeatGlowRim } from './components/Backgrounds/BeatGlowRim';
import { ControlBar } from './components/ControlBar/ControlBar';
import { LyricsStage } from './components/LyricsStage/LyricsStage';
import { LyricsDragShell } from './components/LyricsStage/LyricsDragShell';
import { NowPlayingWidget } from './components/Chrome/NowPlayingWidget';
import { PreviewWindow } from './components/Preview/PreviewWindow';
import { StandbyStage } from './components/Standby/StandbyStage';
import { extractPaletteFromImage, PRESET_PALETTES } from './services/colorExtractor';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from './services/demoData';
import { getBridgeOrigin, ipcService } from './services/ipc';
import { motionSync } from './services/motionSync';
import {
  getNowPlayingWindowDimensions,
  getOverlayVisibility,
  resolveCanvasMode,
} from './services/overlayMode';
import { applySyncOffsetMs, clampAudioLatencyMs, clampSyncOffsetMs, reconcileSyncOffsetForTrack } from './services/syncDiagnostics';
import {
  AudioSpectrum,
  ColorPalette,
  LyricLine,
  LyricStyle,
  AuraStageMotionSettings,
  PowerState,
  TrackState,
} from './types/aurastage';

const DEFAULT_SETTINGS: AuraStageMotionSettings = {
  style: 'big_words',
  background: 'aura',
  colorPreset: 'album',
  scatter: 45,
  lean: 30,
  beatGlowEnabled: true,
  edgeGlowEnabled: true,
  edgeGlowMode: 'music_sync',
  edgeGradientMode: '2_colors',
  edgeThickness: 40,
  edgeBlur: 65,
  edgeBrightness: 100,
  edgeOverrideColors: false,
  edgeColor1: '#FF5500',
  edgeColor2: '#00F0FF',
  edgeShowOverFullscreen: false,
  lyricsOverlayEnabled: true,
  stageModeEnabled: false,
  standbyModeEnabled: false,
  standbyDesign: 'cover',
  standbyShowClock: true,
  keepScreenAwake: true,
  monitorSelection: 'all',
  enabledMonitors: [],
  turntableMode: 'turntable',
  islandShape: 'classic',
  islandLook: 'glass',
  weatherEnabled: true,
  fontFamily: 'sf_sans',
  textScalePct: 100,
  matchAlbumCover: true,
  lyricColor: '#FFFFFF',
  highlightColor: '#FF5500',
  secondaryColor: '#B8C4D4',
  nowPlayingWidget: 'top_island',
  pinnedStyles: ['big_words', 'ship', 'branches', 'bubble'],
  syncOffsetMs: 0,
  syncOffsetTrackKey: '',
  audioLatencyMs: -150,
  reduceMotion: false,
  autoCheckUpdates: true,
  notchToolsOrder: [
    'overview', 'player', 'lyrics', 'stage', 'timer', 'todos', 'notes',
    'clipboard', 'shelf', 'ask', 'convert', 'weather', 'system',
    'discord', 'trading', 'usage', 'vault',
  ],
  notchEnabledTools: [
    'overview', 'player', 'lyrics', 'stage', 'timer', 'todos', 'notes',
    'clipboard', 'shelf', 'ask', 'convert', 'weather', 'system',
    'discord', 'trading', 'usage', 'vault',
  ],
  notchFocusMode: false,
  notchFocusLook: 'thin_line',
  notchPresentationMode: false,
  notchAutoPresentation: true,
  notchPrivacyDots: true,
  notchClockFormat: '24h',
  notchTempUnit: 'c',
  notchWeatherCity: '',
  notchWeatherLat: null,
  notchWeatherLon: null,
  notchGamingMode: 'off',
  notchAlarmSound: 'chime',
  notchAlarmVolume: 75,
};

export type IslandMode = 'compact' | 'expanded' | 'settings';

export const App: React.FC = () => {
  const [track, setTrack] = useState<TrackState>({ ...DEMO_TRACK, playing: false });
  const [lyrics, setLyrics] = useState<LyricLine[]>(DEMO_LYRICS);
  const [spectrum, setSpectrum] = useState<AudioSpectrum>(generateSyntheticSpectrum(0));
  const [powerState, setPowerState] = useState<PowerState>({ playing: false, screenLocked: false, awakeInhibited: false });
  const [palette, setPalette] = useState<ColorPalette>(() => motionSync.getStoredPalette() || DEMO_PALETTE);
  const [settings, setSettings] = useState<AuraStageMotionSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...(motionSync.getStoredSettings() || {}),
  }));
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const searchStr = typeof window !== 'undefined' ? window.location.search : '';
  const urlParams = new URLSearchParams(searchStr);
  const viewMode = resolveCanvasMode(searchStr);
  const isRawBrowserFallback = !urlParams.get('view');
  const initialMode = (urlParams.get('mode') as IslandMode) || 'compact';
  const [islandMode, setIslandMode] = useState<IslandMode>(initialMode);
  const [settingsClosing, setSettingsClosing] = useState(false);
  const [lyricsEditMode, setLyricsEditMode] = useState<boolean>(false);
  const lyricsMonitorName = urlParams.get('mon') || undefined;

  const handleSetLyricsEditMode = (enabled: boolean) => {
    const next = Boolean(enabled);
    setLyricsEditMode(next);
    motionSync.broadcastLyricsEditMode(next);
    ipcService.setLyricsEditMode(next);
  };

  // Expose global controller for programmatic IPC control
  useEffect(() => {
    (window as any).setIslandMode = (mode: IslandMode) => {
      setIslandMode(mode);
    };
    (window as any).setLyricsEditMode = (enabled: boolean) => {
      setLyricsEditMode(Boolean(enabled));
    };
  }, []);
  useEffect(() => {
    ipcService.setLyricsOverlayActive(settings.lyricsOverlayEnabled !== false);
  }, [settings.lyricsOverlayEnabled]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reduceMotion = settings.reduceMotion ? '1' : '0';
    }
  }, [settings.reduceMotion]);

  useEffect(() => {
    const unsubTrack = ipcService.onTrackChange(t => setTrack(t));
    const unsubLyrics = ipcService.onLyricsChange(l => setLyrics(l));
    const unsubSpectrum = ipcService.onSpectrumUpdate(s => setSpectrum(s));
    const unsubPower = ipcService.onPowerStateChange(p => setPowerState(p));

    return () => {
      unsubTrack();
      unsubLyrics();
      unsubSpectrum();
      unsubPower();
    };
  }, []);

  // Zero-latency cross-window synchronization via BroadcastChannel (< 1ms) and HTTP bridge
  useEffect(() => {
    // Initial fetch from backend bridge
    fetch(`${getBridgeOrigin()}/api/settings`)
      .then(res => res.json())
      .then(data => {
        if (data.settings) {
          setSettings(data.settings);
          motionSync.broadcastSettings(data.settings);
        }
      })
      .catch(() => {})
      .finally(() => setSettingsHydrated(true));

    ipcService.getLyricsEditMode().then(enabled => setLyricsEditMode(enabled));

    const unsubMotionSettings = motionSync.onSettingsChange(newSettings => {
      setSettings(newSettings);
      setSettingsHydrated(true);
    });
    const unsubMotionPalette = motionSync.onPaletteChange(newPalette => {
      setPalette(newPalette);
    });
    const unsubIpcSettings = ipcService.onSettingsChange(newSettings => {
      setSettings(newSettings);
      setSettingsHydrated(true);
    });
    const unsubMotionMode = motionSync.onIslandModeChange(newMode => {
      setIslandMode(newMode);
    });
    const unsubLyricsEdit = motionSync.onLyricsEditModeChange(enabled => {
      setLyricsEditMode(enabled);
    });

    return () => {
      unsubMotionSettings();
      unsubMotionPalette();
      unsubIpcSettings();
      unsubMotionMode();
      unsubLyricsEdit();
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

  // Centralized window geometry manager for standalone Now Playing Widget / Dynamic Island window
  const widgetStyle = settings.nowPlayingWidget ?? 'top_island';
  const prevIslandModeRef = React.useRef<IslandMode>(islandMode);
  useEffect(() => {
    const prevMode = prevIslandModeRef.current;
    prevIslandModeRef.current = islandMode;

    if (viewMode === 'island') {
      const { width, height } = getNowPlayingWindowDimensions(widgetStyle, islandMode);
      const isCollapsingFromModal =
        islandMode === 'compact' && (prevMode === 'settings' || prevMode === 'expanded');

      if (isCollapsingFromModal) {
        // Delayed resize on collapse allows React modal and pill transitions to animate cleanly
        const timer = window.setTimeout(() => {
          ipcService.resizeIsland(width, height);
        }, 420);
        return () => window.clearTimeout(timer);
      }
      ipcService.resizeIsland(width, height);
    }
  }, [islandMode, viewMode, widgetStyle]);

  const handleToggleSettings = useCallback(() => {
    setIslandMode(prev => {
      if (prev === 'settings') {
        setSettingsClosing(true);
        return 'compact';
      }
      setSettingsClosing(false);
      return 'settings';
    });
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsClosing(true);
    setIslandMode('compact');
  }, []);

  const handleSettingsExited = useCallback(() => {
    setSettingsClosing(false);
  }, []);

  const trackPosRef = React.useRef(track.position);
  trackPosRef.current = track.position;

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewMode === 'standby' || (isRawBrowserFallback && settings.standbyModeEnabled)) {
          const updated = { ...settings, standbyModeEnabled: false };
          setSettings(updated);
          motionSync.broadcastSettings(updated);
          ipcService.saveSettings(updated);
          return;
        }
        if (islandMode === 'settings') {
          handleCloseSettings();
        } else {
          setIslandMode('compact');
        }
        if (lyricsEditMode) {
          handleSetLyricsEditMode(false);
        }
        return;
      }
      // Don't intercept other shortcuts if typing/scrubbing inside an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.target as HTMLElement)?.isContentEditable) return;

      if (e.key === 'b' || e.key === 'B') {
        const updated = { ...settings, standbyModeEnabled: !settings.standbyModeEnabled };
        setSettings(updated);
        motionSync.broadcastSettings(updated);
        ipcService.saveSettings(updated);
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        handleSetLyricsEditMode(!lyricsEditMode);
        return;
      }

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
      } else if (['1', '2', '3', '4'].includes(e.key) && (viewMode === 'standby' || (isRawBrowserFallback && settings.standbyModeEnabled))) {
        const designMap: Record<string, 'cover' | 'turntable' | 'sleeve' | 'split'> = {
          '1': 'cover',
          '2': 'turntable',
          '3': 'sleeve',
          '4': 'split',
        };
        const nextDesign = designMap[e.key];
        if (nextDesign) {
          const updated = { ...settings, standbyDesign: nextDesign };
          setSettings(updated);
          motionSync.broadcastSettings(updated);
          ipcService.saveSettings(updated);
        }
      } else if (['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'].includes(e.key)) {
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
          '-': 'glyphs',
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
  }, [settings, viewMode, islandMode, lyricsEditMode]);

  const handleUpdateSettings = useCallback((newSettings: AuraStageMotionSettings) => {
    setSettings(newSettings);
    motionSync.broadcastSettings(newSettings);
    ipcService.saveSettings(newSettings);
  }, []);

  const handleSeek = useCallback((sec: number) => {
    ipcService.seek(sec);
  }, []);

  // Auto-reset per-song sync offset whenever active MPRIS track changes (authoritative view only)
  useEffect(() => {
    const isAuthoritativeView = viewMode === 'lyrics' || isRawBrowserFallback;
    if (!isAuthoritativeView || !settingsHydrated) return;
    if (!track.title || !track.artist || !track.source) return;
    const key = `${track.title}::${track.artist}`;
    const next = reconcileSyncOffsetForTrack(key, {
      syncOffsetMs: settings.syncOffsetMs ?? 0,
      syncOffsetTrackKey: settings.syncOffsetTrackKey ?? '',
    });
    if (next.reset || (next.syncOffsetTrackKey && next.syncOffsetTrackKey !== settings.syncOffsetTrackKey)) {
      const updated: AuraStageMotionSettings = {
        ...settings,
        syncOffsetMs: next.syncOffsetMs,
        syncOffsetTrackKey: next.syncOffsetTrackKey,
      };
      setSettings(updated);
      motionSync.broadcastSettings(updated);
      ipcService.saveSyncOffset(next.syncOffsetMs, next.syncOffsetTrackKey);
    }
  }, [
    viewMode,
    isRawBrowserFallback,
    settingsHydrated,
    track.title,
    track.artist,
    track.source,
    settings.syncOffsetTrackKey,
  ]);

  const totalSyncOffsetMs = clampAudioLatencyMs(settings.audioLatencyMs) + clampSyncOffsetMs(settings.syncOffsetMs);
  const syncedTimeMs = applySyncOffsetMs(track.position * 1000, totalSyncOffsetMs);
  const islandMainRef = useRef<HTMLElement | null>(null);
  const isElectronHost =
    typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  const isWindowsOverlay =
    typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '') && !isElectronHost;
  const overlayBgClass = 'bg-transparent';
  const overlayBgStyle = undefined;

  useEffect(() => {
    const isLinuxStandaloneIsland = !isWindowsOverlay && !isElectronHost && widgetStyle === 'top_island';
    if (viewMode !== 'island' || islandMode === 'settings' || (!isWindowsOverlay && !isLinuxStandaloneIsland)) return;
    const container = islandMainRef.current;
    if (!container) return;

    let lastClipKey = '';
    let rafId = 0;

    const sendClip = () => {
      rafId = 0;
      if (isLinuxStandaloneIsland && islandMode === 'expanded') {
        const expKey = '0,0,560,400,28';
        if (expKey !== lastClipKey) {
          lastClipKey = expKey;
          ipcService.setIslandClip(0, 0, 560, 400, 28);
        }
        return;
      }
      const target =
        (container.querySelector('[data-island-box="true"]') as HTMLElement | null) ||
        (container.querySelector('.aura-liquid-glass') as HTMLElement | null) ||
        (container.firstElementChild as HTMLElement | null);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return;
      const cs = window.getComputedStyle(target);
      const rawRadius = parseFloat(cs.borderTopLeftRadius || cs.borderRadius || '24') || 24;
      const radius = rawRadius > 200 ? Math.round(rect.height / 2) : Math.round(rawRadius);
      const x = Math.round(rect.left);
      const y = Math.round(rect.top);
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      const key = `${x},${y},${w},${h},${radius}`;
      if (key !== lastClipKey) {
        lastClipKey = key;
        ipcService.setIslandClip(x, y, w, h, radius);
      }
    };

    const scheduleClip = () => {
      if (!rafId) rafId = window.requestAnimationFrame(sendClip);
    };

    scheduleClip();
    const t1 = window.setTimeout(scheduleClip, 140);
    const t2 = window.setTimeout(scheduleClip, 430);
    const ro = new ResizeObserver(scheduleClip);
    ro.observe(container);
    const mo = new MutationObserver(scheduleClip);
    mo.observe(container, { childList: true, subtree: true, attributes: true });
    window.addEventListener('resize', scheduleClip);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', scheduleClip);
    };
  }, [viewMode, islandMode, widgetStyle, settingsHydrated, settings.islandLook, settings.islandShape, track.title, track.artist, isWindowsOverlay, isElectronHost]);

  // ── VIEW 0: DEDICATED STUDIO & LIVE PREVIEW WINDOW ────────────────────────
  if (viewMode === 'preview') {
    return (
      <PreviewWindow
        track={track}
        lyrics={lyrics}
        palette={palette}
        spectrum={spectrum}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        lyricsEditMode={lyricsEditMode}
        onToggleLyricsEditMode={() => handleSetLyricsEditMode(!lyricsEditMode)}
      />
    );
  }

  // ── VIEW 1: STANDALONE NOW PLAYING WIDGET / FLOATING DYNAMIC ISLAND ─────────
  if (viewMode === 'island') {
    const isSettingsOpen = islandMode === 'settings';
    const isTopIsland = widgetStyle === 'top_island';
    return (
      <main
        ref={islandMainRef}
        className={`relative w-screen h-screen overflow-hidden select-none bg-transparent flex ${
          isSettingsOpen
            ? 'items-start justify-center pt-3 px-2 pb-2'
            : isTopIsland
            ? `items-start justify-center ${settings.islandShape === 'classic' ? 'pt-0 px-2 pb-2' : 'pt-2 px-2 pb-2'}`
            : 'items-center justify-center p-2'
        }`}
      >
        {!isSettingsOpen && !settingsClosing && (
          <NowPlayingWidget
            track={track}
            lyrics={lyrics}
            currentTimeMs={syncedTimeMs}
            palette={palette}
            spectrum={spectrum}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            isStandaloneWindow={true}
            isExpanded={islandMode === 'expanded'}
            isSettingsOpen={isSettingsOpen}
            lyricsEditMode={lyricsEditMode}
            onToggleLyricsEditMode={() => handleSetLyricsEditMode(!lyricsEditMode)}
            standbyEnabled={Boolean(settings.standbyModeEnabled)}
            onToggleStandby={() =>
              handleUpdateSettings({ ...settings, standbyModeEnabled: !settings.standbyModeEnabled })
            }
            onExpand={() => setIslandMode('expanded')}
            onCollapse={() => setIslandMode('compact')}
            onOpenSettings={() => {
              setSettingsClosing(false);
              setIslandMode('settings');
            }}
            onPlayPause={() => ipcService.playPause()}
            onNext={() => ipcService.nextTrack()}
            onPrevious={() => ipcService.previousTrack()}
            onSeek={sec => ipcService.seek(sec)}
            onSeekDelta={delta => ipcService.seekDelta(delta)}
            onVolumeChange={vol => ipcService.setVolume(vol)}
          />
        )}
        <ControlBar
          settings={settings}
          palette={palette}
          onUpdateSettings={handleUpdateSettings}
          isOpen={isSettingsOpen}
          onClose={handleCloseSettings}
          onExited={handleSettingsExited}
          lyricsEditMode={lyricsEditMode}
          onToggleLyricsEditMode={() => handleSetLyricsEditMode(!lyricsEditMode)}
          isStandaloneWindow={true}
        />
      </main>
    );
  }

  // ── VIEW 2: DECOUPLED TRANSPARENT DESKTOP LYRICS OVERLAY (Above apps) ─────
  if (viewMode === 'lyrics') {
    const vis = getOverlayVisibility(
      'lyrics',
      settings,
      track.playing || powerState.playing,
      powerState.screenLocked,
      lyricsEditMode,
    );
    if (!vis.renderLyrics) {
      return (
        <main
          className={`relative w-screen h-screen overflow-hidden select-none pointer-events-none ${overlayBgClass}`}
          style={overlayBgStyle}
        />
      );
    }
    return (
      <main
        className={`relative w-screen h-screen overflow-hidden select-none ${overlayBgClass} ${
          lyricsEditMode ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        style={overlayBgStyle}
      >
        <LyricsDragShell
          editMode={lyricsEditMode}
          onDone={() => handleSetLyricsEditMode(false)}
          monitorName={lyricsMonitorName}
          accentColor={palette.accent}
          glassEnabled={settings.islandLook !== 'black'}
        >
          <LyricsStage
            lines={lyrics}
            currentTimeMs={syncedTimeMs}
            track={track}
            settings={settings}
            palette={palette}
            spectrum={spectrum}
            onSeek={handleSeek}
            fitToContainer={true}
          />
        </LyricsDragShell>
      </main>
    );
  }

  // ── VIEW 2b: STANDALONE PERIMETER EDGE GLOW OVERLAY (Windows / Non-Cairo) ─
  if (viewMode === 'edge') {
    const isActive = (track.playing || powerState.playing) && !powerState.screenLocked;
    const vis = getOverlayVisibility('edge', settings, track.playing || powerState.playing, powerState.screenLocked);
    const edgeOff = String(settings.edgeGlowMode ?? '') === 'off';
    if (!vis.renderBeatRim || edgeOff) {
      return (
        <main
          className={`relative w-screen h-screen overflow-hidden select-none pointer-events-none ${overlayBgClass}`}
          style={overlayBgStyle}
        />
      );
    }
    return (
      <main
        className={`relative w-screen h-screen overflow-hidden select-none pointer-events-none ${overlayBgClass}`}
        style={overlayBgStyle}
      >
        <BeatGlowRim
          contained={true}
          palette={palette}
          spectrum={spectrum}
          enabled={settings.edgeGlowEnabled && !edgeOff}
          active={isActive}
          mode={settings.edgeGlowMode}
          gradientMode={settings.edgeGradientMode}
          thickness={settings.edgeThickness}
          blur={settings.edgeBlur}
          brightness={settings.edgeBrightness}
          overrideColors={settings.edgeOverrideColors}
          color1={settings.edgeColor1}
          color2={settings.edgeColor2}
        />
      </main>
    );
  }

  // ── VIEW 3: OPTIONAL STAGE MODE AMBIENT WALLPAPER LAYER ───────────────────
  if (viewMode === 'stage' && !isRawBrowserFallback) {
    const isActive = (track.playing || powerState.playing) && !powerState.screenLocked;
    const vis = getOverlayVisibility('stage', settings, track.playing || powerState.playing, powerState.screenLocked);
    if (!vis.renderStageBackground) {
      return <main className="relative w-screen h-screen overflow-hidden select-none bg-transparent pointer-events-none" />;
    }
    return (
      <main
        className="relative w-screen h-screen overflow-hidden select-none pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at 50% 40%, ${palette.dominant}55 0%, ${palette.secondary}22 55%, #050508 100%)`,
        }}
      >
        {settings.background === 'aura' && (
          <AuraShader palette={palette} spectrum={spectrum} active={isActive} />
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
      </main>
    );
  }

  // ── VIEW 3b: DEDICATED STANDBY MODE (Album Cover / Turntable / Sleeve / Split)
  if (viewMode === 'standby') {
    const standbyActive = (track.playing || powerState.playing) && !powerState.screenLocked;
    return (
      <main className="relative w-screen h-screen overflow-hidden select-none bg-[#050508]">
        {settings.background === 'aura' && (
          <AuraShader palette={palette} spectrum={spectrum} active={standbyActive} />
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
          contained={true}
          palette={palette}
          spectrum={spectrum}
          enabled={settings.edgeGlowEnabled && settings.edgeGlowMode !== 'off'}
          active={standbyActive}
          mode={settings.edgeGlowMode}
          gradientMode={settings.edgeGradientMode}
          thickness={settings.edgeThickness}
          blur={settings.edgeBlur}
          brightness={settings.edgeBrightness}
          overrideColors={settings.edgeOverrideColors}
          color1={settings.edgeColor1}
          color2={settings.edgeColor2}
        />
        <StandbyStage
          track={track}
          lyrics={lyrics}
          currentTimeMs={syncedTimeMs}
          palette={palette}
          spectrum={spectrum}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onPlayPause={() => ipcService.playPause()}
          onNext={() => ipcService.nextTrack()}
          onPrevious={() => ipcService.previousTrack()}
          onSeek={sec => ipcService.seek(sec)}
          onSeekDelta={delta => ipcService.seekDelta(delta)}
          onVolumeChange={vol => ipcService.setVolume(vol)}
          onExitStandby={() => handleUpdateSettings({ ...settings, standbyModeEnabled: false })}
        />
      </main>
    );
  }

  // ── VIEW 4: STANDALONE BROWSER FALLBACK STAGE ────────────────────────────
  const stageActive = (track.playing || powerState.playing) && !powerState.screenLocked;
  return (
    <main className="relative w-screen h-screen overflow-hidden select-none bg-black">
      {/* 1. DYNAMIC BACKGROUND ENGINE */}
      {settings.background === 'aura' && (
        <AuraShader palette={palette} spectrum={spectrum} active={stageActive} />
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
        enabled={settings.edgeGlowEnabled && settings.edgeGlowMode !== 'off'}
        active={stageActive}
        mode={settings.edgeGlowMode}
        gradientMode={settings.edgeGradientMode}
        thickness={settings.edgeThickness}
        blur={settings.edgeBlur}
        brightness={settings.edgeBrightness}
        overrideColors={settings.edgeOverrideColors}
        color1={settings.edgeColor1}
        color2={settings.edgeColor2}
      />

      {settings.standbyModeEnabled ? (
        <StandbyStage
          track={track}
          lyrics={lyrics}
          currentTimeMs={syncedTimeMs}
          palette={palette}
          spectrum={spectrum}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onPlayPause={() => ipcService.playPause()}
          onNext={() => ipcService.nextTrack()}
          onPrevious={() => ipcService.previousTrack()}
          onSeek={sec => ipcService.seek(sec)}
          onSeekDelta={delta => ipcService.seekDelta(delta)}
          onVolumeChange={vol => ipcService.setVolume(vol)}
          onExitStandby={() => handleUpdateSettings({ ...settings, standbyModeEnabled: false })}
        />
      ) : (
        <>
          {/* 3. KINETIC WORD-BY-WORD LYRICS STAGE */}
          <LyricsStage
            lines={lyrics}
            currentTimeMs={syncedTimeMs}
            track={track}
            settings={settings}
            palette={palette}
            spectrum={spectrum}
            onSeek={handleSeek}
          />

          {/* 4. UNIFIED NOW PLAYING CHROME (Single Cohesive Widget) */}
          <NowPlayingWidget
            track={track}
            lyrics={lyrics}
            currentTimeMs={syncedTimeMs}
            palette={palette}
            spectrum={spectrum}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            isExpanded={islandMode === 'expanded'}
            isSettingsOpen={islandMode === 'settings'}
            standbyEnabled={Boolean(settings.standbyModeEnabled)}
            onToggleStandby={() =>
              handleUpdateSettings({ ...settings, standbyModeEnabled: !settings.standbyModeEnabled })
            }
            onExpand={() => setIslandMode('expanded')}
            onCollapse={() => setIslandMode('compact')}
            onOpenSettings={() => setIslandMode('settings')}
            onPlayPause={() => ipcService.playPause()}
            onNext={() => ipcService.nextTrack()}
            onPrevious={() => ipcService.previousTrack()}
            onSeek={sec => ipcService.seek(sec)}
            onSeekDelta={delta => ipcService.seekDelta(delta)}
            onVolumeChange={vol => ipcService.setVolume(vol)}
            onToggleFullscreen={() => {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
          />
        </>
      )}

      {/* 5. SETTINGS & STYLES MODAL */}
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
