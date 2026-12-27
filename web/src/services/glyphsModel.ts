/**
 * GlyphsModel — Pure layout, semantic icon matching, emphasis selection, and
 * continuous time-driven motion math for the "Glyphs" kinetic lyrics mode.
 *
 * Recreates the neon monochrome kinetic typography style with:
 *  - Inline solid SF-Symbols-style semantic pictograms paired with key words
 *  - Progressive word-by-word centered line reflow with directional X motion blur
 *  - Right-to-left inverted solid highlight box sweep on focal words
 */
import type { ColorPalette, LyricWord } from '../types/aurastage';

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export type GlyphIconId =
  | 'heart'
  | 'broken_heart'
  | 'person'
  | 'brain'
  | 'plane_slash'
  | 'diamond'
  | 'bed'
  | 'speech'
  | 'star'
  | 'moon'
  | 'sun'
  | 'flame'
  | 'drop'
  | 'music'
  | 'eye'
  | 'clock'
  | 'bolt'
  | 'house'
  | 'car'
  | 'cloud'
  | 'crown'
  | 'key'
  | 'compass'
  | 'hand'
  | 'ghost'
  | 'phone'
  | 'waves'
  | 'flower'
  | 'wings'
  | 'sparkles';

interface IconRule {
  icon: GlyphIconId;
  priority: 1 | 2 | 3;
  words: RegExp;
}

/**
 * Curated semantic lyric-to-glyph rules ordered by specificity.
 * Priority 3 = iconic concrete symbols, 2 = atmospheric/action, 1 = pronouns.
 */
