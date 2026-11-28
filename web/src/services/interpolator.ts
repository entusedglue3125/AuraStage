import type { LyricLine, LyricWord } from '../types/aurastage';

/**
 * Approximate syllable counting for smooth word-timing interpolation.
 */
function estimateSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean || clean.length <= 3) return 1;
  const matches = clean.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

/**
 * Common short particles/prepositions that vocalists sing briefly.
 */
const SHORT_PARTICLES = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'but',
  'is', 'it', 'my', 'me', 'we', 'so', 'if', 'up', 'no', 'oh', 'i',
]);

function getPunctuationPauseMs(token: string, isLast: boolean): number {
  if (isLast) return 0;
  if (/[.!?…]["')]*$/.test(token)) return 95;
  if (/[,;:—–-]["')]*$/.test(token)) return 50;
  return 0;
}

/**
 * Parse raw LRC string (standard or enhanced word-level LRC), or utilize
 * direct high-precision word-sync lines from LRCLIB/aurastaged so that every
 * word animates with authentic musical timing matching the recording.
 */
export function parseAndInterpolateLRC(
  lrcText: string,
  trackDurationSeconds: number,
  wordsyncLines?: LyricLine[]
): LyricLine[] {
  // 1. If high-precision word-sync lines are already provided, return them directly
  if (wordsyncLines && Array.isArray(wordsyncLines) && wordsyncLines.length > 0) {
    const validLines: LyricLine[] = [];
    for (const line of wordsyncLines) {
      if (!line || !line.words || line.words.length === 0) continue;
      const cleanWords: LyricWord[] = line.words.map((w, idx) => {
        const start = Number(w.start_ms) || 0;
        let end = Number(w.end_ms) || (start + 300);
        if (end <= start) {
          end = idx + 1 < line.words.length ? (Number(line.words[idx + 1].start_ms) || (start + 300)) : start + 400;
        }
        return {
          text: (w.text || '').trim(),
          start_ms: start,
          end_ms: Math.max(start + 100, end),
        };
      }).filter(w => w.text.length > 0);

      if (cleanWords.length > 0) {
        validLines.push({
          text: line.text || cleanWords.map(w => w.text).join(' '),
          timestamp_ms: Number(line.timestamp_ms) || cleanWords[0].start_ms,
          words: cleanWords,
        });
      }
    }
    if (validLines.length > 0) {
      validLines.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
      return validLines;
    }
  }

  // 2. Fallback to parsing LRC text
  if (!lrcText || !lrcText.trim()) {
    return [];
  }

  const rawLines = lrcText.split('\n');
  const parsedLines: { timestamp_ms: number; rawText: string; explicitWords?: LyricWord[] }[] = [];

  const lineRegex = /^\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)$/;
  const enhancedWordRegex = /<(\d{2}):(\d{2})\.(\d{2,3})>([^<]+)/g;

  for (const line of rawLines) {
    const trimmed = line.trim();
    const match = lineRegex.exec(trimmed);
    if (!match) continue;

    const mins = parseInt(match[1], 10);
    const secs = parseInt(match[2], 10);
    let ms = parseInt(match[3], 10);
    if (match[3].length === 2) ms *= 10;

    const timestamp_ms = mins * 60000 + secs * 1000 + ms;
    const content = match[4].trim();
    if (!content) continue;

    const explicitWords: LyricWord[] = [];
    let wordMatch: RegExpExecArray | null;
    while ((wordMatch = enhancedWordRegex.exec(content)) !== null) {
      const wMins = parseInt(wordMatch[1], 10);
      const wSecs = parseInt(wordMatch[2], 10);
      let wMs = parseInt(wordMatch[3], 10);
      if (wordMatch[3].length === 2) wMs *= 10;
      const wStart = wMins * 60000 + wSecs * 1000 + wMs;
      explicitWords.push({
        text: wordMatch[4].trim(),
        start_ms: wStart,
        end_ms: wStart + 400,
      });
    }

    parsedLines.push({
      timestamp_ms,
      rawText: content.replace(/<[^>]+>/g, '').trim(),
      explicitWords: explicitWords.length > 0 ? explicitWords : undefined,
    });
  }

  parsedLines.sort((a, b) => a.timestamp_ms - b.timestamp_ms);

  const result: LyricLine[] = [];
  const trackDurationMs = trackDurationSeconds > 0 ? trackDurationSeconds * 1000 : 240000;

  for (let i = 0; i < parsedLines.length; i++) {
    const cur = parsedLines[i];
    const nextTimestamp = i + 1 < parsedLines.length ? parsedLines[i + 1].timestamp_ms : Math.min(cur.timestamp_ms + 5000, trackDurationMs);
    const lineGapMs = Math.max(1000, nextTimestamp - cur.timestamp_ms);

    let words: LyricWord[] = [];

    if (cur.explicitWords && cur.explicitWords.length > 0) {
      words = cur.explicitWords.map((w, idx) => {
        const nextStart = idx + 1 < cur.explicitWords!.length ? cur.explicitWords![idx + 1].start_ms : cur.timestamp_ms + Math.min(lineGapMs, 5000);
        return {
          text: w.text,
          start_ms: w.start_ms,
          end_ms: Math.max(w.start_ms + 120, nextStart),
        };
      });
    } else {
      const rawTokens = cur.rawText.split(/\s+/).filter(Boolean);
      if (rawTokens.length === 0) continue;

      // Authentic vocal phrasing:
      // Distribute line duration by syllable/character weight + short punctuation pauses.
      const naturalVocalTime = Math.max(1100, Math.min(lineGapMs * 0.88, rawTokens.length * 380));

      const rawPauses = rawTokens.map((tok, idx) => getPunctuationPauseMs(tok, idx === rawTokens.length - 1));
      const desiredPauseSum = rawPauses.reduce((sum, p) => sum + p, 0);
      const maxPauseBudget = naturalVocalTime * 0.18;
      const pauseScale = desiredPauseSum > maxPauseBudget && desiredPauseSum > 0
        ? maxPauseBudget / desiredPauseSum
        : 1.0;
      const pauses = rawPauses.map(p => Math.round(p * pauseScale));
      const totalPauseMs = pauses.reduce((sum, p) => sum + p, 0);
      const singingBudgetMs = Math.max(rawTokens.length * 140, naturalVocalTime - totalPauseMs);

      const weights = rawTokens.map((tok, idx) => {
        const clean = tok.toLowerCase().replace(/[^a-z]/g, '');
        const syl = estimateSyllables(tok);
        const charCount = Math.max(1, clean.length || tok.length);
        let weight = syl * 1.45 + charCount * 0.42;

        if (SHORT_PARTICLES.has(clean)) {
          weight *= 0.65; // Short transition words
        }
        if (/[.,!?;:"'…)]$/.test(tok) || idx === rawTokens.length - 1) {
          weight *= 1.35; // Final/cadence emphasis while pause follows separately
        }
        return Math.max(0.5, weight);
      });

      const totalWeight = weights.reduce((sum, w) => sum + w, 0);
      let accumulatedTime = cur.timestamp_ms;

      words = rawTokens.map((tok, idx) => {
        const share = weights[idx] / totalWeight;
        const wordDuration = Math.max(140, singingBudgetMs * share);
        const start_ms = Math.round(accumulatedTime);
        const end_ms = Math.round(accumulatedTime + wordDuration);
        accumulatedTime = end_ms + pauses[idx];
        return {
          text: tok,
          start_ms,
          end_ms,
        };
      });
    }

    result.push({
      text: cur.rawText,
      timestamp_ms: cur.timestamp_ms,
      words,
    });
  }

  return result;
}
