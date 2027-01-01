import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  CloudSun,
  Cpu,
  Disc3,
  Eye,
  EyeOff,
  FolderArchive,
  Globe,
  GripHorizontal,
  Headphones,
  Home,
  Layers,
  Lock,
  Mic2,
  MicOff,
  Monitor,
  Move,
  Music2,
  NotebookPen,
  Pause,
  Pin,
  PinOff,
  Play,
  Power,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Timer as TimerIcon,
  TrendingUp,
  Type,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { ipcService } from '../../services/ipc';
import { getContrastingInk } from '../../services/typography';
import {
  ISLAND_STYLE_LABELS,
  ISLE_COLLAPSE_DURATION_MS,
  ISLE_COLLAPSE_EASING,
  ISLE_EXPAND_DURATION_MS,
  ISLE_EXPAND_EASING,
  ISLE_HOVER_OPEN_DELAY_MS,
  ISLE_LEAVE_CLOSE_DELAY_MS,
  ISLE_PEEK_DURATION_MS,
  type IslandTabId,
  buildIslandTrackKey,
  findActiveLyricIndex,
  formatIslandClock,
  formatTrackClock,
  getNotchToolMeta,
  resolveClosedLiveActivity,
  resolveNotchTools,
  shouldTriggerTrackPeek,
  stepNotchTool,
} from '../../services/islandModel';
import { motionSync } from '../../services/motionSync';
import {
  detectHostPlatform,
  getKaraokeUnsupportedNotice,
} from '../../services/platform';
import {
  notchApi,
  type DiscordStatus,
  type EnhancedWeather,
  type KaraokeStatus,
  type PrivacyStatus,
  type SystemStats,
} from '../../services/notchApi';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  BrowserLinkStatus,
  ColorPalette,
  LyricLine,
  LyricStyle,
  TrackState,
} from '../../types/aurastage';
import { BrowserSyncPanel } from '../Chrome/BrowserSyncPanel';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';
import { TimelineScrubber } from '../Chrome/TimelineScrubber';
import { AskTool } from './tools/AskTool';
import { ClipboardTool } from './tools/ClipboardTool';
import { ConvertTool } from './tools/ConvertTool';
import { DiscordTool } from './tools/DiscordTool';
import { NotchToolsManager } from './tools/NotchToolsManager';
import { NotesTool } from './tools/NotesTool';
import { OverviewTool } from './tools/OverviewTool';
import { PlayerMixerDrawer } from './tools/PlayerMixerDrawer';
import { ShelfTool } from './tools/ShelfTool';
import { SystemTool } from './tools/SystemTool';
import { TimerTool } from './tools/TimerTool';
import { TodosTool } from './tools/TodosTool';
import { TradingTool } from './tools/TradingTool';
import { AgentsTool } from './tools/AgentsTool';
import { formatTimerClock, useTimerState } from './tools/useTimerStore';
import { VaultTool } from './tools/VaultTool';
import { WeatherTool } from './tools/WeatherTool';

