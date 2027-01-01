import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { notchApi, type KaraokeStatus } from './services/notchApi';
import {
  getNowPlayingWindowDimensions,
  getOverlayVisibility,
  resolveCanvasMode,
} from './services/overlayMode';
import {
  computeMacDockBottomInsetPx,
  detectHostPlatform,
  shouldIgnoreSingleKeyShortcut,
} from './services/platform';
import {
  applyTotalSyncOffsetMs,
  computeEffectiveLyricsOffsetMs,
  reconcileSyncOffsetForTrack,
} from './services/syncDiagnostics';
import {
  AudioSpectrum,
  BrowserLinkStatus,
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
    'discord', 'trading', 'agents', 'vault',
  ],
  notchEnabledTools: [
    'overview', 'player', 'lyrics', 'stage', 'timer', 'todos', 'notes',
    'clipboard', 'shelf', 'ask', 'convert', 'weather', 'system',
    'discord', 'trading', 'agents', 'vault',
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
  karaokeEngine: 'ai',
  karaokeProfile: 'cpu',
  karaokeVocalLevel: 0,
  karaokeTargetScope: 'active_player',
  youtubeSyncMode: 'auto',
  youtubeCaptionLang: 'auto',
};

function isSameBrowserLinkStatus(
  prev: BrowserLinkStatus | null,
  next: BrowserLinkStatus,
): boolean {
  if (!prev) return false;
  if (
    prev.connected !== next.connected ||
    prev.linked !== next.linked ||
    prev.pairToken !== next.pairToken ||
    prev.tokenPreview !== next.tokenPreview ||
    prev.bridgeUrl !== next.bridgeUrl ||
    prev.browserName !== next.browserName ||
    prev.extensionVersion !== next.extensionVersion ||
    prev.activeHost !== next.activeHost ||
    prev.activeTitle !== next.activeTitle ||
    prev.activeVideoId !== next.activeVideoId ||
    prev.captionLabel !== next.captionLabel ||
    prev.captionCount !== next.captionCount ||
    prev.lastSeenAt !== next.lastSeenAt ||
    prev.extensionAvailable !== next.extensionAvailable ||
    prev.lastExportedDir !== next.lastExportedDir ||
    prev.lastExportedZip !== next.lastExportedZip
  ) {
    return false;
  }
  const pd = prev.detectedBrowsers ?? [];
  const nd = next.detectedBrowsers ?? [];
  if (pd.length !== nd.length) return false;
  for (let i = 0; i < pd.length; i += 1) {
    if (pd[i].id !== nd[i].id || pd[i].family !== nd[i].family || pd[i].label !== nd[i].label) {
      return false;
    }
  }
  return true;
}

const SPECTRUM_LYRIC_STYLES: ReadonlySet<LyricStyle> = new Set([
  'big_words',
  'stars',
  'visual',
  'glyphs',
  'ship',
  'flow',
]);

