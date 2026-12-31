//! LRC format parser: [mm:ss.xx] lyric line

use aura_core::ipc::BrowserCaptionTrack;
use serde::{Deserialize, Serialize};

const MAX_CAPTION_CUES: usize = 10_000;

/// A single timed lyric line.
#[derive(Debug, Clone)]
pub struct LrcLine {
    /// Time offset in seconds.
    pub time: f64,
    /// Lyric text at this timestamp.
    pub text: String,
}

/// Word-sync token shape matching the frontend renderer contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WordsyncWord {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

/// Word-sync line shape matching the frontend renderer contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WordsyncLine {
    pub text: String,
    pub timestamp_ms: u64,
    pub words: Vec<WordsyncWord>,
}

/// Convert a browser caption track into plain LRC (`[mm:ss.xx]text`, no `<` word tags),
/// optional structured `WordsyncLine`s, and a sync-mode string (`"word_sync"`, `"line_sync"`, or `"none"`).
#[must_use]
pub fn captions_to_lrc_and_wordsync(
    track: &BrowserCaptionTrack,
) -> (String, Vec<WordsyncLine>, &'static str) {
    let mut cues: Vec<(u64, String, Vec<WordsyncWord>)> = track
        .cues
        .iter()
        .filter_map(|cue| {
            let text = normalize_cue_text(&cue.text);
            if text.is_empty() {
                return None;
            }
            let mut words: Vec<WordsyncWord> = cue
                .words
                .iter()
                .filter_map(|w| {
                    let wtext = normalize_cue_text(&w.text);
                    if wtext.is_empty() {
                        return None;
                    }
                    Some(WordsyncWord {
                        text: wtext,
                        start_ms: w.start_ms,
                        end_ms: w.end_ms.max(w.start_ms),
                    })
                })
                .collect();
            words.sort_by_key(|w| w.start_ms);
            Some((cue.start_ms, text, words))
        })
        .take(MAX_CAPTION_CUES)
        .collect();

    if cues.is_empty() {
        return (String::new(), Vec::new(), "none");
    }

    cues.sort_by_key(|(start_ms, _, _)| *start_ms);

    let has_word_sync = cues.iter().any(|(_, _, words)| {
        words.len() >= 2
            || (words.len() == 1
                && !words[0].text.contains(' ')
                && words[0].end_ms > words[0].start_ms)
    });

    let mut lrc_lines = Vec::with_capacity(cues.len());
    let mut wordsync_lines = if has_word_sync {
        Vec::with_capacity(cues.len())
    } else {
        Vec::new()
    };

    for (start_ms, text, words) in cues {
        let total_cs = start_ms / 10;
        let mins = total_cs / 6000;
        let secs = (total_cs / 100) % 60;
        let cs = total_cs % 100;
        lrc_lines.push(format!("[{mins:02}:{secs:02}.{cs:02}]{text}"));

        if has_word_sync {
            wordsync_lines.push(WordsyncLine {
                text,
                timestamp_ms: start_ms,
                words,
            });
        }
    }

    let mode = if has_word_sync {
        "word_sync"
    } else {
        "line_sync"
    };
    (lrc_lines.join("\n"), wordsync_lines, mode)
}