interface FloatingIslandProps {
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

const DEFAULT_PINNED_STYLES: LyricStyle[] = ['big_words', 'ship', 'branches', 'bubble'];
const HEADER_CORE_TABS: IslandTabId[] = ['player', 'lyrics', 'stage'];

function renderToolIcon(id: IslandTabId, className = 'w-3.5 h-3.5') {
  switch (id) {
    case 'overview': return <Home className={className} />;
    case 'player': return <Music2 className={className} />;
    case 'lyrics': return <Type className={className} />;
    case 'stage': return <Wand2 className={className} />;
    case 'timer': return <TimerIcon className={className} />;
    case 'todos': return <CheckSquare className={className} />;
    case 'notes': return <NotebookPen className={className} />;
    case 'clipboard': return <ClipboardList className={className} />;
    case 'shelf': return <FolderArchive className={className} />;
    case 'ask': return <Sparkles className={className} />;
    case 'convert': return <ArrowLeftRight className={className} />;
    case 'weather': return <CloudSun className={className} />;
    case 'system': return <Cpu className={className} />;
    case 'discord': return <Headphones className={className} />;
    case 'trading': return <TrendingUp className={className} />;
    case 'agents': return <Bot className={className} />;
    case 'vault': return <Lock className={className} />;
    default: return <Music2 className={className} />;
  }
}

export const FloatingIsland: React.FC<FloatingIslandProps> = ({
  track,
  lyrics = [],
  currentTimeMs,
  palette,
  spectrum,
  settings,
  onUpdateSettings,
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
  const [localExpanded, setLocalExpanded] = useState(false);
  const isControlledExpanded = isExpanded !== undefined;
  const expanded = isControlledExpanded ? isExpanded : localExpanded;

  const setExpanded = (val: boolean) => {
    if (val) setPeekVisible(false);
    if (isControlledExpanded || isStandaloneWindow) {
      if (val) onExpand?.();
      else onCollapse?.();
    } else {
      setLocalExpanded(val);
    }
  };

  const tools = useMemo(
    () => resolveNotchTools(settings.notchToolsOrder, settings.notchEnabledTools, settings.weatherEnabled),
    [settings.notchToolsOrder, settings.notchEnabledTools, settings.weatherEnabled],
  );
  const dockTools = useMemo(
    () => tools.filter(id => !HEADER_CORE_TABS.includes(id)),
    [tools],
  );

  const [activeTab, setActiveTab] = useState<IslandTabId>(() => {
    try {
      const p = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
      const t = p.get('tab') as IslandTabId | null;
      if (t) return t;
    } catch {}
    return 'player';
  });

  const [showToolsManager, setShowToolsManager] = useState(false);
  const [showMixer, setShowMixer] = useState(false);
  const [showKaraokePanel, setShowKaraokePanel] = useState(false);
  const [showBrowserSyncPanel, setShowBrowserSyncPanel] = useState(false);
  const browserDrawerRef = useRef<HTMLDivElement | null>(null);
  const [pinned, setPinned] = useState(false);
  const [peekVisible, setPeekVisible] = useState(false);
  const [clock, setClock] = useState(() => formatIslandClock(new Date(), settings.notchClockFormat || '24h'));
  const [weatherCache, setWeatherCache] = useState<EnhancedWeather | null>(null);
  const [privacy, setPrivacy] = useState<PrivacyStatus>({ mic: false, camera: false, screen: false });
  const [sysStats, setSysStats] = useState<SystemStats | null>(null);
  const [discordStatus, setDiscordStatus] = useState<DiscordStatus | null>(null);
  const [hasRunningAgents, setHasRunningAgents] = useState(false);
  const [dragOverFile, setDragOverFile] = useState(false);
  const [pendingShelfFiles, setPendingShelfFiles] = useState<File[]>([]);
  const [isDesktopMode, setIsDesktopMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scrubPosSec, setScrubPosSec] = useState<number | null>(null);
  const [webglUnifiedSdf, setWebglUnifiedSdf] = useState(false);
  const [focusHover, setFocusHover] = useState(false);

  const { timer, remaining: timerRemaining, running: timerRunning } = useTimerState();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const leaveCloseTimerRef = useRef<number | null>(null);
  const peekTimerRef = useRef<number | null>(null);
  const pointerInsideRef = useRef(false);
  const inputFocusedRef = useRef(false);
  const nativeHoverRef = useRef(false);
  const clickTimestampsRef = useRef<number[]>([]);
  const enterHoverRef = useRef<() => void>(() => {});
  const leaveHoverRef = useRef<(fromNative?: boolean) => void>(() => {});
  const lastWheelStepRef = useRef(0);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const isNotch = settings.islandShape !== 'floating';
  const isGlass = settings.islandLook !== 'black';
  const isElectronHost = typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  const isWindowsHost = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '') && !isElectronHost;
  const isLinuxTopNotch = isNotch && isStandaloneWindow && !contained && !isWindowsHost;
  const reduceMotion = Boolean(settings.reduceMotion);
  const progressPercent = track.duration > 0 ? Math.min(100, Math.max(0, (track.position / track.duration) * 100)) : 0;
  const artworkBg = track.artwork_url ? `url("${encodeURI(track.artwork_url)}")` : undefined;
  const effectiveTimeMs = currentTimeMs ?? track.position * 1000;
  const trackKey = buildIslandTrackKey(track.title, track.artist);
  const prevTrackKeyRef = useRef(trackKey);
  const accentInk = getContrastingInk(palette.accent);
  const clockFormat = settings.notchClockFormat === '12h' ? '12h' : '24h';
  const focusMode = Boolean(settings.notchFocusMode);
  const focusLook = settings.notchFocusLook === 'fade' ? 'fade' : 'thin_line';
  const presentationMode =
    Boolean(settings.notchPresentationMode) ||
    (settings.notchAutoPresentation !== false && privacy.screen);

  // Keep active tab valid when user disables dock tools (core tabs stay available in header)
  useEffect(() => {
    if (!HEADER_CORE_TABS.includes(activeTab) && !dockTools.includes(activeTab)) {
      setActiveTab('player');
    }
  }, [dockTools, activeTab]);

  // Update clock once per minute boundary or when clockFormat changes
  useEffect(() => {
    let timeoutId: number | null = null;
    const syncClock = () => {
      const now = new Date();
      setClock(formatIslandClock(now, clockFormat));
      const msUntilNextMin = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 25;
      timeoutId = window.setTimeout(syncClock, Math.max(500, msUntilNextMin));
    };
    syncClock();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [clockFormat]);

  // Lightweight background polls for Privacy dots, Gaming Mode telemetry, Discord call badge & Weather chip
  useEffect(() => {
    if (!settings.notchPrivacyDots && settings.notchAutoPresentation === false) return;
    let alive = true;
    const poll = () => void notchApi.getPrivacy().then(p => alive && setPrivacy(p));
    poll();
    const id = window.setInterval(poll, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [settings.notchPrivacyDots, settings.notchAutoPresentation]);

  useEffect(() => {
    const gm = settings.notchGamingMode || 'off';
    if (gm === 'off') return;
    let alive = true;
    const poll = () => void notchApi.getSystem().then(s => alive && s && setSysStats(s));
    poll();
    const id = window.setInterval(poll, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [settings.notchGamingMode]);

  useEffect(() => {
    if (!settings.weatherEnabled) return;
    let alive = true;
    const poll = () => {
      void notchApi
        .getWeather({
          lat: settings.notchWeatherLat,
          lon: settings.notchWeatherLon,
          city: settings.notchWeatherCity,
          unit: settings.notchTempUnit === 'f' ? 'f' : 'c',
        })
        .then(w => alive && w && setWeatherCache(w));
    };
    poll();
    const id = window.setInterval(poll, 10 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [settings.weatherEnabled, settings.notchWeatherLat, settings.notchWeatherLon, settings.notchWeatherCity, settings.notchTempUnit]);

  // Keyboard focus tracking inside inputs: holds notch open and requests native window focus
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const isField = (node: EventTarget | null) =>
      node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement;

    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target) && !inputFocusedRef.current) {
        inputFocusedRef.current = true;
        if (leaveCloseTimerRef.current !== null) {
          window.clearTimeout(leaveCloseTimerRef.current);
          leaveCloseTimerRef.current = null;
        }
        ipcService.setIslandFocus(true);
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      if (inputFocusedRef.current && !isField(e.relatedTarget)) {
        inputFocusedRef.current = false;
        ipcService.setIslandFocus(false);
      }
    };
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    return () => {
      el.removeEventListener('focusin', onFocusIn);
      el.removeEventListener('focusout', onFocusOut);
      if (inputFocusedRef.current) {
        inputFocusedRef.current = false;
        ipcService.setIslandFocus(false);
      }
    };
  }, []);

  // Global Ctrl+Alt+Space toggle inside web/preview views
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'Space') {
        e.preventDefault();
        setExpanded(!expanded);
      } else if (e.key === 'Escape' && expanded && !inputFocusedRef.current) {
        setShowToolsManager(false);
        setPinned(false);
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  // Listen for external tab updates
  useEffect(() => {
    (window as any).setIslandTab = (tab: IslandTabId) => {
      setShowToolsManager(false);
      setActiveTab(tab);
    };
    const unsub = motionSync.onIslandTabChange(newTab => {
      setShowToolsManager(false);
      setActiveTab(newTab as IslandTabId);
    });
    return () => unsub();
  }, []);

  // Request live lyrics when Lyrics tab is open inside standalone island window
  useEffect(() => {
    ipcService.setIslandLyricsWanted(Boolean(expanded && activeTab === 'lyrics'));
    return () => {
      ipcService.setIslandLyricsWanted(false);
    };
  }, [expanded, activeTab]);

  // Peek Alert when a new song starts playing
  useEffect(() => {
    const prevKey = prevTrackKeyRef.current;
    prevTrackKeyRef.current = trackKey;
    if (!focusMode && shouldTriggerTrackPeek(prevKey, trackKey, track.playing, expanded)) {
      setPeekVisible(true);
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
      if (!pointerInsideRef.current) {
        peekTimerRef.current = window.setTimeout(() => {
          peekTimerRef.current = null;
          setPeekVisible(false);
        }, ISLE_PEEK_DURATION_MS);
      }
    }
  }, [trackKey, track.playing, expanded, focusMode]);

  // Auto-scroll active lyric line
  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(lyrics, effectiveTimeMs),
    [lyrics, effectiveTimeMs],
  );
  useEffect(() => {
    if (expanded && activeTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({
        block: 'nearest',
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }
  }, [expanded, activeTab, activeLyricIdx, reduceMotion]);

  // Cleanup timers & drag listeners
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (leaveCloseTimerRef.current !== null) window.clearTimeout(leaveCloseTimerRef.current);
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!expanded && pinned) setPinned(false);
    if (!expanded && showToolsManager) setShowToolsManager(false);
    if (!expanded && showBrowserSyncPanel) setShowBrowserSyncPanel(false);
  }, [expanded, pinned, showToolsManager, showBrowserSyncPanel]);

  useEffect(() => {
    setShowBrowserSyncPanel(false);
  }, [activeTab]);

  useEffect(() => {
    if (showBrowserSyncPanel && activeTab === 'stage' && browserDrawerRef.current) {
      browserDrawerRef.current.scrollIntoView({
        block: 'nearest',
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }
  }, [showBrowserSyncPanel, activeTab, reduceMotion]);

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem('aurastage_island_position');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch {}
    return { x: typeof window !== 'undefined' ? window.innerWidth / 2 : 600, y: isNotch ? 0 : 12 };
  });

  useEffect(() => {
    if (isStandaloneWindow) {
      ipcService.getIslandPos().then(remotePos => {
        if (remotePos) setPos(remotePos);
      });
    }
  }, [isStandaloneWindow]);

  const enterHover = () => {
    pointerInsideRef.current = true;
    setFocusHover(true);
    if (leaveCloseTimerRef.current !== null) {
      window.clearTimeout(leaveCloseTimerRef.current);
      leaveCloseTimerRef.current = null;
    }
    if (peekVisible && peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    if (!focusMode && !expanded && hoverOpenTimerRef.current === null) {
      hoverOpenTimerRef.current = window.setTimeout(() => {
        hoverOpenTimerRef.current = null;
        if (pointerInsideRef.current && !isDragging && !focusMode) {
          setExpanded(true);
        }
      }, ISLE_HOVER_OPEN_DELAY_MS);
    }
  };

  const leaveHover = (fromNative = false) => {
    if (!fromNative && nativeHoverRef.current) return;
    pointerInsideRef.current = false;
    setFocusHover(false);
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (peekVisible) {
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
      peekTimerRef.current = window.setTimeout(() => {
        peekTimerRef.current = null;
        if (!pointerInsideRef.current) setPeekVisible(false);
      }, 1200);
    }
    if (expanded && !pinned && !inputFocusedRef.current && !isDragging && leaveCloseTimerRef.current === null) {
      leaveCloseTimerRef.current = window.setTimeout(() => {
        leaveCloseTimerRef.current = null;
        if (!pointerInsideRef.current && !pinned && !inputFocusedRef.current && !isDragging) {
          setExpanded(false);
        }
      }, ISLE_LEAVE_CLOSE_DELAY_MS);
    }
  };

  enterHoverRef.current = enterHover;
  leaveHoverRef.current = leaveHover;

  useEffect(() => {
    (window as any).__verseNativeHover = (inside: boolean) => {
      nativeHoverRef.current = Boolean(inside);
      if (inside) enterHoverRef.current();
      else leaveHoverRef.current(true);
    };
    return () => {
      if ((window as any).__verseNativeHover) delete (window as any).__verseNativeHover;
    };
  }, []);

  const handleDockWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - lastWheelStepRef.current < 160) return;
    if (dockTools.length === 0) return;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 4) return;
    lastWheelStepRef.current = now;
    setShowToolsManager(false);
    setActiveTab(prev => stepNotchTool(prev, delta > 0 ? 1 : -1, dockTools));
  };

