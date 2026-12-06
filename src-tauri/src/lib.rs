use std::{
    collections::hash_map::RandomState,
    hash::{BuildHasher, Hasher},
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;

mod audio_guard;
mod deck;
mod local_music;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{NewWindowResponse, PageLoadEvent},
    window::{Effect, EffectState, EffectsBuilder},
    AppHandle, Emitter, Listener, LogicalPosition, LogicalSize, Manager, PhysicalPosition,
    PhysicalSize, Position, Size, State, Theme, Webview, WebviewBuilder, WebviewUrl, Window,
    WindowBuilder, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

const TITLEBAR_HEIGHT: f64 = 40.0;
const MINI_WIDTH: f64 = 392.0;
const MINI_HEIGHT: f64 = 156.0;
const YTM_URL: &str = "https://music.youtube.com/";
const GOOGLE_LOGIN_URL: &str =
    "https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F";
const GOOGLE_SWITCH_URL: &str =
    "https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmusic.youtube.com%2F";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ViewMode {
    Normal,
    AuthWeb,
    MiniPlayer,
    Settings,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub title: String,
    pub artist: String,
    pub artwork: String,
    pub is_playing: bool,
    pub current_time: f64,
    pub duration: f64,
    #[serde(default = "default_volume")]
    pub volume: f64,
    #[serde(default)]
    pub is_muted: bool,
    pub is_liked: bool,
    #[serde(default)]
    pub is_disliked: bool,
    /// None when the page does not show a shuffle state.
    #[serde(default)]
    pub is_shuffled: Option<bool>,
    #[serde(default)]
    pub repeat: String,
    #[serde(default)]
    pub video_id: String,
    #[serde(default)]
    pub playlist_id: String,
    #[serde(default)]
    pub is_ready: bool,
    pub is_signed_in: bool,
    #[serde(default)]
    pub avatar_url: String,
    #[serde(default)]
    pub artist_browse_id: String,
    #[serde(default)]
    pub album_title: String,
    #[serde(default)]
    pub album_browse_id: String,
}

fn default_volume() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellStatePayload {
    pub mode: ViewMode,
    pub always_on_top: bool,
    pub close_to_tray: bool,
    pub pause_on_tray_close: bool,
    pub minimize_ads: bool,
    pub is_maximized: bool,
    pub playback: PlaybackState,
}

pub struct AppState {
    inner: Mutex<InnerState>,
    /// Secret attached to every event Rust relays to the chrome webview. The ytm page can
    /// emit events but cannot listen, so it never sees this token and cannot forge relays.
    relay_token: String,
}

/// Envelope for events sent to the chrome webview; chrome drops any without the token.
#[derive(Clone, Serialize)]
struct Relay<T: Serialize + Clone> {
    token: String,
    data: T,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedSettings {
    close_to_tray: bool,
    #[serde(default)]
    pause_on_tray_close: bool,
    minimize_ads: bool,
    #[serde(default)]
    local_folders: Vec<String>,
}

fn make_relay_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    (0..2u64)
        .map(|i| {
            // RandomState is seeded from OS randomness.
            let mut h = RandomState::new().build_hasher();
            h.write_u64(nanos ^ i);
            format!("{:016x}", h.finish())
        })
        .collect()
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

fn load_settings(app: &AppHandle, state: &AppState) {
    let Some(path) = settings_path(app) else { return };
    let Ok(text) = std::fs::read_to_string(path) else { return };
    if let Ok(saved) = serde_json::from_str::<PersistedSettings>(&text) {
        let mut inner = state.inner.lock().unwrap();
        inner.close_to_tray = saved.close_to_tray;
        inner.pause_on_tray_close = saved.pause_on_tray_close;
        inner.minimize_ads = saved.minimize_ads;
        inner.local_folders = saved.local_folders;
    }
}

fn save_settings(app: &AppHandle, settings: &PersistedSettings) {
    let Some(path) = settings_path(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string_pretty(settings) {
        let _ = std::fs::write(path, text);
    }
}

fn emit_to_chrome<T: Serialize + Clone>(app: &AppHandle, event: &str, data: T) {
    if let Some(chrome) = app.get_webview("chrome") {
        let token = app.state::<AppState>().relay_token.clone();
        let _ = chrome.emit(event, Relay { token, data });
    }
}

struct InnerState {
    mode: ViewMode,
    mode_before_settings: ViewMode,
    always_on_top: bool,
    always_on_top_before_mini: bool,
    close_to_tray: bool,
    pause_on_tray_close: bool,
    minimize_ads: bool,
    auto_return_from_auth: bool,
    /// Set once the ytm webview has loaded a non-YTM page during an auth flow, so playback
    /// events from the old, still-signed-in YTM page cannot end the flow early.
    auth_left_ytm: bool,
    saved_normal_size: (f64, f64),
    playback: PlaybackState,
    local_folders: Vec<String>,
    loose_local_files: Vec<String>,
    local_index: local_music::LocalMusicIndex,
    local_active: bool,
    local_title: String,
    local_artist: String,
    local_playing: bool,
    pending_open_tracks: Vec<local_music::LocalTrack>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(InnerState {
                mode: ViewMode::Normal,
                mode_before_settings: ViewMode::Normal,
                always_on_top: false,
                always_on_top_before_mini: false,
                close_to_tray: true,
                pause_on_tray_close: false,
                minimize_ads: true,
                auto_return_from_auth: false,
                auth_left_ytm: false,
                saved_normal_size: (1280.0, 840.0),
                playback: PlaybackState::default(),
                local_folders: Vec::new(),
                loose_local_files: Vec::new(),
                local_index: local_music::LocalMusicIndex::default(),
                local_active: false,
                local_title: String::new(),
                local_artist: String::new(),
                local_playing: false,
                pending_open_tracks: Vec::new(),
            }),
            relay_token: make_relay_token(),
        }
    }
}

fn is_allowed_auth_or_ytm_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h == "music.youtube.com"
        || h == "www.youtube.com"
        || h == "youtube.com"
        || h == "accounts.google.com"
        || h == "accounts.youtube.com"
        || h == "myaccount.google.com"
        || h == "consent.google.com"
        || h == "consent.youtube.com"
        || h == "gds.google.com"
        || h == "ogs.google.com"
        || h == "www.google.com"
        || h == "studio.youtube.com"
        || h.ends_with(".accounts.google.com")
}

