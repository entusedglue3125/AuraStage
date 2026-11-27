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

export const BeatGlowRim: React.FC<BeatGlowRimProps> = ({ palette, spectrum, enabled }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cornerTopRef = useRef<HTMLDivElement | null>(null);
  const cornerBottomRef = useRef<HTMLDivElement | null>(null);
  const smoothBassRef = useRef(0.2);
  const animRef = useRef<number | null>(null);

  const paletteRef = useRef<ColorPalette>(palette);
  const spectrumRef = useRef<AudioSpectrum>(spectrum);
  paletteRef.current = palette;
  spectrumRef.current = spectrum;

  // Zero React re-renders: continuous 60fps RAF loop with direct hardware-promoted DOM styling
  useEffect(() => {
    if (!enabled) return;

    let running = true;
    let lastDraw = 0;

    const render = (now: number) => {
      if (!running) return;
      animRef.current = requestAnimationFrame(render);
      if (now - lastDraw < 33) return;
      lastDraw = now;

      const targetBass = spectrumRef.current.bass || 0;
      smoothBassRef.current += (targetBass - smoothBassRef.current) * 0.22;
      const sBass = smoothBassRef.current;

      const blur = Math.round(16 + sBass * 20);
      const opacity = Math.min(0.55, Math.max(0.18, 0.20 + sBass * 0.35));

      // Guard against dark album covers by lifting to vibrant neon accents
      const vibrantAccent = getVibrantHex(paletteRef.current.accent, '#FF5500', 0.28);
      const vibrantDominant = getVibrantHex(paletteRef.current.dominant, '#3D1B5B', 0.20);
      const vibrantSecondary = getVibrantHex(paletteRef.current.secondary, '#00F0FF', 0.28);

      if (containerRef.current) {
        containerRef.current.style.boxShadow = `
          inset 0 0 ${blur}px 2px ${vibrantAccent}55,
          inset 0 0 ${Math.round(blur * 1.8)}px 4px ${vibrantDominant}38
        `;
        containerRef.current.style.border = `1px solid ${vibrantAccent}44`;
        containerRef.current.style.opacity = `${opacity}`;
      }

      if (cornerTopRef.current) {
        cornerTopRef.current.style.opacity = `${0.20 + sBass * 0.28}`;
        cornerTopRef.current.style.background = `radial-gradient(circle at top left, ${vibrantAccent}, transparent 70%)`;
      }
      if (cornerBottomRef.current) {
        cornerBottomRef.current.style.opacity = `${0.20 + sBass * 0.28}`;
        cornerBottomRef.current.style.background = `radial-gradient(circle at bottom right, ${vibrantSecondary}, transparent 70%)`;
      }
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      running = false;
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [enabled]);

  if (!enabled) return null;

  const vibrantAccent = getVibrantHex(palette.accent, '#FF5500', 0.28);
  const vibrantSecondary = getVibrantHex(palette.secondary, '#00F0FF', 0.28);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none fixed inset-0 z-40 select-none will-change-[opacity,box-shadow]"
      style={{
        transform: 'translateZ(0)',
        border: `1px solid ${vibrantAccent}44`,
        opacity: 0.25,
      }}
    >
      {/* Corner ambient glows (softly breathing, guaranteed vibrancy) */}
      <div
        ref={cornerTopRef}
        className="absolute top-0 left-0 w-64 h-64 rounded-br-full blur-3xl pointer-events-none will-change-opacity"
        style={{
          background: `radial-gradient(circle at top left, ${vibrantAccent}, transparent 70%)`,
          opacity: 0.25,
        }}
      />
      <div
        ref={cornerBottomRef}
        className="absolute bottom-0 right-0 w-64 h-64 rounded-tl-full blur-3xl pointer-events-none will-change-opacity"
        style={{
          background: `radial-gradient(circle at bottom right, ${vibrantSecondary}, transparent 70%)`,
          opacity: 0.25,
        }}
      />
    </div>
  );
};

