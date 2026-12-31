/**
 * Per-Song Sync Offset Math, Pinned Favorites & Diagnostic Checklist Helpers
 */
import type { AudioCaptureBackend, HostPlatform } from './platform';

function detectDiagPlatform(explicit?: string | null): HostPlatform {
  if (explicit === 'darwin' || explicit === 'win32' || explicit === 'linux') {
    return explicit;
  }
  if (typeof navigator !== 'undefined') {
    const plat = String(navigator.platform || '');
    const ua = String(navigator.userAgent || '');
    if (/Mac|Darwin/i.test(plat) || /Macintosh|Mac OS X/i.test(ua)) return 'darwin';
    if (/Win/i.test(plat) || /Windows/i.test(ua)) return 'win32';
  }
  return 'linux';
}

function detectDiagAudioBackend(
  explicit?: string | null,
  platform?: HostPlatform,
): AudioCaptureBackend {
  if (explicit === 'screencapturekit' || explicit === 'wasapi' || explicit === 'pipewire') {
    return explicit;
  }
  if (platform === 'darwin') return 'screencapturekit';
  if (platform === 'win32') return 'wasapi';
  return 'pipewire';
}

export type LyricsSyncMode = 'word_sync' | 'line_sync' | 'plain' | 'none';

export interface SyncOffsetState {
  syncOffsetMs: number;
  syncOffsetTrackKey: string;
  reset?: boolean;
}

export interface DiagnosticInput {
  playerConnected: boolean;
  mprisPlayerName: string;
  trackTitle: string;
  trackArtist: string;
  lyricsSyncMode: LyricsSyncMode;
  audioCaptureActive: boolean;
  lyricsSource?: string;
  captionLabel?: string | null;
  browserConnected?: boolean;
  browserName?: string;
  platform?: HostPlatform;
  audioBackend?: AudioCaptureBackend;
}

export interface DiagnosticItem {
  id: 'mpris' | 'metadata' | 'lyrics' | 'audio';
  label: string;
  ok: boolean;
  badge: string;
  detail: string;
}

export interface DiagnosticChecklist {
  overallOk: boolean;
  items: DiagnosticItem[];
}

export const DEFAULT_AUDIO_LATENCY_MS = -150;

export function clampAudioLatencyMs(value: number | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_AUDIO_LATENCY_MS;
  return Math.round(Math.max(-1500, Math.min(1500, n)));
}

export function clampSyncOffsetMs(value: number | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(-2000, Math.min(2000, n)));
}

export function reconcileSyncOffsetForTrack(
  curTrackKey: string,
  state: SyncOffsetState,
): Required<SyncOffsetState> {
  const cleanKey = (curTrackKey || '').trim();
  const prevKey = (state.syncOffsetTrackKey || '').trim();
  if (!cleanKey || cleanKey === prevKey || !prevKey) {
    return {
      syncOffsetMs: clampSyncOffsetMs(state.syncOffsetMs),
      syncOffsetTrackKey: cleanKey || prevKey,
      reset: false,
    };
  }
  return {
    syncOffsetMs: 0,
    syncOffsetTrackKey: cleanKey,
    reset: true,
  };
}

export function applySyncOffsetMs(positionMs: number, syncOffsetMs: number): number {
  const pos = Number(positionMs) || 0;
  const off = clampSyncOffsetMs(syncOffsetMs);
  return Math.max(0, pos + off);
}

/**
 * Combine global audio output latency, per-song nudge, and live Karaoke pipeline
 * delay into a single lyrics timing offset (negative delays lyrics to meet audio).
 */
export function computeEffectiveLyricsOffsetMs(
  audioLatencyMs: number | undefined,
  syncOffsetMs: number | undefined,
  karaokeEnabled: boolean,
  karaokeLatencyMs: number | undefined,
): number {
  const base = clampAudioLatencyMs(audioLatencyMs) + clampSyncOffsetMs(syncOffsetMs);
  const kLat = karaokeEnabled ? Math.max(0, Math.min(2000, Math.round(Number(karaokeLatencyMs) || 0))) : 0;
  return base - kLat;
}

export function applyTotalSyncOffsetMs(positionMs: number, totalOffsetMs: number): number {
  const pos = Number(positionMs) || 0;
  const n = Number(totalOffsetMs);
  const clamped = Number.isFinite(n) ? Math.round(Math.max(-4500, Math.min(4500, n))) : 0;
  return Math.max(0, pos + clamped);
}

export function togglePinnedStyle(pinned: string[] | undefined, styleId: string): string[] {
  const list = Array.isArray(pinned) ? [...pinned] : [];
  const idx = list.indexOf(styleId);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (styleId) {
    list.push(styleId);
  }
  return list;
}

