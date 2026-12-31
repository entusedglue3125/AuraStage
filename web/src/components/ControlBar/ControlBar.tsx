import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Clock,
  Columns2,
  Disc,
  Disc3,
  Download,
  Eye,
  Gem,
  GitBranch,
  Image as ImageIcon,
  Layers,
  MessageCircle,
  Mic2,
  MicOff,
  Monitor,
  Move,
  Power,
  Radar,
  RotateCcw,
  Sliders,
  Sparkles,
  Sticker,
  Terminal as TermIcon,
  Type,
} from 'lucide-react';
import { motionSync } from '../../services/motionSync';
import { ipcService } from '../../services/ipc';
import type { KaraokeStatus } from '../../services/notchApi';
import {
  detectHostPlatform,
  getAudioSubsystemLabel,
  getKaraokeUnsupportedNotice,
} from '../../services/platform';
import { CURATED_FONTS, clampTextScalePct, getContrastingInk } from '../../services/typography';
import { BrowserSyncPanel } from '../Chrome/BrowserSyncPanel';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';
import {
  BackgroundMode,
  BrowserLinkStatus,
  ColorPalette,
  ColorPreset,
  DisplayInfo,
  LyricStyle,
  MonitorSelectionMode,
  NowPlayingWidgetStyle,
  StandbyDesign,
  AuraStageMotionSettings,
  UpdateState,
} from '../../types/aurastage';

