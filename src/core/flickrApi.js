const FLICKR_ENDPOINT = 'https://api.flickr.com/services/rest/';

let preferredTransport = 'fetch'; // switches to 'jsonp' automatically if CORS blocks fetch
let jsonpSeq = 0;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

function buildQuery(apiKey, method, params = {}, extra = {}) {
  const sp = new URLSearchParams({
    method,
    api_key: apiKey.trim(),
    format: 'json',
    ...Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ),
    ...extra
  });
  return `${FLICKR_ENDPOINT}?${sp.toString()}`;
}

function callJsonp(apiKey, method, params, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const cbName = `__bfJsonp_${Date.now()}_${++jsonpSeq}`;
    const url = buildQuery(apiKey, method, params, { jsoncallback: cbName });
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Timeout Flickr API (${method})`));
    }, 20000);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    window[cbName] = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      resolve(payload);
    };

    script.async = true;
    script.src = url;
    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error(`Erreur réseau Flickr API (${method})`));
    };

    document.head.appendChild(script);
  });
}

async function callFetch(apiKey, method, params, signal) {
  const url = buildQuery(apiKey, method, params, { nojsoncallback: '1' });
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} (${method})`);
    err.httpStatus = res.status;
    throw err;
  }
  return res.json();
}

export async function flickrCall(apiKey, method, params = {}, opts = {}) {
  const { signal, onRequest } = opts;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Clé API Flickr manquante');
  }

  const maxRetries = 3;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    onRequest?.();

    let data;
    try {
      if (preferredTransport === 'fetch') {
        try {
          data = await callFetch(apiKey, method, params, signal);
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          // Automatic CORS/network fallback to JSONP
          if (!err.httpStatus) {
            preferredTransport = 'jsonp';
            data = await callJsonp(apiKey, method, params, signal);
          } else {
            throw err;
          }
        }
      } else {
        data = await callJsonp(apiKey, method, params, signal);
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (attempt < maxRetries) {
        await sleep(800 * (attempt + 1), signal);
        continue;
      }
      throw err;
    }

    if (data && data.stat === 'ok') {
      return data;
    }

    const code = Number(data?.code || 0);
    const msg = data?.message || 'Erreur inconnue Flickr API';
    // Rate limit / service temporarily unavailable -> backoff
    if ((code === 105 || code === 429 || code === 503) && attempt < maxRetries) {
      await sleep(2500 * (attempt + 1), signal);
      continue;
    }
    const apiErr = new Error(`Flickr API [${code}]: ${msg}`);
    apiErr.flickrCode = code;
    throw apiErr;
  }
}

export function buildBuddyIconUrl(nsid, iconserver, iconfarm) {
  const srv = Number(iconserver || 0);
  if (srv > 0 && nsid) {
    // Flickr CDN requires literal '@' in NSIDs (e.g. 12345@N01); '%40' returns HTTP 500
    const safeNsid = String(nsid).trim().replace(/[^0-9A-Za-z@._-]/g, '');
    if (!safeNsid) return '';
    return `https://live.staticflickr.com/${srv}/buddyicons/${safeNsid}.jpg`;
  }
  return '';
}

export function buildProfileUrl(nsid, pathAlias = '') {
  const slug = pathAlias || nsid;
  return slug ? `https://www.flickr.com/people/${encodeURIComponent(slug).replace(/%40/g, '@')}/` : 'https://www.flickr.com/';
}

export function buildPhotoUrl(ownerNsid, photoId) {
  return `https://www.flickr.com/photos/${encodeURIComponent(ownerNsid).replace(/%40/g, '@')}/${encodeURIComponent(photoId)}/`;
}

export async function resolveFlickrUser(apiKey, rawInput, opts = {}) {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('Veuillez renseigner votre pseudo, NSID ou URL de profil Flickr.');
  }

  let nsid = '';

  // Direct NSID like 12345678@N04
  if (/^\d+@N\d+$/i.test(input)) {
    nsid = input;
  } else if (/^https?:\/\//i.test(input) || /flickr\.com\//i.test(input)) {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const res = await flickrCall(apiKey, 'flickr.urls.lookupUser', { url: normalized }, opts);
    nsid = res?.user?.id || '';
  } else {
    // Try username lookup first, then URL lookup as fallback (for path alias)
    try {
      const res = await flickrCall(apiKey, 'flickr.people.findByUsername', { username: input }, opts);
      nsid = res?.user?.nsid || res?.user?.id || '';
    } catch {
      const urlGuess = `https://www.flickr.com/photos/${encodeURIComponent(input)}/`;
      const res = await flickrCall(apiKey, 'flickr.urls.lookupUser', { url: urlGuess }, opts);
      nsid = res?.user?.id || '';
    }
  }

  if (!nsid) {
    throw new Error('Impossible de trouver ce compte Flickr.');
  }

  const infoRes = await flickrCall(apiKey, 'flickr.people.getInfo', { user_id: nsid }, opts);
  const p = infoRes?.person || {};
  return {
    nsid: p.nsid || nsid,
    username: p.username?._content || input,
    realname: p.realname?._content || '',
    pathAlias: p.path_alias || '',
    isPro: Boolean(Number(p.ispro || 0)),
    iconserver: p.iconserver || '0',
    iconfarm: p.iconfarm || 0,
    photoCount: Number(p.photos?.count?._content || 0)
  };
}

const HD_EXTRAS_LIST = 'url_o,url_6k,url_5k,url_4k,url_3k,url_k,url_h,url_l,url_c,url_z,url_m,url_n,url_q';

function isWebDisplayableImageUrl(url) {
  if (!url) return false;
  return !/\.(tif|tiff|psd|raw|dng|cr2|nef|arw|heic|heif)(\?|$)/i.test(String(url));
}

function pickBestFlickrHdUrl(ph, maxTargetDim = 4200) {
  if (!ph || typeof ph !== 'object') return '';
  const suffixes = ['6k', '5k', '4k', '3k', 'k', 'h', 'l', 'c', 'z', 'o'];
  let bestWithin = '';
  let bestWithinDim = 0;
  let fallbackUrl = '';
  let fallbackDim = Infinity;

  for (const s of suffixes) {
    const u = ph[`url_${s}`];
    if (!u || !isWebDisplayableImageUrl(u)) continue;
    const dim = Math.max(Number(ph[`width_${s}`] || 0), Number(ph[`height_${s}`] || 0));
    if (dim > 0 && dim <= maxTargetDim) {
      if (dim > bestWithinDim || (dim === bestWithinDim && s !== 'o')) {
        bestWithinDim = dim;
        bestWithin = String(u);
      }
    } else if (dim > maxTargetDim) {
      if (dim < fallbackDim) {
        fallbackDim = dim;
        fallbackUrl = String(u);
      }
    } else if (!bestWithin && !fallbackUrl) {
      fallbackUrl = String(u);
    }
  }
  return bestWithin || fallbackUrl;
}

