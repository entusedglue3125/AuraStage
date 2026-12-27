import React from 'react';
import { AbsoluteFill, Img, Sequence, spring, staticFile, useCurrentFrame } from 'remotion';
import {
  AnimatedCursor,
  FONTS,
  LiquidGlassCard,
  ObsidianBackdrop,
  PixelFxSprite,
  ScanLineSweep,
  TagPill,
} from '../components/MotionPrimitives';
import { ScultaStage3D } from '../components/ScultaStage3D';
import {
  COLORS,
  FPS,
  bassAt,
  beatPulse,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  mix,
  ramp,
} from '../theme';

/* ──────────────────────────────────────────────────────────────────────────
 * 3A: Sculta 3D Hardware Centerpiece + Dynamic Notch & WebGL Liquid Glass
 * Beats 20..30 (300 frames = 5.0s)
 * ────────────────────────────────────────────────────────────────────────── */
const Beat3AScultaNotch: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..300
  const globalFrame = globalStart + f;

  const leftIn = spring({ frame: f, fps: FPS, config: { damping: 17, stiffness: 140 } });
  const rightIn = spring({ frame: Math.max(0, f - 12), fps: FPS, config: { damping: 16, stiffness: 155 } });

  // Beat 24 (local f=120): Notch expands to full player + weather deck
  const expandSpr = spring({
    frame: Math.max(0, f - 118),
    fps: FPS,
    config: { damping: 15, stiffness: 165 },
  });

  // Animated cursor glides from top-left toward the notch pill, clicks at f=118, then hovers tabs
  const toNotch = ramp(f, 44, 64, easeInOutCubic);
  const toWeather = ramp(f, 165, 70, easeInOutCubic);
  const curX = mix(mix(1660, 1465, toNotch), 1615, toWeather);
  const curY = mix(mix(440, 326, toNotch), 495, toWeather);
  const press = f >= 112 && f <= 126 ? Math.sin(clamp01((f - 112) / 14) * Math.PI) : 0;
  const ripple = f >= 118 ? clamp01((f - 118) / 24) : 0;

  const activeTabIdx = f < 145 ? 0 : f < 195 ? 1 : f < 235 ? 2 : 3;
  const TABS = ['player', 'lyrics', 'stage', 'weather'];

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[26, 48]}
        violetPos={[72, 65]}
        cyanPos={[74, 24]}
        intensity={1.1}
      />

      {/* Top Section Tag */}
      <div
        style={{
          position: 'absolute',
          top: 52,
          left: 76,
          right: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity: leftIn,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <TagPill label="01 / Dynamic Notch HUD" color={COLORS.cyan} active />
          <span style={{ fontFamily: FONTS.mono, fontSize: 14, color: COLORS.muted }}>
            SCULTA 3D HARDWARE STAGE · WEBGL LIQUID GLASS
          </span>
        </div>
        <span style={{ fontFamily: FONTS.mono, fontSize: 13, color: COLORS.subtle }}>
          SDF REFRACTION · MET NORWAY WEATHER
        </span>
      </div>

      {/* Left 56%: Live Sculta 3D Desktop Audio-Stage Rig */}
      <div
        style={{
          position: 'absolute',
          left: 44,
          top: 120,
          width: 1050,
          height: 860,
          opacity: leftIn,
        }}
      >
        <ScultaStage3D
          width={1050}
          height={860}
          globalFrame={globalFrame}
          localFrame={f}
          mode="hero"
          detachStartFrame={118}
          cameraZ={5.75}
        />

        {/* Floating callout badge tied cleanly above detached 3D notch */}
        <div
          style={{
            position: 'absolute',
            left: 280,
            top: 32,
            padding: '8px 18px',
            borderRadius: 999,
            background: 'rgba(10, 12, 18, 0.88)',
            border: `1px solid ${COLORS.cyan}99`,
            color: COLORS.cyan,
            fontFamily: FONTS.mono,
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '0.06em',
            opacity: expandSpr,
            transform: `translate3d(0, ${(1 - expandSpr) * 14}px, 0)`,
            boxShadow: `0 0 28px ${COLORS.cyan}33`,
          }}
        >
          TOP-EDGE NOTCH · DETACHES TO FLOATING PILL
        </div>
      </div>

      {/* Right 42%: Real Verse Dynamic Notch & Expanded Liquid Glass Showcase */}
      <div
        style={{
          position: 'absolute',
          right: 76,
          top: 144,
          width: 730,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          opacity: rightIn,
          transform: `perspective(1200px) rotateY(-6deg) translate3d(${(1 - rightIn) * 40}px, 0, 0)`,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: 60,
              fontWeight: 800,
              letterSpacing: '-0.035em',
              lineHeight: 1.02,
              color: COLORS.ink,
            }}
          >
            Hugs your bezel.
          </div>
          <div
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 64,
              lineHeight: 1.04,
              color: COLORS.cyan,
            }}
          >
            Refracts the light.
          </div>
        </div>

        {/* Real Top-Edge Notch Capture Card */}
        <LiquidGlassCard
          accentBorder={`${COLORS.cyan}55`}
          style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <ScanLineSweep progress={clamp01((f - 28) / 52)} color={COLORS.cyan} opacity={0.3} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.muted, letterSpacing: '0.08em' }}>
              COMPACT TOP NOTCH · CLASSIC SHAPE
            </span>
            <span style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.cyan }}>
              HOVER TO EXPAND
            </span>
          </div>
          <div
            style={{
              borderRadius: 14,
              overflow: 'hidden',
              background: '#08090D',
              padding: '14px 18px',
              display: 'flex',
              justifyContent: 'center',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <Img
              src={staticFile('screenshots/island_notch.png')}
              style={{ width: '92%', height: 'auto', borderRadius: 10 }}
            />
          </div>
        </LiquidGlassCard>

        {/* Real Expanded Island HUD Card (pops open on Beat 24 cursor click) */}
        <LiquidGlassCard
          accentBorder={`${COLORS.ember}66`}
          style={{
            padding: 20,
            transform: `scale(${mix(0.92, 1.0, expandSpr).toFixed(4)}) translate3d(0, ${(
              (1 - expandSpr) * 28
            ).toFixed(1)}px, 0)`,
            opacity: 0.28 + expandSpr * 0.72,
          }}
        >
          <ScanLineSweep progress={clamp01((f - 122) / 48)} color="#FFFFFF" opacity={0.32} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {TABS.map((tab, i) => (
                <span
                  key={tab}
                  style={{
                    padding: '4px 11px',
                    borderRadius: 999,
                    fontFamily: FONTS.mono,
                    fontSize: 11,
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    background: i === activeTabIdx ? COLORS.ember : 'rgba(255,255,255,0.07)',
                    color: i === activeTabIdx ? '#050507' : COLORS.muted,
                  }}
                >
                  {tab}
                </span>
              ))}
            </div>
            <span style={{ fontFamily: FONTS.mono, fontSize: 11, color: COLORS.emberSoft }}>
              ZERO API KEY
            </span>
          </div>
          <div
            style={{
              borderRadius: 14,
              overflow: 'hidden',
              background: '#08090D',
              display: 'flex',
              justifyContent: 'center',
              padding: 10,
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <Img
              src={staticFile('screenshots/island_expanded.png')}
              style={{ width: '82%', height: 'auto', borderRadius: 12 }}
            />
          </div>
        </LiquidGlassCard>
      </div>

      <AnimatedCursor
        x={curX}
        y={curY}
        press={press}
        opacity={ramp(f, 32, 18) * (1 - ramp(f, 275, 22))}
        rippleProgress={ripple}
        rippleColor={COLORS.cyan}
      />
    </AbsoluteFill>
  );
};

/* ──────────────────────────────────────────────────────────────────────────
 * 3B: 11 Kinetic Lyric Engines (`DeckDealFlyin` + `GlassPillDictationTyping`)
 * Beats 30..40 (300 frames = 5.0s)
 * ────────────────────────────────────────────────────────────────────────── */
const LYRIC_CARDS = [
  { key: '1', name: 'Big Words', file: 'screenshots/lyrics_big_words.jpg', accent: COLORS.ember },
  { key: '8', name: 'Branches', file: 'screenshots/lyrics_branches.jpg', accent: '#FF3E8A' },
  { key: '6', name: 'Ship 3D', file: 'screenshots/lyrics_ship.jpg', accent: COLORS.cyan },
  { key: '3', name: 'Fisheye', file: 'screenshots/lyrics_lens.jpg', accent: COLORS.violetSoft },
  { key: '5', name: 'Codestyle', file: 'screenshots/lyrics_terminal.jpg', accent: COLORS.redCursor },
  { key: '0', name: 'Messages', file: 'screenshots/lyrics_bubble.jpg', accent: COLORS.blueMsg },
];

const CODE_TYPING = 'const lyric = "everywhere the rhythm flows";';

const Beat3BLyricEngines: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..300
  const globalFrame = globalStart + f;

  // ShotCraft GlassPillDictationTyping parameters (adapted to Verse dark obsidian glass)
  const pillLand = ramp(f, 6, 28, easeOutCubic);
  const pillScale = mix(1.16, 1.0, pillLand);
  const typedCount = Math.floor(clamp01((f - 28) / 140) * CODE_TYPING.length);
  const glowRecede = 1 - ramp(f, 36, 155, easeInOutCubic);

  // Beat 38 (local f=240): Flip lower pill into the comedic iMessage blue bubble gag!
  const isMsgGag = f >= 225;
  const msgSpr = spring({
    frame: Math.max(0, f - 225),
    fps: FPS,
    config: { damping: 14, stiffness: 220 },
  });

  // Active dealt card index advances cleanly on beats (every 30 frames)
  const dealtCount = Math.min(LYRIC_CARDS.length, Math.floor(f / 30) + 1);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[18, 28]}
        violetPos={[82, 32]}
        cyanPos={[50, 82]}
        intensity={1.15}
      />

      {/* Header Row */}
      <div
        style={{
          position: 'absolute',
          top: 48,
          left: 76,
          right: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 20 }}>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 58,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.ink,
            }}
          >
            11 Kinetic Engines.
          </span>
          <span
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 60,
              color: COLORS.emberSoft,
            }}
          >
            Keys 1 through 0.
          </span>
        </div>

        <TagPill label={`DEALT ${dealtCount} / 11 MODES`} color={COLORS.ember} active />
      </div>

      {/* ShotCraft `DeckDealFlyin` 3D Tilted 2x3 Card Grid */}
      <div
        style={{
          position: 'absolute',
          top: 150,
          left: 76,
          right: 76,
          height: 670,
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gridTemplateRows: 'repeat(2, 1fr)',
          gap: 26,
          perspective: '1600px',
        }}
      >
        {LYRIC_CARDS.map((card, idx) => {
          const cue = idx * 30; // Exact 120 BPM beat lock!
          const dealSpr = spring({
            frame: Math.max(0, f - cue),
            fps: FPS,
            config: { damping: 14, stiffness: 195, mass: 0.85 },
          });
          const isLatest = idx === dealtCount - 1;
          const visible = f >= cue;
          const sweepP = clamp01((f - (cue + 8)) / 36);

          return (
            <div
              key={card.key}
              style={{
                position: 'relative',
                borderRadius: 20,
                overflow: 'hidden',
                background: '#0B0C12',
                border: `1.5px solid ${isLatest ? card.accent : 'rgba(255,255,255,0.14)'}`,
                boxShadow: isLatest
                  ? `0 26px 65px rgba(0,0,0,0.85), 0 0 36px ${card.accent}44`
                  : '0 22px 54px rgba(0,0,0,0.75)',
                opacity: visible ? clamp01(dealSpr * 1.4) : 0,
                transform: `translate3d(${mix(260, 0, dealSpr).toFixed(1)}px, ${mix(
                  140,
                  0,
                  dealSpr,
                ).toFixed(1)}px, 0) rotateX(${mix(24, 3, dealSpr).toFixed(1)}deg) rotateY(${mix(
                  -18,
                  idx % 3 === 0 ? 4 : idx % 3 === 2 ? -4 : 0,
                  dealSpr,
                ).toFixed(1)}deg) scale(${mix(0.84, isLatest ? 1.02 : 1.0, dealSpr).toFixed(3)})`,
              }}
            >
              <Img
                src={staticFile(card.file)}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <ScanLineSweep progress={sweepP} color={card.accent} opacity={0.35} />

              {/* Bottom caption gradient bar */}
              <div
                style={{
                  position: 'absolute',
                  inset: 'auto 0 0 0',
                  padding: '28px 18px 14px',
                  background: 'linear-gradient(180deg, transparent 0%, rgba(5,5,7,0.92) 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: 21,
                    fontWeight: 700,
                    color: COLORS.ink,
                    letterSpacing: '-0.015em',
                  }}
                >
                  {card.name}
                </span>
                <span
                  style={{
                    padding: '3px 11px',
                    borderRadius: 8,
                    background: `${card.accent}24`,
                    border: `1px solid ${card.accent}`,
                    color: COLORS.ink,
                    fontFamily: FONTS.mono,
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  KEY {card.key}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* ShotCraft `GlassPillDictationTyping` Lower Hero Bar -> iMessage Gag Flip */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 54,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        {!isMsgGag ? (
          <div
            style={{
              position: 'relative',
              width: 1180,
              height: 102,
              borderRadius: 51,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 26px 0 42px',
              transform: `scale(${pillScale.toFixed(4)})`,
              background:
                'linear-gradient(180deg, rgba(24,26,38,0.88) 0%, rgba(11,12,18,0.94) 100%)',
              border: '1.5px solid rgba(255,255,255,0.22)',
              boxShadow: `0 28px 70px rgba(0,0,0,0.85), inset 0 1.5px 0 rgba(255,255,255,0.32), 0 0 ${(
                55 * glowRecede
              ).toFixed(1)}px rgba(255,85,0,${(0.35 * glowRecede).toFixed(3)})`,
            }}
          >
            {/* Receding inner ember glow (GlassPillDictationTyping signature) */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                opacity: glowRecede,
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,85,0,0.16) 45%, rgba(255,133,71,0.42) 100%)',
              }}
            />
            <div
              style={{
                position: 'relative',
                fontFamily: FONTS.mono,
                fontSize: 28,
                fontWeight: 600,
                color: COLORS.ink,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <span style={{ color: COLORS.muted, marginRight: 16 }}>[5]</span>
              <span>{CODE_TYPING.slice(0, typedCount)}</span>
              <span
                style={{
                  display: 'inline-block',
                  width: 13,
                  height: 32,
                  marginLeft: 4,
                  borderRadius: 2,
                  background: COLORS.redCursor,
                  opacity: Math.floor(f / 14) % 2 === 0 ? 1 : 0.25,
                }}
              />
            </div>

            <div
              style={{
                position: 'relative',
                padding: '10px 20px',
                borderRadius: 999,
                background: COLORS.ember,
                color: '#050507',
                fontFamily: FONTS.mono,
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.08em',
              }}
            >
              CODESTYLE
            </div>
          </div>
        ) : (
          /* Beat 38 Punchline: Authentic #0A84FF Messages Thread Gag */
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              transform: `scale(${mix(0.84, 1.0, msgSpr).toFixed(4)}) translate3d(0, ${(
                (1 - msgSpr) * 26
              ).toFixed(1)}px, 0)`,
              opacity: msgSpr,
            }}
          >
            <div
              style={{
                padding: '18px 30px',
                borderRadius: '26px 26px 26px 6px',
                background: '#26262B',
                color: COLORS.ink,
                fontFamily: FONTS.sans,
                fontSize: 27,
                fontWeight: 600,
                boxShadow: '0 20px 50px rgba(0,0,0,0.7)',
              }}
            >
              Wait... is that an actual iMessage thread?
            </div>
            <div
              style={{
                padding: '18px 32px',
                borderRadius: '26px 26px 6px 26px',
                background: COLORS.blueMsg,
                color: '#FFFFFF',
                fontFamily: FONTS.sans,
                fontSize: 27,
                fontWeight: 700,
                boxShadow: '0 20px 55px rgba(10,132,255,0.45)',
              }}
            >
              Yes. Hit Key 0. True blue.
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/* ──────────────────────────────────────────────────────────────────────────
 * 3C: StandBy Mode (`B`) + 33 1/3 RPM Turntable + Perimeter BeatGlowRim
 * Beats 40..48 (240 frames = 4.0s)
 * ────────────────────────────────────────────────────────────────────────── */
const Beat3CStandby: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..240
  const globalFrame = globalStart + f;
  const bass = bassAt(globalFrame);
  const pulse = beatPulse(globalFrame);

  const stageIn = spring({ frame: f, fps: FPS, config: { damping: 16, stiffness: 150 } });
  const swapT = ramp(f, 118, 10, easeInOutCubic); // Snappy Beat 44 switch Split -> Cover
  const cardsIn = spring({ frame: Math.max(0, f - 24), fps: FPS, config: { damping: 15, stiffness: 165 } });

  // Cursor clicks cleanly inside the Turntable Deck card at f=118
  const toBtn = ramp(f, 40, 68, easeInOutCubic);
  const curX = mix(1740, 1520, toBtn);
  const curY = mix(820, 300, toBtn);
  const press = f >= 112 && f <= 126 ? Math.sin(clamp01((f - 112) / 14) * Math.PI) : 0;
  const ripple = f >= 118 ? clamp01((f - 118) / 24) : 0;

  const rimGlow = 26 + bass * 44 + pulse * 18;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[50, 50]}
        violetPos={[18, 76]}
        cyanPos={[84, 24]}
        intensity={1.25}
      />

      {/* Live Perimeter BeatGlowRim around the full frame */}
      <div
        style={{
          position: 'absolute',
          inset: 14,
          borderRadius: 28,
          border: `3px solid ${COLORS.ember}`,
          boxShadow: `inset 0 0 ${rimGlow.toFixed(1)}px rgba(255,85,0,0.55), 0 0 ${rimGlow.toFixed(
            1,
          )}px rgba(0,240,255,0.28)`,
          pointerEvents: 'none',
          opacity: 0.72 + bass * 0.28,
          zIndex: 50,
        }}
      />

      {/* Top Copy Bar */}
      <div
        style={{
          position: 'absolute',
          top: 52,
          left: 76,
          right: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity: stageIn,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 56,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.ink,
            }}
          >
            Press B for
          </span>
          <span
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 64,
              color: COLORS.emberSoft,
            }}
          >
            StandBy Mode.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <TagPill label="PERIMETER BEAT GLOW" color={COLORS.ember} active />
          <TagPill label="33 1/3 RPM SYNC" color={COLORS.violetSoft} />
        </div>
      </div>

      {/* Center-Left 3D Tilted StandBy Display */}
      <div
        style={{
          position: 'absolute',
          left: 76,
          top: 162,
          width: 1180,
          height: 675,
          borderRadius: 24,
          overflow: 'hidden',
          border: '1.5px solid rgba(255,255,255,0.18)',
          boxShadow: '0 40px 100px rgba(0,0,0,0.88)',
          transform: `perspective(1500px) rotateY(${mix(12, 4, stageIn).toFixed(2)}deg) rotateX(${mix(
            8,
            2,
            stageIn,
          ).toFixed(2)}deg) scale(${mix(0.92, 1.0, stageIn).toFixed(4)})`,
          opacity: stageIn,
        }}
      >
        <Img
          src={staticFile('screenshots/standby_split.jpg')}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: 1 - swapT,
          }}
        />
        <Img
          src={staticFile('screenshots/standby_cover.png')}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: swapT,
          }}
        />
        <ScanLineSweep progress={clamp01((f - 118) / 40)} color="#FFFFFF" opacity={0.34} />
      </div>

      {/* Right Column: Floating Liquid Glass Turntable & Sleeve Widgets */}
      <div
        style={{
          position: 'absolute',
          right: 76,
          top: 162,
          width: 540,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          opacity: cardsIn,
          transform: `perspective(1200px) rotateY(-6deg) translate3d(${(1 - cardsIn) * 44}px, 0, 0)`,
        }}
      >
        <LiquidGlassCard
          accentBorder={f >= 118 ? COLORS.ember : 'rgba(255,255,255,0.16)'}
          style={{
            padding: 22,
            display: 'flex',
            alignItems: 'center',
            gap: 22,
            transform: `scale(${f >= 118 ? 1.03 : 1.0})`,
          }}
        >
          <Img
            src={staticFile('screenshots/widget_turntable.png')}
            style={{ width: 210, height: 210, objectFit: 'contain', borderRadius: 16 }}
          />
          <div>
            <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ember, fontWeight: 700 }}>
              POSITION-SYNCED VINYL
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 28, fontWeight: 800, color: COLORS.ink, marginTop: 6 }}>
              Turntable Deck
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 16, color: COLORS.muted, marginTop: 8, lineHeight: 1.45 }}>
              Articulated tonearm drops on play; grooves lock to track time.
            </div>
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard style={{ padding: 22, display: 'flex', alignItems: 'center', gap: 22 }}>
          <Img
            src={staticFile('screenshots/widget_sleeve.png')}
            style={{ width: 210, height: 185, objectFit: 'contain', borderRadius: 14 }}
          />
          <div>
            <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.cyan, fontWeight: 700 }}>
              LIQUID GLASS WIDGETS
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 28, fontWeight: 800, color: COLORS.ink, marginTop: 6 }}>
              Vinyl Sleeve
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 16, color: COLORS.muted, marginTop: 8, lineHeight: 1.45 }}>
              Drag anywhere on screen. Click-through lyrics stay out of your way.
            </div>
          </div>
        </LiquidGlassCard>
      </div>

      {/* Bottom Quick Mode Bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 58,
          left: 76,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          fontFamily: FONTS.mono,
          fontSize: 14,
          color: COLORS.muted,
        }}
      >
        <span>STANDBY LAYOUTS:</span>
        {['1 COVER', '2 TURNTABLE', '3 SLEEVE', '4 SPLIT LYRICS'].map((lbl, idx) => (
          <span
            key={lbl}
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: (idx === 3 && f < 118) || (idx === 1 && f >= 118) ? COLORS.ink : 'rgba(255,255,255,0.06)',
              color: (idx === 3 && f < 118) || (idx === 1 && f >= 118) ? '#050507' : COLORS.muted,
              fontWeight: 700,
            }}
          >
            {lbl}
          </span>
        ))}
      </div>

      <AnimatedCursor
        x={curX}
        y={curY}
        press={press}
        opacity={ramp(f, 25, 18) * (1 - ramp(f, 215, 22))}
        rippleProgress={ripple}
        rippleColor={COLORS.ember}
      />
    </AbsoluteFill>
  );
};

/* ──────────────────────────────────────────────────────────────────────────
 * 3D: Verse Studio & ±2.00s Per-Song Sync Offset Nudge
 * Beats 48..56 (240 frames = 4.0s)
 * ────────────────────────────────────────────────────────────────────────── */
const Beat3DStudioSync: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  const f = useCurrentFrame(); // 0..240
  const globalFrame = globalStart + f;

  const enterSpr = spring({ frame: f, fps: FPS, config: { damping: 16, stiffness: 155 } });
  const pushZoom = 1 + ramp(f, 20, 220, easeOutCubic) * 0.045;

  // Per-Song Sync Offset slider drags from 0.00s -> +0.30s between f=75..140
  const dragT = ramp(f, 75, 65, easeInOutCubic);
  const offsetSec = (dragT * 0.3).toFixed(2);
  const sliderPct = 50 + dragT * 18; // center 50% -> 68%

  // Slider track lives inside the bottom-right card (left=1284..1844, inner track 1314..1814, knob center y=872)
  const knobX = 1314 + (sliderPct / 100) * 500;
  const curX = mix(1180, knobX, ramp(f, 24, 50, easeInOutCubic));
  const curY = mix(640, 872, ramp(f, 24, 50, easeInOutCubic));
  const isDragging = f >= 75 && f <= 145;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <ObsidianBackdrop
        frame={globalFrame}
        emberPos={[32, 36]}
        violetPos={[76, 60]}
        cyanPos={[68, 22]}
        intensity={1.1}
      />

      {/* Header */}
      <div
        style={{
          position: 'absolute',
          top: 48,
          left: 76,
          right: 76,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity: enterSpr,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: 56,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.ink,
            }}
          >
            Verse Studio.
          </span>
          <span
            style={{
              fontFamily: FONTS.serif,
              fontStyle: 'italic',
              fontSize: 60,
              color: COLORS.cyan,
            }}
          >
            Tweak even while paused.
          </span>
        </div>
        <TagPill label="BUILT-IN DEMO LOOP · STARLIGHT ODYSSEY" color={COLORS.cyan} active />
      </div>

      {/* Main Perspective Studio Preview Screenshot */}
      <div
        style={{
          position: 'absolute',
          left: 110,
          top: 152,
          width: 1420,
          height: 820,
          borderRadius: 24,
          overflow: 'hidden',
          border: '1.5px solid rgba(255,255,255,0.18)',
          boxShadow: '0 44px 110px rgba(0,0,0,0.88)',
          transform: `perspective(1600px) rotateX(${mix(10, 2, enterSpr).toFixed(2)}deg) rotateY(${mix(
            -6,
            2,
            enterSpr,
          ).toFixed(2)}deg) scale(${(mix(0.92, 1.0, enterSpr) * pushZoom).toFixed(4)})`,
          opacity: enterSpr,
        }}
      >
        <Img
          src={staticFile('screenshots/studio_preview.png')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <ScanLineSweep progress={clamp01((f - 18) / 48)} color={COLORS.cyan} opacity={0.28} />
      </div>

      {/* Floating Per-Song Sync Offset Nudge HUD Card (bottom-right foreground) */}
      <LiquidGlassCard
        accentBorder={`${COLORS.cyan}88`}
        style={{
          position: 'absolute',
          right: 76,
          bottom: 138,
          width: 560,
          padding: '26px 30px',
          transform: `translate3d(0, ${(1 - enterSpr) * 40}px, 0)`,
          opacity: enterSpr,
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.cyan, fontWeight: 700, letterSpacing: '0.08em' }}>
              LIVE DIAGNOSTICS · SYNC NUDGE
            </div>
            <div style={{ fontFamily: FONTS.sans, fontSize: 26, fontWeight: 800, color: COLORS.ink, marginTop: 4 }}>
              Per-Song Sync Offset
            </div>
          </div>
          <div
            style={{
              padding: '8px 16px',
              borderRadius: 12,
              background: `${COLORS.ember}22`,
              border: `1.5px solid ${COLORS.ember}`,
              fontFamily: FONTS.mono,
              fontSize: 24,
              fontWeight: 800,
              color: COLORS.emberSoft,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            +{offsetSec}s
          </div>
        </div>

        {/* Interactive Slider Track */}
        <div style={{ marginTop: 26, position: 'relative', height: 34, display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              height: 8,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: '50%',
                width: `${sliderPct - 50}%`,
                height: '100%',
                background: `linear-gradient(90deg, ${COLORS.cyan}, ${COLORS.ember})`,
              }}
            />
          </div>
          {/* Slider Knob */}
          <div
            style={{
              position: 'absolute',
              left: `${sliderPct}%`,
              marginLeft: -13,
              width: 26,
              height: 26,
              borderRadius: '50%',
              background: '#FFFFFF',
              border: `3px solid ${COLORS.ember}`,
              boxShadow: `0 0 24px ${COLORS.ember}`,
              transform: `scale(${isDragging ? 1.18 : 1.0})`,
            }}
          />
        </div>

        <div
          style={{
            marginTop: 10,
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: FONTS.mono,
            fontSize: 12,
            color: COLORS.muted,
          }}
        >
          <span>-2.00s EARLIER</span>
          <span style={{ color: COLORS.green }}>AUTO-RESETS ON NEXT TRACK</span>
          <span>+2.00s LATER</span>
        </div>
      </LiquidGlassCard>

      {/* pixelfx cyan spark shimmer directly on slider knob when locked at +0.30s */}
      {f >= 140 && (
        <PixelFxSprite variant="hit-spark" localFrame={f - 140} x={1654} y={872} scale={2.4} />
      )}

      <AnimatedCursor
        x={curX}
        y={curY}
        press={isDragging ? 0.8 : 0}
        opacity={ramp(f, 18, 16) * (1 - ramp(f, 212, 24))}
        rippleProgress={f >= 140 ? clamp01((f - 140) / 22) : 0}
        rippleColor={COLORS.cyan}
      />
    </AbsoluteFill>
  );
};

export const Act3Walkthrough: React.FC<{ globalStart: number }> = ({ globalStart }) => {
  return (
    <AbsoluteFill>
      <Sequence from={0} durationInFrames={300}>
        <Beat3AScultaNotch globalStart={globalStart} />
      </Sequence>
      <Sequence from={300} durationInFrames={300}>
        <Beat3BLyricEngines globalStart={globalStart + 300} />
      </Sequence>
      <Sequence from={600} durationInFrames={240}>
        <Beat3CStandby globalStart={globalStart + 600} />
      </Sequence>
      <Sequence from={840} durationInFrames={240}>
        <Beat3DStudioSync globalStart={globalStart + 840} />
      </Sequence>
    </AbsoluteFill>
  );
};