const GLYPH_RULES: readonly IconRule[] = [
  {
    icon: 'broken_heart',
    priority: 3,
    words: /^(broken|break|breaking|broke|heartbreak|hurt|hurts|hurting|pain|ache|aching|scar|scars|shatter|shattered)$/,
  },
  {
    icon: 'heart',
    priority: 3,
    words: /^(love|loved|lover|lovers|loving|heart|hearts|darling|baby|romance|adore|crush|sweetheart|passion|kiss|kissed|kisses)$/,
  },
  {
    icon: 'brain',
    priority: 3,
    words: /^(head|heads|mind|minds|brain|think|thinking|thought|thoughts|memory|memories|remember|forget|crazy|insane|wonder)$/,
  },
  {
    icon: 'plane_slash',
    priority: 3,
    words: /^(lost|lose|losing|gone|leave|leaving|left|missing|miss|missed|away|apart|goodbye|vanish|disappear|fade|fading|faded)$/,
  },
  {
    icon: 'diamond',
    priority: 3,
    words: /^(earrings|earring|diamond|diamonds|ring|rings|jewel|jewels|gem|gems|gold|golden|silver|pearl|crystal|velvet|precious|glitter)$/,
  },
  {
    icon: 'bed',
    priority: 3,
    words: /^(bed|beds|bedroom|sleep|sleeping|asleep|pillow|sheets|wake|waking|awake|rest|resting|tired|dream|dreams|dreaming)$/,
  },
  {
    icon: 'speech',
    priority: 3,
    words: /^(tell|told|telling|say|said|saying|talk|talking|speak|speaking|whisper|whispering|words|word|voice|scream|shout|echo|echoes|promise|truth|lie|lies|story)$/,
  },
  {
    icon: 'person',
    priority: 2,
    words: /^(you|your|yours|youre|yourself|someone|somebody|nobody|everybody|stranger|friend|friends|girl|boy|person|myself)$/,
  },
  {
    icon: 'star',
    priority: 3,
    words: /^(star|stars|starlight|sky|skies|heaven|universe|galaxy|cosmic|constellation)$/,
  },
  {
    icon: 'sparkles',
    priority: 2,
    words: /^(infinite|infinity|magic|magical|glow|glows|glowing|shine|shining|sparkle|sparkling|bright|radiant)$/,
  },
  {
    icon: 'moon',
    priority: 3,
    words: /^(moon|moonlight|night|nights|tonight|midnight|dark|darkness|shadow|shadows|evening|late)$/,
  },
  {
    icon: 'sun',
    priority: 3,
    words: /^(sun|sunlight|sunrise|sunset|morning|dawn|daylight|summer|horizon|warm|light|lights)$/,
  },
  {
    icon: 'flame',
    priority: 3,
    words: /^(fire|fires|burn|burns|burning|burned|flame|flames|hot|heat|smoke|blaze|hell|wild|ignite)$/,
  },
  {
    icon: 'drop',
    priority: 3,
    words: /^(rain|raining|tear|tears|cry|crying|cried|water|blood|bleed|bleeding|pour|pouring|drip|drown|drowning|wet)$/,
  },
  {
    icon: 'music',
    priority: 3,
    words: /^(music|song|songs|sing|singing|sang|melody|rhythm|beat|beats|harmony|harmonies|dance|dancing|sound|sounds|tune|chorus|verse)$/,
  },
  {
    icon: 'eye',
    priority: 3,
    words: /^(eye|eyes|see|seen|seeing|look|looking|watch|watching|stare|staring|sight|blind|vision)$/,
  },
  {
    icon: 'clock',
    priority: 3,
    words: /^(time|times|clock|hour|hours|minute|minutes|second|seconds|wait|waiting|forever|never|always|moment|moments|today|tomorrow|yesterday)$/,
  },
  {
    icon: 'bolt',
    priority: 3,
    words: /^(signal|signals|electric|electricity|energy|power|spark|sparks|thunder|lightning|shock|flash|pulse|fast|rush|speed)$/,
  },
  {
    icon: 'house',
    priority: 2,
    words: /^(home|house|room|rooms|door|doors|window|windows|wall|walls|street|city|town)$/,
  },
  {
    icon: 'car',
    priority: 2,
    words: /^(car|cars|drive|driving|drove|ride|riding|road|roads|highway|wheel|wheels|miles|chase|chasing)$/,
  },
  {
    icon: 'cloud',
    priority: 2,
    words: /^(cloud|clouds|floating|float|drift|drifting|air|wind|breeze|storm|mist|fog|breath|breathe|breathing)$/,
  },
  {
    icon: 'crown',
    priority: 3,
    words: /^(king|queen|crown|royal|prince|princess|throne|reign|empire)$/,
  },
  {
    icon: 'key',
    priority: 2,
    words: /^(key|keys|lock|locked|secret|secrets|hide|hiding|hidden|unlock)$/,
  },
  {
    icon: 'compass',
    priority: 2,
    words: /^(world|earth|everywhere|nowhere|somewhere|anywhere|distant|afar|across|beyond|north|south|east|west)$/,
  },
  {
    icon: 'hand',
    priority: 2,
    words: /^(hand|hands|hold|holding|held|touch|touching|feel|feeling|reach|reaching|fingers)$/,
  },
  {
    icon: 'ghost',
    priority: 3,
    words: /^(ghost|ghosts|spirit|soul|souls|haunt|haunted|dead|die|dying|death|alive|life)$/,
  },
  {
    icon: 'phone',
    priority: 3,
    words: /^(phone|call|calling|called|text|texting|message|messages|ringing|dial|screen)$/,
  },
  {
    icon: 'waves',
    priority: 2,
    words: /^(wave|waves|ocean|sea|river|tide|flow|flows|flowing|current|deep|shore|beach)$/,
  },
  {
    icon: 'flower',
    priority: 3,
    words: /^(rose|roses|flower|flowers|bloom|blooming|petal|petals|garden|spring)$/,
  },
  {
    icon: 'wings',
    priority: 2,
    words: /^(fly|flying|flew|wing|wings|bird|birds|angel|angels|soar|free|freedom)$/,
  },
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'has', 'his', 'how', 'its', 'may', 'now', 'old', 'see',
  'two', 'way', 'who', 'did', 'get', 'let', 'put', 'too', 'use', 'that', 'with',
  'have', 'this', 'will', 'from', 'they', 'been', 'into', 'than', 'then', 'them',
  'what', 'when', 'were', 'just', 'like', 'over', 'such', 'only', 'come', 'some',
  'could', 'would', 'should', 'there', 'their', 'about', 'which', 'these', 'those',
  'couldnt', 'didnt', 'dont', 'wont', 'cant', 'isnt', 'arent', 'wasnt', 'werent',
]);

