import React from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/needle';

interface AlbumCoverBgProps {
  artworkUrl: string;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const AlbumCoverBg: React.FC<AlbumCoverBgProps> = ({ artworkUrl, palette, spectrum }) => {
  const scale = 1.05 + spectrum.bass * 0.04;

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ zIndex: 0 }}>
      {/* Blurred, scaled background cover art */}
      <div
        className="absolute inset-[-10%] w-[120%] h-[120%] bg-cover bg-center transition-transform duration-100 ease-out"
        style={{
          backgroundImage: `url(${artworkUrl})`,
          filter: 'blur(48px) brightness(0.4) saturate(1.4)',
          transform: `scale(${scale})`,
        }}
      />

      {/* Radial vignette mask for high contrast text readability */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 30%, ${palette.background} 90%)`,
        }}
      />

      {/* Accent color wash overlay */}
      <div
        className="absolute inset-0 opacity-20 mix-blend-color"
        style={{
          background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
        }}
      />
    </div>
  );
};
