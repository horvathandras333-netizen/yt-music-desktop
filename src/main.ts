import './styles.css';
import { api, initRpcBridge, listenRelay } from './api';
import type {
  AddToPlaylistOption,
  BrowseResponse,
  MediaItem,
  MediaShelf,
  NextResponse,
  PlaybackState,
  RouteEntry,
  SearchSuggestion,
  ShellState,
} from './types';

const el = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;

const appRoot = el<HTMLDivElement>('app');
const ambientBg = el<HTMLDivElement>('ambient-bg');
const stageSplit = el<HTMLDivElement>('stage-split');
const mainStage = el<HTMLElement>('main-stage');
const nowPlayingRail = el<HTMLElement>('now-playing-rail');
const npRailCollapse = el<HTMLButtonElement>('np-rail-collapse');
const npRailContext = el<HTMLDivElement>('np-rail-context');
const npRailExpand = el<HTMLButtonElement>('np-rail-expand');
const npRailCoverBtn = el<HTMLButtonElement>('np-rail-cover-btn');
const npRailCover = el<HTMLImageElement>('np-rail-cover');
const npRailCoverFallback = el<HTMLDivElement>('np-rail-cover-fallback');
const npRailTitle = el<HTMLButtonElement>('np-rail-title');
const npRailArtist = el<HTMLButtonElement>('np-rail-artist');
const npRailLike = el<HTMLButtonElement>('np-rail-like');
const npRailAdd = el<HTMLButtonElement>('np-rail-add');
const npRailLyrics = el<HTMLButtonElement>('np-rail-lyrics');
const npRailQueueOpen = el<HTMLButtonElement>('np-rail-queue-open');
const npRailQueueList = el<HTMLDivElement>('np-rail-queue-list');
const sidebarPlaylists = el<HTMLDivElement>('sidebar-playlists');
const sidebarAvatar = el<HTMLImageElement>('sidebar-avatar');
const sidebarAvatarPlaceholder = el<HTMLDivElement>('sidebar-avatar-placeholder');
const sidebarAccountTitle = el<HTMLDivElement>('sidebar-account-title');
const sidebarAccountSub = el<HTMLDivElement>('sidebar-account-sub');

const btnHistBack = el<HTMLButtonElement>('btn-hist-back');
const btnHistFwd = el<HTMLButtonElement>('btn-hist-fwd');
const searchWrap = el<HTMLDivElement>('search-wrap');
const searchForm = el<HTMLFormElement>('search-form');
const searchInput = el<HTMLInputElement>('search-input');
const searchDropdown = el<HTMLDivElement>('search-dropdown');
const contextMenu = el<HTMLDivElement>('context-menu');
const btnPin = el<HTMLButtonElement>('btn-pin');

const pbArt = el<HTMLImageElement>('pb-art');
const pbArtPlaceholder = el<HTMLDivElement>('pb-art-placeholder');
const pbTitle = el<HTMLDivElement>('pb-title');
const pbArtist = el<HTMLButtonElement>('pb-artist');
const pbLike = el<HTMLButtonElement>('pb-like');
const pbAddPlaylist = el<HTMLButtonElement>('pb-add-playlist');
const pbLyricsBtn = el<HTMLButtonElement>('pb-lyrics-btn');
const pbRailBtn = el<HTMLButtonElement>('pb-rail-btn');
const pbQueueBtn = el<HTMLButtonElement>('pb-queue-btn');
const pbShuffle = el<HTMLButtonElement>('pb-shuffle');
const pbPlayIcon = el<SVGSVGElement>('pb-play-icon');
const pbSleep = el<HTMLButtonElement>('pb-sleep');
const pbSleepBadge = el<HTMLSpanElement>('pb-sleep-badge');
const sleepMenu = el<HTMLDivElement>('sleep-menu');

const playlistModal = el<HTMLDivElement>('playlist-modal');
const plModalClose = el<HTMLButtonElement>('pl-modal-close');
const plModalTrack = el<HTMLDivElement>('pl-modal-track');
const plModalFilter = el<HTMLInputElement>('pl-modal-filter');
const plModalNewToggle = el<HTMLButtonElement>('pl-modal-new-toggle');
const plModalNewForm = el<HTMLFormElement>('pl-modal-new-form');
const plModalNewName = el<HTMLInputElement>('pl-modal-new-name');
const plModalNewPrivacy = el<HTMLSelectElement>('pl-modal-new-privacy');
const plModalNewSubmit = el<HTMLButtonElement>('pl-modal-new-submit');
const plModalBanner = el<HTMLDivElement>('pl-modal-banner');
const plModalList = el<HTMLDivElement>('pl-modal-list');

const addSongsModal = el<HTMLDivElement>('add-songs-modal');
const asModalTitle = el<HTMLHeadingElement>('as-modal-title');
const asModalClose = el<HTMLButtonElement>('as-modal-close');
const asModalForm = el<HTMLFormElement>('as-modal-form');
const asModalInput = el<HTMLInputElement>('as-modal-input');
const asModalBanner = el<HTMLDivElement>('as-modal-banner');
const asModalResults = el<HTMLDivElement>('as-modal-results');

const toastStack = el<HTMLDivElement>('toast-stack');
const pbRepeat = el<HTMLButtonElement>('pb-repeat');
const pbCur = el<HTMLSpanElement>('pb-cur');
const pbDur = el<HTMLSpanElement>('pb-dur');
const pbSeekWrap = el<HTMLDivElement>('pb-seek-wrap');
const pbSeekTooltip = el<HTMLDivElement>('pb-seek-tooltip');
const pbSeekFill = el<HTMLDivElement>('pb-seek-fill');
const pbMute = el<HTMLButtonElement>('pb-mute');
const pbVolSlider = el<HTMLInputElement>('pb-vol-slider');
const pbVolLabel = el<HTMLSpanElement>('pb-vol-label');

function formatVolumeLabel(vol: number, isMuted: boolean): string {
  if (isMuted || vol <= 0) return '0%';
  const pct = Math.max(0, Math.min(100, vol * 100));
  if (pct < 10 && Math.abs(pct - Math.round(pct)) >= 0.2) {
    return `${pct.toFixed(1)}%`;
  }
  return `${Math.round(pct)}%`;
}

function syncVolumeUi(vol: number, isMuted: boolean) {
  const sliderVal = isMuted ? 0 : Math.round(Math.max(0, Math.min(1, vol)) * 200) / 2;
  pbMute.classList.toggle('active', isMuted || sliderVal === 0);
  pbVolSlider.value = String(sliderVal);
  pbVolLabel.textContent = formatVolumeLabel(vol, isMuted);
}

const settingsAuthStatus = el<HTMLDivElement>('settings-auth-status');
const toggleTray = el<HTMLInputElement>('toggle-tray');
const togglePauseTray = el<HTMLInputElement>('toggle-pause-tray');
const toggleAot = el<HTMLInputElement>('toggle-aot');
const toggleAds = el<HTMLInputElement>('toggle-ads');

const miniBackdrop = el<HTMLDivElement>('mini-backdrop');
const miniArt = el<HTMLImageElement>('mini-art');
const miniArtFallback = el<HTMLDivElement>('mini-art-fallback');
const miniTitle = el<HTMLDivElement>('mini-title');
const miniArtist = el<HTMLDivElement>('mini-artist');
const miniPlayIcon = el<SVGSVGElement>('mini-play-icon');
const miniLike = el<HTMLButtonElement>('mini-like');
const miniShuffle = el<HTMLButtonElement>('mini-shuffle');
const miniRepeat = el<HTMLButtonElement>('mini-repeat');
const miniPin = el<HTMLButtonElement>('mini-pin');
const miniTime = el<HTMLSpanElement>('mini-time');
const miniProgressHit = el<HTMLDivElement>('mini-progress-hit');
const miniProgressFill = el<HTMLDivElement>('mini-progress-fill');

let currentPlayback: PlaybackState = {
  title: '',
  artist: '',
  artwork: '',
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  isMuted: false,
  isLiked: false,
  repeat: 'off',
  videoId: '',
  playlistId: '',
  isReady: false,
  isSignedIn: false,
  avatarUrl: '',
};

const historyStack: RouteEntry[] = [{ kind: 'home' }];
let historyIndex = 0;
let libraryTab: 'playlists' | 'liked' | 'albums' | 'artists' = 'playlists';
let stageTab: 'queue' | 'lyrics' = 'queue';
let playlistsLoadedForAuth = false;
let cachedQueueKey = '';
let cachedNext: NextResponse | null = null;
let cachedLyrics: { browseId: string; text: string; source: string } | null = null;
const lyricsAvailCache = new Map<string, string>();
const lyricsAvailPending = new Set<string>();
let lastNextAttemptKey = '';
let railUserCollapsed = false;
let lastRailArtwork = '';
let lastPbArtwork = '';
let lastAvatarUrl = '';
let lastRailQueueSig = '';
let renderSeq = 0;
let volDragging = false;
let volLockUntil = 0;
let seekDragging = false;
let seekLockUntil = 0;
let repeatLockUntil = 0;
let lastBrowse: { key: string; res: BrowseResponse } | null = null;
let reuseBrowseOnce = false;
let browseFilterRouteKey = '';
let browseFilterText = '';
let shuffleFlashTimer: number | null = null;
let lastPlaybackTime = 0;
let sleepState: {
  mode: 'off' | 'timed' | 'after_track';
  endsAt: number;
  trackVideoId: string;
} = { mode: 'off', endsAt: 0, trackVideoId: '' };
const SEARCH_HISTORY_KEY = 'ytm_search_history';
const PINNED_PLAYLISTS_KEY = 'ytm_pinned_playlists';
const RECENT_PLAYLISTS_KEY = 'ytm_recent_playlists_v1';
const PLAY_STATS_KEY = 'ytm_play_stats_v1';
const MAX_LOCAL_HISTORY = 20;
const MAX_RECENT_PLAYLISTS = 16;
const MAX_PLAY_STATS = 120;
let cachedCloudHistory: SearchSuggestion[] | null = null;
let cachedSidebarItems: MediaItem[] = [];
let justDraggedUntil = 0;

interface PlayStatEntry {
  videoId: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  playlistId: string;
  count: number;
  lastPlayedAt: number;
}

let activePlayVideoId = '';
let activePlayAccumMs = 0;
let activePlayLastTickAt = 0;
let activePlayRecorded = false;
let activePlayMeta: Omit<PlayStatEntry, 'count' | 'lastPlayedAt'> | null = null;

function readRecentPlaylistIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

function recordRecentPlaylistId(playlistId: string) {
  if (!playlistId) return;
  try {
    const next = [playlistId, ...readRecentPlaylistIds().filter((id) => id !== playlistId)].slice(
      0,
      MAX_RECENT_PLAYLISTS
    );
    localStorage.setItem(RECENT_PLAYLISTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function readPlayStats(): Record<string, PlayStatEntry> {
  try {
    const raw = localStorage.getItem(PLAY_STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PlayStatEntry>) : {};
  } catch {
    return {};
  }
}

function writePlayStats(stats: Record<string, PlayStatEntry>) {
  try {
    const entries = Object.values(stats)
      .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, MAX_PLAY_STATS);
    const trimmed: Record<string, PlayStatEntry> = {};
    for (const entry of entries) trimmed[entry.videoId] = entry;
    localStorage.setItem(PLAY_STATS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function commitPlayStat(meta: Omit<PlayStatEntry, 'count' | 'lastPlayedAt'>) {
  if (!meta.videoId || !meta.title) return;
  const stats = readPlayStats();
  const prev = stats[meta.videoId];
  stats[meta.videoId] = {
    videoId: meta.videoId,
    title: meta.title || prev?.title || '',
    subtitle: meta.subtitle || prev?.subtitle || '',
    thumbnail: meta.thumbnail || prev?.thumbnail || '',
    playlistId: meta.playlistId || prev?.playlistId || '',
    count: (prev?.count || 0) + 1,
    lastPlayedAt: Date.now(),
  };
  writePlayStats(stats);
}

function recordPlaySessionTick(pb: PlaybackState) {
  const now = Date.now();
  const isTrackActive = Boolean(pb.videoId && pb.title && !pb.title.startsWith('Skipping ad'));

  if (pb.videoId !== activePlayVideoId) {
    if (activePlayMeta && !activePlayRecorded && activePlayAccumMs >= 3000) {
      commitPlayStat(activePlayMeta);
    }
    activePlayVideoId = pb.videoId || '';
    activePlayAccumMs = 0;
    activePlayLastTickAt = now;
    activePlayRecorded = false;
    activePlayMeta = isTrackActive
      ? {
          videoId: pb.videoId,
          title: pb.title,
          subtitle: pb.artist || '',
          thumbnail: pb.artwork || '',
          playlistId: pb.playlistId || '',
        }
      : null;
    return;
  }

  if (!isTrackActive) {
    activePlayLastTickAt = now;
    return;
  }

  activePlayMeta = {
    videoId: pb.videoId,
    title: pb.title,
    subtitle: pb.artist || activePlayMeta?.subtitle || '',
    thumbnail: pb.artwork || activePlayMeta?.thumbnail || '',
    playlistId: pb.playlistId || activePlayMeta?.playlistId || '',
  };

  if (pb.isPlaying) {
    const dt = Math.min(Math.max(now - activePlayLastTickAt, 0), 3000);
    activePlayAccumMs += dt;
    if (!activePlayRecorded && activePlayAccumMs >= 8000) {
      activePlayRecorded = true;
      commitPlayStat(activePlayMeta);
    }
  }
  activePlayLastTickAt = now;
}

function buildFrequentHomeShelf(homeRes: BrowseResponse): MediaShelf | null {
  const stats = readPlayStats();
  const rankedStats = Object.values(stats)
    .filter((entry) => entry.videoId && entry.title)
    .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt);

  const items: MediaItem[] = [];
  const seen = new Set<string>();
  const historyMap = new Map<string, MediaItem>();
  for (const h of homeRes.historySongs || []) {
    if (h.videoId && !historyMap.has(h.videoId)) historyMap.set(h.videoId, h);
  }

  for (const entry of rankedStats) {
    if (items.length >= 12) break;
    if (seen.has(entry.videoId)) continue;
    seen.add(entry.videoId);
    const hist = historyMap.get(entry.videoId);
    const baseSub = entry.subtitle || hist?.subtitle || 'Song';
    items.push({
      kind: 'song',
      title: entry.title,
      subtitle: entry.count > 1 ? `${baseSub} • Played ${entry.count}×` : baseSub,
      thumbnail: entry.thumbnail || hist?.thumbnail || '',
      videoId: entry.videoId,
      playlistId: entry.playlistId || hist?.playlistId || '',
      browseId: '',
      params: '',
      duration: hist?.duration || '',
    });
  }

  for (const h of homeRes.historySongs || []) {
    if (items.length >= 12) break;
    if (!h.videoId || seen.has(h.videoId)) continue;
    seen.add(h.videoId);
    items.push({
      ...h,
      kind: 'song',
      subtitle: h.subtitle || 'Recently played',
    });
  }

  if (items.length === 0) return null;
  return {
    title: 'Frequently Played',
    layout: 'grid',
    items,
  };
}

interface PinnedPlaylist {
  browseId: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  params: string;
  playlistId: string;
}
let dropdownItems: SearchSuggestion[] = [];
let dropdownActiveIdx = -1;
let suggestDebounceTimer: number | null = null;
let suggestReqSeq = 0;

type TrackLayout = 'list' | 'grid';
let browseView: TrackLayout = (() => {
  try {
    return localStorage.getItem('ytm_browse_view') === 'grid' ? 'grid' : 'list';
  } catch (_) {
    return 'list';
  }
})();

const LIST_SVG =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="5.5" y1="4" x2="14" y2="4"/><line x1="5.5" y1="8" x2="14" y2="8"/><line x1="5.5" y1="12" x2="14" y2="12"/><circle cx="2.5" cy="4" r="0.6" fill="currentColor"/><circle cx="2.5" cy="8" r="0.6" fill="currentColor"/><circle cx="2.5" cy="12" r="0.6" fill="currentColor"/></svg>';
const GRID_SVG =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function playSvg(playing: boolean): string {
  return playing
    ? '<rect x="3.5" y="3" width="3" height="10" rx="0.8" fill="currentColor" stroke="none"/><rect x="9.5" y="3" width="3" height="10" rx="0.8" fill="currentColor" stroke="none"/>'
    : '<polygon points="4.5,3 4.5,13 13,8" fill="currentColor" stroke="none"/>';
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Animated "now playing" bars; CSS shows them only on the playing item. */
function buildEq(className = ''): HTMLSpanElement {
  const eq = makeEl('span', `eq ${className}`.trim());
  eq.setAttribute('aria-hidden', 'true');
  eq.append(makeEl('i'), makeEl('i'), makeEl('i'));
  return eq;
}

/** Only allow HTTPS artwork URLs on <img> elements. */
function safeImgUrl(url: string): string {
  return url && url.startsWith('https://') ? url : '';
}

/** Ask Google's image CDN for a larger square so song art stays sharp in grid cards. */
function largeThumb(url: string): string {
  const safe = safeImgUrl(url);
  return safe ? safe.replace(/=w\d+-h\d+/, '=w400-h400') : '';
}

function showToast(message: string, isError = false) {
  const toast = makeEl('div', `toast ${isError ? 'error' : ''}`.trim(), message);
  toastStack.append(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

/** Mark the playing track (rows, cards) and playlist (sidebar) from live playback state. */
function refreshPlayingMarks() {
  const { videoId, playlistId, isPlaying } = currentPlayback;
  mainStage.querySelectorAll<HTMLElement>('[data-video-id]').forEach((node) => {
    const on = Boolean(videoId) && node.dataset.videoId === videoId;
    node.classList.toggle('playing', on);
    node.classList.toggle('paused', on && !isPlaying);
  });
  sidebarPlaylists.querySelectorAll<HTMLElement>('[data-playlist-id]').forEach((node) => {
    const on = Boolean(playlistId) && node.dataset.playlistId === playlistId;
    node.classList.toggle('now-playing', on);
    node.classList.toggle('paused', on && !isPlaying);
  });
}

function currentRoute(): RouteEntry {
  return historyStack[historyIndex];
}

function updateNavUI() {
  const route = currentRoute();
  btnHistBack.disabled = historyIndex <= 0;
  btnHistFwd.disabled = historyIndex >= historyStack.length - 1;
  document.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === route.kind);
  });
  sidebarPlaylists.querySelectorAll<HTMLElement>('.playlist-item').forEach((node) => {
    node.classList.toggle(
      'active',
      route.kind === 'browse' && Boolean(route.browseId) && node.dataset.browse === route.browseId
    );
  });
  updatePlayerLyricsButton();
}

function updatePlayerLyricsButton() {
  const vid = currentPlayback.videoId;
  const isTrack =
    currentPlayback.isReady &&
    Boolean(vid) &&
    !currentPlayback.title?.startsWith('Skipping ad');
  const hasLyrics = isTrack && Boolean(lyricsAvailCache.get(vid));
  pbLyricsBtn.classList.toggle('hidden', !hasLyrics);
  const route = currentRoute();
  const inStage = route.kind === 'stage' && (!appRoot.dataset.mode || appRoot.dataset.mode === 'normal');
  pbLyricsBtn.classList.toggle('active', hasLyrics && inStage && stageTab === 'lyrics');
  pbQueueBtn.classList.toggle('active', inStage && stageTab === 'queue');
  renderNowPlayingRail();
}

function renderNowPlayingRail() {
  const vid = currentPlayback.videoId;
  const hasTrack =
    currentPlayback.isReady &&
    Boolean(vid) &&
    !currentPlayback.title?.startsWith('Skipping ad');
  const route = currentRoute();
  const inNormal = !appRoot.dataset.mode || appRoot.dataset.mode === 'normal';
  const onFullStage = route.kind === 'stage';
  const showRail = hasTrack && inNormal && !onFullStage && !railUserCollapsed;

  stageSplit.classList.toggle('rail-open', showRail);
  nowPlayingRail.setAttribute('aria-hidden', String(!showRail));
  pbRailBtn.classList.toggle('hidden', !hasTrack);
  pbRailBtn.classList.toggle('active', showRail);
  pbRailBtn.disabled = onFullStage;

  if (!hasTrack) {
    lastRailArtwork = '';
    if (lastRailQueueSig !== 'none') {
      lastRailQueueSig = 'none';
      npRailQueueList.replaceChildren();
    }
    return;
  }

  npRailContext.textContent = currentPlayback.albumTitle || 'Now Playing';
  const safeArt = safeImgUrl(currentPlayback.artwork);
  if (safeArt !== lastRailArtwork) {
    lastRailArtwork = safeArt;
    if (safeArt) {
      npRailCover.src = safeArt;
      npRailCover.classList.remove('hidden');
      npRailCoverFallback.classList.add('hidden');
    } else {
      npRailCover.removeAttribute('src');
      npRailCover.classList.add('hidden');
      npRailCoverFallback.classList.remove('hidden');
    }
  }

  npRailTitle.textContent = currentPlayback.title || 'Now Playing';
  npRailArtist.textContent = currentPlayback.artist || '';
  npRailArtist.classList.toggle('clickable', Boolean(currentPlayback.artist));
  npRailArtist.title = currentPlayback.artist ? `Open artist: ${currentPlayback.artist}` : '';
  npRailLike.classList.toggle('active', currentPlayback.isLiked);
  npRailLyrics.classList.toggle('hidden', !lyricsAvailCache.get(vid));

  const key = `${vid}|${currentPlayback.playlistId}`;
  const queueReady = Boolean(cachedNext && cachedQueueKey === key);
  const allTracks = queueReady && cachedNext ? cachedNext.tracks : [];
  let curIdx = allTracks.findIndex((t) => t.selected);
  if (curIdx < 0) curIdx = allTracks.findIndex((t) => t.videoId === vid);
  const upcoming = (curIdx >= 0 ? allTracks.slice(curIdx + 1) : allTracks).slice(0, 3);

  const sig = !queueReady
    ? `loading:${key}`
    : upcoming.length > 0
      ? upcoming.map((t) => `${t.videoId}:${t.queueIndex ?? ''}:${t.title}`).join('|')
      : `empty:${key}`;
  if (sig === lastRailQueueSig) return;
  lastRailQueueSig = sig;

  if (!queueReady) {
    npRailQueueList.replaceChildren(makeEl('div', 'np-rail-q-empty', 'Loading Up Next...'));
    return;
  }
  if (upcoming.length === 0) {
    npRailQueueList.replaceChildren(makeEl('div', 'np-rail-q-empty', 'End of queue'));
    return;
  }

  const frag = document.createDocumentFragment();
  for (const tr of upcoming) {
    const row = makeEl('div', 'np-rail-q-item');
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.title = [tr.title, tr.artist].filter(Boolean).join(' — ');

    const thumb = makeEl('span', 'np-rail-q-thumb');
    const thumbUrl = safeImgUrl(tr.thumbnail);
    if (thumbUrl) {
      const img = makeEl('img');
      img.src = thumbUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', () => {
        img.remove();
        thumb.textContent = '♪';
      });
      thumb.append(img);
    } else {
      thumb.textContent = '♪';
    }

    const meta = makeEl('div', 'np-rail-q-meta');
    meta.append(
      makeEl('div', 'np-rail-q-title', tr.title || 'Track'),
      makeEl('div', 'np-rail-q-artist', tr.artist || '')
    );

    row.append(thumb, meta);
    if (tr.queueIndex !== undefined) {
      const qIdx = tr.queueIndex;
      const rmBtn = makeEl('button', 'np-rail-q-rm', '×');
      rmBtn.type = 'button';
      rmBtn.title = 'Remove from queue';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        void handleRemoveQueueItem(qIdx, tr.title);
      });
      row.append(rmBtn);
    }
    const playUpcoming = () => {
      if (tr.queueIndex !== undefined) {
        const idx = tr.queueIndex;
        void api
          .selectQueueItem(idx)
          .catch(() => void api.playMedia(tr.videoId, tr.playlistId || currentPlayback.playlistId));
      } else {
        void api.playMedia(tr.videoId, tr.playlistId || currentPlayback.playlistId);
      }
    };
    row.addEventListener('click', playUpcoming);
    row.addEventListener('keydown', (e) => {
      if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        playUpcoming();
      }
    });
    frag.append(row);
  }
  npRailQueueList.replaceChildren(frag);
}

