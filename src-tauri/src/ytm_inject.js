(() => {
  if (window.location.hostname !== 'music.youtube.com') return;
  if (window.__ytmDesktopInit) return;
  window.__ytmDesktopInit = true;

  let minimizeAds = true;
  try {
    minimizeAds = localStorage.getItem('ytm_desktop_minimize_ads') !== '0';
  } catch (_) {}

  let adActiveMuted = false;
  let savedMuteBeforeAd = false;
  const VOL_STORAGE_KEY = 'ytm_desktop_volume';
  const MUTE_STORAGE_KEY = 'ytm_desktop_muted';
  let restoredVolumeOnBoot = false;
  let userVolume = 1;
  let userMuted = false;
  try {
    const savedVolRaw = localStorage.getItem(VOL_STORAGE_KEY);
    if (savedVolRaw !== null) {
      const v = Number(savedVolRaw);
      if (Number.isFinite(v)) userVolume = Math.max(0, Math.min(1, v));
    }
    const savedMuteRaw = localStorage.getItem(MUTE_STORAGE_KEY);
    if (savedMuteRaw !== null) {
      userMuted = savedMuteRaw === '1';
    }
  } catch (_) {}

  // Perceptual loudness curve (exponent 2.4): gives fine, whisper-quiet control
  // across the lower third of the slider while keeping 100% at full 1.0 gain.
  function volumeToLinearGain(v) {
    const clamped = Math.max(0, Math.min(1, Number(v) || 0));
    if (clamped <= 0) return 0;
    if (clamped >= 1) return 1;
    return Math.max(0.000001, Math.pow(clamped, 2.4));
  }

  function getTargetGain() {
    if (adActiveMuted || userMuted || userVolume <= 0) return 0;
    return volumeToLinearGain(userVolume);
  }

  function getEffectiveMuted() {
    return Boolean(adActiveMuted || userMuted || userVolume <= 0);
  }

  // Intercept HTMLMediaElement.prototype.volume and .play at document-start so
  // YouTube Music's player can never blast 100% (or linear) audio for a split
  // second when starting a new song before volumechange/playing fires.
  const nativeVolDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const nativeMuteDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted');
  const nativePlay = HTMLMediaElement.prototype.play;

  function setNativeVolume(mediaEl, val) {
    if (!mediaEl) return;
    if (nativeVolDesc && typeof nativeVolDesc.set === 'function') {
      try {
        nativeVolDesc.set.call(mediaEl, val);
        return;
      } catch (_) {}
    }
    try {
      mediaEl.volume = val;
    } catch (_) {}
  }

  function getNativeVolume(mediaEl) {
    if (!mediaEl) return 0;
    if (nativeVolDesc && typeof nativeVolDesc.get === 'function') {
      try {
        return nativeVolDesc.get.call(mediaEl);
      } catch (_) {}
    }
    return mediaEl.volume;
  }

  function setNativeMuted(mediaEl, val) {
    if (!mediaEl) return;
    if (nativeMuteDesc && typeof nativeMuteDesc.set === 'function') {
      try {
        nativeMuteDesc.set.call(mediaEl, Boolean(val));
        return;
      } catch (_) {}
    }
    try {
      mediaEl.muted = Boolean(val);
    } catch (_) {}
  }

  function getNativeMuted(mediaEl) {
    if (!mediaEl) return false;
    if (nativeMuteDesc && typeof nativeMuteDesc.get === 'function') {
      try {
        return Boolean(nativeMuteDesc.get.call(mediaEl));
      } catch (_) {}
    }
    return Boolean(mediaEl.muted);
  }

  if (nativeVolDesc && nativeVolDesc.configurable && typeof nativeVolDesc.set === 'function') {
    try {
      Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
        configurable: true,
        enumerable: nativeVolDesc.enumerable,
        get() {
          return nativeVolDesc.get.call(this);
        },
        set(_requested) {
          nativeVolDesc.set.call(this, getTargetGain());
        },
      });
    } catch (_) {}
  }

  if (typeof nativePlay === 'function') {
    try {
      HTMLMediaElement.prototype.play = function () {
        setNativeMuted(this, getEffectiveMuted());
        setNativeVolume(this, getTargetGain());
        return nativePlay.apply(this, arguments);
      };
    } catch (_) {}
  }

  function enforceVideoGain() {
    const video = document.querySelector('video');
    if (!video) return;
    const effectiveMuted = getEffectiveMuted();
    const targetGain = getTargetGain();
    if (getNativeMuted(video) !== effectiveMuted) {
      setNativeMuted(video, effectiveMuted);
    }
    if (Math.abs(getNativeVolume(video) - targetGain) > 0.00005) {
      setNativeVolume(video, targetGain);
    }
  }

  function applyPlayerVolume(volume, muted) {
    const mp = document.querySelector('#movie_player');

    if (typeof volume === 'number' && Number.isFinite(volume)) {
      const clamped = Math.max(0, Math.min(1, volume));
      userVolume = clamped;
      try {
        localStorage.setItem(VOL_STORAGE_KEY, String(clamped));
      } catch (_) {}
      if (clamped > 0 && muted == null) {
        muted = false;
      }
      if (mp && typeof mp.setVolume === 'function') {
        const pct = clamped <= 0 ? 0 : Math.max(1, Math.round(clamped * 100));
        mp.setVolume(pct);
      }
    }

    if (typeof muted === 'boolean') {
      userMuted = muted;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
      } catch (_) {}
      if (adActiveMuted) {
        savedMuteBeforeAd = muted;
      }
      if (mp && typeof mp.mute === 'function' && typeof mp.unMute === 'function') {
        if (muted || userVolume <= 0) mp.mute();
        else mp.unMute();
      }
    }

    enforceVideoGain();
  }

  function restorePersistedVolume() {
    if (restoredVolumeOnBoot) return;
    const mp = document.querySelector('#movie_player');
    const video = document.querySelector('video');
    if (!mp || typeof mp.setVolume !== 'function' || !video) return;
    restoredVolumeOnBoot = true;
    applyPlayerVolume(userVolume, userMuted);
  }

  window.__ytmSetVolume = (volume, muted) => {
    restoredVolumeOnBoot = true;
    applyPlayerVolume(volume, muted);
    emitPlayback(true);
  };

  let userPaused = false;
  let pendingTrackStartUntil = 0;

  function expectTrackStart(windowMs = 8500) {
    userPaused = false;
    pendingTrackStartUntil = Math.max(pendingTrackStartUntil, Date.now() + windowMs);
  }

  function nudgeVideoPlay() {
    const v = document.querySelector('video');
    if (!v || userPaused || v.ended || !v.paused) return;
    const mp = document.querySelector('#movie_player');
    const mpState = mp && typeof mp.getPlayerState === 'function' ? mp.getPlayerState() : -1;
    if (mp && typeof mp.playVideo === 'function' && mpState !== 1 && mpState !== 3) {
      try {
        mp.playVideo();
      } catch (_) {}
    }
    if (v.readyState >= 1 && v.paused) {
      v.play().catch(() => {});
    }
  }

  function pruneAdsFromObj(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      for (const entry of obj) pruneAdsFromObj(entry);
      return obj;
    }
    delete obj.adPlacements;
    delete obj.playerAds;
    delete obj.adSlots;
    delete obj.adBreakHeartbeatParams;
    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      pruneAdsFromObj(obj.playerResponse);
    }
    return obj;
  }

  function restoreAfterAd() {
    if (!adActiveMuted) return;
    adActiveMuted = false;
    const mp = document.querySelector('#movie_player');
    if (mp && typeof mp.mute === 'function' && typeof mp.unMute === 'function') {
      if (savedMuteBeforeAd) mp.mute();
      else mp.unMute();
    }
    const video = document.querySelector('video');
    if (video) {
      video.muted = savedMuteBeforeAd;
      if (video.playbackRate !== 1) video.playbackRate = 1;
    }
  }

  function isAdShowing() {
    const mp = document.querySelector('#movie_player');
    if (mp && mp.classList.contains('ad-showing')) return true;
    return Boolean(document.querySelector('.ytp-ad-player-overlay, .ytp-ad-module .ytp-ad-text'));
  }

  function handleActiveAd() {
    if (!minimizeAds) {
      restoreAfterAd();
      return false;
    }
    const adShowing = isAdShowing();
    const video = document.querySelector('video');
    if (!adShowing) {
      restoreAfterAd();
      return false;
    }

    if (video) {
      if (!adActiveMuted) {
        savedMuteBeforeAd = Boolean(video.muted);
        adActiveMuted = true;
      }
      if (!video.muted) video.muted = true;
      if (Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 120) {
        if (video.playbackRate < 16) video.playbackRate = 16;
      }
      if (!userPaused && video.paused && !video.ended && video.readyState >= 1) {
        video.play().catch(() => {});
      }
    }

    const skipBtn = document.querySelector(
      '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button-container button'
    );
    if (skipBtn && !skipBtn.disabled && typeof skipBtn.click === 'function') {
      skipBtn.click();
    }
    return true;
  }

  window.__setMinimizeAds = (enabled) => {
    minimizeAds = Boolean(enabled);
    try {
      localStorage.setItem('ytm_desktop_minimize_ads', minimizeAds ? '1' : '0');
    } catch (_) {}
    if (!minimizeAds) {
      restoreAfterAd();
    } else {
      pruneAdsFromObj(window.ytInitialPlayerResponse);
      handleActiveAd();
    }
  };

  // Document-start ad slot pruning & ad-beacon blocking
  const origJsonParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    const res = origJsonParse.call(this, text, reviver);
    if (
      minimizeAds &&
      typeof text === 'string' &&
      (text.indexOf('"adPlacements"') !== -1 ||
        text.indexOf('"playerAds"') !== -1 ||
        text.indexOf('"adSlots"') !== -1)
    ) {
      pruneAdsFromObj(res);
    }
    return res;
  };

  let observedAuth = { syncKey: '', pageId: '', authUser: '', visitorId: '', identityToken: '' };
  let internalInnertubeFetch = 0;

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const reqUrl = input instanceof Request ? input.url : String(input ?? '');
    if (!internalInnertubeFetch && reqUrl.includes('/youtubei/v1/')) {
      try {
        const ytcfg = window.ytcfg;
        const syncKey = String(
          (ytcfg && typeof ytcfg.get === 'function' ? ytcfg.get('DATASYNC_ID') : '') || ''
        );
        if (observedAuth.syncKey !== syncKey) {
          observedAuth = { syncKey, pageId: '', authUser: '', visitorId: '', identityToken: '' };
        }
        const rawHdrs = (init && init.headers) || (input instanceof Request ? input.headers : null);
        if (rawHdrs) {
          const h = new Headers(rawHdrs);
          const pageId = h.get('x-goog-pageid');
          const authUser = h.get('x-goog-authuser');
          const visitorId = h.get('x-goog-visitor-id');
          const idToken = h.get('x-youtube-identity-token');
          if (pageId) observedAuth.pageId = pageId;
          if (authUser !== null && authUser !== '') observedAuth.authUser = authUser;
          if (visitorId) observedAuth.visitorId = visitorId;
          if (idToken) observedAuth.identityToken = idToken;
        }
      } catch (_) {}
    }
    if (minimizeAds) {
      // input may be a string, a URL object or a Request
      if (
        reqUrl.includes('doubleclick.net') ||
        reqUrl.includes('googlesyndication.com') ||
        reqUrl.includes('googleadservices.com') ||
        reqUrl.includes('/pagead/') ||
        reqUrl.includes('/api/stats/ads') ||
        reqUrl.includes('/get_midroll_info')
      ) {
        return new Response(reqUrl.includes('/get_midroll_info') ? '{}' : '', {
          status: 200,
          statusText: 'OK',
          headers: reqUrl.includes('/get_midroll_info')
            ? { 'Content-Type': 'application/json' }
            : undefined,
        });
      }
      const res = await origFetch(input, init);
      if (
        reqUrl.includes('/youtubei/v1/player') ||
        reqUrl.includes('/youtubei/v1/next') ||
        reqUrl.includes('/youtubei/v1/get_watch')
      ) {
        try {
          const clone = res.clone();
          const text = await clone.text();
          if (
            text.indexOf('"adPlacements"') !== -1 ||
            text.indexOf('"playerAds"') !== -1 ||
            text.indexOf('"adSlots"') !== -1
          ) {
            const parsed = origJsonParse(text);
            pruneAdsFromObj(parsed);
            const headers = new Headers(res.headers);
            headers.delete('content-length');
            headers.delete('content-encoding');
            return new Response(JSON.stringify(parsed), {
              status: res.status,
              statusText: res.statusText,
              headers,
            });
          }
        } catch (_) {}
      }
      return res;
    }
    return origFetch(input, init);
  };

  function emitTauriEvent(eventName, payload) {
    try {
      const internals = window.__TAURI_INTERNALS__;
      if (internals && typeof internals.invoke === 'function') {
        internals
          .invoke('plugin:event|emit', { event: eventName, payload })
          .catch(() => {});
      }
    } catch (_) {
      // Ignore bridge errors during navigation
    }
  }

  function isElementVisible(node) {
    if (!node) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function getCookie(name) {
    const parts = document.cookie ? document.cookie.split('; ') : [];
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      if (part.slice(0, idx) === name) {
        return decodeURIComponent(part.slice(idx + 1));
      }
    }
    return '';
  }

  async function sha1Hex(input) {
    const data = new TextEncoder().encode(input);
    const hashBuf = await crypto.subtle.digest('SHA-1', data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function parseDataSyncId(raw) {
    const str = String(raw || '').trim();
    if (!str) return { delegatedSessionId: '', userSessionId: '' };
    const idx = str.indexOf('||');
    if (idx === -1) return { delegatedSessionId: '', userSessionId: str };
    const first = str.slice(0, idx);
    const second = str.slice(idx + 2);
    if (second) return { delegatedSessionId: first, userSessionId: second };
    return { delegatedSessionId: '', userSessionId: first };
  }

  async function buildInnertubeHeaders() {
    const origin = 'https://music.youtube.com';
    const ytcfg = window.ytcfg;
    const getCfg = (k) => (ytcfg && typeof ytcfg.get === 'function' ? ytcfg.get(k) : undefined);

    const headers = {
      'Content-Type': 'application/json',
      'X-Origin': origin,
      'X-Youtube-Client-Name': String(getCfg('INNERTUBE_CONTEXT_CLIENT_NAME') || '67'),
    };

    const clientVer = getCfg('INNERTUBE_CLIENT_VERSION');
    if (clientVer) headers['X-Youtube-Client-Version'] = String(clientVer);

    const rawCtx = getCfg('INNERTUBE_CONTEXT');
    const syncId = String(
      getCfg('DATASYNC_ID') ||
        rawCtx?.responseContext?.mainAppWebResponseContext?.datasyncId ||
        ''
    );
    const parsedSync = parseDataSyncId(syncId);
    const obs =
      observedAuth.syncKey === syncId
        ? observedAuth
        : { pageId: '', authUser: '', visitorId: '', identityToken: '' };

    const delegatedId = String(
      getCfg('DELEGATED_SESSION_ID') ||
        rawCtx?.user?.onBehalfOfUser ||
        parsedSync.delegatedSessionId ||
        obs.pageId ||
        ''
    );
    if (delegatedId) {
      headers['X-Goog-PageId'] = delegatedId;
    }

    const sessionIdx = getCfg('SESSION_INDEX');
    if (sessionIdx !== undefined && sessionIdx !== null && String(sessionIdx) !== '') {
      headers['X-Goog-AuthUser'] = String(sessionIdx);
    } else if (obs.authUser) {
      headers['X-Goog-AuthUser'] = obs.authUser;
    } else if (delegatedId) {
      headers['X-Goog-AuthUser'] = '0';
    }

    const visitorData = String(
      getCfg('VISITOR_DATA') || rawCtx?.client?.visitorData || obs.visitorId || ''
    );
    if (visitorData) {
      headers['X-Goog-Visitor-Id'] = visitorData;
    }

    const idToken = String(getCfg('ID_TOKEN') || obs.identityToken || '');
    if (idToken) {
      headers['X-Youtube-Identity-Token'] = idToken;
    }

    if (getCfg('LOGGED_IN')) {
      headers['X-Youtube-Bootstrap-Logged-In'] = 'true';
    }

    const userSessionId = String(getCfg('USER_SESSION_ID') || parsedSync.userSessionId || '');
    const sid1p = getCookie('__Secure-1PAPISID');
    const sid3p = getCookie('__Secure-3PAPISID');
    const sidMain = getCookie('SAPISID') || sid3p;

    if (crypto && crypto.subtle && (sidMain || sid1p || sid3p)) {
      const ts = Math.floor(Date.now() / 1000);
      const authParts = [];
      for (const [scheme, sid] of [
        ['SAPISIDHASH', sidMain],
        ['SAPISID1PHASH', sid1p],
        ['SAPISID3PHASH', sid3p],
      ]) {
        if (!sid) continue;
        if (userSessionId) {
          const digest = await sha1Hex(`${userSessionId} ${ts} ${sid} ${origin}`);
          authParts.push(`${scheme} ${ts}_${digest}_u`);
        } else {
          const digest = await sha1Hex(`${ts} ${sid} ${origin}`);
          authParts.push(`${scheme} ${ts}_${digest}`);
        }
      }
      if (authParts.length > 0) {
        headers['Authorization'] = authParts.join(' ');
      }
    }

    return headers;
  }

  async function innertubePost(endpoint, payload = {}) {
    const ytcfg = window.ytcfg;
    const apiKey = ytcfg && typeof ytcfg.get === 'function' ? ytcfg.get('INNERTUBE_API_KEY') : '';
    const context =
      ytcfg && typeof ytcfg.get === 'function'
        ? ytcfg.get('INNERTUBE_CONTEXT')
        : {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20260101.01.00',
              hl: navigator.language || 'en',
            },
          };

    const url = apiKey
      ? `/youtubei/v1/${endpoint}?key=${encodeURIComponent(apiKey)}&prettyPrint=false`
      : `/youtubei/v1/${endpoint}?prettyPrint=false`;

    const headers = await buildInnertubeHeaders();
    internalInnertubeFetch++;
    let res;
    try {
      res = await origFetch(url, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ context, ...payload }),
      });
    } finally {
      internalInnertubeFetch--;
    }
    if (!res.ok) {
      throw new Error(`YouTube Music API HTTP ${res.status}`);
    }
    return res.json();
  }

  function textFromRuns(obj) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    if (typeof obj.simpleText === 'string') return obj.simpleText;
    if (Array.isArray(obj.runs)) {
      return obj.runs.map((r) => r.text || '').join('');
    }
    return '';
  }

  function bestThumb(thumbnailObj) {
    const list =
      thumbnailObj?.musicThumbnailRenderer?.thumbnail?.thumbnails ||
      thumbnailObj?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails ||
      thumbnailObj?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails ||
      thumbnailObj?.thumbnails ||
      [];
    if (!Array.isArray(list) || list.length === 0) return '';
    return list[list.length - 1]?.url || list[0]?.url || '';
  }

  function extractNavTarget(navEndpoint) {
    if (!navEndpoint) return {};
    if (navEndpoint.watchEndpoint) {
      return {
        videoId: navEndpoint.watchEndpoint.videoId || '',
        playlistId: navEndpoint.watchEndpoint.playlistId || '',
        params: navEndpoint.watchEndpoint.params || '',
      };
    }
    if (navEndpoint.watchPlaylistEndpoint) {
      return {
        playlistId: navEndpoint.watchPlaylistEndpoint.playlistId || '',
        params: navEndpoint.watchPlaylistEndpoint.params || '',
      };
    }
    if (navEndpoint.browseEndpoint) {
      return {
        browseId: navEndpoint.browseEndpoint.browseId || '',
        params: navEndpoint.browseEndpoint.params || '',
      };
    }
    return {};
  }

  function extractBylineLinks(runs) {
    const out = { artistBrowseId: '', artistName: '', albumBrowseId: '', albumTitle: '' };
    if (!Array.isArray(runs)) return out;
    for (const run of runs) {
      const ep = run?.navigationEndpoint?.browseEndpoint;
      const browseId = ep?.browseId || '';
      if (!browseId) continue;
      const pageType =
        ep?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
      if (
        !out.artistBrowseId &&
        (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC'))
      ) {
        out.artistBrowseId = browseId;
        out.artistName = String(run?.text || '').trim();
      } else if (
        !out.albumBrowseId &&
        (pageType === 'MUSIC_PAGE_TYPE_ALBUM' ||
          browseId.startsWith('MPRE') ||
          browseId.startsWith('OLAK'))
      ) {
        out.albumBrowseId = browseId;
        out.albumTitle = String(run?.text || '').trim();
      }
    }
    return out;
  }

  function unwrapPanelVideo(entry) {
    if (!entry) return null;
    if (entry.playlistPanelVideoRenderer) return entry.playlistPanelVideoRenderer;
    return entry.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer || null;
  }

  function parseTwoRowItem(item) {
    const r = item?.musicTwoRowItemRenderer;
    if (!r) return null;
    const title = textFromRuns(r.title);
    const subtitle = textFromRuns(r.subtitle);
    const thumbnail = bestThumb(r.thumbnailRenderer);
    const target = extractNavTarget(
      r.navigationEndpoint || r.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint
    );
    const playTarget = extractNavTarget(
      r.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint
    );
    const browseId = target.browseId || '';
    const videoId = target.videoId || playTarget.videoId || '';
    const playlistId = target.playlistId || playTarget.playlistId || '';

    let kind = 'playlist';
    if (videoId && !browseId) kind = 'song';
    else if (browseId.startsWith('UC')) kind = 'artist';
    else if (browseId.startsWith('MPRE') || browseId.startsWith('OLAK')) kind = 'album';

    return {
      kind,
      title,
      subtitle,
      thumbnail,
      videoId,
      playlistId,
      browseId,
      params: target.params || '',
    };
  }

  function parseResponsiveItem(item) {
    const r = item?.musicResponsiveListItemRenderer;
    if (!r) return null;
    const cols = Array.isArray(r.flexColumns) ? r.flexColumns : [];
    const colText = (idx) => textFromRuns(cols[idx]?.musicResponsiveListItemFlexColumnRenderer?.text);

    const title = colText(0);
    const subtitleParts = [];
    for (let i = 1; i < cols.length; i++) {
      const t = colText(i);
      if (t) subtitleParts.push(t);
    }
    const subtitle = subtitleParts.join(' • ');
    const fixed = Array.isArray(r.fixedColumns) ? r.fixedColumns : [];
    const duration = textFromRuns(fixed[0]?.musicResponsiveListItemFixedColumnRenderer?.text);

    const playEndpoint =
      r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;
    const playTarget = extractNavTarget(playEndpoint);
    const navTarget = extractNavTarget(r.navigationEndpoint);
    const watchItem = r.playlistItemData?.videoId || playTarget.videoId || navTarget.videoId || '';
    let setVideoId = r.playlistItemData?.playlistSetVideoId || '';
    if (!setVideoId && Array.isArray(r.menu?.menuRenderer?.items)) {
      for (const mi of r.menu.menuRenderer.items) {
        const actions = mi?.menuServiceItemRenderer?.serviceEndpoint?.playlistEditEndpoint?.actions;
        if (Array.isArray(actions)) {
          const act = actions.find((a) => a && a.setVideoId);
          if (act && act.setVideoId) {
            setVideoId = String(act.setVideoId);
            break;
          }
        }
      }
    }
    const playlistId = playTarget.playlistId || navTarget.playlistId || '';
    const browseId = navTarget.browseId || '';
    const bylineRuns = [];
    for (let i = 1; i < cols.length; i++) {
      const rRuns = cols[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
      if (Array.isArray(rRuns)) bylineRuns.push(...rRuns);
    }
    const links = extractBylineLinks(bylineRuns);

    let kind = 'song';
    if (!watchItem && browseId) {
      if (browseId.startsWith('UC')) kind = 'artist';
      else if (browseId.startsWith('MPRE') || browseId.startsWith('OLAK')) kind = 'album';
      else kind = 'playlist';
    }

    return {
      kind,
      title,
      subtitle,
      duration,
      thumbnail: bestThumb(r.thumbnail),
      videoId: watchItem,
      playlistId,
      browseId,
      params: navTarget.params || '',
      setVideoId,
      artistBrowseId: links.artistBrowseId,
      artistName: links.artistName,
      albumBrowseId: links.albumBrowseId,
      albumTitle: links.albumTitle,
    };
  }

  function parseShelvesFromSectionList(sectionList) {
    const contents = sectionList?.contents || [];
    const shelves = [];
    let pendingLooseItems = [];

    const flushLoose = () => {
      if (pendingLooseItems.length > 0) {
        shelves.push({ title: 'Results', layout: 'list', items: pendingLooseItems });
        pendingLooseItems = [];
      }
    };

    for (const sec of contents) {
      if (!sec || typeof sec !== 'object') continue;
      if (sec.musicCarouselShelfRenderer) {
        flushLoose();
        const c = sec.musicCarouselShelfRenderer;
        const title = textFromRuns(c.header?.musicCarouselShelfBasicHeaderRenderer?.title) || 'For You';
        const items = [];
        for (const raw of c.contents || []) {
          const parsed = parseTwoRowItem(raw) || parseResponsiveItem(raw);
          if (parsed && parsed.title) items.push(parsed);
        }
        if (items.length > 0) shelves.push({ title, layout: 'carousel', items });
      } else if (sec.musicShelfRenderer) {
        flushLoose();
        const s = sec.musicShelfRenderer;
        const title = textFromRuns(s.title) || 'Tracks';
        const items = [];
        for (const raw of s.contents || []) {
          const parsed = parseResponsiveItem(raw) || parseTwoRowItem(raw);
          if (parsed && parsed.title) items.push(parsed);
        }
        if (items.length > 0) shelves.push({ title, layout: 'list', items });
      } else if (sec.musicPlaylistShelfRenderer) {
        flushLoose();
        const p = sec.musicPlaylistShelfRenderer;
        const items = [];
        for (const raw of p.contents || []) {
          const parsed = parseResponsiveItem(raw) || parseTwoRowItem(raw);
          if (parsed && parsed.title) {
            if (!parsed.playlistId && p.playlistId) parsed.playlistId = p.playlistId;
            items.push(parsed);
          }
        }
        if (items.length > 0) {
          shelves.push({
            title: textFromRuns(p.title) || 'Tracks',
            layout: 'list',
            items,
          });
        }
      } else if (sec.gridRenderer) {
        flushLoose();
        const g = sec.gridRenderer;
        const title = textFromRuns(g.header?.gridHeaderRenderer?.title) || 'Library';
        const items = [];
        for (const raw of g.items || []) {
          const parsed = parseTwoRowItem(raw) || parseResponsiveItem(raw);
          if (parsed && parsed.title) items.push(parsed);
        }
        if (items.length > 0) shelves.push({ title, layout: 'grid', items });
      } else if (sec.musicCardShelfRenderer) {
        flushLoose();
        const card = sec.musicCardShelfRenderer;
        const title = textFromRuns(card.title);
        const subtitle = textFromRuns(card.subtitle);
        const thumbnail = bestThumb(card.thumbnail);
        const btnEp =
          card.buttons?.[0]?.buttonRenderer?.command ||
          card.buttons?.[0]?.buttonRenderer?.navigationEndpoint ||
          card.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
            ?.playNavigationEndpoint;
        const target = extractNavTarget(
          card.onTap || card.title?.runs?.[0]?.navigationEndpoint || btnEp
        );
        const playTarget = extractNavTarget(btnEp);
        const videoId = target.videoId || playTarget.videoId || '';
        const playlistId = target.playlistId || playTarget.playlistId || '';
        const browseId = target.browseId || '';
        if (title) {
          shelves.push({
            title: textFromRuns(card.header?.musicCardShelfHeaderBasicRenderer?.title) || 'Top result',
            layout: 'top_result',
            items: [
              {
                kind: videoId ? 'song' : browseId.startsWith('UC') ? 'artist' : browseId.startsWith('MPRE') || browseId.startsWith('OLAK') ? 'album' : 'playlist',
                title,
                subtitle,
                thumbnail,
                videoId,
                playlistId,
                browseId,
                params: target.params || '',
              },
            ],
          });
        }
      } else if (sec.itemSectionRenderer) {
        const inner = sec.itemSectionRenderer.contents || [];
        const nestedShelves = [];
        for (const raw of inner) {
          if (
            raw.musicCarouselShelfRenderer ||
            raw.musicShelfRenderer ||
            raw.musicPlaylistShelfRenderer ||
            raw.gridRenderer ||
            raw.musicCardShelfRenderer
          ) {
            nestedShelves.push(raw);
          } else {
            const parsed = parseResponsiveItem(raw) || parseTwoRowItem(raw);
            if (parsed && parsed.title) pendingLooseItems.push(parsed);
          }
        }
        if (nestedShelves.length > 0) {
          flushLoose();
          shelves.push(...parseShelvesFromSectionList({ contents: nestedShelves }));
        }
      }
    }
    flushLoose();
    return shelves;
  }

  function findSectionList(root) {
    if (!root || typeof root !== 'object') return null;
    if (root.sectionListRenderer) return root.sectionListRenderer;
    for (const val of Object.values(root)) {
      if (val && typeof val === 'object') {
        const found = findSectionList(val);
        if (found) return found;
      }
    }
    return null;
  }

  function extractHeaderMeta(header) {
    if (!header) return null;
    const playBtn =
      header.menu?.menuRenderer?.topLevelButtons?.[0]?.buttonRenderer?.navigationEndpoint ||
      header.buttons?.find?.((b) => b.musicPlayButtonRenderer)?.musicPlayButtonRenderer
        ?.playNavigationEndpoint;
    const playTarget = extractNavTarget(playBtn);
    return {
      title: textFromRuns(header.title),
      subtitle: textFromRuns(header.subtitle) || textFromRuns(header.secondSubtitle),
      description: textFromRuns(
        header.description?.musicDescriptionShelfRenderer?.description || header.description
      ),
      thumbnail: bestThumb(header.thumbnail),
      videoId: playTarget.videoId || '',
      playlistId: playTarget.playlistId || '',
    };
  }

  function normalizeBrowse(json, requestedBrowseId = '') {
    const editableHdr = json?.header?.musicEditablePlaylistDetailHeaderRenderer?.header;
    const topHeader =
      json?.header?.musicDetailHeaderRenderer ||
      json?.header?.musicResponsiveHeaderRenderer ||
      json?.header?.musicImmersiveHeaderRenderer ||
      editableHdr?.musicResponsiveHeaderRenderer ||
      editableHdr?.musicDetailHeaderRenderer ||
      null;

    let meta = extractHeaderMeta(topHeader);

    const sectionList = findSectionList(json?.contents);
    const shelves = sectionList ? parseShelvesFromSectionList(sectionList) : [];
    const playlistShelf =
      json?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer;
    const secondaryShelves =
      playlistShelf && playlistShelf !== sectionList
        ? parseShelvesFromSectionList(playlistShelf)
        : [];

    const firstBlock =
      json?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
        ?.sectionListRenderer?.contents?.[0];

    // Two-column playlists place musicResponsiveHeaderRenderer inside primaryContents
    if (!meta) {
      const twoColEditable = firstBlock?.musicEditablePlaylistDetailHeaderRenderer?.header;
      const twoColHeader =
        firstBlock?.musicResponsiveHeaderRenderer ||
        firstBlock?.musicDetailHeaderRenderer ||
        twoColEditable?.musicResponsiveHeaderRenderer ||
        twoColEditable?.musicDetailHeaderRenderer ||
        null;
      meta = extractHeaderMeta(twoColHeader);
    }

    const isEditable = Boolean(
      json?.header?.musicEditablePlaylistDetailHeaderRenderer ||
        firstBlock?.musicEditablePlaylistDetailHeaderRenderer
    );
    if (meta) {
      meta.editable = isEditable;
      if (!meta.playlistId && requestedBrowseId && requestedBrowseId.startsWith('VL')) {
        meta.playlistId = requestedBrowseId.slice(2);
      }
    }

    return {
      meta,
      shelves: [...shelves, ...secondaryShelves],
    };
  }

  function extractContinuationTokenFromList(items) {
    if (!Array.isArray(items) || items.length === 0) return '';
    for (let i = items.length - 1; i >= 0; i--) {
      const cir = items[i]?.continuationItemRenderer;
      if (!cir) continue;
      const ep = cir.continuationEndpoint;
      const direct = ep?.continuationCommand?.token;
      if (direct) return String(direct);
      const cmds = ep?.commandExecutorCommand?.commands;
      if (Array.isArray(cmds)) {
        for (const cmd of cmds) {
          const cc = cmd?.continuationCommand;
          if (cc?.token && (!cc.request || cc.request === 'CONTINUATION_REQUEST_TYPE_BROWSE')) {
            return String(cc.token);
          }
        }
      }
    }
    return '';
  }

  function extractPlaylistShelfContinuation(json) {
    const lists = [];
    const primary = findSectionList(json?.contents);
    if (primary) lists.push(primary);
    const secondary =
      json?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer;
    if (secondary && secondary !== primary) lists.push(secondary);

    for (const sl of lists) {
      for (const sec of sl?.contents || []) {
        const candidates = [];
        if (sec?.musicPlaylistShelfRenderer) candidates.push(sec.musicPlaylistShelfRenderer);
        if (sec?.itemSectionRenderer?.contents) {
          for (const inner of sec.itemSectionRenderer.contents) {
            if (inner?.musicPlaylistShelfRenderer) candidates.push(inner.musicPlaylistShelfRenderer);
          }
        }
        for (const p of candidates) {
          const token =
            extractContinuationTokenFromList(p.contents) ||
            String(p.continuations?.[0]?.nextContinuationData?.continuation || '') ||
            extractContinuationTokenFromList(sl.contents) ||
            String(sl.continuations?.[0]?.nextContinuationData?.continuation || '');
          if (token) {
            return {
              playlistId: String(p.playlistId || ''),
              token,
            };
          }
        }
      }
    }
    return { playlistId: '', token: '' };
  }

  async function fetchPlaylistContinuations(json, norm, maxPages = 20) {
    const initial = extractPlaylistShelfContinuation(json);
    let token = initial.token;
    const playlistId = initial.playlistId || norm?.meta?.playlistId || '';
    if (!token || !norm || !Array.isArray(norm.shelves)) return norm;

    let targetShelf = norm.shelves.find((s) => s && s.layout === 'list');
    if (!targetShelf) {
      targetShelf = { title: 'Tracks', layout: 'list', items: [] };
      norm.shelves.push(targetShelf);
    }

    const seen = new Set();
    let pages = 0;
    while (token && !seen.has(token) && pages < maxPages) {
      seen.add(token);
      pages++;
      let contJson;
      try {
        contJson = await innertubePost('browse', { continuation: token });
      } catch (_) {
        break;
      }

      let rawItems = [];
      for (const action of contJson?.onResponseReceivedActions || []) {
        const ci = action?.appendContinuationItemsAction?.continuationItems;
        if (Array.isArray(ci) && ci.length > 0) {
          rawItems = rawItems.concat(ci);
        }
      }
      const legacyShelf =
        contJson?.continuationContents?.musicPlaylistShelfContinuation ||
        contJson?.continuationContents?.musicShelfContinuation ||
        null;
      if (rawItems.length === 0 && Array.isArray(legacyShelf?.contents)) {
        rawItems = legacyShelf.contents;
      }
      if (rawItems.length === 0) break;

      let added = 0;
      for (const raw of rawItems) {
        if (raw?.continuationItemRenderer) continue;
        const parsed = parseResponsiveItem(raw) || parseTwoRowItem(raw);
        if (parsed && parsed.title) {
          if (!parsed.playlistId && playlistId) parsed.playlistId = playlistId;
          targetShelf.items.push(parsed);
          added++;
        }
      }

      const nextToken =
        extractContinuationTokenFromList(rawItems) ||
        String(legacyShelf?.continuations?.[0]?.nextContinuationData?.continuation || '');
      if (!nextToken || added === 0) break;
      token = nextToken;
    }

    return norm;
  }

  function normalizeSearch(json) {
    const tabs = json?.contents?.tabbedSearchResultsRenderer?.tabs || [];
    const firstTab = tabs[0]?.tabRenderer?.content?.sectionListRenderer;
    const shelves = firstTab ? parseShelvesFromSectionList(firstTab) : [];
    const rawChips = firstTab?.header?.chipCloudRenderer?.chips || [];
    const chips = rawChips
      .map((c) => {
        const r = c?.chipCloudChipRenderer;
        if (!r) return null;
        return {
          title: textFromRuns(r.text),
          params: r.navigationEndpoint?.searchEndpoint?.params || '',
          selected: Boolean(r.isSelected),
        };
      })
      .filter((c) => c && c.title);
    return { meta: null, shelves, chips };
  }

  const lyricsIdCache = new Map();

  function parseQueuePanel(json) {
    const tabs =
      json?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
    const tracks = [];
    let lyricsBrowseId = '';

    for (const tab of tabs) {
      const tr = tab?.tabRenderer;
      if (!tr) continue;
      if (
        !tr.unselectable &&
        tr.endpoint?.browseEndpoint?.browseId &&
        (tr.title === 'Lyrics' || tr.endpoint.browseEndpoint.browseId.startsWith('MPLYt'))
      ) {
        lyricsBrowseId = tr.endpoint.browseEndpoint.browseId;
      }
      const panelContents =
        tr.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];
      for (const entry of panelContents) {
        const p = unwrapPanelVideo(entry);
        if (!p) continue;
        const vid = p.videoId || p.navigationEndpoint?.watchEndpoint?.videoId || '';
        const links = extractBylineLinks(p.longBylineText?.runs || p.shortBylineText?.runs);
        tracks.push({
          title: textFromRuns(p.title),
          artist: textFromRuns(p.shortBylineText || p.longBylineText),
          duration: textFromRuns(p.lengthText),
          thumbnail: bestThumb(p.thumbnail),
          videoId: vid,
          playlistId: p.navigationEndpoint?.watchEndpoint?.playlistId || '',
          selected: Boolean(p.selected),
          artistBrowseId: links.artistBrowseId,
          albumBrowseId: links.albumBrowseId,
        });
      }
    }
    return { tracks, lyricsBrowseId };
  }

  function getLiveQueueTracks(currentVideoId = '') {
    const bar = document.querySelector('ytmusic-player-bar');
    const rawItems = bar?.queue?.getItems?.();
    if (!Array.isArray(rawItems) || rawItems.length === 0) return null;
    const activeIdx =
      typeof bar?.queue?.getCurrentItemIndex === 'function'
        ? bar.queue.getCurrentItemIndex()
        : -1;
    const tracks = [];
    for (let i = 0; i < rawItems.length; i++) {
      const p = unwrapPanelVideo(rawItems[i]);
      if (!p) continue;
      const vid = p.videoId || p.navigationEndpoint?.watchEndpoint?.videoId || '';
      const links = extractBylineLinks(p.longBylineText?.runs || p.shortBylineText?.runs);
      tracks.push({
        title: textFromRuns(p.title),
        artist: textFromRuns(p.shortBylineText || p.longBylineText),
        duration: textFromRuns(p.lengthText),
        thumbnail: bestThumb(p.thumbnail),
        videoId: vid,
        playlistId: p.navigationEndpoint?.watchEndpoint?.playlistId || '',
        selected: Boolean(p.selected) || (activeIdx >= 0 && i === activeIdx),
        queueIndex: i,
        artistBrowseId: links.artistBrowseId,
        albumBrowseId: links.albumBrowseId,
      });
    }
    if (tracks.length === 0) return null;
    if (currentVideoId && !tracks.some((t) => t.videoId === currentVideoId)) return null;
    return tracks;
  }

  function extractLyrics(json) {
    const sl = findSectionList(json?.contents);
    for (const c of sl?.contents || []) {
      const desc = c?.musicDescriptionShelfRenderer;
      if (desc) {
        return {
          lyrics: textFromRuns(desc.description),
          source: textFromRuns(desc.footer),
        };
      }
    }
    return { lyrics: '', source: '' };
  }

  function normalizePlaylistId(raw) {
    const id = String(raw || '').trim();
    if (!id) return '';
    if (id === 'VLLM') return 'LM';
    return id.startsWith('VL') ? id.slice(2) : id;
  }

  function playMediaInYtm({ videoId, playlistId, params }) {
    playlistId = normalizePlaylistId(playlistId);
    const app = document.querySelector('ytmusic-app');
    const endpoint = {};
    if (videoId) {
      endpoint.watchEndpoint = { videoId };
      if (playlistId) endpoint.watchEndpoint.playlistId = playlistId;
      if (params) endpoint.watchEndpoint.params = params;
    } else if (playlistId) {
      endpoint.watchPlaylistEndpoint = { playlistId };
      if (params) endpoint.watchPlaylistEndpoint.params = params;
    } else {
      return false;
    }

    expectTrackStart(9000);

    const url = videoId
      ? `/watch?v=${encodeURIComponent(videoId)}${playlistId ? `&list=${encodeURIComponent(playlistId)}` : ''}`
      : `/playlist?list=${encodeURIComponent(playlistId)}`;
    const curParams = new URLSearchParams(window.location.search);
    const sameVideoDifferentList =
      Boolean(videoId && playlistId) &&
      curParams.get('v') === videoId &&
      curParams.get('list') !== playlistId;

    if (app && !sameVideoDifferentList) {
      endpoint.commandMetadata = {
        webCommandMetadata: {
          url,
          webPageType: 'WEB_PAGE_TYPE_WATCH',
          rootVe: 3832,
        },
      };

      try {
        app.dispatchEvent(
          new CustomEvent('yt-navigate', {
            bubbles: true,
            composed: true,
            detail: { endpoint },
          })
        );
        // Ensure HTML5 video starts once track loads even while hidden
        [450, 1100, 2000].forEach((delay) => {
          setTimeout(() => nudgeVideoPlay(), delay);
        });
        return true;
      } catch (_) {}
    }

    if (videoId) {
      window.location.assign(url);
      return true;
    }
    return false;
  }

  const playlistOptionCache = new Map();

  function setPlaylistOptionCache(key, val) {
    if (playlistOptionCache.has(key)) playlistOptionCache.delete(key);
    playlistOptionCache.set(key, val);
    while (playlistOptionCache.size > 250) {
      const oldest = playlistOptionCache.keys().next().value;
      playlistOptionCache.delete(oldest);
    }
  }

  function findConfirmDialogRenderer(root, depth = 0) {
    if (!root || typeof root !== 'object' || depth > 8) return null;
    if (root.confirmDialogRenderer && typeof root.confirmDialogRenderer === 'object') {
      return root.confirmDialogRenderer;
    }
    if (Array.isArray(root)) {
      for (const item of root) {
        const found = findConfirmDialogRenderer(item, depth + 1);
        if (found) return found;
      }
      return null;
    }
    for (const val of Object.values(root)) {
      if (val && typeof val === 'object') {
        const found = findConfirmDialogRenderer(val, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  function extractPlaylistToastMessage(json) {
    for (const a of json?.actions || []) {
      const ntr = a?.addToToastAction?.item?.notificationTextRenderer;
      const nar = a?.addToToastAction?.item?.notificationActionRenderer;
      const msg =
        textFromRuns(ntr?.failureResponseText) ||
        textFromRuns(nar?.responseText) ||
        textFromRuns(ntr?.successResponseText);
      if (msg) return msg;
    }
    return '';
  }

  window.__ytmRpc = async (reqId, kind, params = {}) => {
    try {
      let data = null;
      if (kind === 'home') {
        const [homeRes, histRes] = await Promise.allSettled([
          innertubePost('browse', { browseId: 'FEmusic_home' }),
          innertubePost('browse', { browseId: 'FEmusic_history' }),
        ]);
        if (homeRes.status !== 'fulfilled') throw homeRes.reason;
        data = normalizeBrowse(homeRes.value);
        const historySongs = [];
        if (histRes.status === 'fulfilled') {
          const hist = normalizeBrowse(histRes.value, 'FEmusic_history');
          for (const shelf of hist.shelves || []) {
            for (const it of shelf.items || []) {
              if (it && it.videoId) historySongs.push(it);
            }
          }
        }
        data.historySongs = historySongs;
      } else if (kind === 'explore') {
        const json = await innertubePost('browse', { browseId: 'FEmusic_explore' });
        data = normalizeBrowse(json);
      } else if (kind === 'library_playlists') {
        const json = await innertubePost('browse', { browseId: 'FEmusic_liked_playlists' });
        data = normalizeBrowse(json);
      } else if (kind === 'liked_songs') {
        const json = await innertubePost('browse', { browseId: 'FEmusic_liked_videos' });
        data = await fetchPlaylistContinuations(json, normalizeBrowse(json, 'FEmusic_liked_videos'));
      } else if (kind === 'library_albums') {
        const json = await innertubePost('browse', { browseId: 'FEmusic_liked_albums' });
        data = normalizeBrowse(json);
      } else if (kind === 'library_artists') {
        const json = await innertubePost('browse', { browseId: 'FEmusic_library_corpus_track_artists' });
        data = normalizeBrowse(json);
      } else if (kind === 'browse') {
        const body = { browseId: params.browseId };
        if (params.params) body.params = params.params;
        const json = await innertubePost('browse', body);
        data = await fetchPlaylistContinuations(json, normalizeBrowse(json, params.browseId || ''));
      } else if (kind === 'search') {
        const body = { query: params.query || '' };
        if (params.params) body.params = params.params;
        const json = await innertubePost('search', body);
        data = normalizeSearch(json);
      } else if (kind === 'next') {
        const vid = String(params.videoId || '');
        const liveTracks = getLiveQueueTracks(vid);
        let lyricsBrowseId = vid && lyricsIdCache.has(vid) ? lyricsIdCache.get(vid) : '';
        if (!liveTracks || (vid && !lyricsIdCache.has(vid))) {
          const body = {};
          if (vid) body.videoId = vid;
          if (params.playlistId) body.playlistId = params.playlistId;
          body.isAudioOnly = true;
          const json = await innertubePost('next', body);
          const parsed = parseQueuePanel(json);
          lyricsBrowseId = parsed.lyricsBrowseId || '';
          if (vid) lyricsIdCache.set(vid, lyricsBrowseId);
          data = liveTracks
            ? { tracks: liveTracks, lyricsBrowseId }
            : parsed;
        } else {
          data = { tracks: liveTracks, lyricsBrowseId };
        }
      } else if (kind === 'lyrics') {
        const json = await innertubePost('browse', { browseId: params.browseId });
        data = extractLyrics(json);
      } else if (kind === 'play') {
        const ok = playMediaInYtm(params);
        data = { started: ok };
      } else if (kind === 'add_to_queue') {
        const videoId = String(params.videoId || '').trim();
        if (!videoId) throw new Error('Missing videoId');
        const position = params.position === 'end' ? 'end' : 'next';
        const bar = document.querySelector('ytmusic-player-bar');
        const q = bar?.queue;
        const existing = q?.getItems?.() || [];
        const store = q?.store;
        if (existing.length === 0 || !store || typeof store.dispatch !== 'function') {
          const started = playMediaInYtm({ videoId });
          data = { ok: started, mode: 'played', count: started ? 1 : 0 };
        } else {
          const qResp = await innertubePost('music/get_queue', { videoIds: [videoId] });
          const newItems = (qResp?.queueDatas || []).map((d) => d?.content).filter(Boolean);
          if (newItems.length === 0) throw new Error('Could not load track into queue');
          const curIdx =
            typeof q.getCurrentItemIndex === 'function' ? q.getCurrentItemIndex() : -1;
          const insertIdx =
            position === 'end'
              ? existing.length
              : curIdx >= 0
                ? Math.min(existing.length, curIdx + 1)
                : existing.length;
          const nextQueueItemId = store.getState?.()?.queue?.nextQueueItemId;
          store.dispatch({
            type: 'ADD_ITEMS',
            payload: {
              nextQueueItemId,
              index: insertIdx,
              items: newItems,
              shouldAssignIds: true,
            },
          });
          const updated = q.getItems?.() || [];
          data = {
            ok: true,
            mode: position,
            count: updated.length,
          };
        }
      } else if (kind === 'start_radio') {
        const videoId = String(params.videoId || '').trim();
        if (!videoId) throw new Error('Missing videoId');
        const playlistId = `RDAMVM${videoId}`;
        const started = playMediaInYtm({ videoId, playlistId, params: 'wAEB' });
        data = { started, playlistId };
      } else if (kind === 'select_queue_item') {
        const idx = Number(params.index);
        const bar = document.querySelector('ytmusic-player-bar');
        const items = bar?.queue?.getItems?.() || [];
        const rawItem = Number.isInteger(idx) && idx >= 0 && idx < items.length ? items[idx] : null;
        if (!rawItem || typeof bar?.queue?.selectQueueItem !== 'function') {
          throw new Error('Queue item cannot be selected directly');
        }
        expectTrackStart(9000);
        bar.queue.selectQueueItem(rawItem);
        [150, 700, 1400].forEach((delay) => {
          setTimeout(() => {
            nudgeVideoPlay();
            emitPlayback(true);
          }, delay);
        });
        data = { ok: true };
      } else if (kind === 'remove_queue_item') {
        const idx = Number(params.index);
        const bar = document.querySelector('ytmusic-player-bar');
        const q = bar?.queue;
        const store = q?.store;
        const items = q?.getItems?.() || [];
        if (!Number.isInteger(idx) || idx < 0 || idx >= items.length || !store) {
          throw new Error('Queue item cannot be removed');
        }
        const curIdx = typeof q.getCurrentItemIndex === 'function' ? q.getCurrentItemIndex() : -1;
        if (idx === curIdx && typeof q.removeItem === 'function') {
          q.removeItem(items[idx]);
        } else {
          if (q.serverQueuesEnabled && q.serverQueueApi?.removeItem) {
            try {
              q.serverQueueApi.removeItem(items[idx]);
            } catch (_) {}
          }
          store.dispatch({ type: 'REMOVE_ITEM', payload: idx });
        }
        emitPlayback(true);
        data = { ok: true, tracks: getLiveQueueTracks() || [] };
      } else if (kind === 'move_queue_item') {
        const fromIndex = Number(params.fromIndex);
        const toIndex = Number(params.toIndex);
        const bar = document.querySelector('ytmusic-player-bar');
        const q = bar?.queue;
        const store = q?.store;
        const items = q?.getItems?.() || [];
        if (
          !Number.isInteger(fromIndex) ||
          !Number.isInteger(toIndex) ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= items.length ||
          toIndex >= items.length ||
          !store
        ) {
          throw new Error('Queue item cannot be moved');
        }
        if (fromIndex !== toIndex) {
          store.dispatch({ type: 'MOVE_ITEM', payload: { fromIndex, toIndex } });
        }
        emitPlayback(true);
        data = { ok: true, tracks: getLiveQueueTracks() || [] };
      } else if (kind === 'add_to_playlist_options') {
        const videoId = String(params.videoId || '').trim();
        if (!videoId) throw new Error('Missing videoId');
        const json = await innertubePost('playlist/get_add_to_playlist', { videoIds: [videoId] });
        const raw = json?.contents?.[0]?.addToPlaylistRenderer?.playlists || [];
        const playlists = raw
          .map((entry) => {
            const p = entry?.playlistAddToOptionRenderer;
            if (!p || !p.playlistId) return null;
            const normId = normalizePlaylistId(p.playlistId);
            if (normId) {
              setPlaylistOptionCache(`${videoId}|${normId}`, {
                containsVideo:
                  p.containsSelectedVideos === 'ALL' || p.containsSelectedVideos === 'PARTIAL',
                params: String(p.serviceEndpoint?.playlistEditEndpoint?.params || ''),
              });
            }
            return {
              playlistId: String(p.playlistId),
              title: textFromRuns(p.title),
              subtitle: textFromRuns(p.shortBylineText),
              thumbnail: bestThumb(p.thumbnailRenderer),
            };
          })
          .filter(Boolean);
        data = { playlists };
      } else if (kind === 'add_to_playlist') {
        const playlistId = normalizePlaylistId(params.playlistId);
        const videoId = String(params.videoId || '').trim();
        const allowDuplicate = Boolean(params.allowDuplicate);
        if (!playlistId || !videoId) throw new Error('Missing playlistId or videoId');
        if (playlistId === 'LM') {
          await innertubePost('like/like', { target: { videoId } });
          data = { ok: true, status: 'added' };
        } else {
          const cacheKey = `${videoId}|${playlistId}`;
          const cachedOpt = playlistOptionCache.get(cacheKey);
          const action = allowDuplicate
            ? { addedVideoId: videoId, action: 'ACTION_ADD_VIDEO', dedupeOption: 'DEDUPE_OPTION_SKIP' }
            : { addedVideoId: videoId, action: 'ACTION_ADD_VIDEO', dedupeOption: 'DEDUPE_OPTION_CHECK' };
          const reqBody = { playlistId, actions: [action] };
          if (!allowDuplicate && cachedOpt?.params) {
            reqBody.params = cachedOpt.params;
          }
          const json = await innertubePost('browse/edit_playlist', reqBody);
          const popupConfirm = !allowDuplicate ? findConfirmDialogRenderer(json) : null;
          if (popupConfirm) {
            const msg = (popupConfirm.dialogMessages || []).map(textFromRuns).filter(Boolean).join(' ');
            data = {
              ok: false,
              status: 'duplicate',
              message: msg || 'This song is already in the playlist.',
            };
          } else if (json?.status && json.status !== 'STATUS_SUCCEEDED') {
            if (!allowDuplicate) {
              if (cachedOpt?.containsVideo) {
                data = {
                  ok: false,
                  status: 'duplicate',
                  message: 'This song is already in the playlist.',
                };
              } else {
                let plNorm = null;
                try {
                  const plJson = await innertubePost('browse', { browseId: `VL${playlistId}` });
                  plNorm = await fetchPlaylistContinuations(
                    plJson,
                    normalizeBrowse(plJson, `VL${playlistId}`)
                  );
                } catch (_) {}
                if (plNorm) {
                  const alreadyInPlaylist = (plNorm.shelves || []).some((s) =>
                    (s.items || []).some((it) => it && it.videoId === videoId)
                  );
                  if (alreadyInPlaylist) {
                    setPlaylistOptionCache(cacheKey, { ...(cachedOpt || {}), containsVideo: true });
                    data = {
                      ok: false,
                      status: 'duplicate',
                      message: 'This song is already in the playlist.',
                    };
                  } else if (plNorm.meta && plNorm.meta.editable === false) {
                    throw new Error('This playlist is read-only and cannot be edited.');
                  }
                }
              }
            }
            if (!data) {
              const toastMsg = extractPlaylistToastMessage(json);
              throw new Error(toastMsg || `Could not add to playlist (${json.status})`);
            }
          } else {
            setPlaylistOptionCache(cacheKey, { ...(cachedOpt || {}), containsVideo: true });
            data = { ok: true, status: 'added' };
          }
        }
      } else if (kind === 'remove_from_playlist') {
        const playlistId = normalizePlaylistId(params.playlistId);
        const videoId = String(params.videoId || '').trim();
        const setVideoId = String(params.setVideoId || '').trim();
        if (!playlistId || !videoId) throw new Error('Missing playlistId or videoId');
        if (playlistId === 'LM') {
          await innertubePost('like/removelike', { target: { videoId } });
        } else {
          const action = setVideoId
            ? { action: 'ACTION_REMOVE_VIDEO', setVideoId, removedVideoId: videoId }
            : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId };
          const json = await innertubePost('browse/edit_playlist', {
            playlistId,
            actions: [action],
          });
          if (json?.status && json.status !== 'STATUS_SUCCEEDED') {
            throw new Error(`Could not remove from playlist (${json.status})`);
          }
        }
        data = { ok: true };
      } else if (kind === 'move_in_playlist') {
        const playlistId = normalizePlaylistId(params.playlistId);
        const setVideoId = String(params.setVideoId || '').trim();
        const successorSetVideoId = String(params.successorSetVideoId || '').trim();
        if (!playlistId || !setVideoId) throw new Error('Missing playlistId or setVideoId');
        const action = { action: 'ACTION_MOVE_VIDEO_BEFORE', setVideoId };
        if (successorSetVideoId) {
          action.movedSetVideoIdSuccessor = successorSetVideoId;
        }
        const json = await innertubePost('browse/edit_playlist', {
          playlistId,
          actions: [action],
        });
        if (json?.status && json.status !== 'STATUS_SUCCEEDED') {
          throw new Error(`Could not reorder playlist (${json.status})`);
        }
        data = { ok: true };
      } else if (kind === 'create_playlist') {
        const title = String(params.title || '').trim();
        if (!title) throw new Error('Playlist title is required');
        const allowedPrivacy = ['PRIVATE', 'UNLISTED', 'PUBLIC'];
        const privacyStatus = allowedPrivacy.includes(params.privacyStatus)
          ? params.privacyStatus
          : 'PRIVATE';
        const body = { title, privacyStatus };
        const videoId = String(params.videoId || '').trim();
        if (videoId) body.videoIds = [videoId];
        const json = await innertubePost('playlist/create', body);
        if (!json?.playlistId) {
          throw new Error('YouTube Music did not return a new playlist ID');
        }
        data = { playlistId: String(json.playlistId) };
      } else if (kind === 'search_suggestions') {
        const input = String(params.input || '');
        const json = await innertubePost('music/get_search_suggestions', { input });
        const suggestions = [];
        for (const sec of json?.contents || []) {
          const items = sec?.searchSuggestionsSectionRenderer?.contents || [];
          for (const entry of items) {
            const hist = entry?.historySuggestionRenderer;
            const sug = entry?.searchSuggestionRenderer;
            const r = hist || sug;
            if (!r) continue;
            const query =
              r.navigationEndpoint?.searchEndpoint?.query ||
              textFromRuns(r.suggestion) ||
              '';
            if (!query) continue;
            suggestions.push({
              query,
              isHistory: Boolean(hist),
              feedbackToken: hist?.serviceEndpoint?.feedbackEndpoint?.feedbackToken || '',
            });
          }
        }
        data = { suggestions };
      } else if (kind === 'remove_search_history') {
        const feedbackToken = String(params.feedbackToken || '').trim();
        if (!feedbackToken) throw new Error('Missing feedbackToken');
        await innertubePost('feedback', { feedbackTokens: [feedbackToken] });
        data = { ok: true };
      } else {
        throw new Error(`Unknown RPC kind: ${kind}`);
      }
      emitTauriEvent('ytm-rpc-res', { reqId, ok: true, data });
    } catch (err) {
      emitTauriEvent('ytm-rpc-res', {
        reqId,
        ok: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  };

  function detectAuth() {
    let ytcfgLoggedIn;
    try {
      ytcfgLoggedIn =
        window.ytcfg && typeof window.ytcfg.get === 'function'
          ? window.ytcfg.get('LOGGED_IN')
          : undefined;
    } catch (_) {
      ytcfgLoggedIn = undefined;
    }

    const navSignIn = document.querySelector(
      'ytmusic-nav-bar a.sign-in-link, ytmusic-nav-bar a[href*="ServiceLogin"], ytmusic-nav-bar yt-button-renderer a[href*="ServiceLogin"]'
    );
    const hasVisibleSignIn = isElementVisible(navSignIn);

    const avatarImgEl = document.querySelector(
      'ytmusic-nav-bar ytmusic-settings-button img#img, ytmusic-nav-bar #avatar-btn img'
    );
    const avatarSrc = avatarImgEl?.getAttribute('src') || '';
    const hasAvatar =
      Boolean(avatarSrc) &&
      avatarSrc.startsWith('http') &&
      isElementVisible(avatarImgEl);

    const isSignedIn =
      typeof ytcfgLoggedIn === 'boolean'
        ? ytcfgLoggedIn && !hasVisibleSignIn
        : hasAvatar && !hasVisibleSignIn;

    return {
      isSignedIn: Boolean(isSignedIn),
      avatarUrl: isSignedIn && avatarSrc.startsWith('http') ? avatarSrc : '',
    };
  }

  function readPlaybackState(adActive) {
    const video = document.querySelector('video');
    const meta = navigator.mediaSession && navigator.mediaSession.metadata;

    const barTitle =
      document.querySelector('ytmusic-player-bar .title')?.textContent?.trim() || '';
    const barByline =
      document.querySelector('ytmusic-player-bar .byline')?.textContent?.trim() || '';
    const barImg =
      document.querySelector('ytmusic-player-bar img.image')?.getAttribute('src') || '';

    const title = adActive ? 'Skipping ad...' : (meta && meta.title) || barTitle;
    let artist = adActive ? 'Audio muted automatically' : (meta && meta.artist) || '';
    if (!adActive && !artist && barByline) {
      artist = barByline.split('•')[0].trim();
    }

    let artwork = '';
    if (meta && Array.isArray(meta.artwork) && meta.artwork.length > 0) {
      artwork = meta.artwork[meta.artwork.length - 1].src || '';
    }
    if (!artwork) {
      artwork = barImg;
    }

    const isPlaying = video ? !video.paused && !video.ended && video.readyState > 1 : false;
    const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration = video && Number.isFinite(video.duration) ? video.duration : 0;
    const volume = Math.max(0, Math.min(1, userVolume));
    const isMuted = adActive && adActiveMuted ? savedMuteBeforeAd : Boolean(userMuted || userVolume <= 0);

    const likeBtn = document.querySelector(
      'ytmusic-player-bar ytmusic-like-button-renderer #button-shape-like button'
    );
    const isLiked = likeBtn ? likeBtn.getAttribute('aria-pressed') === 'true' : false;
    const dislikeBtn = document.querySelector(
      'ytmusic-player-bar ytmusic-like-button-renderer #button-shape-dislike button'
    );
    const isDisliked = dislikeBtn ? dislikeBtn.getAttribute('aria-pressed') === 'true' : false;
    const playerBar = document.querySelector('ytmusic-player-bar');
    const shuffleBtn = document.querySelector('ytmusic-player-bar .shuffle');
    const shufflePressed = shuffleBtn ? shuffleBtn.getAttribute('aria-pressed') : null;
    const isShuffled =
      typeof playerBar?.shuffleOn === 'boolean'
        ? playerBar.shuffleOn
        : typeof playerBar?.shuffleEnabled === 'boolean'
          ? playerBar.shuffleEnabled
          : shufflePressed === 'true'
            ? true
            : shufflePressed === 'false'
              ? false
              : null;

    const rawRepeat = String(
      playerBar?.repeatMode ?? playerBar?.queue?.repeatMode ?? ''
    ).toUpperCase();
    let repeat = 'off';
    if (rawRepeat === 'ONE' || rawRepeat === 'REPEAT_ONE') {
      repeat = 'one';
    } else if (rawRepeat === 'ALL' || rawRepeat === 'REPEAT_ALL') {
      repeat = 'all';
    } else {
      const repeatBtn = document.querySelector('ytmusic-player-bar .repeat');
      const repeatLabel = (
        repeatBtn?.getAttribute('aria-label') ||
        repeatBtn?.getAttribute('title') ||
        ''
      ).toLowerCase();
      if (repeatLabel.includes('one')) repeat = 'one';
      else if (repeatLabel.includes('all') || repeatBtn?.getAttribute('aria-pressed') === 'true') {
        repeat = 'all';
      }
    }

    const params = new URLSearchParams(window.location.search);
    const videoId = params.get('v') || '';
    const playlistId = params.get('list') || '';
    const isReady = Boolean(window.ytcfg && typeof window.ytcfg.get === 'function' && window.ytcfg.get('INNERTUBE_API_KEY'));

    let artistBrowseId = '';
    let albumTitle = '';
    let albumBrowseId = '';
    if (!adActive && playerBar?.queue?.getItems) {
      try {
        const items = playerBar.queue.getItems() || [];
        const idx =
          typeof playerBar.queue.getCurrentItemIndex === 'function'
            ? playerBar.queue.getCurrentItemIndex()
            : -1;
        let cur = idx >= 0 && items[idx] ? unwrapPanelVideo(items[idx]) : null;
        if (!cur) {
          for (const raw of items) {
            const p = unwrapPanelVideo(raw);
            if (p && (p.selected || (videoId && p.videoId === videoId))) {
              cur = p;
              break;
            }
          }
        }
        if (cur) {
          const links = extractBylineLinks(cur.longBylineText?.runs || cur.shortBylineText?.runs);
          artistBrowseId = links.artistBrowseId;
          albumTitle = links.albumTitle;
          albumBrowseId = links.albumBrowseId;
        }
      } catch (_) {}
    }

    const { isSignedIn, avatarUrl } = detectAuth();

    return {
      title,
      artist,
      artwork,
      isPlaying,
      currentTime,
      duration,
      volume,
      isMuted,
      isLiked,
      isDisliked,
      isShuffled,
      repeat,
      videoId,
      playlistId,
      isReady,
      isSignedIn,
      avatarUrl,
      artistBrowseId,
      albumTitle,
      albumBrowseId,
    };
  }

  let lastPayloadKey = '';
  let lastSentAt = 0;

  function emitPlayback(force = false, adActive = handleActiveAd()) {
    const state = readPlaybackState(adActive);
    const roundedTime = Math.floor(state.currentTime);
    const key = [
      state.title,
      state.artist,
      state.artwork,
      state.isPlaying ? '1' : '0',
      roundedTime,
      Math.floor(state.duration),
      Math.round(state.volume * 1000),
      state.isMuted ? '1' : '0',
      state.isLiked ? '1' : '0',
      state.isDisliked ? '1' : '0',
      String(state.isShuffled),
      state.repeat,
      state.videoId,
      state.playlistId,
      state.isReady ? '1' : '0',
      state.isSignedIn ? '1' : '0',
      state.avatarUrl,
      state.artistBrowseId,
      state.albumBrowseId,
    ].join('|');

    const now = Date.now();
    if (!force && key === lastPayloadKey && now - lastSentAt < 2000) {
      return;
    }
    lastPayloadKey = key;
    lastSentAt = now;
    emitTauriEvent('ytm-playback', state);
  }

  let endedStallSince = 0;
  let recoveryAttemptedEndedKey = '';
  let lastSeenVideoId = '';

  window.__ytmExpectTrackStart = () => {
    endedStallSince = 0;
    recoveryAttemptedEndedKey = '';
    expectTrackStart(9000);
  };

  window.__ytmSetPaused = (paused) => {
    userPaused = Boolean(paused);
    if (userPaused) {
      pendingTrackStartUntil = 0;
      endedStallSince = 0;
    } else {
      endedStallSince = 0;
      recoveryAttemptedEndedKey = '';
      expectTrackStart(6000);
    }
  };

  window.__ytmNotePlayPause = () => {
    const v = document.querySelector('video');
    window.__ytmSetPaused(Boolean(v && !v.paused && !v.ended));
  };

  function dismissYouTherePrompt() {
    const btns = document.querySelectorAll(
      'ytmusic-you-there-renderer #confirm-button button, ytmusic-you-there-renderer yt-button-renderer button, ytmusic-you-there-renderer tp-yt-paper-button'
    );
    for (const btn of btns) {
      if (isElementVisible(btn)) {
        btn.click();
        expectTrackStart(6000);
        nudgeVideoPlay();
        return true;
      }
    }
    return false;
  }

  function recoverTrackTransition(adActive) {
    const curVid = new URLSearchParams(window.location.search).get('v') || '';
    if (curVid && curVid !== lastSeenVideoId) {
      const hadPrev = Boolean(lastSeenVideoId);
      lastSeenVideoId = curVid;
      endedStallSince = 0;
      recoveryAttemptedEndedKey = '';
      if (hadPrev && !userPaused) {
        expectTrackStart(8500);
      }
    }

    dismissYouTherePrompt();
    if (adActive || userPaused) return;

    const video = document.querySelector('video');
    if (!video) return;

    if (!video.paused && !video.ended) {
      endedStallSince = 0;
      recoveryAttemptedEndedKey = '';
      if (video.currentTime >= 1.5) {
        pendingTrackStartUntil = 0;
      }
      return;
    }

    if (!video.ended && video.paused) {
      if (Date.now() < pendingTrackStartUntil && video.currentTime < 2.0) {
        nudgeVideoPlay();
      }
      return;
    }

    if (video.ended) {
      if (!endedStallSince) endedStallSince = Date.now();
      if (Date.now() - endedStallSince < 1600) return;

      const playerBar = document.querySelector('ytmusic-player-bar');
      const queue = playerBar?.queue;
      const items = queue?.getItems?.() || [];
      const curIdx =
        typeof queue?.getCurrentItemIndex === 'function' ? queue.getCurrentItemIndex() : -1;
      const endedKey = `${curVid}|${curIdx}|${
        Number.isFinite(video.duration) ? video.duration.toFixed(1) : '0'
      }`;
      if (recoveryAttemptedEndedKey === endedKey) return;
      recoveryAttemptedEndedKey = endedKey;

      const rawRepeat = String(playerBar?.repeatMode ?? queue?.repeatMode ?? '').toUpperCase();
      if (rawRepeat === 'ONE' || rawRepeat === 'REPEAT_ONE') {
        expectTrackStart(8500);
        const mp = document.querySelector('#movie_player');
        if (mp && typeof mp.seekTo === 'function') mp.seekTo(0, true);
        else video.currentTime = 0;
        nudgeVideoPlay();
        return;
      }

      const nextBtn = document.querySelector('ytmusic-player-bar .next-button');
      const nextBtnEnabled = Boolean(
        nextBtn && !nextBtn.disabled && nextBtn.getAttribute('aria-disabled') !== 'true'
      );
      const hasNextInList = curIdx >= 0 && curIdx + 1 < items.length;
      const repeatAllWrap = (rawRepeat === 'ALL' || rawRepeat === 'REPEAT_ALL') && items.length > 0;
      const autoplayOn = Boolean(queue?.store?.getState?.()?.queue?.autoplay);
      if (!hasNextInList && !repeatAllWrap && !(autoplayOn && nextBtnEnabled)) return;

      expectTrackStart(9000);
      if (nextBtnEnabled) {
        nextBtn.click();
      }
      setTimeout(() => {
        const nowVid = new URLSearchParams(window.location.search).get('v') || '';
        const nowVideo = document.querySelector('video');
        if (
          !userPaused &&
          nowVideo?.ended &&
          nowVid === curVid &&
          typeof queue?.selectQueueItem === 'function'
        ) {
          const fallbackIdx = hasNextInList ? curIdx + 1 : repeatAllWrap ? 0 : -1;
          if (fallbackIdx >= 0 && items[fallbackIdx]) {
            queue.selectQueueItem(items[fallbackIdx]);
            [150, 700].forEach((delay) => setTimeout(() => nudgeVideoPlay(), delay));
          }
        }
      }, 750);
    }
  }

  function hookVideo() {
    const video = document.querySelector('video');
    if (video && !video.__ytmHooked) {
      video.__ytmHooked = true;
      video.addEventListener('ended', () => {
        if (!userPaused) {
          endedStallSince = Date.now();
          expectTrackStart(9000);
        }
        emitPlayback(true);
      });
      ['loadedmetadata', 'canplay'].forEach((ev) => {
        video.addEventListener(ev, () => {
          enforceVideoGain();
          if (!userPaused && !video.ended && video.paused && Date.now() < pendingTrackStartUntil) {
            nudgeVideoPlay();
          }
          emitPlayback(true);
        });
      });
      video.addEventListener('playing', () => {
        enforceVideoGain();
        if (!isAdShowing()) {
          endedStallSince = 0;
          recoveryAttemptedEndedKey = '';
        }
        emitPlayback(true);
      });
      ['play', 'pause', 'seeked', 'volumechange'].forEach((ev) => {
        video.addEventListener(ev, () => {
          if (ev === 'volumechange' || ev === 'play') enforceVideoGain();
          emitPlayback(true);
        });
      });
    }
  }

  setInterval(() => {
    hookVideo();
    restorePersistedVolume();
    enforceVideoGain();
    if (window.ytInitialPlayerResponse) {
      pruneAdsFromObj(window.ytInitialPlayerResponse);
    }
    const adActive = handleActiveAd();
    recoverTrackTransition(adActive);
    emitPlayback(adActive, adActive);
  }, 400);

  window.__ytmEmitPlayback = () => emitPlayback(true);

  emitPlayback(true);
})();
