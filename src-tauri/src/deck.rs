//! Control hook for the H4NDR3X Deck macro pad (see README, "Deck control").
//!
//! * `yt-music-desktop.exe --deck <action> [value]` is forwarded by the single-instance plugin to the running app,
//!   which performs the action without showing or focusing the window (except `show`, and `toggle_mini` when it
//!   opens the mini-player on a hidden window, which is shown without taking focus; `toggle_mini` on a
//!   minimized window restores it from the taskbar, also without taking focus).
//! * When the app is not running, a `--deck` launch starts it hidden in the tray and performs the action once the
//!   player engine is ready (dropped after two minutes, for example when nobody is signed in).
//! * Whenever playback state changes the app writes `deck-state.json` (atomic: temp file + rename) for the deck.
//!
//! Actions: play_pause, pause, next, prev, like, dislike, shuffle, repeat, mute_toggle, toggle_mini, show,
//! volume <0-100>.

use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use super::*;

#[derive(Debug, Clone, PartialEq)]
pub enum DeckAction {
    /// Playback control: local-file aware (goes through `dispatch_tray_playback_action`).
    Playback(&'static str),
    /// Acts on the YouTube Music page only (like, dislike, shuffle, repeat).
    Page(&'static str),
    ToggleMini,
    Show,
    Volume(u8),
}

/// `args` without the program name. Returns `Some(rest)` when the first argument is `--deck`.
pub fn deck_args(args: &[String]) -> Option<&[String]> {
    match args.first() {
        Some(a) if a == "--deck" => Some(&args[1..]),
        _ => None,
    }
}

pub fn parse(rest: &[String]) -> Result<DeckAction, String> {
    let name = rest.first().ok_or("missing deck action")?.as_str();
    Ok(match name {
        "play_pause" => DeckAction::Playback("play_pause"),
        "pause" => DeckAction::Playback("pause"),
        "next" => DeckAction::Playback("next"),
        "prev" => DeckAction::Playback("prev"),
        "mute_toggle" => DeckAction::Playback("mute_toggle"),
        "like" => DeckAction::Page("like"),
        "dislike" => DeckAction::Page("dislike"),
        "shuffle" => DeckAction::Page("shuffle"),
        "repeat" => DeckAction::Page("repeat"),
        "toggle_mini" => DeckAction::ToggleMini,
        "show" => DeckAction::Show,
        "volume" => {
            let v: u8 = rest
                .get(1)
                .ok_or("volume needs a value 0-100")?
                .trim()
                .parse()
                .map_err(|_| "volume must be a whole number 0-100".to_string())?;
            if v > 100 {
                return Err("volume must be 0-100".into());
            }
            DeckAction::Volume(v)
        }
        other => return Err(format!("unknown deck action: {other}")),
    })
}

pub fn execute(app: &AppHandle, action: &DeckAction) {
    match action {
        DeckAction::Playback(a) => dispatch_tray_playback_action(app, a),
        DeckAction::Page(a) => run_ytm_player_action(app, a),
        DeckAction::ToggleMini => {
            let state = app.state::<AppState>();
            let _ = toggle_mini(app, &state);
            let now_mini = state.inner.lock().unwrap().mode == ViewMode::MiniPlayer;
            if now_mini {
                // A mini-player on a hidden window is useless: show it, but do not steal focus.
                if let Some(w) = app.get_window("main") {
                    if !w.is_visible().unwrap_or(true) {
                        let _ = w.unminimize();
                        let _ = w.show();
                    }
                }
            }
        }
        DeckAction::Show => show_and_focus_main(app),
        DeckAction::Volume(v) => {
            let _ = apply_volume(app, Some(*v as f64 / 100.0), None);
        }
    }
}

/// Called from the single-instance callback in the running app.
pub fn handle_forwarded(app: &AppHandle, rest: &[String]) {
    match parse(rest) {
        Ok(action) => execute(app, &action),
        Err(e) => eprintln!("deck: {e}"),
    }
}

// ---- action waiting for the player on a cold start -------------------------------------------------------------

static PENDING: Mutex<Option<(DeckAction, Instant)>> = Mutex::new(None);
const PENDING_TTL: Duration = Duration::from_secs(120);

/// Cold start with `--deck`: remember the action until the player is ready.
/// Returns true when the window should start hidden (every action except `show`, even a bad command).
pub fn queue_for_ready(rest: &[String]) -> bool {
    match parse(rest) {
        Ok(DeckAction::Show) => false,
        Ok(a) => {
            *PENDING.lock().unwrap() = Some((a, Instant::now()));
            true
        }
        Err(e) => {
            eprintln!("deck: {e}");
            true
        }
    }
}
fn run_pending_if_ready(app: &AppHandle, ready: bool) {
    let action = {
        let mut p = PENDING.lock().unwrap();
        match p.take() {
            Some((_, at)) if at.elapsed() > PENDING_TTL => None,
            Some((a, _)) if ready => Some(a),
            other => {
                *p = other;
                None
            }
        }
    };
    if let Some(a) = action {
        execute(app, &a);
    }
}

// ---- state file ------------------------------------------------------------------------------------------------

static SEEN_PLAYBACK: AtomicBool = AtomicBool::new(false);
static LAST_WRITE: Mutex<Option<(String, Instant)>> = Mutex::new(None);
/// Rewrite an unchanged state at least this often, so the deck can tell the app is alive.
const HEARTBEAT: Duration = Duration::from_secs(5);

pub fn state_path() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("YTM_DECK_STATE_FILE") {
        // Test override: lets verification runs avoid touching the real file.
        return Some(PathBuf::from(p));
    }
    std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("yt-music-desktop").join("deck-state.json"))
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Build the state from what the app knows. Fields it does not know are left out, not invented.
fn build_state(state: &AppState) -> JsonValue {
    let inner = state.inner.lock().unwrap();
    let pb = &inner.playback;
    let mut m = serde_json::Map::new();
    let local = inner.local_active;
    m.insert("source".into(), (if local { "local" } else { "ytm" }).into());
    if local {
        if !inner.local_title.is_empty() {
            m.insert("title".into(), inner.local_title.clone().into());
        }
        if !inner.local_artist.is_empty() {
            m.insert("artist".into(), inner.local_artist.clone().into());
        }
        m.insert("playing".into(), inner.local_playing.into());
    } else if pb.is_ready {
        // Before the player engine is ready nothing is known, so nothing is written (not even zero volume).
        let has_track = !pb.title.is_empty() || !pb.video_id.is_empty();
        if !pb.title.is_empty() {
            m.insert("title".into(), pb.title.clone().into());
        }
        if !pb.artist.is_empty() {
            m.insert("artist".into(), pb.artist.clone().into());
        }
        if !pb.album_title.is_empty() {
            m.insert("album".into(), pb.album_title.clone().into());
        }
        m.insert("playing".into(), pb.is_playing.into());
        if has_track {
            m.insert("liked".into(), pb.is_liked.into());
            m.insert("disliked".into(), pb.is_disliked.into());
            let repeat = match pb.repeat.as_str() {
                "one" => "one",
                "all" => "all",
                _ => "off",
            };
            m.insert("repeat".into(), repeat.into());
            if let Some(s) = pb.is_shuffled {
                m.insert("shuffle".into(), s.into());
            }
        }
        m.insert("volume".into(), ((pb.volume.clamp(0.0, 1.0) * 100.0).round() as u64).into());
        m.insert("muted".into(), pb.is_muted.into());
    } else {
        m.insert("playing".into(), false.into());
    }
    m.insert("miniPlayer".into(), (inner.mode == ViewMode::MiniPlayer).into());
    JsonValue::Object(m)
}

/// Write `deck-state.json` when something changed (or the heartbeat is due). Safe to call often.
pub fn write_state(app: &AppHandle) {
    if !SEEN_PLAYBACK.load(Ordering::Relaxed) {
        return;
    }
    let Some(path) = state_path() else { return };
    let mut value = build_state(&app.state::<AppState>());
    let body = value.to_string();
    {
        let last = LAST_WRITE.lock().unwrap();
        if let Some((prev, at)) = last.as_ref() {
            if *prev == body && at.elapsed() < HEARTBEAT {
                return;
            }
        }
    }
    value["updatedMs"] = now_ms().into();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let tmp = path.with_extension("json.tmp");
    if std::fs::write(&tmp, value.to_string()).is_ok() && std::fs::rename(&tmp, &path).is_ok() {
        *LAST_WRITE.lock().unwrap() = Some((body, Instant::now()));
    } else {
        let _ = std::fs::remove_file(&tmp);
    }
}

/// A new playback event from the player page or the local player.
pub fn on_playback(app: &AppHandle) {
    SEEN_PLAYBACK.store(true, Ordering::Relaxed);
    write_state(app);
    let ready = app.state::<AppState>().inner.lock().unwrap().playback.is_ready;
    run_pending_if_ready(app, ready);
}

/// The app is closing: remove the file so the deck does not show a stale song.
pub fn clear() {
    if let Some(p) = state_path() {
        let _ = std::fs::remove_file(p);
    }
}