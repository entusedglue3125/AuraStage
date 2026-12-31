import React, { useEffect, useState } from 'react';
import { AudioSpectrum, ColorPalette } from '../../types/aurastage';

interface AlbumCoverBgProps {
  artworkUrl: string;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

export const AlbumCoverBg: React.FC<AlbumCoverBgProps> = React.memo(({ artworkUrl, palette }) => {
  const [displayedArt, setDisplayedArt] = useState(artworkUrl);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (artworkUrl === displayedArt) return;
    setFading(true);
    const t = window.setTimeout(() => {
      setDisplayedArt(artworkUrl);
      setFading(false);
    }, 280);
    return () => window.clearTimeout(t);
  }, [artworkUrl, displayedArt]);

  // Richer atmospheric album tint + high-contrast readability scrim (zero beat strobing)
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ zIndex: 0, contain: 'strict' }}>
      {/* Blurred album artwork with richer saturation and smooth track cross-fade */}
      <div
        className="absolute inset-[-10%] w-[120%] h-[120%] bg-cover bg-center"
        style={{
          backgroundImage: displayedArt ? `url(${displayedArt})` : undefined,
          backgroundColor: palette.background,
          filter: 'blur(42px) brightness(0.46) saturate(1.55)',
          transform: 'scale(1.08) translateZ(0)',
          opacity: fading ? 0.45 : 1,
          transition: 'opacity 420ms ease-out, background-color 800ms ease-out',
        }}
      />

      {/* Center readability scrim + crisp outer vignette */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 48%, rgba(6,6,10,0.28) 0%, rgba(6,6,10,0.48) 46%, ${palette.background}ee 92%)`,
          transition: 'background 800ms ease-out',
        }}
      />

      {/* Calm dual-tone atmospheric wash (alpha-composited, avoids X11 blend-mode readback cost) */}
      <div
        className="absolute inset-0"
        style={{
          opacity: 0.32,
          background: `radial-gradient(circle at 28% 35%, ${palette.accent}55, transparent 58%), radial-gradient(circle at 74% 66%, ${palette.secondary}44, transparent 60%)`,
          transition: 'opacity 600ms ease-out',
        }}
      />
    </div>
  );
}, (prev, next) =>
  prev.artworkUrl === next.artworkUrl &&
  prev.palette === next.palette
);
