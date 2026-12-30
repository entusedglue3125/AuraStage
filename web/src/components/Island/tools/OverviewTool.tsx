import React, { useEffect, useState } from 'react';
import {
  BellOff,
  CloudSun,
  Disc3,
  Eye,
  EyeOff,
  Gamepad2,
  Mic,
  Pause,
  Play,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { notchApi, type FocusState, type PrivacyStatus, type VolumeState } from '../../../services/notchApi';
import type { IslandTabId } from '../../../services/islandModel';
import type { AuraStageMotionSettings, ColorPalette, TrackState } from '../../../types/aurastage';

interface OverviewToolProps {
  track: TrackState;
  palette: ColorPalette;
  clockTime: string;
  dateLabel: string;
  weatherTemp?: string;
  settings: AuraStageMotionSettings;
  privacy: PrivacyStatus;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
  onNavigate: (tab: IslandTabId) => void;
  onPlayPause: () => void;
}

export const OverviewTool: React.FC<OverviewToolProps> = ({
  track,
  palette,
  clockTime,
  dateLabel,
  weatherTemp,
  settings,
  privacy,
  onUpdateSettings,
  onNavigate,
  onPlayPause,
}) => {
  const [focus, setFocus] = useState<FocusState>({ supported: false, active: false, kind: 'dnd' });
  const [volume, setVolume] = useState<VolumeState>({ supported: false, level: 0.75, muted: false });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void notchApi.getFocus().then(f => alive && setFocus(f));
      if (!dragging) {
        void notchApi.getSystemVolume().then(v => alive && setVolume(v));
      }
    };
    load();
    const id = window.setInterval(load, 2500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [dragging]);

  const toggleFocus = async () => {
    if (!focus.supported) return;
    const next = !focus.active;
    setFocus(f => ({ ...f, active: next }));
    try {
      const updated = await notchApi.setFocus(next);
      setFocus(updated);
    } catch {}
  };

  const applyVolume = (lvl: number, muted = false) => {
    const clamped = Math.max(0, Math.min(1, Math.round(lvl * 100) / 100));
    setVolume(v => ({ ...v, level: clamped, muted }));
    void notchApi.setSystemVolume({ level: clamped, muted }).then(setVolume).catch(() => {});
  };

  const level = volume.muted ? 0 : volume.level;
  const artworkBg = track.artwork_url ? `url("${encodeURI(track.artwork_url)}")` : undefined;
  const presenting = Boolean(settings.notchPresentationMode);
  const gaming = settings.notchGamingMode && settings.notchGamingMode !== 'off';

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 pt-2">
      {/* Top Row: Clock + Weather Chip */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-2xl font-bold text-white tracking-tight tabular-nums leading-none">{clockTime}</p>
          <p className="text-[11px] text-white/55 mt-1">{dateLabel}</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('weather')}
          className="px-3 py-2 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 flex items-center gap-2 transition-colors"
        >
          <CloudSun className="w-5 h-5 text-amber-300" />
          <div className="text-left">
            <p className="text-sm font-bold text-white tabular-nums leading-none">{weatherTemp || '—'}</p>
            <p className="text-[9.5px] text-white/50 mt-0.5 truncate max-w-[90px]">
              {settings.notchWeatherCity || 'Weather'}
            </p>
          </div>
        </button>
      </div>

      {/* Mini Now Playing Card */}
      <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.07] border border-white/10">
        <button
          type="button"
          onClick={() => onNavigate('player')}
          className="flex items-center gap-3 flex-1 min-w-0 text-left"
        >
          <div
            className="w-10 h-10 rounded-xl bg-cover bg-center border border-white/15 shrink-0 flex items-center justify-center bg-[#14151c]"
            style={{ backgroundImage: artworkBg }}
          >
            {!artworkBg && <Disc3 className="w-4 h-4 text-white/40" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{track.title || 'Nothing Playing'}</p>
            <p className="text-[11px] text-white/55 truncate">{track.artist || 'Open a media player'}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={onPlayPause}
          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform hover:scale-105 active:scale-95"
          style={{ backgroundColor: palette.accent, color: '#0b0b10' }}
          title={track.playing ? 'Pause' : 'Play'}
        >
          {track.playing ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
        </button>
      </div>

      {/* Quick Toggles Row */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={toggleFocus}
          disabled={!focus.supported}
          className={`p-2 rounded-xl border text-left transition-colors disabled:opacity-45 ${
            focus.active
              ? 'bg-white text-[#0b0b10] border-white'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/10'
          }`}
        >
          <BellOff className="w-3.5 h-3.5 mb-1" />
          <p className="text-[10.5px] font-semibold leading-tight">DND Focus</p>
          <p className={`text-[9.5px] ${focus.active ? 'text-black/60' : 'text-white/45'}`}>
            {focus.supported ? (focus.active ? 'On' : 'Off') : 'N/A'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onUpdateSettings?.({ ...settings, notchPresentationMode: !presenting })}
          className={`p-2 rounded-xl border text-left transition-colors ${
            presenting
              ? 'bg-amber-400/20 text-amber-200 border-amber-400/40'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/10'
          }`}
        >
          {presenting ? <EyeOff className="w-3.5 h-3.5 mb-1" /> : <Eye className="w-3.5 h-3.5 mb-1" />}
          <p className="text-[10.5px] font-semibold leading-tight">Present</p>
          <p className="text-[9.5px] text-white/50">{presenting ? 'Redacted' : 'Visible'}</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings?.({
              ...settings,
              notchGamingMode: gaming ? 'off' : 'fullscreen',
            })
          }
          className={`p-2 rounded-xl border text-left transition-colors ${
            gaming
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
              : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/10'
          }`}
        >
          <Gamepad2 className="w-3.5 h-3.5 mb-1" />
          <p className="text-[10.5px] font-semibold leading-tight">Gaming</p>
          <p className="text-[9.5px] text-white/50 capitalize">{settings.notchGamingMode || 'off'}</p>
        </button>
      </div>

      {/* System Volume Slider + Privacy Pills */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white/[0.07] border border-white/10">
          <button
            type="button"
            onClick={() => applyVolume(volume.level, !volume.muted)}
            className="text-white/70 hover:text-white shrink-0"
            title={volume.muted ? 'Unmute' : 'Mute'}
          >
            {volume.muted || level === 0 ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <div
            role="slider"
            aria-label="System volume"
            aria-valuenow={Math.round(level * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            tabIndex={0}
            onPointerDown={e => {
              setDragging(true);
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              applyVolume((e.clientX - rect.left) / rect.width, false);
            }}
            onPointerMove={e => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const rect = e.currentTarget.getBoundingClientRect();
              applyVolume((e.clientX - rect.left) / rect.width, false);
            }}
            onPointerUp={() => setDragging(false)}
            onWheel={e => applyVolume(level + (e.deltaY < 0 ? 0.04 : -0.04), false)}
            className="relative flex-1 h-4 rounded-full bg-white/10 overflow-hidden cursor-pointer touch-none"
          >
            <div
              className="absolute inset-y-0 left-0 right-0 origin-left rounded-full"
              style={{
                transform: `scaleX(${level})`,
                backgroundColor: palette.accent,
                transition: dragging ? 'none' : 'transform 120ms ease-out',
              }}
            />
          </div>
          <span className="text-[10.5px] font-mono tabular-nums text-white/70 w-8 text-right">
            {Math.round(level * 100)}%
          </span>
        </div>

        {(privacy.mic || privacy.camera || privacy.screen) && (
          <div className="flex items-center gap-1.5 text-[9.5px] text-white/70">
            {privacy.mic && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                <Mic className="w-2.5 h-2.5" /> Mic active
              </span>
            )}
            {privacy.camera && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                <Video className="w-2.5 h-2.5" /> Camera active
              </span>
            )}
            {privacy.screen && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-300">
                Screen recording
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
