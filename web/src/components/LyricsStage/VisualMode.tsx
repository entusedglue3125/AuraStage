/**
 * VisualMode — Verci-inspired "Visual" style.
 *
 * "A centred stack, with an icon for every word that has one."
 * Uses wide stem-based keyword matching so rich lyrical imagery (Harleys/bike,
 * Hawaii/island, hair/wind, fingers/hand, love/heart, stars, ocean, fire, etc.)
 * consistently pairs words with crisp high-contrast icons and Verci's tilted card.
 */
import React, { useMemo } from 'react';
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
import { AudioSpectrum, ColorPalette, LyricLine } from '../../types/aurastage';
import { resolveActiveLine } from '../../services/lyricMatch';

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

  if (!activeInfo) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Music className="w-10 h-10 text-white/35" />
      </div>
    );
  }

  const { cleanWords, cleanActiveIdx, wordProgress } = activeInfo;
  const slots = [
    cleanActiveIdx >= 2 ? { word: cleanWords[cleanActiveIdx - 2], role: 'far' as const, idx: cleanActiveIdx - 2 } : null,
    cleanActiveIdx >= 1 ? { word: cleanWords[cleanActiveIdx - 1], role: 'near' as const, idx: cleanActiveIdx - 1 } : null,
    { word: cleanWords[cleanActiveIdx], role: 'current' as const, idx: cleanActiveIdx },
  ].filter(Boolean) as { word: LyricLine['words'][number]; role: 'far' | 'near' | 'current'; idx: number }[];

  const accent = palette.accent || '#FF6B2B';
  const secondary = palette.secondary || '#FFD0B0';
  const popScale = 1 + Math.sin(Math.min(1, wordProgress * 1.4) * Math.PI) * 0.03 + (spectrum.bass || 0) * 0.015;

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
          const iconColor = isCurrent ? '#FFFFFF' : secondary;
          const icon = getWordIcon(word.text, iconColor, iconSize);

          return (
            <div
              key={role}
              className="flex items-center justify-center gap-4"
              style={{
                transform: `rotate(${tiltDeg}deg) scale(${isCurrent ? popScale.toFixed(3) : 1})`,
                opacity: isCurrent ? 1 : role === 'near' ? 0.92 : 0.78,
                transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
              }}
            >
              {isCurrent ? (
                <span
                  className="inline-block font-extrabold tracking-[-0.03em] leading-[1.02] px-5 py-1.5"
                  style={{
                    fontSize: 'clamp(3.2rem, 7.5vw, 6.2rem)',
                    backgroundColor: accent,
                    color: '#FFFFFF',
                    borderRadius: '6px',
                    boxShadow: `0 18px 40px -8px ${accent}88, 0 2px 16px rgba(0,0,0,0.45)`,
                    transition: 'background-color 240ms ease',
                  }}
                >
                  {word.text}
                </span>
              ) : (
                <span
                  className="inline-block font-extrabold tracking-[-0.03em] leading-[1.04]"
                  style={{
                    fontSize: role === 'near' ? 'clamp(3.0rem, 6.8vw, 5.4rem)' : 'clamp(2.4rem, 5.2vw, 4.2rem)',
                    color: secondary,
                    textShadow: '0 4px 20px rgba(0,0,0,0.6)',
                    transition: 'color 240ms ease',
                  }}
                >
                  {word.text}
                </span>
              )}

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
          );
        })}
      </div>
    </div>
  );
};
