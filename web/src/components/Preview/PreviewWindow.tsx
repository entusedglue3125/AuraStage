/**
 * PreviewWindow — Dedicated Verci 2.0-inspired Studio & Style Audition Window (?view=preview)
 *
 * Features:
 * - Large live preview stage (runs on built-in looping demo track whenever live music is paused)
 * - Clean top bar with 4 compact popovers: Size, Font, Screen, Aesthetics
 * - Player Status dot opening live 4-item Diagnostics Checklist + Per-Song Sync Offset Nudge (-2.0s..+2.0s)
 * - Compact style tile grid with instant `Select` and `Pin to Tray` actions
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Box,
  CheckCircle2,
  Clock,
  Columns2,
  Disc,
  Disc3,
  Download,
  Eye,
  Gem,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Maximize2,
  MessageCircle,
  Monitor,
  Move,
  Palette,
  Pause,
  Pin,
  Play,
  Power,
  Radar,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Terminal as TermIcon,
  Type,
} from 'lucide-react';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  BackgroundMode,
  BrowserLinkStatus,
  ColorPalette,
  DisplayInfo,
  LyricLine,
  LyricStyle,
  MonitorSelectionMode,
  NowPlayingWidgetStyle,
  TrackState,
  UpdateState,
} from '../../types/aurastage';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from '../../services/demoData';
import { ipcService } from '../../services/ipc';
import { shouldRunPreviewDemoLoop } from '../../services/overlayMode';
import { UpdatePanel } from '../Updates/UpdatePanel';
import {
  applySyncOffsetMs,
  clampAudioLatencyMs,
  clampSyncOffsetMs,
  computeDiagnosticChecklist,
  togglePinnedStyle,
  type DiagnosticInput,
} from '../../services/syncDiagnostics';
import { CURATED_FONTS, clampTextScalePct, getContrastingInk } from '../../services/typography';
import { motionSync } from '../../services/motionSync';
import { AlbumCoverBg } from '../Backgrounds/AlbumCoverBg';
import { AuraShader } from '../Backgrounds/AuraShader';
import { BeatGlowRim } from '../Backgrounds/BeatGlowRim';
import { NowPlayingWidget } from '../Chrome/NowPlayingWidget';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';
import { LyricsStage } from '../LyricsStage/LyricsStage';
import { STANDBY_DESIGNS, StandbyStage } from '../Standby/StandbyStage';

interface PreviewWindowProps {
  track: TrackState;
  lyrics: LyricLine[];
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: AuraStageMotionSettings;
  onUpdateSettings: (next: AuraStageMotionSettings) => void;
  lyricsEditMode?: boolean;
  onToggleLyricsEditMode?: () => void;
  browserStatus?: BrowserLinkStatus | null;
  onBrowserStatusChange?: (next: BrowserLinkStatus) => void;
}

type PopoverKey = 'size' | 'font' | 'screen' | 'aesthetics' | 'diagnostics' | 'updates' | null;

const DEMO_IDLE_PAUSE_MS = 25000;
const DEMO_FRAME_INTERVAL_MS = 33; // ~30 fps preview clock pacing
const IDLE_SPECTRUM: AudioSpectrum = { bass: 0, mid: 0, treble: 0, beat: false, energy: 0, bands: [] };

const STYLE_CARDS: { id: LyricStyle; label: string; icon: React.ReactNode }[] = [
  { id: 'big_words', label: 'Big Words', icon: <Type className="w-3.5 h-3.5" /> },
  { id: 'lines', label: 'Lines', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'lens', label: 'Fisheye', icon: <Eye className="w-3.5 h-3.5" /> },
  { id: 'stars', label: 'Stars', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'terminal', label: 'Codestyle', icon: <TermIcon className="w-3.5 h-3.5" /> },
  { id: 'ship', label: 'Ship', icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'visual', label: 'Visual', icon: <Sticker className="w-3.5 h-3.5" /> },
  { id: 'branches', label: 'Branches', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { id: 'web', label: 'Web', icon: <Radar className="w-3.5 h-3.5" /> },
  { id: 'constellation', label: 'Cosmos', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'bubble', label: 'Messages', icon: <MessageCircle className="w-3.5 h-3.5" /> },
  { id: 'glyphs', label: 'Glyphs', icon: <Gem className="w-3.5 h-3.5" /> },
];

export const PreviewWindow: React.FC<PreviewWindowProps> = ({
  track,
  lyrics,
  palette,
  spectrum,
  settings,
  onUpdateSettings,
  lyricsEditMode = false,
  onToggleLyricsEditMode,
  browserStatus = null,
  onBrowserStatusChange,
}) => {
  const [openPopover, setOpenPopover] = useState<PopoverKey>(null);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [extDownloadState, setExtDownloadState] = useState<'idle' | 'downloading' | 'saved' | 'error'>('idle');
  const [diagRaw, setDiagRaw] = useState<DiagnosticInput>({
    playerConnected: Boolean(track.playing || (track.source && track.source !== 'mpris')),
    mprisPlayerName: track.source || '',
    trackTitle: track.title || '',
    trackArtist: track.artist || '',
    lyricsSyncMode: 'line_sync',
    audioCaptureActive: false,
  });
  const [forceDemo, setForceDemo] = useState(false);
  const [demoPaused, setDemoPaused] = useState(false);
  const [demoPosSec, setDemoPosSec] = useState(1.2);
  const [documentHidden, setDocumentHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [windowFocused, setWindowFocused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? !document.hidden : true,
  );
  const [idleExpired, setIdleExpired] = useState(false);
  const [islandPreviewExpanded, setIslandPreviewExpanded] = useState(false);
  const [studioTab, setStudioTab] = useState<'lyrics' | 'standby'>(() =>
    settings.standbyModeEnabled ? 'standby' : 'lyrics',
  );
  const [localSettings, setLocalSettings] = useState<AuraStageMotionSettings>(settings);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const demoRafRef = useRef<number | null>(null);
  const demoLastTsRef = useRef<number>(performance.now());
  const demoLastEmitRef = useRef<number>(0);
  const demoIdleTimerRef = useRef<number | null>(null);
  const idleExpiredRef = useRef<boolean>(false);
  idleExpiredRef.current = idleExpired;
  const wokeFromIdleRef = useRef<boolean>(false);
  const demoFreeLoopRef = useRef<boolean>(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const lastDragTsRef = useRef<number>(0);

  const scheduleDemoIdlePause = () => {
    if (demoIdleTimerRef.current !== null) {
      window.clearTimeout(demoIdleTimerRef.current);
    }
    demoIdleTimerRef.current = window.setTimeout(() => {
      demoIdleTimerRef.current = null;
      setIdleExpired(true);
    }, DEMO_IDLE_PAUSE_MS);
  };

  const wakeDemo = () => {
    setIdleExpired(false);
    scheduleDemoIdlePause();
  };

  useEffect(() => {
    if (Date.now() - lastDragTsRef.current < 320) return;
    setLocalSettings(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      if (demoIdleTimerRef.current !== null) window.clearTimeout(demoIdleTimerRef.current);
    };
  }, []);

  // Track window visibility, focus, and user interaction so idle/hidden Studio drops to ~0% CPU
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const syncVisibility = () => {
      const hidden = document.hidden;
      setDocumentHidden(hidden);
      if (hidden) {
        if (demoIdleTimerRef.current !== null) {
          window.clearTimeout(demoIdleTimerRef.current);
          demoIdleTimerRef.current = null;
        }
      } else {
        setWindowFocused(true);
        wakeDemo();
      }
    };
    const onFocus = () => {
      setDocumentHidden(document.hidden);
      setWindowFocused(true);
      wakeDemo();
    };
    const onBlur = () => {
      setWindowFocused(false);
      if (demoIdleTimerRef.current !== null) {
        window.clearTimeout(demoIdleTimerRef.current);
        demoIdleTimerRef.current = null;
      }
    };
    const onUserInteract = () => {
      if (document.hidden) return;
      wokeFromIdleRef.current = idleExpiredRef.current;
      setWindowFocused(true);
      wakeDemo();
    };
    (window as any).__setPreviewVisible = (visible: boolean) => {
      const nextHidden = !visible;
      setDocumentHidden(nextHidden);
      setWindowFocused(visible);
      if (visible) wakeDemo();
    };
    if (!document.hidden) {
      scheduleDemoIdlePause();
    }
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    window.addEventListener('keydown', onUserInteract, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onUserInteract);
      window.removeEventListener('keydown', onUserInteract);
      delete (window as any).__setPreviewVisible;
    };
  }, []);

  const hasLivePlayback = Boolean(track.playing && track.source && track.source !== 'mpris');
  const usingDemo = forceDemo || !hasLivePlayback;
  const demoLoopActive = shouldRunPreviewDemoLoop({
    usingDemo,
    demoPaused,
    documentHidden,
    windowFocused,
    idleExpired,
  });
  const previewActive = !documentHidden && (usingDemo ? demoLoopActive : Boolean(track.playing));

  // Looping built-in demo clock when actively auditioning; pauses cleanly when hidden/blurred/idle
  useEffect(() => {
    if (!demoLoopActive) {
      if (demoRafRef.current !== null) {
        window.cancelAnimationFrame(demoRafRef.current);
        demoRafRef.current = null;
      }
      return;
    }
    demoLastTsRef.current = performance.now();
    demoLastEmitRef.current = demoLastTsRef.current - DEMO_FRAME_INTERVAL_MS;
    const tick = (now: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        demoRafRef.current = null;
        return;
      }
      if (now - demoLastEmitRef.current >= DEMO_FRAME_INTERVAL_MS) {
        const dt = Math.min(0.12, Math.max(0, (now - demoLastTsRef.current) / 1000));
        demoLastTsRef.current = now;
        demoLastEmitRef.current = now;
        const loopLimit = demoFreeLoopRef.current ? DEMO_TRACK.duration : 16.2;
        setDemoPosSec(prev => (prev + dt) % loopLimit);
      }
      demoRafRef.current = window.requestAnimationFrame(tick);
    };
    demoRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (demoRafRef.current !== null) {
        window.cancelAnimationFrame(demoRafRef.current);
        demoRafRef.current = null;
      }
    };
  }, [demoLoopActive]);

  // Refresh diagnostics periodically (faster when diagnostics popover is open)
  useEffect(() => {
    let alive = true;
    const loadDiag = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      ipcService.getDiagnostics().then(d => {
        if (alive) setDiagRaw(d);
      }).catch(() => {});
    };
    loadDiag();
    const t = window.setInterval(loadDiag, openPopover === 'diagnostics' ? 2500 : 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [openPopover]);

  // Refresh connected displays on mount and when Screen popover opens
  useEffect(() => {
    let alive = true;
    if (openPopover === null || openPopover === 'screen') {
      ipcService.getDisplays().then(list => {
        if (alive) setDisplays(list);
      }).catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [openPopover]);

  // Expose tray/menu shortcuts (Updates & Settings / Cmd+,) and poll update status
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).openStudioUpdates = () => setOpenPopover('updates');
      (window as any).openStudioSettings = () => setOpenPopover('screen');
    }
    let active = true;
    const pollMs =
      updateState?.status === 'checking' ||
      updateState?.status === 'downloading' ||
      updateState?.status === 'installing'
        ? 500
        : openPopover === 'updates'
          ? 2500
          : 30000;
    const loadUpdate = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      ipcService.getUpdateStatus().then(st => {
        if (active && st) setUpdateState(st);
      }).catch(() => {});
    };
    loadUpdate();
    const t = window.setInterval(loadUpdate, pollMs);
    return () => {
      active = false;
      window.clearInterval(t);
      if (typeof window !== 'undefined') {
        delete (window as any).openStudioUpdates;
        delete (window as any).openStudioSettings;
      }
    };
  }, [openPopover, updateState?.status]);

  // Close popovers on click outside top bar or Escape; open Settings popover on Cmd/Ctrl+,
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openPopover !== null) {
        e.preventDefault();
        setOpenPopover(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === ',') {
        e.preventDefault();
        setOpenPopover(prev => (prev === 'screen' ? null : 'screen'));
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openPopover]);

  const commitSettings = (next: AuraStageMotionSettings, debounce = false) => {
    setLocalSettings(next);
    if (!debounce) {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      onUpdateSettings(next);
      return;
    }
    motionSync.broadcastSettings(next);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      onUpdateSettings(next);
    }, 45);
  };

  const update = <K extends keyof AuraStageMotionSettings>(
    key: K,
    val: AuraStageMotionSettings[K],
    debounce = false
  ) => {
    commitSettings({ ...localSettings, [key]: val }, debounce);
  };

  const handlePlayPause = () => {
    if (!usingDemo) {
      ipcService.playPause();
      return;
    }
    if (wokeFromIdleRef.current) {
      wokeFromIdleRef.current = false;
      setDemoPaused(false);
      wakeDemo();
      return;
    }
    setDemoPaused(prev => {
      const next = !prev;
      if (!next) wakeDemo();
      return next;
    });
  };

  const previewTrack: TrackState = usingDemo
    ? { ...DEMO_TRACK, position: demoPosSec, playing: demoLoopActive }
    : track;
  const previewLyrics: LyricLine[] = usingDemo ? DEMO_LYRICS : lyrics;
  const previewPalette: ColorPalette = usingDemo ? DEMO_PALETTE : palette;
  const previewSpectrum: AudioSpectrum = usingDemo
    ? (demoLoopActive ? generateSyntheticSpectrum(demoPosSec) : IDLE_SPECTRUM)
    : spectrum;

  const syncOffsetMs = clampSyncOffsetMs(localSettings.syncOffsetMs);
  const audioLatencyMs = clampAudioLatencyMs(localSettings.audioLatencyMs);
  const currentTimeMs = applySyncOffsetMs(previewTrack.position * 1000, usingDemo ? 0 : audioLatencyMs + syncOffsetMs);
  const checklist = useMemo(() => computeDiagnosticChecklist(diagRaw), [diagRaw]);
  const isBrowserLinked = Boolean(browserStatus?.connected ?? diagRaw.browserConnected);
  const linkedBrowserName = browserStatus?.browserName || diagRaw.browserName || 'Browser';
  const handleQuickDownloadExtension = async () => {
    if (extDownloadState === 'downloading') return;
    setExtDownloadState('downloading');
    try {
      const res = await ipcService.downloadBrowserExtension({
        targetBrowser: 'chromium',
        openFolder: true,
      });
      if (res && res.ok) {
        setExtDownloadState('saved');
        const nextStatus = await ipcService.getBrowserStatus();
        if (nextStatus) onBrowserStatusChange?.(nextStatus);
      } else {
        setExtDownloadState('error');
      }
    } catch {
      setExtDownloadState('error');
    }
  };
  const pinnedList = localSettings.pinnedStyles ?? ['big_words', 'ship', 'branches', 'bubble'];
  const currentTrackKey = track.source && track.title && track.artist
    ? `${track.title}::${track.artist}`
    : (localSettings.syncOffsetTrackKey || '');

  const nudgeSync = (nextMs: number, immediate = false) => {
    lastDragTsRef.current = Date.now();
    const clamped = clampSyncOffsetMs(nextMs);
    const updated: AuraStageMotionSettings = {
      ...localSettings,
      syncOffsetMs: clamped,
      syncOffsetTrackKey: currentTrackKey,
    };
    setLocalSettings(updated);
    motionSync.broadcastSettings(updated);
    if (immediate) {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      ipcService.saveSyncOffset(clamped, currentTrackKey);
      return;
    }
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      ipcService.saveSyncOffset(clamped, currentTrackKey);
    }, 45);
  };

  const useLiquidGlass = localSettings.islandLook !== 'black';

  return (
    <div className="w-screen h-screen bg-[#0B0B10] text-white flex flex-col overflow-hidden select-none p-3 sm:p-4 gap-3">
      {/* ── Top Bar: Brand + Status Dot + 4 Compact Popovers ── */}
      <div ref={barRef} className="relative z-[100] isolate shrink-0">
        <LiquidGlassSurface
          enabled={useLiquidGlass}
          cornerRadius={16}
          displacementScale={40}
          blurAmount={0.12}
          saturation={140}
          aberrationIntensity={1.5}
          elasticity={0.02}
          mode="prominent"
          tintColor="rgba(20, 20, 28, 0.72)"
          className={`rounded-2xl ${useLiquidGlass ? 'border border-white/15' : 'bg-[#14141C] border border-white/10'} shadow-xl`}
          contentClassName="w-full h-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
        >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="./assets/icons/128.png"
            alt="Verse"
            className="w-6 h-6 rounded-md shrink-0"
          />
          <span className="text-sm font-bold tracking-tight truncate">Verse Studio</span>

          {/* Player Diagnostic Dot Button */}
          <button
            type="button"
            onClick={() => setOpenPopover(prev => (prev === 'diagnostics' ? null : 'diagnostics'))}
            aria-haspopup="dialog"
            aria-expanded={openPopover === 'diagnostics'}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium transition-colors"
            title="Player Sync & Audio Diagnostics"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                checklist.overallOk ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
              }`}
            />
            <span className="text-white/80">
              {checklist.overallOk ? 'Player Ready' : 'Check Sync'}
            </span>
          </button>

          {/* Demo vs Live Badge */}
          <button
            onClick={() => hasLivePlayback && setForceDemo(d => !d)}
            disabled={!hasLivePlayback}
            className={`px-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors ${
              hasLivePlayback
                ? 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
                : 'bg-white/[0.03] border-white/10 text-white/45 cursor-default'
            }`}
            title={hasLivePlayback ? 'Switch between Live Player & Looping Demo Track' : 'Live music paused — running built-in Demo Track'}
          >
            {hasLivePlayback ? (usingDemo ? 'Demo Track' : 'Live Sync') : 'Demo (Paused)'}
          </button>

          {/* Lyrics vs Standby Stage Switcher */}
          <div className="flex items-center p-0.5 rounded-xl bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => setStudioTab('lyrics')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                studioTab === 'lyrics'
                  ? 'bg-white/20 text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Lyrics
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('standby')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                studioTab === 'standby'
                  ? 'bg-white/20 text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Monitor className="w-3 h-3" />
              <span>Standby</span>
            </button>
          </div>
        </div>

        {/* Compact Top Bar Popovers */}
        <div className="flex items-center gap-1.5">
          {([
            { id: 'size', label: 'Size', icon: <Type className="w-3.5 h-3.5" /> },
            { id: 'font', label: 'Font', icon: <Sparkles className="w-3.5 h-3.5" /> },
            { id: 'screen', label: 'Screen', icon: <Monitor className="w-3.5 h-3.5" /> },
            { id: 'aesthetics', label: 'Aesthetics', icon: <Palette className="w-3.5 h-3.5" /> },
          ] as const).map(tab => {
            const active = openPopover === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOpenPopover(prev => (prev === tab.id ? null : tab.id))}
                aria-haspopup="dialog"
                aria-expanded={active}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white/20 text-white border border-white/30'
                    : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white border border-transparent'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setOpenPopover(prev => (prev === 'updates' ? null : 'updates'))}
            aria-haspopup="dialog"
            aria-expanded={openPopover === 'updates'}
            className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
              openPopover === 'updates'
                ? 'bg-white/20 text-white border border-white/30'
                : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white border border-transparent'
            }`}
            title="Check for Verse updates"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {updateState?.status === 'available' || updateState?.status === 'ready'
                ? `v${updateState.latestVersion}`
                : 'Updates'}
            </span>
            {(updateState?.status === 'available' || updateState?.status === 'ready') && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: updateState.status === 'ready' ? '#34d399' : '#FF5500' }}
              />
            )}
          </button>
          <button
            onClick={() => ipcService.quitApp()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-500/15 text-red-300 hover:bg-red-500/30 border border-red-400/25 transition-colors"
            title="Quit Verse"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Quit</span>
          </button>
        </div>
        </LiquidGlassSurface>

        {/* ── Popover Panels ── */}
        {openPopover === 'diagnostics' && (
          <div
            role="dialog"
            aria-label="Player Diagnostics & Sync Nudge"
            className="absolute top-full left-3 mt-2 w-[360px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5 space-y-3"
            >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold">Player Diagnostics & Sync Nudge</span>
              </div>
              <span className="text-[10px] font-mono text-white/50">Instant-Apply</span>
            </div>

            <div className="space-y-1.5">
              {checklist.items.map(item => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-white truncate">{item.label}</p>
                      <p className="text-[10px] text-white/55 truncate">{item.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                      item.ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
              ))}

              {/* Browser Sync quick row */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe
                    className={`w-4 h-4 shrink-0 ${
                      isBrowserLinked ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white truncate">Browser Sync</p>
                    <p className="text-[10px] text-white/55 truncate">
                      {isBrowserLinked ? `Linked · ${linkedBrowserName}` : 'Not linked'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleQuickDownloadExtension()}
                  disabled={extDownloadState === 'downloading'}
                  aria-label="Download browser extension"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-[10px] font-semibold text-white/90 shrink-0 transition-colors disabled:opacity-50"
                >
                  <Download className="w-3 h-3 shrink-0" />
                  <span>
                    {extDownloadState === 'downloading'
                      ? 'Saving...'
                      : extDownloadState === 'saved'
                      ? 'Saved'
                      : extDownloadState === 'error'
                      ? 'Retry'
                      : 'Download Extension'}
                  </span>
                </button>
              </div>
            </div>

            {/* Per-Song Sync Offset Nudge (-2.0s to +2.0s) */}
            <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white/80">Per-Song Sync Offset</span>
                <span className="font-mono font-bold text-[#FF5500]">
                  {syncOffsetMs >= 0 ? `+${(syncOffsetMs / 1000).toFixed(2)}s` : `${(syncOffsetMs / 1000).toFixed(2)}s`}
                </span>
              </div>
              <input
                type="range"
                aria-label="Per-Song Sync Offset"
                min={-2000}
                max={2000}
                step={50}
                value={syncOffsetMs}
                onChange={e => nudgeSync(Number(e.target.value))}
                className="w-full accent-[#FF5500] cursor-pointer"
              />
              <div className="flex items-center justify-between gap-1.5">
                <button
                  onClick={() => nudgeSync(syncOffsetMs - 100, true)}
                  className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono"
                >
                  -100ms
                </button>
                <button
                  onClick={() => nudgeSync(0, true)}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>0ms</span>
                </button>
                <button
                  onClick={() => nudgeSync(syncOffsetMs + 100, true)}
                  className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono"
                >
                  +100ms
                </button>
              </div>
            </div>
            </LiquidGlassSurface>
          </div>
        )}

        {openPopover === 'updates' && (
          <div
            role="dialog"
            aria-label="Verse Updates"
            className="absolute top-full right-3 mt-2 w-[340px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5"
            >
              <UpdatePanel
                updateState={updateState}
                autoCheckUpdates={localSettings.autoCheckUpdates !== false}
                onToggleAutoCheck={next => update('autoCheckUpdates', next)}
                onCheck={() => {
                  ipcService.checkForUpdates().then(st => { if (st) setUpdateState(st); }).catch(() => {});
                }}
                onDownload={() => {
                  ipcService.downloadUpdate().then(st => { if (st) setUpdateState(st); }).catch(() => {});
                }}
                onInstall={() => {
                  ipcService.installUpdate().then(st => { if (st) setUpdateState(st); }).catch(() => {});
                }}
                onOpenRelease={() => {
                  ipcService.openReleasePage(updateState?.releaseUrl).catch(() => {});
                }}
                accentColor={previewPalette.accent || '#FF5500'}
              />
            </LiquidGlassSurface>
          </div>
        )}

        {openPopover === 'size' && (
          <div
            role="dialog"
            aria-label="Text Size Scale"
            className="absolute top-full right-3 mt-2 w-[300px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5 space-y-2.5"
            >
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold">Text Size Scale</span>
              <span className="font-mono text-white/85">{clampTextScalePct(localSettings.textScalePct)}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={160}
              step={2}
              value={clampTextScalePct(localSettings.textScalePct)}
              onChange={e => update('textScalePct', Number(e.target.value), true)}
              className="w-full accent-[#FF5500] cursor-pointer"
            />
            <div className="flex justify-between gap-1.5">
              {[80, 100, 120, 140].map(pct => (
                <button
                  key={pct}
                  onClick={() => update('textScalePct', pct)}
                  className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-mono"
                >
                  {pct}%
                </button>
              ))}
              <button
                onClick={() => update('textScalePct', 100)}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold"
              >
                Reset
              </button>
            </div>
            </LiquidGlassSurface>
          </div>
        )}

        {openPopover === 'font' && (
          <div
            role="dialog"
            aria-label="Curated Typefaces"
            className="absolute top-full right-3 mt-2 w-[340px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5 space-y-2"
            >
            <span className="text-xs font-bold block">7 Curated Typefaces</span>
            <div className="grid grid-cols-2 gap-1.5">
              {CURATED_FONTS.map(f => {
                const active = (localSettings.fontFamily || 'sf_sans') === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => update('fontFamily', f.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                      active ? 'bg-white/20 text-white border border-white/30' : 'bg-white/5 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-base font-bold w-6 text-center" style={{ fontFamily: f.stack }}>
                      {f.sample}
                    </span>
                    <span className="text-[11px] font-semibold truncate">{f.label}</span>
                  </button>
                );
              })}
            </div>
            </LiquidGlassSurface>
          </div>
        )}

        {openPopover === 'screen' && (
          <div
            role="dialog"
            aria-label="Overlays, Displays & Power"
            className="absolute top-full right-3 mt-2 w-[360px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5 space-y-3"
            >
            <span className="text-xs font-bold block">Overlays, Displays & Power</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { key: 'lyricsOverlayEnabled', label: 'Desktop Lyrics' },
                { key: 'edgeGlowEnabled', label: 'Lumn Edge Glow' },
                { key: 'stageModeEnabled', label: 'Stage Wallpaper' },
                { key: 'keepScreenAwake', label: 'Keep Screen Awake' },
              ] as const).map(item => {
                const on =
                  item.key === 'edgeGlowEnabled'
                    ? Boolean(localSettings.edgeGlowEnabled && localSettings.edgeGlowMode !== 'off')
                    : Boolean(localSettings[item.key]);
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      if (item.key === 'edgeGlowEnabled') {
                        const nextOn = !on;
                        commitSettings({
                          ...localSettings,
                          edgeGlowEnabled: nextOn,
                          beatGlowEnabled: nextOn,
                          edgeGlowMode: nextOn
                            ? (localSettings.edgeGlowMode && localSettings.edgeGlowMode !== 'off'
                                ? localSettings.edgeGlowMode
                                : 'music_sync')
                            : 'off',
                        });
                      } else {
                        update(item.key, !on);
                      }
                    }}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl text-[11px] font-medium border ${
                      on ? 'bg-white/15 border-white/25 text-white' : 'bg-white/5 border-white/10 text-white/55'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className={`w-2 h-2 rounded-full ${on ? 'bg-[#FF5500]' : 'bg-white/25'}`} />
                  </button>
                );
              })}
            </div>

            {onToggleLyricsEditMode && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={onToggleLyricsEditMode}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                    lyricsEditMode
                      ? 'bg-[#FF5500] border-[#FF5500] text-white'
                      : 'bg-white/5 border-white/15 text-white/85 hover:bg-white/10'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>{lyricsEditMode ? 'Done Moving Lyrics' : 'Move & Resize Lyrics'}</span>
                </button>
                <button
                  onClick={() => ipcService.snapLyricsFullscreen()}
                  title="Reset Lyrics Box to Fullscreen"
                  className="px-2.5 py-2 rounded-xl text-[11px] font-medium bg-white/5 border border-white/15 text-white/75 hover:text-white hover:bg-white/10 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold text-white/50 uppercase">Monitors</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['all', 'primary', 'custom'] as MonitorSelectionMode[]).map(m => (
                  <button
                    key={m}
                    onClick={() => update('monitorSelection', m)}
                    className={`py-1 rounded-lg text-[11px] font-semibold capitalize ${
                      localSettings.monitorSelection === m ? 'bg-white/20 text-white border border-white/30' : 'bg-white/5 text-white/60'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {localSettings.monitorSelection === 'custom' && displays.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {displays.map(d => {
                    const checked = localSettings.enabledMonitors.includes(d.name);
                    return (
                      <button
                        key={d.name}
                        onClick={() => {
                          const next = checked
                            ? localSettings.enabledMonitors.filter(n => n !== d.name)
                            : [...localSettings.enabledMonitors, d.name];
                          update('enabledMonitors', next);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] border ${
                          checked ? 'bg-white/20 border-white/30 text-white' : 'bg-white/5 border-white/10 text-white/55'
                        }`}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold text-white/50 uppercase">Now Playing Widget</span>
              <div className="grid grid-cols-4 gap-1">
                {([
                  { id: 'none', label: 'None' },
                  { id: 'minimal_pill', label: 'Pill' },
                  { id: 'vinyl_corner', label: 'Vinyl' },
                  { id: 'top_island', label: 'Island' },
                ] as { id: NowPlayingWidgetStyle; label: string }[]).map(w => (
                  <button
                    key={w.id}
                    onClick={() => update('nowPlayingWidget', w.id)}
                    className={`py-1 rounded-lg text-[10px] font-semibold ${
                      (localSettings.nowPlayingWidget ?? 'top_island') === w.id
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/55'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
            </LiquidGlassSurface>
          </div>
        )}

        {openPopover === 'aesthetics' && (
          <div
            role="dialog"
            aria-label="Aesthetics & Edge Lighting"
            className="absolute top-full right-3 mt-2 w-[360px] max-w-[92vw] z-[110] isolate"
          >
            <LiquidGlassSurface
              enabled={useLiquidGlass}
              cornerRadius={16}
              displacementScale={44}
              blurAmount={0.14}
              elasticity={0.04}
              tintColor="rgba(16, 17, 24, 0.94)"
              className={`rounded-2xl border border-white/15 shadow-2xl ${useLiquidGlass ? '' : 'bg-[#161620]'}`}
              contentClassName="w-full max-h-[calc(100vh-88px)] overflow-y-auto modal-scrollbar p-3.5 space-y-3"
            >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Aesthetics & Edge Lighting</span>
              <button
                onClick={() => update('matchAlbumCover', localSettings.matchAlbumCover === false)}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/10"
              >
                {localSettings.matchAlbumCover !== false ? 'Album Match: ON' : 'Custom Colors'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {(['aura', 'album', 'black', 'white'] as BackgroundMode[]).map(bg => (
                <button
                  key={bg}
                  onClick={() => update('background', bg)}
                  className={`py-1 rounded-lg text-[11px] font-semibold capitalize ${
                    localSettings.background === bg ? 'bg-white/20 text-white border border-white/30' : 'bg-white/5 text-white/55'
                  }`}
                >
                  {bg}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white/5 text-[10px] cursor-pointer">
                <span>Lyric</span>
                <input
                  type="color"
                  value={localSettings.lyricColor || '#FFFFFF'}
                  onChange={e => commitSettings({ ...localSettings, matchAlbumCover: false, lyricColor: e.target.value }, true)}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white/5 text-[10px] cursor-pointer">
                <span>Highlight</span>
                <input
                  type="color"
                  value={localSettings.highlightColor || '#FF5500'}
                  onChange={e => commitSettings({ ...localSettings, matchAlbumCover: false, highlightColor: e.target.value }, true)}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white/5 text-[10px] cursor-pointer">
                <span>Secondary</span>
                <input
                  type="color"
                  value={localSettings.secondaryColor || '#B8C4D4'}
                  onChange={e => commitSettings({ ...localSettings, matchAlbumCover: false, secondaryColor: e.target.value }, true)}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-white/65">
                <span className="flex items-center gap-1"><SlidersHorizontal className="w-3 h-3" /> Edge Glow Mode</span>
                <span>{localSettings.edgeBrightness ?? 100}%</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['music_sync', 'default', 'idle', 'off'] as const).map(gm => (
                  <button
                    key={gm}
                    onClick={() =>
                      commitSettings({
                        ...localSettings,
                        edgeGlowMode: gm,
                        edgeGlowEnabled: gm !== 'off',
                        beatGlowEnabled: gm !== 'off',
                      })
                    }
                    className={`py-1 rounded-lg text-[10px] font-semibold ${
                      (localSettings.edgeGlowMode ?? 'music_sync') === gm ? 'bg-white/20 text-white border border-white/30' : 'bg-white/5 text-white/55'
                    }`}
                  >
                    {gm.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
            </LiquidGlassSurface>
          </div>
        )}
      </div>

      {/* ── Live Preview Stage Viewport ── */}
      <div
        className="relative z-0 isolate flex-1 min-h-0 rounded-2xl overflow-hidden border border-white/10 bg-black shadow-2xl"
        style={{ contain: 'layout paint' }}
      >
        {localSettings.background === 'aura' && (
          <AuraShader palette={previewPalette} spectrum={previewSpectrum} active={previewActive} />
        )}
        {localSettings.background === 'album' && (
          <AlbumCoverBg artworkUrl={previewTrack.artwork_url} palette={previewPalette} spectrum={previewSpectrum} />
        )}
        {localSettings.background === 'black' && <div className="absolute inset-0 bg-[#050505]" />}
        {localSettings.background === 'white' && <div className="absolute inset-0 bg-white" />}

        <BeatGlowRim
          contained={true}
          palette={previewPalette}
          spectrum={previewSpectrum}
          enabled={localSettings.edgeGlowEnabled && localSettings.edgeGlowMode !== 'off'}
          active={previewActive}
          mode={localSettings.edgeGlowMode}
          gradientMode={localSettings.edgeGradientMode}
          thickness={localSettings.edgeThickness}
          blur={localSettings.edgeBlur}
          brightness={localSettings.edgeBrightness}
          overrideColors={localSettings.edgeOverrideColors}
          color1={localSettings.edgeColor1}
          color2={localSettings.edgeColor2}
        />

        {studioTab === 'standby' ? (
          <StandbyStage
            track={previewTrack}
            lyrics={previewLyrics}
            currentTimeMs={currentTimeMs}
            palette={previewPalette}
            spectrum={previewSpectrum}
            settings={localSettings}
            contained={true}
            onUpdateSettings={next => commitSettings(next)}
            onPlayPause={handlePlayPause}
            onNext={() => {
              if (usingDemo) {
                demoFreeLoopRef.current = false;
                setDemoPosSec(0);
              } else {
                ipcService.nextTrack();
              }
            }}
            onPrevious={() => {
              if (usingDemo) {
                demoFreeLoopRef.current = false;
                setDemoPosSec(0);
              } else {
                ipcService.previousTrack();
              }
            }}
            onSeek={sec => {
              if (usingDemo) {
                const clamped = Math.max(0, Math.min(DEMO_TRACK.duration, sec));
                if (clamped >= 16.2) demoFreeLoopRef.current = true;
                setDemoPosSec(clamped);
              } else {
                ipcService.seek(sec);
              }
            }}
            onSeekDelta={delta => {
              if (usingDemo) {
                setDemoPosSec(p => {
                  const next = Math.max(0, Math.min(previewTrack.duration, p + delta));
                  if (next >= 16.2) demoFreeLoopRef.current = true;
                  return next;
                });
              } else {
                ipcService.seekDelta(delta);
              }
            }}
            onVolumeChange={vol => ipcService.setVolume(vol)}
          />
        ) : (
          <>
            <LyricsStage
              lines={previewLyrics}
              currentTimeMs={currentTimeMs}
              track={previewTrack}
              settings={localSettings}
              palette={previewPalette}
              spectrum={previewSpectrum}
              surfaceBackground={localSettings.background}
              onSeek={sec => {
                if (usingDemo) {
                  const clamped = Math.max(0, Math.min(DEMO_TRACK.duration, sec));
                  if (clamped >= 16.2) demoFreeLoopRef.current = true;
                  setDemoPosSec(clamped);
                } else {
                  ipcService.seek(sec);
                }
              }}
            />

            <NowPlayingWidget
              track={previewTrack}
              lyrics={previewLyrics}
              currentTimeMs={currentTimeMs}
              palette={previewPalette}
              spectrum={previewSpectrum}
              settings={localSettings}
              onUpdateSettings={next => commitSettings(next)}
              contained={true}
              isExpanded={islandPreviewExpanded}
              lyricsEditMode={lyricsEditMode}
              onToggleLyricsEditMode={onToggleLyricsEditMode}
              standbyEnabled={Boolean(localSettings.standbyModeEnabled)}
              onToggleStandby={() => {
                const next = !localSettings.standbyModeEnabled;
                update('standbyModeEnabled', next);
                if (next) setStudioTab('standby');
              }}
              onExpand={() => setIslandPreviewExpanded(true)}
              onCollapse={() => setIslandPreviewExpanded(false)}
              onOpenSettings={() => setOpenPopover('screen')}
              onPlayPause={handlePlayPause}
              onNext={() => {
                if (usingDemo) {
                  demoFreeLoopRef.current = false;
                  setDemoPosSec(0);
                } else {
                  ipcService.nextTrack();
                }
              }}
              onPrevious={() => {
                if (usingDemo) {
                  demoFreeLoopRef.current = false;
                  setDemoPosSec(0);
                } else {
                  ipcService.previousTrack();
                }
              }}
              onSeek={sec => {
                if (usingDemo) {
                  const clamped = Math.max(0, Math.min(DEMO_TRACK.duration, sec));
                  if (clamped >= 16.2) demoFreeLoopRef.current = true;
                  setDemoPosSec(clamped);
                } else {
                  ipcService.seek(sec);
                }
              }}
              onSeekDelta={delta => {
                if (usingDemo) {
                  setDemoPosSec(p => {
                    const next = Math.max(0, Math.min(previewTrack.duration, p + delta));
                    if (next >= 16.2) demoFreeLoopRef.current = true;
                    return next;
                  });
                } else {
                  ipcService.seekDelta(delta);
                }
              }}
              onVolumeChange={vol => ipcService.setVolume(vol)}
            />

            {/* Mini Demo Transport Overlay (shown when Now Playing Widget is set to None) */}
            {(localSettings.nowPlayingWidget ?? 'top_island') === 'none' && (
              <div className="absolute bottom-3 left-3 z-20">
                <LiquidGlassSurface
                  enabled={useLiquidGlass}
                  cornerRadius={999}
                  displacementScale={38}
                  blurAmount={0.12}
                  elasticity={0.08}
                  tintColor="rgba(12, 12, 18, 0.56)"
                  className={`rounded-full border border-white/15 shadow-lg ${useLiquidGlass ? '' : 'bg-black/60'}`}
                  contentClassName="w-full h-full flex items-center gap-2 px-3 py-1.5 text-xs"
                >
                  <button
                    onClick={handlePlayPause}
                    className="w-6 h-6 rounded-full flex items-center justify-center"
                    style={{ backgroundColor: previewPalette.accent, color: getContrastingInk(previewPalette.accent) }}
                    title="Play/Pause Preview"
                  >
                    {previewTrack.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                  <span className="font-semibold truncate max-w-[160px]">{previewTrack.title}</span>
                  <span className="text-white/55 truncate max-w-[120px]">{previewTrack.artist}</span>
                </LiquidGlassSurface>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Compact Style / Standby Design Tile Grid ── */}
      {studioTab === 'standby' ? (
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-6 gap-2 shrink-0">
          {STANDBY_DESIGNS.map(sd => {
            const active = (localSettings.standbyDesign ?? 'cover') === sd.id;
            const icon =
              sd.id === 'cover' ? (
                <ImageIcon className="w-4 h-4" />
              ) : sd.id === 'turntable' ? (
                <Disc3 className="w-4 h-4" />
              ) : sd.id === 'sleeve' ? (
                <Disc className="w-4 h-4" />
              ) : (
                <Columns2 className="w-4 h-4" />
              );
            return (
              <button
                key={sd.id}
                type="button"
                onClick={() => update('standbyDesign', sd.id)}
                className={`rounded-xl border px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                  active
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-[#14141C] border-white/10 text-white/70 hover:bg-white/10'
                }`}
              >
                <span style={active ? { color: palette.accent } : undefined}>{icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{sd.label}</div>
                  <div className="text-[10px] text-white/45 truncate">{sd.subtitle}</div>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => update('standbyShowClock', localSettings.standbyShowClock === false)}
            className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-left transition-colors ${
              localSettings.standbyShowClock !== false
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-[#14141C] border-white/10 text-white/60 hover:bg-white/10'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">StandBy Clock</div>
              <div className="text-[10px] text-white/45 truncate">
                {localSettings.standbyShowClock !== false ? 'Visible' : 'Hidden'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => update('standbyModeEnabled', !localSettings.standbyModeEnabled)}
            className={`rounded-xl border px-3 py-2 flex items-center justify-center gap-2 font-bold text-xs transition-colors ${
              localSettings.standbyModeEnabled
                ? 'bg-[#FF5500] border-[#FF5500] text-white shadow-lg'
                : 'bg-white/15 border-white/25 text-white hover:bg-white/25'
            }`}
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>{localSettings.standbyModeEnabled ? 'Exit Fullscreen' : 'Launch Standby'}</span>
          </button>
        </div>
      ) : (
        <div className="relative z-10 grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 shrink-0">
          {STYLE_CARDS.map(card => {
            const active = localSettings.style === card.id;
            const pinned = pinnedList.includes(card.id);
            return (
              <div
                key={card.id}
                className={`relative rounded-xl border p-2 flex flex-col items-center justify-between gap-1.5 transition-colors ${
                  active
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-[#14141C] border-white/10 text-white/70 hover:bg-white/10'
                }`}
              >
                <button
                  onClick={() => update('pinnedStyles', togglePinnedStyle(pinnedList, card.id) as LyricStyle[])}
                  title={pinned ? 'Unpin from System Tray' : 'Pin to System Tray'}
                  className={`absolute top-1.5 right-1.5 p-1 rounded-md transition-colors ${
                    pinned ? 'text-[#FF5500] bg-white/10' : 'text-white/30 hover:text-white/75'
                  }`}
                >
                  <Pin className="w-3 h-3" />
                </button>

                <button
                  onClick={() => update('style', card.id)}
                  className="w-full flex flex-col items-center justify-center pt-1 pb-0.5 gap-1"
                >
                  <span style={active ? { color: palette.accent } : undefined}>{card.icon}</span>
                  <span className="text-[11px] font-semibold truncate max-w-full">{card.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