export async function fetchAllPublicPhotos(apiKey, userId, opts = {}) {
  const photos = [];
  let page = 1;
  let pages = 1;
  const maxPhotos = Number(opts.maxPhotos || 0);
  const perPage = maxPhotos > 0 ? Math.min(500, maxPhotos) : 500;
  const extras = `count_faves,count_comments,views,tags,date_upload,date_taken,description,url_sq,${HD_EXTRAS_LIST}`;

  while (page <= pages) {
    const res = await flickrCall(
      apiKey,
      'flickr.people.getPublicPhotos',
      { user_id: userId, per_page: perPage, page, extras },
      opts
    );
    const box = res?.photos;
    pages = Number(box?.pages || 1);
    const list = box?.photo || [];
    for (const ph of list) {
      photos.push({
        id: String(ph.id),
        title: ph.title || '(Sans titre)',
        description: cleanFeedDescription(ph.description?._content || ''),
        dateUpload: Number(ph.dateupload || 0),
        dateTaken: ph.datetaken || '',
        views: Number(ph.views || 0),
        countFaves: ph.count_faves !== undefined ? Number(ph.count_faves) : null,
        countComments: ph.count_comments !== undefined ? Number(ph.count_comments) : null,
        tags: ph.tags ? String(ph.tags).trim().split(/\s+/).filter(Boolean) : [],
        urlSq: ph.url_sq || '',
        urlQ: ph.url_q || ph.url_sq || '',
        urlM: ph.url_m || ph.url_q || '',
        urlL: ph.url_l || ph.url_c || ph.url_z || ph.url_m || '',
        urlHd: pickBestFlickrHdUrl(ph),
        urlPage: buildPhotoUrl(userId, ph.id)
      });
      if (maxPhotos > 0 && photos.length >= maxPhotos) break;
    }
    opts.onProgress?.({ page, pages: maxPhotos > 0 ? Math.min(pages, Math.ceil(maxPhotos / perPage)) : pages, count: photos.length });
    if (maxPhotos > 0 && photos.length >= maxPhotos) break;
    page++;
  }
  return photos;
}

export async function fetchPhotoFavorites(apiKey, photoId, opts = {}) {
  const existingFaves = Array.isArray(opts.existingFaves) ? opts.existingFaves : [];
  const canStopEarly = Boolean(opts.canStopEarly && existingFaves.length > 0);
  const expectedDelta = Math.max(1, Number(opts.expectedDelta || 1));
  const existingNsids = canStopEarly ? new Set(existingFaves.map((f) => String(f.nsid))) : null;

  const faves = [];
  let page = 1;
  let pages = 1;
  let stoppedEarly = false;
  let newUniqueSeen = 0;
  let consecutiveKnown = 0;

  while (page <= pages) {
    const res = await flickrCall(
      apiKey,
      'flickr.photos.getFavorites',
      { photo_id: photoId, per_page: 50, page },
      opts
    );
    const box = res?.photo;
    pages = Number(box?.pages || 1);
    const people = box?.person || [];
    for (const person of people) {
      const nsid = String(person.nsid);
      faves.push({
        nsid,
        username: person.username || nsid,
        realname: person.realname || '',
        favedate: Number(person.favedate || 0),
        iconserver: person.iconserver || '0',
        iconfarm: Number(person.iconfarm || 0)
      });
      if (canStopEarly) {
        if (existingNsids.has(nsid)) {
          consecutiveKnown++;
        } else {
          newUniqueSeen++;
          consecutiveKnown = 0;
        }
      }
    }
    if (canStopEarly && page < pages && newUniqueSeen >= expectedDelta && consecutiveKnown >= 5) {
      stoppedEarly = true;
      break;
    }
    page++;
    if (page > 60) break; // safety cap (3000 faves on single photo)
  }

  if (stoppedEarly) {
    const mergedMap = new Map();
    for (const f of existingFaves) {
      if (f?.nsid) mergedMap.set(String(f.nsid), f);
    }
    for (const f of faves) {
      mergedMap.set(String(f.nsid), f);
    }
    return Array.from(mergedMap.values()).sort((a, b) => Number(b.favedate || 0) - Number(a.favedate || 0));
  }
  return faves;
}

export async function fetchPhotoComments(apiKey, photoId, opts = {}) {
  const res = await flickrCall(
    apiKey,
    'flickr.photos.comments.getList',
    { photo_id: photoId },
    opts
  );
  const list = res?.comments?.comment || [];
  return list.map((c) => ({
    id: String(c.id),
    author: String(c.author),
    authorname: c.authorname || c.author,
    realname: c.realname || '',
    datecreate: Number(c.datecreate || 0),
    content: c._content || ''
  }));
}

export async function fetchUserAlbums(apiKey, userId, opts = {}) {
  const existingAlbums = Array.isArray(opts.existingAlbums) ? opts.existingAlbums : [];
  const prevById = new Map(existingAlbums.map((a) => [String(a.id), a]));
  const albums = [];
  let page = 1;
  let pages = 1;
  while (page <= pages) {
    const res = await flickrCall(
      apiKey,
      'flickr.photosets.getList',
      { user_id: userId, per_page: 500, page },
      opts
    );
    const box = res?.photosets;
    pages = Number(box?.pages || 1);
    const sets = box?.photoset || [];
    for (const s of sets) {
      albums.push({
        id: String(s.id),
        title: s.title?._content || '(Sans titre)',
        description: s.description?._content || '',
        photoCount: Number(s.photos || 0),
        dateUpdate: Number(s.date_update || 0),
        photoIds: []
      });
    }
    page++;
  }

  for (let i = 0; i < albums.length; i++) {
    const album = albums[i];
    const prev = prevById.get(album.id);
    if (
      prev &&
      Array.isArray(prev.photoIds) &&
      Number(prev.dateUpdate || 0) > 0 &&
      Number(prev.dateUpdate) === album.dateUpdate &&
      Number(prev.photoCount || 0) === album.photoCount &&
      prev.photoIds.length === album.photoCount
    ) {
      album.photoIds = [...prev.photoIds];
      opts.onAlbumProgress?.(i + 1, albums.length);
      continue;
    }

    let p = 1;
    let totalPages = 1;
    while (p <= totalPages) {
      try {
        const res = await flickrCall(
          apiKey,
          'flickr.photosets.getPhotos',
          { photoset_id: album.id, user_id: userId, per_page: 500, page: p },
          opts
        );
        const setBox = res?.photoset;
        totalPages = Number(setBox?.pages || 1);
        for (const ph of setBox?.photo || []) {
          album.photoIds.push(String(ph.id));
        }
      } catch {
        break;
      }
      p++;
    }
    opts.onAlbumProgress?.(i + 1, albums.length);
  }
  return albums;
}

