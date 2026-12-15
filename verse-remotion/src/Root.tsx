import React from "react";
import { Composition } from "remotion";
import { VerseComposition } from "./VerseComposition";
import { VERSE_STORYBOARD } from "./mdxStoryboard";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="VersePromo"
        component={VerseComposition}
        durationInFrames={VERSE_STORYBOARD.durationSec * VERSE_STORYBOARD.fps}
        fps={VERSE_STORYBOARD.fps}
        width={1920}
        height={1080}
        defaultProps={{
          storyboard: VERSE_STORYBOARD,
        }}
      />
    </>
  );
};
