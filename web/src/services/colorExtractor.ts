import { ColorPalette, ColorPreset } from '../types/aurastage';
import { DEMO_PALETTE } from './demoData';

/**
 * AuraStage: High-Contrast Two-Tone Palette Extractor & Presets
 * Enforces strong foreground/accent luminance contrast (>= 0.44) so lyrics
 * and icons stay crisp against dark vignettes and vibrant aura shaders.
 */

export const PRESET_PALETTES: Record<ColorPreset, ColorPalette> = {
  album: DEMO_PALETTE,
  monochrome: {
    dominant: '#27272E',
    accent: '#F4F4F5',
    secondary: '#A1A1AA',
    background: '#050507',
    text: '#FFFFFF',
  },
  orange: {
    dominant: '#24120B',
    accent: '#FF6B2B',
    secondary: '#FFB84D',
    background: '#080503',
    text: '#FFFFFF',
  },
  neon: {
    dominant: '#0B1D2C',
    accent: '#22EEFF',
    secondary: '#FF4D9D',
    background: '#04090F',
    text: '#FFFFFF',
  },
  sunset: {
    dominant: '#241026',
    accent: '#FF5484',
    secondary: '#FFBE3D',
    background: '#0A040B',
    text: '#FFFFFF',
  },
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function hueDiff(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2);
  return d > 180 ? 360 - d : d;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

/** Guarantee high foreground legibility on dark wallpapers while preserving hue */
function ensureVibrantContrast(r: number, g: number, b: number, minL = 0.56, minS = 0.62): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h, Math.max(s, minS), Math.max(minL, Math.min(0.76, l)));
}

export async function extractPaletteFromImage(imageUrl: string): Promise<ColorPalette> {
  return new Promise(resolve => {
    if (!imageUrl) {
      resolve(DEMO_PALETTE);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.src = imageUrl;

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(DEMO_PALETTE);
          return;
        }

        const size = 64;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        let rSum = 0, gSum = 0, bSum = 0, pixelCount = 0;

        const candidates: { r: number; g: number; b: number; hue: number; score: number }[] = [];

        for (let i = 0; i < imgData.length; i += 16) {
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];
          const a = imgData[i + 3];
          if (a < 128) continue;

          rSum += r;
          gSum += g;
          bSum += b;
          pixelCount++;

          const [h, sat, luma] = rgbToHsl(r, g, b);
          if (sat > 0.22 && luma > 0.16 && luma < 0.86) {
            const score = sat * (1 - Math.abs(luma - 0.54));
            candidates.push({ r, g, b, hue: h, score });
          }
        }

        if (pixelCount === 0) {
          resolve(DEMO_PALETTE);
          return;
        }

        candidates.sort((a, b) => b.score - a.score);

        const avgR = Math.round(rSum / pixelCount);
        const avgG = Math.round(gSum / pixelCount);
        const avgB = Math.round(bSum / pixelCount);

        const pRaw = candidates[0] || { r: 255, g: 107, b: 43, hue: 20, score: 1 };
        const [pr, pg, pb] = ensureVibrantContrast(pRaw.r, pRaw.g, pRaw.b, 0.58, 0.68);

        let sRaw = candidates.find(c => hueDiff(c.hue, pRaw.hue) >= 48);
        let sr: number, sg: number, sb: number;
        if (sRaw) {
          [sr, sg, sb] = ensureVibrantContrast(sRaw.r, sRaw.g, sRaw.b, 0.62, 0.64);
        } else {
          [sr, sg, sb] = hslToRgb((pRaw.hue + 145) % 360, 0.78, 0.64);
        }

        const toHex = (r: number, g: number, b: number) =>
          `#${[r, g, b].map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('')}`;

        resolve({
          dominant: toHex(avgR, avgG, avgB),
          accent: toHex(pr, pg, pb),
          secondary: toHex(sr, sg, sb),
          background: '#07060A',
          text: '#FFFFFF',
        });
      } catch {
        resolve(DEMO_PALETTE);
      }
    };

    img.onerror = () => {
      resolve(DEMO_PALETTE);
    };
  });
}