export async function fetchPublicContacts(apiKey, userId, opts = {}) {
  const contacts = {};
  let page = 1;
  let pages = 1;
  while (page <= pages) {
    const res = await flickrCall(
      apiKey,
      'flickr.contacts.getPublicList',
      { user_id: userId, per_page: 1000, page },
      opts
    );
    const box = res?.contacts;
    pages = Number(box?.pages || 1);
    for (const c of box?.contact || []) {
      const nsid = String(c.nsid);
      contacts[nsid] = {
        nsid,
        username: c.username || nsid,
        realname: c.realname || '',
        iconserver: c.iconserver || '0',
        iconfarm: Number(c.iconfarm || 0),
        isPrivate: false
      };
    }
    page++;
  }
  return contacts;
}

/**
 * Fetches contacts via OAuth 1.0a relay (`flickr.contacts.getList`, including private contacts)
 * when `syncPrivateContacts` and `oauthRelayUrl` are configured, with automatic fallback
 * to `flickr.contacts.getPublicList`.
 */
export async function fetchContacts(apiKey, userId, opts = {}) {
  const relayUrl = String(opts.oauthRelayUrl || '').trim().replace(/\/+$/, '');
  const isGasRelay = /script\.google\.com\/macros\/s\//i.test(relayUrl);
  const sessionToken = String(opts.oauthSessionToken || '').trim();
  const canUseRelay = Boolean(opts.syncPrivateContacts && relayUrl && (!isGasRelay || sessionToken));
  if (canUseRelay) {
    try {
      const contacts = {};
      let page = 1;
      let pages = 1;
      while (page <= pages) {
        opts.onRequest?.();
        let res;
        if (isGasRelay) {
          res = await fetch(relayUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'contacts',
              sessionToken,
              page,
              per_page: 1000
            }),
            redirect: 'follow',
            signal: opts.signal,
            credentials: 'omit'
          });
        } else {
          const url = `${relayUrl}/contacts?page=${page}&per_page=1000`;
          res = await fetch(url, { signal: opts.signal, credentials: 'omit' });
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (isGasRelay && !data?.ok) throw new Error(data?.error || 'OAuth non connecté');
        const box = data?.contacts;
        const list = Array.isArray(box?.contact) ? box.contact : Array.isArray(data?.contacts) ? data.contacts : [];
        pages = Number(box?.pages || 1);
        for (const c of list) {
          const nsid = String(c.nsid || '');
          if (!nsid) continue;
          contacts[nsid] = {
            nsid,
            username: c.username || nsid,
            realname: c.realname || '',
            iconserver: c.iconserver || '0',
            iconfarm: Number(c.iconfarm || 0),
            isPrivate: Boolean(c.isPrivate || c.private || Number(c.ignored || 0) === 1)
          };
        }
        page++;
      }
      // Cross-check public list so contacts absent from public list are tagged isPrivate: true
      try {
        const pubContacts = await fetchPublicContacts(apiKey, userId, opts);
        for (const [nsid, entry] of Object.entries(contacts)) {
          if (!pubContacts[nsid]) entry.isPrivate = true;
        }
      } catch {
        // Keep relay-provided flags
      }
      return { contacts, includesPrivate: true };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      // Fallback to public contacts list
      const contacts = await fetchPublicContacts(apiKey, userId, opts);
      return { contacts, includesPrivate: false, fallback: true };
    }
  }
  const contacts = await fetchPublicContacts(apiKey, userId, opts);
  return { contacts, includesPrivate: false };
}

export async function fetchGivenFavorites(apiKey, userId, opts = {}) {
  const minFaveDate = Math.max(0, Math.floor(Number(opts.minFaveDate || 0)));
  const existingGiven = Array.isArray(opts.existingGiven) ? opts.existingGiven : [];
  const isIncremental = minFaveDate > 0 && existingGiven.length > 0;
  const given = [];
  let page = 1;
  let pages = 1;
  const maxPages = Number(opts.maxPages || 20); // up to 10,000 given favorites to protect hourly rate limit
  let oldestFetchedTs = Infinity;

  while (page <= pages && page <= maxPages) {
    // Query newest-first without server-side min_fave_date (which has known Flickr API quirks)
    // and stop paginating client-side as soon as we pass minFaveDate.
    const params = {
      user_id: userId,
      per_page: 500,
      page,
      extras: 'owner_name,date_faved,url_q,url_m,url_n,url_z'
    };
    const res = await flickrCall(apiKey, 'flickr.favorites.getPublicList', params, opts);
    const box = res?.photos;
    pages = Number(box?.pages || 1);
    const list = box?.photo || [];
    if (!list.length) break;

    let pageOldestTs = Infinity;
    for (const ph of list) {
      const favedate = Number(ph.date_faved || 0);
      if (favedate > 0 && favedate < pageOldestTs) pageOldestTs = favedate;
      if (favedate > 0 && favedate < oldestFetchedTs) oldestFetchedTs = favedate;
      if (String(ph.owner) === String(userId)) continue;
      given.push({
        photoId: String(ph.id),
        owner: String(ph.owner),
        ownername: ph.ownername || ph.owner,
        title: ph.title || '',
        favedate,
        urlQ: ph.url_q || '',
        urlM: ph.url_m || ph.url_z || ph.url_n || ''
      });
    }
    opts.onProgress?.(page, Math.min(pages, maxPages), given.length);
    if (isIncremental && pageOldestTs <= minFaveDate) {
      break;
    }
    page++;
  }

  if (isIncremental) {
    const nowSec = Math.floor(Date.now() / 1000);
    const freshIds = new Set(given.map((item) => String(item.photoId)));
    const mergedMap = new Map();
    for (const item of existingGiven) {
      if (!item?.photoId) continue;
      const pid = String(item.photoId);
      const ts = Number(item.favedate || 0);
      // Drop items inside the freshly fetched window that were unliked on Flickr (keep a 90s grace window for just-added local likes)
      if (Number.isFinite(oldestFetchedTs) && ts > oldestFetchedTs && ts < nowSec - 90 && !freshIds.has(pid)) {
        continue;
      }
      mergedMap.set(pid, item);
    }
    for (const item of given) {
      mergedMap.set(String(item.photoId), item);
    }
    return Array.from(mergedMap.values()).sort((a, b) => Number(b.favedate || 0) - Number(a.favedate || 0));
  }
  return given;
}

function cleanFeedDescription(raw) {
  if (!raw) return '';
  let txt = String(raw);
  txt = txt.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '');
  txt = txt
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  txt = txt.replace(/\n{3,}/g, '\n\n').trim();
  return txt.length > 1200 ? `${txt.slice(0, 1200)}…` : txt;
}

