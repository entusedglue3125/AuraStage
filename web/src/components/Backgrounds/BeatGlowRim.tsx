import React, { useEffect, useRef } from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/aurastage';

interface BeatGlowRimProps {
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  enabled: boolean;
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
 * Lumn-inspired Ambient Screen-Edge Lighting (in-stage layer).
 * Four soft feathered linear edge gradients + radial corner blooms — zero hard frame border.
 */
export const BeatGlowRim: React.FC<BeatGlowRimProps> = ({ palette, spectrum, enabled }) => {
  const topRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const smoothBassRef = useRef(0.2);
  const phaseRef = useRef(0);

  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);
  paletteRef.current = palette;
  spectrumRef.current = spectrum;

  useEffect(() => {
    if (!enabled) return;

    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;

      const targetBass = spectrumRef.current.bass || 0;
      smoothBassRef.current += (targetBass - smoothBassRef.current) * 0.05;
      const sBass = smoothBassRef.current;

      phaseRef.current = (phaseRef.current + 0.015) % (Math.PI * 2);
      const opacity = Math.min(0.85, Math.max(0.55, 0.62 + sBass * 0.16));

      const c1 = getVibrantHex(paletteRef.current.accent, '#FF5500', 0.28);
      const c2 = getVibrantHex(paletteRef.current.secondary, '#00F0FF', 0.28);
      const c3 = getVibrantHex(paletteRef.current.dominant, '#6C2BD9', 0.24);

      const mixTop = Math.sin(phaseRef.current) > 0 ? `${c1}, ${c3}, ${c2}` : `${c2}, ${c1}, ${c3}`;
      const mixBot = Math.sin(phaseRef.current) > 0 ? `${c2}, ${c3}, ${c1}` : `${c3}, ${c2}, ${c1}`;

      if (topRef.current) {
        topRef.current.style.opacity = `${opacity}`;
        topRef.current.style.background = `linear-gradient(90deg, ${mixTop})`;
      }
      if (bottomRef.current) {
        bottomRef.current.style.opacity = `${opacity}`;
        bottomRef.current.style.background = `linear-gradient(90deg, ${mixBot})`;
      }
      if (leftRef.current) {
        leftRef.current.style.opacity = `${opacity}`;
        leftRef.current.style.background = `linear-gradient(180deg, ${c1}, ${c3}, ${c2})`;
      }
      if (rightRef.current) {
        rightRef.current.style.opacity = `${opacity}`;
        rightRef.current.style.background = `linear-gradient(180deg, ${c2}, ${c1}, ${c3})`;
      }
    };

    tick();
    const id = window.setInterval(tick, 90);
    return () => window.clearInterval(id);
  }, [enabled]);

  if (!enabled) return null;

  const c1 = getVibrantHex(palette.accent, '#FF5500', 0.28);
  const c2 = getVibrantHex(palette.secondary, '#00F0FF', 0.28);
  const c3 = getVibrantHex(palette.dominant, '#6C2BD9', 0.24);

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none overflow-hidden" style={{ transform: 'translateZ(0)' }}>
      {/* Soft top edge glow fading downward */}
      <div
        ref={topRef}
        className="absolute inset-x-0 top-0 h-14"
        style={{
          background: `linear-gradient(90deg, ${c1}, ${c3}, ${c2})`,
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          transition: 'opacity 400ms ease-out',
        }}
      />
      {/* Soft bottom edge glow fading upward */}
      <div
        ref={bottomRef}
        className="absolute inset-x-0 bottom-0 h-14"
        style={{
          background: `linear-gradient(90deg, ${c2}, ${c3}, ${c1})`,
          maskImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          transition: 'opacity 400ms ease-out',
        }}
      />
      {/* Soft left edge glow fading right */}
      <div
        ref={leftRef}
        className="absolute inset-y-0 left-0 w-14"
        style={{
          background: `linear-gradient(180deg, ${c1}, ${c3}, ${c2})`,
          maskImage: 'linear-gradient(to right, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to right, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          transition: 'opacity 400ms ease-out',
        }}
      />
      {/* Soft right edge glow fading left */}
      <div
        ref={rightRef}
        className="absolute inset-y-0 right-0 w-14"
        style={{
          background: `linear-gradient(180deg, ${c2}, ${c1}, ${c3})`,
          maskImage: 'linear-gradient(to left, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 38%, transparent 100%)',
          transition: 'opacity 400ms ease-out',
        }}
      />
    </div>
  );
};