fn ensure_chrome(webview: &Webview) -> Result<(), String> {
    if webview.label() != "chrome" {
        return Err("unauthorized webview".into());
    }
    Ok(())
}

fn get_shell_payload(app: &AppHandle, state: &AppState) -> ShellStatePayload {
    let is_maximized = app
        .get_window("main")
        .and_then(|w| w.is_maximized().ok())
        .unwrap_or(false);
    let inner = state.inner.lock().unwrap();
    ShellStatePayload {
        mode: inner.mode,
        always_on_top: inner.always_on_top,
        close_to_tray: inner.close_to_tray,
        pause_on_tray_close: inner.pause_on_tray_close,
        minimize_ads: inner.minimize_ads,
        is_maximized,
        playback: inner.playback.clone(),
    }
}

fn emit_shell_state(app: &AppHandle, state: &AppState) {
    let payload = get_shell_payload(app, state);
    emit_to_chrome(app, "shell-state", payload);
    deck::write_state(app);
}

fn sync_webview_bounds(window: &Window, mode: ViewMode) {
    let Ok(phys_size) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let _w = phys_size.width as f64;
    let h = phys_size.height as f64;
    let bar_h = (TITLEBAR_HEIGHT * scale).round();

    if let Some(chrome) = window.app_handle().get_webview("chrome") {
        let _ = chrome.set_position(Position::Physical(PhysicalPosition::new(0, 0)));
        let _ = chrome.set_size(Size::Physical(PhysicalSize::new(
            phys_size.width,
            phys_size.height,
        )));
    }

    if let Some(ytm) = window.app_handle().get_webview("ytm") {
        match mode {
            ViewMode::AuthWeb => {
                let ytm_h = (h - bar_h).max(1.0) as u32;
                let _ = ytm.set_position(Position::Physical(PhysicalPosition::new(0, bar_h as i32)));
                let _ = ytm.set_size(Size::Physical(PhysicalSize::new(phys_size.width, ytm_h)));
                let _ = ytm.show();
            }
            ViewMode::Normal | ViewMode::MiniPlayer | ViewMode::Settings => {
                // Keep WebView2 visible offscreen at a real viewport size so Chromium/YTM MSE
                // buffers and plays audio without background-occlusion throttling.
                let ytm_w = (960.0 * scale).round() as u32;
                let ytm_h = (540.0 * scale).round() as u32;
                let off_x = (-10000.0 * scale).round() as i32;
                let off_y = (-10000.0 * scale).round() as i32;
                let _ = ytm.set_position(Position::Physical(PhysicalPosition::new(off_x, off_y)));
                let _ = ytm.set_size(Size::Physical(PhysicalSize::new(ytm_w, ytm_h)));
                let _ = ytm.show();
            }
        }
    }
}

