import React from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, COLORS } from '../../contracts/design-tokens';
import { EditorialCard, FootagePlate, ReactiveEdgePulse } from '../../contracts/motion-primitives';

/* Scene 3 — Ten Kinetic Worlds & Click-Through Beat Reaction (global f1125–2055, 930f / 15.50s)
 * V8 fixes:
 * - "Ten kinetic worlds." editorial card held 1.43s (f0–86)
 * - Generous holds for all 4 real worlds at calm 1.0x song tempo:
 *   Big Words 2.53s (f86–238), Codestyle 2.43s (f238–384), Cosmos 2.40s (f384–528), Messages 2.33s (f528–668)
 * - Click-through over analyse.rs 4.37s (f668–930), kick pulse synced to global f1903 (local f778)
 */
export const Scene3WorldsClick: React.FC = () => {
  const frame = useCurrentFrame();

  // Sharp monochrome reactive edge pulse peaking right at s3_kick_pulse (global f1903 / local f778)
  const kickD = frame - 778;
  const kickIntensity =
    kickD >= -3 && kickD <= 58
      ? interpolate(kickD, [-3, 1, 16, 58], [0, 1.0, 0.42, 0], CLAMP)
      : 0;
  const echoD = frame - 852;
  const echoIntensity =
    echoD >= -2 && echoD <= 38
      ? interpolate(echoD, [-2, 1, 14, 38], [0, 0.56, 0.22, 0], CLAMP)
      : 0;
  const pulse = Math.max(kickIntensity, echoIntensity);
  const kickScale = 1 + pulse * 0.02;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      {/* f0–86: Monochrome editorial intercut */}
      <EditorialCard
        primary="Ten kinetic worlds."
        secondary="One tap away."
        mode="dark"
        fontSize={118}
        startFrame={0}
        durationFrames={88}
      />

      {/* f86–238 (2.53s): Real Big Words (03d_stage.mp4, sequential natural tempo) */}
      <Sequence from={86} durationInFrames={152}>
        <FootagePlate
          src="03d_stage.mp4"
          startFrom={12}
          scaleFrom={1.03}
          scaleTo={1.09}
          durationFrames={152}
        />
      </Sequence>

      {/* f238–384 (2.43s): Real Terminal/Codestyle (03a_terminal.mp4) */}
      <Sequence from={238} durationInFrames={146}>
        <FootagePlate
          src="03a_terminal.mp4"
          startFrom={16}
          scaleFrom={1.03}
          scaleTo={1.09}
          xFrom={-8}
          xTo={10}
          durationFrames={146}
        />
      </Sequence>

      {/* f384–528 (2.40s): Real Constellation / Star Map (03b_starmap.mp4) */}
      <Sequence from={384} durationInFrames={144}>
        <FootagePlate
          src="03b_starmap.mp4"
          startFrom={18}
          scaleFrom={1.05}
          scaleTo={1.12}
          durationFrames={144}
        />
      </Sequence>

      {/* f528–668 (2.33s): Real Messages Thread (03c_messages.mp4) */}
      <Sequence from={528} durationInFrames={140}>
        <FootagePlate
          src="03c_messages.mp4"
          startFrom={16}
          scaleFrom={1.04}
          scaleTo={1.10}
          yFrom={10}
          yTo={-10}
          durationFrames={140}
        />
      </Sequence>

      {/* f668–930 (4.37s): Smaller (~25% down) Click-Through Big Words over live analyse.rs */}
      <Sequence from={668} durationInFrames={262}>
        <AbsoluteFill style={{ transform: `scale(${kickScale})`, transformOrigin: 'center center' }}>
          <FootagePlate
            src="04_clickthrough_code.mp4"
            startFrom={12}
            scaleFrom={1.02}
            scaleTo={1.08}
            durationFrames={262}
          />
        </AbsoluteFill>
      </Sequence>

      <ReactiveEdgePulse intensity={pulse} />
    </AbsoluteFill>
  );
};