fn normalize_cue_text(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Parse an LRC string into a sorted list of `LrcLine`s.
pub fn parse_lrc(lrc: &str) -> Vec<LrcLine> {
    let mut lines: Vec<LrcLine> = lrc
        .lines()
        .filter_map(parse_lrc_line)
        .collect();
    lines.sort_by(|a, b| a.time.partial_cmp(&b.time).unwrap_or(std::cmp::Ordering::Equal));
    lines
}

fn parse_lrc_line(line: &str) -> Option<LrcLine> {
    // Format: [mm:ss.xx]text or [mm:ss.xxx]text
    let line = line.trim();
    if !line.starts_with('[') {
        return None;
    }
    let close = line.find(']')?;
    let tag = &line[1..close];
    let text = line[close + 1..].trim().to_string();

    // Parse [mm:ss.xx] or [mm:ss.xxx]
    let parts: Vec<&str> = tag.splitn(2, ':').collect();
    if parts.len() != 2 {
        return None;
    }
    let mins: f64 = parts[0].parse().ok()?;
    let secs: f64 = parts[1].parse().ok()?;
    if !mins.is_finite() || !secs.is_finite() || mins < 0.0 || secs < 0.0 {
        return None;
    }
    Some(LrcLine { time: mins * 60.0 + secs, text })
}

#[cfg(test)]
mod tests {
    use super::*;
    use aura_core::ipc::{CaptionCue, CaptionWord};

    #[test]
    fn parses_basic_lrc() {
        let lrc = "[00:12.34]Hello world\n[00:15.00]Second line\n[invalid]skip";
        let lines = parse_lrc(lrc);
        assert_eq!(lines.len(), 2);
        assert!((lines[0].time - 12.34).abs() < 0.01);
        assert_eq!(lines[0].text, "Hello world");
        assert!((lines[1].time - 15.0).abs() < 0.01);
    }

    #[test]
    fn sorts_by_time() {
        let lrc = "[00:30.00]Later\n[00:10.00]Earlier";
        let lines = parse_lrc(lrc);
        assert!(lines[0].time < lines[1].time);
    }

    #[test]
    fn ignores_non_finite_or_negative_lrc_timestamps() {
        let lrc = "[NaN:00]bad\n[inf:01]bad2\n[-1:00]bad3\n[00:-2.0]bad4\n[00:05.00]good";
        let lines = parse_lrc(lrc);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].text, "good");
    }

    #[test]
    fn converts_line_only_captions_to_plain_lrc() {
        let track = BrowserCaptionTrack {
            video_id: "abc".into(),
            language: "en".into(),
            label: "English".into(),
            is_auto_generated: false,
            source: "youtube_captions".into(),
            cues: vec![
                CaptionCue {
                    start_ms: 15_250,
                    end_ms: 17_000,
                    text: "Second\nline".into(),
                    words: vec![],
                },
                CaptionCue {
                    start_ms: 1_000,
                    end_ms: 3_000,
                    text: "   ".into(),
                    words: vec![],
                },
                CaptionCue {
                    start_ms: 2_340,
                    end_ms: 5_000,
                    text: "First line".into(),
                    words: vec![],
                },
            ],
        };
        let (lrc, ws, mode) = captions_to_lrc_and_wordsync(&track);
        assert_eq!(mode, "line_sync");
        assert!(ws.is_empty());
        assert_eq!(lrc, "[00:02.34]First line\n[00:15.25]Second line");
        assert!(!lrc.contains('<'));
    }

    #[test]
    fn converts_word_timed_captions_to_lrc_and_wordsync() {
        let track = BrowserCaptionTrack {
            video_id: "xyz".into(),
            language: "en".into(),
            label: "English (auto)".into(),
            is_auto_generated: true,
            source: "youtube_captions".into(),
            cues: vec![CaptionCue {
                start_ms: 61_500,
                end_ms: 63_200,
                text: "Hello world".into(),
                words: vec![
                    CaptionWord { text: "world".into(), start_ms: 62_100, end_ms: 63_000 },
                    CaptionWord { text: "Hello".into(), start_ms: 61_500, end_ms: 62_000 },
                ],
            }],
        };
        let (lrc, ws, mode) = captions_to_lrc_and_wordsync(&track);
        assert_eq!(mode, "word_sync");
        assert_eq!(lrc, "[01:01.50]Hello world");
        assert!(!lrc.contains('<'));
        assert_eq!(ws.len(), 1);
        assert_eq!(ws[0].timestamp_ms, 61_500);
        assert_eq!(ws[0].text, "Hello world");
        assert_eq!(ws[0].words[0].text, "Hello");
        assert_eq!(ws[0].words[1].text, "world");
    }

    #[test]
    fn caps_captions_at_ten_thousand_cues() {
        let cues = (0..10_050)
            .map(|i| CaptionCue {
                start_ms: i as u64 * 100,
                end_ms: i as u64 * 100 + 80,
                text: format!("cue {i}"),
                words: vec![],
            })
            .collect();
        let track = BrowserCaptionTrack {
            video_id: "big".into(),
            language: "en".into(),
            label: String::new(),
            is_auto_generated: false,
            source: "youtube_captions".into(),
            cues,
        };
        let (lrc, _, mode) = captions_to_lrc_and_wordsync(&track);
        assert_eq!(mode, "line_sync");
        assert_eq!(lrc.lines().count(), 10_000);
    }
}