/**
 * Fetches the latest public photos published by any Flickr user (1 API request).
 */
export async function fetchContactsFeed(apiKey, userId, opts = {}) {
  const count = Math.min(50, Math.max(10, Number(opts.count || 50)));
  const extras = `date_upload,date_taken,description,owner_name,icon_server,views,count_faves,count_comments,tags,${HD_EXTRAS_LIST}`;
  const res = await flickrCall(
    apiKey,
    'flickr.photos.getContactsPublicPhotos',
    {
      user_id: userId,
      count,
      just_friends: 0,
      single_photo: 0,
      include_self: 0,
      extras
    },
    opts
  );
  const list = res?.photos?.photo || [];
  return list
    .map((p) => {
      const owner = String(p.owner || '');
      const id = String(p.id || '');
      return {
        id,
        owner,
        ownername: p.ownername || p.username || owner,
        iconserver: String(p.iconserver || '0'),
        iconfarm: Number(p.iconfarm || 0),
        title: p.title || 'Sans titre',
        description: cleanFeedDescription(p.description?._content || ''),
        dateUpload: Number(p.dateupload || 0),
        dateTaken: p.datetaken ? String(p.datetaken) : '',
        views: Number(p.views || 0),
        countFaves: p.count_faves !== undefined ? Number(p.count_faves) : null,
        countComments: p.count_comments !== undefined ? Number(p.count_comments) : null,
        tags: p.tags ? String(p.tags).split(/\s+/).filter(Boolean).slice(0, 12) : [],
        urlHd: pickBestFlickrHdUrl(p),
        urlL: p.url_l || p.url_c || p.url_z || p.url_m || '',
        urlM: p.url_m || p.url_z || p.url_n || '',
        urlQ: p.url_q || p.url_m || '',
        urlPage: buildPhotoUrl(owner, id)
      };
    })
    .filter((p) => p.id && p.owner)
    .sort((a, b) => b.dateUpload - a.dateUpload);
}

/**
 * Fetches ALL of Flickr's latest daily Explore (Interestingness) photos (up to 500/day, paginated if needed)
 * with full display metadata.
 */
export async function fetchExploreTodayFeed(apiKey, opts = {}) {
  const perPage = Math.min(500, Math.max(20, Number(opts.perPage || 500)));
  const maxPages = Math.min(10, Math.max(1, Number(opts.maxPages || 10)));
  const extras = `date_upload,date_taken,description,owner_name,icon_server,views,count_faves,count_comments,tags,${HD_EXTRAS_LIST}`;
  const out = [];
  const seenIds = new Set();
  let page = 1;
  let pages = 1;

  while (page <= pages && page <= maxPages) {
    const params = { per_page: perPage, page, extras };
    if (opts.dateIso) params.date = opts.dateIso;
    const res = await flickrCall(apiKey, 'flickr.interestingness.getList', params, opts);
    const box = res?.photos;
    pages = Math.max(1, Number(box?.pages || 1));
    const list = box?.photo || [];
    if (!list.length) break;

    for (const p of list) {
      const owner = String(p.owner || '');
      const id = String(p.id || '');
      if (!id || !owner || seenIds.has(id)) continue;
      seenIds.add(id);
      out.push({
        id,
        owner,
        ownername: p.ownername || p.username || owner,
        iconserver: String(p.iconserver || '0'),
        iconfarm: Number(p.iconfarm || 0),
        title: p.title || 'Sans titre',
        description: cleanFeedDescription(p.description?._content || ''),
        dateUpload: Number(p.dateupload || 0),
        dateTaken: p.datetaken ? String(p.datetaken) : '',
        views: Number(p.views || 0),
        countFaves: p.count_faves !== undefined ? Number(p.count_faves) : null,
        countComments: p.count_comments !== undefined ? Number(p.count_comments) : null,
        tags: p.tags ? String(p.tags).split(/\s+/).filter(Boolean).slice(0, 12) : [],
        urlHd: pickBestFlickrHdUrl(p),
        urlL: p.url_l || p.url_c || p.url_z || p.url_m || '',
        urlM: p.url_m || p.url_z || p.url_n || '',
        urlQ: p.url_q || p.url_m || '',
        urlPage: buildPhotoUrl(owner, id),
        exploreRank: out.length + 1
      });
    }
    page++;
  }
  return out;
}

/**
 * Fetches all available Flickr image sizes for a single photo (1 fast API call)
 * and returns the highest-resolution web-displayable image URL available (including Original/6K/4K/2048/1600/1024).
 * When an OAuth relay + session token are provided, queries signed `flickr.photos.getSizes` first so
 * download-restricted owner photos still unlock full HD / Original resolutions.
 */
