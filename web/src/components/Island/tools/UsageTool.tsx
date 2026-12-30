import React, { useEffect, useState } from 'react';
import { CheckCircle2, CircleDashed, RefreshCw } from 'lucide-react';
import { notchApi, type AiUsageProvider } from '../../../services/notchApi';

export const UsageTool: React.FC = () => {
  const [providers, setProviders] = useState<AiUsageProvider[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setProviders(await notchApi.getUsage());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-[10.5px] text-white/55">Local AI CLI logins (read-only metadata)</p>
        <button
          type="button"
          onClick={load}
          className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/70 hover:text-white"
          title="Refresh"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 flex-1 min-h-0 overflow-y-auto modal-scrollbar pr-0.5">
        {providers.map(p => (
          <div
            key={p.id}
            className="p-2.5 rounded-2xl bg-white/[0.06] border border-white/10 flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-bold text-white truncate">{p.name}</span>
              {p.signedIn ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <CircleDashed className="w-4 h-4 text-white/30 shrink-0" />
              )}
            </div>
            <div>
              <p className="text-[10.5px] text-white/80 truncate">{p.accountHint}</p>
              <p className="text-[9.5px] text-white/45 line-clamp-2 mt-0.5">{p.details}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
