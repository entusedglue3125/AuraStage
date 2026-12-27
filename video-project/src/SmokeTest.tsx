import React from 'react';
import { AbsoluteFill } from 'remotion';

export const SmokeTest: React.FC = () => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#050507',
        color: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'sans-serif',
        fontSize: 72,
        fontWeight: 700,
      }}
    >
      Verse Motion Toolchain Ready
    </AbsoluteFill>
  );
};