async function ensureLyricsAvailability(videoId: string, playlistId = '') {
  if (!videoId) return;
  const key = `${videoId}|${playlistId}`;
  if (cachedNext && cachedQueueKey === key) {
    lyricsAvailCache.set(videoId, cachedNext.lyricsBrowseId || '');
    updatePlayerLyricsButton();
    return;
  }
  if (lyricsAvailPending.has(key) || (lastNextAttemptKey === key && lyricsAvailCache.has(videoId))) return;
  lastNextAttemptKey = key;
  lyricsAvailPending.add(key);
  try {
    const next = await api.fetchNext(videoId, playlistId);
    cachedNext = next;
    cachedQueueKey = key;
    lyricsAvailCache.set(videoId, next.lyricsBrowseId || '');
    if (currentPlayback.videoId === videoId) {
      updatePlayerLyricsButton();
    }
  } catch {
    if (lastNextAttemptKey === key) lastNextAttemptKey = '';
  } finally {
    lyricsAvailPending.delete(key);
  }
}

function navigateTo(entry: RouteEntry) {
  historyStack.splice(historyIndex + 1);
  historyStack.push(entry);
  historyIndex = historyStack.length - 1;
  updateNavUI();
  void renderCurrentRoute();
}

function goBack(): boolean {
  if (appRoot.dataset.mode === 'settings') {
    void api.setViewMode('normal');
    return true;
  }
  if (appRoot.dataset.mode && appRoot.dataset.mode !== 'normal') {
    return false;
  }
  if (historyIndex <= 0) return false;
  historyIndex--;
  updateNavUI();
  void renderCurrentRoute();
  return true;
}

function goForward(): boolean {
  if (appRoot.dataset.mode && appRoot.dataset.mode !== 'normal') {
    return false;
  }
  if (historyIndex >= historyStack.length - 1) return false;
  historyIndex++;
  updateNavUI();
  void renderCurrentRoute();
  return true;
}

function openItem(item: MediaItem, fallbackPlaylistId = '') {
  if (Date.now() < justDraggedUntil) return;
  if (item.videoId && item.kind === 'song') {
    void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId);
    return;
  }
  if (item.browseId) {
    navigateTo({
      kind: 'browse',
      browseId: item.browseId,
      params: item.params,
      title: item.title,
    });
    return;
  }
  if (item.videoId || item.playlistId) {
    void api.playMedia(item.videoId, item.playlistId);
  }
}

function renderSkeleton(title: string, sub = 'Loading from your YouTube Music session...') {
  mainStage.classList.remove('browse-filtered');
  mainStage.replaceChildren();
  const hdr = makeEl('div', 'view-header');
  const left = makeEl('div');
  left.append(makeEl('h1', 'view-title', title), makeEl('p', 'view-sub', sub));
  hdr.append(left);
  const grid = makeEl('div', 'skeleton-grid');
  for (let i = 0; i < 8; i++) {
    grid.append(makeEl('div', 'skeleton-card'));
  }
  mainStage.append(hdr, grid);
}

function renderErrorState(title: string, msg: string, retry: () => void) {
  mainStage.replaceChildren();
  const box = makeEl('div', 'empty-state');
  box.append(makeEl('h2', undefined, title), makeEl('p', 'view-sub', msg));
  const btn = makeEl('button', 'fluent-btn primary', 'Retry');
  btn.style.marginTop = '14px';
  btn.addEventListener('click', retry);
  box.append(btn);
  mainStage.append(box);
}

const CTX_ICON_TRASH =
  '<svg viewBox="0 0 16 16"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5v8a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-8"/></svg>';
const CTX_ICON_UP =
  '<svg viewBox="0 0 16 16"><path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7"/></svg>';
const CTX_ICON_DOWN =
  '<svg viewBox="0 0 16 16"><path d="M8 3.5v9M4.5 9 8 12.5 11.5 9"/></svg>';
const CTX_ICON_LEFT =
  '<svg viewBox="0 0 16 16"><path d="M12.5 8h-9M7 4.5 3.5 8 7 11.5"/></svg>';
const CTX_ICON_RIGHT =
  '<svg viewBox="0 0 16 16"><path d="M3.5 8h9M9 4.5 12.5 8 9 11.5"/></svg>';
const CTX_ICON_GRIP =
  '<svg viewBox="0 0 16 16"><circle cx="5.5" cy="4" r="1.1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="4" r="1.1" fill="currentColor" stroke="none"/><circle cx="5.5" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="5.5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="12" r="1.1" fill="currentColor" stroke="none"/></svg>';

interface RemoveTrackConfig {
  playlistId: string;
  requireSetId: boolean;
  canReorder?: boolean;
  removeLabel?: string;
  onRemove?: () => void;
}

interface ReorderContext {
  index: number;
  total: number;
  onMove: (toIndex: number) => void;
}

const playlistEditQueue = new Map<string, Promise<unknown>>();

function enqueuePlaylistEdit<T>(playlistId: string, fn: () => Promise<T>): Promise<T> {
  const prev = playlistEditQueue.get(playlistId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  playlistEditQueue.set(playlistId, next);
  return next;
}

function canDeleteFromPlaylist(item: MediaItem, cfg?: RemoveTrackConfig): cfg is RemoveTrackConfig {
  return Boolean(cfg && item.videoId && (!cfg.requireSetId || Boolean(item.setVideoId)));
}

function canReorderTrack(item: MediaItem, cfg?: RemoveTrackConfig): boolean {
  return Boolean(
    cfg?.canReorder &&
      !browseFilterText &&
      item.videoId &&
      (!cfg.requireSetId || Boolean(item.setVideoId))
  );
}

function buildMediaCard(
  item: MediaItem,
  fallbackPlaylistId = '',
  removeConfig?: RemoveTrackConfig,
  reorderCtx?: ReorderContext
): HTMLDivElement {
  const card = makeEl('div', `media-card ${item.kind === 'artist' ? 'artist' : ''}`);
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.dataset.filterText = `${item.title} ${item.subtitle}`.toLowerCase();
  const isSong = item.kind === 'song' && Boolean(item.videoId);
  if (isSong) card.dataset.videoId = item.videoId;
  const wrap = makeEl('div', 'card-thumb-wrap');
  const safeThumb = isSong ? largeThumb(item.thumbnail) : safeImgUrl(item.thumbnail);
  if (safeThumb) {
    const img = makeEl('img', 'card-thumb');
    img.src = safeThumb;
    img.loading = 'lazy';
    img.alt = '';
    img.draggable = false;
    wrap.append(img);
  }

  if (item.videoId || item.playlistId) {
    const fab = makeEl('button', 'card-play-fab');
    fab.type = 'button';
    fab.title = 'Play';
    fab.innerHTML = '<svg viewBox="0 0 16 16"><polygon points="4.5,3 4.5,13 13,8" fill="currentColor"/></svg>';
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId);
    });
    wrap.append(fab);
  }

  const canDelete = canDeleteFromPlaylist(item, removeConfig);
  const canReorder = Boolean(reorderCtx && canReorderTrack(item, removeConfig));
  if (canReorder && reorderCtx) {
    card.classList.add('reorderable');
    const bar = makeEl('div', 'card-reorder-bar');

    const grip = makeEl('span', 'card-action-fab drag-grip');
    grip.title = 'Drag to reorder';
    grip.innerHTML = CTX_ICON_GRIP;
    grip.addEventListener('click', (e) => e.stopPropagation());
    bar.append(grip);

    const prevBtn = makeEl('button', 'card-action-fab');
    prevBtn.type = 'button';
    prevBtn.title = 'Move backward';
    prevBtn.disabled = reorderCtx.index <= 0;
    prevBtn.innerHTML = CTX_ICON_LEFT;
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (reorderCtx.index > 0) reorderCtx.onMove(reorderCtx.index - 1);
    });
    bar.append(prevBtn);

    const nextBtn = makeEl('button', 'card-action-fab');
    nextBtn.type = 'button';
    nextBtn.title = 'Move forward';
    nextBtn.disabled = reorderCtx.index >= reorderCtx.total - 1;
    nextBtn.innerHTML = CTX_ICON_RIGHT;
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (reorderCtx.index < reorderCtx.total - 1) reorderCtx.onMove(reorderCtx.index + 1);
    });
    bar.append(nextBtn);
    wrap.append(bar);
  }

  if (item.videoId || canDelete) {
    const topActions = makeEl('div', 'card-top-actions');
    if (item.videoId) {
      const addFab = makeEl('button', 'card-action-fab', '+');
      addFab.type = 'button';
      addFab.title = 'Add to playlist';
      addFab.addEventListener('click', (e) => {
        e.stopPropagation();
        openAddToPlaylistModal({
          videoId: item.videoId,
          title: item.title,
          artist: item.subtitle,
          thumbnail: item.thumbnail,
        });
      });
      topActions.append(addFab);
    }
    if (canDelete && removeConfig) {
      const rmFab = makeEl('button', 'card-action-fab danger');
      rmFab.type = 'button';
      rmFab.title =
        removeConfig.removeLabel ||
        (removeConfig.playlistId === 'LM' ? 'Remove from Liked Music' : 'Remove from playlist');
      rmFab.innerHTML = CTX_ICON_TRASH;
      rmFab.addEventListener('click', (e) => {
        e.stopPropagation();
        if (removeConfig.onRemove) removeConfig.onRemove();
        else void handleRemoveFromPlaylist(removeConfig.playlistId, item);
      });
      topActions.append(rmFab);
    }
    wrap.append(topActions);
  }

  if (isSong) wrap.append(buildEq('card-eq'));

  card.append(
    wrap,
    makeEl('div', 'card-title', item.title),
    makeEl('div', 'card-sub', item.subtitle || item.kind)
  );
  card.addEventListener('click', () => openItem(item, fallbackPlaylistId));
  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openItemContextMenu(
      e.clientX,
      e.clientY,
      item,
      fallbackPlaylistId,
      removeConfig,
      canReorder ? reorderCtx : undefined
    );
  });
  card.addEventListener('keydown', (e) => {
    if (e.target === card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openItem(item, fallbackPlaylistId);
    }
  });
  return card;
}

function buildTrackRow(
  item: MediaItem,
  idx: number,
  fallbackPlaylistId = '',
  removeConfig?: RemoveTrackConfig,
  onActivate?: () => void,
  reorderCtx?: ReorderContext
): HTMLDivElement {
  const canDelete = canDeleteFromPlaylist(item, removeConfig);
  const canReorder = Boolean(reorderCtx && canReorderTrack(item, removeConfig));
  const row = makeEl(
    'div',
    `track-row${canReorder ? ' reorderable' : ''}${canDelete || canReorder ? ' editable-row' : ''}`
  );
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  if (item.videoId) row.dataset.videoId = item.videoId;
  row.dataset.filterText = `${item.title} ${item.subtitle}`.toLowerCase();

  if (canReorder) {
    const grip = makeEl('span', 'drag-handle');
    grip.title = 'Drag to reorder';
    grip.innerHTML = CTX_ICON_GRIP;
    grip.addEventListener('click', (e) => e.stopPropagation());
    row.append(grip);
  }

  const idxEl = makeEl('span', 'track-idx');
  idxEl.append(makeEl('span', 'idx-num', String(idx + 1)), buildEq());
  const thumb = makeEl('img', 'track-thumb');
  const safeThumb = safeImgUrl(item.thumbnail);
  if (safeThumb) thumb.src = safeThumb;
  thumb.loading = 'lazy';
  thumb.alt = '';
  thumb.draggable = false;

  const info = makeEl('div', 'track-info');
  info.append(
    makeEl('div', 'track-title', item.title),
    makeEl('div', 'track-sub', item.subtitle)
  );

  const actions = makeEl('div', 'row-actions');
  if (canReorder && reorderCtx) {
    const upBtn = makeEl('button', 'row-action-btn reorder-btn');
    upBtn.type = 'button';
    upBtn.title = 'Move backward';
    upBtn.disabled = reorderCtx.index <= 0;
    upBtn.innerHTML = CTX_ICON_UP;
    upBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (reorderCtx.index > 0) reorderCtx.onMove(reorderCtx.index - 1);
    });

    const downBtn = makeEl('button', 'row-action-btn reorder-btn');
    downBtn.type = 'button';
    downBtn.title = 'Move forward';
    downBtn.disabled = reorderCtx.index >= reorderCtx.total - 1;
    downBtn.innerHTML = CTX_ICON_DOWN;
    downBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (reorderCtx.index < reorderCtx.total - 1) reorderCtx.onMove(reorderCtx.index + 1);
    });
    actions.append(upBtn, downBtn);
  }
  if (item.videoId) {
    const addBtn = makeEl('button', 'row-action-btn', '+');
    addBtn.type = 'button';
    addBtn.title = 'Add to playlist';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddToPlaylistModal({
        videoId: item.videoId,
        title: item.title,
        artist: item.subtitle,
        thumbnail: item.thumbnail,
      });
    });
    actions.append(addBtn);
  }
  if (canDelete && removeConfig) {
    const rmBtn = makeEl('button', 'row-action-btn danger');
    rmBtn.type = 'button';
    rmBtn.title =
      removeConfig.removeLabel ||
      (removeConfig.playlistId === 'LM' ? 'Remove from Liked Music' : 'Remove from playlist');
    rmBtn.innerHTML = CTX_ICON_TRASH;
    rmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (removeConfig.onRemove) removeConfig.onRemove();
      else void handleRemoveFromPlaylist(removeConfig.playlistId, item);
    });
    actions.append(rmBtn);
  }

  const dur = makeEl('span', 'track-dur', item.duration || '');
  row.append(idxEl, thumb, info, actions, dur);

  const activate = () => {
    if (Date.now() < justDraggedUntil) return;
    if (onActivate) {
      onActivate();
    } else if (item.videoId) {
      void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId);
    } else {
      openItem(item);
    }
  };
  row.addEventListener('click', activate);
  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openItemContextMenu(
      e.clientX,
      e.clientY,
      item,
      fallbackPlaylistId,
      removeConfig,
      canReorder ? reorderCtx : undefined
    );
  });
  row.addEventListener('keydown', (e) => {
    if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      activate();
    }
  });
  return row;
}

