import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, EASING, FONTS, RADIUS, SAFE_MARGIN, SPRINGS, syntheticBeatPulse } from '../../../contracts/design-tokens';
import {
  AmbientBackdrop,
  CurvedArcText,
  ScanLineSweep,
  SmoothCursor,
  SnappyTextStretch,
  type CursorKeyframe,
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

const BEAT = (voTimings.beats.find((b) => b.id === 'beat3_notch_glass') ?? voTimings.beats[2]) as TimingBeat;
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

type NotchTab = 'player' | 'lyrics' | 'stage' | 'weather';
const TABS: Array<{ id: NotchTab; label: string }> = [
  { id: 'player', label: 'Player' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'stage', label: 'Stage' },
  { id: 'weather', label: 'Weather' },
];

const HOURLY_FORECAST = [
  { label: 'NOW', temp: '18°', bar: 0.72, type: 'partly' as const },
  { label: '+3h', temp: '19°', bar: 0.88, type: 'sun' as const },
  { label: '+6h', temp: '17°', bar: 0.64, type: 'partly' as const },
  { label: '+9h', temp: '14°', bar: 0.42, type: 'cloud' as const },
  { label: '+12h', temp: '12°', bar: 0.28, type: 'rain' as const },
];

const STAGE_TOGGLES = [
  { label: 'Desktop Lyrics', sub: 'Overlay active', on: true },
  { label: 'Lumn Edge Glow', sub: 'Music sync · 128 BPM', on: true },
  { label: 'Stage Wallpaper', sub: 'Aura mode', on: false },
  { label: 'Standby Stage', sub: 'Shortcut: B', on: true },
];

const EXPANDED_W = 1280;
const EXPANDED_LEFT = (1920 - EXPANDED_W) / 2; // 320
const TAB_BAR_TOP = 32;
const TAB_BAR_H = 66;
const TAB_BAR_PAD = 8;
const TAB_BAR_W = 680;
const TAB_BAR_LEFT = 960 - TAB_BAR_W / 2; // 620
const TAB_W = (TAB_BAR_W - TAB_BAR_PAD * 2) / 4; // 166
const TAB_CENTER_Y = TAB_BAR_TOP + TAB_BAR_H / 2; // 65

function tabCenterX(index: number): number {
  return TAB_BAR_LEFT + TAB_BAR_PAD + TAB_W * (index + 0.5);
}

/** Crisp inline SVG weather icon — zero emojis. */
const WeatherIcon: React.FC<{ type: 'sun' | 'partly' | 'cloud' | 'rain'; size?: number }> = ({
  type,
  size = 44,
}) => {
  if (type === 'sun') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="10" fill={COLORS.engine.weatherAmber} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <line
            key={deg}
            x1="24"
            y1="5"
            x2="24"
            y2="9"
            stroke={COLORS.engine.weatherAmber}
            strokeWidth="3"
            strokeLinecap="round"
            transform={`rotate(${deg} 24 24)`}
          />
        ))}
      </svg>
    );
  }
  if (type === 'rain') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <path
          d="M14 29h21a8 8 0 0 0 .8-15.96A11 11 0 0 0 14.5 11a9 9 0 0 0-.5 18Z"
          fill="oklch(0.828 0.086 247.7)"
          fillOpacity={0.85}
        />
        <line x1="18" y1="34" x2="15" y2="41" stroke={COLORS.engine.weatherSky} strokeWidth="2.8" strokeLinecap="round" />
        <line x1="26" y1="34" x2="23" y2="41" stroke={COLORS.engine.weatherSky} strokeWidth="2.8" strokeLinecap="round" />
        <line x1="34" y1="34" x2="31" y2="41" stroke={COLORS.engine.weatherSky} strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'cloud') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
        <path
          d="M13 33h23a8.5 8.5 0 0 0 .9-16.95A11.5 11.5 0 0 0 14.4 14a9.5 9.5 0 0 0-1.4 19Z"
          fill="oklch(0.869 0.012 250.0)"
          fillOpacity={0.9}
        />
      </svg>
    );
  }
  // partly
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <circle cx="19" cy="18" r="8" fill={COLORS.engine.weatherAmber} />
      <line x1="19" y1="5" x2="19" y2="8" stroke={COLORS.engine.weatherAmber} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="8" y1="18" x2="11" y2="18" stroke={COLORS.engine.weatherAmber} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="11" y1="10" x2="13.2" y2="12.2" stroke={COLORS.engine.weatherAmber} strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M16 35h20a7.5 7.5 0 0 0 .7-14.96A9.8 9.8 0 0 0 17.5 18a8.5 8.5 0 0 0-1.5 17Z"
        fill="oklch(0.929 0.004 250.0)"
      />
    </svg>
  );
};

/** Evaluate piecewise SmoothCursor position identically to motion-primitives SmoothCursor. */
function evalCursorAt(path: readonly CursorKeyframe[], frame: number): { x: number; y: number } {
  if (path.length === 0) return { x: 960, y: 520 };
  if (frame <= path[0].frame) return { x: path[0].x, y: path[0].y };
  const last = path[path.length - 1];
  if (frame >= last.frame) return { x: last.x, y: last.y };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const t = interpolate(frame - a.frame, [0, span], [0, 1], {
        ...CLAMP,
        easing: EASING.expoOut,
      });
      return {
        x: interpolate(t, [0, 1], [a.x, b.x]),
        y: interpolate(t, [0, 1], [a.y, b.y]),
      };
    }
  }
  return { x: last.x, y: last.y };
}

