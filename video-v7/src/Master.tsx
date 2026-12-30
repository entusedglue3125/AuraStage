import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { COLORS, getScene } from '../contracts/design-tokens';
import { FilmFinish } from '../contracts/motion-primitives';
import { Scene1Hook } from './scenes/Scene1Hook';
import { Scene2NotchGlass } from './scenes/Scene2NotchGlass';
import { Scene3WorldsClick } from './scenes/Scene3WorldsClick';
import { Scene4StandByStudio } from './scenes/Scene4StandByStudio';
import { Scene5TechStack } from './scenes/Scene5TechStack';
import { Scene6Outro } from './scenes/Scene6Outro';

export const Master: React.FC = () => {
  const s1 = getScene('scene1_hook');
  const s2 = getScene('scene2_notch_glass');
  const s3 = getScene('scene3_kinetic_beat');
  const s4 = getScene('scene4_standby_studio');
  const s5 = getScene('scene5_tech_stack');
  const s6 = getScene('scene6_outro');

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {/* Cleanly separated 3-layer audio stems (ElevenLabs human VO) */}
      <Audio src={staticFile('audio/voiceover_elevenlabs.wav')} volume={1.0} />
      <Audio src={staticFile('audio/music.wav')} volume={1.0} />
      <Audio src={staticFile('audio/sfx-master.wav')} volume={1.0} />

      <Sequence from={s1.start_frame} durationInFrames={s1.duration_frames}>
        <Scene1Hook />
      </Sequence>

      <Sequence from={s2.start_frame} durationInFrames={s2.duration_frames}>
        <Scene2NotchGlass />
      </Sequence>

      <Sequence from={s3.start_frame} durationInFrames={s3.duration_frames}>
        <Scene3WorldsClick />
      </Sequence>

      <Sequence from={s4.start_frame} durationInFrames={s4.duration_frames}>
        <Scene4StandByStudio />
      </Sequence>

      <Sequence from={s5.start_frame} durationInFrames={s5.duration_frames}>
        <Scene5TechStack />
      </Sequence>

      <Sequence from={s6.start_frame} durationInFrames={s6.duration_frames}>
        <Scene6Outro />
      </Sequence>

      {/* Unifying 1.7% monochrome grain + subtle optical vignette (stays crisp on light cards) */}
      <FilmFinish grainOpacity={0.017} vignetteOpacity={0.08} />
    </AbsoluteFill>
  );
};