export function normalizeLyricToken(raw: string): string {
  return (raw || '').toLowerCase().replace(/[^a-z]/g, '');
}

export function matchGlyphIcon(rawWord: string): { icon: GlyphIconId; priority: 1 | 2 | 3 } | null {
  const clean = normalizeLyricToken(rawWord);
  if (clean.length < 2) return null;
  for (const rule of GLYPH_RULES) {
    if (rule.words.test(clean)) {
      return { icon: rule.icon, priority: rule.priority };
    }
  }
  return null;
}

/**
 * Assign inline semantic glyphs to a phrase while keeping visual rhythm clean
 * (capped per phrase, avoiding consecutive duplicate glyphs).
 */
export function assignPhraseGlyphs(
  words: readonly LyricWord[],
  maxIcons = 3,
): (GlyphIconId | null)[] {
  const candidates = words.map((w, idx) => {
    const match = matchGlyphIcon(w.text);
    return match ? { idx, icon: match.icon, priority: match.priority } : null;
  });

  const nonNull = candidates.filter((c): c is NonNullable<typeof c> => c !== null);
  const result: (GlyphIconId | null)[] = new Array(words.length).fill(null);
  if (nonNull.length === 0) return result;

  // Sort by priority desc, preserving natural earlier order for ties
  const ranked = [...nonNull].sort((a, b) => b.priority - a.priority || a.idx - b.idx);
  const chosen = new Map<number, GlyphIconId>();

  for (const cand of ranked) {
    if (chosen.size >= maxIcons) break;
    // Avoid identical icon on immediately adjacent word
    const prevIcon = chosen.get(cand.idx - 1);
    const nextIcon = chosen.get(cand.idx + 1);
    if (prevIcon === cand.icon || nextIcon === cand.icon) continue;
    chosen.set(cand.idx, cand.icon);
  }

  for (const [idx, icon] of chosen.entries()) {
    result[idx] = icon;
  }
  return result;
}

export interface GlyphRow {
  rowIndex: number;
  startIndex: number;
  words: LyricWord[];
}

/**
 * Split very long lines (> 8 words) into natural clause-aware phrase windows
 * so parentheticals or short phrases aren't awkwardly orphaned.
 */
