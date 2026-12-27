import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, EASING, FONTS, RADIUS, SAFE_MARGIN, SPRINGS, syntheticBeatPulse } from '../../../contracts/design-tokens';
import {
  AmbientBackdrop,
  BeatGlowRim2D,
  ImageStretchTransition,
  IndustrialCrosshairs,
  RippleRing,
  ScanLineSweep,
  SnappyTextStretch,
  VoltHighlighterBlock,
} from '../../../contracts/motion-primitives';
import voTimings from '../../../contracts/vo-timings.json';

interface TimingWord {
  word: string;
  frame: number;
}

interface TimingBeat {
  id: string;
  start_frame: number;
  end_frame: number;
  words: TimingWord[];
}

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const BEAT = (voTimings.beats.find((b) => b.id === 'beat1_hook') ?? voTimings.beats[0]) as TimingBeat;
const BEAT_DURATION = Math.max(1, BEAT.end_frame - BEAT.start_frame);

function findWordFrame(
  beat: TimingBeat,
  matchSubstr: string | string[],
  fallbackFraction: number
): number {
  const candidates = (Array.isArray(matchSubstr) ? matchSubstr : [matchSubstr]).map((s) =>
    s.toLowerCase()
  );
  const found = beat.words.find((w) => {
    const clean = w.word.toLowerCase().replace(/[^a-z0-9]/g, '');
    return candidates.some((c) => clean.includes(c) || w.word.toLowerCase().includes(c));
  });
  if (found) {
    return Math.max(0, found.frame - beat.start_frame);
  }
  return Math.round(BEAT_DURATION * fallbackFraction);
}

const EDITOR_LINES: Array<{ num: string; tokens: Array<{ text: string; color: string }> }> = [
  {
    num: '42',
    tokens: [
      { text: 'pub fn ', color: 'oklch(0.828 0.006 250.0)' },
      { text: 'sample_bass', color: 'oklch(0.929 0.006 250.0)' },
      { text: '(frame: ', color: 'oklch(0.711 0.012 250.0)' },
      { text: '&[f32]', color: 'oklch(0.837 0.006 250.0)' },
      { text: ') -> f32 {', color: 'oklch(0.711 0.012 250.0)' },
    ],
  },
  {
    num: '43',
    tokens: [
      { text: '  let ', color: 'oklch(0.828 0.006 250.0)' },
      { text: 'lp ', color: 'oklch(0.929 0.006 250.0)' },
      { text: '= self.lowpass.tick(frame, 250.0);', color: 'oklch(0.711 0.012 250.0)' },
    ],
  },
  {
    num: '44',
    tokens: [
      { text: '  let ', color: 'oklch(0.828 0.006 250.0)' },
      { text: 'hp ', color: 'oklch(0.929 0.006 250.0)' },
      { text: '= self.highpass.tick(lp, 20.0);', color: 'oklch(0.711 0.012 250.0)' },
    ],
  },
  {
    num: '45',
    tokens: [
      { text: '  bus.emit(', color: 'oklch(0.711 0.012 250.0)' },
      { text: '"beat:energy"', color: 'oklch(0.837 0.006 250.0)' },
      { text: ', hp.abs());', color: 'oklch(0.711 0.012 250.0)' },
    ],
  },
  {
    num: '46',
    tokens: [{ text: '}', color: 'oklch(0.711 0.012 250.0)' }],
  },
  {
    num: '47',
    tokens: [
      { text: 'channel.broadcast(', color: 'oklch(0.711 0.012 250.0)' },
      { text: 'sync_state', color: 'oklch(0.828 0.006 250.0)' },
      { text: ');', color: 'oklch(0.711 0.012 250.0)' },
    ],
  },
];

