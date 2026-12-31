//! Metadata sanitization for YouTube and YouTube Music titles and channel names.

/// Ordered longest-first so compound phrases match before shorter substrings.
const VIDEO_TAGS: &[&str] = &[
    "official music video",
    "official lyric video",
    "official video",
    "official audio",
    "music video",
    "lyric video",
    "video song",
    "full song",
    "visualizer",
    "remastered",
    "explicit",
    "lyrics",
    "audio",
    "live",
    "m/v",
    "mv",
    "hd",
    "4k",
    "8k",
    "hq",
];

/// Video tags that unambiguously mark a YouTube upload rather than a clean album track suffix.
const STRONG_YT_TAGS: &[&str] = &[
    "official music video",
    "official lyric video",
    "official video",
    "official audio",
    "music video",
    "lyric video",
    "video song",
    "full song",
    "visualizer",
    "lyrics",
    "m/v",
    "mv",
];

const GENERIC_ARTISTS: &[&str] = &["youtube", "youtube music", "unknown", "unknown artist"];

const AGGREGATOR_CHANNELS: &[&str] = &[
    "7clouds",
    "trap nation",
    "chill nation",
    "bass nation",
    "house nation",
    "mrsuicidesheep",
    "suicidesheep",
    "majestic casual",
    "proximity",
    "nocopyrightsounds",
    "ncs",
    "colorsxstudios",
    "syrebralvibes",
    "cloudkid",
    "unique vibes",
    "uniquevibes",
    "cassy lyrics",
    "cake lyrics",
    "polar records",
];

const TITLE_SEPARATORS: &[&str] = &[" - ", " – ", " — "];

/// Clean YouTube-style video tags and channel suffixes from `(raw_title, raw_artist)`.
/// Non-YouTube clean titles pass through unchanged.
#[must_use]
pub fn sanitize_youtube_metadata(raw_title: &str, raw_artist: &str) -> (String, String) {
    let trimmed_title = raw_title.trim();
    let trimmed_artist = raw_artist.trim();

    let (mut clean_title, title_had_strong_tag) = strip_video_tags(trimmed_title);
    if clean_title.is_empty() {
        clean_title = trimmed_title.to_string();
    }

    let (mut clean_artist, artist_had_channel_suffix) = strip_channel_suffix(trimmed_artist);

    if let Some((lhs, rhs)) = split_title_once(&clean_title) {
        if !lhs.is_empty() && !rhs.is_empty() {
            let should_extract = should_split_artist_from_title(
                trimmed_artist,
                &clean_artist,
                artist_had_channel_suffix,
                title_had_strong_tag,
                lhs,
                rhs,
            );
            if should_extract {
                clean_artist = lhs.to_string();
                clean_title = rhs.to_string();
            }
        }
    }

    (collapse_whitespace(&clean_title), collapse_whitespace(&clean_artist))
}

fn should_split_artist_from_title(
    raw_artist: &str,
    clean_artist: &str,
    artist_had_channel_suffix: bool,
    title_had_strong_tag: bool,
    lhs: &str,
    rhs: &str,
) -> bool {
    if raw_artist.is_empty() || clean_artist.is_empty() {
        return true;
    }

    let raw_lower = raw_artist.to_lowercase();
    let clean_lower = clean_artist.to_lowercase();
    let lhs_lower = lhs.to_lowercase();

    if GENERIC_ARTISTS.contains(&raw_lower.as_str())
        || GENERIC_ARTISTS.contains(&clean_lower.as_str())
    {
        return true;
    }

    if artist_had_channel_suffix {
        return true;
    }

    if is_aggregator_channel(&raw_lower) || is_aggregator_channel(&clean_lower) {
        return true;
    }

    if clean_lower.starts_with(&lhs_lower) {
        return true;
    }

    let compact_artist = compact_alnum(&clean_lower);
    let compact_lhs = compact_alnum(&lhs_lower);
    if !compact_lhs.is_empty()
        && !compact_artist.is_empty()
        && (compact_artist.starts_with(&compact_lhs) || compact_lhs.starts_with(&compact_artist))
    {
        return true;
    }

    if title_had_strong_tag && !looks_like_track_suffix(rhs) {
        let compact_rhs = compact_alnum(&rhs.to_lowercase());
        if compact_artist != compact_rhs && !compact_rhs.contains(&compact_artist) {
            return true;
        }
    }

    false
}

