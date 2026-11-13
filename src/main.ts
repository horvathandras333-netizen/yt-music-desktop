import './styles.css';
import { api, initRpcBridge, listenRelay } from './api';
import type {
  BrowseResponse,
  MediaItem,
  MediaShelf,
  NextResponse,
  PlaybackState,
  RouteEntry,
  ShellState,
} from './types';

const el = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;

const appRoot = el<HTMLDivElement>('app');
const ambientBg = el<HTMLDivElement>('ambient-bg');
const mainStage = el<HTMLElement>('main-stage');
const sidebarPlaylists = el<HTMLDivElement>('sidebar-playlists');
const sidebarAvatar = el<HTMLImageElement>('sidebar-avatar');
const sidebarAvatarPlaceholder = el<HTMLDivElement>('sidebar-avatar-placeholder');
const sidebarAccountTitle = el<HTMLDivElement>('sidebar-account-title');
const sidebarAccountSub = el<HTMLDivElement>('sidebar-account-sub');

const btnHistBack = el<HTMLButtonElement>('btn-hist-back');
const btnHistFwd = el<HTMLButtonElement>('btn-hist-fwd');
const searchForm = el<HTMLFormElement>('search-form');
const searchInput = el<HTMLInputElement>('search-input');
const btnPin = el<HTMLButtonElement>('btn-pin');

const pbArt = el<HTMLImageElement>('pb-art');
const pbArtPlaceholder = el<HTMLDivElement>('pb-art-placeholder');
const pbTitle = el<HTMLDivElement>('pb-title');
const pbArtist = el<HTMLDivElement>('pb-artist');
const pbLike = el<HTMLButtonElement>('pb-like');
const pbPlayIcon = el<SVGSVGElement>('pb-play-icon');
const pbRepeat = el<HTMLButtonElement>('pb-repeat');
const pbCur = el<HTMLSpanElement>('pb-cur');
const pbDur = el<HTMLSpanElement>('pb-dur');
const pbSeekWrap = el<HTMLDivElement>('pb-seek-wrap');
const pbSeekFill = el<HTMLDivElement>('pb-seek-fill');
const pbMute = el<HTMLButtonElement>('pb-mute');
const pbVolSlider = el<HTMLInputElement>('pb-vol-slider');

const settingsAuthStatus = el<HTMLDivElement>('settings-auth-status');
const toggleTray = el<HTMLInputElement>('toggle-tray');
const toggleAot = el<HTMLInputElement>('toggle-aot');
const toggleAds = el<HTMLInputElement>('toggle-ads');

const miniBackdrop = el<HTMLDivElement>('mini-backdrop');
const miniArt = el<HTMLImageElement>('mini-art');
const miniArtFallback = el<HTMLDivElement>('mini-art-fallback');
const miniTitle = el<HTMLDivElement>('mini-title');
const miniArtist = el<HTMLDivElement>('mini-artist');
const miniPlayIcon = el<SVGSVGElement>('mini-play-icon');
const miniLike = el<HTMLButtonElement>('mini-like');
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
let renderSeq = 0;
let volDragging = false;
let lastBrowse: { key: string; res: BrowseResponse } | null = null;
let reuseBrowseOnce = false;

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

/** Ask Google's image CDN for a larger square so song art stays sharp in grid cards. */
function largeThumb(url: string): string {
  return url.replace(/=w\d+-h\d+/, '=w400-h400');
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
}

function navigateTo(entry: RouteEntry) {
  historyStack.splice(historyIndex + 1);
  historyStack.push(entry);
  historyIndex = historyStack.length - 1;
  updateNavUI();
  void renderCurrentRoute();
}

