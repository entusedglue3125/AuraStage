import { ColorPalette, AuraStageMotionSettings } from '../types/aurastage';
import type { KaraokeStatus } from './notchApi';

/**
 * AuraStage: Zero-Latency Cross-Window Motion Synchronization Service
 * 
 * Synchronizes AuraStageMotionSettings and ColorPalette between independent GTK/WebKit windows:
 * - Window 1: Dynamic Floating Island (view=island)
 * - Window 2: Desktop Wallpaper Background Stage (view=background)
 * 
 * Uses BroadcastChannel('aurastage_motion_channel') for < 1ms in-memory IPC dispatch,
 * backed by localStorage for zero-flash initial state restoration across sessions and reloads.
 */

export const MOTION_CHANNEL_NAME = 'aurastage_motion_channel';
export const SETTINGS_STORAGE_KEY = 'aurastage_motion_settings';
export const PALETTE_STORAGE_KEY = 'aurastage_motion_palette';
export const KARAOKE_STORAGE_KEY = 'aurastage_karaoke_status';

export type SyncMessageType =
  | 'SETTINGS_UPDATE'
  | 'PALETTE_UPDATE'
  | 'WINDOW_RESIZE_REQUEST'
  | 'ISLAND_MODE_UPDATE'
  | 'ISLAND_TAB_UPDATE'
  | 'LYRICS_EDIT_MODE_UPDATE'
  | 'KARAOKE_STATUS_UPDATE';

export interface SyncMessage<T = unknown> {
  type: SyncMessageType;
  payload: T;
  timestamp: number;
  senderId: string;
}

type SettingsListener = (settings: AuraStageMotionSettings) => void;
type PaletteListener = (palette: ColorPalette) => void;
type IslandModeListener = (mode: 'compact' | 'expanded' | 'settings') => void;
type IslandTabListener = (tab: 'player' | 'lyrics' | 'stage' | 'weather') => void;
type LyricsEditModeListener = (enabled: boolean) => void;
type KaraokeListener = (status: KaraokeStatus) => void;

class MotionSyncService {
  private channel: BroadcastChannel | null = null;
  private clientId: string = Math.random().toString(36).substring(2, 9);
  private settingsListeners: Set<SettingsListener> = new Set();
  private paletteListeners: Set<PaletteListener> = new Set();
  private islandModeListeners: Set<IslandModeListener> = new Set();
  private islandTabListeners: Set<IslandTabListener> = new Set();
  private lyricsEditListeners: Set<LyricsEditModeListener> = new Set();
  private karaokeListeners: Set<KaraokeListener> = new Set();

  constructor() {
    this.initChannel();
    this.initStorageFallback();
  }

  private initChannel(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }

