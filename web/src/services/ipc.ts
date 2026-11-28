import { AudioSpectrum, ColorPalette, DisplayInfo, LyricLine, AuraStageMotionSettings, PowerState, TrackState } from '../types/aurastage';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from './demoData';
import { parseAndInterpolateLRC } from './interpolator';
import { shouldTickAnimation } from './overlayMode';

/**
 * AuraStage: IPC Client & Simulation Bridge
 * Communicates with the native aurastaged daemon / WebKit bridge,
 * with high-fidelity fallback to real-time audio simulation.
 */

declare global {
  interface Window {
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

export type TrackCallback = (track: TrackState) => void;
export type LyricsCallback = (lyrics: LyricLine[]) => void;
export type SpectrumCallback = (spectrum: AudioSpectrum) => void;
export type SettingsCallback = (settings: AuraStageMotionSettings) => void;
export type PowerStateCallback = (power: PowerState) => void;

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
  private tickTimerId: number | null = null;
  private pollTimerId: number | null = null;
  private lastTime = performance.now();
  private lastSpectrumTime = 0;
  private lastBeatFetchTime = 0;
  private liveBeatFrame: { bass: number; mid: number; treble: number; beat_env: number; amplitude: number; active_capture: boolean } | null = null;
  private beatFetchInFlight = false;

  private readonly viewParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('view')
      : null;
  private readonly isPreviewView = this.viewParam === 'preview';
  private readonly isIslandView = this.viewParam === 'island';

  constructor() {
    this.detectEnvironment();
    if (typeof window !== 'undefined') {
      (window as any).setPowerState = (next: Partial<PowerState>) => {
        this.applyPowerState({
          playing: next.playing ?? this.currentPowerState.playing,
          screenLocked: next.screenLocked ?? this.currentPowerState.screenLocked,
          awakeInhibited: next.awakeInhibited ?? this.currentPowerState.awakeInhibited,
        });
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => this.syncLoopActivity());
      }
    }
    this.syncLoopActivity();
    // Poll bridge cleanly for MPRIS updates (halts UI timer loops completely when paused/locked)
    this.pollTimerId = window.setInterval(() => this.pollLocalHttpBridge(), 1000);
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
  private lastSettingsJson = '';
  private lyricsOverlayActive = true;

  public setLyricsOverlayActive(active: boolean): void {
    this.lyricsOverlayActive = active;
    this.syncLoopActivity();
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
    try {
      const pausedOrDisabledLyrics =
        this.viewParam === 'lyrics' &&
        (!this.lyricsOverlayActive || this.currentPowerState.screenLocked || (!this.currentTrack.playing && !this.currentPowerState.playing));
      const url = this.isIslandView || pausedOrDisabledLyrics
        ? 'http://127.0.0.1:8765/api/state?lite=1'
        : 'http://127.0.0.1:8765/api/state';
      const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        const data = await res.json();
        if (data.track && (data.track.source === 'spotify_mpris' || data.track.artwork_url || data.track.title)) {
          this.isSimulation = false;

          const remotePos = Number(data.track.position) || 0;
          const remotePlaying = Boolean(data.track.playing);
          const metaChanged =
            this.currentTrack.title !== (data.track.title || this.currentTrack.title) ||
            this.currentTrack.artist !== (data.track.artist || this.currentTrack.artist) ||
            this.currentTrack.album !== (data.track.album || this.currentTrack.album) ||
            this.currentTrack.artwork_url !== (data.track.artwork_url || this.currentTrack.artwork_url) ||
            this.currentTrack.playing !== remotePlaying;

          this.currentTrack.title = data.track.title || this.currentTrack.title;
          this.currentTrack.artist = data.track.artist || this.currentTrack.artist;
          this.currentTrack.album = data.track.album || this.currentTrack.album;
          this.currentTrack.duration = Number(data.track.duration) || this.currentTrack.duration;
          this.currentTrack.artwork_url = data.track.artwork_url || this.currentTrack.artwork_url;
          this.currentTrack.source = data.track.source;
          this.currentTrack.playing = remotePlaying;

          // Phase-locked position tracking:
          // Snap immediately on pause/seek or when drift exceeds 250ms.
          // Otherwise gently pull local interpolated position toward Spotify's clock.
          const drift = Math.abs(this.currentTrack.position - remotePos);
          let posAdjusted = false;
          if (!remotePlaying || drift > 0.25) {
            posAdjusted = drift > 0.05;
            this.currentTrack.position = remotePos;
          } else if (drift > 0.03) {
            this.currentTrack.position += (remotePos - this.currentTrack.position) * 0.35;
            posAdjusted = true;
          }

          if (metaChanged || posAdjusted) {
            this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
          }

          if (!this.isIslandView) {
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
    const active =
      !lyricsMuted &&
      shouldTickAnimation({
        playing: this.currentTrack.playing,
        screenLocked: this.currentPowerState.screenLocked,
        documentHidden,
        isPreview: this.isPreviewView,
      });

    if (!active) {
      if (this.tickTimerId !== null) {
        window.clearInterval(this.tickTimerId);
        this.tickTimerId = null;
      }
      this.spectrumListeners.forEach(cb =>
        cb({ bass: 0, mid: 0, treble: 0, beat: false, energy: 0, bands: new Array(16).fill(0.0) })
      );
      return;
    }

    if (this.tickTimerId !== null) {
      return;
    }

    this.lastTime = performance.now();
    this.lastSpectrumTime = 0;
    const tickIntervalMs = this.isIslandView ? 66 : 33;
    const spectrumIntervalMs = this.isIslandView ? 80 : 33;

    const tick = () => {
      const now = performance.now();
      const deltaSec = Math.min(0.25, (now - this.lastTime) / 1000);
      this.lastTime = now;

      const hidden = typeof document !== 'undefined' && document.hidden;
      if (!shouldTickAnimation({
        playing: this.currentTrack.playing,
        screenLocked: this.currentPowerState.screenLocked,
        documentHidden: hidden,
        isPreview: this.isPreviewView,
      })) {
        this.syncLoopActivity();
        return;
      }

      this.currentTrack.position += deltaSec;
      if (this.currentTrack.duration > 0 && this.currentTrack.position > this.currentTrack.duration) {
        this.currentTrack.position = this.isSimulation ? 0 : this.currentTrack.duration;
      }
      const snapshot = { ...this.currentTrack };
      this.trackListeners.forEach(cb => cb(snapshot));

      if (now - this.lastSpectrumTime >= spectrumIntervalMs) {
        this.lastSpectrumTime = now;
        if (!this.isIslandView && !this.isSimulation && !this.beatFetchInFlight && now - this.lastBeatFetchTime >= 66) {
          this.lastBeatFetchTime = now;
          this.beatFetchInFlight = true;
          fetch('http://127.0.0.1:8765/api/beat', { method: 'GET', signal: AbortSignal.timeout(400) })
            .then(r => (r.ok ? r.json() : null))
            .then(res => {
              if (res && res.beat && typeof res.beat === 'object') {
                this.liveBeatFrame = res.beat;
              }
            })
            .catch(() => {})
            .finally(() => {
              this.beatFetchInFlight = false;
            });
        }

        const spectrum = generateSyntheticSpectrum(this.currentTrack.position);
        const lb = this.liveBeatFrame;
        if (lb && lb.active_capture) {
          const bassVal = Math.max(lb.beat_env || 0, lb.bass || 0);
          spectrum.bass = bassVal;
          spectrum.mid = lb.mid || spectrum.mid;
          spectrum.treble = lb.treble || spectrum.treble;
          spectrum.energy = lb.amplitude || bassVal;
          spectrum.beat = (lb.beat_env || 0) > 0.45;
        }
        this.spectrumListeners.forEach(cb => cb(spectrum));
      }
    };

    this.tickTimerId = window.setInterval(tick, tickIntervalMs);
  }

  public onPowerStateChange(cb: PowerStateCallback): () => void {
    this.powerListeners.add(cb);
    cb({ ...this.currentPowerState });
    return () => this.powerListeners.delete(cb);
  }

  public async getDisplays(): Promise<DisplayInfo[]> {
    try {
      const res = await fetch('http://127.0.0.1:8765/api/displays', {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.displays)) return data.displays;
      }
    } catch {}
    return [];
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
    fetch('http://127.0.0.1:8765/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload }),
    }).catch(() => {});
  }

  public playPause(): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('play_pause');
    } else {
      this.currentTrack.playing = !this.currentTrack.playing;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
      this.syncLoopActivity();
    }
    this.sendHttpCommand('play_pause');
  }

  public nextTrack(): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('next');
    } else {
      this.currentTrack.position = 0;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    }
    this.sendHttpCommand('next');
  }

  public previousTrack(): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('previous');
    } else {
      this.currentTrack.position = 0;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    }
    this.sendHttpCommand('previous');
  }

  public seek(positionSeconds: number): void {
    const clamped = Math.max(0, Math.min(positionSeconds, this.currentTrack.duration));
    if (window.auraBridge) {
      window.auraBridge.sendCommand('seek', clamped.toString());
    } else {
      this.currentTrack.position = clamped;
      this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));
    }
    this.sendHttpCommand('seek', clamped);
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
    }
    this.sendHttpCommand('save_settings', settings);
  }

  public setWindowLevel(level: 'below' | 'normal'): void {
    if (window.auraBridge) {
      window.auraBridge.sendCommand('set_window_level', level);
    }
    this.sendHttpCommand('set_window_level', level);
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

  public async getIslandPos(): Promise<{ x: number; y: number } | null> {
    try {
      const res = await fetch('http://127.0.0.1:8765/api/island_pos', {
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

  public isSimulating(): boolean {
    return this.isSimulation;
  }

  public destroy(): void {
    if (this.tickTimerId !== null) {
      clearInterval(this.tickTimerId);
      this.tickTimerId = null;
    }
    if (this.pollTimerId !== null) {
      clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    this.trackListeners.clear();
    this.lyricsListeners.clear();
    this.spectrumListeners.clear();
    this.settingsListeners.clear();
    this.powerListeners.clear();
  }
}

export const ipcService = new AuraStageIPCService();