export function getGlyphPhraseWindow(
  words: readonly LyricWord[],
  activeIdx: number,
  maxPerWindow = 8,
): { windowWords: LyricWord[]; localActiveIdx: number; windowIndex: number } {
  if (words.length <= maxPerWindow) {
    return {
      windowWords: [...words],
      localActiveIdx: Math.max(0, Math.min(words.length - 1, activeIdx)),
      windowIndex: 0,
    };
  }

  // Build balanced chunks preferring breaks after commas/punctuation or before '('
  const chunks: { start: number; end: number }[] = [];
  let cursor = 0;
  while (cursor < words.length) {
    const remaining = words.length - cursor;
    if (remaining <= maxPerWindow) {
      chunks.push({ start: cursor, end: words.length });
      break;
    }

    const numChunksLeft = Math.ceil(remaining / maxPerWindow);
    const idealLen = Math.ceil(remaining / numChunksLeft);
    const minEnd = cursor + Math.max(2, idealLen - 3);
    const maxEnd = Math.min(words.length - 2, cursor + Math.min(maxPerWindow, idealLen + 2));

    let bestEnd = Math.min(words.length, cursor + idealLen);
    let bestScore = Number.POSITIVE_INFINITY;
    for (let e = minEnd; e <= maxEnd; e++) {
      let parenDepth = 0;
      for (let k = cursor; k < e; k++) {
        for (const ch of words[k].text) {
          if (ch === '(') parenDepth++;
          else if (ch === ')' && parenDepth > 0) parenDepth--;
        }
      }
      const prevText = words[e - 1]?.text.trim() ?? '';
      const nextText = words[e]?.text.trim() ?? '';
      let score = Math.abs((e - cursor) - idealLen) * 2 + (parenDepth > 0 ? 12 : 0);
      if (/[,;:.!?)]$/.test(prevText)) score -= 5;
      if (/^\(/.test(nextText)) score -= 8;
      if (score < bestScore) {
        bestScore = score;
        bestEnd = e;
      }
    }
    chunks.push({ start: cursor, end: bestEnd });
    cursor = bestEnd;
  }

  let windowIndex = chunks.length - 1;
  for (let c = 0; c < chunks.length; c++) {
    if (activeIdx >= chunks[c].start && activeIdx < chunks[c].end) {
      windowIndex = c;
      break;
    }
  }
  const chosen = chunks[windowIndex];
  const windowWords = words.slice(chosen.start, chosen.end);
  return {
    windowWords,
    localActiveIdx: Math.max(0, Math.min(windowWords.length - 1, activeIdx - chosen.start)),
    windowIndex,
  };
}

/**
 * Compute vertical row offsets (px) for 1- or 2-row centered phrases.
 * Row 1 always maintains a full `rowPitchPx` separation below Row 0 so the
 * two rows can never collide during Row 1's entrance glide.
 */
export function computeRowVerticalOffsets(
  rowCount: number,
  rowPitchPx: number,
  row1Presence: number,
): number[] {
  if (rowCount <= 1) return [0];
  const p = clamp01(row1Presence);
  const row0Y = -rowPitchPx * 0.5 * p;
  const row1Y = row0Y + rowPitchPx;
  return [row0Y, row1Y];
}

/**
 * Compute safe fit scale inside a stage that may itself be scaled by `outerScale`
 * (e.g. `textScalePct = 160` -> `outerScale = 1.6`). Ensures widest row stays
 * inside 86% of the visible viewport width with zero horizontal clipping.
 */
export function computeGlyphFitScale(
  maxRowWidthPx: number,
  containerWidthPx: number,
  outerScale = 1,
): number {
  if (!Number.isFinite(maxRowWidthPx) || maxRowWidthPx <= 0) return 1;
  const safeOuter = Math.max(0.5, Number.isFinite(outerScale) ? outerScale : 1);
  const effectiveViewportWidth = Math.max(220, (containerWidthPx * 0.86) / safeOuter);
  return maxRowWidthPx > effectiveViewportWidth
    ? Math.max(0.38, effectiveViewportWidth / maxRowWidthPx)
    : 1;
}

/**
 * Split a phrase window (up to ~8 words) into 1 or 2 balanced centered rows.
 * Short phrases (<= 4 words or <= 23 chars across <= 5 words) remain a single crisp row;
 * longer lines split cleanly into 2 rows with row 0 slightly longer or balanced.
 */