fn apply_view_mode(app: &AppHandle, state: &AppState, next_mode: ViewMode) -> Result<(), String> {
    let window = app.get_window("main").ok_or("main window missing")?;
    let mut target_size: Option<(f64, f64)> = None;
    let mut target_min_size: Option<(f64, f64)> = None;
    let mut target_aot: Option<bool> = None;
    let mut target_resizable: Option<bool> = None;

    {
        let mut inner = state.inner.lock().unwrap();
        let prev_mode = inner.mode;
        if prev_mode == next_mode {
            return Ok(());
        }

        if prev_mode == ViewMode::Normal || prev_mode == ViewMode::AuthWeb {
            if let (Ok(phys), Ok(scale)) = (window.inner_size(), window.scale_factor()) {
                let is_max = window.is_maximized().unwrap_or(false);
                if !is_max && phys.width > 0 && phys.height > 0 {
                    inner.saved_normal_size = (
                        (phys.width as f64 / scale).max(680.0),
                        (phys.height as f64 / scale).max(480.0),
                    );
                }
            }
        }

        match next_mode {
            ViewMode::MiniPlayer => {
                if window.is_maximized().unwrap_or(false) {
                    let _ = window.unmaximize();
                }
                inner.always_on_top_before_mini = inner.always_on_top;
                inner.always_on_top = true;
                target_aot = Some(true);
                target_min_size = Some((MINI_WIDTH, MINI_HEIGHT));
                target_size = Some((MINI_WIDTH, MINI_HEIGHT));
                target_resizable = Some(false);
            }
            ViewMode::Normal | ViewMode::AuthWeb => {
                if prev_mode == ViewMode::MiniPlayer {
                    inner.always_on_top = inner.always_on_top_before_mini;
                    target_aot = Some(inner.always_on_top);
                    target_min_size = Some((760.0, 520.0));
                    target_size = Some(inner.saved_normal_size);
                    target_resizable = Some(true);
                }
                if next_mode == ViewMode::Normal {
                    inner.auto_return_from_auth = false;
                }
            }
            ViewMode::Settings => {
                inner.mode_before_settings = prev_mode;
                if prev_mode == ViewMode::MiniPlayer {
                    inner.always_on_top = inner.always_on_top_before_mini;
                    target_aot = Some(inner.always_on_top);
                    target_min_size = Some((760.0, 520.0));
                    target_size = Some(inner.saved_normal_size);
                    target_resizable = Some(true);
                }
            }
        }

        inner.mode = next_mode;
    }

    if let Some(resizable) = target_resizable {
        let _ = window.set_resizable(resizable);
    }
    if let Some((mw, mh)) = target_min_size {
        let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(mw, mh))));
    }
    if let Some((w, h)) = target_size {
        let _ = window.set_size(Size::Logical(LogicalSize::new(w, h)));
    }
    if let Some(aot) = target_aot {
        let _ = window.set_always_on_top(aot);
    }

    sync_webview_bounds(&window, next_mode);
    emit_shell_state(app, state);
    Ok(())
}

fn toggle_mini(app: &AppHandle, state: &AppState) -> Result<(), String> {
    let current = state.inner.lock().unwrap().mode;
    let next = if current == ViewMode::MiniPlayer {
        ViewMode::Normal
    } else {
        ViewMode::MiniPlayer
    };
    apply_view_mode(app, state, next)
}

fn start_auth_flow(app: &AppHandle, state: &AppState, ytm: &Webview, url: &str) -> Result<(), String> {
    {
        let mut inner = state.inner.lock().unwrap();
        inner.auto_return_from_auth = true;
        inner.auth_left_ytm = false;
    }
    let _ = ytm.eval(&format!("window.location.href = '{url}';"));
    apply_view_mode(app, state, ViewMode::AuthWeb)
}

fn run_ytm_player_action(app: &AppHandle, action: &str) {
    let Some(ytm) = app.get_webview("ytm") else {
        return;
    };
    let script = match action {
        "play_pause" => {
            r#"(() => {
                window.__ytmNotePlayPause?.();
                const btn = document.querySelector('ytmusic-player-bar .play-pause-button');
                if (btn) { btn.click(); return; }
                const v = document.querySelector('video');
                if (v) { v.paused ? v.play() : v.pause(); }
            })()"#
        }
        "pause" => {
            r#"(() => {
                window.__ytmSetPaused?.(true);
                const mp = document.querySelector('#movie_player');
                const v = document.querySelector('video');
                if (mp && typeof mp.pauseVideo === 'function') {
                    try { mp.pauseVideo(); } catch (_) {}
                }
                if (v && !v.paused) {
                    const btn = document.querySelector('ytmusic-player-bar .play-pause-button');
                    if (btn) btn.click();
                    else v.pause();
                }
            })()"#
        }
        "next" => {
            r#"(() => {
                window.__ytmExpectTrackStart?.();
                const btn = document.querySelector('ytmusic-player-bar .next-button');
                if (btn) btn.click();
            })()"#
        }
        "prev" => {
            r#"(() => {
                window.__ytmExpectTrackStart?.();
                const btn = document.querySelector('ytmusic-player-bar .previous-button');
                if (btn) btn.click();
            })()"#
        }
        "like" => {
            r#"(() => {
                const btn = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer #button-shape-like button');
                if (btn) btn.click();
            })()"#
        }
        "dislike" => {
            r#"(() => {
                const btn = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer #button-shape-dislike button');
                if (btn) btn.click();
            })()"#
        }
        "shuffle" => {
            r#"(() => {
                const btn = document.querySelector('ytmusic-player-bar .shuffle');
                const target = btn?.querySelector('button') || btn;
                if (target) {
                    target.click();
                    setTimeout(() => window.__ytmEmitPlayback?.(), 50);
                    setTimeout(() => window.__ytmEmitPlayback?.(), 200);
                }
            })()"#
        }
        "repeat" => {
            r#"(() => {
                const btn = document.querySelector('ytmusic-player-bar .repeat');
                const target = btn?.querySelector('button') || btn;
                if (target) {
                    target.click();
                    setTimeout(() => window.__ytmEmitPlayback?.(), 50);
                    setTimeout(() => window.__ytmEmitPlayback?.(), 200);
                }
            })()"#
        }
        "mute_toggle" => {
            r#"(() => {
                const v = document.querySelector('video');
                const nextMuted = !(v && v.muted);
                if (typeof window.__ytmSetVolume === 'function') {
                    window.__ytmSetVolume(null, nextMuted);
                } else if (v) {
                    v.muted = nextMuted;
                }
            })()"#
        }
        _ => return,
    };
    let _ = ytm.eval(script);
}

