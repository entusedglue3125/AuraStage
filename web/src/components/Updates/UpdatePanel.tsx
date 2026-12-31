import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { UpdateInstallMode, UpdateState } from '../../types/aurastage';
import { getContrastingInk } from '../../services/typography';

interface UpdatePanelProps {
  updateState: UpdateState | null;
  autoCheckUpdates: boolean;
  onToggleAutoCheck: (next: boolean) => void;
  onCheck: () => void;
  onDownload: () => void;
  onInstall: () => void;
  onOpenRelease: () => void;
  accentColor?: string;
}

const INSTALL_MODE_LABELS: Record<UpdateInstallMode, string> = {
  linux_local: 'Linux User Install',
  linux_appimage: 'Linux AppImage',
  linux_portable: 'Linux Portable',
  windows_setup: 'Windows Installer',
  windows_portable: 'Windows Portable',
  macos_dmg: 'macOS DMG',
  macos_app: 'macOS App',
  source_checkout: 'Source Checkout',
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdatePanel: React.FC<UpdatePanelProps> = ({
  updateState,
  autoCheckUpdates,
  onToggleAutoCheck,
  onCheck,
  onDownload,
  onInstall,
  onOpenRelease,
  accentColor = '#FF5500',
}) => {
  const status = updateState?.status ?? 'idle';
  const currentVer = updateState?.currentVersion ?? '1.5.1';
  const latestVer = updateState?.latestVersion;
  const installLabel = updateState?.installMode
    ? INSTALL_MODE_LABELS[updateState.installMode] || updateState.installMode
    : 'Desktop';
  const isBusy = status === 'checking' || status === 'downloading' || status === 'installing';
  const pct = Math.max(0, Math.min(100, Number(updateState?.progressPct || 0)));
  const accentInk = getContrastingInk(accentColor);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Download className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">Verse Updates</p>
            <p className="text-[10px] text-white/50 truncate">{installLabel}</p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/10 text-[10px] font-mono tabular-nums text-white/85 shrink-0">
          v{currentVer}
        </span>
      </div>

      {/* Status Card */}
      <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-2">
        {status === 'idle' && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-white/75">Check GitHub Releases for new builds.</span>
          </div>
        )}

        {status === 'checking' && (
          <div className="flex items-center gap-2 text-[11px] text-white/85">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-white/75" />
            <span>Checking for updates...</span>
          </div>
        )}

        {status === 'up_to_date' && (
          <div className="flex items-center gap-2 text-[11px] text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Verse v{currentVer} is up to date.</span>
          </div>
        )}

        {(status === 'available' || status === 'downloading' || status === 'ready' || status === 'installing') && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white tabular-nums">
                {latestVer ? `Verse v${latestVer} available` : 'Update available'}
              </span>
              {updateState?.totalBytes ? (
                <span className="text-[10px] font-mono tabular-nums text-white/60">
                  {formatBytes(updateState.totalBytes)}
                </span>
              ) : null}
            </div>

            {updateState?.releaseNotes ? (
              <p className="text-[11px] leading-relaxed text-white/65 max-h-24 overflow-y-auto whitespace-pre-line">
                {updateState.releaseNotes}
              </p>
            ) : null}

            {status === 'downloading' && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full w-full rounded-full origin-left transition-transform duration-200 ease-out"
                    style={{
                      backgroundColor: accentColor,
                      transform: `scaleX(${pct / 100})`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-white/65">
                  <span>
                    {formatBytes(updateState?.bytesDownloaded || 0)}
                    {updateState?.totalBytes ? ` / ${formatBytes(updateState.totalBytes)}` : ''}
                  </span>
                  <span>{pct}%</span>
                </div>
              </div>
            )}

            {status === 'ready' && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Package verified and ready to install.</span>
              </div>
            )}

            {status === 'installing' && (
              <div className="flex items-center gap-2 text-[11px] text-white/85">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Installing update and restarting Verse...</span>
              </div>
            )}

            {!updateState?.canSelfInstall && (
              <p className="text-[10px] text-amber-300/90">
                In-app install is disabled for {installLabel}. Download from GitHub Releases to update.
              </p>
            )}
          </div>
        )}

        {status === 'error' && (
          <div className="flex items-start gap-2 text-[11px] text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{updateState?.error || 'Update check failed.'}</span>
          </div>
        )}
      </div>

      {/* Primary Action Buttons */}
      <div className="flex items-center gap-1.5">
        {status === 'available' && updateState?.canSelfInstall && updateState?.assetUrl && (
          <button
            type="button"
            onClick={onDownload}
            className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-transform duration-150 ease-out hover:scale-[1.02] active:scale-[0.98]"
            style={{ backgroundColor: accentColor, color: accentInk }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Update</span>
          </button>
        )}

        {status === 'ready' && updateState?.canSelfInstall && (
          <button
            type="button"
            onClick={onInstall}
            className="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-transform duration-150 ease-out hover:scale-[1.02] active:scale-[0.98]"
            style={{ backgroundColor: accentColor, color: accentInk }}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Install & Restart</span>
          </button>
        )}

        {(status !== 'available' && status !== 'ready') || !updateState?.canSelfInstall ? (
          <button
            type="button"
            onClick={onCheck}
            disabled={isBusy}
            className="flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold text-white/90 bg-white/10 hover:bg-white/20 disabled:opacity-50 flex items-center justify-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
            <span>{status === 'checking' ? 'Checking...' : 'Check for Updates'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onCheck}
            disabled={isBusy}
            title="Re-check for updates"
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenRelease}
          title="Open Releases on GitHub"
          className="py-1.5 px-2.5 rounded-xl text-xs font-semibold text-white/80 bg-white/10 hover:bg-white/20 flex items-center gap-1 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Releases</span>
        </button>
      </div>

      {/* Auto-Check Toggle */}
      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
        <span className="text-[11px] text-white/75">Check automatically on launch</span>
        <button
          type="button"
          onClick={() => onToggleAutoCheck(!autoCheckUpdates)}
          aria-label="Toggle automatic update checks"
          className={`shrink-0 w-9 h-5 rounded-full transition-colors flex items-center p-0.5 ${
            autoCheckUpdates ? 'bg-[#FF5500] justify-end' : 'bg-white/20 justify-start'
          }`}
        >
          <span className="w-3.5 h-3.5 rounded-full bg-white shadow-md" />
        </button>
      </div>
    </div>
  );
};
