import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { notchApi, type MixerApp, type VolumeState } from '../../../services/notchApi';

interface PlayerMixerDrawerProps {
  accentColor: string;
  playingSource?: string;
}

export const PlayerMixerDrawer: React.FC<PlayerMixerDrawerProps> = ({ accentColor, playingSource }) => {
  const [system, setSystem] = useState<VolumeState>({ supported: false, level: 1, muted: false });
  const [apps, setApps] = useState<MixerApp[]>([]);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (holding) return;
      void notchApi.getMixer().then(res => {
        if (!alive || holding) return;
        setSystem(res.system);
        setApps(res.apps);
      });
    };
    load();
    const id = window.setInterval(load, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [holding]);

  const sortedApps = [...apps].sort((a, b) => {
    const src = (playingSource || '').toLowerCase();
    const aMatch = src && a.name.toLowerCase().includes(src) ? 1 : 0;
    const bMatch = src && b.name.toLowerCase().includes(src) ? 1 : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    return Number(b.active) - Number(a.active);
  });

  const updateRow = (id: string, patch: { level?: number; muted?: boolean }) => {
    if (id === 'system') {
      setSystem(prev => ({
        ...prev,
        level: patch.level ?? prev.level,
        muted: patch.muted ?? prev.muted,
      }));
    } else {
      setApps(prev =>
        prev.map(a =>
          a.id === id ? { ...a, level: patch.level ?? a.level, muted: patch.muted ?? a.muted } : a,
        ),
      );
    }
    void notchApi.setMixerApp(id, patch).then(res => {
      setSystem(res.system);
      setApps(res.apps);
    }).catch(() => {});
  };

  const rows: Array<{ id: string; name: string; level: number; muted: boolean }> = [
    ...sortedApps.map(a => ({ id: a.id, name: a.name, level: a.level, muted: a.muted })),
    { id: 'system', name: 'System Master', level: system.level, muted: system.muted },
  ];

  return (
    <div className="mt-1.5 pt-2 border-t border-white/10 space-y-1.5 max-h-[112px] overflow-y-auto modal-scrollbar pr-0.5">
      {rows.map(row => {
        const eff = row.muted ? 0 : row.level;
        return (
          <div key={row.id} className="flex items-center gap-2 text-[10.5px]">
            <button
              type="button"
              onClick={() => updateRow(row.id, { muted: !row.muted })}
              className="w-5 h-5 rounded-md flex items-center justify-center hover:bg-white/10 text-white/70 hover:text-white shrink-0"
              title={row.muted ? `Unmute ${row.name}` : `Mute ${row.name}`}
            >
              {row.muted || eff === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-red-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="w-24 truncate text-white/80 font-medium shrink-0">{row.name}</span>
            <div
              role="slider"
              aria-label={`${row.name} volume`}
              aria-valuenow={Math.round(eff * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              tabIndex={0}
              onPointerDown={e => {
                setHolding(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                const r = e.currentTarget.getBoundingClientRect();
                updateRow(row.id, { level: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), muted: false });
              }}
              onPointerMove={e => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const r = e.currentTarget.getBoundingClientRect();
                updateRow(row.id, { level: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), muted: false });
              }}
              onPointerUp={() => setHolding(false)}
              onWheel={e => {
                const step = e.shiftKey ? 0.1 : 0.03;
                updateRow(row.id, { level: Math.max(0, Math.min(1, eff + (e.deltaY < 0 ? step : -step))), muted: false });
              }}
              className="relative flex-1 h-2.5 rounded-full bg-white/12 overflow-hidden cursor-pointer touch-none"
            >
              <div
                className="absolute inset-y-0 left-0 right-0 origin-left rounded-full"
                style={{
                  transform: `scaleX(${eff})`,
                  backgroundColor: row.id === 'system' ? 'rgba(255,255,255,0.85)' : accentColor,
                }}
              />
            </div>
            <span className="w-7 text-right font-mono tabular-nums text-white/55 text-[9.5px]">
              {Math.round(eff * 100)}
            </span>
          </div>
        );
      })}
    </div>
  );
};