function openItem(item: MediaItem, fallbackPlaylistId = '') {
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

function buildMediaCard(item: MediaItem, fallbackPlaylistId = ''): HTMLButtonElement {
  const card = makeEl('button', `media-card ${item.kind === 'artist' ? 'artist' : ''}`);
  const isSong = item.kind === 'song' && Boolean(item.videoId);
  if (isSong) card.dataset.videoId = item.videoId;
  const wrap = makeEl('div', 'card-thumb-wrap');
  if (item.thumbnail) {
    const img = makeEl('img', 'card-thumb');
    img.src = isSong ? largeThumb(item.thumbnail) : item.thumbnail;
    img.loading = 'lazy';
    img.alt = '';
    wrap.append(img);
  }

  if (item.videoId || item.playlistId) {
    const fab = makeEl('span', 'card-play-fab');
    fab.innerHTML = '<svg viewBox="0 0 16 16"><polygon points="4.5,3 4.5,13 13,8" fill="currentColor"/></svg>';
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId);
    });
    wrap.append(fab);
  }
  if (isSong) wrap.append(buildEq('card-eq'));

  card.append(
    wrap,
    makeEl('div', 'card-title', item.title),
    makeEl('div', 'card-sub', item.subtitle || item.kind)
  );
  card.addEventListener('click', () => openItem(item, fallbackPlaylistId));
  return card;
}

function buildTrackRow(item: MediaItem, idx: number, fallbackPlaylistId = ''): HTMLButtonElement {
  const row = makeEl('button', 'track-row');
  if (item.videoId) row.dataset.videoId = item.videoId;

  const idxEl = makeEl('span', 'track-idx');
  idxEl.append(makeEl('span', 'idx-num', String(idx + 1)), buildEq());
  const thumb = makeEl('img', 'track-thumb');
  if (item.thumbnail) thumb.src = item.thumbnail;
  thumb.loading = 'lazy';
  thumb.alt = '';

  const info = makeEl('div', 'track-info');
  info.append(
    makeEl('div', 'track-title', item.title),
    makeEl('div', 'track-sub', item.subtitle)
  );
  const dur = makeEl('span', 'track-dur', item.duration || '');
  row.append(idxEl, thumb, info, dur);

  row.addEventListener('click', () => {
    if (item.videoId) {
      void api.playMedia(item.videoId, item.playlistId || fallbackPlaylistId);
    } else {
      openItem(item);
    }
  });
  return row;
}

