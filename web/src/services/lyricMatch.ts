import type { LyricLine, LyricWord } from '../types/aurastage';

/** Subtle visual anticipation lead-in (~70ms) so visual transitions meet the ear cleanly. */
export const VISUAL_LEAD_IN_MS = 70;

export interface ActiveLyricState {
  line: LyricLine;
  lineIdx: number;
  activeWordIdx: number;
  wordProgress: number; // 0..1 within current word
  lineProgress: number; // 0..1 continuously across entire line
  cleanWords: LyricWord[];
  cleanActiveIdx: number;
}

const syllableMergeCache = new WeakMap<
  LyricWord[],
  { merged: LyricWord[]; indexMap: number[] }
>();

/**
 * Merge syllable-split tokens (e.g. "Hawaii-" + "i-" or "ri-" + "ide") so kinetic
 * word displays show clean whole words without isolated floating fragments like "i-".
 */
function mergeSyllableWords(words: LyricWord[]): { merged: LyricWord[]; indexMap: number[] } {
  if (!words || words.length === 0) return { merged: [], indexMap: [] };
  const cached = syllableMergeCache.get(words);
  if (cached) return cached;

  const merged: LyricWord[] = [];
  const indexMap: number[] = [];

  for (let i = 0; i < words.length; i++) {
    const cur = words[i];
    const cleanText = cur.text.trim();
    if (!cleanText) {
      indexMap.push(Math.max(0, merged.length - 1));
      continue;
    }

    const prev = merged[merged.length - 1];
    // Join trailing-hyphen vocal melisma fragments ("ri-" + "ide", "sky-" + "y-" + "y")
    if (prev && prev.text.endsWith('-')) {
      const strippedPrev = prev.text.replace(/-+$/, '');
      const strippedCur = cleanText.replace(/-+$/, '');
      // Skip duplicate single-letter melisma sustain ("Hawaii-" + "i-") if already ends with vowel
      const isEchoSuffix =
        strippedCur.length <= 2 &&
        strippedPrev.toLowerCase().endsWith(strippedCur.toLowerCase());
      prev.text = isEchoSuffix ? (cleanText.endsWith('-') ? `${strippedPrev}-` : strippedPrev) : `${strippedPrev}${cleanText}`;
      prev.end_ms = Math.max(prev.end_ms, cur.end_ms);
      indexMap.push(merged.length - 1);
    } else {
      merged.push({ ...cur, text: cleanText });
      indexMap.push(merged.length - 1);
    }
  }

  // Strip leftover trailing hyphen on last word
  for (const w of merged) {
    if (w.text.endsWith('-') && w.text.length > 1) {
      w.text = w.text.slice(0, -1);
    }
  }

  const result = { merged, indexMap };
  syllableMergeCache.set(words, result);
  return result;
}

/**
 * Resolve currently active line, clean merged words, and smooth continuous
 * wordProgress / lineProgress (0..1) with subtle visual lead-in.
 */
export function resolveActiveLine(
  lines: LyricLine[],
  currentTimeMs: number,
  leadInMs: number = VISUAL_LEAD_IN_MS,
): ActiveLyricState | null {
  if (!lines || lines.length === 0) return null;

  const lastLine = lines[lines.length - 1];
  const lastWord = lastLine.words[lastLine.words.length - 1];
  const lastEndMs = lastWord ? lastWord.end_ms : lastLine.timestamp_ms + 4000;

  let tMs = Math.max(0, currentTimeMs) + Math.max(0, leadInMs);
  if (lastEndMs < 20000 && tMs > lastEndMs + 1500) {
    tMs = tMs % (lastEndMs + 1200);
  }

  if (tMs < Math.max(0, lines[0].timestamp_ms - 600)) {
    return null;
  }

  let matchedLine = lastLine;
  let matchedIdx = lines.length - 1;
  let activeWordIdx = Math.max(0, lastLine.words.length - 1);

  for (let lIdx = 0; lIdx < lines.length; lIdx++) {
    const line = lines[lIdx];
    const nextLine = lines[lIdx + 1];
    const lineEnd = nextLine ? nextLine.timestamp_ms : lastEndMs + 4000;
    if (tMs >= line.timestamp_ms && tMs < lineEnd) {
      matchedLine = line;
      matchedIdx = lIdx;
      activeWordIdx = 0;
      for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
        if (tMs >= line.words[wIdx].start_ms) {
          activeWordIdx = wIdx;
        }
      }
      break;
    }
  }

  const { merged, indexMap } = mergeSyllableWords(matchedLine.words);
  const cleanWords = merged.length > 0 ? merged : matchedLine.words;
  const cleanActiveIdx = Math.max(
    0,
    Math.min(cleanWords.length - 1, indexMap[activeWordIdx] ?? 0)
  );

  const curCleanWord = cleanWords[cleanActiveIdx] || cleanWords[0];
  const wDur = Math.max(120, curCleanWord ? curCleanWord.end_ms - curCleanWord.start_ms : 300);
  const wordProgress = curCleanWord
    ? Math.max(0, Math.min(1, (tMs - curCleanWord.start_ms) / wDur))
    : 1;

  const lineStart = cleanWords[0]?.start_ms ?? matchedLine.timestamp_ms;
  const lineFinish = cleanWords[cleanWords.length - 1]?.end_ms ?? lineStart + 3500;
  const lineProgress = Math.max(
    0,
    Math.min(1, (tMs - lineStart) / Math.max(400, lineFinish - lineStart))
  );

  return {
    line: matchedLine,
    lineIdx: matchedIdx,
    activeWordIdx,
    wordProgress,
    lineProgress,
    cleanWords,
    cleanActiveIdx,
  };
}

/** Split very long lines into clean 6–7 word phrase windows for spatial Constellation/Branch modes */
export function getPhraseWindow(
  words: LyricWord[],
  activeIdx: number,
  maxPerWindow = 7
): { windowWords: LyricWord[]; localActiveIdx: number; windowIndex: number } {
  if (words.length <= maxPerWindow) {
    return { windowWords: words, localActiveIdx: activeIdx, windowIndex: 0 };
  }
  const chunkCount = Math.ceil(words.length / maxPerWindow);
  const perChunk = Math.ceil(words.length / chunkCount);
  const windowIndex = Math.floor(activeIdx / perChunk);
  const start = windowIndex * perChunk;
  const windowWords = words.slice(start, start + perChunk);
  return {
    windowWords,
    localActiveIdx: Math.max(0, Math.min(windowWords.length - 1, activeIdx - start)),
    windowIndex,
  };
}