export function splitPhraseIntoRows(words: readonly LyricWord[]): GlyphRow[] {
  if (words.length === 0) return [];
  const totalChars = words.reduce((sum, w) => sum + w.text.length, 0) + Math.max(0, words.length - 1);

  if (words.length <= 4 || (words.length <= 5 && totalChars <= 23)) {
    return [{ rowIndex: 0, startIndex: 0, words: [...words] }];
  }

  // Look for a natural punctuation pause near the middle first
  const minSplit = Math.max(2, Math.floor(words.length * 0.38));
  const maxSplit = Math.min(words.length - 2, Math.ceil(words.length * 0.68));
  let bestSplit = Math.ceil(words.length / 2);
  let bestScore = Number.POSITIVE_INFINITY;

  for (let s = minSplit; s <= maxSplit; s++) {
    const leftChars = words.slice(0, s).reduce((sum, w) => sum + w.text.length + 1, 0);
    const rightChars = words.slice(s).reduce((sum, w) => sum + w.text.length + 1, 0);
    const hasPunctBreak = /[,;:.!?]$/.test(words[s - 1].text.trim());
    // Slightly prefer row 0 >= row 1 (inverted pyramid feels grounded like the video)
    const balancePenalty = Math.abs(leftChars - rightChars) + (rightChars > leftChars + 4 ? 3 : 0);
    const score = balancePenalty - (hasPunctBreak ? 8 : 0);
    if (score < bestScore) {
      bestScore = score;
      bestSplit = s;
    }
  }

  return [
    { rowIndex: 0, startIndex: 0, words: words.slice(0, bestSplit) },
    { rowIndex: 1, startIndex: bestSplit, words: words.slice(bestSplit) },
  ];
}

/**
 * Select at most 1 focal word index in the phrase to receive the right-to-left
 * inverted highlight box sweep (e.g. title word "earrings" or emphatic anchor "you").
 */
export function selectHighlightWordIndices(
  words: readonly LyricWord[],
  lineIdx: number,
  trackTitle = '',
): Set<number> {
  const highlighted = new Set<number>();
  if (words.length === 0) return highlighted;

  // 1. Always emphasize a word matching a meaningful word in the track title
  const titleTokens = new Set(
    trackTitle
      .split(/\s+/)
      .map(normalizeLyricToken)
      .filter(t => t.length >= 4 && !STOP_WORDS.has(t)),
  );
  if (titleTokens.size > 0) {
    for (let i = 0; i < words.length; i++) {
      if (titleTokens.has(normalizeLyricToken(words[i].text))) {
        highlighted.add(i);
        return highlighted;
      }
    }
  }

  // 2. Rhythmic cadence: apply on ~60% of lines so the inverted pill stays dramatic
  if (words.length <= 3 && lineIdx % 2 === 1) {
    return highlighted;
  }

  // Prefer the strongest content word (or expressive pronoun on short punch lines)
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < words.length; i++) {
    const clean = normalizeLyricToken(words[i].text);
    if (!clean) continue;
    const isStop = STOP_WORDS.has(clean);
    const isStrongPronoun = clean === 'you' || clean === 'love' || clean === 'lost';
    let score = clean.length * (isStop ? 0.25 : 1.0);
    if (isStrongPronoun) score += 4.5;
    if (matchGlyphIcon(words[i].text)?.priority === 3) score += 2.2;
    // Slight preference for words after index 0 on multi-word lines so sweep contrasts mid-phrase
    if (words.length >= 4 && i > 0 && i < words.length - 1) score += 1.0;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0 && bestScore >= 4.5) {
    highlighted.add(bestIdx);
  }
  return highlighted;
}

