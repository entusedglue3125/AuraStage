/**
 * GlyphsMode — Neon monochrome kinetic lyrics with inline semantic pictograms,
 * dynamic center-anchored horizontal reflow with 1D directional motion blur,
 * and right-to-left inverted highlight box sweeps.
 */
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  AudioSpectrum,
  AuraStageMotionSettings,
  ColorPalette,
  LyricLine,
  LyricWord,
} from '../../types/aurastage';
import { resolveActiveLine, VISUAL_LEAD_IN_MS } from '../../services/lyricMatch';
import {
  assignPhraseGlyphs,
  computeGlyphFitScale,
  computeRowMotion,
  computeRowVerticalOffsets,
  easeOutCubic,
  getGlyphPhraseWindow,
  resolveGlyphNeonColor,
  selectHighlightWordIndices,
  splitPhraseIntoRows,
  type GlyphIconId,
} from '../../services/glyphsModel';
import { clampTextScalePct } from '../../services/typography';
import { clamp01 } from '../../services/wordMotion';
import { GlyphIcon } from './glyphIcons';

interface GlyphsModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  trackTitle?: string;
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

interface ExitingToken {
  key: string;
  text: string;
  iconId: GlyphIconId | null;
  xPx: number;
  rowY: number;
  highlighted: boolean;
}

interface ExitingSnapshot {
  key: string;
  tokens: ExitingToken[];
  fitScale: number;
  rowPitchPx: number;
  tint: string;
  invertedInk: string;
  glowHex: string;
}

const FONT_SIZE_CSS = 'clamp(2.25rem, 5.2vw, 4.35rem)';