function attachPlaylistDragReorder(
  container: HTMLElement,
  itemSelector: string,
  isGrid: boolean,
  canDragAt: (index: number) => boolean,
  onDropReorder: (fromIdx: number, toIdx: number) => void
) {
  container.addEventListener('pointerdown', (startEvent) => {
    if (startEvent.button !== 0 || browseFilterText) return;
    const rawTarget = startEvent.target as HTMLElement | null;
    if (!rawTarget) return;
    const onGrip = Boolean(rawTarget.closest('.drag-handle, .drag-grip'));
    if (!onGrip && rawTarget.closest('button, a, input, select, textarea')) return;

    const sourceEl = rawTarget.closest<HTMLElement>(itemSelector);
    if (!sourceEl || sourceEl.parentElement !== container) return;
    const items = Array.from(container.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.matches(itemSelector)
    );
    const fromIdx = items.indexOf(sourceEl);
    if (fromIdx < 0 || items.length < 2 || !canDragAt(fromIdx)) return;

    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    const startScrollTop = mainStage.scrollTop;
    const threshold = onGrip ? 3 : 8;
    let lastClientX = startX;
    let lastClientY = startY;
    let dragging = false;
    let currentTargetIdx = fromIdx;
    let initialRects: DOMRect[] = [];
    let ghostEl: HTMLElement | null = null;
    let scrollRaf = 0;

    const computeTargetSlot = (clientX: number, adjY: number): number => {
      if (initialRects.length === 0) return fromIdx;
      let hitIdx = currentTargetIdx;

      if (!isGrid) {
        if (adjY <= initialRects[0].top) return 0;
        if (adjY >= initialRects[initialRects.length - 1].bottom) return initialRects.length - 1;
        let bestDist = Infinity;
        for (let i = 0; i < initialRects.length; i++) {
          const r = initialRects[i];
          if (adjY >= r.top && adjY <= r.bottom) {
            hitIdx = i;
            break;
          }
          const dist = Math.abs(adjY - (r.top + r.height / 2));
          if (dist < bestDist) {
            bestDist = dist;
            hitIdx = i;
          }
        }
      } else {
        let bestScore = Infinity;
        for (let i = 0; i < initialRects.length; i++) {
          const r = initialRects[i];
          const inY = adjY >= r.top && adjY <= r.bottom;
          const inX = clientX >= r.left && clientX <= r.right;
          if (inX && inY) {
            hitIdx = i;
            break;
          }
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dyWeight = inY ? 0 : Math.abs(adjY - cy) * 2.5;
          const dxWeight = Math.abs(clientX - cx);
          const score = dyWeight + dxWeight;
          if (score < bestScore) {
            bestScore = score;
            hitIdx = i;
          }
        }
      }
      return Math.max(0, Math.min(items.length - 1, hitIdx));
    };

    const applyPreviewTransforms = (targetIdx: number) => {
      if (targetIdx === currentTargetIdx) return;
      currentTargetIdx = targetIdx;
      const order = items.map((_, i) => i).filter((i) => i !== fromIdx);
      order.splice(currentTargetIdx, 0, fromIdx);
      for (let slot = 0; slot < order.length; slot++) {
        const origIdx = order[slot];
        const dx = initialRects[slot].left - initialRects[origIdx].left;
        const dy = initialRects[slot].top - initialRects[origIdx].top;
        items[origIdx].style.transform =
          dx === 0 && dy === 0 ? '' : `translate3d(${dx}px, ${dy}px, 0)`;
      }
    };

    const ghostScale = isGrid ? 1.03 : 1.008;

    const updateDragFrame = () => {
      if (!dragging) return;
      justDraggedUntil = Date.now() + 300;
      if (ghostEl) {
        const dx = lastClientX - startX;
        const dy = lastClientY - startY;
        ghostEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${ghostScale})`;
      }
      const adjY = lastClientY + (mainStage.scrollTop - startScrollTop);
      applyPreviewTransforms(computeTargetSlot(lastClientX, adjY));
    };

    const tickEdgeScroll = () => {
      if (!dragging) {
        scrollRaf = 0;
        return;
      }
      const stageRect = mainStage.getBoundingClientRect();
      let delta = 0;
      if (lastClientY < stageRect.top + 48) delta = -9;
      else if (lastClientY > stageRect.bottom - 48) delta = 9;
      if (delta !== 0) {
        const before = mainStage.scrollTop;
        mainStage.scrollTop += delta;
        if (mainStage.scrollTop !== before) {
          updateDragFrame();
        }
        scrollRaf = requestAnimationFrame(tickEdgeScroll);
      } else {
        scrollRaf = 0;
      }
    };

    const beginDrag = () => {
      dragging = true;
      justDraggedUntil = Date.now() + 300;
      initialRects = items.map((el) => el.getBoundingClientRect());
      const srcRect = initialRects[fromIdx];

      ghostEl = sourceEl.cloneNode(true) as HTMLElement;
      ghostEl.classList.add('drag-ghost');
      ghostEl.style.left = `${srcRect.left}px`;
      ghostEl.style.top = `${srcRect.top}px`;
      ghostEl.style.width = `${srcRect.width}px`;
      ghostEl.style.height = `${srcRect.height}px`;
      ghostEl.style.transform = `translate3d(0px, 0px, 0) scale(${ghostScale})`;
      document.body.append(ghostEl);

      sourceEl.classList.add('dragging-placeholder');
      items.forEach((el) => el.classList.add('drag-shifting'));
      document.body.classList.add('drag-reordering');
      document.body.style.userSelect = 'none';
    };

    const onMove = (moveEvent: PointerEvent) => {
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;
      if (!dragging) {
        if (Math.hypot(lastClientX - startX, lastClientY - startY) < threshold) return;
        beginDrag();
      }
      updateDragFrame();
      if (!scrollRaf) {
        const stageRect = mainStage.getBoundingClientRect();
        if (lastClientY < stageRect.top + 48 || lastClientY > stageRect.bottom - 48) {
          scrollRaf = requestAnimationFrame(tickEdgeScroll);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
    };

    const finish = (applyDrop: boolean) => {
      if (scrollRaf) {
        cancelAnimationFrame(scrollRaf);
        scrollRaf = 0;
      }
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onCancel);

      if (dragging) {
        ghostEl?.remove();
        ghostEl = null;
        sourceEl.classList.remove('dragging-placeholder');
        items.forEach((el) => {
          el.classList.remove('drag-shifting');
          el.style.transform = '';
        });
        document.body.classList.remove('drag-reordering');
        document.body.style.userSelect = '';
        justDraggedUntil = Date.now() + 260;
        if (applyDrop && currentTargetIdx !== fromIdx) {
          onDropReorder(fromIdx, currentTargetIdx);
        }
      }
    };

    const onUp = () => finish(true);
    const onCancel = () => finish(false);

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onCancel);
  });
}

async function movePlaylistTrackInShelf(
  shelf: MediaShelf,
  fromIdx: number,
  toIdx: number,
  fallbackPlaylistId: string,
  trackLayout: TrackLayout,
  editConfig: RemoveTrackConfig,
  renderItems: (animateFlip?: boolean) => void,
  animateFlip = true
) {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= shelf.items.length) return;
  const moved = shelf.items[fromIdx];
  if (!moved?.setVideoId) {
    showToast('Track cannot be reordered here (missing playlist entry ID)', true);
    return;
  }

  const playlistId = editConfig.playlistId || fallbackPlaylistId;
  await enqueuePlaylistEdit(playlistId, async () => {
    const currentFrom = shelf.items.indexOf(moved);
    if (currentFrom < 0) return;
    const boundedTo = Math.max(0, Math.min(shelf.items.length - 1, toIdx));
    if (currentFrom === boundedTo) return;

    const prevItems = shelf.items.slice();
    const nextItems = shelf.items.slice();
    nextItems.splice(currentFrom, 1);
    nextItems.splice(boundedTo, 0, moved);

    let successorSetVideoId = '';
    for (let i = boundedTo + 1; i < nextItems.length; i++) {
      if (nextItems[i]?.setVideoId) {
        successorSetVideoId = nextItems[i].setVideoId || '';
        break;
      }
    }

    shelf.items = nextItems;
    renderItems(animateFlip);
    refreshPlayingMarks();

    try {
      await api.moveInPlaylist(playlistId, moved.setVideoId!, successorSetVideoId);
      if (currentPlayback.playlistId === playlistId && currentPlayback.videoId) {
        cachedQueueKey = '';
        lastNextAttemptKey = '';
        void ensureLyricsAvailability(currentPlayback.videoId, currentPlayback.playlistId);
      }
      const countEl = mainStage.querySelector<HTMLSpanElement>('#browse-filter-count');
      if (browseFilterText && countEl) {
        applyBrowseFilter(mainStage, browseFilterText, countEl);
      }
      void trackLayout;
    } catch (err) {
      shelf.items = prevItems;
      renderItems(true);
      refreshPlayingMarks();
      showToast(String(err), true);
    }
  });
}

function renderShelfBody(
  bodyHost: HTMLElement,
  shelf: MediaShelf,
  fallbackPlaylistId: string,
  trackLayout: TrackLayout,
  removeConfig?: RemoveTrackConfig
) {
  let renderedNodes = new Map<MediaItem, HTMLElement>();

  const renderItems = (animateFlip = false) => {
    const prevRects = new Map<MediaItem, DOMRect>();
    if (animateFlip) {
      for (const [item, node] of renderedNodes.entries()) {
        if (node.isConnected) prevRects.set(item, node.getBoundingClientRect());
      }
    }

    bodyHost.replaceChildren();
    const isGrid = !(shelf.layout === 'list' && trackLayout === 'list');
    const listEl = makeEl('div', isGrid ? 'card-grid' : 'track-list');
    const nextNodes = new Map<MediaItem, HTMLElement>();

    shelf.items.forEach((item, idx) => {
      const reorderCtx: ReorderContext | undefined =
        removeConfig?.canReorder && !browseFilterText && item.videoId && item.setVideoId
          ? {
              index: idx,
              total: shelf.items.length,
              onMove: (toIdx: number) =>
                void movePlaylistTrackInShelf(
                  shelf,
                  idx,
                  toIdx,
                  fallbackPlaylistId,
                  trackLayout,
                  removeConfig,
                  renderItems,
                  true
                ),
            }
          : undefined;

      const node = isGrid
        ? buildMediaCard(item, fallbackPlaylistId, removeConfig, reorderCtx)
        : buildTrackRow(item, idx, fallbackPlaylistId, removeConfig, undefined, reorderCtx);
      nextNodes.set(item, node);
      listEl.append(node);
    });

    if (removeConfig?.canReorder && !browseFilterText) {
      attachPlaylistDragReorder(
        listEl,
        isGrid ? '.media-card' : '.track-row',
        isGrid,
        (idx) => Boolean(shelf.items[idx]?.setVideoId),
        (fromIdx, toIdx) =>
          void movePlaylistTrackInShelf(
            shelf,
            fromIdx,
            toIdx,
            fallbackPlaylistId,
            trackLayout,
            removeConfig,
            renderItems,
            false
          )
      );
    }

    renderedNodes = nextNodes;
    bodyHost.append(listEl);
    refreshPlayingMarks();

    if (animateFlip && prevRects.size > 0) {
      const animated: HTMLElement[] = [];
      for (const [item, node] of nextNodes.entries()) {
        const prev = prevRects.get(item);
        if (!prev) continue;
        const curr = node.getBoundingClientRect();
        const dx = prev.left - curr.left;
        const dy = prev.top - curr.top;
        if (dx !== 0 || dy !== 0) {
          node.style.transition = 'none';
          node.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          animated.push(node);
        }
      }
      if (animated.length > 0) {
        void listEl.offsetHeight;
        requestAnimationFrame(() => {
          for (const node of animated) {
            node.classList.add('drag-shifting');
            node.style.transition = '';
            node.style.transform = '';
          }
          window.setTimeout(() => {
            for (const node of animated) node.classList.remove('drag-shifting');
          }, 210);
        });
      }
    }
  };

  renderItems();
}

function renderShelves(
  container: HTMLElement,
  shelves: MediaShelf[],
  fallbackPlaylistId = '',
  trackLayout: TrackLayout = 'list',
  removeConfig?: RemoveTrackConfig
) {
  for (const shelf of shelves) {
    const sec = makeEl('section', 'shelf');
    const head = makeEl('div', 'shelf-head');
    head.append(makeEl('h2', 'shelf-title', shelf.title));
    const bodyHost = makeEl('div', 'shelf-body');
    sec.append(head, bodyHost);
    renderShelfBody(bodyHost, shelf, fallbackPlaylistId, trackLayout, removeConfig);
    container.append(sec);
  }
  refreshPlayingMarks();
}

function buildViewToggle(onChange: () => void): HTMLDivElement {
  const wrap = makeEl('div', 'view-toggle');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Track layout');
  for (const mode of ['list', 'grid'] as const) {
    const btn = makeEl('button', `view-toggle-btn ${browseView === mode ? 'active' : ''}`);
    btn.title = mode === 'list' ? 'List view' : 'Grid view';
    btn.setAttribute('aria-pressed', String(browseView === mode));
    btn.innerHTML = mode === 'list' ? LIST_SVG : GRID_SVG;
    btn.addEventListener('click', () => {
      if (browseView === mode) return;
      browseView = mode;
      try {
        localStorage.setItem('ytm_browse_view', mode);
      } catch (_) {}
      onChange();
    });
    wrap.append(btn);
  }
  return wrap;
}

async function renderHomeOrExplore(kind: 'home' | 'explore', seq: number) {
  const title = kind === 'home' ? 'Listen Now' : 'Explore';
  renderSkeleton(title);
  try {
    const res = kind === 'home' ? await api.fetchHome() : await api.fetchExplore();
    if (seq !== renderSeq) return;
    mainStage.replaceChildren();

    const hdr = makeEl('div', 'view-header');
    const left = makeEl('div');
    left.append(
      makeEl('h1', 'view-title', title),
      makeEl(
        'p',
        'view-sub',
        currentPlayback.isSignedIn
          ? 'Personalized from your Google Account'
          : 'Sign in with Google for your library and mixes'
      )
    );
    hdr.append(left);
    mainStage.append(hdr);

    if (!currentPlayback.isSignedIn && kind === 'home') {
      const banner = makeEl('div', 'auth-banner');
      const copy = makeEl('div');
      copy.append(
        makeEl('h2', undefined, 'Sign in with your Google Account'),
        makeEl('p', undefined, 'Unlock your personal playlists, Liked Music, and recommendations.')
      );
      const btn = makeEl('button', 'fluent-btn primary', 'Sign in with Google');
      btn.addEventListener('click', () => void api.navAction('signin'));
      banner.append(copy, btn);
      mainStage.append(banner);
    }

    // Spotlight hero from first playable item
    const firstItem = res.shelves.flatMap((s) => s.items).find((it) => it.thumbnail);
    if (firstItem) {
      const hero = makeEl('div', 'hero-spotlight');
      const art = makeEl('img', 'hero-art');
      art.src = firstItem.thumbnail;
      art.alt = '';
      const copy = makeEl('div', 'hero-copy');
      copy.append(
        makeEl('div', 'hero-eyebrow', res.shelves[0]?.title || 'Featured'),
        makeEl('div', 'hero-title', firstItem.title),
        makeEl('div', 'hero-sub', firstItem.subtitle || 'YouTube Music')
      );
      const actions = makeEl('div', 'hero-actions');
      if (firstItem.videoId || firstItem.playlistId) {
        const playBtn = makeEl('button', 'fluent-btn primary', 'Play Now');
        playBtn.addEventListener('click', () =>
          void api.playMedia(firstItem.videoId, firstItem.playlistId)
        );
        actions.append(playBtn);
      }
      if (firstItem.browseId) {
        const openBtn = makeEl('button', 'fluent-btn', 'Open');
        openBtn.addEventListener('click', () => openItem(firstItem));
        actions.append(openBtn);
      }
      copy.append(actions);
      hero.append(art, copy);
      mainStage.append(hero);
    }

    const frequentShelf = kind === 'home' ? buildFrequentHomeShelf(res) : null;
    const displayShelves = frequentShelf ? [frequentShelf, ...res.shelves] : res.shelves;
    if (displayShelves.length === 0) {
      const empty = makeEl('div', 'empty-state', 'No shelves returned yet. Try signing in or reloading.');
      mainStage.append(empty);
    } else {
      renderShelves(mainStage, displayShelves);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    renderErrorState(title, String(err), () => void renderCurrentRoute());
  }
}

async function renderLibrary(seq: number) {
  renderSkeleton('Your Library');
  try {
    let res: BrowseResponse;
    if (libraryTab === 'playlists') res = await api.fetchLibraryPlaylists();
    else if (libraryTab === 'liked') res = await api.fetchLikedSongs();
    else if (libraryTab === 'albums') res = await api.fetchLibraryAlbums();
    else res = await api.fetchLibraryArtists();

    if (seq !== renderSeq) return;
    mainStage.replaceChildren();

    const hdr = makeEl('div', 'view-header');
    const left = makeEl('div');
    left.append(
      makeEl('h1', 'view-title', 'Library'),
      makeEl('p', 'view-sub', 'Your saved playlists, liked tracks, albums, and artists')
    );
    hdr.append(left);
    mainStage.append(hdr);

    const tabs = makeEl('div', 'pivot-tabs');
    const defs: Array<{ id: typeof libraryTab; label: string }> = [
      { id: 'playlists', label: 'Playlists' },
      { id: 'liked', label: 'Liked Songs' },
      { id: 'albums', label: 'Albums' },
      { id: 'artists', label: 'Artists' },
    ];
    for (const def of defs) {
      const t = makeEl('button', `pivot-tab ${libraryTab === def.id ? 'active' : ''}`, def.label);
      t.addEventListener('click', () => {
        libraryTab = def.id;
        void renderCurrentRoute();
      });
      tabs.append(t);
    }
    mainStage.append(tabs);

    if (!currentPlayback.isSignedIn) {
      const banner = makeEl('div', 'auth-banner');
      const copy = makeEl('div');
      copy.append(
        makeEl('h2', undefined, 'Connect Google Account to view your Library'),
        makeEl('p', undefined, 'Sign in once and your playlists stay synced here.')
      );
      const btn = makeEl('button', 'fluent-btn primary', 'Sign in with Google');
      btn.addEventListener('click', () => void api.navAction('signin'));
      banner.append(copy, btn);
      mainStage.append(banner);
    }

    if (res.shelves.length === 0) {
      mainStage.append(makeEl('div', 'empty-state', 'Nothing here yet.'));
    } else {
      renderShelves(mainStage, res.shelves, libraryTab === 'liked' ? 'LM' : '');
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    renderErrorState('Library', String(err), () => void renderCurrentRoute());
  }
}

function openArtistTarget(name: string, browseId?: string) {
  const cleanName = name.trim();
  if (!cleanName && !browseId) return;
  if (browseId) {
    navigateTo({ kind: 'browse', browseId, title: cleanName || 'Artist' });
  } else if (cleanName) {
    executeSearch(cleanName);
  }
}

function applyBrowseFilter(container: HTMLElement, query: string, countEl: HTMLSpanElement) {
  const q = query.trim().toLowerCase();
  container.classList.toggle('browse-filtered', Boolean(q));
  const shelves = container.querySelectorAll<HTMLElement>('.shelf');
  let total = 0;
  let visible = 0;
  shelves.forEach((shelf) => {
    const entries = shelf.querySelectorAll<HTMLElement>('[data-filter-text]');
    let shelfVisible = 0;
    entries.forEach((entry) => {
      total++;
      const hay = entry.dataset.filterText || '';
      const match = !q || hay.includes(q);
      entry.classList.toggle('filter-hidden', !match);
      if (match) {
        shelfVisible++;
        visible++;
      }
    });
    shelf.classList.toggle('filter-hidden', entries.length > 0 && shelfVisible === 0);
  });
  countEl.textContent = q && total > 0 ? `${visible} / ${total}` : '';
  const emptyId = 'browse-filter-empty';
  let emptyEl = container.querySelector<HTMLDivElement>(`#${emptyId}`);
  if (q && total > 0 && visible === 0) {
    if (!emptyEl) {
      emptyEl = makeEl('div', 'empty-state', 'No matching tracks in this view.');
      emptyEl.id = emptyId;
      container.append(emptyEl);
    }
  } else {
    emptyEl?.remove();
  }
}

function buildBrowseToolbar(routeKey: string, hasList: boolean): HTMLDivElement {
  if (browseFilterRouteKey !== routeKey) {
    browseFilterRouteKey = routeKey;
    browseFilterText = '';
  }
  const toolbar = makeEl('div', 'browse-toolbar');
  const wrap = makeEl('div', 'browse-filter-wrap');
  wrap.innerHTML =
    '<svg class="browse-filter-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><line x1="10.4" y1="10.4" x2="14" y2="14"/></svg>';
  const input = makeEl('input', 'browse-filter-input');
  input.type = 'search';
  input.id = 'browse-filter-input';
  input.placeholder = 'Filter in this list...';
  input.autocomplete = 'off';
  input.value = browseFilterText;
  const countEl = makeEl('span', 'browse-filter-count');
  countEl.id = 'browse-filter-count';
  const clearBtn = makeEl('button', `browse-filter-clear ${browseFilterText ? '' : 'hidden'}`, '×');
  clearBtn.type = 'button';
  clearBtn.title = 'Clear filter';

  const sync = () => {
    browseFilterText = input.value;
    clearBtn.classList.toggle('hidden', !browseFilterText);
    applyBrowseFilter(mainStage, browseFilterText, countEl);
  };
  input.addEventListener('input', sync);
  clearBtn.addEventListener('click', () => {
    input.value = '';
    sync();
    input.focus();
  });
  wrap.append(input, countEl, clearBtn);
  toolbar.append(wrap);

  if (hasList) {
    toolbar.append(
      buildViewToggle(() => {
        reuseBrowseOnce = true;
        void renderCurrentRoute();
      })
    );
  }
  return toolbar;
}

async function renderBrowse(route: RouteEntry, seq: number) {
  const key = `${route.browseId || ''}|${route.params || ''}`;
  // Switching list/grid re-renders from the last response instead of refetching.
  const reuse = reuseBrowseOnce && lastBrowse?.key === key;
  reuseBrowseOnce = false;
  const scrollTop = mainStage.scrollTop;
  if (!reuse) renderSkeleton(route.title || 'Collection');
  try {
    const res =
      reuse && lastBrowse ? lastBrowse.res : await api.fetchBrowse(route.browseId || '', route.params || '');
    if (seq !== renderSeq) return;
    lastBrowse = { key, res };
    mainStage.replaceChildren();

    const firstSong = res.shelves.flatMap((s) => s.items).find((i) => i.videoId);
    const playId = res.meta?.videoId || firstSong?.videoId || '';
    const fallbackFromRoute = route.browseId?.startsWith('VL')
      ? route.browseId.slice(2)
      : route.browseId === 'FEmusic_liked_videos'
        ? 'LM'
        : '';
    const listId = res.meta?.playlistId || firstSong?.playlistId || fallbackFromRoute;
    const isEditablePlaylist = Boolean(
      listId && (res.meta?.editable || listId.startsWith('PL'))
    );
    const removeConfig: RemoveTrackConfig | undefined = isEditablePlaylist
      ? { playlistId: listId, requireSetId: true, canReorder: listId !== 'LM' }
      : listId === 'LM'
        ? { playlistId: 'LM', requireSetId: false, canReorder: false }
        : undefined;
    const displayPlaylistTitle = res.meta?.title || route.title || 'Playlist';

    const canPinBrowse = Boolean(
      route.browseId && (route.browseId === 'FEmusic_liked_videos' || route.browseId.startsWith('VL'))
    );
    const makeHeroPinBtn = () => {
      const bId = route.browseId || '';
      const pinned = isPlaylistPinned(bId);
      const pinBtn = makeEl('button', `fluent-btn ${pinned ? 'primary' : ''}`.trim(), pinned ? 'Pinned to top' : 'Pin to top');
      pinBtn.id = 'hero-pin-btn';
      pinBtn.type = 'button';
      pinBtn.dataset.browse = bId;
      pinBtn.addEventListener('click', () => {
        togglePinPlaylist({
          browseId: bId,
          title: displayPlaylistTitle,
          subtitle: res.meta?.subtitle || '',
          thumbnail: res.meta?.thumbnail || '',
          params: route.params || '',
          playlistId: listId || derivePlaylistId(bId),
        });
      });
      return pinBtn;
    };

    if (res.meta && res.meta.title) {
      const hero = makeEl('div', 'hero-spotlight');
      const heroThumb = safeImgUrl(res.meta.thumbnail);
      if (heroThumb) {
        const art = makeEl('img', 'hero-art');
        art.src = heroThumb;
        art.alt = '';
        hero.append(art);
      }
      const copy = makeEl('div', 'hero-copy');
      copy.append(
        makeEl('div', 'hero-eyebrow', 'Collection'),
        makeEl('div', 'hero-title', res.meta.title),
        makeEl('div', 'hero-sub', res.meta.subtitle || res.meta.description || '')
      );
      if (playId || listId || isEditablePlaylist || canPinBrowse) {
        const actions = makeEl('div', 'hero-actions');
        if (playId || listId) {
          const playBtn = makeEl('button', 'fluent-btn primary', 'Play All');
          playBtn.addEventListener('click', () => void api.playMedia(playId, listId));
          actions.append(playBtn);
        }
        if (isEditablePlaylist) {
          const addBtn = makeEl('button', 'fluent-btn', '+ Add songs');
          addBtn.addEventListener('click', () =>
            openAddSongsToPlaylistModal(listId, displayPlaylistTitle)
          );
          actions.append(addBtn);
        }
        if (canPinBrowse) {
          actions.append(makeHeroPinBtn());
        }
        copy.append(actions);
      }
      hero.append(copy);
      mainStage.append(hero);
    } else if (route.title) {
      const hdr = makeEl('div', 'view-header');
      const left = makeEl('div');
      left.append(
        makeEl('h1', 'view-title', route.title),
        makeEl('p', 'view-sub', 'Your YouTube Music collection')
      );
      hdr.append(left);
      if (playId || listId || isEditablePlaylist || canPinBrowse) {
        const actions = makeEl('div', 'hero-actions');
        if (playId || listId) {
          const playBtn = makeEl('button', 'fluent-btn primary', 'Play All');
          playBtn.addEventListener('click', () => void api.playMedia(playId, listId));
          actions.append(playBtn);
        }
        if (isEditablePlaylist) {
          const addBtn = makeEl('button', 'fluent-btn', '+ Add songs');
          addBtn.addEventListener('click', () =>
            openAddSongsToPlaylistModal(listId, displayPlaylistTitle)
          );
          actions.append(addBtn);
        }
        if (canPinBrowse) {
          actions.append(makeHeroPinBtn());
        }
        hdr.append(actions);
      }
      mainStage.append(hdr);
    }

    if (res.shelves.length === 0) {
      const empty = makeEl('div', 'empty-state', 'No items found.');
      if (isEditablePlaylist) {
        const addBtn = makeEl('button', 'fluent-btn primary', '+ Add songs to this playlist');
        addBtn.style.marginTop = '14px';
        addBtn.addEventListener('click', () =>
          openAddSongsToPlaylistModal(listId, displayPlaylistTitle)
        );
        empty.append(makeEl('br'), addBtn);
      }
      mainStage.append(empty);
    } else {
      const totalItems = res.shelves.reduce((acc, s) => acc + s.items.length, 0);
      const hasList = res.shelves.some((s) => s.layout === 'list');
      mainStage.classList.remove('browse-filtered');
      if (hasList || totalItems >= 2) {
        mainStage.append(buildBrowseToolbar(key, hasList));
      } else if (browseFilterRouteKey !== key) {
        browseFilterRouteKey = key;
        browseFilterText = '';
      }
      renderShelves(mainStage, res.shelves, listId, browseView, removeConfig);
      if (browseFilterText) {
        const countEl = mainStage.querySelector<HTMLSpanElement>('#browse-filter-count');
        if (countEl) applyBrowseFilter(mainStage, browseFilterText, countEl);
      }
    }

    if (reuse) {
      mainStage.scrollTop = scrollTop;
    } else {
      // Opening a collection that holds the current song: bring that song into view.
      mainStage.querySelector('[data-video-id].playing')?.scrollIntoView({ block: 'center' });
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    renderErrorState(route.title || 'Collection', String(err), () => void renderCurrentRoute());
  }
}

function getLocalSearchHistory(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
  } catch (_) {
    return [];
  }
}

function saveLocalSearchQuery(query: string) {
  const q = query.trim();
  if (!q) return;
  const lower = q.toLowerCase();
  const next = [q, ...getLocalSearchHistory().filter((item) => item.toLowerCase() !== lower)].slice(
    0,
    MAX_LOCAL_HISTORY
  );
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch (_) {}
  cachedCloudHistory = null;
}

function removeLocalSearchQuery(query: string) {
  const lower = query.trim().toLowerCase();
  const next = getLocalSearchHistory().filter((item) => item.toLowerCase() !== lower);
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch (_) {}
}

function clearLocalSearchHistory() {
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch (_) {}
}

function mergeHistoryLists(
  localQueries: string[],
  cloud: SearchSuggestion[]
): SearchSuggestion[] {
  const map = new Map<string, SearchSuggestion>();
  for (const c of cloud) {
    const k = c.query.toLowerCase();
    if (!map.has(k)) map.set(k, c);
  }
  const merged: SearchSuggestion[] = [];
  const seen = new Set<string>();
  for (const q of localQueries) {
    const k = q.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    const cloudMatch = map.get(k);
    merged.push(
      cloudMatch || {
        query: q,
        isHistory: true,
        feedbackToken: '',
      }
    );
  }
  for (const c of cloud) {
    const k = c.query.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(c);
  }
  return merged;
}

async function loadMergedHistory(forceRefresh = false): Promise<SearchSuggestion[]> {
  const local = getLocalSearchHistory();
  if (!forceRefresh && cachedCloudHistory !== null) {
    return mergeHistoryLists(local, cachedCloudHistory);
  }
  try {
    if (currentPlayback.isReady) {
      const res = await api.getSearchSuggestions('');
      cachedCloudHistory = (res.suggestions || []).filter((s) => s.isHistory);
      return mergeHistoryLists(local, cachedCloudHistory);
    }
  } catch (_) {
    // Fall back silently to local history
  }
  return mergeHistoryLists(local, cachedCloudHistory || []);
}

function removeHistoryItem(entry: SearchSuggestion) {
  removeLocalSearchQuery(entry.query);
  if (cachedCloudHistory) {
    const lower = entry.query.toLowerCase();
    cachedCloudHistory = cachedCloudHistory.filter((s) => s.query.toLowerCase() !== lower);
  }
  if (entry.feedbackToken) {
    void api.removeSearchHistory(entry.feedbackToken).catch(() => {});
  }
}

function executeSearch(query: string, params = '') {
  const q = query.trim();
  if (!q) return;
  searchInput.value = q;
  closeSearchDropdown();
  navigateTo({ kind: 'search', query: q, params });
}

const HISTORY_SVG =
  '<svg class="search-drop-icon" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 4.8v3.5l2.3 1.4"/></svg>';
const MAGNIFY_SVG =
  '<svg class="search-drop-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>';

function renderHistoryRowsInto(
  container: HTMLElement,
  entries: SearchSuggestion[],
  onAfterRemove: () => void
) {
  container.replaceChildren();
  if (entries.length === 0) {
    container.append(
      makeEl('div', 'empty-state', 'No past searches yet. Search above to build your history.')
    );
    return;
  }
  const list = makeEl('div', 'history-list');
  for (const entry of entries) {
    const row = makeEl('div', 'history-row');
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    const iconWrap = makeEl('span');
    iconWrap.innerHTML = HISTORY_SVG;
    const label = makeEl('span', 'search-drop-text', entry.query);
    const rmBtn = makeEl('button', 'search-drop-rm', '×');
    rmBtn.type = 'button';
    rmBtn.title = 'Remove from search history';
    rmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeHistoryItem(entry);
      onAfterRemove();
    });
    row.append(iconWrap.firstChild as Element, label, rmBtn);
    row.addEventListener('click', () => executeSearch(entry.query));
    row.addEventListener('keydown', (e) => {
      if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        executeSearch(entry.query);
      }
    });
    list.append(row);
  }
  container.append(list);
}