export async function fetchPhotoBestHdUrl(apiKey, photoId, opts = {}) {
  const pid = String(photoId || '').trim();
  if (!pid) return null;

  let rawSizes = null;
  const relayUrl = String(opts.relayUrl || '').trim();
  const oauthSessionToken = String(opts.oauthSessionToken || '').trim();
  if (relayUrl && oauthSessionToken) {
    try {
      const relayRes = await callGasRelayPost(
        relayUrl,
        { action: 'photo_sizes', sessionToken: oauthSessionToken, photo_id: pid },
        opts
      );
      if (relayRes?.ok && Array.isArray(relayRes?.sizes?.size) && relayRes.sizes.size.length) {
        rawSizes = relayRes.sizes.size;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      // Seamless fallback to public flickr.photos.getSizes below
    }
  }

  if (!rawSizes) {
    const res = await flickrCall(
      apiKey,
      'flickr.photos.getSizes',
      { photo_id: pid },
      opts
    );
    rawSizes = res?.sizes?.size || [];
  }

  const maxTargetDim = Math.max(1024, Number(opts.maxTargetDim || 4200));
  const sizes = rawSizes
    .filter((s) => s?.source && s.media !== 'video' && isWebDisplayableImageUrl(s.source))
    .map((s) => ({
      label: String(s.label || ''),
      source: String(s.source),
      width: Number(s.width || 0),
      height: Number(s.height || 0),
      maxDim: Math.max(Number(s.width || 0), Number(s.height || 0))
    }));
  if (!sizes.length) return null;

  // Prefer the largest size that stays within maxTargetDim (2.5x screen size: ~2048px phone, ~3K/4K desktop)
  // preferring optimized Flickr JPEG derivatives over Original on ties or when close
  const withinCap = sizes
    .filter((s) => s.maxDim > 0 && s.maxDim <= maxTargetDim)
    .sort((a, b) => {
      if (b.maxDim !== a.maxDim) return b.maxDim - a.maxDim;
      const aOrig = a.label === 'Original' ? 1 : 0;
      const bOrig = b.label === 'Original' ? 1 : 0;
      return aOrig - bOrig;
    });
  if (withinCap.length) return withinCap[0];

  // If every available size exceeds maxTargetDim, pick the smallest one above the cap (never needlessly huge)
  const aboveCap = sizes
    .filter((s) => s.maxDim > maxTargetDim)
    .sort((a, b) => a.maxDim - b.maxDim);
  if (aboveCap.length) return aboveCap[0];

  sizes.sort((a, b) => b.maxDim - a.maxDim);
  return sizes[0];
}

export async function fetchUserRecentPublicPhotos(apiKey, targetUserId, opts = {}) {
  const perPage = Number(opts.perPage || 24);
  const res = await flickrCall(
    apiKey,
    'flickr.people.getPublicPhotos',
    {
      user_id: targetUserId,
      per_page: perPage,
      page: 1,
      extras: `date_upload,date_taken,description,tags,views,count_faves,count_comments,${HD_EXTRAS_LIST}`
    },
    opts
  );
  const box = res?.photos;
  const list = box?.photo || [];
  return {
    total: Number(box?.total || list.length),
    photos: list.map((ph) => ({
      photoId: String(ph.id),
      title: ph.title || '(Sans titre)',
      description: cleanFeedDescription(ph.description?._content || ''),
      dateUpload: Number(ph.dateupload || 0),
      dateTaken: ph.datetaken ? String(ph.datetaken) : '',
      views: Number(ph.views || 0),
      countFaves: ph.count_faves !== undefined ? Number(ph.count_faves) : null,
      countComments: ph.count_comments !== undefined ? Number(ph.count_comments) : null,
      tags: ph.tags ? String(ph.tags).trim().split(/\s+/).filter(Boolean).slice(0, 12) : [],
      urlHd: pickBestFlickrHdUrl(ph),
      urlL: ph.url_l || ph.url_c || ph.url_z || ph.url_m || '',
      urlM: ph.url_m || ph.url_z || ph.url_n || '',
      urlQ: ph.url_q || '',
      urlPage: buildPhotoUrl(targetUserId, ph.id)
    }))
  };
}

let _decodeArea = null;
export function decodeHtmlEntities(str) {
  let cur = String(str ?? '');
  if (!cur.includes('&')) return cur;
  for (let pass = 0; pass < 3; pass++) {
    let next;
    if (typeof document !== 'undefined') {
      if (!_decodeArea) _decodeArea = document.createElement('textarea');
      _decodeArea.innerHTML = cur;
      next = _decodeArea.value;
    } else {
      next = cur
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0*39;|&apos;/g, "'")
        .replace(/&nbsp;/g, ' ');
    }
    if (next === cur) break;
    cur = next;
    if (!cur.includes('&')) break;
  }
  return cur;
}

