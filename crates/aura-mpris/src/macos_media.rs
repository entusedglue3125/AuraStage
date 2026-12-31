//! macOS media session poller and controller backed by `osascript` (AppleScript).
//!
//! Polls **Apple Music** (`Music`) and **Spotify** without launching closed apps,
//! respects Automation permission failures cleanly, and exposes the same public API
//! shape as the Windows SMTC backend (no D-Bus connection handle).

use aura_core::{
    state::{channel, NowPlayingState},
    track::{sanitize_artwork_url, Track},
};
use std::{
    collections::HashSet,
    process::Stdio,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::AsyncWriteExt,
    process::Command,
    sync::watch,
    time::{self, Duration},
};
use tracing::{debug, warn};

const POLL_INTERVAL_PLAYING_MS: u64 = 350;
const POLL_INTERVAL_IDLE_MS: u64 = 800;
const POLL_INTERVAL_DISCONNECTED_MS: u64 = 1_500;
const POLL_INTERVAL_PERM_DENIED_MS: u64 = 5_000;
const OSASCRIPT_TIMEOUT: Duration = Duration::from_secs(2);
const MAX_SEEK_SECONDS: f64 = 1_000_000.0;

const FIELD_SEP: char = '\x1f';
const RECORD_SEP: char = '\x1e';

/// Canonical source identifier for Apple Music tracks.
pub const SOURCE_MUSIC: &str = "music";
/// Canonical source identifier for Spotify tracks.
pub const SOURCE_SPOTIFY: &str = "spotify";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum MacPlayer {
    Music,
    Spotify,
}