async function renderSearch(route: RouteEntry, seq: number) {
  const q = (route.query || '').trim();
  const activeParams = route.params || '';
  if (q) {
    saveLocalSearchQuery(q);
    if (searchInput.value.trim() !== q) searchInput.value = q;
  } else if (searchInput.value.trim()) {
    searchInput.value = '';
  }

  if (!q) {
    mainStage.replaceChildren();
    const hdr = makeEl('div', 'view-header');
    const left = makeEl('div');
    left.append(
      makeEl('h1', 'view-title', 'Search'),
      makeEl('p', 'view-sub', 'Find new songs, artists, albums, or revisit past searches')
    );
    hdr.append(left);
    mainStage.append(hdr);

    const box = makeEl('div', 'empty-state');
    box.append(
      makeEl('h2', undefined, 'Find a song to play or add to a playlist'),
      makeEl('p', 'view-sub', 'Type a song title, artist, or album below or in the top search bar (Ctrl+K).')
    );
    const inlineForm = makeEl('form', 'search-inline-form');
    const inlineInput = makeEl('input', 'modal-input');
    inlineInput.type = 'search';
    inlineInput.placeholder = 'Search songs, artists, albums...';
    const inlineBtn = makeEl('button', 'fluent-btn primary small', 'Search');
    inlineBtn.type = 'submit';
    inlineForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inlineInput.value.trim();
      if (val) executeSearch(val);
    });
    inlineForm.append(inlineInput, inlineBtn);
    box.append(inlineForm);
    mainStage.append(box);

    const histSec = makeEl('section', 'history-section');
    const histHead = makeEl('div', 'history-head');
    histHead.append(makeEl('h2', undefined, 'Recent searches'));
    const clearBtn = makeEl('button', 'fluent-btn small', 'Clear recent');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      clearLocalSearchHistory();
      cachedCloudHistory = null;
      void refreshHistory();
    });
    histHead.append(clearBtn);
    const histBody = makeEl('div');
    histSec.append(histHead, histBody);
    mainStage.append(histSec);

    const refreshHistory = async () => {
      const entries = await loadMergedHistory(false);
      if (seq !== renderSeq) return;
      clearBtn.classList.toggle('hidden', getLocalSearchHistory().length === 0);
      renderHistoryRowsInto(histBody, entries, () => {
        const updated = mergeHistoryLists(getLocalSearchHistory(), cachedCloudHistory || []);
        clearBtn.classList.toggle('hidden', getLocalSearchHistory().length === 0);
        renderHistoryRowsInto(histBody, updated, () => void refreshHistory());
      });
    };
    void refreshHistory();
    return;
  }

  renderSkeleton(`Search: "${q}"`, 'Searching YouTube Music...');
  try {
    const res = await api.search(q, activeParams);
    if (seq !== renderSeq) return;
    mainStage.replaceChildren();

    const hdr = makeEl('div', 'view-header');
    const left = makeEl('div');
    left.append(
      makeEl('h1', 'view-title', `Results for "${q}"`),
      makeEl('p', 'view-sub', 'Click any track to play, click + or right-click to add to a playlist')
    );
    hdr.append(left);
    mainStage.append(hdr);

    if (res.chips && res.chips.length > 0) {
      const chipBar = makeEl('div', 'search-chips');
      const anySelected = res.chips.some((c) => c.selected) || Boolean(activeParams);
      const allBtn = makeEl('button', `search-chip ${!anySelected ? 'active' : ''}`, 'All');
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => {
        if (activeParams) navigateTo({ kind: 'search', query: q, params: '' });
      });
      chipBar.append(allBtn);

      for (const chip of res.chips) {
        const isActive = chip.selected || (Boolean(activeParams) && chip.params === activeParams);
        const btn = makeEl('button', `search-chip ${isActive ? 'active' : ''}`, chip.title);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          navigateTo({ kind: 'search', query: q, params: isActive ? '' : chip.params });
        });
        chipBar.append(btn);
      }
      mainStage.append(chipBar);
    }

    const otherRecent = mergeHistoryLists(getLocalSearchHistory(), cachedCloudHistory || [])
      .filter((h) => h.query.toLowerCase() !== q.toLowerCase())
      .slice(0, 6);
    if (otherRecent.length > 0) {
      const pills = makeEl('div', 'history-pills');
      pills.append(makeEl('span', 'history-pills-label', 'Recent searches:'));
      for (const h of otherRecent) {
        const pill = makeEl('button', 'history-pill', h.query);
        pill.type = 'button';
        pill.addEventListener('click', () => executeSearch(h.query));
        pills.append(pill);
      }
      mainStage.append(pills);
    }

    if (res.shelves.length === 0) {
      mainStage.append(makeEl('div', 'empty-state', 'No matches found.'));
    } else {
      renderShelves(mainStage, res.shelves);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    renderErrorState('Search', String(err), () => void renderCurrentRoute());
  }
}

async function handleRemoveQueueItem(queueIndex: number, title: string) {
  await enqueuePlaylistEdit('__QUEUE__', async () => {
    try {
      const res = await api.removeQueueItem(queueIndex);
      if (cachedNext) {
        cachedNext = { ...cachedNext, tracks: res.tracks };
      } else {
        cachedQueueKey = '';
        lastNextAttemptKey = '';
      }
      renderNowPlayingRail();
      if (currentRoute().kind === 'stage' && stageTab === 'queue') {
        void renderCurrentRoute();
      }
      showToast(`Removed "${title || 'Track'}" from queue`);
    } catch (err) {
      showToast(String(err), true);
    }
  });
}