#[tauri::command]
fn get_relay_token(webview: Webview, state: State<AppState>) -> Result<String, String> {
    ensure_chrome(&webview)?;
    Ok(state.relay_token.clone())
}

#[tauri::command]
fn get_shell_state(app: AppHandle, webview: Webview, state: State<AppState>) -> Result<ShellStatePayload, String> {
    ensure_chrome(&webview)?;
    Ok(get_shell_payload(&app, &state))
}

#[tauri::command]
fn ytm_rpc(
    app: AppHandle,
    webview: Webview,
    req_id: String,
    kind: String,
    params: Option<JsonValue>,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let ytm = app.get_webview("ytm").ok_or("ytm webview missing")?;
    let id_json = serde_json::to_string(&req_id).map_err(|e| e.to_string())?;
    let kind_json = serde_json::to_string(&kind).map_err(|e| e.to_string())?;
    let params_json = serde_json::to_string(&params.unwrap_or_else(|| JsonValue::Object(Default::default())))
        .map_err(|e| e.to_string())?;

    let script = format!(
        "(() => {{ if (window.__ytmRpc) {{ window.__ytmRpc({id_json}, {kind_json}, {params_json}); }} else {{ try {{ window.__TAURI_INTERNALS__?.invoke('plugin:event|emit', {{ event: 'ytm-rpc-res', payload: {{ reqId: {id_json}, ok: false, error: 'Engine starting up' }} }}); }} catch(_) {{}} }} }})()"
    );
    ytm.eval(&script).map_err(|e| e.to_string())
}

#[tauri::command]
fn nav_action(
    app: AppHandle,
    webview: Webview,
    state: State<AppState>,
    action: String,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let ytm = app.get_webview("ytm").ok_or("ytm webview missing")?;

    match action.as_str() {
        "signin" => start_auth_flow(&app, &state, &ytm, GOOGLE_LOGIN_URL)?,
        "switch_account" => start_auth_flow(&app, &state, &ytm, GOOGLE_SWITCH_URL)?,
        "open_web" => {
            {
                let mut inner = state.inner.lock().unwrap();
                inner.auto_return_from_auth = false;
            }
            apply_view_mode(&app, &state, ViewMode::AuthWeb)?;
        }
        "close_web" => {
            apply_view_mode(&app, &state, ViewMode::Normal)?;
        }
        "reload" => {
            ytm.eval("window.location.reload();").map_err(|e| e.to_string())?;
        }
        _ => return Err("unknown nav action".into()),
    }
    Ok(())
}

#[tauri::command]
fn player_action(app: AppHandle, webview: Webview, action: String) -> Result<(), String> {
    ensure_chrome(&webview)?;
    run_ytm_player_action(&app, &action);
    Ok(())
}

#[tauri::command]
fn seek_to(app: AppHandle, webview: Webview, seconds: f64) -> Result<(), String> {
    ensure_chrome(&webview)?;
    if !seconds.is_finite() || seconds < 0.0 {
        return Err("invalid timestamp".into());
    }
    let ytm = app.get_webview("ytm").ok_or("ytm webview missing")?;
    let js = format!(
        "(() => {{ const v = document.querySelector('video'); if (v && isFinite({seconds})) v.currentTime = {seconds}; }})()"
    );
    ytm.eval(&js).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_volume(
    app: AppHandle,
    webview: Webview,
    volume: Option<f64>,
    muted: Option<bool>,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    apply_volume(&app, volume, muted)
}

fn apply_volume(app: &AppHandle, volume: Option<f64>, muted: Option<bool>) -> Result<(), String> {
    let ytm = app.get_webview("ytm").ok_or("ytm webview missing")?;
    let vol_arg = volume
        .filter(|v| v.is_finite())
        .map(|v| format!("{}", v.clamp(0.0, 1.0)))
        .unwrap_or_else(|| "null".to_string());
    let mute_arg = muted
        .map(|m| m.to_string())
        .unwrap_or_else(|| "null".to_string());
    if vol_arg == "null" && mute_arg == "null" {
        return Ok(());
    }
    if muted != Some(true) && volume.unwrap_or(1.0) > 0.0 {
        audio_guard::wake_guard();
    }
    let js = format!(
        "(() => {{ if (typeof window.__ytmSetVolume === 'function') {{ window.__ytmSetVolume({vol_arg}, {mute_arg}); return; }} const v = document.querySelector('video'); if (v) {{ if ({vol_arg} !== null) {{ v.volume = {vol_arg}; if ({vol_arg} > 0 && {mute_arg} === null) v.muted = false; }} if ({mute_arg} !== null) v.muted = {mute_arg}; }} }})()"
    );
    ytm.eval(&js).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_mini_player(app: AppHandle, webview: Webview, state: State<AppState>) -> Result<(), String> {
    ensure_chrome(&webview)?;
    toggle_mini(&app, &state)
}

#[tauri::command]
fn set_view_mode(
    app: AppHandle,
    webview: Webview,
    state: State<AppState>,
    mode: ViewMode,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    apply_view_mode(&app, &state, mode)
}

#[tauri::command]
fn toggle_settings(app: AppHandle, webview: Webview, state: State<AppState>) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let next = {
        let inner = state.inner.lock().unwrap();
        if inner.mode == ViewMode::Settings {
            if inner.mode_before_settings == ViewMode::Settings {
                ViewMode::Normal
            } else {
                inner.mode_before_settings
            }
        } else {
            ViewMode::Settings
        }
    };
    apply_view_mode(&app, &state, next)
}

#[tauri::command]
fn toggle_always_on_top(app: AppHandle, webview: Webview, state: State<AppState>) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let window = app.get_window("main").ok_or("main window missing")?;
    let next = {
        let mut inner = state.inner.lock().unwrap();
        inner.always_on_top = !inner.always_on_top;
        if inner.mode != ViewMode::MiniPlayer {
            inner.always_on_top_before_mini = inner.always_on_top;
        }
        inner.always_on_top
    };
    window.set_always_on_top(next).map_err(|e| e.to_string())?;
    emit_shell_state(&app, &state);
    Ok(())
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    webview: Webview,
    state: State<AppState>,
    close_to_tray: Option<bool>,
    pause_on_tray_close: Option<bool>,
    minimize_ads: Option<bool>,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let saved = {
        let mut inner = state.inner.lock().unwrap();
        if let Some(v) = close_to_tray {
            inner.close_to_tray = v;
        }
        if let Some(v) = pause_on_tray_close {
            inner.pause_on_tray_close = v;
        }
        if let Some(v) = minimize_ads {
            inner.minimize_ads = v;
        }
        PersistedSettings {
            close_to_tray: inner.close_to_tray,
            pause_on_tray_close: inner.pause_on_tray_close,
            minimize_ads: inner.minimize_ads,
            local_folders: inner.local_folders.clone(),
        }
    };
    save_settings(&app, &saved);
    let ads_val = saved.minimize_ads;
    if minimize_ads.is_some() {
        if let Some(ytm) = app.get_webview("ytm") {
            let _ = ytm.eval(&format!(
                "window.__setMinimizeAds && window.__setMinimizeAds({ads_val});"
            ));
        }
    }
    emit_shell_state(&app, &state);
    Ok(())
}

