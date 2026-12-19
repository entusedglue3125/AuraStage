/**
 * VisualMode — Verci-inspired "Visual" style with Morphing Highlight Pill.
 *
 * Uses uniform GPU base glyph sizing, keyed word continuity (Past -> Active -> Future),
 * matched crisp lucide imagery, and a spring-morphed tilted highlight card that
 * smoothly travels from word to word.
 */
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Building2,
  Car,
  Clock,
  Cloud,
  Coins,
  Compass,
  Crown,
  Droplets,
  Eye,
  Feather,
  Flame,
  Footprints,
  Gem,
  Ghost,
  Guitar,
  Hand,
  Headphones,
  Heart,
  Hourglass,
  MapPin,
  Mic,
  Moon,
  Music,
  Palette,
  Phone,
  Plane,
  Radio,
  Shield,
  Smile,
  Sparkles,
  Sun,
  Trees,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import type { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';
import { useMorphingPillRef } from '../../services/motionRuntime';
import { computeWordTransitionTargets, type RectBounds } from '../../services/springEngine';
import { getContrastingInk } from '../../services/typography';

interface VisualModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

const ICON_RULES: [RegExp, (p: { style: React.CSSProperties; strokeWidth: number }) => React.ReactNode][] = [
  [/wait|slow|hold|stay|still|forever|patient/, p => <Hourglass {...p} />],
  [/minute|second|hour|time|clock|tick|moment|today|tonight|sunday|monday|day/, p => <Clock {...p} />],
  [/harley|bike|motor|wheel|pedal/, p => <Bike {...p} />],
  [/ride|ridin|drive|driv|car|highway|cruise|speed|fast|rev|engine|lane/, p => <Car {...p} />],
  [/hawaii|island|palm|tropic|jungle|forest|tree|leaf|wood/, p => <Trees {...p} />],
  [/ocean|sea|wave|salty|shore|beach|tide|swim|surf|river|lake|water/, p => <Waves {...p} />],
  [/hair|wind|air|breeze|breath|sigh|blow/, p => <Wind {...p} />],
  [/finger|hand|touch|palm|reach|grab|catch/, p => <Hand {...p} />],
  [/heart|love|baby|darling|kiss|romance|soul|sweet|honey/, p => <Heart {...p} />],
  [/fire|burn|flame|hot|heat|blaze|hell|smoke|lit/, p => <Flame {...p} />],
  [/rain|tear|cry|drip|drop|blood|pour|wet/, p => <Droplets {...p} />],
  [/moon|night|midnight|dark|sleep|dream|late/, p => <Moon {...p} />],
  [/sun|morning|light|bright|glow|dawn|gold|summer|warm/, p => <Sun {...p} />],
  [/star|sky|heaven|magic|spark|pink|purple|color|vibe|real|shine|high/, p => <Sparkles {...p} />],
  [/paint|hue|neon|pastel|art/, p => <Palette {...p} />],
  [/music|song|sing|sang|dance|beat|rhythm|tune|melody|hum/, p => <Music {...p} />],
  [/voice|mic|loud|shout|scream|speak|tell|whisper/, p => <Mic {...p} />],
  [/guitar|chord|rock|band/, p => <Guitar {...p} />],
  [/listen|ear|sound|headphone/, p => <Headphones {...p} />],
  [/radio|stereo|wave/, p => <Radio {...p} />],
  [/eye|see|seen|look|watch|blind|sight|view|stare/, p => <Eye {...p} />],
  [/fly|wing|bird|angel|float|air/, p => <Feather {...p} />],
  [/plane|jet|trip|travel|escape|town|away|go/, p => <Plane {...p} />],
  [/walk|run|step|feet|foot|road|path|follow|chase/, p => <Footprints {...p} />],
  [/city|home|house|street|building|room|door|hotel/, p => <Building2 {...p} />],
  [/money|cash|rich|pay|buy|dollar|price|million/, p => <Coins {...p} />],
  [/jewel|diamond|ring|gem|crystal|glass|ice/, p => <Gem {...p} />],
  [/king|queen|royal|crown|majesty|prince/, p => <Crown {...p} />],
  [/cloud|storm|weather|fog|mist|fade|gray/, p => <Cloud {...p} />],
  [/flash|thunder|lightning|shock|power|energy|electric|wild/, p => <Zap {...p} />],
  [/call|phone|ring|text|message/, p => <Phone {...p} />],
  [/ghost|shadow|spirit|dead|gone|disappear/, p => <Ghost {...p} />],
  [/lost|north|south|find|compass|explore|world/, p => <Compass {...p} />],
  [/where|here|there|place|map|pin|spot/, p => <MapPin {...p} />],
  [/smile|happy|good|laugh|joy|fun/, p => <Smile {...p} />],
  [/safe|save|guard|protect|strong|shield/, p => <Shield {...p} />],
];

function getWordIcon(rawWord: string, color: string, sizePx: number): React.ReactNode | null {
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!w || w.length < 2) return null;

  const props = {
    style: { width: sizePx, height: sizePx, color, flexShrink: 0 },
    strokeWidth: 2.35,
  };

  for (const [pattern, factory] of ICON_RULES) {
    if (pattern.test(w)) {
      return factory(props);
    }
  }
  return null;
}

