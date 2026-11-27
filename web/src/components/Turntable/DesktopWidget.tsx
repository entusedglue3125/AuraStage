import React, { useState } from 'react';
import { Move, Pause, Play, SkipForward } from 'lucide-react';
import { AudioSpectrum, ColorPalette, TrackState, TurntableMode } from '../../types/aurastage';

interface DesktopWidgetProps {
  track: TrackState;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  mode: TurntableMode;
  onPlayPause: () => void;
  onNext: () => void;
  visible?: boolean;
}

export const DesktopWidget: React.FC<DesktopWidgetProps> = ({
  track,
  palette,
  spectrum,
  mode,
  onPlayPause,
  onNext,
  visible = true,
}) => {
  const [pos, setPos] = useState({ x: 40, y: 120 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  if (!visible) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - pos.x,
      y: e.clientY - pos.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPos({
      x: Math.max(10, Math.min(window.innerWidth - 240, e.clientX - dragOffset.x)),
      y: Math.max(10, Math.min(window.innerHeight - 240, e.clientY - dragOffset.y)),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      className="fixed z-30 select-none group"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
    >
      {/* Drag handle */}
      <div
        onMouseDown={handleMouseDown}
        className="absolute -top-3 -right-3 z-20 w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing text-white/70 hover:text-white"
        title="Drag Turntable"
      >
        <Move className="w-3.5 h-3.5" />
      </div>

      {/* MODE 1: TURNTABLE (Spinning Vinyl + Tonearm) */}
      {mode === 'turntable' && (
        <div className="relative w-52 h-52 rounded-2xl bg-black/40 backdrop-blur-xl border border-white/10 p-3 shadow-2xl flex items-center justify-center">
          {/* Turntable Platter Base */}
          <div className="relative w-44 h-44 rounded-full bg-[#111116] border border-white/10 shadow-inner flex items-center justify-center">
            {/* Spinning Vinyl Disc with Grooves (position-synced instead of 144Hz CSS spin) */}
            <div
              className="relative w-40 h-40 rounded-full bg-[#0a0a0c] border border-white/10 shadow-2xl flex items-center justify-center"
              style={{
                backgroundImage: `radial-gradient(circle, #1a1a20 20%, #0d0d10 21%, #1a1a20 40%, #0d0d10 41%, #1a1a20 60%, #0d0d10 61%, #1a1a20 80%, #0d0d10 81%)`,
                transform: `rotate(${(track.position * 102.8) % 360}deg)`,
              }}
            >
              {/* Vinyl Center Album Label */}
              <div
                className="w-14 h-14 rounded-full overflow-hidden border-2 border-white/30 bg-cover bg-center shadow-lg"
                style={{ backgroundImage: `url(${track.artwork_url})` }}
              />
              {/* Spindle hole */}
              <div className="absolute w-2 h-2 rounded-full bg-white/40 border border-black" />
            </div>

            {/* Turntable Tonearm (Pivot + Arm + Cartridge) */}
            <div
              className="absolute top-2 right-2 w-16 h-28 pointer-events-none transition-transform duration-700 ease-out origin-top-right"
              style={{
                transform: track.playing ? 'rotate(18deg)' : 'rotate(-10deg)',
              }}
            >
              {/* Tonearm base pivot */}
              <div className="absolute top-0 right-0 w-5 h-5 rounded-full bg-neutral-300 border border-neutral-500 shadow-md" />
              {/* Metallic arm bar */}
              <div className="absolute top-2.5 right-2 w-1 h-22 bg-neutral-400 rounded-full shadow" />
              {/* AuraStage Cartridge headshell */}
              <div
                className="absolute bottom-0 left-0 w-3 h-6 rounded bg-neutral-800 border border-neutral-600 transform rotate-12"
                style={{ backgroundColor: palette.accent }}
              />
            </div>
          </div>

          {/* Quick Play/Pause and Next overlay buttons */}
          <div className="absolute z-10 flex items-center space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={onPlayPause}
              className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:scale-110 active:scale-95"
            >
              {track.playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </button>
            <button
              onClick={onNext}
              className="w-8 h-8 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:scale-110 active:scale-95"
              title="Next Track"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SLEEVE (Sliding Album Jacket) */}
      {mode === 'sleeve' && (
        <div className="relative w-56 h-56 flex items-center justify-center">
          {/* Peeking Vinyl Disc */}
          <div
            className="absolute top-4 right-2 w-44 h-44 rounded-full bg-[#0a0a0c] border border-white/10 shadow-xl flex items-center justify-center"
            style={{
              transform: track.playing
                ? `translateX(24px) rotate(${(track.position * 90) % 360}deg)`
                : 'translateX(8px)',
            }}
          >
            <div
              className="w-16 h-16 rounded-full overflow-hidden border-2 border-white/20 bg-cover bg-center"
              style={{ backgroundImage: `url(${track.artwork_url})` }}
            />
          </div>

          {/* Cardboard Jacket Sleeve */}
          <div
            className="relative z-10 w-44 h-44 rounded-xl shadow-2xl border border-white/15 overflow-hidden bg-cover bg-center hover:scale-105 transition-transform"
            style={{ backgroundImage: `url(${track.artwork_url})` }}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-3">
              <span className="text-xs font-bold text-white truncate">{track.title}</span>
              <span className="text-[10px] text-white/60 truncate">{track.artist}</span>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: AURA (Glowing Orb) */}
      {mode === 'aura' && (
        <div
          className="relative w-44 h-44 rounded-full flex items-center justify-center cursor-pointer transition-transform duration-100 ease-out"
          onClick={onPlayPause}
          style={{
            transform: `scale(${1.0 + spectrum.bass * 0.15})`,
            boxShadow: `0 0 ${40 + spectrum.bass * 40}px ${palette.accent}`,
            background: `radial-gradient(circle, ${palette.accent}cc 0%, ${palette.dominant}88 60%, transparent 100%)`,
          }}
        >
          <div
            className="w-20 h-20 rounded-full overflow-hidden border-2 border-white/30 bg-cover bg-center shadow-lg"
            style={{ backgroundImage: `url(${track.artwork_url})` }}
          />
        </div>
      )}
    </div>
  );
};
