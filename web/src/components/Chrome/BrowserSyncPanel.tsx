import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Globe,
  KeyRound,
  Link2,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { ipcService } from '../../services/ipc';
import { getContrastingInk } from '../../services/typography';
import type {
  AuraStageMotionSettings,
  BrowserExtensionExportResult,
  BrowserLinkStatus,
  ColorPalette,
  YoutubeSyncMode,
} from '../../types/aurastage';

export interface BrowserSyncPanelProps {
  variant: 'full' | 'compact';
  status: BrowserLinkStatus | null;
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
  onStatusChange?: (next: BrowserLinkStatus) => void;
}

const CAPTION_LANG_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'auto', label: 'Auto (Video Default)' },
  { value: 'en', label: 'English (en)' },
  { value: 'es', label: 'Spanish (es)' },
  { value: 'fr', label: 'French (fr)' },
  { value: 'de', label: 'German (de)' },
  { value: 'ja', label: 'Japanese (ja)' },
  { value: 'ko', label: 'Korean (ko)' },
  { value: 'hi', label: 'Hindi (hi)' },
  { value: 'pt', label: 'Portuguese (pt)' },
];

const SYNC_MODE_OPTIONS_FULL: ReadonlyArray<{ id: YoutubeSyncMode; label: string }> = [
  { id: 'auto', label: 'Smart Auto' },
  { id: 'captions_first', label: 'Captions First' },
  { id: 'lyrics_first', label: 'Lyrics First' },
];

const SYNC_MODE_OPTIONS_COMPACT: ReadonlyArray<{ id: YoutubeSyncMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'captions_first', label: 'Captions' },
  { id: 'lyrics_first', label: 'Lyrics' },
];

type BrowserFamily = 'chromium' | 'firefox';
type CopyField = 'url' | 'path' | 'token' | null;

