import {
  AudioSpectrum,
  BrowserExtensionExportResult,
  BrowserLinkStatus,
  ColorPalette,
  DisplayInfo,
  LyricLine,
  LyricsSource,
  AuraStageMotionSettings,
  PowerState,
  TrackState,
  UpdateState,
} from '../types/aurastage';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from './demoData';
import { parseAndInterpolateLRC } from './interpolator';
import { shouldTickAnimation } from './overlayMode';
import type { AudioCaptureBackend, HostPlatform } from './platform';
import { PlaybackClock } from './playbackClock';
import { clampVolumeLevel, computeScrubTargetSeconds } from './typography';

/**
 * AuraStage: IPC Client & Simulation Bridge
 * Communicates with the native aurastaged daemon / WebKit bridge,
 * with high-fidelity fallback to real-time audio simulation.
 */

declare global {
  interface Window {
    __AURASTAGE_TOKEN?: string;
    auraBridge?: {
      getState: () => string; // returns JSON of TrackState
      getLyrics: () => string; // returns raw LRC string
      getSettings: () => string; // returns JSON of AuraStageMotionSettings
      sendCommand: (cmd: string, payload?: string) => void;
      onStateChanged?: (jsonStr: string) => void;
      onSpectrumUpdate?: (bands: number[]) => void;
    };
  }
}

export function getBridgeOrigin(): string {
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
    window.location.port
  ) {
    return window.location.origin;
  }
  return 'http://127.0.0.1:8765';
}

export function getBridgeHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
  if (typeof window !== 'undefined' && window.__AURASTAGE_TOKEN) {
    headers['X-Aura-Token'] = window.__AURASTAGE_TOKEN;
  }
  return headers;
}

export type LyricsResizeEdge = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type LyricsPresetSize = 'compact' | 'medium' | 'large' | 'fullscreen';

export type TrackCallback = (track: TrackState) => void;
export type LyricsCallback = (lyrics: LyricLine[]) => void;
export type SpectrumCallback = (spectrum: AudioSpectrum) => void;
export type SettingsCallback = (settings: AuraStageMotionSettings) => void;
export type PowerStateCallback = (power: PowerState) => void;
export type BackdropCallback = (version: number) => void;
export type WindowPosCallback = (pos: { x: number; y: number }) => void;

class AuraStageIPCService {
  private currentTrack: TrackState = { ...DEMO_TRACK, playing: false };
  private currentLyrics: LyricLine[] = DEMO_LYRICS;
  private currentPalette: ColorPalette = DEMO_PALETTE;
  private currentPowerState: PowerState = { playing: false, screenLocked: false, awakeInhibited: false };
  private isSimulation = false;
  private trackListeners: Set<TrackCallback> = new Set();
  private lyricsListeners: Set<LyricsCallback> = new Set();
  private spectrumListeners: Set<SpectrumCallback> = new Set();
  private settingsListeners: Set<SettingsCallback> = new Set();
  private powerListeners: Set<PowerStateCallback> = new Set();
  private backdropListeners: Set<BackdropCallback> = new Set();
  private screenBackdropListeners: Set<BackdropCallback> = new Set();
  private windowPosListeners: Set<WindowPosCallback> = new Set();
  private currentBackdropVersion = 0;
  private currentScreenBackdropVersion = 0;
  private currentWindowPos: { x: number; y: number } | null = null;
  private tickRafId: number | null = null;
  private pollTimerId: number | null = null;
  private pollSeq = 0;
  private destroyed = false;
  private lastTime = performance.now();
  private lastEmitTime = 0;
  private lastIslandTrackEmitTime = 0;
  private lastSpectrumTime = 0;
  private lastBeatFetchTime = 0;
  private lastBeatFrameWallTs = 0;
  private lastExternalBeatWallTs = 0;
  private lastExternalBeatSender = '';
  private readonly beatClientId = Math.random().toString(36).slice(2, 10);
  private beatChannel: BroadcastChannel | null = null;
  private playbackClock = new PlaybackClock({
    trackKey: `${DEMO_TRACK.title}::${DEMO_TRACK.artist}`,
    positionMs: 0,
    durationMs: DEMO_TRACK.duration * 1000,
    playing: false,
  });
  private liveBeatFrame: { bass: number; mid: number; treble: number; beat_env: number; amplitude: number; active_capture: boolean } | null = null;
  private beatFetchInFlight = false;
  private lastVolumeDragTs = 0;
  private lastVolumeSentTs = 0;
  private volumeTimerId: number | null = null;
  private lastLocalSeekTs = 0;
  private lastLocalSeekTargetMs = 0;
  private lastLocalSeekTrackKey = '';

  private readonly viewParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('view')
      : null;
  private readonly isPreviewView = this.viewParam === 'preview';
  private readonly isIslandView = this.viewParam === 'island';
  private readonly isStageView = this.viewParam === 'stage' || this.viewParam === 'background';
  private stageBgMode = 'aura';
  private needsSpectrum = true;

  private readonly onVisibilityChange = () => {
    this.syncLoopActivity();
    if (typeof document !== 'undefined' && !document.hidden && this.isPreviewView && !this.destroyed) {
      void this.pollLocalHttpBridge();
    }
  };

