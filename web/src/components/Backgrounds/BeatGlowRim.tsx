import React, { useEffect, useRef } from 'react';
import { AudioSpectrum, ColorPalette, EdgeGlowMode, EdgeGradientMode } from '../../types/aurastage';

interface BeatGlowRimProps {
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  enabled: boolean;
  active?: boolean;
  mode?: EdgeGlowMode;
  gradientMode?: EdgeGradientMode;
  thickness?: number;
  blur?: number;
  brightness?: number;
  overrideColors?: boolean;
  color1?: string;
  color2?: string;
  contained?: boolean;
}

function getVibrantHex(hex: string, fallback: string = '#FF5500', minLuma = 0.28): string {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.replace('#', '').trim();
  let r = 255, g = 85, b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16) || 0;
    g = parseInt(clean[1] + clean[1], 16) || 0;
    b = parseInt(clean[2] + clean[2], 16) || 0;
  } else if (clean.length >= 6) {
    r = parseInt(clean.substring(0, 2), 16) || 0;
    g = parseInt(clean.substring(2, 4), 16) || 0;
    b = parseInt(clean.substring(4, 6), 16) || 0;
  }
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luma < minLuma) {
    return fallback;
  }
  return hex;
}

/**
 * Lumn-inspired Ambient Screen-Edge Lighting (in-stage fallback layer).
 * Mirrors the native GTK4 GPU Lumn edge overlay settings for previews and Stage fallback.
 */
export const BeatGlowRim: React.FC<BeatGlowRimProps> = ({
  palette,
  spectrum,
  enabled,
  active = true,
  mode = 'music_sync',
  gradientMode = '2_colors',
  thickness = 40,
  blur = 65,
  brightness = 100,
  overrideColors = false,
  color1 = '#FF5500',
  color2 = '#00F0FF',
  contained = false,
}) => {
  const topRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const smoothBassRef = useRef(0.2);
  const phaseRef = useRef(0);

  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);
  const optsRef = useRef({ mode, gradientMode, brightness, overrideColors, color1, color2 });
  paletteRef.current = palette;
  spectrumRef.current = spectrum;
  optsRef.current = { mode, gradientMode, brightness, overrideColors, color1, color2 };

  const shouldShow = enabled && active && mode !== 'off';

  useEffect(() => {
    if (!shouldShow) return;

    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const o = optsRef.current;
      const scale = Math.max(0, Math.min(1.5, o.brightness / 100));

      let opacity = 0.65 * scale;
      if (o.mode === 'music_sync') {
        const targetBass = spectrumRef.current.bass || 0;
        smoothBassRef.current += (targetBass - smoothBassRef.current) * 0.22;
        opacity = Math.min(1, Math.max(0.28, (0.35 + smoothBassRef.current * 0.65) * scale));
        phaseRef.current = (phaseRef.current + 0.015 + smoothBassRef.current * 0.025) % (Math.PI * 2);
      } else if (o.mode === 'default') {
        opacity = Math.min(1, 0.72 * scale);
        phaseRef.current = (phaseRef.current + 0.012) % (Math.PI * 2);
      } else {
        opacity = Math.min(1, 0.65 * scale);
      }

      const c1 = o.overrideColors
        ? o.color1
        : getVibrantHex(paletteRef.current.accent, '#FF5500', 0.28);
      const c2 = o.gradientMode === '1_color'
        ? c1
        : o.overrideColors
          ? o.color2
          : getVibrantHex(paletteRef.current.secondary, '#00F0FF', 0.28);

      const mix = Math.sin(phaseRef.current) > 0 ? `${c1}, ${c2}, ${c1}` : `${c2}, ${c1}, ${c2}`;
      const rev = Math.sin(phaseRef.current) > 0 ? `${c2}, ${c1}, ${c2}` : `${c1}, ${c2}, ${c1}`;

      if (topRef.current) {
        topRef.current.style.opacity = `${opacity}`;
        topRef.current.style.background = `linear-gradient(90deg, ${mix})`;
      }
      if (bottomRef.current) {
        bottomRef.current.style.opacity = `${opacity}`;
        bottomRef.current.style.background = `linear-gradient(90deg, ${rev})`;
      }
      if (leftRef.current) {
        leftRef.current.style.opacity = `${opacity}`;
        leftRef.current.style.background = `linear-gradient(180deg, ${mix})`;
      }
      if (rightRef.current) {
        rightRef.current.style.opacity = `${opacity}`;
        rightRef.current.style.background = `linear-gradient(180deg, ${rev})`;
      }
    };

    tick();
    const onVis = () => {
      if (!document.hidden) tick();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }
    if (mode === 'idle') {
      return () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVis);
        }
      };
    }
    const id = window.setInterval(tick, 60);
    return () => {
      window.clearInterval(id);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
    };
  }, [shouldShow, mode, palette, gradientMode, brightness, overrideColors, color1, color2]);

  if (!shouldShow) return null;

  const px = Math.max(8, Math.min(96, thickness));
  const blurPct = Math.max(0, Math.min(100, blur));
  const midStop = Math.round(18 + blurPct * 0.35);

  const maskFor = (dir: string) =>
    `linear-gradient(to ${dir}, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.38) ${midStop}%, transparent 100%)`;

  const c1 = overrideColors ? color1 : getVibrantHex(palette.accent, '#FF5500', 0.28);
  const c2 = gradientMode === '1_color'
    ? c1
    : overrideColors
      ? color2
      : getVibrantHex(palette.secondary, '#00F0FF', 0.28);

  return (
    <div
      className={
        contained
          ? 'pointer-events-none absolute inset-0 z-20 select-none overflow-hidden'
          : 'pointer-events-none fixed inset-0 z-40 select-none overflow-hidden'
      }
      style={{ transform: 'translateZ(0)' }}
    >
      <div
        ref={topRef}
        className="absolute inset-x-0 top-0"
        style={{
          height: `${px}px`,
          background: `linear-gradient(90deg, ${c1}, ${c2}, ${c1})`,
          maskImage: maskFor('bottom'),
          WebkitMaskImage: maskFor('bottom'),
          transition: 'opacity 320ms ease-out',
        }}
      />
      <div
        ref={bottomRef}
        className="absolute inset-x-0 bottom-0"
        style={{
          height: `${px}px`,
          background: `linear-gradient(90deg, ${c2}, ${c1}, ${c2})`,
          maskImage: maskFor('top'),
          WebkitMaskImage: maskFor('top'),
          transition: 'opacity 320ms ease-out',
        }}
      />
      <div
        ref={leftRef}
        className="absolute inset-y-0 left-0"
        style={{
          width: `${px}px`,
          background: `linear-gradient(180deg, ${c1}, ${c2}, ${c1})`,
          maskImage: maskFor('right'),
          WebkitMaskImage: maskFor('right'),
          transition: 'opacity 320ms ease-out',
        }}
      />
      <div
        ref={rightRef}
        className="absolute inset-y-0 right-0"
        style={{
          width: `${px}px`,
          background: `linear-gradient(180deg, ${c2}, ${c1}, ${c2})`,
          maskImage: maskFor('left'),
          WebkitMaskImage: maskFor('left'),
          transition: 'opacity 320ms ease-out',
        }}
      />
    </div>
  );
};