    try {
      this.channel = new BroadcastChannel(MOTION_CHANNEL_NAME);
      this.channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        const msg = event.data;
        if (!msg || msg.senderId === this.clientId) return;

        if (msg.type === 'SETTINGS_UPDATE' && msg.payload) {
          const settings = msg.payload as AuraStageMotionSettings;
          this.settingsListeners.forEach(cb => {
            try {
              cb(settings);
            } catch (err) {
              console.error('[MotionSync] Error in settings listener:', err);
            }
          });
        } else if (msg.type === 'PALETTE_UPDATE' && msg.payload) {
          const palette = msg.payload as ColorPalette;
          this.paletteListeners.forEach(cb => {
            try {
              cb(palette);
            } catch (err) {
              console.error('[MotionSync] Error in palette listener:', err);
            }
          });
        } else if (msg.type === 'ISLAND_MODE_UPDATE' && msg.payload) {
          const mode = msg.payload as 'compact' | 'expanded' | 'settings';
          this.islandModeListeners.forEach(cb => {
            try {
              cb(mode);
            } catch (err) {
              console.error('[MotionSync] Error in island mode listener:', err);
            }
          });
        } else if (msg.type === 'ISLAND_TAB_UPDATE' && msg.payload) {
          const tab = msg.payload as 'player' | 'lyrics' | 'stage' | 'weather';
          this.islandTabListeners.forEach(cb => {
            try {
              cb(tab);
            } catch (err) {
              console.error('[MotionSync] Error in island tab listener:', err);
            }
          });
        } else if (msg.type === 'LYRICS_EDIT_MODE_UPDATE') {
          const enabled = Boolean(msg.payload);
          this.lyricsEditListeners.forEach(cb => {
            try {
              cb(enabled);
            } catch (err) {
              console.error('[MotionSync] Error in lyrics edit listener:', err);
            }
          });
        } else if (msg.type === 'KARAOKE_STATUS_UPDATE' && msg.payload) {
          const ks = msg.payload as KaraokeStatus;
          this.karaokeListeners.forEach(cb => {
            try {
              cb(ks);
            } catch (err) {
              console.error('[MotionSync] Error in karaoke listener:', err);
            }
          });
        }
      };
    } catch (e) {
      console.warn('[MotionSync] BroadcastChannel unavailable, using storage fallback:', e);
    }
  }

  private initStorageFallback(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('storage', (e: StorageEvent) => {
      if (e.key === SETTINGS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as AuraStageMotionSettings;
          this.settingsListeners.forEach(cb => cb(parsed));
        } catch {}
      } else if (e.key === PALETTE_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as ColorPalette;
          this.paletteListeners.forEach(cb => cb(parsed));
        } catch {}
      }
    });
  }

  /**
   * Broadcast settings update to all other open windows in < 1ms.
   * Also commits to localStorage for persistent state across restarts.
   */
  public broadcastSettings(settings: AuraStageMotionSettings): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {}

    if (this.channel) {
      const msg: SyncMessage<AuraStageMotionSettings> = {
        type: 'SETTINGS_UPDATE',
        payload: settings,
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  /**
   * Broadcast color palette update to all windows.
   */
  public broadcastPalette(palette: ColorPalette): void {
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(palette));
    } catch {}

    if (this.channel) {
      const msg: SyncMessage<ColorPalette> = {
        type: 'PALETTE_UPDATE',
        payload: palette,
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  /**
   * Subscribe to real-time settings changes from any window.
   */
  public onSettingsChange(cb: SettingsListener): () => void {
    this.settingsListeners.add(cb);
    return () => this.settingsListeners.delete(cb);
  }

  /**
   * Subscribe to real-time palette changes from any window.
   */
  public onPaletteChange(cb: PaletteListener): () => void {
    this.paletteListeners.add(cb);
    return () => this.paletteListeners.delete(cb);
  }

  /**
   * Retrieve cached settings immediately on window mount to prevent UI flashing.
   */
  public getStoredSettings(): AuraStageMotionSettings | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  /**
   * Retrieve cached palette immediately on window mount.
   */
  public getStoredPalette(): ColorPalette | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  /**
   * Broadcast island mode change ('compact' | 'expanded' | 'settings') across windows.
   */
  public broadcastIslandMode(mode: 'compact' | 'expanded' | 'settings'): void {
    if (this.channel) {
      const msg: SyncMessage<'compact' | 'expanded' | 'settings'> = {
        type: 'ISLAND_MODE_UPDATE',
        payload: mode,
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  /**
   * Broadcast island tab change ('player' | 'weather') across windows.
   */
  public broadcastIslandTab(tab: 'player' | 'lyrics' | 'stage' | 'weather'): void {
    if (this.channel) {
      const msg: SyncMessage<'player' | 'lyrics' | 'stage' | 'weather'> = {
        type: 'ISLAND_TAB_UPDATE',
        payload: tab,
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  /**
   * Subscribe to real-time island mode updates.
   */
  public onIslandModeChange(cb: IslandModeListener): () => void {
    this.islandModeListeners.add(cb);
    return () => this.islandModeListeners.delete(cb);
  }

  /**
   * Subscribe to real-time island tab updates.
   */
  public onIslandTabChange(cb: IslandTabListener): () => void {
    this.islandTabListeners.add(cb);
    return () => this.islandTabListeners.delete(cb);
  }

  public broadcastLyricsEditMode(enabled: boolean): void {
    if (this.channel) {
      const msg: SyncMessage<boolean> = {
        type: 'LYRICS_EDIT_MODE_UPDATE',
        payload: Boolean(enabled),
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  public onLyricsEditModeChange(cb: LyricsEditModeListener): () => void {
    this.lyricsEditListeners.add(cb);
    return () => this.lyricsEditListeners.delete(cb);
  }

  public broadcastKaraoke(status: KaraokeStatus): void {
    try {
      sessionStorage.setItem(KARAOKE_STORAGE_KEY, JSON.stringify(status));
    } catch {}
    if (this.channel) {
      const msg: SyncMessage<KaraokeStatus> = {
        type: 'KARAOKE_STATUS_UPDATE',
        payload: status,
        timestamp: performance.now(),
        senderId: this.clientId,
      };
      this.channel.postMessage(msg);
    }
  }

  public onKaraokeChange(cb: KaraokeListener): () => void {
    this.karaokeListeners.add(cb);
    return () => this.karaokeListeners.delete(cb);
  }

  public destroy(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this.settingsListeners.clear();
    this.paletteListeners.clear();
    this.islandModeListeners.clear();
    this.islandTabListeners.clear();
    this.lyricsEditListeners.clear();
    this.karaokeListeners.clear();
  }
}

export const motionSync = new MotionSyncService();
