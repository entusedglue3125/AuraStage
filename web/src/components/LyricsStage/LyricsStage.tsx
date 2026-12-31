import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioSpectrum, BackgroundMode, ColorPalette, LyricLine, AuraStageMotionSettings, TrackState } from '../../types/aurastage';
import { clampTextScalePct, resolveFontStack, resolveKineticColors } from '../../services/typography';
import { BigWordsMode } from './BigWordsMode';
import { LensMode } from './LensMode';
import { LinesMode } from './LinesMode';
import { StarsMode } from './StarsMode';
import { TerminalMode } from './TerminalMode';
import { ShipMode } from './ShipMode';
import { VisualMode } from './VisualMode';
import { BranchesMode } from './BranchesMode';
import { WebMode } from './WebMode';
import { ConstellationMode } from './ConstellationMode';
import { BubbleMode } from './BubbleMode';
import { GlyphsMode } from './GlyphsMode';

interface LyricsStageProps {
  lines: LyricLine[];
  currentTimeMs: number;
  track: TrackState;
  settings: AuraStageMotionSettings;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
  onSeek?: (seconds: number) => void;
  fitToContainer?: boolean;
  bottomSafeAreaPx?: number;
  surfaceBackground?: BackgroundMode;
}

export const LyricsStage: React.FC<LyricsStageProps> = React.memo(({
  lines,
  currentTimeMs,
  track,
  settings,
  palette,
  spectrum,
  onSeek,
  fitToContainer = false,
  bottomSafeAreaPx = 0,
  surfaceBackground,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    if (!fitToContainer || typeof ResizeObserver === 'undefined') return;
    const el = stageContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize(prev =>
        prev.w === Math.round(rect.width) && prev.h === Math.round(rect.height)
          ? prev
          : { w: Math.round(rect.width), h: Math.round(rect.height) },
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitToContainer]);
  const effectivePalette = useMemo(
    () =>
      resolveKineticColors({
        style: settings.style,
        palette,
        background: surfaceBackground,
        matchAlbumCover: settings.matchAlbumCover,
        lyricColor: settings.lyricColor,
        highlightColor: settings.highlightColor,
        secondaryColor: settings.secondaryColor,
      }),
    [
      settings.style,
      surfaceBackground,
      palette,
      settings.matchAlbumCover,
      settings.lyricColor,
      settings.highlightColor,
      settings.secondaryColor,
    ],
  );

  const fontStack = useMemo(() => resolveFontStack(settings.fontFamily), [settings.fontFamily]);
  const textScale = clampTextScalePct(settings.textScalePct) / 100;
  const safeBottom = Math.max(0, Math.round(bottomSafeAreaPx || 0));
  const fitScale = useMemo(() => {
    const usableH = Math.max(0, boxSize.h - safeBottom);
    if (!fitToContainer || boxSize.w <= 0 || usableH <= 0) return 1;
    if (boxSize.w >= 860 && usableH >= 460) return 1;
    return Math.max(0.36, Math.min(1, boxSize.w / 860, usableH / 460));
  }, [fitToContainer, boxSize.w, boxSize.h, safeBottom]);
  const combinedScale = textScale * fitScale;
  const virtualSpanPct = fitScale < 0.999 ? `${(100 / fitScale).toFixed(3)}%` : '100%';

  return (
    <div
      ref={stageContainerRef}
      className="relative w-full h-full flex items-center justify-center overflow-hidden"
      style={{
        zIndex: 10,
        fontFamily: fontStack,
        paddingBottom: safeBottom > 0 ? `${safeBottom}px` : undefined,
      }}
    >
      {/* Outer style-transition fade wrapper (animate-node-enter kept separate from scale transform) */}
      <div
        key={settings.style}
        className="w-full h-full flex items-center justify-center animate-node-enter"
      >
        <div
          className="flex items-center justify-center flex-shrink-0"
          style={{
            width: virtualSpanPct,
            height: virtualSpanPct,
            transform: `scale(${combinedScale.toFixed(4)}) translateZ(0)`,
            transformOrigin: 'center center',
            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
      {settings.style === 'big_words' && (
        <BigWordsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          settings={settings}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'lines' && (
        <LinesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
          onSeek={onSeek}
        />
      )}

      {settings.style === 'lens' && (
        <LensMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'stars' && (
        <StarsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'terminal' && (
        <TerminalMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {(settings.style === 'ship' || settings.style === 'flow') && (
        <ShipMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'visual' && (
        <VisualMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'branches' && (
        <BranchesMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'web' && (
        <WebMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'constellation' && (
        <ConstellationMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'bubble' && (
        <BubbleMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          track={track}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}

      {settings.style === 'glyphs' && (
        <GlyphsMode
          lines={lines}
          currentTimeMs={currentTimeMs}
          trackTitle={track.title}
          settings={settings}
          palette={effectivePalette}
          spectrum={spectrum}
        />
      )}
        </div>
      </div>
    </div>
  );
});