function renderShelves(
  container: HTMLElement,
  shelves: MediaShelf[],
  fallbackPlaylistId = '',
  trackLayout: TrackLayout = 'list'
) {
  for (const shelf of shelves) {
    const sec = makeEl('section', 'shelf');
    const head = makeEl('div', 'shelf-head');
    head.append(makeEl('h2', 'shelf-title', shelf.title));
    sec.append(head);

    if (shelf.layout === 'list' && trackLayout === 'list') {
      const list = makeEl('div', 'track-list');
      shelf.items.forEach((item, i) => list.append(buildTrackRow(item, i, fallbackPlaylistId)));
      sec.append(list);
    } else {
      const grid = makeEl('div', 'card-grid');
      shelf.items.forEach((item) => grid.append(buildMediaCard(item, fallbackPlaylistId)));
      sec.append(grid);
    }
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

    if (res.shelves.length === 0) {
      const empty = makeEl('div', 'empty-state', 'No shelves returned yet. Try signing in or reloading.');
      mainStage.append(empty);
    } else {
      renderShelves(mainStage, res.shelves);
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
      renderShelves(mainStage, res.shelves);
    }
  } catch (err) {
    if (seq !== renderSeq) return;
    renderErrorState('Library', String(err), () => void renderCurrentRoute());
  }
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

    if (res.meta && res.meta.title) {
      const hero = makeEl('div', 'hero-spotlight');
      if (res.meta.thumbnail) {
        const art = makeEl('img', 'hero-art');
        art.src = res.meta.thumbnail;
        art.alt = '';
        hero.append(art);
      }
      const copy = makeEl('div', 'hero-copy');
      copy.append(
        makeEl('div', 'hero-eyebrow', 'Collection'),
        makeEl('div', 'hero-title', res.meta.title),
        makeEl('div', 'hero-sub', res.meta.subtitle || res.meta.description || '')
      );
      if (playId || listId) {
        const actions = makeEl('div', 'hero-actions');
        const playBtn = makeEl('button', 'fluent-btn primary', 'Play All');
        playBtn.addEventListener('click', () => void api.playMedia(playId, listId));
        actions.append(playBtn);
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
      if (playId || listId) {
        const playBtn = makeEl('button', 'fluent-btn primary', 'Play All');
        playBtn.addEventListener('click', () => void api.playMedia(playId, listId));
        hdr.append(playBtn);
      }
      mainStage.append(hdr);
    }

    if (res.shelves.length === 0) {
      mainStage.append(makeEl('div', 'empty-state', 'No items found.'));
    } else {
      if (res.shelves.some((s) => s.layout === 'list')) {
        const toolbar = makeEl('div', 'browse-toolbar');
        toolbar.append(
          buildViewToggle(() => {
            reuseBrowseOnce = true;
            void renderCurrentRoute();
          })
        );
        mainStage.append(toolbar);
      }
      renderShelves(mainStage, res.shelves, listId, browseView);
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

async function renderSearch(route: RouteEntry, seq: number) {
  const q = route.query || '';
  if (!q) {
    mainStage.replaceChildren(makeEl('div', 'empty-state', 'Type a song, artist, or album above.'));
    return;
  }
  renderSkeleton(`Search: "${q}"`, 'Searching YouTube Music...');
  try {
    const res = await api.search(q, route.params || '');
    if (seq !== renderSeq) return;
    mainStage.replaceChildren();

    const hdr = makeEl('div', 'view-header');
    const left = makeEl('div');
    left.append(
      makeEl('h1', 'view-title', `Results for "${q}"`),
      makeEl('p', 'view-sub', 'Click any track to play immediately')
    );
    hdr.append(left);
    mainStage.append(hdr);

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

async function renderNowPlayingStage(seq: number) {
  mainStage.replaceChildren();
  const wrap = makeEl('div', 'stage-view');

  const artCard = makeEl('div', 'stage-artwork-card');
  const cover = makeEl('img', 'stage-cover');
  if (currentPlayback.artwork) cover.src = currentPlayback.artwork;
  cover.alt = '';
  artCard.append(
    cover,
    makeEl('div', 'stage-song', currentPlayback.title || 'Nothing playing'),
    makeEl('div', 'stage-artist', currentPlayback.artist || 'Pick a track to start listening')
  );

  const panel = makeEl('div', 'stage-panel');
  const tabs = makeEl('div', 'pivot-tabs');
  const qTab = makeEl('button', `pivot-tab ${stageTab === 'queue' ? 'active' : ''}`, 'Up Next');
  const lTab = makeEl('button', `pivot-tab ${stageTab === 'lyrics' ? 'active' : ''}`, 'Lyrics');
  qTab.addEventListener('click', () => {
    stageTab = 'queue';
    void renderCurrentRoute();
  });
  lTab.addEventListener('click', () => {
    stageTab = 'lyrics';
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
    }
    if (seq !== renderSeq) return;
    panelBody.replaceChildren();

    if (stageTab === 'queue') {
      const list = makeEl('div', 'track-list');
      if (cachedNext.tracks.length === 0) {
        panelBody.append(makeEl('div', 'empty-state', 'Queue is empty.'));
      } else {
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
          };
          const row = buildTrackRow(item, i, currentPlayback.playlistId);
          if (tr.selected) row.classList.add('playing');
          list.append(row);
        });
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

function buildSidebarPlaylist(
  badge: HTMLElement,
  title: string,
  subtitle: string,
  browseId: string,
  playlistId: string
): HTMLButtonElement {
  const btn = makeEl('button', 'playlist-item');
  btn.title = title;
  btn.dataset.browse = browseId;
  if (playlistId) btn.dataset.playlistId = playlistId;
  const text = makeEl('span', 'pl-text');
  text.append(makeEl('span', 'pl-name', title));
  if (subtitle) text.append(makeEl('span', 'pl-sub', subtitle));
  btn.append(badge, text, buildEq('pl-eq'));
  return btn;
}

async function loadSidebarPlaylists() {
  try {
    const res = await api.fetchLibraryPlaylists();
    const items = res.shelves.flatMap((s) => s.items).filter((i) => i.browseId);

    sidebarPlaylists.replaceChildren();
    const likedBtn = buildSidebarPlaylist(
      makeEl('span', 'pl-badge liked', '♥'),
      'Liked Music',
      'Auto playlist',
      'FEmusic_liked_videos',
      'LM'
    );
    likedBtn.addEventListener('click', () =>
      navigateTo({ kind: 'browse', browseId: 'FEmusic_liked_videos', title: 'Liked Music' })
    );
    sidebarPlaylists.append(likedBtn);

    for (const pl of items.slice(0, 30)) {
      if (pl.browseId === 'VLLM' || pl.browseId === 'FEmusic_liked_videos') continue;
      const badge = makeEl('span', 'pl-badge');
      if (pl.thumbnail) {
        const img = makeEl('img');
        img.src = pl.thumbnail;
        img.alt = '';
        img.loading = 'lazy';
        badge.append(img);
      } else {
        badge.textContent = '♪';
      }
      const btn = buildSidebarPlaylist(
        badge,
        pl.title,
        pl.subtitle,
        pl.browseId,
        pl.browseId.startsWith('VL') ? pl.browseId.slice(2) : ''
      );
      btn.addEventListener('click', () =>
        navigateTo({ kind: 'browse', browseId: pl.browseId, params: pl.params, title: pl.title })
      );
      sidebarPlaylists.append(btn);
    }
    updateNavUI();
    refreshPlayingMarks();
  } catch (_) {
    // Retry on next auth/refresh
  }
}

function renderPlayback(pb: PlaybackState) {
  const prevReady = currentPlayback.isReady;
  const prevSignedIn = currentPlayback.isSignedIn;
  const prevVideo = currentPlayback.videoId;
  const marksChanged =
    pb.videoId !== prevVideo ||
    pb.playlistId !== currentPlayback.playlistId ||
    pb.isPlaying !== currentPlayback.isPlaying;
  currentPlayback = pb;
  if (marksChanged) refreshPlayingMarks();

  // Dynamic ambient artwork tint (JSON.stringify quotes and escapes the URL for CSS)
  if (pb.artwork) {
    ambientBg.style.backgroundImage = `url(${JSON.stringify(pb.artwork)})`;
    ambientBg.style.opacity = '0.52';
  } else {
    ambientBg.style.backgroundImage = '';
    ambientBg.style.opacity = '0.38';
  }

  // Account card
  if (pb.isSignedIn) {
    sidebarAccountTitle.textContent = 'Google Account';
    sidebarAccountSub.textContent = 'Signed in • Switch';
    if (pb.avatarUrl) {
      sidebarAvatar.src = pb.avatarUrl;
      sidebarAvatar.classList.remove('hidden');
      sidebarAvatarPlaceholder.classList.add('hidden');
    } else {
      sidebarAvatar.classList.add('hidden');
      sidebarAvatarPlaceholder.classList.remove('hidden');
      sidebarAvatarPlaceholder.textContent = '✓';
    }
    settingsAuthStatus.textContent = 'Signed in with Google Account';
  } else {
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
  if (pb.artwork) {
    pbArt.src = pb.artwork;
    pbArt.classList.remove('hidden');
    pbArtPlaceholder.classList.add('hidden');
  } else {
    pbArt.classList.add('hidden');
    pbArtPlaceholder.classList.remove('hidden');
  }
  pbPlayIcon.innerHTML = playSvg(pb.isPlaying);
  pbLike.classList.toggle('active', pb.isLiked);
  pbRepeat.classList.toggle('active', pb.repeat !== 'off');
  pbMute.classList.toggle('active', pb.isMuted);
  if (!volDragging) pbVolSlider.value = String(pb.isMuted ? 0 : Math.round(pb.volume * 100));

  const pct = pb.duration > 0 ? Math.min(100, Math.max(0, (pb.currentTime / pb.duration) * 100)) : 0;
  pbSeekFill.style.width = `${pct}%`;
  pbCur.textContent = formatTime(pb.currentTime);
  pbDur.textContent = formatTime(pb.duration);

  // Mini-player
  miniTitle.textContent = pb.title || 'Nothing playing';
  miniArtist.textContent = pb.artist || 'Pick a track to listen';
  if (pb.artwork) {
    miniArt.src = pb.artwork;
    miniArt.classList.remove('hidden');
    miniArtFallback.classList.add('hidden');
    miniBackdrop.style.backgroundImage = `url(${JSON.stringify(pb.artwork)})`;
  } else {
    miniArt.classList.add('hidden');
    miniArtFallback.classList.remove('hidden');
    miniBackdrop.style.backgroundImage = '';
  }
  miniLike.classList.toggle('liked', pb.isLiked);
  miniPlayIcon.innerHTML = playSvg(pb.isPlaying);
  miniProgressFill.style.width = `${pct}%`;
  miniTime.textContent = `${formatTime(pb.currentTime)} / ${formatTime(pb.duration)}`;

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
}

function renderShellState(state: ShellState) {
  appRoot.dataset.mode = state.mode;
  btnPin.classList.toggle('active', state.alwaysOnTop);
  miniPin.classList.toggle('active', state.alwaysOnTop);
  toggleTray.checked = state.closeToTray;
  toggleAot.checked = state.alwaysOnTop;
  toggleAds.checked = state.minimizeAds;
  renderPlayback(state.playback);
}

// Sidebar & Topbar Events
document.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const r = btn.dataset.route as RouteEntry['kind'];
    if (r) navigateTo({ kind: r });
  });
});

btnHistBack.addEventListener('click', () => {
  if (historyIndex > 0) {
    historyIndex--;
    updateNavUI();
    void renderCurrentRoute();
  }
});

btnHistFwd.addEventListener('click', () => {
  if (historyIndex < historyStack.length - 1) {
    historyIndex++;
    updateNavUI();
    void renderCurrentRoute();
  }
});

searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (q) navigateTo({ kind: 'search', query: q });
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

// Bottom Player Bar Events
el('pb-open-stage').addEventListener('click', () => navigateTo({ kind: 'stage' }));
el('pb-queue-btn').addEventListener('click', () => {
  stageTab = 'queue';
  navigateTo({ kind: 'stage' });
});
pbLike.addEventListener('click', () => void api.playerAction('like'));
el('pb-shuffle').addEventListener('click', () => void api.playerAction('shuffle'));
el('pb-prev').addEventListener('click', () => void api.playerAction('prev'));
el('pb-play').addEventListener('click', () => void api.playerAction('play_pause'));
el('pb-next').addEventListener('click', () => void api.playerAction('next'));
pbRepeat.addEventListener('click', () => void api.playerAction('repeat'));

pbSeekWrap.addEventListener('click', (e) => {
  if (currentPlayback.duration <= 0) return;
  const rect = pbSeekWrap.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  void api.seekTo(ratio * currentPlayback.duration);
});

pbMute.addEventListener('click', () => void api.setVolume(undefined, !currentPlayback.isMuted));
// Don't let playback updates move the thumb while the user drags it.
pbVolSlider.addEventListener('pointerdown', () => (volDragging = true));
const endVolDrag = () => (volDragging = false);
window.addEventListener('pointerup', endVolDrag);
window.addEventListener('pointercancel', endVolDrag);
pbVolSlider.addEventListener('change', endVolDrag);
pbVolSlider.addEventListener('input', () => {
  const val = Number(pbVolSlider.value) / 100;
  void api.setVolume(val, val === 0);
});

// Settings Events
el('btn-settings-back').addEventListener('click', () => void api.setViewMode('normal'));
el('btn-settings-signin').addEventListener('click', () => void api.navAction('signin'));
el('btn-settings-switch').addEventListener('click', () => void api.navAction('switch_account'));
el('btn-settings-web').addEventListener('click', () => void api.navAction('open_web'));
el('btn-quit').addEventListener('click', () => void api.windowAction('quit'));
toggleTray.addEventListener('change', () =>
  void api.updateSettings({ closeToTray: toggleTray.checked })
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
el('mini-prev').addEventListener('click', () => void api.playerAction('prev'));
el('mini-play').addEventListener('click', () => void api.playerAction('play_pause'));
el('mini-next').addEventListener('click', () => void api.playerAction('next'));
miniProgressHit.addEventListener('click', (e) => {
  if (currentPlayback.duration <= 0) return;
  const rect = miniProgressHit.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  void api.seekTo(ratio * currentPlayback.duration);
});

// Global app keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName;
  const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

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
  } else if (e.code === 'Space' && !typing) {
    e.preventDefault();
    void api.playerAction('play_pause');
  }
});

async function init() {
  await initRpcBridge();
  await listenRelay<ShellState>('shell-state', renderShellState);
  await listenRelay<PlaybackState>('playback-updated', renderPlayback);

  updateNavUI();
  renderSkeleton('Listen Now', 'Connecting to YouTube Music...');

  // renderPlayback sees the not-ready -> ready transition here and loads Home and
  // the sidebar playlists if ytm is already up.
  renderShellState(await api.getShellState());
}

init().catch((err) => console.error('App init failed:', err));
