// Shot 01 — text-as-mask (adapted from demos/opening/text-as-mask/TextAsMask.tsx)
// Giant weight-900 VERSE mask on obsidian stage revealing live Verse Studio footage,
// breath hold (f90-98), then exponential log-space rush (t^1.8 -> 46x) bursting on Beat 8.
import React from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { EASE, bezier, ramp } from '../lib/Polish';
import { TOKENS } from '../tokens';

export const SCENE01_OPEN_DEFAULTS = {
  word: 'VERSE',
  eyebrow: 'VERSE  v1.3.0',
  subtitle: 'Your desktop, alive with sound.',
  bg: TOKENS.bg,
  ink: TOKENS.ink,
  accent: TOKENS.accent,
  accent2: TOKENS.accent2,
};

const FONT_STACK = 'Outfit, Inter, system-ui, -apple-system, sans-serif';
const FS = 430;
const BASE_Y = 695;
// Measured exact solid vertical stem center of 'R' inside centered "VERSE" (x=871..965)
const ORIGIN_X = 914;
const ORIGIN_Y = 540;
const ORIGIN = `${ORIGIN_X}px ${ORIGIN_Y}px`;
const MAX_S = 46;

const BREATH0 = 86;
const RUSH0 = 94;
const RUSH1 = 118;

