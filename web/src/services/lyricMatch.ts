import { LyricLine } from '../types/aurastage';

export interface ActiveLyricState {
  line: LyricLine;
  lineIdx: number;
  activeWordIdx: number;
}

/**
 * Resolve the currently active lyric line and word index.
 * Never returns blank after track end; if running with the short (<20s) built-in
 * demo lyrics on an unlyriced stream/video, loops cleanly so visuals stay active.
 */
export function resolveActiveLine(
  lines: LyricLine[],
  currentTimeMs: number
): ActiveLyricState | null {
  if (!lines || lines.length === 0) return null;

  const lastLine = lines[lines.length - 1];
  const lastWord = lastLine.words[lastLine.words.length - 1];
  const lastEndMs = lastWord ? lastWord.end_ms : lastLine.timestamp_ms + 4000;

  let tMs = Math.max(0, currentTimeMs);
  if (lastEndMs < 20000 && tMs > lastEndMs + 1500) {
    tMs = tMs % (lastEndMs + 1200);
  }

  // Only show brief intro placeholder right at track start
  if (tMs < Math.max(0, lines[0].timestamp_ms - 600)) {
    return null;
  }

  for (let lIdx = 0; lIdx < lines.length; lIdx++) {
    const line = lines[lIdx];
    const nextLine = lines[lIdx + 1];
    const lineEnd = nextLine ? nextLine.timestamp_ms : lastEndMs + 4000;
    if (tMs >= line.timestamp_ms && tMs < lineEnd) {
      let activeWordIdx = 0;
      for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
        if (tMs >= line.words[wIdx].start_ms) {
          activeWordIdx = wIdx;
        }
      }
      return { line, lineIdx: lIdx, activeWordIdx };
    }
  }

  return {
    line: lastLine,
    lineIdx: lines.length - 1,
    activeWordIdx: Math.max(0, lastLine.words.length - 1),
  };
}
