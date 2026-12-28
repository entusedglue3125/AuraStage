import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, beatPulse, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  Camera25D,
  DynamicThemeBackdrop,
  ElasticHeadline,
  GlowingCursor,
  sampleCursor,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene2_notch_glass');
const DUR = SC.duration_frames;
// Pulled ~2.1s earlier than V5 (~11.50s / local f159) -> expanded Notch holds clearly for ~3.4s!
const F_EXPAND = Math.max(48, sfxCues.s2_notch_expand.frame - SC.start_frame);
const F_GLASS = Math.max(F_EXPAND + 160, sfxCues.s2_glass_shimmer.frame - SC.start_frame);

export const Scene2NotchGlass: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absFrame = SC.start_frame + frame;
  const bass = beatPulse(absFrame);

  // Notch expansion spring right at 11.50s
  const expandP = spring({ frame: Math.max(0, frame - F_EXPAND), fps, config: SPRINGS.snappy });
  const notchW = interpolate(expandP, [0, 1], [320, 920]);
  const notchH = interpolate(expandP, [0, 1], [60, 246]);
  const notchBlur = interpolate(frame, [0, 10], [8, 0], CLAMP);

  // Cycle active tabs clearly during the ~3.4s hold: Player -> Lyrics -> Stage
  const activeTab = frame < F_EXPAND + 64 ? 0 : frame < F_EXPAND + 128 ? 1 : 2;
  const tabs = ['Player', 'Lyrics', 'Stage', 'Weather'];

  // Whip zoom into Liquid Glass hero pill
  const glassT = interpolate(frame, [F_GLASS - 14, F_GLASS + 6], [0, 1], { ...CLAMP, easing: EASING.whip });
  const glassBlur = frame >= F_GLASS - 10 && frame <= F_GLASS + 12 ? interpolate(Math.abs(frame - F_GLASS), [0, 12], [10, 0], CLAMP) : 0;
  const notchOp = 1 - glassT;
  const notchScale = interpolate(glassT, [0, 1], [1, 0.72]);
  const glassInP = spring({ frame: Math.max(0, frame - (F_GLASS - 10)), fps, config: SPRINGS.glass });
  const glassScale = interpolate(glassInP, [0, 1], [0.88, 1.0]);

  const cursorKeys: CursorKey[] = [
    { frame: Math.max(0, F_GLASS - 6), x: 380, y: 690 },
    { frame: F_GLASS + 24, x: 640, y: 545 },
    { frame: F_GLASS + 84, x: 1290, y: 520 },
    { frame: DUR - 10, x: 1365, y: 548 },
  ];
  const cursorPos = sampleCursor(cursorKeys, frame);

  const pillLeft = 960 - 560;
  const pillTop = 540 - 118;
  const specX = Math.max(0, Math.min(100, ((cursorPos.x - pillLeft) / 1120) * 100));
  const specY = Math.max(0, Math.min(100, ((cursorPos.y - pillTop) / 236) * 100));
  const tiltY = interpolate(specX, [0, 100], [-6.5, 6.5]);
  const tiltX = interpolate(specY, [0, 100], [5, -5]);

  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });
  const exitBlur = interpolate(exitT, [0, 1], [0, 12]);

  return (
    <DynamicThemeBackdrop theme={THEMES.midnightNavy} boostA={glassT * 0.12}>
      {/* Phase A: Midnight Navy Top-Bezel Dynamic Notch */}
      {notchOp > 0.01 && (
        <AbsoluteFill style={{ opacity: notchOp, transform: `scale(${notchScale})`, zIndex: 10 }}>
          <Camera25D
            rotateX={interpolate(expandP, [0, 1], [9, 3.5])}
            scale={interpolate(frame, [0, F_GLASS], [0.96, 1.045], CLAMP)}
            y={-72}
            blurPx={notchBlur + glassBlur}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', height: '100%', position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  top: 118,
                  width: 1480,
                  height: 760,
                  borderRadius: '34px 34px 16px 16px',
                  border: `1.5px solid rgba(56,189,248,0.26)`,
                  background: 'linear-gradient(180deg, #0D162C 0%, #060B18 65%)',
                  boxShadow: '0 40px 120px rgba(0,0,0,0.78), 0 0 80px rgba(56,189,248,0.14)',
                  overflow: 'hidden',
                }}
              >
                {/* Faint workspace code lines */}
                <div style={{ padding: '150px 88px', fontFamily: FONTS.mono, fontSize: 20, lineHeight: 1.9, color: 'rgba(125,211,252,0.14)' }}>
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
                    background: 'linear-gradient(180deg, #0A1020 0%, #101B36 100%)',
                    border: `1.5px solid rgba(125,211,252,${interpolate(expandP, [0, 1], [0.16, 0.36])})`,
                    borderTop: 'none',
                    boxShadow: `0 28px 80px rgba(0,0,0,0.9), 0 0 ${24 + expandP * 48}px rgba(56,189,248,${0.16 + expandP * 0.22})`,
                    padding: '24px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                      <Img
                        src={staticFile('assets/starlight-odyssey-cover.png')}
                        style={{
                          width: interpolate(expandP, [0, 1], [34, 80]),
                          height: interpolate(expandP, [0, 1], [34, 80]),
                          borderRadius: 16,
                          objectFit: 'cover',
                        }}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontFamily: FONTS.display, fontSize: interpolate(expandP, [0, 1], [17, 32]), fontWeight: 800, color: COLORS.white, whiteSpace: 'nowrap' }}>
                          {frame < F_EXPAND ? 'Quiet mode' : 'Starlight Odyssey'}
                        </span>
                        {expandP > 0.35 && (
                          <span style={{ fontFamily: FONTS.sans, fontSize: 18, color: COLORS.iceLight, opacity: interpolate(expandP, [0.35, 0.9], [0, 1], CLAMP) }}>
                            Aura Ensemble · {activeTab === 0 ? 'Playing 01:24 / 03:30' : activeTab === 1 ? 'Synced Lyrics' : 'Stage Active'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 36 }}>
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <div
                          key={i}
                          style={{
                            width: 5.5,
                            height: (frame < F_EXPAND ? 6 : 11) + Math.abs(Math.sin(frame * 0.24 + i * 0.85)) * (frame < F_EXPAND ? 6 : 22) + (frame >= F_EXPAND ? bass * 6 : 0),
                            borderRadius: 3,
                            backgroundColor: i % 2 === 0 ? COLORS.iceLight : COLORS.lime,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {expandP > 0.42 && (
                    <div style={{ opacity: interpolate(expandP, [0.42, 0.95], [0, 1], CLAMP), display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div style={{ fontFamily: FONTS.sans, fontSize: 23, fontWeight: 600, color: COLORS.white }}>
                        {activeTab === 1 ? '“harmonies across the stars”' : '“chasing signals in the light”'}
                      </div>
                      <div style={{ display: 'flex', gap: 12 }}>
                        {tabs.map((t, idx) => (
                          <div
                            key={t}
                            style={{
                              padding: '9px 24px',
                              borderRadius: 999,
                              fontFamily: FONTS.mono,
                              fontSize: 15,
                              fontWeight: 700,
                              backgroundColor: idx === activeTab ? COLORS.lime : 'rgba(125,211,252,0.12)',
                              color: idx === activeTab ? COLORS.inkDark : COLORS.iceLight,
                            }}
                          >
                            {t}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ position: 'absolute', bottom: 132, left: 0, right: 0, textAlign: 'center' }}>
                  <ElasticHeadline
                    text={frame < F_EXPAND ? 'Quiet while you work' : 'Alive the second a track drops'}
                    startFrame={frame < F_EXPAND ? 6 : F_EXPAND}
                    stagger={3}
                    fontSize={60}
                    highlightWords={['quiet', 'alive', 'drops']}
                    highlightColor={frame < F_EXPAND ? COLORS.iceLight : COLORS.lime}
                  />
                </div>
              </div>
            </div>
          </Camera25D>
        </AbsoluteFill>
      )}

      {/* Phase B: Liquid Glass Hero Floating Pill (cool Ice Blue refraction) */}
      {glassT > 0.01 && (
        <AbsoluteFill style={{ opacity: glassT, zIndex: 25 }}>
          <div style={{ position: 'absolute', top: 136, left: 0, right: 0, textAlign: 'center' }}>
            <ElasticHeadline
              text="Real Liquid Glass"
              startFrame={F_GLASS - 4}
              stagger={3}
              fontSize={94}
              highlightWords={['liquid', 'glass']}
              highlightColor={COLORS.iceLight}
            />
          </div>

          <Camera25D
            rotateX={tiltX}
            rotateY={tiltY}
            scale={glassScale * interpolate(exitT, [0, 1], [1, 1.18])}
            drift={0.03}
            driftFrames={Math.max(1, DUR - F_GLASS)}
            blurPx={glassBlur + exitBlur}
          >
            <div
              style={{
                position: 'relative',
                width: 1120,
                height: 236,
                borderRadius: 120,
                padding: 2.5,
                background: `linear-gradient(120deg, rgba(56,189,248,0.95) 0%, rgba(250,250,252,0.72) ${specX}%, rgba(198,255,0,0.82) 100%)`,
                boxShadow: '0 42px 120px rgba(0,0,0,0.86), 0 0 96px rgba(56,189,248,0.34), 0 0 42px rgba(198,255,0,0.16)',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  borderRadius: 118,
                  background: `radial-gradient(circle 360px at ${specX}% ${specY}%, rgba(250,250,252,0.42) 0%, rgba(56,189,248,0.28) 32%, rgba(14,24,48,0.82) 72%, rgba(6,11,24,0.94) 100%)`,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 46px',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -60,
                    bottom: -60,
                    left: `${specX - 18}%`,
                    width: 240,
                    transform: 'rotate(18deg)',
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.30) 28%, rgba(250,250,252,0.52) 50%, rgba(198,255,0,0.22) 72%, transparent 100%)',
                    filter: 'blur(12px)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 12,
                    left: 64,
                    right: 64,
                    height: 2,
                    borderRadius: 2,
                    background: 'linear-gradient(90deg, transparent, rgba(250,250,252,0.75), transparent)',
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
                      border: '2px solid rgba(125,211,252,0.45)',
                      boxShadow: '0 12px 30px rgba(0,0,0,0.6)',
                    }}
                  />
                  <div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 44, fontWeight: 800, color: COLORS.white, letterSpacing: '-0.02em' }}>
                      Starlight Odyssey
                    </div>
                    <div style={{ fontFamily: FONTS.sans, fontSize: 22, color: COLORS.iceLight, marginTop: 4 }}>
                      Aura Ensemble · Liquid Glass
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 36, position: 'relative', zIndex: 2 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 64 }}>
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        style={{
                          width: 8,
                          height: 16 + Math.abs(Math.sin(frame * 0.25 + i * 0.8)) * 38 + bass * 10,
                          borderRadius: 4,
                          background: i % 2 === 0 ? COLORS.lime : COLORS.iceLight,
                          boxShadow: `0 0 14px ${i % 2 === 0 ? COLORS.limeGlow : COLORS.iceGlow}`,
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
              letterSpacing: '0.24em',
              color: COLORS.lime,
              textTransform: 'uppercase',
            }}
          >
            REAL-TIME SPECULAR REFRACTION
          </div>

          <GlowingCursor keys={cursorKeys} accent={COLORS.iceLight} trail />
        </AbsoluteFill>
      )}
    </DynamicThemeBackdrop>
  );
};