export const VisualMode: React.FC<VisualModeProps> = ({
  lines,
  currentTimeMs,
  palette,
  spectrum,
}) => {
  const activeInfo = useMemo(
    () => resolveActiveLine(lines, currentTimeMs),
    [lines, currentTimeMs]
  );

  const stackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const [targetPillRect, setTargetPillRect] = useState<RectBounds | null>(null);

  const activeLineIdx = activeInfo?.lineIdx ?? -1;
  const activeWordIdx = activeInfo?.cleanActiveIdx ?? -1;
  const activeWordText = activeInfo?.cleanWords[activeWordIdx]?.text ?? '';

  useLayoutEffect(() => {
    const measure = () => {
      const el = activeWordRef.current;
      const container = stackRef.current;
      if (!el || !container || activeWordIdx < 0) {
        setTargetPillRect(null);
        return;
      }
      let x = 0;
      let y = 0;
      let cur: HTMLElement | null = el;
      while (cur && cur !== container) {
        x += cur.offsetLeft;
        y += cur.offsetTop;
        cur = cur.offsetParent as HTMLElement | null;
      }
      setTargetPillRect({
        x,
        y,
        width: el.offsetWidth,
        height: el.offsetHeight,
      });
    };

    measure();
    const container = stackRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [activeLineIdx, activeWordIdx, activeWordText]);

  const { cleanWords, cleanActiveIdx, lineIdx, wordProgress } = activeInfo ?? {
    cleanWords: [],
    cleanActiveIdx: 0,
    lineIdx: -1,
    wordProgress: 0,
  };
  const accent = palette.accent || '#FF6B2B';
  const activeInk = getContrastingInk(accent);
  const secondary = palette.secondary || '#FFD0B0';
  const activeTargets = computeWordTransitionTargets('active', wordProgress, 0);
  const popScale = activeTargets.scale + (spectrum.bass || 0) * 0.015;
  const activeTilt = -1.4;

  useMorphingPillRef(pillRef, targetPillRect, {
    tiltDeg: activeTilt,
    liveScale: popScale,
  });

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Music className="w-10 h-10 text-white/35" />
      </div>
    );
  }

  const startIdx = Math.max(0, cleanActiveIdx - 2);
  const endIdx = Math.min(cleanWords.length - 1, cleanActiveIdx + 1);
  const visibleWords = cleanWords.slice(startIdx, endIdx + 1);

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none px-6"
      style={{ zIndex: 10 }}
    >
      <div ref={stackRef} className="relative flex flex-col items-center justify-center gap-2">
        {/* Morphing tilted highlight pill gliding across stacked words (GPU FLIP) */}
        <div
          ref={pillRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            opacity: 0,
            transformOrigin: 'center center',
            backgroundColor: accent,
            borderRadius: '6px',
            boxShadow: `0 18px 40px -8px ${accent}88, 0 2px 16px rgba(0,0,0,0.45)`,
            pointerEvents: 'none',
            zIndex: 0,
            willChange: 'transform',
          }}
        />

        {visibleWords.map((word, offset) => {
          const idx = startIdx + offset;
          const isCurrent = idx === cleanActiveIdx;
          const isFuture = idx > cleanActiveIdx;
          const dist = Math.abs(cleanActiveIdx - idx);
          const role = isCurrent ? 'active' : isFuture ? 'future' : 'past';
          const targets = computeWordTransitionTargets(role, wordProgress, dist);

          const tiltDeg = isCurrent ? activeTilt : idx % 2 === 0 ? -0.9 : 0.8;
          const slotScale = isCurrent
            ? 1
            : isFuture
            ? 0.72
            : dist === 1
            ? 0.88
            : 0.72;
          const iconSize = 44;
          const iconColor = isCurrent ? '#FFFFFF' : secondary;
          const icon = getWordIcon(word.text, iconColor, iconSize);

          return (
            <div
              key={`${lineIdx}-w-${idx}`}
              style={{
                zIndex: 10,
                transform: `translate3d(0, ${isFuture ? 10 : 0}px, 0) rotate(${tiltDeg}deg) scale(${slotScale.toFixed(3)})`,
                opacity: isCurrent ? 1 : isFuture ? 0.48 : dist === 1 ? 0.9 : 0.72,
                filter: targets.blurPx > 0.3 ? `blur(${(targets.blurPx * 0.7).toFixed(1)}px)` : 'none',
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
                willChange: 'transform, opacity',
              }}
            >
              <div
                className="flex items-center justify-center gap-4"
                style={{
                  transform: `scale(${(isCurrent ? popScale : 1).toFixed(4)}) translateZ(0)`,
                  willChange: isCurrent ? 'transform' : undefined,
                }}
              >
                <span
                  ref={isCurrent ? activeWordRef : undefined}
                  className="inline-block font-extrabold tracking-[-0.03em] leading-[1.02] px-5 py-1.5"
                  style={{
                    fontSize: 'clamp(3.0rem, 6.8vw, 5.8rem)',
                    color: isCurrent ? activeInk : isFuture ? 'rgba(255,255,255,0.68)' : secondary,
                    textShadow: isCurrent ? 'none' : '0 4px 20px rgba(0,0,0,0.6)',
                    transition: 'color 200ms ease-out',
                  }}
                >
                  {word.text}
                </span>

                {icon && (
                  <div
                    className="flex items-center justify-center"
                    style={{
                      transform: `rotate(${isCurrent ? 6 : -5}deg)`,
                      filter: `drop-shadow(0 4px 16px ${accent}66)`,
                      transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  >
                    {icon}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
