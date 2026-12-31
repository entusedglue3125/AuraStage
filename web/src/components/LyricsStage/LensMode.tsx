/**
 * LensMode — "Fisheye" spherical optical lens.
 *
 * The word wall scrolls continuously: position `f = activeIdx + travel`, where `travel`
 * eases 0→1 over the tail of the active word so the next word is perfectly in place when
 * it starts. Every word's transform/opacity is a pure function of `d = idx - f` (no CSS
 * transitions, no animated blur filters), so motion can never lag behind the vocals.
 */
import React, { useMemo } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';
import { sampleKeys, travelFraction } from '../../services/wordMotion';

interface LensModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

const Y_KEYS = [0, 92, 152, 214] as const;
const SCALE_X_KEYS = [1.04, 0.56, 0.4, 0.3] as const;
const SCALE_Y_KEYS = [1.08, 0.48, 0.34, 0.26] as const;
const ROT_KEYS = [0, 24, 36, 44] as const;
const Z_KEYS = [24, 0, -16, -24] as const;
const OPACITY_PAST_KEYS = [1, 0.84, 0, 0] as const;
const OPACITY_FUTURE_KEYS = [1, 0.74, 0.14, 0] as const;

export const LensMode: React.FC<LensModeProps> = React.memo(({ lines, currentTimeMs, palette }) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const lightBg = isLightCanvas(palette);

  if (!activeInfo) {
    return (
      <div
        className="flex items-center justify-center h-full text-2xl font-light"
        style={{ color: lightBg ? 'rgba(17,17,17,0.45)' : 'rgba(255,255,255,0.45)' }}
      >
        ♪
      </div>
    );
  }

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo;
  const curWord = cleanWords[cleanActiveIdx];
  const dur = curWord ? Math.max(120, curWord.end_ms - curWord.start_ms) : 300;
  const travel = cleanActiveIdx < cleanWords.length - 1 ? travelFraction(wordProgress, dur, 180) : 0;
  const f = cleanActiveIdx + travel;

  const startIdx = Math.max(0, Math.floor(f) - 2);
  const endIdx = Math.min(cleanWords.length - 1, Math.floor(f) + 3);

  const accent = palette.accent || '#EE8A58';
  const secondary = palette.secondary || (lightBg ? '#4B5563' : '#F6BD9A');
  const activeColor = palette.text || (lightBg ? '#111111' : '#FFFFFF');

  const nodes: React.ReactNode[] = [];
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const d = idx - f;
    const absD = Math.abs(d);
    const sign = d < 0 ? -1 : 1;
    const opacity = sampleKeys(d < 0 ? OPACITY_PAST_KEYS : OPACITY_FUTURE_KEYS, absD);
    if (opacity <= 0.01) continue;

    const y = sign * sampleKeys(Y_KEYS, absD);
    const sx = sampleKeys(SCALE_X_KEYS, absD);
    const sy = sampleKeys(SCALE_Y_KEYS, absD);
    const rot = -sign * sampleKeys(ROT_KEYS, absD);
    const z = sampleKeys(Z_KEYS, absD);
    const color =
      absD < 0.5
        ? activeColor
        : d < 0
        ? secondary
        : lightBg
        ? 'rgba(17, 17, 17, 0.65)'
        : 'rgba(255, 255, 255, 0.78)';

    nodes.push(
      <div
        key={`${lineIdx}-w-${idx}`}
        className="text-center font-black tracking-[-0.035em] leading-[0.98] whitespace-nowrap"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          zIndex: 20 - Math.round(absD * 4),
          fontSize: 'clamp(4.2rem, 10.5vw, 8.8rem)',
          color,
          transform: `translate3d(-50%, calc(-50% + ${y.toFixed(2)}px), ${z.toFixed(1)}px) rotateX(${rot.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
          opacity,
          textShadow: lightBg
            ? `0 0 10px ${accent}33, 0 2px 8px rgba(0,0,0,0.12)`
            : `0 0 14px ${accent}66, 0 4px 14px rgba(0,0,0,0.6)`,
          willChange: absD <= 1.2 ? 'transform, opacity' : 'auto',
          backfaceVisibility: 'hidden',
        }}
      >
        {cleanWords[idx].text}
      </div>
    );
  }

  return (
    <div
      className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none"
      style={{ zIndex: 10 }}
    >
      <div
        className="relative flex items-center justify-center w-full h-[360px]"
        style={{ perspective: '480px' }}
      >
        {/* Subtle convex glass glow behind focal center */}
        <div
          className="absolute w-[min(68vw,460px)] h-[min(68vw,460px)] rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 48%, ${accent}30 0%, rgba(255,255,255,0.04) 50%, transparent 74%)`,
          }}
        />
        {nodes}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.lines === next.lines &&
  prev.currentTimeMs === next.currentTimeMs &&
  prev.palette === next.palette
);
