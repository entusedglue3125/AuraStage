import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudSun,
  Disc3,
  Droplets,
  Eye,
  GripHorizontal,
  Layers,
  Monitor,
  Move,
  Music2,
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
  Sparkles,
  Sun,
  Type,
  Volume2,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import { getBridgeOrigin, ipcService } from '../../services/ipc';
import { getContrastingInk } from '../../services/typography';
import {
  ISLAND_STYLE_LABELS,
  ISLE_HOVER_OPEN_DELAY_MS,
  ISLE_LEAVE_CLOSE_DELAY_MS,
  ISLE_PEEK_DURATION_MS,
  ISLE_SPRING_DURATION_MS,
  ISLE_SPRING_EASING,
  type IslandTabId,
  buildIslandTrackKey,
  findActiveLyricIndex,
  formatIslandClock,
  formatTrackClock,
  resolveIslandTabs,
  shouldTriggerTrackPeek,
  stepIslandTab,
} from '../../services/islandModel';
import { motionSync } from '../../services/motionSync';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  ColorPalette,
  LyricLine,
  LyricStyle,
  TrackState,
} from '../../types/aurastage';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';
import { TimelineScrubber } from '../Chrome/TimelineScrubber';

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
}

interface WeatherData {
  current_temp_c: number;
  current_symbol: string;
  high_c: number;
  low_c: number;
  city: string | null;
  hours: Array<{ hour_offset: number; temp_c: number; symbol: string }>;
}

