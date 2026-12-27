const DB_NAME = 'babel_flickr_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function kvGet(key, fallback = null) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const req = tx.objectStore(STORE_KV).get(key);
    req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
    req.onerror = () => reject(req.error);
  });
}

export async function kvSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    const req = tx.objectStore(STORE_KV).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function kvDel(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    const req = tx.objectStore(STORE_KV).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export const DEFAULT_SETTINGS = {
  lang: 'auto',
  uiStyle: 'modern', // 'modern' | 'classic'
  theme: 'auto',
  accent: 'blue',    // 'blue' | 'violet' | 'teal' | 'green' | 'amber' | 'pink'
  uiZoom: 100,       // 85..120
  wallpaper: 'asset:aurora',
  customWallpaper: null,
  sidebarWidth: 232,
  sidebarCollapsed: false,
  sidebarSections: { analyses: true, publication: true, parametres: true },
  groupViewMode: 'list', // 'grid' | 'list' | 'compact'
  fanViewMode: 'list',   // 'grid' | 'list' | 'compact'
  apiKey: '',
  flickrUserInput: '',
  followersRelayUrl: 'https://script.google.com/macros/s/AKfycbzijBwpvyylJh-0y3n6YPX5cQm4Urs0KcLcRwZqHvENIKg9wWueKg1m94SoLlUI4anNog/exec',
  oauthSessionToken: '',
  oauthRelayUrl: '',
  publishProxyUrl: '',
  syncComments: true,
  syncContacts: true,
  syncPrivateContacts: true,
  syncGivenFaves: true,
  syncAlbums: true,
  syncGroups: true,
  activePeriod: {
    type: 'preset', // 'preset' | 'custom' | 'favorite'
    preset: '90d',  // '7d' | '30d' | '90d' | '1y' | 'all'
    from: '',
    to: '',
    favId: null
  },
  favoritePeriods: [],
  ignoredOneWayNsids: [],
  ignoredRecipByCat: {
    oneway: [],
    unfollowed: [],
    mutual: [],
    silent: []
  },
  pinHash: null,
  pinSalt: null,
  webauthnCredId: null,
  storageProvider: 'googleDrive', // 'googleDrive' | 'oneDrive' | 'localOnly'
  googleClientId: '',
  oneDriveClientId: '',
  sharedPrefsUpdatedAt: 0
};

export function createEmptyDataset() {
  return {
    version: 1,
    isDemo: false,
    syncedAt: null,
    user: null,
    photos: {},        // photoId -> { id, title, dateUpload, dateTaken, views, countFaves, countComments, tags[], urlSq, urlQ, urlM, urlPage, favesSyncedCount, commentsSyncedCount, favesLoaded, commentsLoaded }
    favorites: {},     // photoId -> [{ nsid, username, realname, favedate, iconserver, iconfarm }]
    comments: {},      // photoId -> [{ id, author, authorname, realname, datecreate, content }]
    albums: [],        // [{ id, title, description, photoCount, photoIds[] }]
    contacts: {},      // nsid -> { nsid, username, realname, iconserver, iconfarm }
    givenFavorites: [], // [{ photoId, owner, ownername, title, favedate, urlQ }]
    groups: [],        // [{ id, name, members, poolCount, limit, moderated, iconserver, iconfarm }]
    channels: [],      // [{ id, name, color }]
    groupChannelMap: {}, // groupId -> [channelId, ...]
    photoPools: {},    // photoId -> [{ id, name, members, poolCount, limit, moderated, iconserver, iconfarm }] (cached contexts)
    exploreHits: {},   // photoId -> { date: 'YYYY-MM-DD', rank: number|null, source: 'api'|'comment' }
    exploreCheckedDates: {}, // 'YYYY-MM-DD' -> true (past UTC dates already checked)
    exploreLastScanAt: null, // timestamp (ms) of last completed Explore scan (watermark for incremental checks)
    followersStats: null, // { count, following, fetchedAt, source }
    followersHistory: [], // [{ ts, count }]
    feedPhotos: [],       // [{ id, owner, ownername, iconserver, iconfarm, title, dateUpload, views, countFaves, countComments, tags[], urlM, urlQ, urlPage }]
    feedSyncedAt: null,
    exploreTodayPhotos: [], // [{ ...feedPhoto, exploreRank }]
    exploreTodaySyncedAt: null
  };
}
