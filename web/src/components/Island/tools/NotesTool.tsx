import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { notchApi } from '../../../services/notchApi';

interface NoteItem {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

const DEFAULT_NOTES: NoteItem[] = [
  { id: 'note_1', title: 'Quick Note', body: '', updatedAt: Date.now() },
];

export const NotesTool: React.FC = () => {
  const [notes, setNotes] = useState<NoteItem[]>(DEFAULT_NOTES);
  const [activeId, setActiveId] = useState<string>('note_1');
  const [copied, setCopied] = useState(false);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    void notchApi.getStore<NoteItem[]>('notes', DEFAULT_NOTES).then(saved => {
      if (Array.isArray(saved) && saved.length > 0) {
        setNotes(saved);
        setActiveId(saved[0].id);
      }
    });
    return () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    };
  }, []);

  const persistDebounced = (next: NoteItem[]) => {
    setNotes(next);
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void notchApi.setStore('notes', next);
    }, 300);
  };

  const active = notes.find(n => n.id === activeId) || notes[0];
  const words = active?.body.trim() ? active.body.trim().split(/\s+/).length : 0;

  const createNote = () => {
    const id = `note_${Date.now()}`;
    const next = [{ id, title: `Note ${notes.length + 1}`, body: '', updatedAt: Date.now() }, ...notes];
    setActiveId(id);
    persistDebounced(next);
  };

  const deleteActive = () => {
    if (notes.length <= 1) {
      persistDebounced([{ ...notes[0], title: 'Quick Note', body: '', updatedAt: Date.now() }]);
      return;
    }
    const rest = notes.filter(n => n.id !== active.id);
    setActiveId(rest[0].id);
    persistDebounced(rest);
  };

  const copyBody = async () => {
    try {
      await navigator.clipboard.writeText(active.body || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {}
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0">
          {notes.map(n => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveId(n.id)}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                n.id === active?.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/50 hover:text-white'
              }`}
            >
              {n.title || 'Untitled'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={createNote} className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80" title="New note">
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={copyBody} className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80" title="Copy note">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button type="button" onClick={deleteActive} className="p-1 rounded-lg bg-white/10 hover:bg-red-500/25 text-white/60 hover:text-red-300" title="Delete note">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {active && (
        <textarea
          value={active.body}
          onChange={e => {
            const body = e.target.value;
            const firstLine = body.split('\n')[0]?.trim().slice(0, 18);
            persistDebounced(
              notes.map(n =>
                n.id === active.id
                  ? { ...n, body, title: firstLine || n.title, updatedAt: Date.now() }
                  : n,
              ),
            );
          }}
          placeholder="Write a scratch note..."
          className="flex-1 min-h-0 w-full resize-none rounded-2xl bg-white/[0.06] border border-white/12 p-3 text-xs leading-relaxed text-white placeholder-white/35 outline-none focus:border-white/30 modal-scrollbar"
        />
      )}

      <div className="flex justify-between text-[9.5px] text-white/40 tabular-nums">
        <span>Auto-saved locally</span>
        <span>{words} words · {active?.body.length || 0} chars</span>
      </div>
    </div>
  );
};