async function handleMoveQueueItem(fromListIdx: number, toListIdx: number) {
  if (!cachedNext) return;
  const fromTrack = cachedNext.tracks[fromListIdx];
  const toTrack = cachedNext.tracks[toListIdx];
  if (!fromTrack || !toTrack || fromTrack.queueIndex === undefined || toTrack.queueIndex === undefined) {
    return;
  }
  const fromIndex = fromTrack.queueIndex;
  const toIndex = toTrack.queueIndex;
  if (fromIndex === toIndex) return;

  await enqueuePlaylistEdit('__QUEUE__', async () => {
    try {
      const res = await api.moveQueueItem(fromIndex, toIndex);
      if (cachedNext) {
        cachedNext = { ...cachedNext, tracks: res.tracks };
      }
      renderNowPlayingRail();
      if (currentRoute().kind === 'stage' && stageTab === 'queue') {
        void renderCurrentRoute();
      }
    } catch (err) {
      showToast(String(err), true);
    }
  });
}

async function renderNowPlayingStage(seq: number) {
  mainStage.replaceChildren();
  const wrap = makeEl('div', 'stage-view');

  const artCard = makeEl('div', 'stage-artwork-card');
  const cover = makeEl('img', 'stage-cover');
  if (currentPlayback.artwork) cover.src = safeImgUrl(currentPlayback.artwork);
  cover.alt = '';
  const stageArtistBtn = makeEl(
    'button',
    `stage-artist ${currentPlayback.artist ? 'clickable' : ''}`.trim(),
    currentPlayback.artist || 'Pick a track to start listening'
  );
  stageArtistBtn.type = 'button';
  if (currentPlayback.artist) {
    stageArtistBtn.title = `Open artist: ${currentPlayback.artist}`;
    stageArtistBtn.addEventListener('click', () =>
      openArtistTarget(currentPlayback.artist, currentPlayback.artistBrowseId)
    );
  }
  artCard.append(
    cover,
    makeEl('div', 'stage-song', currentPlayback.title || 'Nothing playing'),
    stageArtistBtn
  );
  if (currentPlayback.videoId) {
    const stageAddBtn = makeEl('button', 'fluent-btn small stage-add-btn', '+ Add to playlist');
    stageAddBtn.type = 'button';
    stageAddBtn.addEventListener('click', () => {
      openAddToPlaylistModal({
        videoId: currentPlayback.videoId,
        title: currentPlayback.title || 'Current track',
        artist: currentPlayback.artist,
        thumbnail: currentPlayback.artwork,
      });
    });
    artCard.append(stageAddBtn);
  }

  const panel = makeEl('div', 'stage-panel');
  const tabs = makeEl('div', 'pivot-tabs');
  const qTab = makeEl('button', `pivot-tab ${stageTab === 'queue' ? 'active' : ''}`, 'Up Next');
  const lTab = makeEl('button', `pivot-tab ${stageTab === 'lyrics' ? 'active' : ''}`, 'Lyrics');
  qTab.addEventListener('click', () => {
    stageTab = 'queue';
    updatePlayerLyricsButton();
    void renderCurrentRoute();
  });
  lTab.addEventListener('click', () => {
    stageTab = 'lyrics';
    updatePlayerLyricsButton();
    void renderCurrentRoute();
  });
  tabs.append(qTab, lTab);
  panel.append(tabs);

  const panelBody = makeEl('div');
  panel.append(panelBody);
  wrap.append(artCard, panel);
  mainStage.append(wrap);

  if (!currentPlayback.videoId) {
    panelBody.append(makeEl('div', 'empty-state', 'Play a song to view Up Next and Lyrics.'));
    return;
  }

  const key = `${currentPlayback.videoId}|${currentPlayback.playlistId}`;
  try {
    if (!cachedNext || cachedQueueKey !== key) {
      panelBody.replaceChildren(
        makeEl('div', 'empty-state', stageTab === 'queue' ? 'Loading Up Next...' : 'Loading lyrics...')
      );
      const next = await api.fetchNext(currentPlayback.videoId, currentPlayback.playlistId);
      // Cache only on success so a failed fetch never serves the previous song's queue.
      cachedNext = next;
      cachedQueueKey = key;
      lyricsAvailCache.set(currentPlayback.videoId, next.lyricsBrowseId || '');
      updatePlayerLyricsButton();
    }
    if (seq !== renderSeq) return;
    panelBody.replaceChildren();

    if (stageTab === 'queue') {
      const list = makeEl('div', 'track-list');
      if (cachedNext.tracks.length === 0) {
        panelBody.append(makeEl('div', 'empty-state', 'Queue is empty.'));
      } else {
        const total = cachedNext.tracks.length;
        cachedNext.tracks.forEach((tr, i) => {
          const item: MediaItem = {
            kind: 'song',
            title: tr.title,
            subtitle: tr.artist,
            duration: tr.duration,
            thumbnail: tr.thumbnail,
            videoId: tr.videoId,
            playlistId: tr.playlistId || currentPlayback.playlistId,
            browseId: '',
            params: '',
            artistBrowseId: tr.artistBrowseId,
            albumBrowseId: tr.albumBrowseId,
          };
          const qIdx = tr.queueIndex;
          const qRemoveCfg: RemoveTrackConfig | undefined =
            qIdx !== undefined
              ? {
                  playlistId: '__QUEUE__',
                  requireSetId: false,
                  canReorder: true,
                  removeLabel: 'Remove from queue',
                  onRemove: () => void handleRemoveQueueItem(qIdx, tr.title),
                }
              : undefined;
          const qReorderCtx: ReorderContext | undefined =
            qIdx !== undefined
              ? {
                  index: i,
                  total,
                  onMove: (toIdx) => void handleMoveQueueItem(i, toIdx),
                }
              : undefined;
          const row = buildTrackRow(
            item,
            i,
            currentPlayback.playlistId,
            qRemoveCfg,
            qIdx !== undefined
              ? () => {
                  void api.selectQueueItem(qIdx).catch(() =>
                    void api.playMedia(tr.videoId, tr.playlistId || currentPlayback.playlistId)
                  );
                }
              : undefined,
            qReorderCtx
          );
          if (tr.selected) row.classList.add('playing');
          list.append(row);
        });
        attachPlaylistDragReorder(
          list,
          '.track-row',
          false,
          (idx) => cachedNext?.tracks[idx]?.queueIndex !== undefined,
          (fromIdx, toIdx) => void handleMoveQueueItem(fromIdx, toIdx)
        );
        panelBody.append(list);
        refreshPlayingMarks();
      }
    } else {
      const lyricsId = cachedNext.lyricsBrowseId;
      if (!lyricsId) {
        panelBody.append(makeEl('div', 'empty-state', 'No lyrics available for this track.'));
        return;
      }
      if (!cachedLyrics || cachedLyrics.browseId !== lyricsId) {
        const res = await api.fetchLyrics(lyricsId);
        cachedLyrics = { browseId: lyricsId, text: res.lyrics, source: res.source };
      }
      if (seq !== renderSeq) return;
      if (!cachedLyrics.text) {
        lyricsAvailCache.set(currentPlayback.videoId, '');
        updatePlayerLyricsButton();
        panelBody.append(makeEl('div', 'empty-state', 'No lyrics available for this track.'));
      } else {
        panelBody.append(makeEl('div', 'lyrics-body', cachedLyrics.text));
        if (cachedLyrics.source) {
          panelBody.append(makeEl('div', 'lyrics-source', cachedLyrics.source));
        }
      }
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    panelBody.append(makeEl('div', 'empty-state', String(err)));
  }
}

async function renderCurrentRoute() {
  const seq = ++renderSeq;
  const route = currentRoute();
  if (route.kind === 'home') await renderHomeOrExplore('home', seq);
  else if (route.kind === 'explore') await renderHomeOrExplore('explore', seq);
  else if (route.kind === 'library') await renderLibrary(seq);
  else if (route.kind === 'browse') await renderBrowse(route, seq);
  else if (route.kind === 'search') await renderSearch(route, seq);
  else if (route.kind === 'stage') await renderNowPlayingStage(seq);
}

const CTX_ICON_PIN =
  '<svg viewBox="0 0 16 16"><path d="M5.5 2.5h5v1.3l-1 .8v3.1l1.7 1.6v1.2H8.6V14l-.6.6-.6-.6v-3.5H4.8V9.3l1.7-1.6V4.6l-1-.8V2.5Z"/></svg>';

function getPinnedPlaylists(): PinnedPlaylist[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PINNED_PLAYLISTS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: PinnedPlaylist[] = [];
    for (const x of raw) {
      if (!x || typeof x !== 'object' || typeof x.browseId !== 'string' || !x.browseId) continue;
      if (seen.has(x.browseId)) continue;
      seen.add(x.browseId);
      out.push({
        browseId: x.browseId,
        title: typeof x.title === 'string' && x.title ? x.title : 'Playlist',
        subtitle: typeof x.subtitle === 'string' ? x.subtitle : '',
        thumbnail: typeof x.thumbnail === 'string' ? x.thumbnail : '',
        params: typeof x.params === 'string' ? x.params : '',
        playlistId:
          typeof x.playlistId === 'string' && x.playlistId
            ? x.playlistId
            : derivePlaylistId(x.browseId),
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

function savePinnedPlaylists(list: PinnedPlaylist[]) {
  try {
    localStorage.setItem(PINNED_PLAYLISTS_KEY, JSON.stringify(list));
  } catch (_) {}
}

function derivePlaylistId(browseId: string): string {
  if (browseId === 'FEmusic_liked_videos' || browseId === 'VLLM') return 'LM';
  return browseId.startsWith('VL') ? browseId.slice(2) : '';
}

function isPlaylistPinned(browseId: string): boolean {
  return Boolean(browseId) && getPinnedPlaylists().some((p) => p.browseId === browseId);
}

function isPinnablePlaylist(item: Pick<MediaItem, 'kind' | 'browseId'>): boolean {
  const b = item.browseId || '';
  if (!b) return false;
  return b === 'FEmusic_liked_videos' || b.startsWith('VL') || item.kind === 'playlist';
}

function toPinnedPlaylist(
  item: Pick<MediaItem, 'browseId' | 'title' | 'subtitle' | 'thumbnail' | 'params' | 'playlistId'>
): PinnedPlaylist {
  return {
    browseId: item.browseId,
    title: item.title || 'Playlist',
    subtitle: item.subtitle || '',
    thumbnail: item.thumbnail || '',
    params: item.params || '',
    playlistId: item.playlistId || derivePlaylistId(item.browseId),
  };
}

function syncHeroPinButton(browseId: string) {
  const btn = document.getElementById('hero-pin-btn') as HTMLButtonElement | null;
  if (!btn || btn.dataset.browse !== browseId) return;
  const pinned = isPlaylistPinned(browseId);
  btn.classList.toggle('primary', pinned);
  btn.textContent = pinned ? 'Pinned to top' : 'Pin to top';
}

function togglePinPlaylist(entry: PinnedPlaylist): boolean {
  const current = getPinnedPlaylists();
  const idx = current.findIndex((p) => p.browseId === entry.browseId);
  let nowPinned: boolean;
  if (idx >= 0) {
    current.splice(idx, 1);
    nowPinned = false;
    showToast(`Unpinned "${entry.title}"`);
  } else {
    current.push(entry);
    nowPinned = true;
    showToast(`Pinned "${entry.title}" to top`);
  }
  savePinnedPlaylists(current);
  renderSidebarPlaylists();
  syncHeroPinButton(entry.browseId);
  return nowPinned;
}

function movePinnedPlaylist(browseId: string, delta: -1 | 1) {
  const current = getPinnedPlaylists();
  const idx = current.findIndex((p) => p.browseId === browseId);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= current.length) return;
  const [moved] = current.splice(idx, 1);
  current.splice(target, 0, moved);
  savePinnedPlaylists(current);
  renderSidebarPlaylists();
}

function buildSidebarPlaylist(entry: PinnedPlaylist, pinned: boolean): HTMLDivElement {
  const row = makeEl('div', `playlist-item ${pinned ? 'pinned' : ''}`.trim());
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  row.title = entry.title;
  row.dataset.browse = entry.browseId;
  if (entry.playlistId) row.dataset.playlistId = entry.playlistId;

  const isLiked = entry.browseId === 'FEmusic_liked_videos';
  const badge = makeEl('span', isLiked ? 'pl-badge liked' : 'pl-badge');
  if (isLiked) {
    badge.textContent = '♥';
  } else {
    const safeThumb = safeImgUrl(entry.thumbnail);
    if (safeThumb) {
      const img = makeEl('img');
      img.src = safeThumb;
      img.alt = '';
      img.loading = 'lazy';
      badge.append(img);
    } else {
      badge.textContent = '♪';
    }
  }

  const text = makeEl('span', 'pl-text');
  text.append(makeEl('span', 'pl-name', entry.title));
  if (entry.subtitle) text.append(makeEl('span', 'pl-sub', entry.subtitle));

  const pinBtn = makeEl('button', 'pl-pin-btn');
  pinBtn.type = 'button';
  pinBtn.title = pinned ? 'Unpin from top' : 'Pin to top';
  pinBtn.setAttribute('aria-label', pinBtn.title);
  pinBtn.innerHTML = CTX_ICON_PIN;
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePinPlaylist(entry);
  });

  row.append(badge, text, buildEq('pl-eq'), pinBtn);

  const openEntry = () =>
    navigateTo({
      kind: 'browse',
      browseId: entry.browseId,
      params: entry.params,
      title: entry.title,
    });

  row.addEventListener('click', openEntry);
  row.addEventListener('keydown', (e) => {
    if (e.target === row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openEntry();
    }
  });
  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openItemContextMenu(
      e.clientX,
      e.clientY,
      {
        kind: 'playlist',
        title: entry.title,
        subtitle: entry.subtitle,
        thumbnail: entry.thumbnail,
        videoId: '',
        playlistId: entry.playlistId,
        browseId: entry.browseId,
        params: entry.params,
      },
      entry.playlistId
    );
  });
  return row;
}

function renderSidebarPlaylists() {
  const likedDefault: PinnedPlaylist = {
    browseId: 'FEmusic_liked_videos',
    title: 'Liked Music',
    subtitle: 'Auto playlist',
    thumbnail: '',
    params: '',
    playlistId: 'LM',
  };

  const liveByBrowse = new Map<string, PinnedPlaylist>();
  liveByBrowse.set(likedDefault.browseId, likedDefault);
  for (const pl of cachedSidebarItems) {
    if (!pl.browseId || pl.browseId === 'VLLM' || pl.browseId === 'FEmusic_liked_videos') continue;
    if (!liveByBrowse.has(pl.browseId)) {
      liveByBrowse.set(pl.browseId, toPinnedPlaylist(pl));
    }
  }

  let changed = false;
  const pinned = getPinnedPlaylists().map((p) => {
    const live = liveByBrowse.get(p.browseId);
    if (
      live &&
      (live.title !== p.title ||
        live.subtitle !== p.subtitle ||
        live.thumbnail !== p.thumbnail ||
        live.params !== p.params)
    ) {
      changed = true;
      return live;
    }
    return p;
  });
  if (changed) savePinnedPlaylists(pinned);

  const pinnedIds = new Set(pinned.map((p) => p.browseId));
  const unpinned: PinnedPlaylist[] = [];
  if (!pinnedIds.has(likedDefault.browseId)) {
    unpinned.push(likedDefault);
  }
  for (const [browseId, entry] of liveByBrowse) {
    if (browseId === likedDefault.browseId || pinnedIds.has(browseId)) continue;
    unpinned.push(entry);
  }

  const prevScroll = sidebarPlaylists.scrollTop;
  sidebarPlaylists.replaceChildren();
  for (const entry of pinned) {
    sidebarPlaylists.append(buildSidebarPlaylist(entry, true));
  }
  if (pinned.length > 0 && unpinned.length > 0) {
    const sep = makeEl('div', 'playlist-group-sep');
    sep.setAttribute('role', 'separator');
    sidebarPlaylists.append(sep);
  }
  for (const entry of unpinned) {
    sidebarPlaylists.append(buildSidebarPlaylist(entry, false));
  }
  sidebarPlaylists.scrollTop = prevScroll;
  updateNavUI();
  refreshPlayingMarks();
}

async function loadSidebarPlaylists() {
  try {
    const res = await api.fetchLibraryPlaylists();
    cachedSidebarItems = res.shelves.flatMap((s) => s.items).filter((i) => i.browseId);
    renderSidebarPlaylists();
  } catch (_) {
    // Retry on next auth/refresh
  }
}