#[tauri::command]
async fn scan_local_music(
    webview: Webview,
    state: State<'_, AppState>,
) -> Result<local_music::LocalLibraryResponse, String> {
    ensure_chrome(&webview)?;
    let (folders, loose) = {
        let inner = state.inner.lock().unwrap();
        (inner.local_folders.clone(), inner.loose_local_files.clone())
    };
    let folders_for_scan = folders.clone();
    let (tracks, index_map) = tauri::async_runtime::spawn_blocking(move || {
        local_music::scan_sources(&folders_for_scan, &loose)
    })
    .await
    .map_err(|e| e.to_string())?;

    {
        let mut inner = state.inner.lock().unwrap();
        inner.local_index.tracks_by_id = index_map;
    }

    Ok(local_music::LocalLibraryResponse {
        folders,
        tracks,
        picked_ids: Vec::new(),
    })
}

#[tauri::command]
async fn pick_local_folder(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
) -> Result<Option<local_music::LocalLibraryResponse>, String> {
    ensure_chrome(&webview)?;
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Choose a music folder")
            .pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;

    let Some(folder_path) = picked else {
        return Ok(None);
    };
    let folder_str = folder_path.to_string_lossy().to_string();

    let (folders, loose, saved) = {
        let mut inner = state.inner.lock().unwrap();
        if !inner
            .local_folders
            .iter()
            .any(|f| f.eq_ignore_ascii_case(&folder_str))
        {
            inner.local_folders.push(folder_str);
        }
        let saved = PersistedSettings {
            close_to_tray: inner.close_to_tray,
            pause_on_tray_close: inner.pause_on_tray_close,
            minimize_ads: inner.minimize_ads,
            local_folders: inner.local_folders.clone(),
        };
        (
            inner.local_folders.clone(),
            inner.loose_local_files.clone(),
            saved,
        )
    };
    save_settings(&app, &saved);

    let folders_for_scan = folders.clone();
    let (tracks, index_map) = tauri::async_runtime::spawn_blocking(move || {
        local_music::scan_sources(&folders_for_scan, &loose)
    })
    .await
    .map_err(|e| e.to_string())?;

    {
        let mut inner = state.inner.lock().unwrap();
        inner.local_index.tracks_by_id = index_map;
    }

    Ok(Some(local_music::LocalLibraryResponse {
        folders,
        tracks,
        picked_ids: Vec::new(),
    }))
}

