import type { LyricLine, LyricStyle, NotchClockFormat, NotchGamingMode } from '../types/aurastage';

export type IslandTabId =
  | 'overview'
  | 'player'
  | 'lyrics'
  | 'stage'
  | 'timer'
  | 'todos'
  | 'notes'
  | 'clipboard'
  | 'shelf'
  | 'ask'
  | 'convert'
  | 'weather'
  | 'system'
  | 'discord'
  | 'trading'
  | 'agents'
  | 'vault';

export type IslandPresentation = 'compact' | 'peek' | 'expanded';

export interface NotchToolMeta {
  id: IslandTabId;
  label: string;
  shortLabel: string;
  category: 'core' | 'productivity' | 'system' | 'services' | 'security';
}

export const NOTCH_TOOL_REGISTRY: NotchToolMeta[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', category: 'core' },
  { id: 'player', label: 'Now Playing', shortLabel: 'Music', category: 'core' },
  { id: 'lyrics', label: 'Synced Lyrics', shortLabel: 'Lyrics', category: 'core' },
  { id: 'stage', label: 'Stage Controls', shortLabel: 'Stage', category: 'core' },
  { id: 'timer', label: 'Timer', shortLabel: 'Timer', category: 'productivity' },
  { id: 'todos', label: 'To-Dos', shortLabel: 'To-Dos', category: 'productivity' },
  { id: 'notes', label: 'Notes', shortLabel: 'Notes', category: 'productivity' },
  { id: 'clipboard', label: 'Clipboard', shortLabel: 'Clip', category: 'system' },
  { id: 'shelf', label: 'File Shelf', shortLabel: 'Shelf', category: 'system' },
  { id: 'ask', label: 'Ask AI', shortLabel: 'Ask', category: 'services' },
  { id: 'convert', label: 'Converter', shortLabel: 'Convert', category: 'productivity' },
  { id: 'weather', label: 'Weather', shortLabel: 'Weather', category: 'services' },
  { id: 'system', label: 'Hardware', shortLabel: 'Stats', category: 'system' },
  { id: 'discord', label: 'Discord Voice', shortLabel: 'Discord', category: 'services' },
  { id: 'trading', label: 'Portfolio', shortLabel: 'Stocks', category: 'services' },
  { id: 'agents', label: 'AI Agents', shortLabel: 'Agents', category: 'services' },
  { id: 'vault', label: 'Vault', shortLabel: 'Vault', category: 'security' },
];

export const DEFAULT_NOTCH_TOOLS_ORDER: IslandTabId[] = NOTCH_TOOL_REGISTRY.map(t => t.id);

const VALID_TOOL_IDS = new Set<string>(DEFAULT_NOTCH_TOOLS_ORDER);

export function getNotchToolMeta(id: IslandTabId): NotchToolMeta {
  return NOTCH_TOOL_REGISTRY.find(t => t.id === id) || NOTCH_TOOL_REGISTRY[1];
}

export function resolveNotchTools(
  order?: string[],
  enabled?: string[],
  weatherEnabled = true,
): IslandTabId[] {
  const ordered: IslandTabId[] = [];
  if (Array.isArray(order)) {
    for (const raw of order) {
      const id = raw === 'usage' ? 'agents' : raw;
      if (VALID_TOOL_IDS.has(id) && !ordered.includes(id as IslandTabId)) {
        ordered.push(id as IslandTabId);
      }
    }
  }
  for (const id of DEFAULT_NOTCH_TOOLS_ORDER) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  const enabledSet =
    Array.isArray(enabled) && enabled.length > 0
      ? new Set(enabled.map(id => (id === 'usage' ? 'agents' : id)).filter(id => VALID_TOOL_IDS.has(id)))
      : new Set<string>(DEFAULT_NOTCH_TOOLS_ORDER);

  const filtered = ordered.filter(id => {
    if (id === 'weather' && !weatherEnabled) return false;
    return enabledSet.has(id);
  });
  return filtered.length > 0 ? filtered : ['player'];
}

export function stepNotchTool(
  current: IslandTabId,
  direction: -1 | 1,
  tools: IslandTabId[],
): IslandTabId {
  if (!tools.length) return current;
  const idx = tools.indexOf(current);
  const start = idx >= 0 ? idx : 0;
  return tools[(start + direction + tools.length) % tools.length];
}

export type ClosedLiveActivityKind = 'gaming' | 'timer' | 'discord' | 'media' | 'idle';

export interface ClosedLiveActivityInput {
  gamingMode?: NotchGamingMode;
  fullscreen?: boolean;
  timerActive?: boolean;
  timerFinished?: boolean;
  discordInCall?: boolean;
  isPlaying?: boolean;
}

export function resolveClosedLiveActivity(input: ClosedLiveActivityInput): ClosedLiveActivityKind {
  const gm = input.gamingMode || 'off';
  if (gm === 'always' || (gm === 'fullscreen' && input.fullscreen)) {
    return 'gaming';
  }
  if (input.timerActive || input.timerFinished) {
    return 'timer';
  }
  if (input.discordInCall) {
    return 'discord';
  }
  if (input.isPlaying) {
    return 'media';
  }
  return 'idle';
}

/**
 * Isle spring physics parameters (stiffness 155, damping 18 -> ~3.5% overshoot, settled ~0.57s).
 * CSS approximation matches `docs/product-spec.md` in zickrian/isle.
 */
export const ISLE_SPRING_EASING = 'cubic-bezier(0.22, 1.05, 0.36, 1)';
export const ISLE_SPRING_DURATION_MS = 340;
export const ISLE_EXPAND_EASING = 'cubic-bezier(0.22, 1.05, 0.36, 1)';
export const ISLE_EXPAND_DURATION_MS = 340;
export const ISLE_COLLAPSE_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const ISLE_COLLAPSE_DURATION_MS = 280;
export const ISLE_HOVER_OPEN_DELAY_MS = 95;
export const ISLE_LEAVE_CLOSE_DELAY_MS = 340;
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

export function formatIslandClock(date: Date = new Date(), format: NotchClockFormat = '24h'): IslandClockDisplay {
  const rawHours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const time =
    format === '12h'
      ? `${rawHours % 12 || 12}:${mins} ${rawHours >= 12 ? 'PM' : 'AM'}`
      : `${String(rawHours).padStart(2, '0')}:${mins}`;
  const weekday = date.toLocaleDateString(undefined, { weekday: 'short' });
  const day = date.getDate();
  return {
    time,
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
    if (lines[i].timestamp_ms <= currentTimeMs + 50) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