function applyRepeatUi(mode: string) {
  const norm = mode === 'one' ? 'one' : mode === 'all' ? 'all' : 'off';
  const label =
    norm === 'one'
      ? 'Repeat: Current song (click to turn off)'
      : norm === 'all'
        ? 'Repeat: Entire playlist (click for current song)'
        : 'Repeat: Off (click to repeat playlist)';
  for (const btn of [pbRepeat, miniRepeat]) {
    btn.classList.toggle('active', norm !== 'off');
    btn.classList.toggle('repeat-one', norm === 'one');
    btn.dataset.repeat = norm;
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
}

function cycleRepeatAction() {
  const next =
    currentPlayback.repeat === 'off'
      ? 'all'
      : currentPlayback.repeat === 'all'
        ? 'one'
        : 'off';
  repeatLockUntil = Date.now() + 450;
  currentPlayback.repeat = next;
  applyRepeatUi(next);
  void api.playerAction('repeat');
}

function triggerShuffleAction() {
  void api.playerAction('shuffle');
  cachedQueueKey = '';
  lastNextAttemptKey = '';
  for (const btn of [pbShuffle, miniShuffle]) btn.classList.add('shuffle-flash');
  if (shuffleFlashTimer !== null) window.clearTimeout(shuffleFlashTimer);
  shuffleFlashTimer = window.setTimeout(() => {
    shuffleFlashTimer = null;
    for (const btn of [pbShuffle, miniShuffle]) btn.classList.remove('shuffle-flash');
  }, 850);
  showToast('Queue shuffled');
  window.setTimeout(() => {
    if (currentPlayback.videoId) {
      void ensureLyricsAvailability(currentPlayback.videoId, currentPlayback.playlistId);
    }
    if (currentRoute().kind === 'stage' && stageTab === 'queue') {
      void renderCurrentRoute();
    }
  }, 220);
}

function renderSleepUi() {
  const active = sleepState.mode !== 'off';
  pbSleep.classList.toggle('active', active);
  if (!active) {
    pbSleepBadge.classList.add('hidden');
    pbSleepBadge.textContent = '';
    pbSleep.title = 'Sleep timer';
    return;
  }
  pbSleepBadge.classList.remove('hidden');
  if (sleepState.mode === 'after_track') {
    pbSleepBadge.textContent = '1 song';
    pbSleep.title = 'Sleep timer: Pause at end of current song';
    return;
  }
  const remSec = Math.max(0, Math.ceil((sleepState.endsAt - Date.now()) / 1000));
  const label = remSec >= 3600 ? `${Math.ceil(remSec / 60)}m` : formatTime(remSec);
  pbSleepBadge.textContent = label;
  pbSleep.title = `Sleep timer: ${label} remaining`;
}

function finishSleepTimer() {
  if (sleepState.mode === 'off') return;
  sleepState = { mode: 'off', endsAt: 0, trackVideoId: '' };
  renderSleepUi();
  void api.playerAction('pause');
  showToast('Sleep timer finished — playback paused');
}

function closeSleepMenu() {
  sleepMenu.classList.add('hidden');
  sleepMenu.replaceChildren();
}

function setSleepTimerMinutes(mins: number) {
  sleepState = {
    mode: 'timed',
    endsAt: Date.now() + mins * 60_000,
    trackVideoId: '',
  };
  renderSleepUi();
  showToast(`Sleep timer set for ${mins} minutes`);
}

function setSleepTimerAfterTrack() {
  if (!currentPlayback.videoId) {
    showToast('Play a track first to pause at track end', true);
    return;
  }
  sleepState = {
    mode: 'after_track',
    endsAt: 0,
    trackVideoId: currentPlayback.videoId,
  };
  renderSleepUi();
  showToast('Playback will pause after this song');
}

function openSleepMenu() {
  closeContextMenu();
  closeSearchDropdown();
  if (!sleepMenu.classList.contains('hidden')) {
    closeSleepMenu();
    return;
  }
  sleepMenu.replaceChildren();
  sleepMenu.append(makeEl('div', 'sleep-menu-head', 'Sleep timer'));
  for (const mins of [15, 30, 45, 60]) {
    const btn = makeEl('button', 'ctx-item', `${mins} minutes`);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      closeSleepMenu();
      setSleepTimerMinutes(mins);
    });
    sleepMenu.append(btn);
  }
  const endBtn = makeEl(
    'button',
    `ctx-item ${sleepState.mode === 'after_track' ? 'active' : ''}`.trim(),
    'End of current song'
  );
  endBtn.type = 'button';
  endBtn.addEventListener('click', () => {
    closeSleepMenu();
    setSleepTimerAfterTrack();
  });
  sleepMenu.append(endBtn);
  if (sleepState.mode !== 'off') {
    sleepMenu.append(makeEl('div', 'ctx-sep'));
    const offBtn = makeEl('button', 'ctx-item danger', 'Turn off sleep timer');
    offBtn.type = 'button';
    offBtn.addEventListener('click', () => {
      closeSleepMenu();
      sleepState = { mode: 'off', endsAt: 0, trackVideoId: '' };
      renderSleepUi();
      showToast('Sleep timer turned off');
    });
    sleepMenu.append(offBtn);
  }

  sleepMenu.style.left = '-9999px';
  sleepMenu.style.top = '-9999px';
  sleepMenu.classList.remove('hidden');
  const anchor = pbSleep.getBoundingClientRect();
  const mRect = sleepMenu.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - mRect.width - 8, anchor.right - mRect.width));
  const top = Math.max(8, anchor.top - mRect.height - 8);
  sleepMenu.style.left = `${left}px`;
  sleepMenu.style.top = `${top}px`;
}

function renderPlayback(pb: PlaybackState) {
  const prevReady = currentPlayback.isReady;
  const prevSignedIn = currentPlayback.isSignedIn;
  const prevVideo = currentPlayback.videoId;
  const prevDuration = currentPlayback.duration;
  const prevTime = lastPlaybackTime;
  lastPlaybackTime = pb.currentTime;
  const marksChanged =
    pb.videoId !== prevVideo ||
    pb.playlistId !== currentPlayback.playlistId ||
    pb.isPlaying !== currentPlayback.isPlaying;
  const prevVol = currentPlayback.volume;
  const prevMuted = currentPlayback.isMuted;
  const prevRepeat = currentPlayback.repeat;
  const volLocked = volDragging || Date.now() < volLockUntil;
  const repeatLocked = Date.now() < repeatLockUntil && pb.repeat !== prevRepeat;
  currentPlayback = {
    ...pb,
    volume: volLocked ? prevVol : pb.volume,
    isMuted: volLocked ? prevMuted : pb.isMuted,
    repeat: repeatLocked ? prevRepeat : pb.repeat,
  };
  if (!repeatLocked) repeatLockUntil = 0;
  recordPlaySessionTick(currentPlayback);
  if (marksChanged) refreshPlayingMarks();

  // Dynamic ambient artwork tint (JSON.stringify quotes and escapes the URL for CSS)
  const safeArt = safeImgUrl(pb.artwork);
  if (safeArt) {
    ambientBg.style.backgroundImage = `url(${JSON.stringify(safeArt)})`;
    ambientBg.style.opacity = '0.52';
  } else {
    ambientBg.style.backgroundImage = '';
    ambientBg.style.opacity = '0.38';
  }

  // Account card
  if (pb.isSignedIn) {
    sidebarAccountTitle.textContent = 'Google Account';
    sidebarAccountSub.textContent = 'Signed in • Switch';
    const safeAvatar = safeImgUrl(pb.avatarUrl);
    if (safeAvatar) {
      if (safeAvatar !== lastAvatarUrl) {
        lastAvatarUrl = safeAvatar;
        sidebarAvatar.src = safeAvatar;
        sidebarAvatar.classList.remove('hidden');
        sidebarAvatarPlaceholder.classList.add('hidden');
      }
    } else {
      lastAvatarUrl = '';
      sidebarAvatar.classList.add('hidden');
      sidebarAvatarPlaceholder.classList.remove('hidden');
      sidebarAvatarPlaceholder.textContent = '✓';
    }
    settingsAuthStatus.textContent = 'Signed in with Google Account';
  } else {
    lastAvatarUrl = '';
    sidebarAccountTitle.textContent = 'Sign in';
    sidebarAccountSub.textContent = 'Connect Google Account';
    sidebarAvatar.classList.add('hidden');
    sidebarAvatarPlaceholder.classList.remove('hidden');
    sidebarAvatarPlaceholder.textContent = 'G';
    settingsAuthStatus.textContent = 'Not signed in yet';
  }

  // Bottom player bar
  pbTitle.textContent = pb.title || 'Ready to play';
  pbArtist.textContent = pb.artist || 'Choose a track from Home, Search, or Library';
  pbArtist.classList.toggle('clickable', Boolean(pb.artist));
  pbArtist.title = pb.artist ? `Open artist: ${pb.artist}` : '';

  if (
    sleepState.mode === 'after_track' &&
    sleepState.trackVideoId &&
    pb.videoId &&
    (pb.videoId !== sleepState.trackVideoId ||
      (prevDuration > 10 && prevTime > prevDuration - 4 && pb.currentTime < 2))
  ) {
    finishSleepTimer();
  } else if (sleepState.mode === 'timed' && Date.now() >= sleepState.endsAt) {
    finishSleepTimer();
  }
  if (safeArt !== lastPbArtwork) {
    lastPbArtwork = safeArt;
    if (safeArt) {
      pbArt.src = safeArt;
      pbArt.classList.remove('hidden');
      pbArtPlaceholder.classList.add('hidden');
      miniArt.src = safeArt;
      miniArt.classList.remove('hidden');
      miniArtFallback.classList.add('hidden');
      miniBackdrop.style.backgroundImage = `url(${JSON.stringify(safeArt)})`;
    } else {
      pbArt.removeAttribute('src');
      pbArt.classList.add('hidden');
      pbArtPlaceholder.classList.remove('hidden');
      miniArt.removeAttribute('src');
      miniArt.classList.add('hidden');
      miniArtFallback.classList.remove('hidden');
      miniBackdrop.style.backgroundImage = '';
    }
  } else if (!safeArt) {
    pbArt.classList.add('hidden');
    pbArtPlaceholder.classList.remove('hidden');
    miniArt.classList.add('hidden');
    miniArtFallback.classList.remove('hidden');
    miniBackdrop.style.backgroundImage = '';
  }
  pbPlayIcon.innerHTML = playSvg(pb.isPlaying);
  pbLike.classList.toggle('active', pb.isLiked);
  pbAddPlaylist.disabled = !pb.videoId;
  if (!repeatLocked) applyRepeatUi(pb.repeat);
  if (!volLocked) {
    syncVolumeUi(pb.volume, pb.isMuted);
  }

  const seekLocked = seekDragging || Date.now() < seekLockUntil;
  const pct = pb.duration > 0 ? Math.min(100, Math.max(0, (pb.currentTime / pb.duration) * 100)) : 0;
  if (!seekLocked) {
    pbSeekFill.style.width = `${pct}%`;
    pbCur.textContent = formatTime(pb.currentTime);
  }
  pbDur.textContent = formatTime(pb.duration);

  // Mini-player
  miniTitle.textContent = pb.title || 'Nothing playing';
  miniArtist.textContent = pb.artist || 'Pick a track to listen';
  miniLike.classList.toggle('liked', pb.isLiked);
  miniPlayIcon.innerHTML = playSvg(pb.isPlaying);
  if (!seekLocked) {
    miniProgressFill.style.width = `${pct}%`;
    miniTime.textContent = `${formatTime(pb.currentTime)} / ${formatTime(pb.duration)}`;
  }

  // Load once ytm becomes ready, and refresh when the user signs in. Only on those
  // transitions: playback events arrive every second or two.
  if (pb.isReady && (!prevReady || (pb.isSignedIn && !prevSignedIn))) {
    if (currentRoute().kind === 'home' || currentRoute().kind === 'library') {
      void renderCurrentRoute();
    }
  }
  if (pb.isReady && pb.isSignedIn && (!playlistsLoadedForAuth || !prevReady || !prevSignedIn)) {
    playlistsLoadedForAuth = true;
    void loadSidebarPlaylists();
  }
  if (pb.videoId && pb.videoId !== prevVideo && currentRoute().kind === 'stage') {
    void renderCurrentRoute();
  }
  if (pb.isReady && pb.videoId && !pb.title?.startsWith('Skipping ad')) {
    void ensureLyricsAvailability(pb.videoId, pb.playlistId);
  }
  updatePlayerLyricsButton();
}

function renderShellState(state: ShellState) {
  appRoot.dataset.mode = state.mode;
  btnPin.classList.toggle('active', state.alwaysOnTop);
  miniPin.classList.toggle('active', state.alwaysOnTop);
  toggleTray.checked = state.closeToTray;
  togglePauseTray.checked = Boolean(state.pauseOnTrayClose);
  toggleAot.checked = state.alwaysOnTop;
  toggleAds.checked = state.minimizeAds;
  renderPlayback(state.playback);
}

// Playlist Save / Add Songs / Remove Helpers
interface ModalTrack {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string;
}

let activeModalTrack: ModalTrack | null = null;
let modalPlaylistOptions: Array<{
  playlistId: string;
  title: string;
  subtitle: string;
  thumbnail: string;
}> = [];
let modalBusy = false;

let activeAddSongsTarget: { playlistId: string; title: string } | null = null;
let addSongsSearchSeq = 0;

function invalidateBrowseCache(playlistId?: string) {
  if (!playlistId || !lastBrowse) {
    lastBrowse = null;
    return;
  }
  const route = currentRoute();
  const isViewingTarget =
    route.kind === 'browse' &&
    ((playlistId === 'LM' && route.browseId === 'FEmusic_liked_videos') ||
      route.browseId === `VL${playlistId}` ||
      lastBrowse.res.meta?.playlistId === playlistId);
  if (isViewingTarget) {
    lastBrowse = null;
    void renderCurrentRoute();
  } else if (lastBrowse.res.meta?.playlistId === playlistId) {
    lastBrowse = null;
  }
}

function closePlaylistModal() {
  playlistModal.classList.add('hidden');
  plModalBanner.classList.add('hidden');
  plModalBanner.replaceChildren();
  plModalNewForm.classList.add('hidden');
  activeModalTrack = null;
  modalBusy = false;
}

function closeAddSongsModal() {
  addSongsModal.classList.add('hidden');
  asModalBanner.classList.add('hidden');
  asModalBanner.replaceChildren();
  activeAddSongsTarget = null;
}

function setBanner(
  banner: HTMLDivElement,
  message: string,
  opts?: { error?: boolean; actionLabel?: string; onAction?: () => void }
) {
  banner.replaceChildren();
  banner.classList.remove('hidden');
  banner.classList.toggle('error', Boolean(opts?.error));
  banner.append(makeEl('span', undefined, message));
  if (opts?.actionLabel && opts.onAction) {
    const btn = makeEl('button', 'fluent-btn small primary', opts.actionLabel);
    btn.type = 'button';
    btn.addEventListener('click', opts.onAction);
    banner.append(btn);
  }
}

function renderPlaylistModalOptions() {
  const filter = plModalFilter.value.trim().toLowerCase();
  const filtered = (
    filter
      ? modalPlaylistOptions.filter((p) => p.title.toLowerCase().includes(filter))
      : modalPlaylistOptions
  ).slice();

  const recentIds = readRecentPlaylistIds();
  const recentRank = new Map<string, number>();
  recentIds.forEach((id, idx) => recentRank.set(id, idx));
  const lastUsedId = recentIds[0] || '';
  if (recentRank.size > 0) {
    const baseOrder = new Map<AddToPlaylistOption, number>();
    filtered.forEach((p, idx) => baseOrder.set(p, idx));
    filtered.sort((a, b) => {
      const ra = recentRank.has(a.playlistId) ? recentRank.get(a.playlistId)! : Infinity;
      const rb = recentRank.has(b.playlistId) ? recentRank.get(b.playlistId)! : Infinity;
      if (ra !== rb) return ra - rb;
      return (baseOrder.get(a) ?? 0) - (baseOrder.get(b) ?? 0);
    });
  }

  plModalList.replaceChildren();
  if (filtered.length === 0) {
    plModalList.append(
      makeEl(
        'div',
        'empty-state',
        modalPlaylistOptions.length === 0
          ? 'No playlists available. Create one above.'
          : 'No matching playlists.'
      )
    );
    return;
  }

  for (const pl of filtered) {
    const row = makeEl('button', 'modal-pl-row');
    row.type = 'button';
    row.disabled = modalBusy;
    const thumbBox = makeEl('span', `modal-pl-thumb ${pl.playlistId === 'LM' ? 'liked' : ''}`.trim());
    const safe = safeImgUrl(pl.thumbnail);
    if (pl.playlistId === 'LM') {
      thumbBox.textContent = '♥';
    } else if (safe) {
      const img = makeEl('img');
      img.src = safe;
      img.alt = '';
      img.loading = 'lazy';
      thumbBox.append(img);
    } else {
      thumbBox.textContent = '♪';
    }
    const info = makeEl('span', 'modal-pl-info');
    info.append(
      makeEl('div', 'modal-pl-name', pl.title || 'Untitled playlist'),
      makeEl('div', 'modal-pl-sub', pl.subtitle || '')
    );
    row.append(thumbBox, info);
    if (pl.playlistId === lastUsedId) {
      row.append(makeEl('span', 'modal-pl-badge', 'Last used'));
    }
    row.addEventListener('click', () => void commitAddToPlaylist(pl.playlistId, pl.title, false));
    plModalList.append(row);
  }
}

async function commitAddToPlaylist(
  playlistId: string,
  playlistTitle: string,
  allowDuplicate: boolean
) {
  if (!activeModalTrack || modalBusy) return;
  modalBusy = true;
  plModalBanner.classList.add('hidden');
  renderPlaylistModalOptions();
  try {
    const res = await api.addToPlaylist(playlistId, activeModalTrack.videoId, allowDuplicate);
    if (!res.ok && res.status === 'duplicate') {
      modalBusy = false;
      renderPlaylistModalOptions();
      setBanner(plModalBanner, res.message || `Already in "${playlistTitle}".`, {
        actionLabel: 'Add anyway',
        onAction: () => void commitAddToPlaylist(playlistId, playlistTitle, true),
      });
      return;
    }
    const trackTitle = activeModalTrack.title;
    recordRecentPlaylistId(playlistId);
    closePlaylistModal();
    invalidateBrowseCache(playlistId);
    showToast(`Added "${trackTitle}" to "${playlistTitle}"`);
  } catch (err) {
    modalBusy = false;
    renderPlaylistModalOptions();
    setBanner(plModalBanner, String(err), { error: true });
  }
}

function openAddToPlaylistModal(track: ModalTrack) {
  if (!track.videoId) return;
  closeAddSongsModal();
  activeModalTrack = track;
  modalPlaylistOptions = [];
  modalBusy = false;

  plModalTrack.replaceChildren();
  const safe = safeImgUrl(track.thumbnail);
  if (safe) {
    const img = makeEl('img');
    img.src = safe;
    img.alt = '';
    plModalTrack.append(img);
  }
  const meta = makeEl('div', 'modal-track-meta');
  meta.append(
    makeEl('div', 'modal-track-title', track.title || 'Unknown track'),
    makeEl('div', 'modal-track-sub', track.artist || 'YouTube Music')
  );
  plModalTrack.append(meta);

  plModalFilter.value = '';
  plModalNewName.value = '';
  plModalNewPrivacy.value = 'PRIVATE';
  plModalNewForm.classList.add('hidden');
  plModalBanner.classList.add('hidden');
  plModalList.replaceChildren(makeEl('div', 'empty-state', 'Loading your playlists...'));
  playlistModal.classList.remove('hidden');
  plModalFilter.focus();

  void api
    .getAddToPlaylistOptions(track.videoId)
    .then((res) => {
      if (!activeModalTrack || activeModalTrack.videoId !== track.videoId) return;
      modalPlaylistOptions = res.playlists || [];
      renderPlaylistModalOptions();
    })
    .catch((err) => {
      if (!activeModalTrack || activeModalTrack.videoId !== track.videoId) return;
      plModalList.replaceChildren();
      setBanner(plModalBanner, String(err), { error: true });
    });
}

function openAddSongsToPlaylistModal(playlistId: string, playlistTitle: string) {
  closePlaylistModal();
  activeAddSongsTarget = { playlistId, title: playlistTitle };
  asModalTitle.textContent = `Add songs to "${playlistTitle}"`;
  asModalInput.value = '';
  asModalBanner.classList.add('hidden');
  asModalResults.replaceChildren(
    makeEl('div', 'empty-state', 'Search for any song, artist, or album above to add it.')
  );
  addSongsModal.classList.remove('hidden');
  asModalInput.focus();
}