fn is_aggregator_channel(lower: &str) -> bool {
    AGGREGATOR_CHANNELS.contains(&lower)
        || lower.contains("lyrics")
        || lower.contains("vevo")
        || lower.ends_with(" - topic")
}

fn looks_like_track_suffix(rhs: &str) -> bool {
    let lower = rhs.trim().to_lowercase();
    lower.starts_with("part ")
        || lower.starts_with("pt ")
        || lower.starts_with("pt.")
        || lower.starts_with("act ")
        || matches!(lower.as_str(), "intro" | "outro" | "interlude" | "acoustic" | "instrumental")
}

fn split_title_once(title: &str) -> Option<(&str, &str)> {
    let mut earliest: Option<(usize, &str)> = None;
    for sep in TITLE_SEPARATORS {
        if let Some(idx) = title.find(sep) {
            match earliest {
                None => earliest = Some((idx, sep)),
                Some((best_idx, _)) if idx < best_idx => earliest = Some((idx, sep)),
                _ => {}
            }
        }
    }
    let (idx, sep) = earliest?;
    let lhs = title[..idx].trim();
    let rhs = title[idx + sep.len()..].trim();
    Some((lhs, rhs))
}

fn strip_channel_suffix(raw_artist: &str) -> (String, bool) {
    let mut artist = raw_artist.trim().to_string();
    if artist.is_empty() {
        return (artist, false);
    }

    let mut stripped = false;

    // Trailing " - Topic" (case-insensitive)
    if artist.len() > " - topic".len() {
        let tail_start = artist.len() - " - topic".len();
        if artist.is_char_boundary(tail_start)
            && artist[tail_start..].eq_ignore_ascii_case(" - topic")
        {
            let prefix = artist[..tail_start].trim();
            if !prefix.is_empty() {
                artist = prefix.to_string();
                stripped = true;
            }
        }
    }

    // Trailing " Official" (case-insensitive)
    if artist.len() > " official".len() {
        let tail_start = artist.len() - " official".len();
        if artist.is_char_boundary(tail_start)
            && artist[tail_start..].eq_ignore_ascii_case(" official")
        {
            let prefix = artist[..tail_start].trim();
            if !prefix.is_empty() {
                artist = prefix.to_string();
                stripped = true;
            }
        }
    }

    // Trailing "VEVO" / "Vevo" (or whitespace + VEVO case-insensitive)
    if artist.len() > 4 {
        let tail_start = artist.len() - 4;
        if artist.is_char_boundary(tail_start) {
            let tail = &artist[tail_start..];
            let preceded_by_space = artist[..tail_start].ends_with(char::is_whitespace);
            let is_vevo_suffix = tail == "VEVO"
                || tail == "Vevo"
                || (preceded_by_space && tail.eq_ignore_ascii_case("vevo"));
            if is_vevo_suffix {
                let prefix = artist[..tail_start].trim();
                if !prefix.is_empty() {
                    artist = if !prefix.contains(char::is_whitespace) && !preceded_by_space {
                        split_camel_case(prefix)
                    } else {
                        prefix.to_string()
                    };
                    stripped = true;
                }
            }
        }
    }

    (collapse_whitespace(&artist), stripped)
}

fn split_camel_case(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len() + 4);
    for (i, &ch) in chars.iter().enumerate() {
        if i > 0 && ch.is_ascii_uppercase() && chars[i - 1].is_ascii_lowercase() {
            out.push(' ');
        }
        out.push(ch);
    }
    out
}

