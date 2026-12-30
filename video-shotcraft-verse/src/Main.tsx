import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FlashCut } from './lib/FlashCut';
import { GlassCaption } from './lib/Polish';
import { CAPTIONS, FLASH_CUTS, SFX, SHOTS, TITLE_CARDS, TOTAL_FRAMES } from './timeline';
import { TOKENS } from './tokens';
import { Scene01Open } from './scenes/Scene01Open';
import { Scene02Island } from './scenes/Scene02Island';
import { TitleBridge } from './scenes/TitleBridge';
import { Scene04QuadWorlds } from './scenes/Scene04QuadWorlds';
import { Scene05ClickThrough } from './scenes/Scene05ClickThrough';
import { Scene07StandBy } from './scenes/Scene07StandBy';
import { Scene08Studio } from './scenes/Scene08Studio';
import { Scene09RustEngine } from './scenes/Scene09RustEngine';
import { Scene10Outro } from './scenes/Scene10Outro';

export interface VersePromoProps {
  bgm?: boolean;
}

const CaptionLayer: React.FC<{ text: string; duration: number }> = ({ text, duration }) => {
  const frame = useCurrentFrame();
  return <GlassCaption text={text} duration={duration} frame={frame} />;
};

export const VersePromoMain: React.FC<VersePromoProps> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ background: TOKENS.bg, overflow: 'hidden' }}>
      {/* Visual Shots */}
      <Sequence from={SHOTS.s01_open.from} durationInFrames={SHOTS.s01_open.duration} name="S01 Open">
        <Scene01Open duration={SHOTS.s01_open.duration} />
      </Sequence>
      <Sequence from={SHOTS.s02_island.from} durationInFrames={SHOTS.s02_island.duration} name="S02 Island">
        <Scene02Island duration={SHOTS.s02_island.duration} />
      </Sequence>
      <Sequence from={SHOTS.s03_bridge1.from} durationInFrames={SHOTS.s03_bridge1.duration} name="S03 Bridge 1">
        <TitleBridge
          tag={TITLE_CARDS.s03_bridge1.tag}
          text={TITLE_CARDS.s03_bridge1.text}
          sub={TITLE_CARDS.s03_bridge1.sub}
          duration={SHOTS.s03_bridge1.duration}
        />
      </Sequence>
      <Sequence from={SHOTS.s04_quad.from} durationInFrames={SHOTS.s04_quad.duration} name="S04 Quad Worlds">
        <Scene04QuadWorlds duration={SHOTS.s04_quad.duration} />
      </Sequence>
      <Sequence from={SHOTS.s05_code.from} durationInFrames={SHOTS.s05_code.duration} name="S05 Click-Through">
        <Scene05ClickThrough duration={SHOTS.s05_code.duration} />
      </Sequence>
      <Sequence from={SHOTS.s06_bridge2.from} durationInFrames={SHOTS.s06_bridge2.duration} name="S06 Bridge 2">
        <TitleBridge
          tag={TITLE_CARDS.s06_bridge2.tag}
          text={TITLE_CARDS.s06_bridge2.text}
          sub={TITLE_CARDS.s06_bridge2.sub}
          duration={SHOTS.s06_bridge2.duration}
        />
      </Sequence>
      <Sequence from={SHOTS.s07_standby.from} durationInFrames={SHOTS.s07_standby.duration} name="S07 StandBy">
        <Scene07StandBy duration={SHOTS.s07_standby.duration} />
      </Sequence>
      <Sequence from={SHOTS.s08_studio.from} durationInFrames={SHOTS.s08_studio.duration} name="S08 Studio">
        <Scene08Studio duration={SHOTS.s08_studio.duration} />
      </Sequence>
      <Sequence from={SHOTS.s09_rust.from} durationInFrames={SHOTS.s09_rust.duration} name="S09 Rust Engine">
        <Scene09RustEngine duration={SHOTS.s09_rust.duration} />
      </Sequence>
      <Sequence from={SHOTS.s10_outro.from} durationInFrames={SHOTS.s10_outro.duration} name="S10 Outro">
        <Scene10Outro duration={SHOTS.s10_outro.duration} />
      </Sequence>

      {/* Warm-white/amber FlashCut seams (3 total, >=16 beats apart per R4) */}
      {FLASH_CUTS.map((fc) => (
        <Sequence key={fc.id} from={fc.from} durationInFrames={fc.duration} name={fc.id}>
          <FlashCut duration={fc.duration} />
        </Sequence>
      ))}

      {/* Bottom Q11-compliant glass narrative captions */}
      {CAPTIONS.map((cap) => (
        <Sequence key={cap.id} from={cap.from} durationInFrames={cap.duration} name={cap.id}>
          <CaptionLayer text={cap.text} duration={cap.duration} />
        </Sequence>
      ))}

      {/* Beat-synced BGM (toggled via inputProps.bgm so one bundle outputs BGM+SFX and SFX-only) */}
      {bgm ? (
        <Sequence from={0} durationInFrames={TOTAL_FRAMES} name="BGM">
          <Audio src={staticFile('audio/bgm/house-vibez-cut.mp3')} volume={0.46} />
        </Sequence>
      ) : null}

      {/* Freesound CC0 SFX cues (peak-aligned & offset-compensated) */}
      {SFX.map((cue) => (
        <Sequence key={cue.id} from={cue.from} durationInFrames={cue.duration} name={`sfx:${cue.id}`}>
          <Audio src={staticFile(cue.src)} volume={cue.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