const DEFAULT_PINNED_STYLES: LyricStyle[] = ['big_words', 'ship', 'branches', 'bubble'];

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
}) => {
  const [localExpanded, setLocalExpanded] = useState(false);
  const isControlledExpanded = isExpanded !== undefined;
  const expanded = isControlledExpanded ? isExpanded : localExpanded;

  const setExpanded = (val: boolean) => {
    if (val) {
      setPeekVisible(false);
    }
    if (isControlledExpanded || isStandaloneWindow) {
      if (val) onExpand?.();
      else onCollapse?.();
    } else {
      setLocalExpanded(val);
    }
  };

  const [activeTab, setActiveTab] = useState<IslandTabId>(() => {
    try {
      const p = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
      const t = p.get('tab');
      if (t === 'weather' || t === 'lyrics' || t === 'stage') return t;
    } catch {}
    return 'player';
  });

  const [pinned, setPinned] = useState(false);
  const [peekVisible, setPeekVisible] = useState(false);
  const [clock, setClock] = useState(() => formatIslandClock());
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [isDesktopMode, setIsDesktopMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scrubPosSec, setScrubPosSec] = useState<number | null>(null);
  const [webglUnifiedSdf, setWebglUnifiedSdf] = useState(false);

  const dragCleanupRef = useRef<(() => void) | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const leaveCloseTimerRef = useRef<number | null>(null);
  const peekTimerRef = useRef<number | null>(null);
  const pointerInsideRef = useRef(false);
  const nativeHoverRef = useRef(false);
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
  const isIdleTrack = !track.playing && (!track.title || track.title === 'Verse' || track.title === 'AuraStage');
  const accentInk = getContrastingInk(palette.accent);

  // Update Isle clock once per minute boundary
  useEffect(() => {
    let timeoutId: number | null = null;
    const syncClock = () => {
      const now = new Date();
      setClock(formatIslandClock(now));
      const msUntilNextMin = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 25;
      timeoutId = window.setTimeout(syncClock, Math.max(500, msUntilNextMin));
    };
    syncClock();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, []);

  // Fetch live weather when enabled
  useEffect(() => {
    if (!settings.weatherEnabled) {
      if (activeTab === 'weather') setActiveTab('player');
      return;
    }
    const fetchWeather = () => {
      fetch(`${getBridgeOrigin()}/api/weather`)
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (json?.weather) setWeatherData(json.weather);
        })
        .catch(() => {});
    };
    fetchWeather();
    const id = window.setInterval(fetchWeather, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [settings.weatherEnabled, activeTab]);

  // Listen for external tab updates
  useEffect(() => {
    (window as any).setIslandTab = (tab: IslandTabId) => {
      setActiveTab(tab);
    };
    const unsub = motionSync.onIslandTabChange(newTab => {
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

  // Peek Alert when a new song starts playing (Isle-style new-track alert)
  useEffect(() => {
    const prevKey = prevTrackKeyRef.current;
    prevTrackKeyRef.current = trackKey;
    if (shouldTriggerTrackPeek(prevKey, trackKey, track.playing, expanded)) {
      setPeekVisible(true);
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
      if (!pointerInsideRef.current) {
        peekTimerRef.current = window.setTimeout(() => {
          peekTimerRef.current = null;
          setPeekVisible(false);
        }, ISLE_PEEK_DURATION_MS);
      }
    }
  }, [trackKey, track.playing, expanded]);

  // Auto-scroll active lyric line inside Lyrics tab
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

  // Cleanup timers & drag listeners on unmount
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (leaveCloseTimerRef.current !== null) window.clearTimeout(leaveCloseTimerRef.current);
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current);
    };
  }, []);

  // Reset pin when collapsed externally (e.g. Esc)
  useEffect(() => {
    if (!expanded && pinned) {
      setPinned(false);
    }
  }, [expanded, pinned]);

  // Freely movable position for browser fallback mode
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
      y: isNotch ? 0 : 12,
    };
  });

  useEffect(() => {
    if (isStandaloneWindow) {
      ipcService.getIslandPos().then(remotePos => {
        if (remotePos) setPos(remotePos);
      });
    }
  }, [isStandaloneWindow]);

  // Isle hover-to-open & pointer-leave-to-close (supports X11 native pointer bridge)
  const enterHover = () => {
    pointerInsideRef.current = true;
    if (leaveCloseTimerRef.current !== null) {
      window.clearTimeout(leaveCloseTimerRef.current);
      leaveCloseTimerRef.current = null;
    }
    if (peekVisible && peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    if (!expanded && hoverOpenTimerRef.current === null) {
      hoverOpenTimerRef.current = window.setTimeout(() => {
        hoverOpenTimerRef.current = null;
        if (pointerInsideRef.current && !isDragging) {
          setExpanded(true);
        }
      }, ISLE_HOVER_OPEN_DELAY_MS);
    }
  };

  const leaveHover = (fromNative = false) => {
    if (!fromNative && nativeHoverRef.current) {
      return;
    }
    pointerInsideRef.current = false;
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
    if (expanded && !pinned && !isDragging && leaveCloseTimerRef.current === null) {
      leaveCloseTimerRef.current = window.setTimeout(() => {
        leaveCloseTimerRef.current = null;
        if (!pointerInsideRef.current && !pinned && !isDragging) {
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
      if (inside) {
        enterHoverRef.current();
      } else {
        leaveHoverRef.current(true);
      }
    };
    return () => {
      if ((window as any).__verseNativeHover) {
        delete (window as any).__verseNativeHover;
      }
    };
  }, []);

  const handleMouseEnter = () => enterHover();

  const handleMouseLeave = () => leaveHover(false);

  const handleHeaderWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - lastWheelStepRef.current < 180) return;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 4) return;
    lastWheelStepRef.current = now;
    setActiveTab(prev => stepIslandTab(prev, delta > 0 ? 1 : -1, settings.weatherEnabled));
  };

  const handleStartDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      e.stopPropagation();
      onPlayPause();
      return;
    }
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"], [role="slider"], [data-no-drag="true"]')) return;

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
        if (isStandaloneWindow) {
          ipcService.startWindowDrag(startClientX, startClientY);
        }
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
        if (!expanded) {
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

  const handleResetPosition = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStandaloneWindow) {
      ipcService.resetIsland();
      setPos({ x: 780, y: 14 });
    } else {
      const defaultPos = {
        x: window.innerWidth / 2,
        y: isNotch ? 0 : 12,
      };
      setPos(defaultPos);
      try {
        localStorage.removeItem('aurastage_island_position');
      } catch {}
    }
  };

  const toggleDesktopMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !isDesktopMode;
    setIsDesktopMode(next);
    ipcService.setWindowLevel(next ? 'below' : 'normal');
  };

  const patchSettings = (patch: Partial<AuraStageMotionSettings>) => {
    if (!onUpdateSettings) return;
    onUpdateSettings({ ...settings, ...patch });
  };

  // Presentation dimensions (fit cleanly inside 360x112 compact / 480x350 expanded standalone windows)
  const presentation = expanded ? 'expanded' : peekVisible ? 'peek' : 'compact';
  const widthPx =
    presentation === 'expanded'
      ? isNotch
        ? 444
        : 460
      : presentation === 'peek'
      ? 342
      : isIdleTrack
      ? 248
      : 312;
  const heightPx =
    presentation === 'expanded'
      ? isLinuxTopNotch
        ? 336
        : 324
      : presentation === 'peek'
      ? 64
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
      : isNotch
      ? 16
      : 999;
  const shoulderPx = !isNotch
    ? 0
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
    isGlass && !reduceMotion && !prefersReducedMotion && !isWindowsHost && webglUnifiedSdf && isNotch
      ? shoulderPx
      : 0;
  const shoulderFill = '#050507';

  const tabs = resolveIslandTabs(settings.weatherEnabled);
  const pinnedStyles = settings.pinnedStyles && settings.pinnedStyles.length > 0 ? settings.pinnedStyles : DEFAULT_PINNED_STYLES;
  const isEdgeGlowOn = Boolean(settings.edgeGlowEnabled) && settings.edgeGlowMode !== 'off';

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
      onMouseDown={handleStartDrag}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`${positionClass} select-none ${contained ? 'cursor-pointer' : isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      style={outerStyle}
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
              : `width ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, height ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}`,
        }}
      >
        {/* Isle Concave Notch Shoulders (solid OLED Black mode only; Glass mode fuses ears directly inside the WebGL SDF) */}
        {isNotch && !isGlass && shoulderPx > 0 && (
          <>
            <svg
              aria-hidden="true"
              width={shoulderPx}
              height={shoulderPx}
              viewBox="0 0 16 16"
              className="pointer-events-none absolute top-0 z-10"
              style={{
                left: `-${shoulderPx - 0.5}px`,
                transition:
                  isDragging || reduceMotion
                    ? 'none'
                    : `width ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, height ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, left ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}`,
              }}
            >
              <path d="M0,0 L16,0 L16,16 A16,16 0 0,0 0,0 Z" fill={shoulderFill} />
            </svg>
            <svg
              aria-hidden="true"
              width={shoulderPx}
              height={shoulderPx}
              viewBox="0 0 16 16"
              className="pointer-events-none absolute top-0 z-10"
              style={{
                right: `-${shoulderPx - 0.5}px`,
                transition:
                  isDragging || reduceMotion
                    ? 'none'
                    : `width ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, height ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, right ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}`,
              }}
            >
              <path d="M16,0 L0,0 L0,16 A16,16 0 0,1 16,0 Z" fill={shoulderFill} />
            </svg>
          </>
        )}

        <LiquidGlassSurface
          enabled={isGlass}
          variant={isStandaloneWindow ? 'standalone' : 'stage'}
          glassStyle="liquid"
          topFlat={isNotch}
          shoulderPx={glassShoulderPx}
          onUnifiedSdfChange={setWebglUnifiedSdf}
          scrimTopAlpha={expanded ? 0.08 : 0.11}
          scrimBottomAlpha={expanded ? (isStandaloneWindow ? 0.36 : 0.28) : (isStandaloneWindow ? 0.22 : 0.16)}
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
          tintStrength={0.10}
          elasticity={isDragging || isStandaloneWindow ? 0.03 : 0.09}
          isDragging={isDragging}
          className={`${glassShoulderPx > 0 ? 'absolute top-0 bottom-0 overflow-visible' : 'relative w-full h-full overflow-hidden'} ${
            isNotch && glassShoulderPx === 0 ? 'rounded-t-none' : ''
          } ${isGlass ? '' : 'bg-[#050507]'}`}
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
                    ? `drop-shadow(0 18px 28px rgba(0, 0, 0, 0.48)) drop-shadow(0 0 18px ${palette.accent}24)`
                    : `drop-shadow(0 10px 20px rgba(0, 0, 0, 0.40)) drop-shadow(0 0 12px ${palette.accent}18)`,
                }
              : {
                  borderRadius: isNotch
                    ? `0px 0px ${cornerRadiusPx}px ${cornerRadiusPx}px`
                    : `${cornerRadiusPx}px`,
                  boxShadow: isGlass
                    ? expanded
                      ? `0 22px 54px -12px rgba(0, 0, 0, 0.7), 0 0 28px -6px ${palette.accent}2c`
                      : `0 12px 28px -8px rgba(0, 0, 0, 0.55), 0 0 16px -4px ${palette.accent}1f`
                    : expanded
                    ? `0 24px 60px -12px rgba(0, 0, 0, 0.85), inset 0 -1px 0 rgba(255, 255, 255, 0.14), inset 1px 0 0 rgba(255, 255, 255, 0.07), inset -1px 0 0 rgba(255, 255, 255, 0.07), ${isNotch ? '' : 'inset 0 1px 0 rgba(255, 255, 255, 0.14), '}0 0 30px -6px ${palette.accent}24`
                    : `0 12px 30px -8px rgba(0, 0, 0, 0.72), inset 0 -1px 0 rgba(255, 255, 255, 0.11), inset 1px 0 0 rgba(255, 255, 255, 0.06), inset -1px 0 0 rgba(255, 255, 255, 0.06)${isNotch ? '' : ', inset 0 1px 0 rgba(255, 255, 255, 0.12)'}`,
                }),
            transition:
              isDragging || reduceMotion
                ? 'none'
                : `border-radius ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, box-shadow 260ms ease-out, filter 260ms ease-out, left ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}, right ${ISLE_SPRING_DURATION_MS}ms ${ISLE_SPRING_EASING}`,
            willChange: isDragging ? 'auto' : 'border-radius, box-shadow',
            transform: 'translateZ(0)',
            backfaceVisibility: 'hidden',
          }}
        >
          {/* Floating pill / Reduce Glass fallback scrim (notch WebGL glass scrim is rendered inside the unified SDF) */}
          {isGlass && glassShoulderPx === 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: expanded
                  ? isStandaloneWindow
                    ? 'linear-gradient(165deg, rgba(16, 20, 32, 0.22) 0%, rgba(12, 16, 28, 0.34) 45%, rgba(8, 11, 20, 0.46) 100%)'
                    : 'linear-gradient(165deg, rgba(16, 20, 32, 0.18) 0%, rgba(12, 16, 28, 0.26) 45%, rgba(8, 11, 20, 0.38) 100%)'
                  : isNotch
                  ? isStandaloneWindow
                    ? 'linear-gradient(180deg, rgba(16, 20, 32, 0.14) 0%, rgba(14, 18, 30, 0.22) 55%, rgba(8, 11, 20, 0.32) 100%)'
                    : 'linear-gradient(180deg, rgba(16, 20, 32, 0.10) 0%, rgba(14, 18, 30, 0.18) 55%, rgba(8, 11, 20, 0.26) 100%)'
                  : isStandaloneWindow
                  ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.12) 0%, rgba(20, 26, 42, 0.16) 55%, rgba(8, 11, 20, 0.26) 100%)'
                  : 'linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(20, 26, 42, 0.12) 55%, rgba(8, 11, 20, 0.20) 100%)',
                transition: reduceMotion ? 'none' : `background ${ISLE_SPRING_DURATION_MS}ms ease-out`,
              }}
            />
          )}

          {/* Inner content inset keeps layout aligned to exact body width while WebGL glass extends seamlessly into concave ears */}
          <div
            className="relative h-full"
            style={{
              marginLeft: `${glassShoulderPx}px`,
              marginRight: `${glassShoulderPx}px`,
            }}
          >

          {/* ── 1. COMPACT STATE (Isle Closed Notch/Pill) ─────────────────────── */}
          <div
            className={`absolute inset-0 px-3 flex items-center justify-between gap-2.5 transition-[opacity,transform] ${
              presentation === 'compact'
                ? 'opacity-100 translate-y-0 delay-[70ms] duration-[220ms] ease-out pointer-events-auto'
                : 'opacity-0 -translate-y-1 duration-[120ms] ease-in pointer-events-none'
            }`}
          >
            {/* Left Sign: Album Art / Mini Vinyl */}
            <div className="flex items-center gap-2 min-w-0">
              {artworkBg ? (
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
              )}

              {!isIdleTrack ? (
                <span className="text-[11.5px] font-semibold text-white/95 tracking-tight truncate max-w-[146px]">
                  {track.title}
                </span>
              ) : (
                <span className="text-[11px] font-medium text-white/55 tracking-tight">
                  {clock.dateLabel}
                </span>
              )}
            </div>

            {/* Center / Right: Tabular Clock + Live Equalizer Bars */}
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-[11.5px] font-semibold text-white/75 tabular-nums tracking-tight">
                {clock.time}
              </span>

              <div className="flex items-end space-x-[3px] h-3.5 w-5 justify-end shrink-0">
                {[0, 1, 2, 3].map(i => {
                  const bandVal = track.playing ? spectrum.bands[i * 4] || 0.25 : 0.14;
                  return (
                    <span
                      key={i}
                      className="aura-eq-bar w-[2.5px] rounded-full"
                      style={{
                        height: `${track.playing ? Math.max(3, Math.min(14, bandVal * 18)) : 3}px`,
                        backgroundColor: track.playing ? palette.accent : 'rgba(255, 255, 255, 0.35)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── 2. PEEK ALERT STATE (Isle New-Song Banner) ────────────────────── */}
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
                  <div
                    className="w-9 h-9 rounded-xl bg-cover bg-center border border-white/20 shrink-0 shadow"
                    style={{ backgroundImage: artworkBg }}
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/15 shrink-0"
                    style={{ backgroundColor: `${palette.accent}28` }}
                  >
                    <Music2 className="w-4 h-4" style={{ color: palette.accent }} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-[1px] rounded-full"
                      style={{ backgroundColor: `${palette.accent}cc`, color: accentInk }}
                    >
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
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{ width: `${progressPercent}%`, backgroundColor: palette.accent }}
              />
            </div>
          </div>

          {/* ── 3. EXPANDED STATE (Isle Tabbed Island Panel) ──────────────────── */}
          <div
            className={`absolute inset-0 px-4 ${isLinuxTopNotch ? 'pt-[34px]' : 'pt-2.5'} pb-3.5 flex flex-col justify-between transition-[opacity,transform] ${
              presentation === 'expanded'
                ? 'opacity-100 translate-y-0 delay-[70ms] duration-[240ms] ease-out pointer-events-auto'
                : 'opacity-0 -translate-y-2 duration-[120ms] ease-in pointer-events-none'
            }`}
            onClick={e => e.stopPropagation()}
          >
            {isLinuxTopNotch && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 h-[3px] w-10 rounded-full bg-white/15"
              />
            )}
            {/* Header Row: Isle Pill Tabs + Status/Controls (Scroll over header switches tabs) */}
            <div
              onWheel={handleHeaderWheel}
              className="flex items-center justify-between gap-2 pb-2 border-b border-white/10"
            >
              <div className="flex items-center gap-1 min-w-0">
                {tabs.map(tabId => {
                  const isActive = activeTab === tabId;
                  const meta =
                    tabId === 'player'
                      ? { label: 'Music', icon: <Music2 className="w-3.5 h-3.5" /> }
                      : tabId === 'lyrics'
                      ? { label: 'Lyrics', icon: <Type className="w-3.5 h-3.5" /> }
                      : tabId === 'stage'
                      ? { label: 'Stage', icon: <Wand2 className="w-3.5 h-3.5" /> }
                      : { label: 'Weather', icon: <CloudSun className="w-3.5 h-3.5" /> };
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setActiveTab(tabId)}
                      title={meta.label}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition-colors ${
                        isActive
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-white/45 hover:text-white/80 hover:bg-white/5'
                      }`}
                    >
                      <span style={isActive ? { color: palette.accent } : undefined}>{meta.icon}</span>
                      {isActive && <span>{meta.label}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[11px] font-semibold text-white/55 tabular-nums mr-1">
                  {clock.time}
                </span>

                <button
                  type="button"
                  onClick={() => setPinned(p => !p)}
                  title={pinned ? 'Unpin Island (Auto-close on leave)' : 'Pin Island Open'}
                  className={`p-1.5 rounded-full transition-colors ${
                    pinned ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white hover:bg-white/10'
                  }`}
                  style={pinned ? { color: palette.accent } : undefined}
                >
                  {pinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                </button>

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
                    setExpanded(false);
                  }}
                  title="Collapse Island"
                  className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* TAB 1: MUSIC PLAYER */}
            {activeTab === 'player' && (
              <div className="flex-1 min-h-0 flex flex-col justify-between pt-2.5">
                <div className="flex items-center gap-3.5">
                  <div
                    className="relative w-16 h-16 rounded-2xl overflow-hidden shadow-lg border border-white/15 shrink-0 bg-cover bg-center bg-[#14151c]"
                    style={{ backgroundImage: artworkBg }}
                  >
                    {!artworkBg && (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc3 className="w-7 h-7 text-white/40" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onPlayPause}
                      aria-label={track.playing ? 'Pause' : 'Play'}
                      className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                    >
                      {track.playing ? (
                        <Pause className="w-6 h-6 text-white" />
                      ) : (
                        <Play className="w-6 h-6 text-white ml-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-white tracking-tight truncate">{track.title}</p>
                    <p className="text-xs text-white/65 truncate mt-0.5">{track.artist}</p>
                    <p className="text-[11px] text-white/40 truncate mt-0.5">{track.album || 'Live Playback'}</p>
                  </div>
                </div>

                {/* Seekbar */}
                <div className="space-y-0.5">
                  <TimelineScrubber
                    position={track.position}
                    duration={track.duration}
                    accentColor={palette.accent}
                    trackClassName="bg-white/12 group-hover:bg-white/20 transition-colors"
                    onSeek={onSeek}
                    onScrubPreview={setScrubPosSec}
                    reduceMotion={reduceMotion}
                  />
                  <div className="flex justify-between text-[10px] text-white/45 font-mono tabular-nums">
                    <span>{formatTrackClock(scrubPosSec ?? track.position)}</span>
                    <span>{formatTrackClock(track.duration)}</span>
                  </div>
                </div>

                {/* Transport + Volume */}
                <div className="space-y-2">
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => (onSeekDelta ? onSeekDelta(-15) : onSeek(Math.max(0, track.position - 15)))}
                      className="px-2 py-1 rounded-lg text-[11px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                      title="Back 15s"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>15s</span>
                    </button>

                    <button
                      type="button"
                      onClick={onPrevious}
                      className="p-2 text-white/75 hover:text-white transition-transform hover:scale-110 active:scale-95"
                      title="Previous Track"
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={onPlayPause}
                      className="w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95"
                      style={{
                        backgroundColor: palette.accent,
                        color: accentInk,
                        boxShadow: `0 0 18px ${palette.accent}55`,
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
                      type="button"
                      onClick={onNext}
                      className="p-2 text-white/75 hover:text-white transition-transform hover:scale-110 active:scale-95"
                      title="Next Track"
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => (onSeekDelta ? onSeekDelta(15) : onSeek(track.position + 15))}
                      className="px-2 py-1 rounded-lg text-[11px] font-mono text-white/60 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-0.5"
                      title="Forward 15s"
                    >
                      <span>15s</span>
                      <RotateCw className="w-3 h-3" />
                    </button>
                  </div>

                  {onVolumeChange && (
                    <div className="flex items-center gap-2 px-2">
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
              </div>
            )}

            {/* TAB 2: SYNCED LYRICS IN THE ISLAND */}
            {activeTab === 'lyrics' && (
              <div className="flex-1 min-h-0 flex flex-col justify-between pt-2 gap-2">
                <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar pr-1 space-y-1.5">
                  {lyrics.length > 0 ? (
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
                          <span
                            className="text-[13px] leading-snug block"
                            style={isActive ? { color: palette.accent } : undefined}
                          >
                            {line.text || '♪'}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center text-white/45 gap-1">
                      <Type className="w-5 h-5 opacity-60" />
                      <p className="text-xs font-medium">No synced lyrics for this track yet</p>
                    </div>
                  )}
                </div>

                {/* Quick Lyrics Overlay & Style Strip */}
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
                          className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-colors ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-white/5 text-white/55 hover:text-white hover:bg-white/10'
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
                      <button
                        type="button"
                        onClick={() => patchSettings({ lyricsOverlayEnabled: settings.lyricsOverlayEnabled === false })}
                        title={settings.lyricsOverlayEnabled !== false ? 'Hide Desktop Lyrics' : 'Show Desktop Lyrics'}
                        className={`p-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                          settings.lyricsOverlayEnabled !== false
                            ? 'bg-white/15 text-white'
                            : 'bg-white/5 text-white/45 hover:text-white'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onToggleLyricsEditMode && (
                      <button
                        type="button"
                        onClick={onToggleLyricsEditMode}
                        title={lyricsEditMode ? 'Lock Lyrics Box' : 'Move & Resize Lyrics (M)'}
                        className={`p-1.5 rounded-lg transition-colors ${
                          lyricsEditMode
                            ? 'bg-[#FF5500] text-white'
                            : 'bg-white/5 text-white/50 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Move className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: STAGE & VERSE QUICK CONTROLS */}
            {activeTab === 'stage' && (
              <div className="flex-1 min-h-0 flex flex-col justify-between pt-2.5 gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      patchSettings({ lyricsOverlayEnabled: settings.lyricsOverlayEnabled === false })
                    }
                    disabled={!onUpdateSettings}
                    className={`p-2.5 rounded-2xl border text-left transition-colors ${
                      settings.lyricsOverlayEnabled !== false
                        ? 'bg-white/[0.12] border-white/25 text-white'
                        : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Type className="w-4 h-4" style={settings.lyricsOverlayEnabled !== false ? { color: palette.accent } : undefined} />
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                        {settings.lyricsOverlayEnabled !== false ? 'On' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold mt-1.5">Desktop Lyrics</p>
                    <p className="text-[10px] text-white/50 truncate">
                      {ISLAND_STYLE_LABELS[settings.style] || settings.style}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextOn = !isEdgeGlowOn;
                      patchSettings({
                        edgeGlowEnabled: nextOn,
                        beatGlowEnabled: nextOn,
                        edgeGlowMode: nextOn ? 'music_sync' : 'off',
                      });
                    }}
                    disabled={!onUpdateSettings}
                    className={`p-2.5 rounded-2xl border text-left transition-colors ${
                      isEdgeGlowOn
                        ? 'bg-white/[0.12] border-white/25 text-white'
                        : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Sparkles className="w-4 h-4" style={isEdgeGlowOn ? { color: palette.accent } : undefined} />
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                        {isEdgeGlowOn ? 'On' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold mt-1.5">Lumn Edge Glow</p>
                    <p className="text-[10px] text-white/50 truncate">Beat-reactive rim</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => patchSettings({ stageModeEnabled: !settings.stageModeEnabled })}
                    disabled={!onUpdateSettings}
                    className={`p-2.5 rounded-2xl border text-left transition-colors ${
                      settings.stageModeEnabled
                        ? 'bg-white/[0.12] border-white/25 text-white'
                        : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Layers className="w-4 h-4" style={settings.stageModeEnabled ? { color: palette.accent } : undefined} />
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                        {settings.stageModeEnabled ? 'On' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold mt-1.5">Stage Wallpaper</p>
                    <p className="text-[10px] text-white/50 truncate capitalize">{settings.background} canvas</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (onToggleStandby) onToggleStandby();
                      else patchSettings({ standbyModeEnabled: !settings.standbyModeEnabled });
                    }}
                    className={`p-2.5 rounded-2xl border text-left transition-colors ${
                      standbyEnabled || settings.standbyModeEnabled
                        ? 'bg-white/[0.12] border-white/25 text-white'
                        : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Monitor className="w-4 h-4" style={standbyEnabled || settings.standbyModeEnabled ? { color: palette.accent } : undefined} />
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                        {standbyEnabled || settings.standbyModeEnabled ? 'On' : 'Off'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold mt-1.5">Standby Stage</p>
                    <p className="text-[10px] text-white/50 truncate">Shortcut: B</p>
                  </button>
                </div>

                {/* Utility Bar */}
                <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-white/10">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        ipcService.openPreviewWindow();
                        setPinned(false);
                        setExpanded(false);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition-colors"
                    >
                      Open Studio
                    </button>
                    <button
                      type="button"
                      onClick={handleResetPosition}
                      title="Reset Island to Top Center"
                      className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/65 hover:text-white transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleDesktopMode}
                      title={isDesktopMode ? 'Desktop Wallpaper Level: ON' : 'Pin Behind Windows'}
                      className={`p-1.5 rounded-xl transition-colors ${
                        isDesktopMode
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : 'bg-white/5 hover:bg-white/15 text-white/65 hover:text-white'
                      }`}
                    >
                      <GripHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => ipcService.quitApp()}
                    title="Quit Verse"
                    className="px-2.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold text-red-300 flex items-center gap-1 transition-colors"
                  >
                    <Power className="w-3 h-3" />
                    <span>Quit</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 4: WEATHER */}
            {activeTab === 'weather' && (() => {
              const wtemp = weatherData ? `${Math.round(weatherData.current_temp_c)}°` : '—';
              const wcond = weatherData
                ? weatherData.current_symbol.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
                : 'Loading…';
              const wcity = weatherData?.city ?? '—';
              const whigh = weatherData ? `${Math.round(weatherData.high_c)}°` : '—';
              const wlow = weatherData ? `${Math.round(weatherData.low_c)}°` : '—';
              const hourSlots: Array<{ time: string; temp: string; icon: React.ReactNode }> =
                weatherData && weatherData.hours.length > 0
                  ? weatherData.hours.slice(0, 5).map((h, i) => {
                      const sym = h.symbol || '';
                      const isRainy = /rain|sleet|snow|thunder/i.test(sym);
                      const isCloudy = /cloud|partly/i.test(sym);
                      const icon = isRainy ? (
                        <Cloud className="w-4 h-4 text-sky-300" />
                      ) : isCloudy ? (
                        <CloudSun className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Sun className="w-4 h-4 text-amber-300" />
                      );
                      const label =
                        i === 0
                          ? 'NOW'
                          : (() => {
                              const d = new Date();
                              d.setHours(d.getHours() + h.hour_offset);
                              return `${String(d.getHours()).padStart(2, '0')}:00`;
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
                <div className="flex-1 flex flex-col justify-between pt-2.5 pb-0.5 text-white">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex flex-col">
                      <div className="flex items-baseline space-x-2.5">
                        <span className="text-3xl font-bold tracking-tight text-white tabular-nums">{wtemp}</span>
                        <span className="text-xs font-semibold text-amber-300 bg-amber-400/15 px-2.5 py-0.5 rounded-full border border-amber-400/30">
                          {wcond}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2 text-xs text-white/60 mt-1">
                        <span className="font-medium text-white/85">{wcity}</span>
                        <span>•</span>
                        <span className="tabular-nums">H: {whigh} L: {wlow}</span>
                      </div>
                    </div>
                    <div className="relative flex items-center justify-center p-2.5 rounded-2xl bg-white/5 border border-white/10">
                      <CloudSun className="relative w-8 h-8 text-amber-400" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { icon: <Droplets className="w-3.5 h-3.5 text-sky-400 shrink-0" />, label: 'Humidity', value: '—' },
                      { icon: <Wind className="w-3.5 h-3.5 text-teal-300 shrink-0" />, label: 'Wind', value: '—' },
                      { icon: <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />, label: 'UV Index', value: '—' },
                    ].map(m => (
                      <div
                        key={m.label}
                        className="flex items-center space-x-2 py-1.5 px-2.5 rounded-xl bg-white/5 border border-white/10"
                      >
                        {m.icon}
                        <div className="flex flex-col min-w-0">
                          <span className="text-[9px] uppercase font-semibold text-white/40 tracking-wider truncate">
                            {m.label}
                          </span>
                          <span className="text-xs font-semibold text-white/90">{m.value}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="p-2 rounded-2xl bg-white/5 border border-white/10">
                    <div className="flex items-center justify-between text-center px-1">
                      {hourSlots.map((slot, idx) => (
                        <div key={idx} className="flex flex-col items-center space-y-0.5">
                          <span className="text-[10px] font-medium tracking-wider text-white/45">{slot.time}</span>
                          <div className="py-0.5">{slot.icon}</div>
                          <span className="text-xs font-semibold text-white/90 tabular-nums">{slot.temp}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
          </div>
        </LiquidGlassSurface>
      </div>
    </div>
  );
};
