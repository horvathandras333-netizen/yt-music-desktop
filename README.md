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

## Lessons & Pre-Ship Checklist

- **2026-11-14 (Never ship before reviewing and testing):** never hand over a build or report a fix as done without completing all steps below after the *final* edit:
  1. Review `git diff` across `src/` and `src-tauri/`.
  2. Run `artifex doctor`, then rebuild the release `.exe` (`TEMP=D:\Render\tmp`, `TMP=D:\Render\tmp`, `npx tauri build --no-bundle`).
  3. Run end-to-end CDP verification against `src-tauri/target/release/yt-music-desktop.exe` in an isolated `WEBVIEW2_USER_DATA_FOLDER` with `--mute-audio` enabled for automated playback (and check CoreAudio session + `video.muted` / `mp.isMuted()` / decoded audio bytes separately).
  4. Verify `Get-Process -Name "*yt-music*"` returns nothing before closing out.