function isSameKaraokeStatus(prev: KaraokeStatus | null, next: KaraokeStatus): boolean {
  if (!prev) return false;
  if (
    prev.supported !== next.supported ||
    prev.enabled !== next.enabled ||
    prev.profile !== next.profile ||
    prev.engine !== next.engine ||
    prev.activeEngine !== next.activeEngine ||
    prev.vocalLevel !== next.vocalLevel ||
    prev.targetScope !== next.targetScope ||
    prev.latencyMs !== next.latencyMs ||
    prev.warmingUp !== next.warmingUp ||
    prev.memoryMb !== next.memoryMb ||
    prev.peakMemoryMb !== next.peakMemoryMb ||
    prev.aiInstalled !== next.aiInstalled ||
    prev.cpuInstalled !== next.cpuInstalled ||
    prev.gpuInstalled !== next.gpuInstalled ||
    prev.gpuAvailable !== next.gpuAvailable ||
    prev.aiProvider !== next.aiProvider ||
    prev.targetSink !== next.targetSink ||
    prev.fallbackReason !== next.fallbackReason ||
    prev.error !== next.error ||
    prev.installState?.status !== next.installState?.status ||
    prev.installState?.progressPct !== next.installState?.progressPct ||
    prev.installState?.message !== next.installState?.message
  ) {
    return false;
  }
  const pr = prev.routedStreams ?? [];
  const nr = next.routedStreams ?? [];
  if (pr.length !== nr.length) return false;
  for (let i = 0; i < pr.length; i += 1) {
    if (pr[i].id !== nr[i].id || pr[i].name !== nr[i].name) return false;
  }
  return true;
}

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
  const { viewMode, isRawBrowserFallback, initialMode, lyricsMonitorName } = useMemo(() => {
    const searchStr = typeof window !== 'undefined' ? window.location.search : '';
    const urlParams = new URLSearchParams(searchStr);
    return {
      viewMode: resolveCanvasMode(searchStr),
      isRawBrowserFallback: !urlParams.get('view'),
      initialMode: (urlParams.get('mode') as IslandMode) || 'compact',
      lyricsMonitorName: urlParams.get('mon') || undefined,
    };
  }, []);
  const [islandMode, setIslandMode] = useState<IslandMode>(initialMode);
  const [settingsClosing, setSettingsClosing] = useState(false);
  const [lyricsEditMode, setLyricsEditMode] = useState<boolean>(false);
  const [karaokeStatus, setKaraokeStatus] = useState<KaraokeStatus | null>(null);
  const karaokeStatusRef = useRef<KaraokeStatus | null>(null);
  karaokeStatusRef.current = karaokeStatus;
  const [browserStatus, setBrowserStatus] = useState<BrowserLinkStatus | null>(null);
  const browserStatusRef = useRef<BrowserLinkStatus | null>(null);
  browserStatusRef.current = browserStatus;
  const hostPlatform = useMemo(() => detectHostPlatform(), []);
  const [macLyricsBottomInsetPx, setMacLyricsBottomInsetPx] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    return computeMacDockBottomInsetPx({
      platform: detectHostPlatform(),
      windowHeight: window.innerHeight,
      windowScreenY: window.screenY,
      screenHeight: window.screen?.height ?? 0,
      screenAvailHeight: window.screen?.availHeight ?? 0,
    });
  });

  useEffect(() => {
    if (viewMode !== 'lyrics' || hostPlatform !== 'darwin' || typeof window === 'undefined') {
      setMacLyricsBottomInsetPx(0);
      return;
    }
    const updateInset = () => {
      setMacLyricsBottomInsetPx(
        computeMacDockBottomInsetPx({
          platform: hostPlatform,
          windowHeight: window.innerHeight,
          windowScreenY: window.screenY,
          screenHeight: window.screen?.height ?? 0,
          screenAvailHeight: window.screen?.availHeight ?? 0,
        }),
      );
    };
    updateInset();
    window.addEventListener('resize', updateInset);
    return () => window.removeEventListener('resize', updateInset);
  }, [viewMode, hostPlatform]);

  const handleSetLyricsEditMode = (enabled: boolean) => {
    const next = Boolean(enabled);
    setLyricsEditMode(next);
    motionSync.broadcastLyricsEditMode(next);
    ipcService.setLyricsEditMode(next);
  };

  // Expose global controller for programmatic IPC / macOS Menu Bar control
  useEffect(() => {
    (window as any).setIslandMode = (mode: IslandMode) => {
      setIslandMode(mode);
    };
    (window as any).setLyricsEditMode = (enabled: boolean) => {
      setLyricsEditMode(Boolean(enabled));
    };
    if (viewMode !== 'preview') {
      (window as any).openStudioSettings = () => {
        setSettingsClosing(false);
        setIslandMode('settings');
      };
    }
    return () => {
      delete (window as any).setIslandMode;
      delete (window as any).setLyricsEditMode;
      if (viewMode !== 'preview') {
        delete (window as any).openStudioSettings;
      }
    };
  }, [viewMode]);
  useEffect(() => {
    ipcService.setLyricsOverlayActive(settings.lyricsOverlayEnabled !== false);
  }, [settings.lyricsOverlayEnabled]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reduceMotion = settings.reduceMotion ? '1' : '0';
    }
  }, [settings.reduceMotion]);

  const widgetStyle = settings.nowPlayingWidget ?? 'top_island';
  const needsSpectrum = useMemo(() => {
    if (isRawBrowserFallback || viewMode === 'preview' || viewMode === 'standby' || viewMode === 'edge') {
      return true;
    }
    if (viewMode === 'island') {
      return widgetStyle === 'top_island' && islandMode === 'compact';
    }
    if (viewMode === 'stage') {
      return settings.background === 'aura';
    }
    if (viewMode === 'lyrics') {
      return SPECTRUM_LYRIC_STYLES.has(settings.style);
    }
    return true;
  }, [isRawBrowserFallback, viewMode, widgetStyle, islandMode, settings.background, settings.style]);

  useEffect(() => {
    const unsubTrack = ipcService.onTrackChange(t => setTrack(t));
    const unsubLyrics = ipcService.onLyricsChange(l => setLyrics(l));
    const unsubPower = ipcService.onPowerStateChange(p => setPowerState(p));

    return () => {
      unsubTrack();
      unsubLyrics();
      unsubPower();
    };
  }, []);

  useEffect(() => {
    ipcService.setNeedsSpectrum(needsSpectrum);
    if (viewMode === 'stage') {
      ipcService.setStageBackgroundMode(settings.background);
    }
    if (!needsSpectrum) return;
    const unsubSpectrum = ipcService.onSpectrumUpdate(s => setSpectrum(s));
    return () => {
      unsubSpectrum();
    };
  }, [needsSpectrum, viewMode, settings.background]);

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
    const unsubKaraoke = motionSync.onKaraokeChange(status => {
      if (!status) return;
      if (viewMode === 'lyrics' || viewMode === 'stage' || viewMode === 'edge') {
        // Overlay views only need enabled + latencyMs (for lyrics sync); skip RAM/stream churn.
        setKaraokeStatus(prev => {
          if (
            prev &&
            Boolean(prev.enabled) === Boolean(status.enabled) &&
            prev.latencyMs === status.latencyMs
          ) {
            return prev;
          }
          karaokeStatusRef.current = status;
          return status;
        });
        return;
      }
      setKaraokeStatus(prev => {
        if (isSameKaraokeStatus(prev, status)) return prev;
        karaokeStatusRef.current = status;
        return status;
      });
    });

    return () => {
      unsubMotionSettings();
      unsubMotionPalette();
      unsubIpcSettings();
      unsubMotionMode();
      unsubLyricsEdit();
      unsubKaraoke();
    };
  }, [viewMode]);

  const shouldPollKaraoke = viewMode === 'island' || isRawBrowserFallback || viewMode === 'preview';

  // Poll live Karaoke status only in control views; overlay views receive BroadcastChannel updates.
  useEffect(() => {
    if (!shouldPollKaraoke) return;
    let alive = true;
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void notchApi.getKaraokeStatus().then(st => {
        if (!alive || !st) return;
        if (!isSameKaraokeStatus(karaokeStatusRef.current, st)) {
          karaokeStatusRef.current = st;
          setKaraokeStatus(st);
          motionSync.broadcastKaraoke(st);
        }
      }).catch(() => {});
    };
    poll();
    const shouldFastPoll = Boolean(
      karaokeStatus?.enabled || karaokeStatus?.installState?.status === 'installing',
    );
    const id = window.setInterval(poll, shouldFastPoll ? 2000 : 6000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [shouldPollKaraoke, karaokeStatus?.enabled, karaokeStatus?.installState?.status]);

  const handleUpdateKaraoke = useCallback(async (patch: {
    enabled?: boolean;
    engine?: 'ai';
    profile?: 'cpu' | 'gpu';
    vocalLevel?: number;
    targetScope?: 'active_player' | 'all_media';
  }) => {
    setKaraokeStatus(prev => {
      if (!prev) return prev;
      const next: KaraokeStatus = {
        ...prev,
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.engine !== undefined ? { engine: patch.engine } : {}),
        ...(patch.profile !== undefined ? { profile: patch.profile } : {}),
        ...(patch.vocalLevel !== undefined ? { vocalLevel: patch.vocalLevel } : {}),
        ...(patch.targetScope !== undefined ? { targetScope: patch.targetScope } : {}),
      };
      karaokeStatusRef.current = next;
      return next;
    });
    try {
      const res = await notchApi.setKaraoke(patch);
      if (res?.karaoke) {
        karaokeStatusRef.current = res.karaoke;
        setKaraokeStatus(res.karaoke);
        motionSync.broadcastKaraoke(res.karaoke);
      }
      if (res?.settings) {
        const nextSettings = res.settings as unknown as AuraStageMotionSettings;
        setSettings(nextSettings);
        motionSync.broadcastSettings(nextSettings);
      }
    } catch {}
  }, []);

  const handleToggleKaraoke = useCallback(() => {
    const supported = karaokeStatus ? karaokeStatus.supported : hostPlatform === 'linux';
    if (!supported) return;
    const nextOn = !Boolean(karaokeStatus?.enabled);
    void handleUpdateKaraoke({
      enabled: nextOn,
      engine: 'ai',
      profile: settings.karaokeProfile ?? 'cpu',
      vocalLevel: settings.karaokeVocalLevel ?? 0,
      targetScope: settings.karaokeTargetScope ?? 'active_player',
    });
  }, [
    karaokeStatus,
    hostPlatform,
    settings.karaokeProfile,
    settings.karaokeVocalLevel,
    settings.karaokeTargetScope,
    handleUpdateKaraoke,
  ]);

  const handleInstallKaraokeAi = useCallback(async (profile?: 'cpu' | 'gpu') => {
    try {
      const st = await notchApi.installKaraokeAi(profile);
      if (st) {
        karaokeStatusRef.current = st;
        setKaraokeStatus(st);
        motionSync.broadcastKaraoke(st);
      }
    } catch {}
  }, []);

  const handleRecoverKaraoke = useCallback(async () => {
    try {
      const st = await notchApi.recoverKaraoke();
      if (st) {
        karaokeStatusRef.current = st;
        setKaraokeStatus(st);
        motionSync.broadcastKaraoke(st);
      }
    } catch {}
  }, []);

  const handleBrowserStatusChange = useCallback((next: BrowserLinkStatus) => {
    browserStatusRef.current = next;
    setBrowserStatus(next);
  }, []);

  // Poll browser extension link status in control views (3s when settings open or connected, else 8s).
  useEffect(() => {
    if (!shouldPollKaraoke) return;
    let alive = true;
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void ipcService.getBrowserStatus().then(st => {
        if (!alive || !st) return;
        if (!isSameBrowserLinkStatus(browserStatusRef.current, st)) {
          browserStatusRef.current = st;
          setBrowserStatus(st);
        }
      }).catch(() => {});
    };
    poll();
    const fastPoll = islandMode === 'settings' || Boolean(browserStatus?.connected);
    const id = window.setInterval(poll, fastPoll ? 3000 : 8000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [shouldPollKaraoke, islandMode, browserStatus?.connected]);

  // Update palette when track artwork or color preset changes
  useEffect(() => {
    let cancelled = false;
    if (settings.colorPreset === 'album') {
      extractPaletteFromImage(track.artwork_url).then(extracted => {
        if (cancelled) return;
        setPalette(extracted);
        motionSync.broadcastPalette(extracted);
        ipcService.setPalette(extracted);
      }).catch(() => {});
    } else {
      const preset = PRESET_PALETTES[settings.colorPreset];
      if (preset) {
        setPalette(preset);
        motionSync.broadcastPalette(preset);
        ipcService.setPalette(preset);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [track.artwork_url, settings.colorPreset]);

  // Centralized window geometry manager for standalone Now Playing Widget / Dynamic Island window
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
      // Standard macOS/Windows/Linux Settings shortcut (Cmd+, / Ctrl+,)
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === ',') {
        if (viewMode !== 'preview') {
          e.preventDefault();
          handleToggleSettings();
        }
        return;
      }
      // Never intercept OS/browser modifier chords (Cmd+C/V/X/A/Z/M/S/F/W/Q/- etc.)
      if (shouldIgnoreSingleKeyShortcut(e)) return;
      // Don't intercept other shortcuts if typing/scrubbing inside an input or select
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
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

      if (e.key === 'k' || e.key === 'K') {
        handleToggleKaraoke();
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
  }, [settings, viewMode, islandMode, lyricsEditMode, handleToggleKaraoke, handleToggleSettings, handleCloseSettings]);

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

  const totalSyncOffsetMs = computeEffectiveLyricsOffsetMs(
    settings.audioLatencyMs,
    settings.syncOffsetMs,
    Boolean(karaokeStatus?.enabled),
    karaokeStatus?.latencyMs,
  );
  const syncedTimeMs = applyTotalSyncOffsetMs(track.position * 1000, totalSyncOffsetMs);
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
        browserStatus={browserStatus}
        onBrowserStatusChange={handleBrowserStatusChange}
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
            karaokeStatus={karaokeStatus}
            onToggleKaraoke={handleToggleKaraoke}
            onUpdateKaraoke={handleUpdateKaraoke}
            onInstallKaraokeAi={handleInstallKaraokeAi}
            browserStatus={browserStatus}
            onBrowserStatusChange={handleBrowserStatusChange}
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
          karaokeStatus={karaokeStatus}
          onToggleKaraoke={handleToggleKaraoke}
          onUpdateKaraoke={handleUpdateKaraoke}
          onInstallKaraokeAi={handleInstallKaraokeAi}
          onRecoverKaraoke={handleRecoverKaraoke}
          browserStatus={browserStatus}
          onBrowserStatusChange={handleBrowserStatusChange}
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
            bottomSafeAreaPx={macLyricsBottomInsetPx}
            surfaceBackground={settings.stageModeEnabled ? settings.background : undefined}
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
            surfaceBackground={settings.background}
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
            karaokeStatus={karaokeStatus}
            onToggleKaraoke={handleToggleKaraoke}
            onUpdateKaraoke={handleUpdateKaraoke}
            onInstallKaraokeAi={handleInstallKaraokeAi}
            browserStatus={browserStatus}
            onBrowserStatusChange={handleBrowserStatusChange}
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
        karaokeStatus={karaokeStatus}
        onToggleKaraoke={handleToggleKaraoke}
        onUpdateKaraoke={handleUpdateKaraoke}
        onInstallKaraokeAi={handleInstallKaraokeAi}
        onRecoverKaraoke={handleRecoverKaraoke}
        browserStatus={browserStatus}
        onBrowserStatusChange={handleBrowserStatusChange}
      />
    </main>
  );
};