  const handleStartDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      onPlayPause();
      return;
    }
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, textarea, select, a, [role="button"], [role="slider"], [data-no-drag="true"]')) return;

    dragCleanupRef.current?.();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let lastClientX = e.clientX;
    let lastClientY = e.clientY;
    let hasStartedDrag = false;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY);
      if (!hasStartedDrag && dist > 3) {
        hasStartedDrag = true;
        setIsDragging(true);
        if (hoverOpenTimerRef.current !== null) {
          window.clearTimeout(hoverOpenTimerRef.current);
          hoverOpenTimerRef.current = null;
        }
        if (isStandaloneWindow) ipcService.startWindowDrag(startClientX, startClientY);
      }
      const dx = moveEvent.clientX - lastClientX;
      const dy = moveEvent.clientY - lastClientY;
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;
      if (hasStartedDrag && !isStandaloneWindow && !contained && (dx !== 0 || dy !== 0)) {
        setPos(prev => ({
          x: Math.max(100, Math.min(window.innerWidth - 100, prev.x + dx)),
          y: Math.max(isNotch ? 0 : 8, Math.min(window.innerHeight - 70, prev.y + dy)),
        }));
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleBlur);
      dragCleanupRef.current = null;
    };

    const handleMouseUp = (upEvent: MouseEvent) => {
      cleanup();
      setIsDragging(false);
      if (!hasStartedDrag) {
        // Triple-click on closed notch toggles Focus Mode
        if (!expanded) {
          const now = Date.now();
          const recent = [...clickTimestampsRef.current.filter(t => now - t < 500), now];
          clickTimestampsRef.current = recent;
          if (recent.length >= 3 && onUpdateSettings) {
            clickTimestampsRef.current = [];
            onUpdateSettings({ ...settings, notchFocusMode: !focusMode });
            return;
          }
          if (focusMode) return;
          if (peekVisible) {
            setPeekVisible(false);
            setActiveTab('player');
          }
          setExpanded(true);
        } else if ((upEvent.target as HTMLElement)?.closest('.grip-handle, [data-grip]')) {
          setPinned(false);
          setExpanded(false);
        }
      } else if (!contained) {
        if (isStandaloneWindow) {
          ipcService.saveIslandPos();
        } else {
          setPos(cur => {
            try { localStorage.setItem('aurastage_island_position', JSON.stringify(cur)); } catch {}
            return cur;
          });
        }
      }
    };

    const handleBlur = () => {
      cleanup();
      setIsDragging(false);
      if (hasStartedDrag && isStandaloneWindow) ipcService.saveIslandPos();
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleBlur);
  };

  const patchSettings = (patch: Partial<AuraStageMotionSettings>) => {
    if (!onUpdateSettings) return;
    onUpdateSettings({ ...settings, ...patch });
  };

  const closedActivity = resolveClosedLiveActivity({
    gamingMode: settings.notchGamingMode,
    fullscreen: sysStats?.fullscreen,
    timerActive: timerRunning,
    timerFinished: timer.finished,
    discordInCall: Boolean(discordStatus?.inCall),
    isPlaying: track.playing,
  });

  const isThinLine = !expanded && focusMode && focusLook === 'thin_line';
  const presentation = expanded ? 'expanded' : peekVisible && !focusMode ? 'peek' : 'compact';

  const widthPx =
    presentation === 'expanded'
      ? isNotch
        ? 524
        : 536
      : presentation === 'peek'
      ? 356
      : isThinLine
      ? 140
      : closedActivity === 'gaming'
      ? 340
      : closedActivity === 'idle'
      ? 262
      : 320;
  const heightPx =
    presentation === 'expanded'
      ? isLinuxTopNotch
        ? 386
        : 380
      : presentation === 'peek'
      ? 64
      : isThinLine
      ? 6
      : isNotch
      ? 38
      : 42;
  const cornerRadiusPx =
    presentation === 'expanded'
      ? isNotch
        ? 28
        : 26
      : presentation === 'peek'
      ? 20
      : isThinLine
      ? 999
      : isNotch
      ? 16
      : 999;
  const shoulderPx =
    !isNotch || isThinLine
      ? 0
      : isGlass
      ? 14
      : presentation === 'expanded'
      ? 16
      : presentation === 'peek'
      ? isElectronHost
        ? 8
        : 12
      : 10;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const glassShoulderPx =
    isGlass && !reduceMotion && !prefersReducedMotion && !isWindowsHost && webglUnifiedSdf && isNotch && !isThinLine
      ? shoulderPx
      : 0;
  const shoulderFill = '#050507';
  const morphDurationMs = expanded ? ISLE_EXPAND_DURATION_MS : ISLE_COLLAPSE_DURATION_MS;
  const morphEasing = expanded ? ISLE_EXPAND_EASING : ISLE_COLLAPSE_EASING;
  const contentClipRadius = isThinLine
    ? '999px'
    : isNotch
    ? `0px 0px ${cornerRadiusPx}px ${cornerRadiusPx}px`
    : `${cornerRadiusPx}px`;

  const showGreenDot =
    Boolean(settings.notchPrivacyDots) &&
    (privacy.mic || privacy.camera || Boolean(discordStatus?.inCall && !discordStatus.mute));
  const showRedDot = Boolean(settings.notchPrivacyDots) && privacy.screen;

  const pinnedStyles = settings.pinnedStyles && settings.pinnedStyles.length > 0 ? settings.pinnedStyles : DEFAULT_PINNED_STYLES;
  const isEdgeGlowOn = Boolean(settings.edgeGlowEnabled) && settings.edgeGlowMode !== 'off';
  const browserConnected = Boolean(browserStatus?.connected);
  const browserHostLabel = (() => {
    const raw = (browserStatus?.activeHost || '').trim().toLowerCase().replace(/^www\./, '');
    if (raw.includes('music.youtube.com')) return 'YouTube Music';
    if (raw.includes('youtube.com') || raw.includes('youtu.be')) return 'YouTube';
    return raw;
  })();
  const hostPlatform = useMemo(() => detectHostPlatform(), []);
  const karaokeOn = Boolean(karaokeStatus?.enabled);
  const karaokeProfile: 'cpu' | 'gpu' = karaokeStatus?.profile ?? settings.karaokeProfile ?? 'cpu';
  const gpuAvailable = Boolean(karaokeStatus?.gpuAvailable);
  const cpuInstalled = karaokeStatus?.cpuInstalled ?? karaokeStatus?.aiInstalled ?? true;
  const gpuInstalled = Boolean(karaokeStatus?.gpuInstalled);
  const selectedProfileInstalled = karaokeProfile === 'gpu' ? gpuInstalled : cpuInstalled;
  const karaokeWarmingUp = Boolean(
    karaokeOn && (karaokeStatus?.warmingUp || !karaokeStatus?.aiProvider),
  );
  const karaokeVocalLevel = karaokeStatus?.vocalLevel ?? settings.karaokeVocalLevel ?? 0;
  const karaokeAiInstalling = karaokeStatus?.installState?.status === 'installing';
  const karaokeSupported = karaokeStatus ? karaokeStatus.supported : hostPlatform === 'linux';
  const karaokeUnsupportedMsg = karaokeStatus?.error || getKaraokeUnsupportedNotice(hostPlatform);
  const karaokeMemoryMb =
    typeof karaokeStatus?.memoryMb === 'number' &&
    Number.isFinite(karaokeStatus.memoryMb) &&
    karaokeStatus.memoryMb > 0
      ? Math.round(karaokeStatus.memoryMb)
      : null;
  const karaokeLatencyMs = (karaokeStatus?.latencyMs ?? 0) > 0 ? Math.round(karaokeStatus!.latencyMs) : 0;
  const karaokeTelemetryLabel = karaokeOn
    ? [
        karaokeMemoryMb !== null ? `${karaokeMemoryMb} MB` : '',
        karaokeLatencyMs > 0 ? `~${karaokeLatencyMs}ms` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const weatherTempLabel = weatherCache && !weatherCache.error ? `${Math.round(weatherCache.temp)}°` : undefined;
  const activeMeta = getNotchToolMeta(activeTab);

  const positionClass = isStandaloneWindow
    ? 'relative'
    : contained
    ? `absolute ${isNotch ? 'top-0' : 'top-2.5'} left-1/2 -translate-x-1/2 z-30`
    : 'fixed z-50';

  const outerStyle: React.CSSProperties =
    isStandaloneWindow || contained
      ? {}
      : {
          left: `${pos.x}px`,
          top: `${isNotch ? Math.max(0, pos.y) : pos.y}px`,
          transform: 'translateX(-50%) translateZ(0)',
        };

  return (
    <div
      ref={rootRef}
      onMouseDown={handleStartDrag}
      onMouseEnter={enterHover}
      onMouseLeave={() => leaveHover(false)}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOverFile(true);
        }
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragOverFile(false);
        }
      }}
      onDrop={e => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setDragOverFile(false);
          setPendingShelfFiles(Array.from(e.dataTransfer.files));
          setShowToolsManager(false);
          setActiveTab('shelf');
          if (!expanded) setExpanded(true);
        }
      }}
      className={`${positionClass} select-none ${contained ? 'cursor-pointer' : isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      style={{
        ...outerStyle,
        opacity: !expanded && focusMode && focusLook === 'fade' && !focusHover ? 0.22 : 1,
        transition: reduceMotion ? 'none' : 'opacity 220ms ease-out',
      }}
    >
      <div
        data-island-box="true"
        className="relative flex items-start justify-center"
        style={{
          width: `${widthPx}px`,
          height: `${heightPx}px`,
          willChange: isDragging ? 'auto' : 'width, height',
          transform: 'translateZ(0)',
          transition:
            isDragging || reduceMotion
              ? 'none'
              : `width ${morphDurationMs}ms ${morphEasing}, height ${morphDurationMs}ms ${morphEasing}`,
        }}
      >
        {/* Solid-black concave notch shoulders */}
        {isNotch && !isGlass && shoulderPx > 0 && (
          <>
            <svg
              aria-hidden="true"
              width={shoulderPx}
              height={shoulderPx}
              viewBox="0 0 16 16"
              className="pointer-events-none absolute top-0 z-10"
              style={{ left: `-${shoulderPx - 0.5}px` }}
            >
              <path d="M0,0 L16,0 L16,16 A16,16 0 0,0 0,0 Z" fill={shoulderFill} />
            </svg>
            <svg
              aria-hidden="true"
              width={shoulderPx}
              height={shoulderPx}
              viewBox="0 0 16 16"
              className="pointer-events-none absolute top-0 z-10"
              style={{ right: `-${shoulderPx - 0.5}px` }}
            >
              <path d="M16,0 L0,0 L0,16 A16,16 0 0,1 16,0 Z" fill={shoulderFill} />
            </svg>
          </>
        )}

        <LiquidGlassSurface
          enabled={isGlass && !isThinLine}
          variant={isStandaloneWindow ? 'standalone' : 'stage'}
          glassStyle="liquid"
          topFlat={isNotch && !isThinLine}
          shoulderPx={glassShoulderPx}
          onUnifiedSdfChange={setWebglUnifiedSdf}
          scrimTopAlpha={expanded ? 0.20 : 0.12}
          scrimBottomAlpha={expanded ? (isStandaloneWindow ? 0.58 : 0.44) : isStandaloneWindow ? 0.24 : 0.18}
          cornerRadius={cornerRadiusPx}
          displacementScale={56}
          displacementPx={presentation === 'expanded' ? 28 : 20}
          ior={1.72}
          profileN={presentation === 'expanded' ? 4.0 : 3.4}
          maxZ={presentation === 'expanded' ? 24 : 18}
          rimWidth={presentation === 'expanded' ? 3.4 : 2.8}
          shininess={28}
          lightAngleDeg={315}
          aoIntensity={0.08}
          aoRadius={presentation === 'expanded' ? 14 : 10}
          contrast={1.08}
          sheenIntensity={0.14}
          backdropBrightness={0.16}
          blurAmount={0.12}
          saturation={178}
          tintStrength={0.1}
          elasticity={isDragging || isStandaloneWindow ? 0.03 : 0.09}
          isDragging={isDragging}
          className={`${glassShoulderPx > 0 ? 'absolute top-0 bottom-0 overflow-visible' : 'relative w-full h-full overflow-hidden'} ${
            isNotch && glassShoulderPx === 0 && !isThinLine ? 'rounded-t-none' : ''
          } ${isThinLine ? 'bg-white/60' : isGlass ? '' : 'bg-[#050507]'} ${
            dragOverFile ? 'ring-2 ring-white/70' : ''
          }`}
          contentClassName="w-full h-full"
          style={{
            ...(glassShoulderPx > 0
              ? {
                  left: `-${glassShoulderPx}px`,
                  right: `-${glassShoulderPx}px`,
                  borderRadius: '0px',
                  border: 'none',
                  boxShadow: 'none',
                  filter: expanded
                    ? `drop-shadow(0 18px 28px rgba(0, 0, 0, 0.5)) drop-shadow(0 0 18px ${palette.accent}24)`
                    : `drop-shadow(0 10px 20px rgba(0, 0, 0, 0.4)) drop-shadow(0 0 12px ${palette.accent}18)`,
                }
              : {
                  borderRadius: isThinLine
                    ? '999px'
                    : isNotch
                    ? `0px 0px ${cornerRadiusPx}px ${cornerRadiusPx}px`
                    : `${cornerRadiusPx}px`,
                  boxShadow: isThinLine
                    ? '0 2px 8px rgba(0,0,0,0.45)'
                    : isGlass
                    ? expanded
                      ? `0 22px 54px -12px rgba(0, 0, 0, 0.72), 0 0 28px -6px ${palette.accent}2c`
                      : `0 12px 28px -8px rgba(0, 0, 0, 0.55), 0 0 16px -4px ${palette.accent}1f`
                    : expanded
                    ? `0 24px 60px -12px rgba(0, 0, 0, 0.85), inset 0 -1px 0 rgba(255, 255, 255, 0.14), inset 1px 0 0 rgba(255, 255, 255, 0.07), inset -1px 0 0 rgba(255, 255, 255, 0.07), ${isNotch ? '' : 'inset 0 1px 0 rgba(255, 255, 255, 0.14), '}0 0 30px -6px ${palette.accent}24`
                    : `0 12px 30px -8px rgba(0, 0, 0, 0.72), inset 0 -1px 0 rgba(255, 255, 255, 0.11), inset 1px 0 0 rgba(255, 255, 255, 0.06), inset -1px 0 0 rgba(255, 255, 255, 0.06)${isNotch ? '' : ', inset 0 1px 0 rgba(255, 255, 255, 0.12)'}`,
                }),
            transition:
              isDragging || reduceMotion
                ? 'none'
                : `border-radius ${morphDurationMs}ms ${morphEasing}, box-shadow 260ms ease-out`,
          }}
        >
          {isGlass && glassShoulderPx === 0 && !isThinLine && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: expanded
                  ? isStandaloneWindow
                    ? 'linear-gradient(165deg, rgba(16, 20, 32, 0.30) 0%, rgba(12, 16, 28, 0.44) 45%, rgba(8, 11, 20, 0.56) 100%)'
                    : 'linear-gradient(165deg, rgba(16, 20, 32, 0.24) 0%, rgba(12, 16, 28, 0.34) 45%, rgba(8, 11, 20, 0.46) 100%)'
                  : 'linear-gradient(180deg, rgba(16, 20, 32, 0.14) 0%, rgba(14, 18, 30, 0.22) 55%, rgba(8, 11, 20, 0.32) 100%)',
              }}
            />
          )}

          <div
            className="relative h-full overflow-hidden"
            style={{
              marginLeft: `${glassShoulderPx}px`,
              marginRight: `${glassShoulderPx}px`,
              borderRadius: contentClipRadius,
              transition:
                isDragging || reduceMotion
                  ? 'none'
                  : `border-radius ${morphDurationMs}ms ${morphEasing}`,
            }}
          >
            {/* ── 1. COMPACT CLOSED NOTCH (Priority Live Activity Slot) ────── */}
            {!isThinLine && (
              <div
                className={`absolute inset-0 px-3 flex items-center justify-between gap-2 transition-[opacity,transform] ${
                  presentation === 'compact'
                    ? 'opacity-100 translate-y-0 delay-[70ms] duration-[220ms] ease-out pointer-events-auto'
                    : 'opacity-0 -translate-y-1 duration-[120ms] ease-in pointer-events-none'
                }`}
              >
                {closedActivity === 'gaming' && (
                  <div className="w-full flex items-center justify-between text-[10px] font-mono tabular-nums text-white/90">
                    <span className="font-bold text-emerald-300">
                      {sysStats?.fps != null ? `${Math.round(sysStats.fps)} FPS` : 'GAME'}
                    </span>
                    <span>CPU {sysStats ? Math.round(sysStats.cpuPct) : '--'}%</span>
                    <span>GPU {sysStats?.gpu ? Math.round(sysStats.gpu.utilPct) : '--'}%</span>
                    <span>RAM {sysStats ? Math.round(sysStats.ramPct) : '--'}%</span>
                  </div>
                )}

                {closedActivity === 'timer' && (
                  <>
                    <div className="flex items-center gap-2">
                      <TimerIcon className={`w-3.5 h-3.5 ${timer.finished ? 'text-amber-300' : ''}`} style={!timer.finished ? { color: palette.accent } : undefined} />
                      <span className="text-[11px] font-semibold text-white/90 capitalize">{timer.mode}</span>
                    </div>
                    <span className={`text-[12px] font-mono font-bold tabular-nums ${timer.finished ? 'text-amber-300' : 'text-white'}`}>
                      {timer.finished ? 'Done!' : formatTimerClock(timerRemaining)}
                    </span>
                  </>
                )}

                {closedActivity === 'discord' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="text-[11px] font-semibold text-white truncate max-w-[160px]">
                        {discordStatus?.channelName || 'Voice Call'}
                      </span>
                    </div>
                    <div className="flex items-end gap-[2px] h-3">
                      {[0, 1, 2, 3].map(i => (
                        <span
                          key={i}
                          className="w-[2.5px] rounded-full bg-emerald-400"
                          style={{ height: `${discordStatus?.speaking ? 6 + ((i * 3) % 7) : 3}px` }}
                        />
                      ))}
                    </div>
                  </>
                )}

                {(closedActivity === 'media' || closedActivity === 'idle') && (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      {closedActivity === 'media' ? (
                        artworkBg ? (
                          <div
                            className="w-6 h-6 rounded-full overflow-hidden bg-cover bg-center border border-white/20 shrink-0 bg-[#14151c]"
                            style={{
                              backgroundImage: artworkBg,
                              transform: track.playing ? `rotate(${(track.position * 48) % 360}deg)` : 'none',
                            }}
                          />
                        ) : (
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center border border-white/15 shrink-0"
                            style={{ backgroundColor: `${palette.accent}26` }}
                          >
                            <Disc3 className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                          </div>
                        )
                      ) : null}

                      {closedActivity === 'media' ? (
                        <span className="text-[11.5px] font-semibold text-white/95 tracking-tight truncate max-w-[146px]">
                          {track.title}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-white/60 tracking-tight whitespace-nowrap">
                          {clock.dateLabel}
                          {weatherTempLabel ? ` · ${weatherTempLabel}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(showGreenDot || showRedDot) && (
                        <div className="flex items-center gap-1" title="Privacy indicator">
                          {showRedDot && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_#ef4444]" />}
                          {showGreenDot && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />}
                        </div>
                      )}
                      {karaokeOn && (
                        <span
                          className="inline-flex items-center justify-center w-4 h-4 rounded-full"
                          style={{ backgroundColor: `${palette.accent}2e`, color: palette.accent }}
                          title="Karaoke Mode active"
                        >
                          <MicOff className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-white/80 tabular-nums tracking-tight whitespace-nowrap">
                        {clock.time}
                      </span>
                      {closedActivity === 'media' && (
                        <div className="flex items-end space-x-[3px] h-3.5 w-5 justify-end shrink-0">
                          {[0, 1, 2, 3].map(i => {
                            const bandVal = track.playing ? spectrum.bands[i * 4] || 0.25 : 0.14;
                            const targetHeight = track.playing ? Math.max(3, Math.min(14, bandVal * 18)) : 3;
                            const scaleY = targetHeight / 14;
                            return (
                              <span
                                key={i}
                                className="aura-eq-bar w-[2.5px] h-full rounded-full"
                                style={{
                                  transform: `scaleY(${scaleY.toFixed(3)}) translateZ(0)`,
                                  backgroundColor: track.playing ? palette.accent : 'rgba(255, 255, 255, 0.35)',
                                }}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ── 2. PEEK ALERT STATE ───────────────────────────────────────── */}
            {!isThinLine && (
              <div
                className={`absolute inset-0 px-3.5 py-2 flex flex-col justify-center gap-1.5 transition-[opacity,transform] ${
                  presentation === 'peek'
                    ? 'opacity-100 translate-y-0 delay-[60ms] duration-[220ms] ease-out pointer-events-auto'
                    : 'opacity-0 -translate-y-1.5 duration-[120ms] ease-in pointer-events-none'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {artworkBg ? (
                      <div className="w-9 h-9 rounded-xl bg-cover bg-center border border-white/20 shrink-0 shadow" style={{ backgroundImage: artworkBg }} />
                    ) : (
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/15 shrink-0" style={{ backgroundColor: `${palette.accent}28` }}>
                        <Music2 className="w-4 h-4" style={{ color: palette.accent }} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-[1px] rounded-full" style={{ backgroundColor: `${palette.accent}cc`, color: accentInk }}>
                          Now Playing
                        </span>
                        <span className="text-[10px] text-white/45 tabular-nums">{clock.time}</span>
                      </div>
                      <p className="text-xs font-bold text-white truncate mt-0.5">{track.title}</p>
                      <p className="text-[10.5px] text-white/60 truncate">{track.artist}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setPeekVisible(false);
                    }}
                    title="Dismiss"
                    className="p-1 rounded-full text-white/40 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="h-[2px] w-full bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-150" style={{ width: `${progressPercent}%`, backgroundColor: palette.accent }} />
                </div>
              </div>
            )}

            {/* ── 3. EXPANDED STATE (Header + Active Tool + Bottom Icon Dock) ─ */}
            {!isThinLine && (
              <div
                className={`absolute inset-0 px-4 ${isLinuxTopNotch ? 'pt-[26px]' : 'pt-2.5'} pb-2 flex flex-col justify-between transition-[opacity,transform] ${
                  presentation === 'expanded'
                    ? 'opacity-100 translate-y-0 scale-100 delay-[55ms] duration-[200ms] ease-out pointer-events-auto'
                    : 'opacity-0 -translate-y-1.5 scale-[0.985] duration-[75ms] ease-in pointer-events-none'
                }`}
                onClick={e => e.stopPropagation()}
              >
                {isLinuxTopNotch && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 h-[3px] w-10 rounded-full bg-white/15"
                  />
                )}

                {/* Top Header */}
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span style={{ color: palette.accent }}>{renderToolIcon(activeTab, 'w-3.5 h-3.5')}</span>
                    <span className="text-xs font-bold text-white truncate">
                      {showToolsManager ? 'Notch Tools' : activeMeta.label}
                    </span>
                    {presentationMode && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[9px] font-bold">
                        <EyeOff className="w-2.5 h-2.5" /> Presenting
                      </span>
                    )}
                    {(showGreenDot || showRedDot) && (
                      <div className="flex items-center gap-1">
                        {showRedDot && <span className="w-1.5 h-1.5 rounded-full bg-red-500" title="Screen recording" />}
                        {showGreenDot && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Mic / Camera active" />}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="text-[10.5px] font-semibold text-white/55 tabular-nums mr-1">{clock.time}</span>

                    <button
                      type="button"
                      onClick={() => setShowToolsManager(v => !v)}
                      title="Customize Notch Tools"
                      className={`p-1.5 rounded-full transition-colors ${
                        showToolsManager ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPinned(p => !p)}
                      title={pinned ? 'Unpin Island' : 'Pin Island Open'}
                      className={`p-1.5 rounded-full transition-colors ${
                        pinned ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white hover:bg-white/10'
                      }`}
                      style={pinned ? { color: palette.accent } : undefined}
                    >
                      {pinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                    </button>

                    <span aria-hidden="true" className="w-px h-3.5 bg-white/15 mx-0.5" />

                    {HEADER_CORE_TABS.map(id => {
                      const meta = getNotchToolMeta(id);
                      const isActive = !showToolsManager && activeTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setShowToolsManager(false);
                            setActiveTab(id);
                          }}
                          title={meta.label}
                          aria-label={meta.label}
                          className={`p-1.5 rounded-full transition-colors ${
                            isActive ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white hover:bg-white/10'
                          }`}
                          style={isActive ? { color: palette.accent } : undefined}
                        >
                          {renderToolIcon(id, 'w-3.5 h-3.5')}
                        </button>
                      );
                    })}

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
                            : karaokeOn
                            ? 'Karaoke Mode ON — Click to restore vocals (K)'
                            : 'Karaoke Mode — Mute vocals (K)'
                        }
                        aria-label="Toggle Karaoke Mode"
                        aria-pressed={karaokeOn}
                        className={`p-1.5 rounded-full transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                          karaokeOn
                            ? 'bg-white/20 text-white'
                            : 'text-white/50 hover:text-white hover:bg-white/10'
                        }`}
                        style={
                          karaokeOn
                            ? { color: palette.accent, backgroundColor: `${palette.accent}2b` }
                            : undefined
                        }
                      >
                        {karaokeOn ? <MicOff className="w-3.5 h-3.5" /> : <Mic2 className="w-3.5 h-3.5" />}
                      </button>
                    )}

                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        title="Verse Settings (S)"
                        className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setPinned(false);
                        setShowToolsManager(false);
                        setExpanded(false);
                      }}
                      title="Collapse Island"
                      className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Active Tool Body */}
                <div
                  key={showToolsManager ? '__mgr' : activeTab}
                  className="flex-1 min-h-0 flex flex-col notch-tool-enter"
                >
                  {showToolsManager && onUpdateSettings ? (
                    <NotchToolsManager
                      settings={settings}
                      onUpdateSettings={onUpdateSettings}
                      onClose={() => setShowToolsManager(false)}
                    />
                  ) : activeTab === 'overview' ? (
                    <OverviewTool
                      track={track}
                      palette={palette}
                      clockTime={clock.time}
                      dateLabel={clock.dateLabel}
                      weatherTemp={weatherTempLabel}
                      settings={settings}
                      privacy={privacy}
                      onUpdateSettings={onUpdateSettings}
                      onNavigate={tab => setActiveTab(tab)}
                      onPlayPause={onPlayPause}
                    />
                  ) : activeTab === 'player' ? (
                    <div className="flex-1 min-h-0 flex flex-col justify-between pt-2.5">
                      <div className="flex items-center gap-3.5">
                        <button
                          type="button"
                          onClick={() => void notchApi.focusPlayingApp(track.source, track.title)}
                          title="Jump to playing app"
                          className="relative w-14 h-14 rounded-2xl overflow-hidden shadow-lg border border-white/15 shrink-0 bg-cover bg-center bg-[#14151c] hover:scale-[1.03] transition-transform"
                          style={{ backgroundImage: artworkBg }}
                        >
                          {!artworkBg && (
                            <div className="w-full h-full flex items-center justify-center">
                              <Disc3 className="w-6 h-6 text-white/40" />
                            </div>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void notchApi.focusPlayingApp(track.source, track.title)}
                          className="flex-1 min-w-0 text-left"
                          title="Jump to playing app"
                        >
                          <p className="text-sm font-bold text-white tracking-tight truncate hover:underline">{track.title}</p>
                          <p className="text-xs text-white/65 truncate mt-0.5">{track.artist}</p>
                          <p className="text-[10.5px] text-white/40 truncate mt-0.5">{track.album || 'Live Playback'}</p>
                        </button>
                      </div>

                      <div className="space-y-0.5">
                        <TimelineScrubber
                          position={track.position}
                          duration={track.duration}
                          accentColor={palette.accent}
                          trackClassName="bg-white/25 group-hover:bg-white/35 transition-colors"
                          onSeek={onSeek}
                          onScrubPreview={setScrubPosSec}
                          reduceMotion={reduceMotion}
                        />
                        <div className="flex justify-between text-[10px] text-white/45 font-mono tabular-nums">
                          <span>{formatTrackClock(scrubPosSec ?? track.position)}</span>
                          <span>{formatTrackClock(track.duration)}</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 mx-auto">
                            <button
                              type="button"
                              onClick={() => (onSeekDelta ? onSeekDelta(-15) : onSeek(Math.max(0, track.position - 15)))}
                              className="px-2 py-1 rounded-lg text-[10.5px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                              title="Back 15s"
                            >
                              <RotateCcw className="w-3 h-3" /> 15s
                            </button>
                            <button
                              type="button"
                              onClick={onPrevious}
                              className="p-2 text-white/75 hover:text-white transition-transform hover:scale-110 active:scale-95"
                              title="Previous Track"
                            >
                              <SkipBack className="w-4.5 h-4.5" />
                            </button>
                            <button
                              type="button"
                              onClick={onPlayPause}
                              className="w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95"
                              style={{ backgroundColor: palette.accent, color: accentInk, boxShadow: `0 0 18px ${palette.accent}55` }}
                              title={track.playing ? 'Pause' : 'Play'}
                            >
                              {track.playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={onNext}
                              className="p-2 text-white/75 hover:text-white transition-transform hover:scale-110 active:scale-95"
                              title="Next Track"
                            >
                              <SkipForward className="w-4.5 h-4.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => (onSeekDelta ? onSeekDelta(15) : onSeek(track.position + 15))}
                              className="px-2 py-1 rounded-lg text-[10.5px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                              title="Forward 15s"
                            >
                              15s <RotateCw className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {onToggleKaraoke && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowMixer(false);
                                  if (!karaokeSupported) {
                                    setShowKaraokePanel(v => !v);
                                    return;
                                  }
                                  if (!karaokeOn) {
                                    setShowKaraokePanel(true);
                                    onToggleKaraoke();
                                  } else if (showKaraokePanel) {
                                    setShowKaraokePanel(false);
                                    onToggleKaraoke();
                                  } else {
                                    setShowKaraokePanel(true);
                                  }
                                }}
                                title={
                                  !karaokeSupported
                                    ? karaokeUnsupportedMsg
                                    : karaokeOn
                                    ? 'Karaoke Mode ON (click to turn off or adjust)'
                                    : 'Turn on Karaoke Mode (mute vocals)'
                                }
                                aria-label="Karaoke Mode"
                                aria-pressed={karaokeOn}
                                className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 transition-colors shrink-0 ${
                                  karaokeOn
                                    ? 'text-white border border-white/20'
                                    : !karaokeSupported
                                    ? 'bg-white/5 text-white/45 hover:text-white/75'
                                    : 'bg-white/8 text-white/65 hover:text-white hover:bg-white/15'
                                }`}
                                style={
                                  karaokeOn
                                    ? { backgroundColor: `${palette.accent}38`, color: palette.accent, borderColor: `${palette.accent}66` }
                                    : undefined
                                }
                              >
                                {karaokeOn ? <MicOff className="w-3 h-3" /> : <Mic2 className="w-3 h-3" />}
                                <span>Karaoke</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setShowKaraokePanel(false);
                                setShowMixer(m => !m);
                              }}
                              title="Per-app volume mixer"
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 transition-colors shrink-0 ${
                                showMixer ? 'bg-white/20 text-white' : 'bg-white/8 text-white/60 hover:text-white'
                              }`}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <ChevronDown className={`w-3 h-3 transition-transform ${showMixer ? 'rotate-180' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {showMixer ? (
                          <PlayerMixerDrawer accentColor={palette.accent} playingSource={track.source} />
                        ) : (karaokeOn || showKaraokePanel) && onUpdateKaraoke ? (
                          !karaokeSupported ? (
                            <div className="mt-1.5 pt-2 border-t border-white/10 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[10px]">
                                <span className="font-semibold text-white/80">Karaoke Mode</span>
                                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-semibold text-white/55">
                                  Linux Only
                                </span>
                              </div>
                              <p className="text-[9.5px] text-white/55 leading-snug">
                                {karaokeUnsupportedMsg}
                              </p>
                            </div>
                          ) : (
                          <div className="mt-1.5 pt-2 border-t border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={onToggleKaraoke}
                                  className={`px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider shrink-0 ${
                                    karaokeOn ? 'text-black' : 'bg-white/10 text-white/65'
                                  }`}
                                  style={karaokeOn ? { backgroundColor: palette.accent, color: accentInk } : undefined}
                                >
                                  {karaokeOn ? 'On' : 'Off'}
                                </button>
                                <span className="text-white/70 font-medium truncate">
                                  Vocals
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {karaokeAiInstalling ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="px-1.5 py-0.5 rounded-md font-semibold bg-white/15 text-white/85 disabled:opacity-70"
                                  >
                                    AI {karaokeStatus?.installState?.progressPct ?? 0}%
                                  </button>
                                ) : gpuAvailable ? (
                                  <div className="flex items-center p-0.5 rounded-md bg-white/10" role="group" aria-label="Karaoke compute profile">
                                    {([
                                      { id: 'cpu', label: 'CPU', installed: cpuInstalled },
                                      { id: 'gpu', label: 'GPU', installed: gpuInstalled },
                                    ] as const).map(opt => {
                                      const active = karaokeProfile === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          disabled={!karaokeSupported && !opt.installed}
                                          onClick={() => {
                                            if (!opt.installed) {
                                              onInstallKaraokeAi?.(opt.id);
                                            } else if (karaokeProfile !== opt.id) {
                                              onUpdateKaraoke({ profile: opt.id });
                                            }
                                          }}
                                          title={
                                            !opt.installed
                                              ? `Install Studio AI · ${opt.label}`
                                              : opt.id === 'cpu'
                                              ? 'CPU mode (Low RAM · <1 GB)'
                                              : 'GPU mode (CUDA · Max quality)'
                                          }
                                          className={`px-1.5 py-0.5 rounded font-semibold transition-colors disabled:opacity-50 ${
                                            active
                                              ? 'bg-white/20 text-white'
                                              : 'text-white/55 hover:text-white/90'
                                          }`}
                                          style={active ? { color: palette.accent, backgroundColor: `${palette.accent}24` } : undefined}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : !cpuInstalled ? (
                                  <button
                                    type="button"
                                    onClick={() => onInstallKaraokeAi?.('cpu')}
                                    disabled={!karaokeSupported}
                                    className="px-1.5 py-0.5 rounded-md font-semibold bg-white/15 text-white hover:bg-white/25 transition-colors disabled:opacity-50"
                                  >
                                    Install AI
                                  </button>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-md font-semibold bg-white/15 text-white/85">
                                    {karaokeWarmingUp ? 'Warming up…' : 'AI · CPU'}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 px-0.5">
                              <MicOff className="w-3 h-3 text-white/45 shrink-0" />
                              <input
                                type="range"
                                aria-label="Karaoke vocal volume"
                                min={0}
                                max={100}
                                value={karaokeVocalLevel}
                                onChange={e => onUpdateKaraoke({ vocalLevel: Number(e.target.value) })}
                                className="w-full h-1 accent-[#FF5500] cursor-pointer"
                              />
                              <span className="w-8 text-right font-mono tabular-nums text-[10px] text-white/75 shrink-0">
                                {karaokeVocalLevel}%
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[9.5px] text-white/50 px-0.5">
                              <span className="truncate">
                                {!karaokeSupported
                                  ? 'Linux PipeWire required for live vocal removal'
                                  : karaokeStatus?.error
                                  ? karaokeStatus.error
                                  : karaokeWarmingUp
                                  ? 'Warming up Studio AI…'
                                  : karaokeOn && karaokeStatus?.routedStreams?.length
                                  ? `Routing ${karaokeStatus.routedStreams.map(s => s.name).join(', ')}`
                                  : karaokeOn
                                  ? 'Waiting for active music stream…'
                                  : !selectedProfileInstalled
                                  ? karaokeProfile === 'gpu'
                                    ? 'Install Studio AI GPU (~64 MB) to remove vocals'
                                    : 'Install Studio AI CPU (~28 MB) to remove vocals'
                                  : 'Tap On to mute vocals and keep music + lyrics'}
                              </span>
                              {karaokeTelemetryLabel && (
                                <span className="font-mono tabular-nums shrink-0 text-white/60">
                                  {karaokeTelemetryLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          )
                        ) : (
                          onVolumeChange && (
                            <div className="flex items-center gap-2 px-1">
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
                          )
                        )}
                      </div>
                    </div>
                  ) : activeTab === 'lyrics' ? (
                    <div className="flex-1 min-h-0 flex flex-col justify-between pt-2 gap-2">
                      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar pr-1 space-y-1">
                        {showBrowserSyncPanel ? (
                          <BrowserSyncPanel
                            variant="compact"
                            status={browserStatus}
                            settings={settings}
                            palette={palette}
                            onUpdateSettings={onUpdateSettings}
                            onStatusChange={onBrowserStatusChange}
                          />
                        ) : lyrics.length > 0 ? (
                          lyrics.map((line, idx) => {
                            const isActive = idx === activeLyricIdx;
                            const isPast = activeLyricIdx >= 0 && idx < activeLyricIdx;
                            return (
                              <button
                                key={`${line.timestamp_ms}_${idx}`}
                                ref={isActive ? activeLyricRef : undefined}
                                type="button"
                                onClick={() => onSeek(line.timestamp_ms / 1000)}
                                className={`w-full text-left px-2.5 py-1.5 rounded-xl transition-colors ${
                                  isActive
                                    ? 'bg-white/10 font-bold text-white'
                                    : isPast
                                    ? 'text-white/35 hover:text-white/65 hover:bg-white/5'
                                    : 'text-white/60 hover:text-white/90 hover:bg-white/5'
                                }`}
                              >
                                <span className="text-[12.5px] leading-snug block" style={isActive ? { color: palette.accent } : undefined}>
                                  {line.text || '♪'}
                                </span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="h-full flex flex-col items-center justify-center text-white/45 gap-2 px-3 text-center">
                            <Type className="w-5 h-5 opacity-60" />
                            <p className="text-xs">No synced lyrics for this track yet</p>
                            <button
                              type="button"
                              onClick={() => setShowBrowserSyncPanel(true)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white/90 transition-colors"
                            >
                              <Globe
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: browserConnected ? '#34d399' : palette.accent }}
                              />
                              <span>Link Browser for YouTube</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 shrink-0">
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                          {pinnedStyles.slice(0, 4).map(st => {
                            const active = settings.style === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => patchSettings({ style: st })}
                                disabled={!onUpdateSettings}
                                className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap ${
                                  active ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55 hover:text-white'
                                }`}
                                style={active ? { color: palette.accent } : undefined}
                              >
                                {ISLAND_STYLE_LABELS[st] || st}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onUpdateSettings && (
                            <div className="flex items-center rounded-lg bg-white/8 border border-white/10 text-[9.5px] font-mono tabular-nums">
                              <button
                                type="button"
                                onClick={() => patchSettings({ syncOffsetMs: Math.max(-2000, (settings.syncOffsetMs ?? 0) - 50) })}
                                className="px-1.5 py-1 text-white/65 hover:text-white"
                                title="Delay lyrics 50ms (later)"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() => patchSettings({ syncOffsetMs: 0 })}
                                className="px-1 text-white/80 hover:text-white"
                                title="Total offset (click to reset song nudge)"
                              >
                                {(() => {
                                  const total = (settings.audioLatencyMs ?? -150) + (settings.syncOffsetMs ?? 0);
                                  return `${total >= 0 ? '+' : ''}${total}ms`;
                                })()}
                              </button>
                              <button
                                type="button"
                                onClick={() => patchSettings({ syncOffsetMs: Math.min(2000, (settings.syncOffsetMs ?? 0) + 50) })}
                                className="px-1.5 py-1 text-white/65 hover:text-white"
                                title="Advance lyrics 50ms (earlier)"
                              >
                                +
                              </button>
                            </div>
                          )}
                          {onUpdateSettings && (
                            <button
                              type="button"
                              onClick={() => patchSettings({ lyricsOverlayEnabled: settings.lyricsOverlayEnabled === false })}
                              className="p-1.5 rounded-lg bg-white/10 text-white/75 hover:text-white"
                              title="Toggle Desktop Lyrics"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onToggleLyricsEditMode && (
                            <button
                              type="button"
                              onClick={onToggleLyricsEditMode}
                              className={`p-1.5 rounded-lg ${lyricsEditMode ? 'bg-[#FF5500] text-white' : 'bg-white/10 text-white/60 hover:text-white'}`}
                              title="Move & Resize Lyrics"
                            >
                              <Move className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowBrowserSyncPanel(v => !v)}
                            aria-label="YouTube & Browser Sync"
                            aria-pressed={showBrowserSyncPanel}
                            title="YouTube & Browser Sync"
                            className={`p-1.5 rounded-lg transition-colors ${
                              showBrowserSyncPanel
                                ? 'bg-white/20 text-white'
                                : 'bg-white/10 hover:bg-white/15'
                            }`}
                            style={{
                              color: browserConnected
                                ? '#34d399'
                                : showBrowserSyncPanel
                                ? '#ffffff'
                                : 'rgba(255,255,255,0.6)',
                            }}
                          >
                            <Globe className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : activeTab === 'stage' ? (
                    <div className="flex-1 min-h-0 flex flex-col justify-between pt-1.5 gap-1">
                      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar pr-0.5 space-y-1">
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => patchSettings({ lyricsOverlayEnabled: settings.lyricsOverlayEnabled === false })}
                            className={`px-2.5 py-1.5 rounded-xl border text-left ${
                              settings.lyricsOverlayEnabled !== false ? 'bg-white/[0.12] border-white/25 text-white' : 'bg-white/5 border-white/10 text-white/55'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <Type className="w-3 h-3" style={settings.lyricsOverlayEnabled !== false ? { color: palette.accent } : undefined} />
                              <span className="text-[9.5px] font-bold uppercase">{settings.lyricsOverlayEnabled !== false ? 'On' : 'Off'}</span>
                            </div>
                            <p className="text-[11px] font-semibold leading-tight mt-0.5">Desktop Lyrics</p>
                            <p className="text-[9px] text-white/50 truncate">{ISLAND_STYLE_LABELS[settings.style] || settings.style}</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextOn = !isEdgeGlowOn;
                              patchSettings({ edgeGlowEnabled: nextOn, beatGlowEnabled: nextOn, edgeGlowMode: nextOn ? 'music_sync' : 'off' });
                            }}
                            className={`px-2.5 py-1.5 rounded-xl border text-left ${
                              isEdgeGlowOn ? 'bg-white/[0.12] border-white/25 text-white' : 'bg-white/5 border-white/10 text-white/55'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <Sparkles className="w-3 h-3" style={isEdgeGlowOn ? { color: palette.accent } : undefined} />
                              <span className="text-[9.5px] font-bold uppercase">{isEdgeGlowOn ? 'On' : 'Off'}</span>
                            </div>
                            <p className="text-[11px] font-semibold leading-tight mt-0.5">Lumn Edge Glow</p>
                            <p className="text-[9px] text-white/50">Beat-reactive rim</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => patchSettings({ stageModeEnabled: !settings.stageModeEnabled })}
                            className={`px-2.5 py-1.5 rounded-xl border text-left ${
                              settings.stageModeEnabled ? 'bg-white/[0.12] border-white/25 text-white' : 'bg-white/5 border-white/10 text-white/55'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <Layers className="w-3 h-3" style={settings.stageModeEnabled ? { color: palette.accent } : undefined} />
                              <span className="text-[9.5px] font-bold uppercase">{settings.stageModeEnabled ? 'On' : 'Off'}</span>
                            </div>
                            <p className="text-[11px] font-semibold leading-tight mt-0.5">Stage Wallpaper</p>
                            <p className="text-[9px] text-white/50 capitalize">{settings.background} canvas</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onToggleStandby) onToggleStandby();
                              else patchSettings({ standbyModeEnabled: !settings.standbyModeEnabled });
                            }}
                            className={`px-2.5 py-1.5 rounded-xl border text-left ${
                              standbyEnabled || settings.standbyModeEnabled ? 'bg-white/[0.12] border-white/25 text-white' : 'bg-white/5 border-white/10 text-white/55'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <Monitor className="w-3 h-3" style={standbyEnabled || settings.standbyModeEnabled ? { color: palette.accent } : undefined} />
                              <span className="text-[9.5px] font-bold uppercase">{standbyEnabled || settings.standbyModeEnabled ? 'On' : 'Off'}</span>
                            </div>
                            <p className="text-[11px] font-semibold leading-tight mt-0.5">Standby Stage</p>
                            <p className="text-[9px] text-white/50">Shortcut: B</p>
                          </button>
                        </div>

                        {onToggleKaraoke && (
                          <button
                            type="button"
                            disabled={!karaokeSupported}
                            onClick={() => {
                              if (!karaokeSupported) return;
                              onToggleKaraoke();
                            }}
                            title={!karaokeSupported ? karaokeUnsupportedMsg : undefined}
                            className={`w-full px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                              karaokeOn ? 'bg-white/[0.14] border-white/30 text-white' : 'bg-white/5 border-white/10 text-white/65 hover:text-white'
                            }`}
                            style={karaokeOn ? { borderColor: `${palette.accent}70`, backgroundColor: `${palette.accent}20` } : undefined}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {karaokeOn ? (
                                <MicOff className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accent }} />
                              ) : (
                                <Mic2 className="w-3.5 h-3.5 shrink-0 text-white/60" />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold leading-tight text-white">Karaoke Mode</p>
                                <p className="text-[9.5px] text-white/55 truncate">
                                  {!karaokeSupported
                                    ? 'Requires Linux PipeWire'
                                    : !selectedProfileInstalled
                                    ? 'Install Studio AI'
                                    : `${karaokeProfile === 'gpu' ? 'Studio AI · GPU' : 'Studio AI · CPU'} · Vocals ${karaokeVocalLevel}% · Shortcut: K`}
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] font-bold uppercase shrink-0" style={karaokeOn ? { color: palette.accent } : undefined}>
                              {!karaokeSupported ? 'N/A' : karaokeOn ? 'On' : 'Off'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setShowBrowserSyncPanel(v => !v)}
                          aria-expanded={showBrowserSyncPanel}
                          aria-label="Toggle Browser Sync panel"
                          className={`w-full px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            showBrowserSyncPanel
                              ? 'bg-white/[0.14] border-white/30 text-white'
                              : browserConnected
                              ? 'bg-emerald-500/10 border-emerald-400/25 text-white hover:bg-emerald-500/15'
                              : 'bg-white/5 border-white/10 text-white/65 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                browserConnected
                                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]'
                                  : 'bg-amber-400'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold leading-tight text-white truncate">
                                {browserConnected
                                  ? `Linked · ${browserStatus?.browserName || 'Browser'}`
                                  : 'Link Browser'}
                              </p>
                              <p className="text-[9.5px] text-white/55 truncate tabular-nums">
                                {browserConnected
                                  ? [
                                      browserHostLabel,
                                      (browserStatus?.captionCount ?? 0) > 0
                                        ? `${browserStatus?.captionCount} captions`
                                        : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ') || 'Browser extension connected'
                                  : 'YouTube captions & music videos'}
                              </p>
                            </div>
                          </div>
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-white/55 shrink-0 transition-transform duration-150 ease-out ${
                              showBrowserSyncPanel ? 'rotate-180' : 'rotate-0'
                            }`}
                          />
                        </button>

                        {showBrowserSyncPanel && (
                          <div ref={browserDrawerRef}>
                            <BrowserSyncPanel
                              variant="compact"
                              status={browserStatus}
                              settings={settings}
                              palette={palette}
                              onUpdateSettings={onUpdateSettings}
                              onStatusChange={onBrowserStatusChange}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-white/10">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              ipcService.openPreviewWindow();
                              setPinned(false);
                              setExpanded(false);
                            }}
                            className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white"
                          >
                            Open Studio
                          </button>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              if (isStandaloneWindow) ipcService.resetIsland();
                            }}
                            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/65"
                            title="Reset Position"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              const next = !isDesktopMode;
                              setIsDesktopMode(next);
                              ipcService.setWindowLevel(next ? 'below' : 'normal');
                            }}
                            className={`p-1.5 rounded-xl ${isDesktopMode ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/5 text-white/65'}`}
                            title="Pin behind windows"
                          >
                            <GripHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => ipcService.quitApp()}
                          className="px-2.5 py-1 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-[10.5px] font-semibold text-red-300 flex items-center gap-1"
                        >
                          <Power className="w-3 h-3" /> Quit
                        </button>
                      </div>
                    </div>
                  ) : activeTab === 'timer' ? (
                    <TimerTool palette={palette} settings={settings} onUpdateSettings={onUpdateSettings} />
                  ) : activeTab === 'todos' ? (
                    <TodosTool palette={palette} />
                  ) : activeTab === 'notes' ? (
                    <NotesTool />
                  ) : activeTab === 'clipboard' ? (
                    <ClipboardTool presentationMode={presentationMode} />
                  ) : activeTab === 'shelf' ? (
                    <ShelfTool pendingFiles={pendingShelfFiles} onConsumePendingFiles={() => setPendingShelfFiles([])} />
                  ) : activeTab === 'ask' ? (
                    <AskTool palette={palette} />
                  ) : activeTab === 'convert' ? (
                    <ConvertTool palette={palette} />
                  ) : activeTab === 'weather' ? (
                    <WeatherTool settings={settings} onUpdateSettings={onUpdateSettings} onWeatherLoaded={setWeatherCache} />
                  ) : activeTab === 'system' ? (
                    <SystemTool palette={palette} settings={settings} onUpdateSettings={onUpdateSettings} />
                  ) : activeTab === 'discord' ? (
                    <DiscordTool palette={palette} onStatusChange={setDiscordStatus} />
                  ) : activeTab === 'trading' ? (
                    <TradingTool palette={palette} presentationMode={presentationMode} />
                  ) : activeTab === 'agents' ? (
                    <AgentsTool onAgentsChange={list => setHasRunningAgents(list.some(a => a.status === 'working' || a.status === 'running' || a.status === 'waiting'))} />
                  ) : (
                    <VaultTool palette={palette} presentationMode={presentationMode} />
                  )}
                </div>

                {/* Bottom OmniNotch Tool Icon Dock (Scrollable + Wheel-to-Cycle) */}
                {dockTools.length > 0 && (
                  <div
                    onWheel={handleDockWheel}
                    className="mt-2 pt-1.5 border-t border-white/10 flex items-center gap-0.5 overflow-x-auto no-scrollbar shrink-0"
                  >
                    {dockTools.map(id => {
                      const meta = getNotchToolMeta(id);
                      const isActive = !showToolsManager && activeTab === id;
                      const showBadge =
                        (id === 'timer' && (timerRunning || timer.finished)) ||
                        (id === 'discord' && Boolean(discordStatus?.inCall)) ||
                        (id === 'agents' && hasRunningAgents);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setShowToolsManager(false);
                            setActiveTab(id);
                          }}
                          title={meta.label}
                          aria-label={meta.label}
                          className={`relative h-7 min-w-[26px] px-1.5 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            isActive ? 'bg-white/18 text-white' : 'text-white/45 hover:text-white/85 hover:bg-white/8'
                          }`}
                          style={isActive ? { color: palette.accent } : undefined}
                        >
                          {renderToolIcon(id, 'w-3.5 h-3.5')}
                          {showBadge && (
                            <span
                              className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                                id === 'discord' || id === 'agents' ? 'bg-emerald-400' : timer.finished ? 'bg-amber-400' : 'bg-sky-400'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
