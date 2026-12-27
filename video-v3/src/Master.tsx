import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { COLORS } from '../contracts/design-tokens';
import { MonochromeFilmGrain } from '../contracts/motion-primitives';
import voTimings from '../contracts/vo-timings.json';
import { Beat1Hook, Beat2Reveal, Beat3NotchGlass } from './scenes/act1';
import { Beat4Engines, Beat5ClickThrough, Beat6StandBy } from './scenes/act2';
import { Beat7Studio, Beat8UnderHood, Beat9Outro } from './scenes/act3';

const BEAT_COMPONENTS: Record<string, React.FC> = {
  beat1_hook: Beat1Hook,
  beat2_reveal: Beat2Reveal,
  beat3_notch_glass: Beat3NotchGlass,
  beat4_engines: Beat4Engines,
  beat5_clickthrough: Beat5ClickThrough,
  beat6_standby: Beat6StandBy,
  beat7_studio: Beat7Studio,
  beat8_underhood: Beat8UnderHood,
  beat9_outro: Beat9Outro,
};

export const Master: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.base }}>
      <Audio src={staticFile('audio/mix-master.wav')} />
      {voTimings.beats.map((beat) => {
        const SceneComponent = BEAT_COMPONENTS[beat.id];
        if (!SceneComponent) {
          throw new Error(`Unknown beat id in vo-timings.json: ${beat.id}`);
        }
        const durationInFrames = beat.end_frame - beat.start_frame;
        return (
          <Sequence
            key={beat.id}
            name={`B${beat.index}-${beat.id}`}
            from={beat.start_frame}
            durationInFrames={durationInFrames}
          >
            <SceneComponent />
          </Sequence>
        );
      })}
      <MonochromeFilmGrain opacity={0.012} />
    </AbsoluteFill>
  );
};
