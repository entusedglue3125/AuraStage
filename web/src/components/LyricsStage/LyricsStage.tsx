import React from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, AuraStageMotionSettings, TrackState } from '../../types/aurastage';
import { BigWordsMode } from './BigWordsMode';
import { LensMode } from './LensMode';
import { LinesMode } from './LinesMode';
import { StarsMode } from './StarsMode';
import { TerminalMode } from './TerminalMode';
import { ConstellationMode } from './ConstellationMode';
import { FlowMode } from './FlowMode';
import { BranchesMode } from './BranchesMode';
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

      {settings.style === 'constellation' && (
        <ConstellationMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={palette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'flow' && (
        <FlowMode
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
  );
};
