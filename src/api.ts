import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type {
   AddToPlaylistOptionsResponse,
  AddToPlaylistResult,
  BrowseResponse,
  CreatePlaylistResult,
  LocalLibraryResponse,
  LocalTrack,
  LyricsResponse,
  NextResponse,
  QueueTrack,
  SearchSuggestionsResponse,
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
let bridgeInit: Promise<void> | null = null;
let relayToken: Promise<string> | null = null;

/**
 * Listen to an event relayed by the Rust shell. Rust wraps each one as { token, data };
 * anything without the session token (for example an event the remote YTM page emitted
 * directly) is dropped.
 */
export async function listenRelay<T>(event: string, handler: (data: T) => void): Promise<void> {
  relayToken ??= invoke<string>('get_relay_token');
  const token = await relayToken;
  await listen<{ token?: string; data: T }>(event, (e) => {
    if (e.payload && e.payload.token === token) handler(e.payload.data);
  });
}

export function initRpcBridge(): Promise<void> {
  bridgeInit ??= listenRelay<{ reqId: string; ok: boolean; data?: unknown; error?: string }>(
    'ytm-response',
    (msg) => {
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
  return bridgeInit;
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
  playerAction: (action: 'play_pause' | 'pause' | 'next' | 'prev' | 'like' | 'shuffle' | 'repeat') =>
    invoke('player_action', { action }),
  seekTo: (seconds: number) => invoke('seek_to', { seconds }),
  setVolume: (volume?: number, muted?: boolean) => invoke('set_volume', { volume, muted }),
  toggleMiniPlayer: () => invoke('toggle_mini_player'),
  setViewMode: (mode: ViewMode) => invoke('set_view_mode', { mode }),
  toggleSettings: () => invoke('toggle_settings'),
  toggleAlwaysOnTop: () => invoke('toggle_always_on_top'),
  updateSettings: (settings: {
    closeToTray?: boolean;
    pauseOnTrayClose?: boolean;
    minimizeAds?: boolean;
  }) => invoke('update_settings', settings),
  windowAction: (action: 'minimize' | 'maximize' | 'close' | 'quit') =>
    invoke('window_action', { action }),
  startResize: (direction: 'North' | 'NorthWest' | 'NorthEast') =>
    getCurrentWindow().startResizeDragging(direction),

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
  addToQueue: (videoId: string, position: 'next' | 'end' = 'next') =>
    ytmRpc<{ ok: boolean; mode: string; count?: number }>('add_to_queue', { videoId, position }),
  startRadio: (videoId: string) =>
    ytmRpc<{ started: boolean; playlistId: string }>('start_radio', { videoId }),
  selectQueueItem: (index: number) =>
    ytmRpc<{ ok: boolean }>('select_queue_item', { index }),
  removeQueueItem: (index: number) =>
    ytmRpc<{ ok: boolean; tracks: QueueTrack[] }>('remove_queue_item', { index }),
  moveQueueItem: (fromIndex: number, toIndex: number) =>
    ytmRpc<{ ok: boolean; tracks: QueueTrack[] }>('move_queue_item', { fromIndex, toIndex }),
  getAddToPlaylistOptions: (videoId: string) =>
    ytmRpc<AddToPlaylistOptionsResponse>('add_to_playlist_options', { videoId }),
  addToPlaylist: (playlistId: string, videoId: string, allowDuplicate = false) =>
    ytmRpc<AddToPlaylistResult>('add_to_playlist', { playlistId, videoId, allowDuplicate }),
  removeFromPlaylist: (playlistId: string, videoId: string, setVideoId = '') =>
    ytmRpc<{ ok: boolean }>('remove_from_playlist', { playlistId, videoId, setVideoId }),
  moveInPlaylist: (playlistId: string, setVideoId: string, successorSetVideoId = '') =>
    ytmRpc<{ ok: boolean }>('move_in_playlist', { playlistId, setVideoId, successorSetVideoId }),
  createPlaylist: (
    title: string,
    privacyStatus: 'PRIVATE' | 'UNLISTED' | 'PUBLIC' = 'PRIVATE',
    videoId = ''
  ) => ytmRpc<CreatePlaylistResult>('create_playlist', { title, privacyStatus, videoId }),
  getSearchSuggestions: (input = '') =>
    ytmRpc<SearchSuggestionsResponse>('search_suggestions', { input }),
  removeSearchHistory: (feedbackToken: string) =>
    ytmRpc<{ ok: boolean }>('remove_search_history', { feedbackToken }),

  scanLocalMusic: () => invoke<LocalLibraryResponse>('scan_local_music'),
  pickLocalFolder: () => invoke<LocalLibraryResponse | null>('pick_local_folder'),
  pickLocalFiles: () => invoke<LocalLibraryResponse | null>('pick_local_files'),
  removeLocalFolder: (folder: string) =>
    invoke<LocalLibraryResponse>('remove_local_folder', { folder }),
  takePendingLocalFiles: () => invoke<LocalTrack[]>('take_pending_local_files'),
  reportLocalPlayback: (payload: {
    active: boolean;
    isPlaying: boolean;
    title: string;
    artist: string;
  }) => invoke('report_local_playback', payload),
};