#[tauri::command]
async fn pick_local_files(
    webview: Webview,
    state: State<'_, AppState>,
) -> Result<Option<local_music::LocalLibraryResponse>, String> {
    ensure_chrome(&webview)?;
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Open local audio files")
            .add_filter(
                "Audio files",
                &["mp3", "flac", "wav", "m4a", "ogg", "opus", "aac", "webm"],
            )
            .pick_files()
    })
    .await
    .map_err(|e| e.to_string())?;

    let Some(files) = picked else {
        return Ok(None);
    };
    if files.is_empty() {
        return Ok(None);
    }

    let picked_canonical: Vec<std::path::PathBuf> = files
        .iter()
        .map(|f| std::fs::canonicalize(f).unwrap_or_else(|_| f.clone()))
        .collect();

    let (folders, loose) = {
        let mut inner = state.inner.lock().unwrap();
        for f in files {
            let s = f.to_string_lossy().to_string();
            if !inner
                .loose_local_files
                .iter()
                .any(|x| x.eq_ignore_ascii_case(&s))
            {
                inner.loose_local_files.push(s);
            }
        }
        (inner.local_folders.clone(), inner.loose_local_files.clone())
    };

    let folders_for_scan = folders.clone();
    let (tracks, index_map) = tauri::async_runtime::spawn_blocking(move || {
        local_music::scan_sources(&folders_for_scan, &loose)
    })
    .await
    .map_err(|e| e.to_string())?;

    let picked_ids: Vec<String> = picked_canonical
        .iter()
        .filter_map(|p| {
            index_map
                .iter()
                .find(|(_, path)| *path == p)
                .map(|(id, _)| id.clone())
        })
        .collect();

    {
        let mut inner = state.inner.lock().unwrap();
        inner.local_index.tracks_by_id = index_map;
    }

    Ok(Some(local_music::LocalLibraryResponse {
        folders,
        tracks,
        picked_ids,
    }))
}

#[tauri::command]
async fn remove_local_folder(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
    folder: String,
) -> Result<local_music::LocalLibraryResponse, String> {
    ensure_chrome(&webview)?;
    let (folders, loose, saved) = {
        let mut inner = state.inner.lock().unwrap();
        inner
            .local_folders
            .retain(|f| !f.eq_ignore_ascii_case(&folder));
        let saved = PersistedSettings {
            close_to_tray: inner.close_to_tray,
            pause_on_tray_close: inner.pause_on_tray_close,
            minimize_ads: inner.minimize_ads,
            local_folders: inner.local_folders.clone(),
        };
        (
            inner.local_folders.clone(),
            inner.loose_local_files.clone(),
            saved,
        )
    };
    save_settings(&app, &saved);

    let folders_for_scan = folders.clone();
    let (tracks, index_map) = tauri::async_runtime::spawn_blocking(move || {
        local_music::scan_sources(&folders_for_scan, &loose)
    })
    .await
    .map_err(|e| e.to_string())?;

    {
        let mut inner = state.inner.lock().unwrap();
        inner.local_index.tracks_by_id = index_map;
    }

    Ok(local_music::LocalLibraryResponse {
        folders,
        tracks,
        picked_ids: Vec::new(),
    })
}

fn ingest_cli_audio_args(state: &AppState, args: &[String]) -> Vec<local_music::LocalTrack> {
    let mut tracks = Vec::new();
    let mut inner = state.inner.lock().unwrap();
    for arg in args {
        let trimmed = arg.trim().trim_matches('"');
        if trimmed.is_empty() || trimmed.starts_with('-') {
            continue;
        }
        let path = PathBuf::from(trimmed);
        if let Some((id, canonical, track)) = local_music::read_local_track(&path) {
            let path_str = track.path.clone();
            if !inner
                .loose_local_files
                .iter()
                .any(|x| x.eq_ignore_ascii_case(&path_str))
            {
                inner.loose_local_files.push(path_str);
            }
            inner.local_index.tracks_by_id.insert(id, canonical);
            tracks.push(track);
        }
    }
    tracks
}

#[tauri::command]
fn take_pending_local_files(
    webview: Webview,
    state: State<AppState>,
) -> Result<Vec<local_music::LocalTrack>, String> {
    ensure_chrome(&webview)?;
    let mut inner = state.inner.lock().unwrap();
    Ok(std::mem::take(&mut inner.pending_open_tracks))
}

#[tauri::command]
fn report_local_playback(
    app: AppHandle,
    webview: Webview,
    state: State<AppState>,
    active: bool,
    is_playing: bool,
    title: String,
    artist: String,
) -> Result<(), String> {
    ensure_chrome(&webview)?;
    {
        let mut inner = state.inner.lock().unwrap();
        inner.local_active = active;
        inner.local_title = title.chars().take(160).collect();
        inner.local_artist = artist.chars().take(160).collect();
        inner.local_playing = active && is_playing;
    }
    deck::on_playback(&app);
    if active {
        audio_guard::notify_playback_state(is_playing);
        if let Some(tray) = app.tray_by_id("main-tray") {
            let tip = if !title.is_empty() {
                let status = if is_playing { "Playing" } else { "Paused" };
                if artist.is_empty() {
                    format!("YouTube Music — {} ({})", title, status)
                } else {
                    format!("YouTube Music — {} • {} ({})", title, artist, status)
                }
            } else {
                "YouTube Music".to_string()
            };
            let _ = tray.set_tooltip(Some(&tip));
        }
    }
    Ok(())
}

fn dispatch_tray_playback_action(app: &AppHandle, action: &str) {
    let local_active = app.state::<AppState>().inner.lock().unwrap().local_active;
    if local_active {
        emit_to_chrome(app, "local-control", action.to_string());
    } else {
        run_ytm_player_action(app, action);
    }
}

fn handle_window_close_request(app: &AppHandle, state: &AppState, window: &Window) -> bool {
    let (close_to_tray, pause_on_tray_close, local_active) = {
        let inner = state.inner.lock().unwrap();
        (inner.close_to_tray, inner.pause_on_tray_close, inner.local_active)
    };
    if close_to_tray {
        if pause_on_tray_close {
            run_ytm_player_action(app, "pause");
            if local_active {
                emit_to_chrome(app, "local-control", "pause".to_string());
            }
        }
        let _ = window.hide();
        true
    } else {
        false
    }
}

