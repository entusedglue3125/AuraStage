/**
 * StandbyStage — Lumn-inspired Full-Stage Album & Standby Player (?view=standby)
 *
 * Offers four curated Standby layouts:
 *  1. `cover`     — Big Cover (Lumn-style centered artwork + ambient glow, no lyrics)
 *  2. `turntable` — Spinning vinyl LP with position-synced rotation & articulated tonearm, no lyrics
 *  3. `sleeve`    — Tactile vinyl jacket with peeking rotating record disc, no lyrics
 *  4. `split`     — Album cover & metadata on the left, synchronized lyrics on the right
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Columns2,
  Disc,
  Disc3,
  Image as ImageIcon,
  Minimize2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  ColorPalette,
  LyricLine,
  StandbyDesign,
  TrackState,
} from '../../types/aurastage';
import { VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import { getContrastingInk, resolveFontStack, resolveKineticColors } from '../../services/typography';
import { LiquidGlassSurface } from '../Chrome/LiquidGlassSurface';

export interface StandbyStageProps {
  track: TrackState;
  lyrics: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  settings: AuraStageMotionSettings;
  contained?: boolean;
  onUpdateSettings: (next: AuraStageMotionSettings) => void;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (seconds: number) => void;
  onSeekDelta: (deltaSeconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onExitStandby?: () => void;
}

export const STANDBY_DESIGNS: ReadonlyArray<{
  id: StandbyDesign;
  label: string;
  shortLabel: string;
  subtitle: string;
}> = [
  { id: 'cover', label: 'Big Cover', shortLabel: 'Cover', subtitle: 'Pure album frame' },
  { id: 'turntable', label: 'Turntable', shortLabel: 'Turntable', subtitle: 'Vinyl & tonearm' },
  { id: 'sleeve', label: 'Vinyl Sleeve', shortLabel: 'Sleeve', subtitle: 'Jacket & peeking LP' },
  { id: 'split', label: 'Cover & Lyrics', shortLabel: 'Split', subtitle: 'Art left, lyrics right' },
];

const IDLE_CHROME_MS = 3800;

function formatTime(secs: number): string {
  const safe = Math.max(0, Number.isFinite(secs) ? secs : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getDesignIcon(id: StandbyDesign) {
  switch (id) {
    case 'cover':
      return <ImageIcon className="w-3.5 h-3.5" />;
    case 'turntable':
      return <Disc3 className="w-3.5 h-3.5" />;
    case 'sleeve':
      return <Disc className="w-3.5 h-3.5" />;
    case 'split':
      return <Columns2 className="w-3.5 h-3.5" />;
  }
}

interface ArtworkViewProps {
  artworkUrl: string;
  title: string;
  palette: ColorPalette;
  className?: string;
}

const ArtworkView: React.FC<ArtworkViewProps> = ({ artworkUrl, title, palette, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUrl]);

  if (artworkUrl && !imgFailed) {
    return (
      <img
        src={artworkUrl}
        alt={title || 'Album cover'}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover select-none ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center bg-[#121218] ${className}`}
      style={{
        backgroundColor: '#121218',
        backgroundImage: `radial-gradient(circle at 32% 28%, ${palette.accent}55 0%, ${palette.dominant}88 55%, #111118 100%)`,
      }}
    >
      <Music2 className="w-1/3 h-1/3 text-white/75" />
    </div>
  );
};

export const StandbyStage: React.FC<StandbyStageProps> = ({
  track,
  lyrics,
  currentTimeMs,
  palette,
  spectrum,
  settings,
  contained = false,
  onUpdateSettings,
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onSeekDelta,
  onVolumeChange,
  onExitStandby,
}) => {
  const design: StandbyDesign = settings.standbyDesign ?? 'cover';
  const showClock = settings.standbyShowClock !== false;
  const useGlass = settings.islandLook !== 'black';
  const isLightBg = settings.background === 'white';
  const fontStack = useMemo(() => resolveFontStack(settings.fontFamily), [settings.fontFamily]);

  const effectivePalette = useMemo(
    () =>
      resolveKineticColors({
        style: 'lines',
        palette,
        matchAlbumCover: settings.matchAlbumCover,
        lyricColor: settings.lyricColor,
        highlightColor: settings.highlightColor,
        secondaryColor: settings.secondaryColor,
      }),
    [
      palette,
      settings.matchAlbumCover,
      settings.lyricColor,
      settings.highlightColor,
      settings.secondaryColor,
    ],
  );

  // Live clock for StandBy header
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    if (!showClock) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [showClock]);

  const timeString = useMemo(
    () =>
      now.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    [now],
  );

  const dateString = useMemo(
    () =>
      now.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
    [now],
  );

  // Auto-hide controls after pointer inactivity during playback (standalone mode)
  const [chromeAwake, setChromeAwake] = useState(true);
  const [chromeHovered, setChromeHovered] = useState(false);
  const idleRef = useRef<number | null>(null);

  useEffect(() => {
    if (contained) {
      setChromeAwake(true);
      return;
    }
    const schedule = () => {
      if (idleRef.current !== null) window.clearTimeout(idleRef.current);
      idleRef.current = window.setTimeout(() => setChromeAwake(false), IDLE_CHROME_MS);
    };
    const wake = () => {
      setChromeAwake(true);
      schedule();
    };
    wake();
    window.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('mousedown', wake, { passive: true });
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
    return () => {
      if (idleRef.current !== null) window.clearTimeout(idleRef.current);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('mousedown', wake);
      window.removeEventListener('touchstart', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [contained]);

  const controlsVisible = contained || chromeAwake || chromeHovered || !track.playing;

  // Position-synced vinyl rotation angle (33 1/3 RPM = 200 deg/sec, toned for visual poise)
  const discAngle = (Math.max(0, track.position) * 96) % 360;
  const duration = Math.max(0, Number(track.duration) || 0);
  const position = Math.max(0, Math.min(duration || track.position, Number(track.position) || 0));
  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0;
  const volume = typeof track.volume === 'number' ? track.volume : 1.0;

  // Synchronized lyrics state for `split` layout
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const prevSplitLineRef = useRef(-1);
  const visualTimeMs = Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;

  const activeLineIdx = useMemo(() => {
    if (!lyrics || lyrics.length === 0) return -1;
    if (visualTimeMs < lyrics[0].timestamp_ms) return -1;
    let idx = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if (visualTimeMs >= lyrics[i].timestamp_ms) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, visualTimeMs]);

  useEffect(() => {
    if (design !== 'split') return;
    const container = lyricsContainerRef.current;
    if (!container || activeLineIdx === prevSplitLineRef.current) return;
    prevSplitLineRef.current = activeLineIdx;

    const activeEl = container.querySelector<HTMLElement>(`[data-standby-line="${activeLineIdx}"]`);
    if (!activeEl) return;

    const targetTop = activeEl.offsetTop - container.clientHeight * 0.42 + activeEl.offsetHeight / 2;
    const startTop = container.scrollTop;
    const delta = targetTop - startTop;
    if (Math.abs(delta) < 2) return;

    let start: number | null = null;
    const animMs = 400;
    let rafId = 0;
    const step = (ts: number) => {
      if (start === null) start = ts;
      const t = Math.min(1, (ts - start) / animMs);
      const eased = 1 - Math.pow(1 - t, 3);
      container.scrollTop = startTop + delta * eased;
      if (t < 1) rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeLineIdx, design]);

  const handleSelectDesign = (nextDesign: StandbyDesign) => {
    onUpdateSettings({ ...settings, standbyDesign: nextDesign });
  };

  const handleToggleClock = () => {
    onUpdateSettings({ ...settings, standbyShowClock: !showClock });
  };

  const primaryInk = isLightBg ? '#0B0D14' : '#FFFFFF';
  const mutedInk = isLightBg ? 'rgba(11, 13, 20, 0.80)' : 'rgba(255, 255, 255, 0.90)';
  const subtleInk = isLightBg ? 'rgba(11, 13, 20, 0.74)' : 'rgba(255, 255, 255, 0.78)';
  const textDropShadow = isLightBg ? 'none' : '0 2px 12px rgba(0,0,0,0.52)';
  const glassTint = isLightBg ? 'rgba(255, 255, 255, 0.84)' : 'rgba(10, 10, 14, 0.78)';
  const pillSurfaceClass = useGlass
    ? isLightBg
      ? 'border border-black/15 text-[#0B0D14]'
      : 'border border-white/15 text-white'
    : isLightBg
      ? 'bg-white/95 border border-black/15 text-[#0B0D14] shadow-xl'
      : 'bg-[#0C0C12]/95 border border-white/15 text-white shadow-2xl';

  const bassBreath = track.playing ? 1 + Math.min(0.025, (spectrum.bass || 0) * 0.025) : 1;

  return (
    <div
      className="relative w-full h-full flex flex-col justify-between overflow-hidden select-none"
      style={{ zIndex: 10, fontFamily: fontStack, color: primaryInk }}
    >
      {/* ── Top Bar: StandBy Clock (left) + Design Switcher & Exit (right) ── */}
      <header className="relative z-30 w-full flex items-start justify-between gap-3 px-4 sm:px-8 pt-4 sm:pt-6 shrink-0">
        {/* StandBy Clock */}
        <div
          className="transition-opacity duration-300 ease-out"
          style={{ opacity: showClock ? 1 : 0, pointerEvents: showClock ? 'auto' : 'none' }}
        >
          {showClock && (
            <div className="flex flex-col leading-none">
              <span
                className="text-[11px] sm:text-xs font-medium tracking-wide"
                style={{ color: mutedInk }}
              >
                {dateString}
              </span>
              <span
                className={`${
                  contained ? 'text-2xl sm:text-3xl' : 'text-2xl sm:text-5xl'
                } font-bold tracking-tight tabular-nums whitespace-nowrap mt-0.5`}
                style={{
                  color: primaryInk,
                  textShadow: isLightBg ? 'none' : '0 4px 24px rgba(0,0,0,0.45)',
                }}
              >
                {timeString}
              </span>
            </div>
          )}
        </div>

        {/* Design Switcher + Clock Toggle + Exit Standby */}
        <div
          onMouseEnter={() => setChromeHovered(true)}
          onMouseLeave={() => setChromeHovered(false)}
          className="flex items-center gap-2 transition-[opacity,transform] duration-300 ease-out"
          style={{
            opacity: controlsVisible ? 1 : 0,
            pointerEvents: controlsVisible ? 'auto' : 'none',
            transform: controlsVisible ? 'translate3d(0, 0, 0)' : 'translate3d(0, -6px, 0)',
          }}
        >
          <LiquidGlassSurface
            enabled={useGlass}
            cornerRadius={999}
            displacementScale={36}
            blurAmount={0.12}
            elasticity={0.05}
            tintColor={glassTint}
            className={`rounded-full ${pillSurfaceClass}`}
            contentClassName="flex items-center gap-1 p-1"
          >
            {STANDBY_DESIGNS.map(d => {
              const active = design === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => handleSelectDesign(d.id)}
                  title={`${d.label} — ${d.subtitle}`}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors ${
                    active
                      ? isLightBg
                        ? 'bg-black text-white shadow-sm'
                        : 'bg-white text-[#0B0D14] shadow-sm'
                      : isLightBg
                        ? 'text-black/65 hover:text-black hover:bg-black/5'
                        : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {getDesignIcon(d.id)}
                  <span className="hidden sm:inline">{d.shortLabel}</span>
                </button>
              );
            })}

            <span className={`w-px h-4 mx-0.5 ${isLightBg ? 'bg-black/15' : 'bg-white/15'}`} />

            <button
              type="button"
              onClick={handleToggleClock}
              title={showClock ? 'Hide Clock' : 'Show Clock'}
              aria-label={showClock ? 'Hide Clock' : 'Show Clock'}
              aria-pressed={showClock}
              className={`p-1.5 rounded-full transition-colors ${
                showClock
                  ? isLightBg
                    ? 'text-black bg-black/10'
                    : 'text-white bg-white/15'
                  : isLightBg
                    ? 'text-black/50 hover:text-black hover:bg-black/5'
                    : 'text-white/55 hover:text-white hover:bg-white/10'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
            </button>

            {onExitStandby && (
              <button
                type="button"
                onClick={onExitStandby}
                title="Exit Standby Mode (Esc)"
                aria-label="Exit Standby Mode"
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors ${
                  isLightBg
                    ? 'text-black/75 hover:text-black hover:bg-black/10'
                    : 'text-white/80 hover:text-white hover:bg-white/15'
                }`}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Exit</span>
              </button>
            )}
          </LiquidGlassSurface>
        </div>
      </header>

      {/* ── Centerpiece Stage (4 Standby Designs) ── */}
      <div className="relative z-20 flex-1 min-h-0 flex items-center justify-center px-5 sm:px-10 py-2">
        {/* DESIGN 1: BIG COVER (Lumn-inspired pure album showcase, no lyrics) */}
        {design === 'cover' && (
          <div className="flex flex-col items-center justify-center text-center max-w-xl w-full animate-node-enter">
            <div className="relative flex items-center justify-center">
              {/* Framed square cover */}
              <div
                className={`relative ${
                  contained
                    ? 'w-[min(56vw,38vh,320px)] h-[min(56vw,38vh,320px)]'
                    : 'w-[min(68vw,46vh,420px)] h-[min(68vw,46vh,420px)]'
                } rounded-[24px] overflow-hidden p-[3px] transition-transform duration-300 ease-out`}
                style={{
                  transform: `scale(${bassBreath.toFixed(3)}) translateZ(0)`,
                  background: isLightBg
                    ? 'linear-gradient(145deg, rgba(0,0,0,0.08), rgba(0,0,0,0.02))'
                    : 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04))',
                  boxShadow: isLightBg
                    ? '0 26px 60px -12px rgba(0,0,0,0.22), 0 8px 20px rgba(0,0,0,0.08)'
                    : '0 32px 72px -14px rgba(0,0,0,0.82), 0 10px 28px rgba(0,0,0,0.5)',
                }}
              >
                <div className="w-full h-full rounded-[21px] overflow-hidden bg-[#121218]">
                  <ArtworkView artworkUrl={track.artwork_url} title={track.title} palette={palette} />
                </div>
              </div>
            </div>

            <div className="mt-5 sm:mt-6 max-w-md w-full px-2" style={{ textShadow: textDropShadow }}>
              <h1
                className={`${
                  contained ? 'text-lg sm:text-2xl' : 'text-xl sm:text-3xl'
                } font-bold tracking-tight leading-tight line-clamp-2`}
              >
                {track.title || 'Verse Standby'}
              </h1>
              <p className="mt-1 text-sm sm:text-base font-medium truncate" style={{ color: mutedInk }}>
                {track.artist || 'Ready'}
              </p>
            </div>
          </div>
        )}

        {/* DESIGN 2: TURNTABLE (Audiophile platter, grooved rotating vinyl & articulated tonearm, no lyrics) */}
        {design === 'turntable' && (
          <div className="flex flex-col items-center justify-center text-center max-w-xl w-full animate-node-enter">
            <div
              className={`relative ${
                contained
                  ? 'w-[min(66vw,42vh,340px)] h-[min(66vw,42vh,340px)]'
                  : 'w-[min(76vw,48vh,420px)] h-[min(76vw,48vh,420px)]'
              } rounded-[30px] p-4 sm:p-5 flex items-center justify-center`}
              style={{
                background: isLightBg
                  ? 'linear-gradient(145deg, #eceef2 0%, #d8dce4 100%)'
                  : 'linear-gradient(145deg, #1b1c24 0%, #0d0e13 58%, #15161d 100%)',
                boxShadow: isLightBg
                  ? '0 28px 64px -12px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.8)'
                  : '0 32px 80px -14px rgba(0,0,0,0.86), 0 10px 28px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.14)',
                border: isLightBg ? '1px solid rgba(0,0,0,0.1)' : '1px solid rgba(255,255,255,0.12)',
              }}
            >
              {/* Recessed Turntable Platter Well */}
              <div
                className="relative w-[86%] h-[86%] rounded-full flex items-center justify-center"
                style={{
                  background: 'radial-gradient(circle, #181920 0%, #09090c 100%)',
                  boxShadow: 'inset 0 6px 20px rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.08)',
                }}
              >
                {/* Rotating Vinyl LP */}
                <div
                  className="relative w-[92%] h-[92%] rounded-full flex items-center justify-center shadow-2xl"
                  style={{
                    transform: `rotate(${discAngle.toFixed(2)}deg) translateZ(0)`,
                    backgroundImage:
                      'repeating-radial-gradient(circle, #0e0e12 0px, #0e0e12 2px, #191920 3px, #111116 4.5px)',
                    boxShadow: '0 8px 28px rgba(0,0,0,0.7), inset 0 0 0 1px rgba(255,255,255,0.08)',
                  }}
                >
                  {/* Center Album Art Label */}
                  <div className="relative w-[39%] h-[39%] rounded-full overflow-hidden border-[3px] border-[#0a0a0d] shadow-lg">
                    <ArtworkView artworkUrl={track.artwork_url} title={track.title} palette={palette} />
                  </div>
                  {/* Brushed Center Spindle */}
                  <div
                    className="absolute w-3.5 h-3.5 rounded-full border border-black/80 shadow"
                    style={{
                      background: 'radial-gradient(circle at 35% 35%, #f4f4f6 0%, #8d919c 70%, #3d4047 100%)',
                    }}
                  />
                </div>

                {/* Fixed Specular Light Sheen over Rotating Grooves */}
                <div
                  aria-hidden="true"
                  className="absolute inset-[4%] rounded-full pointer-events-none"
                  style={{
                    background:
                      'conic-gradient(from 32deg, transparent 0deg, rgba(255,255,255,0.09) 26deg, transparent 60deg, transparent 180deg, rgba(255,255,255,0.07) 210deg, transparent 248deg)',
                  }}
                />
              </div>

              {/* Articulated Metallic Tonearm */}
              <div
                aria-hidden="true"
                className="absolute top-[7%] right-[7%] w-[24%] h-[58%] pointer-events-none origin-[76%_14%]"
                style={{
                  transform: track.playing ? 'rotate(16deg)' : 'rotate(-16deg)',
                  transition: 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {/* Gimbal Pivot Base */}
                <div
                  className="absolute top-[4%] right-[8%] w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-lg border border-black/40 flex items-center justify-center"
                  style={{
                    background: 'radial-gradient(circle at 35% 30%, #e5e7eb 0%, #6b7280 70%, #27272a 100%)',
                  }}
                >
                  <div className="w-3 h-3 rounded-full bg-[#18181b] border border-white/25" />
                </div>
                {/* Counterweight */}
                <div
                  className="absolute -top-[1%] right-[16%] w-4 h-3.5 rounded-sm shadow"
                  style={{
                    background: 'linear-gradient(90deg, #52525b, #d4d4d8, #52525b)',
                  }}
                />
                {/* Brushed Arm Wand */}
                <div
                  className="absolute top-[16%] right-[24%] w-1.5 h-[68%] rounded-full origin-top shadow-md"
                  style={{
                    background: 'linear-gradient(90deg, #9ca3af, #f3f4f6, #6b7280)',
                    transform: 'rotate(11deg)',
                  }}
                />
                {/* Accent Headshell & Cartridge */}
                <div
                  className="absolute bottom-[4%] left-[20%] w-4 h-7 rounded-[4px] shadow-md border border-white/20"
                  style={{
                    backgroundColor: palette.accent,
                    transform: 'rotate(24deg)',
                  }}
                />
              </div>

              {/* Plinth Corner Status Indicator & RPM Badge */}
              <div className="absolute bottom-3.5 left-4 flex items-center gap-2 pointer-events-none">
                <span
                  className="w-2 h-2 rounded-full transition-colors duration-300"
                  style={{
                    backgroundColor: track.playing ? palette.accent : 'rgba(160,165,175,0.6)',
                  }}
                />
                <span
                  className="text-[9px] font-mono tracking-widest uppercase"
                  style={{ color: isLightBg ? 'rgba(0,0,0,0.68)' : 'rgba(255,255,255,0.72)' }}
                >
                  33⅓ RPM
                </span>
              </div>
            </div>

            <div className="mt-4 sm:mt-5 max-w-md w-full px-2" style={{ textShadow: textDropShadow }}>
              <h1
                className={`${
                  contained ? 'text-lg sm:text-2xl' : 'text-xl sm:text-3xl'
                } font-bold tracking-tight leading-tight line-clamp-2`}
              >
                {track.title || 'Verse Standby'}
              </h1>
              <p className="mt-1 text-sm sm:text-base font-medium truncate" style={{ color: mutedInk }}>
                {track.artist || 'Ready'}
              </p>
            </div>
          </div>
        )}

        {/* DESIGN 3: VINYL SLEEVE (Cardboard album jacket + peeking sliding & spinning vinyl, no lyrics) */}
        {design === 'sleeve' && (
          <div className="flex flex-col items-center justify-center text-center max-w-2xl w-full animate-node-enter">
            <div
              className={`relative ${
                contained
                  ? 'w-[min(52vw,38vh,300px)] h-[min(52vw,38vh,300px)]'
                  : 'w-[min(58vw,44vh,380px)] h-[min(58vw,44vh,380px)]'
              }`}
              style={{
                transform: track.playing ? 'translate3d(-18%, 0, 0)' : 'translate3d(-8%, 0, 0)',
                transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Sliding Vinyl Disc Wrapper (GPU translateX behind jacket) */}
              <div
                className="absolute inset-[3%] z-0 flex items-center justify-center pointer-events-none"
                style={{
                  transform: track.playing ? 'translate3d(48%, 0, 0)' : 'translate3d(20%, 0, 0)',
                  transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {/* Rotating Grooved Vinyl Record */}
                <div
                  className="relative w-full h-full rounded-full flex items-center justify-center shadow-2xl"
                  style={{
                    transform: `rotate(${discAngle.toFixed(2)}deg) translateZ(0)`,
                    backgroundImage:
                      'repeating-radial-gradient(circle, #0d0d11 0px, #0d0d11 2px, #1a1a22 3px, #101015 4.5px)',
                    boxShadow: '0 22px 54px rgba(0,0,0,0.72), inset 0 0 0 1px rgba(255,255,255,0.1)',
                  }}
                >
                  <div className="w-[38%] h-[38%] rounded-full overflow-hidden border-[3px] border-[#09090c] shadow bg-[#121218]">
                    <ArtworkView artworkUrl={track.artwork_url} title={track.title} palette={palette} />
                  </div>
                  <div className="absolute w-3 h-3 rounded-full bg-[#09090c] border border-white/30" />
                </div>
              </div>

              {/* Front Cardboard Album Jacket Sleeve (opaque, z-10) */}
              <div
                className="relative w-full h-full rounded-[16px] overflow-hidden z-10 bg-[#121218] cursor-pointer"
                onClick={onPlayPause}
                title={track.playing ? 'Pause' : 'Play'}
                style={{
                  boxShadow: isLightBg
                    ? '0 24px 52px -12px rgba(0,0,0,0.28), 8px 0 24px rgba(0,0,0,0.12)'
                    : '0 28px 68px -12px rgba(0,0,0,0.85), 14px 0 32px rgba(0,0,0,0.55)',
                  border: isLightBg ? '1px solid rgba(0,0,0,0.12)' : '1px solid rgba(255,255,255,0.16)',
                }}
              >
                <ArtworkView artworkUrl={track.artwork_url} title={track.title} palette={palette} />
                {/* Subtle left spine crease & top sheen */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.18) 2.5%, transparent 6%, transparent 95%, rgba(0,0,0,0.22) 100%)',
                  }}
                />
              </div>
            </div>

            <div className="mt-5 sm:mt-6 max-w-md w-full px-2" style={{ textShadow: textDropShadow }}>
              <h1
                className={`${
                  contained ? 'text-lg sm:text-2xl' : 'text-xl sm:text-3xl'
                } font-bold tracking-tight leading-tight line-clamp-2`}
              >
                {track.title || 'Verse Standby'}
              </h1>
              <p className="mt-1 text-sm sm:text-base font-medium truncate" style={{ color: mutedInk }}>
                {track.artist || 'Ready'}
              </p>
            </div>
          </div>
        )}

        {/* DESIGN 4: SPLIT (Album cover on the left, synchronized lyrics on the right) */}
        {design === 'split' && (
          <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10 items-center animate-node-enter">
            {/* Left Column: Album Cover + Metadata */}
            <div className="md:col-span-5 flex flex-col items-center md:items-start text-center md:text-left">
              <div className="relative flex items-center justify-center">
                <div
                  className={`relative ${
                    contained
                      ? 'w-[min(46vw,26vh,230px)] md:w-[min(28vw,36vh,300px)]'
                      : 'w-[min(52vw,28vh,260px)] md:w-[min(32vw,42vh,360px)]'
                  } aspect-square rounded-[22px] overflow-hidden p-[2.5px] transition-transform duration-300 ease-out`}
                  style={{
                    transform: `scale(${bassBreath.toFixed(3)}) translateZ(0)`,
                    background: isLightBg
                      ? 'linear-gradient(145deg, rgba(0,0,0,0.08), rgba(0,0,0,0.02))'
                      : 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04))',
                    boxShadow: isLightBg
                      ? '0 22px 50px -12px rgba(0,0,0,0.2)'
                      : '0 28px 64px -14px rgba(0,0,0,0.82), 0 8px 24px rgba(0,0,0,0.48)',
                  }}
                >
                  <div className="w-full h-full rounded-[19px] overflow-hidden bg-[#121218]">
                    <ArtworkView artworkUrl={track.artwork_url} title={track.title} palette={palette} />
                  </div>
                </div>
              </div>

              <div className="mt-4 w-full max-w-[360px]" style={{ textShadow: textDropShadow }}>
                <h1 className="text-lg sm:text-2xl font-bold tracking-tight leading-snug line-clamp-2">
                  {track.title || 'Verse Standby'}
                </h1>
                <p className="mt-0.5 text-xs sm:text-sm font-medium truncate" style={{ color: mutedInk }}>
                  {track.artist || 'Ready'}
                  {track.album ? ` · ${track.album}` : ''}
                </p>
              </div>
            </div>

            {/* Right Column: Synchronized Lyrics */}
            <div className="md:col-span-7 w-full">
              <div
                ref={lyricsContainerRef}
                className={`w-full ${
                  contained ? 'h-[210px] md:h-[min(50vh,380px)]' : 'h-[220px] md:h-[min(58vh,480px)]'
                } overflow-y-auto no-scrollbar px-2 md:px-4 py-6 md:py-[12vh]`}
                style={{
                  maskImage: 'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
                }}
              >
                {lyrics && lyrics.length > 0 ? (
                  <div className="flex flex-col space-y-5 text-center md:text-left" style={{ textShadow: textDropShadow }}>
                    {lyrics.map((line, lIdx) => {
                      const isActive = lIdx === activeLineIdx;
                      const dist = activeLineIdx >= 0 ? Math.abs(lIdx - activeLineIdx) : lIdx;
                      const opacity = isActive
                        ? 1
                        : activeLineIdx < 0
                          ? Math.max(0.45, 0.92 - dist * 0.2)
                          : Math.max(0.28, 0.68 - dist * 0.16);
                      const scale = isActive ? 1.02 : 0.97;

                      return (
                        <div
                          key={lIdx}
                          data-standby-line={lIdx}
                          onClick={() => onSeek(line.timestamp_ms / 1000)}
                          className="cursor-pointer rounded-xl px-2 py-1 transition-[opacity,transform] duration-300 ease-out hover:opacity-95"
                          style={{
                            opacity,
                            transform: `scale(${scale}) translateZ(0)`,
                            transformOrigin: 'left center',
                          }}
                        >
                          <div
                            className="font-bold tracking-tight leading-snug"
                            style={{
                              fontSize: contained
                                ? 'clamp(1.1rem, 2.1vw, 1.75rem)'
                                : 'clamp(1.25rem, 2.5vw, 2.2rem)',
                              color: isActive
                                ? isLightBg
                                  ? '#0B0D14'
                                  : effectivePalette.text
                                : isLightBg
                                  ? 'rgba(11,13,20,0.72)'
                                  : 'rgba(255,255,255,0.78)',
                            }}
                          >
                            {line.words && line.words.length > 0
                              ? line.words.map((w, wIdx) => {
                                  const isWordActive =
                                    isActive && visualTimeMs >= w.start_ms && visualTimeMs < w.end_ms;
                                  const isWordPast = isActive && visualTimeMs >= w.end_ms;
                                  return (
                                    <span
                                      key={wIdx}
                                      className="inline-block mr-1.5"
                                      style={{
                                        color: isWordActive
                                          ? effectivePalette.accent
                                          : isWordPast
                                            ? isLightBg
                                              ? '#0B0D14'
                                              : effectivePalette.text
                                            : isActive
                                              ? isLightBg
                                                ? 'rgba(11,13,20,0.46)'
                                                : 'rgba(255,255,255,0.46)'
                                              : undefined,
                                        transition: 'color 150ms ease',
                                      }}
                                    >
                                      {w.text}
                                    </span>
                                  );
                                })
                              : line.text}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="h-full flex items-center justify-center md:justify-start">
                    <p className="text-sm sm:text-base font-medium" style={{ color: subtleInk }}>
                      Instrumental / No synced lyrics available
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Bottom Lumn-Inspired Frosted Glass Transport Dock ── */}
      <footer
        onMouseEnter={() => setChromeHovered(true)}
        onMouseLeave={() => setChromeHovered(false)}
        className="relative z-30 w-full flex flex-col items-center px-4 pb-4 sm:pb-7 shrink-0 transition-[opacity,transform] duration-300 ease-out"
        style={{
          opacity: controlsVisible ? 1 : 0,
          pointerEvents: controlsVisible ? 'auto' : 'none',
          transform: controlsVisible ? 'translate3d(0, 0, 0)' : 'translate3d(0, 10px, 0)',
        }}
      >
        <LiquidGlassSurface
          enabled={useGlass}
          cornerRadius={24}
          displacementScale={42}
          blurAmount={0.14}
          elasticity={0.04}
          tintColor={glassTint}
          className={`w-full max-w-[560px] rounded-3xl ${pillSurfaceClass}`}
          contentClassName="w-full flex flex-col gap-2.5 px-4 sm:px-5 py-3"
        >
          {/* Scrubber Bar */}
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-mono tabular-nums w-9 text-right" style={{ color: mutedInk }}>
              {formatTime(position)}
            </span>
            <div
              role="slider"
              aria-label="Track progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(position)}
              tabIndex={0}
              onClick={e => {
                if (duration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                onSeek(pct * duration);
              }}
              className={`relative flex-1 h-1.5 rounded-full cursor-pointer overflow-hidden ${
                isLightBg ? 'bg-black/15' : 'bg-white/15'
              }`}
            >
              <div
                className="absolute top-0 left-0 h-full rounded-full"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: palette.accent,
                  transition: 'width 120ms linear',
                }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums w-9" style={{ color: mutedInk }}>
              {formatTime(duration)}
            </span>
          </div>

          {/* Lumn Transport Cluster + Volume */}
          <div className="flex items-center justify-between gap-2">
            <div className="hidden sm:flex items-center gap-1.5 min-w-[100px]">
              <button
                type="button"
                onClick={() => onVolumeChange(volume > 0.01 ? 0 : 1)}
                title={volume > 0.01 ? 'Mute' : 'Unmute'}
                aria-label={volume > 0.01 ? 'Mute' : 'Unmute'}
                className={`p-1.5 rounded-full transition-colors ${
                  isLightBg ? 'text-black/60 hover:text-black hover:bg-black/5' : 'text-white/65 hover:text-white hover:bg-white/10'
                }`}
              >
                {volume <= 0.01 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                value={Math.round(volume * 100)}
                onChange={e => onVolumeChange(Number(e.target.value) / 100)}
                className="w-16 h-1 accent-[#FF5500] cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-center gap-1.5 sm:gap-2 mx-auto">
              <button
                type="button"
                onClick={() => onSeekDelta(-15)}
                title="Back 15s"
                aria-label="Back 15 seconds"
                className={`px-2 py-1.5 rounded-full text-[11px] font-mono flex items-center gap-0.5 transition-colors ${
                  isLightBg ? 'text-black/65 hover:text-black hover:bg-black/5' : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>15</span>
              </button>

              <button
                type="button"
                onClick={onPrevious}
                title="Previous Track"
                aria-label="Previous Track"
                className={`p-2 rounded-full transition-colors ${
                  isLightBg ? 'text-black/75 hover:text-black hover:bg-black/5' : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onPlayPause}
                title={track.playing ? 'Pause' : 'Play'}
                aria-label={track.playing ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95"
                style={{
                  backgroundColor: palette.accent,
                  color: getContrastingInk(palette.accent),
                  boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
                }}
              >
                {track.playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={onNext}
                title="Next Track"
                aria-label="Next Track"
                className={`p-2 rounded-full transition-colors ${
                  isLightBg ? 'text-black/75 hover:text-black hover:bg-black/5' : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onSeekDelta(15)}
                title="Forward 15s"
                aria-label="Forward 15 seconds"
                className={`px-2 py-1.5 rounded-full text-[11px] font-mono flex items-center gap-0.5 transition-colors ${
                  isLightBg ? 'text-black/65 hover:text-black hover:bg-black/5' : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
              >
                <span>15</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="hidden sm:flex items-center justify-end min-w-[100px]">
              <span className="text-[10px] font-medium uppercase tracking-wider" style={{ color: subtleInk }}>
                {STANDBY_DESIGNS.find(d => d.id === design)?.shortLabel}
              </span>
            </div>
          </div>
        </LiquidGlassSurface>
      </footer>
    </div>
  );
};
