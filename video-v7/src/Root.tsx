import React from 'react';
import { Composition } from 'remotion';
import { VIDEO } from '../contracts/design-tokens';
import { Master } from './Master';

export const Root: React.FC = () => {
  return (
    <Composition
      id="VerseV7"
      component={Master}
      durationInFrames={VIDEO.totalFrames}
      fps={VIDEO.fps}
      width={VIDEO.width}
      height={VIDEO.height}
    />
  );
};
