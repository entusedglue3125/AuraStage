import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, beatPulse, getScene, relWord } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  AmbientObsidian,
  Camera25D,
  GlowingCursor,
  KineticWords,
  sampleCursor,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene2_notch_glass');
const DUR = SC.duration_frames;
const F_EXPAND = Math.max(46, sfxCues.s2_notch_expand.frame - SC.start_frame);
const F_GLASS = Math.max(F_EXPAND + 36, sfxCues.s2_glass_shimmer.frame - SC.start_frame);
const F_DROP_WORD = relWord(SC, ['drops', 'track'], 0.44);

export const Scene2NotchGlass: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absFrame = SC.start_frame + frame;
  const bass = beatPulse(absFrame);

  // Notch expansion spring right on "alive the second a track drops"
  const expandP = spring({ frame: Math.max(0, frame - F_EXPAND), fps, config: SPRINGS.snappy });
  const notchW = interpolate(expandP, [0, 1], [310, 860]);
  const notchH = interpolate(expandP, [0, 1], [58, 224]);
  const notchBlur = interpolate(frame, [0, 10], [8, 0], CLAMP);

  // Transition into Liquid Glass hero floating pill
  const glassT = interpolate(frame, [F_GLASS - 16, F_GLASS + 4], [0, 1], { ...CLAMP, easing: EASING.whip });
  const notchOp = 1 - glassT;
  const notchScale = interpolate(glassT, [0, 1], [1, 0.72]);
  const glassInP = spring({ frame: Math.max(0, frame - (F_GLASS - 10)), fps, config: SPRINGS.glass });
  const glassScale = interpolate(glassInP, [0, 1], [0.84, 1.0]);

  // Smooth cursor glide straight across the Liquid Glass pill
  const cursorKeys: CursorKey[] = [
    { frame: Math.max(0, F_GLASS - 6), x: 390, y: 690 },
    { frame: F_GLASS + 24, x: 640, y: 545 },
    { frame: F_GLASS + 84, x: 1290, y: 520 },
    { frame: DUR - 10, x: 1360, y: 548 },
  ];
  const cursorPos = sampleCursor(cursorKeys, frame);

  // Normalized specular coords inside pill (pill centered at 960, 540, size 1120 x 236)
  const pillLeft = 960 - 560;
  const pillTop = 540 - 118;
  const specX = Math.max(0, Math.min(100, ((cursorPos.x - pillLeft) / 1120) * 100));
  const specY = Math.max(0, Math.min(100, ((cursorPos.y - pillTop) / 236) * 100));
  const tiltY = interpolate(specX, [0, 100], [-6, 6]);
  const tiltX = interpolate(specY, [0, 100], [5, -5]);

  // Whip exit into Scene 3
  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const exitBlur = interpolate(exitT, [0, 1], [0, 12]);

  const tabs = ['Player', 'Lyrics', 'Stage', 'Weather'];
  const activeTab = frame >= F_DROP_WORD + 26 ? 1 : 0;

  return (
    <AmbientObsidian voltAlpha={0.11} iceAlpha={0.16}>
      {/* Phase A: Top-Bezel Dynamic Notch */}
      {notchOp > 0.01 && (
        <AbsoluteFill style={{ opacity: notchOp, transform: `scale(${notchScale})`, zIndex: 10 }}>
          <Camera25D
            rotateX={interpolate(expandP, [0, 1], [10, 4])}
            scale={interpolate(frame, [0, Math.max(1, F_GLASS)], [0.96, 1.05], CLAMP)}
            y={-80}
            blurPx={notchBlur}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', height: '100%', position: 'relative' }}>
              {/* Subtle laptop top bezel frame */}
              <div
                style={{
                  position: 'absolute',
                  top: 120,
                  width: 1460,
                  height: 760,
                  borderRadius: '34px 34px 16px 16px',
                  border: `1.5px solid ${COLORS.hairline}`,
                  background: 'linear-gradient(180deg, #13131A 0%, #09090B 60%)',
                  boxShadow: '0 40px 120px rgba(0,0,0,0.75)',
                  overflow: 'hidden',
                }}
              >
                {/* Faint dim code lines showing quiet workspace */}
                <div style={{ padding: '140px 80px', fontFamily: FONTS.mono, fontSize: 20, lineHeight: 1.9, color: 'rgba(161,161,170,0.18)' }}>
                  <div>pub async fn watch_mpris(tx: Sender&lt;TrackEvent&gt;) -&gt; Result&lt;()&gt; &#123;</div>
                  <div>&nbsp;&nbsp;let bus = zbus::Connection::session().await?;</div>
                  <div>&nbsp;&nbsp;while let Some(ev) = stream.next().await &#123;</div>
                  <div>&nbsp;&nbsp;&nbsp;&nbsp;tx.send(ev.into_snapshot()).await?;</div>
                  <div>&nbsp;&nbsp;&#125;</div>
                  <div>&#125;</div>
                </div>

                {/* Top-Edge Dynamic Notch */}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: notchW,
                    height: notchH,
                    borderRadius: '0 0 36px 36px',
                    background: 'linear-gradient(180deg, #0D0D12 0%, #15151E 100%)',
                    border: `1.5px solid rgba(250,250,252,${interpolate(expandP, [0, 1], [0.12, 0.24])})`,
                    borderTop: 'none',
                    boxShadow: `0 28px 80px rgba(0,0,0,0.9), 0 0 ${24 + expandP * 40}px rgba(56,189,248,${0.12 + expandP * 0.16})`,
                    padding: '22px 28px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    overflow: 'hidden',
                  }}
                >
                  {/* Top bar row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      <Img
                        src={staticFile('assets/starlight-odyssey-cover.png')}
                        style={{
                          width: interpolate(expandP, [0, 1], [32, 74]),
                          height: interpolate(expandP, [0, 1], [32, 74]),
                          borderRadius: 14,
                          objectFit: 'cover',
                        }}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: FONTS.display, fontSize: interpolate(expandP, [0, 1], [16, 28]), fontWeight: 700, color: COLORS.white, whiteSpace: 'nowrap' }}>
                          {frame < F_EXPAND ? 'Quiet mode' : 'Starlight Odyssey'}
                        </span>
                        {expandP > 0.35 && (
                          <span style={{ fontFamily: FONTS.sans, fontSize: 17, color: COLORS.muted, opacity: interpolate(expandP, [0.35, 0.9], [0, 1], CLAMP) }}>
                            Aura Ensemble · Playing
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Live volt/ice EQ */}
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 34 }}>
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <div
                          key={i}
                          style={{
                            width: 5,
                            height: (frame < F_EXPAND ? 6 : 10) + Math.abs(Math.sin(frame * 0.24 + i * 0.85)) * (frame < F_EXPAND ? 6 : 20) + (frame >= F_EXPAND ? bass * 6 : 0),
                            borderRadius: 3,
                            backgroundColor: i % 2 === 0 ? COLORS.volt : COLORS.ice,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Expanded tab strip & live lyric */}
                  {expandP > 0.45 && (
                    <div style={{ opacity: interpolate(expandP, [0.45, 0.95], [0, 1], CLAMP), display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ fontFamily: FONTS.sans, fontSize: 21, fontWeight: 600, color: COLORS.iceLight }}>
                        “chasing signals in the light”
                      </div>
                      <div style={{ display: 'flex', gap: 10 }}>
                        {tabs.map((t, idx) => (
                          <div
                            key={t}
                            style={{
                              padding: '8px 20px',
                              borderRadius: 999,
                              fontFamily: FONTS.mono,
                              fontSize: 14,
                              fontWeight: 700,
                              backgroundColor: idx === activeTab ? COLORS.volt : 'rgba(250,250,252,0.08)',
                              color: idx === activeTab ? COLORS.inkOnVolt : COLORS.muted,
                            }}
                          >
                            {t}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Label inside lower workspace */}
                <div style={{ position: 'absolute', bottom: 130, left: 0, right: 0, textAlign: 'center' }}>
                  <KineticWords
                    text={frame < F_EXPAND ? 'Quiet while you work' : 'Alive the second a track drops'}
                    startFrame={frame < F_EXPAND ? 6 : F_EXPAND}
                    stagger={3}
                    fontSize={58}
                    highlightWords={['quiet', 'alive', 'drops']}
                    highlightColor={frame < F_EXPAND ? COLORS.iceLight : COLORS.volt}
                  />
                </div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Phase B: Liquid Glass Hero Floating Pill */}
      {glassT > 0.01 && (
        <AbsoluteFill style={{ opacity: glassT, zIndex: 25 }}>
          <div style={{ position: 'absolute', top: 140, left: 0, right: 0, textAlign: 'center' }}>
            <KineticWords
              text="Real Liquid Glass"
              startFrame={F_GLASS - 4}
              stagger={3}
              fontSize={92}
              highlightWords={['liquid', 'glass']}
              highlightColor={COLORS.iceLight}
            />
          </div>

          <Camera25D
            rotateX={tiltX}
            rotateY={tiltY}
            scale={glassScale * interpolate(exitT, [0, 1], [1, 1.18])}
            blurPx={exitBlur}
          >
            {/* Outer chromatic optical refraction halo */}
            <div
              style={{
                position: 'relative',
                width: 1120,
                height: 236,
                borderRadius: 120,
                padding: 2,
                background: `linear-gradient(120deg, rgba(56,189,248,0.85) 0%, rgba(250,250,252,0.45) ${specX}%, rgba(198,255,0,0.80) 100%)`,
                boxShadow: `0 42px 120px rgba(0,0,0,0.88), 0 0 80px rgba(56,189,248,0.28), 0 0 40px rgba(198,255,0,0.16)`,
              }}
            >
              {/* Frosted refractive glass interior */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  borderRadius: 118,
                  background: `radial-gradient(circle 340px at ${specX}% ${specY}%, rgba(250,250,252,0.34) 0%, rgba(56,189,248,0.22) 32%, rgba(20,24,34,0.78) 72%, rgba(12,12,18,0.92) 100%)`,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 46px',
                }}
              >
                {/* Chromatic prism lens band shifting directly with cursor */}
                <div
                  style={{
                    position: 'absolute',
                    top: -60,
                    bottom: -60,
                    left: `${specX - 18}%`,
                    width: 240,
                    transform: 'rotate(18deg)',
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.26) 28%, rgba(250,250,252,0.42) 50%, rgba(198,255,0,0.22) 72%, transparent 100%)',
                    filter: 'blur(12px)',
                    pointerEvents: 'none',
                  }}
                />
                {/* Crisp top inner glass bevel */}
                <div
                  style={{
                    position: 'absolute',
                    top: 12,
                    left: 64,
                    right: 64,
                    height: 2,
                    borderRadius: 2,
                    background: 'linear-gradient(90deg, transparent, rgba(250,250,252,0.65), transparent)',
                    pointerEvents: 'none',
                  }}
                />

                <div style={{ display: 'flex', alignItems: 'center', gap: 28, position: 'relative', zIndex: 2 }}>
                  <Img
                    src={staticFile('assets/starlight-odyssey-cover.png')}
                    style={{
                      width: 124,
                      height: 124,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid rgba(250,250,252,0.3)',
                      boxShadow: '0 12px 30px rgba(0,0,0,0.6)',
                    }}
                  />
                  <div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 44, fontWeight: 800, color: COLORS.white, letterSpacing: '-0.02em' }}>
                      Starlight Odyssey
                    </div>
                    <div style={{ fontFamily: FONTS.sans, fontSize: 22, color: '#D4D4D8', marginTop: 4 }}>
                      Aura Ensemble · Liquid Glass
                    </div>
                  </div>
                </div>

                {/* Live EQ + clock */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 36, position: 'relative', zIndex: 2 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 64 }}>
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        style={{
                          width: 8,
                          height: 16 + Math.abs(Math.sin(frame * 0.25 + i * 0.8)) * 38 + bass * 10,
                          borderRadius: 4,
                          background: i % 2 === 0 ? COLORS.volt : COLORS.iceLight,
                          boxShadow: `0 0 12px ${i % 2 === 0 ? COLORS.voltGlow : COLORS.iceGlow}`,
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ fontFamily: FONTS.mono, fontSize: 32, fontWeight: 700, color: COLORS.white }}>
                    22:41
                  </div>
                </div>
              </div>
            </div>
          </Camera25D>

          <div
            style={{
              position: 'absolute',
              bottom: 168,
              left: 0,
              right: 0,
              textAlign: 'center',
              fontFamily: FONTS.mono,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.22em',
              color: COLORS.volt,
              textTransform: 'uppercase',
            }}
          >
            REAL-TIME SPECULAR REFRACTION
          </div>

          <GlowingCursor keys={cursorKeys} accent={COLORS.iceLight} trail />
        </AbsoluteFill>
      )}
    </AmbientObsidian>
  );
};
