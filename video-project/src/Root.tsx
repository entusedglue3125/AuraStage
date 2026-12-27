import React from 'react';
import { Composition } from 'remotion';
import { SmokeTest } from './SmokeTest';
import { VerseExplainer } from './VerseExplainer';
import { FPS, HEIGHT, TOTAL_FRAMES, WIDTH } from './theme';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="VerseExplainer"
        component={VerseExplainer}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      <Composition
        id="SmokeTest"
        component={SmokeTest}
        durationInFrames={60}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
    </>
  );
};
