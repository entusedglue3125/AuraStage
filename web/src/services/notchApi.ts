import { getBridgeHeaders, getBridgeOrigin } from './ipc';

export interface SystemStats {
  cpuName: string;
  cpuPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPct: number;
  gpu: { name: string; utilPct: number; vramUsedMb: number; vramTotalMb: number; tempC: number | null } | null;
  pingMs: number | null;
  fps: number | null;
  fullscreen: boolean;
  history: Array<{ t: number; cpu: number; ram: number; gpu: number; ping: number | null }>;
}

export interface PrivacyStatus {
  mic: boolean;
  camera: boolean;
  screen: boolean;
}

export interface FocusState {
  supported: boolean;
  active: boolean;
  kind: string;
}

export interface VolumeState {
  supported: boolean;
  level: number;
  muted: boolean;
}

export interface MixerApp {
  id: string;
  name: string;
  level: number;
  muted: boolean;
  active: boolean;
}

export interface KaraokeInstallState {
  status: 'idle' | 'installing' | 'ready' | 'error';
  progressPct: number;
  message: string;
}

export interface KaraokeStatus {
  supported: boolean;
  enabled: boolean;
  engine: 'ai';
  activeEngine: 'ai';
  profile?: 'cpu' | 'gpu';
  vocalLevel: number;
  targetScope: 'active_player' | 'all_media';
  latencyMs: number;
  warmingUp?: boolean;
  routedStreams: Array<{ id: number; name: string }>;
  targetSink: string;
  aiInstalled: boolean;
  cpuInstalled?: boolean;
  gpuInstalled?: boolean;
  gpuAvailable?: boolean;
  memoryMb?: number | null;
  peakMemoryMb?: number | null;
  aiProvider: string | null;
  installState: KaraokeInstallState;
  fallbackReason: string | null;
  error: string | null;
}

export interface ClipboardItem {
  id: string;
  kind: 'text' | 'link' | 'image' | 'files';
  content: string;
  preview: string;
  size: number;
  createdAt: number;
}

export interface ShelfItem {
  id: string;
  name: string;
  path: string;
  kind: 'image' | 'audio' | 'video' | 'table' | 'document' | 'other';
  size: number;
  preview: string | null;
  addedAt: number;
}

export interface ConvertCapabilities {
  pillow: boolean;
  openpyxl: boolean;
  ffmpeg: boolean;
  targets: Record<string, string[]>;
}

export interface VaultStatus {
  available: boolean;
  initialized: boolean;
  unlocked: boolean;
  lockedUntilMs: number;
  failedAttempts: number;
  requirePinPasswords: boolean;
  requirePinTotp: boolean;
  passwordCount: number;
  totpCount: number;
}

export interface VaultPasswordMeta {
  id: string;
  name: string;
  username: string;
  updatedAt: number;
}

export interface VaultTotpItem {
  id: string;
  label: string;
  issuer: string;
  code: string;
  remaining: number;
  period: number;
}

export type AskProvider = 'openai' | 'anthropic' | 'openrouter' | 'gemini' | 'ollama' | 'custom';

export interface AskConfig {
  provider: AskProvider;
  model: string;
  baseUrl: string;
  effort: 'low' | 'medium' | 'high';
  hasKeys: Record<AskProvider, boolean>;
}

export type AgentStatus = 'running' | 'working' | 'idle' | 'waiting' | 'done' | 'error';

export interface RunningAgent {
  id: string;
  agent: string;
  name: string;
  status: AgentStatus;
  summary: string;
  pid: number | null;
  processCount: number;
  cpuPct: number;
  memoryMb: number;
  uptime: string;
  windowId: string | null;
  windowTitle: string;
  canFocus: boolean;
  source: 'process' | 'reported' | 'merged';
  progress: number | null;
  cwd: string;
  url: string;
  updatedAt: number;
}

export type TradingProvider = 'edgrapi' | 'trading212';
export type EdgrapiView = 'congress' | 'insider' | 'ticker' | 'events';