  constructor() {
    this.initBeatChannel();
    this.detectEnvironment();
    if (typeof window !== 'undefined') {
      (window as any).setPowerState = (next: Partial<PowerState>) => {
        this.applyPowerState({
          playing: next.playing ?? this.currentPowerState.playing,
          screenLocked: next.screenLocked ?? this.currentPowerState.screenLocked,
          awakeInhibited: next.awakeInhibited ?? this.currentPowerState.awakeInhibited,
        });
      };
      (window as any).__verseWindowPos = (x: number, y: number) => {
        if (typeof x === 'number' && typeof y === 'number') {
          this.currentWindowPos = { x, y };
          this.windowPosListeners.forEach(cb => cb(this.currentWindowPos!));
        }
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.onVisibilityChange);
      }
      // Poll bridge cleanly for MPRIS updates (500ms while playing for tight sync, 1000ms idle)
      this.scheduleNextPoll(1000);
    }
    this.syncLoopActivity();
  }

  private scheduleNextPoll(delayMs: number): void {
    if (typeof window === 'undefined' || this.destroyed) return;
    if (this.pollTimerId !== null) {
      window.clearTimeout(this.pollTimerId);
    }
    this.pollTimerId = window.setTimeout(async () => {
      this.pollTimerId = null;
      if (this.destroyed) return;
      await this.pollLocalHttpBridge();
      if (this.destroyed) return;
      const hidden = typeof document !== 'undefined' && document.hidden;
      const nextDelay = this.currentTrack.playing
        ? 500
        : hidden && this.isPreviewView
        ? 5000
        : 1000;
      this.scheduleNextPoll(nextDelay);
    }, delayMs);
  }

  private detectEnvironment(): void {
    if (typeof window !== 'undefined' && window.auraBridge) {
      this.isSimulation = false;
      this.initNativeBridge();
    } else {
      this.pollLocalHttpBridge();
    }
  }

  private initNativeBridge(): void {
    if (!window.auraBridge) return;

    try {
      const stateJson = window.auraBridge.getState();
      if (stateJson) {
        const parsed = JSON.parse(stateJson);
        this.updateTrackState(parsed);
      }
      const lrc = window.auraBridge.getLyrics();
      if (lrc) {
        this.updateLyricsFromLrc(lrc);
      }
    } catch (e) {
      console.warn('[AuraStage IPC] Error initializing native bridge state:', e);
    }

    window.auraBridge.onStateChanged = (jsonStr: string) => {
      try {
        const state = JSON.parse(jsonStr);
        this.updateTrackState(state);
      } catch (err) {
        console.error('[AuraStage IPC] Failed to parse stateChanged payload:', err);
      }
    };
  }

  private lastTrackKey = '';
  private lastLrcText = '';
  private lastWordsyncCount = 0;
  private lastLyricsSig = '';
  private lastSettingsJson = '';
  private currentLyricsSource: LyricsSource = 'none';
  private currentCaptionLabel: string | null = null;
  private lyricsOverlayActive = true;
  private islandLyricsWanted = false;
  private smoothedBass = 0;
  private smoothedMid = 0;
  private smoothedTreble = 0;
  private smoothedEnergy = 0;

  private initBeatChannel(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }
    try {
      this.beatChannel = new BroadcastChannel('aurastage_beat_v1');
      this.beatChannel.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (!msg || msg.type !== 'BEAT_FRAME' || !msg.beat || typeof msg.beat !== 'object') return;
        if (msg.senderId === this.beatClientId) return;
        const wallTs = typeof msg.ts === 'number' ? msg.ts : Date.now();
        if (wallTs >= this.lastBeatFrameWallTs) {
          this.liveBeatFrame = msg.beat;
          this.lastBeatFrameWallTs = wallTs;
        }
        this.lastExternalBeatWallTs = Math.max(this.lastExternalBeatWallTs, wallTs);
        if (typeof msg.senderId === 'string') {
          this.lastExternalBeatSender = msg.senderId;
        }
      };
    } catch {
      this.beatChannel = null;
    }
  }

  private isStaticStageView(): boolean {
    return this.isStageView && this.stageBgMode !== 'aura';
  }

  public setStageBackgroundMode(mode: string): void {
    const next = typeof mode === 'string' && mode.trim() ? mode.trim().toLowerCase() : 'aura';
    if (this.stageBgMode === next) return;
    this.stageBgMode = next;
    this.syncLoopActivity();
  }

  public setNeedsSpectrum(needed: boolean): void {
    const next = Boolean(needed);
    if (this.needsSpectrum === next) return;
    this.needsSpectrum = next;
  }

  public setLyricsOverlayActive(active: boolean): void {
    this.lyricsOverlayActive = active;
    this.syncLoopActivity();
  }

  public setIslandLyricsWanted(wanted: boolean): void {
    const next = Boolean(wanted);
    if (this.islandLyricsWanted === next) return;
    this.islandLyricsWanted = next;
    if (next && this.isIslandView) {
      this.lastIslandTrackEmitTime = 0;
      void this.pollLocalHttpBridge();
    }
  }

  private applyPowerState(next: PowerState): void {
    const changed =
      this.currentPowerState.playing !== next.playing ||
      this.currentPowerState.screenLocked !== next.screenLocked ||
      this.currentPowerState.awakeInhibited !== next.awakeInhibited;
    this.currentPowerState = next;
    if (!next.playing && this.currentTrack.playing) {
      this.currentTrack.playing = false;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    }
    if (changed) {
      this.powerListeners.forEach(cb => cb({ ...next }));
    }
    this.syncLoopActivity();
  }

  private async pollLocalHttpBridge(): Promise<void> {
    if (this.destroyed) return;
    const reqSeq = ++this.pollSeq;
    try {
      const pausedOrDisabledLyrics =
        this.viewParam === 'lyrics' &&
        (!this.lyricsOverlayActive || this.currentPowerState.screenLocked || (!this.currentTrack.playing && !this.currentPowerState.playing));
      const fetchLite =
        (this.isIslandView && !this.islandLyricsWanted) || pausedOrDisabledLyrics;
      const origin = getBridgeOrigin();
      const url = fetchLite
        ? `${origin}/api/state?lite=1`
        : this.lastLyricsSig
        ? `${origin}/api/state?lyrics_sig=${encodeURIComponent(this.lastLyricsSig)}`
        : `${origin}/api/state`;
      const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(1000) });
      if (this.destroyed || reqSeq !== this.pollSeq) return;
      if (res.ok) {
        const data = await res.json();
        if (this.destroyed || reqSeq !== this.pollSeq) return;
        const isIdlePlaceholder =
          data.track?.source === 'mpris' &&
          (data.track?.title === 'Verse' || data.track?.title === 'AuraStage') &&
          !data.track?.playing;
        if (isIdlePlaceholder) {
          this.isSimulation = false;
          if (this.currentTrack.playing) {
            this.currentTrack.playing = false;
            this.playbackClock.setPlaying(false);
            this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
          }
          if (data.powerState && typeof data.powerState === 'object') {
            this.applyPowerState({
              playing: Boolean(data.powerState.playing),
              screenLocked: Boolean(data.powerState.screenLocked),
              awakeInhibited: Boolean(data.powerState.awakeInhibited),
            });
          } else {
            this.applyPowerState({
              playing: false,
              screenLocked: this.currentPowerState.screenLocked,
              awakeInhibited: this.currentPowerState.awakeInhibited,
            });
          }
          if (data.settings && typeof data.settings === 'object') {
            const serialized = JSON.stringify(data.settings);
            if (serialized !== this.lastSettingsJson) {
              this.lastSettingsJson = serialized;
              this.settingsListeners.forEach(cb => cb(data.settings));
            }
          }
          return;
        }
        if (
          data.track &&
          !isIdlePlaceholder &&
          (data.track.source === 'spotify_mpris' ||
            Boolean(data.track.source && data.track.source.startsWith('browser:')) ||
            data.track.artwork_url ||
            data.track.title)
        ) {
          this.isSimulation = false;

          if (
            data.lyrics_source === 'lrclib' ||
            data.lyrics_source === 'youtube_captions' ||
            data.lyrics_source === 'ytmusic_lyrics' ||
            data.lyrics_source === 'none'
          ) {
            this.currentLyricsSource = data.lyrics_source;
          }
          if (data.caption_label === null || typeof data.caption_label === 'string') {
            this.currentCaptionLabel = data.caption_label;
          }

          const remotePlaying = Boolean(data.track.playing);
          // Server already interpolates captured_at right before responding; do NOT add RTT
          // (which includes slow lyrics fetch time and previously pushed text up to +250ms early).
          const remotePosMs = (Number(data.track.position) || 0) * 1000;
          const prevTrackKey = `${this.currentTrack.title}::${this.currentTrack.artist}`;
          const nextTitle = data.track.title || this.currentTrack.title;
          const nextArtist = data.track.artist || this.currentTrack.artist;
          const nextDuration = Number(data.track.duration) || this.currentTrack.duration;
          const incomingVol = typeof data.track.volume === 'number'
            ? clampVolumeLevel(data.track.volume)
            : (this.currentTrack.volume ?? 1);
          const skipRemoteVol = Date.now() - this.lastVolumeDragTs < 400;
          const volChanged = !skipRemoteVol && Math.abs((this.currentTrack.volume ?? 1) - incomingVol) > 0.01;
          const metaChanged =
            this.currentTrack.title !== nextTitle ||
            this.currentTrack.artist !== nextArtist ||
            this.currentTrack.album !== (data.track.album || this.currentTrack.album) ||
            this.currentTrack.artwork_url !== (data.track.artwork_url || this.currentTrack.artwork_url) ||
            this.currentTrack.playing !== remotePlaying ||
            volChanged;

          this.currentTrack.title = nextTitle;
          this.currentTrack.artist = nextArtist;
          this.currentTrack.album = data.track.album || this.currentTrack.album;
          this.currentTrack.duration = nextDuration;
          this.currentTrack.artwork_url = data.track.artwork_url || this.currentTrack.artwork_url;
          if (!skipRemoteVol && typeof data.track.volume === 'number') {
            this.currentTrack.volume = incomingVol;
          }
          this.currentTrack.source = data.track.source;
          this.currentTrack.playing = remotePlaying;

          // Monotonic VSync clock reconciliation:
          // Ignores D-Bus jitter <= 80ms, soft-slews > 80ms, snaps immediately on seek/track change/pause.
          // Holds a short grace window after a local seek so stale in-flight polls don't snap back.
          const incomingTrackKey = `${nextTitle}::${nextArtist}`;
          const trackSwitched = prevTrackKey !== '' && incomingTrackKey !== prevTrackKey;
          if (trackSwitched || (this.lastLocalSeekTrackKey && incomingTrackKey !== this.lastLocalSeekTrackKey)) {
            this.lastLocalSeekTs = 0;
          }
          const inSeekGrace =
            this.lastLocalSeekTs > 0 &&
            Date.now() - this.lastLocalSeekTs < 1200 &&
            incomingTrackKey === this.lastLocalSeekTrackKey;
          let posAdjusted = false;
          if (inSeekGrace) {
            if (Math.abs(remotePosMs - this.lastLocalSeekTargetMs) <= 1500) {
              // Player confirmed the seek — clear grace and resume normal reconciliation
              this.lastLocalSeekTs = 0;
              this.playbackClock.setLoop(false);
              posAdjusted = this.playbackClock.reconcileRemote({
                trackKey: incomingTrackKey,
                positionMs: remotePosMs,
                durationMs: nextDuration * 1000,
                playing: remotePlaying,
              });
            } else {
              // Stale pre-seek position from player/daemon — keep local seek position
              this.playbackClock.setPlaying(remotePlaying);
            }
          } else {
            this.playbackClock.setLoop(false);
            posAdjusted = this.playbackClock.reconcileRemote({
              trackKey: incomingTrackKey,
              positionMs: remotePosMs,
              durationMs: nextDuration * 1000,
              playing: remotePlaying,
            });
          }
          this.currentTrack.position = this.playbackClock.getPositionMs() / 1000;

          if (metaChanged || posAdjusted) {
            this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
          }

          if (!this.isIslandView || this.islandLyricsWanted) {
            if (typeof data.lyrics_sig === 'string') {
              this.lastLyricsSig = data.lyrics_sig;
            }
            if (data.lyrics_unchanged !== true) {
              const trackKey = `${this.currentTrack.title}::${this.currentTrack.artist}`;
              const wordsyncLines = Array.isArray(data.wordsync_lines) && data.wordsync_lines.length > 0
                ? data.wordsync_lines
                : undefined;
              const wordsyncCount = wordsyncLines ? wordsyncLines.length : 0;
              const rawLrc = data.lrc || '';

              if (trackKey !== this.lastTrackKey || rawLrc !== this.lastLrcText || wordsyncCount !== this.lastWordsyncCount) {
                this.lastTrackKey = trackKey;
                this.lastLrcText = rawLrc;
                this.lastWordsyncCount = wordsyncCount;
                this.updateLyrics(rawLrc, wordsyncLines);
              }
            }
          }

          if (data.powerState && typeof data.powerState === 'object') {
            this.applyPowerState({
              playing: Boolean(data.powerState.playing ?? remotePlaying),
              screenLocked: Boolean(data.powerState.screenLocked),
              awakeInhibited: Boolean(data.powerState.awakeInhibited),
            });
          } else {
            this.applyPowerState({
              playing: remotePlaying,
              screenLocked: this.currentPowerState.screenLocked,
              awakeInhibited: this.currentPowerState.awakeInhibited,
            });
          }

          if (data.settings && typeof data.settings === 'object') {
            const serialized = JSON.stringify(data.settings);
            if (serialized !== this.lastSettingsJson) {
              this.lastSettingsJson = serialized;
              this.settingsListeners.forEach(cb => cb(data.settings));
            }
          }

          if (typeof data.backdropVersion === 'number' && data.backdropVersion !== this.currentBackdropVersion) {
            this.currentBackdropVersion = data.backdropVersion;
            this.backdropListeners.forEach(cb => cb(this.currentBackdropVersion));
          }
          if (typeof data.screenBackdropVersion === 'number' && data.screenBackdropVersion !== this.currentScreenBackdropVersion) {
            this.currentScreenBackdropVersion = data.screenBackdropVersion;
            this.screenBackdropListeners.forEach(cb => cb(this.currentScreenBackdropVersion));
          }
        }
      }
    } catch {
      // Daemon HTTP bridge unavailable (e.g. standalone browser): enable preview simulation only in preview/root view
      if (this.isPreviewView && !this.isSimulation) {
        this.isSimulation = true;
        this.currentTrack = { ...DEMO_TRACK, playing: true };
        this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
        this.syncLoopActivity();
      }
    }
  }

  private updateTrackState(track: TrackState): void {
    this.currentTrack = { ...track };
    this.playbackClock.reconcileRemote({
      trackKey: `${track.title}::${track.artist}`,
      positionMs: (track.position || 0) * 1000,
      durationMs: (track.duration || 0) * 1000,
      playing: Boolean(track.playing),
    });
    this.currentTrack.position = this.playbackClock.getPositionMs() / 1000;
    this.trackListeners.forEach(cb => cb(this.currentTrack));
    this.syncLoopActivity();
  }

  public updateLyrics(lrcText: string, wordsyncLines?: LyricLine[]): void {
    const interpolated = parseAndInterpolateLRC(lrcText, this.currentTrack.duration, wordsyncLines);
    this.currentLyrics = interpolated.length > 0 ? interpolated : DEMO_LYRICS;
    this.lyricsListeners.forEach(cb => cb(this.currentLyrics));
  }

  public updateLyricsFromLrc(lrcText: string): void {
    this.updateLyrics(lrcText);
  }

  private syncLoopActivity(): void {
    const documentHidden = typeof document !== 'undefined' && document.hidden;
    const lyricsMuted = this.viewParam === 'lyrics' && !this.lyricsOverlayActive;
    const staticStage = this.isStaticStageView();
    const active =
      !lyricsMuted &&
      !staticStage &&
      shouldTickAnimation({
        playing: this.currentTrack.playing,
        screenLocked: this.currentPowerState.screenLocked,
        documentHidden,
        isPreview: false,
      });

    if (!active) {
      if (this.tickRafId !== null) {
        window.cancelAnimationFrame(this.tickRafId);
        this.tickRafId = null;
      }
      this.playbackClock.setPlaying(false);
      this.smoothedBass = 0;
      this.smoothedMid = 0;
      this.smoothedTreble = 0;
      this.smoothedEnergy = 0;
      if (!staticStage) {
        this.spectrumListeners.forEach(cb =>
          cb({ bass: 0, mid: 0, treble: 0, beat: false, energy: 0, bands: new Array(16).fill(0.0) })
        );
      }
      return;
    }

    this.playbackClock.setPlaying(true);
    this.playbackClock.setLoop(this.isSimulation);

    if (this.tickRafId !== null) {
      return;
    }

    const MIN_FRAME_INTERVAL_MS = 15.5;
    const ISLAND_COLLAPSED_TRACK_INTERVAL_MS = 220;
    const BEAT_FETCH_INTERVAL_MS = 100;
    const BEAT_FRESHNESS_MS = 90;
    const islandSpectrumIntervalMs = 80;

    this.lastTime = performance.now();
    this.lastEmitTime = this.lastTime - MIN_FRAME_INTERVAL_MS;
    this.lastIslandTrackEmitTime = 0;
    this.lastSpectrumTime = 0;

    const smoothChannel = (cur: number, target: number, dtMs: number): number => {
      const tau = target > cur ? 45 : 120;
      const alpha = 1 - Math.exp(-dtMs / tau);
      return cur + (target - cur) * alpha;
    };

    const tick = (now: number) => {
      const elapsedSinceEmit = Math.max(0, now - this.lastEmitTime);
      if (elapsedSinceEmit < MIN_FRAME_INTERVAL_MS) {
        this.tickRafId = window.requestAnimationFrame(tick);
        return;
      }
      const deltaMs = Math.max(0, now - this.lastTime);
      this.lastEmitTime = now;
      this.lastTime = now;

      const hidden = typeof document !== 'undefined' && document.hidden;
      const muted = this.viewParam === 'lyrics' && !this.lyricsOverlayActive;
      if (
        muted ||
        this.isStaticStageView() ||
        !shouldTickAnimation({
          playing: this.currentTrack.playing,
          screenLocked: this.currentPowerState.screenLocked,
          documentHidden: hidden,
          isPreview: false,
        })
      ) {
        this.tickRafId = null;
        this.syncLoopActivity();
        return;
      }

      const nextPosMs = this.playbackClock.tick(deltaMs);
      this.currentTrack.position = nextPosMs / 1000;
      const isCollapsedIsland = this.isIslandView && !this.islandLyricsWanted;
      if (!isCollapsedIsland || now - this.lastIslandTrackEmitTime >= ISLAND_COLLAPSED_TRACK_INTERVAL_MS) {
        this.lastIslandTrackEmitTime = now;
        const snapshot = { ...this.currentTrack };
        this.trackListeners.forEach(cb => cb(snapshot));
      }

      const nowWall = Date.now();
      const externalAgeMs = nowWall - this.lastExternalBeatWallTs;
      const yieldToLeader =
        Boolean(this.lastExternalBeatSender) &&
        this.beatClientId > this.lastExternalBeatSender &&
        externalAgeMs < BEAT_FRESHNESS_MS + 55;
      const hasFreshExternalBeat = externalAgeMs < BEAT_FRESHNESS_MS || yieldToLeader;

      if (
        this.needsSpectrum &&
        !this.isIslandView &&
        !this.isStaticStageView() &&
        !this.isSimulation &&
        !this.beatFetchInFlight &&
        !hasFreshExternalBeat &&
        now - this.lastBeatFetchTime >= BEAT_FETCH_INTERVAL_MS
      ) {
        this.lastBeatFetchTime = now;
        this.beatFetchInFlight = true;
        fetch(`${getBridgeOrigin()}/api/beat`, { method: 'GET', signal: AbortSignal.timeout(400) })
          .then(r => (r.ok ? r.json() : null))
          .then(res => {
            if (res && res.beat && typeof res.beat === 'object') {
              const ts = Date.now();
              this.liveBeatFrame = res.beat;
              this.lastBeatFrameWallTs = ts;
              if (this.beatChannel) {
                try {
                  this.beatChannel.postMessage({
                    type: 'BEAT_FRAME',
                    beat: res.beat,
                    ts,
                    senderId: this.beatClientId,
                  });
                } catch {}
              }
            }
          })
          .catch(() => {})
          .finally(() => {
            this.beatFetchInFlight = false;
          });
      }

      if (this.needsSpectrum && (!this.isIslandView || now - this.lastSpectrumTime >= islandSpectrumIntervalMs)) {
        this.lastSpectrumTime = now;
        const spectrum = generateSyntheticSpectrum(this.currentTrack.position);
        const lb = this.liveBeatFrame;
        let targetBass = spectrum.bass;
        let targetMid = spectrum.mid;
        let targetTreble = spectrum.treble;
        let targetEnergy = spectrum.energy;
        let isBeat = spectrum.beat;

        if (lb && lb.active_capture) {
          targetBass = Math.max(lb.beat_env || 0, lb.bass || 0);
          targetMid = lb.mid || spectrum.mid;
          targetTreble = lb.treble || spectrum.treble;
          targetEnergy = lb.amplitude || targetBass;
          isBeat = (lb.beat_env || 0) > 0.45;
        }

        if (!this.isIslandView) {
          const dtSmooth = Math.min(100, Math.max(1, deltaMs));
          this.smoothedBass = smoothChannel(this.smoothedBass, targetBass, dtSmooth);
          this.smoothedMid = smoothChannel(this.smoothedMid, targetMid, dtSmooth);
          this.smoothedTreble = smoothChannel(this.smoothedTreble, targetTreble, dtSmooth);
          this.smoothedEnergy = smoothChannel(this.smoothedEnergy, targetEnergy, dtSmooth);
          spectrum.bass = this.smoothedBass;
          spectrum.mid = this.smoothedMid;
          spectrum.treble = this.smoothedTreble;
          spectrum.energy = this.smoothedEnergy;
          spectrum.beat = isBeat;
        } else if (lb && lb.active_capture) {
          spectrum.bass = targetBass;
          spectrum.mid = targetMid;
          spectrum.treble = targetTreble;
          spectrum.energy = targetEnergy;
          spectrum.beat = isBeat;
        }

        this.spectrumListeners.forEach(cb => cb(spectrum));
      }

      this.tickRafId = window.requestAnimationFrame(tick);
    };

    this.tickRafId = window.requestAnimationFrame(tick);
  }

  public onPowerStateChange(cb: PowerStateCallback): () => void {
    this.powerListeners.add(cb);
    cb({ ...this.currentPowerState });
    return () => this.powerListeners.delete(cb);
  }

  public onBackdropChange(cb: BackdropCallback): () => void {
    this.backdropListeners.add(cb);
    cb(this.currentBackdropVersion);
    return () => this.backdropListeners.delete(cb);
  }

  public onScreenBackdropChange(cb: BackdropCallback): () => void {
    this.screenBackdropListeners.add(cb);
    cb(this.currentScreenBackdropVersion);
    return () => this.screenBackdropListeners.delete(cb);
  }

  public onWindowPosChange(cb: WindowPosCallback): () => void {
    this.windowPosListeners.add(cb);
    if (this.currentWindowPos) {
      cb(this.currentWindowPos);
    }
    return () => this.windowPosListeners.delete(cb);
  }

  public setCurrentWindowPos(x: number, y: number): void {
    this.currentWindowPos = { x, y };
  }

  public getCurrentWindowPos(): { x: number; y: number } | null {
    return this.currentWindowPos;
  }

  public async getDisplays(): Promise<DisplayInfo[]> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/displays`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.displays)) return data.displays;
      }
    } catch {}
    return [];
  }

  public async getDiagnostics(): Promise<{
    playerConnected: boolean;
    mprisPlayerName: string;
    trackTitle: string;
    trackArtist: string;
    lyricsSyncMode: 'word_sync' | 'line_sync' | 'plain' | 'none';
    audioCaptureActive: boolean;
    lyricsSource?: LyricsSource;
    captionLabel?: string | null;
    browserConnected?: boolean;
    browserName?: string;
    platform?: HostPlatform;
    audioBackend?: AudioCaptureBackend;
  }> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/diagnostics`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.diagnostics && typeof data.diagnostics === 'object') {
          return data.diagnostics;
        }
      }
    } catch {}
    return {
      playerConnected: false,
      mprisPlayerName: '',
      trackTitle: '',
      trackArtist: '',
      lyricsSyncMode: 'none',
      audioCaptureActive: false,
    };
  }

  public getLyricsSource(): LyricsSource {
    return this.currentLyricsSource;
  }

  public getCaptionLabel(): string | null {
    return this.currentCaptionLabel;
  }

  public getExtensionZipUrl(browser: 'chromium' | 'firefox'): string {
    return `${getBridgeOrigin()}/api/browser/extension.zip?browser=${encodeURIComponent(browser)}`;
  }

  public async getBrowserStatus(): Promise<BrowserLinkStatus | null> {
    try {
      const tokenHeaders =
        typeof window !== 'undefined' && window.__AURASTAGE_TOKEN
          ? { 'X-Aura-Token': window.__AURASTAGE_TOKEN }
          : undefined;
      const res = await fetch(`${getBridgeOrigin()}/api/browser/status`, {
        method: 'GET',
        headers: tokenHeaders,
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const data = await res.json();
        const payload = data?.browser && typeof data.browser === 'object'
          ? data.browser
          : (typeof data?.connected === 'boolean' ? data : null);
        if (payload) {
          return payload as BrowserLinkStatus;
        }
      }
    } catch {}
    return null;
  }

  public async downloadBrowserExtension(opts: {
    targetBrowser: 'chromium' | 'firefox';
    openFolder?: boolean;
  }): Promise<BrowserExtensionExportResult | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/browser/download-extension`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify(opts),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        const payload = data?.result && typeof data.result === 'object'
          ? data.result
          : (typeof data?.dir === 'string' && typeof data?.zipPath === 'string' ? data : null);
        if (payload) {
          return payload as BrowserExtensionExportResult;
        }
      }
    } catch {}
    return null;
  }

  public async openBrowserExtensionFolder(): Promise<{ opened: boolean; dir?: string }> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/browser/open-folder`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          opened: Boolean(data?.opened ?? data?.ok),
          ...(typeof data?.dir === 'string' ? { dir: data.dir } : {}),
        };
      }
    } catch {}
    return { opened: false };
  }

  public async regenerateBrowserToken(): Promise<BrowserLinkStatus | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/browser/regenerate-token`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = await res.json();
        const payload = data?.browser && typeof data.browser === 'object'
          ? data.browser
          : (typeof data?.connected === 'boolean' ? data : null);
        if (payload) {
          return payload as BrowserLinkStatus;
        }
      }
    } catch {}
    return null;
  }

  public async disconnectBrowser(): Promise<BrowserLinkStatus | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/browser/disconnect`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = await res.json();
        const payload = data?.browser && typeof data.browser === 'object'
          ? data.browser
          : (typeof data?.connected === 'boolean' ? data : null);
        if (payload) {
          return payload as BrowserLinkStatus;
        }
      }
    } catch {}
    return null;
  }

  public onTrackChange(cb: TrackCallback): () => void {
    this.trackListeners.add(cb);
    cb(this.currentTrack);
    return () => this.trackListeners.delete(cb);
  }

  public onLyricsChange(cb: LyricsCallback): () => void {
    this.lyricsListeners.add(cb);
    cb(this.currentLyrics);
    return () => this.lyricsListeners.delete(cb);
  }

  public onSpectrumUpdate(cb: SpectrumCallback): () => void {
    this.spectrumListeners.add(cb);
    return () => this.spectrumListeners.delete(cb);
  }

  private sendHttpCommand(action: string, payload?: any): void {
    fetch(`${getBridgeOrigin()}/api/command`, {
      method: 'POST',
      headers: getBridgeHeaders(),
      body: JSON.stringify({ action, payload }),
    }).catch(() => {});
  }

  public playPause(): void {
    if (window.auraBridge) {
      // Native bridge handles both the IPC command and state update — no HTTP needed.
      window.auraBridge.sendCommand('play_pause');
    } else {
      this.currentTrack.playing = !this.currentTrack.playing;
      this.playbackClock.setPlaying(this.currentTrack.playing);
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
      this.syncLoopActivity();
      this.sendHttpCommand('play_pause');
    }
  }

  public nextTrack(): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('next');
    } else {
      this.playbackClock.seek(0);
      this.currentTrack.position = 0;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
      this.sendHttpCommand('next');
    }
  }

  public previousTrack(): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('previous');
    } else {
      this.playbackClock.seek(0);
      this.currentTrack.position = 0;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
      this.sendHttpCommand('previous');
    }
  }

  public seek(positionSeconds: number): void {
    const raw = Number(positionSeconds);
    if (!Number.isFinite(raw)) return;
    const clamped =
      this.currentTrack.duration > 0
        ? Math.max(0, Math.min(raw, this.currentTrack.duration))
        : Math.max(0, raw);
    this.lastLocalSeekTs = Date.now();
    this.lastLocalSeekTargetMs = clamped * 1000;
    this.lastLocalSeekTrackKey = `${this.currentTrack.title}::${this.currentTrack.artist}`;
    this.playbackClock.seek(clamped * 1000);
    this.currentTrack.position = clamped;
    this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    if (window.auraBridge) {
      window.auraBridge.sendCommand('seek', clamped.toString());
    } else {
      this.sendHttpCommand('seek', clamped);
    }
  }

  public seekDelta(deltaSeconds: number): void {
    const target = computeScrubTargetSeconds(
      this.playbackClock.getPositionMs() / 1000,
      deltaSeconds,
      this.currentTrack.duration,
    );
    this.lastLocalSeekTs = Date.now();
    this.lastLocalSeekTargetMs = target * 1000;
    this.lastLocalSeekTrackKey = `${this.currentTrack.title}::${this.currentTrack.artist}`;
    this.playbackClock.seek(target * 1000);
    this.currentTrack.position = target;
    this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    this.sendHttpCommand('seek_delta', deltaSeconds);
  }

  public setVolume(volume: number): void {
    const clamped = clampVolumeLevel(volume);
    const now = Date.now();
    this.lastVolumeDragTs = now;
    this.currentTrack.volume = clamped;
    this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    if (this.volumeTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.volumeTimerId);
      this.volumeTimerId = null;
    }
    if (typeof window === 'undefined' || now - this.lastVolumeSentTs >= 25) {
      this.lastVolumeSentTs = now;
      this.sendHttpCommand('set_volume', clamped);
      return;
    }
    const waitMs = Math.max(8, 25 - (now - this.lastVolumeSentTs));
    this.volumeTimerId = window.setTimeout(() => {
      this.volumeTimerId = null;
      this.lastVolumeSentTs = Date.now();
      this.sendHttpCommand('set_volume', clamped);
    }, waitMs);
  }

  public onSettingsChange(cb: SettingsCallback): () => void {
    this.settingsListeners.add(cb);
    return () => this.settingsListeners.delete(cb);
  }

  public saveSettings(settings: AuraStageMotionSettings): void {
    try {
      localStorage.setItem('aurastage_motion_settings', JSON.stringify(settings));
    } catch {}
    if (window.auraBridge) {
      window.auraBridge.sendCommand('save_settings', JSON.stringify(settings));
    } else {
      this.sendHttpCommand('save_settings', settings);
    }
  }

  public setWindowLevel(level: 'below' | 'normal'): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('set_window_level', level);
    } else {
      this.sendHttpCommand('set_window_level', level);
    }
  }

  public setIslandPos(x: number, y: number): void {
    this.sendHttpCommand('set_island_pos', { x, y });
  }

  public moveIsland(deltaX: number, deltaY: number): void {
    this.sendHttpCommand('move_island', { deltaX, deltaY });
  }

  public startWindowDrag(offsetX: number, offsetY: number): void {
    this.sendHttpCommand('start_window_drag', { offsetX, offsetY, screenX: offsetX, screenY: offsetY });
  }

  public saveIslandPos(): void {
    this.sendHttpCommand('save_island_pos');
  }

  public resizeIsland(width: number, height: number): void {
    this.sendHttpCommand('resize_island', { width, height });
  }

  public resetIsland(): void {
    this.sendHttpCommand('reset_island');
  }

  public setLyricsEditMode(enabled: boolean): void {
    this.sendHttpCommand('set_lyrics_edit', { enabled: Boolean(enabled) });
  }

  public toggleLyricsEditMode(): void {
    this.sendHttpCommand('toggle_lyrics_edit', {});
  }

  public async getLyricsEditMode(): Promise<boolean> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/lyrics_window`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const data = await res.json();
        return Boolean(data.editMode);
      }
    } catch {}
    return false;
  }

  public startLyricsDrag(mon?: string): Promise<boolean> {
    return fetch(`${getBridgeOrigin()}/api/command`, {
      method: 'POST',
      headers: getBridgeHeaders(),
      body: JSON.stringify({ action: 'start_lyrics_drag', payload: { mon: mon || null } }),
      signal: AbortSignal.timeout(800),
    })
      .then(res => res.json())
      .then(data => Boolean(data?.started))
      .catch(() => false);
  }

  public startLyricsResize(edge: LyricsResizeEdge, mon?: string): Promise<boolean> {
    return fetch(`${getBridgeOrigin()}/api/command`, {
      method: 'POST',
      headers: getBridgeHeaders(),
      body: JSON.stringify({ action: 'start_lyrics_resize', payload: { edge, mon: mon || null } }),
      signal: AbortSignal.timeout(800),
    })
      .then(res => res.json())
      .then(data => Boolean(data?.started))
      .catch(() => false);
  }

  public setLyricsPreset(preset: LyricsPresetSize, mon?: string): void {
    this.sendHttpCommand('set_lyrics_preset', { preset, mon: mon || null });
  }

  /** Move the lyrics overlay window by (deltaX, deltaY) pixels (Wayland/fallback). */
  public moveLyrics(deltaX: number, deltaY: number, mon?: string): void {
    this.sendHttpCommand('move_lyrics', {
      deltaX: Math.round(deltaX),
      deltaY: Math.round(deltaY),
      mon: mon || null,
    });
  }

  /** Resize the lyrics overlay window to (width × height) pixels (Wayland/fallback). */
  public resizeLyrics(width: number, height: number, x?: number, y?: number, mon?: string): void {
    this.sendHttpCommand('resize_lyrics', {
      width: Math.round(width),
      height: Math.round(height),
      ...(x !== undefined ? { x: Math.round(x) } : {}),
      ...(y !== undefined ? { y: Math.round(y) } : {}),
      mon: mon || null,
    });
  }

  /** Persist the current lyrics window position to disk. */
  public saveLyricsPos(): void {
    this.sendHttpCommand('save_lyrics_pos', {});
  }

  /** Snap the lyrics overlay back to its original full-screen geometry. */
  public snapLyricsFullscreen(mon?: string): void {
    this.sendHttpCommand('snap_lyrics_fullscreen', { mon: mon || null });
  }

  public openPreviewWindow(): void {
    this.sendHttpCommand('open_preview');
  }

  public quitApp(): void {
    this.sendHttpCommand('quit');
  }

  public async getUpdateStatus(): Promise<UpdateState | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/update/status`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.update) return data.update as UpdateState;
      }
    } catch {}
    return null;
  }

  public async checkForUpdates(): Promise<UpdateState | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/update/check`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        return (data?.update as UpdateState) || null;
      }
    } catch {}
    return null;
  }

  public async downloadUpdate(): Promise<UpdateState | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/update/download`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        return (data?.update as UpdateState) || null;
      }
    } catch {}
    return null;
  }

  public async installUpdate(): Promise<UpdateState | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/update/install`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        return (data?.update as UpdateState) || null;
      }
    } catch {}
    return null;
  }

  public async openReleasePage(url?: string): Promise<boolean> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/update/open-release`, {
        method: 'POST',
        headers: getBridgeHeaders(),
        body: JSON.stringify(url ? { url } : {}),
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const data = await res.json();
        return Boolean(data?.opened);
      }
    } catch {}
    return false;
  }

  public saveSyncOffset(syncOffsetMs: number, syncOffsetTrackKey: string): void {
    fetch(`${getBridgeOrigin()}/api/sync-offset`, {
      method: 'POST',
      headers: getBridgeHeaders(),
      body: JSON.stringify({ syncOffsetMs, syncOffsetTrackKey }),
      signal: AbortSignal.timeout(1000),
    }).catch(() => {});
  }

  public async getIslandPos(): Promise<{ x: number; y: number } | null> {
    try {
      const res = await fetch(`${getBridgeOrigin()}/api/island_pos`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.pos && typeof data.pos.x === 'number') {
          return data.pos;
        }
      }
    } catch {}
    return null;
  }

  public getTrack(): TrackState {
    return this.currentTrack;
  }

  public getLyrics(): LyricLine[] {
    return this.currentLyrics;
  }

  public getPalette(): ColorPalette {
    return this.currentPalette;
  }

  public setPalette(palette: ColorPalette): void {
    this.currentPalette = palette;
    this.sendHttpCommand('set_palette', palette);
  }

  public setIslandClip(x: number, y: number, width: number, height: number, radius: number): void {
    this.sendHttpCommand('set_island_clip', { x, y, width, height, radius });
  }

  public setIslandFocus(focused: boolean): void {
    this.sendHttpCommand('set_island_focus', { focused: Boolean(focused) });
  }

  public isSimulating(): boolean {
    return this.isSimulation;
  }

  public destroy(): void {
    this.destroyed = true;
    this.pollSeq += 1;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (this.tickRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.tickRafId);
      this.tickRafId = null;
    }
    if (this.pollTimerId !== null) {
      clearTimeout(this.pollTimerId);
      this.pollTimerId = null;
    }
    if (this.volumeTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.volumeTimerId);
      this.volumeTimerId = null;
    }
    if (this.beatChannel) {
      this.beatChannel.close();
      this.beatChannel = null;
    }
    this.trackListeners.clear();
    this.lyricsListeners.clear();
    this.spectrumListeners.clear();
    this.settingsListeners.clear();
    this.powerListeners.clear();
    this.backdropListeners.clear();
    this.screenBackdropListeners.clear();
    this.windowPosListeners.clear();
  }
}

export const ipcService = new AuraStageIPCService();