export const Beat3NotchGlass: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Dynamic VO word locks (new rhythmic script)
  const peekFrame = findWordFrame(BEAT, ['notch', 'breathes'], 0.08);
  const expandFrame = findWordFrame(BEAT, ['quiet', 'work'], 0.25);
  const lyricsTabFrame = findWordFrame(BEAT, ['work'], 0.31);
  const liveWeatherFrame = findWordFrame(BEAT, ['second', 'track', 'drops'], 0.41);
  const zeroApiFrame = findWordFrame(BEAT, ['drops'], 0.47);
  const glassFrame = findWordFrame(BEAT, ['real', 'liquid'], 0.56); // 00:18.2 (f360)
  const opticalFrame = findWordFrame(BEAT, ['glass'], 0.62);
  const chromaticFrame = findWordFrame(BEAT, ['bending', 'light'], 0.70);
  const followsFrame = findWordFrame(BEAT, ['cursor'], 0.81);

  const stageTabBriefFrame = Math.min(liveWeatherFrame - 4, lyricsTabFrame + 14);
  const bass = syntheticBeatPulse(frame);

  // ── Part A: Notch Morph Geometry (compact -> peek -> expanded) ──
  const peekSpring = spring({
    frame: Math.max(0, frame - peekFrame),
    fps,
    config: SPRINGS.isleNotch,
  });
  const expandSpring = spring({
    frame: Math.max(0, frame - expandFrame),
    fps,
    config: SPRINGS.isleNotch,
  });
  const detachSpring = spring({
    frame: Math.max(0, frame - glassFrame),
    fps,
    config: SPRINGS.pillMorph,
  });

  const pPeek = frame >= peekFrame ? Math.min(1.06, Math.max(0, peekSpring)) : 0;
  const pExpand = frame >= expandFrame ? Math.min(1.04, Math.max(0, expandSpring)) : 0;

  const baseW = interpolate(pPeek, [0, 1], [680, 900], CLAMP);
  const notchW = interpolate(pExpand, [0, 1], [baseW, EXPANDED_W], CLAMP);
  const baseH = interpolate(pPeek, [0, 1], [96, 174], CLAMP);
  const notchH = interpolate(pExpand, [0, 1], [baseH, 680], CLAMP);
  const notchR = interpolate(pExpand, [0, 1], [interpolate(pPeek, [0, 1], [40, 48], CLAMP), 52], CLAMP);

  // Track change transition during Peek
  const trackSwap = interpolate(frame - (peekFrame + 8), [0, 16], [0, 1], {
    ...CLAMP,
    easing: EASING.expoOut,
  });
  const peekProgress = interpolate(frame, [peekFrame, expandFrame], [0.06, 0.88], CLAMP);

  // Active tab state
  let activeTab: NotchTab = 'player';
  if (frame >= liveWeatherFrame) {
    activeTab = 'weather';
  } else if (frame >= stageTabBriefFrame && frame < liveWeatherFrame) {
    activeTab = 'stage';
  } else if (frame >= lyricsTabFrame && frame < stageTabBriefFrame) {
    activeTab = 'lyrics';
  }
  const activeTabIndex = TABS.findIndex((t) => t.id === activeTab);

  // Part A SmoothCursor path: glides across Lyrics -> Stage -> CLICKS Weather right on "live weather"
  const notchCursorPath: readonly CursorKeyframe[] = [
    { frame: Math.max(expandFrame + 8, lyricsTabFrame - 24), x: 960, y: 420 },
    { frame: lyricsTabFrame - 2, x: tabCenterX(1), y: TAB_CENTER_Y, click: true },
    { frame: Math.max(lyricsTabFrame + 6, stageTabBriefFrame - 2), x: tabCenterX(2), y: TAB_CENTER_Y },
    { frame: liveWeatherFrame, x: tabCenterX(3), y: TAB_CENTER_Y, click: true },
    { frame: Math.min(glassFrame - 8, liveWeatherFrame + 72), x: tabCenterX(3) + 18, y: TAB_CENTER_Y + 95 },
  ];

  // Crossfade between Part A and Part B (zero ghosting behind transparent Liquid Glass pill)
  const partAOpacity = interpolate(frame, [glassFrame - 8, glassFrame + 2], [1, 0], CLAMP);
  const partAScale = interpolate(detachSpring, [0, 1], [1, 0.84], CLAMP);
  const partAY = interpolate(detachSpring, [0, 1], [0, 160], CLAMP);

  // ── Part B: Pure Floating Pill Liquid Glass Shader ──
  const pillW = 1220;
  const pillH = 204;
  const pillCenterX = 960;
  const pillCenterY = 532;
  const pillLeft = pillCenterX - pillW / 2; // 350
  const pillTop = pillCenterY - pillH / 2; // 430

  const pillCursorPath: readonly CursorKeyframe[] = [
    { frame: glassFrame + 6, x: 420, y: 506 },
    { frame: opticalFrame + 14, x: 860, y: 492 },
    { frame: chromaticFrame + 10, x: 1390, y: 562 },
    { frame: followsFrame + 10, x: 640, y: 548 },
    { frame: BEAT_DURATION - 10, x: 1280, y: 498 },
  ];

  const cursorPos = evalCursorAt(pillCursorPath, frame);
  const localCursorX = cursorPos.x - pillLeft;
  const localCursorY = cursorPos.y - pillTop;
  const normX = Math.max(-1, Math.min(1, (cursorPos.x - pillCenterX) / (pillW * 0.5)));
  const normY = Math.max(-1, Math.min(1, (cursorPos.y - pillCenterY) / (pillH * 0.5)));

  // 2.5D optical tilt following cursor
  const tiltY = normX * 10.5;
  const tiltX = -normY * 6.5;
  const pillEnterScale = interpolate(detachSpring, [0, 1], [0.76, 1.0], CLAMP);
  const pillEnterOpacity = interpolate(frame, [glassFrame + 3, glassFrame + 16], [0, 1], CLAMP);

  // Active shader sub-label
  let shaderCaption = 'Superellipse SDF · IOR 1.72';
  if (frame >= followsFrame - 6) {
    shaderCaption = 'Cursor-Tracked Specular Lighting';
  } else if (frame >= chromaticFrame - 6) {
    shaderCaption = 'Chromatic Dispersion Edges';
  } else if (frame >= opticalFrame - 6) {
    shaderCaption = 'Optical Lens Refraction';
  }

  const orbPhase = frame * 0.025;
  const zeroApiGlow = interpolate(frame - zeroApiFrame, [0, 14, 52], [0, 1, 0.72], CLAMP);
  const playerProgress = interpolate(frame, [expandFrame, lyricsTabFrame], [0.34, 0.44], CLAMP);

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.obsidian.void, overflow: 'hidden' }}>
      {/* ── PART A: Top-Edge Dynamic Notch (Compact -> Peek -> All 4 Tabs) ── */}
      {partAOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            opacity: partAOpacity,
            transform: `translate3d(0, ${partAY}px, 0) scale(${partAScale})`,
            transformOrigin: 'center top',
          }}
        >
          <AmbientBackdrop
            primaryColor={activeTab === 'weather' ? COLORS.engine.weatherSky : COLORS.accent.ember}
            secondaryColor={COLORS.accent.violet}
            tertiaryColor={COLORS.accent.cyan}
            glowOpacity={0.26 + bass * 0.08}
            baseColor={COLORS.obsidian.void}
          />

          {/* Top monitor bezel line */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 5,
              background:
                'linear-gradient(90deg in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.060), oklab(1.0000 -0.0000 -0.0000 / 0.280), oklab(1.0000 -0.0000 -0.0000 / 0.060))',
            }}
          />

          {/* Hero Notch Container anchored flush at top: 0 */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: '50%',
              transform: 'translateX(-50%)',
              width: notchW,
              height: notchH,
              backgroundColor: 'oklab(0.1405 -0.0034 -0.0094 / 0.940)',
              borderBottomLeftRadius: notchR,
              borderBottomRightRadius: notchR,
              boxShadow:
                '0 38px 110px oklab(0.1100 -0.0021 -0.0056 / 0.920), inset 0 -1.5px 0 oklab(1.0000 -0.0000 -0.0000 / 0.220), 0 0 70px oklab(0.6759 -0.0479 -0.1316 / 0.140)',
              overflow: 'visible',
            }}
          >
            {/* Left & Right concave top bezel shoulder ears */}
            <svg width={32} height={32} viewBox="0 0 32 32" style={{ position: 'absolute', left: -30, top: 0 }}>
              <path d="M32 0 L32 32 A32 32 0 0 0 0 0 Z" fill="oklab(0.1405 -0.0034 -0.0094 / 0.940)" />
            </svg>
            <svg width={32} height={32} viewBox="0 0 32 32" style={{ position: 'absolute', right: -30, top: 0 }}>
              <path d="M0 0 L0 32 A32 32 0 0 1 32 0 Z" fill="oklab(0.1405 -0.0034 -0.0094 / 0.940)" />
            </svg>

            {/* Compact / Peek Interior */}
            {pExpand < 0.35 && (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  padding: '0 40px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  opacity: interpolate(pExpand, [0, 0.35], [1, 0], CLAMP),
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                  <div style={{ position: 'relative', width: interpolate(pPeek, [0, 1], [54, 78]), height: interpolate(pPeek, [0, 1], [54, 78]) }}>
                    <Img
                      src={staticFile('fresh/neon-pulse-cover.png')}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        borderRadius: interpolate(pPeek, [0, 1], [999, 16]),
                        objectFit: 'cover',
                        opacity: 1 - trackSwap,
                        transform: `rotate(${frame * 0.8 * (1 - trackSwap)}deg)`,
                      }}
                    />
                    <Img
                      src={staticFile('fresh/starlight-odyssey-cover.png')}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        borderRadius: interpolate(pPeek, [0, 1], [999, 16]),
                        objectFit: 'cover',
                        opacity: trackSwap,
                        transform: `scale(${0.86 + trackSwap * 0.14})`,
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {pPeek > 0.25 && (
                      <span
                        style={{
                          fontFamily: FONTS.mono,
                          fontSize: 15,
                          fontWeight: 700,
                          color: COLORS.accent.ember,
                          letterSpacing: '0.12em',
                          textTransform: 'uppercase',
                          opacity: pPeek,
                        }}
                      >
                        Now Playing
                      </span>
                    )}
                    <span
                      style={{
                        fontFamily: FONTS.display,
                        fontSize: interpolate(pPeek, [0, 1], [28, 36]),
                        fontWeight: 800,
                        color: COLORS.text.primary,
                      }}
                    >
                      {trackSwap > 0.5 ? 'Starlight Odyssey' : 'Neon Pulse'}
                    </span>
                    {pPeek > 0.25 && (
                      <span style={{ fontFamily: FONTS.sans, fontSize: 20, color: COLORS.text.secondary }}>
                        {trackSwap > 0.5 ? 'Aura Ensemble' : 'Chroma Drift'}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 42 }}>
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        style={{
                          width: 7,
                          height: 12 + (0.35 + 0.65 * Math.abs(Math.sin(frame * 0.24 + i * 1.1))) * (22 + bass * 10),
                          borderRadius: 99,
                          backgroundColor: trackSwap > 0.5 ? COLORS.accent.ember : COLORS.accent.cyan,
                        }}
                      />
                    ))}
                  </div>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 26, fontWeight: 600, color: COLORS.text.secondary }}>
                    22:41
                  </span>
                </div>

                {/* Peek bottom progress strip */}
                {pPeek > 0.2 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 40,
                      right: 40,
                      bottom: 14,
                      height: 4,
                      borderRadius: 99,
                      backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${peekProgress * 100}%`,
                        height: '100%',
                        backgroundColor: COLORS.accent.ember,
                        borderRadius: 99,
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Expanded 4-Tab Interior */}
            {pExpand >= 0.25 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  opacity: interpolate(pExpand, [0.25, 0.85], [0, 1], CLAMP),
                  overflow: 'hidden',
                  borderBottomLeftRadius: notchR,
                  borderBottomRightRadius: notchR,
                }}
              >
                {/* Segmented 4-Tab Bar aligned exactly to TAB_BAR_* constants */}
                <div
                  style={{
                    position: 'absolute',
                    top: TAB_BAR_TOP,
                    left: TAB_BAR_LEFT - EXPANDED_LEFT,
                    width: TAB_BAR_W,
                    height: TAB_BAR_H,
                    borderRadius: RADIUS.pill,
                    backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.060)',
                    boxShadow: 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.100)',
                    padding: TAB_BAR_PAD,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {TABS.map((tab, idx) => {
                    const isActive = idx === activeTabIndex;
                    return (
                      <div
                        key={tab.id}
                        style={{
                          width: TAB_W,
                          height: TAB_BAR_H - TAB_BAR_PAD * 2,
                          borderRadius: RADIUS.pill,
                          backgroundColor: isActive
                            ? tab.id === 'weather'
                              ? 'oklab(0.8369 -0.0289 -0.0793 / 0.220)'
                              : 'oklab(1.0000 -0.0000 -0.0000 / 0.160)'
                            : 'transparent',
                          boxShadow: isActive
                            ? tab.id === 'weather'
                              ? 'inset 0 0 0 1px oklab(0.8369 -0.0289 -0.0793 / 0.480)'
                              : 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.220)'
                            : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontFamily: FONTS.sans,
                          fontSize: 22,
                          fontWeight: isActive ? 700 : 500,
                          color: isActive
                            ? tab.id === 'weather'
                              ? COLORS.engine.weatherAmber
                              : COLORS.text.pure
                            : COLORS.text.secondary,
                        }}
                      >
                        {tab.label}
                      </div>
                    );
                  })}
                </div>

                {/* Tab Content Area */}
                <div style={{ position: 'absolute', left: 72, right: 72, top: 132, bottom: 54 }}>
                  {/* TAB 1: PLAYER */}
                  {activeTab === 'player' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 58, height: '100%' }}>
                      <Img
                        src={staticFile('fresh/starlight-odyssey-cover.png')}
                        style={{
                          width: 340,
                          height: 340,
                          borderRadius: 28,
                          objectFit: 'cover',
                          boxShadow: '0 26px 64px oklab(0.1100 -0.0021 -0.0056 / 0.720), 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                        }}
                      />
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 26 }}>
                        <div>
                          <div style={{ fontFamily: FONTS.display, fontSize: 54, fontWeight: 800, color: COLORS.text.pure, letterSpacing: '-0.03em' }}>
                            Starlight Odyssey
                          </div>
                          <div style={{ fontFamily: FONTS.sans, fontSize: 28, color: COLORS.text.secondary, marginTop: 6 }}>
                            Aura Ensemble · Cosmic Horizons
                          </div>
                        </div>

                        {/* Seekbar */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          <div style={{ height: 10, borderRadius: 99, backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.120)', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${playerProgress * 100}%`,
                                height: '100%',
                                borderRadius: 99,
                                background: `linear-gradient(90deg in oklab, ${COLORS.accent.ember}, ${COLORS.accent.pink})`,
                              }}
                            />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: FONTS.mono, fontSize: 20, color: COLORS.text.muted }}>
                            <span>1:14</span>
                            <span>3:30</span>
                          </div>
                        </div>

                        {/* Transport Controls */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 34, marginTop: 6 }}>
                          <span style={{ fontFamily: FONTS.mono, fontSize: 22, color: COLORS.text.secondary }}>-15s</span>
                          <svg width={32} height={32} viewBox="0 0 24 24" fill={COLORS.text.primary}>
                            <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                          </svg>
                          <div
                            style={{
                              width: 82,
                              height: 82,
                              borderRadius: '50%',
                              backgroundColor: COLORS.accent.ember,
                              boxShadow: `0 0 36px ${COLORS.accent.emberGlow}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <svg width={34} height={34} viewBox="0 0 24 24" fill={COLORS.text.pure}>
                              <rect x="6" y="4" width="4.5" height="16" rx="1.5" />
                              <rect x="13.5" y="4" width="4.5" height="16" rx="1.5" />
                            </svg>
                          </div>
                          <svg width={32} height={32} viewBox="0 0 24 24" fill={COLORS.text.primary}>
                            <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                          </svg>
                          <span style={{ fontFamily: FONTS.mono, fontSize: 22, color: COLORS.text.secondary }}>+15s</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: LYRICS */}
                  {activeTab === 'lyrics' && (
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingTop: 24 }}>
                        <div style={{ fontFamily: FONTS.display, fontSize: 38, fontWeight: 600, color: 'oklab(0.9759 -0.0014 -0.0038 / 0.340)' }}>
                          Floating through the velvet night
                        </div>
                        <div
                          style={{
                            fontFamily: FONTS.display,
                            fontSize: 48,
                            fontWeight: 800,
                            color: COLORS.accent.ember,
                            backgroundColor: 'oklab(0.6759 -0.0479 -0.1316 / 0.120)',
                            padding: '16px 26px',
                            borderRadius: 20,
                            width: 'fit-content',
                          }}
                        >
                          chasing signals in the light
                        </div>
                        <div style={{ fontFamily: FONTS.display, fontSize: 38, fontWeight: 600, color: 'oklab(0.9759 -0.0014 -0.0038 / 0.480)' }}>
                          Harmonies across the stars
                        </div>
                        <div style={{ fontFamily: FONTS.display, fontSize: 34, fontWeight: 500, color: 'oklab(0.9759 -0.0014 -0.0038 / 0.240)' }}>
                          distant echoes from afar
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 16 }}>
                        {['Big Words', 'Codestyle', 'Cosmos', 'Messages'].map((s, idx) => (
                          <div
                            key={s}
                            style={{
                              padding: '12px 26px',
                              borderRadius: RADIUS.pill,
                              backgroundColor: idx === 0 ? COLORS.accent.ember : 'oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                              fontFamily: FONTS.sans,
                              fontSize: 20,
                              fontWeight: 600,
                              color: COLORS.text.pure,
                            }}
                          >
                            {s}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: STAGE */}
                  {activeTab === 'stage' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, paddingTop: 26 }}>
                      {STAGE_TOGGLES.map((t) => (
                        <div
                          key={t.label}
                          style={{
                            padding: '32px 34px',
                            borderRadius: 24,
                            backgroundColor: t.on ? 'oklab(0.6759 -0.0479 -0.1316 / 0.120)' : 'oklab(1.0000 -0.0000 -0.0000 / 0.050)',
                            boxShadow: t.on
                              ? 'inset 0 0 0 1px oklab(0.6759 -0.0479 -0.1316 / 0.400)'
                              : 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.100)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div>
                            <div style={{ fontFamily: FONTS.display, fontSize: 28, fontWeight: 700, color: COLORS.text.pure }}>
                              {t.label}
                            </div>
                            <div style={{ fontFamily: FONTS.sans, fontSize: 19, color: COLORS.text.secondary, marginTop: 6 }}>
                              {t.sub}
                            </div>
                          </div>
                          <div
                            style={{
                              width: 64,
                              height: 36,
                              borderRadius: 99,
                              backgroundColor: t.on ? COLORS.accent.ember : 'oklab(1.0000 -0.0000 -0.0000 / 0.180)',
                              position: 'relative',
                            }}
                          >
                            <div
                              style={{
                                position: 'absolute',
                                top: 5,
                                left: t.on ? 33 : 5,
                                width: 26,
                                height: 26,
                                borderRadius: '50%',
                                backgroundColor: COLORS.text.pure,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* TAB 4: WEATHER (Authentic MET Norway — Zero API Key) */}
                  {activeTab === 'weather' && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 44,
                        height: '100%',
                        paddingTop: 14,
                        opacity: interpolate(frame - liveWeatherFrame, [0, 12], [0, 1], {
                          ...CLAMP,
                          easing: EASING.expoOut,
                        }),
                        transform: `translate3d(0, ${interpolate(frame - liveWeatherFrame, [0, 14], [18, 0], {
                          ...CLAMP,
                          easing: EASING.expoOut,
                        })}px, 0)`,
                      }}
                    >
                      {/* Left primary temp & location panel */}
                      <div
                        style={{
                          width: 440,
                          borderRadius: 28,
                          background: 'linear-gradient(180deg in oklab, oklab(0.8369 -0.0289 -0.0793 / 0.110) 0%, oklab(0.7535 -0.0442 -0.1096 / 0.060) 100%)',
                          boxShadow: 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.120)',
                          padding: '34px 36px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <WeatherIcon type="partly" size={76} />
                          <span
                            style={{
                              padding: '8px 18px',
                              borderRadius: RADIUS.pill,
                              backgroundColor: 'oklab(0.8369 -0.0289 -0.0793 / 0.160)',
                              boxShadow: 'inset 0 0 0 1px oklab(0.8369 -0.0289 -0.0793 / 0.380)',
                              fontFamily: FONTS.sans,
                              fontSize: 19,
                              fontWeight: 700,
                              color: COLORS.engine.weatherAmber,
                            }}
                          >
                            Partly Cloudy
                          </span>
                        </div>

                        <div>
                          <div
                            style={{
                              fontFamily: FONTS.display,
                              fontSize: 112,
                              fontWeight: 800,
                              lineHeight: 0.95,
                              color: COLORS.text.pure,
                              letterSpacing: '-0.04em',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            18°C
                          </div>
                          <div style={{ fontFamily: FONTS.sans, fontSize: 26, color: COLORS.text.secondary, marginTop: 10 }}>
                            Oslo · H 21° · L 12°
                          </div>
                        </div>

                        <div
                          style={{
                            padding: '10px 18px',
                            borderRadius: RADIUS.pill,
                            backgroundColor: 'oklab(0.8549 -0.0402 -0.0694 / 0.120)',
                            boxShadow: `inset 0 0 0 1px oklab(0.8549 -0.0402 -0.0694 / ${0.28 + zeroApiGlow * 0.45})`,
                            fontFamily: FONTS.mono,
                            fontSize: 18,
                            fontWeight: 600,
                            color: COLORS.engine.weatherTeal,
                            width: 'fit-content',
                          }}
                        >
                          MET Norway · No API Key
                        </div>
                      </div>

                      {/* Right hourly curve bars & atmospheric metrics */}
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div
                          style={{
                            flex: 1,
                            borderRadius: 28,
                            backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.040)',
                            boxShadow: 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.090)',
                            padding: '28px 34px',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ fontFamily: FONTS.mono, fontSize: 18, fontWeight: 600, color: COLORS.text.muted, letterSpacing: '0.1em' }}>
                            12-HOUR FORECAST
                          </div>
                          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 22, height: 220 }}>
                            {HOURLY_FORECAST.map((slot, idx) => {
                              const barGrow = interpolate(frame - (liveWeatherFrame + idx * 3), [0, 18], [0, 1], {
                                ...CLAMP,
                                easing: EASING.expoOut,
                              });
                              return (
                                <div
                                  key={slot.label}
                                  style={{
                                    flex: 1,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: 12,
                                    height: '100%',
                                    justifyContent: 'flex-end',
                                  }}
                                >
                                  <WeatherIcon type={slot.type} size={38} />
                                  <span style={{ fontFamily: FONTS.display, fontSize: 24, fontWeight: 700, color: COLORS.text.pure }}>
                                    {slot.temp}
                                  </span>
                                  <div
                                    style={{
                                      width: '100%',
                                      height: Math.max(14, slot.bar * 96 * barGrow),
                                      borderRadius: 12,
                                      background:
                                        slot.type === 'sun'
                                          ? 'linear-gradient(180deg in oklab, oklch(0.837 0.084 250.0) 0%, oklab(0.8369 -0.0289 -0.0793 / 0.220) 100%)'
                                          : slot.type === 'rain'
                                            ? 'linear-gradient(180deg in oklab, oklch(0.754 0.118 248.1) 0%, oklab(0.7535 -0.0442 -0.1096 / 0.200) 100%)'
                                            : 'linear-gradient(180deg in oklab, oklch(0.855 0.080 239.9) 0%, oklab(0.8549 -0.0402 -0.0694 / 0.180) 100%)',
                                    }}
                                  />
                                  <span style={{ fontFamily: FONTS.mono, fontSize: 17, color: COLORS.text.muted }}>
                                    {slot.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 18, marginTop: 22 }}>
                          {[
                            { label: 'Humidity', val: '54%', color: COLORS.engine.weatherSky, flex: 1 },
                            { label: 'Wind', val: '12 km/h', color: COLORS.engine.weatherTeal, flex: 1.38 },
                            { label: 'UV Index', val: '4', color: COLORS.engine.weatherAmber, flex: 0.95 },
                          ].map((metric) => (
                            <div
                              key={metric.label}
                              style={{
                                flex: metric.flex,
                                padding: '18px 20px',
                                borderRadius: 20,
                                backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.040)',
                                boxShadow: 'inset 0 0 0 1px oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                                display: 'flex',
                                alignItems: 'baseline',
                                justifyContent: 'space-between',
                                gap: 12,
                              }}
                            >
                              <span
                                style={{
                                  fontFamily: FONTS.sans,
                                  fontSize: 18,
                                  color: COLORS.text.muted,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {metric.label}
                              </span>
                              <span
                                style={{
                                  fontFamily: FONTS.mono,
                                  fontSize: 22,
                                  fontWeight: 700,
                                  color: metric.color,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {metric.val}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Caption cleanly below the notch during compact/peek */}
          {pExpand < 0.7 && (
            <div
              style={{
                position: 'absolute',
                top: 470,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
                opacity: interpolate(pExpand, [0, 0.55], [1, 0], CLAMP),
              }}
            >
              <SnappyTextStretch
                text="DYNAMIC NOTCH"
                startFrame={2}
                durationFrames={22}
                staggerFrames={4}
                fontFamily={FONTS.display}
                fontSize={96}
                fontWeight={900}
                color={COLORS.text.primary}
              />
              <span style={{ fontFamily: FONTS.serif, fontStyle: 'italic', fontSize: 38, color: COLORS.text.secondary }}>
                {pPeek > 0.35 ? 'Peeks smoothly on every track change' : 'Hugs the top bezel seamlessly'}
              </span>
            </div>
          )}

          {/* Crisp minimal subtitle when expanded */}
          {pExpand >= 0.6 && (
            <div
              style={{
                position: 'absolute',
                bottom: SAFE_MARGIN.y + 42,
                left: SAFE_MARGIN.x,
                right: SAFE_MARGIN.x,
                display: 'flex',
                justifyContent: 'center',
                gap: 28,
                fontFamily: FONTS.mono,
                fontSize: 22,
                letterSpacing: '0.08em',
                color: COLORS.text.secondary,
                opacity: interpolate(pExpand, [0.6, 1], [0, 1], CLAMP),
              }}
            >
              <span>All 4 Tabs</span>
              <span style={{ color: 'oklab(1.0000 -0.0000 -0.0000 / 0.280)' }}>·</span>
              <span style={{ color: zeroApiGlow > 0.2 ? COLORS.engine.weatherTeal : COLORS.text.secondary }}>
                Live Weather · Zero API Key
              </span>
            </div>
          )}

          {/* Explicit SmoothCursor gliding to and clicking the Weather tab */}
          <SmoothCursor
            path={notchCursorPath}
            size={36}
            accentColor={COLORS.engine.weatherAmber}
            showRippleOnClick
          />
        </AbsoluteFill>
      )}

      {/* ── PART B: LIQUID GLASS FLOATING PILL (PURE OBSIDIAN, ZERO OUTER FRAME!) ── */}
      {frame >= glassFrame + 3 && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.obsidian.void,
            opacity: pillEnterOpacity,
          }}
        >
          {/* Soft organic blurred color orbs drifting BEHIND the pill so optical refraction reads vividly */}
          <div
            style={{
              position: 'absolute',
              left: 420 + Math.sin(orbPhase) * 140,
              top: 390 + Math.cos(orbPhase * 0.8) * 56,
              width: 560,
              height: 360,
              borderRadius: '50%',
              background: 'radial-gradient(circle in oklab, oklab(0.6759 -0.0479 -0.1316 / 0.440) 0%, oklab(0.6759 -0.0479 -0.1316 / 0.000) 70%)',
              filter: 'blur(72px)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 980 + Math.cos(orbPhase * 0.9) * 150,
              top: 360 + Math.sin(orbPhase * 0.7) * 62,
              width: 580,
              height: 380,
              borderRadius: '50%',
              background: 'radial-gradient(circle in oklab, oklab(0.8700 -0.0311 -0.0620 / 0.380) 0%, oklab(0.8700 -0.0311 -0.0620 / 0.000) 70%)',
              filter: 'blur(76px)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 740 + Math.sin(orbPhase * 0.55) * 90,
              top: 440 + Math.cos(orbPhase * 1.1) * 44,
              width: 460,
              height: 290,
              borderRadius: '50%',
              background: 'radial-gradient(circle in oklab, oklab(0.4875 -0.0181 -0.1388 / 0.340) 0%, oklab(0.4875 -0.0181 -0.1388 / 0.000) 70%)',
              filter: 'blur(64px)',
              pointerEvents: 'none',
            }}
          />

          {/* Top headline directly on pure obsidian */}
          <div
            style={{
              position: 'absolute',
              top: 132,
              left: SAFE_MARGIN.x,
              right: SAFE_MARGIN.x,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <SnappyTextStretch
              text="LIQUID GLASS"
              startFrame={glassFrame + 2}
              durationFrames={22}
              staggerFrames={5}
              fontFamily={FONTS.display}
              fontSize={98}
              fontWeight={900}
              color={COLORS.text.pure}
              letterSpacing="-0.03em"
            />
          </div>

          {/* Arched SVG <textPath> curved label hugging the upper Liquid Glass light arc */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: pillTop - 134,
              transform: 'translateX(-50%)',
              pointerEvents: 'none',
              zIndex: 45,
            }}
          >
            <CurvedArcText
              id="liquidGlassUpperArc"
              text="REAL-TIME SHADER · CURSOR REFRACTION"
              width={1180}
              height={160}
              radiusX={515}
              radiusY={108}
              fontSize={17}
              letterSpacing="0.24em"
              startFrame={glassFrame + 8}
              durationFrames={28}
            />
          </div>

          {/* Floating Rounded-Full Glass Pill directly on pure obsidian — NO rectangular wrapper box! */}
          <div
            style={{
              position: 'absolute',
              left: pillLeft,
              top: pillTop,
              width: pillW,
              height: pillH,
              perspective: 1400,
              transform: `scale(${pillEnterScale})`,
              transformOrigin: 'center center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                borderRadius: RADIUS.pill,
                transform: `perspective(1400px) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`,
                transformStyle: 'flat',
                background:
                  'linear-gradient(180deg in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.120) 0%, oklab(1.0000 -0.0000 -0.0000 / 0.030) 44%, oklab(0.1645 -0.0034 -0.0094 / 0.420) 100%)',
                boxShadow: [
                  '0 42px 96px -22px oklab(0.1100 -0.0021 -0.0056 / 0.920)',
                  'inset 0 2px 0 oklab(1.0000 -0.0000 -0.0000 / 0.520)',
                  'inset 0 -1.5px 0 oklab(1.0000 -0.0000 -0.0000 / 0.140)',
                  // Chromatic aberration dual-offset inner rim edges
                  'inset 3px 0 12px oklab(0.6759 -0.0479 -0.1316 / 0.520)',
                  'inset -3px 0 12px oklab(0.8700 -0.0311 -0.0620 / 0.520)',
                  '0 0 0 1.25px oklab(1.0000 -0.0000 -0.0000 / 0.240)',
                  '-4px 0 26px oklab(0.6759 -0.0479 -0.1316 / 0.220)',
                  '4px 0 26px oklab(0.8700 -0.0311 -0.0620 / 0.220)',
                ].join(', '),
                overflow: 'hidden',
              }}
            >
              {/* Simulated Snell's law IOR 1.72 refracted light interior shifting opposite cursor */}
              <div
                style={{
                  position: 'absolute',
                  inset: -40,
                  borderRadius: RADIUS.pill,
                  background: `radial-gradient(46% 120% at ${50 - normX * 22}% ${50 - normY * 26}% in oklab, oklab(0.6759 -0.0479 -0.1316 / 0.340) 0%, transparent 60%), radial-gradient(46% 120% at ${52 + normX * 20}% ${50 - normY * 22}% in oklab, oklab(0.8700 -0.0311 -0.0620 / 0.320) 0%, transparent 62%)`,
                  filter: 'blur(26px)',
                  pointerEvents: 'none',
                }}
              />

              {/* Subtle curved frosted top meniscus highlight */}
              <div
                style={{
                  position: 'absolute',
                  left: 24,
                  right: 24,
                  top: 8,
                  height: 70,
                  borderRadius: RADIUS.pill,
                  background:
                    'linear-gradient(180deg in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.220) 0%, oklab(1.0000 -0.0000 -0.0000 / 0.000) 100%)',
                  pointerEvents: 'none',
                }}
              />

              {/* Cursor-tracking Blinn-Phong radial sheen hotspot */}
              <div
                style={{
                  position: 'absolute',
                  left: localCursorX - 240,
                  top: localCursorY - 240,
                  width: 480,
                  height: 480,
                  borderRadius: '50%',
                  background:
                    'radial-gradient(circle in oklab, oklab(1.0000 -0.0000 -0.0000 / 0.520) 0%, oklab(1.0000 -0.0000 -0.0000 / 0.180) 24%, oklab(0.8700 -0.0311 -0.0620 / 0.140) 48%, transparent 72%)',
                  mixBlendMode: 'screen',
                  pointerEvents: 'none',
                }}
              />

              {/* Dual thin chromatic dispersion inner arc rings */}
              <div
                style={{
                  position: 'absolute',
                  inset: 2,
                  borderRadius: RADIUS.pill,
                  boxShadow: 'inset 1.5px 1px 0 oklab(0.6759 -0.0479 -0.1316 / 0.580), inset -1.5px -1px 0 oklab(0.8700 -0.0311 -0.0620 / 0.580)',
                  pointerEvents: 'none',
                }}
              />

              {/* Optical scan sweep on "optical refraction" */}
              <ScanLineSweep
                startFrame={opticalFrame}
                durationFrames={38}
                color={COLORS.text.pure}
                bandWidthPx={210}
                opacity={0.34}
                borderRadius={RADIUS.pill}
              />

              {/* Pill inner media HUD */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  padding: '0 44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  zIndex: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
                  <Img
                    src={staticFile('fresh/starlight-odyssey-cover.png')}
                    style={{
                      width: 124,
                      height: 124,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      transform: `rotate(${frame * 0.9}deg)`,
                      boxShadow: '0 12px 32px oklab(0.1100 -0.0021 -0.0056 / 0.650), 0 0 0 2px oklab(1.0000 -0.0000 -0.0000 / 0.320)',
                    }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span
                      style={{
                        fontFamily: FONTS.display,
                        fontSize: 44,
                        fontWeight: 800,
                        color: COLORS.text.pure,
                        letterSpacing: '-0.025em',
                        textShadow: '0 4px 18px oklab(0.1100 -0.0021 -0.0056 / 0.450)',
                      }}
                    >
                      Starlight Odyssey
                    </span>
                    <span
                      style={{
                        fontFamily: FONTS.sans,
                        fontSize: 24,
                        color: 'oklab(1.0000 -0.0000 -0.0000 / 0.780)',
                      }}
                    >
                      Aura Ensemble · Liquid Glass
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 40 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, height: 64 }}>
                    {[0, 1, 2, 3, 4, 5].map((idx) => {
                      const h = 14 + (0.35 + 0.65 * Math.abs(Math.sin(frame * 0.25 + idx * 0.95))) * (34 + bass * 20);
                      return (
                        <div
                          key={idx}
                          style={{
                            width: 9,
                            height: h,
                            borderRadius: 99,
                            background: `linear-gradient(180deg in oklab, ${COLORS.text.pure}, ${idx % 2 === 0 ? COLORS.accent.cyan : COLORS.accent.ember})`,
                          }}
                        />
                      );
                    })}
                  </div>
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 36,
                      fontWeight: 700,
                      color: COLORS.text.pure,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    22:41
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Minimal shader cue label cleanly below the pill */}
          <div
            style={{
              position: 'absolute',
              top: 780,
              left: SAFE_MARGIN.x,
              right: SAFE_MARGIN.x,
              display: 'flex',
              justifyContent: 'center',
              fontFamily: FONTS.mono,
              fontSize: 24,
              fontWeight: 600,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color:
                frame >= followsFrame - 6
                  ? COLORS.text.pure
                  : frame >= chromaticFrame - 6
                    ? COLORS.accent.cyan
                    : COLORS.accent.ember,
            }}
          >
            {shaderCaption}
          </div>

          {/* SmoothCursor gliding directly across the glass pill surface */}
          <SmoothCursor
            path={pillCursorPath}
            size={38}
            accentColor={COLORS.accent.cyan}
            showRippleOnClick={false}
          />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