export const Scene01Open: React.FC<Partial<typeof SCENE01_OPEN_DEFAULTS> & { duration?: number }> = ({
  word = SCENE01_OPEN_DEFAULTS.word,
  eyebrow = SCENE01_OPEN_DEFAULTS.eyebrow,
  subtitle = SCENE01_OPEN_DEFAULTS.subtitle,
  bg = SCENE01_OPEN_DEFAULTS.bg,
  ink = SCENE01_OPEN_DEFAULTS.ink,
  accent = SCENE01_OPEN_DEFAULTS.accent,
  accent2 = SCENE01_OPEN_DEFAULTS.accent2,
}) => {
  const f = useCurrentFrame();
  const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

  const textAttrs = `x="960" y="${BASE_Y}" font-family="${FONT_STACK}" font-size="${FS}" font-weight="900" letter-spacing="-14" text-anchor="middle"`;
  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><text ${textAttrs} fill="white">${word}</text></svg>`;
  const maskUrl = `url("data:image/svg+xml,${encodeURIComponent(maskSvg)}")`;
  const glowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><text ${textAttrs} fill="${accent}">${word}</text></svg>`;
  const glowUrl = `data:image/svg+xml,${encodeURIComponent(glowSvg)}`;

  const intro = ramp(f, 0, 18, EASE.snappy);
  const wipe = ramp(f, 0, 16, EASE.out);
  const introS = 1.04 - 0.04 * intro;

  const breath = ramp(f, BREATH0, RUSH0 - BREATH0, EASE.swift);
  const rush = Math.pow(ramp(f, RUSH0, RUSH1 - RUSH0, EASE.linear), 1.8);
  const s0 = introS * (1 - 0.035 * breath);
  const maskS = s0 * Math.pow(MAX_S / s0, rush);

  const cdx = (960 - ORIGIN_X) * rush;
  const cdy = (540 - ORIGIN_Y) * rush;
  const wrapT = `translate(${cdx.toFixed(2)}px, ${cdy.toFixed(2)}px) scale(${maskS.toFixed(4)})`;
  const innerT = `scale(${(1 / maskS).toFixed(5)}) translate(${(-cdx).toFixed(2)}px, ${(-cdy).toFixed(2)}px)`;

  const drift = ramp(f, 16, BREATH0 - 16, bezier(0.3, 0, 0.7, 1));
  const land = ramp(f, RUSH0, RUSH1 - RUSH0, EASE.snappy);
  const dx = (110 - 220 * drift) * (1 - land);
  const dy = -20 * (1 - land);
  const dashS = 1.32 + (1 - 1.32) * land;

  const cover = interpolate(rush, [0.55, 0.85], [0, 1], clamp);
  const rim = 1 - interpolate(rush, [0, 0.16], [0, 1], clamp);
  const eyebrowP = ramp(f, 6, 18, EASE.out);
  const subP = ramp(f, 14, 18, EASE.out);
  const out = 1 - ramp(f, BREATH0, 10, EASE.exit);

  const clipBottom = `inset(0 0 ${((1 - wipe) * (1080 - BASE_Y + FS * 0.78)).toFixed(1)}px 0)`;

  const liveLayer = (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${dashS.toFixed(4)})`,
        transformOrigin: '50% 50%',
      }}
    >
      <OffthreadVideo
        src={staticFile('footage/06_studio_live.mp4')}
        muted
        style={{
          width: 1920,
          height: 1080,
          objectFit: 'cover',
          filter: 'blur(3px) saturate(1.55) contrast(1.08) brightness(0.95)',
        }}
      />
      {/* Vibrant album-reactive wash so solid strokes glow unmistakably without competing white text */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(125deg, ${accent}cc 0%, ${accent2}bb 48%, #4f46e5aa 100%)`,
          mixBlendMode: 'color',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 68% 60% at 50% 50%, ${accent}55 0%, ${accent2}44 55%, rgba(9,9,11,0.12) 100%)`,
          mixBlendMode: 'screen',
        }}
      />
    </div>
  );

  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
      {/* Ambient dark obsidian glow behind the cut letters */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `
            radial-gradient(ellipse 56% 42% at 50% 50%, rgba(255,85,0,0.16) 0%, rgba(236,72,153,0.10) 42%, rgba(9,9,11,0) 76%),
            radial-gradient(ellipse 90% 90% at 50% 50%, #111218 0%, #09090b 65%, #040406 100%)
          `,
        }}
      />

      {/* Hairline subtle rim glow under letterform mask */}
      <img
        src={glowUrl}
        alt=""
        style={{
          position: 'absolute',
          inset: 0,
          width: 1920,
          height: 1080,
          opacity: 0.42 * rim * intro,
          filter: 'blur(26px)',
          transform: wrapT,
          transformOrigin: ORIGIN,
          clipPath: clipBottom,
        }}
      />

      {/* Letterform mask layer */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: wrapT,
          transformOrigin: ORIGIN,
          clipPath: clipBottom,
          WebkitMaskImage: maskUrl,
          maskImage: maskUrl,
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskSize: '1920px 1080px',
          maskSize: '1920px 1080px',
        }}
      >
        <div style={{ position: 'absolute', inset: 0, transform: innerT, transformOrigin: ORIGIN }}>
          {liveLayer}
        </div>
      </div>

      {/* Subtle crisp outline echo so white stage separation reads unmistakably */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          pointerEvents: 'none',
          opacity: 0.22 * rim * intro,
          transform: wrapT,
          transformOrigin: ORIGIN,
          clipPath: clipBottom,
        }}
      >
        <svg width="1920" height="1080" viewBox="0 0 1920 1080">
          <text
            x="960"
            y={BASE_Y}
            fontFamily={FONT_STACK}
            fontSize={FS}
            fontWeight={900}
            letterSpacing={-14}
            textAnchor="middle"
            fill="none"
            stroke="#ffffff"
            strokeWidth={2}
          >
            {word}
          </text>
        </svg>
      </div>

      {/* Fullscreen takeover layer once stem covers viewport */}
      {cover > 0 ? <div style={{ position: 'absolute', inset: 0, opacity: cover }}>{liveLayer}</div> : null}

      {/* Eyebrow brand lockup */}
      <div
        style={{
          position: 'absolute',
          top: 198,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 18,
          opacity: eyebrowP * out,
        }}
      >
        <Img
          src={staticFile('brand/verse-logo.svg')}
          style={{ width: 52, height: 52, borderRadius: 14, boxShadow: '0 8px 24px rgba(0,0,0,0.45)' }}
        />
        <span
          style={{
            fontFamily: TOKENS.fontMono,
            fontSize: 34,
            fontWeight: 600,
            color: ink,
            letterSpacing: `${(0.14 + (1 - eyebrowP) * 0.22).toFixed(3)}em`,
          }}
        >
          {eyebrow}
        </span>
      </div>

      {/* Subtitle */}
      <div
        style={{
          position: 'absolute',
          top: BASE_Y + 94,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontFamily: TOKENS.fontSans,
          fontSize: 44,
          fontWeight: 500,
          letterSpacing: '-0.015em',
          color: TOKENS.inkMuted,
          opacity: subP * out,
          transform: `translateY(${((1 - subP) * 16).toFixed(1)}px)`,
        }}
      >
        {subtitle.split(',')[0]},{' '}
        <span style={{ color: ink, fontWeight: 650 }}>
          {subtitle.split(',').slice(1).join(',').trim()}
        </span>
      </div>
    </AbsoluteFill>
  );
};
