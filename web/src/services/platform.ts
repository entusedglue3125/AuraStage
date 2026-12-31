/**
 * Client & Host Platform Detection, Labels, Shortcut Guards & macOS Dock Safe Area
 */

export type HostPlatform = 'darwin' | 'win32' | 'linux';
export type AudioCaptureBackend = 'screencapturekit' | 'wasapi' | 'pipewire';

interface NavigatorLike {
  platform?: string;
  userAgent?: string;
}

export function detectHostPlatform(nav?: NavigatorLike | null): HostPlatform {
  const source: NavigatorLike | undefined =
    nav !== undefined ? (nav ?? undefined) : typeof navigator !== 'undefined' ? navigator : undefined;
  const plat = String(source?.platform || '');
  const ua = String(source?.userAgent || '');
  if (/Mac|Darwin/i.test(plat) || /Macintosh|Mac OS X/i.test(ua)) {
    return 'darwin';
  }
  if (/Win/i.test(plat) || /Windows/i.test(ua)) {
    return 'win32';
  }
  return 'linux';
}

export function resolveHostPlatform(
  explicit?: string | null,
  nav?: NavigatorLike | null,
): HostPlatform {
  if (explicit === 'darwin' || explicit === 'win32' || explicit === 'linux') {
    return explicit;
  }
  return detectHostPlatform(nav);
}

export function resolveAudioBackend(
  explicit?: string | null,
  platform?: HostPlatform,
): AudioCaptureBackend {
  if (explicit === 'screencapturekit' || explicit === 'wasapi' || explicit === 'pipewire') {
    return explicit;
  }
  const p = platform ?? detectHostPlatform();
  if (p === 'darwin') return 'screencapturekit';
  if (p === 'win32') return 'wasapi';
  return 'pipewire';
}

export function getAudioSubsystemLabel(platform: HostPlatform): string {
  if (platform === 'darwin') return 'CoreAudio';
  if (platform === 'win32') return 'WASAPI';
  return 'PipeWire';
}

export function getKaraokeUnsupportedNotice(platform: HostPlatform): string {
  if (platform === 'darwin') {
    return 'Live system vocal removal requires Linux PipeWire (macOS requires a virtual audio loopback driver such as BlackHole).';
  }
  if (platform === 'win32') {
    return 'Live system vocal removal requires Linux PipeWire (Windows WASAPI requires a virtual audio cable such as VB-Cable).';
  }
  return 'Live system vocal removal requires Linux PipeWire.';
}

export function getShortcutModifierLabel(platform: HostPlatform): '⌘' | 'Ctrl+' {
  return platform === 'darwin' ? '⌘' : 'Ctrl+';
}

/**
 * Returns true when an OS/browser modifier chord (Cmd/Ctrl/Alt) is held,
 * so single-key app hotkeys never hijack native shortcuts like Cmd+C/V/A/Z/M/S/W/Q.
 */
export function shouldIgnoreSingleKeyShortcut(e: {
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): boolean {
  return Boolean(e.metaKey || e.ctrlKey || e.altKey);
}

export interface MacDockInsetInput {
  platform: HostPlatform;
  windowHeight: number;
  windowScreenY?: number;
  screenHeight: number;
  screenAvailHeight?: number;
}

/**
 * Computes bottom safe-area padding (px) for the transparent desktop lyrics
 * overlay on macOS so bottom lyric subtitles stay cleanly above the floating Dock.
 * Always returns 0 on Linux and Windows.
 */
export function computeMacDockBottomInsetPx(input: MacDockInsetInput): number {
  if (input.platform !== 'darwin') return 0;

  const winH = Number(input.windowHeight) || 0;
  const scrH = Number(input.screenHeight) || 0;
  const availH = Number(input.screenAvailHeight) || 0;
  const winY = Number(input.windowScreenY) || 0;

  // If the user resized the lyrics box into a compact window positioned well above the bottom Dock,
  // don't waste vertical space inside their custom box.
  if (scrH > 0 && winH > 0 && winH < scrH * 0.78 && winY + winH < scrH - 96) {
    return 0;
  }

  // Estimate Dock height from screen chrome minus standard macOS menu bar (~32px).
  const totalChrome = scrH > 0 && availH > 0 ? Math.max(0, scrH - availH) : 0;
  const estimatedDock = totalChrome > 40 ? totalChrome - 32 : 72;
  return Math.round(Math.max(68, Math.min(112, estimatedDock)));
}
