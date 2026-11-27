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
 * Lumn-inspired Ambient Screen-Edge Lighting.
 * Wraps all four monitor edges in a soft, continuous two-color album-art gradient
 * that breathes slowly with music energy — zero strobing, zero rAF loops.
 */
export const BeatGlowRim: React.FC<BeatGlowRimProps> = ({ palette, spectrum, enabled }) => {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const edgeWashRef = useRef<HTMLDivElement | null>(null);
  const smoothBassRef = useRef(0.2);
  const angleRef = useRef(135);

  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);
  paletteRef.current = palette;
  spectrumRef.current = spectrum;

  useEffect(() => {
    if (!enabled) return;

    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;

      const targetBass = spectrumRef.current.bass || 0;
      // Very slow EMA so edge light breathes organically without any flash
      smoothBassRef.current += (targetBass - smoothBassRef.current) * 0.05;
      const sBass = smoothBassRef.current;

      // Slowly drift gradient angle around the screen perimeter (~14 deg/s)
      angleRef.current = (angleRef.current + 1.1) % 360;

      const vibrantAccent = getVibrantHex(paletteRef.current.accent, '#FF5500', 0.28);
      const vibrantSecondary = getVibrantHex(paletteRef.current.secondary, '#00F0FF', 0.28);
      const vibrantDominant = getVibrantHex(paletteRef.current.dominant, '#6C2BD9', 0.24);

      const spreadPx = Math.round(28 + sBass * 16);
      const opacity = Math.min(0.72, Math.max(0.45, 0.5 + sBass * 0.18));

      if (ringRef.current) {
        ringRef.current.style.opacity = `${opacity}`;
        ringRef.current.style.background = `linear-gradient(${angleRef.current.toFixed(1)}deg, ${vibrantAccent}, ${vibrantDominant}, ${vibrantSecondary}, ${vibrantAccent})`;
      }

      if (edgeWashRef.current) {
        edgeWashRef.current.style.boxShadow = `
          inset 0 0 ${spreadPx}px 6px ${vibrantAccent}48,
          inset 0 0 ${Math.round(spreadPx * 2.2)}px 10px ${vibrantSecondary}2c
        `;
      }
    };

    tick();
    const id = window.setInterval(tick, 80);
    return () => window.clearInterval(id);
  }, [enabled]);

  if (!enabled) return null;

  const vibrantAccent = getVibrantHex(palette.accent, '#FF5500', 0.28);
  const vibrantSecondary = getVibrantHex(palette.secondary, '#00F0FF', 0.28);
  const vibrantDominant = getVibrantHex(palette.dominant, '#6C2BD9', 0.24);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 select-none overflow-hidden"
      style={{ transform: 'translateZ(0)' }}
    >
      {/* Lumn-style soft feathered gradient perimeter ring */}
      <div
        ref={ringRef}
        className="absolute inset-0"
        style={{
          padding: '6px',
          background: `linear-gradient(135deg, ${vibrantAccent}, ${vibrantDominant}, ${vibrantSecondary}, ${vibrantAccent})`,
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          filter: 'blur(8px)',
          opacity: 0.58,
          transition: 'opacity 300ms ease-out',
        }}
      />

      {/* Inward ambient edge diffusion */}
      <div
        ref={edgeWashRef}
        className="absolute inset-0"
        style={{
          boxShadow: `
            inset 0 0 32px 6px ${vibrantAccent}48,
            inset 0 0 70px 10px ${vibrantSecondary}2c
          `,
          transition: 'box-shadow 400ms ease-out',
        }}
      />
    </div>
  );
};
