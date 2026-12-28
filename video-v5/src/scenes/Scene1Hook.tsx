import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, beatPulse, getScene, relWord } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  AmbientObsidian,
  Camera25D,
  KineticWords,
  ReactiveEdgeGlow,
  VerseLogoMark,
  WhitePunchFrame,
} from '@contracts/motion-primitives';

const SC = getScene('scene1_hook');
const DUR = SC.duration_frames;
const F_ERR = Math.max(20, sfxCues.s1_error_thud.frame - SC.start_frame);
const F_PUNCH = Math.max(F_ERR + 8, sfxCues.s1_white_punch.frame - SC.start_frame);
const F_DROP = Math.max(F_PUNCH + 22, sfxCues.s1_shatter_drop.frame - SC.start_frame);
const F_MOTION = relWord(SC, ['motion', 'turned'], 0.72);

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absFrame = SC.start_frame + frame;
  const bass = beatPulse(absFrame);

  // Phase A: plain boring white lyrics window with error thud shake
  const boxIn = spring({ frame, fps, config: SPRINGS.snappy });
  const shakeX =
    frame >= F_ERR && frame < F_ERR + 22
      ? Math.sin((frame - F_ERR) * 1.9) * 18 * Math.exp(-(frame - F_ERR) * 0.14)
      : 0;
  const boxBackT = interpolate(frame, [F_PUNCH + 8, F_DROP + 4], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const boxRotX = interpolate(boxBackT, [0, 1], [3, 28]);
  const boxRotY = interpolate(boxBackT, [0, 1], [-4, -18]);
  const boxScale = interpolate(boxIn, [0, 1], [0.92, 1]) * interpolate(boxBackT, [0, 1], [1, 0.42]);
  const boxBlur = interpolate(boxBackT, [0.15, 0.9], [0, 18], CLAMP);
  const boxOp = interpolate(frame, [F_DROP - 6, F_DROP + 6], [1, 0], CLAMP);

  // Phase B: shattered obsidian desktop reveal on "Meet Verse"
  const postDrop = Math.max(0, frame - F_DROP);
  const revealT = interpolate(postDrop, [0, 20], [0, 1], { ...CLAMP, easing: EASING.expoOut });
  const revealScale = interpolate(revealT, [0, 1], [1.18, 1.0]) + interpolate(postDrop, [20, Math.max(21, DUR - F_DROP)], [0, 0.035], CLAMP);
  const revealBlur = interpolate(postDrop, [0, 12], [14, 0], CLAMP);
  const notchY = interpolate(spring({ frame: postDrop, fps, config: SPRINGS.snappy }), [0, 1], [-96, 0]);
  const edgeHit = frame >= F_DROP ? Math.exp(-postDrop * 0.085) * 0.85 : 0;

  // Exit whip zoom into Scene 2 top notch
  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const exitScale = interpolate(exitT, [0, 1], [1, 1.24]);
  const exitY = interpolate(exitT, [0, 1], [0, 180]);
  const exitBlur = interpolate(exitT, [0, 1], [0, 10]);

  return (
    <AmbientObsidian voltAlpha={frame >= F_DROP ? 0.14 : 0.02} iceAlpha={frame >= F_DROP ? 0.16 : 0.02}>
      {/* Phase A: Dead White Box */}
      {frame < F_DROP + 10 && (
        <AbsoluteFill
          style={{
            backgroundColor: '#111115',
            opacity: boxOp,
            zIndex: 10,
          }}
        >
          <div style={{ position: 'absolute', top: 108, left: 0, right: 0, textAlign: 'center' }}>
            <KineticWords
              text="Your music hits like a live show"
              startFrame={4}
              stagger={3}
              fontSize={52}
              color="#A1A1AA"
              highlightWords={['live', 'show']}
              highlightColor={COLORS.white}
            />
          </div>
          <Camera25D
            rotateX={boxRotX}
            rotateY={boxRotY}
            scale={boxScale}
            x={shakeX}
            y={54}
            blurPx={boxBlur}
          >
            <div
              style={{
                width: 880,
                height: 490,
                borderRadius: 16,
                backgroundColor: '#F4F4F5',
                boxShadow: '0 40px 100px rgba(0,0,0,0.65)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                color: '#18181B',
                fontFamily: FONTS.sans,
              }}
            >
              {/* Flat dull title bar */}
              <div
                style={{
                  height: 48,
                  backgroundColor: '#E4E4E7',
                  borderBottom: '1px solid #D4D4D8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 18px',
                  fontSize: 15,
                  color: '#52525B',
                  fontWeight: 500,
                }}
              >
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#A1A1AA' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#A1A1AA' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#A1A1AA' }} />
                </div>
                <span>Lyrics — Untitled Window</span>
                <span style={{ fontFamily: FONTS.mono, fontSize: 13 }}>– □ ×</span>
              </div>
              {/* Flat lifeless body */}
              <div style={{ flex: 1, padding: '38px 46px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
                  <div style={{ width: 54, height: 54, backgroundColor: '#D4D4D8', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#71717A', fontWeight: 700 }}>
                    ART
                  </div>
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: '#27272A' }}>Starlight Odyssey</div>
                    <div style={{ fontSize: 14, color: '#71717A' }}>Not pinned · Steals window focus</div>
                  </div>
                </div>
                <div style={{ height: 1, backgroundColor: '#E4E4E7' }} />
                <div style={{ fontSize: 26, color: '#A1A1AA' }}>Floating through the velvet night</div>
                <div style={{ fontSize: 30, fontWeight: 700, color: '#18181B', backgroundColor: '#E4E4E7', padding: '10px 16px', width: 'fit-content', borderRadius: 4 }}>
                  chasing signals in the light
                </div>
                <div style={{ fontSize: 26, color: '#A1A1AA' }}>Harmonies across the stars</div>
                <div style={{ fontSize: 26, color: '#C4C4CC' }}>Distant echoes from afar</div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* High-Contrast White Punch Frame #1 */}
      <WhitePunchFrame
        text="DEAD WHITE BOX"
        sub="NOT ANYMORE"
        startFrame={F_PUNCH}
        durationFrames={26}
        accent={COLORS.volt}
        fontSize={138}
      />

      {/* Phase B: Shatter Reveal into Glowing Obsidian Verse Desktop */}
      {frame >= F_DROP - 2 && (
        <AbsoluteFill style={{ opacity: revealT, zIndex: 20 }}>
          <Camera25D
            rotateX={interpolate(revealT, [0, 1], [6, 1.5])}
            scale={revealScale * exitScale}
            y={exitY}
            blurPx={revealBlur + exitBlur}
          >
            {/* Top-Edge Dynamic Notch preview */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: `translate(-50%, ${notchY}px)`,
                width: 420,
                height: 60,
                borderRadius: '0 0 28px 28px',
                backgroundColor: '#121216',
                border: `1px solid ${COLORS.hairlineBright}`,
                borderTop: 'none',
                boxShadow: '0 18px 50px rgba(0,0,0,0.85)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 22px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Img
                  src={staticFile('assets/starlight-odyssey-cover.png')}
                  style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }}
                />
                <span style={{ fontFamily: FONTS.sans, fontSize: 16, fontWeight: 600, color: COLORS.white }}>
                  Starlight Odyssey
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 22 }}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    style={{
                      width: 4,
                      height: 8 + Math.abs(Math.sin(frame * 0.22 + i * 0.9)) * 12 + bass * 4,
                      borderRadius: 2,
                      backgroundColor: i % 2 === 0 ? COLORS.volt : COLORS.ice,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Center Verse hero lockup */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
              <VerseLogoMark size={168} waveBoost={bass} />
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 148,
                  fontWeight: 900,
                  letterSpacing: '-0.05em',
                  lineHeight: 0.9,
                  color: COLORS.white,
                  textShadow: `0 16px 48px rgba(0,0,0,0.75), 0 0 60px ${COLORS.voltDim}`,
                }}
              >
                VERSE
              </div>
              <div style={{ marginTop: 4 }}>
                <KineticWords
                  text="Music turned into motion"
                  startFrame={Math.max(F_DROP + 8, F_MOTION - 24)}
                  stagger={3}
                  fontSize={44}
                  fontFamily={FONTS.serif}
                  fontWeight={600}
                  color={COLORS.iceLight}
                  highlightWords={['motion']}
                  highlightColor={COLORS.volt}
                  style={{ fontStyle: 'italic' }}
                />
              </div>
            </div>
          </Camera25D>
          <ReactiveEdgeGlow intensity={edgeHit} />
        </AbsoluteFill>
      )}
    </AmbientObsidian>
  );
};