export const Beat1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const tabFrame = findWordFrame(BEAT, ['live', 'show', 'music'], 0.14);
  const boringFrame = findWordFrame(BEAT, ['dead', 'white', 'box'], 0.48);
  // White-box shatter locked exactly to 00:04.0 (f240)
  const snapFrame = Math.min(BEAT_DURATION - 16, 240);

  const bass = syntheticBeatPulse(frame);

  // Subtle dull drift during Phase A so canvas never freezes
  const boringDriftX = interpolate(frame, [0, snapFrame], [0, -14], CLAMP);
  const boringDriftY = Math.sin(frame * 0.045) * 4;
  const boringTensionScale = interpolate(
    frame,
    [0, Math.max(1, snapFrame - 18), snapFrame],
    [1.0, 1.018, 0.962],
    { ...CLAMP, easing: EASING.sharpIn }
  );

  // Dull Alt-Tab key flicker badge on "tabbing"
  const altTabPulse =
    frame >= tabFrame && frame <= tabFrame + 48
      ? interpolate(frame - tabFrame, [0, 6, 36, 48], [0, 1, 1, 0], CLAMP)
      : 0;

  // Flat lyric line dull fade on "boring white box"
  const boringBoxDim = interpolate(frame, [boringFrame, snapFrame], [1, 0.88], CLAMP);

  // Phase B push motion after snap
  const postSnap = Math.max(0, frame - snapFrame);
  const phaseBPush = interpolate(
    postSnap,
    [0, Math.max(1, BEAT_DURATION - snapFrame)],
    [1.0, 1.048],
    { ...CLAMP, easing: EASING.quintOut }
  );
  const notchDrop = spring({
    frame: postSnap,
    fps,
    config: SPRINGS.isleNotch,
  });
  const notchY = frame >= snapFrame ? interpolate(notchDrop, [0, 1], [-68, 0]) : -68;
  const lyricReveal = interpolate(postSnap, [4, 20], [0, 1], {
    ...CLAMP,
    easing: EASING.expoOut,
  });
  const eqPhase = frame * 0.26;
  const coverRot = frame * 0.9;

  const activeWordIdx = Math.floor(interpolate(postSnap, [6, 56], [0, 4.99], CLAMP));
  const lyricWords = ['Floating', 'through', 'the', 'velvet', 'night'];

  return (
    <AbsoluteFill style={{ backgroundColor: 'oklch(0.228 0.010 250.0)', overflow: 'hidden' }}>
      {/* ── PHASE A: Muted, flat, cramped light-gray lyric window ── */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg in oklab, oklch(0.274 0.012 250.0) 0%, oklch(0.232 0.010 250.0) 55%, oklch(0.206 0.010 250.0) 100%)',
        }}
      >
        {/* Faint flat background desktop bars */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 36,
            backgroundColor: 'oklch(0.310 0.012 250.0)',
            borderBottom: '1px solid oklch(0.368 0.012 250.0)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 22px',
            fontFamily: 'system-ui, sans-serif',
            fontSize: 13,
            color: 'oklch(0.694 0.012 250.0)',
          }}
        >
          <span>Desktop · Workspace 1</span>
          <span>22:41</span>
        </div>

        {/* Faint background window outline behind the boring box */}
        <div
          style={{
            position: 'absolute',
            left: 110,
            top: 230,
            width: 580,
            height: 560,
            borderRadius: 8,
            backgroundColor: 'oklch(0.252 0.012 250.0)',
            border: '1px solid oklch(0.330 0.012 250.0)',
            opacity: 0.55,
            padding: 28,
            fontFamily: FONTS.mono,
            fontSize: 15,
            lineHeight: 1.9,
            color: 'oklch(0.498 0.012 250.0)',
          }}
        >
          <div>const player = connect();</div>
          <div>// waiting for focus...</div>
          <div>window.blur();</div>
        </div>

        <IndustrialCrosshairs insetX={68} insetY={56} activePulse={0.25} />
        {/* Callout headline with Acid Volt highlighter wipe inverting text to Knockout Dark */}
        <div
          style={{
            position: 'absolute',
            top: SAFE_MARGIN.y + 18,
            left: SAFE_MARGIN.x,
            right: SAFE_MARGIN.x,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 22,
            zIndex: 10,
          }}
        >
          <SnappyTextStretch
            text="Stuck in a"
            startFrame={132}
            durationFrames={18}
            staggerFrames={4}
            fontFamily={FONTS.display}
            fontSize={72}
            fontWeight={800}
            color={COLORS.text.primary}
            letterSpacing="-0.03em"
          />
          <VoltHighlighterBlock
            text="dead white box"
            startFrame={160}
            wipeFrames={26}
            fontFamily={FONTS.display}
            fontSize={72}
            fontWeight={900}
            paddingX={22}
            paddingY={6}
          />
        </div>

        {/* Flat white/light-gray boring lyric window */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 286,
            width: 860,
            height: 500,
            transform: `translate3d(calc(-50% + ${boringDriftX}px), ${boringDriftY}px, 0) scale(${boringTensionScale})`,
            backgroundColor: 'oklch(0.962 0.003 250.0)',
            border: '2px solid oklch(0.828 0.006 250.0)',
            borderRadius: 8,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            opacity: boringBoxDim,
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          {/* Dull window titlebar */}
          <div
            style={{
              height: 44,
              backgroundColor: 'oklch(0.917 0.006 250.0)',
              borderBottom: '1px solid oklch(0.857 0.006 250.0)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 18px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: 'oklch(0.785 0.006 250.0)' }} />
              <div style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: 'oklch(0.785 0.006 250.0)' }} />
              <div style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: 'oklch(0.785 0.006 250.0)' }} />
            </div>
            <span style={{ fontSize: 15, fontWeight: 500, color: 'oklch(0.506 0.012 250.0)' }}>
              Lyrics Viewer — Untitled Window
            </span>
            <span style={{ fontSize: 13, color: 'oklch(0.637 0.012 250.0)' }}>_ [] X</span>
          </div>

          {/* Cramped flat interior */}
          <div style={{ flex: 1, padding: '36px 46px', display: 'flex', flexDirection: 'column', gap: 24, position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  backgroundColor: 'oklch(0.872 0.006 250.0)',
                  border: '1px solid oklch(0.808 0.006 250.0)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  color: 'oklch(0.569 0.012 250.0)',
                  fontWeight: 600,
                }}
              >
                ART
              </div>
              <div>
                <div style={{ fontSize: 22, fontWeight: 600, color: 'oklch(0.367 0.012 250.0)' }}>Starlight Odyssey</div>
                <div style={{ fontSize: 15, color: 'oklch(0.593 0.012 250.0)' }}>Aura Ensemble · Window Not Pinned</div>
              </div>
            </div>

            <div style={{ height: 1, backgroundColor: 'oklch(0.896 0.006 250.0)' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: 'oklch(0.471 0.012 250.0)' }}>
              <div style={{ fontSize: 24, color: 'oklch(0.643 0.012 250.0)' }}>Floating through the velvet night</div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 600,
                  color: 'oklch(0.296 0.012 250.0)',
                  backgroundColor: 'oklch(0.923 0.006 250.0)',
                  padding: '8px 12px',
                  width: 'fit-content',
                }}
              >
                chasing signals in the light
              </div>
              <div style={{ fontSize: 24, color: 'oklch(0.643 0.012 250.0)' }}>Harmonies across the stars</div>
              <div style={{ fontSize: 24, color: 'oklch(0.718 0.012 250.0)' }}>distant echoes from afar</div>
              <div style={{ fontSize: 24, color: 'oklch(0.785 0.006 250.0)' }}>Infinite horizon glows</div>
            </div>

            {/* Flat boring scrollbar */}
            <div
              style={{
                position: 'absolute',
                right: 10,
                top: 18,
                bottom: 18,
                width: 12,
                backgroundColor: 'oklch(0.917 0.006 250.0)',
                borderRadius: 6,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 60 + Math.sin(frame * 0.08) * 14,
                  left: 2,
                  right: 2,
                  height: 92,
                  backgroundColor: 'oklch(0.776 0.006 250.0)',
                  borderRadius: 4,
                }}
              />
            </div>
          </div>

          {/* Flat status footer */}
          <div
            style={{
              height: 36,
              backgroundColor: 'oklch(0.932 0.005 250.0)',
              borderTop: '1px solid oklch(0.857 0.006 250.0)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 18px',
              fontSize: 13,
              color: 'oklch(0.569 0.012 250.0)',
            }}
          >
            <span>Opaque window · Steals focus</span>
            <span>01:14 / 03:30</span>
          </div>
        </div>

        {/* Brief dull Alt+Tab hint floating right below the box */}
        {altTabPulse > 0.01 && (
          <div
            style={{
              position: 'absolute',
              bottom: 122,
              left: '50%',
              transform: `translateX(-50%) scale(${0.95 + altTabPulse * 0.05})`,
              opacity: altTabPulse,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '10px 24px',
              borderRadius: 8,
              backgroundColor: 'oklch(0.298 0.012 250.0)',
              border: '1px solid oklch(0.422 0.012 250.0)',
              fontFamily: FONTS.mono,
              fontSize: 22,
              fontWeight: 600,
              color: 'oklch(0.877 0.006 250.0)',
            }}
          >
            <span style={{ padding: '4px 12px', backgroundColor: 'oklch(0.361 0.012 250.0)', borderRadius: 4 }}>Alt</span>
            <span style={{ color: 'oklch(0.648 0.012 250.0)' }}>+</span>
            <span style={{ padding: '4px 12px', backgroundColor: 'oklch(0.361 0.012 250.0)', borderRadius: 4 }}>Tab</span>
          </div>
        )}
      </AbsoluteFill>

      {/* ── PHASE B: Hard Jitter ImageStretchTransition snapping into obsidian Verse ── */}
      {frame >= snapFrame && (
        <ImageStretchTransition
          startFrame={snapFrame}
          durationFrames={18}
          direction="center"
          innerScaleFrom={1.16}
          borderRadius={0}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 30,
          }}
        >
          <AbsoluteFill
            style={{
              backgroundColor: COLORS.obsidian.void,
              transform: `scale(${phaseBPush})`,
              transformOrigin: 'center center',
            }}
          >
            <AmbientBackdrop
              primaryColor={COLORS.accent.ember}
              secondaryColor={COLORS.accent.violet}
              tertiaryColor={COLORS.accent.cyan}
              glowOpacity={0.34 + bass * 0.14}
              baseColor={COLORS.obsidian.void}
            />

            <BeatGlowRim2D
              primaryColor={COLORS.accent.ember}
              secondaryColor={COLORS.accent.violet}
              bass={bass}
              thickness={58}
              intensity={1.05}
            />

            {/* Subtle dark code editor hint underneath translucent floating lyrics */}
            <div
              style={{
                position: 'absolute',
                left: SAFE_MARGIN.x + 80,
                right: SAFE_MARGIN.x + 80,
                bottom: 112,
                padding: '34px 44px',
                borderRadius: RADIUS.lg,
                backgroundColor: 'oklab(0.1604 -0.0034 -0.0094 / 0.560)',
                boxShadow: '0 24px 70px oklab(0.1100 -0.0021 -0.0056 / 0.720), 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.060)',
                opacity: 0.48 * lyricReveal,
                fontFamily: FONTS.mono,
                fontSize: 22,
                lineHeight: 1.85,
              }}
            >
              {EDITOR_LINES.map((line) => (
                <div key={line.num} style={{ display: 'flex', gap: 26 }}>
                  <span style={{ color: 'oklab(0.9759 -0.0014 -0.0038 / 0.240)', width: 32, textAlign: 'right' }}>
                    {line.num}
                  </span>
                  <span>
                    {line.tokens.map((tok, i) => (
                      <span key={i} style={{ color: tok.color }}>
                        {tok.text}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>

            {/* Pulsing Top-Edge Dynamic Notch */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: `translate3d(-50%, ${notchY}px, 0)`,
                width: 440,
                height: 58,
                backgroundColor: COLORS.obsidian.notchFill,
                borderBottomLeftRadius: 24,
                borderBottomRightRadius: 24,
                boxShadow:
                  '0 18px 46px oklab(0.1100 -0.0021 -0.0056 / 0.850), inset 0 -1px 0 oklab(1.0000 -0.0000 -0.0000 / 0.160), 0 0 36px oklab(0.6759 -0.0479 -0.1316 / 0.280)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 22px',
                zIndex: 45,
              }}
            >
              {/* Left concave ear */}
              <svg
                width={18}
                height={18}
                viewBox="0 0 18 18"
                style={{ position: 'absolute', left: -17, top: 0 }}
              >
                <path d="M18 0 L18 18 A18 18 0 0 0 0 0 Z" fill={COLORS.obsidian.notchFill} />
              </svg>
              {/* Right concave ear */}
              <svg
                width={18}
                height={18}
                viewBox="0 0 18 18"
                style={{ position: 'absolute', right: -17, top: 0 }}
              >
                <path d="M0 0 L0 18 A18 18 0 0 1 18 0 Z" fill={COLORS.obsidian.notchFill} />
              </svg>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Img
                  src={staticFile('fresh/starlight-odyssey-cover.png')}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9999,
                    objectFit: 'cover',
                    transform: `rotate(${coverRot}deg)`,
                    boxShadow: '0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.200)',
                  }}
                />
                <span
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 18,
                    fontWeight: 600,
                    color: COLORS.text.primary,
                    letterSpacing: '-0.01em',
                  }}
                >
                  Starlight Odyssey
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: 22 }}>
                  {[0, 1, 2, 3].map((barIdx) => {
                    const h = 6 + (0.35 + 0.65 * Math.abs(Math.sin(eqPhase + barIdx * 1.15))) * (12 + bass * 8);
                    return (
                      <div
                        key={barIdx}
                        style={{
                          width: 4,
                          height: h,
                          borderRadius: 99,
                          backgroundColor: COLORS.accent.ember,
                        }}
                      />
                    );
                  })}
                </div>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 15,
                    color: COLORS.text.secondary,
                  }}
                >
                  22:41
                </span>
              </div>
            </div>

            {/* Translucent floating lyric right over the dark editor */}
            <div
              style={{
                position: 'absolute',
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                top: 560,
                display: 'flex',
                justifyContent: 'center',
                gap: 24,
                opacity: lyricReveal,
                transform: `translate3d(0, ${interpolate(lyricReveal, [0, 1], [34, 0])}px, 0)`,
                zIndex: 42,
              }}
            >
              {lyricWords.map((word, idx) => {
                const isLit = idx === activeWordIdx;
                const isPast = idx < activeWordIdx;
                return (
                  <span
                    key={word}
                    style={{
                      fontFamily: FONTS.display,
                      fontSize: 66,
                      fontWeight: 800,
                      letterSpacing: '-0.03em',
                      color: isLit
                        ? COLORS.accent.ember
                        : isPast
                          ? COLORS.text.primary
                          : 'oklab(0.9759 -0.0014 -0.0038 / 0.360)',
                      textShadow: isLit
                        ? `0 0 38px ${COLORS.accent.emberGlow}`
                        : '0 8px 32px oklab(0.1100 -0.0021 -0.0056 / 0.850)',
                      transform: isLit ? `scale(${1.06 + bass * 0.04})` : 'scale(1)',
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </div>

            {/* Punchy STOP. hero headline */}
            <div
              style={{
                position: 'absolute',
                top: 215,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                justifyContent: 'center',
                zIndex: 50,
              }}
            >
              <SnappyTextStretch
                text="STOP."
                startFrame={snapFrame + 2}
                mode="inflate"
                fontFamily={FONTS.display}
                fontSize={196}
                fontWeight={900}
                color={COLORS.accent.ember}
                lineHeight={0.95}
                style={{
                  textShadow: `0 0 72px ${COLORS.accent.emberGlow}, 0 24px 60px oklab(0.1100 -0.0021 -0.0056 / 0.850)`,
                }}
              />
            </div>

            {/* Subtle snap scan sheen */}
            <ScanLineSweep
              startFrame={snapFrame + 1}
              durationFrames={26}
              color={COLORS.accent.ember}
              opacity={0.3}
              bandWidthPx={240}
            />

            {/* Impact ripple right at snap */}
            <RippleRing
              x={960}
              y={540}
              startFrame={snapFrame}
              durationFrames={34}
              minRadius={60}
              maxRadius={680}
              color={COLORS.accent.ember}
              strokeWidth={4}
              rings={2}
            />
          </AbsoluteFill>
        </ImageStretchTransition>
      )}
    </AbsoluteFill>
  );
};
