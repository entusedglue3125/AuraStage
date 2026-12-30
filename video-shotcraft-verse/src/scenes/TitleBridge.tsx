// Shot 03 & 06 — blur-slide (demos/typography/blur-slide/BlurSlide.tsx)
// Unified progress p driving y + blur + opacity on every word (stagger ~3.5f)
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { EASE, ObsidianStage, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const TITLE_BRIDGE_DEFAULTS = {
  text: 'Eleven *living* lyric worlds.',
  sub: 'Word-synced in real time',
  fontSize: 122,
  subSize: 40,
  ink: TOKENS.ink,
  accent: TOKENS.accent,
  muted: TOKENS.inkMuted,
  bg: TOKENS.bg,
};

export interface TitleBridgeProps {
  text?: string;
  sub?: string;
  fontSize?: number;
  subSize?: number;
  ink?: string;
  accent?: string;
  muted?: string;
  bg?: string;
  duration?: number;
  tag?: string;
  accent2?: string;
}

const parseTokens = (raw: string) =>
  raw
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const m = w.match(/^\*(.+)\*([.,!?:;]*)$/);
      if (m) return { word: m[1] + m[2], hi: true };
      return { word: w, hi: false };
    });

export const TitleBridge: React.FC<TitleBridgeProps> = ({
  text = TITLE_BRIDGE_DEFAULTS.text,
  sub = TITLE_BRIDGE_DEFAULTS.sub,
  fontSize = TITLE_BRIDGE_DEFAULTS.fontSize,
  subSize = TITLE_BRIDGE_DEFAULTS.subSize,
  ink = TITLE_BRIDGE_DEFAULTS.ink,
  accent = TITLE_BRIDGE_DEFAULTS.accent,
  muted = TITLE_BRIDGE_DEFAULTS.muted,
  bg = TITLE_BRIDGE_DEFAULTS.bg,
  duration = 59,
  tag,
  accent2 = TOKENS.accent2,
}) => {
  const f = useCurrentFrame();
  const words = parseTokens(text);
  const subWords = sub ? sub.split(/\s+/).filter(Boolean) : [];
  const push = 1 + 0.025 * ramp(f, 0, duration, EASE.smooth);
  const exitOp = 1 - ramp(f, duration - 8, 8, EASE.exit);

  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
      <ObsidianStage intensity={0.95} accentX={0.35} accentY={0.38} accent2X={0.72} accent2Y={0.62} />
      {/* Subtle architectural hairline */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 230,
          width: 140 * ramp(f, 0, 18, EASE.out),
          height: 2,
          transform: 'translateX(-50%)',
          background: `linear-gradient(90deg, ${accent}, ${accent2})`,
          opacity: 0.85 * exitOp,
        }}
      />
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 120px',
          opacity: exitOp,
          transform: `scale(${push.toFixed(4)})`,
        }}
      >
        {tag ? (
          <div
            style={{
              fontFamily: TOKENS.fontMono,
              fontSize: 32,
              fontWeight: 500,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: accent,
              marginBottom: 30,
              opacity: ramp(f, 0, 12, EASE.out),
              transform: `translateY(${((1 - ramp(f, 0, 12, EASE.out)) * 12).toFixed(1)}px)`,
            }}
          >
            {tag}
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: `0.18em 0.28em`,
            maxWidth: 1620,
            fontFamily: TOKENS.fontDisplay,
            fontSize,
            fontWeight: 700,
            letterSpacing: '-0.035em',
            lineHeight: 1.06,
            textAlign: 'center',
          }}
        >
          {words.map((item, i) => {
            const p = ramp(f, 2 + i * 3.2, 18, EASE.out);
            const dy = (1 - p) * Math.round(fontSize * 0.36);
            const blur = (1 - p) * 14;
            return (
              <span
                key={`${item.word}-${i}`}
                style={{
                  display: 'inline-block',
                  opacity: p,
                  transform: `translateY(${dy.toFixed(2)}px)`,
                  filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
                  color: item.hi ? accent : ink,
                  textShadow: item.hi ? `0 0 42px ${accent}55` : undefined,
                }}
              >
                {item.word}
              </span>
            );
          })}
        </div>

        {subWords.length > 0 ? (
          <div
            style={{
              marginTop: 42,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '0 0.32em',
              fontFamily: TOKENS.fontMono,
              fontSize: subSize,
              fontWeight: 500,
              letterSpacing: '-0.01em',
              color: muted,
            }}
          >
            {subWords.map((sw, i) => {
              const p = ramp(f, 12 + i * 2.1, 16, EASE.out);
              const dy = (1 - p) * 20;
              const blur = (1 - p) * 7;
              return (
                <span
                  key={`${sw}-${i}`}
                  style={{
                    display: 'inline-block',
                    opacity: p,
                    transform: `translateY(${dy.toFixed(2)}px)`,
                    filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
                  }}
                >
                  {sw}
                </span>
              );
            })}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
