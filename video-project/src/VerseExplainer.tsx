import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { loadFont as loadJakarta } from '@remotion/google-fonts/PlusJakartaSans';
import { loadFont as loadInstrument } from '@remotion/google-fonts/InstrumentSerif';
import { loadFont as loadJetBrains } from '@remotion/google-fonts/JetBrainsMono';
import { Act1Hook } from './scenes/Act1Hook';
import { Act2BrandReveal } from './scenes/Act2BrandReveal';
import { Act3Walkthrough } from './scenes/Act3Walkthrough';
import { Act4UnderTheHood } from './scenes/Act4UnderTheHood';
import { Act5Outro } from './scenes/Act5Outro';
import { COLORS, SECTIONS } from './theme';

loadJakarta('normal', { weights: ['500', '600', '700', '800'], subsets: ['latin'] });
loadInstrument('italic', { weights: ['400'], subsets: ['latin'] });
loadJetBrains('normal', { weights: ['500', '600', '700', '800'], subsets: ['latin'] });

export const VerseExplainer: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bgPure }}>
      {/* Master 120 BPM Electronic Rhythm Bed + Layered UI SFX */}
      <Audio src={staticFile('audio/soundtrack.wav')} volume={0.95} />

      {/* Act 1: Pattern-Interrupt Hook (0:00 - 0:05 · Beats 0..10 · f=0..300) */}
      <Sequence from={SECTIONS.hook_start} durationInFrames={300}>
        <Act1Hook />
      </Sequence>

      {/* Act 2: Brand Grid Reveal — ShotCraft BrandFrameSnap (0:05 - 0:10 · Beats 10..20 · f=300..600) */}
      <Sequence from={SECTIONS.brand_reveal} durationInFrames={300}>
        <Act2BrandReveal globalStart={SECTIONS.brand_reveal} />
      </Sequence>

      {/* Act 3: Fun Hero Walkthrough — Sculta 3D + DeckDeal + Typing Pill + StandBy + Studio (0:10 - 0:28 · f=600..1680) */}
      <Sequence from={SECTIONS.sculta_notch} durationInFrames={1080}>
        <Act3Walkthrough globalStart={SECTIONS.sculta_notch} />
      </Sequence>

      {/* Act 4: Under-the-Hood Flex — Manim + Lemo Opuscar + Exploded Sculta 3D (0:28 - 0:36 · f=1680..2160) */}
      <Sequence from={SECTIONS.under_the_hood} durationInFrames={480}>
        <Act4UnderTheHood globalStart={SECTIONS.under_the_hood} />
      </Sequence>

      {/* Act 5: Punchy Outro & CTA Click (0:36 - 0:45 · f=2160..2700) */}
      <Sequence from={SECTIONS.outro_drop} durationInFrames={540}>
        <Act5Outro globalStart={SECTIONS.outro_drop} />
      </Sequence>
    </AbsoluteFill>
  );
};
