import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  COLORS,
  EASING,
  FONTS,
  RADIUS,
  SHADOWS,
  SPRINGS,
  STUDIO_OKLCH,
  VIDEO,
  syntheticBeatPulse,
} from '../../../contracts/design-tokens';
import {
  AmbientBackdrop,
  BeatGlowRim2D,
  IndustrialCrosshairs,
  KeycapPop,
  SmoothCursor,
  withAlpha,
} from '../../../contracts/motion-primitives';
import voTimings from '../../../contracts/vo-timings.json';

interface VoWord {
  word: string;
  frame: number;
}

interface VoBeat {
  id: string;
  start_frame: number;
  end_frame: number;
  words: VoWord[];
}

const clampOpts = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const BEAT = (voTimings.beats as VoBeat[]).find((b) => b.id === 'beat5_clickthrough')!;

function relWord(token: string, fallback: number): number {
  const target = token.toLowerCase();
  for (const w of BEAT.words) {
    const clean = w.word.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (clean === target) {
      return Math.max(0, w.frame - BEAT.start_frame);
    }
  }
  return fallback;
}

const CUES = {
  click: relWord('click', 43),
  hitM: relWord('lands', 179),
  drag: relWord('lands', 179) + 12,
  preset: relWord('whole', 232),
  done: relWord('screen', 245),
  bezel: 276, // 38.80s bass kick foley hits at local frame 276!
};

// Monitor & editor pixel geometry (shared by editor lines AND SmoothCursor!)
const MON_W = 1600;
const MON_H = 880;
const TITLEBAR_H = 50;
const TABBAR_H = 42;
const EDITOR_PAD_TOP = 34;
const LINE_H = 52;
const TARGET_LINE_IDX = 5;

// Exact Y center of the highlighted Rust line inside the monitor coordinate system
const TARGET_LINE_Y =
  TITLEBAR_H + TABBAR_H + EDITOR_PAD_TOP + TARGET_LINE_IDX * LINE_H + LINE_H / 2;

