import { ColorPalette, ColorPreset } from '../types/aurastage';
import { DEMO_PALETTE } from './demoData';

/**
 * AuraStage: Real-time Canvas-based Palette Extractor & Presets
 */

export const PRESET_PALETTES: Record<ColorPreset, ColorPalette> = {
  album: DEMO_PALETTE,
  monochrome: {
    dominant: '#222222',
    accent: '#888888',
    secondary: '#444444',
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

        const size = 64; // downsample for instant 60fps responsiveness
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);

        const imgData = ctx.getImageData(0, 0, size, size).data;
        let rSum = 0, gSum = 0, bSum = 0;
        let pixelCount = 0;

        let maxSat = -1;
        let bestR = 255, bestG = 85, bestB = 0; // fallback orange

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

          // Prefer vivid colors that aren't too close to pure black/white
          if (sat > maxSat && max > 60 && min < 210) {
            maxSat = sat;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }

        if (pixelCount === 0) {
          resolve(DEMO_PALETTE);
          return;
        }

        const avgR = Math.round(rSum / pixelCount);
        const avgG = Math.round(gSum / pixelCount);
        const avgB = Math.round(bSum / pixelCount);

        const toHex = (r: number, g: number, b: number) =>
          `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`;

        const dominant = toHex(avgR, avgG, avgB);
        const accent = toHex(bestR, bestG, bestB);
        const secondary = toHex(
          Math.min(255, Math.round(bestR * 0.7 + avgR * 0.3)),
          Math.min(255, Math.round(bestG * 0.7 + avgG * 0.3)),
          Math.min(255, Math.round(bestB * 0.7 + avgB * 0.3))
        );

        resolve({
          dominant,
          accent,
          secondary,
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
