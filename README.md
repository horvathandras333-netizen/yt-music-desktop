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
