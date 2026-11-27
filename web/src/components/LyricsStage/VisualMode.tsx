/**
 * VisualMode — Verci-inspired "Visual" style.
 *
 * "A centred stack, with an icon for every word that has one."
 * Features Verci's tilted inverted pill/block behind the sung word alongside
 * crisp semantic icons matched to common lyric imagery.
 */
import React, { useMemo } from 'react';
import {
  Building2,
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
  Heart,
  Hourglass,
  Moon,
  Music,
  Phone,
  Shield,
  Sparkles,
  Sun,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

interface VisualModeProps {
  lines: LyricLine[];
  currentTimeMs: number;
  palette: ColorPalette;
  spectrum: AudioSpectrum;
}

function getWordIcon(rawWord: string, color: string, sizePx: number): React.ReactNode | null {
  const w = rawWord.toLowerCase().replace(/[^a-z']/g, '');
  if (!w) return null;

  const props = {
    style: { width: sizePx, height: sizePx, color, flexShrink: 0 },
    strokeWidth: 2.4,
  };

  if (/^(wait|waits|waiting|slow|hold|stay|still|forever|long)$/.test(w)) return <Hourglass {...props} />;
  if (/^(minute|minutes|second|seconds|hour|hours|time|clock|tick|moment|today|now|tonight)$/.test(w)) return <Clock {...props} />;
  if (/^(heart|hearts|love|loved|loving|kiss|kisses|feel|soul|darling|baby)$/.test(w)) return <Heart {...props} />;
  if (/^(fire|burn|burns|burning|flame|flames|hot|heat|blaze|hell|smoke)$/.test(w)) return <Flame {...props} />;
  if (/^(water|rain|tears|tear|cry|crying|drip|drop|blood|pour)$/.test(w)) return <Droplets {...props} />;
  if (/^(ocean|sea|waves|wave|river|swim|drown|deep|tide|shore)$/.test(w)) return <Waves {...props} />;
  if (/^(moon|night|nights|midnight|dark|darkness|sleep|dream|dreams)$/.test(w)) return <Moon {...props} />;
  if (/^(sun|morning|day|light|bright|shine|shining|glow|gold|golden|dawn)$/.test(w)) return <Sun {...props} />;
  if (/^(star|stars|sky|skies|heaven|magic|spark|sparkle|shine|universe|space)$/.test(w)) return <Sparkles {...props} />;
  if (/^(music|song|sing|singing|sang|dance|dancing|beat|rhythm|sound|voice|loud)$/.test(w)) return <Music {...props} />;
  if (/^(wind|air|breathe|breath|blow|breeze|sigh)$/.test(w)) return <Wind {...props} />;
  if (/^(eye|eyes|see|seen|look|looking|watch|watching|blind|sight|view)$/.test(w)) return <Eye {...props} />;
  if (/^(fly|flying|wings|wing|bird|birds|angel|angels|high|feather|float)$/.test(w)) return <Feather {...props} />;
  if (/^(walk|walking|run|running|step|steps|feet|foot|road|path|follow)$/.test(w)) return <Footprints {...props} />;
  if (/^(city|home|house|street|streets|town|building|room|door|world)$/.test(w)) return <Building2 {...props} />;
  if (/^(money|cash|rich|pay|paid|buy|dollar|dollars|price|cost)$/.test(w)) return <Coins {...props} />;
  if (/^(diamond|diamonds|crown|jewel|crystal|glass|mirror|ice)$/.test(w)) return <Gem {...props} />;
  if (/^(king|queen|royal|throne|majesty|rule)$/.test(w)) return <Crown {...props} />;
  if (/^(cloud|clouds|storm|weather|fog|mist|fade)$/.test(w)) return <Cloud {...props} />;
  if (/^(electric|flash|thunder|lightning|shock|fast|power|energy|boom)$/.test(w)) return <Zap {...props} />;
  if (/^(call|calling|phone|ring|text|say|tell|talk|speak)$/.test(w)) return <Phone {...props} />;
  if (/^(ghost|shadow|shadows|spirit|dead|gone|disappear)$/.test(w)) return <Ghost {...props} />;
  if (/^(lost|way|north|south|lost|find|compass|map)$/.test(w)) return <Compass {...props} />;
  if (/^(safe|save|guard|protect|strong|armour|shield)$/.test(w)) return <Shield {...props} />;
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

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Music className="w-10 h-10 text-white/25" />
      </div>
    );
  }

  const { line, activeWordIdx } = activeInfo;
  // Tight 3-word centered stack (previous two + current word, or centered around active)
  const slots = [
    activeWordIdx >= 2 ? { word: line.words[activeWordIdx - 2], role: 'far' as const, idx: activeWordIdx - 2 } : null,
    activeWordIdx >= 1 ? { word: line.words[activeWordIdx - 1], role: 'near' as const, idx: activeWordIdx - 1 } : null,
    { word: line.words[activeWordIdx], role: 'current' as const, idx: activeWordIdx },
  ].filter(Boolean) as { word: LyricLine['words'][number]; role: 'far' | 'near' | 'current'; idx: number }[];

  const accent = palette.accent || '#D8748D';
  const bassPop = 1 + (spectrum.bass || 0) * 0.025;

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none px-6"
      style={{ zIndex: 10 }}
    >
      <div className="flex flex-col items-center justify-center space-y-2">
        {slots.map(({ word, role, idx }) => {
          const isCurrent = role === 'current';
          const tiltDeg = isCurrent ? -1.4 : idx % 2 === 0 ? -0.9 : 0.8;
          const iconSize = isCurrent ? 52 : role === 'near' ? 40 : 34;
          const icon = getWordIcon(word.text, accent, iconSize);

          return (
            <div
              key={`${activeInfo.lineIdx}-${idx}`}
              className="flex items-center justify-center gap-4"
              style={{
                transform: `rotate(${tiltDeg}deg) scale(${isCurrent ? bassPop : 1})`,
                opacity: isCurrent ? 1 : role === 'near' ? 0.9 : 0.72,
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease-out',
              }}
            >
              {isCurrent ? (
                <span
                  className="inline-block font-extrabold tracking-[-0.03em] leading-[1.02] px-5 py-1.5"
                  style={{
                    fontSize: 'clamp(3.2rem, 7.5vw, 6.2rem)',
                    backgroundColor: accent,
                    color: '#FFFFFF',
                    borderRadius: '4px',
                    boxShadow: `0 16px 38px -10px ${accent}77`,
                  }}
                >
                  {word.text}
                </span>
              ) : (
                <span
                  className="inline-block font-extrabold tracking-[-0.03em] leading-[1.04]"
                  style={{
                    fontSize: role === 'near' ? 'clamp(3.0rem, 6.8vw, 5.6rem)' : 'clamp(2.5rem, 5.4vw, 4.4rem)',
                    color: accent,
                    filter: 'brightness(1.25) saturate(0.85)',
                    textShadow: '0 6px 24px rgba(0,0,0,0.4)',
                  }}
                >
                  {word.text}
                </span>
              )}

              {icon && (
                <div
                  className="flex items-center justify-center"
                  style={{
                    transform: `rotate(${isCurrent ? 6 : -4}deg)`,
                    filter: `drop-shadow(0 4px 16px ${accent}55)`,
                  }}
                >
                  {icon}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
