import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CLAMP, COLORS, EASING, FONTS, SPRINGS, THEMES, getScene } from '@contracts/design-tokens';
import sfxCues from '@contracts/sfx-cues.json';
import {
  Camera25D,
  DynamicThemeBackdrop,
  ElasticHeadline,
  GlowingCursor,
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

  const mode =
    frame < F_TERM
      ? 'fan'
      : frame < F_STARS
        ? 'terminal'
        : frame < F_MSG
          ? 'stars'
          : frame < F_CT
            ? 'messages'
            : 'clickthrough';

  const activeKeyLabel =
    mode === 'fan' ? '1' : mode === 'terminal' ? '5' : mode === 'stars' ? '9' : '0';

  // Dynamic color-composition theme shifting per kinetic world!
  const theme =
    mode === 'terminal'
      ? THEMES.terminalGreen
      : mode === 'stars'
        ? THEMES.starIndigo
        : mode === 'messages'
          ? THEMES.messagesTrueBlue
          : THEMES.obsidianLime;

  const cutBlur = (t0: number) =>
    frame >= t0 - 5 && frame <= t0 + 10 ? interpolate(Math.abs(frame - t0), [0, 10], [11, 0], CLAMP) : 0;

  // Heavy kick pulse envelope (2.5x stronger glow + chromatic RGB split!)
  const kickDist = frame - F_KICK;
  const kickEnergy =
    kickDist >= 0
      ? Math.max(Math.exp(-kickDist * 0.088), kickDist >= 30 ? Math.exp(-(kickDist - 30) * 0.10) * 0.9 : 0)
      : 0;
  const rgbShift = kickEnergy * 8;

  const fanP = spring({ frame: Math.max(0, frame - F_KEY), fps, config: SPRINGS.snappy });

  const termLocal = Math.max(0, frame - F_TERM);
  const codeFull = 'const lyric = "chasing signals in the light";';
  const typedCount = Math.floor(interpolate(termLocal, [4, 42], [0, codeFull.length], CLAMP));
  const cursorBlink = Math.floor(frame / 14) % 2 === 0;

  const stars = [
    { x: 320, y: 270 }, { x: 560, y: 190 }, { x: 760, y: 310 },
    { x: 1020, y: 210 }, { x: 1240, y: 350 }, { x: 1480, y: 230 },
    { x: 640, y: 460 }, { x: 930, y: 420 }, { x: 1180, y: 500 },
  ];
  const starLinks = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 3], [7, 8], [8, 4]];

  const msgs = [
    { side: 'left', text: 'floating through the velvet night' },
    { side: 'right', text: 'chasing signals in the light' },
    { side: 'left', text: 'harmonies across the stars' },
    { side: 'right', text: 'every beat right on time' },
  ];

  const ctCursor: CursorKey[] = [
    { frame: F_CT, x: 1280, y: 740 },
    { frame: F_CT + 24, x: 820, y: 520, click: true },
    { frame: DUR - 10, x: 980, y: 520 },
  ];

  const exitT = interpolate(frame, [DUR - 14, DUR], [0, 1], { ...CLAMP, easing: EASING.sharpIn });

  return (
    <DynamicThemeBackdrop theme={theme} boostA={kickEnergy * 0.22} boostB={kickEnergy * 0.20}>
      {/* Persistent 10-key mechanical row (1..0) matching "ten kinetic worlds" */}
      {mode !== 'clickthrough' && (
        <div
          style={{
            position: 'absolute',
            bottom: 66,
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
            const keyAccent = mode === 'stars' ? COLORS.violet : mode === 'messages' ? COLORS.trueBlue : COLORS.lime;
            return (
              <div key={k} style={{ transform: `translate3d(0, ${interpolate(popIn, [0, 1], [34, 0])}px, 0)` }}>
                <TactileKeycap label={k} size={68} pressed={pressed} active={isActive} accent={keyAccent} />
              </div>
            );
          })}
        </div>
      )}

      {/* 1. Fan of 4 preview cards (4th explicitly labeled "10 · Messages"!) */}
      {mode === 'fan' && (
        <Camera25D rotateX={5} scale={interpolate(frame, [0, F_TERM], [0.97, 1.03], CLAMP)} blurPx={cutBlur(F_TERM)}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 50, marginTop: -56 }}>
            <ElasticHeadline
              text="Ten Kinetic Worlds"
              startFrame={4}
              stagger={3}
              fontSize={98}
              highlightWords={['ten', 'worlds']}
              highlightColor={COLORS.lime}
            />
            <div style={{ position: 'relative', width: 1480, height: 420, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {[
                { label: '01 · Big Words', x: -504, rot: -7, col: COLORS.lime, z: 1 },
                { label: '05 · Terminal', x: -168, rot: -2.2, col: COLORS.termGreen, z: 2 },
                { label: '09 · Star Map', x: 168, rot: 2.2, col: COLORS.violet, z: 3 },
                { label: '10 · Messages', x: 504, rot: 7, col: COLORS.trueBlue, z: 2 },
              ].map((c, i) => (
                <div
                  key={c.label}
                  style={{
                    position: 'absolute',
                    width: 296,
                    height: 360,
                    borderRadius: 24,
                    background: 'linear-gradient(155deg, #1B1B24 0%, #101016 100%)',
                    border: `1.5px solid ${i === 0 ? COLORS.lime : 'rgba(250,250,252,0.18)'}`,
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

      {/* 2. Live Terminal Code — Terminal Green / Electric Lime */}
      {mode === 'terminal' && (
        <Camera25D rotateX={4} rotateY={-5} drift={0.04} driftFrames={80} blurPx={cutBlur(F_TERM) + cutBlur(F_STARS)}>
          <div style={{ marginTop: -70, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36 }}>
            <ElasticHeadline text="Live Terminal Code" startFrame={F_TERM} stagger={2} fontSize={72} highlightWords={['terminal']} highlightColor={COLORS.lime} />
            <div
              style={{
                width: 1180,
                height: 440,
                borderRadius: 24,
                backgroundColor: '#07140B',
                border: `1.5px solid rgba(34,197,94,0.42)`,
                boxShadow: '0 40px 100px rgba(0,0,0,0.85), 0 0 70px rgba(34,197,94,0.22)',
                padding: '38px 54px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                fontFamily: FONTS.mono,
                fontSize: 34,
                lineHeight: 1.65,
              }}
            >
              <div style={{ color: '#4ADE80', opacity: 0.72 }}>// verse-engine :: mode 05</div>
              <div>
                <span style={{ color: '#DCFCE7' }}>{codeFull.slice(0, typedCount)}</span>
                <span
                  style={{
                    display: 'inline-block',
                    width: 18,
                    height: 36,
                    backgroundColor: COLORS.lime,
                    verticalAlign: 'middle',
                    marginLeft: 6,
                    opacity: cursorBlink ? 1 : 0.15,
                  }}
                />
              </div>
              <div style={{ color: '#86EFAC', fontSize: 24, marginTop: 18 }}>stage.sync(audio.bpm, &amp;lyric);</div>
            </div>
          </div>
        </Camera25D>
      )}

      {/* 3. Drifting Star Maps — Deep Indigo / Violet */}
      {mode === 'stars' && (
        <Camera25D rotateX={3} rotateY={4} drift={0.04} driftFrames={80} blurPx={cutBlur(F_STARS) + cutBlur(F_MSG)}>
          <div style={{ position: 'relative', width: 1920, height: 1080 }}>
            <div style={{ position: 'absolute', top: 108, left: 0, right: 0, textAlign: 'center', zIndex: 5 }}>
              <ElasticHeadline text="Drifting Star Maps" startFrame={F_STARS} stagger={2} fontSize={74} highlightWords={['star', 'maps']} highlightColor={COLORS.violet} />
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
                    stroke={i % 3 === 0 ? COLORS.violet : COLORS.iceLight}
                    strokeOpacity={0.82}
                    strokeWidth={2.8}
                  />
                );
              })}
              {stars.map((s, i) => (
                <g key={i}>
                  <circle cx={s.x} cy={s.y + Math.sin(frame * 0.04 + i) * 10} r={18} fill={i % 2 === 0 ? 'rgba(167,139,250,0.28)' : COLORS.iceDim} />
                  <circle cx={s.x} cy={s.y + Math.sin(frame * 0.04 + i) * 10} r={6} fill={i % 2 === 0 ? COLORS.violet : COLORS.white} />
                </g>
              ))}
            </svg>
            <div style={{ position: 'absolute', bottom: 255, left: 0, right: 0, textAlign: 'center', fontFamily: FONTS.serif, fontStyle: 'italic', fontSize: 56, color: COLORS.white, textShadow: '0 0 36px rgba(167,139,250,0.55)' }}>
              harmonies across the stars
            </div>
          </div>
        </Camera25D>
      )}

      {/* 4. Scrolling SFW iMessage Thread — True Blue oklch(0.64 0.14 250) */}
      {mode === 'messages' && (
        <Camera25D rotateX={4} rotateY={-4} drift={0.035} driftFrames={90} blurPx={cutBlur(F_MSG) + cutBlur(F_CT)}>
          <div style={{ marginTop: -70, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30 }}>
            <ElasticHeadline text="Scrolling Text Thread" startFrame={F_MSG} stagger={2} fontSize={72} highlightWords={['text', 'thread']} highlightColor={COLORS.trueBlue} />
            <div style={{ width: 800, display: 'flex', flexDirection: 'column', gap: 18 }}>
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
                      backgroundColor: isRight ? COLORS.trueBlue : '#1E293B',
                      color: COLORS.white,
                      fontFamily: FONTS.sans,
                      fontSize: 30,
                      fontWeight: 600,
                      boxShadow: isRight ? '0 14px 40px oklch(0.64 0.14 250 / 0.45)' : '0 10px 26px rgba(0,0,0,0.45)',
                      transform: `translate3d(0, ${interpolate(mp, [0, 1], [32, 0])}px, 0) scale(${interpolate(mp, [0, 1], [0.92, 1])})`,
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

      {/* 5. Click-Through Lyrics + Soft Dark Scrim + 2.5x Kick Glow + Chromatic Pulse */}
      {mode === 'clickthrough' && (
        <AbsoluteFill style={{ opacity: 1 - exitT * 0.55 }}>
          <Camera25D
            rotateX={4 - kickEnergy * 3.0}
            rotateY={-3 + kickEnergy * 2.2}
            scale={1.0 + kickEnergy * 0.055}
            blurPx={cutBlur(F_CT)}
          >
            <div
              style={{
                width: 1460,
                height: 760,
                borderRadius: 26,
                backgroundColor: '#101016',
                border: `1.5px solid ${kickEnergy > 0.15 ? COLORS.lime : COLORS.hairlineBright}`,
                boxShadow: `0 44px 120px rgba(0,0,0,0.88)${kickEnergy > 0.1 ? `, 0 0 ${kickEnergy * 90}px rgba(198,255,0,0.42)` : ''}`,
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
                <span style={{ color: COLORS.lime, fontWeight: 700 }}>CLICK-THROUGH ON</span>
              </div>
              <div style={{ flex: 1, padding: '56px 76px', fontFamily: FONTS.mono, fontSize: 28, lineHeight: 2.05, color: 'rgba(212,212,216,0.42)' }}>
                <div>pub fn process_beat(&amp;mut self, pcm: &amp;[f32]) -&gt; DetectorFrame &#123;</div>
                <div>&nbsp;&nbsp;let bass_raw = self.low_bp.tick(rms(pcm));</div>
                <div
                  style={{
                    backgroundColor: frame >= F_CT + 24 ? 'rgba(56,189,248,0.20)' : 'transparent',
                    borderRadius: 8,
                    padding: '0 12px',
                    margin: '0 -12px',
                    color: frame >= F_CT + 24 ? COLORS.white : 'rgba(212,212,216,0.48)',
                  }}
                >
                  &nbsp;&nbsp;let kick = ratio &gt; 0.72 &amp;&amp; (bass - prev) &gt; 0.04;
                </div>
                <div>&nbsp;&nbsp;self.peak_bass = self.peak_bass.max(bass_raw);</div>
                <div>&nbsp;&nbsp;DetectorFrame &#123; bass: ratio, kick &#125;</div>
                <div>&#125;</div>
              </div>
            </div>

            {/* Stronger soft radial dark scrim strictly behind floating lyrics (NO hard box!) */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'radial-gradient(ellipse 50% 20% at 50% 50%, rgba(9,9,11,0.88) 0%, rgba(9,9,11,0.45) 55%, rgba(9,9,11,0.0) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Floating white lyric with subtle chromatic-aberration RGB fringe on bass kick */}
            <div
              style={{
                position: 'absolute',
                fontFamily: FONTS.display,
                fontSize: 84,
                fontWeight: 900,
                letterSpacing: '-0.04em',
                color: COLORS.white,
                textShadow:
                  kickEnergy > 0.08
                    ? `${-rgbShift.toFixed(1)}px 0 rgba(56,189,248,0.9), ${rgbShift.toFixed(1)}px 0 rgba(198,255,0,0.9), 0 10px 38px rgba(9,9,11,0.96)`
                    : '0 10px 38px rgba(9,9,11,0.96)',
                transform: `scale(${1 + kickEnergy * 0.1})`,
              }}
            >
              chasing signals in the light
            </div>
          </Camera25D>

          <GlowingCursor keys={ctCursor} accent={COLORS.lime} trail />
          <ReactiveEdgeGlow intensity={kickEnergy} boost25x />
        </AbsoluteFill>
      )}
    </DynamicThemeBackdrop>
  );
};
