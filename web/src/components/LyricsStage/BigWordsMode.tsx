import React, { useMemo } from 'react';
import type { AudioSpectrum, ColorPalette, LyricLine, AuraStageMotionSettings } from '../../types/aurastage';
import { VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import { isLightCanvas } from '../../services/typography';

interface BigWordsModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}

export const BigWordsMode: React.FC<BigWordsModeProps> = React.memo(({
  lines,
  currentTimeMs,
  settings,
  palette,
  spectrum,
}) => {
  // Find current line and active word state with subtle visual lead-in
  const visualTimeMs = Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;
  const activeInfo = useMemo(() => {
    if (!lines || lines.length === 0) return null;

    const firstLine = lines[0];
    if (visualTimeMs < firstLine.timestamp_ms - 800) {
      return { status: 'intro' as const, nextLine: firstLine };
    }

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const nextLine = lines[lIdx + 1];
      const lineEnd = nextLine ? nextLine.timestamp_ms : line.timestamp_ms + 7000;

      if (visualTimeMs >= line.timestamp_ms && visualTimeMs < lineEnd) {
        const lastWord = line.words[line.words.length - 1];
        const lineVocalsEnd = lastWord ? lastWord.end_ms : line.timestamp_ms + 4000;
        const gapToNext = nextLine ? nextLine.timestamp_ms - visualTimeMs : 99999;

        // Instrumental interlude ONLY for actual breaks (>= 3.8s gap),
        // not for ordinary 1-2s vocal breath pauses between lines!
        if (visualTimeMs > lineVocalsEnd + 1500 && gapToNext > 3800) {
          return {
            status: 'interlude' as const,
            line,
            nextLine,
            lineIdx: lIdx,
          };
        }

        let activeWordIdx = 0;
        for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
          if (visualTimeMs >= line.words[wIdx].start_ms) {
            activeWordIdx = wIdx;
          }
        }
        return { status: 'singing' as const, line, activeWordIdx, lineIdx: lIdx };
      }
    }

    const lastLine = lines[lines.length - 1];
    return {
      status: 'outro' as const,
      line: lastLine,
      activeWordIdx: Math.max(0, lastLine.words.length - 1),
      lineIdx: lines.length - 1,
    };
  }, [lines, visualTimeMs]);

  const lightBg = isLightCanvas(palette);

  if (!activeInfo) {
    return (
      <div
        className="flex items-center justify-center h-full text-2xl font-light transition-opacity duration-500"
        style={{ color: lightBg ? 'rgba(17,17,17,0.4)' : 'rgba(255,255,255,0.4)' }}
      >
        <span>♪</span>
      </div>
    );
  }

  // ── INTRO ────────────────────────────────────────────────────────────────
  if (activeInfo.status === 'intro') {
    const nextText = activeInfo.nextLine?.words.map(w => w.text).join(' ') || '';
    return (
      <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none transition-opacity duration-500">
        <div
          aria-hidden="true"
          className="absolute pointer-events-none rounded-full"
          style={{
            width: 'min(48vw, 340px)',
            height: 'min(36vh, 240px)',
            background: `radial-gradient(ellipse at 50% 50%, ${palette.accent}52 0%, ${palette.accent}1a 46%, transparent 72%)`,
            transform: 'translateZ(0)',
          }}
        />
        <div
          className="aura-word relative text-center font-black tracking-tighter leading-none"
          style={{
            fontSize: 'clamp(3rem, 8vw, 7rem)',
            color: `${palette.accent}cc`,
            textShadow: lightBg ? '0 2px 10px rgba(0,0,0,0.12)' : '0 2px 14px rgba(0,0,0,0.55)',
          }}
        >
          ♪
        </div>
        {nextText && (
          <div className="mt-10 text-center max-w-2xl px-6 transition-opacity duration-500">
            <span
              className="text-xs uppercase tracking-[0.3em] block mb-3 font-light"
              style={{ color: lightBg ? 'rgba(17,17,17,0.5)' : 'rgba(255,255,255,0.5)' }}
            >
              Coming up
            </span>
            <p
              className="text-xl font-medium italic tracking-wide"
              style={{ color: lightBg ? 'rgba(17,17,17,0.68)' : 'rgba(255,255,255,0.6)' }}
            >
              {nextText}
            </p>
          </div>
        )}
      </div>
    );
  }

  // ── INTERLUDE ────────────────────────────────────────────────────────────
  if (activeInfo.status === 'interlude') {
    const nextText = activeInfo.nextLine?.words.map(w => w.text).join(' ') || '';
    return (
      <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none transition-opacity duration-500">
        <div
          aria-hidden="true"
          className="absolute pointer-events-none rounded-full"
          style={{
            width: 'min(52vw, 380px)',
            height: 'min(38vh, 260px)',
            background: `radial-gradient(ellipse at 50% 50%, ${palette.accent}5a 0%, ${palette.dominant}26 48%, transparent 72%)`,
            transform: 'translateZ(0)',
          }}
        />
        <div
          className="aura-word relative text-center font-black tracking-tighter leading-none"
          style={{
            fontSize: 'clamp(3.5rem, 9vw, 8rem)',
            color: palette.accent,
            textShadow: lightBg ? '0 2px 10px rgba(0,0,0,0.12)' : '0 2px 14px rgba(0,0,0,0.55)',
          }}
        >
          ♪
        </div>
        {nextText && (
          <div className="absolute bottom-16 text-center max-w-3xl px-6 transition-opacity duration-500">
            <p
              className="text-xs font-light tracking-[0.3em] uppercase mb-2"
              style={{ color: lightBg ? 'rgba(17,17,17,0.45)' : 'rgba(255,255,255,0.3)' }}
            >
              Next
            </p>
            <p
              className="text-xl font-medium tracking-wide"
              style={{ color: lightBg ? 'rgba(17,17,17,0.68)' : 'rgba(255,255,255,0.5)' }}
            >
              {nextText}
            </p>
          </div>
        )}
      </div>
    );
  }

  // ── SINGING ──────────────────────────────────────────────────────────────
  const { line, activeWordIdx } = activeInfo;
  const activeWord = line.words[activeWordIdx] || line.words[0];
  const nextWord = line.words[activeWordIdx + 1];

  // Deterministic per-word scatter/lean via stable hash
  const wordHash = hashString(activeWord.text);
  const normHash1 = ((wordHash & 0xffff) / 0xffff) * 2 - 1;
  const normHash2 = (((wordHash >> 16) & 0xffff) / 0xffff) * 2 - 1;

  const scatterFactor = settings.scatter / 100;
  const leanFactor = settings.lean / 100;

  const offsetX = normHash1 * scatterFactor * 100;
  const offsetY = normHash2 * scatterFactor * 45;
  const rotationDeg = normHash1 * leanFactor * 12;

  // Within-word progress for subtle fluid spring pop at onset
  const wordDuration = Math.max(140, activeWord.end_ms - activeWord.start_ms);
  const timeSinceStart = visualTimeMs - activeWord.start_ms;
  const progressInWord = Math.max(0, Math.min(1, timeSinceStart / wordDuration));

  // Smooth continuous pop curve (1.0 -> ~1.048 -> 1.0) without piecewise kinks
  const springPop = 1.0 + Math.sin(Math.pow(progressInWord, 0.72) * Math.PI) * 0.048;

  const bass = spectrum.bass || 0;
  const beatScale = springPop + bass * 0.018;
  const glowScale = 0.94 + bass * 0.16 + (springPop - 1) * 1.4;
  const glowOpacity = Math.min(1, 0.72 + bass * 0.28);

  return (
    <div className="relative flex flex-col items-center justify-center w-full h-full px-8 select-none pointer-events-none">

      {/* ── Outer Gliding Motion Wrapper ───────────────────────────────── */}
      {/* Decoupled layers:
          Outer layer smoothly interpolates scatter translation & tilt when
          the word changes using fluid cubic-bezier easing (260ms).
          NO unmounting, NO opacity drops, NO dark flash! */}
      <div
        className="aura-word relative flex flex-col items-center justify-center"
        style={{
          transform: `translate3d(${offsetX}px, ${offsetY}px, 0) rotate(${rotationDeg}deg)`,
          transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* GPU-composited radial glow backdrop (zero per-frame text-shadow rasterization) */}
        <div
          aria-hidden="true"
          className="absolute pointer-events-none rounded-full"
          style={{
            width: 'min(74vw, 620px)',
            height: 'min(44vh, 320px)',
            background: `radial-gradient(ellipse at 50% 50%, ${palette.accent}5c 0%, ${palette.accent}20 44%, transparent 72%)`,
            opacity: glowOpacity,
            transform: `scale(${glowScale.toFixed(4)}) translateZ(0)`,
            willChange: 'transform, opacity',
          }}
        />

        {/* ── Inner Audio-Reactive Core ───────────────────────────────── */}
        {/* Directly driven by 60fps rAF with ZERO CSS transition fighting */}
        <div
          className="relative text-center font-black tracking-tighter leading-none"
          style={{
            fontSize: 'clamp(4.5rem, 14vw, 13rem)',
            color: palette.text,
            transform: `scale(${beatScale.toFixed(4)}) translateZ(0)`,
            willChange: 'transform',
            textShadow: lightBg ? '0 2px 10px rgba(0,0,0,0.12)' : '0 2px 14px rgba(0,0,0,0.55)',
            transition: 'color 180ms ease',
          }}
        >
          {activeWord.text}
        </div>
      </div>

      {/* ── Next Word Preview (Soft, continuous) ──────────────────────── */}
      {nextWord && (
        <div
          className="aura-word mt-7 font-semibold tracking-tight pointer-events-none"
          style={{
            fontSize: 'clamp(1.5rem, 3.5vw, 3rem)',
            color: `${palette.text}45`,
            transform: `translate3d(${offsetX * 0.25}px, 0, 0)`,
            transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms ease',
          }}
        >
          {nextWord.text}
        </div>
      )}

      {/* ── Full Line Subtitle ────────────────────────────────────────── */}
      <div className="absolute bottom-14 text-center max-w-3xl px-6 pointer-events-none">
        <p className="font-semibold tracking-[0.08em] uppercase text-sm">
          {line.words.map((w, idx) => {
            const isCurrent = idx === activeWordIdx;
            const isPast = idx < activeWordIdx;
            return (
              <span
                key={idx}
                className="inline-block mx-1.5"
                style={{
                  color: isCurrent
                    ? palette.accent
                    : isPast
                    ? lightBg ? 'rgba(17,17,17,0.34)' : 'rgba(255,255,255,0.22)'
                    : lightBg ? 'rgba(17,17,17,0.62)' : 'rgba(255,255,255,0.45)',
                  transition: 'color 140ms ease',
                  textShadow: isCurrent ? (lightBg ? `0 0 10px ${palette.accent}55` : `0 0 14px ${palette.accent}bb`) : 'none',
                }}
              >
                {w.text}
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
});
