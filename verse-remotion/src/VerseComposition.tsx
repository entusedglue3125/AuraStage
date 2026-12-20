import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig } from "remotion";
import { VERSE_STORYBOARD, type MotionStoryboard } from "./mdxStoryboard";
import { Scene1Hook } from "./scenes/Scene1Hook";
import { Scene2AudioSweep } from "./scenes/Scene2AudioSweep";
import { Scene3CursorTuning } from "./scenes/Scene3CursorTuning";
import { Scene4FilmstripFlip } from "./scenes/Scene4FilmstripFlip";
import { Scene5RustProof } from "./scenes/Scene5RustProof";
import { Scene6TactileOutro } from "./scenes/Scene6TactileOutro";
import { PALETTE } from "./theme";

export interface VerseCompositionProps {
  storyboard?: MotionStoryboard;
}

const SFX_CUES: Array<{ atSec: number; durFrames: number; file: string; volume: number }> = [
  // Act 1: Underline draw -> Smash into warm amber Verse beat
  { atSec: 0.28, durFrames: 12, file: "assets/sfx/click_003.ogg", volume: 0.20 },
  { atSec: 1.80, durFrames: 20, file: "assets/sfx/drop_002.ogg", volume: 0.24 },
  // Act 2: Contrast Slams ("Every word." -> "In motion.") -> Wireframe Notch & Marquee -> Pills
  { atSec: 3.00, durFrames: 16, file: "assets/sfx/switch_002.ogg", volume: 0.22 },
  { atSec: 3.65, durFrames: 14, file: "assets/sfx/click_003.ogg", volume: 0.24 },
  { atSec: 4.30, durFrames: 18, file: "assets/sfx/drop_002.ogg", volume: 0.22 },
  { atSec: 5.50, durFrames: 18, file: "assets/sfx/switch_006.ogg", volume: 0.20 },
  { atSec: 6.75, durFrames: 10, file: "assets/sfx/letter-down-02.ogg", volume: 0.16 },
  { atSec: 7.03, durFrames: 10, file: "assets/sfx/letter-down-07.ogg", volume: 0.16 },
  { atSec: 7.31, durFrames: 10, file: "assets/sfx/letter-up-03.ogg", volume: 0.18 },
  { atSec: 7.60, durFrames: 10, file: "assets/sfx/letter-down-01.ogg", volume: 0.16 },
  { atSec: 8.10, durFrames: 20, file: "assets/sfx/switch_002.ogg", volume: 0.22 },
  // Act 3: Cursor preset clicks & drag
  { atSec: 9.83, durFrames: 12, file: "assets/sfx/click_001.ogg", volume: 0.24 },
  { atSec: 10.80, durFrames: 12, file: "assets/sfx/click_003.ogg", volume: 0.24 },
  { atSec: 11.77, durFrames: 12, file: "assets/sfx/click_001.ogg", volume: 0.24 },
  { atSec: 12.73, durFrames: 12, file: "assets/sfx/click_003.ogg", volume: 0.24 },
  { atSec: 13.33, durFrames: 14, file: "assets/sfx/switch_006.ogg", volume: 0.20 },
  // Act 4: Curved Filmstrip -> Beat-synced Page-Flip flips (every ~38f = 0.633s)
  { atSec: 15.00, durFrames: 18, file: "assets/sfx/drop_002.ogg", volume: 0.24 },
  { atSec: 18.33, durFrames: 16, file: "assets/sfx/switch_002.ogg", volume: 0.20 },
  { atSec: 18.96, durFrames: 12, file: "assets/sfx/letter-down-02.ogg", volume: 0.18 },
  { atSec: 19.60, durFrames: 12, file: "assets/sfx/letter-down-07.ogg", volume: 0.18 },
  { atSec: 20.23, durFrames: 12, file: "assets/sfx/letter-down-01.ogg", volume: 0.18 },
  { atSec: 20.86, durFrames: 12, file: "assets/sfx/letter-up-03.ogg", volume: 0.18 },
  { atSec: 21.50, durFrames: 12, file: "assets/sfx/letter-down-02.ogg", volume: 0.18 },
  { atSec: 22.13, durFrames: 12, file: "assets/sfx/letter-down-07.ogg", volume: 0.18 },
  // Act 5: HyperFrames Contrast Slams ("Zero Electron." -> "Pure Rust core.") -> Pipeline Split
  { atSec: 23.00, durFrames: 18, file: "assets/sfx/switch_006.ogg", volume: 0.22 },
  { atSec: 23.83, durFrames: 16, file: "assets/sfx/click_003.ogg", volume: 0.22 },
  { atSec: 24.60, durFrames: 18, file: "assets/sfx/drop_002.ogg", volume: 0.22 },
  // Act 6: HyperFrames SVG Blueprint -> Macro Sweep -> Embossed Lockup -> CTA Click
  { atSec: 29.00, durFrames: 18, file: "assets/sfx/switch_002.ogg", volume: 0.20 },
  { atSec: 29.95, durFrames: 18, file: "assets/sfx/drop_002.ogg", volume: 0.20 },
  { atSec: 30.60, durFrames: 22, file: "assets/sfx/bong_001.ogg", volume: 0.15 },
  { atSec: 31.65, durFrames: 14, file: "assets/sfx/click_001.ogg", volume: 0.22 },
];

