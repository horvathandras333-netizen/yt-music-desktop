export type ViewMode = 'normal' | 'auth_web' | 'mini_player' | 'settings';

export type RouteKind = 'home' | 'explore' | 'library' | 'search' | 'browse' | 'stage';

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
}

export interface ShellState {
  mode: ViewMode;
  alwaysOnTop: boolean;
  closeToTray: boolean;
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
}

export interface BrowseResponse {
  meta: BrowseMeta | null;
  shelves: MediaShelf[];
}

export interface QueueTrack {
  title: string;
  artist: string;
  duration: string;
  thumbnail: string;
  videoId: string;
  playlistId: string;
  selected: boolean;
}

export interface NextResponse {
  tracks: QueueTrack[];
  lyricsBrowseId: string;
}

export interface LyricsResponse {
  lyrics: string;
  source: string;
}
