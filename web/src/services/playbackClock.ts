/**
 * Monotonic VSync Playback Clock
 *
 * Advances playback time strictly monotonically on every animation frame while playing,
 * ignoring tiny MPRIS jitter (<= 80ms), softly converging moderate drift (> 80ms),
 * and snapping immediately on explicit seeks, pauses, or track changes.
 */

export const DEFAULT_DRIFT_DEADBAND_MS = 80;
export const DEFAULT_HARD_SNAP_MS = 600;
export const MAX_TICK_DELTA_MS = 100;

export interface PlaybackClockOptions {
  trackKey?: string;
  positionMs?: number;
  durationMs?: number;
  playing?: boolean;
  loop?: boolean;
}

export interface RemoteClockSnapshot {
  trackKey?: string;
  positionMs: number;
  durationMs?: number;
  playing: boolean;
}

export class PlaybackClock {
  private trackKey: string;
  private positionMs: number;
  private durationMs: number;
  private playing: boolean;
  private loop: boolean;
  private pendingDriftMs = 0;

  constructor(opts: PlaybackClockOptions = {}) {
    this.trackKey = opts.trackKey ?? '';
    this.positionMs = Math.max(0, Number(opts.positionMs) || 0);
    this.durationMs = Math.max(0, Number(opts.durationMs) || 0);
    this.playing = Boolean(opts.playing);
    this.loop = Boolean(opts.loop);
  }

  public setPlaying(playing: boolean): void {
    this.playing = Boolean(playing);
    if (!this.playing) {
      this.pendingDriftMs = 0;
    }
  }

  public setLoop(loop: boolean): void {
    this.loop = Boolean(loop);
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getPositionMs(): number {
    return this.positionMs;
  }

  public getDurationMs(): number {
    return this.durationMs;
  }

  public seek(targetMs: number): void {
    const raw = Math.max(0, Number(targetMs) || 0);
    this.positionMs = this.durationMs > 0 ? Math.min(this.durationMs, raw) : raw;
    this.pendingDriftMs = 0;
  }

  /**
   * Advance clock by elapsed frame time (ms). Does nothing while paused
   * and clamps dropped-frame hitches to MAX_TICK_DELTA_MS.
   */
  public tick(deltaMs: number): number {
    if (!this.playing || !Number.isFinite(deltaMs) || deltaMs <= 0) {
      return this.positionMs;
    }
    const clampedDt = Math.min(MAX_TICK_DELTA_MS, deltaMs);
    let stepMs = clampedDt;
    if (Math.abs(this.pendingDriftMs) > 0.5) {
      const maxSlew = clampedDt * 0.45;
      const correction =
        this.pendingDriftMs > 0
          ? Math.min(this.pendingDriftMs, maxSlew)
          : Math.max(this.pendingDriftMs, -maxSlew);
      stepMs = Math.max(0, clampedDt + correction);
      this.pendingDriftMs -= correction;
      if (Math.abs(this.pendingDriftMs) <= 0.5) {
        this.pendingDriftMs = 0;
      }
    }

    let next = this.positionMs + stepMs;

    if (this.durationMs > 0) {
      if (this.loop) {
        next = next % this.durationMs;
      } else {
        next = Math.min(this.durationMs, next);
      }
    }
    this.positionMs = next;
    return this.positionMs;
  }

  /**
   * Reconcile against authoritative MPRIS2 ground-truth poll.
   * Returns true if local position changed.
   */
  public reconcileRemote(snapshot: RemoteClockSnapshot): boolean {
    const remotePos = Math.max(0, Number(snapshot.positionMs) || 0);
    const nextDuration = Math.max(0, Number(snapshot.durationMs ?? this.durationMs) || 0);
    const nextKey = snapshot.trackKey ?? this.trackKey;
    const trackChanged = nextKey !== this.trackKey && nextKey !== '';
    const wasPlaying = this.playing;

    this.durationMs = nextDuration;
    this.playing = Boolean(snapshot.playing);

    if (trackChanged) {
      this.trackKey = nextKey;
      this.positionMs = nextDuration > 0 ? Math.min(nextDuration, remotePos) : remotePos;
      this.pendingDriftMs = 0;
      return true;
    }
    if (!this.trackKey && nextKey) {
      this.trackKey = nextKey;
    }

    const delta = remotePos - this.positionMs;
    const absDrift = Math.abs(delta);

    // Paused (or transitioning pause/play with larger skew) or large seek -> hard snap
    if (!this.playing || !wasPlaying || absDrift > DEFAULT_HARD_SNAP_MS) {
      const snapped = nextDuration > 0 ? Math.min(nextDuration, remotePos) : remotePos;
      const changed = Math.abs(snapped - this.positionMs) > 0.5;
      this.positionMs = snapped;
      this.pendingDriftMs = 0;
      return changed;
    }

    // Deadband <= 80ms: trust local VSync monotonic clock cleanly (zero D-Bus jitter)
    if (absDrift <= DEFAULT_DRIFT_DEADBAND_MS) {
      this.pendingDriftMs = 0;
      return false;
    }

    // Moderate positive drift (80ms < delta <= 600ms): responsive blend + smooth rate slew
    if (delta > 0) {
      const immediate = delta * 0.35;
      let adjusted = this.positionMs + immediate;
      if (nextDuration > 0) {
        adjusted = Math.max(0, Math.min(nextDuration, adjusted));
      }
      this.pendingDriftMs = delta - (adjusted - this.positionMs);
      this.positionMs = adjusted;
      return true;
    }

    // Moderate negative drift (-600ms <= delta < -80ms): never jump backwards across a word boundary;
    // softly decelerate via tick() until synchronized.
    this.pendingDriftMs = delta;
    return false;
  }
}
