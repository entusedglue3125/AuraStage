import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  AmbientObsidian,
  Camera25D,
  GlowingCursor,
  KineticWords,
  ReactiveEdgeGlow,
  TactileKeycap,
  type CursorKey,
} from '@contracts/motion-primitives';

const SC = getScene('scene3_kinetic_beat');
const DUR = SC.duration_frames;
const F_KEY = Math.max(6, sfxCues.s3_key_thock.frame - SC.start_frame);
const F_TERM = Math.max(F_KEY + 42, sfxCues.s3_flip_terminal.frame - SC.start_frame);
const F_STARS = Math.max(F_TERM + 58, sfxCues.s3_flip_stars.frame - SC.start_frame);
const F_MSG = Math.max(F_STARS + 58, sfxCues.s3_msg_pop.frame - SC.start_frame);
const F_CT = Math.max(F_MSG + 74, sfxCues.s3_click_through.frame - SC.start_frame);
const F_KICK = Math.max(F_CT + 40, sfxCues.s3_kick_pulse.frame - SC.start_frame);

// EXACTLY 10 keys matching "ten kinetic worlds"
const TEN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

export const Scene3KineticBeat: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Active key index tracks spoken world
  const activeKeyLabel =
    frame < F_TERM ? '1' : frame < F_STARS ? '5' : frame < F_MSG ? '9' : '0';

  const mode =
    frame < F_TERM ? 'fan' : frame < F_STARS ? 'terminal' : frame < F_MSG ? 'stars' : frame < F_CT ? 'messages' : 'clickthrough';

  // Directional blur spikes on whip match-cuts
  const cutBlur = (t0: number) =>
    frame >= t0 - 5 && frame <= t0 + 10
      ? interpolate(Math.abs(frame - t0), [0, 10], [10, 0], CLAMP)
      : 0;

  // Kick pulse energy envelope (two crisp bass hits)
  const kickDist = frame - F_KICK;
  const kickEnergy =
    kickDist >= 0
      ? Math.max(
          Math.exp(-kickDist * 0.095),
          kickDist >= 30 ? Math.exp(-(kickDist - 30) * 0.11) * 0.85 : 0
        )
      : 0;

  // Fan cards spring
  const fanP = spring({ frame: Math.max(0, frame - F_KEY), fps, config: SPRINGS.snappy });

  // Live typing terminal string
  const termLocal = Math.max(0, frame - F_TERM);
  const codeFull = 'const lyric = "chasing signals in the light";';
  const typedCount = Math.floor(interpolate(termLocal, [4, 42], [0, codeFull.length], CLAMP));
  const cursorBlink = Math.floor(frame / 14) % 2 === 0;

  // Constellation stars
  const stars = [
    { x: 320, y: 270 }, { x: 560, y: 190 }, { x: 760, y: 310 },
    { x: 1020, y: 210 }, { x: 1240, y: 350 }, { x: 1480, y: 230 },
    { x: 640, y: 460 }, { x: 930, y: 420 }, { x: 1180, y: 500 },
  ];
  const starLinks = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 3], [7, 8], [8, 4]];

  // iMessage clean SFW thread
  const msgs = [
    { side: 'left', text: 'floating through the velvet night' },
    { side: 'right', text: 'chasing signals in the light' },
    { side: 'left', text: 'harmonies across the stars' },
    { side: 'right', text: 'every beat right on time' },
  ];

  // Click-through cursor
  const ctCursor: CursorKey[] = [
    { frame: F_CT, x: 1280, y: 740 },
    { frame: F_CT + 24, x: 820, y: 520, click: true },
    { frame: DUR - 10, x: 980, y: 520 },
  ];

  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });

  return (
    <AmbientObsidian voltAlpha={0.10 + kickEnergy * 0.16} iceAlpha={0.12 + kickEnergy * 0.12}>
      {/* Persistent compact 10-key mechanical row on fan/worlds beats */}
      {mode !== 'clickthrough' && (
        <div
          style={{
            position: 'absolute',
            bottom: 68,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            gap: 14,
            zIndex: 60,
          }}
        >
          {TEN_KEYS.map((k, idx) => {
            const isActive = k === activeKeyLabel;
            const pressFrame = k === '1' ? F_KEY : k === '5' ? F_TERM : k === '9' ? F_STARS : k === '0' ? F_MSG : -999;
            const pressD = frame - pressFrame;
            const pressed = pressD >= 0 && pressD <= 14 ? interpolate(pressD, [0, 4, 14], [0, 1, 0], CLAMP) : 0;
            const popIn = spring({ frame: Math.max(0, frame - idx * 2), fps, config: SPRINGS.keycap });
            return (
              <div key={k} style={{ transform: `translate3d(0, ${interpolate(popIn, [0, 1], [34, 0])}px, 0)` }}>
                <TactileKeycap label={k} size={68} pressed={pressed} active={isActive} accent={COLORS.volt} />
              </div>
            );
          })}
        </div>
      )}

      {/* 1. Fan of 10 Kinetic Worlds */}
      {mode === 'fan' && (
        <Camera25D rotateX={5} scale={interpolate(frame, [0, F_TERM], [0.97, 1.03], CLAMP)} blurPx={cutBlur(F_TERM)}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 52, marginTop: -56 }}>
            <KineticWords
              text="Ten Kinetic Worlds"
              startFrame={4}
              stagger={3}
              fontSize={98}
              highlightWords={['ten', 'worlds']}
              highlightColor={COLORS.volt}
            />
            <div style={{ position: 'relative', width: 1480, height: 420, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {[
                { label: '01 · Big Words', x: -504, rot: -7, col: COLORS.volt, z: 1 },
                { label: '05 · Terminal', x: -168, rot: -2.2, col: COLORS.ice, z: 2 },
                { label: '09 · Star Map', x: 168, rot: 2.2, col: COLORS.white, z: 3 },
                { label: '00 · Messages', x: 504, rot: 7, col: COLORS.imsgBlue, z: 2 },
              ].map((c, i) => (
                <div
                  key={c.label}
                  style={{
                    position: 'absolute',
                    width: 296,
                    height: 360,
                    borderRadius: 24,
                    background: 'linear-gradient(155deg, #1B1B24 0%, #101016 100%)',
                    border: `1.5px solid ${i === 0 ? COLORS.volt : 'rgba(250,250,252,0.16)'}`,
                    boxShadow: '0 34px 80px rgba(0,0,0,0.78)',
                    transform: `translate3d(${c.x * fanP}px, ${Math.abs(c.rot) * 2.4 * fanP}px, 0) rotate(${c.rot * fanP}deg)`,
                    padding: 26,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    zIndex: c.z,
                  }}
                >
                  <div style={{ fontFamily: FONTS.mono, fontSize: 15, fontWeight: 700, color: c.col }}>{c.label}</div>
                  <div style={{ fontFamily: FONTS.display, fontSize: 40, fontWeight: 800, color: COLORS.white, lineHeight: 1.04 }}>
                    {i === 0 ? 'LIVE BEAT' : i === 1 ? '> lyric()' : i === 2 ? '✦ NOVA' : 'Hey ♪'}
                  </div>
                  <div style={{ height: 5, width: '58%', borderRadius: 3, backgroundColor: c.col }} />
                </div>
              ))}
            </div>
          </div>
        </Camera25D>
      )}

      {/* 2. Live Terminal Code (Key 5) */}
      {mode === 'terminal' && (
        <Camera25D rotateX={4} rotateY={-5} scale={interpolate(termLocal, [0, 50], [0.95, 1.03], CLAMP)} blurPx={cutBlur(F_TERM) + cutBlur(F_STARS)}>
          <div style={{ marginTop: -70, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36 }}>
            <KineticWords text="Live Terminal Code" startFrame={F_TERM} stagger={2} fontSize={68} highlightWords={['terminal']} highlightColor={COLORS.volt} />
            <div
              style={{
                width: 1180,
                height: 440,
                borderRadius: 24,
                backgroundColor: '#101016',
                border: `1.5px solid ${COLORS.hairlineBright}`,
                boxShadow: '0 40px 100px rgba(0,0,0,0.85)',
                padding: '38px 54px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                fontFamily: FONTS.mono,
                fontSize: 34,
                lineHeight: 1.65,
              }}
            >
              <div style={{ color: COLORS.dim }}>// verse-engine :: mode 05</div>
              <div>
                <span style={{ color: COLORS.iceLight }}>{codeFull.slice(0, typedCount)}</span>
                <span
                  style={{
                    display: 'inline-block',
                    width: 18,
                    height: 36,
                    backgroundColor: COLORS.volt,
                    verticalAlign: 'middle',
                    marginLeft: 6,
                    opacity: cursorBlink ? 1 : 0.15,
                  }}
                />
              </div>
              <div style={{ color: COLORS.muted, fontSize: 24, marginTop: 18 }}>stage.sync(audio.bpm, &amp;lyric);</div>
            </div>
          </div>
        </Camera25D>
      )}

      {/* 3. Drifting Star Maps (Key 9) */}
      {mode === 'stars' && (
        <Camera25D rotateX={3} rotateY={4} scale={interpolate(frame - F_STARS, [0, 50], [0.96, 1.04], CLAMP)} blurPx={cutBlur(F_STARS) + cutBlur(F_MSG)}>
          <div style={{ position: 'relative', width: 1920, height: 1080 }}>
            <div style={{ position: 'absolute', top: 108, left: 0, right: 0, textAlign: 'center', zIndex: 5 }}>
              <KineticWords text="Drifting Star Maps" startFrame={F_STARS} stagger={2} fontSize={72} highlightWords={['star', 'maps']} highlightColor={COLORS.iceLight} />
            </div>
            <svg width={1920} height={820} viewBox="0 0 1920 820" style={{ position: 'absolute', top: 110, left: 0 }}>
              {starLinks.map(([a, b], i) => {
                const p = interpolate(frame - (F_STARS + i * 3), [0, 18], [0, 1], CLAMP);
                const sa = stars[a];
                const sb = stars[b];
                return (
                  <line
                    key={i}
                    x1={sa.x}
                    y1={sa.y + Math.sin(frame * 0.04 + a) * 10}
                    x2={sa.x + (sb.x - sa.x) * p}
                    y2={sa.y + Math.sin(frame * 0.04 + a) * 10 + (sb.y + Math.sin(frame * 0.04 + b) * 10 - (sa.y + Math.sin(frame * 0.04 + a) * 10)) * p}
                    stroke={i % 3 === 0 ? COLORS.volt : COLORS.iceLight}
                    strokeOpacity={0.7}
                    strokeWidth={2.5}
                  />
                );
              })}
              {stars.map((s, i) => (
                <g key={i}>
                  <circle cx={s.x} cy={s.y + Math.sin(frame * 0.04 + i) * 10} r={14} fill={i % 2 === 0 ? COLORS.voltDim : COLORS.iceDim} />
                  <circle cx={s.x} cy={s.y + Math.sin(frame * 0.04 + i) * 10} r={5.5} fill={i % 2 === 0 ? COLORS.volt : COLORS.white} />
                </g>
              ))}
            </svg>
            <div style={{ position: 'absolute', bottom: 255, left: 0, right: 0, textAlign: 'center', fontFamily: FONTS.serif, fontStyle: 'italic', fontSize: 54, color: COLORS.white }}>
              harmonies across the stars
            </div>
          </div>
        </Camera25D>
      )}

      {/* 4. Scrolling SFW iMessage Thread (Key 0) */}
      {mode === 'messages' && (
        <Camera25D rotateX={4} rotateY={-4} scale={interpolate(frame - F_MSG, [0, 60], [0.95, 1.03], CLAMP)} blurPx={cutBlur(F_MSG) + cutBlur(F_CT)}>
          <div style={{ marginTop: -70, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30 }}>
            <KineticWords text="Scrolling Text Thread" startFrame={F_MSG} stagger={2} fontSize={68} highlightWords={['text', 'thread']} highlightColor={COLORS.imsgBlue} />
            <div style={{ width: 780, display: 'flex', flexDirection: 'column', gap: 18 }}>
              {msgs.map((m, i) => {
                const mp = spring({ frame: Math.max(0, frame - (F_MSG + i * 9)), fps, config: SPRINGS.snappy });
                const isRight = m.side === 'right';
                return (
                  <div
                    key={m.text}
                    style={{
                      alignSelf: isRight ? 'flex-end' : 'flex-start',
                      padding: '18px 28px',
                      borderRadius: 28,
                      borderBottomRightRadius: isRight ? 8 : 28,
                      borderBottomLeftRadius: isRight ? 28 : 8,
                      backgroundColor: isRight ? COLORS.imsgBlue : '#23232B',
                      color: COLORS.white,
                      fontFamily: FONTS.sans,
                      fontSize: 30,
                      fontWeight: 600,
                      boxShadow: isRight ? '0 14px 36px rgba(10,132,255,0.34)' : '0 10px 26px rgba(0,0,0,0.45)',
                      transform: `translate3d(0, ${interpolate(mp, [0, 1], [32, 0])}px, 0) scale(${interpolate(mp, [0, 1], [0.9, 1])})`,
                      opacity: interpolate(mp, [0, 0.3], [0, 1], CLAMP),
                    }}
                  >
                    {m.text}
                  </div>
                );
              })}
            </div>
          </div>
        </Camera25D>
      )}

      {/* 5. Click-Through Lyrics over Softly Dimmed 2.5D Code + Kick Pulse */}
      {mode === 'clickthrough' && (
        <AbsoluteFill style={{ opacity: 1 - exitT * 0.6 }}>
          <Camera25D
            rotateX={4 - kickEnergy * 2.5}
            rotateY={-3 + kickEnergy * 1.8}
            scale={1.0 + kickEnergy * 0.045}
            blurPx={cutBlur(F_CT)}
          >
            {/* 2.5D Code Editor (softly dimmed) */}
            <div
              style={{
                width: 1460,
                height: 760,
                borderRadius: 26,
                backgroundColor: '#101016',
                border: `1.5px solid ${COLORS.hairlineBright}`,
                boxShadow: '0 44px 120px rgba(0,0,0,0.88)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ height: 52, backgroundColor: '#16161E', borderBottom: `1px solid ${COLORS.hairline}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', fontFamily: FONTS.mono, fontSize: 15, color: COLORS.muted }}>
                <div style={{ display: 'flex', gap: 9 }}>
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#3F3F46' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#3F3F46' }} />
                  <div style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#3F3F46' }} />
                </div>
                <span>aurastage / crates / aura-beat / analyse.rs</span>
                <span style={{ color: COLORS.volt, fontWeight: 700 }}>CLICK-THROUGH ON</span>
              </div>
              <div style={{ flex: 1, padding: '56px 76px', fontFamily: FONTS.mono, fontSize: 28, lineHeight: 2.05, color: 'rgba(212,212,216,0.48)' }}>
                <div>pub fn process_beat(&amp;mut self, pcm: &amp;[f32]) -&gt; DetectorFrame &#123;</div>
                <div>&nbsp;&nbsp;let bass_raw = self.low_bp.tick(rms(pcm));</div>
                <div
                  style={{
                    backgroundColor: frame >= F_CT + 24 ? 'rgba(56,189,248,0.18)' : 'transparent',
                    borderRadius: 8,
                    padding: '0 12px',
                    margin: '0 -12px',
                    color: frame >= F_CT + 24 ? COLORS.white : 'rgba(212,212,216,0.52)',
                  }}
                >
                  &nbsp;&nbsp;let kick = ratio &gt; 0.72 &amp;&amp; (bass - prev) &gt; 0.04;
                </div>
                <div>&nbsp;&nbsp;self.peak_bass = self.peak_bass.max(bass_raw);</div>
                <div>&nbsp;&nbsp;DetectorFrame &#123; bass: ratio, kick &#125;</div>
                <div>&#125;</div>
              </div>
            </div>

            {/* Soft dark scrim strictly behind floating click-through lyric (NO hard box!) */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'radial-gradient(ellipse 46% 18% at 50% 50%, rgba(9,9,11,0.78) 0%, rgba(9,9,11,0.0) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Floating white lyric */}
            <div
              style={{
                position: 'absolute',
                fontFamily: FONTS.display,
                fontSize: 82,
                fontWeight: 900,
                letterSpacing: '-0.04em',
                color: COLORS.white,
                textShadow: '0 8px 34px rgba(9,9,11,0.92), 0 0 28px rgba(198,255,0,0.22)',
                transform: `scale(${1 + kickEnergy * 0.08})`,
              }}
            >
              chasing signals in the light
            </div>
          </Camera25D>

          <GlowingCursor keys={ctCursor} accent={COLORS.volt} trail />
          <ReactiveEdgeGlow intensity={kickEnergy} />
        </AbsoluteFill>
      )}
    </AmbientObsidian>
  );
};
