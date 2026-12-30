import React from 'react';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { DEFAULT_NOTCH_TOOLS_ORDER, getNotchToolMeta, type IslandTabId } from '../../../services/islandModel';
import type { AuraStageMotionSettings } from '../../../types/aurastage';

const HEADER_CORE_TABS: IslandTabId[] = ['player', 'lyrics', 'stage'];

interface NotchToolsManagerProps {
  settings: AuraStageMotionSettings;
  onUpdateSettings: (next: AuraStageMotionSettings) => void;
  onClose: () => void;
}

export const NotchToolsManager: React.FC<NotchToolsManagerProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const order = (
    settings.notchToolsOrder && settings.notchToolsOrder.length > 0
      ? settings.notchToolsOrder
      : DEFAULT_NOTCH_TOOLS_ORDER
  ) as IslandTabId[];
  const dockOrder = order.filter(id => !HEADER_CORE_TABS.includes(id));
  const enabled = new Set<string>(
    settings.notchEnabledTools && settings.notchEnabledTools.length > 0
      ? settings.notchEnabledTools
      : DEFAULT_NOTCH_TOOLS_ORDER,
  );

  const toggle = (id: IslandTabId) => {
    const next = new Set(enabled);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onUpdateSettings({ ...settings, notchEnabledTools: Array.from(next) });
  };

  const move = (dockIdx: number, dir: -1 | 1) => {
    const targetDockIdx = dockIdx + dir;
    if (targetDockIdx < 0 || targetDockIdx >= dockOrder.length) return;
    const fromFullIdx = order.indexOf(dockOrder[dockIdx]);
    const toFullIdx = order.indexOf(dockOrder[targetDockIdx]);
    if (fromFullIdx < 0 || toFullIdx < 0) return;
    const copy = [...order];
    [copy[fromFullIdx], copy[toFullIdx]] = [copy[toFullIdx], copy[fromFullIdx]];
    onUpdateSettings({ ...settings, notchToolsOrder: copy });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-white">Customize Notch Tools & Preferences</p>
        <button type="button" onClick={onClose} className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Global Prefs */}
      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
        <button
          type="button"
          onClick={() => onUpdateSettings({ ...settings, notchClockFormat: settings.notchClockFormat === '12h' ? '24h' : '12h' })}
          className="px-2 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold"
        >
          Clock: {settings.notchClockFormat === '12h' ? '12h' : '24h'}
        </button>
        <button
          type="button"
          onClick={() => onUpdateSettings({ ...settings, notchTempUnit: settings.notchTempUnit === 'f' ? 'c' : 'f' })}
          className="px-2 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold"
        >
          Unit: °{(settings.notchTempUnit || 'c').toUpperCase()}
        </button>
        <button
          type="button"
          onClick={() => onUpdateSettings({ ...settings, notchFocusLook: settings.notchFocusLook === 'fade' ? 'thin_line' : 'fade' })}
          className="px-2 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold"
        >
          Focus: {settings.notchFocusLook === 'fade' ? 'Fade' : 'Line'}
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1 pr-0.5">
        {dockOrder.map((id, idx) => {
          const meta = getNotchToolMeta(id);
          const on = enabled.has(id);
          return (
            <div
              key={id}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-[11px]"
            >
              <button type="button" onClick={() => toggle(id)} className="flex items-center gap-2 flex-1 text-left">
                <span className={`w-4 h-4 rounded-md border flex items-center justify-center ${on ? 'bg-white border-white text-black' : 'border-white/30'}`}>
                  {on && <Check className="w-3 h-3" />}
                </span>
                <span className={on ? 'text-white font-medium' : 'text-white/45'}>{meta.label}</span>
              </button>
              <div className="flex items-center gap-0.5">
                <button type="button" disabled={idx === 0} onClick={() => move(idx, -1)} className="p-1 rounded hover:bg-white/15 disabled:opacity-25 text-white/70">
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button type="button" disabled={idx === dockOrder.length - 1} onClick={() => move(idx, 1)} className="p-1 rounded hover:bg-white/15 disabled:opacity-25 text-white/70">
                  <ArrowDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
