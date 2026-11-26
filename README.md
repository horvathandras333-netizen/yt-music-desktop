# yt-music-desktop

Original Windows 11 Fluent 2 + Spatial Glass desktop client for YouTube Music with persistent Google account sign-in.

## Features

- **Original Spatial Fluent 2 UI**: Left Mica navigation rail (`Home`, `Explore`, `Library`, `Now Playing`, plus your synced playlists), dynamic album-art ambient glow, hero spotlight cards, tracklists, and floating frosted glass player bar.
- **Persistent Google sign-in**: Runs a hidden `music.youtube.com` WebView2 engine for authenticated Innertube browsing/search/lyrics/queue and native audio playback, automatically showing WebView2 only during Google Account sign-in or cookie consent.
- **Now Playing Stage & Lyrics**: Large album artwork stage with Up Next queue and synced/static lyrics lookup.
- **Mini-Player (`Ctrl+M`)**: Compact `392x156` always-on-top floating card with seek bar and background playback.
- **System Tray & Windows SMTC**: Close-to-tray support with quick playback controls and native Windows media flyout integration.

## Prerequisites

- Node.js + npm
- Rust (`cargo` / `rustc` with `x86_64-pc-windows-msvc`)
- Microsoft Edge WebView2 Runtime (preinstalled on Windows 11)

## Run

```powershell
npm install
npm run tauri dev
```

## Build / Deploy

```powershell
npm run tauri build
```

Standalone executable: `src-tauri/target/release/yt-music-desktop.exe`
Installer bundles (when run without `--no-bundle`): `src-tauri/target/release/bundle/`

## Download & Install (Windows 11)

1. Open the repository **Releases** page on GitHub (requires access to the private repo — invite testers under **Settings -> Collaborators**).
2. Download `YouTube.Music_0.1.0_x64-setup.exe` (recommended NSIS installer) or `YouTube.Music_0.1.0_x64_en-US.msi` from the latest release.
3. Because the installer is not EV code-signed, Windows SmartScreen may show *"Windows protected your PC"* — click **More info** -> **Run anyway** to install.

Future releases can be automated by pushing a version tag (`git tag v0.1.1 && git push origin v0.1.1`) or running `.github/workflows/release.yml`.

## Deck control (H4NDR3X Deck)

`yt-music-desktop.exe --deck <action> [value]` controls the running app without showing or focusing its window.
Actions: `play_pause`, `pause`, `next`, `prev`, `like`, `dislike`, `shuffle`, `repeat`, `mute_toggle`, `toggle_mini`, `show`, `volume <0-100>`.
`show` focuses the window; `toggle_mini` shows a hidden window (without focus) when it opens the mini-player.
Playback actions also work for local files. like, dislike, shuffle and repeat act on the YouTube Music page only; volume does not reach the local player.
If the app is not running, the launch starts it hidden in the tray and runs the action once the player is ready (dropped after 2 minutes, for example when the engine never becomes ready). `show` starts it visible.

The app writes `%LOCALAPPDATA%\yt-music-desktop\deck-state.json` (temp file + rename, at most every 5 s when nothing changed, removed on quit) with only the fields it knows:
`source` ("ytm" or "local"), `title`, `artist`, `album`, `liked`, `disliked`, `shuffle` (only when the page exposes it), `repeat` ("off"|"all"|"one"), `playing`, `volume` (0-100), `muted`, `miniPlayer`, `updatedMs`.
Test-only override: `YTM_DECK_STATE_FILE=<path>`.
## Lessons & Pre-Ship Checklist

- **2026-11-14 (Never ship before reviewing and testing):** never hand over a build or report a fix as done without completing all steps below after the *final* edit:
  1. Review `git diff` across `src/` and `src-tauri/`.
  2. Run `artifex doctor`, then rebuild the release `.exe` (`TEMP=D:\Render\tmp`, `TMP=D:\Render\tmp`, `npx tauri build --no-bundle`).
  3. Run end-to-end CDP verification against `src-tauri/target/release/yt-music-desktop.exe` in an isolated `WEBVIEW2_USER_DATA_FOLDER` with `--mute-audio` enabled for automated playback (and check CoreAudio session + `video.muted` / `mp.isMuted()` / decoded audio bytes separately).
  4. Verify `Get-Process -Name "*yt-music*"` returns nothing before closing out.