async function runAddSongsSearch(query: string) {
  const target = activeAddSongsTarget;
  if (!target || !query.trim()) return;
  const seq = ++addSongsSearchSeq;
  asModalBanner.classList.add('hidden');
  asModalResults.replaceChildren(makeEl('div', 'empty-state', `Searching "${query.trim()}"...`));

  try {
    const res = await api.search(query.trim(), '');
    if (seq !== addSongsSearchSeq || !activeAddSongsTarget) return;

    const seen = new Set<string>();
    const tracks = res.shelves
      .flatMap((s) => s.items)
      .filter((item) => {
        if (!item.videoId || seen.has(item.videoId)) return false;
        seen.add(item.videoId);
        return true;
      });

    asModalResults.replaceChildren();
    if (tracks.length === 0) {
      asModalResults.append(makeEl('div', 'empty-state', 'No playable tracks found.'));
      return;
    }

    for (const item of tracks) {
      const row = makeEl('div', 'modal-song-row');
      const thumbBox = makeEl('span', 'modal-pl-thumb');
      const safe = safeImgUrl(item.thumbnail);
      if (safe) {
        const img = makeEl('img');
        img.src = safe;
        img.alt = '';
        img.loading = 'lazy';
        thumbBox.append(img);
      } else {
        thumbBox.textContent = '♪';
      }
      const info = makeEl('div', 'modal-pl-info');
      info.append(
        makeEl('div', 'modal-pl-name', item.title),
        makeEl('div', 'modal-pl-sub', [item.subtitle, item.duration].filter(Boolean).join(' • '))
      );
      const addBtn = makeEl('button', 'fluent-btn small primary', '+ Add');
      addBtn.type = 'button';

      const tryAdd = async (allowDuplicate: boolean) => {
        addBtn.disabled = true;
        addBtn.textContent = 'Adding...';
        asModalBanner.classList.add('hidden');
        try {
          const r = await api.addToPlaylist(target.playlistId, item.videoId, allowDuplicate);
          if (!r.ok && r.status === 'duplicate') {
            addBtn.disabled = false;
            addBtn.textContent = '+ Add';
            setBanner(asModalBanner, r.message || `"${item.title}" is already in this playlist.`, {
              actionLabel: 'Add anyway',
              onAction: () => void tryAdd(true),
            });
            return;
          }
          addBtn.textContent = '✓ Added';
          recordRecentPlaylistId(target.playlistId);
          invalidateBrowseCache(target.playlistId);
          showToast(`Added "${item.title}" to "${target.title}"`);
        } catch (err) {
          addBtn.disabled = false;
          addBtn.textContent = '+ Add';
          setBanner(asModalBanner, String(err), { error: true });
        }
      };

      addBtn.addEventListener('click', () => void tryAdd(false));
      row.append(thumbBox, info, addBtn);
      asModalResults.append(row);
    }
  } catch (err) {
    if (seq !== addSongsSearchSeq) return;
    asModalResults.replaceChildren();
    setBanner(asModalBanner, String(err), { error: true });
  }
}

async function handleRemoveFromPlaylist(playlistId: string, item: MediaItem) {
  if (!playlistId || !item.videoId) return;
  await enqueuePlaylistEdit(playlistId, async () => {
    try {
      await api.removeFromPlaylist(playlistId, item.videoId, item.setVideoId || '');
      const route = currentRoute();
      const viewingTarget =
        lastBrowse &&
        route.kind === 'browse' &&
        lastBrowse.key === `${route.browseId || ''}|${route.params || ''}` &&
        ((playlistId === 'LM' && route.browseId === 'FEmusic_liked_videos') ||
          route.browseId === `VL${playlistId}` ||
          lastBrowse.res.meta?.playlistId === playlistId);

      if (viewingTarget && lastBrowse) {
        let removedOne = false;
        for (const shelf of lastBrowse.res.shelves) {
          const idx = shelf.items.findIndex((it) =>
            item.setVideoId ? it.setVideoId === item.setVideoId : it.videoId === item.videoId
          );
          if (idx >= 0) {
            shelf.items.splice(idx, 1);
            removedOne = true;
            break;
          }
        }
        lastBrowse.res.shelves = lastBrowse.res.shelves.filter((s) => s.items.length > 0);
        if (removedOne) {
          reuseBrowseOnce = true;
          void renderCurrentRoute();
        } else {
          invalidateBrowseCache(playlistId);
        }
      } else {
        invalidateBrowseCache(playlistId);
      }
      if (currentPlayback.playlistId === playlistId && currentPlayback.videoId) {
        cachedQueueKey = '';
        lastNextAttemptKey = '';
        void ensureLyricsAvailability(currentPlayback.videoId, currentPlayback.playlistId);
      }
      showToast(`Removed "${item.title}" from playlist`);
    } catch (err) {
      showToast(String(err), true);
    }
  });
}

plModalClose.addEventListener('click', closePlaylistModal);
playlistModal.addEventListener('click', (e) => {
  if (e.target === playlistModal) closePlaylistModal();
});
plModalFilter.addEventListener('input', () => renderPlaylistModalOptions());
plModalNewToggle.addEventListener('click', () => {
  plModalNewForm.classList.toggle('hidden');
  if (!plModalNewForm.classList.contains('hidden')) plModalNewName.focus();
});
plModalNewForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!activeModalTrack || modalBusy) return;
  const name = plModalNewName.value.trim();
  if (!name) {
    plModalNewName.focus();
    return;
  }
  const privacy = plModalNewPrivacy.value as 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
  const track = activeModalTrack;
  modalBusy = true;
  plModalNewSubmit.disabled = true;
  plModalBanner.classList.add('hidden');
  void api
    .createPlaylist(name, privacy, track.videoId)
    .then((created) => {
      if (created?.playlistId) recordRecentPlaylistId(created.playlistId);
      closePlaylistModal();
      void loadSidebarPlaylists();
      showToast(`Created "${name}" with "${track.title}"`);
    })
    .catch((err) => {
      modalBusy = false;
      setBanner(plModalBanner, String(err), { error: true });
    })
    .finally(() => {
      plModalNewSubmit.disabled = false;
    });
});

asModalClose.addEventListener('click', closeAddSongsModal);
addSongsModal.addEventListener('click', (e) => {
  if (e.target === addSongsModal) closeAddSongsModal();
});
asModalForm.addEventListener('submit', (e) => {
  e.preventDefault();
  void runAddSongsSearch(asModalInput.value);
});

// Right-Click Fluent Context Menu
const CTX_ICON_PLAY =
  '<svg viewBox="0 0 16 16"><polygon points="4.5,3 4.5,13 13,8" fill="currentColor" stroke="none"/></svg>';
const CTX_ICON_QUEUE_NEXT =
  '<svg viewBox="0 0 16 16"><path d="M2.5 4.5h9M2.5 8h6M2.5 11.5h6M12 6.5v5l3-2.5-3-2.5Z"/></svg>';
const CTX_ICON_QUEUE_END =
  '<svg viewBox="0 0 16 16"><path d="M2.5 4.5h9M2.5 8h9M2.5 11.5h5M12 9v5M9.5 11.5h5"/></svg>';
const CTX_ICON_RADIO =
  '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/><path d="M5 10.5a4.2 4.2 0 0 1 0-5M11 5.5a4.2 4.2 0 0 1 0 5M3 12.2a7 7 0 0 1 0-8.4M13 3.8a7 7 0 0 1 0 8.4"/></svg>';
const CTX_ICON_ARTIST =
  '<svg viewBox="0 0 16 16"><circle cx="8" cy="5.2" r="2.6"/><path d="M3.2 13.5a4.8 4.8 0 0 1 9.6 0"/></svg>';
const CTX_ICON_PL_ADD =
  '<svg viewBox="0 0 16 16"><path d="M2.5 4.5h8M2.5 8h6M2.5 11.5h5M12 8.5v5M9.5 11h5"/></svg>';
const CTX_ICON_LIKE =
  '<svg viewBox="0 0 16 16"><path d="M8 13.4 3.2 8.8A3.2 3.2 0 0 1 7.8 4.4L8 4.7l.2-.3a3.2 3.2 0 0 1 4.6 4.4L8 13.4Z"/></svg>';
const CTX_ICON_OPEN =
  '<svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="10" rx="2"/><path d="M6 7h4M6 10h2.5"/></svg>';
const CTX_ICON_COPY =
  '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="7.5" height="8" rx="1.5"/><path d="M3 10.5V4a1.5 1.5 0 0 1 1.5-1.5H10"/></svg>';
const CTX_ICON_TOP =
  '<svg viewBox="0 0 16 16"><path d="M3.5 3h9M8 13V5.5M5 8.5 8 5.5l3 3"/></svg>';
const CTX_ICON_BOTTOM =
  '<svg viewBox="0 0 16 16"><path d="M3.5 13h9M8 3v7.5M5 7.5 8 10.5l3-3"/></svg>';

function closeContextMenu() {
  contextMenu.classList.add('hidden');
  contextMenu.replaceChildren();
}

function buildYtmShareUrl(item: MediaItem, fallbackPlaylistId = ''): string {
  const pl = item.playlistId || fallbackPlaylistId;
  if (item.videoId) {
    const q = new URLSearchParams({ v: item.videoId });
    if (pl) q.set('list', pl);
    return `https://music.youtube.com/watch?${q.toString()}`;
  }
  if (pl) {
    return `https://music.youtube.com/playlist?list=${encodeURIComponent(pl)}`;
  }
  if (item.browseId) {
    return `https://music.youtube.com/browse/${encodeURIComponent(item.browseId)}`;
  }
  return '';
}

function openItemContextMenu(
  clientX: number,
  clientY: number,
  item: MediaItem,
  fallbackPlaylistId = '',
  removeConfig?: RemoveTrackConfig,
  reorderCtx?: ReorderContext
) {
  closeSearchDropdown();
  closeSleepMenu();
  const entries: Array<
    | { sep: true }
    | { label: string; icon: string; danger?: boolean; onClick: () => void }
  > = [];

  if (item.videoId || item.playlistId) {
    entries.push({
      label: 'Play',
      icon: CTX_ICON_PLAY,
      onClick: () => void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId),
    });
  }

  if (item.videoId) {
    entries.push({
      label: 'Play next',
      icon: CTX_ICON_QUEUE_NEXT,
      onClick: () => {
        void api
          .addToQueue(item.videoId, 'next')
          .then((res) => {
            cachedQueueKey = '';
            showToast(
              res.mode === 'played'
                ? `Playing "${item.title}"`
                : `"${item.title}" will play next`
            );
            if (currentRoute().kind === 'stage' && stageTab === 'queue') {
              void renderCurrentRoute();
            }
          })
          .catch((err) => showToast(String(err), true));
      },
    });
    entries.push({
      label: 'Add to queue',
      icon: CTX_ICON_QUEUE_END,
      onClick: () => {
        void api
          .addToQueue(item.videoId, 'end')
          .then((res) => {
            cachedQueueKey = '';
            showToast(
              res.mode === 'played'
                ? `Playing "${item.title}"`
                : `Added "${item.title}" to queue`
            );
            if (currentRoute().kind === 'stage' && stageTab === 'queue') {
              void renderCurrentRoute();
            }
          })
          .catch((err) => showToast(String(err), true));
      },
    });
    entries.push({
      label: 'Start radio',
      icon: CTX_ICON_RADIO,
      onClick: () => {
        cachedQueueKey = '';
        void api
          .startRadio(item.videoId)
          .then(() => showToast(`Started radio from "${item.title}"`))
          .catch((err) => showToast(String(err), true));
      },
    });
    entries.push({
      label: 'Add to playlist…',
      icon: CTX_ICON_PL_ADD,
      onClick: () =>
        openAddToPlaylistModal({
          videoId: item.videoId,
          title: item.title,
          artist: item.subtitle,
          thumbnail: item.thumbnail,
        }),
    });

    if (removeConfig?.playlistId !== 'LM') {
      entries.push({
        label: 'Save to Liked Music',
        icon: CTX_ICON_LIKE,
        onClick: () => {
          void api
            .addToPlaylist('LM', item.videoId, false)
            .then(() => {
              invalidateBrowseCache('LM');
              showToast(`Saved "${item.title}" to Liked Music`);
            })
            .catch((err) => showToast(String(err), true));
        },
      });
    }
  }

  if (reorderCtx && !browseFilterText && reorderCtx.total > 1) {
    entries.push({ sep: true });
    if (reorderCtx.index > 0) {
      entries.push({
        label: 'Move earlier',
        icon: CTX_ICON_UP,
        onClick: () => reorderCtx.onMove(reorderCtx.index - 1),
      });
    }
    if (reorderCtx.index < reorderCtx.total - 1) {
      entries.push({
        label: 'Move later',
        icon: CTX_ICON_DOWN,
        onClick: () => reorderCtx.onMove(reorderCtx.index + 1),
      });
    }
    if (reorderCtx.index > 1) {
      entries.push({
        label: 'Move to top',
        icon: CTX_ICON_TOP,
        onClick: () => reorderCtx.onMove(0),
      });
    }
    if (reorderCtx.index < reorderCtx.total - 2) {
      entries.push({
        label: 'Move to bottom',
        icon: CTX_ICON_BOTTOM,
        onClick: () => reorderCtx.onMove(reorderCtx.total - 1),
      });
    }
  }

  if (canDeleteFromPlaylist(item, removeConfig)) {
    const rmCfg = removeConfig;
    entries.push({
      label:
        rmCfg.removeLabel ||
        (rmCfg.playlistId === 'LM' ? 'Remove from Liked Music' : 'Remove from playlist'),
      icon: CTX_ICON_TRASH,
      danger: true,
      onClick: () => {
        if (rmCfg.onRemove) rmCfg.onRemove();
        else void handleRemoveFromPlaylist(rmCfg.playlistId, item);
      },
    });
  }

  if (isPinnablePlaylist(item)) {
    const pinnedList = getPinnedPlaylists();
    const pinIdx = pinnedList.findIndex((p) => p.browseId === item.browseId);
    const pinnedNow = pinIdx >= 0;
    entries.push({
      label: pinnedNow ? 'Unpin from top' : 'Pin to top',
      icon: CTX_ICON_PIN,
      onClick: () => togglePinPlaylist(toPinnedPlaylist(item)),
    });
    if (pinnedNow && pinIdx > 0) {
      entries.push({
        label: 'Move pin up',
        icon: CTX_ICON_UP,
        onClick: () => movePinnedPlaylist(item.browseId, -1),
      });
    }
    if (pinnedNow && pinIdx < pinnedList.length - 1) {
      entries.push({
        label: 'Move pin down',
        icon: CTX_ICON_DOWN,
        onClick: () => movePinnedPlaylist(item.browseId, 1),
      });
    }
  }

  if (item.artistBrowseId || (item.kind === 'song' && item.subtitle)) {
    const artistLabel = item.artistName || item.subtitle.split('•')[0].trim();
    if (artistLabel) {
      entries.push({
        label: 'Go to artist',
        icon: CTX_ICON_ARTIST,
        onClick: () => openArtistTarget(artistLabel, item.artistBrowseId),
      });
    }
  }

  if (item.albumBrowseId) {
    entries.push({
      label: 'Go to album',
      icon: CTX_ICON_OPEN,
      onClick: () =>
        navigateTo({
          kind: 'browse',
          browseId: item.albumBrowseId || '',
          title: item.albumTitle || 'Album',
        }),
    });
  }

  if (item.browseId) {
    const kindLabel =
      item.kind === 'artist'
        ? 'Open artist'
        : item.kind === 'album'
          ? 'Open album'
          : 'Open playlist';
    entries.push({
      label: kindLabel,
      icon: CTX_ICON_OPEN,
      onClick: () =>
        navigateTo({
          kind: 'browse',
          browseId: item.browseId,
          params: item.params,
          title: item.title,
        }),
    });
  }

  const shareUrl = buildYtmShareUrl(item, fallbackPlaylistId);
  if (shareUrl) {
    if (entries.length > 0) entries.push({ sep: true });
    entries.push({
      label: 'Copy link',
      icon: CTX_ICON_COPY,
      onClick: () => {
        void navigator.clipboard
          ?.writeText(shareUrl)
          .then(() => showToast('Link copied'))
          .catch(() => showToast('Could not copy link', true));
      },
    });
  }

  if (entries.length === 0) return;

  contextMenu.replaceChildren();
  for (const ent of entries) {
    if ('sep' in ent) {
      contextMenu.append(makeEl('div', 'ctx-sep'));
      continue;
    }
    const btn = makeEl('button', `ctx-item ${ent.danger ? 'danger' : ''}`.trim());
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    const iconWrap = makeEl('span');
    iconWrap.innerHTML = ent.icon;
    btn.append(iconWrap.firstChild as Element, makeEl('span', undefined, ent.label));
    btn.addEventListener('click', () => {
      closeContextMenu();
      ent.onClick();
    });
    contextMenu.append(btn);
  }

  contextMenu.style.left = '-9999px';
  contextMenu.style.top = '-9999px';
  contextMenu.classList.remove('hidden');
  const rect = contextMenu.getBoundingClientRect();
  const pad = 8;
  const left = Math.max(pad, Math.min(clientX, window.innerWidth - rect.width - pad));
  const top = Math.max(pad, Math.min(clientY, window.innerHeight - rect.height - pad));
  contextMenu.style.left = `${left}px`;
  contextMenu.style.top = `${top}px`;
}

// Top Search Bar Dropdown (Past searches + Live autocomplete)
function closeSearchDropdown() {
  searchDropdown.classList.add('hidden');
  dropdownItems = [];
  dropdownActiveIdx = -1;
}

function renderSearchDropdown(heading: string, items: SearchSuggestion[]) {
  dropdownItems = items;
  dropdownActiveIdx = -1;
  searchDropdown.replaceChildren();

  if (items.length === 0) {
    closeSearchDropdown();
    return;
  }

  const head = makeEl('div', 'search-drop-head');
  head.append(makeEl('span', undefined, heading));
  searchDropdown.append(head);

  items.forEach((item, idx) => {
    const row = makeEl('div', 'search-drop-item');
    row.setAttribute('role', 'option');
    row.dataset.idx = String(idx);
    const iconWrap = makeEl('span');
    iconWrap.innerHTML = item.isHistory ? HISTORY_SVG : MAGNIFY_SVG;
    const text = makeEl('span', 'search-drop-text', item.query);
    row.append(iconWrap.firstChild as Element, text);

    if (item.isHistory) {
      const rmBtn = makeEl('button', 'search-drop-rm', '×');
      rmBtn.type = 'button';
      rmBtn.title = 'Remove from history';
      rmBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeHistoryItem(item);
        void refreshSearchDropdown();
        if (currentRoute().kind === 'search' && !currentRoute().query) {
          void renderCurrentRoute();
        }
      });
      row.append(rmBtn);
    }

    row.addEventListener('pointerdown', (e) => e.stopPropagation());
    row.addEventListener('click', () => executeSearch(item.query));
    searchDropdown.append(row);
  });

  searchDropdown.classList.remove('hidden');
}

function updateDropdownHighlight() {
  searchDropdown.querySelectorAll<HTMLElement>('.search-drop-item').forEach((elItem, i) => {
    elItem.classList.toggle('active', i === dropdownActiveIdx);
  });
}

async function refreshSearchDropdown() {
  const val = searchInput.value.trim();
  const req = ++suggestReqSeq;
  if (!val) {
    const hist = (await loadMergedHistory(false)).slice(0, 8);
    if (req !== suggestReqSeq || document.activeElement !== searchInput) return;
    renderSearchDropdown('Recent searches', hist);
    return;
  }

  const lower = val.toLowerCase();
  const localMatches: SearchSuggestion[] = getLocalSearchHistory()
    .filter((q) => q.toLowerCase().includes(lower))
    .slice(0, 4)
    .map((query) => ({ query, isHistory: true, feedbackToken: '' }));

  try {
    const res = currentPlayback.isReady
      ? await api.getSearchSuggestions(val)
      : { suggestions: [] };
    if (req !== suggestReqSeq || document.activeElement !== searchInput) return;
    const combined: SearchSuggestion[] = [];
    const seen = new Set<string>();
    for (const item of [...localMatches, ...(res.suggestions || [])]) {
      const k = item.query.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      combined.push(item);
    }
    renderSearchDropdown('Suggestions', combined.slice(0, 9));
  } catch (_) {
    if (req !== suggestReqSeq || document.activeElement !== searchInput) return;
    renderSearchDropdown('Recent searches', localMatches);
  }
}

