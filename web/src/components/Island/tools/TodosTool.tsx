import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { notchApi } from '../../../services/notchApi';
import type { ColorPalette } from '../../../types/aurastage';

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

interface TodosToolProps {
  palette: ColorPalette;
}

export const TodosTool: React.FC<TodosToolProps> = ({ palette }) => {
  const [items, setItems] = useState<TodoItem[]>([]);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');

  useEffect(() => {
    void notchApi.getStore<TodoItem[]>('todos', []).then(saved => {
      if (Array.isArray(saved)) setItems(saved);
    });
  }, []);

  const persist = (next: TodoItem[]) => {
    setItems(next);
    void notchApi.setStore('todos', next);
  };

  const addTodo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    persist([{ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false, createdAt: Date.now() }, ...items]);
    setText('');
  };

  const visible = items.filter(t => (filter === 'all' ? true : filter === 'active' ? !t.done : t.done));
  const doneCount = items.filter(t => t.done).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <form onSubmit={addTodo} className="flex items-center gap-1.5">
        <input
          type="text"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Add a task..."
          className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs text-white placeholder-white/35 outline-none focus:border-white/35"
        />
        <button
          type="submit"
          className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white shrink-0"
          title="Add task"
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>

      <div className="flex items-center justify-between text-[10px]">
        <div className="flex items-center gap-1">
          {(['all', 'active', 'done'] as const).map(f => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2 py-0.5 rounded-full capitalize font-semibold ${
                filter === f ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        {doneCount > 0 && (
          <button
            type="button"
            onClick={() => persist(items.filter(t => !t.done))}
            className="text-white/45 hover:text-red-300 transition-colors"
          >
            Clear done ({doneCount})
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1 pr-0.5">
        {visible.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-white/40">
            No tasks here yet.
          </div>
        ) : (
          visible.map(item => (
            <div
              key={item.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] transition-colors group"
            >
              <button
                type="button"
                onClick={() => persist(items.map(t => (t.id === item.id ? { ...t, done: !t.done } : t)))}
                className="w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors"
                style={{
                  borderColor: item.done ? palette.accent : 'rgba(255,255,255,0.3)',
                  backgroundColor: item.done ? palette.accent : 'transparent',
                }}
              >
                {item.done && <Check className="w-3 h-3 text-black" />}
              </button>
              <span className={`flex-1 text-xs truncate ${item.done ? 'line-through text-white/35' : 'text-white/90'}`}>
                {item.text}
              </span>
              <button
                type="button"
                onClick={() => persist(items.filter(t => t.id !== item.id))}
                className="p-1 text-white/30 hover:text-red-300 opacity-0 group-hover:opacity-100 transition-opacity"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