fn strip_video_tags(input: &str) -> (String, bool) {
    let (without_groups, group_had_strong) = strip_bracketed_tags(input);
    let (without_pipes, pipe_had_strong) = strip_pipe_tags(&without_groups);
    (collapse_whitespace(&without_pipes), group_had_strong || pipe_had_strong)
}

fn strip_bracketed_tags(input: &str) -> (String, bool) {
    let mut out = String::with_capacity(input.len());
    let mut had_strong = false;
    let mut chars = input.char_indices().peekable();

    while let Some((idx, ch)) = chars.next() {
        if ch == '(' || ch == '[' {
            let close_ch = if ch == '(' { ')' } else { ']' };
            if let Some(rel_end) = input[idx + ch.len_utf8()..].find(close_ch) {
                let inner_start = idx + ch.len_utf8();
                let inner_end = inner_start + rel_end;
                let inner = &input[inner_start..inner_end];
                let (is_tag, strong) = classify_tag_phrase(inner);
                if is_tag {
                    had_strong |= strong;
                    // Advance iterator past closing bracket.
                    while let Some(&(next_idx, _)) = chars.peek() {
                        if next_idx <= inner_end {
                            chars.next();
                        } else {
                            break;
                        }
                    }
                    out.push(' ');
                    continue;
                }
            }
        }
        out.push(ch);
    }

    (out, had_strong)
}

fn strip_pipe_tags(input: &str) -> (String, bool) {
    if !input.contains('|') {
        return (input.to_string(), false);
    }

    let mut kept = Vec::new();
    let mut stripped_any = false;
    let mut had_strong = false;

    for seg in input.split('|') {
        let trimmed = seg.trim();
        if trimmed.is_empty() {
            continue;
        }
        let (is_tag, strong) = classify_tag_phrase(trimmed);
        if is_tag {
            stripped_any = true;
            had_strong |= strong;
        } else {
            kept.push(trimmed);
        }
    }

    if !stripped_any {
        return (input.to_string(), false);
    }
    if kept.is_empty() {
        return (input.to_string(), had_strong);
    }
    (kept.join(" | "), had_strong)
}

/// Returns `(is_pure_video_tag_phrase, contained_strong_yt_tag)`.
fn classify_tag_phrase(raw: &str) -> (bool, bool) {
    let mut working = format!(" {} ", raw.to_lowercase());
    let mut matched_any = false;
    let mut matched_strong = false;
    let mut matched_remastered = false;

    for &tag in VIDEO_TAGS {
        if let Some(replaced) = remove_whole_phrase(&working, tag) {
            working = replaced;
            matched_any = true;
            if tag == "remastered" {
                matched_remastered = true;
            }
            if STRONG_YT_TAGS.contains(&tag) {
                matched_strong = true;
            }
        }
    }

    if !matched_any {
        return (false, false);
    }

    // Permit connector words/punctuation and an optional 4-digit year after "remastered".
    let leftover_tokens: Vec<&str> = working
        .split(|c: char| c.is_whitespace() || matches!(c, '|' | ',' | '-' | '–' | '—' | '&' | '+' | '/'))
        .filter(|t| !t.is_empty())
        .collect();

    let all_ignorable = leftover_tokens.iter().all(|tok| {
        if matched_remastered && tok.len() == 4 && tok.bytes().all(|b| b.is_ascii_digit()) {
            return true;
        }
        matched_any && matches!(*tok, "official" | "video")
    });

    (all_ignorable, all_ignorable && matched_strong)
}