impl MacPlayer {
    fn app_name(self) -> &'static str {
        match self {
            Self::Music => "Music",
            Self::Spotify => "Spotify",
        }
    }

    fn source_id(self) -> &'static str {
        match self {
            Self::Music => SOURCE_MUSIC,
            Self::Spotify => SOURCE_SPOTIFY,
        }
    }

    fn from_identifier(raw: &str) -> Option<Self> {
        let lower = raw.trim().to_ascii_lowercase();
        if lower.is_empty() {
            return None;
        }
        if lower == "music"
            || lower == "apple_music"
            || lower == "apple music"
            || lower == "apple.music"
            || lower.contains("com.apple.music")
        {
            Some(Self::Music)
        } else if lower == "spotify" || lower.contains("com.spotify.client") {
            Some(Self::Spotify)
        } else {
            None
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
enum PollRecord {
    Ok {
        player: MacPlayer,
        state: String,
        title: Option<String>,
        artist: Option<String>,
        album: Option<String>,
        position: f64,
        duration: f64,
        volume: f64,
        artwork_url: Option<String>,
    },
    PermissionDenied {
        player: MacPlayer,
    },
    Error {
        player: MacPlayer,
        code: String,
        message: String,
    },
}

/// Clamp normalized volume into [0.0, 1.0].
pub fn clamp_volume(volume: f64) -> f64 {
    if volume.is_finite() {
        volume.clamp(0.0, 1.0)
    } else {
        1.0
    }
}

/// Convert a relative seek delta in seconds to microseconds.
pub fn seek_offset_micros(delta_seconds: f64) -> i64 {
    if delta_seconds.is_finite() {
        (delta_seconds * 1_000_000.0).round() as i64
    } else {
        0
    }
}

/// Async media poller for macOS using `osascript`.
pub struct MprisPoller {
    tx: watch::Sender<NowPlayingState>,
}

impl MprisPoller {
    /// Create a new macOS poller and its reactive state receiver.
    pub async fn connect() -> anyhow::Result<(Self, watch::Receiver<NowPlayingState>)> {
        let (tx, rx) = channel();
        Ok((Self { tx }, rx))
    }

    /// Run the adaptive polling loop forever. Cancel via task handle.
    pub async fn run(self) {
        let mut last_active: Option<MacPlayer> = None;
        let mut warned_perm: HashSet<MacPlayer> = HashSet::new();
        let mut consecutive_errors: u32 = 0;

        loop {
            let sleep_ms = match run_osascript(POLL_SCRIPT).await {
                Ok(stdout) => {
                    consecutive_errors = 0;
                    let now = unix_now_secs();
                    let parsed = parse_poll_output(&stdout, last_active, now);

                    for player in &parsed.perm_denied {
                        if warned_perm.insert(*player) {
                            warn!(
                                app = player.app_name(),
                                "macOS Automation permission denied (-1743); grant access in System Settings > Privacy & Security > Automation"
                            );
                        }
                    }
                    for (player, code, msg) in &parsed.errors {
                        debug!(app = player.app_name(), code = %code, "osascript poll error: {msg}");
                    }
                    if let Some(p) = parsed.active {
                        last_active = Some(p);
                        warned_perm.remove(&p);
                    }

                    let playing = parsed.state.track.as_ref().is_some_and(|t| t.playing);
                    let connected = parsed.state.player_connected;
                    let perm_blocked = !connected && !parsed.perm_denied.is_empty();

                    self.tx.send_if_modified(|cur| {
                        if *cur != parsed.state {
                            *cur = parsed.state;
                            true
                        } else {
                            false
                        }
                    });

                    if playing {
                        POLL_INTERVAL_PLAYING_MS
                    } else if perm_blocked {
                        POLL_INTERVAL_PERM_DENIED_MS
                    } else if connected {
                        POLL_INTERVAL_IDLE_MS
                    } else {
                        POLL_INTERVAL_DISCONNECTED_MS
                    }
                }
                Err(e) => {
                    consecutive_errors = consecutive_errors.saturating_add(1);
                    let msg = e.to_string();
                    let perm_err = is_permission_error(&msg);
                    if perm_err {
                        let guessed = if msg.to_ascii_lowercase().contains("spotify") {
                            MacPlayer::Spotify
                        } else {
                            MacPlayer::Music
                        };
                        if warned_perm.insert(guessed) {
                            warn!(
                                app = guessed.app_name(),
                                "macOS Automation permission error while polling media players: {msg}"
                            );
                        }
                    } else {
                        debug!("macOS media poll failed (attempt {consecutive_errors}): {msg}");
                    }
                    // Clear state immediately on permission denial or after 2 consecutive errors
                    // so a single transient osascript timeout does not flicker the UI.
                    if perm_err || consecutive_errors >= 2 {
                        self.tx.send_if_modified(|cur| {
                            let idle = NowPlayingState::default();
                            if *cur != idle {
                                *cur = idle;
                                true
                            } else {
                                false
                            }
                        });
                    }
                    if perm_err {
                        POLL_INTERVAL_PERM_DENIED_MS
                    } else {
                        POLL_INTERVAL_IDLE_MS
                    }
                }
            };

            time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    }
}

/// Send a playback action to the active macOS media player (preferring Playing).
pub async fn send_player_action(action: &str) -> anyhow::Result<()> {
    send_player_action_to(action, None).await
}

/// Send a playback action preferring `preferred_app` when no other player is Playing.
pub async fn send_player_action_to(action: &str, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let preferred = preferred_app.and_then(MacPlayer::from_identifier);
    let Some(script) = build_action_script(action, preferred) else {
        debug!(action = %action, "Ignoring unsupported macOS playback action");
        return Ok(());
    };
    dispatch_control_script(&script, "action").await
}

/// Set absolute playback position (in seconds) on the active/preferred macOS player.
pub async fn set_position_to(position_seconds: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    if !position_seconds.is_finite() {
        return Ok(());
    }
    let preferred = preferred_app.and_then(MacPlayer::from_identifier);
    let script = build_set_position_script(position_seconds, preferred);
    dispatch_control_script(&script, "set_position").await
}

/// Seek relative offset (in seconds) on the active/preferred macOS player.
pub async fn seek_relative_to(delta_seconds: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    if !delta_seconds.is_finite() {
        return Ok(());
    }
    let preferred = preferred_app.and_then(MacPlayer::from_identifier);
    let script = build_seek_relative_script(delta_seconds, preferred);
    dispatch_control_script(&script, "seek_relative").await
}

/// Set player volume [0.0..=1.0] on the active/preferred macOS player.
pub async fn set_volume_to(volume: f64, preferred_app: Option<&str>) -> anyhow::Result<()> {
    let preferred = preferred_app.and_then(MacPlayer::from_identifier);
    let script = build_set_volume_script(volume, preferred);
    dispatch_control_script(&script, "set_volume").await
}

async fn dispatch_control_script(script: &str, op: &str) -> anyhow::Result<()> {
    match run_osascript(script).await {
        Ok(stdout) => {
            let trimmed = stdout.trim();
            if trimmed.starts_with("ERR_PERM:") {
                let app = trimmed.strip_prefix("ERR_PERM:").unwrap_or("media player");
                warn!(
                    op = op,
                    app = app,
                    "macOS Automation permission denied (-1743); grant access in System Settings > Privacy & Security > Automation"
                );
            } else if trimmed.starts_with("ERR:") {
                debug!(op = op, "osascript control error: {trimmed}");
            }
            Ok(())
        }
        Err(e) => {
            debug!(op = op, "osascript control command failed: {e}");
            Ok(())
        }
    }
}

async fn run_osascript(script: &str) -> anyhow::Result<String> {
    let mut child = Command::new("osascript")
        .arg("-")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(script.as_bytes()).await?;
        stdin.shutdown().await?;
    }

    let output = time::timeout(OSASCRIPT_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| anyhow::anyhow!("osascript timed out after {:?}", OSASCRIPT_TIMEOUT))??;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(anyhow::anyhow!(
            "osascript exited with {}: {}",
            output.status,
            stderr
        ));
    }

    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn unix_now_secs() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

fn is_permission_error(message: &str) -> bool {
    message.contains("-1743")
        || message
            .to_ascii_lowercase()
            .contains("not authorized to send apple events")
}

fn normalize_optional_field(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("missing value") {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn parse_f64_locale(raw: &str) -> Option<f64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("missing value") {
        return None;
    }
    let normalized = trimmed.replace(',', ".");
    normalized.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn parse_poll_record(record: &str) -> Option<PollRecord> {
    let trimmed = record.trim_matches(|c| c == '\r' || c == '\n');
    if trimmed.is_empty() {
        return None;
    }

    let parts: Vec<&str> = trimmed.split(FIELD_SEP).collect();
    if parts.len() < 2 {
        return None;
    }

    let player = MacPlayer::from_identifier(parts[0])?;
    let status = parts[1].trim();

    if status == "ERR_PERM" {
        return Some(PollRecord::PermissionDenied { player });
    }
    if status == "ERR" {
        let code = parts.get(2).copied().unwrap_or("").trim().to_string();
        let message = parts.get(3).copied().unwrap_or("").trim().to_string();
        return Some(PollRecord::Error {
            player,
            code,
            message,
        });
    }
    if status != "OK" || parts.len() < 9 {
        return None;
    }

    let state = parts[2].trim().to_ascii_lowercase();
    let title = normalize_optional_field(parts[3]);
    let artist = normalize_optional_field(parts[4]);
    let album = normalize_optional_field(parts[5]);

    let raw_duration = parse_f64_locale(parts[6]).unwrap_or(0.0).max(0.0);
    let duration = match player {
        MacPlayer::Spotify => raw_duration / 1000.0,
        MacPlayer::Music => raw_duration,
    };

    let mut position = parse_f64_locale(parts[7]).unwrap_or(0.0).max(0.0);
    if duration > 0.0 {
        position = position.min(duration);
    }

    let volume = parse_f64_locale(parts[8])
        .map(|v| clamp_volume(v / 100.0))
        .unwrap_or(1.0);

    let artwork_url = parts
        .get(9)
        .and_then(|s| normalize_optional_field(s))
        .and_then(|url| sanitize_artwork_url(&url));

    Some(PollRecord::Ok {
        player,
        state,
        title,
        artist,
        album,
        position,
        duration,
        volume,
        artwork_url,
    })
}

struct PollParseResult {
    state: NowPlayingState,
    active: Option<MacPlayer>,
    perm_denied: Vec<MacPlayer>,
    errors: Vec<(MacPlayer, String, String)>,
}

fn parse_poll_output(
    stdout: &str,
    preferred: Option<MacPlayer>,
    now: f64,
) -> PollParseResult {
    let mut ok_records = Vec::new();
    let mut perm_denied = Vec::new();
    let mut errors = Vec::new();

    for raw in stdout.split(RECORD_SEP) {
        match parse_poll_record(raw) {
            Some(PollRecord::Ok {
                player,
                state,
                title,
                artist,
                album,
                position,
                duration,
                volume,
                artwork_url,
            }) => {
                ok_records.push((
                    player,
                    state,
                    title,
                    artist,
                    album,
                    position,
                    duration,
                    volume,
                    artwork_url,
                ));
            }
            Some(PollRecord::PermissionDenied { player }) => perm_denied.push(player),
            Some(PollRecord::Error {
                player,
                code,
                message,
            }) => errors.push((player, code, message)),
            None => {}
        }
    }

    if ok_records.is_empty() {
        return PollParseResult {
            state: NowPlayingState::default(),
            active: None,
            perm_denied,
            errors,
        };
    }

    // Priority:
    // 1. Preferred player if currently playing
    // 2. Any player currently playing
    // 3. Preferred player if running with metadata
    // 4. Any running player with metadata
    // 5. Preferred player if running (connected, empty track)
    // 6. First running player
    let selected_idx = ok_records
        .iter()
        .position(|r| Some(r.0) == preferred && r.1 == "playing")
        .or_else(|| ok_records.iter().position(|r| r.1 == "playing"))
        .or_else(|| {
            ok_records
                .iter()
                .position(|r| Some(r.0) == preferred && (r.2.is_some() || r.3.is_some()))
        })
        .or_else(|| {
            ok_records
                .iter()
                .position(|r| r.2.is_some() || r.3.is_some())
        })
        .or_else(|| ok_records.iter().position(|r| Some(r.0) == preferred))
        .unwrap_or(0);

    let (player, state, title, artist, album, position, duration, volume, artwork_url) =
        ok_records.swap_remove(selected_idx);

    let has_content = title.is_some() || artist.is_some();
    let track = if has_content {
        Some(Track {
            title,
            artist,
            album,
            position,
            duration,
            playing: state == "playing",
            artwork_url,
            volume,
            source: player.source_id().to_string(),
            captured_at: now,
        })
    } else {
        None
    };

    debug!(?track, player = player.app_name(), "macOS media track");

    PollParseResult {
        state: NowPlayingState {
            track,
            player_connected: true,
        },
        active: Some(player),
        perm_denied,
        errors,
    }
}

const POLL_SCRIPT: &str = r#"
on safeText(v)
    try
        if v is missing value then return ""
        set t to v as text
        set oldTIDs to AppleScript's text item delimiters
        repeat with badChar in {character id 30, character id 31, return, linefeed}
            set AppleScript's text item delimiters to badChar
            set pieces to text items of t
            set AppleScript's text item delimiters to " "
            set t to pieces as text
        end repeat
        set AppleScript's text item delimiters to oldTIDs
        return t
    on error
        return ""
    end try
end safeText

set sep to character id 31
set recSep to character id 30
set out to ""

if application "Music" is running then
    try
        tell application "Music"
            set ps to player state
            if ps is playing then
                set pState to "playing"
            else if ps is paused then
                set pState to "paused"
            else if ps is stopped then
                set pState to "stopped"
            else
                set pState to my safeText(ps)
            end if
            set pTitle to ""
            set pArtist to ""
            set pAlbum to ""
            set pDur to "0"
            set pPos to "0"
            set pVol to "100"
            try
                set pVol to my safeText(sound volume)
            end try
            try
                set pPos to my safeText(player position)
            end try
            try
                if pState is not "stopped" then
                    set pTitle to my safeText(name of current track)
                    set pArtist to my safeText(artist of current track)
                    set pAlbum to my safeText(album of current track)
                    set pDur to my safeText(duration of current track)
                end if
            end try
            set out to out & "music" & sep & "OK" & sep & pState & sep & pTitle & sep & pArtist & sep & pAlbum & sep & pDur & sep & pPos & sep & pVol & sep & "" & recSep
        end tell
    on error errMsg number errNum
        if errNum is -1743 then
            set out to out & "music" & sep & "ERR_PERM" & recSep
        else
            set out to out & "music" & sep & "ERR" & sep & (errNum as text) & sep & my safeText(errMsg) & recSep
        end if
    end try
end if

if application "Spotify" is running then
    try
        tell application "Spotify"
            set ps to player state
            if ps is playing then
                set pState to "playing"
            else if ps is paused then
                set pState to "paused"
            else if ps is stopped then
                set pState to "stopped"
            else
                set pState to my safeText(ps)
            end if
            set pTitle to ""
            set pArtist to ""
            set pAlbum to ""
            set pDur to "0"
            set pPos to "0"
            set pVol to "100"
            set pArt to ""
            try
                set pVol to my safeText(sound volume)
            end try
            try
                set pPos to my safeText(player position)
            end try
            try
                if pState is not "stopped" then
                    set pTitle to my safeText(name of current track)
                    set pArtist to my safeText(artist of current track)
                    set pAlbum to my safeText(album of current track)
                    set pDur to my safeText(duration of current track)
                    set pArt to my safeText(artwork url of current track)
                end if
            end try
            set out to out & "spotify" & sep & "OK" & sep & pState & sep & pTitle & sep & pArtist & sep & pAlbum & sep & pDur & sep & pPos & sep & pVol & sep & pArt & recSep
        end tell
    on error errMsg number errNum
        if errNum is -1743 then
            set out to out & "spotify" & sep & "ERR_PERM" & recSep
        else
            set out to out & "spotify" & sep & "ERR" & sep & (errNum as text) & sep & my safeText(errMsg) & recSep
        end if
    end try
end if

return out
"#;

fn wrap_target_control(preferred: Option<MacPlayer>, music_body: &str, spotify_body: &str) -> String {
    let pref_name = match preferred {
        Some(p) => p.app_name(),
        None => "",
    };
    format!(
        r#"
set prefApp to "{pref_name}"
set musicRunning to application "Music" is running
set spotifyRunning to application "Spotify" is running
set musicPlaying to false
set spotifyPlaying to false

if musicRunning then
    try
        tell application "Music"
            if player state is playing then set musicPlaying to true
        end tell
    end try
end if

if spotifyRunning then
    try
        tell application "Spotify"
            if player state is playing then set spotifyPlaying to true
        end tell
    end try
end if

set targetApp to ""
if prefApp is "Music" and musicPlaying then
    set targetApp to "Music"
else if prefApp is "Spotify" and spotifyPlaying then
    set targetApp to "Spotify"
else if musicPlaying then
    set targetApp to "Music"
else if spotifyPlaying then
    set targetApp to "Spotify"
else if prefApp is "Music" and musicRunning then
    set targetApp to "Music"
else if prefApp is "Spotify" and spotifyRunning then
    set targetApp to "Spotify"
else if musicRunning then
    set targetApp to "Music"
else if spotifyRunning then
    set targetApp to "Spotify"
end if

if targetApp is "Music" then
    try
        tell application "Music"
            {music_body}
        end tell
        return "OK"
    on error errMsg number errNum
        if errNum is -1743 then return "ERR_PERM:Music"
        return "ERR:" & (errNum as text) & ":" & errMsg
    end try
else if targetApp is "Spotify" then
    try
        tell application "Spotify"
            {spotify_body}
        end tell
        return "OK"
    on error errMsg number errNum
        if errNum is -1743 then return "ERR_PERM:Spotify"
        return "ERR:" & (errNum as text) & ":" & errMsg
    end try
end if

return "NONE"
"#
    )
}

fn build_action_script(action: &str, preferred: Option<MacPlayer>) -> Option<String> {
    let (music_cmd, spotify_cmd) = match action {
        "play_pause" | "toggle" => ("playpause", "playpause"),
        "play" => ("play", "play"),
        "pause" => ("pause", "pause"),
        "previous" => ("previous track", "previous track"),
        "next" => ("next track", "next track"),
        // Spotify AppleScript does not define a `stop` command.
        "stop" => ("stop", "pause"),
        _ => return None,
    };
    Some(wrap_target_control(preferred, music_cmd, spotify_cmd))
}

fn build_set_position_script(position_seconds: f64, preferred: Option<MacPlayer>) -> String {
    let target = position_seconds.clamp(0.0, MAX_SEEK_SECONDS);
    let music_body = format!(
        r#"
set targetPos to {target:.3}
try
    set maxDur to duration of current track
    if maxDur > 0 and targetPos > maxDur then set targetPos to maxDur
end try
set player position to targetPos
"#
    );
    let spotify_body = format!(
        r#"
set targetPos to {target:.3}
try
    set maxDur to (duration of current track) / 1000.0
    if maxDur > 0 and targetPos > maxDur then set targetPos to maxDur
end try
set player position to targetPos
"#
    );
    wrap_target_control(preferred, &music_body, &spotify_body)
}

fn build_seek_relative_script(delta_seconds: f64, preferred: Option<MacPlayer>) -> String {
    let clamped_delta = delta_seconds.clamp(-MAX_SEEK_SECONDS, MAX_SEEK_SECONDS);
    let music_body = format!(
        r#"
set targetPos to (player position) + ({clamped_delta:.3})
if targetPos < 0 then set targetPos to 0
try
    set maxDur to duration of current track
    if maxDur > 0 and targetPos > maxDur then set targetPos to maxDur
end try
set player position to targetPos
"#
    );
    let spotify_body = format!(
        r#"
set targetPos to (player position) + ({clamped_delta:.3})
if targetPos < 0 then set targetPos to 0
try
    set maxDur to (duration of current track) / 1000.0
    if maxDur > 0 and targetPos > maxDur then set targetPos to maxDur
end try
set player position to targetPos
"#
    );
    wrap_target_control(preferred, &music_body, &spotify_body)
}

fn build_set_volume_script(volume: f64, preferred: Option<MacPlayer>) -> String {
    let pct = (clamp_volume(volume) * 100.0).round() as u32;
    let cmd = format!("set sound volume to {pct}");
    wrap_target_control(preferred, &cmd, &cmd)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_rec(fields: &[&str]) -> String {
        fields.join(&FIELD_SEP.to_string())
    }

    #[test]
    fn test_clamp_volume_and_seek_offset_micros() {
        assert_eq!(clamp_volume(1.5), 1.0);
        assert_eq!(clamp_volume(-0.2), 0.0);
        assert_eq!(clamp_volume(0.42), 0.42);
        assert_eq!(clamp_volume(f64::NAN), 1.0);
        assert_eq!(seek_offset_micros(15.0), 15_000_000);
        assert_eq!(seek_offset_micros(-10.5), -10_500_000);
        assert_eq!(seek_offset_micros(f64::INFINITY), 0);
    }

    #[test]
    fn test_player_identifier_parsing() {
        assert_eq!(MacPlayer::from_identifier("music"), Some(MacPlayer::Music));
        assert_eq!(
            MacPlayer::from_identifier("apple_music"),
            Some(MacPlayer::Music)
        );
        assert_eq!(
            MacPlayer::from_identifier("com.apple.Music"),
            Some(MacPlayer::Music)
        );
        assert_eq!(
            MacPlayer::from_identifier("spotify"),
            Some(MacPlayer::Spotify)
        );
        assert_eq!(
            MacPlayer::from_identifier("com.spotify.client"),
            Some(MacPlayer::Spotify)
        );
        assert_eq!(MacPlayer::from_identifier("vlc"), None);
        assert_eq!(MacPlayer::from_identifier(""), None);
    }

    #[test]
    fn test_parse_poll_output_spotify_and_music_priority() {
        let music_rec = mk_rec(&[
            "music",
            "OK",
            "paused",
            "Track One",
            "Artist One",
            "Album One",
            "200,5",
            "45,25",
            "60",
            "",
        ]);
        let spotify_rec = mk_rec(&[
            "spotify",
            "OK",
            "playing",
            "Track Two",
            "Artist Two",
            "Album Two",
            "240000",
            "90.5",
            "80",
            "https://i.scdn.co/image/abc123",
        ]);
        let stdout = format!("{music_rec}{RECORD_SEP}{spotify_rec}{RECORD_SEP}");

        let parsed = parse_poll_output(&stdout, Some(MacPlayer::Music), 1_750_000_000.0);

        assert!(parsed.perm_denied.is_empty());
        assert!(parsed.errors.is_empty());
        assert_eq!(parsed.active, Some(MacPlayer::Spotify));
        assert!(parsed.state.player_connected);

        let track = parsed.state.track.expect("expected active track");
        assert_eq!(track.source, SOURCE_SPOTIFY);
        assert_eq!(track.title.as_deref(), Some("Track Two"));
        assert_eq!(track.artist.as_deref(), Some("Artist Two"));
        assert_eq!(track.album.as_deref(), Some("Album Two"));
        assert!((track.duration - 240.0).abs() < 1e-6);
        assert!((track.position - 90.5).abs() < 1e-6);
        assert!((track.volume - 0.8).abs() < 1e-6);
        assert!(track.playing);
        assert_eq!(
            track.artwork_url.as_deref(),
            Some("https://i.scdn.co/image/abc123")
        );
        assert_eq!(track.captured_at, 1_750_000_000.0);
    }

    #[test]
    fn test_parse_poll_output_music_locale_decimal_and_missing_values() {
        let music_rec = mk_rec(&[
            "music",
            "OK",
            "playing",
            "Song, With | Punctuation",
            "missing value",
            "",
            "180,5",
            "250,0",
            "150",
            "missing value",
        ]);
        let stdout = format!("{music_rec}{RECORD_SEP}");
        let parsed = parse_poll_output(&stdout, None, 1000.0);

        assert_eq!(parsed.active, Some(MacPlayer::Music));
        let track = parsed.state.track.expect("expected music track");
        assert_eq!(track.source, SOURCE_MUSIC);
        assert_eq!(track.title.as_deref(), Some("Song, With | Punctuation"));
        assert_eq!(track.artist, None);
        assert_eq!(track.album, None);
        assert_eq!(track.artwork_url, None);
        assert!((track.duration - 180.5).abs() < 1e-6);
        // Position clamped to duration.
        assert!((track.position - 180.5).abs() < 1e-6);
        // Volume clamped to 1.0.
        assert_eq!(track.volume, 1.0);
    }

    #[test]
    fn test_parse_poll_output_handles_empty_stopped_and_errors() {
        let parsed_empty = parse_poll_output("", None, 1000.0);
        assert!(!parsed_empty.state.player_connected);
        assert!(parsed_empty.state.track.is_none());
        assert!(parsed_empty.active.is_none());
        assert!(parsed_empty.perm_denied.is_empty());
        assert!(parsed_empty.errors.is_empty());

        let stopped = mk_rec(&["music", "OK", "stopped", "", "", "", "0", "0", "75", ""]);
        let perm_rec = mk_rec(&["spotify", "ERR_PERM"]);
        let stdout = format!("{stopped}{RECORD_SEP}{perm_rec}{RECORD_SEP}");
        let parsed = parse_poll_output(&stdout, None, 1000.0);
        assert!(parsed.state.player_connected);
        assert!(parsed.state.track.is_none());
        assert_eq!(parsed.active, Some(MacPlayer::Music));
        assert_eq!(parsed.perm_denied, vec![MacPlayer::Spotify]);
        assert!(parsed.errors.is_empty());

        let err_rec = mk_rec(&["music", "ERR", "-1728", "Can't get current track."]);
        let parsed_err = parse_poll_output(&err_rec, None, 1000.0);
        assert!(!parsed_err.state.player_connected);
        assert_eq!(parsed_err.errors.len(), 1);
        assert_eq!(parsed_err.errors[0].0, MacPlayer::Music);
        assert_eq!(parsed_err.errors[0].1, "-1728");
    }

    #[test]
    fn test_parse_poll_output_rejects_unsafe_artwork_url() {
        let rec = mk_rec(&[
            "spotify",
            "OK",
            "playing",
            "Track",
            "Artist",
            "Album",
            "180000",
            "10.0",
            "70",
            "javascript:alert(1)",
        ]);
        let parsed = parse_poll_output(&rec, None, 1000.0);
        let track = parsed.state.track.expect("track");
        assert_eq!(track.artwork_url, None);
    }

    #[test]
    fn test_permission_error_detection() {
        assert!(is_permission_error(
            "execution error: Not authorized to send Apple events to Music. (-1743)"
        ));
        assert!(is_permission_error("error -1743"));
        assert!(!is_permission_error("Can't get current track. (-1728)"));
    }

    #[test]
    fn test_build_control_scripts() {
        assert!(build_action_script("unsupported", None).is_none());

        let stop = build_action_script("stop", Some(MacPlayer::Spotify)).unwrap();
        assert!(stop.contains("set prefApp to \"Spotify\""));
        assert!(stop.contains("tell application \"Music\"\n            stop"));
        assert!(stop.contains("tell application \"Spotify\"\n            pause"));

        let vol = build_set_volume_script(1.4, Some(MacPlayer::Music));
        assert!(vol.contains("set sound volume to 100"));

        let pos = build_set_position_script(-5.0, None);
        assert!(pos.contains("set targetPos to 0.000"));
        assert!(pos.contains("(duration of current track) / 1000.0"));

        let seek = build_seek_relative_script(-15.5, Some(MacPlayer::Spotify));
        assert!(seek.contains("(player position) + (-15.500)"));
        assert!(seek.contains("if targetPos < 0 then set targetPos to 0"));

        let huge_pos = build_set_position_script(1e20, None);
        assert!(huge_pos.contains("set targetPos to 1000000.000"));
        assert!(POLL_SCRIPT.contains("if ps is playing then"));
    }
}
