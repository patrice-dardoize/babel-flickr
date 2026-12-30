import { APP_CONFIG } from './config.js';
import { createEmptyDataset, DEFAULT_SETTINGS, kvDel, kvGet, kvSet } from './core/db.js';
import {
  fetchBabelAssetsWallpapers,
  getCachedBabelAssetsWallpapers,
  getPreferredBackdropDim,
  normalizeWallpaperId,
  resolveBabelAssetAspectRatio,
  resolveBabelAssetImageUrl,
  resolveBabelAssetItemName
} from './core/babelAssets.js';
import { hashPin, verifyPinHash } from './core/crypto.js';
import { renderQrSvg } from './core/qr.js';
import { runFlickrSync } from './core/syncEngine.js';
import {
  buildBuddyIconUrl,
  buildProfileUrl,
  disconnectRelayOAuth,
  fetchContactsFeed,
  fetchExploreTodayFeed,
  fetchFollowerStatsViaRelay,
  fetchGivenFavorites,
  fetchGroupsFromPhotoContexts,
  fetchPhotoBestHdUrl,
  fetchPhotoGroups,
  fetchPublicGroups,
  fetchRelayOAuthStatus,
  fetchUserRecentPublicPhotos,
  recordFollowerSnapshot,
  resolveFlickrUser,
  startRelayOAuth,
  toggleFavoriteViaRelay,
  verifyRelayOAuth
} from './core/flickrApi.js';
import { colorForId, computeAnalytics, initialsForName } from './core/analytics.js';
import { buildDemoDataset } from './core/demoData.js';
import { isWebAuthnSupported, registerBiometric, verifyBiometric } from './auth/auth.js';
import {
  clearLinkedFileHandle,
  createNewLocalFile,
  exportJsonBackup,
  getLinkedFileHandle,
  isFileSystemAccessSupported,
  pickExistingLocalFile,
  readFromLocalFile,
  writeToLocalFile
} from './storage/localFileProvider.js';
import { getDictionary, LOCALES, resolveLocale } from './i18n/index.js';
import {
  closeChannelColorPopover,
  closeGroupChannelsPopover,
  closeGroupInfoModal,
  closeLeaveGroupsModal,
  closePubLogModal,
  ensurePublicationData,
  ensureSelectedPhotoPoolsLoaded,
  getUnassignedGroupsCount,
  openPublishLogReady,
  preloadGroupUserStats,
  preloadVisiblePublishPhotoPools,
  renderGroupsView,
  renderPublishView,
  wirePublicationEvents
} from './ui/publication.js';
import {
  getStorageProvider,
  listStorageProviders,
  mergeSyncedPayloads,
  restoreAllStorageSessions
} from './services/storageRegistry.js';

const SETTINGS_KEY = 'bf_settings';
const DATASET_KEY = 'bf_dataset';
const BING_CACHE_KEY = 'bf_bing_daily';
const BING_POLL_INTERVAL_MS = 15 * 60 * 1000;
const BING_APPEARANCE_STALE_MS = 60 * 1000;

const ACCENT_PRESETS = {
  blue:   { label: 'Bleu',      hex: '#2563eb', soft: 'rgba(37, 99, 235, 0.30)', softLight: 'rgba(37, 99, 235, 0.14)', border: 'rgba(96, 165, 250, 0.85)', borderLight: '#2563eb', fgLight: '#1e40af', fgDark: '#eff6ff', ring: 'rgba(59, 130, 246, 0.36)', grad: 'linear-gradient(135deg, #2563eb, #38bdf8)' },
  violet: { label: 'Violet',    hex: '#7c3aed', soft: 'rgba(124, 58, 237, 0.28)', softLight: 'rgba(124, 58, 237, 0.14)', border: 'rgba(167, 139, 250, 0.85)', borderLight: '#7c3aed', fgLight: '#5b21b6', fgDark: '#f5f3ff', ring: 'rgba(139, 92, 246, 0.35)', grad: 'linear-gradient(135deg, #7c3aed, #a855f7)' },
  teal:   { label: 'Turquoise', hex: '#0d9488', soft: 'rgba(13, 148, 136, 0.28)', softLight: 'rgba(13, 148, 136, 0.14)', border: 'rgba(45, 212, 191, 0.85)', borderLight: '#0f766e', fgLight: '#115e59', fgDark: '#f0fdfa', ring: 'rgba(20, 184, 166, 0.36)', grad: 'linear-gradient(135deg, #0ea5e9, #0d9488)' },
  green:  { label: 'Vert',      hex: '#16a34a', soft: 'rgba(22, 163, 74, 0.28)', softLight: 'rgba(22, 163, 74, 0.14)', border: 'rgba(74, 222, 128, 0.85)', borderLight: '#15803d', fgLight: '#166534', fgDark: '#f0fdf4', ring: 'rgba(34, 197, 94, 0.36)', grad: 'linear-gradient(135deg, #16a34a, #10b981)' },
  amber:  { label: 'Ambre',     hex: '#b45309', soft: 'rgba(180, 83, 9, 0.28)', softLight: 'rgba(180, 83, 9, 0.14)', border: 'rgba(251, 191, 36, 0.85)', borderLight: '#b45309', fgLight: '#92400e', fgDark: '#fffbeb', ring: 'rgba(245, 158, 11, 0.36)', grad: 'linear-gradient(135deg, #d97706, #b45309)' },
  pink:   { label: 'Rose',      hex: '#be185d', soft: 'rgba(190, 24, 93, 0.28)', softLight: 'rgba(190, 24, 93, 0.14)', border: 'rgba(244, 114, 182, 0.85)', borderLight: '#be185d', fgLight: '#9d174d', fgDark: '#fdf2f8', ring: 'rgba(236, 72, 153, 0.36)', grad: 'linear-gradient(135deg, #ec4899, #be185d)' }
};

function resolveAccentKey(key) {
  return Object.prototype.hasOwnProperty.call(ACCENT_PRESETS, key) ? key : 'blue';
}

const UI_STYLE_ICONS = {
  modern: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 9-9 9-9-9 9-9z"/></svg>',
  classic: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="8" y1="14" x2="16" y2="14"/></svg>'
};

const THEME_ICONS = {
  auto: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" opacity="0.35"/></svg>',
  light: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
  dark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
};

const VIEWMODE_ICONS = {
  grid: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  compact: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="5" height="4" rx="1"/><rect x="10" y="4" width="5" height="4" rx="1"/><rect x="17" y="4" width="4" height="4" rx="1"/><rect x="3" y="10" width="5" height="4" rx="1"/><rect x="10" y="10" width="5" height="4" rx="1"/><rect x="17" y="10" width="4" height="4" rx="1"/><rect x="3" y="16" width="5" height="4" rx="1"/><rect x="10" y="16" width="5" height="4" rx="1"/><rect x="17" y="16" width="4" height="4" rx="1"/></svg>',
  list: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>'
};

const POWER_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>';

const themeMediaQuery = window.matchMedia('(prefers-color-scheme: light)');
const phoneMediaQuery = window.matchMedia('(max-width: 820px)');
const isPhoneViewport = () => phoneMediaQuery.matches;
const isAndroidDevice = () => /Android/i.test(navigator.userAgent || '');
const isWindowsDevice = () => /Windows/i.test(navigator.userAgent || '');

const $ = (id) => document.getElementById(id);

const state = {
  settings: structuredClone(DEFAULT_SETTINGS),
  dataset: createEmptyDataset(),
  analytics: null,
  view: 'overview',      // overview | feed | evolutions | fans | fanDetail | retention | reciprocity | photos | albums | comments | settings
  prevStatsView: 'overview',
  prevBeforeFan: 'fans',
  selectedFanId: null,
  fanDetailTab: 'received', // 'given' | 'received' | 'recent'
  fanDetailRecipCat: null,   // 'oneway' | 'unfollowed' | 'mutual' | 'silent' | null
  userRecentPhotosCache: {}, // nsid -> { loading, error, total, photos }
  settingsTab: 'period', // period | api | appearance | storage | security | about
  mobilePickerOpen: false,
  mobileSettingsHome: false,
  mobilePhotoHome: true,
  mobileFeedHome: true,
  evolutionsSub: 'activity', // activity | followers
  mobileEvolutionsHome: true,
  mobileFansHome: true,
  mobileRetentionHome: true,
  mobileRecipHome: true,
  albumsSub: 'albums',   // albums | tags
  mobileAlbumsHome: true,
  commentsSub: 'top',    // top | recent
  mobileCommentsHome: true,
  openDropdown: null,    // 'theme' | 'lang' | 'recipFilter' | null
  openSearchKey: null,   // 'photoQuery' | 'feedQuery' | 'fanQuery' | 'oneWayQuery' | null
  fanSort: 'period',     // top6 | period | alltime | comments | newest
  fanQuery: '',
  photoSort: 'recent',   // recent | period | likes | ratio | magnets | comments | explore
  photoQuery: '',
  feedFilter: 'all',     // all | unliked | explore
  feedRecipFilter: 'all', // all | mutual | oneway | unfollowed | silent
  feedQuery: '',
  feedExpandedAuthors: [],
  feedLoading: false,
  feedModalPhotoId: null,
  feedModalSource: 'feed',
  feedModalNavIds: [],
  feedModalFullscreen: false,
  feedModalZoom: 1,
  feedModalPanX: 0,
  feedModalPanY: 0,
  hdPhotoUrlCache: {},
  hdPhotoLoadingIds: new Set(),
  relayOAuthStatus: null,
  relayOAuthLoading: false,
  relayOAuthPendingAuth: false,
  relayOAuthFlowId: '',
  relayOAuthAuthUrl: '',
  relayOAuthPinInput: '',
  sharedApiKey: '',
  showRelayAdvanced: false,
  likingPhotoIds: [],
  retentionSub: 'churn', // churn | binge | hot | archives
  recipSub: 'oneway',    // oneway | unfollowed | mutual | silent
  recipVisibility: 'active', // active | hidden | all
  oneWayFollowingOnly: false,
  oneWayQuery: '',
  syncMenuOpen: false,
  qrIncludeConfig: false,
  qrIncludeOauth: false,
  qrRevealSecret: false,
  syncing: false,
  syncAbort: null,
  followersLoading: false,
  bingImageUrl: null,
  bingImageCheckedAt: 0,
  bingImageMkt: '',
  bingImagePromise: null,
  babelAssetsWallpapers: [],
  babelAssetsLoaded: false,
  babelAssetsLang: '',
  babelAssetsCheckedAt: 0,
  babelAssetsPromise: null,
  babelAssetsPromiseLang: '',
  deferredPrompt: null,
  pinBuffer: '',
  linkedFileName: '',
  storageEstimateText: '',
  cloudSaveState: 'idle',    // 'idle' | 'saving' | 'saved' | 'error'
  cloudBusy: false,
  lastCloudSaveAt: 0,
  lastCloudError: '',
  // Publication: Groups & Channels + Publish a photo
  groupFilter: 'all',        // 'all' | 'unassigned' | <channelId>
  groupSort: 'name',         // 'name' | 'recent' | 'oldest' | 'photos_desc' | 'photos_asc'
  groupActivitySyncing: false,
  groupActivityProgress: '',
  groupQuery: '',
  channelQuery: '',
  showNewChannelForm: false,
  selectedGroupIds: [],
  openBulkDd: false,
  showBulkNewChannelForm: false,
  bulkNewChannelName: '',
  openGroupPopoverId: null,
  groupPopoverAnchorRect: null,
  openChannelColorId: null,
  colorAnchorRect: null,
  draftChannelName: '',
  colorMode: 'rgb',          // 'rgb' | 'hsl' | 'html'
  rgbR: 56,
  rgbG: 189,
  rgbB: 248,
  pubPhotoId: null,
  pubPhotoQuery: '',
  pubSourceMode: 'channels', // 'channels' | 'photo'
  pubRefPhotoId: null,
  pubRefPhotoQuery: '',
  pubRefPhotoLoading: false,
  pubRefPreloading: false,
  pubRefPhotoError: '',
  pubPhotosPreloading: false,
  photoPoolsCache: {},
  photoPoolsFetchedAt: {},
  pubChannelQuery: '',
  pubSelectedChannelIds: [],
  pubManualGroupIds: [],
  pubExcludedGroupIds: [],
  pubGroupsModalQuery: '',
  pubLogModalOpen: false,
  pubLogPhase: 'idle',       // 'idle' | 'ready' | 'running' | 'done'
  pubRunning: false,
  pubLog: [],
  groupInfoModalGroupId: null,
  leaveGroupsModal: null,
  groupInfoLoading: false,
  groupInfoError: '',
  groupsSyncing: false,
  groupsSyncMsg: '',
  groupsSyncError: '',
  groupsAutoTried: false,
  showApiKeyPlain: false
};

function t() {
  return getDictionary(state.settings.lang);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(rawUrl, upgradeFlickrHttps = false) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s, 'https://www.flickr.com/');
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (upgradeFlickrHttps && u.protocol === 'http:' && /(^|\.)(staticflickr\.com|flickr\.com)$/i.test(u.hostname)) {
      u.protocol = 'https:';
    }
    return u.href;
  } catch {
    return '';
  }
}

function formatCommentTextSegment(text) {
  const parts = String(text || '').split(/(\[https?:\/\/[^\s\]]+(?:\s+[^\]]+)?\])/gi);
  return parts
    .map((part) => {
      const m = part.match(/^\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]$/i);
      if (m) {
        const href = sanitizeSafeUrl(m[1], true);
        if (href) {
          const label = (m[2] || m[1]).trim();
          return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
        }
      }
      return escapeHtml(part).replace(/\r\n|\r|\n/g, '<br />');
    })
    .join('');
}

function sanitizeFlickrCommentHtml(raw) {
  let input = String(raw ?? '').trim();
  if (!input) return '';
  if (!/<[a-z][\s\S]*>/i.test(input) && /&lt;(?:a|img|b|strong|i|em|u|br|p|blockquote)\b/i.test(input)) {
    const ta = document.createElement('textarea');
    ta.innerHTML = input;
    input = ta.value;
  }

  const doc = new DOMParser().parseFromString(input, 'text/html');
  const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'FORM', 'INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE']);
  const KEEP_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'CODE', 'SMALL', 'SUP', 'SUB', 'P', 'BLOCKQUOTE', 'UL', 'OL', 'LI']);

  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return formatCommentTextSegment(node.nodeValue || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toUpperCase();
    if (DROP_TAGS.has(tag)) return '';
    if (tag === 'BR') return '<br />';
    if (tag === 'HR') return '<hr />';
    if (tag === 'IMG') {
      const src = sanitizeSafeUrl(node.getAttribute('src'), true);
      if (!src) return '';
      const alt = node.getAttribute('alt') || '';
      const title = node.getAttribute('title') || '';
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${title ? ` title="${escapeHtml(title)}"` : ''} loading="lazy" referrerpolicy="no-referrer" />`;
    }
    const inner = Array.from(node.childNodes).map(walk).join('');
    if (tag === 'A') {
      const href = sanitizeSafeUrl(node.getAttribute('href'), true);
      if (!href) return inner;
      const content = inner || escapeHtml(href);
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${content}</a>`;
    }
    if (KEEP_TAGS.has(tag)) {
      const low = tag.toLowerCase();
      return `<${low}>${inner}</${low}>`;
    }
    if (tag === 'DIV' || tag === 'CENTER') {
      return inner ? `<div>${inner}</div>` : '';
    }
    return inner;
  };

  return Array.from(doc.body.childNodes).map(walk).join('');
}

function fmtNum(n) {
  const loc = resolveLocale(state.settings.lang) === 'fr' ? 'fr-FR' : 'en-US';
  return Math.round(Number(n || 0)).toLocaleString(loc);
}

function formatDateFR(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).split('-');
  if (!y || !m || !d) return iso;
  return resolveLocale(state.settings.lang) === 'fr' ? `${d}/${m}/${y}` : `${y}-${m}-${d}`;
}

function formatRelDate(unixSec) {
  if (!unixSec || !Number.isFinite(unixSec)) return '—';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  const fr = resolveLocale(state.settings.lang) === 'fr';
  if (diffSec < 3600) return fr ? 'À l’instant' : 'Just now';
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    return fr ? `Il y a ${h} h` : `${h}h ago`;
  }
  const d = Math.floor(diffSec / 86400);
  if (d === 1) return fr ? 'Hier' : 'Yesterday';
  if (d < 30) return fr ? `Il y a ${d} j` : `${d}d ago`;
  const m = Math.floor(d / 30);
  if (m < 12) return fr ? `Il y a ${m} mois` : `${m}mo ago`;
  const date = new Date(unixSec * 1000);
  return date.toLocaleDateString(fr ? 'fr-FR' : 'en-US', { month: 'short', year: 'numeric' });
}

function formatShortMonthYear(unixSec) {
  if (!unixSec || !Number.isFinite(unixSec)) return '—';
  const fr = resolveLocale(state.settings.lang) === 'fr';
  return new Date(unixSec * 1000).toLocaleDateString(fr ? 'fr-FR' : 'en-US', { month: 'short', year: 'numeric' });
}

function formatUnixDate(unixSec) {
  if (!unixSec || !Number.isFinite(unixSec)) return '—';
  const fr = resolveLocale(state.settings.lang) === 'fr';
  return new Date(unixSec * 1000).toLocaleDateString(fr ? 'fr-FR' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

function getActiveCloudProvider() {
  return getStorageProvider(state.settings.storageProvider || 'googleDrive');
}

function canAutoCloudSave() {
  const provider = getActiveCloudProvider();
  return Boolean(
    provider &&
      provider.supportsAutoSave &&
      !state.dataset?.isDemo &&
      provider.isConnected()
  );
}

let cloudSaveTimer = null;
function scheduleCloudAutoSave(delayMs = 2500) {
  if (!canAutoCloudSave()) return;
  clearTimeout(cloudSaveTimer);
  state.cloudSaveState = 'saving';
  cloudSaveTimer = setTimeout(() => {
    pushStateToCloudSilent();
  }, delayMs);
}

function buildCloudPayload() {
  const ds = state.dataset || createEmptyDataset();
  return {
    version: 1,
    app: 'babel-flickr',
    updatedAt: Date.now(),
    datasetUpdatedAt: Number(ds.updatedAt || ds.syncedAt || 0),
    dataset: ds.isDemo ? null : ds,
    sharedPrefs: {
      apiKey: state.settings.apiKey || '',
      flickrUserInput: state.settings.flickrUserInput || '',
      followersRelayUrl: state.settings.followersRelayUrl || '',
      oauthSessionToken: state.settings.oauthSessionToken || '',
      oauthRelayUrl: state.settings.oauthRelayUrl || '',
      publishProxyUrl: state.settings.publishProxyUrl || '',
      syncComments: state.settings.syncComments !== false,
      syncContacts: state.settings.syncContacts !== false,
      syncPrivateContacts: state.settings.syncPrivateContacts !== false,
      syncGivenFaves: state.settings.syncGivenFaves !== false,
      syncAlbums: state.settings.syncAlbums !== false,
      syncGroups: state.settings.syncGroups !== false,
      activePeriod: state.settings.activePeriod || { type: 'preset', preset: '90d', from: '', to: '', favId: null },
      favoritePeriods: Array.isArray(state.settings.favoritePeriods) ? state.settings.favoritePeriods : [],
      ignoredOneWayNsids: Array.isArray(state.settings.ignoredOneWayNsids) ? state.settings.ignoredOneWayNsids : [],
      ignoredRecipByCat: state.settings.ignoredRecipByCat || { oneway: [], unfollowed: [], mutual: [], silent: [] },
      lang: state.settings.lang || 'auto',
      uiStyle: state.settings.uiStyle === 'classic' ? 'classic' : 'modern',
      theme: state.settings.theme || 'auto',
      accent: state.settings.accent || 'blue',
      uiZoom: Math.max(85, Math.min(120, Number(state.settings.uiZoom) || 100)),
      wallpaper: state.settings.wallpaper === 'custom' ? 'asset:aurora' : (state.settings.wallpaper || 'asset:aurora'),
      groupViewMode: state.settings.groupViewMode || 'list',
      fanViewMode: state.settings.fanViewMode || 'list',
      updatedAt: Number(state.settings.sharedPrefsUpdatedAt || 0)
    }
  };
}

function applyMergedCloudPayload(merged) {
  if (!merged || typeof merged !== 'object') return;
  if (merged.dataset && typeof merged.dataset === 'object' && !merged.dataset.isDemo) {
    state.dataset = {
      ...createEmptyDataset(),
      ...merged.dataset,
      updatedAt: Number(merged.datasetUpdatedAt || merged.dataset.updatedAt || merged.dataset.syncedAt || Date.now())
    };
    ensurePublicationData(state.dataset);
  }
  const prefs = merged.sharedPrefs;
  if (prefs && typeof prefs === 'object') {
    if (typeof prefs.apiKey === 'string' && prefs.apiKey) state.settings.apiKey = prefs.apiKey;
    if (typeof prefs.flickrUserInput === 'string' && prefs.flickrUserInput) state.settings.flickrUserInput = prefs.flickrUserInput;
    if (typeof prefs.followersRelayUrl === 'string' && prefs.followersRelayUrl) state.settings.followersRelayUrl = prefs.followersRelayUrl;
    if (typeof prefs.oauthSessionToken === 'string' && prefs.oauthSessionToken) state.settings.oauthSessionToken = prefs.oauthSessionToken;
    if (typeof prefs.oauthRelayUrl === 'string') state.settings.oauthRelayUrl = prefs.oauthRelayUrl;
    if (typeof prefs.publishProxyUrl === 'string') state.settings.publishProxyUrl = prefs.publishProxyUrl;
    if (typeof prefs.syncComments === 'boolean') state.settings.syncComments = prefs.syncComments;
    if (typeof prefs.syncContacts === 'boolean') state.settings.syncContacts = prefs.syncContacts;
    if (typeof prefs.syncPrivateContacts === 'boolean') state.settings.syncPrivateContacts = prefs.syncPrivateContacts;
    if (typeof prefs.syncGivenFaves === 'boolean') state.settings.syncGivenFaves = prefs.syncGivenFaves;
    if (typeof prefs.syncAlbums === 'boolean') state.settings.syncAlbums = prefs.syncAlbums;
    if (typeof prefs.syncGroups === 'boolean') state.settings.syncGroups = prefs.syncGroups;
    if (prefs.activePeriod && typeof prefs.activePeriod === 'object') state.settings.activePeriod = prefs.activePeriod;
    if (Array.isArray(prefs.favoritePeriods)) state.settings.favoritePeriods = prefs.favoritePeriods;
    if (Array.isArray(prefs.ignoredOneWayNsids)) state.settings.ignoredOneWayNsids = prefs.ignoredOneWayNsids;
    if (prefs.ignoredRecipByCat && typeof prefs.ignoredRecipByCat === 'object') state.settings.ignoredRecipByCat = prefs.ignoredRecipByCat;
    if (prefs.lang) state.settings.lang = prefs.lang;
    if (prefs.uiStyle) state.settings.uiStyle = prefs.uiStyle === 'classic' ? 'classic' : 'modern';
    if (prefs.theme) state.settings.theme = prefs.theme;
    if (prefs.accent) state.settings.accent = prefs.accent;
    if (prefs.uiZoom) state.settings.uiZoom = Math.max(85, Math.min(120, Number(prefs.uiZoom) || 100));
    if (prefs.wallpaper && !state.settings.customWallpaper) state.settings.wallpaper = prefs.wallpaper;
    if (prefs.groupViewMode) state.settings.groupViewMode = prefs.groupViewMode;
    if (prefs.fanViewMode) state.settings.fanViewMode = prefs.fanViewMode;
    if (prefs.updatedAt) state.settings.sharedPrefsUpdatedAt = Number(prefs.updatedAt);
  }
  applyTheme();
  applyWallpaper();
  recomputeAnalytics();
}

async function pushStateToCloudSilent() {
  const provider = getActiveCloudProvider();
  if (!provider?.supportsAutoSave || !provider.isConnected() || state.dataset?.isDemo) return;
  try {
    state.cloudSaveState = 'saving';
    state.lastCloudError = '';
    await provider.write(buildCloudPayload());
    state.cloudSaveState = 'saved';
    state.lastCloudSaveAt = Date.now();
    if (state.view === 'settings' && state.settingsTab === 'storage') renderAll();
  } catch (err) {
    state.cloudSaveState = 'error';
    state.lastCloudError = err?.message || 'Erreur inconnue';
    console.warn(`${provider.name} background auto-save failed:`, err);
    if (state.view === 'settings' && state.settingsTab === 'storage') renderAll();
  }
}

async function pullAndMergeFromActiveCloud({ interactive = false, pushAfter = true } = {}) {
  const provider = getActiveCloudProvider();
  if (!provider?.supportsAutoSave) {
    throw new Error('Aucun service de stockage en ligne sélectionné');
  }
  if (!provider.isConnected()) {
    if (!interactive) return false;
    await provider.connect(state.settings);
  }
  const remote = await provider.read();
  if (remote) {
    const merged = mergeSyncedPayloads(buildCloudPayload(), remote);
    applyMergedCloudPayload(merged);
    await persistSettings({ pushCloud: false });
    await persistDataset({ pushCloud: false });
  }
  if (pushAfter && !state.dataset?.isDemo) {
    await provider.write(buildCloudPayload());
    state.cloudSaveState = 'saved';
    state.lastCloudSaveAt = Date.now();
    state.lastCloudError = '';
  }
  return Boolean(remote);
}

async function persistSettings({ pushCloud = true } = {}) {
  if (pushCloud) {
    state.settings.sharedPrefsUpdatedAt = Date.now();
  }
  await kvSet(SETTINGS_KEY, state.settings);
  if (pushCloud) scheduleCloudAutoSave();
}

async function persistDataset({ pushCloud = true } = {}) {
  if (state.dataset && typeof state.dataset === 'object' && !state.dataset.isDemo) {
    state.dataset.updatedAt = Date.now();
  }
  await kvSet(DATASET_KEY, state.dataset);
  if (pushCloud && !state.syncing && !state.dataset?.isDemo) {
    scheduleCloudAutoSave();
  }
}

function recomputeAnalytics() {
  state.analytics = computeAnalytics(
    state.dataset,
    state.settings.activePeriod,
    state.settings.favoritePeriods || []
  );
}

function getActivePeriodLabel() {
  const dict = t();
  const ap = state.settings.activePeriod || { type: 'preset', preset: '90d' };
  if (ap.type === 'favorite' && ap.favId) {
    const fav = (state.settings.favoritePeriods || []).find((x) => x.id === ap.favId);
    if (fav) return `★ ${fav.name}`;
  }
  if (ap.type === 'custom' && ap.from && ap.to) {
    return `${formatDateFR(ap.from)} → ${formatDateFR(ap.to)}`;
  }
  return dict.period[ap.preset] || dict.period['90d'];
}

function resolveTheme(mode = state.settings.theme) {
  if (mode === 'auto') {
    return themeMediaQuery.matches ? 'light' : 'dark';
  }
  return mode === 'light' ? 'light' : 'dark';
}

function getBabelAssetWallpaperUrl(wpId, preferredDim = getPreferredBackdropDim()) {
  if (!wpId?.startsWith('asset:')) return '';
  const itemId = wpId.slice('asset:'.length);
  const item = state.babelAssetsWallpapers.find((it) => it.id === itemId);
  if (!item) return '';
  return resolveBabelAssetImageUrl(item, preferredDim);
}

function getBabelAssetLabel(item, dict) {
  if (!item) return '';
  return resolveBabelAssetItemName(item, resolveLocale(state.settings.lang), dict?.settings?.wallpapers);
}

function isBabelAssetsStale() {
  const targetLang = resolveLocale(state.settings.lang);
  return (
    !state.babelAssetsLoaded ||
    state.babelAssetsLang !== targetLang ||
    Date.now() - state.babelAssetsCheckedAt >= 5 * 60 * 1000
  );
}

async function refreshBabelAssetsWallpapers(force = false) {
  const targetLang = resolveLocale(state.settings.lang);
  if (state.babelAssetsPromise) {
    if (!force && state.babelAssetsPromiseLang === targetLang) {
      return state.babelAssetsPromise;
    }
    await state.babelAssetsPromise.catch(() => null);
  }
  state.babelAssetsPromiseLang = targetLang;
  const run = (async () => {
    try {
      const { language, items } = await fetchBabelAssetsWallpapers(targetLang);
      state.babelAssetsWallpapers = items;
      state.babelAssetsLang = language || targetLang;
      state.babelAssetsCheckedAt = Date.now();
      state.babelAssetsLoaded = true;
      const wp = normalizeWallpaperId(state.settings.wallpaper);
      if (!state.settings.customWallpaper && wp.startsWith('asset:')) {
        applyThemeAndAppearance();
      }
      if (state.view === 'settings' && state.settingsTab === 'appearance') {
        const grid = document.querySelector('.wallpaper-grid');
        const prevScrollTop = grid ? grid.scrollTop : 0;
        renderAll();
        const nextGrid = document.querySelector('.wallpaper-grid');
        if (nextGrid && prevScrollTop > 0) nextGrid.scrollTop = prevScrollTop;
      }
      return items;
    } catch {
      return state.babelAssetsWallpapers;
    } finally {
      if (state.babelAssetsPromise === run) {
        state.babelAssetsPromise = null;
        state.babelAssetsPromiseLang = '';
      }
    }
  })();
  state.babelAssetsPromise = run;
  return run;
}

function applyThemeAndAppearance() {
  const root = document.documentElement;
  const resolved = resolveTheme();
  const isClassic = state.settings.uiStyle === 'classic';
  const accentKey = resolveAccentKey(state.settings.accent);
  const acc = ACCENT_PRESETS[accentKey];

  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-ui-style', isClassic ? 'classic' : 'modern');
  root.setAttribute('data-accent', accentKey);

  // Dynamic Babel Hub / Babel Echo accent CSS tokens
  root.style.setProperty('--accent-hex', acc.hex);
  root.style.setProperty('--accent-soft', acc.soft);
  root.style.setProperty('--accent-soft-light', acc.softLight);
  root.style.setProperty('--accent-border', acc.border);
  root.style.setProperty('--accent-border-light', acc.borderLight);
  root.style.setProperty('--accent-text-light', acc.fgLight);
  root.style.setProperty('--accent-text-dark', acc.fgDark);
  root.style.setProperty('--accent-ring', acc.ring);
  root.style.setProperty('--accent-grad', acc.grad);

  // Interface zoom (85%..120%)
  const zoom = Math.max(85, Math.min(120, Number(state.settings.uiZoom) || 100));
  root.style.setProperty('--ui-zoom', String(zoom / 100));
  const container = $('app-container');
  if (container) container.style.zoom = `${zoom}%`;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f1f5f9' : '#0f172a');

  const backdrop = $('app-backdrop');
  const topbar = $('app-topbar') || document.querySelector('.topbar');
  [backdrop, topbar].forEach((el) => {
    if (!el) return;
    el.classList.remove('wp-bing');
    el.style.backgroundImage = '';
    el.style.backgroundSize = '';
    el.style.backgroundPosition = '';
    el.style.backgroundRepeat = '';
  });

  const wp = normalizeWallpaperId(state.settings.wallpaper);
  if (wp !== state.settings.wallpaper) {
    state.settings.wallpaper = wp;
  }
  root.setAttribute('data-backdrop-tone', 'dark');
  if (topbar) {
    if (isClassic) topbar.dataset.topbarTone = 'dark';
    else delete topbar.dataset.topbarTone;
  }

  const applyCoverImage = (el, url) => {
    if (!el || !url) return;
    el.style.backgroundImage = `url("${url}")`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.style.backgroundRepeat = 'no-repeat';
  };

  const target = isClassic ? topbar : backdrop;
  if (!target) return;

  if (state.settings.customWallpaper) {
    applyCoverImage(target, state.settings.customWallpaper);
    return;
  }

  if (wp === 'wp-bing') {
    target.classList.add('wp-bing');
    if (state.bingImageUrl) applyCoverImage(target, state.bingImageUrl);
    refreshBingDailyImage(false);
    return;
  }

  let assetUrl = getBabelAssetWallpaperUrl(wp);
  if (!assetUrl && state.babelAssetsLoaded && state.babelAssetsWallpapers.length > 0) {
    const fallbackItem = state.babelAssetsWallpapers[0];
    state.settings.wallpaper = `asset:${fallbackItem.id}`;
    assetUrl = resolveBabelAssetImageUrl(fallbackItem, getPreferredBackdropDim());
  }
  if (assetUrl) {
    applyCoverImage(target, assetUrl);
  } else if (!state.babelAssetsLoaded) {
    refreshBabelAssetsWallpapers();
  }
}

function applyTheme() {
  applyThemeAndAppearance();
}

function getLocalDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getBingMarket() {
  return resolveLocale(state.settings.lang) === 'fr' ? 'fr-FR' : 'en-US';
}

function isBingWallpaperActive() {
  return !state.settings.customWallpaper && normalizeWallpaperId(state.settings.wallpaper) === 'wp-bing';
}

function shouldAutoRefreshBing() {
  return isBingWallpaperActive() || (state.view === 'settings' && state.settingsTab === 'appearance');
}

function isBingCacheStale(thresholdMs = BING_APPEARANCE_STALE_MS) {
  return (
    !state.bingImageUrl ||
    state.bingImageMkt !== getBingMarket() ||
    Date.now() - state.bingImageCheckedAt >= thresholdMs
  );
}

async function fetchBingDailyImage(force = false) {
  const today = getLocalDateKey();
  const mkt = getBingMarket();
  const cached = await kvGet(BING_CACHE_KEY, null);
  if (cached?.url && !state.bingImageUrl) {
    state.bingImageUrl = cached.url;
    state.bingImageCheckedAt = Number(cached.checkedAt) || 0;
    state.bingImageMkt = cached.mkt || '';
  }

  const checkedAt = Number(cached?.checkedAt) || state.bingImageCheckedAt || 0;
  const isFresh =
    Boolean(cached?.url) &&
    cached.date === today &&
    (!cached.mkt || cached.mkt === mkt) &&
    checkedAt > 0 &&
    Date.now() - checkedAt < BING_POLL_INTERVAL_MS;

  if (!force && isFresh) return cached.url;
  if (!navigator.onLine) return state.bingImageUrl || cached?.url || null;

  if (state.bingImagePromise && !force) {
    return state.bingImagePromise;
  }
  if (state.bingImagePromise) {
    await state.bingImagePromise.catch(() => null);
  }

  const run = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`https://bing.biturl.top/?resolution=1920&format=json&index=0&mkt=${mkt}`, {
        cache: 'no-cache',
        signal: controller.signal
      });
      if (!res.ok) throw new Error('Bing unavailable');
      const data = await res.json();
      if (data?.url) {
        const now = Date.now();
        state.bingImageUrl = data.url;
        state.bingImageCheckedAt = now;
        state.bingImageMkt = mkt;
        await kvSet(BING_CACHE_KEY, { date: today, mkt, url: data.url, checkedAt: now });
        return data.url;
      }
    } catch {
      if (state.bingImageUrl || cached?.url) {
        return state.bingImageUrl || cached.url;
      }
      const fallbackUrl = `https://bing.biturl.top/?resolution=1920&format=image&index=0&mkt=${mkt}&d=${today}`;
      state.bingImageUrl = fallbackUrl;
      return fallbackUrl;
    } finally {
      clearTimeout(timer);
      if (state.bingImagePromise === run) {
        state.bingImagePromise = null;
      }
    }
    return state.bingImageUrl || cached?.url || null;
  })();

  state.bingImagePromise = run;
  return run;
}

function updateBingCardThumb(url) {
  if (!url) return;
  const thumb = document.querySelector('.wp-card[data-wp="wp-bing"] .wp-card-thumb');
  if (!thumb) return;
  thumb.style.backgroundImage = `url("${url}")`;
  thumb.style.backgroundSize = 'cover';
  thumb.style.backgroundPosition = 'center';
  thumb.style.backgroundRepeat = 'no-repeat';
}

async function refreshBingDailyImage(force = false) {
  const prevUrl = state.bingImageUrl;
  const url = await fetchBingDailyImage(force);
  if (!url) return null;
  updateBingCardThumb(url);
  if (isBingWallpaperActive()) {
    const dest =
      state.settings.uiStyle === 'classic'
        ? $('app-topbar') || document.querySelector('.topbar')
        : $('app-backdrop');
    if (dest && (url !== prevUrl || !dest.style.backgroundImage)) {
      dest.style.backgroundImage = `url("${url}")`;
      dest.style.backgroundSize = 'cover';
      dest.style.backgroundPosition = 'center';
      dest.style.backgroundRepeat = 'no-repeat';
    }
  }
  return url;
}

function applyWallpaper() {
  applyThemeAndAppearance();
}

function applySidebarWidth(width = state.settings.sidebarWidth) {
  const clamped = Math.max(200, Math.min(360, Math.round(Number(width) || 232)));
  document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
  return clamped;
}

function hasData() {
  return Object.keys(state.dataset?.photos || {}).length > 0;
}

const CLEAR_X_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

function renderFilterInput(id, value, placeholder, wrapStyle = '', inputStyle = '') {
  const hasVal = Boolean(String(value || '').length);
  return `
    <span class="filter-input-wrap" ${wrapStyle ? `style="${wrapStyle}"` : ''}>
      <input id="${id}" type="text" class="glass-input" value="${escapeHtml(value || '')}" placeholder="${escapeHtml(placeholder)}" ${inputStyle ? `style="${inputStyle}"` : ''} />
      <button type="button" class="filter-clear-btn ${hasVal ? '' : 'hidden'}" data-clear-input="${id}" title="Effacer le filtre" aria-label="Effacer le filtre">${CLEAR_X_SVG}</button>
    </span>
  `;
}

function getPublicationCtx() {
  return {
    state,
    escapeHtml,
    fmtNum,
    persistDataset,
    persistSettings,
    renderAll,
    setView,
    showToast,
    syncGroupsOnly,
    renderFilterInput,
    openPhotoModal: (photoId) => openFeedPhotoModal(photoId, 'photos')
  };
}

function getEffectiveApiKey() {
  return (state.settings.apiKey || '').trim() || (state.sharedApiKey || '').trim();
}

async function syncGroupsOnly() {
  if (state.groupsSyncing) return;
  const apiKey = getEffectiveApiKey();
  const userInput = (state.settings.flickrUserInput || '').trim();
  if (!apiKey || (!state.dataset?.user?.nsid && !userInput)) {
    openSettings('api', false);
    showToast('Renseigne d’abord ton profil Flickr (et la clé API si besoin).');
    return;
  }

  state.groupsSyncing = true;
  state.groupsSyncError = '';
  state.groupsSyncMsg = 'Récupération de tes groupes Flickr publics…';
  renderAll();

  try {
    let nsid = state.dataset?.user?.nsid;
    if (!nsid || state.dataset?.isDemo) {
      const resolved = await resolveFlickrUser(apiKey, userInput);
      nsid = resolved.nsid;
      if (state.dataset.isDemo) {
        state.dataset = createEmptyDataset();
      }
      state.dataset.user = resolved;
    }

    ensurePublicationData(state.dataset);
    let groups = await fetchPublicGroups(apiKey, nsid);
    let source = 'public';

    if (!groups.length) {
      const recentPhotoIds = Object.values(state.dataset.photos || {})
        .sort((a, b) => Number(b.dateUpload || 0) - Number(a.dateUpload || 0))
        .map((p) => p.id);
      if (recentPhotoIds.length) {
        state.groupsSyncMsg = 'Aucun groupe public visible — découverte depuis tes photos récentes…';
        renderAll();
        groups = await fetchGroupsFromPhotoContexts(apiKey, recentPhotoIds, {
          onProgress: (done, total, found) => {
            state.groupsSyncMsg = `Analyse des photos récentes : ${done}/${total} (${found} groupes trouvés)…`;
            const el = document.querySelector('#view-content .group-list-scroll .glass-card div');
            if (el) el.textContent = `⏳ ${state.groupsSyncMsg}`;
          }
        });
        source = 'photos';
      }
    }

    state.dataset.groups = groups;
    await persistDataset();
    if (groups.length) {
      showToast(
        source === 'photos'
          ? `${groups.length} groupe${groups.length > 1 ? 's' : ''} découvert${groups.length > 1 ? 's' : ''} via tes photos récentes ✓`
          : `${groups.length} groupe${groups.length > 1 ? 's' : ''} Flickr synchronisé${groups.length > 1 ? 's' : ''} ✓`
      );
      preloadGroupUserStats(getPublicationCtx(), true);
    } else {
      state.groupsSyncError =
        'Flickr n’a retourné aucun groupe public pour ce compte (vérifie la visibilité de tes groupes sur ton profil Flickr, ou synchronise tes photos pour les découvrir automatiquement).';
      showToast('Aucun groupe public retourné par Flickr.');
    }
  } catch (err) {
    state.groupsSyncError = `Erreur API Flickr : ${err.message || 'impossible de récupérer les groupes.'}`;
    showToast(state.groupsSyncError);
  } finally {
    state.groupsSyncing = false;
    state.groupsSyncMsg = '';
    renderAll();
  }
}

const RECIP_CAT_LABELS = {
  oneway: 'Sens unique',
  unfollowed: 'Fans non suivis',
  mutual: 'Mutuels actifs',
  silent: 'Silencieux'
};

function ensureIgnoredRecipByCat() {
  if (!state.settings.ignoredRecipByCat || typeof state.settings.ignoredRecipByCat !== 'object') {
    state.settings.ignoredRecipByCat = { oneway: [], unfollowed: [], mutual: [], silent: [] };
  }
  ['oneway', 'unfollowed', 'mutual', 'silent'].forEach((cat) => {
    if (!Array.isArray(state.settings.ignoredRecipByCat[cat])) {
      state.settings.ignoredRecipByCat[cat] = [];
    }
  });
  // Seamless migration from legacy ignoredOneWayNsids
  if (Array.isArray(state.settings.ignoredOneWayNsids) && state.settings.ignoredOneWayNsids.length) {
    const merged = new Set([...state.settings.ignoredRecipByCat.oneway, ...state.settings.ignoredOneWayNsids]);
    state.settings.ignoredRecipByCat.oneway = [...merged];
  }
  return state.settings.ignoredRecipByCat;
}

function getIgnoredRecipSet(cat) {
  const map = ensureIgnoredRecipByCat();
  return new Set(map[cat] || []);
}

function isRecipHidden(cat, nsid) {
  return getIgnoredRecipSet(cat).has(nsid);
}

function getActiveOneWayAccounts() {
  const ignored = getIgnoredRecipSet('oneway');
  return (state.analytics?.oneWayAccounts || []).filter((acc) => !ignored.has(acc.nsid));
}

function renderOwnerAvatarInnerHtml(user) {
  const label = user?.realname || user?.username || 'Flickr';
  const initials = initialsForName(label);
  const buddyUrl = user?.nsid && Number(user.iconserver || 0) > 0
    ? buildBuddyIconUrl(user.nsid, user.iconserver, user.iconfarm)
    : '';
  if (buddyUrl) {
    return `<span style="position:relative; width:100%; height:100%; display:flex; align-items:center; justify-content:center;"><span>${escapeHtml(initials)}</span><img src="${escapeHtml(buddyUrl)}" alt="@${escapeHtml(user.username || '')}" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover;" onerror="this.style.display='none'" /></span>`;
  }
  return `<span>${escapeHtml(initials)}</span>`;
}

function renderMobileFilterHub({ ico, title, totalCount, sub, specs, hubKind }) {
  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar" style="flex-shrink:0;">
        <h2 class="section-title-h2">
          <span class="section-title-ico">${ico}</span>
          <span class="section-title-txt">${escapeHtml(title)}</span>
          ${totalCount !== undefined && totalCount !== '' ? `<span class="section-title-cnt mono">(${escapeHtml(String(totalCount))})</span>` : ''}
        </h2>
        <p class="panel-sub">${escapeHtml(sub)}</p>
      </div>

      <div class="mobile-filter-hub-list">
        ${specs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover mobile-filter-hub-card" data-hub-kind="${hubKind}" data-hub-pick="${escapeHtml(spec.id)}">
            <div class="mobile-filter-hub-left">
              <div class="mobile-filter-hub-badges">
                <span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.title || spec.label)}</span>
                ${spec.hiddenCount ? `<span class="badge-chip chip-green mono" title="${fmtNum(spec.hiddenCount)} compte(s) masqué(s)">🙈 ${fmtNum(spec.hiddenCount)}</span>` : ''}
              </div>
              <span class="mobile-filter-hub-sub">${escapeHtml(spec.sub)}</span>
            </div>
            <div class="mobile-filter-hub-right">
              <span class="mobile-filter-hub-cnt mono">${escapeHtml(String(spec.hubCount !== undefined ? spec.hubCount : spec.count))}</span>
              <span class="mobile-filter-hub-chev" aria-hidden="true">›</span>
            </div>
          </button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderScreenSearchControl(key, placeholder) {
  const val = state[key] || '';
  const isOpen = state.openSearchKey === key;
  const hasQuery = Boolean(val.trim());
  const safePh = escapeHtml(placeholder || 'Rechercher…');
  if (!isOpen) {
    return `
      <div class="screen-search-wrap" data-screen-search-stop="1">
        <button type="button" class="screen-search-btn ${hasQuery ? 'has-query' : ''}" data-screen-search-open="${key}" title="${safePh}" aria-label="${safePh}" aria-expanded="false">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          ${hasQuery ? '<span class="screen-search-dot" aria-hidden="true"></span>' : ''}
        </button>
      </div>
    `;
  }
  return `
    <div class="screen-search-wrap" data-screen-search-stop="1">
      <div class="screen-search-field">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.72; flex-shrink:0;" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="screen-search-inp-${key}" type="text" value="${escapeHtml(val)}" data-screen-search-inp="${key}" placeholder="${safePh}" autocomplete="off" />
        <button type="button" class="screen-search-clear" data-screen-search-clear="${key}" title="Fermer la recherche" aria-label="Fermer la recherche">✕</button>
      </div>
    </div>
  `;
}

function getFeedGivenIdsSet() {
  const set = new Set();
  for (const g of state.dataset?.givenFavorites || []) {
    if (g?.photoId) set.add(String(g.photoId));
  }
  return set;
}

function getFeedUnlikedCount() {
  const feed = state.dataset?.feedPhotos || [];
  if (!feed.length) return 0;
  const givenIds = getFeedGivenIdsSet();
  return feed.filter((p) => !givenIds.has(String(p.id))).length;
}

function getAnalyticsSectionsSpec() {
  const d = t();
  const a = state.analytics;
  const activeOneWayCount = getActiveOneWayAccounts().length;
  const feedUnlikedCount = getFeedUnlikedCount();
  return [
    { id: 'overview', icon: '📊', label: d.nav.overview, desc: d.nav.overviewDesc, badge: '' },
    { id: 'feed', icon: '📰', label: d.nav.feed, desc: d.nav.feedDesc, badge: feedUnlikedCount ? fmtNum(feedUnlikedCount) : '', badgeCls: 'chip-cyan' },
    { id: 'photos', icon: '🖼', label: d.nav.photos, desc: d.nav.photosDesc, badge: '' },
    { id: 'reciprocity', icon: '⇄', label: d.nav.reciprocity, desc: d.nav.reciprocityDesc, badge: activeOneWayCount ? fmtNum(activeOneWayCount) : '', badgeCls: 'chip-red' },
    { id: 'comments', icon: '💬', label: d.nav.comments, desc: d.nav.commentsDesc, badge: a && a.overview.totalCommentsPeriod ? fmtNum(a.overview.totalCommentsPeriod) : '' },
    { id: 'fans', icon: '★', label: d.nav.fans, desc: d.nav.fansDesc, badge: a ? fmtNum(a.overview.totalUniqueFansAll) : '' },
    { id: 'albums', icon: '🏷', label: d.nav.albums, desc: d.nav.albumsDesc, badge: '' },
    { id: 'retention', icon: '⚡', label: d.nav.retention, desc: d.nav.retentionDesc, badge: a && a.churnFans.length ? fmtNum(a.churnFans.length) : '', badgeCls: 'chip-amber' },
    { id: 'evolutions', icon: '📈', label: d.nav.evolutions, desc: d.nav.evolutionsDesc, badge: '' }
  ];
}

function getPublicationSectionsSpec() {
  const d = t();
  const unassigned = getUnassignedGroupsCount(state.dataset);
  return [
    { id: 'groups', icon: '👥', label: d.nav.groups, desc: d.nav.groupsDesc, badge: unassigned > 0 ? fmtNum(unassigned) : '', badgeCls: 'chip-amber' }
  ];
}

function getSectionsSpec() {
  return [...getAnalyticsSectionsSpec(), ...getPublicationSectionsSpec()];
}

function hideSidebarTooltip() {
  const tip = $('sidebar-rail-tooltip');
  if (tip) tip.classList.add('hidden');
}

function showSidebarTooltip(el) {
  if (!state.settings.sidebarCollapsed || !el) return;
  const label = el.getAttribute('data-tooltip');
  if (!label) return;
  const tip = $('sidebar-rail-tooltip');
  if (!tip) return;
  const badgeEl = el.querySelector('.nav-count, .sidebar-badge');
  const badgeText = badgeEl ? badgeEl.textContent.trim() : '';
  const badgeChip = badgeEl?.classList.contains('chip-amber')
    ? 'chip-amber'
    : badgeEl?.classList.contains('chip-red')
      ? 'chip-red'
      : badgeEl?.classList.contains('chip-green')
        ? 'chip-green'
        : badgeEl?.classList.contains('chip-cyan')
          ? 'chip-cyan'
          : '';

  tip.textContent = '';
  const lblSpan = document.createElement('span');
  lblSpan.textContent = label;
  tip.appendChild(lblSpan);
  if (badgeText) {
    const bSpan = document.createElement('span');
    bSpan.className = `badge-chip mono ${badgeChip}`;
    if (!badgeChip) bSpan.style.background = 'var(--glass-bg)';
    bSpan.textContent = badgeText;
    tip.appendChild(bSpan);
  }
  const rect = el.getBoundingClientRect();
  tip.style.left = `${Math.round(rect.right + 10)}px`;
  tip.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
  tip.style.transform = 'translateY(-50%)';
  tip.classList.remove('hidden');
}

function initSidebarRailTooltips() {
  const sidebar = $('desktop-sidebar');
  if (!sidebar) return;
  sidebar.addEventListener('mouseover', (e) => {
    if (!state.settings.sidebarCollapsed) return;
    const btn = e.target.closest('[data-tooltip]');
    if (btn && sidebar.contains(btn)) showSidebarTooltip(btn);
    else hideSidebarTooltip();
  });
  sidebar.addEventListener('mouseleave', hideSidebarTooltip);
  sidebar.addEventListener('focusin', (e) => {
    if (!state.settings.sidebarCollapsed) return;
    const btn = e.target.closest('[data-tooltip]');
    if (btn && sidebar.contains(btn)) showSidebarTooltip(btn);
  });
  sidebar.addEventListener('focusout', hideSidebarTooltip);
  sidebar.addEventListener('click', hideSidebarTooltip);
  window.addEventListener('scroll', hideSidebarTooltip, { passive: true });
}

async function toggleSidebarRail() {
  state.settings.sidebarCollapsed = !state.settings.sidebarCollapsed;
  hideSidebarTooltip();
  closeChannelColorPopover(state);
  closeGroupChannelsPopover(state);
  await persistSettings();
  renderSidebar();
  updateMenuTriggerBadge();
  wireSidebarRailButtons();
}

function ensureSidebarSectionOpen(key) {
  const cur = state.settings.sidebarSections || { analyses: true, publication: true, parametres: true };
  if (!cur[key]) {
    state.settings.sidebarSections = { ...cur, [key]: true };
  }
}

async function toggleSidebarSection(key) {
  const cur = state.settings.sidebarSections || { analyses: true, publication: true, parametres: true };
  state.settings.sidebarSections = {
    ...cur,
    [key]: !cur[key]
  };
  await persistSettings();
  renderSidebar();
  if (state.mobilePickerOpen && isPhoneViewport()) {
    renderMobilePicker();
  }
  wireSidebarRailButtons();
}

const MENU_BURGER_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
const MENU_CHEV_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
const MENU_CLOSE_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';

function updateMenuTriggerBadge() {
  const btn = $('brand-menu-btn');
  const badge = $('brand-menu-badge');
  if (!btn || !badge) return;
  const mobile = isPhoneViewport();
  const fr = resolveLocale(state.settings.lang) === 'fr';
  const isOpen = mobile ? Boolean(state.mobilePickerOpen) : !Boolean(state.settings.sidebarCollapsed);

  btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  badge.classList.toggle('is-open', isOpen);
  if (mobile) {
    badge.innerHTML = isOpen ? MENU_CLOSE_SVG : MENU_BURGER_SVG;
    btn.title = isOpen
      ? (fr ? 'Fermer le menu' : 'Close menu')
      : (fr ? 'Ouvrir le menu' : 'Open menu');
    btn.setAttribute('aria-label', btn.title);
  } else {
    badge.innerHTML = isOpen ? MENU_CHEV_SVG : MENU_BURGER_SVG;
    btn.title = isOpen
      ? (fr ? 'Replier le menu' : 'Collapse menu')
      : (fr ? 'Déplier le menu' : 'Expand menu');
    btn.setAttribute('aria-label', btn.title);
  }
}

function buildAdaptiveMenuHtml(isMobile = false) {
  const d = t();
  const collapsed = !isMobile && Boolean(state.settings.sidebarCollapsed);
  const secState = state.settings.sidebarSections || { analyses: true, publication: true, parametres: true };
  const analysesOpen = Boolean(secState.analyses);
  const pubOpen = Boolean(secState.publication);
  const paramOpen = Boolean(secState.parametres);
  const fr = resolveLocale(state.settings.lang) === 'fr';

  const railToggleTip = collapsed
    ? (fr ? 'Déplier le menu' : 'Expand menu')
    : (fr ? 'Replier le menu' : 'Collapse menu');

  const renderNavItem = (s) => {
    const active = state.view === s.id || (state.view === 'fanDetail' && state.prevBeforeFan === s.id);
    const attr = isMobile ? `data-mobile-nav="${s.id}"` : `data-nav="${s.id}"`;
    return `
      <button type="button" class="nav-btn ${active ? 'active' : ''}" ${attr} data-tooltip="${escapeHtml(s.label)}" title="${escapeHtml(s.label)}" aria-label="${escapeHtml(s.label)}">
        <span class="nav-btn-left"><span>${s.icon}</span><span class="sidebar-label">${escapeHtml(s.label)}</span></span>
        ${s.badge ? `<span class="nav-count mono ${s.badgeCls || ''}">${escapeHtml(s.badge)}</span>` : ''}
      </button>
    `;
  };

  const analyticsSections = getAnalyticsSectionsSpec();
  const publicationSections = getPublicationSectionsSpec();
  const settingsSections = getSettingsSectionsSpec();
  const bioActive = Boolean(state.settings.webauthnCredId);
  const stabAttr = isMobile ? 'data-mob-stab' : 'data-stab';
  const logoutId = isMobile ? 'btn-mob-logout' : 'btn-sidebar-logout';

  return `
    <div class="sidebar-scroll-area">
      <div class="sidebar-top-row">
        <button type="button" class="sidebar-section-header sidebar-section-toggle" data-toggle-sgroup="analyses" aria-expanded="${analysesOpen}">
          <span class="sidebar-section-chev" aria-hidden="true">${analysesOpen ? '▾' : '▸'}</span>
          <span>${escapeHtml(d.sectionsLabel)}</span>
        </button>
        ${!isMobile
          ? `<button type="button" class="glass-btn sidebar-rail-toggle-btn" data-toggle-rail="1" data-tooltip="${escapeHtml(railToggleTip)}" title="${escapeHtml(railToggleTip)}" aria-expanded="${!collapsed}" aria-label="${escapeHtml(railToggleTip)}">${collapsed ? '»' : '«'}</button>`
          : ''}
      </div>
      <div class="sidebar-group-list ${analysesOpen ? '' : 'hidden'}">
        ${analyticsSections.map(renderNavItem).join('')}
      </div>

      <div class="sidebar-pub-sep">
        <button type="button" class="sidebar-section-header sidebar-section-toggle" data-toggle-sgroup="publication" aria-expanded="${pubOpen}">
          <span class="sidebar-section-chev" aria-hidden="true">${pubOpen ? '▾' : '▸'}</span>
          <span>${escapeHtml(d.publicationLabel)}</span>
        </button>
        <div class="sidebar-group-list ${pubOpen ? '' : 'hidden'}">
          ${publicationSections.map(renderNavItem).join('')}
        </div>
      </div>

      <div class="sidebar-pub-sep">
        <button type="button" class="sidebar-section-header sidebar-section-toggle" data-toggle-sgroup="parametres" aria-expanded="${paramOpen}">
          <span class="sidebar-section-chev" aria-hidden="true">${paramOpen ? '▾' : '▸'}</span>
          <span>${escapeHtml(d.settingsTitle)}</span>
        </button>
        <div class="sidebar-group-list ${paramOpen ? '' : 'hidden'}">
          ${settingsSections
            .map(
              (s) => `
            <button type="button" class="nav-btn ${state.view === 'settings' && state.settingsTab === s.id ? 'active' : ''}" ${stabAttr}="${s.id}" data-tooltip="${escapeHtml(s.label)}" title="${escapeHtml(s.label)}" aria-label="${escapeHtml(s.label)}">
              <span class="nav-btn-left"><span>${s.icon}</span><span class="sidebar-label">${escapeHtml(s.label)}</span></span>
            </button>`
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="sidebar-sep-logout">
      <button type="button" class="nav-btn nav-btn-logout" id="${logoutId}" data-tooltip="${escapeHtml(d.settingsNav.logout)}" title="${escapeHtml(d.settingsNav.logout)}" aria-label="${escapeHtml(d.settingsNav.logout)}">
        <span class="nav-btn-left">${POWER_SVG}<span class="sidebar-label">${escapeHtml(d.settingsNav.logout)}</span></span>
        <span class="sidebar-badge badge-chip ${bioActive ? 'chip-green' : 'chip-amber'}">${escapeHtml(bioActive ? d.lock.readyBadge : d.lock.inactiveBadge)}</span>
      </button>
    </div>
  `;
}

function wireSidebarRailButtons() {
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.onclick = () => setView(el.dataset.nav);
  });
  document.querySelectorAll('[data-stab]').forEach((el) => {
    el.onclick = () => openSettings(el.dataset.stab, false);
  });
  document.querySelectorAll('[data-toggle-rail]').forEach((el) => {
    el.onclick = toggleSidebarRail;
  });
  document.querySelectorAll('[data-toggle-sgroup]').forEach((el) => {
    el.onclick = () => toggleSidebarSection(el.dataset.toggleSgroup);
  });
  const logoutSide = $('btn-sidebar-logout');
  if (logoutSide) logoutSide.onclick = requestLogoutLock;
}

function getSettingsSectionsSpec() {
  const d = t();
  return [
    { id: 'period', icon: '📅', label: d.settingsNav.period, desc: getActivePeriodLabel() },
    { id: 'api', icon: '🔑', label: d.settingsNav.api, desc: state.settings.flickrUserInput || (state.settings.apiKey ? 'Connecté ✓' : d.status.notConfigured) },
    { id: 'appearance', icon: '🎨', label: d.settingsNav.appearance, desc: `${state.settings.theme.toUpperCase()} · ${state.settings.lang.toUpperCase()}` },
    { id: 'storage', icon: '☁', label: d.settingsNav.storage, desc: `${fmtNum(Object.keys(state.dataset?.photos || {}).length)} photos` },
    { id: 'security', icon: '🛡', label: d.settingsNav.security, desc: state.settings.webauthnCredId ? d.settings.bioActive : d.settings.bioInactive },
    { id: 'install', icon: '📲', label: d.settingsNav.install, desc: 'Application & QR code pré-configuré' },
    { id: 'about', icon: 'ⓘ', label: d.settingsNav.about, desc: `v${APP_CONFIG.appVersion}` }
  ];
}

function closeSyncMenu() {
  state.syncMenuOpen = false;
  const menu = $('sync-dd-menu');
  const btn = $('btn-sync');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  syncOverlayHistory();
}

function toggleSyncMenu(evt) {
  if (evt) evt.stopPropagation();
  if (state.syncMenuOpen) {
    closeSyncMenu();
    return;
  }
  state.syncMenuOpen = true;
  renderSyncMenu();
}

async function refreshFollowerStats(silent = false) {
  if (state.followersLoading) return;
  if (state.dataset?.isDemo) {
    if (!silent) showToast('Mode démo : compteur Followers simulé (1 482).');
    return;
  }
  const relayUrl = (state.settings.followersRelayUrl || DEFAULT_SETTINGS.followersRelayUrl || '').trim();
  if (!relayUrl) {
    if (!silent) showToast('Le service de synchronisation Flickr n’est pas configuré dans Paramètres → Compte Flickr & Synchro.');
    return;
  }
  const u = state.dataset?.user;
  const target = (u?.pathAlias || u?.nsid || state.settings.flickrUserInput || '').trim();
  if (!target) {
    if (!silent) showToast('Configure d’abord ton profil Flickr dans les paramètres.');
    return;
  }
  state.followersLoading = true;
  if (!silent) renderAll();
  try {
    const stats = await fetchFollowerStatsViaRelay(relayUrl, target);
    recordFollowerSnapshot(state.dataset, stats);
    await persistDataset();
    if (!silent) {
      showToast(`Followers actualisés : ${fmtNum(stats.count)}${stats.following !== null ? ` (${fmtNum(stats.following)} abonnements)` : ''}.`);
    }
  } catch (err) {
    if (!silent) {
      showToast(err?.message || 'Impossible de récupérer le nombre de followers.');
    }
  } finally {
    state.followersLoading = false;
    renderAll();
  }
}

async function refreshContactsFeed(silent = false, target = 'all') {
  if (state.feedLoading) return;
  if (state.dataset?.isDemo) {
    if (!silent) {
      showToast(
        target === 'explore'
          ? 'Mode démo : sélection Explore du jour simulée (9 photos).'
          : 'Mode démo : fil d’actualité & Explore du jour simulés.'
      );
    }
    return;
  }
  const apiKey = getEffectiveApiKey();
  const userInput = (state.settings.flickrUserInput || '').trim();
  const exploreOnly = target === 'explore';
  if (!apiKey || (!exploreOnly && !state.dataset?.user?.nsid && !userInput)) {
    if (!silent) {
      openSettings('api', false);
      showToast(exploreOnly ? 'Configure d’abord une clé API Flickr.' : 'Renseigne d’abord ton profil Flickr.');
    }
    return;
  }
  state.feedLoading = true;
  if (!silent || state.view === 'feed') renderAll();
  try {
    const getRecentGivenMinDate = () => {
      const list = Array.isArray(state.dataset?.givenFavorites) ? state.dataset.givenFavorites : [];
      let maxTs = 0;
      for (const item of list) {
        const ts = Number(item?.favedate || 0);
        if (ts > maxTs) maxTs = ts;
      }
      return maxTs > 0 ? Math.max(0, maxTs - 2 * 86400) : 0;
    };

    if (exploreOnly) {
      const nsid = state.dataset?.user?.nsid || '';
      const minFaveDate = getRecentGivenMinDate();
      const tasks = [fetchExploreTodayFeed(apiKey, { perPage: 500 })];
      if (nsid) {
        tasks.push(
          fetchGivenFavorites(apiKey, nsid, {
            minFaveDate,
            existingGiven: minFaveDate > 0 ? state.dataset.givenFavorites : null,
            maxPages: 2
          })
        );
      }
      const [exploreRes, givenRes] = await Promise.allSettled(tasks);
      if (exploreRes.status !== 'fulfilled') {
        throw exploreRes.reason || new Error('Impossible de charger Explore du jour.');
      }
      state.dataset.exploreTodayPhotos = exploreRes.value;
      state.dataset.exploreTodaySyncedAt = Date.now();
      if (givenRes && givenRes.status === 'fulfilled') {
        state.dataset.givenFavorites = givenRes.value;
        recomputeAnalytics();
      }
      await persistDataset();
      if (!silent) {
        showToast(`Explore du jour actualisé : ${fmtNum(exploreRes.value.length)} photo${exploreRes.value.length > 1 ? 's' : ''}.`);
      }
      return;
    }

    let nsid = state.dataset?.user?.nsid;
    if (!nsid) {
      const resolved = await resolveFlickrUser(apiKey, userInput);
      nsid = resolved.nsid;
      state.dataset.user = resolved;
    }
    const minFaveDate = getRecentGivenMinDate();
    const [contactsRes, exploreRes, givenRes] = await Promise.allSettled([
      fetchContactsFeed(apiKey, nsid, { count: 50 }),
      fetchExploreTodayFeed(apiKey, { perPage: 500 }),
      fetchGivenFavorites(apiKey, nsid, {
        minFaveDate,
        existingGiven: minFaveDate > 0 ? state.dataset.givenFavorites : null,
        maxPages: 2
      })
    ]);
    let updatedContacts = false;
    let updatedExplore = false;
    if (contactsRes.status === 'fulfilled') {
      state.dataset.feedPhotos = contactsRes.value;
      state.dataset.feedSyncedAt = Date.now();
      updatedContacts = true;
    }
    if (exploreRes.status === 'fulfilled') {
      state.dataset.exploreTodayPhotos = exploreRes.value;
      state.dataset.exploreTodaySyncedAt = Date.now();
      updatedExplore = true;
    }
    if (givenRes.status === 'fulfilled') {
      state.dataset.givenFavorites = givenRes.value;
      recomputeAnalytics();
    }
    if (!updatedContacts && !updatedExplore) {
      throw contactsRes.reason || exploreRes.reason || new Error('Impossible de charger le fil d’actualité.');
    }
    await persistDataset();
    if (!silent) {
      const fCnt = (state.dataset.feedPhotos || []).length;
      const eCnt = (state.dataset.exploreTodayPhotos || []).length;
      showToast(`Fil actualisé : ${fmtNum(fCnt)} photo${fCnt > 1 ? 's' : ''} abonnements · ${fmtNum(eCnt)} Explore du jour.`);
    }
  } catch (err) {
    if (!silent) {
      showToast(err?.message || 'Impossible de charger le fil d’actualité.');
    }
  } finally {
    state.feedLoading = false;
    renderAll();
  }
}

function getGasRelayUrl() {
  return (state.settings.followersRelayUrl || DEFAULT_SETTINGS.followersRelayUrl || '').trim();
}

async function checkRelayOAuthStatus(silent = false) {
  const relayUrl = getGasRelayUrl();
  if (!relayUrl) {
    state.relayOAuthStatus = null;
    if (!silent) renderAll();
    return null;
  }
  if (!silent) {
    state.relayOAuthLoading = true;
    renderAll();
  }
  try {
    const status = await fetchRelayOAuthStatus(relayUrl, state.settings.oauthSessionToken || '');
    state.relayOAuthStatus = status;
    if (status.publicApiKey) {
      state.sharedApiKey = status.publicApiKey;
    }
    if (status.oauthConnected) {
      state.relayOAuthPendingAuth = false;
      state.relayOAuthFlowId = '';
      state.relayOAuthAuthUrl = '';
    }
    if (!silent) {
      showToast(
        status.oauthConnected
          ? `Connexion Flickr active (${status.oauthUser ? `@${status.oauthUser}` : 'OAuth connecté'}) ✓`
          : status.oauthKeysConfigured
            ? 'Relais prêt : clique sur « Autoriser mon compte Flickr ».'
            : 'Ajoute FLICKR_API_KEY et FLICKR_API_SECRET dans Google Apps Script.'
      );
    }
    return status;
  } catch (err) {
    if (!silent) showToast(err?.message || 'Impossible de joindre le relais Google Apps Script.');
    return null;
  } finally {
    state.relayOAuthLoading = false;
    renderAll();
  }
}

async function handleStartRelayOAuth() {
  const relayUrl = getGasRelayUrl();
  if (!relayUrl) {
    showToast('Renseigne d’abord l’URL du relais Google Apps Script.');
    return;
  }
  state.relayOAuthLoading = true;
  renderAll();
  try {
    const res = await startRelayOAuth(relayUrl);
    state.relayOAuthPendingAuth = true;
    state.relayOAuthFlowId = res.flowId || '';
    state.relayOAuthAuthUrl = res.authUrl || '';
    state.relayOAuthPinInput = '';
    if (res.authUrl) {
      window.open(res.authUrl, '_blank', 'noopener,noreferrer');
    }
    showToast('Autorise Babel Flickr dans l’onglet ouvert puis colle le code à 9 chiffres ici.');
  } catch (err) {
    showToast(err?.message || 'Impossible de démarrer l’autorisation Flickr.');
  } finally {
    state.relayOAuthLoading = false;
    renderAll();
  }
}

async function handleVerifyRelayOAuth() {
  const relayUrl = getGasRelayUrl();
  const pin = ($('inp-oauth-pin')?.value || state.relayOAuthPinInput || '').trim();
  if (!pin) {
    showToast('Colle le code de vérification à 9 chiffres affiché par Flickr.');
    return;
  }
  state.relayOAuthLoading = true;
  renderAll();
  try {
    const res = await verifyRelayOAuth(relayUrl, state.relayOAuthFlowId, pin);
    state.relayOAuthPendingAuth = false;
    state.relayOAuthFlowId = '';
    state.relayOAuthAuthUrl = '';
    state.relayOAuthPinInput = '';
    if (res.sessionToken) {
      state.settings.oauthSessionToken = res.sessionToken;
    }
    if (res.publicApiKey) {
      state.sharedApiKey = res.publicApiKey;
    }
    if (!(state.settings.flickrUserInput || '').trim() && (res.username || res.nsid)) {
      state.settings.flickrUserInput = res.username || res.nsid;
    }
    await persistSettings();
    state.relayOAuthStatus = {
      ...(state.relayOAuthStatus || {}),
      multiUser: true,
      publicApiKey: res.publicApiKey || state.sharedApiKey || '',
      oauthKeysConfigured: true,
      oauthConnected: true,
      oauthUser: res.username || '',
      oauthNsid: res.nsid || '',
      checkedAt: Date.now()
    };
    showToast(`❤️ Connecté en tant que ${res.username ? `@${res.username}` : 'ton compte Flickr'} !`);
  } catch (err) {
    showToast(err?.message || 'Code Flickr invalide ou expiré.');
  } finally {
    state.relayOAuthLoading = false;
    renderAll();
  }
}

async function handleDisconnectRelayOAuth() {
  const relayUrl = getGasRelayUrl();
  state.relayOAuthLoading = true;
  renderAll();
  try {
    await disconnectRelayOAuth(relayUrl, state.settings.oauthSessionToken || '');
    state.settings.oauthSessionToken = '';
    await persistSettings();
    state.relayOAuthPendingAuth = false;
    state.relayOAuthFlowId = '';
    state.relayOAuthAuthUrl = '';
    state.relayOAuthStatus = {
      ...(state.relayOAuthStatus || {}),
      oauthConnected: false,
      oauthUser: '',
      oauthNsid: '',
      checkedAt: Date.now()
    };
    showToast('Session OAuth Flickr déconnectée.');
  } catch (err) {
    showToast(err?.message || 'Impossible de déconnecter OAuth.');
  } finally {
    state.relayOAuthLoading = false;
    renderAll();
  }
}

function applyLocalFavoriteToggle(photoId, shouldLike, meta = {}, adjustCounter = true) {
  const pid = String(photoId);
  if (!Array.isArray(state.dataset.givenFavorites)) state.dataset.givenFavorites = [];
  if (shouldLike) {
    if (!state.dataset.givenFavorites.some((g) => String(g.photoId) === pid)) {
      state.dataset.givenFavorites.unshift({
        photoId: pid,
        owner: meta.owner || '',
        ownername: meta.ownername || meta.owner || '',
        title: meta.title || '',
        favedate: Math.floor(Date.now() / 1000),
        urlQ: meta.urlQ || '',
        urlM: meta.urlM || ''
      });
    }
  } else {
    state.dataset.givenFavorites = state.dataset.givenFavorites.filter((g) => String(g.photoId) !== pid);
  }
  if (adjustCounter) {
    for (const arr of [state.dataset.feedPhotos, state.dataset.exploreTodayPhotos]) {
      if (!Array.isArray(arr)) continue;
      const fp = arr.find((x) => String(x.id) === pid);
      if (fp && fp.countFaves !== null && fp.countFaves !== undefined) {
        fp.countFaves = Math.max(0, Number(fp.countFaves) + (shouldLike ? 1 : -1));
      }
    }
    for (const entry of Object.values(state.userRecentPhotosCache || {})) {
      if (!Array.isArray(entry?.photos)) continue;
      const rp = entry.photos.find((x) => String(x.photoId) === pid);
      if (rp && rp.countFaves !== null && rp.countFaves !== undefined) {
        rp.countFaves = Math.max(0, Number(rp.countFaves) + (shouldLike ? 1 : -1));
      }
    }
  }
}

async function togglePhotoFavorite(photoId, meta = {}) {
  const pid = String(photoId || '').trim();
  if (!pid || state.likingPhotoIds.includes(pid)) return;
  const alreadyLiked = getFeedGivenIdsSet().has(pid);
  const shouldLike = !alreadyLiked;

  if (state.dataset?.isDemo) {
    applyLocalFavoriteToggle(pid, shouldLike, meta, true);
    await persistDataset();
    recomputeAnalytics();
    showToast(shouldLike ? '❤️ Photo likée (mode démo).' : 'Like retiré (mode démo).');
    renderAll();
    return;
  }

  const relayUrl = getGasRelayUrl();
  if (!relayUrl) {
    openSettings('api', false);
    showToast('Configure ton relais Google Apps Script pour activer le like direct.');
    return;
  }

  state.likingPhotoIds = [...state.likingPhotoIds, pid];
  renderAll();
  try {
    const res = await toggleFavoriteViaRelay(
      relayUrl,
      state.settings.oauthSessionToken || '',
      pid,
      shouldLike
    );
    const adjust = !(res.alreadyLiked || res.alreadyUnliked);
    applyLocalFavoriteToggle(pid, shouldLike, meta, adjust);
    await persistDataset();
    recomputeAnalytics();
    if (state.relayOAuthStatus && !state.relayOAuthStatus.oauthConnected) {
      state.relayOAuthStatus.oauthConnected = true;
    }
    showToast(shouldLike ? '❤️ Photo likée sur Flickr !' : 'Like retiré sur Flickr.');
  } catch (err) {
    const msg = err?.message || 'Impossible de modifier le favori sur Flickr.';
    showToast(msg);
    if (
      err?.code === 'OAUTH_NOT_CONNECTED' ||
      err?.code === 'KEYS_NOT_CONFIGURED' ||
      /FLICKR_API_SECRET|non autorisé/i.test(msg)
    ) {
      openSettings('api', false);
    }
  } finally {
    state.likingPhotoIds = state.likingPhotoIds.filter((x) => x !== pid);
    renderAll();
  }
}

function getFollowersOverviewMeta() {
  const fs = state.dataset?.followersStats || null;
  const count = fs && Number.isFinite(Number(fs.count)) ? Number(fs.count) : null;
  const following = fs && fs.following !== null && fs.following !== undefined && Number.isFinite(Number(fs.following))
    ? Number(fs.following)
    : Object.keys(state.dataset?.contacts || {}).length || null;
  const hist = Array.isArray(state.dataset?.followersHistory) ? state.dataset.followersHistory : [];
  let delta = null;
  if (count !== null && hist.length >= 2) {
    const prev = hist[hist.length - 2];
    if (prev && Number.isFinite(Number(prev.count))) {
      delta = count - Number(prev.count);
    }
  }
  const fetchedRel = fs?.fetchedAt ? formatRelDate(Math.floor(fs.fetchedAt / 1000)) : '';
  return { count, following, delta, fetchedRel };
}

function renderSyncMenu() {
  const menu = $('sync-dd-menu');
  const btn = $('btn-sync');
  if (!menu) return;
  const relayUrl = (state.settings.oauthRelayUrl || state.settings.publishProxyUrl || '').trim();
  const privActive = state.settings.syncPrivateContacts !== false && Boolean(state.relayOAuthStatus?.oauthConnected || relayUrl);
  const items = [
    { id: 'incremental', ico: '⚡', title: 'Mise à jour rapide', desc: 'Photos modifiées et interactions récentes', badge: 'Rapide', badgeCls: 'chip-cyan' },
    { id: 'feed', ico: '📰', title: 'Fil d’actualité', desc: 'Abonnements & Explore du jour', badge: '~1 s', badgeCls: 'chip-cyan' },
    { id: 'photos', ico: '🖼', title: 'Photos & Stats (+ Explore)', desc: 'Vues, favoris modifiés et sélections Explore récentes', badge: 'Rapide', badgeCls: 'chip-amber' },
    { id: 'followers', ico: '👥', title: 'Compteur Followers', desc: 'Actualise ton nombre d’abonnés Flickr', badge: '~1 s', badgeCls: 'chip-green' },
    { id: 'contacts', ico: '👤', title: 'Abonnements / Contacts', desc: privActive ? 'Inclut tes contacts privés' : 'Met à jour la liste de tes abonnements', badge: '~1 s', badgeCls: 'chip-green' },
    { id: 'reciprocity', ico: '⇄', title: 'Réciprocité (Contacts + Likes)', desc: 'Actualise les comptes « Sens unique »', badge: '~3 s', badgeCls: 'chip-violet' },
    { id: 'groups', ico: '👥', title: 'Groupes Flickr uniquement', desc: 'Met à jour Groupes & Canaux', badge: '~1 s', badgeCls: 'chip-amber' },
    { id: 'albums', ico: '🏷', title: 'Albums uniquement', desc: 'Albums et photos associées', badge: '~3 s', badgeCls: '' }
  ];

  const u = state.dataset?.user;
  const photoCount = Object.keys(state.dataset?.photos || {}).length;
  menu.innerHTML = `
    <div class="sync-dd-head" style="gap:8px;">
      <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
        <span class="owner-avatar-btn" style="width:32px; height:32px; pointer-events:none;">
          <span class="owner-avatar-inner" style="font-size:10.5px;">${renderOwnerAvatarInnerHtml(u)}</span>
        </span>
        <div style="min-width:0;">
          <div style="font-size:12px; font-weight:700; color:var(--text-main); text-transform:none; letter-spacing:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${u ? `@${escapeHtml(u.username)}${u.isPro ? ' · Pro' : ''}` : 'Synchronisation Flickr'}</div>
          <div style="font-size:10.5px; font-weight:500; color:var(--text-dim); text-transform:none; letter-spacing:0;">${photoCount ? `${fmtNum(photoCount)} photos` : 'Compte non synchronisé'}${privActive ? ' · 🔒 + privés' : ''}</div>
        </div>
      </div>
      <button type="button" class="glass-btn" id="btn-sync-dd-account" style="padding:4px 8px; font-size:11px; flex-shrink:0;">🔑 Compte</button>
    </div>
    ${items
      .map(
        (it) => `
      <button type="button" class="sync-dd-item" data-sync-scope="${it.id}" ${state.syncing ? 'disabled' : ''}>
        <span class="sync-dd-ico">${it.ico}</span>
        <span class="sync-dd-body">
          <span class="sync-dd-title">${escapeHtml(it.title)}</span>
          <span class="sync-dd-desc">${escapeHtml(it.desc)}</span>
        </span>
        ${it.badge ? `<span class="badge-chip sync-dd-badge ${it.badgeCls} mono">${escapeHtml(it.badge)}</span>` : '<span></span>'}
      </button>`
      )
      .join('')}
    <div class="sync-dd-sep"></div>
    <button type="button" class="sync-dd-item" data-sync-scope="full" ${state.syncing ? 'disabled' : ''}>
      <span class="sync-dd-ico">🔄</span>
      <span class="sync-dd-body">
        <span class="sync-dd-title">Synchronisation complète</span>
        <span class="sync-dd-desc">Recharger tout l’historique Flickr</span>
      </span>
      <span class="badge-chip sync-dd-badge chip-amber mono">Complet</span>
    </button>
  `;

  const btnAcc = $('btn-sync-dd-account');
  if (btnAcc) {
    btnAcc.onclick = () => {
      closeSyncMenu();
      openSettings('api', false);
    };
  }
  menu.querySelectorAll('[data-sync-scope]').forEach((el) => {
    el.onclick = () => {
      const scope = el.dataset.syncScope;
      closeSyncMenu();
      startSync(scope);
    };
  });

  menu.classList.remove('hidden');
  syncOverlayHistory();
  if (btn) {
    btn.setAttribute('aria-expanded', 'true');
    const rect = btn.getBoundingClientRect();
    const menuW = Math.min(320, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - menuW - 12, rect.right - menuW));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(rect.bottom + 8)}px`;
  }
}

function renderTopbar() {
  const d = t();
  document.documentElement.lang = resolveLocale(state.settings.lang);
  $('brand-title').textContent = d.appName;
  $('lbl-period-top').textContent = getActivePeriodLabel();

  const u = state.dataset?.user;
  $('brand-subtitle').textContent = u
    ? `@${u.username}${u.isPro ? ' · Pro' : ''}`
    : '';
  const syncBtn = $('btn-sync');
  if (syncBtn) {
    syncBtn.title = u ? `@${u.username}${u.isPro ? ' (Pro)' : ''} · ${d.syncTitle}` : d.syncTitle;
  }
  const ownerAv = $('topbar-owner-avatar-inner');
  if (ownerAv) {
    ownerAv.innerHTML = renderOwnerAvatarInnerHtml(u);
  }

  const pill = $('sync-status-pill');
  const pillTxt = $('sync-status-text');
  const photoCount = Object.keys(state.dataset?.photos || {}).length;
  if (state.syncing) {
    pill.className = 'status-pill warn hide-mobile';
    pillTxt.textContent = d.status.syncing;
  } else if (state.dataset?.isDemo) {
    pill.className = 'status-pill warn hide-mobile';
    pillTxt.textContent = d.status.demoMode;
  } else if (photoCount > 0) {
    pill.className = 'status-pill hide-mobile';
    pillTxt.textContent = d.status.synced(fmtNum(photoCount));
  } else {
    pill.className = 'status-pill warn hide-mobile';
    pillTxt.textContent = d.status.notConfigured;
  }

  $('btn-period-top').classList.toggle('active-ring', state.view === 'settings' && state.settingsTab === 'period');
  updateMenuTriggerBadge();

  const demoBanner = $('demo-banner');
  if (state.dataset?.isDemo && state.view !== 'settings' && !(state.mobilePickerOpen && isPhoneViewport())) {
    demoBanner.classList.remove('hidden');
    $('lbl-demo-banner').textContent = d.onboarding.demoBanner;
    $('btn-exit-demo').textContent = d.onboarding.exitDemo;
  } else {
    demoBanner.classList.add('hidden');
  }
}

function renderSidebar() {
  const sidebarEl = $('desktop-sidebar');
  const statsNav = $('sidebar-stats-mode');
  const collapsed = Boolean(state.settings.sidebarCollapsed);

  if (sidebarEl) sidebarEl.classList.toggle('is-collapsed', collapsed);
  $('app-container').classList.toggle('in-settings', state.view === 'settings');
  statsNav.innerHTML = buildAdaptiveMenuHtml(false);
}

function renderMobilePicker() {
  const picker = $('mobile-section-picker');
  const content = $('view-content');
  const demoBanner = $('demo-banner');
  const showMenu = Boolean(state.mobilePickerOpen && isPhoneViewport());

  updateMenuTriggerBadge();

  if (!showMenu) {
    picker.classList.add('hidden');
    content.classList.remove('hidden');
    if (demoBanner && state.dataset?.isDemo && state.view !== 'settings') {
      demoBanner.classList.remove('hidden');
    }
    syncOverlayHistory();
    return;
  }

  picker.innerHTML = buildAdaptiveMenuHtml(true);
  picker.classList.remove('hidden');
  content.classList.add('hidden');
  if (demoBanner) demoBanner.classList.add('hidden');
  syncOverlayHistory();

  picker.querySelectorAll('[data-mobile-nav]').forEach((el) => {
    el.onclick = () => setView(el.dataset.mobileNav);
  });
  picker.querySelectorAll('[data-mob-stab]').forEach((el) => {
    el.onclick = () => openSettings(el.dataset.mobStab, false);
  });
  picker.querySelectorAll('[data-toggle-sgroup]').forEach((el) => {
    el.onclick = () => toggleSidebarSection(el.dataset.toggleSgroup);
  });
  const mobLogout = picker.querySelector('#btn-mob-logout');
  if (mobLogout) {
    mobLogout.onclick = () => {
      state.mobilePickerOpen = false;
      renderMobilePicker();
      requestLogoutLock();
    };
  }
}

function renderAvatarHtml(person, size = 'md') {
  const cls = size === true || size === 'lg' ? 'avatar avatar-lg' : size === 'sm' ? 'avatar avatar-sm' : 'avatar';
  if (person.avatarUrl) {
    return `<img class="${cls}" src="${escapeHtml(person.avatarUrl)}" alt="${escapeHtml(person.name)}" loading="lazy" onerror="this.outerHTML='<div class=&quot;${cls}&quot; style=&quot;background:${escapeHtml(person.color)}&quot;>${escapeHtml(person.initials)}</div>'" />`;
  }
  return `<div class="${cls}" style="background:${escapeHtml(person.color)};">${escapeHtml(person.initials)}</div>`;
}

function renderExplorePillHtml(explore) {
  if (!explore) return '';
  const parts = ['Publiée sur Flickr Explore'];
  if (explore.date) parts.push(`le ${formatDateFR(explore.date)}`);
  if (explore.rank) parts.push(`(#${explore.rank})`);
  const tip = parts.join(' ');
  const label = explore.rank ? `✨ Explore #${explore.rank}` : '✨ Explore';
  return `<span class="photo-pill photo-pill-explore" title="${escapeHtml(tip)}">${escapeHtml(label)}</span>`;
}

function getSharpPhotoUrls(ph) {
  const urlM = (ph?.urlM || '').trim();
  const urlQ = (ph?.urlQ || '').trim();
  const raw = urlM || urlQ;
  if (!raw) return { primary: '', fallback: '' };
  const upgraded = raw.replace(/_[qst](\.[a-z0-9]+)(\?.*)?$/i, '$1$2');
  if (upgraded !== raw) return { primary: upgraded, fallback: raw };
  return { primary: raw, fallback: urlQ && urlQ !== raw ? urlQ : '' };
}

function renderPhotoThumbImgHtml(ph) {
  const { primary, fallback } = getSharpPhotoUrls(ph);
  if (!primary) return '';
  const fbAttr = fallback && fallback !== primary ? ` data-fb="${escapeHtml(fallback)}"` : '';
  return `<img class="photo-thumb-img" src="${escapeHtml(primary)}"${fbAttr} alt="" loading="lazy" decoding="async" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){this.src=this.dataset.fb;}else{this.style.display='none';}" />`;
}

function renderFollowChip(isFollowing, mini = false) {
  const d = t();
  const lbl = isFollowing ? d.reciprocity.followedByYou : d.reciprocity.notFollowedByYou;
  const cls = isFollowing ? 'chip-green' : 'chip-cyan';
  const tip = isFollowing ? 'Tu es abonné à ce compte Flickr' : 'Tu n’es pas abonné à ce compte Flickr';
  return `<span class="badge-chip ${cls}" title="${escapeHtml(tip)}"${mini ? ' style="padding:1px 6px; font-size:9.5px;"' : ''}>${escapeHtml(lbl)}</span>`;
}

function getFanListContainerCls() {
  const mode = state.settings.fanViewMode || 'list';
  if (mode === 'grid') return 'row-list is-grid-list';
  if (mode === 'compact') return 'row-list is-compact-list';
  return 'row-list';
}

function renderOnboarding() {
  const d = t();
  return `
    <div class="glass-panel panel-pad" style="max-width:680px; margin:24px auto; text-align:center; align-items:center;">
      <img src="./assets/icon.svg" alt="Babel Flickr" width="76" height="76" />
      <h1 style="margin:0; font-size:22px;">${escapeHtml(d.onboarding.title)}</h1>
      <p style="margin:0; font-size:13.5px; line-height:1.6; color:var(--text-muted); max-width:540px;">${escapeHtml(d.onboarding.desc)}</p>
      <div class="btn-row" style="justify-content:center; margin-top:6px;">
        <button type="button" class="glass-btn glass-btn-primary" id="btn-onboard-api">${escapeHtml(d.onboarding.btnConfig)}</button>
        <button type="button" class="glass-btn" id="btn-onboard-demo">${escapeHtml(d.onboarding.btnDemo)}</button>
      </div>
    </div>
  `;
}

function renderOverview() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const ov = a.overview;
  const periodLbl = getActivePeriodLabel();
  const activeOneWay = getActiveOneWayAccounts();
  const commPerLike = ov.totalCommentsPeriod > 0 ? Math.round(ov.totalLikesPeriod / ov.totalCommentsPeriod) : 0;
  const deltaBadge =
    ov.deltaPct !== null
      ? `<span class="badge-chip ${ov.deltaPct >= 0 ? 'chip-green' : 'chip-red'}">${ov.deltaPct >= 0 ? '+' : ''}${ov.deltaPct}%</span>`
      : '';
  const fMeta = getFollowersOverviewMeta();
  const followersBadge = state.followersLoading
    ? '<span class="badge-chip chip-cyan">⏳</span>'
    : fMeta.delta !== null && fMeta.delta !== 0
      ? `<span class="badge-chip ${fMeta.delta > 0 ? 'chip-green' : 'chip-red'}">${fMeta.delta > 0 ? '+' : ''}${fmtNum(fMeta.delta)}</span>`
      : fMeta.count !== null
        ? '<span class="badge-chip chip-green">👥</span>'
        : '<span class="badge-chip chip-amber">↻</span>';
  const followersSub = state.followersLoading
    ? 'Actualisation…'
    : fMeta.count !== null
      ? `${fMeta.following !== null ? `${fmtNum(fMeta.following)} abonnements` : 'Compte Flickr'}${fMeta.fetchedRel ? ` · ${fMeta.fetchedRel}` : ''}`
      : 'Cliquer pour actualiser';

  return `
    <div class="screen-head screen-head-bar">
      <h2 class="section-title-h2">
        <span class="section-title-ico">📊</span>
        <span class="section-title-txt">${escapeHtml(d.nav.overview)}</span>
      </h2>
      <p class="panel-sub">${escapeHtml(d.nav.overviewDesc || periodLbl)} · ${escapeHtml(periodLbl)} · Clique sur une tuile pour explorer</p>
    </div>

    <!-- 6 Clickable KPI Cards (Auto-fit Desktop, 2x3 balanced Mobile) -->
    <div class="kpi-grid-6">
      <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="photos" data-ov-photosort="period" title="Voir les photos likées sur la période">
        <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.overview.likesReceived)}</span>${deltaBadge}</div>
        <div class="kpi-value mono">${fmtNum(ov.totalLikesPeriod)}</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(periodLbl)}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </button>

      <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="photos" data-ov-photosort="recent" title="Voir tes photos les plus récentes">
        <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.overview.photosPosted)}</span><span class="badge-chip chip-amber">📷</span></div>
        <div class="kpi-value mono">${fmtNum(ov.postedPhotos)}</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(d.overview.likesPerPhoto(Math.round(ov.totalLikesPeriod / Math.max(ov.postedPhotos, 1))))}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </button>

      <div role="button" tabindex="0" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="evolutions" data-ov-evolutionssub="followers" title="Voir la courbe d’évolution des followers dans Évolutions (ou cliquer sur ↻ pour actualiser le compteur)">
        <div class="kpi-top">
          <span class="kpi-top-lbl">Followers</span>
          <span class="kpi-top-right">
            ${followersBadge}
            <button type="button" id="btn-overview-refresh-followers" class="ov-mini-refresh-btn" ${state.followersLoading ? 'disabled' : ''} title="Actualiser le compteur de followers" aria-label="Actualiser le compteur de followers">${state.followersLoading ? '⏳' : '↻'}</button>
          </span>
        </div>
        <div class="kpi-value mono">${fMeta.count !== null ? fmtNum(fMeta.count) : '—'}</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(followersSub)}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </div>

      <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="fans" data-ov-fansort="period" title="Voir le classement des fans actifs sur la période">
        <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.overview.uniqueFans)}</span><span class="badge-chip chip-pink">${escapeHtml(d.overview.newCount(fmtNum(ov.newFansPeriod)))}</span></div>
        <div class="kpi-value mono">${fmtNum(ov.uniqueFansPeriod)}</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(d.overview.returningVsNew(ov.returningSharePct, ov.newSharePct))}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </button>

      <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="comments" data-ov-commentssub="recent" title="Voir les derniers commentaires reçus">
        <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.overview.comments)}</span><span class="badge-chip chip-cyan">${escapeHtml(d.overview.fansBadge(fmtNum(ov.commentersCount)))}</span></div>
        <div class="kpi-value mono">${fmtNum(ov.totalCommentsPeriod)}</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(d.overview.commRatio(commPerLike))}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </button>

      <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn" data-overview-jump="photos" data-ov-photosort="ratio" title="Voir les photos avec le meilleur taux d’engagement">
        <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.overview.engagement)}</span><span class="badge-chip chip-violet">${escapeHtml(d.overview.likesPerViews)}</span></div>
        <div class="kpi-value mono">${ov.avgEngagementPct}%</div>
        <div class="kpi-sub kpi-sub-row"><span class="kpi-sub-txt">${escapeHtml(ov.topAlbumName)}</span><span class="kpi-chev" aria-hidden="true">›</span></div>
      </button>
    </div>

    <!-- Compact Interactive Hot vs Archives Bar + Quick Link to Évolutions -->
    <div class="glass-panel hot-bar-wrap">
      <div class="hot-bar-head">
        <div class="hot-bar-pills">
          <button type="button" class="badge-chip chip-amber hot-bar-pill-btn" data-overview-jump="retention" data-ov-retsub="hot" title="Voir les fans « À chaud » (&lt; 48 h)">🔥 À chaud <strong>${ov.hotPct}%</strong> ›</button>
          <button type="button" class="badge-chip chip-cyan hot-bar-pill-btn" data-overview-jump="retention" data-ov-retsub="archives" title="Voir les explorateurs d’archives">📚 Archives <strong>${ov.archivePct}%</strong> ›</button>
        </div>
        <button type="button" class="seg-btn" data-overview-jump="evolutions" data-ov-evolutionssub="activity" style="color:var(--accent-cyan); font-weight:600; padding:2px 6px;">${escapeHtml(d.overview.seeEvolutions)}</button>
      </div>
      <div class="hot-bar-track">
        <button type="button" class="hot-bar-hot hot-bar-seg-btn" style="width:${ov.hotPct}%" data-overview-jump="retention" data-ov-retsub="hot" title="Voir les fans « À chaud » (${ov.hotPct}%)" aria-label="Voir les fans À chaud (${ov.hotPct}%)"></button>
        <button type="button" class="hot-bar-arch hot-bar-seg-btn" style="width:${ov.archivePct}%" data-overview-jump="retention" data-ov-retsub="archives" title="Voir les explorateurs d’archives (${ov.archivePct}%)" aria-label="Voir les explorateurs d’archives (${ov.archivePct}%)"></button>
      </div>
    </div>

    <!-- 4 Actionable Signal Cards (Clean Full HD Home Screen) -->
    <div class="kpi-grid-4">
      <button type="button" class="glass-panel glass-card-hover signal-card" data-overview-jump="reciprocity" data-ov-recipsub="oneway">
        <div class="signal-top">
          <span class="badge-chip chip-red">${escapeHtml(d.overview.sigOneWay)}</span>
          <span class="signal-count mono">${fmtNum(activeOneWay.length)} ›</span>
        </div>
        <p class="signal-desc">${d.overview.sigOneWayDesc(activeOneWay[0], Math.max(0, activeOneWay.length - 1))}</p>
      </button>

      <button type="button" class="glass-panel glass-card-hover signal-card" data-overview-jump="reciprocity" data-ov-recipsub="unfollowed">
        <div class="signal-top">
          <span class="badge-chip chip-cyan">${escapeHtml(d.overview.sigUnfollowed)}</span>
          <span class="signal-count mono">${fmtNum(a.unfollowedFans.length)} ›</span>
        </div>
        <p class="signal-desc">${d.overview.sigUnfollowedDesc(a.unfollowedFans[0], Math.max(0, a.unfollowedFans.length - 1))}</p>
      </button>

      <button type="button" class="glass-panel glass-card-hover signal-card" data-overview-jump="retention" data-ov-retsub="binge">
        <div class="signal-top">
          <span class="badge-chip chip-pink">${escapeHtml(d.overview.sigBinge)}</span>
          <span class="signal-count mono">${fmtNum(a.bingeFans.length)} ›</span>
        </div>
        <p class="signal-desc">${d.overview.sigBingeDesc(a.bingeFans[0])}</p>
      </button>

      <button type="button" class="glass-panel glass-card-hover signal-card" data-overview-jump="retention" data-ov-retsub="churn">
        <div class="signal-top">
          <span class="badge-chip chip-amber">${escapeHtml(d.overview.sigChurn)}</span>
          <span class="signal-count mono">${fmtNum(a.churnFans.length)} ›</span>
        </div>
        <p class="signal-desc">${d.overview.sigChurnDesc(a.churnFans[0])}</p>
      </button>
    </div>
  `;
}

function renderFeed() {
  if (!hasData()) return renderOnboarding();
  const a = state.analytics;
  const rawFeed = Array.isArray(state.dataset?.feedPhotos) ? state.dataset.feedPhotos : [];
  const rawExplore = Array.isArray(state.dataset?.exploreTodayPhotos) ? state.dataset.exploreTodayPhotos : [];
  const givenIds = getFeedGivenIdsSet();
  const mutualIds = new Set((a?.mutualFans || []).map((m) => m.nsid));
  const oneWayIds = new Set((a?.oneWayAccounts || []).map((x) => x.nsid));
  const unfollowedIds = new Set((a?.unfollowedFans || []).map((x) => x.nsid));
  const silentIds = new Set((a?.silentContacts || []).map((x) => x.nsid));
  const contactsMap = state.dataset?.contacts || {};
  const fansMap = a?.fansMap || new Map();

  const grads = [
    'linear-gradient(135deg,#0284c7,#1e1b4b)',
    'linear-gradient(135deg,#0f766e,#1e293b)',
    'linear-gradient(135deg,#e11d48,#312e81)',
    'linear-gradient(135deg,#4f46e5,#0f172a)',
    'linear-gradient(135deg,#d97706,#14532d)',
    'linear-gradient(135deg,#ec4899,#3b0764)'
  ];

  const enrichFeedPhoto = (p) => {
    const contact = contactsMap[p.owner];
    const fan = fansMap.get(p.owner);
    const author = p.ownername || fan?.name || contact?.username || p.owner;
    const real = fan?.real || contact?.realname || '';
    const iconserver = p.iconserver && p.iconserver !== '0' ? p.iconserver : contact?.iconserver || '0';
    const iconfarm = p.iconfarm || contact?.iconfarm || 0;
    const avatarUrl = fan?.avatarUrl || (Number(iconserver || 0) > 0 ? buildBuddyIconUrl(p.owner, iconserver, iconfarm) : '');
    return {
      ...p,
      author,
      real,
      isLiked: givenIds.has(String(p.id)),
      isMutual: mutualIds.has(p.owner),
      isOneWay: oneWayIds.has(p.owner),
      isUnfollowed: unfollowedIds.has(p.owner),
      isSilent: silentIds.has(p.owner),
      avatarObj: {
        name: author,
        initials: initialsForName(real || author),
        color: colorForId(p.owner),
        avatarUrl
      }
    };
  };

  const enriched = rawFeed.map(enrichFeedPhoto);
  const enrichedExplore = rawExplore.map((p, idx) => ({
    ...enrichFeedPhoto(p),
    exploreRank: Number(p.exploreRank || idx + 1)
  }));

  const q = (state.feedQuery || '').trim().toLowerCase();
  const matchesFeedQuery = (p) => {
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.author.toLowerCase().includes(q) ||
      p.real.toLowerCase().includes(q) ||
      (p.tags || []).some((tg) => tg.toLowerCase().includes(q))
    );
  };
  const recipFilter = state.feedRecipFilter || 'all';
  const matchesFeedRecip = (p, rf = recipFilter) => {
    if (!rf || rf === 'all') return true;
    if (rf === 'mutual') return p.isMutual;
    if (rf === 'oneway') return p.isOneWay;
    if (rf === 'unfollowed') return p.isUnfollowed;
    if (rf === 'silent') return p.isSilent;
    return true;
  };
  const renderFeedRecipChip = (p) => {
    if (recipFilter === 'silent' && p.isSilent) {
      return '<span class="badge-chip chip-amber" style="padding:1px 6px; font-size:9.5px;">🔇 Silencieux</span>';
    }
    if (p.isMutual) return '<span class="badge-chip chip-green" style="padding:1px 6px; font-size:9.5px;">🤝 Mutuel</span>';
    if (p.isOneWay) return '<span class="badge-chip chip-red" style="padding:1px 6px; font-size:9.5px;">💔 Sens unique</span>';
    if (p.isUnfollowed) return '<span class="badge-chip chip-violet" style="padding:1px 6px; font-size:9.5px;">⇄ Non suivi</span>';
    if (p.isSilent) return '<span class="badge-chip chip-amber" style="padding:1px 6px; font-size:9.5px;">🔇 Silencieux</span>';
    return '';
  };

  const baseAll = enriched.filter(matchesFeedQuery);
  const unlikedAll = baseAll.filter((p) => !p.isLiked);
  const exploreAll = enrichedExplore.filter(matchesFeedQuery);

  const base = baseAll.filter((p) => matchesFeedRecip(p));
  const unlikedList = unlikedAll.filter((p) => matchesFeedRecip(p));
  const exploreList = exploreAll.filter((p) => matchesFeedRecip(p));

  const feedSpecs = [
    { id: 'all', ico: '📰', label: 'Tout le fil', title: 'Tout le fil', chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: base.length, sub: 'Photos consécutives par auteur (max 3 affichées par défaut)' },
    { id: 'unliked', ico: '🤍', label: 'Non likées', title: 'Non likées', chipCls: 'chip-pink', ringCls: 'kpi-ring-pink', count: unlikedList.length, sub: 'Nouvelles photos pas encore likées par toi' },
    { id: 'explore', ico: '✨', label: 'Explore du jour', title: 'Explore du jour', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: exploreList.length, sub: 'Sélection Explore Flickr du jour, classée par rang' }
  ];
  const activeFeedId = feedSpecs.some((x) => x.id === state.feedFilter) ? state.feedFilter : 'all';
  const curSpec = feedSpecs.find((x) => x.id === activeFeedId) || feedSpecs[0];
  const isExploreMode = activeFeedId === 'explore';
  const activeSourcePool = activeFeedId === 'unliked' ? unlikedAll : isExploreMode ? exploreAll : baseAll;
  const list = activeFeedId === 'unliked' ? unlikedList : isExploreMode ? exploreList : base;

  const recipSpecs = [
    { id: 'all', ico: '🌐', label: 'Tous les auteurs', chipCls: '', count: activeSourcePool.length },
    { id: 'mutual', ico: '🤝', label: 'Mutuels', chipCls: 'chip-green', count: activeSourcePool.filter((p) => p.isMutual).length },
    { id: 'oneway', ico: '💔', label: 'Sens unique', chipCls: 'chip-red', count: activeSourcePool.filter((p) => p.isOneWay).length },
    { id: 'unfollowed', ico: '⇄', label: 'Non suivis', chipCls: 'chip-violet', count: activeSourcePool.filter((p) => p.isUnfollowed).length },
    { id: 'silent', ico: '🔇', label: 'Silencieux', chipCls: 'chip-amber', count: activeSourcePool.filter((p) => p.isSilent).length }
  ];
  const curRecipSpec = recipSpecs.find((r) => r.id === recipFilter) || recipSpecs[0];
  const recipDdOpen = state.openDropdown === 'feedRecip';
  const viewMode = state.settings.fanViewMode || 'grid';

  const flatItems = [];
  if (isExploreMode) {
    for (const p of list) {
      flatItems.push({ photo: p, hiddenCount: 0, canCollapse: false });
    }
  } else {
    // Consecutive ordering by author (chronological by each author's latest upload), capped at 3 per author unless expanded
    const MAX_PER_AUTHOR = 3;
    const authorBuckets = [];
    const bucketMap = new Map();
    for (const p of list) {
      if (!bucketMap.has(p.owner)) {
        const b = { owner: p.owner, author: p.author, photos: [] };
        bucketMap.set(p.owner, b);
        authorBuckets.push(b);
      }
      bucketMap.get(p.owner).photos.push(p);
    }

    for (const b of authorBuckets) {
      const hasMore = b.photos.length > MAX_PER_AUTHOR;
      const isExpanded = state.feedExpandedAuthors.includes(b.owner);
      const visible = hasMore && !isExpanded ? b.photos.slice(0, MAX_PER_AUTHOR) : b.photos;
      const hiddenCount = hasMore && !isExpanded ? b.photos.length - MAX_PER_AUTHOR : 0;
      visible.forEach((p, idx) => {
        const isLastVisible = idx === visible.length - 1;
        flatItems.push({
          photo: p,
          hiddenCount: isLastVisible ? hiddenCount : 0,
          canCollapse: isLastVisible && hasMore && isExpanded
        });
      });
    }
  }

  const listContainerCls = viewMode === 'grid' ? 'grid-3' : viewMode === 'compact' ? 'photo-grid-compact' : 'photo-list';
  state._lastFeedNavIds = flatItems.map((x) => String(x.photo.id));
  const feedSrcKey = isExploreMode ? 'explore' : 'feed';

  const renderFeedItem = ({ photo: p, hiddenCount, canCollapse }, idx) => {
    const grad = grads[idx % grads.length];
    const hasExploreRank = Number(p.exploreRank || 0) > 0;
    const relDate = p.dateUpload ? formatRelDate(p.dateUpload) : hasExploreRank ? 'Explore du jour' : '';
    const favesHtml = p.countFaves !== null && p.countFaves !== undefined ? `<span title="Favoris sur Flickr : ${fmtNum(p.countFaves)}">★ <strong>${fmtNum(p.countFaves)}</strong></span>` : '';
    const commHtml = p.countComments !== null && p.countComments !== undefined ? `<span title="Commentaires sur Flickr : ${fmtNum(p.countComments)}">💬 ${fmtNum(p.countComments)}</span>` : '';
    const isLiking = state.likingPhotoIds.includes(String(p.id));
    const likeDataAttrs = `data-toggle-like="${escapeHtml(p.id)}" data-like-owner="${escapeHtml(p.owner)}" data-like-ownername="${escapeHtml(p.author)}" data-like-title="${escapeHtml(p.title)}" data-like-urlq="${escapeHtml(p.urlQ || '')}" data-like-urlm="${escapeHtml(p.urlM || '')}"`;
    const openPhotoAttrs = `role="button" tabindex="0" data-open-feed-photo="${escapeHtml(p.id)}" data-feed-photo-src="${feedSrcKey}" data-feed-photo-grad="${escapeHtml(grad)}" title="Afficher la photo en grand"`;
    const exploreCardCls = hasExploreRank ? 'photo-card-explore' : '';

    if (viewMode === 'compact') {
      return `
        <div class="glass-card glass-card-hover feed-card ${exploreCardCls}">
          <div class="photo-thumb photo-thumb-compact feed-thumb-link" ${openPhotoAttrs} style="background:${grad};">
            ${renderPhotoThumbImgHtml(p)}
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:4px;">
              <button type="button" class="feed-author-pill" data-open-fan="${escapeHtml(p.owner)}" title="Voir la fiche de ${escapeHtml(p.author)}">${escapeHtml(p.author)}</button>
              <div style="display:inline-flex; align-items:center; gap:3px; flex-shrink:0;">
                ${hasExploreRank ? `<span class="photo-pill photo-pill-explore" style="font-size:9px; padding:2px 6px;">✨ #${fmtNum(p.exploreRank)}</span>` : ''}
                <button type="button" class="feed-like-pill ${p.isLiked ? 'is-liked' : ''}" ${likeDataAttrs} ${isLiking ? 'disabled' : ''} title="${p.isLiked ? 'Retirer le like sur Flickr' : 'Liker cette photo sur Flickr'}">${isLiking ? '⏳' : p.isLiked ? '❤️' : '🤍'}</button>
              </div>
            </div>
            <div class="photo-title" style="font-size:12px;">${escapeHtml(p.title)}</div>
          </div>
          <div style="padding:6px 9px; display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:10.5px; color:var(--text-dim);">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(relDate)}</span>
            <div style="display:inline-flex; align-items:center; gap:6px; flex-shrink:0;">
              <span class="mono" style="font-weight:700; color:var(--text-main);" title="${p.countFaves !== null && p.countFaves !== undefined ? `Favoris sur Flickr : ${fmtNum(p.countFaves)}` : `Vues sur Flickr : ${fmtNum(p.views)}`}">${p.countFaves !== null && p.countFaves !== undefined ? `★ ${fmtNum(p.countFaves)}` : `👁 ${fmtNum(p.views)}`}</span>
              <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:2px 6px; font-size:10.5px;" title="Voir sur Flickr">↗</a>
            </div>
          </div>
          ${hiddenCount > 0
            ? `<button type="button" class="feed-more-btn" data-feed-expand="${escapeHtml(p.owner)}">Voir les suivantes (+${fmtNum(hiddenCount)}) ▾</button>`
            : canCollapse
              ? `<button type="button" class="feed-less-btn" data-feed-expand="${escapeHtml(p.owner)}">Réduire (${escapeHtml(p.author)}) ▴</button>`
              : ''}
        </div>`;
    }

    if (viewMode === 'list') {
      return `
        <div class="glass-card glass-card-hover photo-list-row ${exploreCardCls}">
          <div style="display:flex; align-items:center; gap:11px; min-width:0; flex:1;">
            <div class="photo-list-thumb" ${openPhotoAttrs} style="background:${grad};">
              ${renderPhotoThumbImgHtml(p)}
              ${hasExploreRank ? `<span class="photo-pill photo-pill-explore" style="position:relative; z-index:2; font-size:9px; padding:1px 5px;">✨ #${fmtNum(p.exploreRank)}</span>` : ''}
            </div>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <button type="button" ${openPhotoAttrs} style="background:none; border:none; padding:0; text-align:left; font:inherit; font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:inherit; max-width:100%;">${escapeHtml(p.title)}</button>
                ${renderFeedRecipChip(p)}
                ${p.isLiked ? '<span class="badge-chip chip-pink" style="padding:1px 6px; font-size:9.5px;">❤️ Likée</span>' : ''}
              </div>
              <div style="font-size:11.5px; color:var(--text-dim); margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                <button type="button" data-open-fan="${escapeHtml(p.owner)}" style="background:none; border:none; padding:0; font:inherit; font-weight:700; color:var(--accent-cyan); cursor:pointer;">${escapeHtml(p.author)}</button>
                · ${escapeHtml(relDate)}${p.countFaves !== null && p.countFaves !== undefined ? ` · ★ ${fmtNum(p.countFaves)}` : ''} · 👁 ${fmtNum(p.views)}
              </div>
            </div>
          </div>
          <div style="display:inline-flex; align-items:center; gap:6px; flex-shrink:0;">
            <button type="button" class="glass-btn ${p.isLiked ? 'feed-like-btn-active' : ''}" ${likeDataAttrs} ${isLiking ? 'disabled' : ''} style="padding:5px 9px; font-size:12px;" title="${p.isLiked ? 'Retirer le like sur Flickr' : 'Liker cette photo sur Flickr'}">${isLiking ? '⏳' : p.isLiked ? '❤️' : '🤍'}</button>
            <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:5px 9px; font-size:11.5px;" title="Voir sur Flickr">↗</a>
          </div>
        </div>
        ${hiddenCount > 0
          ? `<button type="button" class="glass-btn feed-list-more-btn" data-feed-expand="${escapeHtml(p.owner)}">Voir les suivantes de ${escapeHtml(p.author)} (+${fmtNum(hiddenCount)}) ▾</button>`
          : canCollapse
            ? `<button type="button" class="glass-btn feed-list-less-btn" data-feed-expand="${escapeHtml(p.owner)}">Réduire ${escapeHtml(p.author)} ▴</button>`
            : ''}`;
    }

    // Vignettes (grid)
    return `
      <div class="glass-card glass-card-hover feed-card ${exploreCardCls}">
        <div class="feed-card-head">
          <button type="button" class="feed-author-btn" data-open-fan="${escapeHtml(p.owner)}" title="Voir la fiche de ${escapeHtml(p.author)}">
            ${renderAvatarHtml(p.avatarObj, 'sm')}
            <div style="min-width:0; flex:1;">
              <div class="feed-author-name">${escapeHtml(p.author)}</div>
              <div style="font-size:10.5px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(relDate)}</div>
            </div>
          </button>
          <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
            ${renderFeedRecipChip(p)}
            ${p.isLiked ? '<span class="badge-chip chip-pink" style="padding:1px 6px; font-size:9.5px;">❤️</span>' : ''}
          </div>
        </div>
        <div class="photo-thumb feed-thumb-link" ${openPhotoAttrs} style="background:${grad};">
          ${renderPhotoThumbImgHtml(p)}
          <div class="photo-thumb-top">
            <div class="photo-thumb-tags">
              ${(p.tags || []).slice(0, 2).map((tg) => `<span class="photo-pill">#${escapeHtml(tg)}</span>`).join('')}
            </div>
            ${hasExploreRank ? `<span class="photo-pill photo-pill-explore">✨ Explore #${fmtNum(p.exploreRank)}</span>` : ''}
          </div>
          <div class="photo-title">${escapeHtml(p.title)}</div>
        </div>
        <div class="feed-card-foot">
          <div class="photo-metrics mono" style="color:var(--text-muted);">
            ${favesHtml}
            <span title="Vues sur Flickr : ${fmtNum(p.views)}">👁 ${fmtNum(p.views)}</span>
            ${commHtml}
          </div>
          <div style="display:inline-flex; align-items:center; gap:5px; flex-shrink:0;">
            <button type="button" class="glass-btn ${p.isLiked ? 'feed-like-btn-active' : ''}" ${likeDataAttrs} ${isLiking ? 'disabled' : ''} style="padding:4px 9px; font-size:11px;" title="${p.isLiked ? 'Retirer le like sur Flickr' : 'Liker cette photo sur Flickr'}">${isLiking ? '⏳' : p.isLiked ? '❤️ Likée' : '🤍 Liker'}</button>
            <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:4px 8px; font-size:11px;" title="Voir sur Flickr">↗</a>
          </div>
        </div>
        ${hiddenCount > 0
          ? `<button type="button" class="feed-more-btn" data-feed-expand="${escapeHtml(p.owner)}">Voir les suivantes de ${escapeHtml(p.author)} (+${fmtNum(hiddenCount)}) ▾</button>`
          : canCollapse
            ? `<button type="button" class="feed-less-btn" data-feed-expand="${escapeHtml(p.owner)}">Réduire ${escapeHtml(p.author)} ▴</button>`
            : ''}
      </div>`;
  };

  const activeSyncedTs = isExploreMode ? state.dataset?.exploreTodaySyncedAt : state.dataset?.feedSyncedAt;
  const syncedRel = activeSyncedTs ? formatRelDate(Math.floor(activeSyncedTs / 1000)) : '';
  const countLabel = `${fmtNum(flatItems.length)}${flatItems.length < list.length ? ` / ${fmtNum(list.length)}` : ''}`;
  const rawActiveList = isExploreMode ? rawExplore : rawFeed;

  let contentHtml = '';
  if (state.feedLoading && !rawActiveList.length) {
    contentHtml = `<div class="glass-card" style="padding:22px; text-align:center; font-size:13px; color:var(--text-muted);">${
      isExploreMode
        ? '⏳ Chargement des photos Explore du jour…'
        : '⏳ Chargement des dernières photos publiques de tes abonnements…'
    }</div>`;
  } else if (!rawActiveList.length) {
    contentHtml = `
      <div class="glass-card" style="padding:18px; font-size:12.5px; color:var(--text-muted); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
        <span>${isExploreMode ? 'Aucune photo Explore du jour chargée pour le moment.' : 'Aucune photo chargée dans ton fil d’actualité pour le moment.'}</span>
        <button type="button" class="glass-btn glass-btn-primary" id="btn-feed-refresh-empty" ${state.feedLoading || state.syncing ? 'disabled' : ''}>${isExploreMode ? '↻ Charger Explore du jour' : '↻ Charger le fil maintenant'}</button>
      </div>`;
  } else if (!flatItems.length) {
    contentHtml = `
      <div class="glass-card" style="padding:16px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
        <span style="font-size:12.5px; color:var(--text-muted);">${
          recipFilter === 'unfollowed' && !isExploreMode
            ? 'Aucun compte « Non suivi » dans le fil Abonnements (Flickr n’affiche ici que les comptes que tu suis). Bascule sur ✨ Explore du jour pour repérer tes fans non suivis dans Explore.'
            : 'Aucune photo ne correspond à cette combinaison de filtres.'
        }</span>
        <div style="display:inline-flex; align-items:center; gap:8px; flex-shrink:0;">
          ${recipFilter === 'unfollowed' && !isExploreMode ? '<button type="button" class="glass-btn glass-btn-primary" data-feedfilter="explore" style="padding:6px 11px; font-size:12px;">✨ Voir Explore du jour</button>' : ''}
          ${recipFilter !== 'all' ? '<button type="button" class="glass-btn" data-feedrecip-dd="all" style="padding:6px 11px; font-size:12px;">Tous les auteurs</button>' : ''}
        </div>
      </div>`;
  } else {
    contentHtml = `<div class="${listContainerCls} panel-scroll-body">${flatItems.map(renderFeedItem).join('')}</div>`;
  }

  const mobile = isPhoneViewport();
  if (mobile && state.mobileFeedHome) {
    return renderMobileFilterHub({
      ico: '📰',
      title: 'Fil d’actualité',
      totalCount: fmtNum(base.length),
      sub: 'Choisis une source pour afficher les photos correspondantes',
      specs: feedSpecs.map((s) => ({ ...s, hubCount: fmtNum(s.count) })),
      hubKind: 'feed'
    });
  }

  return `
    <div class="recip-view-layout">
      <div class="section-dd-wrap screen-head-bar ${state.openSearchKey === 'feedQuery' ? 'is-search-open' : ''}" style="flex-shrink:0;">
        <div class="screen-head-top-row">
          ${mobile
            ? `<button type="button" class="section-title-trigger is-mobile-clickable screen-head-title-slot" data-back-hub="feed" title="Retour à la liste des filtres">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curSpec.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curSpec.title)}</span>
                  <span class="section-title-cnt mono">(${countLabel})</span>
                </h2>
              </button>`
            : `<div class="screen-head-title-slot">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curSpec.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curSpec.title)}</span>
                  <span class="section-title-cnt mono">(${countLabel})</span>
                </h2>
              </div>`}
          <div class="screen-head-actions">
            <button type="button" class="section-vis-pill screen-head-extra-action ${recipFilter !== 'all' ? curRecipSpec.chipCls : ''}" data-sec-dd="feedRecip" aria-expanded="${recipDdOpen}" title="Filtrer par auteur (Tous les auteurs, Mutuels, Sens unique, Non suivis, Silencieux)">
              <span>${curRecipSpec.ico}${mobile ? '' : ` ${escapeHtml(curRecipSpec.label)}`}</span>
              <span aria-hidden="true">${recipDdOpen ? '▴' : '▾'}</span>
            </button>
            <button type="button" class="glass-btn glass-btn-primary screen-head-extra-action" id="btn-feed-refresh" ${state.feedLoading || state.syncing ? 'disabled' : ''} style="padding:${mobile ? '6px 9px' : '6px 11px'}; font-size:12px;" title="${isExploreMode ? 'Actualiser Explore du jour (~1 s)' : 'Actualiser le fil d’actualité (~1 s)'}">
              ${state.feedLoading || state.syncing ? '⏳' : (mobile ? '↻' : '↻ Actualiser')}
            </button>
            ${renderScreenSearchControl('feedQuery', 'Filtrer auteur, titre ou tag…')}
          </div>
        </div>
        <p class="panel-sub" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span>${escapeHtml(curSpec.sub)}${recipFilter !== 'all' ? ` · Filtre : ${curRecipSpec.ico} ${escapeHtml(curRecipSpec.label)}` : ''}${syncedRel ? ` · Actualisé ${escapeHtml(syncedRel)}` : ''}</span>
          ${recipFilter !== 'all' ? '<button type="button" data-feedrecip-dd="all" style="background:none; border:none; padding:0; font:inherit; font-size:11.5px; color:var(--accent-cyan); text-decoration:underline; cursor:pointer;">Réinitialiser</button>' : ''}
        </p>

        ${recipDdOpen
          ? `<div class="section-dd-menu dd-align-right" data-dd-stop="1">
              ${recipSpecs
                .map(
                  (r) => `
                <button type="button" class="section-dd-item ${recipFilter === r.id ? 'active' : ''}" data-feedrecip-dd="${r.id}">
                  <span class="section-dd-left">
                    <span class="section-dd-ico">${r.ico}</span>
                    <span class="section-dd-lbl">${escapeHtml(r.label)}</span>
                  </span>
                  <span class="section-dd-right">
                    <span class="section-dd-cnt mono">${fmtNum(r.count)}</span>
                    <span class="section-dd-chk">${recipFilter === r.id ? '✓' : ''}</span>
                  </span>
                </button>`
                )
                .join('')}
            </div>`
          : ''}
      </div>

      <div class="kpi-grid-3 recip-kpi-grid hide-mobile">
        ${feedSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${activeFeedId === spec.id ? spec.ringCls : ''}" data-feedfilter="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${fmtNum(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${!state.dataset?.isDemo && state.relayOAuthStatus && !state.relayOAuthStatus.oauthConnected
          ? `<div class="glass-card" style="padding:9px 13px; font-size:12px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; background:rgba(244,114,182,0.12); border-color:rgba(244,114,182,0.36); flex-shrink:0;">
              <span>❤️ <strong>Like direct</strong> : autorise ton compte Flickr une seule fois via ton relais Google Apps Script pour liker directement depuis le fil.</span>
              <button type="button" class="glass-btn glass-btn-primary" id="btn-feed-setup-oauth" style="padding:5px 10px; font-size:11.5px;">🔑 Activer le like direct</button>
            </div>`
          : ''}

        ${contentHtml}
      </div>
    </div>
  `;
}

function upgradeFlickrUrlToB(url) {
  if (!url || !/staticflickr\.com\//i.test(url)) return '';
  if (/_(?:b|h|k|o|3k|4k|5k|6k)\.[a-z]+(\?|$)/i.test(url)) return '';
  if (/_[stqmnwzc](\.jpg(?:\?|$))/i.test(url)) {
    return url.replace(/_[stqmnwzc](\.jpg(?:\?|$))/i, '_b$1');
  }
  // Flickr Medium 500 (url_m) has NO suffix: /{server}/{id}_{secret}.jpg -> /{server}/{id}_{secret}_b.jpg
  if (/\/[0-9]+_[a-f0-9]+(\.jpg(?:\?|$))/i.test(url)) {
    return url.replace(/(\/[0-9]+_[a-f0-9]+)(\.jpg(?:\?|$))/i, '$1_b$2');
  }
  return '';
}

function getOptimalPhotoMaxDim() {
  const screenLong = Math.max(
    Number(window.screen?.width || 0),
    Number(window.screen?.height || 0),
    Number(window.innerWidth || 0),
    Number(window.innerHeight || 0)
  );
  if (isPhoneViewport() || screenLong <= 1024) {
    // 2.5x phone screen long edge (~2048px–2500px), avoiding oversized 35MP originals on mobile
    return Math.min(2600, Math.max(2048, Math.round(screenLong * 2.5)));
  }
  // Desktop / tablet: 2.5x screen long edge, capped around 4K (4200px)
  return Math.min(4200, Math.max(2560, Math.round(screenLong * 2.5)));
}

function resolveLargeFeedPhotoUrls(p) {
  const pid = p?.id ? String(p.id) : '';
  const cachedHd = pid ? state.hdPhotoUrlCache[pid] : null;
  const rawUrlHd = p?.urlHd || '';
  const skipRawOriginalOnPhone = isPhoneViewport() && /_o\.[a-z]+(\?|$)/i.test(rawUrlHd);
  const urlHd = cachedHd?.source || (skipRawOriginalOnPhone ? '' : rawUrlHd);
  const urlL = p?.urlL || '';
  const urlM = p?.urlM || '';
  const urlQ = p?.urlQ || '';
  const urlB = upgradeFlickrUrlToB(urlM || urlQ);
  const safeFallback = urlL || urlM || urlQ || '';
  if (urlHd) {
    return { primary: urlHd, fallback: safeFallback && safeFallback !== urlHd ? safeFallback : (urlM || urlQ), isHd: true, hdDim: cachedHd?.maxDim || 0 };
  }
  if (urlL) {
    return { primary: urlL, fallback: urlM || urlQ, isHd: false, hdDim: 0 };
  }
  if (urlB) {
    return { primary: urlB, fallback: urlM || urlQ, isHd: false, hdDim: 0 };
  }
  return { primary: urlM || urlQ, fallback: urlQ && urlQ !== urlM ? urlQ : '', isHd: false, hdDim: 0 };
}

function updateFeedPhotoResBadge(text = '') {
  const el = $('lbl-feed-modal-res');
  if (!el) return;
  if (!text) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.style.display = 'inline-flex';
    el.textContent = text;
  }
}

function refreshFeedPhotoLoadedResBadge() {
  const media = $('feed-photo-modal-media');
  const pid = String(state.feedModalPhotoId || '');
  if (!media || media.tagName !== 'IMG') return;
  if (pid && state.hdPhotoLoadingIds.has(pid)) return;
  const natW = Number(media.naturalWidth || 0);
  const natH = Number(media.naturalHeight || 0);
  if (natW > 0 && natH > 0) {
    const compactMobile = window.innerWidth <= 420;
    updateFeedPhotoResBadge(compactMobile ? `${Math.max(natW, natH)}px` : `${natW}×${natH}`);
  }
}

function swapFeedPhotoIfSharper(pid, candidateUrl, knownMaxDim = 0) {
  if (!candidateUrl) return;
  const curImg = $('feed-photo-modal-media');
  if (!curImg || curImg.tagName !== 'IMG' || String(state.feedModalPhotoId) !== pid) return;
  if (curImg.src === candidateUrl) {
    refreshFeedPhotoLoadedResBadge();
    applyFeedPhotoTransform();
    return;
  }
  const curMax = Math.max(Number(curImg.naturalWidth || 0), Number(curImg.naturalHeight || 0));
  if (knownMaxDim > 0 && curMax >= knownMaxDim) {
    refreshFeedPhotoLoadedResBadge();
    return;
  }
  const pre = new Image();
  pre.onload = () => {
    const liveImg = $('feed-photo-modal-media');
    if (!liveImg || liveImg.tagName !== 'IMG' || String(state.feedModalPhotoId) !== pid) return;
    const liveMax = Math.max(Number(liveImg.naturalWidth || 0), Number(liveImg.naturalHeight || 0));
    const preMax = Math.max(Number(pre.naturalWidth || 0), Number(pre.naturalHeight || 0));
    if (preMax > liveMax) {
      liveImg.src = candidateUrl;
    }
    refreshFeedPhotoLoadedResBadge();
    applyFeedPhotoTransform();
  };
  pre.onerror = () => {
    if (String(state.feedModalPhotoId) === pid) refreshFeedPhotoLoadedResBadge();
  };
  pre.src = candidateUrl;
}

async function upgradeFeedModalToHd(photoId) {
  const pid = String(photoId || '').trim();
  if (!pid || state.dataset?.isDemo) return;
  const imgEl = $('feed-photo-modal-media');
  if (!imgEl || imgEl.tagName !== 'IMG') return;

  // 1. Apply already-cached getSizes HD URL immediately (only if strictly sharper)
  const cached = state.hdPhotoUrlCache[pid];
  if (cached !== undefined) {
    if (cached?.source) {
      swapFeedPhotoIfSharper(pid, cached.source, cached.maxDim || 0);
    } else {
      refreshFeedPhotoLoadedResBadge();
    }
    return;
  }

  // 2. Query flickr.photos.getSizes (signed via OAuth relay when connected, else public) for Original / 6K / 4K / 2048
  const apiKey = getEffectiveApiKey();
  const relayUrl = getGasRelayUrl();
  const oauthSessionToken = (state.settings.oauthSessionToken || '').trim();
  if ((!apiKey && !(relayUrl && oauthSessionToken)) || state.hdPhotoLoadingIds.has(pid)) return;
  state.hdPhotoLoadingIds.add(pid);
  updateFeedPhotoResBadge('HD…');
  try {
    const best = await fetchPhotoBestHdUrl(apiKey, pid, {
      relayUrl,
      oauthSessionToken,
      maxTargetDim: getOptimalPhotoMaxDim()
    });
    state.hdPhotoUrlCache[pid] = best?.source ? best : { source: '', maxDim: 0 };
    if (String(state.feedModalPhotoId) === pid && best?.source) {
      swapFeedPhotoIfSharper(pid, best.source, best.maxDim || 0);
    }
  } catch {
    // Do not cache transient network failures; keep current best URL (urlHd / urlL / _b.jpg)
  } finally {
    state.hdPhotoLoadingIds.delete(pid);
    if (String(state.feedModalPhotoId) === pid) {
      refreshFeedPhotoLoadedResBadge();
      applyFeedPhotoTransform();
    }
  }
}

function formatFeedModalFullDate(tsSec) {
  if (!tsSec) return '';
  try {
    return new Date(Number(tsSec) * 1000).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function formatFeedDateTaken(raw) {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
  if (!m) return String(raw);
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}` : ''}`;
}

const ICON_FULLSCREEN_ENTER = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
const ICON_FULLSCREEN_EXIT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

function getFeedPhotoMaxScale() {
  const media = $('feed-photo-modal-media');
  if (!media) return 1;
  if (media.tagName !== 'IMG') return 2; // demo gradient fallback
  const natW = Number(media.naturalWidth || 0);
  const natH = Number(media.naturalHeight || 0);
  const baseW = media.offsetWidth || 0;
  const baseH = media.offsetHeight || 0;
  if (!natW || !natH || !baseW || !baseH) return 1;
  return Math.max(1, Math.min(natW / baseW, natH / baseH));
}

function getFeedPhotoNativePct(scale) {
  const media = $('feed-photo-modal-media');
  if (!media || media.tagName !== 'IMG') return Math.round((scale || 1) * 100);
  const natW = Number(media.naturalWidth || 0);
  const baseW = media.offsetWidth || 0;
  if (!natW || !baseW) return Math.round((scale || 1) * 100);
  return Math.min(100, Math.max(1, Math.round(((baseW * (scale || 1)) / natW) * 100)));
}

function applyFeedPhotoTransform() {
  const media = $('feed-photo-modal-media');
  const stage = $('feed-photo-modal-stage');
  const lbl = $('lbl-feed-modal-zoom');
  const btnZin = $('btn-feed-modal-zin');
  const btnZout = $('btn-feed-modal-zout');
  const maxScale = getFeedPhotoMaxScale();
  let z = Math.max(1, Math.min(maxScale, Number(state.feedModalZoom || 1)));
  if (Math.abs(z - maxScale) < 0.015 && z > 1) z = maxScale;
  if (z <= 1.005) {
    z = 1;
    state.feedModalPanX = 0;
    state.feedModalPanY = 0;
  }
  state.feedModalZoom = z;

  if (media && stage && z > 1.005) {
    const baseW = media.offsetWidth || 0;
    const baseH = media.offsetHeight || 0;
    const maxPanX = Math.max(0, (baseW * z - stage.clientWidth) / 2);
    const maxPanY = Math.max(0, (baseH * z - stage.clientHeight) / 2);
    state.feedModalPanX = Math.max(-maxPanX, Math.min(maxPanX, Number(state.feedModalPanX || 0)));
    state.feedModalPanY = Math.max(-maxPanY, Math.min(maxPanY, Number(state.feedModalPanY || 0)));
  }

  if (media) {
    media.style.transform = `translate3d(${Math.round(state.feedModalPanX)}px, ${Math.round(state.feedModalPanY)}px, 0) scale(${state.feedModalZoom.toFixed(4)})`;
  }
  if (stage) {
    stage.classList.toggle('is-zoomed', state.feedModalZoom > 1.005);
  }
  const nativePct = getFeedPhotoNativePct(state.feedModalZoom);
  if (lbl) {
    lbl.textContent = `${nativePct}%`;
    lbl.title = state.feedModalZoom > 1.005
      ? `Définition affichée : ${nativePct}% (cliquer ou 0 pour ajuster)`
      : `Ajusté à l’écran (${nativePct}% de la définition native · max 100%)`;
  }
  if (btnZout) btnZout.disabled = state.feedModalZoom <= 1.005;
  if (btnZin) btnZin.disabled = state.feedModalZoom >= maxScale - 0.005;
  updateFeedPhotoMinimap();
  refreshFeedPhotoLoadedResBadge();
}

function updateFeedPhotoMinimap() {
  const minimap = $('feed-photo-minimap');
  const rectEl = $('feed-photo-minimap-rect');
  const media = $('feed-photo-modal-media');
  const stage = $('feed-photo-modal-stage');
  if (!minimap || !rectEl || !media || !stage) return;

  const z = Number(state.feedModalZoom || 1);
  const baseW = media.offsetWidth || 0;
  const baseH = media.offsetHeight || 0;
  const stageW = stage.clientWidth || 0;
  const stageH = stage.clientHeight || 0;
  const zoomedW = baseW * z;
  const zoomedH = baseH * z;
  const overflows = z > 1.005 && (zoomedW > stageW + 2 || zoomedH > stageH + 2);

  if (!overflows || !zoomedW || !zoomedH) {
    minimap.classList.remove('is-visible');
    return;
  }

  minimap.classList.add('is-visible');
  const panX = Number(state.feedModalPanX || 0);
  const panY = Number(state.feedModalPanY || 0);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const leftF = clamp01(0.5 - (stageW / 2 + panX) / zoomedW);
  const rightF = clamp01(0.5 + (stageW / 2 - panX) / zoomedW);
  const topF = clamp01(0.5 - (stageH / 2 + panY) / zoomedH);
  const bottomF = clamp01(0.5 + (stageH / 2 - panY) / zoomedH);

  rectEl.style.left = `${(leftF * 100).toFixed(2)}%`;
  rectEl.style.top = `${(topF * 100).toFixed(2)}%`;
  rectEl.style.width = `${Math.max(4, (rightF - leftF) * 100).toFixed(2)}%`;
  rectEl.style.height = `${Math.max(4, (bottomF - topF) * 100).toFixed(2)}%`;
}

function resetFeedPhotoZoom() {
  state.feedModalZoom = 1;
  state.feedModalPanX = 0;
  state.feedModalPanY = 0;
  applyFeedPhotoTransform();
}

function adjustFeedPhotoZoom(delta, multiplicative = false) {
  const maxScale = getFeedPhotoMaxScale();
  const cur = Number(state.feedModalZoom || 1);
  const next = multiplicative ? cur * delta : cur + delta;
  state.feedModalZoom = Math.max(1, Math.min(maxScale, next));
  applyFeedPhotoTransform();
  if ((multiplicative ? delta > 1 : delta > 0) && state.feedModalPhotoId) {
    upgradeFeedModalToHd(state.feedModalPhotoId);
  }
}

let lastNativeFsExitAt = 0;
let lastFeedModalCloseAt = 0;

function requestNativePhotoFullscreen(el) {
  if (!el) return;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl === el) return;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (typeof req === 'function') {
    try {
      const p = req.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Fallback cleanly to CSS fullscreen
    }
  }
}

function exitNativePhotoFullscreen() {
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (!fsEl) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (typeof exit === 'function') {
    try {
      const p = exit.call(document);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // ignore
    }
  }
}

function toggleFeedPhotoFullscreen(forceVal = null) {
  if (!state.feedModalPhotoId) return;
  const next = typeof forceVal === 'boolean' ? forceVal : !state.feedModalFullscreen;
  state.feedModalFullscreen = next;
  if (!next) {
    state.feedModalZoom = 1;
    state.feedModalPanX = 0;
    state.feedModalPanY = 0;
  }
  const modal = $('feed-photo-modal');
  if (modal) modal.classList.toggle('is-fullscreen', state.feedModalFullscreen);
  if (state.feedModalFullscreen) {
    requestNativePhotoFullscreen(modal);
  } else {
    exitNativePhotoFullscreen();
  }
  const btnFs = $('btn-feed-modal-fs');
  if (btnFs) {
    btnFs.innerHTML = state.feedModalFullscreen ? ICON_FULLSCREEN_EXIT : ICON_FULLSCREEN_ENTER;
    btnFs.title = state.feedModalFullscreen ? 'Revenir à la popup (Échap ou F)' : 'Afficher en plein écran (F)';
    btnFs.setAttribute('aria-label', state.feedModalFullscreen ? 'Revenir à la popup' : 'Plein écran');
  }
  applyFeedPhotoTransform();
  requestAnimationFrame(() => applyFeedPhotoTransform());
  if (state.feedModalFullscreen) {
    upgradeFeedModalToHd(state.feedModalPhotoId);
  }
}

function openFeedPhotoModal(photoId, source = 'feed', navIds = null) {
  const pid = String(photoId || '').trim();
  if (!pid) return;
  const allowedSources = new Set(['feed', 'explore', 'photos', 'fanGiven', 'fanRecent']);
  state.feedModalPhotoId = pid;
  state.feedModalSource = allowedSources.has(source) ? source : 'feed';
  state.feedModalFullscreen = false;
  state.feedModalZoom = 1;
  state.feedModalPanX = 0;
  state.feedModalPanY = 0;
  if (Array.isArray(navIds) && navIds.length) {
    state.feedModalNavIds = navIds.map(String);
  } else {
    state.feedModalNavIds = [pid];
  }
  renderFeedPhotoModal();
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  syncOverlayHistory();
}

function closeFeedPhotoModal() {
  if (!state.feedModalPhotoId) return;
  lastFeedModalCloseAt = Date.now();
  state.feedModalPhotoId = null;
  state.feedModalFullscreen = false;
  state.feedModalZoom = 1;
  state.feedModalPanX = 0;
  state.feedModalPanY = 0;
  exitNativePhotoFullscreen();
  const modal = $('feed-photo-modal');
  if (modal) {
    modal.classList.remove('is-fullscreen');
    modal.classList.add('hidden');
  }
  if (state.pubLogModalOpen) {
    const pubModal = $('pub-log-modal');
    if (pubModal) pubModal.classList.remove('hidden');
  }
  syncOverlayHistory();
}

function navFeedPhotoModal(delta) {
  const ids = state.feedModalNavIds || [];
  if (ids.length < 2 || !state.feedModalPhotoId) return;
  const idx = ids.indexOf(String(state.feedModalPhotoId));
  if (idx < 0) return;
  const nextIdx = (idx + delta + ids.length) % ids.length;
  state.feedModalPhotoId = ids[nextIdx];
  state.feedModalZoom = 1;
  state.feedModalPanX = 0;
  state.feedModalPanY = 0;
  renderFeedPhotoModal();
}

function zoomFeedPhotoAtPoint(targetZoom, clientX, clientY) {
  const stage = $('feed-photo-modal-stage');
  const maxScale = getFeedPhotoMaxScale();
  const prevZoom = Number(state.feedModalZoom || 1);
  const nextZoom = Math.max(1, Math.min(maxScale, targetZoom));
  if (stage && nextZoom > 1.005) {
    const r = stage.getBoundingClientRect();
    const ox = clientX - (r.left + r.width / 2);
    const oy = clientY - (r.top + r.height / 2);
    const ratio = nextZoom / prevZoom;
    state.feedModalPanX = ox - (ox - Number(state.feedModalPanX || 0)) * ratio;
    state.feedModalPanY = oy - (oy - Number(state.feedModalPanY || 0)) * ratio;
  }
  state.feedModalZoom = nextZoom;
  applyFeedPhotoTransform();
  if (nextZoom > prevZoom + 0.01 && state.feedModalPhotoId) {
    upgradeFeedModalToHd(state.feedModalPhotoId);
  }
}

function wireFeedPhotoStageInteractions() {
  const stage = $('feed-photo-modal-stage');
  if (!stage) return;

  stage.onwheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    zoomFeedPhotoAtPoint((state.feedModalZoom || 1) * factor, e.clientX, e.clientY);
  };

  const handleDoubleZoomAt = (clientX, clientY) => {
    if ((state.feedModalZoom || 1) > 1.01) {
      resetFeedPhotoZoom();
    } else {
      const maxScale = getFeedPhotoMaxScale();
      const target = isPhoneViewport() && maxScale > 2.6 ? 2.5 : maxScale;
      zoomFeedPhotoAtPoint(target, clientX, clientY);
    }
  };

  let suppressDblClickUntil = 0;
  stage.ondblclick = (e) => {
    if (Date.now() < suppressDblClickUntil) return;
    if (e.target && e.target.closest('button, .feed-photo-minimap')) return;
    handleDoubleZoomAt(e.clientX, e.clientY);
  };

  const activePointers = new Map();
  let dragging = false;
  let swipeCandidate = false;
  let startX = 0;
  let startY = 0;
  let origPanX = 0;
  let origPanY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let pinchStartPanX = 0;
  let pinchStartPanY = 0;
  let pinchStartMidOx = 0;
  let pinchStartMidOy = 0;
  let lastTapTs = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const getPinchMetrics = () => {
    const pts = Array.from(activePointers.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    const r = stage.getBoundingClientRect();
    const midX = (pts[0].x + pts[1].x) / 2;
    const midY = (pts[0].y + pts[1].y) / 2;
    return {
      dist: Math.hypot(dx, dy),
      midOx: midX - (r.left + r.width / 2),
      midOy: midY - (r.top + r.height / 2)
    };
  };

  stage.onpointerdown = (e) => {
    if (e.target && e.target.closest('button, .feed-photo-minimap')) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
    try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (activePointers.size === 2) {
      dragging = false;
      swipeCandidate = false;
      const m = getPinchMetrics();
      pinchStartDist = Math.max(10, m.dist);
      pinchStartZoom = Number(state.feedModalZoom || 1);
      pinchStartPanX = Number(state.feedModalPanX || 0);
      pinchStartPanY = Number(state.feedModalPanY || 0);
      pinchStartMidOx = m.midOx;
      pinchStartMidOy = m.midOy;
      stage.classList.add('is-dragging');
      return;
    }

    if (activePointers.size === 1) {
      startX = e.clientX;
      startY = e.clientY;
      origPanX = Number(state.feedModalPanX || 0);
      origPanY = Number(state.feedModalPanY || 0);
      if ((state.feedModalZoom || 1) > 1.01) {
        dragging = true;
        swipeCandidate = false;
        stage.classList.add('is-dragging');
      } else {
        dragging = false;
        swipeCandidate = e.pointerType === 'touch';
      }
    }
  };

  stage.onpointermove = (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });

    if (activePointers.size === 2 && pinchStartDist > 0) {
      const m = getPinchMetrics();
      const maxScale = getFeedPhotoMaxScale();
      const nextZoom = Math.max(1, Math.min(maxScale, pinchStartZoom * (m.dist / pinchStartDist)));
      const ratio = nextZoom / pinchStartZoom;
      state.feedModalZoom = nextZoom;
      state.feedModalPanX = m.midOx - (pinchStartMidOx - pinchStartPanX) * ratio;
      state.feedModalPanY = m.midOy - (pinchStartMidOy - pinchStartPanY) * ratio;
      applyFeedPhotoTransform();
      if (nextZoom > pinchStartZoom + 0.02 && state.feedModalPhotoId) {
        upgradeFeedModalToHd(state.feedModalPhotoId);
      }
      return;
    }

    if (dragging && activePointers.size === 1) {
      state.feedModalPanX = origPanX + (e.clientX - startX);
      state.feedModalPanY = origPanY + (e.clientY - startY);
      applyFeedPhotoTransform();
    }
  };

  const endPointer = (e) => {
    const info = activePointers.get(e.pointerId);
    const wasSingleTouch = activePointers.size === 1 && info?.pointerType === 'touch';
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    activePointers.delete(e.pointerId);
    try { stage.releasePointerCapture(e.pointerId); } catch { /* ignore */ }

    if (activePointers.size < 2) {
      pinchStartDist = 0;
    }
    if (activePointers.size === 0) {
      dragging = false;
      stage.classList.remove('is-dragging');
      if (wasSingleTouch && e.type === 'pointerup') {
        if (swipeCandidate && Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.4 && (state.feedModalZoom || 1) <= 1.01) {
          swipeCandidate = false;
          navFeedPhotoModal(dx < 0 ? 1 : -1);
          return;
        }
        if (Math.hypot(dx, dy) < 16) {
          const now = Date.now();
          if (now - lastTapTs < 300 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 32) {
            lastTapTs = 0;
            suppressDblClickUntil = now + 450;
            handleDoubleZoomAt(e.clientX, e.clientY);
          } else {
            lastTapTs = now;
            lastTapX = e.clientX;
            lastTapY = e.clientY;
          }
        }
      }
      swipeCandidate = false;
    } else if (activePointers.size === 1 && (state.feedModalZoom || 1) > 1.01) {
      // Smoothly transition from 2-finger pinch to 1-finger pan
      const rem = Array.from(activePointers.values())[0];
      startX = rem.x;
      startY = rem.y;
      origPanX = Number(state.feedModalPanX || 0);
      origPanY = Number(state.feedModalPanY || 0);
      dragging = true;
    }
  };
  stage.onpointerup = endPointer;
  stage.onpointercancel = endPointer;

  const miniInner = $('feed-photo-minimap-inner');
  if (miniInner) {
    let miniDragging = false;
    const panToMiniPoint = (clientX, clientY) => {
      const media = $('feed-photo-modal-media');
      if (!media) return;
      const r = miniInner.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fx = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      const fy = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
      const z = Number(state.feedModalZoom || 1);
      const zoomedW = (media.offsetWidth || 0) * z;
      const zoomedH = (media.offsetHeight || 0) * z;
      state.feedModalPanX = (0.5 - fx) * zoomedW;
      state.feedModalPanY = (0.5 - fy) * zoomedH;
      applyFeedPhotoTransform();
    };
    miniInner.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      miniDragging = true;
      stage.classList.add('is-dragging');
      try { miniInner.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      panToMiniPoint(e.clientX, e.clientY);
    };
    miniInner.onpointermove = (e) => {
      if (!miniDragging) return;
      e.stopPropagation();
      panToMiniPoint(e.clientX, e.clientY);
    };
    const endMini = (e) => {
      if (!miniDragging) return;
      miniDragging = false;
      stage.classList.remove('is-dragging');
      try { miniInner.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    miniInner.onpointerup = endMini;
    miniInner.onpointercancel = endMini;
  }
}

function renderFeedPhotoModal() {
  const modal = $('feed-photo-modal');
  const card = $('feed-photo-modal-card');
  if (!modal || !card) return;
  if (!state.feedModalPhotoId) {
    modal.classList.remove('is-fullscreen');
    modal.classList.add('hidden');
    return;
  }

  const pid = String(state.feedModalPhotoId);
  const a = state.analytics;
  const navIds = state.feedModalNavIds || [];
  const navIdx = navIds.indexOf(pid);
  const hasNav = navIds.length > 1 && navIdx >= 0;
  const demoGrads = [
    'linear-gradient(135deg,#0284c7,#1e1b4b)',
    'linear-gradient(135deg,#0f766e,#1e293b)',
    'linear-gradient(135deg,#e11d48,#312e81)',
    'linear-gradient(135deg,#4f46e5,#0f172a)',
    'linear-gradient(135deg,#d97706,#14532d)',
    'linear-gradient(135deg,#ec4899,#3b0764)'
  ];
  const fallbackGrad = demoGrads[Math.max(0, navIdx) % demoGrads.length];
  const fsBtnHtml = `
    <div class="feed-photo-stage-hud">
      <span id="lbl-feed-modal-res" class="mono" style="display:none; align-items:center; padding:0 7px; font-size:10px; font-weight:700; color:#7dd3fc;"></span>
      <button type="button" class="feed-photo-hud-btn" id="btn-feed-modal-zout" title="Dézoomer (-)" aria-label="Dézoomer">−</button>
      <button type="button" class="feed-photo-hud-btn mono" id="lbl-feed-modal-zoom" title="Réinitialiser le zoom (0)">${Math.round((state.feedModalZoom || 1) * 100)}%</button>
      <button type="button" class="feed-photo-hud-btn" id="btn-feed-modal-zin" title="Zoomer (+)" aria-label="Zoomer">+</button>
      <span class="feed-photo-hud-sep" aria-hidden="true"></span>
      <button type="button" class="feed-photo-hud-btn" id="btn-feed-modal-fs" title="${state.feedModalFullscreen ? 'Revenir à la popup (Échap ou F)' : 'Afficher en plein écran (F)'}" aria-label="${state.feedModalFullscreen ? 'Revenir à la popup' : 'Plein écran'}">${state.feedModalFullscreen ? ICON_FULLSCREEN_EXIT : ICON_FULLSCREEN_ENTER}</button>
    </div>`;

  if (state.feedModalSource === 'photos') {
    const pStat = (a?.photosList || []).find((x) => String(x.id) === pid);
    const rawPh = state.dataset?.photos?.[pid] || pStat;
    if (!pStat && !rawPh) {
      closeFeedPhotoModal();
      return;
    }
    const ph = pStat || rawPh;
    const u = state.dataset?.user;
    const ownerLabel = u ? `@${u.username}` : 'Mon compte Flickr';
    const likesAll = Number(pStat?.likesAll ?? rawPh?.countFaves ?? 0) || 0;
    const likesPeriod = Number(pStat?.likesPeriod ?? likesAll) || 0;
    const views = Number(pStat?.views ?? rawPh?.views ?? 0) || 0;
    const commentsAll = Number(pStat?.commentsAll ?? rawPh?.countComments ?? 0) || 0;
    const newFansCount = Number(pStat?.newFansCount ?? 0) || 0;
    const hotLikes = Number(pStat?.hotLikes ?? 0) || 0;
    const ratio = views > 0 ? ((likesAll / views) * 100).toFixed(1) : '0.0';
    const hotPct = likesAll > 0 ? Math.round((hotLikes / likesAll) * 100) : 0;
    const relDate = ph.dateUpload ? formatRelDate(ph.dateUpload) : '';
    const fullUploadDate = formatFeedModalFullDate(ph.dateUpload);
    const takenDate = formatFeedDateTaken(rawPh?.dateTaken || ph.dateTaken);
    const { primary: imgSrc, fallback: imgFallback } = resolveLargeFeedPhotoUrls(rawPh || ph);
    const tags = Array.isArray(rawPh?.tags || ph.tags) ? (rawPh?.tags || ph.tags).filter(Boolean) : [];
    const albums = Array.isArray(pStat?.albums) ? pStat.albums.filter(Boolean) : [];
    const pools = Array.isArray(state.photoPoolsCache?.[pid])
      ? state.photoPoolsCache[pid]
      : state.dataset?.photoPools?.[pid];
    const groupsCount = Array.isArray(pools) ? pools.length : null;
    const desc = (rawPh?.description || '').trim();
    const explore = pStat?.explore || state.dataset?.exploreHits?.[pid] || null;
    const periodLbl = getActivePeriodLabel();
    const likesSame = likesPeriod === likesAll;
    const likesModalTip = likesSame
      ? `Favoris : ${fmtNum(likesAll)} au total (tous reçus sur ${periodLbl})`
      : `Favoris : ${fmtNum(likesAll)} au total · ${fmtNum(likesPeriod)} sur la période (${periodLbl})`;
    const groupsModalTip =
      groupsCount !== null
        ? `Présente dans ${fmtNum(groupsCount)} groupe${groupsCount > 1 ? 's' : ''} Flickr`
        : '';
    const photoUrlPage =
      pStat?.urlPage ||
      rawPh?.urlPage ||
      (u?.nsid ? `https://www.flickr.com/photos/${encodeURIComponent(u.pathAlias || u.nsid)}/${encodeURIComponent(pid)}/` : 'https://www.flickr.com/');

    card.innerHTML = `
      <div class="modal-header" style="flex-shrink:0;">
        <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
          <span class="owner-avatar-btn" style="width:32px; height:32px; pointer-events:none; flex-shrink:0;">
            <span class="owner-avatar-inner" style="font-size:10.5px;">${renderOwnerAvatarInnerHtml(u)}</span>
          </span>
          <div style="min-width:0; flex:1;">
            <div class="feed-author-name" style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span>${escapeHtml(ownerLabel)}</span>
              ${explore ? `<span class="badge-chip chip-amber" style="padding:1px 6px; font-size:9.5px;">✨ Explore${explore.rank ? ` #${fmtNum(explore.rank)}` : ''}${explore.date ? ` · ${escapeHtml(formatDateFR(explore.date))}` : ''}</span>` : ''}
            </div>
            <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
              ${relDate ? `${escapeHtml(relDate)}` : ''}${fullUploadDate ? ` (${escapeHtml(fullUploadDate)})` : ''}
            </div>
          </div>
        </div>
        <button type="button" class="glass-btn" id="btn-feed-modal-close" style="padding:5px 9px; font-size:13px; flex-shrink:0;" title="Fermer (Échap)">✕</button>
      </div>

      <div class="feed-photo-modal-body">
        <div class="feed-photo-stage" id="feed-photo-modal-stage">
          <div class="feed-photo-minimap" id="feed-photo-minimap" title="Cliquer ou glisser pour déplacer la zone affichée">
            <div class="feed-photo-minimap-inner" id="feed-photo-minimap-inner">
              ${imgSrc
                ? `<img class="feed-photo-minimap-img" src="${escapeHtml(rawPh?.urlM || ph.urlM || imgSrc)}" alt="" decoding="async" />`
                : `<div class="feed-photo-minimap-demo" style="background:${fallbackGrad};"></div>`}
              <div class="feed-photo-minimap-rect" id="feed-photo-minimap-rect"></div>
            </div>
          </div>
          ${fsBtnHtml}
          ${hasNav ? `<button type="button" class="feed-photo-nav-btn feed-photo-nav-prev" id="btn-feed-modal-prev" title="Photo précédente (←)" aria-label="Photo précédente">‹</button>` : ''}
          ${imgSrc
            ? `<img id="feed-photo-modal-media" class="feed-photo-img" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(ph.title)}" loading="eager" decoding="async" />`
            : `<div id="feed-photo-modal-media" class="feed-photo-stage-demo" style="background:${fallbackGrad};">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                  <span class="photo-pill">${escapeHtml(albums[0] || ownerLabel)}</span>
                  ${explore ? `<span class="photo-pill photo-pill-explore">✨ Explore${explore.rank ? ` #${fmtNum(explore.rank)}` : ''}</span>` : ''}
                </div>
                <div style="color:#fff; font-size:18px; font-weight:700; text-shadow:0 2px 10px rgba(0,0,0,0.45);">${escapeHtml(ph.title)}</div>
              </div>`}
          ${hasNav ? `<button type="button" class="feed-photo-nav-btn feed-photo-nav-next" id="btn-feed-modal-next" title="Photo suivante (→)" aria-label="Photo suivante">›</button>` : ''}
          <div class="feed-photo-fs-caption"><strong>${escapeHtml(ph.title)}</strong> · ${escapeHtml(ownerLabel)}</div>
          ${hasNav ? `<span class="feed-photo-nav-counter mono">${fmtNum(navIdx + 1)} / ${fmtNum(navIds.length)}</span>` : ''}
        </div>

        <div class="feed-photo-info-wrap" style="display:flex; flex-direction:column; gap:8px;">
          <h3 class="feed-photo-info-title">${escapeHtml(ph.title)}</h3>
          <div class="feed-photo-metrics-row mono">
            <span title="${escapeHtml(likesModalTip)}">★ <strong style="color:var(--text-main);">${fmtNum(likesAll)}</strong> favori${likesAll > 1 ? 's' : ''}${likesSame ? '' : ` <span style="color:var(--text-dim);">(${fmtNum(likesPeriod)} période)</span>`}</span>
            <span title="Vues totales sur Flickr : ${fmtNum(views)}">👁 <strong style="color:var(--text-main);">${fmtNum(views)}</strong> vue${views > 1 ? 's' : ''}</span>
            ${groupsCount !== null ? `<span title="${escapeHtml(groupsModalTip)}">👥 <strong style="color:var(--text-main);">${fmtNum(groupsCount)}</strong> groupe${groupsCount > 1 ? 's' : ''}</span>` : ''}
            <span title="Commentaires : ${fmtNum(commentsAll)} au total">💬 <strong style="color:var(--text-main);">${fmtNum(commentsAll)}</strong> comm.</span>
            <span title="Taux d’engagement : ${ratio}% (favoris / vues)">📈 <strong style="color:var(--text-main);">${ratio}%</strong> eng.</span>
            <span style="color:var(--accent-pink);" title="Nouveaux fans découverts grâce à cette photo (+${fmtNum(newFansCount)})">🧲 <strong>+${fmtNum(newFansCount)}</strong> nouv. fan${newFansCount > 1 ? 's' : ''}</span>
            <span title="Part de favoris reçus « à chaud » (< 48 h après publication) : ${hotPct}%">🔥 <strong>${hotPct}%</strong> à chaud</span>
            ${takenDate ? `<span title="Date de prise de vue EXIF">📷 Prise le ${escapeHtml(takenDate)}</span>` : ''}
          </div>
          ${albums.length
            ? `<div class="feed-photo-tags">
                ${albums.map((alb) => `<span class="badge-chip chip-cyan">🗂 ${escapeHtml(alb)}</span>`).join('')}
              </div>`
            : ''}
          ${desc ? `<p class="feed-photo-desc">${escapeHtml(desc)}</p>` : ''}
          ${tags.length
            ? `<div class="feed-photo-tags">
                ${tags.map((tg) => `<button type="button" class="feed-photo-tag-btn" data-feed-modal-tag="${escapeHtml(tg)}" title="Filtrer Photos & Stats sur #${escapeHtml(tg)}">#${escapeHtml(tg)}</button>`).join('')}
              </div>`
            : ''}
        </div>
      </div>

      <div class="feed-photo-foot">
        <button type="button" class="glass-btn" id="btn-feed-modal-fs-foot" style="padding:7px 11px; font-size:12px;" title="Raccourci clavier : F">
          ${ICON_FULLSCREEN_ENTER} <span>Plein écran (F)</span>
        </button>
        <div style="display:inline-flex; align-items:center; gap:8px;">
          ${!state.pubLogModalOpen ? `<button type="button" class="glass-btn" id="btn-feed-modal-publish" style="padding:7px 11px; font-size:12px;" title="Publier cette photo dans tes groupes">🚀 Publier</button>` : ''}
          <a class="glass-btn glass-btn-primary" href="${escapeHtml(photoUrlPage)}" target="_blank" rel="noopener noreferrer" style="padding:7px 13px; font-size:12px;">↗ Voir sur Flickr</a>
        </div>
      </div>
    `;

    modal.classList.toggle('is-fullscreen', state.feedModalFullscreen);
    modal.classList.remove('hidden');

    const imgEl = $('feed-photo-modal-media');
    if (imgEl && imgEl.tagName === 'IMG') {
      imgEl.onload = () => applyFeedPhotoTransform();
      if (imgFallback && imgFallback !== imgSrc) {
        imgEl.onerror = () => {
          if (imgEl.dataset.fallbackUsed) return;
          imgEl.dataset.fallbackUsed = '1';
          imgEl.src = imgFallback;
        };
      }
    }
    const btnClose = $('btn-feed-modal-close');
    if (btnClose) btnClose.onclick = closeFeedPhotoModal;
    const btnPrev = $('btn-feed-modal-prev');
    if (btnPrev) btnPrev.onclick = () => navFeedPhotoModal(-1);
    const btnNext = $('btn-feed-modal-next');
    if (btnNext) btnNext.onclick = () => navFeedPhotoModal(1);
    const btnFs = $('btn-feed-modal-fs');
    if (btnFs) btnFs.onclick = () => toggleFeedPhotoFullscreen();
    const btnFsFoot = $('btn-feed-modal-fs-foot');
    if (btnFsFoot) btnFsFoot.onclick = () => toggleFeedPhotoFullscreen(true);
    const btnPubFromModal = $('btn-feed-modal-publish');
    if (btnPubFromModal) {
      btnPubFromModal.onclick = (e) => {
        e.stopPropagation();
        closeFeedPhotoModal();
        if (!state.pubRunning) {
          state.pubPhotoId = pid;
          state.pubPhotoQuery = '';
          state.pubSourceMode = 'channels';
          state.pubRefPhotoId = null;
          state.pubRefPhotoQuery = '';
          state.pubSelectedChannelIds = [];
          state.pubExcludedGroupIds = [];
          state.pubManualGroupIds = [];
          state.pubLogPhase = 'idle';
        }
        openPublishLogReady(getPublicationCtx());
      };
    }
    const btnZin = $('btn-feed-modal-zin');
    if (btnZin) btnZin.onclick = () => adjustFeedPhotoZoom(0.25);
    const btnZout = $('btn-feed-modal-zout');
    if (btnZout) btnZout.onclick = () => adjustFeedPhotoZoom(-0.25);
    const lblZoom = $('lbl-feed-modal-zoom');
    if (lblZoom) lblZoom.onclick = resetFeedPhotoZoom;
    card.querySelectorAll('[data-feed-modal-tag]').forEach((el) => {
      el.onclick = () => {
        state.photoQuery = el.dataset.feedModalTag || '';
        state.openSearchKey = 'photoQuery';
        closeFeedPhotoModal();
        if (state.view !== 'photos') {
          setView('photos', { keepPhotoList: true, skipMobileHub: true });
        } else {
          renderAll();
        }
      };
    });
    wireFeedPhotoStageInteractions();
    applyFeedPhotoTransform();
    upgradeFeedModalToHd(pid);
    return;
  }

  let raw = null;
  let modalDatePrefix = '';
  if (state.feedModalSource === 'fanGiven') {
    const u = resolveUserAccount(state.selectedFanId);
    const hit =
      (u?.givenPhotos || []).find((x) => String(x.photoId) === pid) ||
      (state.dataset?.givenFavorites || []).find((x) => String(x.photoId) === pid);
    if (hit) {
      const owner = hit.owner || u?.nsid || '';
      raw = {
        id: pid,
        owner,
        ownername: u?.name || hit.ownername || owner,
        iconserver: u?.iconserver || '0',
        iconfarm: u?.iconfarm || 0,
        title: hit.title || '(Sans titre)',
        description: '',
        dateUpload: Number(hit.favedate || 0),
        dateTaken: '',
        views: null,
        countFaves: null,
        countComments: null,
        tags: [],
        urlHd: hit.urlHd || '',
        urlL: hit.urlL || '',
        urlM: hit.urlM || '',
        urlQ: hit.urlQ || '',
        urlPage: hit.urlPage || (owner ? `https://www.flickr.com/photos/${encodeURIComponent(owner)}/${encodeURIComponent(pid)}/` : 'https://www.flickr.com/')
      };
      modalDatePrefix = 'Likée ';
    }
  } else if (state.feedModalSource === 'fanRecent') {
    const u = resolveUserAccount(state.selectedFanId);
    const cacheEntry = state.userRecentPhotosCache?.[state.selectedFanId];
    const hit = (cacheEntry?.photos || []).find((x) => String(x.photoId) === pid);
    if (hit) {
      const owner = u?.nsid || state.selectedFanId || '';
      raw = {
        id: pid,
        owner,
        ownername: u?.name || owner,
        iconserver: u?.iconserver || '0',
        iconfarm: u?.iconfarm || 0,
        title: hit.title || '(Sans titre)',
        description: hit.description || '',
        dateUpload: Number(hit.dateUpload || 0),
        dateTaken: hit.dateTaken || '',
        views: hit.views !== undefined ? Number(hit.views) : null,
        countFaves: hit.countFaves !== undefined ? hit.countFaves : null,
        countComments: hit.countComments !== undefined ? hit.countComments : null,
        tags: Array.isArray(hit.tags) ? hit.tags : [],
        urlHd: hit.urlHd || '',
        urlL: hit.urlL || '',
        urlM: hit.urlM || '',
        urlQ: hit.urlQ || '',
        urlPage: hit.urlPage || (owner ? `https://www.flickr.com/photos/${encodeURIComponent(owner)}/${encodeURIComponent(pid)}/` : 'https://www.flickr.com/')
      };
    }
  } else {
    const feedArr = Array.isArray(state.dataset?.feedPhotos) ? state.dataset.feedPhotos : [];
    const expArr = Array.isArray(state.dataset?.exploreTodayPhotos) ? state.dataset.exploreTodayPhotos : [];
    const primaryArr = state.feedModalSource === 'explore' ? expArr : feedArr;
    const secondaryArr = state.feedModalSource === 'explore' ? feedArr : expArr;
    raw = primaryArr.find((x) => String(x.id) === pid) || secondaryArr.find((x) => String(x.id) === pid);
  }
  if (!raw) {
    closeFeedPhotoModal();
    return;
  }

  const givenIds = getFeedGivenIdsSet();
  const mutualIds = new Set((a?.mutualFans || []).map((m) => m.nsid));
  const contactsMap = state.dataset?.contacts || {};
  const fansMap = a?.fansMap || new Map();
  const contact = contactsMap[raw.owner];
  const fan = fansMap.get(raw.owner);
  const author = raw.ownername || fan?.name || contact?.username || raw.owner;
  const real = fan?.real || contact?.realname || '';
  const iconserver = raw.iconserver && raw.iconserver !== '0' ? raw.iconserver : contact?.iconserver || '0';
  const iconfarm = raw.iconfarm || contact?.iconfarm || 0;
  const avatarUrl = fan?.avatarUrl || (Number(iconserver || 0) > 0 ? buildBuddyIconUrl(raw.owner, iconserver, iconfarm) : '');
  const avatarObj = {
    name: author,
    initials: initialsForName(real || author),
    color: colorForId(raw.owner),
    avatarUrl
  };
  const isLiked = givenIds.has(pid);
  const isMutual = mutualIds.has(raw.owner);
  const isLiking = state.likingPhotoIds.includes(pid);
  const hasExploreRank = Number(raw.exploreRank || 0) > 0;
  const relDate = raw.dateUpload ? `${modalDatePrefix}${formatRelDate(raw.dateUpload)}` : hasExploreRank ? 'Explore du jour' : '';
  const fullUploadDate = formatFeedModalFullDate(raw.dateUpload);
  const takenDate = formatFeedDateTaken(raw.dateTaken);
  const showAuthorBtn = !(state.view === 'fanDetail' && String(state.selectedFanId) === String(raw.owner));
  const { primary: imgSrc, fallback: imgFallback } = resolveLargeFeedPhotoUrls(raw);
  const tags = Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [];
  const desc = (raw.description || '').trim();

  card.innerHTML = `
    <div class="modal-header" style="flex-shrink:0;">
      <button type="button" class="feed-author-btn" id="btn-feed-modal-author" style="min-width:0; flex:1;" title="Voir la fiche de ${escapeHtml(author)}">
        ${renderAvatarHtml(avatarObj, 'sm')}
        <div style="min-width:0; flex:1;">
          <div class="feed-author-name" style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span>${escapeHtml(author)}</span>
            ${isMutual ? '<span class="badge-chip chip-green" style="padding:1px 6px; font-size:9.5px;">🤝 Mutuel</span>' : ''}
            ${hasExploreRank ? `<span class="badge-chip chip-amber" style="padding:1px 6px; font-size:9.5px;">✨ Explore #${fmtNum(raw.exploreRank)}</span>` : ''}
          </div>
          <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            ${real ? `${escapeHtml(real)} · ` : ''}${escapeHtml(relDate)}${fullUploadDate ? ` (${escapeHtml(fullUploadDate)})` : ''}
          </div>
        </div>
      </button>
      <button type="button" class="glass-btn" id="btn-feed-modal-close" style="padding:5px 9px; font-size:13px; flex-shrink:0;" title="Fermer (Échap)">✕</button>
    </div>

    <div class="feed-photo-modal-body">
      <div class="feed-photo-stage" id="feed-photo-modal-stage">
        <div class="feed-photo-minimap" id="feed-photo-minimap" title="Cliquer ou glisser pour déplacer la zone affichée">
          <div class="feed-photo-minimap-inner" id="feed-photo-minimap-inner">
            ${imgSrc
              ? `<img class="feed-photo-minimap-img" src="${escapeHtml(raw.urlM || raw.urlQ || imgSrc)}" alt="" decoding="async" />`
              : `<div class="feed-photo-minimap-demo" style="background:${fallbackGrad};"></div>`}
            <div class="feed-photo-minimap-rect" id="feed-photo-minimap-rect"></div>
          </div>
        </div>
        ${fsBtnHtml}
        ${hasNav ? `<button type="button" class="feed-photo-nav-btn feed-photo-nav-prev" id="btn-feed-modal-prev" title="Photo précédente (←)" aria-label="Photo précédente">‹</button>` : ''}
        ${imgSrc
          ? `<img id="feed-photo-modal-media" class="feed-photo-img" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(raw.title)}" loading="eager" decoding="async" />`
          : `<div id="feed-photo-modal-media" class="feed-photo-stage-demo" style="background:${fallbackGrad};">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <span class="photo-pill">${escapeHtml(author)}</span>
                ${hasExploreRank ? `<span class="photo-pill photo-pill-explore">✨ Explore #${fmtNum(raw.exploreRank)}</span>` : ''}
              </div>
              <div style="color:#fff; font-size:18px; font-weight:700; text-shadow:0 2px 10px rgba(0,0,0,0.45);">${escapeHtml(raw.title)}</div>
            </div>`}
        ${hasNav ? `<button type="button" class="feed-photo-nav-btn feed-photo-nav-next" id="btn-feed-modal-next" title="Photo suivante (→)" aria-label="Photo suivante">›</button>` : ''}
        <div class="feed-photo-fs-caption"><strong>${escapeHtml(raw.title)}</strong> · ${escapeHtml(author)}</div>
        ${hasNav ? `<span class="feed-photo-nav-counter mono">${fmtNum(navIdx + 1)} / ${fmtNum(navIds.length)}</span>` : ''}
      </div>

      <div class="feed-photo-info-wrap" style="display:flex; flex-direction:column; gap:8px;">
        <h3 class="feed-photo-info-title">${escapeHtml(raw.title)}</h3>
        <div class="feed-photo-metrics-row mono">
          ${raw.countFaves !== null && raw.countFaves !== undefined ? `<span title="Favoris sur Flickr : ${fmtNum(raw.countFaves)}">★ <strong style="color:var(--text-main);">${fmtNum(raw.countFaves)}</strong> favori${raw.countFaves > 1 ? 's' : ''}</span>` : ''}
          ${raw.views !== null && raw.views !== undefined ? `<span title="Vues sur Flickr : ${fmtNum(raw.views)}">👁 <strong style="color:var(--text-main);">${fmtNum(raw.views)}</strong> vue${raw.views > 1 ? 's' : ''}</span>` : ''}
          ${raw.countComments !== null && raw.countComments !== undefined ? `<span title="Commentaires sur Flickr : ${fmtNum(raw.countComments)}">💬 <strong style="color:var(--text-main);">${fmtNum(raw.countComments)}</strong> commentaire${raw.countComments > 1 ? 's' : ''}</span>` : ''}
          ${takenDate ? `<span title="Date de prise de vue EXIF">📷 Prise le ${escapeHtml(takenDate)}</span>` : ''}
        </div>
        ${desc ? `<p class="feed-photo-desc">${escapeHtml(desc)}</p>` : ''}
        ${tags.length
          ? `<div class="feed-photo-tags">
              ${tags.map((tg) => `<button type="button" class="feed-photo-tag-btn" data-feed-modal-tag="${escapeHtml(tg)}" title="Filtrer le fil sur #${escapeHtml(tg)}">#${escapeHtml(tg)}</button>`).join('')}
            </div>`
          : ''}
      </div>
    </div>

    <div class="feed-photo-foot">
      <div style="display:inline-flex; align-items:center; gap:7px; flex-wrap:wrap;">
        <button type="button" class="glass-btn ${isLiked ? 'feed-like-btn-active' : ''}" id="btn-feed-modal-like" ${isLiking ? 'disabled' : ''} style="padding:7px 12px; font-size:12px;">
          ${isLiking ? '⏳ En cours…' : isLiked ? '❤️ Likée' : '🤍 Liker'}
        </button>
        ${showAuthorBtn ? `<button type="button" class="glass-btn" id="btn-feed-modal-profile" style="padding:7px 11px; font-size:12px;">👤 Fiche auteur</button>` : ''}
        <button type="button" class="glass-btn" id="btn-feed-modal-fs-foot" style="padding:7px 11px; font-size:12px;" title="Raccourci clavier : F">
          ${ICON_FULLSCREEN_ENTER} <span>Plein écran (F)</span>
        </button>
      </div>
      <a class="glass-btn glass-btn-primary" href="${escapeHtml(raw.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:7px 13px; font-size:12px;">↗ Voir sur Flickr</a>
    </div>
  `;

  modal.classList.toggle('is-fullscreen', state.feedModalFullscreen);
  modal.classList.remove('hidden');

  const imgEl = $('feed-photo-modal-media');
  if (imgEl && imgEl.tagName === 'IMG') {
    imgEl.onload = () => applyFeedPhotoTransform();
    if (imgFallback && imgFallback !== imgSrc) {
      imgEl.onerror = () => {
        if (imgEl.dataset.fallbackUsed) return;
        imgEl.dataset.fallbackUsed = '1';
        imgEl.src = imgFallback;
      };
    }
  }
  const btnClose = $('btn-feed-modal-close');
  if (btnClose) btnClose.onclick = closeFeedPhotoModal;
  const btnPrev = $('btn-feed-modal-prev');
  if (btnPrev) btnPrev.onclick = () => navFeedPhotoModal(-1);
  const btnNext = $('btn-feed-modal-next');
  if (btnNext) btnNext.onclick = () => navFeedPhotoModal(1);
  const btnFs = $('btn-feed-modal-fs');
  if (btnFs) btnFs.onclick = () => toggleFeedPhotoFullscreen();
  const btnFsFoot = $('btn-feed-modal-fs-foot');
  if (btnFsFoot) btnFsFoot.onclick = () => toggleFeedPhotoFullscreen(true);
  const btnZin = $('btn-feed-modal-zin');
  if (btnZin) btnZin.onclick = () => adjustFeedPhotoZoom(0.25);
  const btnZout = $('btn-feed-modal-zout');
  if (btnZout) btnZout.onclick = () => adjustFeedPhotoZoom(-0.25);
  const lblZoom = $('lbl-feed-modal-zoom');
  if (lblZoom) lblZoom.onclick = resetFeedPhotoZoom;
  const openAuthorFromModal = () => {
    closeFeedPhotoModal();
    openFan(raw.owner);
  };
  const btnAuthor = $('btn-feed-modal-author');
  if (btnAuthor) btnAuthor.onclick = openAuthorFromModal;
  const btnProfile = $('btn-feed-modal-profile');
  if (btnProfile) btnProfile.onclick = openAuthorFromModal;
  const btnLike = $('btn-feed-modal-like');
  if (btnLike) {
    btnLike.onclick = () => {
      togglePhotoFavorite(raw.id, {
        owner: raw.owner || '',
        ownername: author || '',
        title: raw.title || '',
        urlQ: raw.urlQ || '',
        urlM: raw.urlM || ''
      });
    };
  }
  card.querySelectorAll('[data-feed-modal-tag]').forEach((el) => {
    el.onclick = () => {
      state.feedQuery = el.dataset.feedModalTag || '';
      state.openSearchKey = 'feedQuery';
      closeFeedPhotoModal();
      renderAll();
    };
  });
  wireFeedPhotoStageInteractions();
  applyFeedPhotoTransform();
  upgradeFeedModalToHd(pid);
}

function getFollowersEvolutionSeries(bounds) {
  const fs = state.dataset?.followersStats || null;
  const rawHist = Array.isArray(state.dataset?.followersHistory) ? state.dataset.followersHistory : [];
  const allPts = rawHist
    .map((pt) => ({ ts: Number(pt?.ts), count: Number(pt?.count) }))
    .filter((pt) => Number.isFinite(pt.ts) && pt.ts > 0 && Number.isFinite(pt.count) && pt.count >= 0)
    .sort((x, y) => x.ts - y.ts);

  if (fs && Number.isFinite(Number(fs.count))) {
    const curCount = Number(fs.count);
    const curTs = Number.isFinite(Number(fs.fetchedAt)) && Number(fs.fetchedAt) > 0 ? Number(fs.fetchedAt) : Date.now();
    const last = allPts[allPts.length - 1];
    if (!last || (curTs > last.ts && (curCount !== last.count || curTs - last.ts >= 60 * 60 * 1000))) {
      allPts.push({ ts: curTs, count: curCount });
    }
  }

  let scoped = allPts;
  let usedFullFallback = false;
  if (bounds && !bounds.isAll && allPts.length > 0) {
    const startMs = bounds.startSec * 1000;
    const endMs = bounds.endSec * 1000;
    const inPeriod = allPts.filter((pt) => pt.ts >= startMs && pt.ts <= endMs);
    if (inPeriod.length >= 2) {
      scoped = inPeriod;
    } else if (inPeriod.length === 1) {
      const prior = [...allPts].reverse().find((pt) => pt.ts < startMs);
      scoped = prior ? [prior, inPeriod[0]] : inPeriod;
    } else {
      scoped = allPts;
      usedFullFallback = true;
    }
  }

  let sampled = scoped;
  if (scoped.length > 14) {
    const maxPts = 12;
    sampled = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round((i * (scoped.length - 1)) / (maxPts - 1));
      if (!sampled.length || sampled[sampled.length - 1] !== scoped[idx]) {
        sampled.push(scoped[idx]);
      }
    }
    if (sampled[sampled.length - 1] !== scoped[scoped.length - 1]) {
      sampled[sampled.length - 1] = scoped[scoped.length - 1];
    }
  }

  const locale = resolveLocale(state.settings.lang);
  const monthNames =
    locale === 'en'
      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      : ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  const spanMs = sampled.length >= 2 ? sampled[sampled.length - 1].ts - sampled[0].ts : 0;
  const spanDays = spanMs / (86400 * 1000);

  const fmtAxis = (ts) => {
    const dt = new Date(ts);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    if (spanDays <= 2 && sampled.length >= 2) {
      const hh = String(dt.getHours()).padStart(2, '0');
      const mi = String(dt.getMinutes()).padStart(2, '0');
      return `${dd}/${mm} ${hh}:${mi}`;
    }
    if (spanDays <= 300) {
      return `${dd} ${monthNames[dt.getMonth()]}`;
    }
    return `${monthNames[dt.getMonth()]} ${String(dt.getFullYear()).slice(2)}`;
  };

  const fmtTooltipDate = (ts) => {
    try {
      return new Date(ts).toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return fmtAxis(ts);
    }
  };

  const points = sampled.map((pt) => ({
    ts: pt.ts,
    val: pt.count,
    lbl: fmtAxis(pt.ts),
    fullDate: fmtTooltipDate(pt.ts)
  }));

  const firstVal = points.length ? points[0].val : null;
  const lastVal = points.length ? points[points.length - 1].val : null;
  const delta = firstVal !== null && lastVal !== null && points.length >= 2 ? lastVal - firstVal : null;
  return { points, firstVal, lastVal, delta, totalSnapshots: allPts.length, usedFullFallback };
}

function renderEvolutions() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const ov = a.overview;
  const buckets = a.buckets;
  const periodLbl = getActivePeriodLabel();
  const mobile = isPhoneViewport();
  const sub = state.evolutionsSub === 'followers' ? 'followers' : 'activity';

  const fMeta = getFollowersOverviewMeta();
  const fSeries = getFollowersEvolutionSeries(a.bounds);
  const curFollowers = fMeta.count !== null ? fMeta.count : fSeries.lastVal;
  const followersCountStr = curFollowers !== null ? fmtNum(curFollowers) : '—';
  const followersSubChip =
    fSeries.delta !== null
      ? `${fSeries.delta >= 0 ? '+' : ''}${fmtNum(fSeries.delta)} sur ${fSeries.usedFullFallback ? 'l’historique' : periodLbl} · ${fmtNum(fSeries.totalSnapshots)} relevé${fSeries.totalSnapshots > 1 ? 's' : ''}`
      : curFollowers !== null
        ? `${fMeta.fetchedRel ? `Dernier relevé ${fMeta.fetchedRel}` : d.evolutions.followersCurrentSub}`
        : d.evolutions.followersSub(periodLbl);

  const evoSpecs = [
    {
      id: 'activity',
      ico: '📈',
      label: d.evolutions.tabActivity,
      title: d.evolutions.title,
      chipCls: 'chip-cyan',
      ringCls: 'kpi-ring-cyan',
      count: `${fmtNum(ov.totalLikesPeriod)} ★`,
      sub: d.evolutions.subtitle(periodLbl)
    },
    {
      id: 'followers',
      ico: '👥',
      label: d.evolutions.tabFollowers,
      title: d.evolutions.followersTitle,
      chipCls: 'chip-green',
      ringCls: 'kpi-ring-green',
      count: followersCountStr,
      sub: followersSubChip
    }
  ];
  const curEvo = evoSpecs.find((x) => x.id === sub) || evoSpecs[0];

  if (mobile && state.mobileEvolutionsHome) {
    return renderMobileFilterHub({
      ico: '📈',
      title: d.nav.evolutions,
      totalCount: '',
      sub: d.evolutions.hubSub,
      specs: evoSpecs,
      hubKind: 'evolutions'
    });
  }

  const isLight = resolveTheme() === 'light';
  const labelColor = isLight ? '#334155' : 'rgba(255,255,255,0.74)';
  const gridColor = isLight ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.09)';
  const svgW = 880;
  const svgH = 260;
  const padX = 36;
  const padTop = 26;
  const padBot = 28;
  const plotH = svgH - padTop - padBot;

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padTop + plotH * (1 - f);
      return `<line x1="${padX}" y1="${y}" x2="${svgW - padX}" y2="${y}" stroke="${gridColor}" stroke-dasharray="3 4"/>`;
    })
    .join('');

  let bodyHtml = '';
  if (sub === 'followers') {
    const fColor = isLight ? '#059669' : '#34d399';
    const u = state.dataset?.user;
    const userSlug = !state.dataset?.isDemo ? (u?.pathAlias || u?.nsid || '').trim() : '';
    const flickrFollowersUrl = userSlug
      ? `https://www.flickr.com/people/${encodeURIComponent(userSlug)}/contacts/rev/`
      : 'https://www.flickr.com/people/me/contacts/rev/';

    const pts = fSeries.points;
    let chartContentHtml = '';
    if (!pts.length) {
      chartContentHtml = `
        <div style="padding:28px 14px; text-align:center; color:var(--text-muted); font-size:13px;">
          ${escapeHtml(d.evolutions.followersEmpty)}
        </div>`;
    } else if (pts.length === 1) {
      const pt = pts[0];
      const cx = svgW / 2;
      const cy = padTop + plotH * 0.45;
      chartContentHtml = `
        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%; height:auto; max-height:300px; overflow:visible;">
          ${gridLines}
          <line x1="${padX}" y1="${cy}" x2="${svgW - padX}" y2="${cy}" stroke="${fColor}" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.55" />
          <g>
            <circle cx="${cx}" cy="${cy}" r="6" fill="${fColor}" stroke="${isLight ? '#fff' : '#0f172a'}" stroke-width="2.2">
              <title>${escapeHtml(pt.fullDate)} : ${fmtNum(pt.val)} followers</title>
            </circle>
            <text x="${cx}" y="${Math.max(15, cy - 12)}" text-anchor="middle" font-size="12" font-weight="700" fill="${fColor}">${fmtNum(pt.val)}</text>
            <text x="${cx}" y="${svgH - 7}" text-anchor="middle" font-size="11" fill="${labelColor}">${escapeHtml(pt.lbl)}</text>
          </g>
        </svg>
        <p style="margin:0; font-size:12px; color:var(--text-muted);">${escapeHtml(d.evolutions.followersSinglePointNote)}</p>`;
    } else {
      const vals = pts.map((p) => p.val);
      const minF = Math.min(...vals);
      const maxF = Math.max(...vals);
      const padRange = Math.max(4, Math.round((maxF - minF) * 0.25));
      const yMin = Math.max(0, minF - padRange);
      const yMax = maxF + padRange;
      const fStepX = (svgW - padX * 2) / (pts.length - 1);
      const fPts = pts.map((p, idx) => ({
        ...p,
        cx: padX + idx * fStepX,
        cy: padTop + plotH - ((p.val - yMin) / Math.max(1, yMax - yMin)) * plotH
      }));
      const fLine = fPts.map((pt) => `${pt.cx.toFixed(1)},${pt.cy.toFixed(1)}`).join(' ');
      const fArea = `${fPts[0].cx.toFixed(1)},${(padTop + plotH).toFixed(1)} ${fLine} ${fPts[fPts.length - 1].cx.toFixed(1)},${(padTop + plotH).toFixed(1)}`;
      const fDots = fPts
        .map(
          (pt) => `
          <g>
            <circle cx="${pt.cx}" cy="${pt.cy}" r="5" fill="${fColor}" stroke="${isLight ? '#fff' : '#0f172a'}" stroke-width="2">
              <title>${escapeHtml(pt.fullDate)} : ${fmtNum(pt.val)} followers</title>
            </circle>
            <text x="${pt.cx}" y="${Math.max(14, pt.cy - 11)}" text-anchor="middle" font-size="11" font-weight="700" fill="${fColor}">${fmtNum(pt.val)}</text>
            <text x="${pt.cx}" y="${svgH - 7}" text-anchor="middle" font-size="11" fill="${labelColor}">${escapeHtml(pt.lbl)}</text>
          </g>`
        )
        .join('');
      chartContentHtml = `
        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%; height:auto; max-height:310px; overflow:visible;">
          <defs>
            <linearGradient id="bfFollAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${fColor}" stop-opacity="0.34"/>
              <stop offset="100%" stop-color="${fColor}" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          ${gridLines}
          <polygon points="${fArea}" fill="url(#bfFollAreaGrad)" />
          <polyline fill="none" stroke="${fColor}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" points="${fLine}" />
          ${fDots}
        </svg>`;
    }

    const followingCnt = fMeta.following;
    const ratioStr =
      curFollowers !== null && followingCnt !== null && followingCnt > 0
        ? `${(curFollowers / followingCnt).toFixed(1)}×`
        : '—';
    const growthPctStr =
      fSeries.delta !== null && fSeries.firstVal > 0
        ? ` (${((fSeries.delta / fSeries.firstVal) * 100).toFixed(1)}%)`
        : '';
    const growthValStr =
      fSeries.delta !== null
        ? `${fSeries.delta >= 0 ? '+' : ''}${fmtNum(fSeries.delta)}${growthPctStr}`
        : '—';
    const growthColor =
      fSeries.delta !== null && fSeries.delta < 0
        ? (isLight ? '#dc2626' : '#f87171')
        : fColor;
    const growthSubStr =
      fSeries.delta !== null && fSeries.firstVal !== null && fSeries.lastVal !== null
        ? d.evolutions.followersGrowthSub(fmtNum(fSeries.firstVal), fmtNum(fSeries.lastVal))
        : d.evolutions.followersSinglePointNote;

    bodyHtml = `
      <div class="glass-panel panel-pad">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <span style="font-size:12px; font-weight:500; color:var(--text-muted);">${escapeHtml(d.evolutions.followersPanelHint)}</span>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="glass-btn glass-btn-primary" id="btn-evolutions-refresh-followers" ${state.followersLoading ? 'disabled' : ''} style="padding:6px 12px; font-size:12px;">
              ${state.followersLoading ? '⏳ …' : escapeHtml(d.evolutions.followersRefreshBtn)}
            </button>
            <a class="glass-btn" href="${escapeHtml(flickrFollowersUrl)}" target="_blank" rel="noopener noreferrer" style="padding:6px 12px; font-size:12px; text-decoration:none;">
              ${escapeHtml(d.evolutions.followersViewListBtn)}
            </a>
          </div>
        </div>

        ${chartContentHtml}

        <p style="margin:0; padding-top:10px; border-top:1px solid var(--glass-border); font-size:11.5px; line-height:1.5; color:var(--text-dim);">
          ⓘ ${d.evolutions.followersInfoNote}
        </p>
      </div>

      <div class="kpi-grid-4">
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.followersCurrentLbl)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${escapeHtml(followersCountStr)}</div>
          <div class="kpi-sub">${escapeHtml(fMeta.fetchedRel ? `${d.evolutions.followersCurrentSub} · ${fMeta.fetchedRel}` : d.evolutions.followersCurrentSub)}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.followersGrowthLbl(fSeries.usedFullFallback ? 'historique' : periodLbl))}</span></div>
          <div class="kpi-value mono" style="font-size:19px; color:${growthColor};">${escapeHtml(growthValStr)}</div>
          <div class="kpi-sub">${escapeHtml(growthSubStr)}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.followersFollowingLbl)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${followingCnt !== null ? fmtNum(followingCnt) : '—'}</div>
          <div class="kpi-sub">${escapeHtml(d.evolutions.followersFollowingSub)}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.followersRatioLbl)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${escapeHtml(ratioStr)}</div>
          <div class="kpi-sub">${escapeHtml(d.evolutions.followersRatioSub)}</div>
        </div>
      </div>`;
  } else if (!buckets.length) {
    bodyHtml = `<div class="glass-panel panel-pad"><p style="margin:0; color:var(--text-muted);">${escapeHtml(d.evolutions.empty)}</p></div>`;
  } else {
    const photoColor = isLight ? '#d97706' : '#fbbf24';
    const totals = buckets.map((b) => b.returningLikes + b.newFanLikes);
    const maxLikes = Math.max(...totals, 1) * 1.18;
    const maxPhotos = Math.max(...buckets.map((b) => b.postedPhotos), 1) * 1.25;
    const peakIdx = totals.indexOf(Math.max(...totals));
    const stepX = (svgW - padX * 2) / buckets.length;

    const barsSvg = buckets
      .map((b, idx) => {
        const total = b.returningLikes + b.newFanLikes;
        const hTotal = (total / maxLikes) * plotH;
        const hNew = (b.newFanLikes / maxLikes) * plotH;
        const w = Math.min(54, Math.max(12, stepX * 0.56));
        const x = padX + idx * stepX + (stepX - w) / 2;
        const yTotal = padTop + plotH - hTotal;
        const yNew = padTop + plotH - hNew;
        return `
          <g>
            <rect x="${x}" y="${yTotal}" width="${w}" height="${hTotal}" rx="6" fill="url(#bfBarGrad)" opacity="0.90">
              <title>${escapeHtml(b.label)} : ${fmtNum(total)} likes (${fmtNum(b.returningLikes)} habitués, ${fmtNum(b.newFanLikes)} nouveaux)</title>
            </rect>
            ${hNew > 0 ? `<rect x="${x}" y="${yNew}" width="${w}" height="${hNew}" rx="4" fill="#f472b6" opacity="0.92"><title>${escapeHtml(b.label)} : ${fmtNum(b.newFanLikes)} likes de nouveaux fans</title></rect>` : ''}
            <text x="${padX + idx * stepX + stepX / 2}" y="${svgH - 7}" text-anchor="middle" font-size="11" fill="${labelColor}">${escapeHtml(b.label)}</text>
          </g>
        `;
      })
      .join('');

    const pts = buckets.map((b, idx) => ({
      cx: padX + idx * stepX + stepX / 2,
      cy: padTop + plotH - (b.postedPhotos / maxPhotos) * plotH,
      p: b.postedPhotos,
      lbl: b.label
    }));
    const poly = pts.map((pt) => `${pt.cx.toFixed(1)},${pt.cy.toFixed(1)}`).join(' ');
    const dotsSvg = pts
      .map(
        (pt) => `
        <g>
          <circle cx="${pt.cx}" cy="${pt.cy}" r="4.8" fill="${photoColor}" stroke="${isLight ? '#fff' : '#0f172a'}" stroke-width="2">
            <title>${escapeHtml(pt.lbl)} : ${fmtNum(pt.p)} photo(s)</title>
          </circle>
          <text x="${pt.cx}" y="${Math.max(14, pt.cy - 10)}" text-anchor="middle" font-size="11" font-weight="700" fill="${photoColor}">${fmtNum(pt.p)}</text>
        </g>`
      )
      .join('');

    bodyHtml = `
      <div class="glass-panel panel-pad">
        <div style="display:flex; align-items:center; justify-content:flex-end; gap:14px; flex-wrap:wrap; font-size:11.5px; color:var(--text-muted);">
          <span style="display:inline-flex; align-items:center; gap:6px;"><span style="width:10px; height:10px; border-radius:3px; background:#38bdf8; display:inline-block;"></span>${escapeHtml(d.evolutions.legendReturning)}</span>
          <span style="display:inline-flex; align-items:center; gap:6px;"><span style="width:10px; height:10px; border-radius:3px; background:#f472b6; display:inline-block;"></span>${escapeHtml(d.evolutions.legendNew)}</span>
          <span style="display:inline-flex; align-items:center; gap:6px;"><span style="width:14px; height:3px; border-radius:2px; background:${photoColor}; display:inline-block;"></span><strong style="color:${photoColor};">${escapeHtml(d.evolutions.legendPhotos)}</strong></span>
        </div>

        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%; height:auto; max-height:320px; overflow:visible;">
          <defs>
            <linearGradient id="bfBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#38bdf8"/>
              <stop offset="100%" stop-color="#6366f1"/>
            </linearGradient>
          </defs>
          ${gridLines}
          ${barsSvg}
          <polyline fill="none" stroke="${photoColor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
          ${dotsSvg}
        </svg>

        <div style="padding-top:10px; border-top:1px solid var(--glass-border);">
          <div class="hot-bar-head" style="margin-bottom:6px;">
            <span style="font-weight:600;">${escapeHtml(d.overview.hotVsArchives)}</span>
            <span class="mono"><strong>${ov.hotPct}%</strong> / ${ov.archivePct}%</span>
          </div>
          <div class="hot-bar-track">
            <div class="hot-bar-hot" style="width:${ov.hotPct}%"></div>
            <div class="hot-bar-arch" style="width:${ov.archivePct}%"></div>
          </div>
        </div>
      </div>

      <div class="kpi-grid-4">
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.bestPeak)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${escapeHtml(buckets[peakIdx].label)} · ${fmtNum(totals[peakIdx])} ★</div>
          <div class="kpi-sub">${fmtNum(buckets[peakIdx].postedPhotos)} ${escapeHtml(d.evolutions.legendPhotos.toLowerCase())}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.avgYield)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${fmtNum(Math.round(ov.totalLikesPeriod / Math.max(ov.postedPhotos, 1)))} ★ / photo</div>
          <div class="kpi-sub">${fmtNum(ov.postedPhotos)} ${escapeHtml(d.overview.photosPosted.toLowerCase())}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.newShare)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${ov.newSharePct}%</div>
          <div class="kpi-sub">${escapeHtml(d.evolutions.newSub)}</div>
        </div>
        <div class="glass-card kpi-card">
          <div class="kpi-top"><span class="kpi-top-lbl">${escapeHtml(d.evolutions.archiveShare)}</span></div>
          <div class="kpi-value mono" style="font-size:19px;">${ov.archivePct}%</div>
          <div class="kpi-sub">${escapeHtml(d.evolutions.archiveSub)}</div>
        </div>
      </div>`;
  }

  return `
    <div class="screen-head screen-head-bar">
      ${mobile
        ? `<button type="button" class="section-title-trigger is-mobile-clickable" data-back-hub="evolutions" title="Retour aux courbes">
            <h2 class="section-title-h2">
              <span class="section-title-ico">${curEvo.ico}</span>
              <span class="section-title-txt">${escapeHtml(curEvo.title)}</span>
            </h2>
          </button>`
        : `<h2 class="section-title-h2">
            <span class="section-title-ico">${curEvo.ico}</span>
            <span class="section-title-txt">${escapeHtml(curEvo.title)}</span>
          </h2>`}
      <p class="panel-sub">${escapeHtml(curEvo.sub)}</p>
    </div>

    <div class="kpi-grid-2 recip-kpi-grid hide-mobile">
      ${evoSpecs
        .map(
          (spec) => `
        <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${sub === spec.id ? spec.ringCls : ''}" data-evosub="${spec.id}">
          <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
          <div class="kpi-value mono">${escapeHtml(spec.count)}</div>
          <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
        </button>`
        )
        .join('')}
    </div>

    ${bodyHtml}
  `;
}

function renderFans() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const q = state.fanQuery.trim().toLowerCase();
  const periodLbl = getActivePeriodLabel();

  const periodActiveCount = a.fansList.filter((f) => f.likesPeriod > 0).length;
  const top6Count = Math.min(6, periodActiveCount);
  const commentersCount = a.fansList.filter((f) => f.commentsAll > 0).length;

  const fanSpecs = [
    { id: 'top6', ico: '🏆', label: 'Top 6', title: 'Top 6', chipCls: 'chip-violet', ringCls: 'kpi-ring-violet', count: top6Count, displayCount: fmtNum(top6Count), sub: `Tes 6 soutiens les plus actifs (${periodLbl})` },
    { id: 'period', ico: '📅', label: d.fans.sortPeriod, title: d.fans.sortPeriod, chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: periodActiveCount, displayCount: fmtNum(periodActiveCount), sub: `Actifs sur ${periodLbl}` },
    { id: 'alltime', ico: '★', label: d.fans.sortAllTime, title: d.fans.sortAllTime, chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: a.fansList.length, displayCount: fmtNum(a.fansList.length), sub: 'Classement depuis le début' },
    { id: 'comments', ico: '💬', label: d.fans.sortComments, title: d.fans.sortComments, chipCls: 'chip-pink', ringCls: 'kpi-ring-pink', count: commentersCount, displayCount: fmtNum(commentersCount), sub: 'Fans qui commentent le plus' },
    { id: 'newest', ico: '✨', label: 'Derniers arrivés', title: 'Derniers arrivés', chipCls: 'chip-green', ringCls: 'kpi-ring-green', count: a.fansList.length, displayCount: fmtNum(a.fansList.length), sub: 'Tri du plus récent au plus ancien' }
  ];
  const curSpec = fanSpecs.find((x) => x.id === state.fanSort) || fanSpecs[1];
  const activeFanSort = curSpec.id;
  const ddOpen = state.openDropdown === 'fansFilter';
  const isTop6 = activeFanSort === 'top6';

  let list = a.fansList.filter((f) => {
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.real.toLowerCase().includes(q) ||
      f.topTags.some((tg) => tg.tag.toLowerCase().includes(q))
    );
  });

  if (activeFanSort === 'top6') {
    list = list.filter((f) => f.likesPeriod > 0).sort((x, y) => y.likesPeriod - x.likesPeriod || y.likesAll - x.likesAll).slice(0, 6);
  } else if (activeFanSort === 'period') {
    list.sort((x, y) => y.likesPeriod - x.likesPeriod || y.likesAll - x.likesAll);
  } else if (activeFanSort === 'alltime') {
    list.sort((x, y) => y.likesAll - x.likesAll);
  } else if (activeFanSort === 'newest') {
    list.sort((x, y) => {
      const fx = Number.isFinite(x.firstSeen) ? x.firstSeen : 0;
      const fy = Number.isFinite(y.firstSeen) ? y.firstSeen : 0;
      return fy - fx || y.likesPeriod - x.likesPeriod || y.likesAll - x.likesAll;
    });
  } else {
    list.sort((x, y) => y.commentsAll - x.commentsAll || y.likesAll - x.likesAll);
  }

  const shown = list.slice(0, 120);
  const viewMode = state.settings.fanViewMode || 'list';
  const rankColor = isTop6 ? 'var(--accent-violet, #a78bfa)' : 'var(--text-dim)';

  const renderFanItem = (f, idx) => {
    if (viewMode === 'grid') {
      return `
        <button type="button" class="glass-card glass-card-hover fan-tile-card" data-open-fan="${escapeHtml(f.nsid)}">
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="fan-tile-top">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                ${renderAvatarHtml(f)}
                <div style="min-width:0;">
                  <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
                  <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.real || formatRelDate(f.lastSeen))}</div>
                </div>
              </div>
              <span class="mono" style="font-size:11px; font-weight:700; color:${rankColor}; flex-shrink:0;">#${idx + 1}</span>
            </div>
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <span class="badge-chip ${f.following ? 'chip-green' : 'chip-cyan'}">${escapeHtml(f.following ? d.fans.mutual : d.fans.toFollow)}</span>
              ${state.fanSort === 'newest' && Number.isFinite(f.firstSeen) ? `<span class="badge-chip chip-violet">✨ ${escapeHtml(formatRelDate(f.firstSeen))}</span>` : ''}
              ${f.isBinge ? `<span class="badge-chip chip-pink">${escapeHtml(d.fans.binge)}</span>` : ''}
              ${f.isChurn ? `<span class="badge-chip chip-amber">${escapeHtml(d.fans.inactive)}</span>` : ''}
            </div>
          </div>
          <div class="fan-tile-foot">
            <span class="mono" style="font-weight:700;">
              <span title="Likes reçus sur la période (${escapeHtml(periodLbl)})">${fmtNum(f.likesPeriod)} ★</span>
              <span style="font-weight:400; color:var(--text-dim);" title="Total des likes reçus sur tout l’historique">/ ${fmtNum(f.likesAll)}</span>
            </span>
            <span class="mono" style="color:var(--text-muted);">
              <span title="Total des commentaires reçus de ${escapeHtml(f.name)}">${fmtNum(f.commentsAll)} 💬</span> · <span title="Likes « à chaud » : ${f.hotPct}% donnés dans les 48 h après publication">🔥${f.hotPct}%</span>
            </span>
          </div>
        </button>`;
    }

    if (viewMode === 'compact') {
      return `
        <button type="button" class="glass-card glass-card-hover fan-tile-card is-mini" data-open-fan="${escapeHtml(f.nsid)}">
          <div style="display:flex; align-items:center; gap:7px; min-width:0;">
            ${renderAvatarHtml(f, 'sm')}
            <div style="min-width:0; flex:1;">
              <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
            </div>
            <span class="mono" style="font-size:10px; font-weight:700; color:${rankColor}; flex-shrink:0;">#${idx + 1}</span>
          </div>
          <div class="fan-tile-foot">
            <span class="mono" style="font-weight:700;" title="${state.fanSort === 'newest' && Number.isFinite(f.firstSeen) ? `Premier like ou commentaire reçu : ${escapeHtml(formatRelDate(f.firstSeen))}` : `Likes reçus sur la période (${escapeHtml(periodLbl)}) · ${fmtNum(f.likesAll)} au total`}">${state.fanSort === 'newest' && Number.isFinite(f.firstSeen) ? `✨ ${escapeHtml(formatRelDate(f.firstSeen))}` : `${fmtNum(f.likesPeriod)} ★`}</span>
            <span style="display:inline-flex; align-items:center; gap:4px;">
              ${f.isBinge ? `<span title="Rafale détectée : ${fmtNum(f.bingeCount)} likes en ${fmtNum(f.bingeMinutes)} min">🚀</span>` : ''}
              <span style="width:7px; height:7px; border-radius:50%; background:${f.following ? '#34d399' : '#38bdf8'};" title="${escapeHtml(f.following ? 'Tu es abonné à ce compte' : 'Tu n’es pas abonné à ce compte')}"></span>
            </span>
          </div>
        </button>`;
    }

    return `
      <button type="button" class="glass-card glass-card-hover fan-row" data-open-fan="${escapeHtml(f.nsid)}">
        <div class="fan-row-left">
          <span class="fan-rank mono" style="color:${rankColor};">#${idx + 1}</span>
          ${renderAvatarHtml(f)}
          <div class="fan-meta">
            <div class="fan-name-line">
              <span>${escapeHtml(f.name)}</span>
              <span class="badge-chip ${f.following ? 'chip-green' : 'chip-cyan'}">${escapeHtml(f.following ? d.fans.mutual : d.fans.toFollow)}</span>
              ${state.fanSort === 'newest' && Number.isFinite(f.firstSeen) ? `<span class="badge-chip chip-violet">✨ ${escapeHtml(d.fans.arrivedLbl)} ${escapeHtml(formatRelDate(f.firstSeen))}</span>` : ''}
              ${f.isBinge ? `<span class="badge-chip chip-pink">${escapeHtml(d.fans.binge)}</span>` : ''}
              ${f.isChurn ? `<span class="badge-chip chip-amber">${escapeHtml(d.fans.inactive)}</span>` : ''}
            </div>
            <div class="fan-sub-line">${escapeHtml(f.real || f.nsid)} · ${escapeHtml(d.fans.since)} ${escapeHtml(formatShortMonthYear(f.firstSeen))} · ${escapeHtml(d.fans.lastLike)} : ${escapeHtml(formatRelDate(f.lastSeen))}</div>
          </div>
        </div>
        <div class="fan-row-right">
          <div>
            <div class="mono" style="font-size:14px; font-weight:700;">${fmtNum(f.likesPeriod)} ★</div>
            <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.likesAll)} total</div>
          </div>
          <div class="hide-mobile">
            <div class="mono" style="font-size:13.5px; font-weight:600;">${fmtNum(f.commentsAll)} 💬</div>
            <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.givenLikes)} →</div>
          </div>
          <div class="hide-mobile" style="width:86px;">
            <div style="display:flex; justify-content:space-between; font-size:10.5px; color:var(--text-dim); margin-bottom:3px;"><span>🔥${f.hotPct}%</span><span>📚${100 - f.hotPct}%</span></div>
            <div class="hot-bar-track" style="height:6px;"><div class="hot-bar-hot" style="width:${f.hotPct}%"></div><div class="hot-bar-arch" style="width:${100 - f.hotPct}%"></div></div>
          </div>
          <span style="color:var(--text-dim);">›</span>
        </div>
      </button>`;
  };

  const mobile = isPhoneViewport();
  if (mobile && state.mobileFansHome) {
    return renderMobileFilterHub({
      ico: '★',
      title: d.nav.fans,
      totalCount: fmtNum(a.fansList.length),
      sub: 'Choisis un classement pour afficher les fans correspondants',
      specs: fanSpecs.map((s) => ({ ...s, hubCount: s.displayCount ?? fmtNum(s.count) })),
      hubKind: 'fans'
    });
  }

  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar ${state.openSearchKey === 'fanQuery' ? 'is-search-open' : ''}" style="flex-shrink:0;">
        <div class="screen-head-top-row">
          ${mobile
            ? `<button type="button" class="section-title-trigger is-mobile-clickable screen-head-title-slot" data-back-hub="fans" title="Retour à la liste des filtres">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curSpec.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curSpec.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(shown.length)}${isTop6 ? '' : ` / ${fmtNum(a.fansList.length)}`})</span>
                </h2>
              </button>`
            : `<div class="screen-head-title-slot">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curSpec.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curSpec.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(shown.length)}${isTop6 ? '' : ` / ${fmtNum(a.fansList.length)}`})</span>
                </h2>
              </div>`}
          <div class="screen-head-actions">
            ${renderScreenSearchControl('fanQuery', d.fans.searchPlaceholder)}
          </div>
        </div>
        <p class="panel-sub">${escapeHtml(curSpec.sub)}</p>
      </div>

      <div class="kpi-grid-5 recip-kpi-grid hide-mobile">
        ${fanSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${activeFanSort === spec.id ? spec.ringCls : ''}" data-fansort="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${escapeHtml(spec.displayCount ?? fmtNum(spec.count))}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${shown.length === 0
          ? `<p style="color:var(--text-muted); font-size:13px;">${escapeHtml(d.fans.noResults)}</p>`
          : `<div class="${getFanListContainerCls()} panel-scroll-body">
              ${shown.map(renderFanItem).join('')}
            </div>`}
      </div>
    </div>
  `;
}

function resolveUserAccount(nsid) {
  if (!nsid) return null;
  const a = state.analytics;
  const fan = a?.fansMap?.get(nsid);
  const oneWay = a?.oneWayMap?.get(nsid);
  if (fan) {
    return {
      ...fan,
      isFan: true,
      isOneWay: Boolean(oneWay),
      isStaleReturn: Boolean(oneWay?.isStaleReturn),
      lastReceivedLike: fan.lastLikeReceived || oneWay?.lastReceivedLike || 0,
      lastGiven: oneWay?.lastGiven || fan.givenPhotos?.[0]?.favedate || 0
    };
  }
  if (oneWay) {
    return {
      ...oneWay,
      isFan: false,
      isOneWay: true,
      likesAll: 0,
      likesPeriod: 0,
      commentsAll: 0,
      hotPct: 0,
      firstSeen: 0,
      lastSeen: 0,
      topAlbums: [],
      topTags: [],
      likedPhotos: []
    };
  }
  const silent = a?.silentContacts?.find((c) => c.nsid === nsid);
  if (silent) {
    return {
      ...silent,
      isFan: false,
      isOneWay: false,
      likesPeriod: 0,
      commentsAll: 0,
      hotPct: 0,
      firstSeen: 0,
      topAlbums: [],
      topTags: [],
      likedPhotos: []
    };
  }
  const contact = state.dataset?.contacts?.[nsid];
  if (contact) {
    const name = contact.username || nsid;
    const real = contact.realname || '';
    return {
      nsid,
      name,
      real,
      initials: initialsForName(real || name),
      color: colorForId(nsid),
      avatarUrl: buildBuddyIconUrl(nsid, contact.iconserver, contact.iconfarm),
      profileUrl: buildProfileUrl(nsid),
      following: true,
      isPrivate: Boolean(contact.isPrivate),
      isFan: false,
      isOneWay: false,
      likesAll: 0,
      likesPeriod: 0,
      givenLikes: 0,
      givenPhotos: [],
      commentsAll: 0,
      hotPct: 0,
      firstSeen: 0,
      lastSeen: 0,
      lastGiven: 0,
      topAlbums: [],
      topTags: [],
      likedPhotos: []
    };
  }
  const feedMatch = (state.dataset?.feedPhotos || []).find((fp) => fp.owner === nsid);
  const exploreMatch = feedMatch ? null : (state.dataset?.exploreTodayPhotos || []).find((fp) => fp.owner === nsid);
  const matchedPhoto = feedMatch || exploreMatch;
  if (matchedPhoto) {
    const name = matchedPhoto.ownername || nsid;
    return {
      nsid,
      name,
      real: '',
      initials: initialsForName(name),
      color: colorForId(nsid),
      avatarUrl: Number(matchedPhoto.iconserver || 0) > 0 ? buildBuddyIconUrl(nsid, matchedPhoto.iconserver, matchedPhoto.iconfarm) : '',
      profileUrl: buildProfileUrl(nsid),
      following: Boolean(feedMatch || state.dataset?.contacts?.[nsid]),
      isPrivate: false,
      isFan: false,
      isOneWay: false,
      likesAll: 0,
      likesPeriod: 0,
      givenLikes: 0,
      givenPhotos: [],
      commentsAll: 0,
      hotPct: 0,
      firstSeen: 0,
      lastSeen: 0,
      lastGiven: 0,
      topAlbums: [],
      topTags: [],
      likedPhotos: []
    };
  }
  return null;
}

async function loadUserRecentPhotos(nsid, force = false) {
  if (!nsid) return;
  const existing = state.userRecentPhotosCache[nsid];
  if (!force && existing && (existing.loading || existing.loaded)) return;

  if (state.dataset?.isDemo) {
    const nowSec = Math.floor(Date.now() / 1000);
    const demoTitles = [
      'Lumière du matin sur la façade',
      'Brume sur le port',
      'Silhouettes en contre-jour',
      'Reflets urbains après l’averse',
      'Horizon minimaliste',
      'Détail architectural — 50mm'
    ];
    state.userRecentPhotosCache[nsid] = {
      loading: false,
      loaded: true,
      error: '',
      total: demoTitles.length,
      photos: demoTitles.map((title, idx) => ({
        photoId: `demo_recent_${nsid}_${idx}`,
        title,
        dateUpload: nowSec - (idx * 6 + 2) * 86400,
        views: 180 + idx * 73,
        countFaves: 12 + idx * 5,
        countComments: idx % 3,
        urlM: '',
        urlQ: '',
        urlPage: 'https://www.flickr.com/'
      }))
    };
    if (state.view === 'fanDetail' && state.selectedFanId === nsid) renderAll();
    return;
  }

  const apiKey = getEffectiveApiKey();
  if (!apiKey) {
    state.userRecentPhotosCache[nsid] = {
      loading: false,
      loaded: true,
      error: 'Clé API Flickr non configurée.',
      total: 0,
      photos: []
    };
    if (state.view === 'fanDetail' && state.selectedFanId === nsid) renderAll();
    return;
  }

  state.userRecentPhotosCache[nsid] = {
    loading: true,
    loaded: false,
    error: '',
    total: 0,
    photos: existing?.photos || []
  };
  if (state.view === 'fanDetail' && state.selectedFanId === nsid) renderAll();

  try {
    const res = await fetchUserRecentPublicPhotos(apiKey, nsid, { perPage: 24 });
    state.userRecentPhotosCache[nsid] = {
      loading: false,
      loaded: true,
      error: '',
      total: res.total,
      photos: res.photos
    };
  } catch (err) {
    state.userRecentPhotosCache[nsid] = {
      loading: false,
      loaded: true,
      error: err?.message || 'Impossible de charger les dernières photos publiques.',
      total: 0,
      photos: []
    };
  }
  if (state.view === 'fanDetail' && state.selectedFanId === nsid) renderAll();
}

function renderFanDetail() {
  const d = t();
  const u = resolveUserAccount(state.selectedFanId);

  if (!u) {
    state.view = state.prevBeforeFan || 'fans';
    return renderFans();
  }

  const grads = [
    'linear-gradient(135deg,#0ea5e9,#312e81)',
    'linear-gradient(135deg,#ec4899,#4c1d95)',
    'linear-gradient(135deg,#14b8a6,#0f172a)',
    'linear-gradient(135deg,#f59e0b,#7c2d12)'
  ];

  const detailRecipCat = state.fanDetailRecipCat || (u.isOneWay ? 'oneway' : null);
  const isHiddenInCat = detailRecipCat ? isRecipHidden(detailRecipCat, u.nsid) : false;
  const detailCatLabel = detailRecipCat ? (RECIP_CAT_LABELS[detailRecipCat] || detailRecipCat) : '';
  const givenPhotos = u.givenPhotos || [];
  const likedPhotos = u.likedPhotos || [];
  const givenPhotoIds = new Set(givenPhotos.map((p) => String(p.photoId)));
  const recentEntry = state.userRecentPhotosCache[u.nsid] || null;
  const recentPhotos = recentEntry?.photos || [];
  const tab = state.fanDetailTab || 'received';

  let galleryHtml = '';
  if (tab === 'given') {
    const shownGiven = givenPhotos.slice(0, 120);
    state._lastFanGivenNavIds = shownGiven.map((p) => String(p.photoId));
    galleryHtml = shownGiven.length
      ? `<div class="grid-3">
          ${shownGiven
            .map(
              (ph, i) => `
            <div class="glass-card glass-card-hover">
              <div class="photo-thumb" role="button" tabindex="0" data-open-feed-photo="${escapeHtml(ph.photoId)}" data-feed-photo-src="fanGiven" style="background:${grads[i % grads.length]};" title="Afficher la photo en grand">
                ${renderPhotoThumbImgHtml(ph)}
                <div><span class="photo-pill">❤️ ${escapeHtml(formatRelDate(ph.favedate))}</span></div>
                <div class="photo-title">${escapeHtml(ph.title)}</div>
              </div>
              <div class="photo-body" style="padding:7px 10px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:11px; color:var(--text-dim);">
                  <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">❤️ Likée ${escapeHtml(formatRelDate(ph.favedate))}</span>
                  <a class="glass-btn" href="${escapeHtml(ph.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:3px 7px; font-size:11px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>`
      : `<div class="glass-card" style="padding:18px; font-size:13px; color:var(--text-muted);">
          Tu n’as encore liké aucune photo de <strong>${escapeHtml(u.name)}</strong> (ou synchronise la réciprocité pour actualiser tes likes donnés).
        </div>`;
  } else if (tab === 'received') {
    const shownReceived = likedPhotos.slice(0, 48);
    state._lastFanReceivedNavIds = shownReceived.map((p) => String(p.photoId));
    galleryHtml = shownReceived.length
      ? `<div class="grid-3">
          ${shownReceived
            .map(
              (ph, i) => `
            <div class="glass-card glass-card-hover${ph.explore ? ' photo-card-explore' : ''}">
              <div class="photo-thumb" role="button" tabindex="0" data-open-feed-photo="${escapeHtml(ph.photoId)}" data-feed-photo-src="fanReceived" style="background:${grads[i % grads.length]};" title="Afficher la photo en grand">
                ${renderPhotoThumbImgHtml(ph)}
                <div class="photo-thumb-top" style="align-items:center;">
                  <span class="photo-pill" style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">★ ${escapeHtml(formatRelDate(ph.favedate))}</span>
                  ${renderExplorePillHtml(ph.explore)}
                </div>
                <div class="photo-title">${escapeHtml(ph.title)}</div>
              </div>
              <div class="photo-body" style="padding:7px 10px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:11px; color:var(--text-dim);">
                  <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(ph.albums?.[0] || `Likée ${formatRelDate(ph.favedate)}`)}</span>
                  <a class="glass-btn" href="${escapeHtml(ph.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:3px 7px; font-size:11px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>`
      : `<div class="glass-card" style="padding:18px; font-size:13px; color:var(--text-muted);">
          <strong>${escapeHtml(u.name)}</strong> n’a liké aucune de tes photos publiques.
        </div>`;
  } else {
    state._lastFanRecentNavIds = recentPhotos.map((p) => String(p.photoId));
    if (!recentEntry || recentEntry.loading) {
      galleryHtml = `<div class="glass-card" style="padding:22px; text-align:center; font-size:13px; color:var(--text-muted);">
        ⏳ Chargement des dernières photos publiques de <strong>${escapeHtml(u.name)}</strong>…
      </div>`;
    } else if (recentEntry.error) {
      galleryHtml = `<div class="glass-card" style="padding:18px; font-size:13px; color:var(--text-muted); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <span>⚠ ${escapeHtml(recentEntry.error)}</span>
        <button type="button" class="glass-btn" id="btn-refresh-user-recent">↻ Réessayer</button>
      </div>`;
    } else if (!recentPhotos.length) {
      galleryHtml = `<div class="glass-card" style="padding:18px; font-size:13px; color:var(--text-muted);">
        Aucune photo publique récente trouvée pour <strong>${escapeHtml(u.name)}</strong>.
      </div>`;
    } else {
      galleryHtml = `<div class="grid-3">
        ${recentPhotos
          .map((ph, i) => {
            const alreadyLiked = givenPhotoIds.has(String(ph.photoId));
            const isLiking = state.likingPhotoIds.includes(String(ph.photoId));
            return `
              <div class="glass-card glass-card-hover">
                <div class="photo-thumb" role="button" tabindex="0" data-open-feed-photo="${escapeHtml(ph.photoId)}" data-feed-photo-src="fanRecent" style="background:${grads[i % grads.length]};" title="Afficher la photo en grand">
                  ${renderPhotoThumbImgHtml(ph)}
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; flex-wrap:wrap;">
                    <span class="photo-pill">📅 ${escapeHtml(formatRelDate(ph.dateUpload))}</span>
                    <button type="button" class="feed-like-pill ${alreadyLiked ? 'is-liked' : ''}" data-toggle-like="${escapeHtml(ph.photoId)}" data-like-owner="${escapeHtml(u.nsid)}" data-like-ownername="${escapeHtml(u.name)}" data-like-title="${escapeHtml(ph.title)}" data-like-urlq="${escapeHtml(ph.urlQ || '')}" data-like-urlm="${escapeHtml(ph.urlM || '')}" ${isLiking ? 'disabled' : ''} title="${alreadyLiked ? 'Retirer le like sur Flickr' : 'Liker cette photo sur Flickr'}">${isLiking ? '⏳' : alreadyLiked ? '❤️ Likée' : '🤍 Liker'}</button>
                  </div>
                  <div class="photo-title">${escapeHtml(ph.title)}</div>
                </div>
                <div class="photo-body" style="padding:8px 11px;">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <div class="photo-metrics mono" style="font-size:11.5px;">
                      ${ph.countFaves !== null ? `<span>★ <strong>${fmtNum(ph.countFaves)}</strong></span>` : ''}
                      <span>👁 ${fmtNum(ph.views)}</span>
                      ${ph.countComments !== null ? `<span>💬 ${fmtNum(ph.countComments)}</span>` : ''}
                    </div>
                    <a class="glass-btn" href="${escapeHtml(ph.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:3px 7px; font-size:11px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
                  </div>
                </div>
              </div>`;
          })
          .join('')}
      </div>`;
    }
  }

  const subMetaParts = [escapeHtml(u.real || u.nsid)];
  if (u.firstSeen && Number.isFinite(u.firstSeen)) {
    subMetaParts.push(`${escapeHtml(d.fans.since)} <strong>${escapeHtml(formatShortMonthYear(u.firstSeen))}</strong>`);
  }
  if (u.lastSeen) {
    subMetaParts.push(`${escapeHtml(d.fans.lastLike)} : <strong>${escapeHtml(formatUnixDate(u.lastSeen))}</strong>`);
  }
  if (u.lastGiven) {
    subMetaParts.push(`Dernier like donné : <strong>${escapeHtml(formatUnixDate(u.lastGiven))}</strong>`);
  }

  return `
    <div class="panel-header screen-head-bar">
      <div style="display:flex; align-items:center; gap:8px; min-width:0;">
        <button type="button" class="glass-btn" id="btn-fan-back">← ${escapeHtml(d.back)}</button>
        <span class="show-mobile-only" style="font-size:14px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(u.name)}</span>
      </div>
      <div class="btn-row">
        ${detailRecipCat ? `<button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(u.nsid)}" data-recip-cat="${escapeHtml(detailRecipCat)}" data-recip-name="${escapeHtml(u.name)}" title="${escapeHtml(isHiddenInCat ? `Réafficher dans « ${detailCatLabel} »` : `Masquer uniquement dans « ${detailCatLabel} »`)}">${isHiddenInCat ? '👁 Réafficher' : '🙈 Masquer'}</button>` : ''}
        <a class="glass-btn" href="${escapeHtml(u.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.fans.viewOnFlickr)}</a>
      </div>
    </div>

    <div class="glass-panel panel-pad">

      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; padding-bottom:14px; border-bottom:1px solid var(--glass-border);">
        <div style="display:flex; align-items:center; gap:14px;">
          ${renderAvatarHtml(u, true)}
          <div>
            <div class="fan-name-line" style="font-size:18px;">
              <span>${escapeHtml(u.name)}</span>
              <span class="badge-chip ${u.following ? 'chip-green' : 'chip-cyan'}">${escapeHtml(u.following ? d.reciprocity.followedByYou : d.reciprocity.notFollowedByYou)}</span>
              ${u.isOneWay && !isHiddenInCat
                ? (u.isStaleReturn
                    ? `<span class="badge-chip chip-amber" title="Aucun like reçu de ${escapeHtml(u.name)} depuis plus d’un an">⏳ Dernier retour : ${escapeHtml(formatUnixDate(u.lastReceivedLike))}</span>`
                    : `<span class="badge-chip chip-red">${escapeHtml(d.reciprocity.zeroBack)}</span>`)
                : ''}
              ${isHiddenInCat ? `<span class="badge-chip chip-green">✓ Masqué (${escapeHtml(detailCatLabel)})</span>` : ''}
              ${u.isPrivate ? '<span class="badge-chip chip-amber">🔒 Privé</span>' : ''}
              ${u.isBinge ? `<span class="badge-chip chip-pink">${escapeHtml(d.fans.binge)}</span>` : ''}
            </div>
            <div style="font-size:12.5px; color:var(--text-muted); margin-top:3px;">
              ${subMetaParts.join(' · ')}
            </div>
          </div>
        </div>

        <div class="btn-row">
          <div class="glass-card" style="padding:8px 14px; text-align:center;">
            <div class="mono" style="font-size:18px; font-weight:800;">${fmtNum(u.likesAll)}</div>
            <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.fans.likesReceived)}</div>
          </div>
          <div class="glass-card" style="padding:8px 14px; text-align:center;">
            <div class="mono" style="font-size:18px; font-weight:800; color:var(--accent-pink);">${fmtNum(u.givenLikes)}</div>
            <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.fans.likesGiven)}</div>
          </div>
          ${u.isFan
            ? `<div class="glass-card" style="padding:8px 14px; text-align:center;">
                <div class="mono" style="font-size:18px; font-weight:800;">${fmtNum(u.commentsAll)}</div>
                <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.overview.comments)}</div>
              </div>
              <div class="glass-card" style="padding:8px 14px; text-align:center;">
                <div class="mono" style="font-size:18px; font-weight:800;">${u.hotPct}%</div>
                <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.fans.hotLbl)}</div>
              </div>`
            : ''}
        </div>
      </div>

      ${u.isFan && u.likesAll > 0
        ? `<div class="grid-2">
            <div class="glass-card panel-pad" style="padding:14px;">
              <div class="sidebar-section-title" style="padding:0;">${escapeHtml(d.fans.favAlbums)}</div>
              ${u.topAlbums.length
                ? u.topAlbums
                    .map(
                      (alb) => `
                  <div>
                    <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
                      <span>${escapeHtml(alb.name)}</span>
                      <span class="mono">${fmtNum(alb.count)} (${alb.pct}%)</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill" style="width:${Math.max(8, alb.pct)}%"></div></div>
                  </div>`
                    )
                    .join('')
                : `<p style="font-size:12px; color:var(--text-dim); margin:0;">—</p>`}
            </div>

            <div class="glass-card panel-pad" style="padding:14px;">
              <div class="sidebar-section-title" style="padding:0;">${escapeHtml(d.fans.favTags)}</div>
              <div style="display:flex; flex-wrap:wrap; gap:6px;">
                ${u.topTags.length ? u.topTags.map((tg) => `<span class="badge-chip chip-violet">#${escapeHtml(tg.tag)} (${tg.count})</span>`).join('') : '<span style="font-size:12px; color:var(--text-dim);">—</span>'}
              </div>
              <p style="font-size:12px; color:var(--text-muted); margin:6px 0 0;">
                <strong>${escapeHtml(u.hotPct >= 60 ? d.fans.behaviorHot : d.fans.behaviorArchive)}</strong>
              </p>
            </div>
          </div>`
        : ''}

      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="panel-header">
          <div class="seg-tabs" role="tablist" aria-label="Galeries photos de l’utilisateur">
            <button type="button" class="seg-btn ${tab === 'given' ? 'active' : ''}" data-fantab="given">
              ❤️ Photos que j’ai likées (${fmtNum(givenPhotos.length)})
            </button>
            <button type="button" class="seg-btn ${tab === 'received' ? 'active' : ''}" data-fantab="received">
              ★ Mes photos likées par ${escapeHtml(u.name)} (${fmtNum(likedPhotos.length)})
            </button>
            <button type="button" class="seg-btn ${tab === 'recent' ? 'active' : ''}" data-fantab="recent">
              📷 Ses dernières photos${recentEntry?.loaded && !recentEntry.error ? ` (${fmtNum(recentPhotos.length)}${recentEntry.total > recentPhotos.length ? ` / ${fmtNum(recentEntry.total)}` : ''})` : ''}
            </button>
          </div>
          ${tab === 'recent' && !recentEntry?.loading
            ? `<button type="button" class="glass-btn" id="btn-refresh-user-recent" style="padding:6px 10px; font-size:11.5px;">↻ Actualiser</button>`
            : ''}
        </div>
        ${galleryHtml}
      </div>
    </div>
  `;
}

function renderRetention() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  if (state.retentionSub === 'timing') state.retentionSub = 'hot';
  const sub = state.retentionSub || 'churn';
  const hotFans = a.fansList.filter((f) => f.likesPeriod > 0 && f.hotPct >= 65).sort((x, y) => y.likesPeriod - x.likesPeriod);
  const archFans = a.fansList.filter((f) => f.likesPeriod > 0 && f.hotPct < 65).sort((x, y) => y.likesPeriod - x.likesPeriod);

  const viewMode = state.settings.fanViewMode || 'list';
  let body = '';
  if (sub === 'churn') {
    body = `
      ${a.churnFans.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${a.churnFans
            .slice(0, 80)
            .map((f) => {
              if (viewMode === 'grid') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                      ${renderAvatarHtml(f)}
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
                        <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.real || f.nsid)}</div>
                      </div>
                    </div>
                    <div class="fan-tile-foot">
                      <span class="badge-chip chip-amber" title="Dernier like reçu de ${escapeHtml(f.name)}">${escapeHtml(formatRelDate(f.lastSeen))}</span>
                      <span class="mono" style="font-weight:700;" title="Total des likes reçus sur tout l’historique (0 sur la période active)">${fmtNum(f.likesAll)} ★</span>
                    </div>
                  </button>`;
              }
              if (viewMode === 'compact') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card is-mini" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                      ${renderAvatarHtml(f, 'sm')}
                      <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
                    </div>
                    <div class="fan-tile-foot">
                      <span style="color:var(--accent-amber); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="Dernier like reçu de ${escapeHtml(f.name)}">${escapeHtml(formatRelDate(f.lastSeen))}</span>
                      <span class="mono" style="font-weight:700; flex-shrink:0;" title="Total des likes reçus sur tout l’historique">${fmtNum(f.likesAll)} ★</span>
                    </div>
                  </button>`;
              }
              return `
                <button type="button" class="glass-card glass-card-hover fan-row" data-open-fan="${escapeHtml(f.nsid)}">
                  <div class="fan-row-left">
                    ${renderAvatarHtml(f)}
                    <div class="fan-meta">
                      <div class="fan-name-line"><span>${escapeHtml(f.name)}</span><span class="badge-chip chip-amber">${escapeHtml(formatRelDate(f.lastSeen))}</span></div>
                      <div class="fan-sub-line">${escapeHtml(f.real || f.nsid)} ${f.topAlbums.length ? '· ' + escapeHtml(f.topAlbums.slice(0, 2).map((x) => x.name).join(', ')) : ''}</div>
                    </div>
                  </div>
                  <div class="fan-row-right">
                    <div>
                      <div class="mono" style="font-size:14px; font-weight:700;">${fmtNum(f.likesAll)} ★</div>
                      <div style="font-size:11px; color:var(--text-dim);">0 ${escapeHtml(d.fans.sortPeriod.toLowerCase())}</div>
                    </div>
                  </div>
                </button>`;
            })
            .join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.retention.empty)}</p>`}
    `;
  } else if (sub === 'binge') {
    body = `
      ${a.bingeFans.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${a.bingeFans
            .slice(0, 60)
            .map((f) => {
              if (viewMode === 'grid') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                      ${renderAvatarHtml(f)}
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
                        <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.bingeCount)} likes / ${fmtNum(f.bingeMinutes)} min</div>
                      </div>
                    </div>
                    <div class="fan-tile-foot">
                      <span class="badge-chip chip-pink" title="Rafale détectée : ${fmtNum(f.bingeCount)} likes en ${fmtNum(f.bingeMinutes)} min">${escapeHtml(d.fans.binge)}</span>
                      <span class="mono" style="font-weight:700;" title="Total des likes reçus de ${escapeHtml(f.name)}">${fmtNum(f.likesAll)} ★</span>
                    </div>
                  </button>`;
              }
              if (viewMode === 'compact') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card is-mini" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                      ${renderAvatarHtml(f, 'sm')}
                      <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
                    </div>
                    <div class="fan-tile-foot">
                      <span style="color:var(--accent-pink);" title="Rafale : ${fmtNum(f.bingeCount)} likes donnés en ${fmtNum(f.bingeMinutes)} min">🚀 ${fmtNum(f.bingeCount)}/${fmtNum(f.bingeMinutes)}m</span>
                      <span class="mono" style="font-weight:700; flex-shrink:0;" title="Total des likes reçus de ${escapeHtml(f.name)}">${fmtNum(f.likesAll)} ★</span>
                    </div>
                  </button>`;
              }
              return `
                <button type="button" class="glass-card glass-card-hover fan-row" data-open-fan="${escapeHtml(f.nsid)}">
                  <div class="fan-row-left">
                    ${renderAvatarHtml(f)}
                    <div class="fan-meta">
                      <div class="fan-name-line"><span>${escapeHtml(f.name)}</span><span class="badge-chip chip-pink">${escapeHtml(d.fans.binge)}</span></div>
                      <div class="fan-sub-line">${fmtNum(f.bingeCount)} likes / ${fmtNum(f.bingeMinutes)} min · ${escapeHtml(formatRelDate(f.bingeDate))}</div>
                    </div>
                  </div>
                  <div class="fan-row-right">
                    <div>
                      <div class="mono" style="font-size:14px; font-weight:700;">${fmtNum(f.likesAll)} ★</div>
                      <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.fans.since)} ${escapeHtml(formatShortMonthYear(f.firstSeen))}</div>
                    </div>
                  </div>
                </button>`;
            })
            .join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.retention.empty)}</p>`}
    `;
  } else {
    const isHot = sub === 'hot';
    const timingList = (isHot ? hotFans : archFans).slice(0, 80);
    const accentColor = isHot ? 'var(--accent-amber)' : 'var(--accent-cyan)';
    const badgeCls = isHot ? 'chip-amber' : 'chip-cyan';

    body = `
      ${timingList.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${timingList
            .map((f) => {
              const pctVal = isHot ? f.hotPct : 100 - f.hotPct;
              const badgeTxt = isHot ? `🔥 ${pctVal}% à chaud` : `📚 ${pctVal}% archives`;
              const miniTxt = isHot ? `🔥 ${pctVal}%` : `📚 ${pctVal}%`;
              if (viewMode === 'grid') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                      ${renderAvatarHtml(f)}
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
                        <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.real || f.nsid)}</div>
                      </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <span class="badge-chip ${badgeCls}">${badgeTxt}</span>
                      ${renderFollowChip(f.following)}
                    </div>
                    <div class="fan-tile-foot">
                      <span class="mono" style="font-weight:700; color:${accentColor};">${fmtNum(f.likesPeriod)} ★ période</span>
                      <span class="mono" style="color:var(--text-dim);">${fmtNum(f.likesAll)} total</span>
                    </div>
                  </button>`;
              }
              if (viewMode === 'compact') {
                return `
                  <button type="button" class="glass-card glass-card-hover fan-tile-card is-mini" data-open-fan="${escapeHtml(f.nsid)}">
                    <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                      ${renderAvatarHtml(f, 'sm')}
                      <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
                    </div>
                    <div class="fan-tile-foot">
                      <span class="mono" style="font-weight:700; color:${accentColor};">${miniTxt}</span>
                      <span class="mono" style="font-weight:700; flex-shrink:0;">${fmtNum(f.likesPeriod)} ★</span>
                    </div>
                  </button>`;
              }
              return `
                <button type="button" class="glass-card glass-card-hover fan-row" data-open-fan="${escapeHtml(f.nsid)}">
                  <div class="fan-row-left">
                    ${renderAvatarHtml(f)}
                    <div class="fan-meta">
                      <div class="fan-name-line">
                        <span>${escapeHtml(f.name)}</span>
                        <span class="badge-chip ${badgeCls}">${badgeTxt}</span>
                        ${renderFollowChip(f.following)}
                      </div>
                      <div class="fan-sub-line">${escapeHtml(f.real || f.nsid)} · ${escapeHtml(d.fans.lastLike)} : ${escapeHtml(formatRelDate(f.lastSeen))}</div>
                    </div>
                  </div>
                  <div class="fan-row-right">
                    <div>
                      <div class="mono" style="font-size:14px; font-weight:700; color:${accentColor};">${pctVal}%</div>
                      <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.likesPeriod)} ★ (${fmtNum(f.likesAll)} total)</div>
                    </div>
                  </div>
                </button>`;
            })
            .join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.retention.empty)}</p>`}
    `;
  }

  const retentionSpecs = [
    { id: 'churn', ico: '⏳', label: 'Fans en baisse', title: 'Fans en baisse', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: fmtNum(a.churnFans.length), sub: 'Actifs par le passé, 0 sur la période' },
    { id: 'binge', ico: '🚀', label: 'Rafales / Binge', title: 'Rafales / Binge', chipCls: 'chip-pink', ringCls: 'kpi-ring-pink', count: fmtNum(a.bingeFans.length), sub: 'Sessions de likes en rafale' },
    { id: 'hot', ico: '🔥', label: 'À chaud', title: 'Fans à chaud', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: fmtNum(hotFans.length), sub: 'Likent tes nouvelles photos < 48 h après sortie' },
    { id: 'archives', ico: '📚', label: 'Explorateurs d’archives', title: 'Explorateurs d’archives', chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: fmtNum(archFans.length), sub: 'Parcourent tes anciens albums et font revivre ton catalogue' }
  ];
  const curRet = retentionSpecs.find((x) => x.id === sub) || retentionSpecs[0];
  const mobile = isPhoneViewport();

  if (mobile && state.mobileRetentionHome) {
    return renderMobileFilterHub({
      ico: '⚡',
      title: d.nav.retention,
      totalCount: '',
      sub: 'Choisis une analyse pour explorer la fidélité de tes fans',
      specs: retentionSpecs,
      hubKind: 'retention'
    });
  }

  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar" style="flex-shrink:0;">
        ${mobile
          ? `<button type="button" class="section-title-trigger is-mobile-clickable" data-back-hub="retention" title="Retour à la liste des filtres">
              <h2 class="section-title-h2">
                <span class="section-title-ico">${curRet.ico}</span>
                <span class="section-title-txt">${escapeHtml(curRet.title)}</span>
                <span class="section-title-cnt mono">(${escapeHtml(curRet.count)})</span>
              </h2>
            </button>`
          : `<h2 class="section-title-h2">
              <span class="section-title-ico">${curRet.ico}</span>
              <span class="section-title-txt">${escapeHtml(curRet.title)}</span>
              <span class="section-title-cnt mono">(${escapeHtml(curRet.count)})</span>
            </h2>`}
        <p class="panel-sub">${escapeHtml(curRet.sub)}</p>
      </div>

      <div class="kpi-grid-4 recip-kpi-grid hide-mobile">
        ${retentionSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${sub === spec.id ? spec.ringCls : ''}" data-retsub="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${escapeHtml(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${body}
      </div>
    </div>
  `;
}

function renderReciprocity() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  if (state.recipSub === 'top6') state.recipSub = 'oneway';
  const sub = state.recipSub || 'oneway';
  const viewMode = state.settings.fanViewMode || 'list';
  const vis = state.recipVisibility || 'active';

  const splitByVis = (cat, items) => {
    const ignored = getIgnoredRecipSet(cat);
    const active = items.filter((x) => !ignored.has(x.nsid));
    const hidden = items.filter((x) => ignored.has(x.nsid));
    const visible = vis === 'hidden' ? hidden : vis === 'all' ? items : active;
    return { all: items, active, hidden, visible };
  };

  const baseOneWayAll = a.oneWayAccounts || [];
  const scopedOneWay = state.oneWayFollowingOnly ? baseOneWayAll.filter((acc) => acc.following) : baseOneWayAll;
  const oneWayKpi = splitByVis('oneway', baseOneWayAll);
  const oneWayScoped = splitByVis('oneway', scopedOneWay);
  const unfollowedSplit = splitByVis('unfollowed', a.unfollowedFans || []);
  const mutualSplit = splitByVis('mutual', a.mutualFans || []);
  const silentSplit = splitByVis('silent', a.silentContacts || []);

  const splitByCat = {
    oneway: oneWayScoped,
    unfollowed: unfollowedSplit,
    mutual: mutualSplit,
    silent: silentSplit
  };
  const curSplit = splitByCat[sub] || oneWayScoped;

  const owq = (state.oneWayQuery || '').trim().toLowerCase();
  const matchesRecipQuery = (item) =>
    !owq || (item.name || '').toLowerCase().includes(owq) || (item.real || '').toLowerCase().includes(owq);
  const filteredOneWay = oneWayScoped.visible.filter(matchesRecipQuery);
  const filteredCurOther = curSplit.visible.filter(matchesRecipQuery);
  const visibleCount = sub === 'oneway' ? filteredOneWay.length : filteredCurOther.length;

  const recipSpecs = [
    { id: 'oneway', ico: '💔', label: 'Sens unique', title: 'Sens unique', chipCls: 'chip-red', ringCls: 'kpi-ring-red', count: oneWayKpi.active.length, hiddenCount: oneWayKpi.hidden.length, sub: d.reciprocity.tabOneWayDesc },
    { id: 'unfollowed', ico: '⇄', label: 'Fans non suivis', title: 'Fans non suivis', chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: unfollowedSplit.active.length, hiddenCount: unfollowedSplit.hidden.length, sub: d.reciprocity.tabUnfollowedDesc },
    { id: 'mutual', ico: '🤝', label: 'Mutuels actifs', title: 'Mutuels actifs', chipCls: 'chip-green', ringCls: 'kpi-ring-green', count: mutualSplit.active.length, hiddenCount: mutualSplit.hidden.length, sub: d.reciprocity.tabMutualDesc },
    { id: 'silent', ico: '🔇', label: 'Silencieux', title: 'Silencieux', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: silentSplit.active.length, hiddenCount: silentSplit.hidden.length, sub: d.reciprocity.tabSilentDesc }
  ];
  const curRecip = recipSpecs.find((x) => x.id === sub) || recipSpecs[0];
  const ddOpen = state.openDropdown === 'recipFilter';
  const mobile = isPhoneViewport();

  const visSpecs = [
    { id: 'active', ico: '👁', label: 'À surveiller', count: curSplit.active.length },
    { id: 'hidden', ico: '🙈', label: 'Masqués', count: curSplit.hidden.length },
    { id: 'all', ico: '◎', label: 'Tous', count: curSplit.all.length }
  ];
  const curVis = visSpecs.find((v) => v.id === vis) || visSpecs[0];

  const listHtml =
    sub === 'oneway'
      ? filteredOneWay.length
        ? filteredOneWay
            .slice(0, 120)
            .map((acc) => {
              const isHidden = isRecipHidden('oneway', acc.nsid);
              const toggleTitle = isHidden
                ? 'Réafficher dans « Sens unique »'
                : 'Masquer uniquement dans « Sens unique »';
              const lastGivenDate = formatUnixDate(acc.lastGiven);
              const lastRecvDate = acc.lastReceivedLike ? formatUnixDate(acc.lastReceivedLike) : '';
              const statusChipGrid = isHidden
                ? '<span class="badge-chip chip-green">✓ Masqué</span>'
                : acc.isStaleReturn
                  ? `<span class="badge-chip chip-amber" title="Dernier like reçu de ${escapeHtml(acc.name)} le ${escapeHtml(lastRecvDate)} (${fmtNum(acc.receivedLikes)} ★ passés, aucun depuis + d’1 an)">⏳ ${escapeHtml(lastRecvDate)}</span>`
                  : `<span class="badge-chip chip-red" title="Aucun like reçu de ${escapeHtml(acc.name)}">${escapeHtml(d.reciprocity.zeroBack)}</span>`;
              const statusChipList = isHidden
                ? '<span class="badge-chip chip-green">✓ Masqué</span>'
                : acc.isStaleReturn
                  ? `<span class="badge-chip chip-amber" title="Dernier like reçu de ${escapeHtml(acc.name)} le ${escapeHtml(lastRecvDate)} (${fmtNum(acc.receivedLikes)} ★ passés, aucun depuis + d’1 an)">⏳ Dernier retour : ${escapeHtml(lastRecvDate)}</span>`
                  : `<span class="badge-chip chip-red" title="Aucun like reçu de ${escapeHtml(acc.name)}">${escapeHtml(d.reciprocity.zeroBack)}</span>`;
              if (viewMode === 'grid') {
                return `
                  <div class="glass-card glass-card-hover fan-tile-card" style="${isHidden && vis === 'all' ? 'opacity:0.62;' : ''}">
                    <div style="display:flex; flex-direction:column; gap:8px; cursor:pointer;" data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway" title="Voir les photos de ${escapeHtml(acc.name)}">
                      <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                        ${renderAvatarHtml(acc)}
                        <div style="min-width:0; flex:1;">
                          <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(acc.name)}</div>
                          <div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="Ton dernier like donné le ${escapeHtml(lastGivenDate)}">${acc.real ? `${escapeHtml(acc.real)} · ` : ''}❤️ ${escapeHtml(lastGivenDate)}</div>
                        </div>
                      </div>
                      <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${statusChipGrid}
                        ${renderFollowChip(acc.following)}
                        ${acc.isPrivate ? '<span class="badge-chip chip-amber">🔒 Privé</span>' : ''}
                      </div>
                    </div>
                    <div class="fan-tile-foot">
                      <span class="mono" style="font-weight:700; color:var(--accent-pink); cursor:pointer;" data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway" title="Photos de ${escapeHtml(acc.name)} que tu as likées (dernier like donné le ${escapeHtml(lastGivenDate)})">${escapeHtml(d.reciprocity.givenLbl(fmtNum(acc.givenLikes)))}</span>
                      <div style="display:inline-flex; align-items:center; gap:4px;">
                        <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(acc.nsid)}" data-recip-cat="oneway" data-recip-name="${escapeHtml(acc.name)}" style="padding:4px 7px; font-size:11px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁' : '🙈'}</button>
                        <a class="glass-btn" href="${escapeHtml(acc.profileUrl)}" target="_blank" rel="noopener noreferrer" style="padding:4px 8px; font-size:11px;" title="${escapeHtml(d.reciprocity.profileLink)}">↗</a>
                      </div>
                    </div>
                  </div>`;
              }
              if (viewMode === 'compact') {
                return `
                  <div class="glass-card glass-card-hover fan-tile-card is-mini" style="${isHidden && vis === 'all' ? 'opacity:0.62;' : ''}">
                    <div style="display:flex; align-items:center; gap:7px; min-width:0; cursor:pointer;" data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway" title="${escapeHtml(acc.name)} · Ton dernier like : ${escapeHtml(lastGivenDate)}${acc.isStaleReturn ? ` · Dernier retour : ${escapeHtml(lastRecvDate)}` : ' · 0 retour'}">
                      ${renderAvatarHtml(acc, 'sm')}
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(acc.name)}</div>
                        <div style="font-size:10px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">❤️ ${escapeHtml(lastGivenDate)}${acc.isStaleReturn ? ` · ⏳ ${escapeHtml(formatShortMonthYear(acc.lastReceivedLike))}` : ''}</div>
                      </div>
                    </div>
                    <div class="fan-tile-foot">
                      <span style="display:inline-flex; align-items:center; gap:5px; min-width:0; cursor:pointer;" data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway">
                        <span class="mono" style="font-weight:700; color:var(--accent-pink);" title="${fmtNum(acc.givenLikes)} photos likées (dernier le ${escapeHtml(lastGivenDate)})${acc.isStaleReturn ? ` · dernier retour : ${escapeHtml(lastRecvDate)}` : ' · 0 retour'}">${fmtNum(acc.givenLikes)} ★</span>
                        ${renderFollowChip(acc.following, true)}
                      </span>
                      <div style="display:inline-flex; align-items:center; gap:3px;">
                        <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(acc.nsid)}" data-recip-cat="oneway" data-recip-name="${escapeHtml(acc.name)}" style="padding:2px 6px; font-size:10px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁' : '🙈'}</button>
                        <a class="glass-btn" href="${escapeHtml(acc.profileUrl)}" target="_blank" rel="noopener noreferrer" style="padding:2px 6px; font-size:10px;" title="${escapeHtml(d.reciprocity.profileLink)}">↗</a>
                      </div>
                    </div>
                  </div>`;
              }
              return `
                <div class="glass-card glass-card-hover fan-row" style="${isHidden && vis === 'all' ? 'opacity:0.65;' : ''}">
                  <div class="fan-row-left" data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway" style="cursor:pointer;" title="Voir les photos de ${escapeHtml(acc.name)}">
                    ${renderAvatarHtml(acc)}
                    <div class="fan-meta">
                      <div class="fan-name-line">
                        <span>${escapeHtml(acc.name)}</span>
                        ${statusChipList}
                        ${renderFollowChip(acc.following)}
                        ${acc.isPrivate ? '<span class="badge-chip chip-amber">🔒 Privé</span>' : ''}
                      </div>
                      <div class="fan-sub-line">${escapeHtml(acc.real || acc.nsid)} · Ton dernier like : <strong>${escapeHtml(lastGivenDate)}</strong></div>
                    </div>
                  </div>
                  <div class="fan-row-right">
                    <div data-open-fan="${escapeHtml(acc.nsid)}" data-open-fantab="given" data-open-recipcat="oneway" style="cursor:pointer;" title="Voir les photos likées">
                      <div class="mono" style="font-size:14px; font-weight:700; color:var(--accent-pink);">${escapeHtml(d.reciprocity.givenLbl(fmtNum(acc.givenLikes)))}</div>
                      <div style="font-size:11px; color:var(--text-dim);">${acc.isStaleReturn ? `${fmtNum(acc.receivedLikes)} ★ · dernier ${escapeHtml(lastRecvDate)}` : escapeHtml(d.reciprocity.zeroBack)}</div>
                    </div>
                    <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(acc.nsid)}" data-recip-cat="oneway" data-recip-name="${escapeHtml(acc.name)}" style="padding:6px 10px; font-size:11.5px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁 Réafficher' : '🙈 Masquer'}</button>
                    <a class="glass-btn" href="${escapeHtml(acc.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.reciprocity.profileLink)}</a>
                  </div>
                </div>`;
            })
            .join('')
        : `<p style="font-size:13px; color:var(--text-muted);">${
            vis === 'hidden'
              ? 'Aucun compte masqué dans « Sens unique » pour le moment.'
              : vis === 'active' && oneWayScoped.hidden.length > 0 && !owq
                ? 'Tous les comptes de « Sens unique » sont masqués.'
                : escapeHtml(d.reciprocity.empty)
          }</p>`
      : (() => {
          const src = filteredCurOther;
          if (!src.length) {
            return `<p style="font-size:13px; color:var(--text-muted);">${
              vis === 'hidden' && !owq
                ? `Aucun compte masqué dans « ${escapeHtml(curRecip.label)} » pour le moment.`
                : vis === 'active' && curSplit.hidden.length > 0 && !owq
                  ? `Tous les comptes de « ${escapeHtml(curRecip.label)} » sont masqués.`
                  : escapeHtml(d.reciprocity.empty)
            }</p>`;
          }
          return src
            .slice(0, 100)
            .map((f) => {
              const isHidden = isRecipHidden(sub, f.nsid);
              const toggleTitle = isHidden
                ? `Réafficher dans « ${curRecip.label} »`
                : `Masquer uniquement dans « ${curRecip.label} »`;
              if (viewMode === 'grid') {
                return `
                  <div class="glass-card glass-card-hover fan-tile-card" style="${isHidden && vis === 'all' ? 'opacity:0.62;' : ''}">
                    <div style="display:flex; flex-direction:column; gap:8px; cursor:pointer;" data-open-fan="${escapeHtml(f.nsid)}" data-open-recipcat="${escapeHtml(sub)}" title="Voir la fiche et les photos de ${escapeHtml(f.name)}">
                      <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                        ${renderAvatarHtml(f)}
                        <div style="min-width:0; flex:1;">
                          <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
                          <div style="font-size:11px; color:var(--text-dim);">${escapeHtml(formatRelDate(f.lastSeen || f.lastGiven))}</div>
                        </div>
                      </div>
                      <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        ${isHidden ? '<span class="badge-chip chip-green">✓ Masqué</span>' : ''}
                        ${renderFollowChip(f.following)}
                        ${f.isPrivate ? '<span class="badge-chip chip-amber">🔒 Privé</span>' : ''}
                      </div>
                    </div>
                    <div class="fan-tile-foot">
                      <span class="mono" style="font-weight:700; cursor:pointer;" data-open-fan="${escapeHtml(f.nsid)}" data-open-recipcat="${escapeHtml(sub)}">
                        <span title="Total des likes reçus de ${escapeHtml(f.name)}">${fmtNum(f.likesAll)} ★</span>
                        <span style="font-weight:400; color:var(--text-dim);" title="Photos de ${escapeHtml(f.name)} que tu as likées">/ ${fmtNum(f.givenLikes)} →</span>
                      </span>
                      <div style="display:inline-flex; align-items:center; gap:4px;">
                        <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(f.nsid)}" data-recip-cat="${escapeHtml(sub)}" data-recip-name="${escapeHtml(f.name)}" style="padding:4px 7px; font-size:11px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁' : '🙈'}</button>
                        <a class="glass-btn" href="${escapeHtml(f.profileUrl)}" target="_blank" rel="noopener noreferrer" style="padding:4px 8px; font-size:11px;" title="${escapeHtml(d.reciprocity.profileLink)}">↗</a>
                      </div>
                    </div>
                  </div>`;
              }
              if (viewMode === 'compact') {
                return `
                  <div class="glass-card glass-card-hover fan-tile-card is-mini" style="${isHidden && vis === 'all' ? 'opacity:0.62;' : ''}">
                    <div style="display:flex; align-items:center; gap:7px; min-width:0; cursor:pointer;" data-open-fan="${escapeHtml(f.nsid)}" data-open-recipcat="${escapeHtml(sub)}" title="Voir la fiche et les photos de ${escapeHtml(f.name)}">
                      ${renderAvatarHtml(f, 'sm')}
                      <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">${escapeHtml(f.name)}</div>
                    </div>
                    <div class="fan-tile-foot">
                      <span style="display:inline-flex; align-items:center; gap:5px; min-width:0; cursor:pointer;" data-open-fan="${escapeHtml(f.nsid)}" data-open-recipcat="${escapeHtml(sub)}">
                        <span class="mono" style="font-weight:700;" title="Total des likes reçus de ${escapeHtml(f.name)} (${fmtNum(f.givenLikes)} donnés)">${fmtNum(f.likesAll)} ★</span>
                        ${renderFollowChip(f.following, true)}
                      </span>
                      <div style="display:inline-flex; align-items:center; gap:3px;">
                        <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(f.nsid)}" data-recip-cat="${escapeHtml(sub)}" data-recip-name="${escapeHtml(f.name)}" style="padding:2px 6px; font-size:10px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁' : '🙈'}</button>
                        <a class="glass-btn" href="${escapeHtml(f.profileUrl)}" target="_blank" rel="noopener noreferrer" style="padding:2px 6px; font-size:10px;" title="${escapeHtml(d.reciprocity.profileLink)}">↗</a>
                      </div>
                    </div>
                  </div>`;
              }
              return `
                <div class="glass-card glass-card-hover fan-row" style="${isHidden && vis === 'all' ? 'opacity:0.65;' : ''}">
                  <div class="fan-row-left" data-open-fan="${escapeHtml(f.nsid)}" data-open-recipcat="${escapeHtml(sub)}" style="cursor:pointer;" title="Voir la fiche et les photos de ${escapeHtml(f.name)}">
                    ${renderAvatarHtml(f)}
                    <div class="fan-meta">
                      <div class="fan-name-line">
                        <span>${escapeHtml(f.name)}</span>
                        ${isHidden ? '<span class="badge-chip chip-green">✓ Masqué</span>' : ''}
                        ${renderFollowChip(f.following)}
                        ${f.isPrivate ? '<span class="badge-chip chip-amber">🔒 Privé</span>' : ''}
                      </div>
                      <div class="fan-sub-line">${escapeHtml(d.fans.likesReceived)} : <strong>${fmtNum(f.likesAll)} ★</strong> · ${escapeHtml(d.fans.likesGiven)} : <strong>${fmtNum(f.givenLikes)} ★</strong> · ${escapeHtml(formatRelDate(f.lastSeen || f.lastGiven))}</div>
                    </div>
                  </div>
                  <div class="fan-row-right">
                    <button type="button" class="glass-btn" data-toggle-ignore-recip="${escapeHtml(f.nsid)}" data-recip-cat="${escapeHtml(sub)}" data-recip-name="${escapeHtml(f.name)}" style="padding:6px 10px; font-size:11.5px;" title="${escapeHtml(toggleTitle)}">${isHidden ? '👁 Réafficher' : '🙈 Masquer'}</button>
                    <a class="glass-btn" href="${escapeHtml(f.profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.reciprocity.profileLink)}</a>
                  </div>
                </div>
              `;
            })
            .join('');
        })();

  if (mobile && state.mobileRecipHome) {
    return renderMobileFilterHub({
      ico: '⇄',
      title: d.nav.reciprocity,
      totalCount: '',
      sub: 'Choisis une catégorie pour explorer tes échanges',
      specs: recipSpecs.map((s) => ({ ...s, hubCount: fmtNum(s.count) })),
      hubKind: 'reciprocity'
    });
  }

  return `
    <div class="recip-view-layout">
      <!-- Single Out-of-Frame Title Line (Mobile: click picto/title to return to filter hub; Right: visibility pill & search picto) -->
      <div class="section-dd-wrap screen-head-bar ${state.openSearchKey === 'oneWayQuery' ? 'is-search-open' : ''}" style="flex-shrink:0;">
        <div class="screen-head-top-row">
          ${mobile
            ? `<button type="button" class="section-title-trigger is-mobile-clickable screen-head-title-slot" data-back-hub="reciprocity" title="Retour à la liste des filtres">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curRecip.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curRecip.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(visibleCount)})</span>
                </h2>
              </button>`
            : `<div class="screen-head-title-slot">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curRecip.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curRecip.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(visibleCount)})</span>
                </h2>
              </div>`}
          <div class="screen-head-actions">
            <button type="button" class="section-vis-pill screen-head-extra-action" data-sec-dd="recipFilter" aria-expanded="${ddOpen}" title="Filtrer (À surveiller / Masqués / Tous)">
              <span>${curVis.ico} ${escapeHtml(curVis.label)}</span>
              <span aria-hidden="true">${ddOpen ? '▴' : '▾'}</span>
            </button>
            ${renderScreenSearchControl('oneWayQuery', 'Filtrer un compte…')}
          </div>
        </div>
        <p class="panel-sub">${escapeHtml(curRecip.sub)}</p>

        ${ddOpen
          ? `<div class="section-dd-menu dd-align-right" data-dd-stop="1">
              <div class="section-dd-heading">Visibilité (${escapeHtml(curRecip.label)})</div>
              ${visSpecs
                .map(
                  (v) => `
                <button type="button" class="section-dd-item ${vis === v.id ? 'active' : ''}" data-recipvis-dd="${v.id}">
                  <span class="section-dd-left">
                    <span class="section-dd-ico">${v.ico}</span>
                    <span class="section-dd-lbl">${escapeHtml(v.label)}</span>
                  </span>
                  <span class="section-dd-right">
                    <span class="section-dd-cnt mono">${fmtNum(v.count)}</span>
                    <span class="section-dd-chk">${vis === v.id ? '✓' : ''}</span>
                  </span>
                </button>`
                )
                .join('')}
            </div>`
          : ''}
      </div>

      <!-- Desktop: 4 Reciprocity Category KPI Switchers -->
      <div class="kpi-grid-4 recip-kpi-grid hide-mobile">
        ${recipSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${sub === spec.id ? spec.ringCls : ''}" data-recipsub="${spec.id}">
            <div class="kpi-top">
              <span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span>
              ${spec.hiddenCount ? `<span class="badge-chip chip-green mono" title="${fmtNum(spec.hiddenCount)} compte(s) masqué(s) dans « ${escapeHtml(spec.label)} »">🙈 ${fmtNum(spec.hiddenCount)}</span>` : ''}
            </div>
            <div class="kpi-value mono">${fmtNum(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${sub === 'oneway'
          ? `<div class="mobile-action-row" style="flex-shrink:0;">
              <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                <button type="button" id="btn-oneway-following-only" class="glass-btn ${state.oneWayFollowingOnly ? 'active-ring' : ''}" style="padding:6px 10px; font-size:11.5px; ${state.oneWayFollowingOnly ? 'border-color:#a78bfa;' : ''}">
                  ${state.oneWayFollowingOnly ? '✓ ' : ''}👤 Suivis uniquement
                </button>
              </div>
              <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                <button type="button" class="glass-btn glass-btn-primary" data-sync-quick="contacts" ${state.syncing ? 'disabled' : ''} style="padding:6px 11px; font-size:11.5px;" title="Actualiser uniquement ta liste d’abonnements (~1 s)">${state.syncing ? '⏳ Synchro…' : '↻ Actualiser les abonnements'}</button>
              </div>
            </div>`
          : `<div class="panel-header" style="flex-shrink:0;">
              <div style="font-size:12px; color:var(--text-dim);">${escapeHtml(d.reciprocity.sourceHint)} · <strong>🙈</strong> masque uniquement dans « ${escapeHtml(curRecip.label)} ».</div>
              <div class="btn-row">
                <button type="button" class="glass-btn glass-btn-primary" data-sync-quick="contacts" ${state.syncing ? 'disabled' : ''} style="padding:6px 11px; font-size:11.5px;" title="Actualiser uniquement ta liste d’abonnements (~1 s)">${state.syncing ? '⏳ Synchro…' : '↻ Actualiser les abonnements'}</button>
              </div>
            </div>`}

        <div class="${getFanListContainerCls()} panel-scroll-body">${listHtml}</div>
      </div>
    </div>
  `;
}

function renderPhotos() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const q = state.photoQuery.trim().toLowerCase();
  const grads = [
    'linear-gradient(135deg,#0ea5e9,#312e81)',
    'linear-gradient(135deg,#ec4899,#4c1d95)',
    'linear-gradient(135deg,#14b8a6,#0f172a)',
    'linear-gradient(135deg,#64748b,#0f172a)',
    'linear-gradient(135deg,#f59e0b,#7c2d12)'
  ];

  const matchesQuery = (p) => {
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.albums.some((alb) => alb.toLowerCase().includes(q)) ||
      (p.tags || []).some((tg) => tg.toLowerCase().includes(q)) ||
      (Boolean(p.explore) && ('explore'.includes(q) || (p.explore.date || '').includes(q)))
    );
  };

  const allMatching = a.photosList.filter(matchesQuery);
  const periodMatching = allMatching.filter((p) => p.likesPeriod > 0 || p.commentsPeriod > 0 || a.bounds.isAll);
  const periodLikedPhotos = allMatching.filter((p) => p.likesPeriod > 0);
  const exploreAll = allMatching.filter((p) => Boolean(p.explore));
  const exploreInPeriod = periodMatching.filter((p) => Boolean(p.explore));

  const periodLbl = getActivePeriodLabel();
  const totalLikes = periodMatching.reduce((s, p) => s + p.likesPeriod, 0);
  const periodLikesTotal = periodLikedPhotos.reduce((s, p) => s + p.likesPeriod, 0);
  const totalViews = periodMatching.reduce((s, p) => s + (p.views || 0), 0);
  const totalLikesAll = periodMatching.reduce((s, p) => s + (p.likesAll || 0), 0);
  const avgRatio = totalViews > 0 ? ((totalLikesAll / totalViews) * 100).toFixed(1) : '0.0';
  const totalNewFans = periodMatching.reduce((s, p) => s + (p.newFansCount || 0), 0);
  const totalComments = periodMatching.reduce((s, p) => s + (p.commentsPeriod || 0), 0);

  const photoSpecs = [
    { id: 'recent', ico: '🕒', label: 'Récentes', title: 'Plus récentes', chipCls: 'chip-green', ringCls: 'kpi-ring-green', count: fmtNum(allMatching.length), sub: 'Triées par date de publication' },
    { id: 'period', ico: '📅', label: 'Période', title: 'Likées sur la période', chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: fmtNum(periodLikedPhotos.length), sub: `${fmtNum(periodLikesTotal)} ★ sur ${periodLbl}` },
    { id: 'likes', ico: '★', label: 'Likes', title: 'Plus likées', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: fmtNum(totalLikes), sub: 'Triées par nombre de likes' },
    { id: 'ratio', ico: '%', label: 'Engagement', title: 'Engagement', chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: `${avgRatio}%`, sub: 'Meilleur ratio Likes / Vues' },
    { id: 'magnets', ico: '🧲', label: 'Nouveaux fans', title: 'Nouveaux fans', chipCls: 'chip-pink', ringCls: 'kpi-ring-pink', count: `+${fmtNum(totalNewFans)}`, sub: 'Photos aimants à nouveaux fans' },
    { id: 'comments', ico: '💬', label: 'Commentaires', title: 'Commentaires', chipCls: 'chip-violet', ringCls: 'kpi-ring-violet', count: fmtNum(totalComments), sub: 'Photos les plus commentées' },
    { id: 'explore', ico: '✨', label: 'Explore', title: 'Flickr Explore', chipCls: 'chip-amber', ringCls: 'kpi-ring-amber', count: fmtNum(exploreAll.length), sub: 'Sélectionnées sur Flickr Explore' }
  ];
  const curPhoto = photoSpecs.find((x) => x.id === state.photoSort) || photoSpecs[0];
  const isExploreTab = state.photoSort === 'explore';
  const isRecentTab = state.photoSort === 'recent';
  const isPeriodTab = state.photoSort === 'period';
  const mobile = isPhoneViewport();
  const viewMode = state.settings.fanViewMode || 'grid';

  // Mobile intermediate filter hub screen (replaces dropdown)
  if (mobile && state.mobilePhotoHome) {
    return `
      <div class="recip-view-layout">
        <div class="screen-head-bar" style="flex-shrink:0;">
          <h2 class="section-title-h2">
            <span class="section-title-ico">🖼</span>
            <span class="section-title-txt">${escapeHtml(d.nav.photos)}</span>
            <span class="section-title-cnt mono">(${fmtNum(allMatching.length)})</span>
          </h2>
          <p class="panel-sub">Choisis un filtre pour afficher les photos correspondantes</p>
        </div>

        <div class="mobile-filter-hub-list">
          ${photoSpecs
            .map(
              (spec) => `
            <button type="button" class="glass-card glass-card-hover mobile-filter-hub-card" data-photo-hub-pick="${spec.id}">
              <div class="mobile-filter-hub-left">
                <span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.title)}</span>
                <span class="mobile-filter-hub-sub">${escapeHtml(spec.sub)}</span>
              </div>
              <div class="mobile-filter-hub-right">
                <span class="mobile-filter-hub-cnt mono">${escapeHtml(spec.count)}</span>
                <span class="mobile-filter-hub-chev" aria-hidden="true">›</span>
              </div>
            </button>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  let list = isExploreTab ? [...exploreAll] : isRecentTab ? [...allMatching] : isPeriodTab ? [...periodLikedPhotos] : [...periodMatching];
  if (isRecentTab || isExploreTab) list.sort((x, y) => Number(y.dateUpload || 0) - Number(x.dateUpload || 0) || y.likesAll - x.likesAll);
  else if (isPeriodTab || state.photoSort === 'likes') list.sort((x, y) => y.likesPeriod - x.likesPeriod || y.likesAll - x.likesAll);
  else if (state.photoSort === 'ratio') list.sort((x, y) => (y.likesAll / Math.max(y.views, 1)) - (x.likesAll / Math.max(x.views, 1)));
  else if (state.photoSort === 'magnets') list.sort((x, y) => y.newFansCount - x.newFansCount || y.likesPeriod - x.likesPeriod || y.likesAll - x.likesAll);
  else list.sort((x, y) => y.commentsPeriod - x.commentsPeriod || y.commentsAll - x.commentsAll);

  const shown = list.slice(0, isExploreTab || isRecentTab || isPeriodTab ? 200 : 48);
  const listContainerCls = viewMode === 'grid' ? 'photo-stats-grid' : viewMode === 'compact' ? 'photo-grid-compact' : 'photo-list';

  const renderPhotoCard = (p, idx) => {
    const ratio = p.views > 0 ? ((p.likesAll / p.views) * 100).toFixed(1) : '—';
    const hotPct = p.likesAll > 0 ? Math.round((p.hotLikes / p.likesAll) * 100) : 0;
    const uploadDateLbl = p.dateUpload ? formatUnixDate(p.dateUpload) : '';
    const pools = Array.isArray(state.photoPoolsCache?.[p.id])
      ? state.photoPoolsCache[p.id]
      : Array.isArray(state.dataset?.photoPools?.[p.id])
        ? state.dataset.photoPools[p.id]
        : null;
    const groupsCount = pools !== null ? pools.length : null;
    const groupsTip =
      groupsCount !== null
        ? `Présente dans ${fmtNum(groupsCount)} groupe${groupsCount > 1 ? 's' : ''} Flickr`
        : 'Nombre de groupes Flickr en cours de chargement…';
    const likesSame = p.likesPeriod === p.likesAll;
    const likesTip = likesSame
      ? `Favoris : ${fmtNum(p.likesAll)} au total (tous reçus sur ${periodLbl})`
      : `Favoris : ${fmtNum(p.likesAll)} au total · ${fmtNum(p.likesPeriod)} sur la période (${periodLbl})`;
    const viewsTip = `Vues totales sur Flickr : ${fmtNum(p.views)}`;
    const commTip = `Commentaires : ${fmtNum(p.commentsAll)} au total`;
    const newFansTip = `Nouveaux fans découverts grâce à cette photo (+${fmtNum(p.newFansCount)})`;
    const hotTip = `Part de favoris reçus « à chaud » (< 48 h après publication) : ${hotPct}%`;
    const engTip = `Taux d’engagement : ${ratio}% (favoris / vues)`;
    const openPhotoAttrs = `role="button" tabindex="0" data-open-feed-photo="${escapeHtml(p.id)}" data-feed-photo-src="photos" title="Afficher la photo en grand"`;

    if (viewMode === 'compact') {
      return `
        <div class="glass-card glass-card-hover${p.explore ? ' photo-card-explore' : ''}">
          <div class="photo-thumb photo-thumb-compact" ${openPhotoAttrs} style="background:${grads[idx % grads.length]};">
            ${renderPhotoThumbImgHtml(p)}
            <div class="photo-thumb-top" style="gap:4px;">
              ${isRecentTab && uploadDateLbl
                ? `<span class="photo-pill" style="font-size:9.5px; padding:1px 6px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="Publiée le ${escapeHtml(uploadDateLbl)}">📅 ${escapeHtml(uploadDateLbl)}</span>`
                : '<span></span>'}
              ${p.explore
                ? `<span class="photo-pill photo-pill-explore" style="font-size:9.5px; padding:1px 6px;" title="Publiée sur Flickr Explore${p.explore.date ? ` le ${escapeHtml(formatDateFR(p.explore.date))}` : ''}${p.explore.rank ? ` (#${p.explore.rank})` : ''}">✨${p.explore.rank ? ` #${p.explore.rank}` : ''}</span>`
                : ''}
            </div>
            <div class="photo-title" style="font-size:12px;">${escapeHtml(p.title)}</div>
          </div>
          <div style="padding:6px 9px; display:flex; align-items:center; justify-content:space-between; gap:5px; font-size:11px;" class="mono">
            <span title="${escapeHtml(likesTip)}">★ <strong>${fmtNum(p.likesAll)}</strong>${likesSame ? '' : ` <span style="color:var(--text-dim);">(${fmtNum(p.likesPeriod)})</span>`}</span>
            <span style="color:var(--text-dim);" title="${escapeHtml(commTip)}">💬 ${fmtNum(p.commentsAll)}</span>
            <span style="color:var(--text-dim);" title="${escapeHtml(groupsTip)}">👥 ${groupsCount !== null ? fmtNum(groupsCount) : '—'}</span>
            <span style="color:var(--accent-pink);" title="${escapeHtml(newFansTip)}">+${fmtNum(p.newFansCount)}</span>
            <span style="display:inline-flex; align-items:center; gap:4px;">
              <button type="button" class="glass-btn" data-pub-from-photo="${escapeHtml(p.id)}" style="padding:2px 6px; font-size:10.5px; font-family:inherit;" title="Publier cette photo dans tes groupes">🚀</button>
              <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:2px 6px; font-size:10.5px; font-family:inherit;" title="Voir sur Flickr">↗</a>
            </span>
          </div>
        </div>`;
    }

    if (viewMode === 'list') {
      return `
        <div class="glass-card glass-card-hover photo-list-row${p.explore ? ' photo-card-explore' : ''}">
          <div style="display:flex; align-items:center; gap:11px; min-width:0; flex:1;">
            <div class="photo-list-thumb" ${openPhotoAttrs} style="background:${grads[idx % grads.length]};">
              ${renderPhotoThumbImgHtml(p)}
            </div>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <button type="button" ${openPhotoAttrs} style="background:none; border:none; padding:0; text-align:left; font:inherit; font-size:13.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:inherit; max-width:100%;">${escapeHtml(p.title)}</button>
                ${renderExplorePillHtml(p.explore)}
              </div>
              <div style="font-size:11.5px; color:var(--text-dim); margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                ${[
                  p.albums[0] ? `<span title="Album : ${escapeHtml(p.albums[0])}">${escapeHtml(p.albums[0])}</span>` : '',
                  uploadDateLbl ? `<span title="Publiée le ${escapeHtml(uploadDateLbl)}">📅 ${escapeHtml(uploadDateLbl)}</span>` : '',
                  `<span title="${escapeHtml(hotTip)}">${escapeHtml(d.photos.hotPct(hotPct))}</span>`
                ].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
          <div style="display:inline-flex; align-items:center; gap:10px; flex-shrink:0;">
            <div class="photo-list-stats mono">
              <div>
                <div style="font-weight:700;" title="${escapeHtml(likesTip)}">★ ${fmtNum(p.likesAll)}${likesSame ? '' : ` <span style="font-weight:400; font-size:10.5px; color:var(--text-dim);">(${fmtNum(p.likesPeriod)})</span>`}</div>
                <div style="font-size:10.5px; color:var(--text-dim);" title="${escapeHtml(engTip)}">${ratio}% eng.</div>
              </div>
              <div class="hide-mobile">
                <div title="${escapeHtml(viewsTip)}">👁 ${fmtNum(p.views)}</div>
                <div style="font-size:10.5px; color:var(--text-dim);"><span title="${escapeHtml(commTip)}">💬 ${fmtNum(p.commentsAll)}</span> · <span title="${escapeHtml(groupsTip)}">👥 ${groupsCount !== null ? fmtNum(groupsCount) : '—'}</span> · <span title="${escapeHtml(newFansTip)}">🧲 +${fmtNum(p.newFansCount)}</span></div>
              </div>
            </div>
            <button type="button" class="glass-btn" data-pub-from-photo="${escapeHtml(p.id)}" style="padding:5px 9px; font-size:11.5px;" title="Publier cette photo dans tes groupes">🚀</button>
            <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:5px 9px; font-size:11.5px;" title="Voir sur Flickr">↗</a>
          </div>
        </div>`;
    }

    return `
      <div class="glass-card glass-card-hover${p.explore ? ' photo-card-explore' : ''}">
        <div class="photo-thumb" ${openPhotoAttrs} style="background:${grads[idx % grads.length]};">
          ${renderPhotoThumbImgHtml(p)}
          <div class="photo-thumb-top" style="justify-content:flex-end;">
            ${renderExplorePillHtml(p.explore)}
          </div>
          <div class="photo-title" title="${escapeHtml(p.title)}">${escapeHtml(p.title)}</div>
        </div>
        <div class="photo-body">
          <div class="photo-metrics-3x2 mono">
            <div class="photo-metrics-3x2-col">
              <span title="${escapeHtml(likesTip)}"><span class="pmv-ico">★</span><span><strong>${fmtNum(p.likesAll)}</strong>${likesSame ? '' : ` <span style="color:var(--text-dim);">(${fmtNum(p.likesPeriod)})</span>`}</span></span>
              <span title="${escapeHtml(viewsTip)}"><span class="pmv-ico">👁</span><span>${fmtNum(p.views)}</span></span>
            </div>
            <div class="photo-metrics-3x2-col">
              <span title="${escapeHtml(commTip)}"><span class="pmv-ico">💬</span><span>${fmtNum(p.commentsAll)}</span></span>
              <span title="${escapeHtml(groupsTip)}"><span class="pmv-ico">👥</span><span>${groupsCount !== null ? fmtNum(groupsCount) : '—'}</span></span>
            </div>
            <div class="photo-metrics-3x2-col">
              <span style="color:var(--accent-pink);" title="${escapeHtml(newFansTip)}"><span class="pmv-ico">🧲</span><span>+${fmtNum(p.newFansCount)}</span></span>
              <span title="${escapeHtml(hotTip)}"><span class="pmv-ico">🔥</span><span>${hotPct}%</span></span>
            </div>
          </div>
          <div class="photo-foot" style="flex-wrap:nowrap;">
            <button type="button" class="glass-btn" data-pub-from-photo="${escapeHtml(p.id)}" style="padding:3px 7px; font-size:11px; flex-shrink:0;" title="Publier cette photo dans tes groupes">🚀</button>
            <div style="display:inline-flex; align-items:center; gap:6px; min-width:0;">
              ${p.albums[0] ? `<span style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="Album : ${escapeHtml(p.albums[0])}">${escapeHtml(p.albums[0])}</span>` : ''}
              <a class="glass-btn" href="${escapeHtml(p.urlPage)}" target="_blank" rel="noopener noreferrer" style="padding:3px 7px; font-size:11px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
            </div>
          </div>
        </div>
      </div>`;
  };
  state._lastPhotoNavIds = shown.map((x) => String(x.id));

  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar ${state.openSearchKey === 'photoQuery' ? 'is-search-open' : ''}" style="flex-shrink:0;">
        <div class="screen-head-top-row">
          ${mobile
            ? `<button type="button" id="btn-photo-back-hub" class="section-title-trigger is-mobile-clickable screen-head-title-slot" title="Retour à la liste des filtres">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curPhoto.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curPhoto.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(shown.length)})</span>
                </h2>
              </button>`
            : `<div class="screen-head-title-slot">
                <h2 class="section-title-h2">
                  <span class="section-title-ico">${curPhoto.ico}</span>
                  <span class="section-title-txt">${escapeHtml(curPhoto.title)}</span>
                  <span class="section-title-cnt mono">(${fmtNum(shown.length)})</span>
                </h2>
              </div>`}
          <div class="screen-head-actions">
            <button type="button" class="glass-btn glass-btn-primary screen-head-extra-action" data-sync-quick="photos" ${state.syncing ? 'disabled' : ''} style="padding:${mobile ? '6px 9px' : '6px 11px'}; font-size:12px;" title="Actualiser les photos, vues, favoris et Explore">
              ${state.syncing ? '⏳' : (mobile ? '↻' : '↻ Actualiser')}
            </button>
            ${renderScreenSearchControl('photoQuery', d.photos.searchPlaceholder)}
          </div>
        </div>
        <p class="panel-sub">${escapeHtml(curPhoto.sub)}</p>
      </div>

      <div class="kpi-grid-7 recip-kpi-grid hide-mobile">
        ${photoSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${state.photoSort === spec.id ? spec.ringCls : ''}" data-photosort="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${escapeHtml(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${isExploreTab && exploreAll.length > 0 && !a.bounds.isAll && exploreAll.length > exploreInPeriod.length
          ? `<div class="glass-card" style="padding:9px 13px; font-size:12px; background:rgba(245,158,11,0.14); border-color:rgba(251,191,36,0.40); flex-shrink:0;">
              ✨ <strong>${fmtNum(exploreAll.length)} photo${exploreAll.length > 1 ? 's' : ''} Flickr Explore</strong> sur tout l’historique (dont ${fmtNum(exploreInPeriod.length)} active${exploreInPeriod.length > 1 ? 's' : ''} sur la période « ${escapeHtml(getActivePeriodLabel())} »).
            </div>`
          : ''}

        ${shown.length
          ? `<div class="${listContainerCls} panel-scroll-body">
              ${shown.map(renderPhotoCard).join('')}
            </div>`
          : isExploreTab
            ? `<div class="glass-card" style="padding:18px; font-size:12.5px; color:var(--text-muted); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
                <span>${q
                  ? `Aucune photo Flickr Explore ne correspond à « ${escapeHtml(state.photoQuery.trim())} ».`
                  : 'Aucune photo Flickr Explore détectée pour le moment. Lance la vérification pour scanner tes dates de publication sur Flickr.'}</span>
                ${!q ? `<button type="button" class="glass-btn glass-btn-primary" data-sync-quick="photos" ${state.syncing ? 'disabled' : ''}>${state.syncing ? '⏳ Synchro…' : '↻ Actualiser photos & Explore'}</button>` : ''}
              </div>`
            : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.photos.empty)}</p>`}
      </div>
    </div>
  `;
}

function renderAlbums() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const sub = state.albumsSub || 'albums';
  const viewMode = state.settings.fanViewMode || 'list';
  const mobile = isPhoneViewport();

  const albumSpecs = [
    { id: 'albums', ico: '🗂', label: 'Albums', title: d.albums.albumsTitle, chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: fmtNum(a.albumsStats.length), sub: d.albums.albumsSub },
    { id: 'tags', ico: '🏷', label: 'Tags', title: d.albums.tagsTitle, chipCls: 'chip-violet', ringCls: 'kpi-ring-violet', count: fmtNum(a.tagsStats.length), sub: d.albums.tagsSub }
  ];
  const curAlb = albumSpecs.find((x) => x.id === sub) || albumSpecs[0];

  if (mobile && state.mobileAlbumsHome) {
    return renderMobileFilterHub({
      ico: '🏷',
      title: d.nav.albums,
      totalCount: '',
      sub: 'Choisis une vue pour explorer tes performances',
      specs: albumSpecs,
      hubKind: 'albums'
    });
  }

  const renderAlbumItem = (alb) => {
    if (viewMode === 'compact') {
      return `
        <div class="glass-card glass-card-hover fan-tile-card is-mini">
          <div style="min-width:0;">
            <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(alb.name)}">${escapeHtml(alb.name)}</div>
            <div style="font-size:10.5px; color:var(--text-dim); margin-top:2px;">${fmtNum(alb.photos)} photos · ${escapeHtml(d.albums.avgPerPhoto(alb.avg))}</div>
          </div>
          <div class="fan-tile-foot">
            <span class="mono" style="font-weight:700;">${fmtNum(alb.likes)} ★</span>
            ${alb.topFans[0] ? `<span style="font-size:10px; color:var(--accent-cyan); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(alb.topFans[0].name)}</span>` : ''}
          </div>
        </div>`;
    }
    return `
      <div class="glass-card glass-card-hover" style="padding:12px 14px; display:flex; flex-direction:column; gap:6px;">
        <div style="display:flex; justify-content:space-between; gap:8px;">
          <strong style="font-size:13.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(alb.name)}</strong>
          <span class="mono" style="font-size:13px; font-weight:700; flex-shrink:0;">${fmtNum(alb.likes)} ★</span>
        </div>
        <div style="font-size:12px; color:var(--text-dim);">${fmtNum(alb.photos)} photos · <strong style="color:var(--text-main);">${escapeHtml(d.albums.avgPerPhoto(alb.avg))}</strong></div>
        ${alb.topFans.length
          ? `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:2px;">
              ${alb.topFans.map((fn) => `<button type="button" class="badge-chip chip-cyan" style="cursor:pointer;" data-open-fan="${escapeHtml(fn.nsid)}">★ ${escapeHtml(fn.name)} (${fn.count})</button>`).join('')}
            </div>`
          : ''}
      </div>`;
  };

  const renderTagItem = (tg) => {
    if (viewMode === 'compact') {
      return `
        <div class="glass-card glass-card-hover fan-tile-card is-mini">
          <div style="display:flex; justify-content:space-between; gap:6px; font-size:12px;">
            <strong style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">#${escapeHtml(tg.tag)}</strong>
            <span class="mono" style="font-weight:700; flex-shrink:0;">${fmtNum(tg.likes)} ★</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${tg.pct}%"></div></div>
          <div class="mono" style="font-size:10.5px; color:var(--text-dim);">${fmtNum(tg.fans)} fans</div>
        </div>`;
    }
    return `
      <div class="glass-card glass-card-hover" style="padding:12px 14px; display:flex; flex-direction:column; gap:8px;">
        <div style="display:flex; justify-content:space-between; gap:8px; font-size:13px;">
          <strong style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">#${escapeHtml(tg.tag)}</strong>
          <span class="mono" style="color:var(--text-muted); flex-shrink:0;">${fmtNum(tg.likes)} ★ · ${fmtNum(tg.fans)} fans</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${tg.pct}%"></div></div>
      </div>`;
  };

  const listBody =
    sub === 'albums'
      ? a.albumsStats.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${a.albumsStats.map(renderAlbumItem).join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.albums.noAlbums)}</p>`
      : a.tagsStats.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${a.tagsStats.map(renderTagItem).join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.albums.noTags)}</p>`;

  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar" style="flex-shrink:0;">
        ${mobile
          ? `<button type="button" class="section-title-trigger is-mobile-clickable" data-back-hub="albums" title="Retour à la liste des filtres">
              <h2 class="section-title-h2">
                <span class="section-title-ico">${curAlb.ico}</span>
                <span class="section-title-txt">${escapeHtml(curAlb.title)}</span>
                <span class="section-title-cnt mono">(${escapeHtml(curAlb.count)})</span>
              </h2>
            </button>`
          : `<h2 class="section-title-h2">
              <span class="section-title-ico">${curAlb.ico}</span>
              <span class="section-title-txt">${escapeHtml(curAlb.title)}</span>
              <span class="section-title-cnt mono">(${escapeHtml(curAlb.count)})</span>
            </h2>`}
        <p class="panel-sub">${escapeHtml(curAlb.sub)}</p>
      </div>

      <div class="kpi-grid-2 recip-kpi-grid hide-mobile">
        ${albumSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${sub === spec.id ? spec.ringCls : ''}" data-albsub="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${escapeHtml(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${listBody}
      </div>
    </div>
  `;
}

function renderComments() {
  if (!hasData()) return renderOnboarding();
  const d = t();
  const a = state.analytics;
  const sub = state.commentsSub || 'top';
  const viewMode = state.settings.fanViewMode || 'list';
  const mobile = isPhoneViewport();
  const topCommenters = a.fansList
    .filter((f) => f.commentsPeriod > 0)
    .sort((x, y) => y.commentsPeriod - x.commentsPeriod || y.commentsAll - x.commentsAll)
    .slice(0, 40);
  const recentList = a.recentComments.slice(0, 80);

  const commentSpecs = [
    { id: 'top', ico: '🏆', label: 'Top commentateurs', title: d.comments.topTitle, chipCls: 'chip-violet', ringCls: 'kpi-ring-violet', count: fmtNum(topCommenters.length), sub: d.comments.topSub },
    { id: 'recent', ico: '💬', label: 'Derniers commentaires', title: d.comments.recentTitle, chipCls: 'chip-cyan', ringCls: 'kpi-ring-cyan', count: fmtNum(recentList.length), sub: 'Derniers commentaires reçus sur tes photos' }
  ];
  const curComm = commentSpecs.find((x) => x.id === sub) || commentSpecs[0];

  if (mobile && state.mobileCommentsHome) {
    return renderMobileFilterHub({
      ico: '💬',
      title: d.nav.comments,
      totalCount: '',
      sub: 'Choisis une vue pour explorer tes commentaires',
      specs: commentSpecs,
      hubKind: 'comments'
    });
  }

  const renderTopItem = (f, i) => {
    if (viewMode === 'grid') {
      return `
        <button type="button" class="glass-card glass-card-hover fan-tile-card" data-open-fan="${escapeHtml(f.nsid)}">
          <div style="display:flex; align-items:center; gap:9px; min-width:0;">
            ${renderAvatarHtml(f)}
            <div style="min-width:0; flex:1;">
              <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)}</div>
              <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.likesAll)} likes · ${fmtNum(f.commentsAll)} total</div>
            </div>
            <span class="mono" style="font-size:11.5px; color:var(--text-dim); flex-shrink:0;">#${i + 1}</span>
          </div>
          <div class="fan-tile-foot">
            <span class="badge-chip chip-violet">${fmtNum(f.commentsPeriod)} 💬</span>
            ${renderFollowChip(f.following)}
          </div>
        </button>`;
    }
    if (viewMode === 'compact') {
      return `
        <button type="button" class="glass-card glass-card-hover fan-tile-card is-mini" data-open-fan="${escapeHtml(f.nsid)}">
          <div style="display:flex; align-items:center; gap:7px; min-width:0;">
            ${renderAvatarHtml(f, 'sm')}
            <div style="font-size:12px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
          </div>
          <div class="fan-tile-foot">
            <span class="badge-chip chip-violet" style="padding:1px 6px; font-size:10px;">${fmtNum(f.commentsPeriod)} 💬</span>
            <span class="mono" style="font-size:10.5px; color:var(--text-dim);">#${i + 1}</span>
          </div>
        </button>`;
    }
    return `
      <button type="button" class="glass-card glass-card-hover fan-row" data-open-fan="${escapeHtml(f.nsid)}" style="padding:10px 12px;">
        <div class="fan-row-left">
          <span class="fan-rank mono">#${i + 1}</span>
          ${renderAvatarHtml(f)}
          <div class="fan-meta">
            <div style="font-size:13px; font-weight:700;">${escapeHtml(f.name)}</div>
            <div style="font-size:11px; color:var(--text-dim);">${fmtNum(f.likesAll)} likes · ${fmtNum(f.commentsAll)} total</div>
          </div>
        </div>
        <span class="badge-chip chip-violet">${fmtNum(f.commentsPeriod)} 💬</span>
      </button>`;
  };

  state._lastCommentPhotoNavIds = Array.from(new Set(recentList.map((c) => String(c.photoId)).filter(Boolean)));

  const renderRecentItem = (c) => {
    if (viewMode === 'compact') {
      return `
        <div class="glass-card glass-card-hover fan-tile-card is-mini">
          <div style="display:flex; justify-content:space-between; gap:6px; font-size:11.5px;">
            <button type="button" style="background:none; border:none; padding:0; font-weight:700; color:var(--accent-cyan); cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" data-open-fan="${escapeHtml(c.fanId)}">${escapeHtml(c.fanName)}</button>
            <span style="color:var(--text-dim); font-size:10px; flex-shrink:0;">${escapeHtml(formatRelDate(c.datecreate))}</span>
          </div>
          <div class="comment-html" style="font-size:11.5px; line-height:1.35; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;">${sanitizeFlickrCommentHtml(c.text)}</div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
            <button type="button" data-open-feed-photo="${escapeHtml(c.photoId)}" data-feed-photo-src="commentPhoto" style="background:none; border:none; padding:0; text-align:left; font:inherit; font-size:10px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; flex:1;" title="Afficher la photo en grand">🖼 ${escapeHtml(d.comments.onPhoto)} : ${escapeHtml(c.photoTitle)}</button>
            <a class="glass-btn" href="${escapeHtml(c.photoUrl)}" target="_blank" rel="noopener noreferrer" style="padding:1px 5px; font-size:10px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
          </div>
        </div>`;
    }
    return `
      <div class="glass-card glass-card-hover" style="padding:12px 14px; display:flex; flex-direction:column; gap:6px;">
        <div style="display:flex; justify-content:space-between; gap:8px; font-size:12px;">
          <button type="button" style="background:none; border:none; padding:0; font-weight:700; color:var(--accent-cyan); cursor:pointer;" data-open-fan="${escapeHtml(c.fanId)}">${escapeHtml(c.fanName)}</button>
          <span style="color:var(--text-dim); flex-shrink:0;">${escapeHtml(formatRelDate(c.datecreate))}</span>
        </div>
        <div class="comment-html">${sanitizeFlickrCommentHtml(c.text)}</div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:5px; border-top:1px solid var(--glass-border);">
          <button type="button" data-open-feed-photo="${escapeHtml(c.photoId)}" data-feed-photo-src="commentPhoto" style="background:none; border:none; padding:0; text-align:left; font:inherit; font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; flex:1;" title="Afficher la photo en grand">🖼 ${escapeHtml(d.comments.onPhoto)} : ${escapeHtml(c.photoTitle)}</button>
          <a class="glass-btn" href="${escapeHtml(c.photoUrl)}" target="_blank" rel="noopener noreferrer" style="padding:2px 7px; font-size:10.5px; flex-shrink:0;" title="Voir sur Flickr">↗</a>
        </div>
      </div>`;
  };

  const listBody =
    sub === 'top'
      ? topCommenters.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${topCommenters.map(renderTopItem).join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.comments.empty)}</p>`
      : recentList.length
        ? `<div class="${getFanListContainerCls()} panel-scroll-body">${recentList.map(renderRecentItem).join('')}</div>`
        : `<p style="font-size:13px; color:var(--text-muted);">${escapeHtml(d.comments.empty)}</p>`;

  return `
    <div class="recip-view-layout">
      <div class="screen-head-bar" style="flex-shrink:0;">
        ${mobile
          ? `<button type="button" class="section-title-trigger is-mobile-clickable" data-back-hub="comments" title="Retour à la liste des filtres">
              <h2 class="section-title-h2">
                <span class="section-title-ico">${curComm.ico}</span>
                <span class="section-title-txt">${escapeHtml(curComm.title)}</span>
                <span class="section-title-cnt mono">(${escapeHtml(curComm.count)})</span>
              </h2>
            </button>`
          : `<h2 class="section-title-h2">
              <span class="section-title-ico">${curComm.ico}</span>
              <span class="section-title-txt">${escapeHtml(curComm.title)}</span>
              <span class="section-title-cnt mono">(${escapeHtml(curComm.count)})</span>
            </h2>`}
        <p class="panel-sub">${escapeHtml(curComm.sub)}</p>
      </div>

      <div class="kpi-grid-2 recip-kpi-grid hide-mobile">
        ${commentSpecs
          .map(
            (spec) => `
          <button type="button" class="glass-card glass-card-hover kpi-card kpi-filter-btn ${sub === spec.id ? spec.ringCls : ''}" data-commsub="${spec.id}">
            <div class="kpi-top"><span class="badge-chip ${spec.chipCls}">${spec.ico} ${escapeHtml(spec.label)}</span></div>
            <div class="kpi-value mono">${escapeHtml(spec.count)}</div>
            <div class="kpi-sub" title="${escapeHtml(spec.sub)}">${escapeHtml(spec.sub)}</div>
          </button>`
          )
          .join('')}
      </div>

      <div class="photos-frameless-wrap">
        ${listBody}
      </div>
    </div>
  `;
}

function getBioTitle(d) {
  if (isAndroidDevice()) return d.settings.bioTitleAndroid;
  if (isWindowsDevice()) return d.settings.bioTitleWin;
  return d.settings.bioTitleGen;
}

function buildInstallShareUrl() {
  const base = `${window.location.origin}${window.location.pathname}`;
  if (!state.qrIncludeConfig) return base;
  const params = new URLSearchParams();
  const apiKey = (state.settings.apiKey || '').trim();
  const profile = (state.settings.flickrUserInput || '').trim();
  const relay = (state.settings.oauthRelayUrl || state.settings.publishProxyUrl || '').trim();
  if (apiKey) params.set('k', apiKey);
  if (profile) params.set('u', profile);
  if (state.qrIncludeOauth && relay) params.set('o', relay);
  const qs = params.toString();
  return qs ? `${base}#setup=${qs}` : base;
}

function buildMaskedInstallUrl() {
  const base = `${window.location.origin}${window.location.pathname}`;
  if (!state.qrIncludeConfig) return base;
  if (state.qrRevealSecret) return buildInstallShareUrl();
  const apiKey = (state.settings.apiKey || '').trim();
  const profile = (state.settings.flickrUserInput || '').trim();
  const relay = (state.settings.oauthRelayUrl || state.settings.publishProxyUrl || '').trim();
  const parts = [];
  if (apiKey) parts.push(`k=${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}`);
  if (profile) parts.push(`u=${encodeURIComponent(profile)}`);
  if (state.qrIncludeOauth && relay) parts.push(`o=${encodeURIComponent(relay)}`);
  return parts.length ? `${base}#setup=${parts.join('&')}` : base;
}

function renderSettings() {
  const d = t();
  const bioActive = Boolean(state.settings.webauthnCredId);
  const mobBackBar = '';

  if (state.settingsTab === 'period') {
    const ap = state.settings.activePeriod || { type: 'preset', preset: '90d' };
    const favs = state.settings.favoritePeriods || [];
    const defaultTo = ap.to || new Date().toISOString().slice(0, 10);
    const defaultFrom = ap.from || new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const presets = ['7d', '30d', '90d', '1y', 'all'];

    return `
      ${mobBackBar}
      <div class="settings-flat-view">
        <div class="panel-header screen-head-bar">
          <div>
            <h2 class="panel-title">📅 ${escapeHtml(d.period.title)}</h2>
            <p class="panel-sub">${escapeHtml(d.period.activeLbl)} : <strong style="color:var(--text-main);">${escapeHtml(getActivePeriodLabel())}</strong> · ${escapeHtml(d.period.appliesAll)}</p>
          </div>
          <button type="button" class="glass-btn glass-btn-primary" id="btn-period-done">${escapeHtml(d.period.viewStatsBtn)}</button>
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <div class="sidebar-section-title" style="padding:0;">${escapeHtml(d.period.quickPresets)}</div>
          <div class="btn-row">
            ${presets
              .map(
                (key) => `
              <button type="button" class="glass-btn ${ap.type === 'preset' && ap.preset === key ? 'active-ring' : ''}" data-set-preset="${key}">
                ${escapeHtml(d.period[key])}
              </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div class="sidebar-section-title" style="padding:0;">★ ${escapeHtml(d.period.savedFavorites)} (${favs.length})</div>
            <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(d.period.oneClickHint)}</span>
          </div>
          ${favs.length === 0
            ? `<p style="margin:0; font-size:12.5px; color:var(--text-dim);">${escapeHtml(d.period.noFavorites)}</p>`
            : `<div class="grid-3">
                ${favs
                  .map(
                    (fav) => `
                  <div class="glass-card glass-card-hover" data-use-fav="${escapeHtml(fav.id)}" style="padding:11px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; ${ap.type === 'favorite' && ap.favId === fav.id ? 'border-color:var(--pill-active-border); background:var(--pill-active-bg);' : ''}">
                    <div style="min-width:0;">
                      <div style="font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">★ ${escapeHtml(fav.name)}</div>
                      <div class="mono" style="font-size:11px; color:var(--text-dim); margin-top:2px;">${escapeHtml(formatDateFR(fav.from))} → ${escapeHtml(formatDateFR(fav.to))}</div>
                    </div>
                    <button type="button" class="icon-btn" data-del-fav="${escapeHtml(fav.id)}" style="width:26px; height:26px; font-size:11px;" title="${escapeHtml(d.delete)}">✕</button>
                  </div>`
                  )
                  .join('')}
              </div>`}
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <div class="sidebar-section-title" style="padding:0;">${escapeHtml(d.period.customTitle)}</div>
          <div class="form-grid-3">
            <div>
              <label class="field-label" for="inp-period-from">${escapeHtml(d.period.fromDate)}</label>
              <input id="inp-period-from" type="date" class="glass-input" value="${escapeHtml(defaultFrom)}" />
            </div>
            <div>
              <label class="field-label" for="inp-period-to">${escapeHtml(d.period.toDate)}</label>
              <input id="inp-period-to" type="date" class="glass-input" value="${escapeHtml(defaultTo)}" />
            </div>
            <div>
              <label class="field-label" for="inp-period-name">${escapeHtml(d.period.favName)}</label>
              <input id="inp-period-name" type="text" class="glass-input" placeholder="${escapeHtml(d.period.favNamePlaceholder)}" />
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="glass-btn" id="btn-apply-custom-period">${escapeHtml(d.period.applyOnly)}</button>
            <button type="button" class="glass-btn glass-btn-primary" id="btn-save-fav-period">${escapeHtml(d.period.saveAndApply)}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.settingsTab === 'api') {
    const relayUrl = (state.settings.oauthRelayUrl || state.settings.publishProxyUrl || '').trim();
    const privActive = state.settings.syncPrivateContacts !== false && Boolean(relayUrl);
    const u = state.dataset?.user;
    const photoCount = Object.keys(state.dataset?.photos || {}).length;
    return `
      ${mobBackBar}
      <div class="settings-flat-view">
        <div class="panel-header screen-head-bar">
          <div>
            <h2 class="panel-title">🔑 ${escapeHtml(d.settings.apiTitle)}</h2>
            <p class="panel-sub">${escapeHtml(d.settings.apiSub)}</p>
          </div>
          ${u
            ? `<div class="glass-card owner-profile-pill hide-mobile">
                <span class="owner-avatar-btn" style="width:40px; height:40px; pointer-events:none;">
                  <span class="owner-avatar-inner">${renderOwnerAvatarInnerHtml(u)}</span>
                  ${u.isPro ? '<span class="owner-avatar-pro-dot">★</span>' : ''}
                </span>
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:6px;">
                    <span style="font-size:12.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">@${escapeHtml(u.username)}</span>
                    ${u.isPro ? '<span class="badge-chip chip-amber">Pro</span>' : ''}
                  </div>
                  <div style="font-size:11px; color:var(--text-dim);">${fmtNum(photoCount)} photos publiques</div>
                </div>
                <a class="glass-btn" href="${escapeHtml(buildProfileUrl(u.nsid, u.pathAlias))}" target="_blank" rel="noopener noreferrer" style="padding:4px 8px; font-size:11px;" title="Voir mon profil Flickr">↗</a>
              </div>`
            : ''}
        </div>

        <!-- Card 1: Flickr Account, API Key & Write Authorization -->
        <div class="glass-card panel-pad" style="padding:14px; gap:12px;">
          <div style="display:flex; flex-direction:column; gap:6px;">
            <label class="field-label" for="inp-flickr-user" style="margin:0;">${escapeHtml(d.settings.profileLbl)}</label>
            <input id="inp-flickr-user" type="text" class="glass-input" value="${escapeHtml(state.settings.flickrUserInput || '')}" placeholder="${escapeHtml(d.settings.profilePlaceholder)}" />
          </div>

          <div style="display:flex; flex-direction:column; gap:6px;">
            <label class="field-label" for="inp-api-key" style="margin:0;">Clé API Flickr personnelle <span style="font-weight:400; color:var(--text-dim);">(optionnel — débloque l’historique complet)</span></label>
            <p id="api-key-hint" class="api-key-notice ${Boolean((state.settings.apiKey || '').trim()) ? 'is-personal' : ''}">
              ${Boolean((state.settings.apiKey || '').trim())
                ? '✓ Ta clé API personnelle est active : synchronisation complète de toutes tes photos, favoris et commentaires.'
                : '⚠ Sans clé personnelle, la synchronisation est limitée aux <strong>100 photos</strong> et <strong>50 commentaires</strong> les plus récents afin de préserver le quota de l’application.'}
            </p>
            <div class="api-key-input-wrap">
              <input id="inp-api-key" type="${state.showApiKeyPlain ? 'text' : 'password'}" class="glass-input mono" value="${escapeHtml(state.settings.apiKey || '')}" placeholder="Laisser vide pour utiliser la clé intégrée de l’appli" autocomplete="off" />
              <button type="button" id="btn-toggle-api-key-eye" class="api-key-eye-btn" title="${state.showApiKeyPlain ? 'Masquer la clé API' : 'Afficher la clé API'}" aria-label="${state.showApiKeyPlain ? 'Masquer la clé API' : 'Afficher la clé API'}">
                ${state.showApiKeyPlain
                  ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
                  : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'}
              </button>
            </div>
          </div>

          <div style="padding-top:12px; border-top:1px solid var(--glass-border); display:flex; flex-direction:column; gap:9px;">
            <div class="panel-header">
              <strong style="font-size:13px;">🔐 Autorisation de ton compte Flickr</strong>
              <span class="badge-chip ${state.relayOAuthStatus?.oauthConnected ? 'chip-green' : state.relayOAuthStatus && !state.relayOAuthStatus.oauthKeysConfigured ? 'chip-amber' : 'chip-cyan'}">${state.relayOAuthStatus?.oauthConnected ? `✓ Autorisé${state.relayOAuthStatus.oauthUser ? ` (@${escapeHtml(state.relayOAuthStatus.oauthUser)})` : ''}` : state.relayOAuthStatus && !state.relayOAuthStatus.oauthKeysConfigured ? '⚠ Service à configurer' : 'Optionnel'}</span>
            </div>
            <p class="panel-sub" style="margin:0; line-height:1.45;">
              Autorise <strong>ton propre compte Flickr</strong> en toute confidentialité pour <strong>liker</strong> depuis le Fil d’actualité, inclure tes <strong>contacts privés</strong> et <strong>publier</strong> dans tes groupes.
            </p>
            ${state.relayOAuthStatus?.oauthConnected
              ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px;">
                  <span style="color:var(--accent-green, #34d399);">✓ Compte Flickr autorisé${state.relayOAuthStatus.oauthUser ? ` sur <strong>@${escapeHtml(state.relayOAuthStatus.oauthUser)}</strong>` : ''}.</span>
                  <div class="btn-row">
                    <button type="button" class="glass-btn" id="btn-oauth-check" ${state.relayOAuthLoading ? 'disabled' : ''} style="padding:5px 9px; font-size:11.5px;">${state.relayOAuthLoading ? '⏳…' : '↻ Vérifier'}</button>
                    <button type="button" class="glass-btn" id="btn-oauth-disconnect" ${state.relayOAuthLoading ? 'disabled' : ''} style="padding:5px 9px; font-size:11.5px;">Déconnecter</button>
                  </div>
                </div>`
              : state.relayOAuthStatus && !state.relayOAuthStatus.oauthKeysConfigured
                ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; font-size:12px; color:var(--text-muted); line-height:1.5;">
                    <span style="flex:1; min-width:210px;">⚠ La connexion au service d’autorisation Flickr n’est pas encore activée par l’administrateur de l’application.</span>
                    <button type="button" class="glass-btn" id="btn-oauth-check" ${state.relayOAuthLoading ? 'disabled' : ''} style="padding:5px 10px; font-size:11.5px;">${state.relayOAuthLoading ? '⏳…' : '↻ Vérifier le statut'}</button>
                  </div>`
                : `<div class="btn-row">
                    <button type="button" class="glass-btn glass-btn-primary" id="btn-oauth-start" ${state.relayOAuthLoading ? 'disabled' : ''}>${state.relayOAuthLoading ? '⏳ Connexion…' : '🔗 Autoriser mon compte Flickr'}</button>
                    <button type="button" class="glass-btn" id="btn-oauth-check" ${state.relayOAuthLoading ? 'disabled' : ''} style="font-size:11.5px;">${state.relayOAuthLoading ? '⏳…' : '↻ Vérifier'}</button>
                    ${state.relayOAuthAuthUrl ? `<a class="glass-btn" href="${escapeHtml(state.relayOAuthAuthUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:11.5px;">↗ Rouvrir Flickr</a>` : ''}
                  </div>`}
            ${state.relayOAuthPendingAuth
              ? `<div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; padding:10px; border-radius:12px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.35);">
                  <input id="inp-oauth-pin" type="text" class="glass-input mono" style="flex:1; min-width:170px;" value="${escapeHtml(state.relayOAuthPinInput || '')}" placeholder="Colle le code Flickr (ex. 123-456-789)" />
                  <button type="button" class="glass-btn glass-btn-primary" id="btn-oauth-verify" ${state.relayOAuthLoading ? 'disabled' : ''}>${state.relayOAuthLoading ? '⏳ Validation…' : '✓ Valider le code'}</button>
                </div>`
              : ''}
          </div>
        </div>

        <!-- Card 2: Sync Options & Actions -->
        <div class="glass-card panel-pad" style="padding:14px; gap:12px;">
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="sidebar-section-title" style="padding:0;">Données incluses dans la synchro</div>
            <label class="check-row"><input id="chk-sync-comments" type="checkbox" ${state.settings.syncComments ? 'checked' : ''} /> <span>${escapeHtml(d.settings.optComments)} <span id="api-comm-cap" style="color:var(--text-dim);">${Boolean((state.settings.apiKey || '').trim()) ? '' : '(50 photos max sans clé perso)'}</span></span></label>
            <label class="check-row"><input id="chk-sync-contacts" type="checkbox" ${state.settings.syncContacts ? 'checked' : ''} /> <span>${escapeHtml(d.settings.optContacts)}</span></label>
            <label class="check-row"><input id="chk-sync-private-contacts" type="checkbox" ${state.settings.syncPrivateContacts !== false ? 'checked' : ''} /> <span>Inclure mes <strong>contacts privés</strong> (compte Flickr autorisé requis)</span></label>
            <label class="check-row"><input id="chk-sync-given" type="checkbox" ${state.settings.syncGivenFaves ? 'checked' : ''} /> <span>${escapeHtml(d.settings.optGiven)}</span></label>
            <label class="check-row"><input id="chk-sync-albums" type="checkbox" ${state.settings.syncAlbums ? 'checked' : ''} /> <span>${escapeHtml(d.settings.optAlbums)}</span></label>
            <label class="check-row"><input id="chk-sync-groups" type="checkbox" ${state.settings.syncGroups !== false ? 'checked' : ''} /> <span>${escapeHtml(d.settings.optGroups)}</span></label>
          </div>

          <div class="btn-row" style="padding-top:10px; border-top:1px solid var(--glass-border);">
            <button type="button" class="glass-btn glass-btn-primary" id="btn-sync-inc" ${state.syncing ? 'disabled' : ''}>${escapeHtml(d.settings.btnSyncInc)}</button>
            <button type="button" class="glass-btn" id="btn-sync-full" ${state.syncing ? 'disabled' : ''}>${escapeHtml(d.settings.btnSyncFull)}</button>
            <button type="button" class="glass-btn" id="btn-load-demo">${escapeHtml(d.settings.btnLoadDemo)}</button>
            <button type="button" class="glass-btn glass-btn-danger" id="btn-clear-cache" ${state.syncing ? 'disabled' : ''}>${escapeHtml(d.settings.btnClearCache)}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.settingsTab === 'install') {
    const shareUrl = buildInstallShareUrl();
    const displayUrl = buildMaskedInstallUrl();
    const hasApiConfig = Boolean((state.settings.apiKey || '').trim() || (state.settings.flickrUserInput || '').trim());
    const hasRelay = Boolean((state.settings.oauthRelayUrl || state.settings.publishProxyUrl || '').trim());
    let qrSvgHtml = '';
    try {
      qrSvgHtml = renderQrSvg(shareUrl, 224);
    } catch {
      qrSvgHtml = `<div style="width:224px; height:224px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:11.5px; color:#334155; padding:12px;">URL trop longue pour le QR code. Utilise « Copier le lien ».</div>`;
    }
    const apiPreview = (state.settings.apiKey || '').trim();
    const maskedKey = apiPreview
      ? state.qrRevealSecret
        ? apiPreview
        : `${apiPreview.slice(0, 4)}••••${apiPreview.slice(-4)}`
      : 'Non renseignée';

    return `
      ${mobBackBar}
      <div class="settings-flat-view">
        <div class="panel-header screen-head-bar">
          <div>
            <h2 class="panel-title">📲 ${escapeHtml(d.install.title)}</h2>
            <p class="panel-sub">${escapeHtml(d.install.desc)}</p>
          </div>
          <span class="badge-chip chip-cyan">Application · Windows &amp; Android</span>
        </div>

        <div class="grid-2">
          <div class="glass-card panel-pad" style="padding:16px; justify-content:space-between;">
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div class="panel-header">
                <strong style="font-size:14px;">💻 ${escapeHtml(d.install.winTitle)} · ${escapeHtml(d.install.winSub)}</strong>
                <span class="badge-chip chip-green">Application</span>
              </div>
              <p style="margin:0; font-size:12.5px; color:var(--text-muted); line-height:1.5;">
                ${escapeHtml(state.deferredPrompt ? d.install.winPromptReady : d.install.winPromptManual)}
              </p>
            </div>
            <div class="btn-row" style="padding-top:10px; border-top:1px solid var(--glass-border);">
              <button type="button" id="btn-install-win-go" class="glass-btn glass-btn-primary" ${!state.deferredPrompt ? 'disabled' : ''}>
                ⬇ ${escapeHtml(d.install.winBtn)}
              </button>
            </div>
          </div>

          <div class="glass-card panel-pad" style="padding:16px; gap:12px;">
            <div class="panel-header">
              <strong style="font-size:14px;">📱 ${escapeHtml(d.install.andTitle)} · QR Code</strong>
              <span class="badge-chip ${state.qrIncludeConfig && hasApiConfig ? 'chip-amber' : 'chip-violet'}">
                ${state.qrIncludeConfig && hasApiConfig ? '🔑 Pré-configuré' : '🔗 Lien simple'}
              </span>
            </div>

            <div class="install-qr-layout">
              <div class="install-qr-frame">${qrSvgHtml}</div>
              <div style="flex:1; min-width:190px; display:flex; flex-direction:column; gap:9px;">
                <label class="glass-card" style="padding:10px 12px; display:flex; align-items:flex-start; gap:9px; cursor:pointer; ${state.qrIncludeConfig ? 'border-color:var(--pill-active-border); background:var(--pill-active-bg);' : ''}">
                  <input id="chk-qr-include-cfg" type="checkbox" ${state.qrIncludeConfig ? 'checked' : ''} ${!hasApiConfig ? 'disabled' : ''} style="margin-top:2px; accent-color:var(--accent-cyan);" />
                  <span style="min-width:0;">
                    <span style="display:block; font-size:12px; font-weight:700; line-height:1.3;">🔑 Intégrer ma clé API Flickr et mon profil dans le QR code</span>
                    <span style="display:block; font-size:11px; color:var(--text-dim); margin-top:2px;">
                      ${hasApiConfig ? 'Pré-remplit automatiquement ton téléphone sans retaper la configuration' : 'Renseigne d’abord ton profil dans « Compte Flickr & Synchro »'}
                    </span>
                  </span>
                </label>

                ${
                  state.qrIncludeConfig && hasApiConfig
                    ? `<div style="display:flex; flex-direction:column; gap:4px; font-size:11.5px;">
                        <div style="display:flex; justify-content:space-between; gap:8px;">
                          <span style="color:var(--text-dim);">Clé API :</span>
                          <span class="mono" style="font-weight:600; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(maskedKey)}</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; gap:8px;">
                          <span style="color:var(--text-dim);">Profil :</span>
                          <span class="mono" style="overflow:hidden; text-overflow:ellipsis;">${escapeHtml(state.settings.flickrUserInput || '—')}</span>
                        </div>
                        ${
                          hasRelay
                            ? `<label class="check-row" style="font-size:11.5px; margin-top:3px;">
                                <input id="chk-qr-include-oauth" type="checkbox" ${state.qrIncludeOauth ? 'checked' : ''} />
                                <span>Inclure aussi l’accès de publication Flickr</span>
                              </label>`
                            : ''
                        }
                      </div>`
                    : `<p style="margin:0; font-size:11.5px; color:var(--text-dim); line-height:1.45;">${escapeHtml(d.install.andNote)}</p>`
                }
              </div>
            </div>

            ${
              state.qrIncludeConfig && hasApiConfig
                ? `<div class="glass-card" style="padding:9px 12px; font-size:11.5px; line-height:1.45; background:rgba(251,191,36,0.14); border-color:rgba(251,191,36,0.36);">
                    <strong>🔒 Confidentialité :</strong> ta configuration reste uniquement sur tes appareils et n’est jamais envoyée sur un serveur. Elle est enregistrée localement dès l’ouverture sur ton téléphone. <strong>Ne partage pas ce QR code.</strong>
                  </div>`
                : ''
            }

            <div class="install-url-bar mono">
              <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-muted);">${escapeHtml(displayUrl)}</span>
              ${
                state.qrIncludeConfig && hasApiConfig
                  ? `<button type="button" id="btn-qr-reveal" class="glass-btn" style="padding:3px 7px; font-size:11px;" title="Afficher ou masquer la clé">${state.qrRevealSecret ? '🙈' : '👁'}</button>`
                  : ''
              }
            </div>

            <div class="btn-row">
              <button type="button" id="btn-install-copy-url" class="glass-btn">📋 ${escapeHtml(d.install.copyUrl)}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (state.settingsTab === 'appearance') {
    const curUiStyle = state.settings.uiStyle === 'classic' ? 'classic' : 'modern';
    const curTheme = state.settings.theme || 'auto';
    const curViewMode = state.settings.fanViewMode || 'grid';
    const curAccent = resolveAccentKey(state.settings.accent);
    const curZoom = Math.max(85, Math.min(120, Number(state.settings.uiZoom) || 100));

    const langOpts = [
      ['auto', `${d.settings.langAuto} (${resolveLocale(state.settings.lang).toUpperCase()})`],
      ...Object.values(LOCALES).map((loc) => [loc.code, loc.label])
    ];
    const curLangLbl = (langOpts.find((x) => x[0] === (state.settings.lang || 'auto')) || langOpts[0])[1];

    const renderTileBtn = ({ active, attr, val, icon, label, title = '' }) => `
      <button type="button" class="appearance-tile-btn ${active ? 'active' : ''}" data-${attr}="${escapeHtml(val)}"${title ? ` title="${escapeHtml(title)}"` : ''}>
        ${icon}
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;">${escapeHtml(label)}</span>
      </button>
    `;

    const activeWp = normalizeWallpaperId(state.settings.wallpaper);
    const assetCards = state.babelAssetsWallpapers
      .map((item) => {
        const wpId = `asset:${item.id}`;
        const isAct = !state.settings.customWallpaper && activeWp === wpId;
        const thumbUrl = resolveBabelAssetImageUrl(item, 'thumbnail');
        const aspectRatio = resolveBabelAssetAspectRatio(item);
        const styleParts = [`aspect-ratio:${aspectRatio}`];
        if (thumbUrl) styleParts.push(`background-image:url('${escapeHtml(thumbUrl)}')`);
        const thumbStyle = `style="${styleParts.join(';')};"`;
        return `
          <button type="button" class="wp-card ${isAct ? 'active' : ''}" data-wp="${escapeHtml(wpId)}">
            <div class="wp-card-thumb" ${thumbStyle}></div>
            <div class="wp-card-cap">${escapeHtml(getBabelAssetLabel(item, d))}</div>
          </button>
        `;
      })
      .join('');

    const bingActive = !state.settings.customWallpaper && activeWp === 'wp-bing' ? 'active' : '';
    const bingStyle = state.bingImageUrl
      ? `style="background-image:url('${escapeHtml(state.bingImageUrl)}');"`
      : '';
    const bingCard = `
      <button type="button" class="wp-card ${bingActive}" data-wp="wp-bing">
        <div class="wp-card-thumb wp-bing" ${bingStyle}></div>
        <div class="wp-card-cap">${escapeHtml(d.settings.wallpapers.bing)}</div>
      </button>
    `;

    const customActive = state.settings.customWallpaper ? 'active' : '';
    const customThumbStyle = state.settings.customWallpaper
      ? `style="background-image:url('${escapeHtml(state.settings.customWallpaper)}');"`
      : '';
    const customCard = `
      <div class="wp-card wp-card-custom ${customActive}" data-pick-custom-wp="true" role="button" tabindex="0">
        <div class="wp-card-thumb" ${customThumbStyle}>
          ${state.settings.customWallpaper ? '' : '<span class="wp-card-custom-plus">+</span>'}
          ${
            state.settings.customWallpaper
              ? `<button type="button" class="wp-swatch-clear" data-clear-custom-wp="true" title="${escapeHtml(d.settings.clearCustomWp)}">✕</button>`
              : ''
          }
        </div>
        <div class="wp-card-cap">${escapeHtml(d.settings.wallpapers.custom)}</div>
      </div>
    `;

    return `
      ${mobBackBar}
      <div class="settings-flat-view settings-screen-appearance">
        <div class="screen-head screen-head-bar">
          <h2 class="panel-title">🎨 ${escapeHtml(d.settings.appearanceTitle)}</h2>
          <p class="panel-sub">${escapeHtml(d.settings.appearanceSub)}</p>
        </div>

        <div class="gen-layout-grid">
          <!-- Left Column (Babel Echo / Babel Hub layout) -->
          <div class="gen-left-col">
            <div class="appearance-section">
              <span class="field-label">${escapeHtml(d.settings.uiStyleLbl)}</span>
              <div class="appearance-tile-grid-2">
                ${renderTileBtn({ active: curUiStyle === 'modern', attr: 'set-uistyle', val: 'modern', icon: UI_STYLE_ICONS.modern, label: d.settings.uiStyleModern })}
                ${renderTileBtn({ active: curUiStyle === 'classic', attr: 'set-uistyle', val: 'classic', icon: UI_STYLE_ICONS.classic, label: d.settings.uiStyleClassic })}
              </div>
            </div>

            <div class="appearance-section">
              <span class="field-label">${escapeHtml(d.settings.themeLbl)}</span>
              <div class="appearance-tile-grid-3">
                ${renderTileBtn({ active: curTheme === 'auto', attr: 'set-theme', val: 'auto', icon: THEME_ICONS.auto, label: d.settings.themeAutoShort, title: d.settings.themeAuto })}
                ${renderTileBtn({ active: curTheme === 'light', attr: 'set-theme', val: 'light', icon: THEME_ICONS.light, label: d.settings.themeLight })}
                ${renderTileBtn({ active: curTheme === 'dark', attr: 'set-theme', val: 'dark', icon: THEME_ICONS.dark, label: d.settings.themeDark })}
              </div>
            </div>

            <div class="appearance-section">
              <span class="field-label">${escapeHtml(d.settings.viewModeLbl)}</span>
              <div class="appearance-tile-grid-3">
                ${renderTileBtn({ active: curViewMode === 'grid', attr: 'set-viewmode', val: 'grid', icon: VIEWMODE_ICONS.grid, label: d.settings.viewCards })}
                ${renderTileBtn({ active: curViewMode === 'compact', attr: 'set-viewmode', val: 'compact', icon: VIEWMODE_ICONS.compact, label: d.settings.viewCompact })}
                ${renderTileBtn({ active: curViewMode === 'list', attr: 'set-viewmode', val: 'list', icon: VIEWMODE_ICONS.list, label: d.settings.viewList })}
              </div>
            </div>

            <div class="appearance-section">
              <span class="field-label">${escapeHtml(d.settings.accentLbl)}</span>
              <div class="glass-panel accent-swatch-bar">
                ${Object.entries(ACCENT_PRESETS)
                  .map(
                    ([key, cfg]) => `
                  <button type="button" class="accent-swatch-btn ${curAccent === key ? 'active' : ''}" data-set-accent="${key}" style="background:${cfg.hex};" title="${escapeHtml(cfg.label)}"></button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="appearance-section">
              <span class="field-label">${escapeHtml(d.settings.zoomLbl)}</span>
              <div class="zoom-control-row">
                <button id="btn-zoom-dec" type="button" class="glass-panel zoom-step-btn" title="−">−</button>
                <span id="lbl-zoom-val" class="glass-panel zoom-val-box">${curZoom} %</span>
                <button id="btn-zoom-inc" type="button" class="glass-panel zoom-step-btn" title="+">+</button>
                <button id="btn-zoom-reset" type="button" class="glass-panel zoom-reset-btn">${escapeHtml(d.settings.zoomReset)}</button>
              </div>
            </div>

            <div class="appearance-section" style="position:relative;z-index:${state.openDropdown === 'lang' ? 40 : 20};">
              <span class="field-label">${escapeHtml(d.settings.langLbl)}</span>
              <div class="glass-dd">
                <button type="button" class="glass-dd-btn" data-dd-toggle="lang">
                  <span>${escapeHtml(curLangLbl)}</span><span>▾</span>
                </button>
                ${
                  state.openDropdown === 'lang'
                    ? `<div class="glass-dd-menu">
                        ${langOpts
                          .map(
                            ([val, lbl]) => `
                          <button type="button" class="glass-dd-item ${(state.settings.lang || 'auto') === val ? 'active' : ''}" data-dd-pick="lang" data-dd-val="${val}">
                            <span>${escapeHtml(lbl)}</span>${(state.settings.lang || 'auto') === val ? '<span>✓</span>' : ''}
                          </button>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>

          <!-- Right Column (Babel Echo / Babel Hub layout): Framed Wallpaper Gallery (Babel Assets API) -->
          <div class="gen-right-col">
            <span class="field-label">${escapeHtml(d.settings.wallpaperLbl)}</span>
            <div class="wallpaper-grid">
              ${assetCards}
              ${bingCard}
              ${customCard}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (state.settingsTab === 'storage') {
    const fsAvail = isFileSystemAccessSupported();
    const providers = listStorageProviders();
    const activeProv = getActiveCloudProvider();
    const activeConnected = activeProv.isConnected();
    const activeEmail = activeProv.getEmail();
    const autoSaveStatus =
      state.cloudSaveState === 'saving'
        ? 'Enregistrement en cours…'
        : state.lastCloudSaveAt
          ? `Dernier enregistrement : ${new Date(state.lastCloudSaveAt).toLocaleTimeString('fr-FR')}`
          : state.cloudSaveState === 'error'
            ? `Erreur : ${state.lastCloudError || 'échec du dernier enregistrement'}`
            : 'Prêt pour enregistrement automatique';

    return `
      ${mobBackBar}
      <div class="settings-flat-view">
        <div class="screen-head screen-head-bar" style="display:flex; flex-direction:column; gap:4px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <h2 class="panel-title">☁ ${escapeHtml(d.settings.storageTitle)}</h2>
            <span class="badge-chip ${activeProv.supportsAutoSave ? (activeConnected ? 'chip-green' : 'chip-amber') : 'chip-cyan'}" style="flex-shrink:0;">
              ${activeProv.supportsAutoSave ? (activeConnected ? `● ${escapeHtml(activeProv.name)}` : `${escapeHtml(activeProv.name)} non connecté`) : 'Local uniquement'}
            </span>
          </div>
          <p class="panel-sub" style="margin:0;">${escapeHtml(d.settings.storageSub)}</p>
        </div>

        <!-- Extensible Cloud Storage Providers (Google Drive, OneDrive, Local — frameless, actions inside active card) -->
        <div class="provider-grid">
          ${providers
            .map((p) => {
              const isSelected = (state.settings.storageProvider || 'googleDrive') === p.id;
              const conn = p.supportsAutoSave && p.isConnected();
              const actionsHtml = !isSelected
                ? ''
                : p.supportsAutoSave
                  ? conn
                    ? `
                      <div style="padding-top:9px; margin-top:4px; border-top:1px solid var(--glass-border); display:flex; flex-direction:column; gap:8px;">
                        <div style="font-size:11.5px; color:var(--text-dim); line-height:1.4;">
                          <strong style="color:var(--text-main);">Sauvegarde automatique active</strong> · ${escapeHtml(autoSaveStatus)}${activeEmail ? `<br>${escapeHtml(activeEmail)}` : ''}
                        </div>
                        <div class="btn-row" style="gap:6px;">
                          <button type="button" class="glass-btn glass-btn-primary" id="btn-cloud-save-now" ${state.cloudBusy ? 'disabled' : ''} style="padding:6px 10px; font-size:11.5px;">
                            ${state.cloudBusy ? '⏳ Synchronisation…' : '☁ Sauvegarder maintenant'}
                          </button>
                          <button type="button" class="glass-btn" id="btn-cloud-restore-now" ${state.cloudBusy ? 'disabled' : ''} style="padding:6px 10px; font-size:11.5px;">
                            ⬇ Restaurer
                          </button>
                          <button type="button" class="glass-btn glass-btn-danger" id="btn-cloud-disconnect" ${state.cloudBusy ? 'disabled' : ''} style="padding:6px 10px; font-size:11.5px;">
                            Déconnecter
                          </button>
                        </div>
                      </div>
                    `
                    : `
                      <div style="padding-top:9px; margin-top:4px; border-top:1px solid var(--glass-border); display:flex; flex-wrap:wrap; gap:6px;">
                        <button type="button" class="glass-btn glass-btn-primary" id="btn-cloud-connect" ${state.cloudBusy ? 'disabled' : ''} style="padding:7px 12px; font-size:12px;">
                          ${state.cloudBusy ? '⏳ Connexion…' : `Connecter ${escapeHtml(p.name)}`}
                        </button>
                      </div>
                    `
                  : fsAvail
                    ? `
                      <div style="padding-top:9px; margin-top:4px; border-top:1px solid var(--glass-border); display:flex; flex-direction:column; gap:8px;">
                        ${state.linkedFileName ? `<div class="badge-chip chip-green" style="align-self:flex-start;">📄 ${escapeHtml(state.linkedFileName)}</div>` : ''}
                        <div class="btn-row" style="gap:6px;">
                          <button type="button" class="glass-btn glass-btn-primary" id="btn-link-file" style="padding:6px 11px; font-size:12px;">📄 ${escapeHtml(d.settings.btnLinkFile)}</button>
                          ${state.linkedFileName ? `<button type="button" class="glass-btn" id="btn-save-file" style="padding:6px 10px; font-size:11.5px;">Sauvegarder</button><button type="button" class="glass-btn" id="btn-load-file" style="padding:6px 10px; font-size:11.5px;">Charger</button>` : ''}
                        </div>
                      </div>
                    `
                    : '';
              return `
                <div role="button" tabindex="0" class="provider-card ${isSelected ? 'active' : ''}" data-pick-provider="${escapeHtml(p.id)}">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <strong style="font-size:13px;">${p.icon} ${escapeHtml(p.name)}</strong>
                    <span style="font-size:11px; opacity:0.86;">${conn ? '● Connecté' : escapeHtml(p.badge || '')}</span>
                  </div>
                  <span style="font-size:11.5px; color:var(--text-muted); line-height:1.4; flex:1;">${escapeHtml(p.description)}</span>
                  ${actionsHtml}
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <div>
            <strong style="font-size:13.5px;">${escapeHtml(d.settings.storageFileTitle)}</strong>
            <p class="panel-sub">${escapeHtml(d.settings.storageFileDesc)}</p>
          </div>
          <div class="btn-row">
            <button type="button" class="glass-btn" id="btn-download-json">${escapeHtml(d.settings.btnDownloadJson)}</button>
            <button type="button" class="glass-btn" id="btn-import-json">${escapeHtml(d.settings.btnImportJson)}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (state.settingsTab === 'security') {
    const bioAvail = isWebAuthnSupported();
    const hasPin = Boolean(state.settings.pinHash);
    return `
      ${mobBackBar}
      <div class="settings-flat-view">
        <div class="panel-header screen-head-bar">
          <div>
            <h2 class="panel-title">🛡 ${escapeHtml(d.settings.securityTitle)}</h2>
            <p class="panel-sub">${escapeHtml(d.settings.securitySub)}</p>
          </div>
          <span class="badge-chip ${bioActive ? 'chip-green' : 'chip-amber'}">${escapeHtml(bioActive ? d.settings.bioActive : d.settings.bioInactive)}</span>
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <strong style="font-size:13.5px;">${escapeHtml(getBioTitle(d))}</strong>
          <p class="panel-sub" style="color:var(--text-muted);">${escapeHtml(bioAvail ? d.settings.bioDesc : d.settings.bioUnavailable)}</p>
          <div class="btn-row">
            <button type="button" class="glass-btn ${bioActive ? 'glass-btn-danger' : 'glass-btn-primary'}" id="btn-toggle-bio" ${!bioAvail && !bioActive ? 'disabled' : ''}>
              ${escapeHtml(bioActive ? d.settings.bioDisable : d.settings.bioEnable)}
            </button>
          </div>
        </div>

        <div class="glass-card panel-pad" style="padding:14px;">
          <strong style="font-size:13.5px;">${escapeHtml(d.settings.pinTitle)}</strong>
          <p class="panel-sub" style="color:var(--text-muted);">${escapeHtml(d.settings.pinDesc)}</p>
          <div class="btn-row">
            <input id="inp-new-pin" type="password" inputmode="numeric" maxlength="8" class="glass-input mono" placeholder="${escapeHtml(d.settings.pinPlaceholder)}" style="width:170px;" />
            <button type="button" class="glass-btn" id="btn-set-pin">${escapeHtml(d.settings.pinSave)}</button>
            ${hasPin ? `<button type="button" class="glass-btn glass-btn-danger" id="btn-clear-pin">${escapeHtml(d.settings.pinClear)}</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  // Version & Appareil
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent || '';
  const osLabel = /Windows NT 10/i.test(ua)
    ? 'Windows 10 / 11'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Linux/i.test(ua)
          ? 'Linux'
          : navigator.platform || '—';
  const browserLabel = /Edg\//.test(ua)
    ? 'Microsoft Edge'
    : /Chrome\//.test(ua)
      ? 'Google Chrome / Chromium'
      : /Firefox\//.test(ua)
        ? 'Mozilla Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Web Browser';
  const dpr = window.devicePixelRatio ? ` @${Number(window.devicePixelRatio.toFixed(2))}x` : '';
  const viewportStr = `${window.innerWidth} × ${window.innerHeight} px / ${screen.width} × ${screen.height} px${dpr}`;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '—';
  const hwStr = [
    navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} CPU` : '',
    navigator.deviceMemory ? `${navigator.deviceMemory} Go RAM` : ''
  ]
    .filter(Boolean)
    .join(' · ') || '—';

  const appRows = [
    [d.settings.aboutVersion, `v${APP_CONFIG.appVersion} (${APP_CONFIG.buildDate})`],
    [d.settings.aboutMode, isStandalone ? d.settings.aboutModePwa : d.settings.aboutModeWeb]
  ];
  const deviceRows = [
    [d.settings.aboutOs, osLabel],
    [d.settings.aboutForm, isPhoneViewport() ? d.settings.aboutFormPhone : d.settings.aboutFormDesktop],
    [d.settings.aboutBrowser, browserLabel],
    [d.settings.aboutViewport, viewportStr],
    [d.settings.aboutLangTz, `${navigator.language || '—'} · ${tz}`],
    [d.settings.aboutNetwork, navigator.onLine ? d.settings.aboutOnline : d.settings.aboutOffline],
    [d.settings.aboutHw, hwStr],
    [
      d.settings.aboutCaps,
      `Biométrie ${isWebAuthnSupported() ? '✓' : '✕'} · Fichiers locaux ${isFileSystemAccessSupported() ? '✓' : '✕'}`
    ]
  ];
  if (state.storageEstimateText) {
    deviceRows.push([d.settings.aboutStorage, state.storageEstimateText]);
  }

  const rowsHtml = (rows) =>
    rows
      .map(
        ([k, v]) => `
      <div class="info-row">
        <span class="info-key">${escapeHtml(k)}</span>
        <span class="info-val mono">${escapeHtml(v)}</span>
      </div>`
      )
      .join('');

  return `
    ${mobBackBar}
    <div class="settings-flat-view">
      <div class="panel-header screen-head-bar">
        <div>
          <h2 class="panel-title">ⓘ ${escapeHtml(d.settings.aboutTitle)}</h2>
          <p class="panel-sub">${escapeHtml(d.settings.aboutSub)}</p>
        </div>
        <button type="button" class="glass-btn" id="btn-copy-about">${escapeHtml(d.settings.aboutCopy)}</button>
      </div>

      <div class="glass-card panel-pad" style="padding:14px; gap:4px;">
        <div class="sidebar-section-title" style="padding:0 0 4px;">${escapeHtml(d.settings.aboutAppSection)}</div>
        ${rowsHtml(appRows)}
      </div>

      <div class="glass-card panel-pad" style="padding:14px; gap:4px;">
        <div class="sidebar-section-title" style="padding:0 0 4px;">${escapeHtml(d.settings.aboutDeviceSection)}</div>
        ${rowsHtml(deviceRows)}
      </div>
    </div>
  `;
}

/* ---------- Browser / Android Back History & Overlay Stack ---------- */
let historySeq = 0;
let historyApplyingPop = false;
let suppressPopCount = 0;
let overlayPopTimer = null;

function isBioModalOpen() {
  const m = $('bio-setup-modal');
  return Boolean(m && !m.classList.contains('hidden'));
}

function isLockScreenOpen() {
  const m = $('lock-screen');
  return Boolean(m && !m.classList.contains('hidden'));
}

function hasOpenOverlay() {
  return Boolean(
    isBioModalOpen() ||
    state.leaveGroupsModal ||
    state.groupInfoModalGroupId ||
    state.feedModalPhotoId ||
    state.pubLogModalOpen ||
    state.openChannelColorId ||
    state.openGroupPopoverId ||
    state.syncMenuOpen ||
    state.mobilePickerOpen ||
    state.openDropdown ||
    state.openBulkDd ||
    state.openSearchKey
  );
}

function captureViewSnapshot() {
  return {
    view: state.view,
    settingsTab: state.settingsTab,
    selectedFanId: state.selectedFanId,
    fanDetailTab: state.fanDetailTab,
    fanDetailRecipCat: state.fanDetailRecipCat,
    prevBeforeFan: state.prevBeforeFan,
    prevStatsView: state.prevStatsView,
    feedFilter: state.feedFilter,
    feedRecipFilter: state.feedRecipFilter,
    evolutionsSub: state.evolutionsSub,
    fanSort: state.fanSort,
    recipSub: state.recipSub,
    retentionSub: state.retentionSub,
    photoSort: state.photoSort,
    albumsSub: state.albumsSub,
    commentsSub: state.commentsSub,
    mobilePhotoHome: state.mobilePhotoHome,
    mobileFeedHome: state.mobileFeedHome,
    mobileEvolutionsHome: state.mobileEvolutionsHome,
    mobileFansHome: state.mobileFansHome,
    mobileRetentionHome: state.mobileRetentionHome,
    mobileRecipHome: state.mobileRecipHome,
    mobileAlbumsHome: state.mobileAlbumsHome,
    mobileCommentsHome: state.mobileCommentsHome
  };
}

function sameViewSnapshot(a, b) {
  if (!a || !b) return false;
  if (a.view !== b.view) return false;
  if (a.view === 'settings' && a.settingsTab !== b.settingsTab) return false;
  if (a.view === 'fanDetail' && a.selectedFanId !== b.selectedFanId) return false;
  if (a.view === 'photos' && (Boolean(a.mobilePhotoHome) !== Boolean(b.mobilePhotoHome) || a.photoSort !== b.photoSort)) return false;
  if (a.view === 'feed' && (Boolean(a.mobileFeedHome) !== Boolean(b.mobileFeedHome) || a.feedFilter !== b.feedFilter || (a.feedRecipFilter || 'all') !== (b.feedRecipFilter || 'all'))) return false;
  if (a.view === 'evolutions' && (Boolean(a.mobileEvolutionsHome) !== Boolean(b.mobileEvolutionsHome) || a.evolutionsSub !== b.evolutionsSub)) return false;
  if (a.view === 'fans' && (Boolean(a.mobileFansHome) !== Boolean(b.mobileFansHome) || a.fanSort !== b.fanSort)) return false;
  if (a.view === 'retention' && (Boolean(a.mobileRetentionHome) !== Boolean(b.mobileRetentionHome) || a.retentionSub !== b.retentionSub)) return false;
  if (a.view === 'reciprocity' && (Boolean(a.mobileRecipHome) !== Boolean(b.mobileRecipHome) || a.recipSub !== b.recipSub)) return false;
  if (a.view === 'albums' && (Boolean(a.mobileAlbumsHome) !== Boolean(b.mobileAlbumsHome) || a.albumsSub !== b.albumsSub)) return false;
  if (a.view === 'comments' && (Boolean(a.mobileCommentsHome) !== Boolean(b.mobileCommentsHome) || a.commentsSub !== b.commentsSub)) return false;
  return true;
}

function syncOverlayHistory() {
  if (historyApplyingPop) return;
  const open = hasOpenOverlay();
  const isOverlayEntry = window.history.state?.bfKind === 'overlay';
  if (open) {
    if (overlayPopTimer) {
      clearTimeout(overlayPopTimer);
      overlayPopTimer = null;
    }
    if (!isOverlayEntry) {
      try {
        window.history.pushState({ bfKind: 'overlay', idx: historySeq }, '');
      } catch {
        // ignore
      }
    }
  } else if (isOverlayEntry && !overlayPopTimer) {
    overlayPopTimer = setTimeout(() => {
      overlayPopTimer = null;
      if (!historyApplyingPop && !hasOpenOverlay() && window.history.state?.bfKind === 'overlay') {
        suppressPopCount++;
        try {
          window.history.back();
        } catch {
          suppressPopCount = Math.max(0, suppressPopCount - 1);
        }
      }
    }, 0);
  }
}

function commitViewHistory() {
  if (historyApplyingPop) return;
  if (overlayPopTimer) {
    clearTimeout(overlayPopTimer);
    overlayPopTimer = null;
  }
  const snap = captureViewSnapshot();
  const cur = window.history.state;
  try {
    if (cur?.bfKind === 'overlay') {
      window.history.replaceState({ bfKind: 'view', idx: ++historySeq, snap }, '');
    } else if (!cur || cur.bfKind !== 'view') {
      window.history.replaceState({ bfKind: 'view', idx: historySeq, snap }, '');
    } else if (!sameViewSnapshot(cur.snap, snap)) {
      window.history.pushState({ bfKind: 'view', idx: ++historySeq, snap }, '');
    } else {
      window.history.replaceState({ bfKind: 'view', idx: cur.idx ?? historySeq, snap }, '');
    }
  } catch {
    // ignore
  }
}

function closeTopOverlay() {
  if (state.feedModalFullscreen) {
    toggleFeedPhotoFullscreen(false);
    return true;
  }
  if (state.feedModalPhotoId) {
    closeFeedPhotoModal();
    return true;
  }
  if (state.leaveGroupsModal) {
    if (state.leaveGroupsModal.phase !== 'running') {
      closeLeaveGroupsModal(state);
    }
    return true;
  }
  if (state.groupInfoModalGroupId) {
    closeGroupInfoModal(state);
    return true;
  }
  if (isBioModalOpen()) {
    $('bio-setup-modal').classList.add('hidden');
    return true;
  }
  if (state.pubLogModalOpen) {
    closePubLogModal(state);
    return true;
  }
  if (state.openChannelColorId) {
    closeChannelColorPopover(state);
    return true;
  }
  if (state.openGroupPopoverId) {
    closeGroupChannelsPopover(state);
    return true;
  }
  if (state.syncMenuOpen) {
    closeSyncMenu();
    return true;
  }
  if (state.openDropdown || state.openBulkDd) {
    state.openDropdown = null;
    state.openBulkDd = false;
    renderAll();
    return true;
  }
  if (state.openSearchKey) {
    state.openSearchKey = null;
    renderAll();
    return true;
  }
  if (state.mobilePickerOpen) {
    state.mobilePickerOpen = false;
    renderMobilePicker();
    return true;
  }
  return false;
}

function restoreViewSnapshot(snap) {
  if (!snap || !snap.view) return;
  state.view = snap.view;
  if (snap.settingsTab) state.settingsTab = snap.settingsTab;
  state.selectedFanId = snap.selectedFanId ?? null;
  if (snap.fanDetailTab) state.fanDetailTab = snap.fanDetailTab;
  state.fanDetailRecipCat = snap.fanDetailRecipCat ?? null;
  if (snap.prevBeforeFan) state.prevBeforeFan = snap.prevBeforeFan;
  if (snap.prevStatsView) state.prevStatsView = snap.prevStatsView;
  if (snap.feedFilter) state.feedFilter = snap.feedFilter;
  if (snap.feedRecipFilter) state.feedRecipFilter = snap.feedRecipFilter;
  if (snap.evolutionsSub) state.evolutionsSub = snap.evolutionsSub;
  if (snap.fanSort) state.fanSort = snap.fanSort;
  if (snap.recipSub) state.recipSub = snap.recipSub;
  if (snap.retentionSub) state.retentionSub = snap.retentionSub;
  if (snap.photoSort) state.photoSort = snap.photoSort;
  if (snap.albumsSub) state.albumsSub = snap.albumsSub;
  if (snap.commentsSub) state.commentsSub = snap.commentsSub;
  if (typeof snap.mobilePhotoHome === 'boolean') state.mobilePhotoHome = snap.mobilePhotoHome;
  if (typeof snap.mobileFeedHome === 'boolean') state.mobileFeedHome = snap.mobileFeedHome;
  if (typeof snap.mobileEvolutionsHome === 'boolean') state.mobileEvolutionsHome = snap.mobileEvolutionsHome;
  if (typeof snap.mobileFansHome === 'boolean') state.mobileFansHome = snap.mobileFansHome;
  if (typeof snap.mobileRetentionHome === 'boolean') state.mobileRetentionHome = snap.mobileRetentionHome;
  if (typeof snap.mobileRecipHome === 'boolean') state.mobileRecipHome = snap.mobileRecipHome;
  if (typeof snap.mobileAlbumsHome === 'boolean') state.mobileAlbumsHome = snap.mobileAlbumsHome;
  if (typeof snap.mobileCommentsHome === 'boolean') state.mobileCommentsHome = snap.mobileCommentsHome;

  state.mobilePickerOpen = false;
  state.mobileSettingsHome = false;
  state.openDropdown = null;
  state.openBulkDd = false;
  state.openSearchKey = null;
  closeSyncMenu();
  closeChannelColorPopover(state);
  closeGroupChannelsPopover(state);
  closeLeaveGroupsModal(state, true);
  closeGroupInfoModal(state);
  closePubLogModal(state);

  if (state.view === 'settings') {
    ensureSidebarSectionOpen('parametres');
  } else if (state.view === 'groups' || state.view === 'publish') {
    ensureSidebarSectionOpen('publication');
  } else if (state.view !== 'fanDetail') {
    ensureSidebarSectionOpen('analyses');
  }

  if (state.view === 'settings' && (state.settingsTab === 'about' || state.settingsTab === 'storage')) {
    refreshStorageEstimate();
  }
  if (state.view === 'settings' && state.settingsTab === 'appearance') {
    if (isBabelAssetsStale()) refreshBabelAssetsWallpapers();
    refreshBingDailyImage(isBingCacheStale());
  }
  if (state.view === 'fanDetail' && state.selectedFanId) {
    loadUserRecentPhotos(state.selectedFanId);
  }
  renderAll();
  if (state.view === 'publish') {
    preloadVisiblePublishPhotoPools(getPublicationCtx());
  }
  if (state.view === 'photos') {
    preloadVisiblePhotosStatsPools();
  }
}

function handleHistoryPopState(e) {
  if (suppressPopCount > 0) {
    suppressPopCount--;
    return;
  }
  if (isLockScreenOpen()) {
    try {
      window.history.pushState(e.state || { bfKind: 'view', idx: historySeq, snap: captureViewSnapshot() }, '');
    } catch {
      // ignore
    }
    return;
  }
  historyApplyingPop = true;
  try {
    if (hasOpenOverlay()) {
      closeTopOverlay();
      if (hasOpenOverlay()) {
        try {
          window.history.pushState({ bfKind: 'overlay', idx: historySeq }, '');
        } catch {
          // ignore
        }
      }
      return;
    }
    if (e.state?.bfKind === 'view' && e.state.snap) {
      restoreViewSnapshot(e.state.snap);
    } else if (e.state?.bfKind === 'overlay') {
      // Forwarded onto a stale overlay entry: normalize to current view
      try {
        window.history.replaceState({ bfKind: 'view', idx: historySeq, snap: captureViewSnapshot() }, '');
      } catch {
        // ignore
      }
    }
  } finally {
    historyApplyingPop = false;
  }
}

state._onOverlayChange = syncOverlayHistory;

let topbarResizeObserver = null;
let lastObservedTopbarW = -1;

function syncTopbarPeriodFit() {
  const topbar = $('app-topbar');
  const btn = $('btn-period-top');
  const lbl = $('lbl-period-top');
  const left = topbar?.querySelector('.topbar-left');
  const actions = topbar?.querySelector('.topbar-actions');
  const brandTitle = $('brand-title');
  const brandSub = $('brand-subtitle');
  if (!topbar || !btn || !left || !actions) return;

  // Disable transitions while measuring so width/padding/gap are always measured at their final settled values
  btn.style.transition = 'none';
  btn.classList.remove('is-icon-only');
  void btn.offsetWidth;

  const zoomScale = Math.max(0.85, Math.min(1.2, (Number(state.settings.uiZoom) || 100) / 100));
  const cs = getComputedStyle(topbar);
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const gap = parseFloat(cs.columnGap || cs.gap) || 12;
  const maxVisibleW = Math.floor(window.innerWidth / zoomScale);
  const availW = Math.min(topbar.clientWidth, maxVisibleW) - padX;

  const leftCs = getComputedStyle(left);
  const leftGap = parseFloat(leftCs.columnGap || leftCs.gap) || 10;
  let leftNeeded = 0;
  let visibleLeftCount = 0;
  for (const child of left.children) {
    if (getComputedStyle(child).display === 'none') continue;
    visibleLeftCount++;
    if (child.id === 'brand-home-btn' && brandTitle) {
      const subVis = brandSub && getComputedStyle(brandSub).display !== 'none';
      const subW = subVis ? Math.min(brandSub.scrollWidth, 180) : 0;
      leftNeeded += Math.ceil(Math.max(brandTitle.scrollWidth, subW));
    } else {
      leftNeeded += Math.ceil(child.offsetWidth);
    }
  }
  if (visibleLeftCount > 1) leftNeeded += leftGap * (visibleLeftCount - 1);

  const actionsNeeded = Math.ceil(actions.offsetWidth);
  const titleTruncated = brandTitle ? brandTitle.scrollWidth > brandTitle.clientWidth + 1 : false;
  const lblTruncated = lbl ? lbl.scrollWidth > lbl.clientWidth + 1 : false;
  const overflows = leftNeeded + gap + actionsNeeded > availW - 4 || titleTruncated || lblTruncated;

  btn.classList.toggle('is-icon-only', overflows);
  void btn.offsetWidth;
  btn.style.transition = '';

  const activeLbl = getActivePeriodLabel();
  const periodTitle = t().period?.title || 'Période d’analyse';
  const titleText = `${periodTitle} : ${activeLbl}`;
  btn.title = titleText;
  btn.setAttribute('aria-label', titleText);
}

function initTopbarResizeObserver() {
  if (topbarResizeObserver || typeof ResizeObserver === 'undefined') return;
  const topbar = $('app-topbar');
  if (!topbar) return;
  topbarResizeObserver = new ResizeObserver((entries) => {
    const w = Math.round(entries[0]?.contentRect?.width || 0);
    if (w && w !== lastObservedTopbarW) {
      lastObservedTopbarW = w;
      syncTopbarHeight();
    }
  });
  topbarResizeObserver.observe(topbar);
}

function syncTopbarHeight() {
  initTopbarResizeObserver();
  syncTopbarPeriodFit();
  const tb = document.querySelector('.topbar');
  if (tb) {
    const zoomScale = Math.max(0.85, Math.min(1.2, (Number(state.settings.uiZoom) || 100) / 100));
    const topbarH = tb.getBoundingClientRect().height / zoomScale;
    document.documentElement.style.setProperty('--topbar-h', `${Math.max(0, topbarH - 0.5).toFixed(2)}px`);
  }
}

let lastRenderedRouteKey = '';

function getCurrentRouteKey() {
  return [
    state.view,
    state.view === 'settings' ? state.settingsTab : '',
    state.view === 'fanDetail' ? (state.selectedFanId || '') : '',
    state.view === 'feed' ? `${state.feedFilter}:${state.feedRecipFilter || 'all'}:${state.mobileFeedHome ? 1 : 0}` : '',
    state.view === 'evolutions' ? `${state.evolutionsSub}:${state.mobileEvolutionsHome ? 1 : 0}` : '',
    state.view === 'fans' ? `${state.fanSort}:${state.mobileFansHome ? 1 : 0}` : '',
    state.view === 'retention' ? `${state.retentionSub}:${state.mobileRetentionHome ? 1 : 0}` : '',
    state.view === 'reciprocity' ? `${state.recipSub}:${state.mobileRecipHome ? 1 : 0}` : '',
    state.view === 'photos' ? `${state.photoSort}:${state.mobilePhotoHome ? 1 : 0}` : '',
    state.view === 'albums' ? `${state.albumsSub}:${state.mobileAlbumsHome ? 1 : 0}` : '',
    state.view === 'comments' ? `${state.commentsSub}:${state.mobileCommentsHome ? 1 : 0}` : '',
    state.view === 'groups' ? (state.groupFilter || 'all') : ''
  ].join('|');
}

function renderAll() {
  const container = $('view-content');
  const nextRouteKey = getCurrentRouteKey();
  const sameRoute = Boolean(lastRenderedRouteKey) && nextRouteKey === lastRenderedRouteKey;
  const prevWinY = sameRoute ? window.scrollY : 0;
  const prevViewScrollTop = sameRoute && container ? container.scrollTop : 0;
  const prevPanelScrollTop = sameRoute && container ? (container.querySelector('.panel-scroll-body')?.scrollTop || 0) : 0;
  const prevWpScrollTop = sameRoute && container ? (container.querySelector('.wallpaper-grid')?.scrollTop || 0) : 0;
  const prevGroupListScrollTop = sameRoute && container ? (container.querySelector('.group-list-scroll')?.scrollTop || 0) : 0;
  const prevChannelsScrollTop = sameRoute && container ? (container.querySelector('.channels-scroll')?.scrollTop || 0) : 0;
  const prevPubChScrollTop = sameRoute && container ? (container.querySelector('.pub-channels-wrap')?.scrollTop || 0) : 0;
  const prevPubRefScrollTop = sameRoute && container ? (container.querySelector('.pub-ref-photo-grid')?.scrollTop || 0) : 0;

  let prevFocus = null;
  if (sameRoute && container && document.activeElement && container.contains(document.activeElement)) {
    const ae = document.activeElement;
    if ((ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && ae.id) {
      let start = null;
      let end = null;
      let dir = 'none';
      try {
        start = ae.selectionStart;
        end = ae.selectionEnd;
        dir = ae.selectionDirection || 'none';
      } catch {
        // Ignore input types without selectionStart (e.g. checkbox, color)
      }
      prevFocus = { id: ae.id, start, end, dir };
    }
  }

  renderTopbar();
  renderSidebar();
  renderMobilePicker();

  try {
    if (state.view === 'overview') container.innerHTML = renderOverview();
    else if (state.view === 'feed') container.innerHTML = renderFeed();
    else if (state.view === 'evolutions') container.innerHTML = renderEvolutions();
    else if (state.view === 'fans') container.innerHTML = renderFans();
    else if (state.view === 'fanDetail') container.innerHTML = renderFanDetail();
    else if (state.view === 'retention') container.innerHTML = renderRetention();
    else if (state.view === 'reciprocity') container.innerHTML = renderReciprocity();
    else if (state.view === 'photos') container.innerHTML = renderPhotos();
    else if (state.view === 'albums') container.innerHTML = renderAlbums();
    else if (state.view === 'comments') container.innerHTML = renderComments();
    else if (state.view === 'groups') container.innerHTML = renderGroupsView(getPublicationCtx());
    else if (state.view === 'publish') { state.view = 'photos'; container.innerHTML = renderPhotos(); }
    else if (state.view === 'settings') container.innerHTML = renderSettings();
  } catch (err) {
    console.error('[Babel Flickr] renderAll view error:', err);
    container.innerHTML = `<div class="glass-panel panel-pad"><p style="margin:0; font-size:13px; color:var(--text-muted);">Erreur d’affichage : ${escapeHtml(err?.message || String(err))}</p></div>`;
  }

  lastRenderedRouteKey = nextRouteKey;
  wireDynamicEvents();
  if (prevFocus && container) {
    const restored = document.getElementById(prevFocus.id);
    if (restored && container.contains(restored) && document.activeElement !== restored) {
      try {
        restored.focus({ preventScroll: true });
        if (typeof prevFocus.start === 'number' && typeof prevFocus.end === 'number') {
          restored.setSelectionRange(prevFocus.start, prevFocus.end, prevFocus.dir);
        }
      } catch {
        // Ignore non-selectable inputs
      }
    }
  }
  if (state.feedModalPhotoId) renderFeedPhotoModal();
  syncOverlayHistory();
  syncTopbarHeight();

  if (sameRoute) {
    const restoreScroll = () => {
      if (prevViewScrollTop > 0 && container) container.scrollTop = prevViewScrollTop;
      const panelEl = container?.querySelector('.panel-scroll-body');
      if (prevPanelScrollTop > 0 && panelEl) panelEl.scrollTop = prevPanelScrollTop;
      const wpEl = container?.querySelector('.wallpaper-grid');
      if (prevWpScrollTop > 0 && wpEl) wpEl.scrollTop = prevWpScrollTop;
      const grpEl = container?.querySelector('.group-list-scroll');
      if (prevGroupListScrollTop > 0 && grpEl) grpEl.scrollTop = prevGroupListScrollTop;
      const chEl = container?.querySelector('.channels-scroll');
      if (prevChannelsScrollTop > 0 && chEl) chEl.scrollTop = prevChannelsScrollTop;
      const pubChEl = container?.querySelector('.pub-channels-wrap');
      if (prevPubChScrollTop > 0 && pubChEl) pubChEl.scrollTop = prevPubChScrollTop;
      const pubRefEl = container?.querySelector('.pub-ref-photo-grid');
      if (prevPubRefScrollTop > 0 && pubRefEl) pubRefEl.scrollTop = prevPubRefScrollTop;
      if (prevWinY > 0 && Math.abs(window.scrollY - prevWinY) > 1) {
        window.scrollTo(0, prevWinY);
      }
    };
    restoreScroll();
    requestAnimationFrame(() => {
      restoreScroll();
      syncTopbarHeight();
    });
  } else {
    if (container) container.scrollTop = 0;
    if (window.scrollY > 0) window.scrollTo(0, 0);
    requestAnimationFrame(syncTopbarHeight);
  }
}

function setView(v, opts = {}) {
  if (v === 'publish') v = 'photos';
  const bypassHub = Boolean(opts.skipMobileHub || opts.preserveRecipSub);
  if (v === 'reciprocity' && !opts.preserveRecipSub) {
    state.recipSub = 'oneway';
  }
  if (v === 'photos') {
    if (opts.skipMobileHub) state.mobilePhotoHome = false;
    else if (!opts.keepPhotoList) state.mobilePhotoHome = true;
  }
  if (v === 'feed') state.mobileFeedHome = !opts.skipMobileHub;
  if (v === 'evolutions') state.mobileEvolutionsHome = !bypassHub;
  if (v === 'fans') state.mobileFansHome = !bypassHub;
  if (v === 'retention') state.mobileRetentionHome = !bypassHub;
  if (v === 'reciprocity') state.mobileRecipHome = !bypassHub;
  if (v === 'albums') state.mobileAlbumsHome = !bypassHub;
  if (v === 'comments') state.mobileCommentsHome = !bypassHub;
  state.view = v;
  state.mobilePickerOpen = false;
  state.mobileSettingsHome = false;
  state.openDropdown = null;
  state.openBulkDd = false;
  state.openSearchKey = null;
  closeSyncMenu();
  closeChannelColorPopover(state);
  closeGroupChannelsPopover(state);
  if (v !== 'settings' && v !== 'fanDetail') state.prevStatsView = v;
  if (v === 'groups' || v === 'publish') {
    ensureSidebarSectionOpen('publication');
    persistSettings();
  } else if (v !== 'settings' && v !== 'fanDetail') {
    ensureSidebarSectionOpen('analyses');
    persistSettings();
  }
  if (!opts.skipHistory) commitViewHistory();
  renderAll();
  if (
    v === 'feed' &&
    !state.feedLoading &&
    !state.syncing &&
    !state.dataset?.isDemo &&
    getEffectiveApiKey() &&
    (state.dataset?.user?.nsid || (state.settings.flickrUserInput || '').trim())
  ) {
    const feedAge = Date.now() - Number(state.dataset?.feedSyncedAt || 0);
    const exploreAge = Date.now() - Number(state.dataset?.exploreTodaySyncedAt || 0);
    if (
      !(state.dataset?.feedPhotos || []).length ||
      feedAge > 15 * 60 * 1000 ||
      !(state.dataset?.exploreTodayPhotos || []).length ||
      exploreAge > 30 * 60 * 1000
    ) {
      refreshContactsFeed(true, 'all');
    }
  }
  if (
    v === 'groups' &&
    !state.groupsAutoTried &&
    !state.groupsSyncing &&
    !state.dataset?.isDemo &&
    !(state.dataset?.groups || []).length &&
    getEffectiveApiKey() &&
    (state.dataset?.user?.nsid || (state.settings.flickrUserInput || '').trim())
  ) {
    state.groupsAutoTried = true;
    syncGroupsOnly();
  }
  if (v === 'groups') {
    preloadGroupUserStats(getPublicationCtx());
  }
  if (v === 'publish') {
    preloadVisiblePublishPhotoPools(getPublicationCtx());
  }
  if (v === 'photos') {
    preloadVisiblePhotosStatsPools();
  }
}

let photosStatsPoolsPreloadSeq = 0;

async function preloadVisiblePhotosStatsPools() {
  if (state.view !== 'photos' || state.dataset?.isDemo) return;
  if (isPhoneViewport() && state.mobilePhotoHome) return;
  const apiKey = getEffectiveApiKey();
  if (!apiKey) return;
  const ids = Array.isArray(state._lastPhotoNavIds) ? state._lastPhotoNavIds : [];
  if (!ids.length) return;
  if (!state.dataset.photoPools || typeof state.dataset.photoPools !== 'object') {
    state.dataset.photoPools = {};
  }
  if (!state.photoPoolsCache || typeof state.photoPoolsCache !== 'object') {
    state.photoPoolsCache = {};
  }
  if (!state.photoPoolsFetchedAt || typeof state.photoPoolsFetchedAt !== 'object') {
    state.photoPoolsFetchedAt = {};
  }

  const toFetch = ids
    .filter((pid) => !Array.isArray(state.photoPoolsCache[pid]) && !Array.isArray(state.dataset.photoPools[pid]))
    .slice(0, 36);
  if (!toFetch.length) return;

  const seq = ++photosStatsPoolsPreloadSeq;
  let cursor = 0;
  let loadedCount = 0;
  const concurrency = 4;

  async function worker() {
    while (cursor < toFetch.length) {
      if (seq !== photosStatsPoolsPreloadSeq || state.view !== 'photos') return;
      const pid = toFetch[cursor++];
      try {
        const pools = await fetchPhotoGroups(apiKey, pid, state.dataset.groups || []);
        state.photoPoolsCache[pid] = pools;
        state.dataset.photoPools[pid] = pools;
        state.photoPoolsFetchedAt[pid] = Date.now();
        loadedCount++;
        if (loadedCount % 8 === 0 && seq === photosStatsPoolsPreloadSeq && state.view === 'photos') {
          renderAll();
        }
      } catch {
        // Ignore single-photo context errors during background preload
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker()));
  if (seq !== photosStatsPoolsPreloadSeq) return;

  if (loadedCount > 0) {
    const keys = Object.keys(state.dataset.photoPools);
    if (keys.length > 400) {
      for (const oldKey of keys.slice(0, keys.length - 400)) {
        delete state.dataset.photoPools[oldKey];
      }
    }
    await persistDataset();
    if (state.view === 'photos') renderAll();
  }
}

function jumpFromOverview(view, opts = {}) {
  if (opts.photoSort) state.photoSort = opts.photoSort;
  if (opts.fanSort) state.fanSort = opts.fanSort;
  if (opts.commentsSub) state.commentsSub = opts.commentsSub;
  if (opts.recipSub) state.recipSub = opts.recipSub;
  if (opts.retentionSub) state.retentionSub = opts.retentionSub;
  if (opts.feedFilter) state.feedFilter = opts.feedFilter;
  if (opts.evolutionsSub) state.evolutionsSub = opts.evolutionsSub;
  if (opts.albumsSub) state.albumsSub = opts.albumsSub;
  setView(view, { preserveRecipSub: true, keepPhotoList: true, skipMobileHub: true });
}

function openSettings(tab, mobileHome = false) {
  if (state.view !== 'settings') {
    state.prevStatsView = state.view === 'fanDetail' ? state.prevBeforeFan : state.view;
  }
  state.settingsTab = tab;
  state.view = 'settings';
  state.mobilePickerOpen = false;
  state.mobileSettingsHome = false;
  state.openDropdown = null;
  closeSyncMenu();
  ensureSidebarSectionOpen('parametres');
  persistSettings();
  commitViewHistory();
  if (tab === 'about' || tab === 'storage') refreshStorageEstimate();
  if (tab === 'api' && !state.relayOAuthStatus && getGasRelayUrl()) checkRelayOAuthStatus(true);
  renderAll();
  if (tab === 'appearance') {
    if (isBabelAssetsStale()) refreshBabelAssetsWallpapers();
    refreshBingDailyImage(isBingCacheStale());
  }
}

function closeSettings() {
  state.mobileSettingsHome = false;
  setView(state.prevStatsView || 'overview', { preserveRecipSub: true });
}

function openFan(nsid, preferredTab = null, recipCat = null) {
  state.prevBeforeFan = state.view === 'fanDetail' ? state.prevBeforeFan : state.view;
  state.selectedFanId = nsid;
  const u = resolveUserAccount(nsid);
  state.fanDetailRecipCat = recipCat || (u?.isOneWay ? 'oneway' : null);
  if (preferredTab) {
    state.fanDetailTab = preferredTab;
  } else if (u && (u.likedPhotos || []).length > 0) {
    state.fanDetailTab = 'received';
  } else if (u && (u.givenPhotos || []).length > 0) {
    state.fanDetailTab = 'given';
  } else {
    state.fanDetailTab = 'recent';
  }
  state.view = 'fanDetail';
  state.mobilePickerOpen = false;
  state.openDropdown = null;
  state.openBulkDd = false;
  commitViewHistory();
  renderAll();
  loadUserRecentPhotos(nsid);
}

async function refreshStorageEstimate() {
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
      const quotaGb = ((est.quota || 0) / (1024 * 1024 * 1024)).toFixed(1);
      state.storageEstimateText = `${usedMb} Mo / ${quotaGb} Go`;
      if (state.view === 'settings' && (state.settingsTab === 'about' || state.settingsTab === 'storage')) {
        renderAll();
      }
    } catch {
      // ignore
    }
  }
}

/* ---------- Sync ---------- */
async function startSync(mode = 'incremental') {
  if (state.syncing) return;
  const effectiveApiKey = getEffectiveApiKey();
  if (!effectiveApiKey || !state.settings.flickrUserInput) {
    openSettings('api', false);
    showToast(effectiveApiKey ? 'Renseigne d’abord ton profil Flickr.' : 'Renseigne d’abord ta clé API Flickr et ton profil.');
    return;
  }

  state.syncing = true;
  state.syncAbort = new AbortController();
  $('sync-banner').classList.remove('hidden');
  $('sync-ico').classList.add('spinning');
  renderAll();

  let shouldGoOverview = false;
  const usingSharedKey = !(state.settings.apiKey || '').trim();
  const quotaLimits = usingSharedKey
    ? { maxPhotos: 100, maxCommentPhotos: 50, maxGivenFavesPages: 1 }
    : null;
  try {
    const res = await runFlickrSync({
      settings: { ...state.settings, apiKey: effectiveApiKey },
      existingDataset: state.dataset,
      mode,
      quotaLimits,
      signal: state.syncAbort.signal,
      onProgress: ({ pct, message }) => {
        $('sync-banner-msg').textContent = message;
        $('sync-banner-pct').textContent = `${pct}%`;
        $('sync-banner-bar').style.width = `${pct}%`;
      },
      onCheckpoint: async (partialDs) => {
        state.dataset = partialDs;
        await persistDataset();
      }
    });

    state.dataset = res.dataset;
    await persistDataset();
    recomputeAnalytics();
    if (mode === 'contacts') {
      const diff = (res.contactsAfter || 0) - (res.contactsBefore || 0);
      const diffStr = diff === 0 ? '' : ` (${diff > 0 ? '+' : ''}${diff})`;
      const privNote = res.includesPrivate ? ' · publics & privés' : '';
      showToast(`Abonnements actualisés : ${fmtNum(res.contactsAfter || 0)} contacts${diffStr}${privNote}.`);
    } else if (mode === 'reciprocity') {
      showToast(`Réciprocité actualisée (${res.reqCount} requêtes API).`);
    } else if (mode === 'groups') {
      showToast(`Groupes Flickr actualisés : ${fmtNum((state.dataset.groups || []).length)} groupes.`);
    } else if (mode === 'albums') {
      showToast(`Albums actualisés : ${fmtNum((state.dataset.albums || []).length)} albums.`);
    } else if (mode === 'photos') {
      const photoCnt = res.totalPhotos || Object.keys(state.dataset?.photos || {}).length;
      const updCnt = res.updatedPhotos || 0;
      const expCnt = res.exploreCount || 0;
      showToast(`Photos & Stats actualisés : ${fmtNum(photoCnt)} photos (${fmtNum(updCnt)} MAJ favoris · ${fmtNum(expCnt)} Explore · ${res.reqCount} req API).`);
    } else if (mode === 'explore') {
      const cnt = res.exploreCount || 0;
      const sinceNote = res.exploreSinceDateIso ? ` (depuis le ${formatDateFR(res.exploreSinceDateIso)})` : '';
      showToast(`Vérification Explore terminée${sinceNote} : ${fmtNum(cnt)} photo${cnt > 1 ? 's' : ''} trouvée${cnt > 1 ? 's' : ''} (${res.reqCount} req API).`);
    } else if (mode === 'followers') {
      const fs = state.dataset?.followersStats;
      showToast(fs ? `Followers actualisés : ${fmtNum(fs.count)}${fs.following !== null ? ` (${fmtNum(fs.following)} abonnements)` : ''}.` : 'Compteur Followers actualisé.');
    } else if (mode === 'feed') {
      const cnt = (state.dataset?.feedPhotos || []).length;
      showToast(`Fil d’actualité actualisé : ${fmtNum(cnt)} photo${cnt > 1 ? 's' : ''} récente${cnt > 1 ? 's' : ''}.`);
    } else {
      showToast(
        usingSharedKey
          ? `Synchronisation terminée (clé de l’appli : max 100 photos / 50 comm. · ${res.reqCount} req API).`
          : `Synchronisation terminée (${res.reqCount} requêtes API).`
      );
    }
    if (state.view === 'settings' && state.settingsTab === 'api' && (mode === 'incremental' || mode === 'full')) {
      shouldGoOverview = true;
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      showToast('Synchronisation mise en pause (progression sauvegardée).');
      recomputeAnalytics();
    } else {
      showToast(err.message || 'Erreur lors de la synchronisation Flickr.');
    }
  } finally {
    state.syncing = false;
    state.syncAbort = null;
    $('sync-ico').classList.remove('spinning');
    setTimeout(() => $('sync-banner').classList.add('hidden'), 1200);
    if (!state.dataset?.isDemo && state.dataset?.user) {
      scheduleCloudAutoSave(1500);
    }
    if (shouldGoOverview) {
      setView('overview');
    } else {
      renderAll();
    }
  }
}

/* ---------- Déconnexion / Biometric Lock ---------- */
function requestLogoutLock() {
  const d = t();
  if (state.settings.webauthnCredId) {
    showLockScreen();
  } else {
    $('lbl-bio-modal-title').textContent = d.lock.modalTitle;
    $('lbl-bio-modal-desc').innerHTML = d.lock.modalDesc;
    $('btn-bio-modal-close').textContent = d.close;
    $('btn-bio-modal-go').textContent = d.lock.modalBtnGo;
    $('bio-setup-modal').classList.remove('hidden');
    syncOverlayHistory();
  }
}

function showLockScreen() {
  const d = t();
  state.pinBuffer = '';
  $('lbl-lock-title').textContent = d.lock.screenTitle;
  $('lbl-lock-subtitle').textContent = d.lock.screenSub;
  $('lbl-unlock-bio').textContent = d.lock.unlockBio;

  const hasBio = Boolean(state.settings.webauthnCredId && isWebAuthnSupported());
  const hasPin = Boolean(state.settings.pinHash);
  $('btn-unlock-bio').classList.toggle('hidden', !hasBio);
  $('lock-pin-area').classList.toggle('hidden', !hasPin);
  updatePinDisplay();
  $('lock-screen').classList.remove('hidden');
}

function updatePinDisplay() {
  const dots = [];
  for (let i = 0; i < Math.max(4, state.pinBuffer.length); i++) {
    dots.push(i < state.pinBuffer.length ? '●' : '○');
  }
  $('lock-pin-display').textContent = dots.join(' ');
}

async function tryBiometricUnlock() {
  try {
    const ok = await verifyBiometric(state.settings.webauthnCredId);
    if (ok) {
      $('lock-screen').classList.add('hidden');
      showToast(t().lock.unlocked);
    }
  } catch (err) {
    showToast(err.message || 'Authentification annulée.');
  }
}

async function tryPinUnlock() {
  if (!state.pinBuffer) return;
  const ok = await verifyPinHash(state.pinBuffer, state.settings.pinSalt, state.settings.pinHash);
  if (ok) {
    state.pinBuffer = '';
    $('lock-screen').classList.add('hidden');
    showToast(t().lock.unlocked);
  } else {
    state.pinBuffer = '';
    updatePinDisplay();
    showToast(t().lock.wrongPin);
  }
}

/* ---------- Dynamic Event Delegation ---------- */
function wireDynamicEvents() {
  // Sidebar stats, rail toggle, accordions & settings buttons
  wireSidebarRailButtons();
  document.querySelectorAll('[data-mobile-nav]').forEach((el) => {
    el.onclick = () => setView(el.dataset.mobileNav);
  });
  document.querySelectorAll('[data-mob-stab]').forEach((el) => {
    el.onclick = () => openSettings(el.dataset.mobStab, false);
  });

  const mobLogout = $('btn-mob-logout');
  if (mobLogout) {
    mobLogout.onclick = () => {
      state.mobilePickerOpen = false;
      renderMobilePicker();
      requestLogoutLock();
    };
  }
  const mobSetClose = $('btn-mob-set-close');
  if (mobSetClose) mobSetClose.onclick = closeSettings;
  const mobBackHome = $('btn-mob-back-home');
  if (mobBackHome) mobBackHome.onclick = () => openSettings(state.settingsTab, true);

  // Onboarding buttons
  const onbApi = $('btn-onboard-api');
  if (onbApi) onbApi.onclick = () => openSettings('api', false);
  const onbDemo = $('btn-onboard-demo');
  if (onbDemo) onbDemo.onclick = async () => {
    state.dataset = buildDemoDataset();
    state.pubSelectedChannelIds = [];
    state.pubManualGroupIds = [];
    state.pubExcludedGroupIds = [];
    state.pubPhotoId = null;
    await persistDataset();
    recomputeAnalytics();
    renderAll();
  };

  // Overview Followers quick refresh (stops propagation so parent card jump isn't triggered)
  const btnOvFollowers = $('btn-overview-refresh-followers');
  if (btnOvFollowers) {
    btnOvFollowers.onclick = (e) => {
      e.stopPropagation();
      refreshFollowerStats(false);
    };
  }
  const btnEvoFollowers = $('btn-evolutions-refresh-followers');
  if (btnEvoFollowers) {
    btnEvoFollowers.onclick = () => refreshFollowerStats(false);
  }

  // Overview tile & signal card jumps (bypass mobile filter hub)
  document.querySelectorAll('[data-overview-jump]').forEach((el) => {
    const triggerJump = () => {
      jumpFromOverview(el.dataset.overviewJump, {
        photoSort: el.dataset.ovPhotosort,
        fanSort: el.dataset.ovFansort,
        commentsSub: el.dataset.ovCommentssub,
        recipSub: el.dataset.ovRecipsub,
        retentionSub: el.dataset.ovRetsub,
        feedFilter: el.dataset.ovFeedfilter,
        evolutionsSub: el.dataset.ovEvolutionssub,
        albumsSub: el.dataset.ovAlbumssub
      });
    };
    el.onclick = triggerJump;
    if (el.getAttribute('role') === 'button') {
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerJump();
        }
      };
    }
  });

  // Legacy signal card shortcuts (if any)
  document.querySelectorAll('[data-jump-recip]').forEach((el) => {
    el.onclick = () => jumpFromOverview('reciprocity', { recipSub: el.dataset.jumpRecip });
  });
  document.querySelectorAll('[data-jump-ret]').forEach((el) => {
    el.onclick = () => jumpFromOverview('retention', { retentionSub: el.dataset.jumpRet });
  });

  // Fan opening, detail tabs & back
  document.querySelectorAll('[data-open-fan]').forEach((el) => {
    el.onclick = (e) => {
      if (el.closest('a, [data-open-feed-photo]')) {
        e.preventDefault();
        e.stopPropagation();
      }
      openFan(el.dataset.openFan, el.dataset.openFantab || null, el.dataset.openRecipcat || null);
    };
  });
  document.querySelectorAll('[data-fantab]').forEach((el) => {
    el.onclick = () => {
      state.fanDetailTab = el.dataset.fantab;
      renderAll();
      if (state.fanDetailTab === 'recent' && state.selectedFanId) {
        loadUserRecentPhotos(state.selectedFanId);
      }
    };
  });
  const btnRefreshRecent = $('btn-refresh-user-recent');
  if (btnRefreshRecent) {
    btnRefreshRecent.onclick = () => {
      if (state.selectedFanId) loadUserRecentPhotos(state.selectedFanId, true);
    };
  }
  const fanBack = $('btn-fan-back');
  if (fanBack) {
    fanBack.onclick = () => {
      if (window.history.state?.bfKind === 'view' && (window.history.state.idx || 0) > 0) {
        window.history.back();
      } else {
        setView(state.prevBeforeFan || 'fans', { preserveRecipSub: true });
      }
    };
  }

  // Section filter dropdowns (Fans, Retention, Reciprocity, Photos)
  document.querySelectorAll('[data-sec-dd]').forEach((el) => {
    el.onclick = (e) => {
      if (el.dataset.secDdMobileOnly === '1' && !isPhoneViewport()) return;
      e.stopPropagation();
      const id = el.dataset.secDd;
      state.openDropdown = state.openDropdown === id ? null : id;
      renderAll();
    };
  });
  document.querySelectorAll('[data-dd-stop]').forEach((el) => {
    el.onclick = (e) => e.stopPropagation();
  });

  // Expandable Screen Titlebar Search controls
  document.querySelectorAll('[data-screen-search-stop]').forEach((el) => {
    el.onclick = (e) => e.stopPropagation();
  });
  document.querySelectorAll('[data-screen-search-open]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const key = el.dataset.screenSearchOpen;
      state.openDropdown = null;
      state.openSearchKey = state.openSearchKey === key ? null : key;
      renderAll();
      if (state.openSearchKey === key) {
        requestAnimationFrame(() => {
          const inp = $(`screen-search-inp-${key}`);
          if (inp) {
            inp.focus();
            inp.select();
          }
        });
      }
    };
  });
  document.querySelectorAll('[data-screen-search-inp]').forEach((el) => {
    el.oninput = (e) => {
      const key = el.dataset.screenSearchInp;
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      state[key] = e.target.value;
      renderAll();
      const next = $(`screen-search-inp-${key}`);
      if (next) {
        next.focus();
        try { next.setSelectionRange(start, end); } catch { /* ignore */ }
      }
    };
  });
  document.querySelectorAll('[data-screen-search-clear]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const key = el.dataset.screenSearchClear;
      state[key] = '';
      state.openSearchKey = null;
      renderAll();
    };
  });

  // Unified Mobile Filter Hub pickers & back-to-hub title triggers
  document.querySelectorAll('[data-hub-pick]').forEach((el) => {
    el.onclick = () => {
      const kind = el.dataset.hubKind;
      const val = el.dataset.hubPick;
      if (kind === 'feed') {
        state.feedFilter = val;
        state.mobileFeedHome = false;
      } else if (kind === 'evolutions') {
        state.evolutionsSub = val;
        state.mobileEvolutionsHome = false;
      } else if (kind === 'fans') {
        state.fanSort = val;
        state.mobileFansHome = false;
      } else if (kind === 'retention') {
        state.retentionSub = val;
        state.mobileRetentionHome = false;
      } else if (kind === 'reciprocity') {
        state.recipSub = val;
        state.mobileRecipHome = false;
      } else if (kind === 'albums') {
        state.albumsSub = val;
        state.mobileAlbumsHome = false;
      } else if (kind === 'comments') {
        state.commentsSub = val;
        state.mobileCommentsHome = false;
      }
      state.openDropdown = null;
      state.openSearchKey = null;
      commitViewHistory();
      renderAll();
      if (
        kind === 'feed' &&
        val === 'explore' &&
        !state.dataset?.isDemo &&
        !state.feedLoading &&
        !(state.dataset?.exploreTodayPhotos || []).length &&
        getEffectiveApiKey()
      ) {
        refreshContactsFeed(true, 'explore');
      }
    };
  });
  document.querySelectorAll('[data-back-hub]').forEach((el) => {
    el.onclick = () => {
      const kind = el.dataset.backHub;
      if (kind === 'feed') state.mobileFeedHome = true;
      else if (kind === 'evolutions') state.mobileEvolutionsHome = true;
      else if (kind === 'fans') state.mobileFansHome = true;
      else if (kind === 'retention') state.mobileRetentionHome = true;
      else if (kind === 'reciprocity') state.mobileRecipHome = true;
      else if (kind === 'albums') state.mobileAlbumsHome = true;
      else if (kind === 'comments') state.mobileCommentsHome = true;
      state.openDropdown = null;
      state.openSearchKey = null;
      commitViewHistory();
      renderAll();
    };
  });

  // Fans sort
  document.querySelectorAll('[data-fansort]').forEach((el) => {
    el.onclick = () => { state.fanSort = el.dataset.fansort; state.mobileFansHome = false; state.openDropdown = null; commitViewHistory(); renderAll(); };
  });

  // Quick publish directly in modal from Photos & Stats card (channels reset to empty)
  document.querySelectorAll('[data-pub-from-photo]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const pid = el.dataset.pubFromPhoto;
      if (!pid) return;
      if (!state.pubRunning) {
        state.pubPhotoId = pid;
        state.pubPhotoQuery = '';
        state.pubSourceMode = 'channels';
        state.pubRefPhotoId = null;
        state.pubRefPhotoQuery = '';
        state.pubSelectedChannelIds = [];
        state.pubExcludedGroupIds = [];
        state.pubManualGroupIds = [];
        state.pubLogPhase = 'idle';
      }
      openPublishLogReady(getPublicationCtx());
    };
  });

  // Photos sort & mobile intermediate filter hub
  document.querySelectorAll('[data-photosort]').forEach((el) => {
    el.onclick = () => {
      state.photoSort = el.dataset.photosort;
      state.mobilePhotoHome = false;
      state.openDropdown = null;
      commitViewHistory();
      renderAll();
      preloadVisiblePhotosStatsPools();
    };
  });
  document.querySelectorAll('[data-photo-hub-pick]').forEach((el) => {
    el.onclick = () => {
      state.photoSort = el.dataset.photoHubPick;
      state.mobilePhotoHome = false;
      state.openDropdown = null;
      state.openSearchKey = null;
      commitViewHistory();
      renderAll();
      preloadVisiblePhotosStatsPools();
    };
  });
  const btnPhotoBackHub = $('btn-photo-back-hub');
  if (btnPhotoBackHub) {
    btnPhotoBackHub.onclick = () => {
      state.mobilePhotoHome = true;
      state.openDropdown = null;
      state.openSearchKey = null;
      commitViewHistory();
      renderAll();
    };
  }

  // Activity Feed filter, search, expand author & refresh
  document.querySelectorAll('[data-feedfilter]').forEach((el) => {
    el.onclick = () => {
      state.feedFilter = el.dataset.feedfilter;
      state.mobileFeedHome = false;
      state.openDropdown = null;
      commitViewHistory();
      renderAll();
      if (
        state.feedFilter === 'explore' &&
        !state.dataset?.isDemo &&
        !state.feedLoading &&
        !(state.dataset?.exploreTodayPhotos || []).length &&
        getEffectiveApiKey()
      ) {
        refreshContactsFeed(true, 'explore');
      }
    };
  });
  document.querySelectorAll('[data-feed-expand]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const owner = el.dataset.feedExpand;
      if (state.feedExpandedAuthors.includes(owner)) {
        state.feedExpandedAuthors = state.feedExpandedAuthors.filter((x) => x !== owner);
      } else {
        state.feedExpandedAuthors = [...state.feedExpandedAuthors, owner];
      }
      renderAll();
    };
  });
  const btnFeedRefresh = $('btn-feed-refresh');
  if (btnFeedRefresh) btnFeedRefresh.onclick = () => refreshContactsFeed(false, state.feedFilter === 'explore' ? 'explore' : 'all');
  const btnFeedRefreshEmpty = $('btn-feed-refresh-empty');
  if (btnFeedRefreshEmpty) btnFeedRefreshEmpty.onclick = () => refreshContactsFeed(false, state.feedFilter === 'explore' ? 'explore' : 'all');
  const btnFeedSetupOauth = $('btn-feed-setup-oauth');
  if (btnFeedSetupOauth) btnFeedSetupOauth.onclick = () => openSettings('api', false);
  document.querySelectorAll('[data-open-feed-photo]').forEach((el) => {
    const triggerOpen = (e) => {
      if (e.target && e.target.closest('button, a') && e.target.closest('button, a') !== el) return;
      e.preventDefault();
      e.stopPropagation();
      const rawSrc = el.dataset.feedPhotoSrc || 'feed';
      let modalSrc = rawSrc;
      let navIds = state._lastFeedNavIds || [];
      if (rawSrc === 'photos') {
        navIds = state._lastPhotoNavIds || [];
      } else if (rawSrc === 'fanReceived') {
        modalSrc = 'photos';
        navIds = state._lastFanReceivedNavIds || [];
      } else if (rawSrc === 'commentPhoto') {
        modalSrc = 'photos';
        navIds = state._lastCommentPhotoNavIds || [];
      } else if (rawSrc === 'fanGiven') {
        navIds = state._lastFanGivenNavIds || [];
      } else if (rawSrc === 'fanRecent') {
        navIds = state._lastFanRecentNavIds || [];
      }
      openFeedPhotoModal(el.dataset.openFeedPhoto, modalSrc, navIds);
    };
    el.onclick = triggerOpen;
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') triggerOpen(e);
    };
  });
  document.querySelectorAll('[data-toggle-like]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      togglePhotoFavorite(el.dataset.toggleLike, {
        owner: el.dataset.likeOwner || '',
        ownername: el.dataset.likeOwnername || '',
        title: el.dataset.likeTitle || '',
        urlQ: el.dataset.likeUrlq || '',
        urlM: el.dataset.likeUrlm || ''
      });
    };
  });
  // Sub-tabs (Evolutions, Retention, Reciprocity, Albums & Tags, Comments)
  document.querySelectorAll('[data-evosub]').forEach((el) => {
    el.onclick = () => { state.evolutionsSub = el.dataset.evosub; state.mobileEvolutionsHome = false; state.openDropdown = null; commitViewHistory(); renderAll(); };
  });
  document.querySelectorAll('[data-retsub]').forEach((el) => {
    el.onclick = () => { state.retentionSub = el.dataset.retsub; state.mobileRetentionHome = false; state.openDropdown = null; commitViewHistory(); renderAll(); };
  });
  document.querySelectorAll('[data-recipsub]').forEach((el) => {
    el.onclick = () => { state.recipSub = el.dataset.recipsub; state.mobileRecipHome = false; state.openDropdown = null; state.openSearchKey = null; commitViewHistory(); renderAll(); };
  });
  document.querySelectorAll('[data-albsub]').forEach((el) => {
    el.onclick = () => { state.albumsSub = el.dataset.albsub; state.mobileAlbumsHome = false; state.openDropdown = null; commitViewHistory(); renderAll(); };
  });
  document.querySelectorAll('[data-commsub]').forEach((el) => {
    el.onclick = () => { state.commentsSub = el.dataset.commsub; state.mobileCommentsHome = false; state.openDropdown = null; commitViewHistory(); renderAll(); };
  });
  document.querySelectorAll('[data-feedrecip-dd]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      state.feedRecipFilter = el.dataset.feedrecipDd || 'all';
      state.openDropdown = null;
      commitViewHistory();
      renderAll();
    };
  });
  document.querySelectorAll('[data-recipvis-dd]').forEach((el) => {
    el.onclick = (e) => { e.stopPropagation(); state.recipVisibility = el.dataset.recipvisDd; state.openDropdown = null; renderAll(); };
  });
  const btnOwFollow = $('btn-oneway-following-only');
  if (btnOwFollow) {
    btnOwFollow.onclick = () => { state.oneWayFollowingOnly = !state.oneWayFollowingOnly; renderAll(); };
  }
  document.querySelectorAll('[data-sync-quick]').forEach((el) => {
    el.onclick = () => startSync(el.dataset.syncQuick);
  });
  document.querySelectorAll('[data-toggle-ignore-recip]').forEach((el) => {
    el.onclick = async (e) => {
      e.stopPropagation();
      const nsid = el.dataset.toggleIgnoreRecip;
      const cat = el.dataset.recipCat || 'oneway';
      const label = el.dataset.recipName || nsid;
      const catLabel = RECIP_CAT_LABELS[cat] || cat;
      const map = ensureIgnoredRecipByCat();
      const list = [...(map[cat] || [])];
      if (list.includes(nsid)) {
        map[cat] = list.filter((x) => x !== nsid);
        showToast(`${label} réaffiché dans « ${catLabel} ».`);
      } else {
        list.push(nsid);
        map[cat] = list;
        showToast(`${label} masqué uniquement dans « ${catLabel} ».`);
      }
      if (cat === 'oneway') {
        state.settings.ignoredOneWayNsids = [...map.oneway];
      }
      await persistSettings();
      renderAll();
    };
  });

  // Period Settings & Favorites
  const btnPeriodDone = $('btn-period-done');
  if (btnPeriodDone) btnPeriodDone.onclick = closeSettings;

  document.querySelectorAll('[data-set-preset]').forEach((el) => {
    el.onclick = async () => {
      state.settings.activePeriod = { type: 'preset', preset: el.dataset.setPreset, from: '', to: '', favId: null };
      await persistSettings();
      recomputeAnalytics();
      showToast(t().period.appliedToast(getActivePeriodLabel()));
      renderAll();
    };
  });

  const btnApplyCustom = $('btn-apply-custom-period');
  if (btnApplyCustom) {
    btnApplyCustom.onclick = async () => {
      const from = $('inp-period-from')?.value;
      const to = $('inp-period-to')?.value;
      if (!from || !to || from > to) {
        showToast(t().period.invalidRange);
        return;
      }
      state.settings.activePeriod = { type: 'custom', preset: 'custom', from, to, favId: null };
      await persistSettings();
      recomputeAnalytics();
      showToast(t().period.appliedToast(getActivePeriodLabel()));
      renderAll();
    };
  }

  const btnSaveFav = $('btn-save-fav-period');
  if (btnSaveFav) {
    btnSaveFav.onclick = async () => {
      const from = $('inp-period-from')?.value;
      const to = $('inp-period-to')?.value;
      if (!from || !to || from > to) {
        showToast(t().period.invalidRange);
        return;
      }
      const rawName = ($('inp-period-name')?.value || '').trim();
      const name = rawName || `${formatDateFR(from)} – ${formatDateFR(to)}`;
      const id = `fav_${Date.now()}`;
      state.settings.favoritePeriods = [{ id, name, from, to }, ...(state.settings.favoritePeriods || [])];
      state.settings.activePeriod = { type: 'favorite', preset: 'custom', from, to, favId: id };
      await persistSettings();
      recomputeAnalytics();
      showToast(t().period.savedToast(name));
      renderAll();
    };
  }

  document.querySelectorAll('[data-use-fav]').forEach((el) => {
    el.onclick = async () => {
      const fav = (state.settings.favoritePeriods || []).find((x) => x.id === el.dataset.useFav);
      if (!fav) return;
      state.settings.activePeriod = { type: 'favorite', preset: 'custom', from: fav.from, to: fav.to, favId: fav.id };
      await persistSettings();
      recomputeAnalytics();
      showToast(t().period.appliedToast(getActivePeriodLabel()));
      renderAll();
    };
  });

  document.querySelectorAll('[data-del-fav]').forEach((el) => {
    el.onclick = async (evt) => {
      evt.stopPropagation();
      const id = el.dataset.delFav;
      state.settings.favoritePeriods = (state.settings.favoritePeriods || []).filter((x) => x.id !== id);
      if (state.settings.activePeriod?.favId === id) {
        state.settings.activePeriod = { type: 'preset', preset: '90d', from: '', to: '', favId: null };
        recomputeAnalytics();
      }
      await persistSettings();
      showToast(t().period.deletedToast);
      renderAll();
    };
  });

  // API settings (auto-save on every input/checkbox change)
  const saveApiFields = async () => {
    const apiKeyEl = $('inp-api-key');
    if (apiKeyEl) state.settings.apiKey = apiKeyEl.value.trim();
    const userEl = $('inp-flickr-user');
    if (userEl) state.settings.flickrUserInput = userEl.value.trim();
    if ($('chk-sync-comments')) state.settings.syncComments = Boolean($('chk-sync-comments').checked);
    if ($('chk-sync-contacts')) state.settings.syncContacts = Boolean($('chk-sync-contacts').checked);
    if ($('chk-sync-private-contacts')) state.settings.syncPrivateContacts = Boolean($('chk-sync-private-contacts').checked);
    if ($('chk-sync-given')) state.settings.syncGivenFaves = Boolean($('chk-sync-given').checked);
    if ($('chk-sync-albums')) state.settings.syncAlbums = Boolean($('chk-sync-albums').checked);
    if ($('chk-sync-groups')) state.settings.syncGroups = Boolean($('chk-sync-groups').checked);
    await persistSettings();
  };
  let apiAutoSaveTimer = null;
  const scheduleApiFieldsSave = () => {
    clearTimeout(apiAutoSaveTimer);
    apiAutoSaveTimer = setTimeout(() => { saveApiFields(); }, 450);
  };
  const updateApiKeyHintUi = () => {
    const hasPersonal = Boolean(($('inp-api-key')?.value || '').trim());
    const hintEl = $('api-key-hint');
    if (hintEl) {
      hintEl.className = `api-key-notice ${hasPersonal ? 'is-personal' : ''}`;
      hintEl.innerHTML = hasPersonal
        ? '✓ Ta clé API personnelle est active : synchronisation complète de toutes tes photos, favoris et commentaires.'
        : '⚠ Sans clé personnelle, la synchronisation est limitée aux <strong>100 photos</strong> et <strong>50 commentaires</strong> les plus récents afin de préserver le quota de l’application.';
    }
    const commCap = $('api-comm-cap');
    if (commCap) {
      commCap.textContent = hasPersonal ? '' : '(50 photos max sans clé perso)';
    }
  };
  const inpFlickrUser = $('inp-flickr-user');
  if (inpFlickrUser) {
    inpFlickrUser.oninput = scheduleApiFieldsSave;
    inpFlickrUser.onchange = async () => { clearTimeout(apiAutoSaveTimer); await saveApiFields(); showToast('Profil Flickr enregistré automatiquement ✓'); };
  }
  const inpApiKey = $('inp-api-key');
  if (inpApiKey) {
    inpApiKey.oninput = () => { updateApiKeyHintUi(); scheduleApiFieldsSave(); };
    inpApiKey.onchange = async () => { clearTimeout(apiAutoSaveTimer); updateApiKeyHintUi(); await saveApiFields(); showToast('Clé API enregistrée automatiquement ✓'); };
  }
  const btnEyeApiKey = $('btn-toggle-api-key-eye');
  if (btnEyeApiKey) {
    btnEyeApiKey.onclick = () => {
      state.showApiKeyPlain = !state.showApiKeyPlain;
      const inp = $('inp-api-key');
      if (inp) inp.type = state.showApiKeyPlain ? 'text' : 'password';
      btnEyeApiKey.title = state.showApiKeyPlain ? 'Masquer la clé API' : 'Afficher la clé API';
      btnEyeApiKey.setAttribute('aria-label', btnEyeApiKey.title);
      btnEyeApiKey.innerHTML = state.showApiKeyPlain
        ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
        : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    };
  }
  ['chk-sync-comments', 'chk-sync-contacts', 'chk-sync-private-contacts', 'chk-sync-given', 'chk-sync-albums', 'chk-sync-groups'].forEach((cid) => {
    const el = $(cid);
    if (el) el.onchange = async () => { await saveApiFields(); };
  });
  const btnOauthCheck = $('btn-oauth-check');
  if (btnOauthCheck) btnOauthCheck.onclick = async () => { await saveApiFields(); checkRelayOAuthStatus(false); };
  const btnOauthStart = $('btn-oauth-start');
  if (btnOauthStart) btnOauthStart.onclick = async () => { await saveApiFields(); handleStartRelayOAuth(); };
  const btnOauthVerify = $('btn-oauth-verify');
  if (btnOauthVerify) btnOauthVerify.onclick = async () => { await saveApiFields(); handleVerifyRelayOAuth(); };
  const btnOauthDisconnect = $('btn-oauth-disconnect');
  if (btnOauthDisconnect) btnOauthDisconnect.onclick = async () => { await saveApiFields(); handleDisconnectRelayOAuth(); };
  const inpOauthPin = $('inp-oauth-pin');
  if (inpOauthPin) inpOauthPin.oninput = (e) => { state.relayOAuthPinInput = e.target.value; };
  const btnSyncInc = $('btn-sync-inc');
  if (btnSyncInc) btnSyncInc.onclick = async () => { await saveApiFields(); startSync('incremental'); };
  const btnSyncFull = $('btn-sync-full');
  if (btnSyncFull) btnSyncFull.onclick = async () => { await saveApiFields(); startSync('full'); };

  // Install view (PWA + QR code with optional API key & profile)
  const chkQrCfg = $('chk-qr-include-cfg');
  if (chkQrCfg) chkQrCfg.onchange = () => { state.qrIncludeConfig = chkQrCfg.checked; renderAll(); };
  const chkQrOauth = $('chk-qr-include-oauth');
  if (chkQrOauth) chkQrOauth.onchange = () => { state.qrIncludeOauth = chkQrOauth.checked; renderAll(); };
  const btnQrReveal = $('btn-qr-reveal');
  if (btnQrReveal) btnQrReveal.onclick = () => { state.qrRevealSecret = !state.qrRevealSecret; renderAll(); };
  const btnInstWin = $('btn-install-win-go');
  if (btnInstWin) {
    btnInstWin.onclick = async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      renderAll();
    };
  }
  const btnInstCopy = $('btn-install-copy-url');
  if (btnInstCopy) {
    btnInstCopy.onclick = () => {
      const url = buildInstallShareUrl();
      navigator.clipboard?.writeText(url).catch(() => {});
      showToast(state.qrIncludeConfig ? 'Lien d’installation pré-configuré copié !' : t().install.urlCopied);
    };
  }
  const btnLoadDemo = $('btn-load-demo');
  if (btnLoadDemo) btnLoadDemo.onclick = async () => {
    state.dataset = buildDemoDataset();
    state.pubSelectedChannelIds = [];
    state.pubManualGroupIds = [];
    state.pubExcludedGroupIds = [];
    state.pubPhotoId = null;
    await persistDataset();
    recomputeAnalytics();
    showToast('Données de démonstration chargées.');
    setView('overview');
  };

  // Appearance controls (Babel Echo layout: UI style, theme, display mode, accent, zoom, language, wallpapers)
  document.querySelectorAll('[data-set-uistyle]').forEach((el) => {
    el.onclick = async () => {
      state.settings.uiStyle = el.dataset.setUistyle === 'classic' ? 'classic' : 'modern';
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  });
  document.querySelectorAll('[data-set-theme]').forEach((el) => {
    el.onclick = async () => {
      state.settings.theme = el.dataset.setTheme || 'auto';
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  });
  document.querySelectorAll('[data-set-viewmode]').forEach((el) => {
    el.onclick = async () => {
      const m = el.dataset.setViewmode;
      if (m === 'grid' || m === 'compact' || m === 'list') {
        state.settings.fanViewMode = m;
        state.settings.groupViewMode = m;
        await persistSettings();
        renderAll();
      }
    };
  });
  document.querySelectorAll('[data-set-accent]').forEach((el) => {
    el.onclick = async () => {
      state.settings.accent = resolveAccentKey(el.dataset.setAccent);
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  });
  const btnZoomDec = $('btn-zoom-dec');
  if (btnZoomDec) {
    btnZoomDec.onclick = async () => {
      state.settings.uiZoom = Math.max(85, (Number(state.settings.uiZoom) || 100) - 5);
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  }
  const btnZoomInc = $('btn-zoom-inc');
  if (btnZoomInc) {
    btnZoomInc.onclick = async () => {
      state.settings.uiZoom = Math.min(120, (Number(state.settings.uiZoom) || 100) + 5);
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  }
  const btnZoomReset = $('btn-zoom-reset');
  if (btnZoomReset) {
    btnZoomReset.onclick = async () => {
      state.settings.uiZoom = 100;
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
    };
  }
  document.querySelectorAll('[data-dd-toggle]').forEach((el) => {
    el.onclick = (evt) => {
      evt.stopPropagation();
      const id = el.dataset.ddToggle;
      state.openDropdown = state.openDropdown === id ? null : id;
      renderAll();
    };
  });
  document.querySelectorAll('[data-dd-pick]').forEach((el) => {
    el.onclick = async (evt) => {
      evt.stopPropagation();
      const id = el.dataset.ddPick;
      const val = el.dataset.ddVal;
      state.openDropdown = null;
      if (id === 'theme') {
        state.settings.theme = val;
        applyThemeAndAppearance();
      } else if (id === 'lang') {
        state.settings.lang = val;
        if (state.babelAssetsLang !== resolveLocale(state.settings.lang)) {
          refreshBabelAssetsWallpapers(true);
        }
        if (shouldAutoRefreshBing()) {
          refreshBingDailyImage(true);
        }
      }
      await persistSettings();
      renderAll();
    };
  });
  document.querySelectorAll('[data-wp]').forEach((el) => {
    el.onclick = async () => {
      const wpGrid = document.querySelector('.wallpaper-grid');
      const prevScrollTop = wpGrid ? wpGrid.scrollTop : 0;
      const nextWp = normalizeWallpaperId(el.dataset.wp);
      state.settings.wallpaper = nextWp;
      state.settings.customWallpaper = null;
      await persistSettings();
      applyThemeAndAppearance();
      renderAll();
      const nextGrid = document.querySelector('.wallpaper-grid');
      if (nextGrid) nextGrid.scrollTop = prevScrollTop;
      if (nextWp === 'wp-bing' && isBingCacheStale()) {
        refreshBingDailyImage(true);
      }
    };
  });
  document.querySelectorAll('[data-pick-custom-wp]').forEach((el) => {
    el.onclick = () => $('inp-custom-wp').click();
    el.onkeydown = (evt) => {
      if (evt.key === 'Enter' || evt.key === ' ') {
        evt.preventDefault();
        $('inp-custom-wp').click();
      }
    };
  });
  document.querySelectorAll('[data-clear-custom-wp]').forEach((el) => {
    el.onclick = async (evt) => {
      evt.stopPropagation();
      const wpGrid = document.querySelector('.wallpaper-grid');
      const prevScrollTop = wpGrid ? wpGrid.scrollTop : 0;
      state.settings.customWallpaper = null;
      state.settings.wallpaper = normalizeWallpaperId(state.settings.wallpaper);
      await persistSettings();
      applyThemeAndAppearance();
      showToast('Fond d’écran réinitialisé ✓');
      renderAll();
      const nextGrid = document.querySelector('.wallpaper-grid');
      if (nextGrid) nextGrid.scrollTop = prevScrollTop;
    };
  });

  // Cloud Storage Providers (Google Drive / Microsoft OneDrive / Local)
  document.querySelectorAll('[data-pick-provider]').forEach((card) => {
    const selectProvider = async () => {
      const nextId = card.dataset.pickProvider;
      if ((state.settings.storageProvider || 'googleDrive') === nextId) return;
      state.settings.storageProvider = nextId;
      await persistSettings({ pushCloud: false });
      showToast(`Fournisseur sélectionné : ${getActiveCloudProvider().name}`);
      renderAll();
    };
    card.onclick = (e) => {
      if (e.target.closest('button')) return;
      selectProvider();
    };
    card.onkeydown = (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectProvider();
      }
    };
  });

  const btnCloudConnect = $('btn-cloud-connect');
  if (btnCloudConnect) {
    btnCloudConnect.onclick = async (e) => {
      e.stopPropagation();
      const prov = getActiveCloudProvider();
      if (!prov?.supportsAutoSave || state.cloudBusy) return;
      state.cloudBusy = true;
      renderAll();
      try {
        await prov.connect(state.settings);
        const hadRemote = await pullAndMergeFromActiveCloud({ interactive: true, pushAfter: true });
        showToast(
          hadRemote
            ? `${prov.name} connecté et données synchronisées ✓`
            : `${prov.name} connecté et sauvegarde créée ✓`
        );
      } catch (err) {
        state.cloudSaveState = 'error';
        state.lastCloudError = err?.message || 'Erreur de connexion';
        showToast(`Erreur ${prov.name} : ${err?.message || 'connexion impossible'}`);
      } finally {
        state.cloudBusy = false;
        renderAll();
      }
    };
  }

  const btnCloudSaveNow = $('btn-cloud-save-now');
  if (btnCloudSaveNow) {
    btnCloudSaveNow.onclick = async (e) => {
      e.stopPropagation();
      const prov = getActiveCloudProvider();
      if (!prov?.supportsAutoSave || state.cloudBusy) return;
      if (state.dataset?.isDemo) {
        showToast('Désactive le mode démo avant d’enregistrer sur le cloud.');
        return;
      }
      state.cloudBusy = true;
      state.cloudSaveState = 'saving';
      renderAll();
      try {
        await prov.write(buildCloudPayload());
        state.cloudSaveState = 'saved';
        state.lastCloudSaveAt = Date.now();
        state.lastCloudError = '';
        showToast(`Sauvegarde envoyée sur ${prov.name} ✓`);
      } catch (err) {
        state.cloudSaveState = 'error';
        state.lastCloudError = err?.message || 'Échec de l’envoi';
        showToast(`Erreur ${prov.name} : ${err?.message || 'sauvegarde échouée'}`);
      } finally {
        state.cloudBusy = false;
        renderAll();
      }
    };
  }

  const btnCloudRestoreNow = $('btn-cloud-restore-now');
  if (btnCloudRestoreNow) {
    btnCloudRestoreNow.onclick = async (e) => {
      e.stopPropagation();
      const prov = getActiveCloudProvider();
      if (!prov?.supportsAutoSave || state.cloudBusy) return;
      state.cloudBusy = true;
      renderAll();
      try {
        const remote = await prov.read();
        if (!remote) {
          showToast(`Aucune sauvegarde trouvée sur ${prov.name}.`);
        } else {
          const merged = mergeSyncedPayloads(buildCloudPayload(), remote);
          applyMergedCloudPayload(merged);
          await persistSettings({ pushCloud: false });
          await persistDataset({ pushCloud: false });
          showToast(`Données restaurées depuis ${prov.name} ✓`);
        }
      } catch (err) {
        state.cloudSaveState = 'error';
        state.lastCloudError = err?.message || 'Échec de la restauration';
        showToast(`Erreur ${prov.name} : ${err?.message || 'restauration échouée'}`);
      } finally {
        state.cloudBusy = false;
        renderAll();
      }
    };
  }

  const btnCloudDisconnect = $('btn-cloud-disconnect');
  if (btnCloudDisconnect) {
    btnCloudDisconnect.onclick = async (e) => {
      e.stopPropagation();
      const prov = getActiveCloudProvider();
      if (!prov?.supportsAutoSave || state.cloudBusy) return;
      await prov.disconnect();
      state.cloudSaveState = 'idle';
      state.lastCloudSaveAt = 0;
      state.lastCloudError = '';
      showToast(`${prov.name} déconnecté.`);
      renderAll();
    };
  }

  // Storage local file & backup
  const btnLinkFile = $('btn-link-file');
  if (btnLinkFile) btnLinkFile.onclick = async (e) => {
    e.stopPropagation();
    try {
      const handle = await createNewLocalFile();
      state.linkedFileName = handle.name;
      await writeToLocalFile(state.dataset);
      showToast(`Fichier lié et sauvegardé : ${handle.name}`);
      renderAll();
    } catch (err) {
      if (err.name !== 'AbortError') showToast(err.message);
    }
  };
  const btnSaveFile = $('btn-save-file');
  if (btnSaveFile) btnSaveFile.onclick = async (e) => {
    e.stopPropagation();
    try {
      await writeToLocalFile(state.dataset);
      showToast('Cache sauvegardé dans le fichier .json lié.');
    } catch (err) { showToast(err.message); }
  };
  const btnLoadFile = $('btn-load-file');
  if (btnLoadFile) btnLoadFile.onclick = async (e) => {
    e.stopPropagation();
    try {
      let data = await readFromLocalFile();
      if (!data) {
        const h = await pickExistingLocalFile();
        state.linkedFileName = h.name;
        data = await readFromLocalFile();
      }
      if (data && data.photos) {
        state.dataset = data;
        await persistDataset();
        recomputeAnalytics();
        showToast('Cache rechargé depuis le fichier .json.');
        renderAll();
      }
    } catch (err) {
      if (err.name !== 'AbortError') showToast(err.message);
    }
  };
  const btnDownloadJson = $('btn-download-json');
  if (btnDownloadJson) btnDownloadJson.onclick = () => {
    exportJsonBackup(state.dataset, 'babel-flickr-cache.json');
    showToast('Sauvegarde .json téléchargée.');
  };
  const btnImportJson = $('btn-import-json');
  if (btnImportJson) btnImportJson.onclick = () => $('inp-import-json').click();
  const btnClearCache = $('btn-clear-cache');
  if (btnClearCache) btnClearCache.onclick = async () => {
    state.dataset = createEmptyDataset();
    await kvDel(DATASET_KEY);
    await clearLinkedFileHandle();
    state.linkedFileName = '';
    recomputeAnalytics();
    showToast('Cache Flickr vidé.');
    renderAll();
  };

  // Security (Biometrics + Backup PIN)
  const btnToggleBio = $('btn-toggle-bio');
  if (btnToggleBio) {
    btnToggleBio.onclick = async () => {
      if (state.settings.webauthnCredId) {
        state.settings.webauthnCredId = null;
        await persistSettings();
        showToast('Biométrie désactivée.');
        renderAll();
      } else {
        try {
          const credId = await registerBiometric(state.dataset?.user?.username || 'babel-flickr-user');
          state.settings.webauthnCredId = credId;
          await persistSettings();
          showToast('Biométrie activée !');
          renderAll();
        } catch (err) {
          showToast(err.message || 'Activation biométrique annulée.');
        }
      }
    };
  }
  const btnSetPin = $('btn-set-pin');
  if (btnSetPin) {
    btnSetPin.onclick = async () => {
      const pin = ($('inp-new-pin')?.value || '').trim();
      if (!/^\d{4,8}$/.test(pin)) {
        showToast(t().settings.pinInvalid);
        return;
      }
      const { salt, hash } = await hashPin(pin);
      state.settings.pinSalt = salt;
      state.settings.pinHash = hash;
      await persistSettings();
      showToast(t().settings.pinSaved);
      renderAll();
    };
  }
  const btnClearPin = $('btn-clear-pin');
  if (btnClearPin) {
    btnClearPin.onclick = async () => {
      state.settings.pinSalt = null;
      state.settings.pinHash = null;
      await persistSettings();
      showToast(t().settings.pinRemoved);
      renderAll();
    };
  }

  // Version & Device copy
  const btnCopyAbout = $('btn-copy-about');
  if (btnCopyAbout) {
    btnCopyAbout.onclick = () => {
      const txt = `Babel Flickr v${APP_CONFIG.appVersion} (${APP_CONFIG.buildDate}) | ${window.innerWidth}x${window.innerHeight} / ${screen.width}x${screen.height} @${window.devicePixelRatio || 1}x | ${navigator.language} | ${navigator.hardwareConcurrency || '?'} CPU`;
      navigator.clipboard?.writeText(txt).catch(() => {});
      showToast(t().settings.aboutCopied);
    };
  }

  // Publication views (Groupes & Canaux + Publier une photo)
  if (state.view === 'groups' || state.view === 'publish') {
    wirePublicationEvents(getPublicationCtx());
  }

  // Inline clear (×) buttons on all filter inputs
  document.querySelectorAll('[data-clear-input]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const inp = $(btn.dataset.clearInput);
      if (!inp) return;
      inp.value = '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const refreshed = $(btn.dataset.clearInput);
      if (refreshed) refreshed.focus();
    };
  });
}

/* ---------- Static Global Listeners ---------- */
function bindStaticEvents() {
  const menuBtn = $('brand-menu-btn');
  if (menuBtn) {
    menuBtn.onclick = (e) => {
      e.stopPropagation();
      if (isPhoneViewport()) {
        if (state.syncMenuOpen) closeSyncMenu();
        if (state.openDropdown || state.openBulkDd) {
          state.openDropdown = null;
          state.openBulkDd = false;
        }
        state.mobilePickerOpen = !state.mobilePickerOpen;
        renderMobilePicker();
      } else {
        toggleSidebarRail();
      }
    };
  }

  const brandHome = $('brand-home-btn');
  if (brandHome) brandHome.onclick = () => setView('overview');

  $('sync-status-pill').onclick = () => openSettings('api', false);

  $('btn-period-top').onclick = () => {
    if (state.view === 'settings' && state.settingsTab === 'period') closeSettings();
    else openSettings('period', false);
  };

  $('btn-sync').onclick = (e) => toggleSyncMenu(e);
  $('btn-pause-sync').onclick = () => state.syncAbort?.abort();
  $('btn-exit-demo').onclick = () => openSettings('api', false);

  // Biometric setup modal
  const closeBioModal = () => {
    $('bio-setup-modal').classList.add('hidden');
    syncOverlayHistory();
  };
  $('btn-close-bio-modal').onclick = closeBioModal;
  $('btn-bio-modal-close').onclick = closeBioModal;
  $('btn-bio-modal-go').onclick = () => {
    $('bio-setup-modal').classList.add('hidden');
    openSettings('security', false);
  };

  // Lock screen
  $('btn-unlock-bio').onclick = tryBiometricUnlock;
  document.querySelectorAll('.pin-key[data-digit]').forEach((btn) => {
    btn.onclick = () => {
      if (state.pinBuffer.length >= 8) return;
      state.pinBuffer += btn.dataset.digit;
      updatePinDisplay();
    };
  });
  $('btn-pin-back').onclick = () => {
    state.pinBuffer = state.pinBuffer.slice(0, -1);
    updatePinDisplay();
  };
  $('btn-pin-submit').onclick = tryPinUnlock;

  // Custom wallpaper upload
  $('inp-custom-wp').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      state.settings.customWallpaper = reader.result;
      await persistSettings();
      applyWallpaper();
      renderAll();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Import JSON backup
  $('inp-import-json').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || typeof parsed.photos !== 'object') throw new Error('Format .json invalide.');
        state.dataset = parsed;
        await persistDataset();
        recomputeAnalytics();
        showToast('Sauvegarde .json importée avec succès.');
        renderAll();
      } catch (err) {
        showToast(err.message || 'Erreur lors de l’import .json.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Floating popovers, sync dropdown & modals (modals only close on explicit button/Escape, never on backdrop click)
  $('sync-dd-menu').onclick = (e) => e.stopPropagation();
  $('channel-color-dropdown').onclick = (e) => e.stopPropagation();
  $('group-channels-dropdown').onclick = (e) => e.stopPropagation();
  $('bio-setup-modal').onclick = (e) => e.stopPropagation();
  $('pub-log-modal').onclick = (e) => e.stopPropagation();
  $('pub-log-modal-card').onclick = (e) => e.stopPropagation();
  $('group-info-modal').onclick = (e) => e.stopPropagation();
  $('group-info-modal-card').onclick = (e) => e.stopPropagation();
  $('feed-photo-modal').onclick = (e) => e.stopPropagation();
  $('feed-photo-modal-card').onclick = (e) => e.stopPropagation();

  // Close open dropdowns, search bar (if empty) & popovers on outside click / Escape
  document.addEventListener('click', () => {
    let needRender = false;
    if (state.openSearchKey && !(state[state.openSearchKey] || '').trim()) {
      state.openSearchKey = null;
      needRender = true;
    }
    if (state.syncMenuOpen) closeSyncMenu();
    if (state.openChannelColorId) closeChannelColorPopover(state);
    if (state.openGroupPopoverId) closeGroupChannelsPopover(state);
    if (state.openDropdown || state.openBulkDd || state.showBulkNewChannelForm) {
      state.openDropdown = null;
      state.openBulkDd = false;
      state.showBulkNewChannelForm = false;
      needRender = true;
    }
    if (needRender) renderAll();
  });
  const onNativeFullscreenChange = () => {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl && state.feedModalPhotoId && state.feedModalFullscreen) {
      lastNativeFsExitAt = Date.now();
      toggleFeedPhotoFullscreen(false);
    } else if (fsEl && state.feedModalPhotoId && state.feedModalFullscreen) {
      requestAnimationFrame(() => applyFeedPhotoTransform());
    }
  };
  document.addEventListener('fullscreenchange', onNativeFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onNativeFullscreenChange);

  document.addEventListener('keydown', (e) => {
    if (state.feedModalPhotoId) {
      const tag = (e.target?.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (Date.now() - lastNativeFsExitAt < 250) {
          return;
        }
        if (state.feedModalFullscreen) {
          toggleFeedPhotoFullscreen(false);
        } else {
          closeFeedPhotoModal();
        }
        return;
      }
      if (!inInput) {
        if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          toggleFeedPhotoFullscreen();
          return;
        }
        if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
          e.preventDefault();
          adjustFeedPhotoZoom(0.25);
          return;
        }
        if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
          e.preventDefault();
          adjustFeedPhotoZoom(-0.25);
          return;
        }
        if (e.key === '0' || e.code === 'Numpad0') {
          e.preventDefault();
          resetFeedPhotoZoom();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          navFeedPhotoModal(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          navFeedPhotoModal(1);
          return;
        }
      }
    }
    if (e.key !== 'Escape') return;
    if (e.repeat || Date.now() - lastFeedModalCloseAt < 350) return;
    // Strict top-down overlay stack: close ONLY the single topmost open layer
    if (state.leaveGroupsModal) {
      e.preventDefault();
      if (state.leaveGroupsModal.phase !== 'running') {
        closeLeaveGroupsModal(state);
      }
      return;
    }
    if (state.groupInfoModalGroupId) {
      e.preventDefault();
      closeGroupInfoModal(state);
      return;
    }
    if (isBioModalOpen()) {
      e.preventDefault();
      $('bio-setup-modal').classList.add('hidden');
      syncOverlayHistory();
      return;
    }
    if (state.pubLogModalOpen) {
      e.preventDefault();
      closePubLogModal(state);
      return;
    }
    if (state.openChannelColorId) {
      closeChannelColorPopover(state);
      return;
    }
    if (state.openGroupPopoverId) {
      closeGroupChannelsPopover(state);
      return;
    }
    if (state.syncMenuOpen) {
      closeSyncMenu();
      return;
    }
    if (state.openBulkDd || state.showBulkNewChannelForm) {
      state.openBulkDd = false;
      state.showBulkNewChannelForm = false;
      renderAll();
      return;
    }
    if (state.openDropdown) {
      state.openDropdown = null;
      renderAll();
      return;
    }
    if (state.openSearchKey) {
      state.openSearchKey = null;
      renderAll();
      return;
    }
    if (state.mobilePickerOpen) {
      state.mobilePickerOpen = false;
      renderMobilePicker();
      return;
    }
  });

  // Hardware / Browser Back button support (closes topmost popup or navigates to previous screen)
  window.addEventListener('popstate', handleHistoryPopState);

  // Sidebar collapsed icon rail Liquid Glass tooltips
  initSidebarRailTooltips();

  // Live theme & viewport changes
  themeMediaQuery.addEventListener('change', () => {
    if (state.settings.theme === 'auto') {
      applyTheme();
      renderAll();
    }
  });
  phoneMediaQuery.addEventListener('change', () => {
    state.mobilePickerOpen = false;
    renderAll();
  });

  // Resizable Desktop Sidebar (same pattern as Babel Hub)
  const resizer = $('sidebar-resizer');
  let dragging = false;
  resizer.addEventListener('pointerdown', (e) => {
    dragging = true;
    resizer.setPointerCapture(e.pointerId);
  });
  resizer.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const w = applySidebarWidth(e.clientX - 16);
    state.settings.sidebarWidth = w;
  });
  resizer.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    persistSettings();
  });

  // Refresh Bing Image of the Day automatically when returning to the app or reconnecting
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shouldAutoRefreshBing()) {
      refreshBingDailyImage(isBingCacheStale());
    }
  });
  window.addEventListener('online', () => {
    if (shouldAutoRefreshBing()) {
      refreshBingDailyImage(true);
    }
  });

  // PWA beforeinstallprompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredPrompt = e;
    if (state.view === 'settings' && state.settingsTab === 'install') renderAll();
  });
}

async function importSetupFromUrlHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#setup=')) return false;
  try {
    const params = new URLSearchParams(hash.slice('#setup='.length));
    const k = (params.get('k') || '').trim();
    const u = (params.get('u') || '').trim();
    const o = (params.get('o') || '').trim();
    if (!k && !u && !o) return false;
    if (k) state.settings.apiKey = k;
    if (u) state.settings.flickrUserInput = u;
    if (o) {
      state.settings.oauthRelayUrl = o;
      if (!state.settings.publishProxyUrl) state.settings.publishProxyUrl = o;
    }
    await persistSettings();
    // Immediately scrub secrets from URL bar & history
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      window.location.hash = '';
    }
    return true;
  } catch {
    return false;
  }
}

async function init() {
  const savedSettings = await kvGet(SETTINGS_KEY, null);
  const hasExclusiveAccordions = savedSettings?.sidebarSections && 'parametres' in savedSettings.sidebarSections;
  state.settings = {
    ...structuredClone(DEFAULT_SETTINGS),
    ...(savedSettings || {}),
    sidebarSections: hasExclusiveAccordions
      ? { ...DEFAULT_SETTINGS.sidebarSections, ...savedSettings.sidebarSections }
      : { analyses: true, publication: true, parametres: true },
    activePeriod: {
      ...DEFAULT_SETTINGS.activePeriod,
      ...(savedSettings?.activePeriod || {})
    },
    ignoredRecipByCat: {
      ...structuredClone(DEFAULT_SETTINGS.ignoredRecipByCat),
      ...(savedSettings?.ignoredRecipByCat || {})
    }
  };
  ensureIgnoredRecipByCat();
  state.settings.wallpaper = normalizeWallpaperId(state.settings.wallpaper);
  if (!state.settings.followersRelayUrl) {
    state.settings.followersRelayUrl = DEFAULT_SETTINGS.followersRelayUrl;
  }

  state.babelAssetsWallpapers = await getCachedBabelAssetsWallpapers();
  const cachedBing = await kvGet(BING_CACHE_KEY, null);
  if (cachedBing?.url) {
    state.bingImageUrl = cachedBing.url;
    state.bingImageCheckedAt = Number(cachedBing.checkedAt) || 0;
    state.bingImageMkt = cachedBing.mkt || '';
  }

  const importedFromQr = await importSetupFromUrlHash();

  const savedDataset = await kvGet(DATASET_KEY, null);
  if (savedDataset && typeof savedDataset.photos === 'object') {
    state.dataset = savedDataset;
  }
  ensurePublicationData(state.dataset);
  if (
    state.dataset.isDemo &&
    (!state.dataset.groups.length ||
      !state.dataset.exploreHits ||
      !Object.keys(state.dataset.exploreHits).length ||
      !(state.dataset.feedPhotos || []).length ||
      !(state.dataset.exploreTodayPhotos || []).length)
  ) {
    // Upgrade existing demo cache seamlessly with demo Groups, Channels, Explore hits & Feed photos
    const freshDemo = buildDemoDataset();
    if (!state.dataset.groups.length) {
      state.dataset.groups = freshDemo.groups;
      state.dataset.channels = freshDemo.channels;
      state.dataset.groupChannelMap = freshDemo.groupChannelMap;
    }
    if (!state.dataset.exploreHits || !Object.keys(state.dataset.exploreHits).length) {
      state.dataset.exploreHits = freshDemo.exploreHits;
      state.dataset.exploreCheckedDates = freshDemo.exploreCheckedDates || {};
    }
    if (!(state.dataset.feedPhotos || []).length) {
      state.dataset.feedPhotos = freshDemo.feedPhotos;
      state.dataset.feedSyncedAt = freshDemo.feedSyncedAt;
    }
    if (!(state.dataset.exploreTodayPhotos || []).length) {
      state.dataset.exploreTodayPhotos = freshDemo.exploreTodayPhotos;
      state.dataset.exploreTodaySyncedAt = freshDemo.exploreTodaySyncedAt;
    }
    await persistDataset();
  }

  const linkedHandle = await getLinkedFileHandle();
  if (linkedHandle?.name) state.linkedFileName = linkedHandle.name;

  await restoreAllStorageSessions(state.settings);

  applyTheme();
  applySidebarWidth();
  applyWallpaper();
  recomputeAnalytics();
  bindStaticEvents();
  try {
    window.history.replaceState({ bfKind: 'view', idx: 0, snap: captureViewSnapshot() }, '');
  } catch {
    // ignore
  }
  renderAll();
  refreshBabelAssetsWallpapers();
  if (isBingWallpaperActive()) {
    refreshBingDailyImage(true);
  }
  window.addEventListener('resize', () => {
    syncTopbarHeight();
    if (state.feedModalPhotoId) applyFeedPhotoTransform();
  });
  refreshStorageEstimate();
  if (importedFromQr) {
    showToast('🔑 Configuration Flickr importée automatiquement depuis le QR code !');
  }

  // Silently check Google Apps Script OAuth status & refresh Followers if real account & stale (> 6h)
  if (getGasRelayUrl()) {
    checkRelayOAuthStatus(true);
  }
  if (!state.dataset.isDemo && navigator.onLine) {
    const activeCloud = getActiveCloudProvider();
    if (activeCloud?.supportsAutoSave && activeCloud.isConnected()) {
      pullAndMergeFromActiveCloud({ interactive: false, pushAfter: false })
        .then((hadRemote) => {
          if (hadRemote) renderAll();
        })
        .catch(() => {});
    }
  }
  if (!state.dataset.isDemo && state.dataset.user && state.settings.followersRelayUrl) {
    const lastTs = state.dataset.followersStats?.fetchedAt || 0;
    if (!lastTs || Date.now() - lastTs > 6 * 3600 * 1000) {
      refreshFollowerStats(true);
    }
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    let swReloading = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }

  // Automatic background polling (every 15 min) for Bing Image of the Day changes
  setInterval(() => {
    if (!document.hidden && shouldAutoRefreshBing()) {
      refreshBingDailyImage(true);
    }
  }, BING_POLL_INTERVAL_MS);
}

init();
