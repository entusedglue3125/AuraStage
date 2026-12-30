import React, { useEffect, useState } from 'react';
import { Check, Copy, EyeOff, FileText, Image, Link2, Trash2, X } from 'lucide-react';
import { notchApi, type ClipboardItem } from '../../../services/notchApi';

interface ClipboardToolProps {
  presentationMode?: boolean;
}

export const ClipboardTool: React.FC<ClipboardToolProps> = ({ presentationMode = false }) => {
  const [items, setItems] = useState<ClipboardItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'text' | 'link' | 'image' | 'files'>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<ClipboardItem | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void notchApi.getClipboard().then(list => alive && setItems(list));
    };
    load();
    const id = window.setInterval(load, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  if (presentationMode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 text-white/60">
        <EyeOff className="w-6 h-6 text-amber-300" />
        <p className="text-xs font-semibold text-white">Clipboard hidden in Presentation Mode</p>
        <p className="text-[10.5px] text-white/45">Turn off Presentation Mode in Overview to view entries.</p>
      </div>
    );
  }

  const filtered = items.filter(it => {
    if (filter !== 'all' && it.kind !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return it.content.toLowerCase().includes(q) || (it.preview || '').toLowerCase().includes(q);
    }
    return true;
  });

  const handleCopy = async (item: ClipboardItem) => {
    try {
      const ok = await notchApi.copyClipboard(item.id);
      if (!ok && item.kind !== 'image') {
        await navigator.clipboard.writeText(item.content);
      }
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(prev => (prev === item.id ? null : prev)), 1200);
    } catch {}
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2 relative">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(['all', 'text', 'link', 'image', 'files'] as const).map(f => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                filter === f ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => void notchApi.clearClipboard().then(setItems)}
            className="text-[10px] text-white/45 hover:text-red-300 shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      <input
        type="text"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search clipboard (in-memory only)..."
        className="w-full px-3 py-1 rounded-xl bg-white/[0.07] border border-white/12 text-[11px] text-white placeholder-white/35 outline-none focus:border-white/30"
      />

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1 pr-0.5">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/40 gap-1">
            <Copy className="w-4 h-4 opacity-50" />
            <p className="text-xs">Clipboard history is empty</p>
            <p className="text-[10px]">Never written to disk. Password managers excluded.</p>
          </div>
        ) : (
          filtered.map(item => (
            <div
              key={item.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] transition-colors group"
            >
              {item.kind === 'image' && item.preview ? (
                <button type="button" onClick={() => setPreviewImg(item)} className="shrink-0">
                  <img src={item.preview} alt="" className="w-9 h-9 rounded-lg object-cover border border-white/15" />
                </button>
              ) : (
                <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white/65 shrink-0">
                  {item.kind === 'link' ? <Link2 className="w-3.5 h-3.5" /> : item.kind === 'image' ? <Image className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                </div>
              )}

              <button
                type="button"
                onClick={() => (item.kind === 'image' ? setPreviewImg(item) : void handleCopy(item))}
                className="flex-1 min-w-0 text-left"
              >
                <p className="text-[11px] text-white/90 truncate">{item.kind === 'image' ? 'Image snapshot' : item.preview || item.content}</p>
                <p className="text-[9.5px] text-white/40 capitalize">{item.kind}</p>
              </button>

              {copiedId === item.id ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <button
                  type="button"
                  onClick={() => void notchApi.deleteClipboard(item.id).then(setItems)}
                  className="p-1 text-white/30 hover:text-red-300 opacity-0 group-hover:opacity-100 shrink-0"
                  title="Remove"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {previewImg && (
        <div className="absolute inset-0 rounded-2xl bg-black/90 flex flex-col items-center justify-center p-3 z-20 gap-2">
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="absolute top-2 right-2 p-1 rounded-full bg-white/15 hover:bg-white/25 text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <img src={previewImg.preview} alt="" className="max-h-[210px] rounded-xl border border-white/20 object-contain" />
        </div>
      )}
    </div>
  );
};