// Sidebar & Topbar Events
document.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const r = btn.dataset.route as RouteEntry['kind'];
    if (r === 'search') {
      navigateTo({ kind: 'search', query: '' });
    } else if (r) {
      navigateTo({ kind: r });
    }
  });
});

btnHistBack.addEventListener('click', () => {
  goBack();
});

btnHistFwd.addEventListener('click', () => {
  goForward();
});

// Support mouse Back/Forward side buttons (XBUTTON1 = 3, XBUTTON2 = 4).
['mousedown', 'auxclick'].forEach((evt) => {
  window.addEventListener(
    evt,
    (e) => {
      const me = e as MouseEvent;
      if (me.button === 3 || me.button === 4) {
        me.preventDefault();
      }
    },
    { capture: true }
  );
});
window.addEventListener(
  'mouseup',
  (e) => {
    if (e.button === 3) {
      e.preventDefault();
      goBack();
    } else if (e.button === 4) {
      e.preventDefault();
      goForward();
    }
  },
  { capture: true }
);

['mousedown', 'pointerdown'].forEach((evt) => {
  searchWrap.addEventListener(evt, (e) => e.stopPropagation());
});
searchForm.addEventListener('click', () => searchInput.focus());
searchInput.addEventListener('focus', () => {
  void refreshSearchDropdown();
});
searchInput.addEventListener('input', () => {
  if (suggestDebounceTimer !== null) window.clearTimeout(suggestDebounceTimer);
  suggestDebounceTimer = window.setTimeout(() => {
    suggestDebounceTimer = null;
    void refreshSearchDropdown();
  }, 160);
});
searchInput.addEventListener('keydown', (e) => {
  if (searchDropdown.classList.contains('hidden') || dropdownItems.length === 0) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    dropdownActiveIdx = (dropdownActiveIdx + 1) % dropdownItems.length;
    updateDropdownHighlight();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    dropdownActiveIdx = dropdownActiveIdx <= 0 ? dropdownItems.length - 1 : dropdownActiveIdx - 1;
    updateDropdownHighlight();
  } else if (e.key === 'Enter' && dropdownActiveIdx >= 0) {
    e.preventDefault();
    const chosen = dropdownItems[dropdownActiveIdx];
    if (chosen) executeSearch(chosen.query);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeSearchDropdown();
  }
});
searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (q) executeSearch(q);
});

el('btn-refresh-playlists').addEventListener('click', () => void loadSidebarPlaylists());
sidebarPlaylists
  .querySelector<HTMLButtonElement>('[data-browse="FEmusic_liked_videos"]')
  ?.addEventListener('click', () =>
    navigateTo({ kind: 'browse', browseId: 'FEmusic_liked_videos', title: 'Liked Music' })
  );

// Draggable splitter between sidebar rail and main workspace
(() => {
  const resizer = el<HTMLDivElement>('sidebar-resizer');
  const MIN_W = 180;
  const MAX_W = 460;
  const DEFAULT_W = 260;
  const applyWidth = (w: number, save = false) => {
    const clamped = Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
    document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
    if (save) {
      try {
        localStorage.setItem('ytm_sidebar_width', String(clamped));
      } catch (_) {}
    }
  };
  try {
    const saved = Number(localStorage.getItem('ytm_sidebar_width'));
    if (Number.isFinite(saved) && saved >= MIN_W && saved <= MAX_W) {
      applyWidth(saved);
    }
  } catch (_) {}

  let dragging = false;
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    resizer.classList.add('dragging');
    resizer.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  resizer.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    applyWidth(e.clientX, false);
  });
  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove('dragging');
    try {
      resizer.releasePointerCapture(e.pointerId);
    } catch (_) {}
    applyWidth(e.clientX, true);
  };
  resizer.addEventListener('pointerup', endDrag);
  resizer.addEventListener('pointercancel', endDrag);
  resizer.addEventListener('dblclick', () => applyWidth(DEFAULT_W, true));
})();
el('btn-sidebar-account').addEventListener('click', () => {
  void api.navAction(currentPlayback.isSignedIn ? 'switch_account' : 'signin');
});
el('btn-open-web').addEventListener('click', () => void api.navAction('open_web'));
el('btn-auth-back').addEventListener('click', () => void api.navAction('close_web'));
el('btn-auth-done').addEventListener('click', () => {
  void api.navAction('close_web');
  void renderCurrentRoute();
  void loadSidebarPlaylists();
});

el('btn-mini').addEventListener('click', () => void api.toggleMiniPlayer());
btnPin.addEventListener('click', () => void api.toggleAlwaysOnTop());
el('btn-settings').addEventListener('click', () => void api.toggleSettings());

document.querySelectorAll<HTMLButtonElement>('[data-win]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.win as 'minimize' | 'maximize' | 'close';
    if (act) void api.windowAction(act);
  });
});

function toggleMuteAction() {
  const nextMuted = !currentPlayback.isMuted;
  volLockUntil = Date.now() + 600;
  currentPlayback.isMuted = nextMuted;
  if (!nextMuted && currentPlayback.volume <= 0) {
    currentPlayback.volume = 0.05;
    syncVolumeUi(currentPlayback.volume, false);
    void api.setVolume(currentPlayback.volume, false);
    return;
  }
  syncVolumeUi(currentPlayback.volume, nextMuted);
  void api.setVolume(undefined, nextMuted);
}

function applyVolumeFraction(nextVol: number) {
  const clamped = Math.round(Math.max(0, Math.min(1, nextVol)) * 200) / 200;
  volLockUntil = Date.now() + 600;
  currentPlayback.volume = clamped;
  currentPlayback.isMuted = clamped === 0;
  syncVolumeUi(clamped, clamped === 0);
  void api.setVolume(clamped, clamped === 0);
}

function seekByDelta(deltaSec: number) {
  if (currentPlayback.duration <= 0) return;
  const target = Math.min(
    Math.max(0, currentPlayback.currentTime + deltaSec),
    Math.max(0, currentPlayback.duration - 0.5)
  );
  void api.seekTo(target);
}

// Bottom Player Bar Events
el('pb-open-stage').addEventListener('click', () => navigateTo({ kind: 'stage' }));
pbArtist.addEventListener('click', () => {
  if (!currentPlayback.artist) return;
  openArtistTarget(currentPlayback.artist, currentPlayback.artistBrowseId);
});
pbSleep.addEventListener('click', (e) => {
  e.stopPropagation();
  openSleepMenu();
});
pbLyricsBtn.addEventListener('click', () => {
  if (currentRoute().kind === 'stage') {
    if (stageTab === 'lyrics' && historyIndex > 0) {
      goBack();
      return;
    }
    stageTab = 'lyrics';
    updateNavUI();
    void renderCurrentRoute();
    return;
  }
  stageTab = 'lyrics';
  navigateTo({ kind: 'stage' });
});
pbQueueBtn.addEventListener('click', () => {
  if (currentRoute().kind === 'stage') {
    if (stageTab === 'queue' && historyIndex > 0) {
      goBack();
      return;
    }
    stageTab = 'queue';
    updateNavUI();
    void renderCurrentRoute();
    return;
  }
  stageTab = 'queue';
  navigateTo({ kind: 'stage' });
});
pbRailBtn.addEventListener('click', () => {
  if (currentRoute().kind === 'stage') return;
  railUserCollapsed = !railUserCollapsed;
  renderNowPlayingRail();
});
npRailCollapse.addEventListener('click', () => {
  railUserCollapsed = true;
  renderNowPlayingRail();
});
npRailCover.addEventListener('error', () => {
  npRailCover.classList.add('hidden');
  npRailCoverFallback.classList.remove('hidden');
});
pbArt.addEventListener('error', () => {
  pbArt.classList.add('hidden');
  pbArtPlaceholder.classList.remove('hidden');
});
miniArt.addEventListener('error', () => {
  miniArt.classList.add('hidden');
  miniArtFallback.classList.remove('hidden');
});
sidebarAvatar.addEventListener('error', () => {
  sidebarAvatar.classList.add('hidden');
  sidebarAvatarPlaceholder.classList.remove('hidden');
  sidebarAvatarPlaceholder.textContent = currentPlayback.isSignedIn ? '✓' : 'G';
});
npRailExpand.addEventListener('click', () => navigateTo({ kind: 'stage' }));
npRailCoverBtn.addEventListener('click', () => navigateTo({ kind: 'stage' }));
npRailTitle.addEventListener('click', () => navigateTo({ kind: 'stage' }));
npRailArtist.addEventListener('click', () => {
  if (!currentPlayback.artist) return;
  openArtistTarget(currentPlayback.artist, currentPlayback.artistBrowseId);
});
npRailLike.addEventListener('click', () => void api.playerAction('like'));
npRailAdd.addEventListener('click', () => {
  if (!currentPlayback.videoId) return;
  openAddToPlaylistModal({
    videoId: currentPlayback.videoId,
    title: currentPlayback.title || 'Current track',
    artist: currentPlayback.artist,
    thumbnail: currentPlayback.artwork,
  });
});
npRailLyrics.addEventListener('click', () => {
  stageTab = 'lyrics';
  navigateTo({ kind: 'stage' });
});
npRailQueueOpen.addEventListener('click', () => {
  stageTab = 'queue';
  navigateTo({ kind: 'stage' });
});
pbLike.addEventListener('click', () => void api.playerAction('like'));
pbAddPlaylist.addEventListener('click', () => {
  if (!currentPlayback.videoId) return;
  openAddToPlaylistModal({
    videoId: currentPlayback.videoId,
    title: currentPlayback.title || 'Current track',
    artist: currentPlayback.artist,
    thumbnail: currentPlayback.artwork,
  });
});
document.querySelector('.pb-left')?.addEventListener('contextmenu', (e) => {
  if (!currentPlayback.videoId) return;
  const me = e as MouseEvent;
  me.preventDefault();
  me.stopPropagation();
  openItemContextMenu(
    me.clientX,
    me.clientY,
    {
      kind: 'song',
      title: currentPlayback.title || 'Current track',
      subtitle: currentPlayback.artist,
      thumbnail: currentPlayback.artwork,
      videoId: currentPlayback.videoId,
      playlistId: currentPlayback.playlistId,
      browseId: '',
      params: '',
      artistBrowseId: currentPlayback.artistBrowseId,
      artistName: currentPlayback.artist,
      albumBrowseId: currentPlayback.albumBrowseId,
      albumTitle: currentPlayback.albumTitle,
    },
    currentPlayback.playlistId
  );
});
pbShuffle.addEventListener('click', triggerShuffleAction);
el('pb-prev').addEventListener('click', () => void api.playerAction('prev'));
el('pb-play').addEventListener('click', () => void api.playerAction('play_pause'));
el('pb-next').addEventListener('click', () => void api.playerAction('next'));
pbRepeat.addEventListener('click', cycleRepeatAction);

function attachSeekScrubber(
  wrapEl: HTMLElement,
  onPreview: (ratio: number, sec: number, clientX: number, rect: DOMRect) => void,
  onLeave: () => void
) {
  let activeDrag = false;
  let lastRatio = 0;

  const ratioFromClientX = (clientX: number) => {
    const rect = wrapEl.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0;
    return { ratio, rect };
  };

  wrapEl.addEventListener('pointermove', (e) => {
    if (currentPlayback.duration <= 0) {
      onLeave();
      return;
    }
    const { ratio, rect } = ratioFromClientX(e.clientX);
    onPreview(ratio, ratio * currentPlayback.duration, e.clientX, rect);
  });

  wrapEl.addEventListener('pointerleave', () => {
    if (!activeDrag) onLeave();
  });

  wrapEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || currentPlayback.duration <= 0) return;
    e.preventDefault();
    activeDrag = true;
    seekDragging = true;
    wrapEl.classList.add('scrubbing');

    const applyMove = (clientX: number) => {
      const { ratio, rect } = ratioFromClientX(clientX);
      lastRatio = ratio;
      const previewSec = ratio * currentPlayback.duration;
      const pct = `${ratio * 100}%`;
      pbSeekFill.style.width = pct;
      pbCur.textContent = formatTime(previewSec);
      miniProgressFill.style.width = pct;
      miniTime.textContent = `${formatTime(previewSec)} / ${formatTime(currentPlayback.duration)}`;
      onPreview(ratio, previewSec, clientX, rect);
    };

    applyMove(e.clientX);

    const onMove = (me: PointerEvent) => applyMove(me.clientX);
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      activeDrag = false;
      seekDragging = false;
      wrapEl.classList.remove('scrubbing');
      onLeave();
      if (commit && currentPlayback.duration > 0) {
        const targetSec = lastRatio * currentPlayback.duration;
        seekLockUntil = Date.now() + 700;
        currentPlayback.currentTime = targetSec;
        void api.seekTo(targetSec);
      }
    };
    const onUp = (ue: PointerEvent) => {
      applyMove(ue.clientX);
      finish(true);
    };
    const onCancel = () => finish(false);

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
  });
}

attachSeekScrubber(
  pbSeekWrap,
  (_ratio, sec, clientX, rect) => {
    pbSeekTooltip.textContent = formatTime(sec);
    const relX = Math.max(18, Math.min(Math.max(18, rect.width - 18), clientX - rect.left));
    pbSeekTooltip.style.left = `${relX}px`;
    pbSeekTooltip.classList.remove('hidden');
  },
  () => {
    pbSeekTooltip.classList.add('hidden');
  }
);
attachSeekScrubber(miniProgressHit, () => {}, () => {});

pbMute.addEventListener('click', toggleMuteAction);
// Don't let playback updates move the thumb while the user drags or adjusts it.
pbVolSlider.addEventListener('pointerdown', () => (volDragging = true));
const endVolDrag = () => (volDragging = false);
window.addEventListener('pointerup', endVolDrag);
window.addEventListener('pointercancel', endVolDrag);
pbVolSlider.addEventListener('change', endVolDrag);
pbVolSlider.addEventListener('input', () => {
  applyVolumeFraction(Number(pbVolSlider.value) / 100);
});

const onVolumeWheel = (e: WheelEvent) => {
  e.preventDefault();
  const dir = e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
  if (dir === 0) return;
  const cur = currentPlayback.isMuted ? 0 : currentPlayback.volume;
  const step = e.shiftKey || cur < 0.05 || (cur === 0.05 && dir < 0) ? 0.005 : cur < 0.2 ? 0.01 : 0.02;
  applyVolumeFraction(cur + dir * step);
};
pbVolSlider.addEventListener('wheel', onVolumeWheel, { passive: false });
pbMute.addEventListener('wheel', onVolumeWheel, { passive: false });
pbVolLabel.addEventListener('wheel', onVolumeWheel, { passive: false });

// Settings Events
el('btn-settings-back').addEventListener('click', () => void api.setViewMode('normal'));
el('btn-settings-signin').addEventListener('click', () => void api.navAction('signin'));
el('btn-settings-switch').addEventListener('click', () => void api.navAction('switch_account'));
el('btn-settings-web').addEventListener('click', () => void api.navAction('open_web'));
el('btn-quit').addEventListener('click', () => void api.windowAction('quit'));
toggleTray.addEventListener('change', () =>
  void api.updateSettings({ closeToTray: toggleTray.checked })
);
togglePauseTray.addEventListener('change', () =>
  void api.updateSettings({ pauseOnTrayClose: togglePauseTray.checked })
);
toggleAds.addEventListener('change', () =>
  void api.updateSettings({ minimizeAds: toggleAds.checked })
);
toggleAot.addEventListener('change', () => void api.toggleAlwaysOnTop());

// Mini-Player Events
el('mini-pin').addEventListener('click', () => void api.toggleAlwaysOnTop());
el('mini-expand').addEventListener('click', () => void api.toggleMiniPlayer());
el('mini-close').addEventListener('click', () => void api.windowAction('close'));
el('mini-like').addEventListener('click', () => void api.playerAction('like'));
miniShuffle.addEventListener('click', triggerShuffleAction);
el('mini-prev').addEventListener('click', () => void api.playerAction('prev'));
el('mini-play').addEventListener('click', () => void api.playerAction('play_pause'));
el('mini-next').addEventListener('click', () => void api.playerAction('next'));
miniRepeat.addEventListener('click', cycleRepeatAction);

window.setInterval(() => {
  if (sleepState.mode === 'timed') {
    if (Date.now() >= sleepState.endsAt) {
      finishSleepTimer();
    } else {
      renderSleepUi();
    }
  }
}, 1000);

// Dismiss floating menus cleanly
window.addEventListener('pointerdown', (e) => {
  const target = e.target as Node | null;
  if (target && !contextMenu.contains(target)) closeContextMenu();
  if (target && !sleepMenu.contains(target) && !pbSleep.contains(target)) closeSleepMenu();
  if (target && !searchWrap.contains(target)) closeSearchDropdown();
});
window.addEventListener('blur', () => {
  closeContextMenu();
  closeSleepMenu();
  closeSearchDropdown();
});
mainStage.addEventListener('scroll', () => {
  closeContextMenu();
  closeSleepMenu();
});

// Global app keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!contextMenu.classList.contains('hidden')) {
      closeContextMenu();
      return;
    }
    if (!sleepMenu.classList.contains('hidden')) {
      closeSleepMenu();
      return;
    }
    if (!searchDropdown.classList.contains('hidden')) {
      closeSearchDropdown();
      return;
    }
    if (!playlistModal.classList.contains('hidden')) {
      closePlaylistModal();
      return;
    }
    if (!addSongsModal.classList.contains('hidden')) {
      closeAddSongsModal();
      return;
    }
  }
  const activeTag = document.activeElement?.tagName;
  const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

  if (e.key === 'BrowserBack') {
    e.preventDefault();
    goBack();
    return;
  }
  if (e.key === 'BrowserForward') {
    e.preventDefault();
    goForward();
    return;
  }
  if (!typing && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goBack();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goForward();
      return;
    }
  }

  if (e.ctrlKey && !e.shiftKey && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'k') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    } else if (k === 'm') {
      e.preventDefault();
      void api.toggleMiniPlayer();
    }
  } else if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
    if (e.code === 'Space') {
      e.preventDefault();
      void api.playerAction('play_pause');
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekByDelta(-10);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekByDelta(10);
    } else if (e.code === 'KeyM') {
      e.preventDefault();
      toggleMuteAction();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      cycleRepeatAction();
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      triggerShuffleAction();
    }
  }
});

async function init() {
  await initRpcBridge();
  await listenRelay<ShellState>('shell-state', renderShellState);
  await listenRelay<PlaybackState>('playback-updated', renderPlayback);

  renderSidebarPlaylists();
  updateNavUI();
  renderSkeleton('Listen Now', 'Connecting to YouTube Music...');

  // renderPlayback sees the not-ready -> ready transition here and loads Home and
  // the sidebar playlists if ytm is already up.
  renderShellState(await api.getShellState());
}

init().catch((err) => console.error('App init failed:', err));
