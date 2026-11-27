import { ColorPalette, ColorPreset } from '../types/aurastage';
import { DEMO_PALETTE } from './demoData';

/**
 * AuraStage: Real-time Canvas-based Two-Tone Palette Extractor & Presets
 * Extracts two distinctly separated vivid colors (for Lumn & Verci gradients)
 * plus a rich dark base from album artwork.
 */

export const PRESET_PALETTES: Record<ColorPreset, ColorPalette> = {
  album: DEMO_PALETTE,
  monochrome: {
    dominant: '#222222',
    accent: '#D4D4D8',
    secondary: '#71717A',
    background: '#050505',
    text: '#FFFFFF',
  },
  orange: {
    dominant: '#1A0E08',
    accent: '#FF5500',
    secondary: '#FFAA00',
    background: '#080503',
    text: '#FFFFFF',
  },
  neon: {
    dominant: '#0B1A24',
    accent: '#00F0FF',
    secondary: '#FF007F',
    background: '#04090F',
    text: '#FFFFFF',
  },
  sunset: {
    dominant: '#1E0E1F',
    accent: '#FF3366',
    secondary: '#FFB300',
    background: '#0A040B',
    text: '#FFFFFF',
  },
};

function rgbToHue(r: number, g: number, b: number): number {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return (h * 60 + 360) % 360;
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

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const delta = max - min;
          const sat = max === 0 ? 0 : delta / max;
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

          if (sat > 0.18 && luma > 0.14 && luma < 0.88) {
            const score = sat * (1 - Math.abs(luma - 0.55));
            candidates.push({ r, g, b, hue: rgbToHue(r, g, b), score });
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

        const primary = candidates[0] || { r: 255, g: 85, b: 0, hue: 20, score: 1 };

        // Pick a second vivid color at least 42 deg away on the color wheel for true 2-tone gradients
        let second = candidates.find(c => hueDiff(c.hue, primary.hue) >= 42);
        if (!second) {
          // Harmonious analogous-complementary split (+135 deg) if cover is monochrome
          const [sr, sg, sb] = hslToRgb((primary.hue + 135) % 360, 0.78, 0.58);
          second = { r: sr, g: sg, b: sb, hue: (primary.hue + 135) % 360, score: 0.5 };
        }

        const toHex = (r: number, g: number, b: number) =>
          `#${[r, g, b].map(x => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('')}`;

        resolve({
          dominant: toHex(avgR, avgG, avgB),
          accent: toHex(primary.r, primary.g, primary.b),
          secondary: toHex(second.r, second.g, second.b),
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