function formatBrowserSourceLabel(mprisPlayerName: string, browserName?: string): string {
  const rawHost = mprisPlayerName.slice('browser:'.length).trim().toLowerCase();
  const host = rawHost.replace(/^www\./, '');
  let site = 'Browser';
  if (host.includes('music.youtube.com')) {
    site = 'YouTube Music';
  } else if (host.includes('youtube.com') || host.includes('youtu.be')) {
    site = 'YouTube';
  } else if (host) {
    site = host;
  }
  const cleanBrowser = (browserName || '').trim();
  return cleanBrowser ? `${site} · ${cleanBrowser}` : site;
}

function formatPlayerName(mprisPlayerName: string, browserName?: string): string {
  if (!mprisPlayerName) return 'Not detected';
  if (mprisPlayerName.startsWith('browser:')) {
    return formatBrowserSourceLabel(mprisPlayerName, browserName);
  }
  const stripped = mprisPlayerName.replace('org.mpris.MediaPlayer2.', '');
  const lower = stripped.toLowerCase();
  if (lower === 'macos_music' || lower === 'apple_music' || lower === 'music') {
    return 'Apple Music';
  }
  if (lower === 'macos_spotify' || lower === 'spotify_mpris') {
    return 'Spotify';
  }
  if (lower === 'windows_smtc') {
    return 'Windows Media (SMTC)';
  }
  return stripped;
}

export function computeDiagnosticChecklist(input: DiagnosticInput): DiagnosticChecklist {
  const platform = detectDiagPlatform(input.platform);
  const audioBackend = detectDiagAudioBackend(input.audioBackend, platform);
  const hasMetadata = Boolean(input.trackTitle && input.trackArtist);
  const lyricsLabelMap: Record<LyricsSyncMode, string> = {
    word_sync: 'Word-level',
    line_sync: 'Line-level',
    plain: 'Plain text',
    none: 'None',
  };
  const lyricsBadge = lyricsLabelMap[input.lyricsSyncMode] ?? 'None';
  const hasLyrics = input.lyricsSyncMode === 'word_sync' || input.lyricsSyncMode === 'line_sync';

  const shortPlayer = formatPlayerName(input.mprisPlayerName, input.browserName);

  const playerLabel =
    platform === 'linux' ? 'MPRIS Player Detected' : 'Media Player Detected';
  const playerOfflineDetail =
    platform === 'darwin'
      ? 'Play Apple Music, Spotify, or link YouTube'
      : platform === 'win32'
      ? 'Play Spotify, Apple Music, or any media player'
      : 'Start Spotify or any MPRIS2 player';

  const audioLabel =
    audioBackend === 'screencapturekit'
      ? 'ScreenCaptureKit System Audio'
      : audioBackend === 'wasapi'
      ? 'WASAPI System Audio'
      : 'PipeWire Monitor Audio';
  const audioActiveDetail =
    audioBackend === 'screencapturekit'
      ? 'macOS system audio capture active'
      : audioBackend === 'wasapi'
      ? 'WASAPI loopback active'
      : 'Sink loopback active';
  const audioIdleDetail =
    audioBackend === 'screencapturekit'
      ? 'Paused, idle, or Screen Recording permission needed'
      : 'Paused or fallback glow active';

  const lyricsDetail =
    input.lyricsSource === 'youtube_captions'
      ? `YouTube Captions (${input.captionLabel || 'Timed'})`
      : input.lyricsSource === 'ytmusic_lyrics'
      ? 'YouTube Music synced lyrics'
      : input.lyricsSyncMode === 'word_sync'
      ? 'Exact per-word timestamps ready'
      : input.lyricsSyncMode === 'line_sync'
      ? 'Syllable-weighted word estimation active'
      : 'No timed lyrics found for current track';

  const items: DiagnosticItem[] = [
    {
      id: 'mpris',
      label: playerLabel,
      ok: Boolean(input.playerConnected),
      badge: input.playerConnected ? 'Connected' : 'Offline',
      detail: input.playerConnected ? shortPlayer : playerOfflineDetail,
    },
    {
      id: 'metadata',
      label: 'Track Metadata Readable',
      ok: hasMetadata,
      badge: hasMetadata ? 'Active' : 'Missing',
      detail: hasMetadata ? `${input.trackArtist} — ${input.trackTitle}` : 'No active track metadata',
    },
    {
      id: 'lyrics',
      label: 'Lyrics Sync Source',
      ok: hasLyrics,
      badge: lyricsBadge,
      detail: lyricsDetail,
    },
    {
      id: 'audio',
      label: audioLabel,
      ok: Boolean(input.audioCaptureActive),
      badge: input.audioCaptureActive ? 'Live' : 'Idle',
      detail: input.audioCaptureActive ? audioActiveDetail : audioIdleDetail,
    },
  ];

  const overallOk = items[0].ok && items[1].ok && items[2].ok;
  return { overallOk, items };
}
