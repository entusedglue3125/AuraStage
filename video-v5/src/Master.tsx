import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { COLORS, getScene } from '@contracts/design-tokens';
import { MonochromeGrain } from '@contracts/motion-primitives';
import { Scene1Hook } from './scenes/Scene1Hook';
import { Scene2NotchGlass } from './scenes/Scene2NotchGlass';
import { Scene3KineticBeat } from './scenes/Scene3KineticBeat';
import { Scene4StandByStudio } from './scenes/Scene4StandByStudio';
import { Scene5TechStack } from './scenes/Scene5TechStack';
import { Scene6Outro } from './scenes/Scene6Outro';

const s1 = getScene('scene1_hook');
const s2 = getScene('scene2_notch_glass');
const s3 = getScene('scene3_kinetic_beat');
const s4 = getScene('scene4_standby_studio');
const s5 = getScene('scene5_tech_stack');
const s6 = getScene('scene6_outro');

export const Master: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <Audio src={staticFile('audio/mix-master.wav')} />

      <Sequence from={s1.start_frame} durationInFrames={s1.duration_frames} name="Scene1_Hook">
        <Scene1Hook />
      </Sequence>

      <Sequence from={s2.start_frame} durationInFrames={s2.duration_frames} name="Scene2_NotchGlass">
        <Scene2NotchGlass />
      </Sequence>

      <Sequence from={s3.start_frame} durationInFrames={s3.duration_frames} name="Scene3_KineticBeat">
        <Scene3KineticBeat />
      </Sequence>

      <Sequence from={s4.start_frame} durationInFrames={s4.duration_frames} name="Scene4_StandByStudio">
        <Scene4StandByStudio />
      </Sequence>

      <Sequence from={s5.start_frame} durationInFrames={s5.duration_frames} name="Scene5_TechStack">
        <Scene5TechStack />
      </Sequence>

      <Sequence from={s6.start_frame} durationInFrames={s6.duration_frames} name="Scene6_Outro">
        <Scene6Outro />
      </Sequence>

      {/* Anti-banding monochrome luma grain across master output */}
      <MonochromeGrain opacity={0.014} />
    </AbsoluteFill>
  );
};
