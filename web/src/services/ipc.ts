import { AudioSpectrum, ColorPalette, LyricLine, AuraStageMotionSettings, TrackState } from '../types/aurastage';
import { DEMO_LYRICS, DEMO_PALETTE, DEMO_TRACK, generateSyntheticSpectrum } from './demoData';
import { parseAndInterpolateLRC } from './interpolator';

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

class AuraStageIPCService {
  private currentTrack: TrackState = { ...DEMO_TRACK };
  private currentLyrics: LyricLine[] = DEMO_LYRICS;
  private currentPalette: ColorPalette = DEMO_PALETTE;
  private isSimulation = true;
  private trackListeners: Set<TrackCallback> = new Set();
  private lyricsListeners: Set<LyricsCallback> = new Set();
  private spectrumListeners: Set<SpectrumCallback> = new Set();
  private settingsListeners: Set<SettingsCallback> = new Set();
  private animFrameId: number | null = null;
  private lastTime = performance.now();

  constructor() {
    this.detectEnvironment();
    this.startLoop();
    // Poll bridge every 1000ms for live Spotify updates
    setInterval(() => this.pollLocalHttpBridge(), 1000);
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

  private async pollLocalHttpBridge(): Promise<void> {
    try {
      const res = await fetch('http://127.0.0.1:8765/api/state', { method: 'GET', signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        const data = await res.json();
        if (data.track && (data.track.source === 'spotify_mpris' || data.track.artwork_url || data.track.title)) {
          this.isSimulation = false;

          const remotePos = Number(data.track.position) || 0;
          const remotePlaying = Boolean(data.track.playing);

          this.currentTrack.title = data.track.title || this.currentTrack.title;
          this.currentTrack.artist = data.track.artist || this.currentTrack.artist;
          this.currentTrack.album = data.track.album || this.currentTrack.album;
          this.currentTrack.duration = Number(data.track.duration) || this.currentTrack.duration;
          this.currentTrack.artwork_url = data.track.artwork_url || this.currentTrack.artwork_url;
          this.currentTrack.source = data.track.source;
          this.currentTrack.playing = remotePlaying;

          // Phase-locked position tracking:
          // Snap immediately on pause/seek or when drift exceeds 250ms.
          // Otherwise gently pull local 60fps interpolated position toward Spotify's clock.
          const drift = Math.abs(this.currentTrack.position - remotePos);
          if (!remotePlaying || drift > 0.25) {
            this.currentTrack.position = remotePos;
          } else if (drift > 0.03) {
            this.currentTrack.position += (remotePos - this.currentTrack.position) * 0.35;
          }

          this.trackListeners.forEach(cb => cb({ ...this.currentTrack }));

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

          if (data.settings && typeof data.settings === 'object') {
            this.settingsListeners.forEach(cb => cb(data.settings));
          }
        }
      }
    } catch {
      // Daemon HTTP bridge not running; remain in graceful simulation mode
    }
  }

  private updateTrackState(track: TrackState): void {
    this.currentTrack = { ...track };
    this.trackListeners.forEach(cb => cb(this.currentTrack));
  }

  public updateLyrics(lrcText: string, wordsyncLines?: LyricLine[]): void {
    const interpolated = parseAndInterpolateLRC(lrcText, this.currentTrack.duration, wordsyncLines);
    this.currentLyrics = interpolated.length > 0 ? interpolated : DEMO_LYRICS;
    this.lyricsListeners.forEach(cb => cb(this.currentLyrics));
  }

  public updateLyricsFromLrc(lrcText: string): void {
    this.updateLyrics(lrcText);
  }

  private startLoop(): void {
    let spectrumFrameCount = 0;
    let lastNotifiedPos = -1;

    const tick = (now: number) => {
      const deltaSec = (now - this.lastTime) / 1000;
      this.lastTime = now;

      // Advance continuously at 60fps whenever playing (both live Spotify and simulation)
      if (this.currentTrack.playing) {
        this.currentTrack.position += deltaSec;
        if (this.currentTrack.duration > 0 && this.currentTrack.position > this.currentTrack.duration) {
          if (this.isSimulation) {
            this.currentTrack.position = 0;
          } else {
            this.currentTrack.position = this.currentTrack.duration;
          }
        }
        // Only notify when position has changed by at least ~16ms worth to reduce re-renders
        const posDiff = Math.abs(this.currentTrack.position - lastNotifiedPos);
        if (posDiff > 0.016) {
          lastNotifiedPos = this.currentTrack.position;
          const snapshot = { ...this.currentTrack };
          this.trackListeners.forEach(cb => cb(snapshot));
        }
      }

      // Throttle spectrum dispatch to ~30fps (every other frame) to halve React re-render load
      spectrumFrameCount++;
      if (spectrumFrameCount % 2 === 0) {
        const spectrum = generateSyntheticSpectrum(this.currentTrack.position);
        this.spectrumListeners.forEach(cb => cb(spectrum));
      }

      this.animFrameId = requestAnimationFrame(tick);
    };

    this.animFrameId = requestAnimationFrame(tick);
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
  }

  public isSimulating(): boolean {
    return this.isSimulation;
  }

  public destroy(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    this.trackListeners.clear();
    this.lyricsListeners.clear();
    this.spectrumListeners.clear();
    this.settingsListeners.clear();
  }
}

export const ipcService = new AuraStageIPCService();
