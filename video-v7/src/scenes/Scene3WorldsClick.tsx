import React from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { CLAMP, COLORS, SFX_CUES, getScene } from '../../contracts/design-tokens';
import { EditorialCard, FootagePlate, ReactiveEdgePulse } from '../../contracts/motion-primitives';

/* Scene 3 — Ten Kinetic Worlds & Click-Through Beat Reaction (EXACT VO-locked cuts!) */
export const Scene3WorldsClick: React.FC = () => {
  const frame = useCurrentFrame();
  const s3 = getScene('scene3_kinetic_beat');
  const f0 = s3.start_frame;

  const fStage = Math.max(48, SFX_CUES.s3_cut_stage.frame - f0);
  const fTerm = Math.max(fStage + 40, SFX_CUES.s3_cut_terminal.frame - f0);
  const fStar = Math.max(fTerm + 40, SFX_CUES.s3_cut_starmap.frame - f0);
  const fMsg = Math.max(fStar + 40, SFX_CUES.s3_cut_messages.frame - f0);
  const fClick = Math.max(fMsg + 40, SFX_CUES.s3_click_through.frame - f0);
  const fKick = SFX_CUES.s3_kick_pulse.frame - f0;

  // Controlled crisp ice-blue / electric-lime rim pulse STRICTLY on "kick lands"
  const kickD = frame - fKick;
  const kickIntensity =
    kickD >= -2 && kickD <= 54
      ? interpolate(kickD, [-2, 1, 14, 54], [0, 1.0, 0.38, 0], CLAMP)
      : 0;
  const echoD = frame - (fKick + 72);
  const echoIntensity =
    echoD >= -2 && echoD <= 34
      ? interpolate(echoD, [-2, 1, 12, 34], [0, 0.45, 0.16, 0], CLAMP)
      : 0;
  const pulse = Math.max(kickIntensity, echoIntensity);
  const kickScale = 1 + pulse * 0.018;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <EditorialCard
        primary="Ten kinetic worlds."
        secondary="One tap away."
        mode="dark"
        fontSize={118}
        startFrame={0}
        durationFrames={fStage}
        hardExit={true}
      />

      <Sequence from={fStage} durationInFrames={fTerm - fStage}>
        <FootagePlate
          src="03d_stage.mp4"
          startFrom={0}
          scaleFrom={1.03}
          scaleTo={1.09}
          durationFrames={fTerm - fStage}
        />
      </Sequence>

      <Sequence from={fTerm} durationInFrames={fStar - fTerm}>
        <FootagePlate
          src="03a_terminal.mp4"
          startFrom={0}
          scaleFrom={1.03}
          scaleTo={1.09}
          xFrom={-8}
          xTo={10}
          durationFrames={fStar - fTerm}
        />
      </Sequence>

      <Sequence from={fStar} durationInFrames={fMsg - fStar}>
        <FootagePlate
          src="03b_starmap.mp4"
          startFrom={0}
          scaleFrom={1.05}
          scaleTo={1.12}
          durationFrames={fMsg - fStar}
        />
      </Sequence>

      <Sequence from={fMsg} durationInFrames={fClick - fMsg}>
        <FootagePlate
          src="03c_messages.mp4"
          startFrom={0}
          scaleFrom={1.04}
          scaleTo={1.10}
          yFrom={10}
          yTo={-10}
          durationFrames={fClick - fMsg}
        />
      </Sequence>

      <Sequence from={fClick} durationInFrames={s3.duration_frames - fClick}>
        <AbsoluteFill style={{ transform: `scale(${kickScale})`, transformOrigin: 'center center' }}>
          <FootagePlate
            src="04_clickthrough_code.mp4"
            startFrom={0}
            scaleFrom={1.01}
            scaleTo={1.06}
            durationFrames={s3.duration_frames - fClick}
          />
        </AbsoluteFill>
      </Sequence>

      <ReactiveEdgePulse intensity={pulse} />
    </AbsoluteFill>
  );
};