export const GlyphsMode: React.FC<GlyphsModeProps> = ({
  lines,
  currentTimeMs,
  trackTitle = '',
  settings,
  palette,
  spectrum,
}) => {
  const uid = useId().replace(/:/g, '');
  const hostRef = useRef<HTMLDivElement | null>(null);
  const measureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [containerWidth, setContainerWidth] = useState<number>(960);
  const [measured, setMeasured] = useState<{
    key: string;
    widths: number[];
    fontSizePx: number;
  }>({ key: '', widths: [], fontSizePx: 58 });

  const reduceMotion = Boolean(settings.reduceMotion);
  const lightBg = settings.background === 'white';
  const outerTextScale = clampTextScalePct(settings.textScalePct) / 100;
  const { tint, invertedInk, glowHex } = useMemo(
    () => resolveGlyphNeonColor(palette, lightBg),
    [palette, lightBg],
  );

  // Measure unscaled container width cleanly for responsive fitting
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(prev => (Math.abs(prev - w) > 2 ? w : prev));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs],
  );

  // Match resolveActiveLine's exact continuous timestamp (including demo wrap-around)
  const effectiveTimeMs = useMemo(() => {
    if (!lines || lines.length === 0) return Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;
    const lastLine = lines[lines.length - 1];
    const lastWord = lastLine.words[lastLine.words.length - 1];
    const lastEndMs = lastWord ? lastWord.end_ms : lastLine.timestamp_ms + 4000;
    let tMs = Math.max(0, currentTimeMs) + VISUAL_LEAD_IN_MS;
    if (lastEndMs < 20000 && tMs > lastEndMs + 1500) {
      tMs = tMs % (lastEndMs + 1200);
    }
    return tMs;
  }, [lines, currentTimeMs]);

  const phraseData = useMemo(() => {
    if (!activeInfo) return null;
    const win = getGlyphPhraseWindow(activeInfo.cleanWords, activeInfo.cleanActiveIdx, 8);
    const words = win.windowWords;
    const rows = splitPhraseIntoRows(words);
    const icons = assignPhraseGlyphs(words, 3);
    const highlighted = selectHighlightWordIndices(words, activeInfo.lineIdx, trackTitle);
    const key = `${activeInfo.lineIdx}-${win.windowIndex}-${words.map(w => w.text).join('_')}`;
    return {
      key,
      words,
      rows,
      icons,
      highlighted,
      lineIdx: activeInfo.lineIdx,
    };
  }, [activeInfo?.lineIdx, activeInfo?.cleanWords, activeInfo?.cleanActiveIdx, trackTitle]);

  // Measure actual UNTRANSFORMED layout widths (`offsetWidth`) so parent CSS
  // `transform: scale(...)` (e.g. textScalePct = 160%) never inflates word spacing!
  useLayoutEffect(() => {
    if (!phraseData) return;
    const n = phraseData.words.length;
    const widths: number[] = new Array(n);
    let detectedFont = 58;
    for (let i = 0; i < n; i++) {
      const el = measureRefs.current[i];
      if (el) {
        const w = el.offsetWidth;
        widths[i] = Math.max(12, w);
        if (i === 0) {
          const fs = parseFloat(window.getComputedStyle(el).fontSize);
          if (Number.isFinite(fs) && fs > 8) detectedFont = fs;
        }
      } else {
        widths[i] = phraseData.words[i].text.length * 30 + (phraseData.icons[i] ? 58 : 0);
      }
    }
    setMeasured({ key: phraseData.key, widths, fontSizePx: detectedFont });
  }, [phraseData?.key, containerWidth, settings.fontFamily]);

  // Compute unscaled token widths (instant estimate fallback on frame 0)
  const tokenWidths = useMemo(() => {
    if (!phraseData) return [];
    if (measured.key === phraseData.key && measured.widths.length === phraseData.words.length) {
      return measured.widths;
    }
    const fs = measured.fontSizePx || 58;
    return phraseData.words.map((w, idx) =>
      Math.max(24, w.text.length * fs * 0.54 + (phraseData.icons[idx] ? fs * 1.14 : 0) + fs * 0.28),
    );
  }, [phraseData, measured]);

  const gapPx = Math.max(8, (measured.fontSizePx || 58) * 0.24);
  const rowPitchPx = (measured.fontSizePx || 58) * 1.32;

  // Compute safe fit scale accounting for LyricsStage's outer textScalePct transform
  const fitScale = useMemo(() => {
    if (!phraseData || tokenWidths.length === 0) return 1;
    let maxRowWidth = 0;
    for (const row of phraseData.rows) {
      let sum = 0;
      for (let j = 0; j < row.words.length; j++) {
        sum += tokenWidths[row.startIndex + j] ?? 80;
      }
      sum += Math.max(0, row.words.length - 1) * gapPx;
      if (sum > maxRowWidth) maxRowWidth = sum;
    }
    return computeGlyphFitScale(maxRowWidth, containerWidth, outerTextScale);
  }, [phraseData, tokenWidths, gapPx, containerWidth, outerTextScale]);

  // Solve continuous per-row motion frames
  const rowMotions = useMemo(() => {
    if (!phraseData) return [];
    return phraseData.rows.map(row => {
      const rowWidths = row.words.map((_, j) => tokenWidths[row.startIndex + j] ?? 80);
      const localHighlight = new Set<number>();
      for (let j = 0; j < row.words.length; j++) {
        if (phraseData.highlighted.has(row.startIndex + j)) {
          localHighlight.add(j);
        }
      }
      return computeRowMotion({
        words: row.words,
        widths: rowWidths,
        gapPx,
        tMs: effectiveTimeMs,
        highlightedLocalIndices: localHighlight,
        reduceMotion,
      });
    });
  }, [phraseData, tokenWidths, gapPx, effectiveTimeMs, reduceMotion]);

  // Row vertical offsets: Row 1 always stays full `rowPitchPx` below Row 0 (zero overlap!)
  const hasTwoRows = (phraseData?.rows.length ?? 0) > 1;
  const row1FirstStart = hasTwoRows
    ? (phraseData!.rows[1].words[0]?.start_ms ?? Number.POSITIVE_INFINITY)
    : Number.POSITIVE_INFINITY;
  const row1Presence = hasTwoRows
    ? easeOutCubic(clamp01((effectiveTimeMs - row1FirstStart) / (reduceMotion ? 110 : 210)))
    : 0;
  const rowYOffsets = computeRowVerticalOffsets(
    phraseData?.rows.length ?? 0,
    rowPitchPx,
    row1Presence,
  );

  // Capture exact live token geometry for zero-jump, fast dissolve-out when phrase changes
  const [exiting, setExiting] = useState<ExitingSnapshot | null>(null);
  const lastLiveSnapshotRef = useRef<ExitingSnapshot | null>(null);
  const prevPhraseKeyRef = useRef<string>('');
  const exitTimerRef = useRef<number | null>(null);

  const currentPhraseKey = phraseData?.key ?? '';

  // Trigger crisp 135ms dissolve ONLY when transitioning to a different phrase
  useEffect(() => {
    const prevKey = prevPhraseKeyRef.current;
    if (prevKey && prevKey !== currentPhraseKey && lastLiveSnapshotRef.current) {
      const snap = lastLiveSnapshotRef.current;
      if (snap.tokens.length > 0) {
        setExiting(snap);
        if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = window.setTimeout(() => {
          exitTimerRef.current = null;
          setExiting(null);
        }, reduceMotion ? 90 : 140);
      }
    }
    prevPhraseKeyRef.current = currentPhraseKey;
  }, [currentPhraseKey, reduceMotion]);

  // Keep latest exact visible-token coordinates synced for the next line transition
  if (phraseData && rowMotions.length === phraseData.rows.length) {
    const visibleTokens: ExitingToken[] = [];
    for (let rIdx = 0; rIdx < phraseData.rows.length; rIdx++) {
      const row = phraseData.rows[rIdx];
      const rm = rowMotions[rIdx];
      const ry = rowYOffsets[rIdx] ?? 0;
      for (let j = 0; j < row.words.length; j++) {
        const frame = rm.frames[j];
        if (!frame || !frame.visible) continue;
        const globalIdx = row.startIndex + j;
        visibleTokens.push({
          key: `${phraseData.key}-${globalIdx}`,
          text: row.words[j].text,
          iconId: phraseData.icons[globalIdx],
          xPx: frame.xPx,
          rowY: ry,
          highlighted: frame.highlightWipe > 0.5,
        });
      }
    }
    if (visibleTokens.length > 0) {
      lastLiveSnapshotRef.current = {
        key: phraseData.key,
        tokens: visibleTokens,
        fitScale,
        rowPitchPx,
        tint,
        invertedInk,
        glowHex,
      };
    }
  }

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  if (!activeInfo || !phraseData) {
    return (
      <div
        ref={hostRef}
        className="relative flex items-center justify-center w-full h-full select-none pointer-events-none"
      >
        <div
          className="animate-note-float"
          style={{
            color: tint,
            fontSize: 'clamp(2.2rem, 5vw, 3.6rem)',
            filter: `drop-shadow(0 0 22px ${glowHex}88)`,
          }}
        >
          <GlyphIcon id="music" />
        </div>
      </div>
    );
  }

  // Determine peak directional X blur values for the two shared 1D SVG filters
  let maxGlideBlur = 0;
  let maxEnterBlur = 0;
  for (const rm of rowMotions) {
    if (rm.rowGlideBlurX > maxGlideBlur) maxGlideBlur = rm.rowGlideBlurX;
    if (rm.newestIdx >= 0) {
      const f = rm.frames[rm.newestIdx];
      if (f && f.blurXPx > maxEnterBlur) maxEnterBlur = f.blurXPx;
    }
  }
  const qGlideBlur = Math.round(maxGlideBlur * 2) / 2;
  const qEnterBlur = Math.round(maxEnterBlur * 2) / 2;
  const glideFilterId = `glyph-glide-${uid}`;
  const enterFilterId = `glyph-enter-${uid}`;

  const bassPulse = reduceMotion ? 0 : (spectrum.bass || 0);
  const textGlowShadow = lightBg
    ? `0 2px 14px ${glowHex}33`
    : `0 0 18px ${glowHex}88, 0 0 42px ${glowHex}3D, 0 2px 14px rgba(0, 0, 0, 0.72)`;
  const iconGlowFilter = lightBg
    ? `drop-shadow(0 2px 8px ${glowHex}44)`
    : `drop-shadow(0 0 10px ${glowHex}99) drop-shadow(0 0 24px ${glowHex}44)`;

  const renderTokenBody = (
    word: LyricWord,
    iconId: GlyphIconId | null,
    highlightWipe: number,
    isGhost = false,
  ) => (
    <span className="inline-flex items-center whitespace-nowrap" style={{ gap: '0.18em' }}>
      {iconId && (
        <GlyphIcon
          id={iconId}
          style={{
            color: tint,
            filter: isGhost ? undefined : iconGlowFilter,
            transform: 'translateY(-0.02em)',
          }}
        />
      )}
      <span
        className="relative inline-block"
        style={{
          padding: '0.03em 0.14em',
          color: tint,
          textShadow: isGhost ? 'none' : textGlowShadow,
        }}
      >
        <span>{word.text}</span>
        {!isGhost && highlightWipe > 0.015 && (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center whitespace-nowrap"
            style={{
              backgroundColor: tint,
              color: invertedInk,
              borderRadius: '0.06em',
              textShadow: 'none',
              boxShadow: lightBg
                ? `0 6px 20px ${glowHex}44`
                : `0 0 24px ${glowHex}88, 0 0 48px ${glowHex}33`,
              clipPath: `inset(0 0 0 ${((1 - highlightWipe) * 100).toFixed(2)}%)`,
              WebkitClipPath: `inset(0 0 0 ${((1 - highlightWipe) * 100).toFixed(2)}%)`,
            }}
          >
            {word.text}
          </span>
        )}
      </span>
    </span>
  );

  // Brief crossfade hold so incoming line's word 0 never collides with the fading outgoing line
  const firstWordElapsed = effectiveTimeMs - (phraseData.words[0]?.start_ms ?? 0);
  const incomingLineGate = exiting && !reduceMotion
    ? clamp01((firstWordElapsed - 45) / 95)
    : 1;

  return (
    <div
      ref={hostRef}
      className="relative flex items-center justify-center w-full h-full px-6 select-none pointer-events-none overflow-hidden"
      style={{ zIndex: 10 }}
    >
      {/* 1D Horizontal Directional Motion Blur SVG Filters (0 vertical blur, inactive at rest) */}
      {!reduceMotion && (qGlideBlur > 0.35 || qEnterBlur > 0.35) && (
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          style={{ position: 'absolute', pointerEvents: 'none' }}
        >
          <defs>
            {qGlideBlur > 0.35 && (
              <filter id={glideFilterId} x="-25%" y="-10%" width="150%" height="120%">
                <feGaussianBlur in="SourceGraphic" stdDeviation={`${qGlideBlur} 0`} />
              </filter>
            )}
            {qEnterBlur > 0.35 && (
              <filter id={enterFilterId} x="-30%" y="-10%" width="160%" height="120%">
                <feGaussianBlur in="SourceGraphic" stdDeviation={`${qEnterBlur} 0`} />
              </filter>
            )}
          </defs>
        </svg>
      )}

      {/* Subtle audio-reactive radial phosphor bloom behind active lyric */}
      {!lightBg && (
        <div
          aria-hidden="true"
          className="absolute pointer-events-none rounded-full"
          style={{
            width: 'min(78vw, 680px)',
            height: 'min(42vh, 280px)',
            background: `radial-gradient(ellipse at 50% 50%, ${glowHex}22 0%, ${glowHex}08 48%, transparent 74%)`,
            transform: `scale(${(1 + bassPulse * 0.08).toFixed(4)}) translateZ(0)`,
            willChange: 'transform',
          }}
        />
      )}

      {/* Hidden off-flow token width measurement layer (exact same typography, measured via offsetWidth) */}
      <div
        aria-hidden="true"
        className="absolute top-0 left-0 opacity-0 pointer-events-none whitespace-nowrap font-bold tracking-[-0.028em] leading-[1.16]"
        style={{ fontSize: FONT_SIZE_CSS, visibility: 'hidden' }}
      >
        {phraseData.words.map((w, idx) => (
          <span
            key={idx}
            ref={el => {
              measureRefs.current[idx] = el;
            }}
            className="inline-flex items-center whitespace-nowrap"
            style={{ gap: '0.18em' }}
          >
            {phraseData.icons[idx] && <GlyphIcon id={phraseData.icons[idx]!} />}
            <span className="inline-block" style={{ padding: '0.03em 0.14em' }}>
              {w.text}
            </span>
          </span>
        ))}
      </div>

      {/* Outgoing phrase dissolve-out layer (uses exact pre-exit coordinates — zero jump!) */}
      {exiting && (
        <div
          key={`exit-${exiting.key}`}
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center pointer-events-none animate-glyph-exit"
        >
          <div
            className="relative flex items-center justify-center w-full"
            style={{
              height: `${(exiting.rowPitchPx * 2.4).toFixed(0)}px`,
              fontSize: FONT_SIZE_CSS,
              fontWeight: 700,
              letterSpacing: '-0.028em',
              lineHeight: 1.16,
              transform: `scale(${exiting.fitScale.toFixed(4)}) translateZ(0)`,
              transformOrigin: 'center center',
            }}
          >
            {exiting.tokens.map(tok => (
              <div
                key={tok.key}
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `translate3d(${tok.xPx.toFixed(2)}px, calc(-50% + ${tok.rowY.toFixed(2)}px), 0)`,
                }}
              >
                <span className="inline-flex items-center whitespace-nowrap" style={{ gap: '0.18em' }}>
                  {tok.iconId && <GlyphIcon id={tok.iconId} style={{ color: exiting.tint }} />}
                  <span
                    className="inline-block"
                    style={{
                      padding: '0.03em 0.14em',
                      borderRadius: '0.06em',
                      backgroundColor: tok.highlighted ? exiting.tint : 'transparent',
                      color: tok.highlighted ? exiting.invertedInk : exiting.tint,
                    }}
                  >
                    {tok.text}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active kinetic centered lyric rows */}
      <div
        className="relative flex items-center justify-center w-full"
        style={{
          height: `${(rowPitchPx * 2.4).toFixed(0)}px`,
          fontSize: FONT_SIZE_CSS,
          fontWeight: 700,
          letterSpacing: '-0.028em',
          lineHeight: 1.16,
          opacity: incomingLineGate,
          transform: `scale(${(fitScale * (1 + bassPulse * 0.012)).toFixed(4)}) translateZ(0)`,
          transformOrigin: 'center center',
          willChange: 'transform, opacity',
        }}
      >
        {phraseData.rows.map((row, rIdx) => {
          const motion = rowMotions[rIdx];
          const rowY = rowYOffsets[rIdx] ?? 0;

          return (
            <div
              key={`${phraseData.key}-row-${rIdx}`}
              className="absolute left-1/2 top-1/2"
              style={{
                transform: `translate3d(0, ${rowY.toFixed(2)}px, 0)`,
                willChange: 'transform',
              }}
            >
              {row.words.map((word, j) => {
                const frame = motion.frames[j];
                if (!frame || !frame.visible) return null;

                const globalIdx = row.startIndex + j;
                const iconId = phraseData.icons[globalIdx];
                const isNewest = j === motion.newestIdx;
                const useEnterFilter = !reduceMotion && isNewest && qEnterBlur > 0.35 && frame.blurXPx > 0.35;
                const useGlideFilter = !reduceMotion && !isNewest && qGlideBlur > 0.35 && frame.blurXPx > 0.35;
                const activeFilter = useEnterFilter
                  ? `url(#${enterFilterId})`
                  : useGlideFilter
                    ? `url(#${glideFilterId})`
                    : undefined;

                return (
                  <React.Fragment key={`${phraseData.key}-w-${globalIdx}`}>
                    {/* Trailing horizontal motion-smear echo during fast leftward glide */}
                    {!reduceMotion && frame.ghostOpacity > 0.03 && (
                      <div
                        aria-hidden="true"
                        className="absolute left-0 top-0"
                        style={{
                          transform: `translate3d(${(frame.xPx + frame.ghostOffsetX).toFixed(2)}px, calc(-50% + ${frame.yPx.toFixed(2)}px), 0) scale(${(frame.scaleX * 1.02).toFixed(4)}, ${frame.scaleY.toFixed(4)})`,
                          transformOrigin: 'left center',
                          opacity: frame.ghostOpacity * frame.opacity,
                          filter: activeFilter,
                          pointerEvents: 'none',
                        }}
                      >
                        {renderTokenBody(word, iconId, 0, true)}
                      </div>
                    )}

                    {/* Primary crisp kinetic word + inline semantic glyph */}
                    <div
                      className="absolute left-0 top-0"
                      style={{
                        transform: `translate3d(${frame.xPx.toFixed(2)}px, calc(-50% + ${frame.yPx.toFixed(2)}px), 0) rotate(${frame.rotateDeg.toFixed(2)}deg) scale(${frame.scaleX.toFixed(4)}, ${frame.scaleY.toFixed(4)})`,
                        transformOrigin: 'left center',
                        opacity: frame.opacity,
                        filter: activeFilter,
                        willChange: 'transform, opacity',
                      }}
                    >
                      {renderTokenBody(word, iconId, frame.highlightWipe, false)}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
