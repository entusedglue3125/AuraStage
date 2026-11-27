import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Check,
  Eye,
  GitBranch,
  Layers,
  MessageCircle,
  Radar,
  Sliders,
  Sparkles,
  Sticker,
  Terminal as TermIcon,
  Type,
} from 'lucide-react';
import { motionSync } from '../../services/motionSync';
import {
  BackgroundMode,
  ColorPalette,
  ColorPreset,
  LyricStyle,
  AuraStageMotionSettings,
  TurntableMode,
} from '../../types/aurastage';

interface ControlBarProps {
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  onUpdateSettings: (newSettings: AuraStageMotionSettings) => void;
  isOpen: boolean;
  onClose: () => void;
  onExited?: () => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  settings,
  palette,
  onUpdateSettings,
  isOpen,
  onClose,
  onExited,
}) => {
  const [localSettings, setLocalSettings] = useState<AuraStageMotionSettings>({ ...settings });
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isVisible, setIsVisible] = useState(isOpen);
  const [applied, setApplied] = useState(false);
  const throttleTimer = useRef<number | null>(null);
  const exitTimer = useRef<number | null>(null);

  // Sync incoming external settings to local state
  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  // Spring enter/exit animation lifecycle (cubic-bezier(0.16, 1, 0.3, 1))
  useEffect(() => {
    if (exitTimer.current !== null) {
      window.clearTimeout(exitTimer.current);
      exitTimer.current = null;
    }

    if (isOpen) {
      setIsRendered(true);
      // Double-rAF ensures clean layout registration before animating opacity and scale
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    } else {
      setIsVisible(false);
      exitTimer.current = window.setTimeout(() => {
        setIsRendered(false);
        onExited?.();
      }, 310);
    }

    return () => {
      if (exitTimer.current !== null) {
        window.clearTimeout(exitTimer.current);
      }
    };
  }, [isOpen, onExited]);

  const handleRequestClose = () => {
    onClose();
  };

  const handleApply = () => {
    onUpdateSettings(localSettings);
    motionSync.broadcastSettings(localSettings);
    setApplied(true);
    setTimeout(() => {
      setApplied(false);
      onClose();
    }, 380);
  };

  const update = <K extends keyof AuraStageMotionSettings>(key: K, val: AuraStageMotionSettings[K]) => {
    const updated = { ...localSettings, [key]: val };
    setLocalSettings(updated);

    // Broadcast instantaneously to view=background via BroadcastChannel (< 1ms)
    motionSync.broadcastSettings(updated);

    // Throttle continuous physics sliders to lock 60fps and prevent layout thrashing
    if (key === 'scatter' || key === 'lean') {
      if (throttleTimer.current !== null) {
        window.clearTimeout(throttleTimer.current);
      }
      throttleTimer.current = window.setTimeout(() => {
        onUpdateSettings(updated);
        throttleTimer.current = null;
      }, 25);
    } else {
      onUpdateSettings(updated);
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
  ];

  const backgrounds: { id: BackgroundMode; label: string }[] = [
    { id: 'aura', label: 'Aura Fluid' },
    { id: 'album', label: 'Album Vignette' },
    { id: 'black', label: 'Black #050505' },
    { id: 'white', label: 'Pure White' },
  ];

  const presets: { id: ColorPreset; label: string; color: string }[] = [
    { id: 'album', label: 'Album Palette', color: palette.accent },
    { id: 'orange', label: 'AuraStage Orange', color: '#FF5500' },
    { id: 'monochrome', label: 'Monochrome', color: '#FFFFFF' },
    { id: 'neon', label: 'Neon Cyan', color: '#00F0FF' },
    { id: 'sunset', label: 'Sunset Coral', color: '#FF3366' },
  ];

  const turntables: { id: TurntableMode; label: string }[] = [
    { id: 'turntable', label: 'Turntable' },
    { id: 'sleeve', label: 'Sleeve' },
    { id: 'aura', label: 'Aura Orb' },
  ];

  if (!isRendered) return null;

  return (
    <div
      onClick={handleRequestClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-3 bg-black/60 backdrop-blur-sm select-none transition-opacity duration-[300ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        onClick={e => e.stopPropagation()}
        className={`relative w-full max-w-[500px] h-[590px] max-h-[calc(100vh-20px)] rounded-3xl bg-[#121218] border border-white/15 shadow-2xl flex flex-col text-white overflow-hidden transform transition-[opacity,transform] duration-[300ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isVisible
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-[0.92] translate-y-3'
        }`}
        style={{
          boxShadow: `0 25px 60px rgba(0,0,0,0.9), 0 0 30px ${palette.accent}22`,
          willChange: isVisible ? 'auto' : 'opacity, transform',
        }}
      >
        {/* Header - Pinned at top */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0 bg-[#121218]">
          <div className="flex items-center space-x-2">
            <Sliders className="w-4 h-4" style={{ color: palette.accent }} />
            <h2 className="text-sm font-bold tracking-tight">AuraStage Settings & Styles</h2>
          </div>
          <button
            onClick={handleRequestClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs text-white/70 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body - Optimized padding and spacing */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 space-y-3.5 modal-scrollbar">
          {/* Section 1: Lyric Style (11 Signature Styles) */}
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
                        ? 'bg-white/20 text-white font-bold border border-white/30 scale-102'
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

          {/* Section 5: Beat Glow Rim & Turntable Mode & Wallpaper Mode */}
          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            {/* Beat Glow Rim */}
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-xs font-medium text-white/75">Lumn Edge Glow</span>
              <button
                onClick={() => update('beatGlowEnabled', !localSettings.beatGlowEnabled)}
                className={`w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
                  localSettings.beatGlowEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
              </button>
            </div>

            {/* Desktop Turntable Mode */}
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-xs font-medium text-white/75">Widget</span>
              <select
                value={localSettings.turntableMode}
                onChange={e => update('turntableMode', e.target.value as TurntableMode)}
                className="bg-[#1C1C26] text-xs font-semibold text-white border border-white/20 rounded-lg px-2.5 py-1 outline-none cursor-pointer hover:border-white/35"
                style={{ colorScheme: 'dark' }}
              >
                {turntables.map(t => (
                  <option key={t.id} value={t.id} className="bg-[#121218] text-white">
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 6: Island Appearance & Weather Controls */}
          <div className="grid grid-cols-3 gap-2">
            {/* Island Shape */}
            <div className="flex flex-col space-y-1 p-2 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Island Shape</span>
              <div className="flex space-x-1">
                {(['floating', 'classic'] as const).map(shape => (
                  <button
                    key={shape}
                    onClick={() => update('islandShape', shape)}
                    className={`flex-1 py-1 px-1 rounded-lg text-[11px] font-medium capitalize transition-all ${
                      localSettings.islandShape === shape
                        ? 'bg-white/20 text-white border border-white/30 font-bold'
                        : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {shape}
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

            {/* Weather Toggle */}
            <div className="flex flex-col justify-between p-2 rounded-2xl bg-white/5 border border-white/10">
              <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider">Weather Island</span>
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[11px] text-white/70">MET Norway</span>
                <button
                  onClick={() => update('weatherEnabled', !localSettings.weatherEnabled)}
                  className={`w-8 h-4.5 rounded-full transition-colors flex items-center p-0.5 ${
                    localSettings.weatherEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer: Apply & Save Button - Pinned at bottom */}
        <div className="px-5 py-3 flex items-center justify-between border-t border-white/10 bg-[#0E0E14] shrink-0">
          <button
            onClick={handleRequestClose}
            className="px-4 py-1.5 rounded-xl text-xs font-medium text-white/60 hover:text-white hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleApply}
            className="px-5 py-1.5 rounded-xl text-xs font-bold text-white shadow-lg flex items-center space-x-1.5 transition-all transform hover:scale-105 active:scale-95"
            style={{
              backgroundColor: palette.accent,
              boxShadow: `0 0 20px ${palette.accent}66`,
            }}
          >
            {applied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Applied!</span>
              </>
            ) : (
              <span>Apply Settings</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
