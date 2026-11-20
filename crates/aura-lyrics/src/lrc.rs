//! LRC format parser: [mm:ss.xx] lyric line

/// A single timed lyric line.
#[derive(Debug, Clone)]
pub struct LrcLine {
    /// Time offset in seconds.
    pub time: f64,
    /// Lyric text at this timestamp.
    pub text: String,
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
    Some(LrcLine { time: mins * 60.0 + secs, text })
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
