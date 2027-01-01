import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bot, RefreshCw } from 'lucide-react';
import { notchApi, type AgentStatus, type RunningAgent } from '../../../services/notchApi';

interface AgentsToolProps {
  onAgentsChange?: (agents: RunningAgent[]) => void;
}

const STATUS_STYLE: Record<AgentStatus, { dot: string; label: string; text: string; pulse?: boolean }> = {
  working: { dot: 'bg-emerald-400', label: 'Working', text: 'text-emerald-300', pulse: true },
  running: { dot: 'bg-emerald-400/90', label: 'Running', text: 'text-emerald-300/90' },
  waiting: { dot: 'bg-amber-400', label: 'Waiting', text: 'text-amber-300', pulse: true },
  error: { dot: 'bg-rose-400', label: 'Error', text: 'text-rose-300' },
  idle: { dot: 'bg-white/35', label: 'Idle', text: 'text-white/50' },
  done: { dot: 'bg-sky-400', label: 'Done', text: 'text-sky-300' },
};

function formatMemory(mb: number): string {
  if (!mb || mb <= 0) return '';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

export const AgentsTool: React.FC<AgentsToolProps> = ({ onAgentsChange }) => {
  const [agents, setAgents] = useState<RunningAgent[]>([]);
  const [loading, setLoading] = useState(false);
  const [focusingId, setFocusingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'muted' } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((text: string, tone: 'ok' | 'muted' = 'ok') => {
    setNotice({ text, tone });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2400);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const list = await notchApi.getAgents();
      setAgents(list);
      onAgentsChange?.(list);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [onAgentsChange]);

  useEffect(() => {
    void load(false);
    const id = window.setInterval(() => {
      void load(true);
    }, 3000);
    return () => {
      window.clearInterval(id);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, [load]);

  const handleFocus = async (agent: RunningAgent) => {
    setFocusingId(agent.id);
    try {
      const res = await notchApi.focusAgent(agent);
      if (res.focused) {
        showNotice(`Opened ${agent.name}`, 'ok');
      } else {
        showNotice(`${agent.name} is running headless (no desktop window)`, 'muted');
      }
    } catch {
      showNotice(`Could not focus ${agent.name}`, 'muted');
    } finally {
      setFocusingId(null);
    }
  };

  const activeCount = agents.filter(a => a.status === 'working' || a.status === 'running' || a.status === 'waiting').length;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-white/85 truncate">
            {activeCount > 0 ? `${activeCount} active` : 'No active agents'}
          </span>
          <span className="text-[10px] text-white/40 truncate">
            {notice ? notice.text : 'Click an agent to open & focus'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void load(false)}
          className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-white/65 hover:text-white transition-colors shrink-0"
          title="Refresh running agents"
          aria-label="Refresh running agents"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {agents.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-6 gap-2 rounded-2xl bg-white/[0.03]">
          <Bot className="w-5 h-5 text-white/30" />
          <p className="text-xs font-medium text-white/70">No AI agent processes detected</p>
          <p className="text-[10.5px] text-white/40 leading-relaxed max-w-[340px]">
            Auto-detects Antigravity, Hermes, Claude Code, Codex, Gemini CLI, OpenCode, Cursor, Aider, and Ollama.
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar flex flex-col gap-1.5 pr-0.5">
          {agents.map(agent => {
            const st = STATUS_STYLE[agent.status] || STATUS_STYLE.running;
            const mem = formatMemory(agent.memoryMb);
            const telemetry = [
              agent.cpuPct > 0 ? `${agent.cpuPct.toFixed(1)}% CPU` : '',
              mem,
              agent.uptime,
              agent.pid ? `PID ${agent.pid}` : '',
            ].filter(Boolean).join(' · ');
            const hasProgress = typeof agent.progress === 'number' && Number.isFinite(agent.progress);

            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => void handleFocus(agent)}
                disabled={focusingId === agent.id}
                className="group w-full text-left px-3 py-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] active:scale-[0.99] transition-[background-color,transform,opacity] duration-150 ease-out flex items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] disabled:opacity-60"
              >
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="relative flex h-2 w-2 shrink-0">
                      {st.pulse && (
                        <span className={`absolute inline-flex h-full w-full rounded-full ${st.dot} opacity-50 animate-ping`} />
                      )}
                      <span className={`relative inline-flex rounded-full h-2 w-2 ${st.dot}`} />
                    </span>
                    <span className="text-[12px] font-semibold text-white truncate">{agent.name}</span>
                    <span className={`text-[9.5px] font-medium shrink-0 ${st.text}`}>{st.label}</span>
                    {agent.processCount > 1 && (
                      <span className="text-[9.5px] text-white/40 tabular-nums shrink-0">
                        {agent.processCount} procs
                      </span>
                    )}
                    {agent.source !== 'process' && (
                      <span className="text-[9px] text-emerald-300/75 bg-emerald-500/10 px-1.5 py-0.5 rounded-full shrink-0">
                        live
                      </span>
                    )}
                  </div>

                  <p className="text-[10.5px] text-white/70 truncate">
                    {agent.summary || agent.windowTitle || 'Running locally'}
                  </p>

                  {telemetry && (
                    <p className="text-[9.5px] text-white/40 tabular-nums truncate">{telemetry}</p>
                  )}

                  {hasProgress && (
                    <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden mt-0.5">
                      <div
                        className="h-full bg-emerald-400 origin-left transition-transform duration-300 ease-out"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(100, agent.progress!)) / 100})` }}
                      />
                    </div>
                  )}
                </div>

                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-white/[0.07] group-hover:bg-white/[0.16] text-[10px] font-medium text-white/75 group-hover:text-white transition-colors">
                  {agent.windowId ? 'Open' : agent.url ? 'Launch' : 'Focus'}
                  <ArrowUpRight className="w-3 h-3 transition-transform duration-150 ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px]" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