#[tauri::command]
fn window_action(app: AppHandle, webview: Webview, state: State<AppState>, action: String) -> Result<(), String> {
    ensure_chrome(&webview)?;
    let window = app.get_window("main").ok_or("main window missing")?;
    match action.as_str() {
        "minimize" => window.minimize().map_err(|e| e.to_string())?,
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize().map_err(|e| e.to_string())?;
            } else {
                window.maximize().map_err(|e| e.to_string())?;
            }
            emit_shell_state(&app, &state);
        }
        "close" => {
            if !handle_window_close_request(&app, &state, &window) {
                app.exit(0);
            }
        }
        "quit" => app.exit(0),
        _ => return Err("unknown window action".into()),
    }
    Ok(())
}

fn show_and_focus_main(app: &AppHandle) {
    if let Some(window) = app.get_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "Show YouTube Music", true, None::<&str>)?;
    let mini_item = MenuItem::with_id(app, "mini", "Toggle Mini-Player", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let play_item = MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>)?;
    let next_item = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
    let prev_item = MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>)?;
    let mute_item = MenuItem::with_id(app, "mute", "Mute / Unmute", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item, &mini_item, &sep1, &play_item, &next_item, &prev_item, &mute_item, &sep2,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("YouTube Music")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_and_focus_main(app),
            "mini" => {
                show_and_focus_main(app);
                let _ = toggle_mini(app, &app.state::<AppState>());
            }
            "play_pause" => dispatch_tray_playback_action(app, "play_pause"),
            "next" => dispatch_tray_playback_action(app, "next"),
            "prev" => dispatch_tray_playback_action(app, "prev"),
            "mute" => dispatch_tray_playback_action(app, "mute_toggle"),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_and_focus_main(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(rest) = deck::deck_args(args.get(1..).unwrap_or(&[])) {
                // Deck command: act without showing or focusing the window.
                deck::handle_forwarded(app, rest);
                return;
            }
            show_and_focus_main(app);
            if args.len() > 1 {
                let state = app.state::<AppState>();
                let tracks = ingest_cli_audio_args(&state, &args[1..]);
                if !tracks.is_empty() {
                    emit_to_chrome(app, "open-local-files", tracks);
                }
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .register_uri_scheme_protocol("localaudio", |ctx, request| {
            let index = ctx
                .app_handle()
                .state::<AppState>()
                .inner
                .lock()
                .unwrap()
                .local_index
                .tracks_by_id
                .clone();
            local_music::handle_protocol_request(&request, &index)
        })
        .invoke_handler(tauri::generate_handler![
            get_relay_token,
            get_shell_state,
            ytm_rpc,
            nav_action,
            player_action,
            seek_to,
            set_volume,
            toggle_mini_player,
            set_view_mode,
            toggle_settings,
            toggle_always_on_top,
            update_settings,
            window_action,
            scan_local_music,
            pick_local_folder,
            pick_local_files,
            remove_local_folder,
            take_pending_local_files,
            report_local_playback,
        ])
        .setup(|app| {
            load_settings(app.handle(), &app.state::<AppState>());
            let cli_args: Vec<String> = std::env::args().skip(1).collect();
            // --deck <action> on a cold start: stay hidden in the tray and run the action once the player is ready.
            let deck_cold = deck::deck_args(&cli_args);
            let start_hidden = deck_cold.map(deck::queue_for_ready).unwrap_or(false);
            if deck_cold.is_none() && !cli_args.is_empty() {
                let state = app.state::<AppState>();
                let tracks = ingest_cli_audio_args(&state, &cli_args);
                if !tracks.is_empty() {
                    state.inner.lock().unwrap().pending_open_tracks = tracks;
                }
            }
            audio_guard::start_guard();

            let app_for_playback = app.handle().clone();
            app.listen("ytm-playback", move |event| {
                if let Ok(mut sanitized) = serde_json::from_str::<PlaybackState>(event.payload()) {
                    sanitized.title = sanitized.title.chars().take(160).collect();
                    sanitized.artist = sanitized.artist.chars().take(160).collect();
                    for url in [&mut sanitized.artwork, &mut sanitized.avatar_url] {
                        if url.starts_with("https://") {
                            *url = url.chars().take(512).collect();
                        } else {
                            url.clear();
                        }
                    }

                    let local_active = app_for_playback
                        .state::<AppState>()
                        .inner
                        .lock()
                        .unwrap()
                        .local_active;

                    if !local_active || sanitized.is_playing {
                        audio_guard::notify_playback_state(
                            sanitized.is_playing && !sanitized.is_muted && sanitized.volume > 0.0,
                        );

                        if let Some(tray) = app_for_playback.tray_by_id("main-tray") {
                            let tip = if !sanitized.video_id.is_empty() && !sanitized.title.is_empty() {
                                let status = if sanitized.is_playing { "Playing" } else { "Paused" };
                                if sanitized.artist.is_empty() {
                                    format!("YouTube Music — {} ({})", sanitized.title, status)
                                } else {
                                    format!(
                                        "YouTube Music — {} • {} ({})",
                                        sanitized.title, sanitized.artist, status
                                    )
                                }
                            } else {
                                "YouTube Music".to_string()
                            };
                            let _ = tray.set_tooltip(Some(&tip));
                        }
                    }

                    let app_state = app_for_playback.state::<AppState>();
                    let should_auto_return = {
                        let mut inner = app_state.inner.lock().unwrap();
                        inner.playback = sanitized.clone();
                        inner.mode == ViewMode::AuthWeb
                            && inner.auto_return_from_auth
                            && inner.auth_left_ytm
                            && sanitized.is_signed_in
                            && sanitized.is_ready
                    };

                    deck::on_playback(&app_for_playback);

                    if should_auto_return {
                        let _ = apply_view_mode(&app_for_playback, &app_state, ViewMode::Normal);
                    } else {
                        emit_to_chrome(&app_for_playback, "playback-updated", sanitized);
                    }
                }
            });

            let app_for_resp = app.handle().clone();
            app.listen("ytm-rpc-res", move |event| {
                if let Ok(payload) = serde_json::from_str::<JsonValue>(event.payload()) {
                    emit_to_chrome(&app_for_resp, "ytm-response", payload);
                }
            });

            let app_for_mini = app.handle().clone();
            app.listen("ytm-toggle-mini", move |_| {
                let _ = toggle_mini(&app_for_mini, &app_for_mini.state::<AppState>());
            });

            let initial_w = 1280.0;
            let initial_h = 840.0;

            let effects = EffectsBuilder::new()
                .effect(Effect::Mica)
                .state(EffectState::Active)
                .build();

            let window = WindowBuilder::new(app, "main")
                .title("YouTube Music")
                .inner_size(initial_w, initial_h)
                .min_inner_size(760.0, 520.0)
                .decorations(false)
                .transparent(true)
                .shadow(true)
                .theme(Some(Theme::Dark))
                .effects(effects)
                .center()
                .visible(!start_hidden)
                .build()?;

            const SHARED_BROWSER_ARGS: &str = "--autoplay-policy=no-user-gesture-required --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion";

            let chrome_builder =
                WebviewBuilder::new("chrome", WebviewUrl::App("index.html".into()))
                    .transparent(true)
                    .additional_browser_args(SHARED_BROWSER_ARGS);

            let _chrome = window.add_child(
                chrome_builder,
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(initial_w, initial_h),
            )?;

            let app_for_popup = app.handle().clone();
            let app_for_load = app.handle().clone();
            let ytm_url: tauri::Url = YTM_URL.parse().expect("valid ytm url");
            let ytm_builder = WebviewBuilder::new("ytm", WebviewUrl::External(ytm_url))
                .additional_browser_args(SHARED_BROWSER_ARGS)
                .initialization_script(include_str!("ytm_inject.js"))
                .on_page_load(move |_wv, payload| {
                    if matches!(payload.event(), PageLoadEvent::Finished) {
                        let host = payload.url().host_str().unwrap_or_default();
                        if host != "music.youtube.com" {
                            let state = app_for_load.state::<AppState>();
                            state.inner.lock().unwrap().auth_left_ytm = true;
                        }
                        if host == "consent.youtube.com" || host == "consent.google.com" {
                            let state = app_for_load.state::<AppState>();
                            {
                                let mut inner = state.inner.lock().unwrap();
                                inner.auto_return_from_auth = true;
                            }
                            let _ = apply_view_mode(&app_for_load, &state, ViewMode::AuthWeb);
                        } else if host == "music.youtube.com" {
                            let state = app_for_load.state::<AppState>();
                            let ads_val = state.inner.lock().unwrap().minimize_ads;
                            let _ = _wv.eval(&format!(
                                "window.__setMinimizeAds && window.__setMinimizeAds({ads_val});"
                            ));
                        }
                    }
                })
                .on_new_window(move |url, _features| {
                    // Only web links leave the app; never hand file:, ms-*: or other
                    // protocol handlers from a web page to the Windows shell.
                    if !matches!(url.scheme(), "https" | "http") {
                        return NewWindowResponse::Deny;
                    }
                    if let Some(host) = url.host_str() {
                        if is_allowed_auth_or_ytm_host(host) {
                            return NewWindowResponse::Allow;
                        }
                    }
                    let _ = app_for_popup.opener().open_url(url.as_str(), None::<&str>);
                    NewWindowResponse::Deny
                });

            let _ytm = window.add_child(
                ytm_builder,
                LogicalPosition::new(-10000.0, -10000.0),
                LogicalSize::new(960.0, 540.0),
            )?;

            let app_handle = app.handle().clone();
            window.on_window_event(move |event| match event {
                WindowEvent::Resized(_) => {
                    let state = app_handle.state::<AppState>();
                    let mode = state.inner.lock().unwrap().mode;
                    if let Some(w) = app_handle.get_window("main") {
                        sync_webview_bounds(&w, mode);
                        emit_shell_state(&app_handle, &state);
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    let state = app_handle.state::<AppState>();
                    if let Some(w) = app_handle.get_window("main") {
                        if handle_window_close_request(&app_handle, &state, &w) {
                            api.prevent_close();
                        }
                    }
                }
                _ => {}
            });

            setup_tray(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building YouTube Music Desktop")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                deck::clear();
            }
        });
}
