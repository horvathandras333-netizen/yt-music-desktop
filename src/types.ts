export type ViewMode = 'normal' | 'auth_web' | 'mini_player' | 'settings';

export type RouteKind = 'home' | 'explore' | 'library' | 'local' | 'search' | 'browse' | 'stage';

export interface RouteEntry {
  kind: RouteKind;
  browseId?: string;
  params?: string;
  query?: string;
  title?: string;
}

export interface PlaybackState {
  title: string;
  artist: string;
  artwork: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isLiked: boolean;
  repeat: string;
  videoId: string;
  playlistId: string;
  isReady: boolean;
  isSignedIn: boolean;
  avatarUrl: string;
  artistBrowseId?: string;
  albumTitle?: string;
  albumBrowseId?: string;
}

export interface ShellState {
  mode: ViewMode;
  alwaysOnTop: boolean;
  closeToTray: boolean;
  pauseOnTrayClose: boolean;
  minimizeAds: boolean;
  isMaximized: boolean;
  playback: PlaybackState;
}

export interface MediaItem {
  kind: 'song' | 'album' | 'playlist' | 'artist' | string;
  title: string;
  subtitle: string;
  duration?: string;
  thumbnail: string;
  videoId: string;
  playlistId: string;
  browseId: string;
  params: string;
  setVideoId?: string;
  artistBrowseId?: string;
  artistName?: string;
  albumBrowseId?: string;
  albumTitle?: string;
}

export interface SearchChip {
  title: string;
  params: string;
  selected: boolean;
}

export interface MediaShelf {
  title: string;
  layout: 'carousel' | 'list' | 'grid' | 'top_result';
  items: MediaItem[];
}

export interface BrowseMeta {
  title: string;
  subtitle: string;
  description: string;
  thumbnail: string;
  videoId: string;
  playlistId: string;
  editable?: boolean;
}

export interface BrowseResponse {
  meta: BrowseMeta | null;
  shelves: MediaShelf[];
  chips?: SearchChip[];
  historySongs?: MediaItem[];
}

export interface AddToPlaylistOption {
  playlistId: string;
  title: string;
  subtitle: string;
  thumbnail: string;
}

export interface AddToPlaylistOptionsResponse {
  playlists: AddToPlaylistOption[];
}

export interface AddToPlaylistResult {
  ok: boolean;
  status: 'added' | 'duplicate';
  message?: string;
}

export interface CreatePlaylistResult {
  playlistId: string;
}

export interface SearchSuggestion {
  query: string;
  isHistory: boolean;
  feedbackToken: string;
}

export interface SearchSuggestionsResponse {
  suggestions: SearchSuggestion[];
}

export interface QueueTrack {
  title: string;
  artist: string;
  duration: string;
  thumbnail: string;
  videoId: string;
  playlistId: string;
  selected: boolean;
  queueIndex?: number;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface NextResponse {
  tracks: QueueTrack[];
  lyricsBrowseId: string;
}

export interface LyricsResponse {
  lyrics: string;
  source: string;
}

export interface LocalTrack {
  id: string;
  path: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  duration: string;
  hasArt: boolean;
  format: string;
}

export interface LocalLibraryResponse {
  folders: string[];
  tracks: LocalTrack[];
  pickedIds?: string[];
}