const RUST_LINES: Array<{ parts: Array<{ text: string; color: string }> }> = [
  {
    parts: [
      { text: 'pub fn ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'process_beat', color: 'oklch(0.714 0.122 252.1)' },
      { text: '(&mut self, pcm: &[f32]) -> ', color: 'oklch(0.869 0.012 250.0)' },
      { text: 'DetectorFrame', color: 'oklch(0.754 0.118 248.1)' },
      { text: ' {', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    let ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'bass_raw', color: 'oklch(0.968 0.004 250.0)' },
      { text: ' = self.low_hp.tick(self.low_lp.tick(', color: 'oklch(0.869 0.012 250.0)' },
      { text: 'rms', color: 'oklch(0.714 0.122 252.1)' },
      { text: '(pcm)));', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    let ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'mid_raw', color: 'oklch(0.968 0.004 250.0)' },
      { text: ' = self.mid_bp.tick(bass_raw);', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    let ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'frame', color: 'oklch(0.968 0.004 250.0)' },
      { text: ' = BandEnergy::', color: 'oklch(0.869 0.012 250.0)' },
      { text: 'from_bands', color: 'oklch(0.714 0.122 252.1)' },
      { text: '(bass_raw, mid_raw);', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  { parts: [{ text: '', color: 'oklch(0.869 0.012 250.0)' }] },
  {
    parts: [
      { text: '    self.peak_bass = (self.peak_bass * ', color: 'oklch(0.929 0.004 250.0)' },
      { text: '0.992', color: 'oklch(0.837 0.084 250.0)' },
      { text: ').max(frame.bass);', color: 'oklch(0.929 0.004 250.0)' },
    ],
  },
  { parts: [{ text: '', color: 'oklch(0.869 0.012 250.0)' }] },
  {
    parts: [
      { text: '    let ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'ratio', color: 'oklch(0.968 0.004 250.0)' },
      { text: ' = (frame.bass / self.peak_bass.max(', color: 'oklch(0.869 0.012 250.0)' },
      { text: '0.02', color: 'oklch(0.837 0.084 250.0)' },
      { text: ')).clamp(', color: 'oklch(0.869 0.012 250.0)' },
      { text: '0.0', color: 'oklch(0.837 0.084 250.0)' },
      { text: ', ', color: 'oklch(0.869 0.012 250.0)' },
      { text: '1.0', color: 'oklch(0.837 0.084 250.0)' },
      { text: ');', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    let ', color: 'oklch(0.722 0.140 263.0)' },
      { text: 'kick', color: 'oklch(0.968 0.004 250.0)' },
      { text: ' = ratio > ', color: 'oklch(0.869 0.012 250.0)' },
      { text: '0.72', color: 'oklch(0.837 0.084 250.0)' },
      { text: ' && (frame.bass - self.prev) > ', color: 'oklch(0.869 0.012 250.0)' },
      { text: '0.04', color: 'oklch(0.837 0.084 250.0)' },
      { text: ';', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    self.prev = frame.bass;', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  {
    parts: [
      { text: '    DetectorFrame { bass: ratio, kick, energy: frame.rms }', color: 'oklch(0.869 0.012 250.0)' },
    ],
  },
  { parts: [{ text: '}', color: 'oklch(0.869 0.012 250.0)' }] },
];

type PresetName = 'Compact' | 'Large' | 'Full';

export const Beat5ClickThrough: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bass = syntheticBeatPulse(frame, VIDEO.bpm);

  // Phase flags
  const isCodeSelected = frame >= CUES.click;
  const isEditMode = frame >= CUES.hitM && frame < CUES.done + 12;
  const isLocked = frame >= CUES.done + 12;

  // Box resize animation — generous width so lyric never wraps or clips
  const dragT = interpolate(frame - CUES.drag, [0, 36], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });
  const presetSnap = interpolate(frame - CUES.preset, [0, 14], [0, 1], {
    ...clampOpts,
    easing: EASING.expoOut,
  });

  const boxW =
    frame < CUES.preset
      ? interpolate(dragT, [0, 1], [860, 1140])
      : interpolate(presetSnap, [0, 1], [1140, 1340]);
  const boxH =
    frame < CUES.preset
      ? interpolate(dragT, [0, 1], [128, 156])
      : interpolate(presetSnap, [0, 1], [156, 184]);
  const lyricFontSize =
    frame < CUES.preset
      ? interpolate(dragT, [0, 1], [48, 62])
      : interpolate(presetSnap, [0, 1], [62, 72]);

  const activePreset: PresetName =
    frame >= CUES.preset + 3 ? 'Full' : boxW >= 1040 ? 'Large' : 'Compact';

  // Center the lyric box directly over TARGET_LINE_Y so the cursor hits both!
  const boxLeft = (MON_W - boxW) / 2;
  const boxTop = TARGET_LINE_Y - boxH / 2;

  // Phase C: pull back smoothly to reveal the full desktop monitor bezel pulsing with kick drum
  const pullback = spring({
    frame: Math.max(0, frame - (CUES.bezel - 24)),
    fps,
    config: SPRINGS.heavy,
  });
  const monScale = interpolate(pullback, [0, 1], [1.0, 0.8]);
  const monTranslateY = interpolate(pullback, [0, 1], [0, -24]);
  const rimIntensity = interpolate(pullback, [0, 1], [0.22, 0.96]);

  // Cursor path strictly in monitor-local coordinates (1600x880)
  const clickTargetX = 780;
  const clickTargetY = TARGET_LINE_Y;
  const seStartX = (MON_W + 860) / 2;
  const seStartY = TARGET_LINE_Y + 128 / 2;
  const seEndX = (MON_W + 1140) / 2;
  const seEndY = TARGET_LINE_Y + 156 / 2;
  const fullPillX = (MON_W + 1140) / 2 - 114;
  const fullPillY = TARGET_LINE_Y - 156 / 2 - 37;
  const donePillX = (MON_W + 1340) / 2 - 46;
  const donePillY = TARGET_LINE_Y - 184 / 2 - 37;

  const cursorPath = [
    { frame: 18, x: 1180, y: 210 },
    { frame: CUES.click - 8, x: clickTargetX, y: clickTargetY },
    { frame: CUES.click, x: clickTargetX, y: clickTargetY, click: true },
    { frame: CUES.drag - 6, x: seStartX, y: seStartY },
    { frame: CUES.drag, x: seStartX, y: seStartY, click: true },
    { frame: CUES.drag + 34, x: seEndX, y: seEndY },
    { frame: CUES.preset, x: fullPillX, y: fullPillY, click: true },
    { frame: CUES.done + 2, x: donePillX, y: donePillY, click: true },
  ];

  // Text selection sweep across `self.peak_bass` right after click
  const selWidthPct = interpolate(frame - CUES.click, [0, 14], [0, 100], {
    ...clampOpts,
    easing: EASING.expoOut,
  });

  const handles = [
    { left: -6, top: -6 },
    { left: boxW / 2 - 6, top: -6 },
    { left: boxW - 6, top: -6 },
    { left: -6, top: boxH / 2 - 6 },
    { left: boxW - 6, top: boxH / 2 - 6 },
    { left: -6, top: boxH - 6 },
    { left: boxW / 2 - 6, top: boxH - 6 },
    { left: boxW - 6, top: boxH - 6 },
  ];

  const modeBadgeLabel = isEditMode
    ? 'EDIT MODE · M'
    : frame >= CUES.bezel - 16
      ? 'LUMN EDGE GLOW · 128 BPM'
      : isLocked
        ? 'LOCKED · CLICK-THROUGH ACTIVE'
        : 'CLICK-THROUGH ACTIVE';

  // Z-depth parallax separation during click-through (00:34–00:40)
  const parX = Math.sin(frame * 0.028) * 14;
  const parY = Math.cos(frame * 0.022) * 8;
  const kickFlash = frame >= CUES.bezel && frame <= CUES.bezel + 42
    ? interpolate(frame - CUES.bezel, [0, 5, 42], [0, 1, 0], clampOpts)
    : 0;
  const effectiveBass = Math.min(1, bass * 0.65 + kickFlash * 0.95);

  return (
    <AmbientBackdrop
      primaryColor={COLORS.accent.violet}
      secondaryColor={COLORS.accent.ember}
      tertiaryColor={COLORS.accent.cyan}
      baseColor={COLORS.obsidian.base}
      glowOpacity={0.18 + effectiveBass * 0.16 * rimIntensity}
    >
      <IndustrialCrosshairs insetX={68} insetY={56} activePulse={effectiveBass} />
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1200,
        }}
      >
        {/* Full monitor assembly scaling back cleanly in Phase C with Z-depth parallax */}
        <div
          style={{
            position: 'relative',
            width: MON_W,
            height: MON_H,
            transformStyle: 'preserve-3d',
            transform: `translate3d(${parX * -0.4}px, ${monTranslateY + parY * -0.4}px, -44px) scale(${monScale * (1 + kickFlash * 0.022)}) rotateY(${parX * 0.18}deg) rotateX(${parY * -0.14}deg)`,
            transformOrigin: 'center center',
          }}
        >
          {/* Outer monitor bezel pulsing halo during Phase C & 00:38.8 kick pulse */}
          <div
            style={{
              position: 'absolute',
              inset: -14,
              borderRadius: 34,
              background: COLORS.obsidian.elevated,
              boxShadow:
                pullback > 0.05 || kickFlash > 0.05
                  ? `0 0 ${48 + effectiveBass * 88}px ${withAlpha(STUDIO_OKLCH.acidVolt, (0.16 + effectiveBass * 0.40) * Math.max(pullback, kickFlash))}, 0 38px 110px ${withAlpha(STUDIO_OKLCH.voidDeep, 0.86)}, 0 0 0 2px ${withAlpha(STUDIO_OKLCH.hairline, 0.92)}`
                  : SHADOWS.cardActive,
            }}
          />

          {/* Minimal brushed monitor stand visible on pull-back */}
          <div
            style={{
              position: 'absolute',
              left: MON_W / 2 - 96,
              bottom: -102,
              width: 192,
              height: 88,
              background: 'linear-gradient(180deg in oklab, oklch(0.245 0.012 250.0) 0%, oklch(0.160 0.010 250.0) 100%)',
              borderRadius: '0 0 8px 8px',
              opacity: pullback,
              zIndex: -1,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: MON_W / 2 - 220,
              bottom: -116,
              width: 440,
              height: 18,
              background: 'linear-gradient(90deg in oklab, oklch(0.165 0.010 250.0), oklch(0.299 0.012 250.0), oklch(0.165 0.010 250.0))',
              borderRadius: 10,
              opacity: pullback,
              zIndex: -1,
            }}
          />

          {/* Screen viewport */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 22,
              overflow: 'hidden',
              backgroundColor: 'oklch(0.173 0.010 250.0)',
            }}
          >
            {/* BeatGlowRim2D hugging monitor bezel edges */}
            <BeatGlowRim2D
              primaryColor={COLORS.accent.ember}
              secondaryColor={COLORS.accent.cyan}
              bass={bass}
              thickness={Math.round(interpolate(pullback, [0, 1], [30, 74]))}
              intensity={rimIntensity}
              borderRadius={22}
            />

            {/* Window title bar */}
            <div
              style={{
                height: TITLEBAR_H,
                backgroundColor: 'oklch(0.200 0.010 250.0)',
                borderBottom: '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.060)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 24px',
              }}
            >
              <div style={{ display: 'flex', gap: 10 }}>
                {['oklch(0.693 0.140 250.0)', 'oklch(0.838 0.084 250.0)', 'oklch(0.730 0.140 235.0)'].map((c) => (
                  <div
                    key={c}
                    style={{ width: 13, height: 13, borderRadius: '50%', backgroundColor: c }}
                  />
                ))}
              </div>
              <div style={{ fontFamily: FONTS.mono, fontSize: 15, color: COLORS.text.muted }}>
                aurastage — crates/aura-beat/src/analyse.rs
              </div>
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 13,
                  fontWeight: 700,
                  color: isEditMode ? COLORS.accent.ember : COLORS.accent.cyan,
                  letterSpacing: '0.08em',
                }}
              >
                {modeBadgeLabel}
              </div>
            </div>

            {/* Tab bar */}
            <div
              style={{
                height: TABBAR_H,
                backgroundColor: 'oklch(0.178 0.010 250.0)',
                borderBottom: '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.050)',
                display: 'flex',
                alignItems: 'center',
                padding: '0 24px',
                gap: 28,
                fontFamily: FONTS.mono,
                fontSize: 14,
              }}
            >
              <span
                style={{
                  color: COLORS.text.primary,
                  borderBottom: `2px solid ${COLORS.accent.ember}`,
                  padding: '9px 0',
                }}
              >
                analyse.rs
              </span>
              <span style={{ color: COLORS.text.subtle }}>lib.rs</span>
              <span style={{ color: COLORS.text.subtle }}>motionSync.ts</span>
            </div>

            {/* Code Editor Lines */}
            <div style={{ paddingTop: EDITOR_PAD_TOP, position: 'relative' }}>
              {RUST_LINES.map((line, i) => {
                const isTarget = i === TARGET_LINE_IDX;
                return (
                  <div
                    key={i}
                    style={{
                      height: LINE_H,
                      display: 'flex',
                      alignItems: 'center',
                      paddingLeft: 28,
                      paddingRight: 40,
                      backgroundColor:
                        isTarget && isCodeSelected ? 'oklab(0.8700 -0.0311 -0.0620 / 0.120)' : 'transparent',
                      borderLeft:
                        isTarget && isCodeSelected
                          ? `3px solid ${COLORS.accent.cyan}`
                          : '3px solid transparent',
                      position: 'relative',
                    }}
                  >
                    <span
                      style={{
                        width: 48,
                        fontFamily: FONTS.mono,
                        fontSize: 19,
                        color: isTarget && isCodeSelected ? COLORS.accent.cyan : 'oklab(1.0000 -0.0000 -0.0000 / 0.220)',
                        textAlign: 'right',
                        marginRight: 28,
                        userSelect: 'none',
                      }}
                    >
                      {String(i + 24).padStart(2, '0')}
                    </span>

                    <div
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 23,
                        fontWeight: 500,
                        whiteSpace: 'pre',
                        position: 'relative',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      {isTarget && isCodeSelected ? (
                        <div
                          style={{
                            position: 'absolute',
                            left: 52,
                            top: -4,
                            bottom: -4,
                            width: `calc(${selWidthPct}% - 52px)`,
                            backgroundColor: 'oklab(0.6243 -0.0427 -0.1333 / 0.340)',
                            borderRadius: 4,
                            pointerEvents: 'none',
                          }}
                        />
                      ) : null}
                      {line.parts.map((part, pIdx) => (
                        <span key={pIdx} style={{ color: part.color, position: 'relative', zIndex: 1 }}>
                          {part.text}
                        </span>
                      ))}
                      {isTarget && isCodeSelected ? (
                        <span
                          style={{
                            display: 'inline-block',
                            width: 2.5,
                            height: 28,
                            marginLeft: 2,
                            backgroundColor: COLORS.accent.cyan,
                            opacity: Math.floor(frame / 12) % 2 === 0 ? 1 : 0.25,
                            position: 'relative',
                            zIndex: 2,
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Translucent Floating Verse Lyric Box (always directly over TARGET_LINE_Y) */}
            <div
              style={{
                position: 'absolute',
                left: boxLeft,
                top: boxTop,
                width: boxW,
                height: boxH,
                borderRadius: RADIUS.md + 4,
                backgroundColor: isEditMode ? 'oklab(0.1551 -0.0034 -0.0094 / 0.440)' : 'transparent',
                border: isEditMode
                  ? `2px solid ${COLORS.accent.ember}`
                  : '1px solid transparent',
                boxShadow: isEditMode ? SHADOWS.emberHalo : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 40px',
                pointerEvents: 'none',
                transform: `translate3d(${parX * 0.85}px, ${parY * 0.85}px, 38px)`,
                zIndex: 25,
              }}
            >
              {/* Floating Edit Toolbar right-aligned in clean open space above box */}
              {isEditMode ? (
                <div
                  style={{
                    position: 'absolute',
                    top: -58,
                    right: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 14px',
                    borderRadius: RADIUS.pill,
                    backgroundColor: 'oklab(0.1656 -0.0034 -0.0094 / 0.970)',
                    border: '1px solid oklab(1.0000 -0.0000 -0.0000 / 0.180)',
                    boxShadow: '0 14px 36px oklab(0.1100 -0.0021 -0.0056 / 0.820)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ fontFamily: FONTS.sans, fontSize: 13, fontWeight: 700, color: COLORS.text.secondary }}>
                    Drag box
                  </span>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 13, color: COLORS.text.muted }}>
                    {Math.round(boxW)}×{Math.round(boxH)}
                  </span>
                  <div style={{ width: 1, height: 18, backgroundColor: 'oklab(1.0000 -0.0000 -0.0000 / 0.140)' }} />
                  {(['Compact', 'Large', 'Full'] as PresetName[]).map((preset) => {
                    const active = activePreset === preset;
                    return (
                      <span
                        key={preset}
                        style={{
                          padding: '4px 12px',
                          borderRadius: RADIUS.pill,
                          fontFamily: FONTS.sans,
                          fontSize: 13,
                          fontWeight: 700,
                          backgroundColor: active ? COLORS.accent.ember : 'oklab(1.0000 -0.0000 -0.0000 / 0.080)',
                          color: active ? COLORS.text.inkDark : COLORS.text.primary,
                        }}
                      >
                        {preset}
                      </span>
                    );
                  })}
                  <span
                    style={{
                      padding: '4px 12px',
                      borderRadius: RADIUS.pill,
                      fontFamily: FONTS.sans,
                      fontSize: 13,
                      fontWeight: 700,
                      backgroundColor: frame >= CUES.done ? COLORS.text.pure : 'oklab(1.0000 -0.0000 -0.0000 / 0.120)',
                      color: frame >= CUES.done ? COLORS.text.inkDark : COLORS.text.primary,
                    }}
                  >
                    Done
                  </span>
                </div>
              ) : null}

              {/* 8 Orange oklch(0.676 0.140 250.0) Resize Handles */}
              {isEditMode
                ? handles.map((h, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'absolute',
                        left: h.left,
                        top: h.top,
                        width: 14,
                        height: 14,
                        borderRadius: 4,
                        backgroundColor: COLORS.accent.ember,
                        border: '2px solid oklch(1.000 0.000 250.0)',
                        boxShadow: '0 2px 8px oklab(0.1100 -0.0021 -0.0056 / 0.600)',
                      }}
                    />
                  ))
                : null}

              {/* The floating lyric line itself */}
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: lyricFontSize,
                  fontWeight: 900,
                  letterSpacing: '-0.03em',
                  color: COLORS.text.primary,
                  whiteSpace: 'nowrap',
                  textShadow: '0 4px 28px oklch(0.11 0.006 250 / 0.85), 0 1px 10px oklch(0.11 0.006 250 / 0.65)',
                }}
              >
                chasing signals in the light
              </div>
            </div>

            {/* SmoothCursor inside exact monitor coordinate space */}
            {frame < CUES.bezel - 2 ? (
              <SmoothCursor
                path={cursorPath}
                accentColor={isEditMode ? COLORS.accent.ember : COLORS.accent.cyan}
                label={frame >= CUES.click && frame < CUES.hitM ? 'Clicked through' : undefined}
              />
            ) : null}
          </div>
        </div>
      </AbsoluteFill>

      {/* Keycap M indicator during Edit Mode */}
      {frame >= CUES.hitM - 4 && frame < CUES.bezel - 6 ? (
        <div
          style={{
            position: 'absolute',
            left: 112,
            bottom: 58,
            zIndex: 80,
          }}
        >
          <KeycapPop label="M" sublabel="Edit Mode" enterFrame={CUES.hitM - 4} pressFrame={CUES.hitM + 2} />
        </div>
      ) : null}
    </AmbientBackdrop>
  );
};
