import React, { useEffect, useState } from 'react';
import { Cpu, Gamepad2, HardDrive, Wifi } from 'lucide-react';
import { notchApi, type SystemStats } from '../../../services/notchApi';
import type { AuraStageMotionSettings, ColorPalette, NotchGamingMode } from '../../../types/aurastage';

function Sparkline({ values, color, max = 100 }: { values: number[]; color: string; max?: number }) {
  if (values.length < 2) return <div className="w-24 h-6" />;
  const w = 96;
  const h = 24;
  const top = Math.max(max, ...values, 1);
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (Math.max(0, v) / top) * (h - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface SystemToolProps {
  palette: ColorPalette;
  settings: AuraStageMotionSettings;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
}

export const SystemTool: React.FC<SystemToolProps> = ({ palette, settings, onUpdateSettings }) => {
  const [stats, setStats] = useState<SystemStats | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void notchApi.getSystem().then(s => alive && s && setStats(s));
    };
    load();
    const id = window.setInterval(load, 1500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const hist = stats?.history || [];
  const gm: NotchGamingMode = settings.notchGamingMode || 'off';

  const rows = [
    {
      icon: <Cpu className="w-3.5 h-3.5 text-sky-300" />,
      label: 'CPU',
      sub: stats?.cpuName || 'Processor',
      val: stats ? `${Math.round(stats.cpuPct)}%` : '—',
      spark: hist.map(p => p.cpu),
      color: '#38bdf8',
      max: 100,
    },
    {
      icon: <HardDrive className="w-3.5 h-3.5 text-violet-300" />,
      label: 'RAM',
      sub: stats ? `${stats.ramUsedGb} / ${stats.ramTotalGb} GB` : 'Memory',
      val: stats ? `${Math.round(stats.ramPct)}%` : '—',
      spark: hist.map(p => p.ram),
      color: '#a78bfa',
      max: 100,
    },
    {
      icon: <Gamepad2 className="w-3.5 h-3.5 text-emerald-300" />,
      label: 'GPU',
      sub: stats?.gpu ? `${stats.gpu.name} · ${(stats.gpu.vramUsedMb / 1024).toFixed(1)} GB` : 'No NVIDIA GPU detected',
      val: stats?.gpu ? `${Math.round(stats.gpu.utilPct)}%` : '—',
      spark: hist.map(p => p.gpu),
      color: palette.accent,
      max: 100,
    },
    {
      icon: <Wifi className="w-3.5 h-3.5 text-amber-300" />,
      label: 'Ping',
      sub: '1.1.1.1 TCP',
      val: stats?.pingMs != null ? `${Math.round(stats.pingMs)} ms` : '—',
      spark: hist.map(p => p.ping ?? 0),
      color: '#fbbf24',
      max: 120,
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2">
      <div className="space-y-1.5">
        {rows.map(r => (
          <div key={r.label} className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10">
            {r.icon}
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold text-white leading-none">{r.label}</p>
              <p className="text-[9.5px] text-white/45 truncate mt-0.5">{r.sub}</p>
            </div>
            <Sparkline values={r.spark} color={r.color} max={r.max} />
            <span className="w-12 text-right text-xs font-bold tabular-nums text-white shrink-0">{r.val}</span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-[10.5px]">
        <span className="text-white/65 font-medium">Closed-Notch Gaming Bar</span>
        <div className="flex items-center gap-1">
          {(['off', 'fullscreen', 'always'] as const).map(mode => (
            <button
              key={mode}
              type="button"
              onClick={() => onUpdateSettings?.({ ...settings, notchGamingMode: mode })}
              className={`px-2 py-0.5 rounded-full capitalize font-semibold ${
                gm === mode ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
