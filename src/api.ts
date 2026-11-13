import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  BrowseResponse,
  LyricsResponse,
  NextResponse,
  ShellState,
  ViewMode,
} from './types';

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

const pending = new Map<string, PendingRpc>();
let rpcSeq = 0;
let listenerInit = false;

export async function initRpcBridge(): Promise<void> {
  if (listenerInit) return;
  listenerInit = true;
  await listen<{ reqId: string; ok: boolean; data?: unknown; error?: string }>(
    'ytm-response',
    (event) => {
      const msg = event.payload;
      if (!msg || !msg.reqId) return;
      const entry = pending.get(msg.reqId);
      if (!entry) return;
      pending.delete(msg.reqId);
      window.clearTimeout(entry.timer);
      if (msg.ok) {
        entry.resolve(msg.data);
      } else {
        entry.reject(new Error(msg.error || 'Request failed'));
      }
    }
  );
}

export async function ytmRpc<T>(kind: string, params: Record<string, unknown> = {}): Promise<T> {
  await initRpcBridge();
  const reqId = `r_${++rpcSeq}_${Date.now()}`;
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(reqId);
      reject(new Error('YouTube Music request timed out'));
    }, 15000);

    pending.set(reqId, {
      resolve: (val) => resolve(val as T),
      reject,
      timer,
    });

    invoke('ytm_rpc', { reqId, kind, params }).catch((err) => {
      pending.delete(reqId);
      window.clearTimeout(timer);
      reject(new Error(String(err)));
    });
  });
}

export const api = {
  getShellState: () => invoke<ShellState>('get_shell_state'),
  navAction: (action: 'signin' | 'switch_account' | 'open_web' | 'close_web' | 'reload') =>
    invoke('nav_action', { action }),
  playerAction: (action: 'play_pause' | 'next' | 'prev' | 'like' | 'shuffle' | 'repeat') =>
    invoke('player_action', { action }),
  seekTo: (seconds: number) => invoke('seek_to', { seconds }),
  setVolume: (volume?: number, muted?: boolean) => invoke('set_volume', { volume, muted }),
  toggleMiniPlayer: () => invoke('toggle_mini_player'),
  setViewMode: (mode: ViewMode) => invoke('set_view_mode', { mode }),
  toggleSettings: () => invoke('toggle_settings'),
  toggleAlwaysOnTop: () => invoke('toggle_always_on_top'),
  updateSettings: (settings: { closeToTray?: boolean; minimizeAds?: boolean }) =>
    invoke('update_settings', settings),
  windowAction: (action: 'minimize' | 'maximize' | 'close' | 'quit') =>
    invoke('window_action', { action }),

  fetchHome: () => ytmRpc<BrowseResponse>('home'),
  fetchExplore: () => ytmRpc<BrowseResponse>('explore'),
  fetchLibraryPlaylists: () => ytmRpc<BrowseResponse>('library_playlists'),
  fetchLikedSongs: () => ytmRpc<BrowseResponse>('liked_songs'),
  fetchLibraryAlbums: () => ytmRpc<BrowseResponse>('library_albums'),
  fetchLibraryArtists: () => ytmRpc<BrowseResponse>('library_artists'),
  fetchBrowse: (browseId: string, params = '') =>
    ytmRpc<BrowseResponse>('browse', { browseId, params }),
  search: (query: string, params = '') => ytmRpc<BrowseResponse>('search', { query, params }),
  fetchNext: (videoId: string, playlistId = '') =>
    ytmRpc<NextResponse>('next', { videoId, playlistId }),
  fetchLyrics: (browseId: string) => ytmRpc<LyricsResponse>('lyrics', { browseId }),
  playMedia: (videoId: string, playlistId = '') =>
    ytmRpc<{ started: boolean }>('play', { videoId, playlistId }),
};