function formatActiveHost(host: string): string {
  const clean = (host || '').trim().toLowerCase().replace(/^www\./, '');
  if (clean.includes('music.youtube.com')) return 'YouTube Music';
  if (clean.includes('youtube.com') || clean.includes('youtu.be')) return 'YouTube';
  return clean;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const BrowserSyncPanel: React.FC<BrowserSyncPanelProps> = ({
  variant,
  status,
  settings,
  palette,
  onUpdateSettings,
  onStatusChange,
}) => {
  const [targetBrowser, setTargetBrowser] = useState<BrowserFamily>('chromium');
  const [downloading, setDownloading] = useState(false);
  const [exportResult, setExportResult] = useState<BrowserExtensionExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [showPairControls, setShowPairControls] = useState(false);
  const [busyAction, setBusyAction] = useState<'folder' | 'regen' | 'disconnect' | null>(null);
  const [copiedField, setCopiedField] = useState<CopyField>(null);
  const userPickedBrowserRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (userPickedBrowserRef.current) return;
    const detected = status?.detectedBrowsers ?? [];
    if (detected.length === 0) return;
    const hasFirefox = detected.some(b => b.family === 'firefox');
    const hasChromium = detected.some(b => b.family === 'chromium');
    if (hasFirefox && !hasChromium) {
      setTargetBrowser('firefox');
    }
  }, [status?.detectedBrowsers]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (field: Exclude<CopyField, null>, value: string) => {
    const ok = await copyTextSafe(value);
    if (!ok) return;
    setCopiedField(field);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedField(null);
    }, 1800);
  };

  const handleSelectBrowser = (family: BrowserFamily) => {
    userPickedBrowserRef.current = true;
    setTargetBrowser(family);
    setErrorMsg(null);
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    setErrorMsg(null);
    try {
      const res = await ipcService.downloadBrowserExtension({
        targetBrowser,
        openFolder: false,
      });
      if (res && res.ok) {
        setExportResult(res);
        setShowSteps(true);
        const refreshed = await ipcService.getBrowserStatus();
        if (refreshed) onStatusChange?.(refreshed);
      } else {
        setErrorMsg('Could not export extension. Make sure Verse bridge is running.');
      }
    } catch {
      setErrorMsg('Could not export extension. Make sure Verse bridge is running.');
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenFolder = async () => {
    if (busyAction) return;
    setBusyAction('folder');
    setErrorMsg(null);
    try {
      const res = await ipcService.openBrowserExtensionFolder();
      if (!res.opened) {
        setErrorMsg('Could not open folder automatically. Copy the path instead.');
      }
    } catch {
      setErrorMsg('Could not open folder automatically. Copy the path instead.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateToken = async () => {
    if (busyAction) return;
    setBusyAction('regen');
    setErrorMsg(null);
    try {
      const next = await ipcService.regenerateBrowserToken();
      if (next) {
        onStatusChange?.(next);
      } else {
        setErrorMsg('Could not regenerate pair code right now.');
      }
    } catch {
      setErrorMsg('Could not regenerate pair code right now.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async () => {
    if (busyAction) return;
    setBusyAction('disconnect');
    setErrorMsg(null);
    try {
      const next = await ipcService.disconnectBrowser();
      if (next) {
        onStatusChange?.(next);
      } else {
        setErrorMsg('Could not disconnect browser right now.');
      }
    } catch {
      setErrorMsg('Could not disconnect browser right now.');
    } finally {
      setBusyAction(null);
    }
  };

  const updateSettingsPatch = (patch: Partial<AuraStageMotionSettings>) => {
    onUpdateSettings?.({ ...settings, ...patch });
  };

  const connected = Boolean(status?.connected);
  const hostLabel = status?.activeHost ? formatActiveHost(status.activeHost) : '';
  const browserLabel = status?.browserName || 'Browser';
  const statusSummary = connected
    ? `Linked · ${browserLabel}${hostLabel ? ` · ${hostLabel}` : ''}`
    : 'Browser Not Linked';
  const extensionUrl =
    targetBrowser === 'firefox'
      ? 'about:debugging#/runtime/this-firefox'
      : 'chrome://extensions';
  const savedDir = exportResult?.dir || status?.lastExportedDir || null;
  const zipUrl = ipcService.getExtensionZipUrl(targetBrowser);
  const syncMode: YoutubeSyncMode = settings.youtubeSyncMode ?? 'auto';
  const captionLang = settings.youtubeCaptionLang ?? 'auto';
  const accentInk = getContrastingInk(palette.accent);
  const extensionUnavailable = status !== null && status.extensionAvailable === false;
  const maskedToken = status?.tokenPreview || (status?.pairToken ? '••••••••' : 'Unavailable');

  if (variant === 'compact') {
    return (
      <div
        className="flex flex-col gap-2 p-2.5 rounded-2xl bg-white/[0.06] border border-white/10 min-w-0"
        data-no-drag="true"
      >
        {/* Status line + browser selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                connected
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]'
                  : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="text-[11px] font-semibold text-white/90 truncate">
              {statusSummary}
            </span>
          </div>
          <div
            className="flex items-center p-0.5 rounded-lg bg-white/5 border border-white/10 shrink-0"
            role="group"
            aria-label="Target browser"
          >
            {([
              { id: 'chromium' as const, label: 'Chrome / Brave / Edge' },
              { id: 'firefox' as const, label: 'Firefox' },
            ]).map(opt => {
              const active = targetBrowser === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectBrowser(opt.id)}
                  aria-pressed={active}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'text-white/55 hover:text-white/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Download + Open Folder */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading || extensionUnavailable}
            aria-label="Download browser extension"
            className="flex-1 min-w-[140px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-transform duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
            style={{ backgroundColor: palette.accent, color: accentInk }}
          >
            {downloading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {downloading ? 'Saving Extension...' : 'Download Extension'}
            </span>
          </button>
          {savedDir && (
            <button
              type="button"
              onClick={handleOpenFolder}
              disabled={busyAction === 'folder'}
              aria-label="Open exported extension folder"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-[11px] font-semibold text-white/90 transition-colors disabled:opacity-50 shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Open Folder</span>
            </button>
          )}
        </div>

        {/* 1-line install hint with copyable URL */}
        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/25 border border-white/10 min-w-0">
          <span className="text-[10px] text-white/60 truncate min-w-0">
            Open <span className="font-mono text-white/85">{extensionUrl}</span>{' '}
            {targetBrowser === 'firefox' ? 'to load manifest.json' : 'and Load unpacked'}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy('url', extensionUrl)}
            aria-label={`Copy ${extensionUrl}`}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9.5px] font-semibold text-white/85 shrink-0 transition-colors"
          >
            {copiedField === 'url' ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <p className="text-[10px] text-amber-300 leading-snug" role="alert">
            {errorMsg}
          </p>
        )}

        {/* Sync mode pills */}
        <div
          className="grid grid-cols-3 gap-1"
          role="group"
          aria-label="YouTube sync mode"
        >
          {SYNC_MODE_OPTIONS_COMPACT.map(opt => {
            const active = syncMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettingsPatch({ youtubeSyncMode: opt.id })}
                disabled={!onUpdateSettings}
                aria-pressed={active}
                className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold border transition-colors ${
                  active
                    ? 'bg-white/20 border-white/30 text-white'
                    : 'bg-white/5 border-white/10 text-white/55 hover:text-white'
                }`}
                style={active ? { color: palette.accent } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 min-w-0"
      data-no-drag="true"
    >
      {/* Header + Live Status */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-start gap-2 min-w-0">
          <Globe
            className="w-3.5 h-3.5 mt-0.5 shrink-0"
            style={{ color: connected ? '#34d399' : palette.accent }}
          />
          <div className="min-w-0">
            <label className="block text-[10px] font-semibold text-white/60 uppercase tracking-wider truncate">
              YouTube &amp; Browser Sync
            </label>
            <p className="text-xs font-semibold text-white/90 truncate mt-0.5">
              {statusSummary}
            </p>
            {connected && (status?.activeTitle || status?.captionLabel || (status?.captionCount ?? 0) > 0) && (
              <p className="text-[10.5px] text-white/55 truncate mt-0.5 tabular-nums">
                {status?.activeTitle || 'Active tab'}
                {status?.captionLabel ? ` · ${status.captionLabel}` : ''}
                {(status?.captionCount ?? 0) > 0 ? ` · ${status?.captionCount} cues` : ''}
              </p>
            )}
            {!connected && (
              <p className="text-[10.5px] text-white/45 truncate mt-0.5">
                {status === null
                  ? 'Waiting for Verse local bridge'
                  : 'Sync timed YouTube captions and YouTube Music lyrics'}
              </p>
            )}
          </div>
        </div>
        <span
          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
            connected
              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
              : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              connected ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
            aria-hidden="true"
          />
          <span>{connected ? 'Linked' : 'Unlinked'}</span>
        </span>
      </div>

      {/* Browser target switcher */}
      <div
        className="grid grid-cols-2 gap-1.5"
        role="group"
        aria-label="Select browser family"
      >
        {([
          { id: 'chromium' as const, label: 'Chrome / Brave / Edge' },
          { id: 'firefox' as const, label: 'Firefox' },
        ]).map(opt => {
          const active = targetBrowser === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectBrowser(opt.id)}
              aria-pressed={active}
              className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border truncate transition-colors ${
                active
                  ? 'bg-white/20 border-white/30 text-white'
                  : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Primary download action */}
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading || extensionUnavailable}
          aria-label="Download browser extension"
          className="flex-1 min-w-[160px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold shadow transition-transform duration-150 ease-out hover:scale-[1.01] active:scale-[0.98] disabled:opacity-50"
          style={{ backgroundColor: palette.accent, color: accentInk }}
        >
          {downloading ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {downloading ? 'Saving Extension...' : 'Download Extension'}
          </span>
        </button>
        <a
          href={zipUrl}
          download
          aria-label={`Download ${targetBrowser} extension zip`}
          className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-white/80 hover:text-white transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>.zip</span>
        </a>
      </div>

      {extensionUnavailable && (
        <p className="text-[10.5px] text-amber-300 leading-snug" role="alert">
          Browser extension bundle was not found in this Verse installation.
        </p>
      )}

      {errorMsg && (
        <p className="text-[10.5px] text-amber-300 leading-snug" role="alert">
          {errorMsg}
        </p>
      )}

      {/* Export confirmation */}
      {savedDir && (
        <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/20 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-[11px] font-semibold text-emerald-200 truncate">
              {exportResult ? 'Extension saved' : 'Last saved location'}
            </span>
          </div>
          <p className="text-[10px] font-mono text-white/75 truncate" title={savedDir}>
            {savedDir}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenFolder}
              disabled={busyAction === 'folder'}
              aria-label="Open exported extension folder"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white transition-colors disabled:opacity-50"
            >
              <FolderOpen className="w-3 h-3 shrink-0" />
              <span>Open Folder</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('path', savedDir)}
              aria-label="Copy extension folder path"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white transition-colors"
            >
              {copiedField === 'path' ? (
                <Check className="w-3 h-3 text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-3 h-3 shrink-0" />
              )}
              <span>{copiedField === 'path' ? 'Copied' : 'Copy Path'}</span>
            </button>
            <a
              href={zipUrl}
              download
              aria-label="Download extension zip archive"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white transition-colors"
            >
              <Download className="w-3 h-3 shrink-0" />
              <span>Download .zip</span>
            </a>
          </div>
        </div>
      )}

      {/* Collapsible 3-step install instructions */}
      <div className="rounded-xl bg-white/[0.04] border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSteps(v => !v)}
          aria-expanded={showSteps}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-[11px] font-semibold text-white/80 hover:text-white transition-colors"
        >
          <span className="truncate">
            3-Step Install ({targetBrowser === 'firefox' ? 'Firefox' : 'Chrome / Brave / Edge'})
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-white/55 shrink-0 transition-transform duration-150 ease-out ${
              showSteps ? 'rotate-180' : 'rotate-0'
            }`}
          />
        </button>
        {showSteps && (
          <ol className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-white/10 text-[10.5px] text-white/70 transition-opacity duration-150 ease-out">
            <li className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <span className="min-w-0 truncate">
                1. Open <span className="font-mono text-white/90">{extensionUrl}</span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('url', extensionUrl)}
                aria-label={`Copy ${extensionUrl}`}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white/85 shrink-0 transition-colors"
              >
                {copiedField === 'url' ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedField === 'url' ? 'Copied' : 'Copy'}</span>
              </button>
            </li>
            {targetBrowser === 'firefox' ? (
              <>
                <li className="truncate">2. Click Load Temporary Add-on</li>
                <li className="truncate">3. Choose manifest.json in Verse-Browser-Extension</li>
              </>
            ) : (
              <>
                <li className="truncate">2. Enable Developer mode</li>
                <li className="truncate">3. Load unpacked → select Verse-Browser-Extension</li>
              </>
            )}
          </ol>
        )}
      </div>

      {/* YouTube Sync Mode */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-semibold text-white/55 uppercase tracking-wider">
          YouTube Sync Mode
        </span>
        <div
          className="grid grid-cols-3 gap-1.5"
          role="group"
          aria-label="YouTube sync mode"
        >
          {SYNC_MODE_OPTIONS_FULL.map(opt => {
            const active = syncMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettingsPatch({ youtubeSyncMode: opt.id })}
                disabled={!onUpdateSettings}
                aria-pressed={active}
                className={`py-1.5 px-1.5 rounded-xl text-[11px] font-semibold border truncate transition-colors ${
                  active
                    ? 'bg-white/20 border-white/30 text-white'
                    : 'bg-white/5 border-white/10 text-white/55 hover:bg-white/10 hover:text-white'
                }`}
                style={active ? { color: palette.accent } : undefined}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Caption Language */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <label
          htmlFor="verse-caption-lang"
          className="text-[11px] font-medium text-white/75 shrink-0"
        >
          Caption Language
        </label>
        <div className="relative min-w-0 max-w-[200px] flex-1">
          <select
            id="verse-caption-lang"
            aria-label="Caption Language"
            value={captionLang}
            disabled={!onUpdateSettings}
            onChange={e => updateSettingsPatch({ youtubeCaptionLang: e.target.value })}
            style={{ colorScheme: 'dark' }}
            className="w-full appearance-none cursor-pointer bg-[#14151c] hover:bg-[#1b1d27] border border-white/15 rounded-xl pl-2.5 pr-8 py-1.5 text-[11px] text-white/90 focus:outline-none focus:border-white/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {CAPTION_LANG_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value} className="bg-[#14151c] text-white">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-3.5 h-3.5 text-white/55 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Collapsible Pair Code & Controls */}
      <div className="rounded-xl bg-white/[0.04] border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPairControls(v => !v)}
          aria-expanded={showPairControls}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-[11px] font-semibold text-white/75 hover:text-white transition-colors"
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <KeyRound className="w-3.5 h-3.5 text-white/55 shrink-0" />
            <span className="truncate">Pair Code &amp; Controls</span>
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-white/55 shrink-0 transition-transform duration-150 ease-out ${
              showPairControls ? 'rotate-180' : 'rotate-0'
            }`}
          />
        </button>
        {showPairControls && (
          <div className="px-2.5 pb-2.5 pt-2 border-t border-white/10 flex flex-col gap-2 transition-opacity duration-150 ease-out">
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 border border-white/10 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-white/45 shrink-0" />
                <span className="text-[11px] font-mono text-white/85 truncate tabular-nums">
                  {maskedToken}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy('token', status?.pairToken || '')}
                disabled={!status?.pairToken}
                aria-label="Copy pair code"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white/85 disabled:opacity-40 shrink-0 transition-colors"
              >
                {copiedField === 'token' ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedField === 'token' ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRegenerateToken}
                disabled={busyAction !== null}
                aria-label="Regenerate pair code"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white/85 disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3 h-3 shrink-0 ${busyAction === 'regen' ? 'animate-spin' : ''}`}
                />
                <span>Regenerate</span>
              </button>
              {connected && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={busyAction !== null}
                  aria-label="Disconnect linked browser"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-400/25 text-[10.5px] font-semibold text-red-300 disabled:opacity-50 transition-colors"
                >
                  <Unlink className="w-3 h-3 shrink-0" />
                  <span>Disconnect</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
