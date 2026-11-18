import React from 'react';
import { AudioSpectrum, ColorPalette, LyricLine, NeedleMotionSettings, TrackState } from '../../types/needle';
import { BigWordsMode } from './BigWordsMode';
import { LensMode } from './LensMode';
import { LinesMode } from './LinesMode';
import { StarsMode } from './StarsMode';
import { TerminalMode } from './TerminalMode';

interface LyricsStageProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  settings: NeedleMotionSettings;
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
    </div>
  );
};
