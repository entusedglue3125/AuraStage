import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Send, Square, Trash2 } from 'lucide-react';
import { notchApi, type AskConfig, type AskProvider } from '../../../services/notchApi';
import { getContrastingInk } from '../../../services/typography';
import type { ColorPalette } from '../../../types/aurastage';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const PROVIDERS: Array<{ id: AskProvider; label: string; hint: string }> = [
  { id: 'openai', label: 'ChatGPT', hint: 'gpt-4o-mini' },
  { id: 'anthropic', label: 'Claude', hint: 'claude-sonnet-4-5' },
  { id: 'gemini', label: 'Gemini', hint: 'gemini-2.5-flash' },
  { id: 'openrouter', label: 'OpenRouter', hint: 'anthropic/claude-sonnet-4-5' },
  { id: 'ollama', label: 'Ollama', hint: 'llama3.2' },
  { id: 'custom', label: 'Custom', hint: 'model-id' },
];

export const AskTool: React.FC<{ palette: ColorPalette }> = ({ palette }) => {
  const [config, setConfig] = useState<AskConfig>({
    provider: 'openai',
    model: '',
    baseUrl: '',
    effort: 'medium',
    hasKeys: { openai: false, anthropic: false, openrouter: false, gemini: false, ollama: false, custom: false },
  });
  const [showSetup, setShowSetup] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [prompt, setPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const accentInk = getContrastingInk(palette.accent);

  useEffect(() => {
    void notchApi.getAskConfig().then(cfg => {
      if (cfg) setConfig(cfg);
    });
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || streaming) return;
    setError(null);
    const nextMsgs: ChatMsg[] = [...messages, { role: 'user', content: text }];
    setMessages([...nextMsgs, { role: 'assistant', content: '' }]);
    setPrompt('');
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await notchApi.streamAskChat(
        {
          provider: config.provider,
          model: config.model || undefined,
          baseUrl: config.baseUrl || undefined,
          effort: config.effort,
          messages: nextMsgs,
        },
        delta => {
          setMessages(prev => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { role: 'assistant', content: last.content + delta };
            }
            return copy;
          });
        },
        ctrl.signal,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      setError(msg === 'no-key' ? 'Add an API key in setup (key icon).' : msg);
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await notchApi.saveAskConfig({
        provider: config.provider,
        model: config.model,
        baseUrl: config.baseUrl,
        effort: config.effort,
        apiKey: apiKeyInput.trim() || undefined,
      });
      setConfig(saved);
      setApiKeyInput('');
      setShowSetup(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  if (showSetup) {
    const activeProv = PROVIDERS.find(p => p.id === config.provider) || PROVIDERS[0];
    return (
      <form onSubmit={saveConfig} className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2 text-[11px]">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            {PROVIDERS.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setConfig(c => ({ ...c, provider: p.id }))}
                className={`px-2 py-1 rounded-lg font-semibold ${
                  config.provider === p.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55 hover:text-white'
                }`}
              >
                {p.label} {config.hasKeys[p.id] ? '•' : ''}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={config.model}
            onChange={e => setConfig(c => ({ ...c, model: e.target.value }))}
            placeholder={`Model (default: ${activeProv.hint})`}
            className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
          />

          {(config.provider === 'custom' || config.provider === 'ollama') && (
            <input
              type="text"
              value={config.baseUrl}
              onChange={e => setConfig(c => ({ ...c, baseUrl: e.target.value }))}
              placeholder={config.provider === 'ollama' ? 'http://127.0.0.1:11434' : 'https://your-endpoint/v1'}
              className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
            />
          )}

          <input
            type="password"
            value={apiKeyInput}
            onChange={e => setApiKeyInput(e.target.value)}
            placeholder={
              config.hasKeys[config.provider]
                ? 'API key saved (leave blank to keep)'
                : config.provider === 'ollama'
                ? 'Optional API key'
                : 'Paste API key (stored locally only)'
            }
            className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
          />

          <div className="flex items-center gap-1.5">
            <span className="text-white/50">Effort:</span>
            {(['low', 'medium', 'high'] as const).map(eff => (
              <button
                key={eff}
                type="button"
                onClick={() => setConfig(c => ({ ...c, effort: eff }))}
                className={`px-2 py-0.5 rounded-full capitalize ${
                  config.effort === eff ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55'
                }`}
              >
                {eff}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => setShowSetup(false)} className="px-3 py-1.5 rounded-xl bg-white/10 text-white/75">
            Cancel
          </button>
          <button type="submit" className="px-3 py-1.5 rounded-xl font-bold" style={{ backgroundColor: palette.accent, color: accentInk }}>
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-white/12 text-white font-semibold capitalize">
            {config.provider}
          </span>
          <span className="text-white/45 truncate max-w-[160px]">{config.model || 'Default model'}</span>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button type="button" onClick={() => setMessages([])} className="p-1 rounded-lg hover:bg-white/10 text-white/50 hover:text-white" title="Clear chat">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={() => setShowSetup(true)} className="p-1 rounded-lg hover:bg-white/10 text-white/65 hover:text-white" title="Provider & API Key">
            <KeyRound className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-2 pr-0.5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/45 gap-1">
            <p className="text-xs font-medium text-white/70">Ask anything without leaving your screen</p>
            <p className="text-[10px]">Supports ChatGPT, Claude, Gemini, OpenRouter, Ollama & Custom endpoints.</p>
          </div>
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              className={`px-3 py-2 rounded-2xl text-[11.5px] leading-relaxed whitespace-pre-wrap ${
                m.role === 'user' ? 'bg-white/15 text-white ml-8' : 'bg-white/[0.06] text-white/90 mr-4'
              }`}
            >
              {m.content || (streaming && i === messages.length - 1 ? '…' : '')}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {error && <p className="text-[10px] text-red-300 truncate">{error}</p>}

      <form onSubmit={send} className="flex items-center gap-1.5">
        <input
          type="text"
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          placeholder="Ask AI..."
          className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs text-white placeholder-white/35 outline-none focus:border-white/35"
        />
        {streaming ? (
          <button type="button" onClick={() => abortRef.current?.abort()} className="p-2 rounded-xl bg-red-500/25 text-red-200">
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            className="p-2 rounded-xl"
            style={{ backgroundColor: palette.accent, color: accentInk }}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
    </div>
  );
};
