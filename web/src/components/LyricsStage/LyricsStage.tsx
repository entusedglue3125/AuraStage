import React, { useMemo } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine, AuraStageMotionSettings, TrackState } from '../../types/aurastage';
import { clampTextScalePct, resolveFontStack, resolveKineticColors } from '../../services/typography';
import { BigWordsMode } from './BigWordsMode';
import { LensMode } from './LensMode';
import { LinesMode } from './LinesMode';
import { StarsMode } from './StarsMode';
import { TerminalMode } from './TerminalMode';
import { ShipMode } from './ShipMode';
import { VisualMode } from './VisualMode';
import { BranchesMode } from './BranchesMode';
import { WebMode } from './WebMode';
import { ConstellationMode } from './ConstellationMode';
import { BubbleMode } from './BubbleMode';

interface LyricsStageProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  onSeek?: (seconds: number) => void;
}

export const LyricsStage: React.FC<LyricsStageProps> = ({
  lines,
  currentTimeMs,
  track,
  settings,
  palette,
  spectrum,
  onSeek,
}) => {
  const effectivePalette = useMemo(
    () =>
      resolveKineticColors({
        style: settings.style,
        palette,
        matchAlbumCover: settings.matchAlbumCover,
        lyricColor: settings.lyricColor,
        highlightColor: settings.highlightColor,
        secondaryColor: settings.secondaryColor,
      }),
    [
      settings.style,
      palette,
      settings.matchAlbumCover,
      settings.lyricColor,
      settings.highlightColor,
      settings.secondaryColor,
    ],
  );

  const fontStack = useMemo(() => resolveFontStack(settings.fontFamily), [settings.fontFamily]);
  const textScale = clampTextScalePct(settings.textScalePct) / 100;

  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden"
      style={{
        zIndex: 10,
        fontFamily: fontStack,
      }}
    >
      {/* Outer style-transition fade wrapper (animate-node-enter kept separate from scale transform) */}
      <div
        key={settings.style}
        className="w-full h-full flex items-center justify-center animate-node-enter"
      >
        <div
          className="w-full h-full flex items-center justify-center"
          style={{
            transform: `scale(${textScale.toFixed(3)}) translateZ(0)`,
            transformOrigin: 'center center',
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
      {settings.style === 'big_words' && (
        <BigWordsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          settings={settings}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'lines' && (
        <LinesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
          onSeek={onSeek}
        />
      )}

      {settings.style === 'lens' && (
        <LensMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'stars' && (
        <StarsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'terminal' && (
        <TerminalMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {(settings.style === 'ship' || settings.style === 'flow') && (
        <ShipMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'visual' && (
        <VisualMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'branches' && (
        <BranchesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'web' && (
        <WebMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'constellation' && (
        <ConstellationMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'bubble' && (
        <BubbleMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}
        </div>
      </div>
    </div>
  );
};