export interface EdgrapiAccount {
  creditsRemaining: number;
  creditsGranted: number;
  plan: string;
}

export interface EdgrapiCongressTrade {
  member: string;
  stateDistrict: string;
  ticker: string;
  action: string;
  amountLow: number | null;
  amountHigh: number | null;
  transactionDate: string;
  disclosedDate: string;
  owner: string;
  url: string | null;
}

export interface EdgrapiInsiderItem {
  ticker: string;
  owner: string;
  role: string;
  code: string;
  shares: number | null;
  price: number | null;
  value: number | null;
  filed: string;
  plan10b51: boolean;
  url: string | null;
}

export interface EdgrapiCompanyProfile {
  ticker: string;
  name: string;
  cik: string;
  sic: string;
  exchanges: string[];
  fiscalYearEnd: string;
}

export interface EdgrapiRatios {
  period: string;
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  roe: number | null;
  roa: number | null;
  currentRatio: number | null;
  debtToEquity: number | null;
  revenueGrowthYoy: number | null;
  altmanZ: number | null;
  altmanZone: string | null;
  epsDiluted: number | null;
  bookValuePerShare: number | null;
}

export interface EdgrapiEventItem {
  ticker: string;
  company: string;
  filed: string;
  form: string;
  notable: boolean;
  items: Array<{ code: string; label: string }>;
  url: string | null;
}

export interface EdgrapiCacheEntry {
  view: EdgrapiView;
  ticker: string;
  fetchedAt: number;
  creditsCost: number;
  data: {
    trades?: EdgrapiCongressTrade[];
    items?: EdgrapiInsiderItem[];
    company?: EdgrapiCompanyProfile;
    ratios?: EdgrapiRatios | null;
    events?: EdgrapiEventItem[];
  };
}

export interface EdgrapiQueryResult extends EdgrapiCacheEntry {
  cached: boolean;
  account: EdgrapiAccount | null;
}

export interface EdgrapiSummaryState {
  account: EdgrapiAccount | null;
  lastView: EdgrapiView;
  lastTicker: string;
  entries: Record<string, EdgrapiCacheEntry>;
}

export type TradingChartRange = '1d' | '5d' | '1mo' | '3mo';

export interface TradingChartPoint {
  t: number;
  v: number;
}

export interface TradingChartData {
  ticker: string;
  name: string;
  currency: string;
  range: TradingChartRange;
  price: number;
  previousClose: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  points: TradingChartPoint[];
}

export interface TradingSummary {
  configured: boolean;
  provider?: TradingProvider;
  mode: 'live' | 'demo';
  currency: string;
  total: number;
  invested: number;
  free: number;
  ppl: number;
  pplPct: number;
  positions: Array<{ ticker: string; quantity: number; averagePrice: number; currentPrice: number; ppl: number }>;
  history: Array<{ t: number; total: number }>;
  edgrapi?: EdgrapiSummaryState | null;
  error: string | null;
}

export interface DiscordStatus {
  configured: boolean;
  clientId: string;
  discordRunning: boolean;
  connected: boolean;
  inCall: boolean;
  channelName: string | null;
  mute: boolean;
  deaf: boolean;
  speaking: boolean;
  members: Array<{ id: string; name: string; speaking: boolean; mute: boolean }>;
}

export interface EnhancedWeather {
  city: string;
  lat: number;
  lon: number;
  unit: 'c' | 'f';
  windUnit: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  uvIndex: number;
  code: number;
  symbol: string;
  high: number;
  low: number;
  hours: Array<{ time: string; temp: number; code: number; symbol: string }>;
  days: Array<{ date: string; high: number; low: number; code: number; symbol: string; uvMax: number }>;
  error: string | null;
}

export interface CityResult {
  name: string;
  admin1: string;
  country: string;
  lat: number;
  lon: number;
}

