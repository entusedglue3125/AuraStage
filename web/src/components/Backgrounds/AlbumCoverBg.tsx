import React from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/aurastage';

interface AlbumCoverBgProps {
  artworkUrl: string;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const AlbumCoverBg: React.FC<AlbumCoverBgProps> = ({ artworkUrl, palette, spectrum }) => {
  // Keep blurred album artwork completely static so WebKit caches the 36px blur once per track.
  // Drive beat reactivity strictly via lightweight opacity on the overlay wash.
  const pulseOpacity = Math.min(0.38, 0.16 + spectrum.bass * 0.22);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ zIndex: 0, contain: 'strict' }}>
      {/* Static blurred cover art — zero per-frame transform invalidation */}
      <div
        className="absolute inset-[-10%] w-[120%] h-[120%] bg-cover bg-center"
        style={{
          backgroundImage: artworkUrl ? `url(${artworkUrl})` : undefined,
          backgroundColor: palette.background,
          filter: 'blur(36px) brightness(0.4) saturate(1.4)',
          transform: 'scale(1.08) translateZ(0)',
        }}
      />

      {/* Radial vignette mask for high contrast text readability */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 30%, ${palette.background} 90%)`,
        }}
      />

      {/* Lightweight beat-reactive accent wash (opacity-only, zero blur recomputation) */}
      <div
        className="absolute inset-0 mix-blend-color"
        style={{
          opacity: pulseOpacity,
          background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
        }}
      />
    </div>
  );
};