export const VerseComposition: React.FC<VerseCompositionProps> = ({
  storyboard = VERSE_STORYBOARD,
}) => {
  const { fps } = useVideoConfig();

  const byId = Object.fromEntries(storyboard.slides.map((s) => [s.id, s]));
  const s1 = byId.hook ?? VERSE_STORYBOARD.slides[0];
  const s2 = byId.audio ?? VERSE_STORYBOARD.slides[1];
  const s3 = byId.tuning ?? VERSE_STORYBOARD.slides[2];
  const s4 = byId.engines ?? VERSE_STORYBOARD.slides[3];
  const s5 = byId.rust ?? VERSE_STORYBOARD.slides[4];
  const s6 = byId.outro ?? VERSE_STORYBOARD.slides[5];

  const totalSec = storyboard.durationSec || 33;
  const f = (sec: number) => Math.round(sec * fps);

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.bg }}>
      {/* 33s Master Soundtrack normalized ~-13.8 LUFS with smooth end fade */}
      <Audio
        src={staticFile(storyboard.music)}
        startFrom={f(storyboard.mediaStartSec)}
        volume={(fr) => {
          const fadeIn = Math.min(1, fr / 4);
          const fadeOut = Math.min(1, Math.max(0, (f(totalSec) - fr) / 56));
          return 0.86 * fadeIn * fadeOut;
        }}
      />

      {SFX_CUES.map((cue, idx) => (
        <Sequence key={`${cue.atSec}-${idx}`} from={f(cue.atSec)} durationInFrames={cue.durFrames}>
          <Audio src={staticFile(cue.file)} volume={cue.volume} />
        </Sequence>
      ))}

      <Sequence from={f(s1.startSec)} durationInFrames={f(s1.durationSec)}>
        <Scene1Hook headline={s1.headline} />
      </Sequence>

      <Sequence from={f(s2.startSec)} durationInFrames={f(s2.durationSec)}>
        <Scene2AudioSweep headline={s2.headline} />
      </Sequence>

      <Sequence from={f(s3.startSec)} durationInFrames={f(s3.durationSec)}>
        <Scene3CursorTuning headline={s3.headline} />
      </Sequence>

      <Sequence from={f(s4.startSec)} durationInFrames={f(s4.durationSec)}>
        <Scene4FilmstripFlip headline={s4.headline} />
      </Sequence>

      <Sequence from={f(s5.startSec)} durationInFrames={f(s5.durationSec)}>
        <Scene5RustProof headline={s5.headline} />
      </Sequence>

      <Sequence from={f(s6.startSec)} durationInFrames={f(s6.durationSec)}>
        <Scene6TactileOutro headline={s6.headline} tagline={s6.tagline} />
      </Sequence>
    </AbsoluteFill>
  );
};
