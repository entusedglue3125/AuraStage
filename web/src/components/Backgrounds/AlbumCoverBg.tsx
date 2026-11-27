import React from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/aurastage';

interface AlbumCoverBgProps {
  artworkUrl: string;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const AlbumCoverBg: React.FC<AlbumCoverBgProps> = ({ artworkUrl, palette }) => {
  // Keep blurred album artwork and accent wash completely calm so there is zero beat strobing.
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
          transition: 'background-color 900ms ease-out',
        }}
      />

      {/* Radial vignette mask for high contrast text readability */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 30%, ${palette.background} 90%)`,
        }}
      />

      {/* Calm, non-strobing album color atmosphere */}
      <div
        className="absolute inset-0 mix-blend-color"
        style={{
          opacity: 0.22,
          background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
          transition: 'opacity 600ms ease-out',
        }}
      />
    </div>
  );
};