fn remove_whole_phrase(haystack: &str, phrase: &str) -> Option<String> {
    let mut current = haystack.to_string();
    let mut removed = false;
    let mut search_from = 0;

    while let Some(rel) = current[search_from..].find(phrase) {
        let start = search_from + rel;
        let end = start + phrase.len();
        let before_ok = current[..start]
            .chars()
            .next_back()
            .is_none_or(|c| !c.is_alphanumeric());
        let after_ok = current[end..]
            .chars()
            .next()
            .is_none_or(|c| !c.is_alphanumeric());

        if before_ok && after_ok {
            current.replace_range(start..end, " ");
            removed = true;
            search_from = start;
        } else {
            search_from = end;
        }
    }

    if removed {
        Some(current)
    } else {
        None
    }
}

fn compact_alnum(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect()
}

fn collapse_whitespace(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_video_tags_and_vevo_and_splits_title() {
        assert_eq!(
            sanitize_youtube_metadata("The Weeknd - Blinding Lights (Official Video)", "TheWeekndVEVO"),
            ("Blinding Lights".to_string(), "The Weeknd".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Song (Official Music Video) [4K] | HD | Explicit", "ColdplayVEVO"),
            ("Song".to_string(), "Coldplay".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Love Story (Official Lyric Video)", "TaylorSwiftVEVO"),
            ("Love Story".to_string(), "Taylor Swift".to_string())
        );
    }

    #[test]
    fn strips_all_listed_tags_case_insensitive() {
        let tags = [
            "(official music video)",
            "[Official Video]",
            "(OFFICIAL AUDIO)",
            "[official lyric video]",
            "(Lyric Video)",
            "[Lyrics]",
            "(Visualizer)",
            "[Music Video]",
            "(MV)",
            "[M/V]",
            "(HD)",
            "[4K]",
            "(8K)",
            "[HQ]",
            "(Audio)",
            "[Explicit]",
            "(Remastered)",
            "[Live]",
            "(Full Song)",
            "[Video Song]",
        ];
        for tag in tags {
            let raw = format!("Midnight City {tag}");
            let (title, artist) = sanitize_youtube_metadata(&raw, "M83");
            assert_eq!(title, "Midnight City", "failed for tag {tag}");
            assert_eq!(artist, "M83");
        }
        assert_eq!(
            sanitize_youtube_metadata("Midnight City | Official Audio | 4K | Lyrics", "M83 Official"),
            ("Midnight City".to_string(), "M83".to_string())
        );
    }

    #[test]
    fn handles_topic_aggregator_generic_and_empty_artist() {
        assert_eq!(
            sanitize_youtube_metadata("Creep", "Radiohead - Topic"),
            ("Creep".to_string(), "Radiohead".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Coldplay - Viva La Vida (Lyrics)", "7clouds"),
            ("Viva La Vida".to_string(), "Coldplay".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Coldplay – Viva La Vida", "YouTube Music"),
            ("Viva La Vida".to_string(), "Coldplay".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Coldplay — Viva La Vida", ""),
            ("Viva La Vida".to_string(), "Coldplay".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Daft Punk - Instant Crush (Official Video)", "RandomChannel"),
            ("Instant Crush".to_string(), "Daft Punk".to_string())
        );
    }

    #[test]
    fn preserves_non_youtube_clean_titles() {
        assert_eq!(
            sanitize_youtube_metadata("Bohemian Rhapsody", "Queen"),
            ("Bohemian Rhapsody".to_string(), "Queen".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Shine On You Crazy Diamond - Part 1", "Pink Floyd"),
            ("Shine On You Crazy Diamond - Part 1".to_string(), "Pink Floyd".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Shine On You Crazy Diamond - Part 1 (Remastered 2011)", "Pink Floyd"),
            ("Shine On You Crazy Diamond - Part 1".to_string(), "Pink Floyd".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("(Don't Fear) The Reaper", "Blue Öyster Cult"),
            ("(Don't Fear) The Reaper".to_string(), "Blue Öyster Cult".to_string())
        );
        assert_eq!(
            sanitize_youtube_metadata("Live Forever", "Oasis"),
            ("Live Forever".to_string(), "Oasis".to_string())
        );
    }
}
