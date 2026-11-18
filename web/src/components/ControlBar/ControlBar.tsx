import React, { useState } from 'react';
import {
  Check,
  Eye,
  Layers,
  Sliders,
  Sparkles,
  Terminal as TermIcon,
  Type,
} from 'lucide-react';
import {
  BackgroundMode,
  ColorPalette,
  ColorPreset,
  LyricStyle,
  NeedleMotionSettings,
  TurntableMode,
} from '../../types/needle';

interface ControlBarProps {
  settings: NeedleMotionSettings;
  palette: ColorPalette;
  onUpdateSettings: (newSettings: NeedleMotionSettings) => void;
  isOpen: boolean;
  onClose: () => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  settings,
  palette,
  onUpdateSettings,
  isOpen,
  onClose,
}) => {
  const [localSettings, setLocalSettings] = useState<NeedleMotionSettings>({ ...settings });
  const [applied, setApplied] = useState(false);

  if (!isOpen) return null;

  const handleApply = () => {
    onUpdateSettings(localSettings);
    setApplied(true);
    setTimeout(() => {
      setApplied(false);
      onClose();
    }, 500);
  };

  const update = <K extends keyof NeedleMotionSettings>(key: K, val: NeedleMotionSettings[K]) => {
    const updated = { ...localSettings, [key]: val };
    setLocalSettings(updated);
    // Instant live preview
    onUpdateSettings(updated);
  };

  const styles: { id: LyricStyle; label: string; icon: React.ReactNode }[] = [
    { id: 'big_words', label: 'Big Words', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'lines', label: 'Lines', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'lens', label: 'Lens', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'stars', label: 'Stars', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'terminal', label: 'Terminal', icon: <TermIcon className="w-3.5 h-3.5" /> },
  ];

  const backgrounds: { id: BackgroundMode; label: string }[] = [
    { id: 'aura', label: 'Aura Fluid' },
    { id: 'album', label: 'Album Vignette' },
    { id: 'black', label: 'Black #050505' },
    { id: 'white', label: 'Pure White' },
  ];

  const presets: { id: ColorPreset; label: string; color: string }[] = [
    { id: 'album', label: 'Album Palette', color: palette.accent },
    { id: 'orange', label: 'Needle Orange', color: '#FF5500' },
    { id: 'monochrome', label: 'Monochrome', color: '#FFFFFF' },
    { id: 'neon', label: 'Neon Cyan', color: '#00F0FF' },
    { id: 'sunset', label: 'Sunset Coral', color: '#FF3366' },
  ];

  const turntables: { id: TurntableMode; label: string }[] = [
    { id: 'turntable', label: 'Turntable' },
    { id: 'sleeve', label: 'Sleeve' },
    { id: 'aura', label: 'Aura Orb' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm select-none animate-fadeIn">
      <div
        className="relative w-full max-w-lg rounded-3xl bg-[#121218]/90 backdrop-blur-2xl border border-white/15 p-6 shadow-2xl flex flex-col space-y-6 text-white"
        style={{ boxShadow: `0 25px 60px rgba(0,0,0,0.9), 0 0 40px ${palette.accent}22` }}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center space-x-2">
            <Sliders className="w-4 h-4" style={{ color: palette.accent }} />
            <h2 className="text-base font-bold tracking-tight">Needle Settings & Styles</h2>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-xs text-white/70 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Section 1: Lyric Style (5 Signature Styles) */}
        <div className="flex flex-col space-y-2">
          <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
            Kinetic Lyrics Style
          </label>
          <div className="grid grid-cols-5 gap-1.5">
            {styles.map(s => {
              const active = localSettings.style === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => update('style', s.id)}
                  className={`flex flex-col items-center justify-center py-2.5 px-1 rounded-xl text-xs font-medium transition-all ${
                    active
                      ? 'bg-white/20 text-white font-bold border border-white/30 scale-102'
                      : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
                  }`}
                  style={active ? { color: palette.accent } : undefined}
                >
                  <span className="mb-1">{s.icon}</span>
                  <span className="text-[11px] truncate">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Big Words Scatter & Lean Physics Sliders */}
        {localSettings.style === 'big_words' && (
          <div className="grid grid-cols-2 gap-4 p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="flex flex-col space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-white/60 font-medium">Scatter</span>
                <span className="font-mono text-white/80">{localSettings.scatter}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={localSettings.scatter}
                onChange={e => update('scatter', parseInt(e.target.value, 10))}
                className="w-full accent-[#FF5500] cursor-pointer"
              />
            </div>

            <div className="flex flex-col space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-white/60 font-medium">Lean Angle</span>
                <span className="font-mono text-white/80">{localSettings.lean}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={localSettings.lean}
                onChange={e => update('lean', parseInt(e.target.value, 10))}
                className="w-full accent-[#FF5500] cursor-pointer"
              />
            </div>
          </div>
        )}

        {/* Section 3: Background Mode */}
        <div className="flex flex-col space-y-2">
          <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
            Background Mode
          </label>
          <div className="grid grid-cols-4 gap-2">
            {backgrounds.map(b => {
              const active = localSettings.background === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => update('background', b.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-medium text-center transition-all ${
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
        <div className="flex flex-col space-y-2">
          <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
            Color Palette Preset
          </label>
          <div className="flex flex-wrap gap-2">
            {presets.map(p => {
              const active = localSettings.colorPreset === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => update('colorPreset', p.id)}
                  className={`flex items-center space-x-1.5 py-1.5 px-3 rounded-full text-xs font-medium transition-all ${
                    active
                      ? 'bg-white/20 text-white border border-white/30'
                      : 'bg-white/5 text-white/50 hover:bg-white/10'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 5: Beat Glow Rim & Turntable Mode */}
        <div className="grid grid-cols-2 gap-4 pt-1">
          {/* Beat Glow Rim */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-xs font-medium text-white/70">Beat Glow Rim</span>
            <button
              onClick={() => update('beatGlowEnabled', !localSettings.beatGlowEnabled)}
              className={`w-10 h-6 rounded-full transition-colors flex items-center p-1 ${
                localSettings.beatGlowEnabled ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-md" />
            </button>
          </div>

          {/* Desktop Turntable Mode */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-xs font-medium text-white/70">Widget</span>
            <select
              value={localSettings.turntableMode}
              onChange={e => update('turntableMode', e.target.value as TurntableMode)}
              className="bg-transparent text-xs font-medium text-white outline-none cursor-pointer"
            >
              {turntables.map(t => (
                <option key={t.id} value={t.id} className="bg-[#121218] text-white">
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Footer: Apply & Save Button */}
        <div className="pt-2 flex justify-end space-x-3 border-t border-white/10">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-white/60 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleApply}
            className="px-6 py-2 rounded-xl text-xs font-bold text-white shadow-lg flex items-center space-x-1.5 transition-all transform hover:scale-105 active:scale-95"
            style={{
              backgroundColor: palette.accent,
              boxShadow: `0 0 20px ${palette.accent}66`,
            }}
          >
            {applied ? (
              <>
                <Check className="w-4 h-4" />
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
