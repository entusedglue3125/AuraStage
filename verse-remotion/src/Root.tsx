import React from "react";
import { Composition } from "remotion";
import { VerseComposition } from "./VerseComposition";
import { VERSE_STORYBOARD } from "./mdxStoryboard";

export const RemotionRoot: React.FC = () => {
  const frames = Math.round(VERSE_STORYBOARD.durationSec * VERSE_STORYBOARD.fps);
  return (
    <>
      <Composition
        id="VersePromo"
        component={VerseComposition}
        durationInFrames={frames}
        fps={VERSE_STORYBOARD.fps}
        width={1920}
        height={1080}
        defaultProps={{
          storyboard: VERSE_STORYBOARD,
        }}
      />
      <Composition
        id="VersePromoVertical"
        component={VerseComposition}
        durationInFrames={frames}
        fps={VERSE_STORYBOARD.fps}
        width={1080}
        height={1920}
        defaultProps={{
          storyboard: {
            ...VERSE_STORYBOARD,
            width: 1080,
            height: 1920,
          },
        }}
      />
    </>
  );
};
