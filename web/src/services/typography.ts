/**
 * Typography Catalog, Color Override Resolution & Unified Chrome Helpers
 */
import type { BackgroundMode, ColorPalette, LyricStyle } from '../types/aurastage';

export type FontFamilyId =
  | 'sf_sans'
  | 'rounded'
  | 'editorial_serif'
  | 'geometric'
  | 'mono'
  | 'condensed'
  | 'expressive';

export type FontCategory = 'sans' | 'rounded' | 'serif' | 'geometric' | 'mono' | 'display';

export interface CuratedFontOption {
  id: FontFamilyId;
  label: string;
  category: FontCategory;
  sample: string;
  stack: string;
}

export const CURATED_FONTS: readonly CuratedFontOption[] = [
  {
    id: 'sf_sans',
    label: 'Clean Sans',
    category: 'sans',
    sample: 'Aa',
    stack: '"SF Pro Display", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  {
    id: 'rounded',
    label: 'Soft Rounded',
    category: 'rounded',
    sample: 'Aa',
    stack: '"SF Pro Rounded", "Nunito", "Quicksand", ui-rounded, "Varela Round", sans-serif',
  },
  {
    id: 'editorial_serif',
    label: 'Editorial Serif',
    category: 'serif',
    sample: 'Aa',
    stack: '"Playfair Display", "Newsreader", Georgia, "Liberation Serif", Cambria, serif',
  },
  {
    id: 'geometric',
    label: 'Geometric',
    category: 'geometric',
    sample: 'Aa',
    stack: '"Space Grotesk", "Outfit", "Avenir Next", "Century Gothic", Futura, sans-serif',
  },
  {
    id: 'mono',
    label: 'Studio Mono',
    category: 'mono',
    sample: '01',
    stack: '"JetBrains Mono", "SF Mono", "Fira Code", "DejaVu Sans Mono", ui-monospace, monospace',
  },
  {
    id: 'condensed',
    label: 'Poster Condensed',
    category: 'display',
    sample: 'AA',
    stack: '"Oswald", "DIN Condensed", "Barlow Condensed", "Arial Narrow", Impact, sans-serif',
  },
  {
    id: 'expressive',
    label: 'Acoustic Hand',
    category: 'display',
    sample: 'Aa',
    stack: '"Caveat", "Plus Jakarta Sans", "Segoe Print", cursive, sans-serif',
  },
] as const;

export const MESSAGES_NATIVE_PALETTE: ColorPalette = {
  dominant: '#0A84FF',
  accent: '#0A84FF',
  secondary: '#26262B',
  background: '#000000',
  text: '#FFFFFF',
};

export function resolveFontStack(fontId?: string): string {
  const found = CURATED_FONTS.find(f => f.id === fontId);
  return found ? found.stack : CURATED_FONTS[0].stack;
}

export function clampTextScalePct(value: number | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 100;
  return Math.round(Math.max(60, Math.min(160, n)));
}

export function clampVolumeLevel(value: number | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

export function computeScrubTargetSeconds(
  currentPosSec: number,
  deltaSec: number,
  durationSec: number,
): number {
  const cur = Math.max(0, Number(currentPosSec) || 0);
  const target = cur + (Number(deltaSec) || 0);
  const dur = Number(durationSec) || 0;
  if (dur > 0) {
    return Math.max(0, Math.min(dur, target));
  }
  return Math.max(0, target);
}

export interface KineticColorResolutionInput {
  style: LyricStyle;
  palette: ColorPalette;
  background?: BackgroundMode | string;
  matchAlbumCover?: boolean;
  lyricColor?: string;
  highlightColor?: string;
  secondaryColor?: string;
}

export function isLightCanvas(palette: Pick<ColorPalette, 'background'>): boolean {
  return getHexLuminance(palette.background || '#000000') > 0.75;
}

export function resolveKineticColors(input: KineticColorResolutionInput): ColorPalette {
  // Messages style strictly preserves its authentic native iMessage bubble palette
  if (input.style === 'bubble') {
    return { ...MESSAGES_NATIVE_PALETTE };
  }

  const useAlbum = input.matchAlbumCover !== false;
  const resolved: ColorPalette = useAlbum
    ? { ...input.palette }
    : {
        ...input.palette,
        text: input.lyricColor || input.palette.text || '#FFFFFF',
        accent: input.highlightColor || input.palette.accent || '#FF5500',
        secondary: input.secondaryColor || input.palette.secondary || '#B8C4D4',
      };

  // Pure White background: auto-switch light/white lyric ink to crisp dark ink
  // while preserving explicit dark custom colors and vibrant non-white accents.
  if (input.background === 'white') {
    return {
      ...resolved,
      background: '#FFFFFF',
      text: getHexLuminance(resolved.text) > 0.72 ? '#111111' : resolved.text,
      secondary: getHexLuminance(resolved.secondary) > 0.55 ? '#4B5563' : resolved.secondary,
      accent: getHexLuminance(resolved.accent) > 0.72 ? '#111111' : resolved.accent,
    };
  }

  return resolved;
}

function linearizeSrgbChannel(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

export function getHexLuminance(hex: string): number {
  const clean = (hex || '').trim().replace('#', '');
  const full =
    clean.length === 3 || clean.length === 4
      ? clean.slice(0, 3).split('').map(c => c + c).join('')
      : clean.length === 6 || clean.length === 8
      ? clean.slice(0, 6)
      : 'FFFFFF';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) return 1;
  return (
    0.2126 * linearizeSrgbChannel(r) +
    0.7152 * linearizeSrgbChannel(g) +
    0.0722 * linearizeSrgbChannel(b)
  );
}

export function getContrastingInk(bgHex: string): '#08101A' | '#FFFFFF' {
  return getHexLuminance(bgHex) > 0.42 ? '#08101A' : '#FFFFFF';
}
