import React from 'react';
import { Composition } from 'remotion';
import { VIDEO } from '../contracts/design-tokens';
import voTimings from '../contracts/vo-timings.json';
import { Master } from './Master';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="VerseV3"
      component={Master}
      durationInFrames={voTimings.total_frames}
      fps={VIDEO.fps}
      width={VIDEO.width}
      height={VIDEO.height}
    />
  );
};
