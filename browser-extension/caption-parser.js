// Shared caption parser for Verse's MV3 browser extension and Node unit tests.
// Supports YouTube json3, YouTube XML (<transcript> and <timedtext format="3">),
// WebVTT, HTML entity decoding, and best-track selection.
(function (root) {
  'use strict';

  const MAX_CUES = 10000;
  const MIN_CUE_DURATION_MS = 120;
  const DEFAULT_CUE_DURATION_MS = 2500;

  const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  function decodeHtmlEntities(str) {
    if (str == null) return '';
    const decoded = String(str).replace(
      /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g,
      (match, entity) => {
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          const cp = parseInt(entity.slice(2), 16);
          if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
            return String.fromCodePoint(cp);
          }
          return match;
        }
        if (entity.startsWith('#')) {
          const cp = parseInt(entity.slice(1), 10);
          if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
            return String.fromCodePoint(cp);
          }
          return match;
        }
        const key = entity.toLowerCase();
        return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)
          ? NAMED_ENTITIES[key]
          : match;
      }
    );
    return decoded.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function stripMarkupTags(str) {
    return String(str || '').replace(/<\/?[a-zA-Z][^>]*>/g, '');
  }

  function normalizeCueTimings(cues) {
    if (!cues.length) return [];
    const sorted = cues
      .slice()
      .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms)
      .slice(0, MAX_CUES);

    for (let i = 0; i < sorted.length; i += 1) {
      const cue = sorted[i];
      cue.start_ms = Math.max(0, Math.round(cue.start_ms));
      cue.end_ms = Math.max(cue.start_ms + MIN_CUE_DURATION_MS, Math.round(cue.end_ms));

      if (i + 1 < sorted.length) {
        const nextStart = Math.max(0, Math.round(sorted[i + 1].start_ms));
        if (cue.end_ms > nextStart) {
          cue.end_ms = Math.max(cue.start_ms + MIN_CUE_DURATION_MS, nextStart);
        }
      }

      if (Array.isArray(cue.words) && cue.words.length > 0) {
        for (let w = 0; w < cue.words.length; w += 1) {
          const word = cue.words[w];
          word.start_ms = Math.max(cue.start_ms, Math.min(cue.end_ms, Math.round(word.start_ms)));
          const nextWordStart =
            w + 1 < cue.words.length
              ? Math.max(word.start_ms, Math.min(cue.end_ms, Math.round(cue.words[w + 1].start_ms)))
              : cue.end_ms;
          word.end_ms = Math.max(
            word.start_ms,
            Math.min(nextWordStart, Math.round(word.end_ms))
          );
        }
      }
    }
    return sorted;
  }

  function buildWordsFromTimedSegments(segments, cueStartMs, cueEndMs) {
    const valid = [];
    let hasPositiveOffset = false;
    const distinctStarts = new Set();

    for (const seg of segments) {
      const tokens = seg.text.split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      const offsetMs = Number.isFinite(seg.offsetMs) && seg.offsetMs > 0 ? Math.round(seg.offsetMs) : 0;
      if (offsetMs > 0) hasPositiveOffset = true;
      const segStart = Math.max(cueStartMs, cueStartMs + offsetMs);
      distinctStarts.add(segStart);
      valid.push({ tokens, startMs: segStart });
    }

    if (!valid.length || (!hasPositiveOffset && distinctStarts.size < 2)) {
      return [];
    }

    const words = [];
    for (let i = 0; i < valid.length; i += 1) {
      const item = valid[i];
      const segStart = item.startMs;
      const segEnd =
        i + 1 < valid.length
          ? Math.max(segStart, valid[i + 1].startMs)
          : Math.max(segStart, cueEndMs);
      const count = item.tokens.length;
      const span = Math.max(0, segEnd - segStart);

      for (let t = 0; t < count; t += 1) {
        const wStart = count === 1 ? segStart : Math.round(segStart + (span * t) / count);
        const wEnd = count === 1 ? segEnd : Math.round(segStart + (span * (t + 1)) / count);
        words.push({
          text: item.tokens[t],
          start_ms: wStart,
          end_ms: Math.max(wStart, wEnd),
        });
      }
    }
    return words;
  }

  function parseJson3Captions(jsonData) {
    if (!jsonData) return [];
    let data = jsonData;
    if (typeof jsonData === 'string') {
      try {
        data = JSON.parse(jsonData);
      } catch (_err) {
        return [];
      }
    }
    if (!data || !Array.isArray(data.events)) return [];

    const cues = [];
    for (const event of data.events) {
      if (cues.length >= MAX_CUES) break;
      if (!event || !Array.isArray(event.segs) || event.segs.length === 0) continue;

      const rawStart = Number(event.tStartMs);
      const startMs = Number.isFinite(rawStart) && rawStart >= 0 ? Math.round(rawStart) : 0;
      const rawDur = Number(event.dDurationMs);
      const durMs =
        Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : DEFAULT_CUE_DURATION_MS;
      const endMs = Math.max(startMs + MIN_CUE_DURATION_MS, startMs + durMs);

      const segments = [];
      let rawCombined = '';
      for (const seg of event.segs) {
        if (!seg || typeof seg.utf8 !== 'string') continue;
        rawCombined += seg.utf8;
        const cleaned = decodeHtmlEntities(seg.utf8);
        if (!cleaned) continue;
        const rawOffset = Number(seg.tOffsetMs);
        segments.push({
          text: cleaned,
          offsetMs: Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0,
        });
      }

      const cueText = decodeHtmlEntities(rawCombined);
      if (!cueText) continue;

      const words = buildWordsFromTimedSegments(segments, startMs, endMs);
      cues.push({
        start_ms: startMs,
        end_ms: endMs,
        text: cueText,
        words,
      });
    }

    return normalizeCueTimings(cues);
  }

  function parseXmlAttributes(attrString) {
    const attrs = {};
    const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrString)) !== null) {
      attrs[m[1]] = m[2] !== undefined ? m[2] : m[3];
    }
    return attrs;
  }

  function parseXmlCaptions(xmlText) {
    if (!xmlText || typeof xmlText !== 'string') return [];
    const cues = [];

    // Format 1: YouTube <timedtext format="3"><p t="..." d="..."><s>...</s></p></timedtext>
    const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    let pMatch;
    while ((pMatch = pRe.exec(xmlText)) !== null) {
      if (cues.length >= MAX_CUES) break;
      const attrs = parseXmlAttributes(pMatch[1]);
      if (attrs.t === undefined) continue;
      const rawStart = Number(attrs.t);
      if (!Number.isFinite(rawStart) || rawStart < 0) continue;
      const startMs = Math.round(rawStart);
      const rawDur = attrs.d !== undefined ? Number(attrs.d) : DEFAULT_CUE_DURATION_MS;
      const durMs =
        Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : DEFAULT_CUE_DURATION_MS;
      const endMs = Math.max(startMs + MIN_CUE_DURATION_MS, startMs + durMs);

      const inner = pMatch[2];
      const sRe = /<s\b([^>]*)>([\s\S]*?)<\/s>/gi;
      const segments = [];
      let sMatch;
      let hasSpanTag = false;
      let combinedRaw = '';

      while ((sMatch = sRe.exec(inner)) !== null) {
        hasSpanTag = true;
        const sAttrs = parseXmlAttributes(sMatch[1]);
        const sRaw = stripMarkupTags(sMatch[2]);
        combinedRaw += sRaw;
        const cleaned = decodeHtmlEntities(sRaw);
        if (!cleaned) continue;
        const rawOffset = sAttrs.t !== undefined ? Number(sAttrs.t) : 0;
        segments.push({
          text: cleaned,
          offsetMs: Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0,
        });
      }

      const cueText = hasSpanTag
        ? decodeHtmlEntities(combinedRaw)
        : decodeHtmlEntities(stripMarkupTags(inner));
      if (!cueText) continue;

      const words = hasSpanTag ? buildWordsFromTimedSegments(segments, startMs, endMs) : [];
      cues.push({
        start_ms: startMs,
        end_ms: endMs,
        text: cueText,
        words,
      });
    }

    if (cues.length > 0) {
      return normalizeCueTimings(cues);
    }

    // Format 2: Legacy YouTube <transcript><text start="..." dur="...">...</text></transcript>
    const textRe = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
    let tMatch;
    while ((tMatch = textRe.exec(xmlText)) !== null) {
      if (cues.length >= MAX_CUES) break;
      const attrs = parseXmlAttributes(tMatch[1]);
      if (attrs.start === undefined) continue;
      const startSec = Number(attrs.start);
      if (!Number.isFinite(startSec) || startSec < 0) continue;
      const startMs = Math.round(startSec * 1000);
      const durSec = attrs.dur !== undefined ? Number(attrs.dur) : NaN;
      const durMs =
        Number.isFinite(durSec) && durSec > 0
          ? Math.round(durSec * 1000)
          : DEFAULT_CUE_DURATION_MS;
      const endMs = Math.max(startMs + MIN_CUE_DURATION_MS, startMs + durMs);

      const rawText = stripMarkupTags(tMatch[2]);
      const cueText = decodeHtmlEntities(rawText);
      if (!cueText) continue;

      cues.push({
        start_ms: startMs,
        end_ms: endMs,
        text: cueText,
        words: [],
      });
    }

    return normalizeCueTimings(cues);
  }

  function parseVttTimestampMs(hours, mins, secs, millis) {
    const h = hours ? parseInt(hours, 10) : 0;
    const m = parseInt(mins, 10);
    const s = parseInt(secs, 10);
    const ms = parseInt(millis, 10);
    return ((h * 60 + m) * 60 + s) * 1000 + ms;
  }

  function parseVttCaptions(vttText) {
    if (!vttText || typeof vttText !== 'string') return [];
    const lines = vttText.replace(/^\uFEFF/, '').split(/\r?\n/);
    const timingRe =
      /^(?:(\d{1,}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{1,}):)?(\d{2}):(\d{2})[.,](\d{3})(?:\s|$)/;

    const cues = [];
    let i = 0;

    while (i < lines.length && cues.length < MAX_CUES) {
      const line = lines[i].trim();
      if (
        !line ||
        line === 'WEBVTT' ||
        line.startsWith('WEBVTT ') ||
        line.startsWith('NOTE') ||
        line.startsWith('STYLE') ||
        line.startsWith('REGION')
      ) {
        if (line.startsWith('NOTE') || line.startsWith('STYLE') || line.startsWith('REGION')) {
          while (i < lines.length && lines[i].trim() !== '') i += 1;
        }
        i += 1;
        continue;
      }

      let timingMatch = line.match(timingRe);
      if (!timingMatch && i + 1 < lines.length) {
        // Optional cue identifier line preceding the timestamp line.
        timingMatch = lines[i + 1].trim().match(timingRe);
        if (timingMatch) i += 1;
      }

      if (!timingMatch) {
        i += 1;
        continue;
      }

      const startMs = parseVttTimestampMs(
        timingMatch[1],
        timingMatch[2],
        timingMatch[3],
        timingMatch[4]
      );
      const endMs = Math.max(
        startMs + MIN_CUE_DURATION_MS,
        parseVttTimestampMs(timingMatch[5], timingMatch[6], timingMatch[7], timingMatch[8])
      );

      i += 1;
      const bodyLines = [];
      while (i < lines.length && lines[i].trim() !== '') {
        bodyLines.push(lines[i]);
        i += 1;
      }

      const joinedRaw = bodyLines.join(' ').replace(/<\d{1,}:\d{2}:\d{2}[.,]\d{3}>/g, '');
      const text = decodeHtmlEntities(stripMarkupTags(joinedRaw));
      if (!text) continue;

      cues.push({
        start_ms: startMs,
        end_ms: endMs,
        text,
        words: [],
      });
    }

    return normalizeCueTimings(cues);
  }

  function normalizeLang(lang) {
    return String(lang || '')
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');
  }

  function baseLang(lang) {
    const norm = normalizeLang(lang);
    return norm ? norm.split('-')[0] : '';
  }

  function isAsrTrack(track) {
    if (!track) return false;
    if (track.isAutoGenerated === true || track.is_auto_generated === true) return true;
    const kind = String(track.kind || '').toLowerCase();
    return kind === 'asr';
  }

  function trackLang(track) {
    return normalizeLang(track && (track.languageCode || track.language || track.lang));
  }

  function pickBestCaptionTrack(tracks, preferredLang = 'auto') {
    if (!Array.isArray(tracks) || tracks.length === 0) return null;
    const candidates = tracks.filter((t) => t && typeof t === 'object');
    if (!candidates.length) return null;

    const pref = normalizeLang(preferredLang);
    const targetLangs = [];

    if (pref && pref !== 'auto') {
      targetLangs.push(pref);
    } else {
      targetLangs.push('en');
      const docLang =
        root &&
        root.document &&
        root.document.documentElement &&
        normalizeLang(root.document.documentElement.lang);
      if (docLang && !targetLangs.includes(docLang)) {
        targetLangs.push(docLang);
      }
    }

    // Tier order per target language:
    // 1) exact language match, manual
    // 2) base language match, manual
    // 3) exact language match, ASR
    // 4) base language match, ASR
    for (const target of targetLangs) {
      const targetBase = baseLang(target);
      const exactManual = candidates.find(
        (t) => !isAsrTrack(t) && trackLang(t) === target
      );
      if (exactManual) return exactManual;

      const baseManual = candidates.find(
        (t) => !isAsrTrack(t) && targetBase && baseLang(trackLang(t)) === targetBase
      );
      if (baseManual) return baseManual;

      const exactAsr = candidates.find(
        (t) => isAsrTrack(t) && trackLang(t) === target
      );
      if (exactAsr) return exactAsr;

      const baseAsr = candidates.find(
        (t) => isAsrTrack(t) && targetBase && baseLang(trackLang(t)) === targetBase
      );
      if (baseAsr) return baseAsr;
    }

    const firstManual = candidates.find((t) => !isAsrTrack(t));
    if (firstManual) return firstManual;

    return candidates[0];
  }

  const exported = {
    decodeHtmlEntities,
    parseJson3Captions,
    parseXmlCaptions,
    parseVttCaptions,
    pickBestCaptionTrack,
  };

  root.VerseCaptionParser = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
