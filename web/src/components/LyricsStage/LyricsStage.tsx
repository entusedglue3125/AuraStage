import React from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, AuraStageMotionSettings, TrackState } from '../../types/aurastage';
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
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden" style={{ zIndex: 10 }}>
      <div
        key={settings.style}
        className="w-full h-full flex items-center justify-center animate-node-enter"
      >
      {settings.style === 'big_words' && (
        <BigWordsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          settings={settings}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'lines' && (
        <LinesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
          onSeek={onSeek}
        />
      )}

      {settings.style === 'lens' && (
        <LensMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'stars' && (
        <StarsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'terminal' && (
        <TerminalMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {(settings.style === 'ship' || settings.style === 'flow') && (
        <ShipMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'visual' && (
        <VisualMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'branches' && (
        <BranchesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'web' && (
        <WebMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'constellation' && (
        <ConstellationMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'bubble' && (
        <BubbleMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={palette}
          spectrum={spectrum}
        />
      )}
      </div>
    </div>
  );
};
