import React from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/needle';

interface BeatGlowRimProps {
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  enabled: boolean;
}

export const BeatGlowRim: React.FC<BeatGlowRimProps> = ({ palette, spectrum, enabled }) => {
  if (!enabled) return null;

  // Reactivity driven by bass and overall audio energy
  const pulseFactor = 0.4 + spectrum.bass * 0.6;
  const blurPx = Math.round(12 + spectrum.bass * 28);
  const spreadPx = Math.round(2 + spectrum.bass * 6);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 transition-all duration-75 ease-out"
      style={{
        boxShadow: `
          inset 0 0 ${blurPx}px ${spreadPx}px ${palette.accent}${Math.round(pulseFactor * 220).toString(16).padStart(2, '0')},
          inset 0 0 ${blurPx * 2}px ${spreadPx}px ${palette.dominant}${Math.round(pulseFactor * 140).toString(16).padStart(2, '0')},
          0 0 ${blurPx}px ${spreadPx}px ${palette.accent}${Math.round(pulseFactor * 180).toString(16).padStart(2, '0')}
        `,
        border: `1.5px solid ${palette.accent}${Math.round(pulseFactor * 255).toString(16).padStart(2, '0')}`,
      }}
    >
      {/* Corner energy accents */}
      <div
        className="absolute top-0 left-0 w-32 h-32 rounded-br-full blur-xl pointer-events-none transition-opacity duration-100"
        style={{
          background: `radial-gradient(circle at top left, ${palette.accent}, transparent 70%)`,
          opacity: 0.3 + spectrum.bass * 0.7,
        }}
      />
      <div
        className="absolute bottom-0 right-0 w-32 h-32 rounded-tl-full blur-xl pointer-events-none transition-opacity duration-100"
        style={{
          background: `radial-gradient(circle at bottom right, ${palette.secondary}, transparent 70%)`,
          opacity: 0.3 + spectrum.bass * 0.7,
        }}
      />
    </div>
  );
};
