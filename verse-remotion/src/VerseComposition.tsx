import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig } from "remotion";
import { VERSE_STORYBOARD, type MotionStoryboard } from "./mdxStoryboard";
import { Scene1Intro } from "./scenes/Scene1Intro";
import { Scene2Beat1 } from "./scenes/Scene2Beat1";
import { Scene3Beat2 } from "./scenes/Scene3Beat2";
import { Scene4Beat3 } from "./scenes/Scene4Beat3";
import { Scene5Engines } from "./scenes/Scene5Engines";
import { Scene6Turntable } from "./scenes/Scene6Turntable";
import { Scene7Numbers } from "./scenes/Scene7Numbers";
import { Scene5Outro } from "./scenes/Scene5Outro";
import { PALETTE } from "./theme";

export interface VerseCompositionProps {
  storyboard?: MotionStoryboard;
}

export const VerseComposition: React.FC<VerseCompositionProps> = ({
  storyboard = VERSE_STORYBOARD,
}) => {
  const { fps } = useVideoConfig();

  const byId = Object.fromEntries(storyboard.slides.map((s) => [s.id, s]));
  const s1 = byId.intro ?? VERSE_STORYBOARD.slides[0];
  const s2 = byId.beat1 ?? VERSE_STORYBOARD.slides[1];
  const s3 = byId.beat2 ?? VERSE_STORYBOARD.slides[2];
  const s4 = byId.beat3 ?? VERSE_STORYBOARD.slides[3];
  const s5 = byId.beat4 ?? VERSE_STORYBOARD.slides[4];
  const s6 = byId.beat5 ?? VERSE_STORYBOARD.slides[5];
  const s7 = byId.beat6 ?? VERSE_STORYBOARD.slides[6];
  const s8 = byId.outro ?? VERSE_STORYBOARD.slides[7];

  const totalSec = storyboard.durationSec || 35;
  const f = (sec: number) => Math.round(sec * fps);

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.bg }}>
      {/* 35s Soundtrack sliced cleanly from drop-beat.mp3 (26.084s -> 61.084s) */}
      <Audio
        src={staticFile(storyboard.music)}
        startFrom={f(storyboard.mediaStartSec)}
        volume={(fr) => {
          const fadeIn = Math.min(1, fr / 6);
          const fadeOut = Math.min(1, Math.max(0, (f(totalSec) - fr) / 54));
          return 0.76 * fadeIn * fadeOut;
        }}
      />

      {/* Subtle Beat-Aligned Micro SFX Cues across 35s */}
      <Sequence from={f(0.10)} durationInFrames={15}>
        <Audio src={staticFile("assets/sfx/click_003.ogg")} volume={0.16} />
      </Sequence>
      <Sequence from={f(1.52)} durationInFrames={20}>
        <Audio src={staticFile("assets/sfx/drop_002.ogg")} volume={0.22} />
      </Sequence>
      <Sequence from={f(4.06)} durationInFrames={22}>
        <Audio src={staticFile("assets/sfx/switch_002.ogg")} volume={0.18} />
      </Sequence>
      <Sequence from={f(5.80)} durationInFrames={22}>
        <Audio src={staticFile("assets/sfx/switch_006.ogg")} volume={0.20} />
      </Sequence>
      <Sequence from={f(7.08)} durationInFrames={16}>
        <Audio src={staticFile("assets/sfx/bong_001.ogg")} volume={0.18} />
      </Sequence>
      <Sequence from={f(10.90)} durationInFrames={22}>
        <Audio src={staticFile("assets/sfx/switch_002.ogg")} volume={0.18} />
      </Sequence>
      <Sequence from={f(12.00)} durationInFrames={20}>
        <Audio src={staticFile("assets/sfx/drop_002.ogg")} volume={0.22} />
      </Sequence>
      <Sequence from={f(17.30)} durationInFrames={22}>
        <Audio src={staticFile("assets/sfx/switch_006.ogg")} volume={0.20} />
      </Sequence>
      <Sequence from={f(22.80)} durationInFrames={20}>
        <Audio src={staticFile("assets/sfx/drop_002.ogg")} volume={0.22} />
      </Sequence>
      <Sequence from={f(27.60)} durationInFrames={16}>
        <Audio src={staticFile("assets/sfx/switch_002.ogg")} volume={0.20} />
      </Sequence>
      <Sequence from={f(31.80)} durationInFrames={18}>
        <Audio src={staticFile("assets/sfx/bong_001.ogg")} volume={0.24} />
      </Sequence>

      {/* 8 Choreography Acts */}
      <Sequence from={f(s1.startSec)} durationInFrames={f(s1.durationSec)}>
        <Scene1Intro headline={s1.headline} />
      </Sequence>

      <Sequence from={f(s2.startSec)} durationInFrames={f(s2.durationSec)}>
        <Scene2Beat1 headline={s2.headline} />
      </Sequence>

      <Sequence from={f(s3.startSec)} durationInFrames={f(s3.durationSec)}>
        <Scene3Beat2 headline={s3.headline} />
      </Sequence>

      <Sequence from={f(s4.startSec)} durationInFrames={f(s4.durationSec)}>
        <Scene4Beat3 headline={s4.headline} />
      </Sequence>

      <Sequence from={f(s5.startSec)} durationInFrames={f(s5.durationSec)}>
        <Scene5Engines headline={s5.headline} />
      </Sequence>

      <Sequence from={f(s6.startSec)} durationInFrames={f(s6.durationSec)}>
        <Scene6Turntable headline={s6.headline} />
      </Sequence>

      <Sequence from={f(s7.startSec)} durationInFrames={f(s7.durationSec)}>
        <Scene7Numbers headline={s7.headline} />
      </Sequence>

      <Sequence from={f(s8.startSec)} durationInFrames={f(s8.durationSec)}>
        <Scene5Outro headline={s8.headline} tagline={s8.tagline} />
      </Sequence>
    </AbsoluteFill>
  );
};
