import React, { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, File, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, FolderOpen, Plus, Trash2 } from 'lucide-react';
import { formatBytes, notchApi, readFileAsDataUrl, type ShelfItem } from '../../../services/notchApi';
import { detectHostPlatform, getShortcutModifierLabel } from '../../../services/platform';

interface ShelfToolProps {
  pendingFiles?: File[];
  onConsumePendingFiles?: () => void;
}

function renderKindIcon(kind: ShelfItem['kind']) {
  switch (kind) {
    case 'image': return <FileImage className="w-4 h-4 text-sky-300" />;
    case 'audio': return <FileAudio className="w-4 h-4 text-purple-300" />;
    case 'video': return <FileVideo className="w-4 h-4 text-amber-300" />;
    case 'table': return <FileSpreadsheet className="w-4 h-4 text-emerald-300" />;
    case 'document': return <FileText className="w-4 h-4 text-white/80" />;
    default: return <File className="w-4 h-4 text-white/60" />;
  }
}

export const ShelfTool: React.FC<ShelfToolProps> = ({ pendingFiles, onConsumePendingFiles }) => {
  const [items, setItems] = useState<ShelfItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void notchApi.getShelf().then(setItems);
  }, []);

  const uploadFiles = async (fileList: File[]) => {
    if (!fileList.length) return;
    setBusy(true);
    try {
      const uploads = await Promise.all(
        fileList.slice(0, 8).map(async f => ({
          name: f.name,
          size: f.size,
          dataUrl: await readFileAsDataUrl(f),
        })),
      );
      const next = await notchApi.addShelfUploads(uploads);
      setItems(next);
    } catch {
      // ignore failed upload
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      void uploadFiles(pendingFiles).finally(() => onConsumePendingFiles?.());
    }
  }, [pendingFiles]);

  const handlePaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files || []);
    if (files.length > 0) {
      e.preventDefault();
      void uploadFiles(files);
    }
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col gap-2 pt-2"
      onPaste={handlePaste}
      onDragOver={e => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        void uploadFiles(Array.from(e.dataTransfer.files || []));
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] text-white/55">
          {busy ? 'Parking files...' : `${items.length} parked file${items.length === 1 ? '' : 's'}`}
        </span>
        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              void uploadFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-2 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-[10.5px] font-semibold text-white flex items-center gap-1"
          >
            <Plus className="w-3 h-3" /> Add file
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => void notchApi.shelfAction('', 'clear').then(setItems)}
              className="text-[10px] text-white/45 hover:text-red-300"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div
          onClick={() => inputRef.current?.click()}
          className={`flex-1 rounded-2xl border border-dashed flex flex-col items-center justify-center text-center gap-1 cursor-pointer transition-colors ${
            dragOver ? 'border-white/60 bg-white/15' : 'border-white/20 bg-white/[0.04] hover:bg-white/[0.08]'
          }`}
        >
          <Plus className="w-5 h-5 text-white/50" />
          <p className="text-xs font-semibold text-white/85">Drop files onto the notch</p>
          <p className="text-[10px] text-white/45">
            Or click here / press {getShortcutModifierLabel(detectHostPlatform())}V to park items temporarily
          </p>
        </div>
      ) : (
        <div
          className={`flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1.5 pr-0.5 rounded-xl ${
            dragOver ? 'ring-1 ring-white/50' : ''
          }`}
        >
          {items.map(item => (
            <div
              key={item.id}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] transition-colors"
            >
              {item.preview ? (
                <img src={item.preview} alt="" className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0" />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  {renderKindIcon(item.kind)}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-medium text-white truncate">{item.name}</p>
                <p className="text-[9.5px] text-white/45">{formatBytes(item.size)}</p>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button type="button" onClick={() => void notchApi.shelfAction(item.id, 'open')} className="p-1 rounded-lg hover:bg-white/15 text-white/65 hover:text-white" title="Open">
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => void notchApi.shelfAction(item.id, 'reveal')} className="p-1 rounded-lg hover:bg-white/15 text-white/65 hover:text-white" title="Reveal folder">
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => void notchApi.shelfAction(item.id, 'copy')} className="p-1 rounded-lg hover:bg-white/15 text-white/65 hover:text-white" title="Copy path">
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => void notchApi.shelfAction(item.id, 'delete').then(setItems)} className="p-1 rounded-lg hover:bg-red-500/20 text-white/50 hover:text-red-300" title="Remove">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