export const WORD_ENTER_MS = 220;
export const HIGHLIGHT_DELAY_MS = 110;
export const HIGHLIGHT_WIPE_MS = 270;

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBackSubtle(t: number): number {
  const c = clamp01(t);
  const c1 = 1.05;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export interface WordMotionFrame {
  visible: boolean;
  /** Horizontal offset from row center (px), placing left edge of this token */
  xPx: number;
  /** Vertical entrance arc offset (px) */
  yPx: number;
  scaleX: number;
  scaleY: number;
  rotateDeg: number;
  opacity: number;
  /** Directional horizontal motion blur stdDeviation (px), 0 when settled */
  blurXPx: number;
  /** Trailing motion-smear ghost opacity (0..0.35) */
  ghostOpacity: number;
  /** Trailing motion-smear horizontal lag offset (px) */
  ghostOffsetX: number;
  /** Right-to-left inverted highlight sweep progress (0..1) */
  highlightWipe: number;
}

export interface RowMotionResult {
  frames: WordMotionFrame[];
  /** Aggregate directional X blur for existing words gliding leftward */
  rowGlideBlurX: number;
  /** Index of most recently revealed word in this row (-1 if none) */
  newestIdx: number;
}

/**
 * Pure continuous-time motion solver for a single centered row.
 *
 * Computes GPU-ready per-token positions so that as each word arrives, the row
 * smoothly glides left to remain perfectly centered while applying directional
 * horizontal motion blur and trailing smear exclusively during the glide impulse.
 */
export function computeRowMotion(params: {
  words: readonly LyricWord[];
  widths: readonly number[];
  gapPx: number;
  tMs: number;
  highlightedLocalIndices: ReadonlySet<number>;
  reduceMotion?: boolean;
}): RowMotionResult {
  const { words, widths, gapPx, tMs, highlightedLocalIndices, reduceMotion = false } = params;
  const n = words.length;
  if (n === 0) return { frames: [], rowGlideBlurX: 0, newestIdx: -1 };

  const enterMs = reduceMotion ? 110 : WORD_ENTER_MS;
  const expandFractions: number[] = new Array(n).fill(0);
  const rawProgress: number[] = new Array(n).fill(-1);
  let newestIdx = -1;

  for (let i = 0; i < n; i++) {
    const elapsed = tMs - words[i].start_ms;
    if (elapsed >= 0) {
      newestIdx = i;
      const u = clamp01(elapsed / enterMs);
      rawProgress[i] = u;
      expandFractions[i] = easeOutCubic(u);
    }
  }

  // Compute live visible width of the row so it stays dead-center at every millisecond
  let visibleSpan = 0;
  let visibleCount = 0;
  for (let i = 0; i < n; i++) {
    if (rawProgress[i] >= 0) {
      const w = widths[i] ?? 80;
      const contrib = (w + (visibleCount > 0 ? gapPx : 0)) * expandFractions[i];
      visibleSpan += contrib;
      visibleCount++;
    }
  }

  // Instantaneous leftward glide impulse driven by the newest entering word (when > 0)
  let glideImpulse = 0;
  if (!reduceMotion && newestIdx > 0) {
    const u = rawProgress[newestIdx];
    if (u > 0.001 && u < 0.995) {
      glideImpulse = Math.sin(Math.pow(u, 0.56) * Math.PI);
    }
  }
  const rowGlideBlurX = glideImpulse > 0.04 ? glideImpulse * 5.4 : 0;

  let cursorX = -visibleSpan / 2;
  const frames: WordMotionFrame[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const u = rawProgress[i];
    const w = widths[i] ?? 80;

    if (u < 0) {
      frames[i] = {
        visible: false,
        xPx: cursorX,
        yPx: 0,
        scaleX: 0.86,
        scaleY: 0.86,
        rotateDeg: 0,
        opacity: 0,
        blurXPx: 0,
        ghostOpacity: 0,
        ghostOffsetX: 0,
        highlightWipe: 0,
      };
      continue;
    }

    const isNewest = i === newestIdx;
    const enterT = easeOutCubic(u);
    const elapsed = tMs - words[i].start_ms;

    // Right-to-left inverted highlight box sweep
    let highlightWipe = 0;
    if (highlightedLocalIndices.has(i)) {
      const wipeU = clamp01((elapsed - HIGHLIGHT_DELAY_MS) / (reduceMotion ? 160 : HIGHLIGHT_WIPE_MS));
      highlightWipe = easeInOutCubic(wipeU);
    }

    if (isNewest && u < 0.999) {
      const enterSlideX = reduceMotion ? 0 : (1 - enterT) * 28;
      const enterArcY = reduceMotion ? 0 : (1 - enterT) * 4.5;
      const popScale = reduceMotion ? 1 : 0.85 + 0.15 * easeOutBackSubtle(u);
      const stretchX = reduceMotion ? 1 : popScale * (1 + (1 - enterT) * 0.09);
      const stretchY = reduceMotion ? 1 : popScale * (1 - (1 - enterT) * 0.02);
      const rot = reduceMotion ? 0 : (1 - enterT) * 3.0;
      const blurX = reduceMotion ? 0 : Math.pow(1 - enterT, 1.15) * 7.2;
      const ghostOp = reduceMotion ? 0 : Math.sin(u * Math.PI) * 0.30;

      frames[i] = {
        visible: true,
        xPx: cursorX + enterSlideX,
        yPx: enterArcY,
        scaleX: stretchX,
        scaleY: stretchY,
        rotateDeg: rot,
        opacity: clamp01(u / 0.32),
        blurXPx: blurX > 0.35 ? blurX : 0,
        ghostOpacity: ghostOp,
        ghostOffsetX: reduceMotion ? 0 : (1 - enterT) * 14,
        highlightWipe,
      };
    } else {
      // Already-landed word gliding leftward smoothly as newer words arrive on the right
      const isShifting = !reduceMotion && i < newestIdx && glideImpulse > 0.04;
      frames[i] = {
        visible: true,
        xPx: cursorX,
        yPx: 0,
        scaleX: isShifting ? 1 + glideImpulse * 0.048 : 1,
        scaleY: isShifting ? 1 - glideImpulse * 0.014 : 1,
        rotateDeg: 0,
        opacity: 1,
        blurXPx: isShifting ? rowGlideBlurX : 0,
        ghostOpacity: isShifting ? glideImpulse * 0.32 : 0,
        ghostOffsetX: isShifting ? glideImpulse * 9.5 : 0,
        highlightWipe,
      };
    }

    cursorX += w * expandFractions[i] + gapPx * expandFractions[i];
  }

  return { frames, rowGlideBlurX, newestIdx };
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = (hex || '').trim().replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (v: number) => Math.round(Math.max(0, Math.min(255, v * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Resolve the luminous monochrome neon accent color for Glyphs mode.
 * Lifts overly dark album accents so text & solid icons always glow vividly
 * like the signature neon coral/rose aesthetic while honoring track palettes.
 */
export function resolveGlyphNeonColor(
  palette: ColorPalette,
  lightBackground = false,
): { tint: string; invertedInk: string; glowHex: string } {
  const raw = palette.accent || '#FF6E6E';
  const rgb = hexToRgb(raw);
  if (!rgb) {
    return {
      tint: '#FF7070',
      invertedInk: '#060608',
      glowHex: '#FF4D4D',
    };
  }

  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);

  if (lightBackground) {
    const deepL = Math.min(0.46, Math.max(0.28, l));
    const sat = s < 0.08 ? 0 : Math.max(0.65, s);
    const tint = hslToHex(h, sat, deepL);
    return { tint, invertedInk: '#FFFFFF', glowHex: tint };
  }

  // Monochrome white preset stays pure glowing white
  if (s < 0.08) {
    const brightL = Math.max(0.92, l);
    const tint = hslToHex(0, 0, brightL);
    return { tint, invertedInk: '#060608', glowHex: '#FFFFFF' };
  }

  // Lift to luminous neon pastel-vivid luminance (~0.66..0.74) like the video's coral glow
  const targetL = Math.max(0.64, Math.min(0.75, l < 0.64 ? 0.67 : l));
  const targetS = Math.max(0.72, Math.min(0.96, s));
  const tint = hslToHex(h, targetS, targetL);
  const glowHex = hslToHex(h, Math.min(1, targetS + 0.06), Math.max(0.52, targetL - 0.12));

  return {
    tint,
    invertedInk: '#060608',
    glowHex,
  };
}
