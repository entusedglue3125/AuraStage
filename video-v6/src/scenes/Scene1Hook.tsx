import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, beatPulse, getScene, relWord } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  Camera25D,
  DynamicThemeBackdrop,
  ElasticHeadline,
  ReactiveEdgeGlow,
  VerseLogoMark,
  WhitePunchFrame,
} from '@contracts/motion-primitives';

const SC = getScene('scene1_hook');
const DUR = SC.duration_frames;
const F_ERR = Math.max(20, sfxCues.s1_error_thud.frame - SC.start_frame);
const F_PUNCH = Math.max(F_ERR + 8, sfxCues.s1_white_punch.frame - SC.start_frame);
const F_DROP = Math.max(F_PUNCH + 36, sfxCues.s1_shatter_drop.frame - SC.start_frame); // 0.6s punch!
const F_MOTION = relWord(SC, ['motion', 'turned'], 0.72);

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absFrame = SC.start_frame + frame;
  const bass = beatPulse(absFrame);

  // Phase A: STERILE FLAT LIGHT GRAY/WHITE canvas (ZERO dark gap above box!)
  const boxIn = spring({ frame, fps, config: SPRINGS.snappy });
  const shakeX =
    frame >= F_ERR && frame < F_ERR + 22
      ? Math.sin((frame - F_ERR) * 2.0) * 18 * Math.exp(-(frame - F_ERR) * 0.14)
      : 0;
  const boxBackT = interpolate(frame, [F_PUNCH + 12, F_DROP + 4], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const boxRotX = interpolate(boxBackT, [0, 1], [3, 28]);
  const boxRotY = interpolate(boxBackT, [0, 1], [-4, -18]);
  const boxScale = interpolate(boxIn, [0, 1], [0.93, 1.0]) * interpolate(boxBackT, [0, 1], [1, 0.44]);
  const boxBlur = interpolate(boxBackT, [0.15, 0.9], [0, 16], CLAMP);
  const boxOp = interpolate(frame, [F_DROP - 6, F_DROP + 6], [1, 0], CLAMP);

  // Phase B: Shatter-zoom into deep Obsidian + Electric Lime
  const postDrop = Math.max(0, frame - F_DROP);
  const revealT = interpolate(postDrop, [0, 18], [0, 1], { ...CLAMP, easing: EASING.easeOut });
  const revealScale = interpolate(revealT, [0, 1], [1.18, 1.0]);
  const revealBlur = interpolate(postDrop, [0, 12], [14, 0], CLAMP);
  const notchY = interpolate(spring({ frame: postDrop, fps, config: SPRINGS.snappy }), [0, 1], [-96, 0]);
  const edgeHit = frame >= F_DROP ? Math.exp(-postDrop * 0.085) * 0.92 : 0;

  // Exit whip zoom into Scene 2 Midnight Navy Notch
  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const exitScale = interpolate(exitT, [0, 1], [1, 1.24]);
  const exitY = interpolate(exitT, [0, 1], [0, 175]);
  const exitBlur = interpolate(exitT, [0, 1], [0, 10]);

  const showSecondLine = frame >= F_ERR - 36;

  return (
    <DynamicThemeBackdrop theme={THEMES.obsidianLime} boostB={edgeHit * 0.14}>
      {/* Phase A: Sterile Flat Light Desktop (ZERO empty black void above box) */}
      {frame < F_DROP + 10 && (
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, ${COLORS.sterileLight} 0%, ${COLORS.sterileMid} 100%)`,
            opacity: boxOp,
            zIndex: 10,
          }}
        >
          {/* Minimal sterile light top menu strip */}
          <div
            style={{
              height: 44,
              backgroundColor: 'rgba(255,255,255,0.72)',
              borderBottom: '1px solid #CFD4DF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 36px',
              fontFamily: FONTS.mono,
              fontSize: 13,
              fontWeight: 600,
              color: '#64748B',
            }}
          >
            <span>Workspace · Default Window</span>
            <span>08:20</span>
          </div>

          {/* Crisp foreground headline positioned cleanly above the white lyrics box (zero Z-clipping!) */}
          <div style={{ position: 'absolute', top: 146, left: 0, right: 0, textAlign: 'center', zIndex: 25 }}>
            <ElasticHeadline
              text={showSecondLine ? 'Stuck in a dead white box?' : 'Your music hits like a live show'}
              startFrame={showSecondLine ? F_ERR - 36 : 4}
              stagger={3}
              fontSize={68}
              color="#0F172A"
              highlightWords={['dead', 'white', 'box', 'live', 'show']}
              highlightColor="#334155"
            />
          </div>

          {/* Tilted white lyrics box with continuous 2.5D push-in */}
          <Camera25D
            rotateX={boxRotX}
            rotateY={boxRotY}
            scale={boxScale}
            x={shakeX}
            y={74}
            drift={0.04}
            driftFrames={F_PUNCH}
            blurPx={boxBlur}
          >
            {/* Sterile flat white lyrics window */}
            <div
              style={{
                width: 900,
                height: 486,
                borderRadius: 16,
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                boxShadow: '0 36px 90px rgba(15,23,42,0.16)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                color: '#1E293B',
                fontFamily: FONTS.sans,
              }}
            >
              <div
                style={{
                  height: 48,
                  backgroundColor: '#F1F5F9',
                  borderBottom: '1px solid #E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 18px',
                  fontSize: 15,
                  color: '#64748B',
                  fontWeight: 500,
                }}
              >
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#CBD5E1' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#CBD5E1' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#CBD5E1' }} />
                </div>
                <span>Lyrics — Untitled Window</span>
                <span style={{ fontFamily: FONTS.mono, fontSize: 13 }}>– □ ×</span>
              </div>
              <div style={{ flex: 1, padding: '38px 46px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
                  <div style={{ width: 54, height: 54, backgroundColor: '#E2E8F0', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#64748B', fontWeight: 700 }}>
                    ART
                  </div>
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: '#0F172A' }}>Starlight Odyssey</div>
                    <div style={{ fontSize: 14, color: '#64748B' }}>Opaque · Steals window focus</div>
                  </div>
                </div>
                <div style={{ height: 1, backgroundColor: '#E2E8F0' }} />
                <div style={{ fontSize: 26, color: '#94A3B8' }}>Floating through the velvet night</div>
                <div style={{ fontSize: 30, fontWeight: 700, color: '#0F172A', backgroundColor: '#F1F5F9', padding: '10px 16px', width: 'fit-content', borderRadius: 4 }}>
                  chasing signals in the light
                </div>
                <div style={{ fontSize: 26, color: '#94A3B8' }}>Harmonies across the stars</div>
                <div style={{ fontSize: 26, color: '#CBD5E1' }}>Distant echoes from afar</div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* 0.6s High-Contrast White/Black Kinetic Punch Frame #1 */}
      <WhitePunchFrame
        text="DEAD WHITE BOX?"
        sub="NOT ANYMORE"
        startFrame={F_PUNCH}
        durationFrames={36}
        accent={COLORS.lime}
        fontSize={132}
      />

      {/* Phase B: Shatter Reveal into Deep Obsidian + Electric Lime */}
      {frame >= F_DROP - 2 && (
        <AbsoluteFill style={{ opacity: revealT, zIndex: 20 }}>
          <Camera25D
            rotateX={interpolate(revealT, [0, 1], [6, 1.5])}
            scale={revealScale * exitScale}
            y={exitY}
            drift={0.038}
            driftFrames={Math.max(1, DUR - F_DROP)}
            blurPx={revealBlur + exitBlur}
          >
            {/* Top-Edge Dynamic Notch preview */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: `translate(-50%, ${notchY}px)`,
                width: 428,
                height: 62,
                borderRadius: '0 0 28px 28px',
                backgroundColor: '#101016',
                border: `1.5px solid rgba(198,255,0,0.28)`,
                borderTop: 'none',
                boxShadow: '0 18px 50px rgba(0,0,0,0.85), 0 0 36px rgba(198,255,0,0.14)',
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
                      backgroundColor: i % 2 === 0 ? COLORS.lime : COLORS.ice,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Center Verse Hero Lockup */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
              <VerseLogoMark size={172} waveBoost={bass} style={{ filter: 'drop-shadow(0 0 42px rgba(198,255,0,0.22))' }} />
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 152,
                  fontWeight: 900,
                  letterSpacing: '-0.05em',
                  lineHeight: 0.9,
                  color: COLORS.white,
                  textShadow: `0 16px 48px rgba(0,0,0,0.75), 0 0 72px ${COLORS.limeDim}`,
                }}
              >
                VERSE
              </div>
              <ElasticHeadline
                text="Music turned into motion"
                startFrame={Math.max(F_DROP + 8, F_MOTION - 24)}
                stagger={3}
                fontSize={46}
                fontFamily={FONTS.serif}
                fontWeight={600}
                color={COLORS.iceLight}
                highlightWords={['motion']}
                highlightColor={COLORS.lime}
                style={{ fontStyle: 'italic' }}
              />
            </div>
          </Camera25D>
          <ReactiveEdgeGlow intensity={edgeHit} />
        </AbsoluteFill>
      )}
    </DynamicThemeBackdrop>
  );
};
