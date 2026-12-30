import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Download, Upload } from 'lucide-react';
import { getBridgeOrigin } from '../../../services/ipc';
import { formatBytes, notchApi, readFileAsDataUrl, type ConvertCapabilities } from '../../../services/notchApi';
import {
  convertUnitValue,
  formatConvertedNumber,
  UNIT_CATEGORIES,
  type UnitCategoryId,
} from '../../../services/notchUnits';
import { getContrastingInk } from '../../../services/typography';
import type { ColorPalette } from '../../../types/aurastage';

function inferFileKind(name: string): string {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'ico', 'gif'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus'].includes(ext)) return 'audio';
  if (['mp4', 'webm', 'mkv', 'mov', 'avi'].includes(ext)) return 'video';
  if (['csv', 'json', 'xlsx', 'tsv'].includes(ext)) return 'table';
  if (['txt', 'md', 'html', 'htm', 'pdf', 'docx'].includes(ext)) return 'document';
  return 'other';
}

export const ConvertTool: React.FC<{ palette: ColorPalette }> = ({ palette }) => {
  const [tab, setTab] = useState<'units' | 'files'>('units');
  const [catId, setCatId] = useState<UnitCategoryId>('length');
  const [fromUnit, setFromUnit] = useState('km');
  const [toUnit, setToUnit] = useState('mi');
  const [amount, setAmount] = useState('10');
  const [copied, setCopied] = useState(false);

  const [caps, setCaps] = useState<ConvertCapabilities | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetFmt, setTargetFmt] = useState('');
  const [converting, setConverting] = useState(false);
  const [result, setResult] = useState<{ filename: string; size: number; downloadUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const accentInk = getContrastingInk(palette.accent);

  useEffect(() => {
    void notchApi.getConvertCapabilities().then(setCaps);
  }, []);

  const cat = UNIT_CATEGORIES.find(c => c.id === catId) || UNIT_CATEGORIES[0];
  const numeric = Number(amount);
  const converted = amount.trim() !== '' && Number.isFinite(numeric) ? convertUnitValue(catId, numeric, fromUnit, toUnit) : null;
  const formatted = converted !== null ? formatConvertedNumber(converted) : '—';

  const selectCategory = (id: UnitCategoryId) => {
    const next = UNIT_CATEGORIES.find(c => c.id === id);
    if (!next) return;
    setCatId(id);
    setFromUnit(next.defaultPair[0]);
    setToUnit(next.defaultPair[1]);
  };

  const fileKind = selectedFile ? inferFileKind(selectedFile.name) : '';
  const targets = (caps?.targets[fileKind] || (fileKind === 'image' ? ['png', 'jpg', 'webp'] : fileKind === 'table' ? ['csv', 'json', 'md', 'html'] : ['txt', 'md', 'html']))
    .filter(f => f !== (selectedFile?.name.split('.').pop() || '').toLowerCase());

  const runConvert = async () => {
    if (!selectedFile || !targetFmt) return;
    setConverting(true);
    setError(null);
    setResult(null);
    try {
      const dataUrl = await readFileAsDataUrl(selectedFile);
      const res = await notchApi.convertUpload({ name: selectedFile.name, dataUrl }, targetFmt);
      setResult({ filename: res.filename, size: res.size, downloadUrl: res.downloadUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 pt-2">
      <div className="inline-flex self-start p-0.5 rounded-full bg-white/[0.08] border border-white/10">
        {(['units', 'files'] as const).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold capitalize ${
              tab === t ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'units' ? (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {UNIT_CATEGORIES.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => selectCategory(c.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
                  catId === c.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/50 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 p-2.5 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1.5">
              <input
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full bg-transparent text-xl font-bold text-white tabular-nums outline-none"
              />
              <select
                value={fromUnit}
                onChange={e => setFromUnit(e.target.value)}
                className="w-full px-2 py-1 rounded-lg bg-white/10 text-xs text-white outline-none"
              >
                {cat.units.map(u => (
                  <option key={u.id} value={u.id} className="bg-[#11131a]">
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setFromUnit(toUnit);
                setToUnit(fromUnit);
              }}
              className="p-2 rounded-full bg-white/12 hover:bg-white/20 text-white shrink-0"
              title="Swap units"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 p-2.5 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xl font-bold text-white tabular-nums truncate">{formatted}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (converted === null) return;
                    void navigator.clipboard?.writeText(String(converted));
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1200);
                  }}
                  className="p-1 rounded-md hover:bg-white/15 text-white/60 hover:text-white"
                  title="Copy result"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <select
                value={toUnit}
                onChange={e => setToUnit(e.target.value)}
                className="w-full px-2 py-1 rounded-lg bg-white/10 text-xs text-white outline-none"
              >
                {cat.units.map(u => (
                  <option key={u.id} value={u.id} className="bg-[#11131a]">
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-[9.5px] text-white/40 text-center">
            Instant offline conversion · 9 categories
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-2">
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0] || null;
              setSelectedFile(f);
              setResult(null);
              setError(null);
              if (f) {
                const k = inferFileKind(f.name);
                const opts = (caps?.targets[k] || []).filter(x => x !== (f.name.split('.').pop() || '').toLowerCase());
                setTargetFmt(opts[0] || '');
              }
            }}
          />

          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0] || null;
              setSelectedFile(f);
              setResult(null);
              setError(null);
              if (f) {
                const k = inferFileKind(f.name);
                const opts = (caps?.targets[k] || []).filter(x => x !== (f.name.split('.').pop() || '').toLowerCase());
                setTargetFmt(opts[0] || '');
              }
            }}
            className="p-3 rounded-2xl border border-dashed border-white/20 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer flex items-center justify-center gap-2.5 text-xs text-white/80"
          >
            <Upload className="w-4 h-4 text-white/60" />
            <span className="truncate">
              {selectedFile ? `${selectedFile.name} (${formatBytes(selectedFile.size)})` : 'Choose or drop an image, table, doc, or media file'}
            </span>
          </div>

          {selectedFile && targets.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-white/50">To:</span>
              {targets.map(fmt => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setTargetFmt(fmt)}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold uppercase ${
                    targetFmt === fmt ? 'bg-white/25 text-white' : 'bg-white/8 text-white/60 hover:text-white'
                  }`}
                >
                  {fmt}
                </button>
              ))}
              <button
                type="button"
                disabled={!targetFmt || converting}
                onClick={runConvert}
                className="ml-auto px-3 py-1 rounded-full text-[11px] font-bold disabled:opacity-50"
                style={{ backgroundColor: palette.accent, color: accentInk }}
              >
                {converting ? 'Converting…' : 'Convert'}
              </button>
            </div>
          )}

          {error && <p className="text-[10.5px] text-red-300">{error}</p>}

          {result && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200">
              <span className="truncate">{result.filename} ({formatBytes(result.size)})</span>
              <a
                href={`${getBridgeOrigin()}${result.downloadUrl}`}
                download={result.filename}
                className="px-2.5 py-1 rounded-lg bg-emerald-400/25 hover:bg-emerald-400/35 text-emerald-100 font-semibold flex items-center gap-1 shrink-0"
              >
                <Download className="w-3 h-3" /> Save
              </a>
            </div>
          )}

          <p className="text-[9.5px] text-white/40">
            Engines: {caps?.pillow ? 'Images' : 'No Pillow'} · {caps?.openpyxl ? 'XLSX/CSV/JSON' : 'CSV/JSON'} · {caps?.ffmpeg ? 'FFmpeg AV' : 'No FFmpeg'}
          </p>
        </div>
      )}
    </div>
  );
};
