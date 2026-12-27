import type { LyricLine, LyricStyle } from '../types/aurastage';

export type IslandTabId = 'player' | 'lyrics' | 'stage' | 'weather';
export type IslandPresentation = 'compact' | 'peek' | 'expanded';

/**
 * Isle spring physics parameters (stiffness 155, damping 18 -> ~3.5% overshoot, settled ~0.57s).
 * CSS approximation matches `docs/product-spec.md` in zickrian/isle.
 */
export const ISLE_SPRING_EASING = 'cubic-bezier(0.22, 1.12, 0.36, 1)';
export const ISLE_SPRING_DURATION_MS = 380;
export const ISLE_HOVER_OPEN_DELAY_MS = 95;
export const ISLE_LEAVE_CLOSE_DELAY_MS = 280;
export const ISLE_PEEK_DURATION_MS = 3200;

export const ISLAND_STYLE_LABELS: Record<LyricStyle, string> = {
  big_words: 'Big Words',
  lines: 'Lines',
  lens: 'Fisheye',
  stars: 'Stars',
  terminal: 'Codestyle',
  ship: 'Ship',
  flow: 'Ship',
  visual: 'Visual',
  branches: 'Branches',
  web: 'Web',
  constellation: 'Cosmos',
  bubble: 'Messages',
  glyphs: 'Glyphs',
};

export interface IslandClockDisplay {
  time: string;
  dateLabel: string;
}

export function formatIslandClock(date: Date = new Date()): IslandClockDisplay {
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  const weekday = date.toLocaleDateString(undefined, { weekday: 'short' });
  const day = date.getDate();
  return {
    time: `${hours}:${mins}`,
    dateLabel: `${weekday} ${day}`,
  };
}

export function formatTrackClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildIslandTrackKey(title?: string, artist?: string): string {
  const t = (title || '').trim();
  const a = (artist || '').trim();
  if (!t && !a) return '';
  return `${t}::${a}`;
}

export function shouldTriggerTrackPeek(
  prevTrackKey: string,
  nextTrackKey: string,
  isPlaying: boolean,
  isExpanded: boolean,
): boolean {
  if (!isPlaying || isExpanded) return false;
  if (!nextTrackKey || !prevTrackKey) return false;
  return prevTrackKey !== nextTrackKey;
}

export function resolveIslandTabs(weatherEnabled: boolean): IslandTabId[] {
  return weatherEnabled
    ? ['player', 'lyrics', 'stage', 'weather']
    : ['player', 'lyrics', 'stage'];
}

export function stepIslandTab(
  current: IslandTabId,
  direction: -1 | 1,
  weatherEnabled: boolean,
): IslandTabId {
  const tabs = resolveIslandTabs(weatherEnabled);
  const idx = tabs.indexOf(current);
  const start = idx >= 0 ? idx : 0;
  const nextIdx = (start + direction + tabs.length) % tabs.length;
  return tabs[nextIdx];
}

export function findActiveLyricIndex(lines: LyricLine[], currentTimeMs: number): number {
  if (!Array.isArray(lines) || lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timestamp_ms <= currentTimeMs + 70) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
