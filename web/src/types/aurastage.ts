/**
 * AuraStage: Core Type Definitions for the GPU-accelerated motion graphics engine.
 */

export interface TrackState {
  title: string;
  artist: string;
  album: string;
  duration: number; // in seconds
  position: number; // in seconds
  playing: boolean;
  artwork_url: string;
  volume?: number; // 0.0 - 1.0
  source?: string;
}

export interface LyricWord {
  text: string;
  start_ms: number;
  end_ms: number;
}

export interface LyricLine {
  text: string;
  timestamp_ms: number;
  words: LyricWord[];
}

export type LyricStyle =
  | 'big_words'
  | 'lines'
  | 'lens'
  | 'stars'
  | 'terminal'
  | 'ship'
  | 'flow'
  | 'visual'
  | 'branches'
  | 'web'
  | 'constellation'
  | 'bubble'
  | 'glyphs';
export type BackgroundMode = 'black' | 'white' | 'album' | 'aura';
export type ColorPreset = 'album' | 'monochrome' | 'orange' | 'neon' | 'sunset';
export type TurntableMode = 'turntable' | 'sleeve' | 'aura';
export type StandbyDesign = 'cover' | 'turntable' | 'sleeve' | 'split';
export type IslandShape = 'classic' | 'floating';
export type IslandLook = 'glass' | 'black';

export interface ColorPalette {
  dominant: string;
  accent: string;
  secondary: string;
  background: string;
  text: string;
}

export interface AudioSpectrum {
  bass: number; // 0.0 - 1.0
  mid: number;  // 0.0 - 1.0
  treble: number; // 0.0 - 1.0
  beat: boolean;
  energy: number; // overall RMS 0.0 - 1.0
  bands: number[]; // 16 frequency bands
}

export type MonitorSelectionMode = 'all' | 'primary' | 'custom';

export interface DisplayInfo {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  primary: boolean;
}

export interface PowerState {
  playing: boolean;
  screenLocked: boolean;
  awakeInhibited: boolean;
}

export type EdgeGlowMode = 'music_sync' | 'default' | 'idle' | 'off';
export type EdgeGradientMode = '1_color' | '2_colors';
export type NowPlayingWidgetStyle = 'none' | 'minimal_pill' | 'vinyl_corner' | 'top_island';
export type NotchFocusLook = 'thin_line' | 'fade';
export type NotchClockFormat = '24h' | '12h';
export type NotchTempUnit = 'c' | 'f';
export type NotchGamingMode = 'off' | 'fullscreen' | 'always';
export type NotchAlarmSound = 'chime' | 'bell' | 'pulse' | 'marimba' | 'radar' | 'gentle';
export type KaraokeEngine = 'ai';
export type KaraokeProfile = 'cpu' | 'gpu';
export type KaraokeTargetScope = 'active_player' | 'all_media';
export type YoutubeSyncMode = 'auto' | 'captions_first' | 'lyrics_first';
export type LyricsSource = 'lrclib' | 'youtube_captions' | 'ytmusic_lyrics' | 'none';

export interface BrowserInfo {
  id: string;
  label: string;
  family: 'chromium' | 'firefox';
}

export interface BrowserLinkStatus {
  connected: boolean;
  linked: boolean;
  pairToken: string;
  tokenPreview: string;
  bridgeUrl: string;
  browserName: string;
  extensionVersion: string;
  activeHost: string;
  activeTitle: string;
  activeVideoId: string;
  captionLabel: string;
  captionCount: number;
  lastSeenAt: number;
  detectedBrowsers: BrowserInfo[];
  extensionAvailable: boolean;
  lastExportedDir: string | null;
  lastExportedZip: string | null;
}

export interface BrowserExtensionExportResult {
  ok: boolean;
  dir: string;
  zipPath: string;
  targetBrowser: 'chromium' | 'firefox';
  detectedBrowsers: BrowserInfo[];
  extensionUrlHint: string;
}

export interface AuraStageMotionSettings {
  style: LyricStyle;
  background: BackgroundMode;
  colorPreset: ColorPreset;
  scatter: number; // 0 - 100
  lean: number;    // 0 - 100
  beatGlowEnabled: boolean;
  edgeGlowEnabled: boolean;
  edgeGlowMode?: EdgeGlowMode;
  edgeGradientMode?: EdgeGradientMode;
  edgeThickness?: number;
  edgeBlur?: number;
  edgeBrightness?: number;
  edgeOverrideColors?: boolean;
  edgeColor1?: string;
  edgeColor2?: string;
  edgeShowOverFullscreen?: boolean;
  lyricsOverlayEnabled: boolean;
  stageModeEnabled: boolean;
  standbyModeEnabled?: boolean;
  standbyDesign?: StandbyDesign;
  standbyShowClock?: boolean;
  keepScreenAwake: boolean;
  monitorSelection: MonitorSelectionMode;
  enabledMonitors: string[];
  turntableMode: TurntableMode;
  islandShape: IslandShape;
  islandLook: IslandLook;
  weatherEnabled: boolean;
  fontFamily?: string;
  textScalePct?: number;
  matchAlbumCover?: boolean;
  lyricColor?: string;
  highlightColor?: string;
  secondaryColor?: string;
  nowPlayingWidget?: NowPlayingWidgetStyle;
  pinnedStyles?: LyricStyle[];
  syncOffsetMs?: number;
  syncOffsetTrackKey?: string;
  audioLatencyMs?: number;
  reduceMotion?: boolean;
  autoCheckUpdates?: boolean;
  // L4-NotchBar extra notch hub settings
  notchToolsOrder?: string[];
  notchEnabledTools?: string[];
  notchFocusMode?: boolean;
  notchFocusLook?: NotchFocusLook;
  notchPresentationMode?: boolean;
  notchAutoPresentation?: boolean;
  notchPrivacyDots?: boolean;
  notchClockFormat?: NotchClockFormat;
  notchTempUnit?: NotchTempUnit;
  notchWeatherCity?: string;
  notchWeatherLat?: number | null;
  notchWeatherLon?: number | null;
  notchGamingMode?: NotchGamingMode;
  notchAlarmSound?: NotchAlarmSound;
  notchAlarmVolume?: number;
  // Karaoke Mode preferences (karaokeEnabled is session-only for Safe Boot)
  karaokeEngine?: KaraokeEngine;
  karaokeProfile?: KaraokeProfile;
  karaokeVocalLevel?: number;
  karaokeTargetScope?: KaraokeTargetScope;
  // YouTube Captions / Lyrics Sync & Browser Extension preferences
  youtubeSyncMode?: YoutubeSyncMode;
  youtubeCaptionLang?: string;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up_to_date'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error';

export type UpdateInstallMode =
  | 'linux_local'
  | 'linux_appimage'
  | 'linux_portable'
  | 'windows_setup'
  | 'windows_portable'
  | 'macos_dmg'
  | 'macos_app'
  | 'source_checkout';

export interface UpdateState {
  currentVersion: string;
  status: UpdateStatus;
  latestVersion: string | null;
  releaseNotes: string | null;
  releaseUrl: string;
  publishedAt: string | null;
  assetName: string | null;
  assetUrl: string | null;
  sha256: string | null;
  bytesDownloaded: number;
  totalBytes: number;
  progressPct: number;
  installMode: UpdateInstallMode;
  canSelfInstall: boolean;
  downloadedPath: string | null;
  lastCheckedAt: string | null;
  error: string | null;
}

export interface WeatherData {
  temp_c: number;
  symbol: string;
  condition: string;
  hours: { hour_offset: number; temp_c: number; symbol: string }[];
}