interface ControlBarProps {
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  onUpdateSettings: (newSettings: AuraStageMotionSettings) => void;
  isOpen: boolean;
  onClose: () => void;
  onExited?: () => void;
  lyricsEditMode?: boolean;
  onToggleLyricsEditMode?: () => void;
  isStandaloneWindow?: boolean;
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
  onRecoverKaraoke?: () => void;
  browserStatus?: BrowserLinkStatus | null;
  onBrowserStatusChange?: (next: BrowserLinkStatus) => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  settings,
  palette,
  onUpdateSettings,
  isOpen,
  onClose,
  onExited,
  lyricsEditMode = false,
  onToggleLyricsEditMode,
  isStandaloneWindow = false,
  karaokeStatus = null,
  onToggleKaraoke,
  onUpdateKaraoke,
  onInstallKaraokeAi,
  onRecoverKaraoke,
  browserStatus = null,
  onBrowserStatusChange,
}) => {
  const [localSettings, setLocalSettings] = useState<AuraStageMotionSettings>({ ...settings });
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [isDragging, setIsDragging] = useState(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const throttleTimer = useRef<number | null>(null);
  const exitTimer = useRef<number | null>(null);
  const pendingUpdateRef = useRef<AuraStageMotionSettings | null>(null);
  const lastDragTsRef = useRef<number>(0);
  const onUpdateSettingsRef = useRef(onUpdateSettings);
  onUpdateSettingsRef.current = onUpdateSettings;
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  const accentInk = getContrastingInk(palette.accent);

  useEffect(() => {
    if (!isOpen) return;
    ipcService.getDisplays().then(setDisplays).catch(() => {});
    let active = true;
    const poll = () => {
      ipcService.getUpdateStatus().then(st => {
        if (active && st) setUpdateState(st);
      }).catch(() => {});
    };
    poll();
    const t = window.setInterval(poll, 1200);
    return () => {
      active = false;
      window.clearInterval(t);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (throttleTimer.current !== null) {
        window.clearTimeout(throttleTimer.current);
        throttleTimer.current = null;
        if (pendingUpdateRef.current) {
          onUpdateSettingsRef.current(pendingUpdateRef.current);
          pendingUpdateRef.current = null;
        }
      }
    };
  }, []);

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isStandaloneWindow || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;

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
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);
  };

  // Sync incoming external settings to local state (skip during active slider drag)
  useEffect(() => {
    if (Date.now() - lastDragTsRef.current < 320) return;
    setLocalSettings(settings);
  }, [settings]);

  // Spring enter/exit animation lifecycle (cubic-bezier(0.16, 1, 0.3, 1))
  // Only depends on `isOpen` so high-frequency playback/spectrum updates in App never cancel exitTimer.
  useEffect(() => {
    if (exitTimer.current !== null) {
      window.clearTimeout(exitTimer.current);
      exitTimer.current = null;
    }

    let rafId: number | null = null;
    if (isOpen) {
      setIsRendered(true);
      rafId = window.requestAnimationFrame(() => {
        setIsVisible(true);
      });
    } else {
      dragCleanupRef.current?.();
      setIsDragging(false);
      setIsVisible(false);
      exitTimer.current = window.setTimeout(() => {
        exitTimer.current = null;
        setIsRendered(false);
        onExitedRef.current?.();
      }, 300);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (exitTimer.current !== null) {
        window.clearTimeout(exitTimer.current);
        exitTimer.current = null;
      }
    };
  }, [isOpen]);

  const handleRequestClose = () => {
    if (throttleTimer.current !== null) {
      window.clearTimeout(throttleTimer.current);
      throttleTimer.current = null;
      if (pendingUpdateRef.current) {
        onUpdateSettingsRef.current(pendingUpdateRef.current);
        pendingUpdateRef.current = null;
      }
    }
    onClose();
  };

  const update = <K extends keyof AuraStageMotionSettings>(key: K, val: AuraStageMotionSettings[K]) => {
    const updated = { ...localSettings, [key]: val };
    setLocalSettings(updated);

    // Broadcast instantaneously to view=background via BroadcastChannel (< 1ms)
    motionSync.broadcastSettings(updated);

    // Throttle continuous physics/lighting sliders & color pickers to prevent
    // concurrent disk write races and slider thumb snap-back mid-drag.
    const throttledKeys: ReadonlyArray<keyof AuraStageMotionSettings> = [
      'scatter',
      'lean',
      'edgeThickness',
      'edgeBlur',
      'edgeBrightness',
      'edgeColor1',
      'edgeColor2',
      'textScalePct',
      'lyricColor',
      'highlightColor',
      'secondaryColor',
    ];
    if (throttledKeys.includes(key)) {
      lastDragTsRef.current = Date.now();
      // Picking a custom lyric/highlight/secondary color automatically activates custom colors mode
      const finalUpdated =
        (key === 'lyricColor' || key === 'highlightColor' || key === 'secondaryColor')
          ? { ...updated, matchAlbumCover: false }
          : updated;
      if (finalUpdated !== updated) {
        setLocalSettings(finalUpdated);
        motionSync.broadcastSettings(finalUpdated);
      }
      if (throttleTimer.current !== null) {
        window.clearTimeout(throttleTimer.current);
      }
      pendingUpdateRef.current = finalUpdated;
      throttleTimer.current = window.setTimeout(() => {
        pendingUpdateRef.current = null;
        onUpdateSettingsRef.current(finalUpdated);
        throttleTimer.current = null;
      }, 45);
    } else {
      onUpdateSettingsRef.current(updated);
    }
  };

  const styles: { id: LyricStyle; label: string; icon: React.ReactNode }[] = [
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

  const backgrounds: { id: BackgroundMode; label: string }[] = [
    { id: 'aura', label: 'Aura Fluid' },
    { id: 'album', label: 'Album Vignette' },
    { id: 'black', label: 'Black #050505' },
    { id: 'white', label: 'Pure White' },
  ];

  const presets: { id: ColorPreset; label: string; color: string }[] = [
    { id: 'album', label: 'Album Palette', color: palette.accent },
    { id: 'orange', label: 'Verse Orange', color: '#FF5500' },
    { id: 'monochrome', label: 'Monochrome', color: '#FFFFFF' },
    { id: 'neon', label: 'Neon Cyan', color: '#00F0FF' },
    { id: 'sunset', label: 'Sunset Coral', color: '#FF3366' },
  ];

  const widgetOptions: { id: NowPlayingWidgetStyle; label: string }[] = [
    { id: 'none', label: 'None' },
    { id: 'minimal_pill', label: 'Minimal Pill' },
    { id: 'vinyl_corner', label: 'Vinyl Corner' },
    { id: 'top_island', label: 'Dynamic Island' },
  ];

  const standbyDesigns: { id: StandbyDesign; label: string; icon: React.ReactNode }[] = [
    { id: 'cover', label: 'Big Cover', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'turntable', label: 'Turntable', icon: <Disc3 className="w-3.5 h-3.5" /> },
    { id: 'sleeve', label: 'Vinyl Sleeve', icon: <Disc className="w-3.5 h-3.5" /> },
    { id: 'split', label: 'Cover & Lyrics', icon: <Columns2 className="w-3.5 h-3.5" /> },
  ];

  if (!isRendered) return null;
  const hostPlatform = detectHostPlatform();
  const audioSubsystemLabel = getAudioSubsystemLabel(hostPlatform);
  const useLiquidGlass = localSettings.islandLook !== 'black';
  const karaokeProfile: 'cpu' | 'gpu' = karaokeStatus?.profile ?? localSettings.karaokeProfile ?? 'cpu';
  const karaokeGpuAvailable = Boolean(karaokeStatus?.gpuAvailable);
  const karaokeCpuInstalled = karaokeStatus?.cpuInstalled ?? karaokeStatus?.aiInstalled ?? true;
  const karaokeGpuInstalled = Boolean(karaokeStatus?.gpuInstalled);
  const karaokeInstalling = karaokeStatus?.installState?.status === 'installing';
  const karaokeSupported = karaokeStatus ? karaokeStatus.supported : hostPlatform === 'linux';
  const karaokeUnsupportedMsg = karaokeStatus?.error || getKaraokeUnsupportedNotice(hostPlatform);
  const karaokeMemoryMb =
    typeof karaokeStatus?.memoryMb === 'number' &&
    Number.isFinite(karaokeStatus.memoryMb) &&
    karaokeStatus.memoryMb > 0
      ? Math.round(karaokeStatus.memoryMb)
      : null;
  const karaokePeakMemoryMb =
    typeof karaokeStatus?.peakMemoryMb === 'number' &&
    Number.isFinite(karaokeStatus.peakMemoryMb) &&
    karaokeStatus.peakMemoryMb > 0
      ? Math.round(karaokeStatus.peakMemoryMb)
      : null;
  const karaokeProfileLabel = karaokeProfile === 'gpu' ? 'Studio AI · GPU' : 'Studio AI · CPU';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verse Settings & Styles"
      onClick={handleRequestClose}
      className={`fixed inset-0 z-[120] isolate flex items-center justify-center p-2.5 sm:p-3 bg-transparent select-none transition-opacity duration-[160ms] ease-out ${
        isVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <LiquidGlassSurface
        enabled={useLiquidGlass}
        variant={isStandaloneWindow ? 'standalone' : 'stage'}
        glassStyle="liquid"
        cornerRadius={24}
        displacementScale={52}
        displacementPx={26}
        ior={1.70}
        profileN={3.8}
        maxZ={24}
        rimWidth={3.2}
        shininess={30}
        lightAngleDeg={315}
        aoIntensity={0.09}
        aoRadius={16}
        contrast={1.06}
        sheenIntensity={0.11}
        scrimTopAlpha={0.08}
        scrimBottomAlpha={0.44}
        blurAmount={0.52}
        saturation={168}
        aberrationIntensity={1.6}
        elasticity={0.03}
        mode="prominent"
        tintStrength={0.10}
        backdropBrightness={-0.18}
        isDragging={isDragging}
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-[500px] h-[590px] max-h-[calc(100vh-20px)] rounded-3xl ${
          useLiquidGlass ? '' : 'bg-[#121218] border border-white/15'
        } shadow-2xl text-white overflow-hidden transform transition-[opacity,transform] duration-[300ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isVisible
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-[0.92] translate-y-3'
        }`}
        contentClassName={`w-full h-full flex flex-col ${useLiquidGlass ? 'bg-[#0a0c12]/22' : ''}`}
        style={{
          boxShadow: useLiquidGlass
            ? `0 25px 60px rgba(0,0,0,0.68), 0 0 28px ${palette.accent}20`
            : `0 25px 60px rgba(0,0,0,0.85), 0 0 30px ${palette.accent}22`,
          willChange: isVisible ? 'auto' : 'opacity, transform',
        }}
      >
        {/* Header - Pinned at top (drag handle in standalone mode) */}
        <div
          onMouseDown={handleHeaderMouseDown}
          className={`flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0 ${
            useLiquidGlass ? 'bg-white/[0.04]' : 'bg-[#121218]'
          } ${isStandaloneWindow ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
        >
          <div className="flex items-center space-x-2">
            <Sliders className="w-4 h-4" style={{ color: palette.accent }} />
            <h2 className="text-sm font-bold tracking-tight">Verse Settings & Styles</h2>
          </div>
          <button
            type="button"
            aria-label="Close Settings"
            onClick={handleRequestClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs text-white/70 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body - Optimized padding and spacing */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 space-y-3.5 modal-scrollbar">
          {/* Section 1: Lyric Style (12 Signature Styles) */}
          <div className="flex flex-col space-y-1.5">
            <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
              Kinetic Lyrics Style
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {styles.map(s => {
                const active = localSettings.style === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => update('style', s.id)}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                      active
                        ? 'bg-white/20 text-white font-bold border border-white/30 scale-[1.02]'
                        : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
                    }`}
                    style={active ? { color: palette.accent } : undefined}
                  >
                    <span className="mb-1">{s.icon}</span>
                    <span className="text-[10px] truncate">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Big Words Scatter & Lean Physics Sliders */}
          {localSettings.style === 'big_words' && (
            <div className="grid grid-cols-2 gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="flex flex-col space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-white/60 font-medium text-[11px]">Scatter</span>
                  <span className="font-mono text-white/80 text-[11px]">{localSettings.scatter}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={localSettings.scatter}
                  onChange={e => update('scatter', parseInt(e.target.value, 10))}
                  className="w-full accent-[#FF5500] cursor-pointer h-1.5"
                />
              </div>

              <div className="flex flex-col space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-white/60 font-medium text-[11px]">Lean Angle</span>
                  <span className="font-mono text-white/80 text-[11px]">{localSettings.lean}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={localSettings.lean}
                  onChange={e => update('lean', parseInt(e.target.value, 10))}
                  className="w-full accent-[#FF5500] cursor-pointer h-1.5"
                />
              </div>
            </div>
          )}

          {/* Section 3: Background Mode */}
          <div className="flex flex-col space-y-1.5">
            <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
              Background Mode
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {backgrounds.map(b => {
                const active = localSettings.background === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => update('background', b.id)}
                    className={`py-1.5 px-1.5 rounded-xl text-xs font-medium text-center transition-all ${
                      active
                        ? 'bg-white/20 text-white font-bold border border-white/30'
                        : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white'
                    }`}
                    style={active ? { color: palette.accent } : undefined}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 4: Color Presets */}
          <div className="flex flex-col space-y-1.5">
            <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
              Color Palette Preset
            </label>
            <div className="flex flex-wrap gap-1.5">
              {presets.map(p => {
                const active = localSettings.colorPreset === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => update('colorPreset', p.id)}
                    className={`flex items-center space-x-1.5 py-1 px-2.5 rounded-full text-xs font-medium transition-all ${
                      active
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/50 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="text-[11px]">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 4b: Typography, Text Size & Independent Lyric Colors (Phase 4) */}
          <div className="flex flex-col space-y-2.5 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
                Typography &amp; Colors
              </label>
              <button
                onClick={() => update('matchAlbumCover', localSettings.matchAlbumCover === false)}
                className="flex items-center gap-1.5 text-[11px] font-medium text-white/80"
              >
                <span>Match Album Cover</span>
                <span
                  className={`w-8 h-4 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.matchAlbumCover !== false ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white shadow" />
                </span>
              </button>
            </div>

            {/* 7 Curated Typefaces */}
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1">
              {CURATED_FONTS.map(f => {
                const active = (localSettings.fontFamily || 'sf_sans') === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => update('fontFamily', f.id)}
                    title={f.label}
                    className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-colors ${
                      active
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="text-sm font-bold leading-tight" style={{ fontFamily: f.stack }}>
                      {f.sample}
                    </span>
                    <span className="text-[9px] truncate max-w-full mt-0.5">{f.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>

            {/* Single Text Size (%) Slider + Reset */}
            <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/10">
              <div className="flex-1 flex flex-col space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-white/60">
                  <span>TEXT SIZE</span>
                  <span className="font-mono text-white/85">
                    {clampTextScalePct(localSettings.textScalePct)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Text Size"
                  min={60}
                  max={160}
                  step={2}
                  value={clampTextScalePct(localSettings.textScalePct)}
                  onChange={e => update('textScalePct', Number(e.target.value))}
                  className="w-full accent-[#FF5500] cursor-pointer"
                />
              </div>
              <button
                onClick={() => update('textScalePct', 100)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white/80 shrink-0 transition-colors"
              >
                Reset
              </button>
            </div>

            {/* Independent Lyric / Highlight / Secondary Color Wells */}
            <div
              className={`grid grid-cols-3 gap-2 transition-opacity ${
                localSettings.style === 'bubble' || localSettings.matchAlbumCover !== false
                  ? 'opacity-55'
                  : 'opacity-100'
              }`}
              title={
                localSettings.style === 'bubble'
                  ? 'Messages uses its native iOS bubble palette'
                  : localSettings.matchAlbumCover !== false
                  ? 'Pick any custom color to override album colors'
                  : 'Custom lyric colors active'
              }
            >
              <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/80 cursor-pointer">
                <span className="truncate">Lyric Text</span>
                <input
                  type="color"
                  aria-label="Lyric Text Color"
                  value={localSettings.lyricColor || '#FFFFFF'}
                  onChange={e => update('lyricColor', e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0 shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/80 cursor-pointer">
                <span className="truncate">Highlight</span>
                <input
                  type="color"
                  aria-label="Highlight Color"
                  value={localSettings.highlightColor || '#FF5500'}
                  onChange={e => update('highlightColor', e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0 shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/80 cursor-pointer">
                <span className="truncate">Secondary</span>
                <input
                  type="color"
                  aria-label="Secondary Text Color"
                  value={localSettings.secondaryColor || '#B8C4D4'}
                  onChange={e => update('secondaryColor', e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0 shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Section 5: Decoupled Overlays, Monitors & Power */}
          <div className="flex flex-col space-y-2 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
              Desktop Overlays &amp; Power
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Desktop Lyrics</span>
                <button
                  onClick={() => update('lyricsOverlayEnabled', !localSettings.lyricsOverlayEnabled)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.lyricsOverlayEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Lumn Edge Glow</span>
                <button
                  onClick={() => {
                    const next = !localSettings.edgeGlowEnabled;
                    const nextMode = next
                      ? (localSettings.edgeGlowMode && localSettings.edgeGlowMode !== 'off' ? localSettings.edgeGlowMode : 'music_sync')
                      : 'off';
                    const updated: AuraStageMotionSettings = {
                      ...localSettings,
                      edgeGlowEnabled: next,
                      beatGlowEnabled: next,
                      edgeGlowMode: nextMode,
                    };
                    setLocalSettings(updated);
                    motionSync.broadcastSettings(updated);
                    onUpdateSettings(updated);
                  }}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.edgeGlowEnabled && localSettings.edgeGlowMode !== 'off'
                      ? 'bg-[#FF5500] justify-end'
                      : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Stage Wallpaper</span>
                <button
                  onClick={() => update('stageModeEnabled', !localSettings.stageModeEnabled)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.stageModeEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Keep Screen Awake</span>
                <button
                  onClick={() => update('keepScreenAwake', !localSettings.keepScreenAwake)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.keepScreenAwake ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
            </div>

            {onToggleLyricsEditMode && (
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  onClick={onToggleLyricsEditMode}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    lyricsEditMode
                      ? 'bg-[#FF5500] border-[#FF5500] text-white shadow'
                      : 'bg-white/5 border-white/15 text-white/85 hover:bg-white/10'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>{lyricsEditMode ? 'Done Moving / Resizing Lyrics' : 'Move & Resize Lyrics Box'}</span>
                </button>
                <button
                  onClick={() => ipcService.snapLyricsFullscreen()}
                  title="Reset Lyrics Box to Fullscreen"
                  className="px-2.5 py-2 rounded-xl text-xs font-medium bg-white/5 border border-white/15 text-white/75 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            )}

            <div className="flex flex-col space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Monitors</span>
                <div className="flex space-x-1">
                  {(['all', 'primary', 'custom'] as MonitorSelectionMode[]).map(mode => (
                    <button
                      key={mode}
                      onClick={() => {
                        const updated: AuraStageMotionSettings = {
                          ...localSettings,
                          monitorSelection: mode,
                          enabledMonitors:
                            mode === 'custom' && localSettings.enabledMonitors.length === 0
                              ? displays.map(d => d.name)
                              : localSettings.enabledMonitors,
                        };
                        setLocalSettings(updated);
                        motionSync.broadcastSettings(updated);
                        onUpdateSettings(updated);
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold capitalize ${
                        localSettings.monitorSelection === mode
                          ? 'bg-white/20 text-white border border-white/30'
                          : 'bg-white/5 text-white/50 hover:text-white'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
              {localSettings.monitorSelection === 'custom' && (
                displays.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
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
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            checked
                              ? 'bg-white/20 text-white border-white/35'
                              : 'bg-white/5 text-white/45 border-white/10'
                          }`}
                        >
                          {d.name}{d.primary ? ' (Primary)' : ''}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[10px] text-white/45">
                    No display list reported in browser mode. Use All or Primary, or open via native Verse host.
                  </p>
                )
              )}
            </div>
          </div>

          {/* Section 5a: Standby Mode (Lumn Album Stage) */}
          <div className="flex flex-col space-y-2 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                <label className="text-[10px] font-semibold text-white/60 uppercase tracking-wider">
                  Standby Mode (Album Stage)
                </label>
              </div>
              <button
                onClick={() => update('standbyModeEnabled', !localSettings.standbyModeEnabled)}
                className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                  localSettings.standbyModeEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {standbyDesigns.map(sd => {
                const active = (localSettings.standbyDesign ?? 'cover') === sd.id;
                return (
                  <button
                    key={sd.id}
                    onClick={() => update('standbyDesign', sd.id)}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                      active
                        ? 'bg-white/20 text-white font-bold border border-white/30'
                        : 'bg-white/5 text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                    style={active ? { color: palette.accent } : undefined}
                  >
                    <span className="mb-1">{sd.icon}</span>
                    <span className="text-[10px] truncate max-w-full">{sd.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-white/60" />
                <span className="text-xs font-medium text-white/80">Show StandBy Clock</span>
              </div>
              <button
                onClick={() => update('standbyShowClock', localSettings.standbyShowClock === false)}
                className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                  localSettings.standbyShowClock !== false ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
              </button>
            </div>
          </div>

          {/* Section 5a-2: Karaoke Mode (Studio AI Vocal Remover) */}
          <div className="flex flex-col space-y-2 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {karaokeStatus?.enabled ? (
                  <MicOff className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                ) : (
                  <Mic2 className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                )}
                <label className="text-[10px] font-semibold text-white/60 uppercase tracking-wider">
                  Karaoke Mode (Vocal Remover)
                </label>
              </div>
              {karaokeSupported ? (
                <button
                  type="button"
                  aria-label="Toggle Karaoke Mode"
                  aria-pressed={Boolean(karaokeStatus?.enabled)}
                  onClick={() => onToggleKaraoke?.()}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    karaokeStatus?.enabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/10 text-[9.5px] font-semibold text-white/60 shrink-0">
                  Linux Only
                </span>
              )}
            </div>

            {!karaokeSupported ? (
              <p className="text-[10.5px] text-white/55 leading-relaxed">
                {karaokeUnsupportedMsg}
              </p>
            ) : (
              <>
            <div className="grid grid-cols-2 gap-2">
              {([
                {
                  id: 'cpu' as const,
                  title: 'CPU (Low RAM)',
                  subtitle: 'No GPU · <1 GB RAM',
                  installed: karaokeCpuInstalled,
                  available: true,
                },
                {
                  id: 'gpu' as const,
                  title: 'GPU (NVIDIA HQ)',
                  subtitle: karaokeGpuAvailable ? 'CUDA · Max quality' : 'Requires NVIDIA GPU',
                  installed: karaokeGpuInstalled,
                  available: karaokeGpuAvailable,
                },
              ]).map(opt => {
                const active = karaokeProfile === opt.id && opt.available;
                const disabled = !opt.available || (!karaokeSupported && !opt.installed);
                return (
                  <div
                    key={opt.id}
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    aria-disabled={disabled}
                    aria-pressed={active}
                    onClick={() => {
                      if (disabled) return;
                      if (!opt.installed) {
                        if (!karaokeInstalling && karaokeSupported) {
                          onInstallKaraokeAi?.(opt.id);
                        }
                        return;
                      }
                      update('karaokeProfile', opt.id);
                      onUpdateKaraoke?.({ profile: opt.id });
                    }}
                    onKeyDown={e => {
                      if (disabled || (e.key !== 'Enter' && e.key !== ' ')) return;
                      e.preventDefault();
                      if (!opt.installed) {
                        if (!karaokeInstalling && karaokeSupported) {
                          onInstallKaraokeAi?.(opt.id);
                        }
                        return;
                      }
                      update('karaokeProfile', opt.id);
                      onUpdateKaraoke?.({ profile: opt.id });
                    }}
                    className={`flex flex-col justify-between gap-1.5 px-2.5 py-2 rounded-xl border transition-colors ${
                      !opt.available
                        ? 'bg-white/[0.03] border-white/10 opacity-50 cursor-not-allowed'
                        : active
                        ? 'bg-white/15 border-white/30 cursor-pointer'
                        : 'bg-white/5 border-white/10 hover:bg-white/10 cursor-pointer'
                    }`}
                    style={active ? { borderColor: `${palette.accent}80`, backgroundColor: `${palette.accent}1f` } : undefined}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-white truncate">{opt.title}</span>
                      {!opt.available ? (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-white/10 text-white/50 shrink-0">
                          Unavailable
                        </span>
                      ) : !opt.installed ? (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onInstallKaraokeAi?.(opt.id);
                          }}
                          disabled={karaokeInstalling || !karaokeSupported}
                          className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-white/20 hover:bg-white/30 text-white disabled:opacity-50 shrink-0 transition-colors"
                        >
                          {karaokeInstalling
                            ? `${karaokeStatus?.installState?.progressPct ?? 0}%`
                            : 'Install'}
                        </button>
                      ) : (
                        <span
                          className="px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0"
                          style={
                            active
                              ? { backgroundColor: `${palette.accent}33`, color: palette.accent }
                              : { backgroundColor: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.75)' }
                          }
                        >
                          {active ? 'Selected' : 'Ready'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[9.5px] text-white/55">
                      <span className="truncate">{opt.subtitle}</span>
                      {opt.id === 'cpu' && (
                        <span className="text-[8.5px] font-semibold text-white/45 shrink-0">Default</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {karaokeStatus?.installState?.status === 'installing' && (
              <div className="space-y-1 px-0.5">
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full origin-left rounded-full transition-transform duration-200"
                    style={{
                      transform: `scaleX(${Math.max(0.05, (karaokeStatus.installState.progressPct || 0) / 100)})`,
                      backgroundColor: palette.accent,
                    }}
                  />
                </div>
                <p className="text-[9.5px] text-white/55">{karaokeStatus.installState.message}</p>
              </div>
            )}

            <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
              <div className="flex-1 flex flex-col space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-white/60">
                  <span>VOCAL VOLUME</span>
                  <span className="font-mono tabular-nums text-white/85">
                    {karaokeStatus?.vocalLevel ?? localSettings.karaokeVocalLevel ?? 0}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Karaoke Vocal Volume"
                  min={0}
                  max={100}
                  step={1}
                  value={karaokeStatus?.vocalLevel ?? localSettings.karaokeVocalLevel ?? 0}
                  onChange={e => {
                    const val = Number(e.target.value);
                    update('karaokeVocalLevel', val);
                    onUpdateKaraoke?.({ vocalLevel: val });
                  }}
                  className="w-full accent-[#FF5500] cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  update('karaokeVocalLevel', 0);
                  onUpdateKaraoke?.({ vocalLevel: 0 });
                }}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white/80 shrink-0"
              >
                Mute
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-1">
                {([
                  { id: 'active_player', label: 'Active Player' },
                  { id: 'all_media', label: 'All Media' },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      update('karaokeTargetScope', opt.id);
                      onUpdateKaraoke?.({ targetScope: opt.id });
                    }}
                    className={`px-2 py-1 rounded-lg font-semibold border transition-colors ${
                      (localSettings.karaokeTargetScope ?? 'active_player') === opt.id
                        ? 'bg-white/20 border-white/30 text-white'
                        : 'bg-white/5 border-white/10 text-white/55 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {onRecoverKaraoke && (
                <button
                  type="button"
                  onClick={() => onRecoverKaraoke()}
                  className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-white/75 hover:text-white font-semibold"
                  title="Restore all PipeWire audio streams back to default hardware output"
                >
                  Reset Audio Routing
                </button>
              )}
            </div>

            <p className="text-[10px] text-white/45 leading-snug tabular-nums">
              {karaokeStatus?.error
                ? karaokeStatus.error
                : karaokeStatus?.enabled && (karaokeStatus.warmingUp || !karaokeStatus.aiProvider)
                ? `Warming up ${karaokeProfileLabel}… audio passes through cleanly until ready.`
                : karaokeStatus?.enabled
                ? `Active (${karaokeProfileLabel}${karaokeStatus.latencyMs > 0 ? ` · ~${karaokeStatus.latencyMs}ms` : ''}${karaokeMemoryMb !== null ? ` · ${karaokeMemoryMb} MB RAM` : ''}${karaokePeakMemoryMb !== null ? ` · peak ${karaokePeakMemoryMb} MB` : ''})${karaokeStatus.routedStreams.length ? ` · Routing ${karaokeStatus.routedStreams.map(s => s.name).join(', ')}` : ' · Waiting for playback stream'}${karaokeStatus.targetSink ? ` → ${karaokeStatus.targetSink}` : ''}`
                : 'Uses a process-bound PipeWire virtual sink — never modifies your default speakers. Shortcut: K.'}
            </p>
              </>
            )}
          </div>

          {/* Section 5b: Lumn Edge Glow Controls (Phase 2) */}
          <div className="flex flex-col space-y-2.5 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
                Lumn Edge Lighting
              </label>
              <div className="flex space-x-1">
                {(['1_color', '2_colors'] as const).map(gm => (
                  <button
                    key={gm}
                    onClick={() => update('edgeGradientMode', gm)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                      (localSettings.edgeGradientMode ?? '2_colors') === gm
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/50 hover:text-white'
                    }`}
                  >
                    {gm === '1_color' ? '1 Color' : '2 Colors'}
                  </button>
                ))}
              </div>
            </div>

            {/* Animation Mode */}
            <div className="grid grid-cols-4 gap-1.5">
              {([
                { id: 'music_sync', label: 'Music Sync' },
                { id: 'default', label: 'Default' },
                { id: 'idle', label: 'Idle' },
                { id: 'off', label: 'Off' },
              ] as const).map(am => {
                const active = (localSettings.edgeGlowMode ?? 'music_sync') === am.id;
                return (
                  <button
                    key={am.id}
                    onClick={() => {
                      const enabled = am.id !== 'off';
                      const updated: AuraStageMotionSettings = {
                        ...localSettings,
                        edgeGlowMode: am.id,
                        edgeGlowEnabled: enabled,
                        beatGlowEnabled: enabled,
                      };
                      setLocalSettings(updated);
                      motionSync.broadcastSettings(updated);
                      onUpdateSettings(updated);
                    }}
                    className={`py-1.5 px-1.5 rounded-xl text-[11px] font-semibold transition-all ${
                      active
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {am.label}
                  </button>
                );
              })}
            </div>

            {/* Thickness, Glow Spill / Blur, Brightness */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="flex flex-col space-y-1 p-2 rounded-xl bg-white/5 border border-white/10">
                <div className="flex justify-between items-center text-[10px] font-semibold text-white/60">
                  <span>THICKNESS</span>
                  <span className="font-mono text-white/80">{localSettings.edgeThickness ?? 40}px</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={96}
                  value={localSettings.edgeThickness ?? 40}
                  onChange={e => update('edgeThickness', Number(e.target.value))}
                  className="w-full accent-[#FF5500] cursor-pointer"
                />
              </div>

              <div className="flex flex-col space-y-1 p-2 rounded-xl bg-white/5 border border-white/10">
                <div className="flex justify-between items-center text-[10px] font-semibold text-white/60">
                  <span>GLOW BLUR</span>
                  <span className="font-mono text-white/80">{localSettings.edgeBlur ?? 65}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={localSettings.edgeBlur ?? 65}
                  onChange={e => update('edgeBlur', Number(e.target.value))}
                  className="w-full accent-[#FF5500] cursor-pointer"
                />
              </div>

              <div className="flex flex-col space-y-1 p-2 rounded-xl bg-white/5 border border-white/10">
                <div className="flex justify-between items-center text-[10px] font-semibold text-white/60">
                  <span>BRIGHTNESS</span>
                  <span className="font-mono text-white/80">{localSettings.edgeBrightness ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={localSettings.edgeBrightness ?? 100}
                  onChange={e => update('edgeBrightness', Number(e.target.value))}
                  className="w-full accent-[#FF5500] cursor-pointer"
                />
              </div>
            </div>

            {/* Color Override + Fullscreen Suppression */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Override Colors</span>
                <div className="flex items-center space-x-1.5 shrink-0">
                  {localSettings.edgeOverrideColors && (
                    <>
                      <input
                        type="color"
                        aria-label="Edge Primary Color"
                        value={localSettings.edgeColor1 || '#FF5500'}
                        onChange={e => update('edgeColor1', e.target.value)}
                        className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                      />
                      {(localSettings.edgeGradientMode ?? '2_colors') !== '1_color' && (
                        <input
                          type="color"
                          aria-label="Edge Secondary Color"
                          value={localSettings.edgeColor2 || '#00F0FF'}
                          onChange={e => update('edgeColor2', e.target.value)}
                          className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                        />
                      )}
                    </>
                  )}
                  <button
                    onClick={() => update('edgeOverrideColors', !localSettings.edgeOverrideColors)}
                    className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                      localSettings.edgeOverrideColors ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/5 border border-white/10">
                <span className="text-xs font-medium text-white/80 truncate">Over Fullscreen Apps</span>
                <button
                  onClick={() => update('edgeShowOverFullscreen', !localSettings.edgeShowOverFullscreen)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.edgeShowOverFullscreen ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
            </div>
          </div>

          {/* Unified Now Playing Chrome Selector */}
          <div className="flex flex-col space-y-1.5 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">
              Now Playing Widget
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {widgetOptions.map(w => {
                const active = (localSettings.nowPlayingWidget ?? 'top_island') === w.id;
                return (
                  <button
                    key={w.id}
                    onClick={() => update('nowPlayingWidget', w.id)}
                    className={`py-1.5 px-1.5 rounded-xl text-[11px] font-semibold transition-all ${
                      active
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/5 text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 6: Island Appearance & Weather Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* Island Shape */}
            <div className="flex flex-col space-y-1 p-2 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Island Shape</span>
              <div className="flex space-x-1">
                {(['classic', 'floating'] as const).map(shape => (
                  <button
                    key={shape}
                    onClick={() => update('islandShape', shape)}
                    className={`flex-1 py-1 px-1 rounded-lg text-[11px] font-medium transition-all ${
                      localSettings.islandShape === shape
                        ? 'bg-white/20 text-white border border-white/30 font-bold'
                        : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {shape === 'classic' ? 'Notch' : 'Pill'}
                  </button>
                ))}
              </div>
            </div>

            {/* Island Look */}
            <div className="flex flex-col space-y-1 p-2 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Island Look</span>
              <div className="flex space-x-1">
                {(['glass', 'black'] as const).map(look => (
                  <button
                    key={look}
                    onClick={() => update('islandLook', look)}
                    className={`flex-1 py-1 px-1 rounded-lg text-[11px] font-medium capitalize transition-all ${
                      localSettings.islandLook === look
                        ? 'bg-white/20 text-white border border-white/30 font-bold'
                        : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {look}
                  </button>
                ))}
              </div>
            </div>

            {/* Weather & Performance Toggles */}
            <div className="flex flex-col justify-between p-2 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
              <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Weather & GPU</span>
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[11px] text-white/70">Weather Tab</span>
                <button
                  onClick={() => update('weatherEnabled', !localSettings.weatherEnabled)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.weatherEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-white/70" title="Disable heavy SVG glass distortion filters on low-end GPUs or VMs">Reduce Glass</span>
                <button
                  onClick={() => update('reduceMotion', !localSettings.reduceMotion)}
                  className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.reduceMotion ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
            </div>
          </div>

          {/* Notch Hub Preferences (L4-NotchBar Features) */}
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-white/85">Notch Hub Preferences</p>
              <span className="text-[10px] text-white/45">Triple-click closed notch for Focus</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[10.5px]">
              <button
                type="button"
                onClick={() => update('notchFocusMode', !localSettings.notchFocusMode)}
                className={`px-2.5 py-1.5 rounded-xl border text-left font-medium transition-colors ${
                  localSettings.notchFocusMode
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                }`}
              >
                Focus Mode: {localSettings.notchFocusMode ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  update('notchFocusLook', localSettings.notchFocusLook === 'fade' ? 'thin_line' : 'fade')
                }
                className="px-2.5 py-1.5 rounded-xl border bg-white/5 border-white/10 text-white/80 hover:text-white text-left font-medium"
              >
                Focus Look: {localSettings.notchFocusLook === 'fade' ? 'Fade' : 'Thin Line'}
              </button>
              <button
                type="button"
                onClick={() => update('notchPresentationMode', !localSettings.notchPresentationMode)}
                className={`px-2.5 py-1.5 rounded-xl border text-left font-medium transition-colors ${
                  localSettings.notchPresentationMode
                    ? 'bg-amber-400/20 border-amber-400/40 text-amber-200'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                }`}
              >
                Presentation: {localSettings.notchPresentationMode ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => update('notchPrivacyDots', localSettings.notchPrivacyDots === false)}
                className={`px-2.5 py-1.5 rounded-xl border text-left font-medium transition-colors ${
                  localSettings.notchPrivacyDots !== false
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                }`}
              >
                Privacy Dots: {localSettings.notchPrivacyDots !== false ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  update('notchClockFormat', localSettings.notchClockFormat === '12h' ? '24h' : '12h')
                }
                className="px-2.5 py-1.5 rounded-xl border bg-white/5 border-white/10 text-white/80 hover:text-white text-left font-medium"
              >
                Clock: {localSettings.notchClockFormat === '12h' ? '12-Hour' : '24-Hour'}
              </button>
              <button
                type="button"
                onClick={() =>
                  update('notchTempUnit', localSettings.notchTempUnit === 'f' ? 'c' : 'f')
                }
                className="px-2.5 py-1.5 rounded-xl border bg-white/5 border-white/10 text-white/80 hover:text-white text-left font-medium"
              >
                Temperature: °{(localSettings.notchTempUnit || 'c').toUpperCase()}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[10.5px] text-white/65">Gaming Bar Mode</span>
              <div className="flex items-center gap-1">
                {(['off', 'fullscreen', 'always'] as const).map(gm => (
                  <button
                    key={gm}
                    type="button"
                    onClick={() => update('notchGamingMode', gm)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                      (localSettings.notchGamingMode || 'off') === gm
                        ? 'bg-white/20 text-white'
                        : 'bg-white/5 text-white/50 hover:text-white'
                    }`}
                  >
                    {gm}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* YouTube Captions / Lyrics Sync & Browser Extension Link */}
          <BrowserSyncPanel
            variant="full"
            status={browserStatus}
            settings={localSettings}
            palette={palette}
            onUpdateSettings={updated => {
              setLocalSettings(updated);
              motionSync.broadcastSettings(updated);
              onUpdateSettingsRef.current(updated);
            }}
            onStatusChange={onBrowserStatusChange}
          />

          {/* Global Audio Sync Latency (Persists across all songs) */}
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-white/85">Global Audio Sync Latency</p>
              <span className="text-[10.5px] font-mono tabular-nums text-white/80">
                {(() => {
                  const lat = localSettings.audioLatencyMs ?? -150;
                  return `${lat >= 0 ? '+' : ''}${lat}ms`;
                })()}
              </span>
            </div>
            <p className="text-[10px] text-white/45">
              Compensates for {audioSubsystemLabel} / speaker / Bluetooth output buffer delay. Negative values delay lyrics so text meets the vocals.
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { label: 'Direct (0ms)', val: 0 },
                { label: 'Speakers (-150ms)', val: -150 },
                { label: 'Bluetooth (-300ms)', val: -300 },
              ].map(p => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => update('audioLatencyMs', p.val)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                    (localSettings.audioLatencyMs ?? -150) === p.val
                      ? 'bg-white/20 border-white/30 text-white'
                      : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => update('audioLatencyMs', Math.max(-1500, (localSettings.audioLatencyMs ?? -150) - 50))}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-mono text-white"
                >
                  −50ms
                </button>
                <button
                  type="button"
                  onClick={() => update('audioLatencyMs', Math.min(1500, (localSettings.audioLatencyMs ?? -150) + 50))}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-mono text-white"
                >
                  +50ms
                </button>
              </div>
            </div>
          </div>

          {/* Software Updates Row */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Download className="w-3.5 h-3.5 shrink-0 text-white/70" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-white/85 truncate tabular-nums">
                  Verse v{updateState?.currentVersion ?? '1.5.1'}
                  {updateState?.status === 'available' && updateState.latestVersion
                    ? ` · v${updateState.latestVersion} available`
                    : updateState?.status === 'ready' && updateState.latestVersion
                      ? ` · v${updateState.latestVersion} ready`
                      : updateState?.status === 'downloading'
                        ? ` · Downloading ${updateState.progressPct}%`
                        : updateState?.status === 'up_to_date'
                          ? ' · Up to date'
                          : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => update('autoCheckUpdates', localSettings.autoCheckUpdates === false)}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                  localSettings.autoCheckUpdates !== false
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-white/5 border-white/10 text-white/50'
                }`}
                title="Automatically check for updates on launch"
              >
                Auto
              </button>
              {updateState?.status === 'ready' && updateState.canSelfInstall ? (
                <button
                  type="button"
                  onClick={() => ipcService.installUpdate().then(st => { if (st) setUpdateState(st); })}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
                  style={{ backgroundColor: palette.accent, color: accentInk }}
                >
                  Install & Restart
                </button>
              ) : updateState?.status === 'available' && updateState.canSelfInstall ? (
                <button
                  type="button"
                  onClick={() => ipcService.downloadUpdate().then(st => { if (st) setUpdateState(st); })}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
                  style={{ backgroundColor: palette.accent, color: accentInk }}
                >
                  Download
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => ipcService.checkForUpdates().then(st => { if (st) setUpdateState(st); })}
                  disabled={updateState?.status === 'checking' || updateState?.status === 'downloading'}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white/85 disabled:opacity-50 transition-colors"
                >
                  {updateState?.status === 'checking' ? 'Checking...' : 'Check Updates'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer: Quit App, Instant-Apply Studio & Done */}
        <div className={`px-5 py-2.5 flex items-center justify-between border-t border-white/10 shrink-0 ${useLiquidGlass ? 'bg-black/25' : 'bg-[#0E0E14]'}`}>
          <button
            onClick={() => ipcService.quitApp()}
            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-red-300 bg-red-500/15 hover:bg-red-500/30 border border-red-400/25 flex items-center gap-1.5 transition-colors"
            title="Close & Quit Verse"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Quit App</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                ipcService.openPreviewWindow();
                handleRequestClose();
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white/85 bg-white/10 hover:bg-white/20 transition-colors"
            >
              Open Studio
            </button>
            <button
              onClick={handleRequestClose}
              className="px-4 py-1.5 rounded-xl text-xs font-bold shadow flex items-center gap-1 transition-transform hover:scale-105 active:scale-95"
              style={{ backgroundColor: palette.accent, color: accentInk }}
            >
              Done
            </button>
          </div>
        </div>
      </LiquidGlassSurface>
    </div>
  );
};