async function getJson<T>(path: string, timeoutMs = 4000): Promise<T | null> {
  try {
    const res = await fetch(`${getBridgeOrigin()}${path}`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function postJson<T>(path: string, body: Record<string, unknown> = {}, timeoutMs = 8000): Promise<T> {
  const res = await fetch(`${getBridgeOrigin()}${path}`, {
    method: 'POST',
    headers: getBridgeHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) {
    throw new Error(json?.message || `HTTP ${res.status}`);
  }
  return json;
}

export const notchApi = {
  // Store (with localStorage fallback for standalone browser preview)
  async getStore<T>(key: 'todos' | 'notes' | 'timer', fallback: T): Promise<T> {
    const res = await getJson<{ value: T | null }>(`/api/notch/store/${key}`, 1500);
    if (res && res.value !== null && res.value !== undefined) return res.value;
    try {
      const raw = localStorage.getItem(`verse_notch_${key}`);
      if (raw) return JSON.parse(raw) as T;
    } catch {}
    return fallback;
  },
  async setStore<T>(key: 'todos' | 'notes' | 'timer', value: T): Promise<void> {
    try {
      localStorage.setItem(`verse_notch_${key}`, JSON.stringify(value));
    } catch {}
    try {
      await postJson(`/api/notch/store/${key}`, { value }, 2000);
    } catch {}
  },

  // System & Privacy
  async getSystem(): Promise<SystemStats | null> {
    const res = await getJson<{ system: SystemStats }>('/api/notch/system', 2500);
    return res?.system ?? null;
  },
  async getPrivacy(): Promise<PrivacyStatus> {
    const res = await getJson<{ privacy: PrivacyStatus }>('/api/notch/privacy', 2000);
    return res?.privacy ?? { mic: false, camera: false, screen: false };
  },

  // Controls & Mixer
  async getFocus(): Promise<FocusState> {
    const res = await getJson<{ focus: FocusState }>('/api/notch/controls/focus', 2000);
    return res?.focus ?? { supported: false, active: false, kind: 'dnd' };
  },
  async setFocus(active: boolean): Promise<FocusState> {
    const res = await postJson<{ focus: FocusState }>('/api/notch/controls/focus', { active });
    return res.focus;
  },
  async getSystemVolume(): Promise<VolumeState> {
    const res = await getJson<{ volume: VolumeState }>('/api/notch/controls/volume', 2000);
    return res?.volume ?? { supported: false, level: 1, muted: false };
  },
  async setSystemVolume(patch: { level?: number; muted?: boolean }): Promise<VolumeState> {
    const res = await postJson<{ volume: VolumeState }>('/api/notch/controls/volume', patch);
    return res.volume;
  },
  async getMixer(): Promise<{ system: VolumeState; apps: MixerApp[] }> {
    const res = await getJson<{ system: VolumeState; apps: MixerApp[] }>('/api/notch/mixer', 2500);
    return res ?? { system: { supported: false, level: 1, muted: false }, apps: [] };
  },
  async setMixerApp(id: string, patch: { level?: number; muted?: boolean }): Promise<{ system: VolumeState; apps: MixerApp[] }> {
    return postJson('/api/notch/mixer', { id, ...patch });
  },
  async focusPlayingApp(source?: string, title?: string): Promise<boolean> {
    try {
      const res = await postJson<{ focused: boolean }>('/api/notch/media/focus-app', { source, title });
      return Boolean(res.focused);
    } catch {
      return false;
    }
  },

  // Clipboard (in-memory only)
  async getClipboard(): Promise<ClipboardItem[]> {
    const res = await getJson<{ items: ClipboardItem[] }>('/api/notch/clipboard', 2000);
    return res?.items ?? [];
  },
  async copyClipboard(id: string): Promise<boolean> {
    const res = await postJson<{ copied: boolean }>('/api/notch/clipboard/copy', { id });
    return Boolean(res.copied);
  },
  async deleteClipboard(id: string): Promise<ClipboardItem[]> {
    const res = await postJson<{ items: ClipboardItem[] }>('/api/notch/clipboard/delete', { id });
    return res.items;
  },
  async clearClipboard(): Promise<ClipboardItem[]> {
    const res = await postJson<{ items: ClipboardItem[] }>('/api/notch/clipboard/clear', {});
    return res.items;
  },

  // Shelf
  async getShelf(): Promise<ShelfItem[]> {
    const res = await getJson<{ items: ShelfItem[] }>('/api/notch/shelf', 2000);
    return res?.items ?? [];
  },
  async addShelfUploads(uploads: Array<{ name: string; dataUrl: string; size: number }>): Promise<ShelfItem[]> {
    const res = await postJson<{ items: ShelfItem[] }>('/api/notch/shelf/add', { uploads }, 15000);
    return res.items;
  },
  async shelfAction(id: string, action: 'open' | 'reveal' | 'copy' | 'delete' | 'clear'): Promise<ShelfItem[]> {
    const res = await postJson<{ items: ShelfItem[] }>(`/api/notch/shelf/${action}`, { id });
    return res.items;
  },

  // Converter
  async getConvertCapabilities(): Promise<ConvertCapabilities | null> {
    const res = await getJson<{ capabilities: ConvertCapabilities }>('/api/notch/convert/capabilities', 2000);
    return res?.capabilities ?? null;
  },
  async convertUpload(upload: { name: string; dataUrl: string }, targetFormat: string) {
    return postJson<{ ok: boolean; outputPath: string; filename: string; size: number; downloadUrl: string }>(
      '/api/notch/convert',
      { upload, targetFormat },
      90000,
    );
  },

  // Vault
  async getVaultStatus(): Promise<VaultStatus | null> {
    const res = await getJson<{ vault: VaultStatus }>('/api/notch/vault/status', 2000);
    return res?.vault ?? null;
  },
  async vaultSetup(pin: string): Promise<VaultStatus> {
    const res = await postJson<{ vault: VaultStatus }>('/api/notch/vault/setup', { pin });
    return res.vault;
  },
  async vaultUnlock(pin: string): Promise<VaultStatus> {
    const res = await postJson<{ vault: VaultStatus }>('/api/notch/vault/unlock', { pin });
    return res.vault;
  },
  async vaultLock(): Promise<VaultStatus> {
    const res = await postJson<{ vault: VaultStatus }>('/api/notch/vault/lock', {});
    return res.vault;
  },
  async vaultReset(): Promise<VaultStatus> {
    const res = await postJson<{ vault: VaultStatus }>('/api/notch/vault/reset', {});
    return res.vault;
  },
  async vaultUpdateSettings(payload: { pin: string; requirePinPasswords?: boolean; requirePinTotp?: boolean; newPin?: string }): Promise<VaultStatus> {
    const res = await postJson<{ vault: VaultStatus }>('/api/notch/vault/settings', payload);
    return res.vault;
  },
  async getVaultItems(): Promise<{ locked: boolean; passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }> {
    const res = await getJson<{ locked: boolean; passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }>('/api/notch/vault/items', 2500);
    return res ?? { locked: true, passwords: [], totp: [] };
  },
  async upsertPassword(payload: { id?: string; name: string; username: string; password: string }) {
    return postJson<{ passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }>('/api/notch/vault/passwords', payload);
  },
  async revealPassword(id: string): Promise<string> {
    const res = await postJson<{ password: string }>('/api/notch/vault/passwords/reveal', { id });
    return res.password;
  },
  async copyPassword(id: string, field: 'password' | 'username'): Promise<boolean> {
    const res = await postJson<{ copied: boolean }>('/api/notch/vault/passwords/copy', { id, field });
    return Boolean(res.copied);
  },
  async deletePassword(id: string) {
    return postJson<{ passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }>('/api/notch/vault/passwords/delete', { id });
  },
  async addTotp(payload: { label?: string; issuer?: string; secret?: string; otpauthUri?: string }) {
    return postJson<{ passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }>('/api/notch/vault/totp', payload);
  },
  async copyTotp(id: string): Promise<boolean> {
    const res = await postJson<{ copied: boolean }>('/api/notch/vault/totp/copy', { id });
    return Boolean(res.copied);
  },
  async deleteTotp(id: string) {
    return postJson<{ passwords: VaultPasswordMeta[]; totp: VaultTotpItem[] }>('/api/notch/vault/totp/delete', { id });
  },

  // Ask AI (Streaming SSE)
  async getAskConfig(): Promise<AskConfig | null> {
    const res = await getJson<{ config: AskConfig }>('/api/notch/ask/config', 2000);
    return res?.config ?? null;
  },
  async saveAskConfig(payload: Partial<AskConfig> & { apiKey?: string; clearKey?: boolean }): Promise<AskConfig> {
    const res = await postJson<{ config: AskConfig }>('/api/notch/ask/config', payload as Record<string, unknown>);
    return res.config;
  },
  async streamAskChat(
    payload: { provider: AskProvider; model?: string; baseUrl?: string; effort?: string; messages: Array<{ role: 'user' | 'assistant'; content: string }> },
    onDelta: (text: string) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const res = await fetch(`${getBridgeOrigin()}/api/notch/ask/chat`, {
      method: 'POST',
      headers: getBridgeHeaders(),
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith('data:')) continue;
        try {
          const obj = JSON.parse(line.slice(5).trim());
          if (obj.error) throw new Error(obj.error);
          if (obj.delta) onDelta(String(obj.delta));
        } catch (err) {
          if (err instanceof Error && err.message && !(err instanceof SyntaxError)) {
            throw err;
          }
        }
      }
    }
  },

  // Live AI Agents
  async getAgents(): Promise<RunningAgent[]> {
    const res = await getJson<{ agents: RunningAgent[] }>('/api/notch/agents', 3000);
    return res?.agents ?? [];
  },
  async focusAgent(agent: Pick<RunningAgent, 'id' | 'agent' | 'pid' | 'windowId' | 'windowTitle' | 'url'>): Promise<{ focused: boolean; method: string }> {
    const res = await postJson<{ focused: boolean; method: string }>('/api/notch/agents/focus', {
      id: agent.id,
      agent: agent.agent,
      pid: agent.pid,
      windowId: agent.windowId,
      windowTitle: agent.windowTitle,
      url: agent.url,
    });
    return { focused: Boolean(res?.focused), method: String(res?.method || 'none') };
  },

  // Trading 212 & Edgrapi
  async getTradingConfig(): Promise<{ configured: boolean; provider?: TradingProvider; mode: 'live' | 'demo' }> {
    const res = await getJson<{ config: { configured: boolean; provider?: TradingProvider; mode: 'live' | 'demo' } }>('/api/notch/trading/config', 2000);
    return res?.config ?? { configured: false, provider: 'trading212', mode: 'demo' };
  },
  async saveTradingConfig(payload: { provider?: TradingProvider; apiKey?: string; apiSecret?: string; mode?: 'live' | 'demo'; clear?: boolean }) {
    const res = await postJson<{ config: { configured: boolean; provider?: TradingProvider; mode: 'live' | 'demo' } }>('/api/notch/trading/config', payload);
    return res.config;
  },
  async getTradingSummary(): Promise<TradingSummary | null> {
    const res = await getJson<{ trading: TradingSummary }>('/api/notch/trading/summary', 10000);
    return res?.trading ?? null;
  },
  async queryEdgrapi(params: { view: EdgrapiView; ticker?: string; force?: boolean }): Promise<EdgrapiQueryResult> {
    const qs = new URLSearchParams();
    qs.set('view', params.view);
    if (params.ticker) qs.set('ticker', params.ticker);
    if (params.force) qs.set('force', '1');
    const res = await fetch(`${getBridgeOrigin()}/api/notch/trading/edgrapi?${qs.toString()}`, {
      method: 'GET',
      signal: AbortSignal.timeout(12000),
    });
    const json = (await res.json().catch(() => ({}))) as { result?: EdgrapiQueryResult; message?: string };
    if (!res.ok || !json.result) {
      throw new Error(json?.message || `HTTP ${res.status}`);
    }
    return json.result;
  },
  async getTradingChart(ticker: string, range: TradingChartRange = '1mo'): Promise<TradingChartData> {
    const qs = new URLSearchParams();
    qs.set('ticker', ticker);
    qs.set('range', range);
    const res = await fetch(`${getBridgeOrigin()}/api/notch/trading/chart?${qs.toString()}`, {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    });
    const json = (await res.json().catch(() => ({}))) as { chart?: TradingChartData; message?: string };
    if (!res.ok || !json.chart) {
      throw new Error(json?.message || `HTTP ${res.status}`);
    }
    return json.chart;
  },
  async getTradingWatchlistCharts(tickers?: string[], range: TradingChartRange = '5d'): Promise<TradingChartData[]> {
    const qs = new URLSearchParams();
    if (tickers && tickers.length > 0) qs.set('tickers', tickers.join(','));
    qs.set('range', range);
    const res = await getJson<{ charts: TradingChartData[] }>(`/api/notch/trading/charts?${qs.toString()}`, 12000);
    return res?.charts ?? [];
  },

  // Discord
  async getDiscordConfig(): Promise<{ configured: boolean; clientId: string }> {
    const res = await getJson<{ config: { configured: boolean; clientId: string } }>('/api/notch/discord/config', 2000);
    return res?.config ?? { configured: false, clientId: '' };
  },
  async saveDiscordConfig(payload: { clientId?: string; clientSecret?: string; clear?: boolean }) {
    const res = await postJson<{ config: { configured: boolean; clientId: string } }>('/api/notch/discord/config', payload);
    return res.config;
  },
  async getDiscordStatus(): Promise<DiscordStatus | null> {
    const res = await getJson<{ discord: DiscordStatus }>('/api/notch/discord/status', 2000);
    return res?.discord ?? null;
  },
  async discordAction(action: 'toggle_mute' | 'toggle_deafen' | 'disconnect' | 'connect') {
    const res = await postJson<{ discord: DiscordStatus }>('/api/notch/discord/action', { action });
    return res.discord;
  },

  // Enhanced Weather
  async getWeather(params: { lat?: number | null; lon?: number | null; city?: string; unit?: 'c' | 'f' }): Promise<EnhancedWeather | null> {
    const qs = new URLSearchParams();
    if (params.lat != null && params.lon != null) {
      qs.set('lat', String(params.lat));
      qs.set('lon', String(params.lon));
    }
    if (params.city) qs.set('city', params.city);
    if (params.unit) qs.set('unit', params.unit);
    const res = await getJson<{ weather: EnhancedWeather }>(`/api/notch/weather?${qs.toString()}`, 8000);
    return res?.weather ?? null;
  },
  async searchCities(query: string): Promise<CityResult[]> {
    const res = await getJson<{ results: CityResult[] }>(`/api/notch/weather/search?q=${encodeURIComponent(query)}`, 6000);
    return res?.results ?? [];
  },

  // Karaoke Mode (PipeWire Vocal Removal)
  async getKaraokeStatus(): Promise<KaraokeStatus | null> {
    const res = await getJson<{ karaoke: KaraokeStatus }>('/api/notch/karaoke/status', 2000);
    return res?.karaoke ?? null;
  },
  async setKaraoke(patch: {
    enabled?: boolean;
    engine?: 'ai';
    profile?: 'cpu' | 'gpu';
    vocalLevel?: number;
    targetScope?: 'active_player' | 'all_media';
    activeSource?: string;
  }): Promise<{ karaoke: KaraokeStatus; settings?: Record<string, unknown> }> {
    return postJson<{ karaoke: KaraokeStatus; settings?: Record<string, unknown> }>('/api/notch/karaoke', patch);
  },
  async installKaraokeAi(profile?: 'cpu' | 'gpu'): Promise<KaraokeStatus> {
    const payload = profile ? { profile } : {};
    const res = await postJson<{ karaoke: KaraokeStatus }>('/api/notch/karaoke/install-ai', payload);
    return res.karaoke;
  },
  async recoverKaraoke(): Promise<KaraokeStatus> {
    const res = await postJson<{ karaoke: KaraokeStatus }>('/api/notch/karaoke/recover', {});
    return res.karaoke;
  },
};

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / (1024 ** idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