export async function fetchPublicGroups(apiKey, userId, opts = {}) {
  const res = await flickrCall(
    apiKey,
    'flickr.people.getPublicGroups',
    { user_id: userId, invitation_only: 1 },
    opts
  );
  const rawNode = res?.groups?.group;
  const raw = Array.isArray(rawNode) ? rawNode : rawNode ? [rawNode] : [];
  return raw
    .map((g) => {
      const membersNum = Number(g.members || 0);
      const throttled = g.throttle && g.throttle.mode && g.throttle.mode !== 'none';
      let limit = '';
      if (throttled) {
        const modeMap = { day: '/j', week: '/sem', month: '/mois', ever: ' max' };
        limit = `${g.throttle.count || 1}${modeMap[g.throttle.mode] || ''}`;
      }
      return {
        id: String(g.nsid || g.id),
        name: decodeHtmlEntities(g.name || '(Groupe sans nom)'),
        members: membersNum,
        poolCount: Number(g.pool_count || g.thepool_count || 0),
        limit,
        moderated: Boolean(Number(g.ispoolmoderated ?? g.is_moderated ?? g.moderated ?? 0)),
        iconserver: g.iconserver || '0',
        iconfarm: Number(g.iconfarm || 0)
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

/**
 * Fallback discovery when flickr.people.getPublicGroups returns 0 groups
 * (e.g. Flickr profile privacy hides the joined-groups list):
 * inspects recent public photos via flickr.photos.getAllContexts to collect
 * all group pools those photos belong to.
 */
export async function fetchGroupsFromPhotoContexts(apiKey, photoIds = [], opts = {}) {
  const sample = photoIds.slice(0, 45);
  if (!sample.length) return [];

  const found = new Map();
  let cursor = 0;
  let processed = 0;
  const concurrency = 4;

  async function worker() {
    while (cursor < sample.length) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const pid = sample[cursor++];
      try {
        const res = await flickrCall(
          apiKey,
          'flickr.photos.getAllContexts',
          { photo_id: pid },
          opts
        );
        const rawPool = res?.pool;
        const pools = Array.isArray(rawPool) ? rawPool : rawPool ? [rawPool] : [];
        for (const p of pools) {
          const gid = String(p.id || p.nsid || '');
          if (!gid || found.has(gid)) continue;
          found.set(gid, {
            id: gid,
            name: decodeHtmlEntities(p.title || p.name || '(Groupe sans nom)'),
            members: Number(p.members || 0),
            poolCount: Number(p.count || p.pool_count || 0),
            limit: '',
            moderated: Boolean(Number(p.ispoolmoderated || 0)),
            iconserver: p.iconserver || '0',
            iconfarm: Number(p.iconfarm || 0)
          });
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err;
      }
      processed++;
      opts.onProgress?.(processed, sample.length, found.size);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, sample.length) }, () => worker())
  );

  const groupsList = Array.from(found.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
  );

  // Enrich discovered groups with real iconserver/members/throttle via flickr.groups.getInfo
  const missingIcon = groupsList.filter((g) => Number(g.iconserver || 0) === 0).slice(0, 60);
  if (missingIcon.length) {
    let iCursor = 0;
    async function infoWorker() {
      while (iCursor < missingIcon.length) {
        if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const g = missingIcon[iCursor++];
        try {
          const info = await flickrCall(apiKey, 'flickr.groups.getInfo', { group_id: g.id }, opts);
          const gr = info?.group;
          if (gr) {
            g.iconserver = String(gr.iconserver || '0');
            g.iconfarm = Number(gr.iconfarm || 0);
            if (gr.members?._content) g.members = Number(gr.members._content) || g.members;
            if (gr.pool_count?._content) g.poolCount = Number(gr.pool_count._content) || g.poolCount;
            if (gr.throttle && gr.throttle.mode && gr.throttle.mode !== 'none') {
              const modeMap = { day: '/j', week: '/sem', month: '/mois', ever: ' max' };
              g.limit = `${gr.throttle.count || 1}${modeMap[gr.throttle.mode] || ''}`;
            }
            if (gr.ispoolmoderated !== undefined) g.moderated = Boolean(Number(gr.ispoolmoderated));
          }
        } catch (err) {
          if (err.name === 'AbortError') throw err;
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(4, missingIcon.length) }, () => infoWorker())
    );
  }

  return groupsList;
}

/**
 * Fetches detailed information for a single Flickr group (description, rules,
 * throttle limit, members, pool count, moderation) via flickr.groups.getInfo.
 */
export async function fetchGroupInfo(apiKey, groupId, opts = {}) {
  const res = await flickrCall(
    apiKey,
    'flickr.groups.getInfo',
    { group_id: groupId },
    opts
  );
  const gr = res?.group;
  if (!gr) {
    throw new Error('Réponse Flickr vide pour ce groupe.');
  }
  const modeMap = { day: '/j', week: '/sem', month: '/mois', ever: ' max' };
  let limit = '';
  if (gr.throttle && gr.throttle.mode && gr.throttle.mode !== 'none') {
    limit = `${gr.throttle.count || 1}${modeMap[gr.throttle.mode] || ''}`;
  }
  const gid = String(gr.id || groupId);
  return {
    id: gid,
    name: decodeHtmlEntities(gr.name?._content || '').replace(/\\+(['"])/g, '$1'),
    description: gr.description?._content || '',
    rules: gr.rules?._content || '',
    members: Number(gr.members?._content || 0),
    poolCount: Number(gr.pool_count?._content || 0),
    iconserver: String(gr.iconserver || '0'),
    iconfarm: Number(gr.iconfarm || 0),
    moderated: gr.ispoolmoderated !== undefined ? Boolean(Number(gr.ispoolmoderated)) : undefined,
    limit,
    throttleMode: gr.throttle?.mode || 'none',
    throttleCount: Number(gr.throttle?.count || 0),
    url: `https://www.flickr.com/groups/${encodeURIComponent(gid)}/`,
    fetchedAt: Date.now()
  };
}

/**
 * Fetches all group pools where a specific photo is currently published
 * using flickr.photos.getAllContexts (1 fast public API request).
 */
export async function fetchPhotoGroups(apiKey, photoId, knownGroups = [], opts = {}) {
  const res = await flickrCall(
    apiKey,
    'flickr.photos.getAllContexts',
    { photo_id: photoId },
    opts
  );
  const knownById = new Map((knownGroups || []).map((g) => [String(g.id), g]));
  const rawPool = res?.pool;
  const pools = Array.isArray(rawPool) ? rawPool : rawPool ? [rawPool] : [];
  const seen = new Set();
  const out = [];
  for (const p of pools) {
    const gid = String(p.id || p.nsid || '');
    if (!gid || seen.has(gid)) continue;
    seen.add(gid);
    const known = knownById.get(gid);
    out.push({
      id: gid,
      name: known?.name || decodeHtmlEntities(p.title || p.name || '(Groupe sans nom)'),
      members: known?.members ?? Number(p.members || 0),
      poolCount: known?.poolCount ?? Number(p.count || p.pool_count || 0),
      limit: known?.limit || '',
      moderated: known?.moderated ?? Boolean(Number(p.ispoolmoderated || 0)),
      iconserver: known?.iconserver || p.iconserver || '0',
      iconfarm: known?.iconfarm || Number(p.iconfarm || 0)
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

/**
 * Fetches the authenticated/target user's activity in a specific public Flickr group:
 * total number of the user's photos in the pool and exact Unix timestamp (`dateadded`)
 * of the most recently added photo. Uses 1 lightweight call (per_page=1).
 */
export async function fetchUserGroupActivity(apiKey, groupId, userId, opts = {}) {
  try {
    const res = await flickrCall(
      apiKey,
      'flickr.groups.pools.getPhotos',
      { group_id: groupId, user_id: userId, per_page: 1, page: 1 },
      opts
    );
    const box = res?.photos || {};
    const total = Number(box.total || 0);
    const first = Array.isArray(box.photo) && box.photo.length ? box.photo[0] : null;
    const lastPostedAt = first ? Number(first.dateadded || 0) : 0;
    return {
      count: Number.isFinite(total) ? total : 0,
      lastPostedAt: Number.isFinite(lastPostedAt) ? lastPostedAt : 0,
      fetchedAt: Date.now()
    };
  } catch {
    return {
      count: null,
      lastPostedAt: null,
      inaccessible: true,
      fetchedAt: Date.now()
    };
  }
}

function toUtcDateIso(unixSec) {
  const d = new Date(unixSec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const IN_EXPLORE_GROUP_ID = '2389839@N23';

/**
 * Fetches Flickr's official Explore (Interestingness) list for a UTC date (YYYY-MM-DD),
 * including views so historical backfill tail slots can be distinguished from genuine Explore hits.
 * Returns { items: [{ id, owner, rank, views }], medianViews: number }.
 */
export async function fetchInterestingnessForDate(apiKey, dateIso = '', opts = {}) {
  const params = { per_page: 500, page: 1, extras: 'views' };
  if (dateIso) params.date = dateIso;
  const res = await flickrCall(apiKey, 'flickr.interestingness.getList', params, opts);
  const list = res?.photos?.photo || [];
  const items = list.map((p, idx) => ({
    id: String(p.id),
    owner: String(p.owner || ''),
    rank: idx + 1,
    views: Number(p.views || 0)
  }));
  let medianViews = 0;
  if (items.length > 0) {
    const sortedViews = items.map((x) => x.views).sort((a, b) => a - b);
    medianViews = sortedViews[Math.floor(sortedViews.length / 2)] || 0;
  }
  return { items, medianViews };
}

/**
 * Fetches a user's photos in the official admin-invite-only "in explore" group (2389839@N23).
 * Usually completes in 1 single fast API call and guarantees 0 false positives.
 */
export async function fetchUserInExploreGroupPhotos(apiKey, userId, opts = {}) {
  const out = new Map();
  let page = 1;
  let pages = 1;
  while (page <= pages && page <= 10) {
    const res = await flickrCall(
      apiKey,
      'flickr.groups.pools.getPhotos',
      { group_id: IN_EXPLORE_GROUP_ID, user_id: userId, per_page: 500, page, extras: 'date_upload' },
      opts
    );
    const box = res?.photos;
    pages = Number(box?.pages || 1);
    for (const ph of box?.photo || []) {
      const id = String(ph.id || '');
      if (!id) continue;
      const dateAddedSec = Number(ph.dateadded || 0);
      const dateUploadSec = Number(ph.dateupload || 0);
      out.set(id, {
        id,
        dateAddedSec,
        dateUploadSec,
        dateIso: dateAddedSec > 0 ? toUtcDateIso(dateAddedSec) : (dateUploadSec > 0 ? toUtcDateIso(dateUploadSec) : '')
      });
    }
    page++;
  }
  return out;
}

/**
 * Scans unchecked UTC upload dates (+1 day) against flickr.interestingness.getList
 * to detect photos featured on Flickr Explore with their official date & rank.
 * Caches past checked dates permanently so subsequent checks only query new/recent days.
 */
export async function fetchFollowerStatsViaRelay(relayUrl, userSlugOrNsid, opts = {}) {
  const base = String(relayUrl || '').trim();
  const user = String(userSlugOrNsid || '').trim();
  if (!base) throw new Error('URL du relais Google Apps Script non configurée.');
  if (!user) throw new Error('Profil Flickr non renseigné.');

  opts.onRequest?.();
  const sep = base.includes('?') ? '&' : '?';
  const url = `${base}${sep}action=followers&user=${encodeURIComponent(user)}`;
  const res = await fetch(url, { signal: opts.signal, credentials: 'omit' });
  if (!res.ok) throw new Error(`Erreur relais HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !data.ok || !Number.isFinite(Number(data.followers))) {
    throw new Error(data?.error || 'Impossible de lire le compteur de followers.');
  }
  return {
    count: Number(data.followers),
    following: data.following !== null && data.following !== undefined && Number.isFinite(Number(data.following))
      ? Number(data.following)
      : null,
    source: data.source || 'relay',
    fetchedAt: Number(data.fetchedAt || Date.now())
  };
}

async function callGasRelayPost(relayUrl, payload, opts = {}) {
  const base = String(relayUrl || '').trim();
  if (!base) throw new Error('URL du relais Google Apps Script non configurée.');
  opts.onRequest?.();
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload || {}),
    redirect: 'follow',
    signal: opts.signal,
    credentials: 'omit'
  });
  if (!res.ok) throw new Error(`Erreur relais HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !data.ok) {
    const err = new Error(data?.error || 'Le relais Google Apps Script a retourné une erreur.');
    if (data?.code) err.code = data.code;
    throw err;
  }
  return data;
}

export async function fetchRelayOAuthStatus(relayUrl, sessionToken = '', opts = {}) {
  const base = String(relayUrl || '').trim();
  if (!base) throw new Error('URL du relais Google Apps Script non configurée.');
  const tok = String(sessionToken || '').trim();
  const data = tok
    ? await callGasRelayPost(base, { action: 'oauth_status', sessionToken: tok }, opts)
    : await (async () => {
        const sep = base.includes('?') ? '&' : '?';
        const res = await fetch(`${base}${sep}action=oauth_status&_t=${Date.now()}`, {
          signal: opts.signal,
          credentials: 'omit'
        });
        if (!res.ok) throw new Error(`Erreur relais HTTP ${res.status}`);
        const j = await res.json();
        if (!j || !j.ok) throw new Error(j?.error || 'Statut relais indisponible.');
        return j;
      })();
  return {
    version: data.version || '1.0.0',
    multiUser: Boolean(data.multiUser),
    publicApiKey: String(data.publicApiKey || '').trim(),
    oauthKeysConfigured: Boolean(data.oauthKeysConfigured),
    oauthConnected: Boolean(data.oauthConnected),
    oauthUser: data.oauthUser || '',
    oauthNsid: data.oauthNsid || '',
    checkedAt: Date.now()
  };
}

export async function startRelayOAuth(relayUrl, opts = {}) {
  return callGasRelayPost(relayUrl, { action: 'oauth_start' }, opts);
}

export async function verifyRelayOAuth(relayUrl, flowId = '', verifier = '', opts = {}) {
  return callGasRelayPost(
    relayUrl,
    {
      action: 'oauth_verify',
      flowId: String(flowId || '').trim(),
      verifier: String(verifier || '').trim()
    },
    opts
  );
}

export async function disconnectRelayOAuth(relayUrl, sessionToken = '', opts = {}) {
  return callGasRelayPost(
    relayUrl,
    { action: 'oauth_disconnect', sessionToken: String(sessionToken || '').trim() },
    opts
  );
}

export async function toggleFavoriteViaRelay(relayUrl, sessionToken = '', photoId, shouldLike = true, opts = {}) {
  return callGasRelayPost(
    relayUrl,
    {
      action: shouldLike ? 'favorite' : 'unfavorite',
      sessionToken: String(sessionToken || '').trim(),
      photo_id: String(photoId || '').trim()
    },
    opts
  );
}

export function recordFollowerSnapshot(dataset, stats) {
  if (!dataset || !stats || !Number.isFinite(stats.count)) return;
  dataset.followersStats = {
    count: Number(stats.count),
    following: stats.following ?? null,
    source: stats.source || 'relay',
    fetchedAt: Number(stats.fetchedAt || Date.now())
  };
  if (!Array.isArray(dataset.followersHistory)) dataset.followersHistory = [];
  const ts = dataset.followersStats.fetchedAt;
  const last = dataset.followersHistory[dataset.followersHistory.length - 1];
  const SIX_HOURS_MS = 6 * 3600 * 1000;
  if (last && last.count === dataset.followersStats.count && ts - last.ts < SIX_HOURS_MS) {
    last.ts = ts;
  } else {
    dataset.followersHistory.push({ ts, count: dataset.followersStats.count });
    if (dataset.followersHistory.length > 180) {
      dataset.followersHistory = dataset.followersHistory.slice(-180);
    }
  }
}

export async function scanUserExplorePhotos(
  apiKey,
  userId,
  photosMap,
  existingHits = {},
  existingCheckedDates = {},
  opts = {}
) {
  const hits = {};
  for (const [pid, hit] of Object.entries(existingHits || {})) {
    if (hit && hit.source === 'api' && photosMap?.[pid]) {
      hits[pid] = { ...hit };
    }
  }
  const checked = { ...(existingCheckedDates || {}) };
  const todayUtcSec = Math.floor(Date.now() / 1000);
  const todayIso = toUtcDateIso(todayUtcSec);
  const recentCutoffIso = toUtcDateIso(todayUtcSec - 7 * 86400);

  // Step 1: Query official admin-invite-only "in explore" pool (usually 1 fast request)
  let inExplorePool = new Map();
  try {
    inExplorePool = await fetchUserInExploreGroupPhotos(apiKey, userId, opts);
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
  }

  const candidateSet = new Set();
  const reverifySet = new Set();
  const inExploreRankSet = new Set();
  const sinceDateIso = typeof opts.sinceDateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.sinceDateIso)
    ? opts.sinceDateIso
    : null;
  candidateSet.add(todayIso);
  candidateSet.add(toUtcDateIso(todayUtcSec - 86400));

  for (const [pid, entry] of inExplorePool.entries()) {
    if (!photosMap?.[pid]) continue;
    const prev = hits[pid];
    hits[pid] = {
      date: prev?.date || entry.dateIso || '',
      rank: prev?.rank ?? null,
      source: 'api',
      inExploreGroup: true,
      verifiedV2: true
    };
    const baseTs = entry.dateAddedSec || entry.dateUploadSec || Number(photosMap[pid]?.dateUpload || 0);
    if (baseTs > 0 && !prev?.rank) {
      for (const offsetDays of [-2, -1, 0, 1]) {
        const iso = toUtcDateIso(baseTs + offsetDays * 86400);
        if (iso <= todayIso) {
          candidateSet.add(iso);
          inExploreRankSet.add(iso);
          if (opts.reverifyHits) reverifySet.add(iso);
        }
      }
    }
  }

  for (const ph of Object.values(photosMap || {})) {
    const ts = Number(ph.dateUpload || 0);
    if (!ts) continue;
    // Check -1d (Flickr Pacific Time UTC-8/UTC-7 rollover), 0d, +1d, and +2d
    for (const offsetDays of [-1, 0, 1, 2]) {
      const iso = toUtcDateIso(ts + offsetDays * 86400);
      if (iso <= todayIso) candidateSet.add(iso);
    }
  }

  // Also harvest candidate dates from Explore-related comments so photos made public later
  // are officially verified via flickr.interestingness.getList (never trusting comments directly)
  const commentsMap = opts.commentsMap || null;
  if (commentsMap) {
    for (const [pid, comms] of Object.entries(commentsMap)) {
      if (!photosMap?.[pid] || !Array.isArray(comms)) continue;
      for (const c of comms) {
        const txt = String(c?.content || '');
        if (!/explore/i.test(txt)) continue;
        const urlMatch = txt.match(/flickr\.com\/explore\/interesting\/(\d{4})\/(\d{2})\/(\d{2})/i);
        if (urlMatch) {
          const iso = `${urlMatch[1]}-${urlMatch[2]}-${urlMatch[3]}`;
          if (iso <= todayIso) candidateSet.add(iso);
        }
        const dateMatch = txt.match(/\b(20\d{2})[-\/](\d{2})[-\/](\d{2})\b/);
        if (dateMatch) {
          const iso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
          if (iso <= todayIso) candidateSet.add(iso);
        }
        const cts = Number(c?.datecreate || 0);
        if (cts > 0) {
          for (const offsetDays of [-1, 0, 1]) {
            const iso = toUtcDateIso(cts + offsetDays * 86400);
            if (iso <= todayIso) candidateSet.add(iso);
          }
        }
      }
    }
  }

  // Re-verify any existing hits that haven't been checked with backfill filtering (or on full Explore scan)
  for (const [pid, hit] of Object.entries(hits)) {
    if (!hit?.date || hit.date > todayIso) continue;
    if (opts.reverifyHits || (!hit.verifiedV2 && !inExplorePool.has(pid))) {
      candidateSet.add(hit.date);
      reverifySet.add(hit.date);
    }
  }

  // Sort newest first.
  // When `sinceDateIso` is set (incremental scan from last Explore check minus safety margin),
  // never go further back than `sinceDateIso` except for newly discovered "in explore" photos missing a rank
  // or legacy unverified hits.
  let allDueDates = [...candidateSet]
    .filter((d) => {
      if (sinceDateIso) {
        if (d >= sinceDateIso) return true;
        return inExploreRankSet.has(d) || reverifySet.has(d);
      }
      return d >= recentCutoffIso || reverifySet.has(d) || !checked[d];
    })
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  let datesToCheck = allDueDates;
  const truncatedByMaxDates = Boolean(opts.maxDates && allDueDates.length > opts.maxDates);
  if (truncatedByMaxDates) {
    // Prioritize recent / watermark / reverify dates first within maxDates budget
    const priority = allDueDates.filter((d) => (sinceDateIso ? d >= sinceDateIso : d >= recentCutoffIso) || reverifySet.has(d));
    const rest = allDueDates.filter((d) => !((sinceDateIso ? d >= sinceDateIso : d >= recentCutoffIso) || reverifySet.has(d)));
    datesToCheck = [...priority, ...rest].slice(0, opts.maxDates);
  }

  const total = datesToCheck.length;
  let done = 0;
  let cursor = 0;
  const concurrency = 3;

  async function worker() {
    while (cursor < total) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const dateIso = datesToCheck[cursor++];
      try {
        const { items: list, medianViews } = await fetchInterestingnessForDate(apiKey, dateIso, opts);
        if (list.length > 0) {
          const matchedOnDate = new Set();
          for (const item of list) {
            if (item.owner === String(userId) || photosMap[item.id]) {
              const inPool = inExplorePool.has(item.id);
              const effViews = Math.max(item.views, Number(photosMap[item.id]?.views || 0));
              // On past dates (> 7 days old), Flickr backfills deleted/private Explore slots around the tail
              // with low-traffic photos that never actually appeared on Explore.
              const isLikelyBackfill =
                !inPool &&
                dateIso < recentCutoffIso &&
                medianViews >= 2500 &&
                (
                  (item.rank >= 380 && effViews < medianViews * 0.35) ||
                  (effViews < medianViews * 0.25 && effViews < 2500)
                );
              if (isLikelyBackfill) continue;

              matchedOnDate.add(item.id);
              const prev = hits[item.id];
              if (!prev || prev.date === dateIso || !prev.rank || item.rank < prev.rank) {
                hits[item.id] = {
                  date: dateIso,
                  rank: item.rank,
                  source: 'api',
                  inExploreGroup: inPool || Boolean(prev?.inExploreGroup),
                  verifiedV2: true
                };
              }
            }
          }
          // Prune any hit recorded for this exact date that is no longer valid (dropped or filtered backfill),
          // unless confirmed via the official admin-invite-only "in explore" group.
          for (const [pid, hit] of Object.entries(hits)) {
            if (hit?.date === dateIso && !matchedOnDate.has(pid) && !inExplorePool.has(pid) && !hit.inExploreGroup) {
              delete hits[pid];
            }
          }
          if (dateIso < recentCutoffIso) {
            checked[dateIso] = true;
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        // Dates with no Explore list (e.g. today before UTC rollover or very old dates) are skipped cleanly
      }
      done++;
      opts.onProgress?.(done, total, Object.keys(hits).length, dateIso);
      if (done % 20 === 0) {
        await opts.onCheckpoint?.(hits, checked);
      }
      await sleep(90, opts.signal);
    }
  }

  if (total > 0) {
    await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  }

  return {
    exploreHits: hits,
    exploreCheckedDates: checked,
    checkedCount: done,
    sinceDateIso,
    completedFullHistory: !truncatedByMaxDates
  };
}
