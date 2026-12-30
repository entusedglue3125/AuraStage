import React, { useEffect, useState } from 'react';
import { Headphones, KeyRound, Mic, MicOff, PhoneOff, Radio } from 'lucide-react';
import { notchApi, type DiscordStatus } from '../../../services/notchApi';
import { getContrastingInk } from '../../../services/typography';
import type { ColorPalette } from '../../../types/aurastage';

export const DiscordTool: React.FC<{ palette: ColorPalette; onStatusChange?: (s: DiscordStatus) => void }> = ({
  palette,
  onStatusChange,
}) => {
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const accentInk = getContrastingInk(palette.accent);

  const load = async () => {
    const s = await notchApi.getDiscordStatus();
    if (s) {
      setStatus(s);
      setClientId(s.clientId || '');
      onStatusChange?.(s);
    }
  };

  useEffect(() => {
    void load();
    const id = window.setInterval(load, 3000);
    return () => window.clearInterval(id);
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await notchApi.saveDiscordConfig({ clientId: clientId.trim(), clientSecret: clientSecret.trim() || undefined });
    setClientSecret('');
    setShowSetup(false);
    void load();
  };

  if (showSetup) {
    return (
      <form onSubmit={save} className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2 text-[11px]">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-white">Discord Voice RPC Setup</p>
          <p className="text-[10px] text-white/55">
            Create an app at discord.com/developers, add <code className="text-white/80">http://localhost</code> under OAuth2 Redirects, and paste credentials here.
          </p>
          <input
            type="text"
            value={clientId}
            onChange={e => setClientId(e.target.value)}
            placeholder="Client ID"
            className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
          />
          <input
            type="password"
            value={clientSecret}
            onChange={e => setClientSecret(e.target.value)}
            placeholder="Client Secret (stored locally only)"
            className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
          />
        </div>
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setShowSetup(false)} className="px-3 py-1 rounded-xl bg-white/10 text-white/75">
            Cancel
          </button>
          <button type="submit" className="px-3 py-1 rounded-xl font-bold" style={{ backgroundColor: palette.accent, color: accentInk }}>
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              status?.inCall ? 'bg-emerald-400' : status?.discordRunning ? 'bg-amber-400' : 'bg-white/25'
            }`}
          />
          <div>
            <p className="text-xs font-bold text-white leading-none">
              {status?.inCall
                ? status.channelName || 'Voice Channel'
                : status?.discordRunning
                ? 'Discord running (no active call)'
                : 'Discord not running'}
            </p>
            <p className="text-[10px] text-white/50 mt-0.5">
              {status?.configured ? 'Local RPC configured' : 'Configure Client ID to enable voice controls'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowSetup(true)}
          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/75 hover:text-white"
          title="Configure Discord RPC"
        >
          <KeyRound className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar rounded-2xl bg-white/[0.05] border border-white/10 p-2.5 flex flex-col justify-center">
        {status?.members && status.members.length > 0 ? (
          <div className="space-y-1.5">
            {status.members.map(m => (
              <div key={m.id} className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.06]">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${m.speaking ? 'bg-emerald-400 ring-2 ring-emerald-400/40' : 'bg-white/30'}`} />
                  <span className="text-xs text-white font-medium">{m.name}</span>
                </div>
                {m.mute && <MicOff className="w-3.5 h-3.5 text-red-400" />}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center text-white/45 space-y-1">
            <Radio className="w-5 h-5 mx-auto opacity-50" />
            <p className="text-xs">Join a Discord voice call to see active speakers</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={!status?.inCall}
          onClick={() => void notchApi.discordAction('toggle_mute').then(setStatus)}
          className="py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-semibold text-white flex items-center justify-center gap-1"
        >
          {status?.mute ? <MicOff className="w-3.5 h-3.5 text-red-300" /> : <Mic className="w-3.5 h-3.5" />}
          {status?.mute ? 'Unmute' : 'Mute'}
        </button>
        <button
          type="button"
          disabled={!status?.inCall}
          onClick={() => void notchApi.discordAction('toggle_deafen').then(setStatus)}
          className="py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-semibold text-white flex items-center justify-center gap-1"
        >
          <Headphones className={`w-3.5 h-3.5 ${status?.deaf ? 'text-red-300' : ''}`} />
          {status?.deaf ? 'Undeafen' : 'Deafen'}
        </button>
        <button
          type="button"
          disabled={!status?.inCall}
          onClick={() => void notchApi.discordAction('disconnect').then(setStatus)}
          className="py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 disabled:opacity-40 text-[11px] font-semibold text-red-200 flex items-center justify-center gap-1"
        >
          <PhoneOff className="w-3.5 h-3.5" /> Leave
        </button>
      </div>
    </div>
  );
};
