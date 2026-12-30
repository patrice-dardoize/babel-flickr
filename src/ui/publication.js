import { buildBuddyIconUrl, decodeHtmlEntities, fetchGroupInfo, fetchPhotoGroups, fetchUserGroupActivity } from '../core/flickrApi.js';

export const CHANNEL_SWATCHES = [
  '#38bdf8', '#34d399', '#a78bfa', '#f472b6', '#fbbf24',
  '#fb7185', '#22d3ee', '#818cf8', '#f97316', '#94a3b8'
];

const FALLBACK_GRADS = [
  'linear-gradient(135deg,#0ea5e9,#312e81)',
  'linear-gradient(135deg,#ec4899,#4c1d95)',
  'linear-gradient(135deg,#14b8a6,#0f172a)',
  'linear-gradient(135deg,#64748b,#0f172a)',
  'linear-gradient(135deg,#f59e0b,#7c2d12)',
  'linear-gradient(135deg,#38bdf8,#0e7490)'
];

function getGroupInitials(name) {
  const words = String(name || '?').trim().split(/[\s\-_/&]+/).filter(Boolean);
  if (!words.length) return 'G';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function getGroupFallbackBg(idOrName) {
  const s = String(idOrName || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return FALLBACK_GRADS[h % FALLBACK_GRADS.length];
}

function renderGroupIconHtml(group, sizePx, escapeHtml) {
  const url = group ? buildBuddyIconUrl(group.id, group.iconserver, group.iconfarm) : '';
  const initials = escapeHtml(getGroupInitials(group?.name));
  const bg = getGroupFallbackBg(group?.id || group?.name);
  const fontSize = Math.max(10, Math.round(sizePx * 0.36));
  const radius = sizePx <= 26 ? 8 : 10;
  if (url) {
    return `
      <span class="group-avatar-wrap" style="width:${sizePx}px; height:${sizePx}px; border-radius:${radius}px; background:${bg};">
        <img class="group-avatar-img" src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='inline-flex';" />
        <span class="group-avatar-fallback" style="display:none; font-size:${fontSize}px;">${initials}</span>
      </span>
    `;
  }
  return `
    <span class="group-avatar-wrap" style="width:${sizePx}px; height:${sizePx}px; border-radius:${radius}px; background:${bg};">
      <span class="group-avatar-fallback" style="font-size:${fontSize}px;">${initials}</span>
    </span>
  `;
}

export function hexToRgb(hex) {
  const m = String(hex || '#38bdf8').trim().replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 56, g: 189, b: 248 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  const toH = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb(h, s, l) {
  const hn = (((Number(h) || 0) % 360) + 360) % 360 / 360;
  const sn = Math.max(0, Math.min(100, Number(s) || 0)) / 100;
  const ln = Math.max(0, Math.min(100, Number(l) || 0)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
  };
}

export function ensurePublicationData(dataset) {
  if (!dataset) return;
  if (!Array.isArray(dataset.groups)) dataset.groups = [];
  for (const g of dataset.groups) {
    if (g && typeof g.name === 'string' && g.name.includes('&')) {
      g.name = decodeHtmlEntities(g.name);
    }
  }
  if (!Array.isArray(dataset.channels)) dataset.channels = [];
  if (!dataset.groupChannelMap || typeof dataset.groupChannelMap !== 'object') {
    dataset.groupChannelMap = {};
  }
  if (!dataset.photoPools || typeof dataset.photoPools !== 'object') {
    dataset.photoPools = {};
  }
  if (!dataset.groupInfos || typeof dataset.groupInfos !== 'object') {
    dataset.groupInfos = {};
  }
  if (!dataset.groupUserStats || typeof dataset.groupUserStats !== 'object') {
    dataset.groupUserStats = {};
  }
}

export function getGroupChannelIds(dataset, groupId) {
  ensurePublicationData(dataset);
  const valid = new Set(dataset.channels.map((c) => c.id));
  const list = dataset.groupChannelMap[groupId] || [];
  return list.filter((id) => valid.has(id));
}

export function getUnassignedGroupsCount(dataset) {
  ensurePublicationData(dataset);
  return dataset.groups.filter((g) => getGroupChannelIds(dataset, g.id).length === 0).length;
}

function getPhotoCachedPools(state, photoId) {
  if (!photoId) return null;
  if (state.photoPoolsCache && Array.isArray(state.photoPoolsCache[photoId])) {
    return state.photoPoolsCache[photoId];
  }
  if (state.dataset?.photoPools && Array.isArray(state.dataset.photoPools[photoId])) {
    return state.dataset.photoPools[photoId];
  }
  if (state.dataset?.isDemo) {
    ensurePublicationData(state.dataset);
    const total = state.dataset.groups.length;
    if (!total) return [];
    const seed = String(photoId).split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    // Realistic distribution: some photos in 4-6 groups, some in 2-3, a few in 0-1
    const count = seed % 5 === 0 ? 0 : seed % 4 === 0 ? 1 : 2 + (seed % 5);
    const picked = [];
    for (let i = 0; i < Math.min(count, total); i++) {
      picked.push(state.dataset.groups[(seed + i * 2) % total]);
    }
    const dedup = Array.from(new Map(picked.map((g) => [g.id, g])).values());
    state.photoPoolsCache[photoId] = dedup;
    return dedup;
  }
  return null;
}

function getSharedTags(photoA, photoB) {
  const tagsA = (photoA?.tags || []).map((t) => String(t).toLowerCase()).filter(Boolean);
  if (!tagsA.length) return [];
  const setA = new Set(tagsA);
  const shared = [];
  const seen = new Set();
  for (const raw of photoB?.tags || []) {
    const low = String(raw).toLowerCase();
    if (setA.has(low) && !seen.has(low)) {
      seen.add(low);
      shared.push(raw);
    }
  }
  return shared;
}

/**
 * Ranks candidate reference photos prioritizing:
 *  1) Photos published in multiple groups (>= 2 groups first, 1/unknown middle, 0 groups last)
 *  2) Most tags in common with the target photo to publish
 *  3) Most groups published in
 *  4) Most recent upload date
 */
function rankReferencePhotos(state, allPhotos, curPhoto, query) {
  const q = String(query || '').trim().toLowerCase();
  const candidates = allPhotos
    .filter((p) => p.id !== curPhoto?.id && (!q || (p.title || '').toLowerCase().includes(q)))
    .map((p) => {
      const sharedTags = getSharedTags(curPhoto, p);
      const cachedPools = getPhotoCachedPools(state, p.id);
      const groupCount = cachedPools ? cachedPools.length : null;
      // Tier: 2 = confirmed >= 2 groups, 1 = 1 group or unknown, 0 = confirmed 0 groups
      const tier = groupCount === null ? 1 : groupCount >= 2 ? 2 : groupCount === 1 ? 1 : 0;
      return {
        photo: p,
        sharedTags,
        sharedCount: sharedTags.length,
        groupCount,
        tier
      };
    });

  candidates.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (b.sharedCount !== a.sharedCount) return b.sharedCount - a.sharedCount;
    const gcA = a.groupCount ?? -1;
    const gcB = b.groupCount ?? -1;
    if (gcB !== gcA) return gcB - gcA;
    return Number(b.photo.dateUpload || 0) - Number(a.photo.dateUpload || 0);
  });

  return candidates;
}

let refPreloadSeq = 0;
let pubPhotosPreloadSeq = 0;
let pubPhotoSearchPreloadTimer = null;
let groupUserStatsPreloadSeq = 0;

function formatShortGroupDate(unixSec) {
  const n = Number(unixSec || 0);
  if (!n) return '';
  try {
    return new Date(n * 1000).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

function renderGroupActivityInlineHtml(stat, isCompact = false) {
  if (!stat || stat.inaccessible || stat.count === null || stat.count === undefined) {
    return '';
  }
  const cnt = Number(stat.count || 0);
  const ts = Number(stat.lastPostedAt || 0);
  const oneYearAgo = Math.floor(Date.now() / 1000) - 365 * 86400;
  const dateLbl = ts > 0 ? formatShortGroupDate(ts) : '';
  const isStale = cnt === 0 || (ts > 0 && ts < oneYearAgo);
  if (isCompact) {
    return `<span class="mono" style="font-size:10px; color:${isStale ? 'var(--accent-amber)' : 'var(--text-dim)'};" title="${cnt} photo${cnt > 1 ? 's' : ''} publiée${cnt > 1 ? 's' : ''}${dateLbl ? ` · Dernière : ${dateLbl}` : ' · Jamais publié'}">🖼 ${cnt}${dateLbl ? ` · ${dateLbl}` : ''}</span>`;
  }
  const photoSpan = `<span style="${cnt === 0 ? 'color:var(--accent-amber);' : ''}" title="${cnt} de tes photos publiées dans ce groupe">🖼 ${cnt} photo${cnt > 1 ? 's' : ''}</span>`;
  const dateSpan = dateLbl
    ? `<span style="${ts < oneYearAgo ? 'color:var(--accent-amber);' : ''}" title="Dernière publication d’une de tes photos dans ce groupe : ${dateLbl}">📅 ${dateLbl}</span>`
    : `<span style="color:var(--accent-amber);" title="Aucune de tes photos n’a encore été publiée dans ce groupe">📅 Jamais</span>`;
  return `<span>·</span>${photoSpan}<span>·</span>${dateSpan}`;
}

function patchGroupActivitySlotInDom(state, gid) {
  if (typeof document === 'undefined') return;
  const slots = document.querySelectorAll(`[data-grp-stat-slot="${CSS.escape(String(gid))}"]`);
  if (!slots.length) return;
  const stat = state.dataset?.groupUserStats?.[gid] || null;
  for (let i = 0; i < slots.length; i++) {
    const el = slots[i];
    const isCompact = el.dataset.grpStatCompact === '1';
    el.innerHTML = renderGroupActivityInlineHtml(stat, isCompact);
  }
}

export async function preloadGroupUserStats(ctx, force = false) {
  const { state, persistDataset, renderAll } = ctx;
  if (state.dataset?.isDemo) return;
  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  const nsid = (state.dataset?.user?.nsid || '').trim();
  if (!apiKey || !nsid) return;

  ensurePublicationData(state.dataset);
  const groups = state.dataset.groups || [];
  if (!groups.length) return;

  const now = Date.now();
  const FRESH_MS = 24 * 60 * 60 * 1000;
  const toFetch = groups
    .filter((g) => {
      if (force) return true;
      const cur = state.dataset.groupUserStats[g.id];
      return !cur || !cur.fetchedAt || now - Number(cur.fetchedAt) >= FRESH_MS;
    })
    .map((g) => g.id);

  if (!toFetch.length) return;

  const seq = ++groupUserStatsPreloadSeq;
  state.groupActivitySyncing = true;
  state.groupActivityProgress = `0/${toFetch.length}`;
  const updateProgressLabel = () => {
    const el = document.getElementById('grp-activity-pill');
    if (el) {
      el.hidden = !state.groupActivitySyncing;
      el.textContent = `⏳ Activité ${state.groupActivityProgress}`;
    }
  };
  updateProgressLabel();

  let cursor = 0;
  let done = 0;
  let dirty = 0;
  const concurrency = 6;

  async function worker() {
    while (cursor < toFetch.length) {
      if (seq !== groupUserStatsPreloadSeq) return;
      const gid = toFetch[cursor++];
      const res = await fetchUserGroupActivity(apiKey, gid, nsid);
      if (seq !== groupUserStatsPreloadSeq) return;
      state.dataset.groupUserStats[gid] = res;
      done++;
      dirty++;
      state.groupActivityProgress = `${done}/${toFetch.length}`;
      if (state.view === 'groups') {
        patchGroupActivitySlotInDom(state, gid);
        updateProgressLabel();
      }
      if (dirty >= 40) {
        dirty = 0;
        await persistDataset?.();
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker())
  );

  if (seq !== groupUserStatsPreloadSeq) return;
  state.groupActivitySyncing = false;
  state.groupActivityProgress = '';
  await persistDataset?.();
  if (state.view === 'groups') {
    updateProgressLabel();
    if (state.groupSort && state.groupSort !== 'name') {
      renderAll();
    }
  }
}

function patchVisiblePubPhotoGroupBadges(state) {
  if (typeof document === 'undefined') return;
  const pills = document.querySelectorAll('[data-pub-grp-pill]');
  for (let i = 0; i < pills.length; i++) {
    const pill = pills[i];
    const pid = pill.dataset.pubGrpPill;
    const pools = getPhotoCachedPools(state, pid);
    const grpCnt = pools ? pools.length : null;
    const grpCls = grpCnt === null ? 'is-groups-zero' : grpCnt >= 60 ? 'is-groups-full' : grpCnt > 0 ? 'is-groups' : 'is-groups-zero';
    const grpVal = grpCnt !== null ? String(grpCnt) : state.pubPhotosPreloading ? '…' : '—';
    const grpTitle = grpCnt !== null
      ? `Déjà publiée dans ${grpCnt} groupe${grpCnt > 1 ? 's' : ''}`
      : state.pubPhotosPreloading
        ? 'Vérification des groupes…'
        : 'Nombre de groupes non encore chargé';
    pill.className = `pub-metric-pill ${grpCls} mono`;
    pill.title = grpTitle;
    const valSpan = pill.lastElementChild;
    if (valSpan) valSpan.textContent = grpVal;
  }
}

export async function preloadVisiblePublishPhotoPools(ctx, force = false) {
  const { state, persistDataset, renderAll } = ctx;
  if (state.view !== 'publish' || state.dataset?.isDemo) return;
  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  if (!apiKey) return;

  ensurePublicationData(state.dataset);
  const allPhotos = getSortedPhotos(state.dataset);
  const pq = (state.pubPhotoQuery || '').trim().toLowerCase();
  const visible = allPhotos
    .filter((p) => !pq || (p.title || '').toLowerCase().includes(pq))
    .slice(0, 8);

  if (!visible.length) return;
  if (!state.photoPoolsFetchedAt || typeof state.photoPoolsFetchedAt !== 'object') {
    state.photoPoolsFetchedAt = {};
  }

  const now = Date.now();
  const FRESH_MS = 5 * 60 * 1000;
  const toFetch = visible
    .filter((p) => {
      if (force) return true;
      const last = Number(state.photoPoolsFetchedAt[p.id] || 0);
      return !last || now - last >= FRESH_MS;
    })
    .map((p) => p.id);

  if (!toFetch.length) return;

  const seq = ++pubPhotosPreloadSeq;
  const needsIndicator = toFetch.some((pid) => getPhotoCachedPools(state, pid) === null);
  state.pubPhotosPreloading = true;
  if (needsIndicator) patchVisiblePubPhotoGroupBadges(state);

  let cursor = 0;
  let changed = false;
  let curPhotoChanged = false;
  const concurrency = 4;

  async function worker() {
    while (cursor < toFetch.length) {
      if (seq !== pubPhotosPreloadSeq) return;
      const pid = toFetch[cursor++];
      try {
        const prev = getPhotoCachedPools(state, pid);
        const pools = await fetchPhotoGroups(apiKey, pid, state.dataset.groups);
        state.photoPoolsCache[pid] = pools;
        state.dataset.photoPools[pid] = pools;
        state.photoPoolsFetchedAt[pid] = Date.now();
        if (!prev || prev.length !== pools.length) {
          changed = true;
          if (String(pid) === String(state.pubPhotoId)) curPhotoChanged = true;
        }
        if (state.view === 'publish') patchVisiblePubPhotoGroupBadges(state);
      } catch {
        // Ignore single-photo context errors during background preload
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker())
  );

  if (seq !== pubPhotosPreloadSeq) return;
  state.pubPhotosPreloading = false;
  const keys = Object.keys(state.dataset.photoPools);
  if (keys.length > 200) {
    for (const oldKey of keys.slice(0, keys.length - 200)) {
      delete state.dataset.photoPools[oldKey];
    }
  }
  await persistDataset();
  if (state.view === 'publish') {
    patchVisiblePubPhotoGroupBadges(state);
    if (curPhotoChanged) renderAll();
  }
}

export async function preloadReferencePhotoPools(ctx, curPhoto) {
  const { state, persistDataset, renderAll } = ctx;
  if (state.pubSourceMode !== 'photo' || state.dataset?.isDemo) return;
  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  if (!apiKey) return;

  ensurePublicationData(state.dataset);
  const allPhotos = getSortedPhotos(state.dataset);
  const ranked = rankReferencePhotos(state, allPhotos, curPhoto, state.pubRefPhotoQuery);

  // Pick top 16 tag-relevant candidates that don't yet have cached group contexts
  const toFetch = ranked
    .slice(0, 16)
    .filter((item) => item.groupCount === null)
    .map((item) => item.photo.id);

  if (!toFetch.length) return;

  const seq = ++refPreloadSeq;
  state.pubRefPreloading = true;
  if (state.pubLogModalOpen && state.pubLogPhase === 'ready') {
    state._refreshPubModalSourceList?.();
  } else if (state.view === 'publish') {
    renderAll();
  }

  let cursor = 0;
  let fetchedAny = false;
  const concurrency = 4;

  async function worker() {
    while (cursor < toFetch.length) {
      if (seq !== refPreloadSeq) return;
      const pid = toFetch[cursor++];
      try {
        const pools = await fetchPhotoGroups(apiKey, pid, state.dataset.groups);
        state.photoPoolsCache[pid] = pools;
        state.dataset.photoPools[pid] = pools;
        fetchedAny = true;
      } catch {
        // Ignore single-photo context errors during background ranking
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker())
  );

  if (seq !== refPreloadSeq) return;
  state.pubRefPreloading = false;
  if (fetchedAny) {
    // Keep persistent photoPools cache bounded (max 200 photos)
    const keys = Object.keys(state.dataset.photoPools);
    if (keys.length > 200) {
      for (const oldKey of keys.slice(0, keys.length - 200)) {
        delete state.dataset.photoPools[oldKey];
      }
    }
    await persistDataset();
  }
  if (state.pubLogModalOpen && state.pubLogPhase === 'ready' && state.pubSourceMode === 'photo') {
    state._refreshPubModalSourceList?.();
  } else if (state.view === 'publish' && state.pubSourceMode === 'photo') {
    renderAll();
  }
}

export function getCurPhotoExistingPools(state) {
  if (!state.pubPhotoId) return null;
  return getPhotoCachedPools(state, state.pubPhotoId);
}

export function getCurPhotoExistingGroupIdsSet(state) {
  const pools = getCurPhotoExistingPools(state);
  return new Set((pools || []).map((g) => String(g.id)));
}

export async function ensureSelectedPhotoPoolsLoaded(ctx, photoId = null) {
  const { state, persistDataset, renderAll } = ctx;
  const pid = String(photoId || state.pubPhotoId || '').trim();
  if (!pid || state.dataset?.isDemo) return getPhotoCachedPools(state, pid);
  const cached = getPhotoCachedPools(state, pid);
  if (cached !== null) return cached;
  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  if (!apiKey) return null;
  ensurePublicationData(state.dataset);
  try {
    const pools = await fetchPhotoGroups(apiKey, pid, state.dataset.groups);
    if (!state.photoPoolsCache || typeof state.photoPoolsCache !== 'object') state.photoPoolsCache = {};
    if (!state.photoPoolsFetchedAt || typeof state.photoPoolsFetchedAt !== 'object') state.photoPoolsFetchedAt = {};
    state.photoPoolsCache[pid] = pools;
    state.dataset.photoPools[pid] = pools;
    state.photoPoolsFetchedAt[pid] = Date.now();
    await persistDataset?.();
    if (state.view === 'publish' || state.view === 'photos') renderAll?.();
    return pools;
  } catch {
    return null;
  }
}

export function getPubAllChannelGroups(state) {
  ensurePublicationData(state.dataset);
  if (state.pubSourceMode === 'photo') {
    if (!state.pubRefPhotoId) return [];
    return getPhotoCachedPools(state, state.pubRefPhotoId) || [];
  }
  const selected = new Set(state.pubSelectedChannelIds);
  if (!selected.size) return [];
  return state.dataset.groups.filter((g) =>
    getGroupChannelIds(state.dataset, g.id).some((cid) => selected.has(cid))
  );
}

export function getPubAllSelectableGroups(state) {
  ensurePublicationData(state.dataset);
  const byId = new Map();
  for (const g of state.dataset.groups) {
    byId.set(String(g.id), g);
  }
  if (state.pubSourceMode === 'photo' && state.pubRefPhotoId) {
    for (const g of getPhotoCachedPools(state, state.pubRefPhotoId) || []) {
      const id = String(g.id);
      if (!byId.has(id)) byId.set(id, g);
    }
  }
  for (const g of getCurPhotoExistingPools(state) || []) {
    const id = String(g.id);
    if (!byId.has(id)) byId.set(id, g);
  }
  return Array.from(byId.values());
}

export function getPubTargetGroupIdsSet(state) {
  const channelIds = new Set(getPubAllChannelGroups(state).map((g) => String(g.id)));
  const existingIds = getCurPhotoExistingGroupIdsSet(state);
  const excluded = new Set((state.pubExcludedGroupIds || []).map(String));
  const manual = new Set((state.pubManualGroupIds || []).map(String));
  const out = new Set();
  for (const g of getPubAllSelectableGroups(state)) {
    const id = String(g.id);
    if ((channelIds.has(id) || existingIds.has(id) || manual.has(id)) && !excluded.has(id)) {
      out.add(id);
    }
  }
  return out;
}

export function getPubTargetGroups(state) {
  const targetSet = getPubTargetGroupIdsSet(state);
  return getPubAllSelectableGroups(state)
    .filter((g) => targetSet.has(String(g.id)))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

export function getPubDiff(state) {
  const allGroups = getPubAllSelectableGroups(state);
  const checkedSet = getPubTargetGroupIdsSet(state);
  const existingSet = getCurPhotoExistingGroupIdsSet(state);
  const cmpAlpha = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
  const toAdd = allGroups.filter((g) => checkedSet.has(String(g.id)) && !existingSet.has(String(g.id))).sort(cmpAlpha);
  const toRemove = allGroups.filter((g) => !checkedSet.has(String(g.id)) && existingSet.has(String(g.id))).sort(cmpAlpha);
  const keptExisting = allGroups.filter((g) => checkedSet.has(String(g.id)) && existingSet.has(String(g.id))).sort(cmpAlpha);
  return { toAdd, toRemove, keptExisting, totalActions: toAdd.length + toRemove.length };
}

export async function loadReferencePhotoGroups(ctx, refPhotoId) {
  const { state, persistDataset, renderAll, showToast } = ctx;
  if (!refPhotoId) return;
  state.pubRefPhotoId = refPhotoId;
  state.pubExcludedGroupIds = [];
  state.pubManualGroupIds = [];
  state.pubRefPhotoError = '';
  state.pubLog = [];
  state.pubLogPhase = 'idle';

  const cached = getPhotoCachedPools(state, refPhotoId);
  if (cached) {
    state.photoPoolsCache[refPhotoId] = cached;
    renderAll();
    return;
  }

  ensurePublicationData(state.dataset);
  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  if (!apiKey) {
    state.pubRefPhotoError = 'Clé API Flickr manquante pour lire les groupes de cette photo.';
    renderAll();
    return;
  }

  state.pubRefPhotoLoading = true;
  renderAll();
  try {
    const pools = await fetchPhotoGroups(apiKey, refPhotoId, state.dataset.groups);
    state.photoPoolsCache[refPhotoId] = pools;
    state.dataset.photoPools[refPhotoId] = pools;
    await persistDataset();
    if (!pools.length) {
      showToast('Cette photo modèle n’est publiée dans aucun groupe.');
    }
  } catch (err) {
    state.pubRefPhotoError = `Erreur API Flickr : ${err.message || 'impossible de lire les groupes de cette photo.'}`;
    showToast(state.pubRefPhotoError);
  } finally {
    state.pubRefPhotoLoading = false;
    renderAll();
  }
}

function getSortedPhotos(dataset) {
  const all = Object.values(dataset?.photos || {});
  return all.sort((a, b) => Number(b.dateUpload || 0) - Number(a.dateUpload || 0));
}

/* ---------- Floating Popovers ---------- */
export function closeChannelColorPopover(state) {
  state.openChannelColorId = null;
  state.colorAnchorRect = null;
  const dd = document.getElementById('channel-color-dropdown');
  if (dd) dd.classList.add('hidden');
  state._onOverlayChange?.();
}

export function closeGroupChannelsPopover(state) {
  state.openGroupPopoverId = null;
  state.groupPopoverAnchorRect = null;
  const dd = document.getElementById('group-channels-dropdown');
  if (dd) dd.classList.add('hidden');
  state._onOverlayChange?.();
}

export function closeGroupInfoModal(state) {
  state.groupInfoModalGroupId = null;
  state.groupInfoLoading = false;
  state.groupInfoError = '';
  const modal = document.getElementById('group-info-modal');
  if (modal) modal.classList.add('hidden');
  state._onOverlayChange?.();
}

function linkifyPlainText(text, escapeHtml) {
  const urlRe = /(https?:\/\/[^\s<>"'()]+(?:\([^\s<>"']*\))?)/gi;
  let out = '';
  let lastIdx = 0;
  let match;
  while ((match = urlRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      out += escapeHtml(text.slice(lastIdx, match.index));
    }
    let url = match[0];
    let trailing = '';
    while (/[.,;:!?]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    const safeHref = escapeHtml(url);
    out += `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a>${escapeHtml(trailing)}`;
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) {
    out += escapeHtml(text.slice(lastIdx));
  }
  return out.replace(/\r\n|\r|\n/g, '<br>');
}

function convertFlickrBbCode(str) {
  return String(str || '')
    .replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<b>$1</b>')
    .replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<i>$1</i>')
    .replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>')
    .replace(/\[s\]([\s\S]*?)\[\/s\]/gi, '<s>$1</s>')
    .replace(/\[quote(?:=[^\]]*)?\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>')
    .replace(/\[url=(["']?)(https?:\/\/[^\]"'\s]+)\1\]([\s\S]*?)\[\/url\]/gi, '<a href="$2">$3</a>')
    .replace(/\[url\](https?:\/\/[^\[\s]+)\[\/url\]/gi, '<a href="$1">$1</a>')
    .replace(/\[img\](https?:\/\/[^\[\s]+)\[\/img\]/gi, '<img src="$1" />')
    .replace(/\[(?:color|size|font|align)(?:=[^\]]*)?\]/gi, '')
    .replace(/\[\/(?:color|size|font|align)\]/gi, '');
}

function normalizeFlickrUrl(rawHref) {
  const href = String(rawHref || '').trim();
  if (!href) return '';
  if (/^https?:\/\//i.test(href)) return href;
  if (href.startsWith('//')) return `https:${href}`;
  if (href.startsWith('/')) return `https://www.flickr.com${href}`;
  return '';
}

function prepareFlickrHtml(raw) {
  let s = String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\+(['"])/g, '$1');
  // Unwrap double-encoded entities (&amp;quot; -> &quot;, &amp;lt; -> &lt;, &amp;eacute; -> &eacute;)
  // without turning encoded &lt;...&gt; snippets into live HTML tags before DOMParser.
  for (let i = 0; i < 2; i++) {
    const next = s.replace(/&amp;((?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]{1,15});)/g, '&$1');
    if (next === s) break;
    s = next;
  }
  return convertFlickrBbCode(s).trim();
}

const LITERAL_HTML_TAG_RE = /<\/?(?:a|img|b|strong|i|em|u|s|del|p|br|hr|div|span|center|font|blockquote|pre|code|table|tr|td|th|ul|ol|li|h[1-6])\b[^>]*>/i;
const LITERAL_HTML_SPLIT_RE = /^([^<]*?)(<(?:a|img|b|strong|i|em|u|s|del|p|br|div|span|center|font|blockquote|pre|code|table|ul|ol|h[1-6])\b[\s\S]*)$/i;

function renderCodeBoxHtml(codeText, escapeHtml) {
  const clean = String(codeText || '').trim();
  if (!clean) return '';
  const safe = escapeHtml(clean);
  return `
    <div class="group-info-code-box">
      <pre class="group-info-code"><code>${safe}</code></pre>
      <button type="button" class="glass-btn group-info-copy-btn" data-copy-code="${safe}" title="Copier le code HTML">📋 Copier</button>
    </div>
  `;
}

function serializePlainTextWithCodeSnippets(txt, escapeHtml) {
  const lines = String(txt || '').split(/\r\n|\r|\n/);
  const parts = [];
  let textBuf = [];
  let codeBuf = [];

  const flushText = () => {
    if (!textBuf.length) return;
    parts.push(linkifyPlainText(textBuf.join('\n'), escapeHtml));
    textBuf = [];
  };
  const flushCode = () => {
    if (!codeBuf.length) return;
    parts.push(renderCodeBoxHtml(codeBuf.join('\n'), escapeHtml));
    codeBuf = [];
  };

  for (const line of lines) {
    if (LITERAL_HTML_TAG_RE.test(line)) {
      const m = !codeBuf.length ? line.match(LITERAL_HTML_SPLIT_RE) : null;
      if (m && m[1].trim()) {
        textBuf.push(m[1].trimEnd());
        flushText();
        codeBuf.push(m[2].trim());
      } else {
        flushText();
        codeBuf.push(line);
      }
    } else if (codeBuf.length && !line.trim()) {
      flushCode();
    } else {
      flushCode();
      textBuf.push(line);
    }
  }
  flushCode();
  flushText();
  return parts.join('');
}

function formatFlickrRichText(raw, escapeHtml) {
  const prepared = prepareFlickrHtml(raw);
  if (!prepared) return '';
  if (typeof DOMParser === 'undefined') {
    return serializePlainTextWithCodeSnippets(prepared, escapeHtml);
  }
  try {
    const doc = new DOMParser().parseFromString(prepared, 'text/html');
    const ALLOWED_INLINE = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'STRIKE', 'SUB', 'SUP', 'SMALL', 'MARK']);
    const ALLOWED_BLOCK = new Set(['P', 'BLOCKQUOTE', 'UL', 'OL', 'LI']);
    const HEADINGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    const DROP_SUBTREE = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'SELECT', 'BUTTON']);

    const serializeNode = (node, insideLink = false, insideCode = false) => {
      if (node.nodeType === 3) {
        const txt = node.nodeValue || '';
        if (insideCode) return escapeHtml(txt);
        if (insideLink) return escapeHtml(txt).replace(/\r\n|\r|\n/g, '<br>');
        return serializePlainTextWithCodeSnippets(txt, escapeHtml);
      }
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toUpperCase();
      if (DROP_SUBTREE.has(tag)) return '';
      if (tag === 'TEXTAREA' || tag === 'PRE') {
        const rawCode = (node.textContent || '').replace(/\\+(['"])/g, '$1').trim();
        return renderCodeBoxHtml(rawCode, escapeHtml);
      }
      if (tag === 'CODE') {
        const rawCode = (node.textContent || '').replace(/\\+(['"])/g, '$1');
        if (LITERAL_HTML_TAG_RE.test(rawCode) && rawCode.trim().length > 24) {
          return renderCodeBoxHtml(rawCode, escapeHtml);
        }
        return rawCode ? `<code>${escapeHtml(rawCode)}</code>` : '';
      }
      if (tag === 'BR') return '<br>';
      if (tag === 'HR') return '<hr class="group-info-hr" />';
      if (tag === 'IMG') {
        const src = normalizeFlickrUrl(node.getAttribute('src'));
        if (!src || !/^https?:\/\//i.test(src)) return '';
        const alt = escapeHtml((node.getAttribute('alt') || '').trim());
        return `<img class="group-info-img" src="${escapeHtml(src)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />`;
      }
      if (tag === 'A') {
        const href = normalizeFlickrUrl(node.getAttribute('href'));
        const inner = Array.from(node.childNodes).map((c) => serializeNode(c, true, insideCode)).join('');
        if (!inner.trim()) return '';
        if (href) {
          return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
        }
        return inner;
      }
      const children = Array.from(node.childNodes).map((c) => serializeNode(c, insideLink, insideCode)).join('');
      if (ALLOWED_INLINE.has(tag)) {
        const low = tag === 'STRIKE' ? 's' : tag.toLowerCase();
        return children ? `<${low}>${children}</${low}>` : '';
      }
      if (HEADINGS.has(tag)) {
        return children.trim() ? `<div class="group-info-heading">${children}</div>` : '';
      }
      if (ALLOWED_BLOCK.has(tag)) {
        const low = tag.toLowerCase();
        return children.trim() ? `<${low}>${children}</${low}>` : '';
      }
      if (tag === 'CENTER') {
        return children.trim() ? `<div class="group-info-center">${children}</div>` : '';
      }
      if (tag === 'DIV' || tag === 'TR') {
        return children.trim() ? `<p>${children}</p>` : '';
      }
      if (tag === 'TD' || tag === 'TH') {
        return children.trim() ? `${children} ` : '';
      }
      return children;
    };

    const html = Array.from(doc.body.childNodes)
      .map((n) => serializeNode(n, false, false))
      .join('')
      .replace(/(?:<br>\s*){3,}/gi, '<br><br>')
      .replace(/^(?:<br>\s*)+|(?:<br>\s*)+$/gi, '')
      .trim();
    return html || serializePlainTextWithCodeSnippets(prepared, escapeHtml);
  } catch {
    return serializePlainTextWithCodeSnippets(prepared, escapeHtml);
  }
}

function getDemoGroupInfo(grp) {
  return {
    id: grp.id,
    name: grp.name,
    description: `Bienvenue dans le groupe « ${grp.name} » !\n\nPartagez ici vos meilleures photographies dans l’esprit du groupe. Prenez le temps de découvrir et commenter les photos des autres membres.\n\nMode démonstration : sur un compte Flickr connecté, cette fenêtre affiche la véritable description et les règles du groupe récupérées depuis Flickr.`,
    rules: `• Respecter le thème du groupe\n• ${grp.limit ? `Limite : ${grp.limit}` : 'Pas de limite stricte indiquée'}\n• Pas de filigrane envahissant ni de captures d’écran\n• Un petit commentaire ou favori sur les photos précédentes est toujours apprécié !`,
    members: grp.members || 0,
    poolCount: grp.poolCount || 0,
    moderated: Boolean(grp.moderated),
    limit: grp.limit || '',
    url: `https://www.flickr.com/groups/${encodeURIComponent(grp.id)}/`,
    fetchedAt: Date.now()
  };
}

let groupInfoFetchSeq = 0;

export function renderGroupInfoModal(ctx) {
  const { state, escapeHtml, fmtNum } = ctx;
  const modal = document.getElementById('group-info-modal');
  const card = document.getElementById('group-info-modal-card');
  if (!modal || !card) return;
  const gid = state.groupInfoModalGroupId;
  if (!gid) {
    modal.classList.add('hidden');
    return;
  }

  ensurePublicationData(state.dataset);
  const knownGrp =
    state.dataset.groups.find((g) => g.id === gid) ||
    getPubAllSelectableGroups(state).find((g) => g.id === gid) ||
    { id: gid, name: gid };
  const cachedInfo = state.dataset.groupInfos?.[gid] || null;
  const displayGrp = cachedInfo ? { ...knownGrp, ...cachedInfo } : knownGrp;
  const groupChObjs = getGroupChannelIds(state.dataset, gid)
    .map((cid) => state.dataset.channels.find((c) => c.id === cid))
    .filter(Boolean);

  const flickrUrl = displayGrp.url || `https://www.flickr.com/groups/${encodeURIComponent(gid)}/`;
  const descHtml = cachedInfo ? formatFlickrRichText(cachedInfo.description, escapeHtml) : '';
  const rulesHtml = cachedInfo ? formatFlickrRichText(cachedInfo.rules, escapeHtml) : '';

  let bodyHtml = '';
  if (state.groupInfoLoading && !cachedInfo) {
    bodyHtml = `
      <div class="group-info-section" style="align-items:center; text-align:center; padding:26px 14px;">
        <span style="font-size:12.5px; color:var(--text-muted);">⏳ Chargement de la description Flickr…</span>
      </div>
    `;
  } else if (state.groupInfoError && !cachedInfo) {
    bodyHtml = `
      <div class="group-info-section" style="border-color:rgba(248,113,113,0.45); background:rgba(248,113,113,0.10);">
        <div class="group-info-section-title" style="color:#fb7185;">Impossible de charger la description</div>
        <div class="group-info-rich" style="color:var(--text-muted);">${escapeHtml(state.groupInfoError)}</div>
      </div>
    `;
  } else if (cachedInfo) {
    bodyHtml = `
      ${
        state.groupInfoError
          ? `<div style="font-size:11.5px; color:#fb7185; padding:0 2px;">⚠ ${escapeHtml(state.groupInfoError)}</div>`
          : ''
      }
      <div class="group-info-section">
        <div class="group-info-section-title">Description</div>
        ${
          descHtml
            ? `<div class="group-info-rich">${descHtml}</div>`
            : `<div class="group-info-rich" style="color:var(--text-dim); font-style:italic;">Aucune description renseignée sur Flickr pour ce groupe.</div>`
        }
      </div>
      ${
        rulesHtml
          ? `<div class="group-info-section is-rules">
              <div class="group-info-section-title">📜 Règles du groupe</div>
              <div class="group-info-rich">${rulesHtml}</div>
            </div>`
          : ''
      }
    `;
  }

  const fetchedLabel = cachedInfo?.fetchedAt
    ? new Date(cachedInfo.fetchedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

  const groupStat = state.dataset.groupUserStats?.[gid] || null;
  const myCnt = groupStat && !groupStat.inaccessible && groupStat.count !== null && groupStat.count !== undefined
    ? Number(groupStat.count)
    : null;
  const myLastTs = groupStat && !groupStat.inaccessible ? Number(groupStat.lastPostedAt || 0) : 0;
  const myLastLbl = myLastTs > 0 ? formatShortGroupDate(myLastTs) : '';

  card.innerHTML = `
    <div class="modal-header">
      <div class="modal-title-row" style="min-width:0; gap:10px;">
        ${renderGroupIconHtml(displayGrp, 34, escapeHtml)}
        <div style="min-width:0;">
          <h3 class="modal-title" style="font-size:14.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(displayGrp.name || gid)}">${escapeHtml(displayGrp.name || gid)}</h3>
          ${fetchedLabel ? `<div style="font-size:10.5px; color:var(--text-dim);">Fiche Flickr · ${escapeHtml(fetchedLabel)}</div>` : ''}
        </div>
      </div>
      <button type="button" id="btn-close-group-info" class="icon-btn" style="width:32px; height:32px; font-size:12px;" title="Fermer">✕</button>
    </div>

    <div class="group-info-meta-row">
      ${displayGrp.members > 0 ? `<span class="badge-chip chip-cyan mono" title="${fmtNum(displayGrp.members)} membres dans ce groupe">👥 ${fmtNum(displayGrp.members)}</span>` : ''}
      ${displayGrp.limit ? `<span class="badge-chip chip-violet mono" title="Restriction / limite de publication : ${escapeHtml(displayGrp.limit)}">⏱ ${escapeHtml(displayGrp.limit)}</span>` : ''}
      ${myCnt !== null ? `<span class="badge-chip ${myCnt > 0 ? 'chip-cyan' : 'chip-amber'} mono" title="${fmtNum(myCnt)} de tes photos publiées dans ce groupe">🖼 ${fmtNum(myCnt)} photo${myCnt > 1 ? 's' : ''}</span>` : ''}
      ${myCnt !== null ? `<span class="badge-chip ${myLastLbl ? 'chip-green' : 'chip-amber'} mono" title="${myLastLbl ? `Dernière publication d’une de tes photos : ${myLastLbl}` : 'Aucune de tes photos publiée dans ce groupe'}">📅 ${myLastLbl || 'Jamais'}</span>` : ''}
      ${displayGrp.moderated ? '<span class="badge-chip chip-amber" title="Photos soumises à validation par un modérateur">Modéré</span>' : ''}
    </div>
    ${
      groupChObjs.length
        ? `<div class="group-info-channels-row">
            ${groupChObjs
              .map(
                (c) => `
              <span class="channel-pill" style="background:${escapeHtml(c.color)}29; border:1px solid ${escapeHtml(c.color)}88;">
                <span class="channel-pill-dot" style="background:${escapeHtml(c.color)};"></span>
                <span>${escapeHtml(c.name)}</span>
              </span>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="group-info-body">
      ${bodyHtml}
    </div>

    <div class="modal-footer modal-footer-between" style="padding-top:10px; border-top:1px solid var(--glass-border);">
      <div class="btn-row">
        <button type="button" id="btn-refresh-group-info" class="glass-btn" ${state.groupInfoLoading ? 'disabled' : ''} style="padding:6px 11px; font-size:12px;" title="Recharger depuis Flickr">
          ${state.groupInfoLoading ? '⏳ Actualisation…' : '↻ Actualiser'}
        </button>
        <a href="${escapeHtml(flickrUrl)}" target="_blank" rel="noopener noreferrer" class="glass-btn" style="padding:6px 11px; font-size:12px; text-decoration:none;">↗ Flickr</a>
        ${state.dataset.groups.some((x) => x.id === gid) ? `<button type="button" id="btn-grp-info-leave" class="glass-btn glass-btn-danger" style="padding:6px 11px; font-size:12px;" title="Se désinscrire de ce groupe sur Flickr">🚪 Quitter</button>` : ''}
      </div>
      <button type="button" id="btn-done-group-info" class="glass-btn glass-btn-primary">Fermer</button>
    </div>
  `;

  modal.classList.remove('hidden');
  state._onOverlayChange?.();

  card.querySelector('#btn-close-group-info').onclick = () => closeGroupInfoModal(state);
  card.querySelector('#btn-done-group-info').onclick = () => closeGroupInfoModal(state);
  const btnRef = card.querySelector('#btn-refresh-group-info');
  if (btnRef) {
    btnRef.onclick = () => openGroupInfoModal(ctx, gid, true);
  }
  const btnLeaveInfo = card.querySelector('#btn-grp-info-leave');
  if (btnLeaveInfo) {
    btnLeaveInfo.onclick = (e) => {
      e.stopPropagation();
      openLeaveGroupsModal(ctx, [gid]);
    };
  }
  card.querySelectorAll('[data-copy-code]').forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.dataset.copyCode || '';
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        ctx.showToast?.('Code HTML copié !');
      } catch {
        ctx.showToast?.('Impossible de copier automatiquement.');
      }
    };
  });
}

export function closeLeaveGroupsModal(state, force = false) {
  if (!force && state.leaveGroupsModal && state.leaveGroupsModal.phase === 'running') return;
  state.leaveGroupsModal = null;
  const modal = document.getElementById('leave-groups-modal');
  if (modal) modal.classList.add('hidden');
  state._onOverlayChange?.();
}

export function openLeaveGroupsModal(ctx, groupIds) {
  const { state } = ctx;
  ensurePublicationData(state.dataset);
  const ids = (Array.isArray(groupIds) ? groupIds : [groupIds]).filter(Boolean);
  const groups = ids
    .map((id) => state.dataset.groups.find((g) => g.id === id))
    .filter(Boolean);
  if (!groups.length) return;

  state.openBulkDd = false;
  state.showBulkNewChannelForm = false;
  state.leaveGroupsModal = {
    phase: 'confirm', // 'confirm' | 'running' | 'done'
    deletePhotos: false,
    items: groups.map((g) => ({
      id: g.id,
      name: g.name,
      members: g.members || 0,
      poolCount: g.poolCount || 0,
      channelIds: [...getGroupChannelIds(state.dataset, g.id)],
      checked: true,
      status: 'pending', // 'pending' | 'leaving' | 'ok' | 'err'
      detail: ''
    }))
  };
  renderLeaveGroupsModal(ctx);
}

function renderLeaveGroupsModal(ctx) {
  const { state, escapeHtml, fmtNum } = ctx;
  const modal = document.getElementById('leave-groups-modal');
  const card = document.getElementById('leave-groups-modal-card');
  if (!modal || !card) return;
  const lm = state.leaveGroupsModal;
  if (!lm) {
    modal.classList.add('hidden');
    return;
  }

  const isDemo = Boolean(state.dataset?.isDemo);
  const relayUrl = (state.settings.followersRelayUrl || state.settings.oauthRelayUrl || '').trim();
  const oauthReady = Boolean(relayUrl && state.relayOAuthStatus?.oauthConnected && (state.settings.oauthSessionToken || '').trim());
  const canExecute = isDemo || oauthReady;

  const isBulk = lm.items.length > 1;
  const activeItems = lm.items.filter((x) => x.checked);
  const doneCount = activeItems.filter((x) => x.status === 'ok' || x.status === 'err').length;
  const okCount = activeItems.filter((x) => x.status === 'ok').length;
  const errCount = activeItems.filter((x) => x.status === 'err').length;
  const pct = activeItems.length ? Math.round((doneCount / activeItems.length) * 100) : 0;

  const chById = new Map(state.dataset.channels.map((c) => [c.id, c]));
  const titleText =
    lm.phase === 'done'
      ? `✓ Désinscription terminée (${okCount}/${activeItems.length})`
      : isBulk
        ? `🚪 Quitter ${activeItems.length} groupe${activeItems.length > 1 ? 's' : ''} sur Flickr`
        : '🚪 Quitter ce groupe sur Flickr';

  const subtitleText =
    lm.phase === 'confirm'
      ? 'Cette action te désinscrit sur Flickr et retire le groupe de tes canaux.'
      : lm.phase === 'running'
        ? 'Désinscription en cours auprès de Flickr…'
        : errCount > 0
          ? `${okCount} quitté${okCount > 1 ? 's' : ''}, ${errCount} refusé${errCount > 1 ? 's' : ''}.`
          : lm.deletePhotos
            ? 'Tes photos publiées dans ces groupes ont également été retirées.'
            : 'Tes photos déjà publiées ont été conservées dans les groupes.';

  card.innerHTML = `
    <div class="modal-header">
      <div class="modal-title-row" style="min-width:0; flex-direction:column; align-items:flex-start; gap:2px;">
        <h3 class="modal-title" style="font-size:15px;">${escapeHtml(titleText)}</h3>
        <span style="font-size:11.5px; color:var(--text-dim);">${escapeHtml(subtitleText)}</span>
      </div>
      ${lm.phase !== 'running' ? `<button type="button" id="btn-close-leave-modal" class="icon-btn" style="width:32px; height:32px; font-size:12px;" title="Fermer">✕</button>` : ''}
    </div>

    ${
      lm.phase === 'confirm'
        ? !canExecute
          ? `<div class="leave-warn-box" style="background:rgba(251,191,36,0.14); border-color:rgba(251,191,36,0.42);">
              <strong>Autorisation requise :</strong> connecte ton compte Flickr dans <strong>Paramètres → Compte Flickr &amp; Synchro</strong> pour pouvoir te désinscrire directement sur Flickr.
            </div>`
          : `<div class="leave-warn-box">
              <strong>Attention :</strong> pour rejoindre à nouveau un groupe privé ou modéré, une nouvelle demande d’adhésion sur Flickr sera nécessaire.${isDemo ? ' <em>(Mode démo : simulation locale)</em>' : ''}
            </div>`
        : `<div style="display:flex; flex-direction:column; gap:6px;">
            <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted);" class="mono">
              <span>${doneCount} / ${activeItems.length} traité${doneCount > 1 ? 's' : ''}</span>
              <span>${pct}%</span>
            </div>
            <div class="leave-progress-track">
              <div class="leave-progress-fill" style="width:${pct}%;"></div>
            </div>
          </div>`
    }

    <div class="leave-modal-list">
      ${lm.items
        .map((it) => {
          const chs = it.channelIds.map((cid) => chById.get(cid)).filter(Boolean);
          const metaTxt = it.members > 0
            ? `👥 ${fmtNum(it.members)} membres`
            : it.poolCount > 0
              ? `🖼 ${fmtNum(it.poolCount)} photos`
              : '';
          const statusHtml =
            lm.phase === 'confirm'
              ? chs.length
                ? chs
                    .slice(0, 2)
                    .map(
                      (c) => `
                  <span class="channel-pill" style="background:${escapeHtml(c.color)}29; border:1px solid ${escapeHtml(c.color)}88;">
                    <span class="channel-pill-dot" style="background:${escapeHtml(c.color)};"></span>
                    <span>${escapeHtml(c.name)}</span>
                  </span>`
                    )
                    .join('') + (chs.length > 2 ? `<span class="badge-chip chip-cyan">+${chs.length - 2}</span>` : '')
                : '<span class="badge-chip chip-amber">Non affecté</span>'
              : it.status === 'ok'
                ? '<span class="badge-chip chip-green">✓ Quitté</span>'
                : it.status === 'leaving'
                  ? '<span class="badge-chip chip-amber">⏳ En cours…</span>'
                  : it.status === 'err'
                    ? `<span class="badge-chip chip-red" title="${escapeHtml(it.detail || 'Erreur')}">✕ Refusé</span>`
                    : '<span style="font-size:11px; color:var(--text-dim);">En attente</span>';
          return `
            <div class="leave-group-row ${!it.checked && lm.phase === 'confirm' ? 'is-unchecked' : ''}">
              <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
                ${
                  lm.phase === 'confirm' && isBulk
                    ? `<input type="checkbox" data-leave-chk="${escapeHtml(it.id)}" ${it.checked ? 'checked' : ''} style="cursor:pointer; accent-color:var(--accent-cyan); flex-shrink:0;" />`
                    : ''
                }
                <div style="min-width:0; flex:1;">
                  <div style="font-size:12.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(it.name)}</div>
                  ${
                    it.status === 'err' && it.detail
                      ? `<div style="font-size:11px; color:#f87171; margin-top:2px;">${escapeHtml(it.detail)}</div>`
                      : metaTxt
                        ? `<div style="font-size:11px; color:var(--text-dim); margin-top:1px;">${escapeHtml(metaTxt)}</div>`
                        : ''
                  }
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">${statusHtml}</div>
            </div>
          `;
        })
        .join('')}
    </div>

    ${
      lm.phase === 'confirm'
        ? `<label class="leave-opt-box">
            <input type="checkbox" id="chk-leave-delete-photos" ${lm.deletePhotos ? 'checked' : ''} style="margin-top:2px; cursor:pointer; accent-color:#f87171; flex-shrink:0;" />
            <span style="min-width:0;">
              <span style="display:block; font-weight:600;">Retirer aussi mes photos déjà publiées dans ${isBulk ? 'ces groupes' : 'ce groupe'}</span>
              <span style="display:block; font-size:11px; color:var(--text-dim); margin-top:2px;">Décoché par défaut : tes photos restent visibles dans ${isBulk ? 'les groupes' : 'le groupe'} sur Flickr.</span>
            </span>
          </label>`
        : ''
    }

    <div class="modal-footer" style="padding-top:10px; border-top:1px solid var(--glass-border);">
      ${
        lm.phase === 'confirm'
          ? `<button type="button" id="btn-cancel-leave-modal" class="glass-btn">Annuler</button>
             <button type="button" id="btn-confirm-leave-modal" class="glass-btn glass-btn-danger" ${!canExecute || activeItems.length === 0 ? 'disabled' : ''}>
               🚪 ${isBulk ? `Quitter ${activeItems.length} groupe${activeItems.length > 1 ? 's' : ''}` : 'Quitter ce groupe'}
             </button>`
          : lm.phase === 'running'
            ? `<span style="font-size:12px; color:var(--text-dim);">Traitement en cours…</span>`
            : `<button type="button" id="btn-done-leave-modal" class="glass-btn glass-btn-primary">Fermer</button>`
      }
    </div>
  `;

  modal.classList.remove('hidden');
  state._onOverlayChange?.();

  const btnClose = card.querySelector('#btn-close-leave-modal');
  if (btnClose) btnClose.onclick = () => closeLeaveGroupsModal(state);
  const btnCancel = card.querySelector('#btn-cancel-leave-modal');
  if (btnCancel) btnCancel.onclick = () => closeLeaveGroupsModal(state);
  const btnDone = card.querySelector('#btn-done-leave-modal');
  if (btnDone) btnDone.onclick = () => closeLeaveGroupsModal(state);

  card.querySelectorAll('[data-leave-chk]').forEach((chk) => {
    chk.onchange = () => {
      const it = lm.items.find((x) => x.id === chk.dataset.leaveChk);
      if (it) it.checked = chk.checked;
      renderLeaveGroupsModal(ctx);
    };
  });
  const chkDel = card.querySelector('#chk-leave-delete-photos');
  if (chkDel) {
    chkDel.onchange = () => {
      lm.deletePhotos = chkDel.checked;
    };
  }
  const btnConfirm = card.querySelector('#btn-confirm-leave-modal');
  if (btnConfirm) {
    btnConfirm.onclick = () => runLeaveGroups(ctx);
  }
}

function purgeGroupFromLocalDataset(state, gid) {
  const gStr = String(gid);
  state.dataset.groups = (state.dataset.groups || []).filter((g) => String(g.id) !== gStr);
  if (state.dataset.groupChannelMap && Object.prototype.hasOwnProperty.call(state.dataset.groupChannelMap, gid)) {
    delete state.dataset.groupChannelMap[gid];
  }
  if (state.dataset.groupInfos && Object.prototype.hasOwnProperty.call(state.dataset.groupInfos, gid)) {
    delete state.dataset.groupInfos[gid];
  }
  if (state.dataset.groupUserStats && Object.prototype.hasOwnProperty.call(state.dataset.groupUserStats, gid)) {
    delete state.dataset.groupUserStats[gid];
  }
  state.selectedGroupIds = (state.selectedGroupIds || []).filter((id) => String(id) !== gStr);
  const prunePools = (mapObj) => {
    if (!mapObj || typeof mapObj !== 'object') return;
    for (const pid of Object.keys(mapObj)) {
      if (Array.isArray(mapObj[pid])) {
        mapObj[pid] = mapObj[pid].filter((g) => String(g.id) !== gStr);
      }
    }
  };
  prunePools(state.dataset.photoPools);
  prunePools(state.photoPoolsCache);
}

async function runLeaveGroups(ctx) {
  const { state, persistDataset, renderAll, showToast } = ctx;
  const lm = state.leaveGroupsModal;
  if (!lm || lm.phase !== 'confirm') return;

  const targets = lm.items.filter((x) => x.checked);
  if (!targets.length) return;

  const isDemo = Boolean(state.dataset?.isDemo);
  const relayUrl = (state.settings.followersRelayUrl || state.settings.oauthRelayUrl || '').trim();
  const sessionToken = (state.settings.oauthSessionToken || '').trim();

  lm.items = targets;
  lm.phase = 'running';
  renderLeaveGroupsModal(ctx);

  let okCount = 0;
  for (let i = 0; i < lm.items.length; i++) {
    if (state.leaveGroupsModal !== lm) return;
    const item = lm.items[i];
    item.status = 'leaving';
    renderLeaveGroupsModal(ctx);

    if (isDemo) {
      await new Promise((r) => setTimeout(r, 220));
      item.status = 'ok';
      okCount++;
      purgeGroupFromLocalDataset(state, item.id);
    } else {
      try {
        const res = await fetch(relayUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'leave_group',
            group_id: item.id,
            delete_photos: lm.deletePhotos ? '1' : '0',
            sessionToken
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data && data.ok) {
          item.status = 'ok';
          okCount++;
          purgeGroupFromLocalDataset(state, item.id);
        } else {
          item.status = 'err';
          item.detail = data?.error || `HTTP ${res.status}`;
        }
      } catch {
        item.status = 'err';
        item.detail = 'Service Flickr momentanément injoignable';
      }
      if (i + 1 < lm.items.length) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    renderLeaveGroupsModal(ctx);
  }

  lm.phase = 'done';
  if (state.groupInfoModalGroupId && lm.items.some((x) => x.status === 'ok' && x.id === state.groupInfoModalGroupId)) {
    closeGroupInfoModal(state);
  }
  if (okCount > 0) {
    await persistDataset();
    renderAll();
  }
  renderLeaveGroupsModal(ctx);
  if (okCount > 0) {
    showToast(
      okCount > 1
        ? `${okCount} groupes quittés sur Flickr ✓`
        : `Désinscrit du groupe « ${lm.items.find((x) => x.status === 'ok')?.name || ''} » ✓`
    );
  }
}

export async function openGroupInfoModal(ctx, groupId, forceRefresh = false) {
  const { state, persistDataset, renderAll } = ctx;
  if (!groupId) return;
  ensurePublicationData(state.dataset);

  state.groupInfoModalGroupId = groupId;
  state.groupInfoError = '';

  const knownGrp =
    state.dataset.groups.find((g) => g.id === groupId) ||
    getPubAllSelectableGroups(state).find((g) => g.id === groupId) ||
    { id: groupId, name: groupId };

  if (state.dataset.isDemo) {
    state.dataset.groupInfos[groupId] = getDemoGroupInfo(knownGrp);
    state.groupInfoLoading = false;
    renderGroupInfoModal(ctx);
    return;
  }

  const cached = state.dataset.groupInfos[groupId];
  const nsid = (state.dataset?.user?.nsid || '').trim();
  const apiKeyEarly = (state.settings.apiKey || state.sharedApiKey || '').trim();
  const refreshUserStatIfNeeded = async () => {
    if (!apiKeyEarly || !nsid || state.dataset.isDemo) return;
    if (!forceRefresh && state.dataset.groupUserStats[groupId]?.fetchedAt) return;
    const st = await fetchUserGroupActivity(apiKeyEarly, groupId, nsid);
    state.dataset.groupUserStats[groupId] = st;
    patchGroupActivitySlotInDom(state, groupId);
    if (state.groupInfoModalGroupId === groupId) renderGroupInfoModal(ctx);
    await persistDataset();
  };
  if (cached && !forceRefresh) {
    state.groupInfoLoading = false;
    renderGroupInfoModal(ctx);
    refreshUserStatIfNeeded();
    return;
  }

  const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
  if (!apiKey) {
    state.groupInfoLoading = false;
    state.groupInfoError = 'Clé API Flickr manquante pour lire la description de ce groupe.';
    renderGroupInfoModal(ctx);
    return;
  }

  const seq = ++groupInfoFetchSeq;
  state.groupInfoLoading = true;
  renderGroupInfoModal(ctx);

  try {
    const [info] = await Promise.all([
      fetchGroupInfo(apiKey, groupId),
      refreshUserStatIfNeeded()
    ]);
    if (seq !== groupInfoFetchSeq) return;
    state.dataset.groupInfos[groupId] = info;
    // Also enrich the stored group entry with fresh stats/throttle/moderation
    const targetGrp = state.dataset.groups.find((g) => g.id === groupId);
    if (targetGrp) {
      if (info.name) targetGrp.name = info.name;
      if (info.members > 0) targetGrp.members = info.members;
      if (info.poolCount > 0) targetGrp.poolCount = info.poolCount;
      if (info.limit) targetGrp.limit = info.limit;
      if (info.moderated !== undefined) targetGrp.moderated = info.moderated;
      if (info.iconserver && info.iconserver !== '0') {
        targetGrp.iconserver = info.iconserver;
        targetGrp.iconfarm = info.iconfarm;
      }
    }
    state.groupInfoLoading = false;
    state.groupInfoError = '';
    await persistDataset();
    if (state.groupInfoModalGroupId === groupId) {
      renderGroupInfoModal(ctx);
    }
    renderAll();
  } catch (err) {
    if (seq !== groupInfoFetchSeq) return;
    state.groupInfoLoading = false;
    state.groupInfoError = err?.message || 'Ce groupe est peut-être privé ou inaccessible via l’API publique Flickr.';
    if (state.groupInfoModalGroupId === groupId) {
      renderGroupInfoModal(ctx);
    }
  }
}

export function renderChannelColorPopover(ctx) {
  const { state, escapeHtml, persistDataset, renderAll, showToast } = ctx;
  const dd = document.getElementById('channel-color-dropdown');
  if (!dd) return;
  if (!state.openChannelColorId) {
    dd.classList.add('hidden');
    return;
  }
  ensurePublicationData(state.dataset);
  const ch = state.dataset.channels.find((c) => c.id === state.openChannelColorId);
  if (!ch) {
    closeChannelColorPopover(state);
    return;
  }

  const draftHex = rgbToHex(state.rgbR, state.rgbG, state.rgbB).toUpperCase();
  const hsl = rgbToHsl(state.rgbR, state.rgbG, state.rgbB);

  const controlsHtml =
    state.colorMode === 'rgb'
      ? `
        <div class="color-slider-row">
          <span class="color-slider-lbl" style="color:#f87171;">R</span>
          <input id="sl-rgb-r" type="range" min="0" max="255" value="${state.rgbR}" class="color-slider-range" />
          <input id="num-rgb-r" type="number" min="0" max="255" value="${state.rgbR}" class="glass-input mono color-num-input" />
        </div>
        <div class="color-slider-row">
          <span class="color-slider-lbl" style="color:#34d399;">G</span>
          <input id="sl-rgb-g" type="range" min="0" max="255" value="${state.rgbG}" class="color-slider-range" />
          <input id="num-rgb-g" type="number" min="0" max="255" value="${state.rgbG}" class="glass-input mono color-num-input" />
        </div>
        <div class="color-slider-row">
          <span class="color-slider-lbl" style="color:#38bdf8;">B</span>
          <input id="sl-rgb-b" type="range" min="0" max="255" value="${state.rgbB}" class="color-slider-range" />
          <input id="num-rgb-b" type="number" min="0" max="255" value="${state.rgbB}" class="glass-input mono color-num-input" />
        </div>
      `
      : state.colorMode === 'hsl'
        ? `
          <div class="color-slider-row">
            <span class="color-slider-lbl" style="color:#fbbf24;">H</span>
            <input id="sl-hsl-h" type="range" min="0" max="360" value="${hsl.h}" class="color-slider-range" />
            <input id="num-hsl-h" type="number" min="0" max="360" value="${hsl.h}" class="glass-input mono color-num-input" />
          </div>
          <div class="color-slider-row">
            <span class="color-slider-lbl" style="color:#f472b6;">S</span>
            <input id="sl-hsl-s" type="range" min="0" max="100" value="${hsl.s}" class="color-slider-range" />
            <input id="num-hsl-s" type="number" min="0" max="100" value="${hsl.s}" class="glass-input mono color-num-input" />
          </div>
          <div class="color-slider-row">
            <span class="color-slider-lbl" style="color:#a78bfa;">L</span>
            <input id="sl-hsl-l" type="range" min="0" max="100" value="${hsl.l}" class="color-slider-range" />
            <input id="num-hsl-l" type="number" min="0" max="100" value="${hsl.l}" class="glass-input mono color-num-input" />
          </div>
        `
        : `
          <div class="color-slider-row">
            <span class="color-slider-lbl" style="width:38px; color:var(--text-dim);">HEX</span>
            <input id="inp-color-hex" type="text" maxlength="7" value="${draftHex}" placeholder="#38BDF8" class="glass-input mono" style="padding:6px 10px; font-size:12.5px;" />
          </div>
        `;

  dd.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
      <strong style="font-size:13px;">Modifier le canal</strong>
      <button type="button" id="btn-close-color-dd" class="icon-btn" style="width:28px; height:28px; font-size:12px;">✕</button>
    </div>

    <div style="display:flex; align-items:center; gap:8px;">
      <span id="color-preview-dot" style="width:28px; height:28px; border-radius:999px; background:${draftHex}; border:2px solid rgba(255,255,255,0.55); flex-shrink:0;"></span>
      <input id="inp-edit-channel-name" type="text" value="${escapeHtml(state.draftChannelName)}" placeholder="Nom du canal…" class="glass-input" style="padding:7px 10px; font-size:12.5px;" />
    </div>

    <div class="swatch-grid">
      ${CHANNEL_SWATCHES.map(
        (hex) => `
        <button type="button" class="swatch-btn ${hex.toUpperCase() === draftHex ? 'active' : ''}" data-swatch="${hex}" style="background:${hex};" title="${hex}"></button>`
      ).join('')}
    </div>

    <div class="seg-tabs" style="width:100%; justify-content:space-between;">
      <button type="button" class="seg-btn ${state.colorMode === 'rgb' ? 'active' : ''}" data-cmode="rgb" style="flex:1;">RGB</button>
      <button type="button" class="seg-btn ${state.colorMode === 'hsl' ? 'active' : ''}" data-cmode="hsl" style="flex:1;">HSL</button>
      <button type="button" class="seg-btn ${state.colorMode === 'html' ? 'active' : ''}" data-cmode="html" style="flex:1;">HTML</button>
    </div>

    <div style="display:flex; flex-direction:column; gap:7px;">
      ${controlsHtml}
    </div>

    <div style="display:flex; align-items:center; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid var(--glass-border);">
      <button type="button" id="btn-cancel-color-dd" class="glass-btn" style="padding:6px 12px; font-size:12px;">Annuler</button>
      <button type="button" id="btn-apply-color-dd" class="glass-btn glass-btn-primary" style="padding:6px 13px; font-size:12px;">Appliquer</button>
    </div>
  `;

  dd.classList.remove('hidden');
  state._onOverlayChange?.();

  // Anchor safely inside viewport
  const rect = state.colorAnchorRect;
  const ddW = dd.offsetWidth || 304;
  const ddH = dd.offsetHeight || 340;
  let left = rect ? rect.left : 24;
  let top = rect ? rect.bottom + 8 : 100;
  if (left + ddW > window.innerWidth - 12) left = Math.max(12, window.innerWidth - ddW - 12);
  if (top + ddH > window.innerHeight - 12) top = Math.max(12, (rect ? rect.top : window.innerHeight) - ddH - 8);
  dd.style.left = `${Math.round(left)}px`;
  dd.style.top = `${Math.round(top)}px`;

  // Wire popover controls
  const updatePreviewOnly = () => {
    const hex = rgbToHex(state.rgbR, state.rgbG, state.rgbB).toUpperCase();
    const dot = document.getElementById('color-preview-dot');
    if (dot) dot.style.background = hex;
    dd.querySelectorAll('[data-swatch]').forEach((b) => {
      b.classList.toggle('active', b.dataset.swatch.toUpperCase() === hex);
    });
  };

  dd.querySelector('#btn-close-color-dd').onclick = () => closeChannelColorPopover(state);
  dd.querySelector('#btn-cancel-color-dd').onclick = () => closeChannelColorPopover(state);
  dd.querySelector('#inp-edit-channel-name').oninput = (e) => {
    state.draftChannelName = e.target.value;
  };
  dd.querySelector('#inp-edit-channel-name').onkeydown = (e) => {
    if (e.key === 'Enter') dd.querySelector('#btn-apply-color-dd').click();
  };

  dd.querySelectorAll('[data-swatch]').forEach((b) => {
    b.onclick = () => {
      const rgb = hexToRgb(b.dataset.swatch);
      state.rgbR = rgb.r;
      state.rgbG = rgb.g;
      state.rgbB = rgb.b;
      renderChannelColorPopover(ctx);
    };
  });

  dd.querySelectorAll('[data-cmode]').forEach((b) => {
    b.onclick = () => {
      state.colorMode = b.dataset.cmode;
      renderChannelColorPopover(ctx);
    };
  });

  if (state.colorMode === 'rgb') {
    const syncRgb = (chan, val, otherEl) => {
      const clamped = Math.max(0, Math.min(255, Math.round(Number(val) || 0)));
      state[chan] = clamped;
      if (otherEl) otherEl.value = clamped;
      updatePreviewOnly();
    };
    const slR = dd.querySelector('#sl-rgb-r');
    const numR = dd.querySelector('#num-rgb-r');
    const slG = dd.querySelector('#sl-rgb-g');
    const numG = dd.querySelector('#num-rgb-g');
    const slB = dd.querySelector('#sl-rgb-b');
    const numB = dd.querySelector('#num-rgb-b');
    slR.oninput = (e) => syncRgb('rgbR', e.target.value, numR);
    numR.oninput = (e) => syncRgb('rgbR', e.target.value, slR);
    slG.oninput = (e) => syncRgb('rgbG', e.target.value, numG);
    numG.oninput = (e) => syncRgb('rgbG', e.target.value, slG);
    slB.oninput = (e) => syncRgb('rgbB', e.target.value, numB);
    numB.oninput = (e) => syncRgb('rgbB', e.target.value, slB);
  } else if (state.colorMode === 'hsl') {
    const slH = dd.querySelector('#sl-hsl-h');
    const numH = dd.querySelector('#num-hsl-h');
    const slS = dd.querySelector('#sl-hsl-s');
    const numS = dd.querySelector('#num-hsl-s');
    const slL = dd.querySelector('#sl-hsl-l');
    const numL = dd.querySelector('#num-hsl-l');
    const syncHsl = () => {
      const rgb = hslToRgb(slH.value, slS.value, slL.value);
      state.rgbR = rgb.r;
      state.rgbG = rgb.g;
      state.rgbB = rgb.b;
      updatePreviewOnly();
    };
    slH.oninput = () => { numH.value = slH.value; syncHsl(); };
    numH.oninput = () => { slH.value = Math.max(0, Math.min(360, Number(numH.value) || 0)); syncHsl(); };
    slS.oninput = () => { numS.value = slS.value; syncHsl(); };
    numS.oninput = () => { slS.value = Math.max(0, Math.min(100, Number(numS.value) || 0)); syncHsl(); };
    slL.oninput = () => { numL.value = slL.value; syncHsl(); };
    numL.oninput = () => { slL.value = Math.max(0, Math.min(100, Number(numL.value) || 0)); syncHsl(); };
  } else {
    const inpHex = dd.querySelector('#inp-color-hex');
    inpHex.oninput = (e) => {
      const v = e.target.value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(v) || /^#?[0-9a-fA-F]{3}$/.test(v)) {
        const rgb = hexToRgb(v);
        state.rgbR = rgb.r;
        state.rgbG = rgb.g;
        state.rgbB = rgb.b;
        updatePreviewOnly();
      }
    };
  }

  dd.querySelector('#btn-apply-color-dd').onclick = async () => {
    const trimmed = (state.draftChannelName || '').trim();
    if (trimmed) ch.name = trimmed;
    ch.color = rgbToHex(state.rgbR, state.rgbG, state.rgbB);
    closeChannelColorPopover(state);
    await persistDataset();
    showToast(`Canal « ${ch.name} » mis à jour.`);
    renderAll();
  };
}

export function renderGroupChannelsPopover(ctx) {
  const { state, escapeHtml, persistDataset, renderAll } = ctx;
  const dd = document.getElementById('group-channels-dropdown');
  if (!dd) return;
  if (!state.openGroupPopoverId) {
    dd.classList.add('hidden');
    return;
  }
  ensurePublicationData(state.dataset);
  const grp = state.dataset.groups.find((g) => g.id === state.openGroupPopoverId);
  if (!grp) {
    closeGroupChannelsPopover(state);
    return;
  }

  const assigned = new Set(getGroupChannelIds(state.dataset, grp.id));
  dd.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; padding:2px 6px 5px; border-bottom:1px solid var(--glass-border);">
      <span style="font-size:11px; font-weight:700; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(grp.name)}</span>
      <button type="button" id="btn-close-grp-dd" class="channel-mini-btn" style="opacity:0.8;">✕</button>
    </div>
    <div style="display:flex; flex-direction:column; gap:2px; max-height:240px; overflow-y:auto;">
      ${
        state.dataset.channels.length
          ? state.dataset.channels
              .map((c) => {
                const isIn = assigned.has(c.id);
                return `
                  <button type="button" class="glass-dd-item ${isIn ? 'active' : ''}" data-toggle-grp-ch="${c.id}" style="padding:6px 8px; font-size:12px;">
                    <span style="display:flex; align-items:center; gap:7px; min-width:0;">
                      <span class="channel-pill-dot" style="width:8px; height:8px; background:${escapeHtml(c.color)};"></span>
                      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(c.name)}</span>
                    </span>
                    <span style="font-weight:700;">${isIn ? '✓' : '+'}</span>
                  </button>
                `;
              })
              .join('')
          : `<div style="padding:10px 8px; font-size:11.5px; color:var(--text-dim); text-align:center;">Crée d’abord un canal à gauche.</div>`
      }
    </div>
  `;

  dd.classList.remove('hidden');
  state._onOverlayChange?.();

  const rect = state.groupPopoverAnchorRect;
  const ddW = dd.offsetWidth || 244;
  const ddH = dd.offsetHeight || 220;
  let left = rect ? rect.right - ddW : 24;
  let top = rect ? rect.bottom + 6 : 100;
  if (left < 12) left = 12;
  if (left + ddW > window.innerWidth - 12) left = Math.max(12, window.innerWidth - ddW - 12);
  if (top + ddH > window.innerHeight - 12) top = Math.max(12, (rect ? rect.top : window.innerHeight) - ddH - 6);
  dd.style.left = `${Math.round(left)}px`;
  dd.style.top = `${Math.round(top)}px`;

  dd.querySelector('#btn-close-grp-dd').onclick = () => closeGroupChannelsPopover(state);
  dd.querySelectorAll('[data-toggle-grp-ch]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const cid = btn.dataset.toggleGrpCh;
      const cur = new Set(getGroupChannelIds(state.dataset, grp.id));
      if (cur.has(cid)) cur.delete(cid);
      else cur.add(cid);
      state.dataset.groupChannelMap[grp.id] = Array.from(cur);
      await persistDataset();
      renderAll();
      renderGroupChannelsPopover(ctx);
    };
  });
}

/* ---------- View 1: Groupes & Canaux ---------- */
export function renderGroupsView(ctx) {
  const { state, escapeHtml, fmtNum } = ctx;
  ensurePublicationData(state.dataset);
  const groups = state.dataset.groups;
  const channels = state.dataset.channels;
  const unassignedCount = getUnassignedGroupsCount(state.dataset);

  const cq = state.channelQuery.trim().toLowerCase();
  const gq = state.groupQuery.trim().toLowerCase();
  const channelById = new Map(channels.map((c) => [c.id, c]));
  const channelCounts = new Map();
  for (const g of groups) {
    const chIds = getGroupChannelIds(state.dataset, g.id);
    for (const cid of chIds) {
      channelCounts.set(cid, (channelCounts.get(cid) || 0) + 1);
    }
  }
  const visibleChannelsCount = channels.reduce((n, c) => n + (!cq || (c.name || '').toLowerCase().includes(cq) ? 1 : 0), 0);

  const baseGroups = groups.filter((g) => {
    const chIds = getGroupChannelIds(state.dataset, g.id);
    if (state.groupFilter === 'unassigned' && chIds.length > 0) return false;
    if (state.groupFilter !== 'all' && state.groupFilter !== 'unassigned' && !chIds.includes(state.groupFilter)) return false;
    return true;
  });

  const gSort = state.groupSort || 'name';
  const statsMap = state.dataset.groupUserStats || {};
  const getStatNum = (gid, key, missingVal) => {
    const st = statsMap[gid];
    if (!st || st.inaccessible || st[key] === null || st[key] === undefined) return missingVal;
    return Number(st[key] || 0);
  };
  if (gSort === 'recent') {
    baseGroups.sort((a, b) => getStatNum(b.id, 'lastPostedAt', -1) - getStatNum(a.id, 'lastPostedAt', -1) || a.name.localeCompare(b.name, 'fr'));
  } else if (gSort === 'oldest') {
    baseGroups.sort((a, b) => getStatNum(a.id, 'lastPostedAt', Number.MAX_SAFE_INTEGER) - getStatNum(b.id, 'lastPostedAt', Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, 'fr'));
  } else if (gSort === 'photos_desc') {
    baseGroups.sort((a, b) => getStatNum(b.id, 'count', -1) - getStatNum(a.id, 'count', -1) || getStatNum(b.id, 'lastPostedAt', -1) - getStatNum(a.id, 'lastPostedAt', -1) || a.name.localeCompare(b.name, 'fr'));
  } else if (gSort === 'photos_asc') {
    baseGroups.sort((a, b) => getStatNum(a.id, 'count', Number.MAX_SAFE_INTEGER) - getStatNum(b.id, 'count', Number.MAX_SAFE_INTEGER) || getStatNum(a.id, 'lastPostedAt', Number.MAX_SAFE_INTEGER) - getStatNum(b.id, 'lastPostedAt', Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, 'fr'));
  } else {
    baseGroups.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }
  const sortLabels = {
    name: 'Nom A→Z',
    recent: 'Dernière publi',
    oldest: 'Plus ancienne / Jamais',
    photos_desc: 'Mes photos (↓)',
    photos_asc: 'Mes photos (↑)'
  };

  const filteredGroups = gq
    ? baseGroups.filter((g) => (g.name || '').toLowerCase().includes(gq))
    : baseGroups;

  const selectedSet = new Set(state.selectedGroupIds);
  const allChecked = filteredGroups.length > 0 && filteredGroups.every((g) => selectedSet.has(g.id));
  const activeChannelObj = channelById.get(state.groupFilter) || null;
  const activeTitlePrefix =
    state.groupFilter === 'all'
      ? 'Tous les groupes'
      : state.groupFilter === 'unassigned'
        ? 'Groupes non affectés'
        : activeChannelObj?.name || 'Canal';
  const activeTitle = `${activeTitlePrefix} (${filteredGroups.length})`;

  const selectedCount = state.selectedGroupIds.length;
  const hasSelection = selectedCount > 0;
  const dockEntering = hasSelection && !state._bulkDockVisible;
  state._bulkDockVisible = hasSelection;
  const viewMode = state.settings.groupViewMode || 'list'; // 'grid' | 'list' | 'compact'
  const listContainerCls =
    viewMode === 'grid'
      ? 'group-list-scroll is-grid-list'
      : viewMode === 'compact'
        ? 'group-list-scroll is-compact-list'
        : 'group-list-scroll';

  const renderGroupItem = (g) => {
    const assignedIds = getGroupChannelIds(state.dataset, g.id);
    const assignedObjs = [];
    for (const cid of assignedIds) {
      const ch = channelById.get(cid);
      if (ch) assignedObjs.push(ch);
    }
    const shown = assignedObjs.slice(0, 2);
    const extra = assignedObjs.length - shown.length;
    const isSel = selectedSet.has(g.id);
    const nameLower = (g.name || '').toLowerCase();
    const isHidden = Boolean(gq) && !nameLower.includes(gq);
    const itemAttrs = `data-grp-item="1" data-grp-id="${escapeHtml(g.id)}" data-grp-name="${escapeHtml(nameLower)}"${isHidden ? ' hidden' : ''}`;
    const metaParts = [];
    if (g.members > 0) metaParts.push(`<span>${fmtNum(g.members)} membres</span>`);
    else if (g.poolCount > 0) metaParts.push(`<span>${fmtNum(g.poolCount)} photos</span>`);
    if (g.limit) metaParts.push(`<span class="mono">${escapeHtml(g.limit)}</span>`);
    const gStat = statsMap[g.id] || null;
    const statInlineHtml = `<span style="display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap;" data-grp-stat-slot="${escapeHtml(g.id)}">${renderGroupActivityInlineHtml(gStat, false)}</span>`;
    const statCompactHtml = `<span data-grp-stat-slot="${escapeHtml(g.id)}" data-grp-stat-compact="1">${renderGroupActivityInlineHtml(gStat, true)}</span>`;

    if (viewMode === 'grid') {
      return `
        <div class="group-tile-card ${isSel ? 'is-selected' : ''}" ${itemAttrs}>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="group-tile-top">
              <div style="display:flex; align-items:center; gap:8px;">
                <input type="checkbox" class="grp-row-chk" data-grp-chk="${escapeHtml(g.id)}" ${isSel ? 'checked' : ''} style="cursor:pointer; accent-color:var(--accent-cyan); flex-shrink:0;" />
                ${renderGroupIconHtml(g, 42, escapeHtml)}
              </div>
              <div style="display:flex; align-items:center; gap:4px;">
                <button type="button" class="glass-btn grp-info-btn" data-open-grp-info="${escapeHtml(g.id)}" title="Description &amp; règles du groupe">ⓘ</button>
                ${
                  activeChannelObj
                    ? `<button type="button" class="glass-btn" data-remove-grp-ch="${escapeHtml(g.id)}" style="padding:4px 6px; font-size:11px;" title="Retirer de ce canal">✕</button>`
                    : ''
                }
                <button type="button" class="glass-btn" data-open-grp-dd="${escapeHtml(g.id)}" style="padding:4px 7px; font-size:11px; font-weight:600;" title="Affecter aux canaux">🏷 ▾</button>
                <button type="button" class="glass-btn glass-btn-danger" data-leave-grp="${escapeHtml(g.id)}" style="padding:4px 6px; font-size:11px;" title="Se désinscrire de ce groupe sur Flickr">🚪</button>
              </div>
            </div>
            <div>
              <div class="group-tile-name" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</div>
              <div class="group-row-meta" style="margin-top:3px;">
                ${metaParts.join('<span>·</span>')}
                ${statInlineHtml}
                ${g.moderated ? '<span class="badge-chip chip-amber">Modéré</span>' : ''}
              </div>
            </div>
          </div>
          <div class="group-tile-foot">
            ${
              shown.length
                ? shown
                    .map(
                      (c) => `
                  <span class="channel-pill" style="background:${escapeHtml(c.color)}29; border:1px solid ${escapeHtml(c.color)}88;">
                    <span class="channel-pill-dot" style="background:${escapeHtml(c.color)};"></span>
                    <span>${escapeHtml(c.name)}</span>
                  </span>`
                    )
                    .join('') +
                  (extra > 0 ? `<span class="badge-chip chip-cyan">+${extra}</span>` : '')
                : `<span class="badge-chip chip-amber">Non affecté</span>`
            }
          </div>
        </div>
      `;
    }

    if (viewMode === 'compact') {
      return `
        <div class="group-tile-card is-mini ${isSel ? 'is-selected' : ''}" ${itemAttrs}>
          <div style="display:flex; flex-direction:column; gap:5px;">
            <div class="group-tile-top">
              <div style="display:flex; align-items:center; gap:6px;">
                <input type="checkbox" class="grp-row-chk" data-grp-chk="${escapeHtml(g.id)}" ${isSel ? 'checked' : ''} style="cursor:pointer; accent-color:var(--accent-cyan); flex-shrink:0;" />
                ${renderGroupIconHtml(g, 28, escapeHtml)}
              </div>
              <div style="display:flex; align-items:center; gap:3px;">
                <button type="button" class="glass-btn grp-info-btn is-sm" data-open-grp-info="${escapeHtml(g.id)}" title="Description &amp; règles du groupe">ⓘ</button>
                ${
                  activeChannelObj
                    ? `<button type="button" class="glass-btn" data-remove-grp-ch="${escapeHtml(g.id)}" style="padding:2px 5px; font-size:10px;" title="Retirer de ce canal">✕</button>`
                    : ''
                }
                <button type="button" class="glass-btn" data-open-grp-dd="${escapeHtml(g.id)}" style="padding:2px 6px; font-size:10px; font-weight:600;" title="Affecter aux canaux">🏷 ▾</button>
                <button type="button" class="glass-btn glass-btn-danger" data-leave-grp="${escapeHtml(g.id)}" style="padding:2px 5px; font-size:10px;" title="Se désinscrire de ce groupe sur Flickr">🚪</button>
              </div>
            </div>
            <div class="group-tile-name" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</div>
          </div>
          <div class="group-tile-foot">
            ${
              assignedObjs.length
                ? `<span style="display:inline-flex; align-items:center; gap:4px; min-width:0;" title="${escapeHtml(assignedObjs.map((c) => c.name).join(', '))}">
                    ${assignedObjs.slice(0, 4).map((c) => `<span class="channel-pill-dot" style="width:7px; height:7px; background:${escapeHtml(c.color)};"></span>`).join('')}
                    ${assignedObjs.length > 4 ? `<span class="mono" style="font-size:10px; color:var(--text-dim);">+${assignedObjs.length - 4}</span>` : ''}
                  </span>`
                : `<span style="font-size:10px; color:var(--accent-amber);">Non affecté</span>`
            }
            ${statCompactHtml}
            ${g.limit ? `<span class="mono" style="font-size:10px; color:var(--text-dim);">${escapeHtml(g.limit)}</span>` : ''}
          </div>
        </div>
      `;
    }

    // Default: 'list'
    return `
      <div class="group-row ${isSel ? 'is-selected' : ''}" ${itemAttrs}>
        <div class="group-row-left">
          <input type="checkbox" class="grp-row-chk" data-grp-chk="${escapeHtml(g.id)}" ${isSel ? 'checked' : ''} style="cursor:pointer; accent-color:var(--accent-cyan); flex-shrink:0;" />
          ${renderGroupIconHtml(g, 32, escapeHtml)}
          <div style="min-width:0; flex:1;">
            <div class="group-row-name">${escapeHtml(g.name)}</div>
            <div class="group-row-meta">
              ${metaParts.join('<span>·</span>')}
              ${statInlineHtml}
              ${g.moderated ? '<span class="badge-chip chip-amber">Modéré</span>' : ''}
            </div>
          </div>
        </div>
        <div class="group-row-right">
          ${
            shown.length
              ? shown
                  .map(
                    (c) => `
                <span class="channel-pill" style="background:${escapeHtml(c.color)}29; border:1px solid ${escapeHtml(c.color)}88;">
                  <span class="channel-pill-dot" style="background:${escapeHtml(c.color)};"></span>
                  <span>${escapeHtml(c.name)}</span>
                </span>`
                  )
                  .join('') +
                (extra > 0 ? `<span class="badge-chip chip-cyan">+${extra}</span>` : '')
              : `<span class="badge-chip chip-amber">Non affecté</span>`
          }
          <button type="button" class="glass-btn grp-info-btn" data-open-grp-info="${escapeHtml(g.id)}" title="Description &amp; règles du groupe">ⓘ</button>
          ${
            activeChannelObj
              ? `<button type="button" class="glass-btn" data-remove-grp-ch="${escapeHtml(g.id)}" style="padding:4px 7px; font-size:11px;" title="Retirer de ce canal">✕</button>`
              : ''
          }
          <button type="button" class="glass-btn" data-open-grp-dd="${escapeHtml(g.id)}" style="padding:4px 8px; font-size:11px; font-weight:600;" title="Affecter aux canaux">🏷 ▾</button>
          <button type="button" class="glass-btn glass-btn-danger" data-leave-grp="${escapeHtml(g.id)}" style="padding:4px 7px; font-size:11px;" title="Se désinscrire de ce groupe sur Flickr">🚪</button>
        </div>
      </div>
    `;
  };

  return `
    <div class="screen-head screen-head-bar">
      <h2 class="section-title-h2">
        <span class="section-title-ico">👥</span>
        <span class="section-title-txt">Groupes &amp; Canaux</span>
      </h2>
      <p class="panel-sub">Organise tes groupes Flickr en canaux thématiques</p>
    </div>

    <div class="groups-layout">
      <!-- LEFT: Scrollable Canaux Panel -->
      <div class="glass-panel channels-panel">
        <div class="channels-head">
          <span class="sidebar-section-title" style="padding:0;">Canaux (${channels.length})</span>
          <button type="button" id="btn-toggle-new-channel" class="glass-btn" style="padding:5px 9px; font-size:11.5px; font-weight:700;">+ Canal</button>
        </div>

        ${
          state.showNewChannelForm
            ? `<div style="display:flex; gap:6px;">
                <input id="inp-new-channel" type="text" placeholder="Nom du canal…" class="glass-input" style="padding:6px 10px; font-size:12px;" />
                <button type="button" id="btn-create-channel" class="glass-btn glass-btn-primary" style="padding:6px 10px;">✓</button>
              </div>`
            : ''
        }

        <div style="display:flex; flex-direction:column; gap:3px;">
          <button type="button" class="nav-btn ${state.groupFilter === 'all' ? 'active' : ''}" data-gfilter="all" style="padding:7px 10px; font-size:12.5px;">
            <span class="nav-btn-left"><span class="section-dd-ico">🌐</span><span>Tous les groupes</span></span>
            <span class="nav-count mono" style="min-width:26px; text-align:center;">${groups.length}</span>
          </button>
          <button type="button" class="nav-btn ${state.groupFilter === 'unassigned' ? 'active' : ''}" data-gfilter="unassigned" style="padding:7px 10px; font-size:12.5px;">
            <span class="nav-btn-left"><span class="section-dd-ico">⚠</span><span>Non affectés</span></span>
            <span class="nav-count mono ${unassignedCount > 0 ? 'chip-amber' : 'chip-green'}" style="min-width:26px; text-align:center;">${unassignedCount}</span>
          </button>
        </div>

        <div class="channels-section-fill" style="border-top:1px solid var(--glass-border); padding-top:8px; gap:7px;">
          ${ctx.renderFilterInput('inp-channel-search', state.channelQuery, 'Filtrer les canaux…', 'width:100%;', 'padding:6px 10px; font-size:12px;')}
          <div class="channels-scroll">
            ${
              channels.length
                ? channels
                    .map((c) => {
                      const cnt = channelCounts.get(c.id) || 0;
                      const active = state.groupFilter === c.id;
                      const chNameLower = (c.name || '').toLowerCase();
                      const chHidden = Boolean(cq) && !chNameLower.includes(cq);
                      return `
                        <div class="channel-item ${active ? 'active' : ''}" data-ch-item="1" data-ch-name="${escapeHtml(chNameLower)}" data-gfilter="${escapeHtml(c.id)}" data-channel-drag="${escapeHtml(c.id)}" draggable="${channels.length > 1 ? 'true' : 'false'}" style="padding:7px 8px;"${chHidden ? ' hidden' : ''}>
                          <span class="channel-item-left">
                            ${channels.length > 1 ? `<span class="channel-drag-handle" data-channel-handle="${escapeHtml(c.id)}" title="Glisser pour réordonner le canal" aria-hidden="true">⋮⋮</span>` : ''}
                            <span class="section-dd-ico"><button type="button" class="channel-dot-btn" data-edit-channel="${escapeHtml(c.id)}" style="background:${escapeHtml(c.color)};" title="Modifier nom ou couleur"></button></span>
                            <span class="channel-item-name">${escapeHtml(c.name)}</span>
                          </span>
                          <span class="channel-item-actions">
                            <span class="mono" style="font-size:11px; opacity:0.78; margin-right:2px;">${cnt}</span>
                            <button type="button" class="channel-mini-btn" data-edit-channel="${escapeHtml(c.id)}" title="Renommer / Couleur">✎</button>
                            <button type="button" class="channel-mini-btn" data-del-channel="${escapeHtml(c.id)}" title="Supprimer">✕</button>
                          </span>
                        </div>
                      `;
                    })
                    .join('') +
                  `<div id="ch-search-empty" style="padding:14px 6px; font-size:11.5px; color:var(--text-dim); text-align:center;"${visibleChannelsCount ? ' hidden' : ''}>Aucun canal trouvé.</div>`
                : `<div style="padding:14px 6px; font-size:11.5px; color:var(--text-dim); text-align:center;">Clique sur « + Canal » pour créer ton premier canal.</div>`
            }
          </div>
        </div>
      </div>

      <!-- RIGHT: Groups Panel -->
      <div class="glass-panel panel-pad groups-main-panel" style="gap:12px;">
        <div class="panel-header">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <input id="chk-select-all-groups" type="checkbox" ${allChecked ? 'checked' : ''} style="cursor:pointer; accent-color:var(--accent-cyan);" title="Tout sélectionner" />
            <div style="min-width:0;">
              <h2 id="grp-active-title" class="panel-title" data-title-prefix="${escapeHtml(activeTitlePrefix)}">${escapeHtml(activeTitle)}</h2>
              <p class="panel-sub">Coche plusieurs groupes pour affecter en lot, ou clique sur 🏷 ▾ sur une ligne</p>
            </div>
          </div>
          <div class="btn-row">
            <span id="grp-activity-pill" class="badge-chip chip-cyan mono" style="font-size:11px;"${state.groupActivitySyncing ? '' : ' hidden'}>⏳ Activité ${escapeHtml(state.groupActivityProgress || '')}</span>
            <div class="glass-dd">
              <button type="button" id="btn-grp-sort-dd" class="glass-btn" style="padding:7px 10px; font-size:12px;" title="Trier la liste des groupes">↕ ${escapeHtml(sortLabels[gSort] || 'Nom A→Z')} ▾</button>
              ${
                state.openDropdown === 'groupSort'
                  ? `<div class="glass-dd-menu" data-dd-stop="1" style="min-width:225px; left:0; right:auto;">
                      <button type="button" class="glass-dd-item ${gSort === 'name' ? 'active' : ''}" data-grp-sort="name"><span>🔤 Nom A→Z</span>${gSort === 'name' ? '<span>✓</span>' : ''}</button>
                      <button type="button" class="glass-dd-item ${gSort === 'recent' ? 'active' : ''}" data-grp-sort="recent"><span>📅 Dernière publi (récente)</span>${gSort === 'recent' ? '<span>✓</span>' : ''}</button>
                      <button type="button" class="glass-dd-item ${gSort === 'oldest' ? 'active' : ''}" data-grp-sort="oldest"><span>⏳ Plus ancienne / Jamais</span>${gSort === 'oldest' ? '<span>✓</span>' : ''}</button>
                      <button type="button" class="glass-dd-item ${gSort === 'photos_desc' ? 'active' : ''}" data-grp-sort="photos_desc"><span>🖼 Mes photos (plus → moins)</span>${gSort === 'photos_desc' ? '<span>✓</span>' : ''}</button>
                      <button type="button" class="glass-dd-item ${gSort === 'photos_asc' ? 'active' : ''}" data-grp-sort="photos_asc"><span>🖼 Mes photos (moins → plus)</span>${gSort === 'photos_asc' ? '<span>✓</span>' : ''}</button>
                    </div>`
                  : ''
              }
            </div>
            ${ctx.renderFilterInput('inp-group-search', state.groupQuery, 'Rechercher un groupe…', 'width:175px;', 'padding:7px 11px; font-size:12px;')}
            <button type="button" id="btn-sync-groups-only" class="glass-btn" ${state.groupsSyncing ? 'disabled' : ''} style="padding:7px 11px; font-size:12px;" title="Actualiser mes groupes Flickr et les dates de publication">
              ${state.groupsSyncing ? '⏳ Synchro…' : '↻ Synchro groupes'}
            </button>
            <button type="button" id="btn-go-publish" class="glass-btn glass-btn-primary" style="padding:7px 12px; font-size:12px;">🚀 Publier une photo</button>
          </div>
        </div>

        <div class="${baseGroups.length ? listContainerCls : 'group-list-scroll'}">
          ${
            state.groupsSyncing && !groups.length
              ? `<div class="glass-card" style="padding:26px; text-align:center; font-size:12.5px; color:var(--text-muted); display:flex; flex-direction:column; align-items:center; gap:8px;">
                  <div>⏳ ${escapeHtml(state.groupsSyncMsg || 'Récupération de tes groupes Flickr…')}</div>
                </div>`
              : !groups.length
                ? `<div class="glass-card" style="padding:26px; text-align:center; font-size:12.5px; color:var(--text-dim); display:flex; flex-direction:column; align-items:center; gap:12px;">
                    <div>${escapeHtml(state.groupsSyncError || 'Aucun groupe Flickr synchronisé pour le moment.')}</div>
                    <div class="btn-row" style="justify-content:center;">
                      <button type="button" id="btn-sync-groups-empty" class="glass-btn glass-btn-primary" ${state.groupsSyncing ? 'disabled' : ''}>↻ Synchroniser mes groupes Flickr</button>
                    </div>
                  </div>`
                : !baseGroups.length
                  ? `<div class="glass-card" style="padding:22px; text-align:center; font-size:12.5px; color:var(--text-dim);">Aucun groupe ne correspond à ce filtre.</div>`
                  : baseGroups.map(renderGroupItem).join('') +
                    `<div id="grp-search-empty" class="glass-card" style="padding:22px; text-align:center; font-size:12.5px; color:var(--text-dim); grid-column:1 / -1;"${filteredGroups.length ? ' hidden' : ''}>Aucun groupe ne correspond à ce filtre.</div>`
          }
        </div>
      </div>
    </div>

    <div id="bulk-floating-dock-wrap" class="bulk-floating-dock-wrap"${hasSelection ? '' : ' hidden'}>
      <div id="bulk-floating-dock" class="bulk-floating-dock${dockEntering ? ' is-entering' : ''}">
        <span id="bulk-selected-count" class="badge-chip chip-cyan"><strong>${selectedCount}</strong>&nbsp;groupe${selectedCount > 1 ? 's' : ''} sélectionné${selectedCount > 1 ? 's' : ''}</span>
        <div class="btn-row">
          <div class="glass-dd">
            <button type="button" id="btn-bulk-assign-dd" class="glass-btn" style="padding:5px 10px; font-size:11.5px;">+ Affecter à un canal ▴</button>
            ${
              state.openBulkDd
                ? `<div class="glass-dd-menu bulk-dd-up" data-dd-stop="1" style="min-width:235px;">
                    <div class="bulk-dd-list">
                      ${
                        channels.length
                          ? channels
                              .map(
                                (c) => `
                            <button type="button" class="glass-dd-item" data-bulk-add="${escapeHtml(c.id)}" style="font-size:12px; padding:6px 9px;">
                              <span style="display:flex; align-items:center; gap:7px; min-width:0;">
                                <span class="channel-pill-dot" style="width:8px; height:8px; background:${escapeHtml(c.color)};"></span>
                                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(c.name)}</span>
                              </span>
                              <span>+</span>
                            </button>`
                              )
                              .join('')
                          : `<div style="padding:8px; font-size:11.5px; color:var(--text-dim);">Aucun canal créé</div>`
                      }
                    </div>
                    <div class="bulk-dd-new-row">
                      <input id="inp-bulk-new-channel" type="text" class="glass-input" value="${escapeHtml(state.bulkNewChannelName || '')}" placeholder="Nouveau canal…" style="padding:5px 9px; font-size:12px;" />
                      <button type="button" id="btn-bulk-create-assign" class="glass-btn glass-btn-primary" style="padding:5px 9px; font-size:11.5px;" title="Créer le canal et y affecter la sélection">✓</button>
                    </div>
                  </div>`
                : ''
            }
          </div>
          ${
            state.showBulkNewChannelForm
              ? `<div class="bulk-new-form" data-dd-stop="1">
                  <input id="inp-bulk-new-channel-bar" type="text" class="glass-input" value="${escapeHtml(state.bulkNewChannelName || '')}" placeholder="Nom du nouveau canal…" style="padding:5px 9px; font-size:11.5px; width:175px;" />
                  <button type="button" id="btn-bulk-new-channel-submit" class="glass-btn glass-btn-primary" style="padding:5px 9px; font-size:11.5px;" title="Créer le canal et y affecter la sélection">✓ Créer</button>
                  <button type="button" id="btn-bulk-new-channel-cancel" class="glass-btn" style="padding:5px 8px; font-size:11px;" title="Fermer">✕</button>
                </div>`
              : `<button type="button" id="btn-bulk-new-channel" class="glass-btn glass-btn-primary" style="padding:5px 10px; font-size:11.5px;" title="Créer un nouveau canal et y affecter la sélection">+ Nouveau canal</button>`
          }
          ${
            activeChannelObj
              ? `<button type="button" id="btn-bulk-remove-cur" class="glass-btn glass-btn-danger" style="padding:5px 10px; font-size:11.5px;">Retirer de « ${escapeHtml(activeChannelObj.name)} »</button>`
              : ''
          }
          <button type="button" id="btn-bulk-leave-flickr" class="glass-btn glass-btn-danger" style="padding:5px 10px; font-size:11.5px;" title="Se désinscrire des groupes sélectionnés sur Flickr">🚪 Quitter sur Flickr</button>
          <button type="button" id="btn-bulk-clear" class="glass-btn" style="padding:5px 9px; font-size:11.5px;">Annuler</button>
        </div>
      </div>
    </div>
  `;
}

/* ---------- View 2: Publier une photo ---------- */
function buildPubPhotoMetaMaps(state) {
  const exploreById = new Map();
  const likesById = new Map();
  for (const ph of state.analytics?.photosList || []) {
    if (ph.explore) exploreById.set(ph.id, ph.explore);
    likesById.set(ph.id, ph.likesAll ?? 0);
  }
  return { exploreById, likesById };
}

function getVisiblePubPhotos(state, allPhotos) {
  const pq = String(state.pubPhotoQuery || '').trim().toLowerCase();
  const visiblePhotos = [];
  for (let i = 0; i < allPhotos.length && visiblePhotos.length < 8; i++) {
    const p = allPhotos[i];
    if (!pq || (p.title || '').toLowerCase().includes(pq)) {
      visiblePhotos.push(p);
    }
  }
  if (!pq && state.pubPhotoId && !visiblePhotos.some((p) => p.id === state.pubPhotoId)) {
    const picked = state.dataset.photos?.[state.pubPhotoId];
    if (picked) {
      visiblePhotos.unshift(picked);
      if (visiblePhotos.length > 8) visiblePhotos.length = 8;
    }
  }
  return visiblePhotos;
}

function renderPubPhotoGridInnerHtml(state, visiblePhotos, curPhoto, exploreById, likesById, escapeHtml) {
  if (!visiblePhotos.length) {
    return `<div style="padding:20px; text-align:center; font-size:12px; color:var(--text-dim);">${state.pubPhotoQuery?.trim() ? 'Aucune photo ne correspond à cette recherche.' : 'Aucune photo synchronisée.'}</div>`;
  }
  return `<div class="pub-photo-grid">
    ${visiblePhotos
      .map((p, idx) => {
        const active = curPhoto && p.id === curPhoto.id;
        const thumbUrl = p.urlM || p.urlQ;
        const bg = thumbUrl
          ? `background-image:url('${escapeHtml(thumbUrl)}');`
          : `background:${FALLBACK_GRADS[idx % FALLBACK_GRADS.length]};`;
        const exp = exploreById.get(p.id) || null;
        const expLbl = exp ? (exp.rank ? `✨ Explore #${exp.rank}` : '✨ Explore') : '';
        const pools = getPhotoCachedPools(state, p.id);
        const grpCnt = pools ? pools.length : null;
        const grpCls = grpCnt === null ? 'is-groups-zero' : grpCnt >= 60 ? 'is-groups-full' : grpCnt > 0 ? 'is-groups' : 'is-groups-zero';
        const grpVal = grpCnt !== null ? grpCnt : state.pubPhotosPreloading ? '…' : '—';
        const grpTitle = grpCnt !== null
          ? `Déjà publiée dans ${grpCnt} groupe${grpCnt > 1 ? 's' : ''}`
          : state.pubPhotosPreloading
            ? 'Vérification des groupes…'
            : 'Nombre de groupes non encore chargé';
        const likesCnt = likesById.has(p.id)
          ? likesById.get(p.id)
          : (state.dataset.favorites?.[p.id]?.length ?? Number(p.countFaves || 0));
        return `
          <button type="button" class="pub-photo-btn ${active ? 'active' : ''}" data-pick-pub-photo="${escapeHtml(p.id)}">
            <div class="pub-photo-thumb" style="${bg}">
              ${exp ? `<span class="pub-explore-badge" title="Publiée sur Flickr Explore${exp.date ? ' le ' + escapeHtml(exp.date) : ''}${exp.rank ? ' (#' + exp.rank + ')' : ''}">${escapeHtml(expLbl)}</span>` : ''}
              <div class="pub-card-metrics-stack">
                <span class="pub-metric-pill ${grpCls} mono" data-pub-grp-pill="${escapeHtml(p.id)}" title="${escapeHtml(grpTitle)}"><span>👥</span><span>${grpVal}</span></span>
                <span class="pub-metric-pill is-likes mono" title="${likesCnt} like${likesCnt > 1 ? 's' : ''} reçu${likesCnt > 1 ? 's' : ''}"><span>★</span><span>${likesCnt}</span></span>
              </div>
              <span class="pub-photo-title">${escapeHtml(p.title)}</span>
            </div>
          </button>
        `;
      })
      .join('')}
  </div>`;
}

function renderPubRefGridInnerHtml(rankedRefPhotos, refPhoto, escapeHtml) {
  if (!rankedRefPhotos.length) {
    return `<div style="font-size:12px; color:var(--text-dim); padding:10px 0;">Aucune autre photo trouvée.</div>`;
  }
  return `<div class="pub-ref-photo-grid">
    ${rankedRefPhotos
      .map((item, idx) => {
        const p = item.photo;
        const active = refPhoto && p.id === refPhoto.id;
        const thumbUrl = p.urlM || p.urlQ;
        const bg = thumbUrl
          ? `background-image:url('${escapeHtml(thumbUrl)}');`
          : `background:${FALLBACK_GRADS[idx % FALLBACK_GRADS.length]};`;
        const tagTip = item.sharedTags.length
          ? `Tags en commun : ${item.sharedTags.join(', ')}`
          : '';
        const grpPill =
          item.groupCount !== null
            ? `<span class="pub-ref-pill ${item.groupCount >= 2 ? 'is-groups' : 'is-groups-zero'}" title="${item.groupCount} groupe${item.groupCount > 1 ? 's' : ''}">👥 ${item.groupCount}</span>`
            : '<span></span>';
        const tagPill =
          item.sharedCount > 0
            ? `<span class="pub-ref-pill is-tags" title="${escapeHtml(tagTip)}">🏷 ${item.sharedCount} tag${item.sharedCount > 1 ? 's' : ''}</span>`
            : '<span></span>';
        return `
          <button type="button" class="pub-photo-btn ${active ? 'active' : ''}" data-pick-ref-photo="${escapeHtml(p.id)}" title="${escapeHtml(p.title)}${tagTip ? ' — ' + escapeHtml(tagTip) : ''}">
            <div class="pub-photo-thumb" style="${bg}">
              <div class="pub-ref-badges">
                ${tagPill}
                ${grpPill}
              </div>
              <span class="pub-photo-title">${escapeHtml(p.title)}</span>
            </div>
          </button>
        `;
      })
      .join('')}
  </div>`;
}

export function renderPublishView(ctx) {
  const { state, escapeHtml } = ctx;
  ensurePublicationData(state.dataset);

  const allPhotos = getSortedPhotos(state.dataset);
  if (!state.pubPhotoId && allPhotos.length) {
    state.pubPhotoId = allPhotos[0].id;
  }
  const visiblePhotos = getVisiblePubPhotos(state, allPhotos);
  const curPhoto = state.dataset.photos?.[state.pubPhotoId] || allPhotos[0] || null;

  const isPhotoMode = state.pubSourceMode === 'photo';
  const channels = state.dataset.channels;
  const pcq = state.pubChannelQuery.trim().toLowerCase();
  const visiblePubChannelsCount = channels.reduce((n, c) => n + (!pcq || (c.name || '').toLowerCase().includes(pcq) ? 1 : 0), 0);

  const rankedRefPhotos = isPhotoMode
    ? rankReferencePhotos(state, allPhotos, curPhoto, state.pubRefPhotoQuery).slice(0, 8)
    : [];
  const refPhoto = state.pubRefPhotoId ? state.dataset.photos?.[state.pubRefPhotoId] || null : null;

  const allChannelGroups = getPubAllChannelGroups(state);
  const allSelectableGroups = getPubAllSelectableGroups(state);
  const curPhotoPools = curPhoto ? getPhotoCachedPools(state, curPhoto.id) : null;
  const curPhotoExistingSet = new Set((curPhotoPools || []).map((g) => String(g.id)));
  const pubDiff = getPubDiff(state);

  const chTotalCounts = new Map();
  const chInCounts = new Map();
  if (!isPhotoMode) {
    for (const g of state.dataset.groups) {
      const chIds = getGroupChannelIds(state.dataset, g.id);
      const isIn = curPhotoPools !== null && curPhotoExistingSet.has(String(g.id));
      for (const cid of chIds) {
        chTotalCounts.set(cid, (chTotalCounts.get(cid) || 0) + 1);
        if (isIn) chInCounts.set(cid, (chInCounts.get(cid) || 0) + 1);
      }
    }
  }

  const { exploreById, likesById } = buildPubPhotoMetaMaps(state);
  const curPhotoExplore = curPhoto ? exploreById.get(curPhoto.id) || null : null;

  const hasGasOauth = Boolean(state.relayOAuthStatus?.oauthConnected && (state.settings.followersRelayUrl || '').trim());
  const hasProxy = hasGasOauth || Boolean((state.settings.publishProxyUrl || '').trim());
  const isDemo = Boolean(state.dataset?.isDemo);

  return `
    <div class="settings-flat-view">
      <div class="panel-header screen-head-bar">
        <div>
          <h2 class="panel-title">🚀 Publier une photo</h2>
          <p class="panel-sub">Diffuse une photo sur tous les groupes d’un ou plusieurs canaux en une seule opération</p>
        </div>
        <button type="button" id="btn-pub-manage-channels" class="glass-btn">👥 Gérer les canaux</button>
      </div>

      <div class="glass-card" style="padding:11px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; font-size:12px; background:rgba(56,189,248,0.12); border-color:rgba(56,189,248,0.35);">
        <span>🔐 <strong>Publication directe</strong> : ajoute ou retire ta photo dans tes groupes Flickr en une seule opération.</span>
        <span class="badge-chip ${hasProxy ? 'chip-green' : 'chip-amber'}">${hasProxy ? 'Compte Flickr autorisé ✓' : isDemo ? 'Simulation (Mode démo)' : 'Mode simulation (autorise ton compte dans Compte Flickr & Synchro)'}</span>
      </div>

      <div class="pub-layout">
        <!-- Step 1: Choose Photo -->
        <div class="glass-card panel-pad" style="padding:14px; gap:11px;">
          <div class="panel-header">
            <strong style="font-size:12.5px;">1. Choisis la photo à publier</strong>
            ${ctx.renderFilterInput('inp-pub-photo-search', state.pubPhotoQuery, 'Filtrer mes photos…', 'width:165px;', 'padding:5px 9px; font-size:11.5px;')}
          </div>

          <div id="pub-photo-grid-wrap">
            ${renderPubPhotoGridInnerHtml(state, visiblePhotos, curPhoto, exploreById, likesById, escapeHtml)}
          </div>

          ${
            curPhoto
              ? `<div style="padding-top:8px; border-top:1px solid var(--glass-border); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px;">
                  <span style="color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Photo choisie : <strong style="color:var(--text-main);">${escapeHtml(curPhoto.title)}</strong></span>
                  ${curPhotoExplore ? `<span class="badge-chip chip-amber" title="Publiée sur Flickr Explore${curPhotoExplore.date ? ' le ' + escapeHtml(curPhotoExplore.date) : ''}">✨ Explore${curPhotoExplore.rank ? ' #' + curPhotoExplore.rank : ''}</span>` : ''}
                </div>`
              : ''
          }
        </div>

        <!-- Step 2: Choose Target Groups Source (Channels OR Another Photo) & Launch -->
        <div class="glass-card panel-pad" style="padding:14px; gap:12px;">
          <div class="panel-header">
            <strong style="font-size:12.5px;">2. Groupes cibles</strong>
            <div class="seg-tabs" role="tablist">
              <button type="button" class="seg-btn ${!isPhotoMode ? 'active' : ''}" data-pub-source="channels">🏷 Par canaux (${state.pubSelectedChannelIds.length})</button>
              <button type="button" class="seg-btn ${isPhotoMode ? 'active' : ''}" data-pub-source="photo">🖼 Comme une autre photo</button>
            </div>
          </div>

          ${
            !isPhotoMode
              ? `
                <div class="panel-header" style="gap:8px;">
                  <span style="font-size:11.5px; color:var(--text-dim);">Sélectionne un ou plusieurs canaux</span>
                  ${ctx.renderFilterInput('inp-pub-channel-search', state.pubChannelQuery, 'Filtrer les canaux…', 'width:165px;', 'padding:5px 9px; font-size:11.5px;')}
                </div>
                <div class="pub-channels-wrap">
                  ${
                    channels.length
                      ? channels
                          .map((c) => {
                            const sel = state.pubSelectedChannelIds.includes(c.id);
                            const cnt = chTotalCounts.get(c.id) || 0;
                            const inCnt = curPhotoPools !== null ? (chInCounts.get(c.id) || 0) : null;
                            const cntColor =
                              inCnt !== null && cnt > 0 && inCnt === cnt
                                ? '#34d399'
                                : inCnt !== null && inCnt > 0
                                  ? 'var(--accent-cyan)'
                                  : 'var(--text-dim)';
                            const cntWeight = inCnt !== null && inCnt > 0 ? '700' : '400';
                            const cntText = inCnt !== null ? `(${inCnt}/${cnt})` : `(${cnt})`;
                            const chTip =
                              inCnt !== null
                                ? `Photo déjà présente dans ${inCnt} sur ${cnt} groupe${cnt > 1 ? 's' : ''} de ce canal`
                                : `${cnt} groupe${cnt > 1 ? 's' : ''} dans ce canal`;
                            const chNameLower = (c.name || '').toLowerCase();
                            const chHidden = Boolean(pcq) && !chNameLower.includes(pcq);
                            return `
                              <button type="button" class="glass-btn pub-channel-chip ${sel ? 'active' : ''}" data-pub-ch-item="1" data-pub-ch-name="${escapeHtml(chNameLower)}" data-toggle-pub-ch="${escapeHtml(c.id)}" title="${escapeHtml(chTip)}" style="padding:6px 10px; font-size:12px;"${chHidden ? ' hidden' : ''}>
                                <span class="channel-pill-dot" style="width:8px; height:8px; background:${escapeHtml(c.color)};"></span>
                                <span>${escapeHtml(c.name)}</span>
                                <span class="mono" style="font-size:11px; color:${cntColor}; font-weight:${cntWeight};">${cntText}</span>
                              </button>
                            `;
                          })
                          .join('') +
                        `<div id="pub-ch-search-empty" style="font-size:12px; color:var(--text-dim); padding:8px 0;"${visiblePubChannelsCount ? ' hidden' : ''}>Aucun canal ne correspond à ce filtre.</div>`
                      : `<div style="font-size:12px; color:var(--text-dim); padding:8px 0;">Aucun canal disponible. Crée tes canaux dans « Groupes &amp; Canaux ».</div>`
                  }
                </div>
              `
              : `
                <div class="panel-header" style="gap:8px;">
                  <span style="font-size:11.5px; color:var(--text-dim);">
                    ${state.pubRefPreloading
                      ? '⏳ Tri par groupes multiples &amp; tags communs…'
                      : 'Triées en priorité : plusieurs groupes &amp; tags en commun'}
                  </span>
                  ${ctx.renderFilterInput('inp-pub-ref-search', state.pubRefPhotoQuery || '', 'Filtrer photo modèle…', 'width:170px;', 'padding:5px 9px; font-size:11.5px;')}
                </div>

                <div id="pub-ref-grid-wrap">
                  ${renderPubRefGridInnerHtml(rankedRefPhotos, refPhoto, escapeHtml)}
                </div>

                <div class="pub-ref-summary">
                  ${
                    state.pubRefPhotoLoading
                      ? `<span style="color:var(--text-muted);">⏳ Lecture des groupes de « ${escapeHtml(refPhoto?.title || '')} »…</span>`
                      : state.pubRefPhotoError
                        ? `<span style="color:#fb7185;">${escapeHtml(state.pubRefPhotoError)}</span>`
                        : refPhoto
                          ? `
                            <span style="color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Modèle : <strong style="color:var(--text-main);">${escapeHtml(refPhoto.title)}</strong></span>
                            <span class="badge-chip ${allChannelGroups.length ? 'chip-violet' : 'chip-amber'} mono">${allChannelGroups.length ? `${allChannelGroups.length} groupe${allChannelGroups.length > 1 ? 's' : ''} trouvé${allChannelGroups.length > 1 ? 's' : ''}` : 'Aucun groupe'}</span>
                          `
                          : `<span style="color:var(--text-dim);">Clique sur une photo ci-dessus pour charger ses groupes Flickr.</span>`
                  }
                </div>
              `
          }

          <div class="pub-action-bar">
            <span style="font-size:11.5px; color:var(--text-dim);">
              ${
                pubDiff.toAdd.length && pubDiff.toRemove.length
                  ? `<strong class="mono" style="color:var(--accent-cyan);">+${pubDiff.toAdd.length}</strong> à ajouter · <strong class="mono" style="color:#f87171;">-${pubDiff.toRemove.length}</strong> à retirer${pubDiff.keptExisting.length ? ` · ${pubDiff.keptExisting.length} déjà présent${pubDiff.keptExisting.length > 1 ? 's' : ''}` : ''}`
                  : pubDiff.toAdd.length
                    ? `À publier : <strong class="mono" style="color:var(--text-main);">${pubDiff.toAdd.length}</strong>${pubDiff.keptExisting.length ? ` · <span style="color:#34d399;">${pubDiff.keptExisting.length} déjà présent${pubDiff.keptExisting.length > 1 ? 's' : ''}</span>` : ''}`
                    : pubDiff.toRemove.length
                      ? `À retirer : <strong class="mono" style="color:#f87171;">${pubDiff.toRemove.length}</strong>${pubDiff.keptExisting.length ? ` · ${pubDiff.keptExisting.length} conservé${pubDiff.keptExisting.length > 1 ? 's' : ''}` : ''}`
                      : pubDiff.keptExisting.length
                        ? `Déjà publiée dans <strong class="mono" style="color:#34d399;">${pubDiff.keptExisting.length}</strong> groupe${pubDiff.keptExisting.length > 1 ? 's' : ''}`
                        : `Groupes sélectionnés : <strong class="mono" style="color:var(--text-main);">0</strong>`
              }
            </span>
            <div class="btn-row">
              ${
                !state.pubRunning && state.pubLog.length && state.pubLog.every((x) => x.status !== 'pending' && x.status !== 'sending')
                  ? `<button type="button" id="btn-reopen-pub-log" class="glass-btn" style="padding:7px 11px; font-size:12px;">📜 Dernier journal</button>`
                  : ''
              }
              <button type="button" id="btn-launch-publish" class="glass-btn glass-btn-primary" ${(!state.pubRunning && (!allSelectableGroups.length || !curPhoto)) ? 'disabled' : ''} style="padding:7px 14px; font-size:12px;">
                ${state.pubRunning ? '⏳ Publication en cours…' : '🚀 Publier'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ---------- Unified Modal: Sélection des groupes & Journal de publication ---------- */
export function closePubLogModal(state) {
  state.pubLogModalOpen = false;
  state._refreshPubModalSourceList = null;
  const modal = document.getElementById('pub-log-modal');
  if (modal) modal.classList.add('hidden');
  state._onOverlayChange?.();
}

function getPubLogIconSpec(status) {
  if (status === 'ok') return { cls: 'pub-log-icon', style: 'background:rgba(16,185,129,0.28); color:#34d399;', text: '✓' };
  if (status === 'removed') return { cls: 'pub-log-icon', style: 'background:rgba(244,114,182,0.26); color:#f472b6;', text: '🗑' };
  if (status === 'mod') return { cls: 'pub-log-icon', style: 'background:rgba(251,191,36,0.24);', text: '⏳' };
  if (status === 'dup') return { cls: 'pub-log-icon', style: 'background:rgba(56,189,248,0.24); color:#38bdf8;', text: 'ℹ' };
  if (status === 'warn') return { cls: 'pub-log-icon', style: 'background:rgba(248,113,113,0.24);', text: '⚠' };
  if (status === 'sending') return { cls: 'pub-log-icon spinning', style: 'color:var(--accent-cyan);', text: '◌' };
  return { cls: 'pub-log-icon', style: 'color:var(--text-dim);', text: '○' };
}

function getPubLogChipCls(status) {
  if (status === 'ok') return 'chip-green';
  if (status === 'removed') return 'chip-pink';
  if (status === 'mod') return 'chip-amber';
  if (status === 'warn') return 'chip-red';
  if (status === 'dup' || status === 'sending') return 'chip-cyan';
  return '';
}

function buildPubLogFooterHtml(state) {
  if (state.pubRunning || state.pubLogPhase === 'running') {
    return '<span style="color:var(--text-dim);">Traitement séquentiel en cours…</span>';
  }
  const okCount = state.pubLog.filter((x) => x.status === 'ok').length;
  const remCount = state.pubLog.filter((x) => x.status === 'removed').length;
  const modCount = state.pubLog.filter((x) => x.status === 'mod').length;
  const dupCount = state.pubLog.filter((x) => x.status === 'dup').length;
  const warnCount = state.pubLog.filter((x) => x.status === 'warn').length;
  return `
    ${okCount ? `<span class="badge-chip chip-green">✓ ${okCount} publié${okCount > 1 ? 's' : ''}</span>` : ''}
    ${remCount ? `<span class="badge-chip chip-pink">🗑 ${remCount} retiré${remCount > 1 ? 's' : ''}</span>` : ''}
    ${modCount ? `<span class="badge-chip chip-amber">⏳ ${modCount} modéré${modCount > 1 ? 's' : ''}</span>` : ''}
    ${dupCount ? `<span class="badge-chip chip-cyan">ℹ ${dupCount} inchangé${dupCount > 1 ? 's' : ''}</span>` : ''}
    ${warnCount ? `<span class="badge-chip chip-red">⚠ ${warnCount} erreur${warnCount > 1 ? 's' : ''}</span>` : ''}
  `;
}

export function updatePubLogModalInPlace(state, changedIndices = [], scrollToIdx = -1) {
  if (!state.pubLogModalOpen) return;
  const total = state.pubLog.length;
  const doneCount = state.pubLog.filter((x) => x.status !== 'pending' && x.status !== 'sending').length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  const badge = document.getElementById('pub-log-badge');
  if (badge) {
    if (state.pubRunning || state.pubLogPhase === 'running') {
      badge.className = 'badge-chip chip-cyan mono';
      badge.textContent = `${doneCount} / ${total}`;
    } else {
      badge.className = 'badge-chip chip-green mono';
      badge.textContent = `✓ ${doneCount} / ${total}`;
    }
  }
  const pctEl = document.getElementById('pub-log-pct');
  if (pctEl) pctEl.textContent = `${pct}%`;
  const barEl = document.getElementById('pub-log-bar');
  if (barEl) barEl.style.width = `${pct}%`;

  for (const idx of changedIndices) {
    const item = state.pubLog[idx];
    const row = document.getElementById(`pub-log-row-${idx}`);
    if (!item || !row) continue;
    const isDone = item.status !== 'pending' && item.status !== 'sending';
    row.className = `pub-log-row is-${item.status}`;

    const icoEl = document.getElementById(`pub-log-ico-${idx}`);
    if (icoEl) {
      const sp = getPubLogIconSpec(item.status);
      icoEl.className = sp.cls;
      icoEl.setAttribute('style', sp.style);
      icoEl.textContent = sp.text;
    }
    const nameEl = document.getElementById(`pub-log-name-${idx}`);
    if (nameEl) nameEl.style.fontWeight = isDone ? '700' : '500';

    const chipEl = document.getElementById(`pub-log-chip-${idx}`);
    if (chipEl) {
      const cCls = getPubLogChipCls(item.status);
      chipEl.className = `badge-chip ${cCls}`;
      if (cCls) {
        chipEl.removeAttribute('style');
      } else {
        chipEl.setAttribute('style', 'background:var(--glass-bg); color:var(--text-dim);');
      }
      chipEl.textContent = item.detail;
    }
  }

  const footerEl = document.getElementById('pub-log-footer-status');
  if (footerEl) footerEl.innerHTML = buildPubLogFooterHtml(state);

  if (scrollToIdx >= 0) {
    const row = document.getElementById(`pub-log-row-${scrollToIdx}`);
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function formatPubActionSummary(diff) {
  const parts = [];
  if (diff.toAdd.length) parts.push(`+${diff.toAdd.length} à ajouter`);
  if (diff.toRemove.length) parts.push(`-${diff.toRemove.length} à retirer`);
  if (!parts.length) parts.push('Aucune modification');
  if (diff.keptExisting.length) {
    parts.push(`${diff.keptExisting.length} déjà présent${diff.keptExisting.length > 1 ? 's' : ''}`);
  }
  return parts.join(' · ');
}

function formatPubActionBtnLabel(diff) {
  if (diff.toAdd.length && diff.toRemove.length) {
    return `✓ Appliquer (+${diff.toAdd.length} / -${diff.toRemove.length})`;
  }
  if (diff.toAdd.length) {
    return `🚀 Publier (${diff.toAdd.length})`;
  }
  if (diff.toRemove.length) {
    return `🗑 Retirer (${diff.toRemove.length})`;
  }
  return '🚀 Publier (0)';
}

function renderPubModalPhotoPaneHtml(ctx, curPhoto, existingCount = 0) {
  const { state, escapeHtml, fmtNum } = ctx;
  if (!curPhoto) return '';
  const { exploreById, likesById } = buildPubPhotoMetaMaps(state);
  const exp = exploreById.get(curPhoto.id) || null;
  const expLbl = exp ? (exp.rank ? `✨ #${exp.rank}` : '✨ Explore') : '';
  const likesCnt = likesById.has(curPhoto.id)
    ? likesById.get(curPhoto.id)
    : (state.dataset.favorites?.[curPhoto.id]?.length ?? Number(curPhoto.countFaves || 0));
  const viewsCnt = Number(curPhoto.views || 0);
  const thumbUrl = curPhoto.urlL || curPhoto.urlC || curPhoto.urlM || curPhoto.urlQ || '';
  const albumLbl = Array.isArray(curPhoto.albums) && curPhoto.albums.length ? curPhoto.albums[0] : '';
  const dateLbl = curPhoto.dateUpload ? formatShortGroupDate(curPhoto.dateUpload) : '';
  const subParts = [albumLbl ? escapeHtml(albumLbl) : '', dateLbl ? `📅 ${escapeHtml(dateLbl)}` : ''].filter(Boolean);
  const tags = (Array.isArray(curPhoto.tags) ? curPhoto.tags : []).filter(Boolean).slice(0, 14);
  const stageBg = thumbUrl ? '' : `background:${FALLBACK_GRADS[0]};`;

  return `
    <div class="pub-modal-photo-pane">
      <div id="btn-pub-modal-zoom-photo" class="pub-modal-photo-stage" style="${stageBg}" title="Cliquer pour agrandir la photo">
        ${thumbUrl ? `<img class="pub-modal-photo-img" src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(curPhoto.title || '')}" />` : ''}
        <div class="pub-modal-photo-overlay">
          <div style="display:flex; justify-content:flex-end;">
            ${exp ? `<span class="photo-pill photo-pill-explore" style="font-size:10px; padding:2px 7px;">${escapeHtml(expLbl)}</span>` : ''}
          </div>
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; min-width:0; flex:1;">
        <div class="pub-modal-photo-title" title="${escapeHtml(curPhoto.title || '')}">${escapeHtml(curPhoto.title || 'Sans titre')}</div>
        ${subParts.length ? `<div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${subParts.join(' · ')}</div>` : ''}
        <div class="mono" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:11.5px; color:var(--text-muted);">
          <span title="Favoris : ${fmtNum(likesCnt)} au total">★ <strong style="color:var(--text-main);">${fmtNum(likesCnt)}</strong></span>
          ${viewsCnt > 0 ? `<span title="Vues totales sur Flickr : ${fmtNum(viewsCnt)}">👁 ${fmtNum(viewsCnt)}</span>` : ''}
          <span id="pub-modal-existing-badge" title="Déjà publiée dans ${existingCount} groupe${existingCount > 1 ? 's' : ''} Flickr">👥 <strong style="color:var(--text-main);">${fmtNum(existingCount)}</strong></span>
        </div>
        ${
          tags.length
            ? `<div class="pub-modal-photo-tags">
                ${tags.map((tg) => `<span class="pub-modal-photo-tag">#${escapeHtml(tg)}</span>`).join('')}
              </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderPubSelectionInsideModal(ctx, modal, card) {
  const { state, escapeHtml, fmtNum } = ctx;
  ensurePublicationData(state.dataset);
  const allGroups = getPubAllSelectableGroups(state);
  const diff = getPubDiff(state);
  const allPhotos = getSortedPhotos(state.dataset);
  const curPhoto = state.dataset.photos?.[state.pubPhotoId] || allPhotos[0] || null;
  const q = state.pubGroupsModalQuery.trim().toLowerCase();
  const filtered = allGroups.filter((g) => !q || g.name.toLowerCase().includes(q));
  const targetSet = getPubTargetGroupIdsSet(state);
  const existingSet = getCurPhotoExistingGroupIdsSet(state);
  const addableFiltered = filtered.filter((g) => !existingSet.has(String(g.id)));
  const allAddableChecked = addableFiltered.length > 0 && addableFiltered.every((g) => targetSet.has(String(g.id)));

  let frozenPrimaryIds = new Set(
    Array.isArray(state.pubModalInitialPrimaryIds)
      ? state.pubModalInitialPrimaryIds
      : getPubAllChannelGroups(state).map((g) => String(g.id))
  );
  const frozenExistingIds = new Set(
    Array.isArray(state.pubModalInitialExistingIds)
      ? state.pubModalInitialExistingIds
      : Array.from(existingSet)
  );
  const isPhotoMode = state.pubSourceMode === 'photo';
  const showSourceCol = true;
  const curPhotoPools = curPhoto ? getPhotoCachedPools(state, curPhoto.id) : null;
  const buildModalSourceListHtml = () => {
    if (state.pubSourceMode === 'photo') {
      const ranked = rankReferencePhotos(state, allPhotos, curPhoto, state.pubRefPhotoQuery).slice(0, 24);
      const statusHtml = state.pubRefPhotoLoading
        ? '<div style="font-size:10.5px; color:var(--accent-cyan); padding:2px 2px;">⏳ Lecture des groupes…</div>'
        : state.pubRefPreloading
          ? '<div style="font-size:10.5px; color:var(--text-dim); padding:2px 2px;">⏳ Analyse des photos…</div>'
          : state.pubRefPhotoError
            ? `<div style="font-size:10.5px; color:#fb7185; padding:2px 2px;">${escapeHtml(state.pubRefPhotoError)}</div>`
            : '';
      if (!ranked.length) {
        return `${statusHtml}<div style="font-size:11px; color:var(--text-dim); text-align:center; padding:12px 4px;">Aucune autre photo trouvée.</div>`;
      }
      return (
        statusHtml +
        ranked
          .map((item, idx) => {
            const p = item.photo;
            const active = state.pubRefPhotoId && String(state.pubRefPhotoId) === String(p.id);
            const thumbUrl = p.urlQ || p.urlM;
            const bg = thumbUrl
              ? `background-image:url('${escapeHtml(thumbUrl)}');`
              : `background:${FALLBACK_GRADS[idx % FALLBACK_GRADS.length]};`;
            const grpTxt = item.groupCount !== null ? `${item.groupCount}` : '—';
            const grpClr = item.groupCount !== null && item.groupCount > 0 ? 'var(--accent-cyan)' : 'var(--text-dim)';
            const tipParts = [p.title || 'Sans titre'];
            if (item.groupCount !== null) tipParts.push(`${item.groupCount} groupe${item.groupCount > 1 ? 's' : ''}`);
            if (item.sharedTags.length) tipParts.push(`Tags communs : ${item.sharedTags.join(', ')}`);
            return `
              <button type="button" class="pub-modal-ref-card ${active ? 'active' : ''}" data-pub-modal-ref="${escapeHtml(p.id)}" title="${escapeHtml(tipParts.join(' — '))}">
                <span class="pub-modal-ref-thumb" style="${bg}"></span>
                <span style="display:flex; flex-direction:column; min-width:0; flex:1; gap:2px;">
                  <span style="font-size:11px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(p.title || 'Sans titre')}</span>
                  <span class="mono" style="display:flex; align-items:center; gap:6px; font-size:10px; color:var(--text-dim);">
                    <span style="color:${grpClr};">👥 ${grpTxt}</span>
                    ${item.sharedCount > 0 ? `<span style="color:#fbbf24;">🏷 ${item.sharedCount}</span>` : ''}
                  </span>
                </span>
              </button>
            `;
          })
          .join('')
      );
    }
    const chs = state.dataset.channels || [];
    if (!chs.length) {
      return '<div style="font-size:11px; color:var(--text-dim); text-align:center; padding:12px 4px;">Aucun canal créé.</div>';
    }
    const exSet = getCurPhotoExistingGroupIdsSet(state);
    const chTotal = new Map();
    const chIn = new Map();
    for (const g of state.dataset.groups || []) {
      const chIds = getGroupChannelIds(state.dataset, g.id);
      const isIn = curPhotoPools !== null && exSet.has(String(g.id));
      for (const cid of chIds) {
        chTotal.set(cid, (chTotal.get(cid) || 0) + 1);
        if (isIn) chIn.set(cid, (chIn.get(cid) || 0) + 1);
      }
    }
    return chs
      .map((c) => {
        const sel = state.pubSelectedChannelIds.includes(c.id);
        const cnt = chTotal.get(c.id) || 0;
        const inCnt = curPhotoPools !== null ? (chIn.get(c.id) || 0) : null;
        const cntColor =
          inCnt !== null && cnt > 0 && inCnt === cnt
            ? '#34d399'
            : inCnt !== null && inCnt > 0
              ? 'var(--accent-cyan)'
              : 'var(--text-dim)';
        const cntWeight = inCnt !== null && inCnt > 0 ? '700' : '400';
        const cntTxt = inCnt !== null ? `${inCnt}/${cnt}` : `${cnt}`;
        const tip =
          inCnt !== null
            ? `${c.name} — photo présente dans ${inCnt} sur ${cnt} groupe${cnt > 1 ? 's' : ''}`
            : `${c.name} (${cnt} groupe${cnt > 1 ? 's' : ''})`;
        return `
          <button type="button" class="pub-modal-ch-btn ${sel ? 'active' : ''}" data-pub-modal-ch="${escapeHtml(c.id)}" title="${escapeHtml(tip)}">
            <span class="pub-modal-ch-left">
              <span class="channel-pill-dot" style="width:8px; height:8px; background:${escapeHtml(c.color)};"></span>
              <span class="pub-modal-ch-name">${escapeHtml(c.name)}</span>
            </span>
            <span class="mono" style="font-size:10.5px; color:${cntColor}; font-weight:${cntWeight}; flex-shrink:0;">${cntTxt}</span>
          </button>
        `;
      })
      .join('');
  };

  const buildRowsHtml = (list) => {
    if (!list.length) {
      return `<div style="padding:20px; text-align:center; font-size:12px; color:var(--text-dim);">${q ? 'Aucun groupe ne correspond à ce filtre.' : 'Aucun groupe disponible.'}</div>`;
    }
    const tSet = getPubTargetGroupIdsSet(state);
    const exSet = getCurPhotoExistingGroupIdsSet(state);
    const cmpAlpha = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    const primaryList = list.filter((g) => frozenPrimaryIds.has(String(g.id))).sort(cmpAlpha);
    const existingOtherList = list
      .filter((g) => !frozenPrimaryIds.has(String(g.id)) && frozenExistingIds.has(String(g.id)))
      .sort(cmpAlpha);
    const otherList = list
      .filter((g) => !frozenPrimaryIds.has(String(g.id)) && !frozenExistingIds.has(String(g.id)))
      .sort(cmpAlpha);

    const renderRow = (g) => {
      const gid = String(g.id);
      const isChecked = tSet.has(gid);
      const isExisting = exSet.has(gid);
      const isRemoving = isExisting && !isChecked;
      const isAdding = !isExisting && isChecked;
      const rowStateCls = isRemoving
        ? 'is-removing'
        : isExisting && isChecked
          ? 'is-checked is-existing'
          : isChecked
            ? 'is-checked'
            : 'is-unchecked';
      const statusChipHtml = isRemoving
        ? '<span class="badge-chip chip-red" title="Décoché : la photo sera retirée de ce groupe à la validation">🗑 À retirer</span>'
        : isExisting
          ? '<span class="badge-chip chip-green" title="La photo est déjà dans ce groupe (décoche pour la retirer)">✓ Déjà présente</span>'
          : isAdding
            ? '<span class="badge-chip chip-cyan" title="La photo sera ajoutée à ce groupe">＋ À ajouter</span>'
            : '';

      const groupChObjs = getGroupChannelIds(state.dataset, g.id)
        .map((cid) => state.dataset.channels.find((c) => c.id === cid))
        .filter(Boolean);
      const matchedSelected = groupChObjs.filter((c) => state.pubSelectedChannelIds.includes(c.id));
      const chNamesHtml = matchedSelected.length
        ? `<strong style="color:var(--text-main);">${matchedSelected.map((c) => escapeHtml(c.name)).join(' · ')}</strong>`
        : groupChObjs.length
          ? groupChObjs.map((c) => escapeHtml(c.name)).join(' · ')
          : '';
      const metaTail = g.members > 0 ? `${fmtNum(g.members)} membres` : g.poolCount > 0 ? `${fmtNum(g.poolCount)} photos` : '';
      const subMeta = [chNamesHtml, metaTail].filter(Boolean).join(' · ');
      return `
        <label class="pub-check-row ${rowStateCls}">
          <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
            <input type="checkbox" data-pub-grp-chk="${escapeHtml(gid)}" ${isChecked ? 'checked' : ''} style="accent-color:${isExisting ? '#34d399' : 'var(--accent-cyan)'}; cursor:pointer; flex-shrink:0;" />
            ${renderGroupIconHtml(g, 28, escapeHtml)}
            ${
              groupChObjs.length
                ? `<span style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                    ${groupChObjs.map((c) => `<span class="channel-pill-dot" style="width:9px; height:9px; background:${escapeHtml(c.color)};" title="${escapeHtml(c.name)}"></span>`).join('')}
                  </span>`
                : ''
            }
            <div style="min-width:0; flex:1;">
              <div style="font-size:12.5px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(g.name)}</div>
              ${
                subMeta
                  ? `<div style="font-size:11px; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${subMeta}</div>`
                  : ''
              }
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; flex-wrap:wrap; justify-content:flex-end;">
            ${statusChipHtml}
            ${g.moderated ? '<span class="badge-chip chip-amber">Modéré</span>' : ''}
            ${g.limit ? `<span class="mono" style="font-size:11px; padding:2px 6px; border-radius:6px; background:var(--glass-bg); color:var(--text-muted);">${escapeHtml(g.limit)}</span>` : ''}
            <button type="button" class="glass-btn grp-info-btn" data-pub-grp-info="${escapeHtml(gid)}" title="Description &amp; règles du groupe">ⓘ</button>
          </div>
        </label>
      `;
    };

    const parts = [];
    if (primaryList.length) {
      const primaryChecked = primaryList.filter((g) => tSet.has(String(g.id))).length;
      const refPh = state.pubSourceMode === 'photo' && state.pubRefPhotoId ? state.dataset.photos?.[state.pubRefPhotoId] : null;
      const primaryTitle = state.pubSourceMode === 'photo'
        ? `${refPh ? `Photo modèle · ${escapeHtml(refPh.title || 'Sans titre')}` : 'Groupes de la photo modèle'} (${primaryChecked}/${primaryList.length})`
        : `Canaux sélectionnés (${primaryChecked}/${primaryList.length})`;
      parts.push(`<div class="pub-modal-section-head is-primary">${primaryTitle}</div>`);
      parts.push(...primaryList.map(renderRow));
    }
    if (existingOtherList.length) {
      const exChecked = existingOtherList.filter((g) => tSet.has(String(g.id))).length;
      parts.push(`<div class="pub-modal-section-head ${primaryList.length ? 'is-divided' : 'is-primary'}">Déjà publiée dans (${exChecked}/${existingOtherList.length})</div>`);
      parts.push(...existingOtherList.map(renderRow));
    }
    if (otherList.length) {
      const otherChecked = otherList.filter((g) => tSet.has(String(g.id))).length;
      const hasPrev = primaryList.length > 0 || existingOtherList.length > 0;
      const otherTitle = hasPrev
        ? `Autres groupes (${otherChecked}/${otherList.length})`
        : `Tous les groupes (${otherChecked}/${otherList.length})`;
      parts.push(`<div class="pub-modal-section-head ${hasPrev ? 'is-divided' : ''}">${otherTitle}</div>`);
      parts.push(...otherList.map(renderRow));
    }
    return parts.join('');
  };

  card.innerHTML = `
    <div class="modal-header">
      <div class="modal-title-row" style="min-width:0;">
        <h3 class="modal-title" style="font-size:15px;">🚀 Publier la photo</h3>
      </div>
      <button type="button" id="btn-close-pub-log" class="icon-btn" style="width:32px; height:32px; font-size:12px;">✕</button>
    </div>

    <div class="pub-modal-split${showSourceCol ? ' has-channels' : ''}">
      ${renderPubModalPhotoPaneHtml(ctx, curPhoto, existingSet.size)}
      <div class="pub-modal-channels-pane">
        <div class="pub-modal-source-tabs" role="tablist">
          <button type="button" class="pub-modal-source-tab ${!isPhotoMode ? 'active' : ''}" data-pub-modal-mode="channels" title="Sélectionner par canaux (ratio présents/total)">🏷 Canaux</button>
          <button type="button" class="pub-modal-source-tab ${isPhotoMode ? 'active' : ''}" data-pub-modal-mode="photo" title="Copier les groupes d’une autre photo similaire">🖼 Modèle</button>
        </div>
        ${
          isPhotoMode
            ? ctx.renderFilterInput('inp-pub-modal-ref-filter', state.pubRefPhotoQuery || '', 'Filtrer photo modèle…', 'width:100%; flex-shrink:0;', 'padding:5px 8px; font-size:11px;')
            : ''
        }
        <div id="pub-modal-ch-list" class="pub-modal-channels-list">
          ${buildModalSourceListHtml()}
        </div>
      </div>
      <div class="pub-modal-right-pane">
        <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
          ${ctx.renderFilterInput('inp-pub-gm-filter', state.pubGroupsModalQuery, 'Filtrer tous les groupes…', 'flex:1;', 'padding:7px 11px; font-size:12px;')}
          <button type="button" id="btn-pub-gm-toggle-all" class="glass-btn" ${addableFiltered.length === 0 ? 'disabled' : ''} style="padding:7px 11px; font-size:12px; flex-shrink:0;" title="Coche ou décoche uniquement les nouveaux groupes (ne retire pas les groupes où la photo est déjà présente)">${allAddableChecked ? 'Tout décocher' : 'Tout cocher'}</button>
        </div>

        <div id="pub-gm-list" class="pub-modal-list">
          ${buildRowsHtml(filtered)}
        </div>
      </div>
    </div>

    <div class="modal-footer modal-footer-between" style="padding-top:10px; border-top:1px solid var(--glass-border);">
      <span id="pub-gm-sel-summary" class="mono" style="font-size:12px; font-weight:600; color:var(--text-muted);">
        ${escapeHtml(formatPubActionSummary(diff))}
      </span>
      <div class="btn-row">
        ${
          !state.pubRunning && state.pubLog.length && state.pubLog.every((x) => x.status !== 'pending' && x.status !== 'sending')
            ? '<button type="button" id="btn-pub-modal-reopen-log" class="glass-btn" title="Voir le dernier journal de publication">📜 Journal</button>'
            : ''
        }
        <button type="button" id="btn-done-pub-log" class="glass-btn">Fermer</button>
        <button type="button" id="btn-start-pub-log" class="glass-btn glass-btn-primary" ${!diff.totalActions || !curPhoto ? 'disabled' : ''}>
          ${escapeHtml(formatPubActionBtnLabel(diff))}
        </button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  state._onOverlayChange?.();
  const initialListEl = card.querySelector('#pub-gm-list');
  if (initialListEl) initialListEl.scrollTop = 0;

  const refreshDynamic = () => {
    const allG = getPubAllSelectableGroups(state);
    const curDiff = getPubDiff(state);
    const fq = state.pubGroupsModalQuery.trim().toLowerCase();
    const flt = allG.filter((g) => !fq || g.name.toLowerCase().includes(fq));
    const tSet = getPubTargetGroupIdsSet(state);
    const exSet = getCurPhotoExistingGroupIdsSet(state);
    const addableFlt = flt.filter((g) => !exSet.has(String(g.id)));
    const allChk = addableFlt.length > 0 && addableFlt.every((g) => tSet.has(String(g.id)));

    const listEl = card.querySelector('#pub-gm-list');
    const prevModalScroll = listEl ? listEl.scrollTop : 0;
    if (listEl) {
      listEl.innerHTML = buildRowsHtml(flt);
      if (prevModalScroll > 0) listEl.scrollTop = prevModalScroll;
    }
    wireCheckboxes();

    const selSummaryEl = card.querySelector('#pub-gm-sel-summary');
    if (selSummaryEl) {
      selSummaryEl.textContent = formatPubActionSummary(curDiff);
    }
    const tAll = card.querySelector('#btn-pub-gm-toggle-all');
    if (tAll) {
      tAll.textContent = allChk ? 'Tout décocher' : 'Tout cocher';
      tAll.disabled = addableFlt.length === 0;
    }
    const pubBtn = card.querySelector('#btn-start-pub-log');
    if (pubBtn) {
      pubBtn.disabled = !curDiff.totalActions || !curPhoto;
      pubBtn.textContent = formatPubActionBtnLabel(curDiff);
    }
  };

  const wireCheckboxes = () => {
    card.querySelectorAll('[data-pub-grp-chk]').forEach((inp) => {
      inp.onchange = () => {
        const gid = String(inp.dataset.pubGrpChk);
        const sourceIds = new Set(getPubAllChannelGroups(state).map((g) => String(g.id)));
        const exIds = getCurPhotoExistingGroupIdsSet(state);
        const isAutoSelected = sourceIds.has(gid) || exIds.has(gid);
        if (inp.checked) {
          state.pubExcludedGroupIds = (state.pubExcludedGroupIds || []).filter((id) => String(id) !== gid);
          if (!isAutoSelected && !(state.pubManualGroupIds || []).map(String).includes(gid)) {
            state.pubManualGroupIds = [...(state.pubManualGroupIds || []), gid];
          }
        } else {
          state.pubManualGroupIds = (state.pubManualGroupIds || []).filter((id) => String(id) !== gid);
          if (isAutoSelected && !(state.pubExcludedGroupIds || []).map(String).includes(gid)) {
            state.pubExcludedGroupIds = [...(state.pubExcludedGroupIds || []), gid];
          }
        }
        refreshDynamic();
        if (state.view === 'publish') ctx.renderAll();
      };
    });
    card.querySelectorAll('[data-pub-grp-info]').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openGroupInfoModal(ctx, btn.dataset.pubGrpInfo);
      };
    });
  };
  const refreshSourceList = () => {
    const chListEl = card.querySelector('#pub-modal-ch-list');
    if (!chListEl) return;
    const prevChScroll = chListEl.scrollTop;
    chListEl.innerHTML = buildModalSourceListHtml();
    if (prevChScroll > 0) chListEl.scrollTop = prevChScroll;
    wireModalSourceItems();
  };
  state._refreshPubModalSourceList = refreshSourceList;

  const wireModalSourceItems = () => {
    card.querySelectorAll('[data-pub-modal-ch]').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const cid = btn.dataset.pubModalCh;
        const chGroupIds = new Set(
          state.dataset.groups
            .filter((g) => getGroupChannelIds(state.dataset, g.id).includes(cid))
            .map((g) => String(g.id))
        );
        if (state.pubSelectedChannelIds.includes(cid)) {
          state.pubSelectedChannelIds = state.pubSelectedChannelIds.filter((x) => x !== cid);
          state.pubManualGroupIds = (state.pubManualGroupIds || []).filter((id) => !chGroupIds.has(String(id)));
        } else {
          state.pubSelectedChannelIds = [...state.pubSelectedChannelIds, cid];
          state.pubExcludedGroupIds = (state.pubExcludedGroupIds || []).filter((id) => !chGroupIds.has(String(id)));
        }
        const nextPrimaryIds = getPubAllChannelGroups(state).map((g) => String(g.id));
        const validIds = new Set(nextPrimaryIds);
        const exIds = getCurPhotoExistingGroupIdsSet(state);
        state.pubExcludedGroupIds = (state.pubExcludedGroupIds || []).filter((id) => validIds.has(String(id)) || exIds.has(String(id)));
        state.pubModalInitialPrimaryIds = nextPrimaryIds;
        frozenPrimaryIds = new Set(nextPrimaryIds);

        refreshSourceList();
        refreshDynamic();
        if (state.view === 'publish') ctx.renderAll();
      };
    });
    card.querySelectorAll('[data-pub-modal-ref]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const refId = String(btn.dataset.pubModalRef || '');
        if (!refId) return;
        if (state.pubRefPhotoId && String(state.pubRefPhotoId) === refId) {
          state.pubRefPhotoId = null;
          state.pubRefPhotoError = '';
          state.pubExcludedGroupIds = [];
          state.pubManualGroupIds = [];
          state.pubModalInitialPrimaryIds = [];
          frozenPrimaryIds = new Set();
          refreshSourceList();
          refreshDynamic();
          return;
        }
        state.pubRefPhotoId = refId;
        state.pubRefPhotoError = '';
        state.pubExcludedGroupIds = [];
        state.pubManualGroupIds = [];
        const cached = getPhotoCachedPools(state, refId);
        if (cached) {
          state.photoPoolsCache[refId] = cached;
        } else if (!state.dataset?.isDemo) {
          const apiKey = (state.settings.apiKey || state.sharedApiKey || '').trim();
          if (!apiKey) {
            state.pubRefPhotoError = 'Clé API Flickr manquante pour lire les groupes de cette photo.';
          } else {
            state.pubRefPhotoLoading = true;
            refreshSourceList();
            try {
              const pools = await fetchPhotoGroups(apiKey, refId, state.dataset.groups);
              state.photoPoolsCache[refId] = pools;
              state.dataset.photoPools[refId] = pools;
              await ctx.persistDataset?.();
              if (!pools.length) {
                ctx.showToast?.('Cette photo modèle n’est publiée dans aucun groupe.');
              }
            } catch (err) {
              state.pubRefPhotoError = `Erreur : ${err?.message || 'impossible de lire les groupes de cette photo.'}`;
              ctx.showToast?.(state.pubRefPhotoError);
            } finally {
              state.pubRefPhotoLoading = false;
            }
          }
        }
        if (!state.pubLogModalOpen || state.pubLogPhase !== 'ready') return;
        const nextPrimaryIds = getPubAllChannelGroups(state).map((g) => String(g.id));
        state.pubModalInitialPrimaryIds = nextPrimaryIds;
        frozenPrimaryIds = new Set(nextPrimaryIds);
        refreshSourceList();
        refreshDynamic();
      };
    });
  };
  wireCheckboxes();
  wireModalSourceItems();

  card.querySelectorAll('[data-pub-modal-mode]').forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const nextMode = btn.dataset.pubModalMode === 'photo' ? 'photo' : 'channels';
      if (state.pubSourceMode === nextMode) return;
      state.pubSourceMode = nextMode;
      state.pubExcludedGroupIds = [];
      state.pubManualGroupIds = [];
      state.pubRefPhotoError = '';
      state.pubModalInitialPrimaryIds = getPubAllChannelGroups(state).map((g) => String(g.id));
      renderPubSelectionInsideModal(ctx, modal, card);
      if (nextMode === 'photo' && curPhoto) {
        preloadReferencePhotoPools(ctx, curPhoto);
      }
    };
  });

  const inpModalRef = card.querySelector('#inp-pub-modal-ref-filter');
  if (inpModalRef) {
    inpModalRef.oninput = (e) => {
      state.pubRefPhotoQuery = e.target.value;
      const clrBtn = card.querySelector('[data-clear-input="inp-pub-modal-ref-filter"]');
      if (clrBtn) clrBtn.classList.toggle('hidden', !e.target.value.length);
      refreshSourceList();
    };
  }
  const refClr = card.querySelector('[data-clear-input="inp-pub-modal-ref-filter"]');
  if (refClr && inpModalRef) {
    refClr.onclick = (e) => {
      e.stopPropagation();
      inpModalRef.value = '';
      state.pubRefPhotoQuery = '';
      refClr.classList.add('hidden');
      refreshSourceList();
      inpModalRef.focus();
    };
  }

  const btnReopenLog = card.querySelector('#btn-pub-modal-reopen-log');
  if (btnReopenLog) {
    btnReopenLog.onclick = () => {
      state.pubLogPhase = 'done';
      renderPubLogModal(ctx);
    };
  }

  card.querySelector('#btn-close-pub-log').onclick = () => closePubLogModal(state);
  card.querySelector('#btn-done-pub-log').onclick = () => closePubLogModal(state);
  const btnZoomPubPhoto = card.querySelector('#btn-pub-modal-zoom-photo');
  if (btnZoomPubPhoto && curPhoto && ctx.openPhotoModal) {
    btnZoomPubPhoto.onclick = (e) => {
      e.stopPropagation();
      ctx.openPhotoModal(curPhoto.id);
    };
  }
  card.querySelector('#inp-pub-gm-filter').oninput = (e) => {
    state.pubGroupsModalQuery = e.target.value;
    const clrBtn = card.querySelector('[data-clear-input="inp-pub-gm-filter"]');
    if (clrBtn) clrBtn.classList.toggle('hidden', !e.target.value.length);
    refreshDynamic();
  };
  const gmClr = card.querySelector('[data-clear-input="inp-pub-gm-filter"]');
  if (gmClr) {
    gmClr.onclick = (e) => {
      e.stopPropagation();
      const inp = card.querySelector('#inp-pub-gm-filter');
      if (!inp) return;
      inp.value = '';
      state.pubGroupsModalQuery = '';
      gmClr.classList.add('hidden');
      refreshDynamic();
      inp.focus();
    };
  }
  card.querySelector('#btn-pub-gm-toggle-all').onclick = () => {
    const allG = getPubAllSelectableGroups(state);
    const fq = state.pubGroupsModalQuery.trim().toLowerCase();
    const flt = allG.filter((g) => !fq || g.name.toLowerCase().includes(fq));
    const exIds = getCurPhotoExistingGroupIdsSet(state);
    const addableFlt = flt.filter((g) => !exIds.has(String(g.id)));
    if (!addableFlt.length) return;
    const tSet = getPubTargetGroupIdsSet(state);
    const sourceIds = new Set(getPubAllChannelGroups(state).map((g) => String(g.id)));
    const ex = new Set((state.pubExcludedGroupIds || []).map(String));
    const man = new Set((state.pubManualGroupIds || []).map(String));
    const allChk = addableFlt.every((g) => tSet.has(String(g.id)));
    if (allChk) {
      addableFlt.forEach((g) => {
        const gid = String(g.id);
        man.delete(gid);
        if (sourceIds.has(gid)) ex.add(gid);
      });
    } else {
      addableFlt.forEach((g) => {
        const gid = String(g.id);
        ex.delete(gid);
        if (!sourceIds.has(gid)) man.add(gid);
      });
    }
    state.pubExcludedGroupIds = Array.from(ex);
    state.pubManualGroupIds = Array.from(man);
    refreshDynamic();
    if (state.view === 'publish') ctx.renderAll();
  };
  card.querySelector('#btn-start-pub-log').onclick = () => runPublishFromLogModal(ctx);
}

export function renderPubLogModal(ctx, scrollToIdx = -1) {
  const { state, escapeHtml } = ctx;
  const modal = document.getElementById('pub-log-modal');
  const card = document.getElementById('pub-log-modal-card');
  if (!modal || !card) return;
  if (!state.pubLogModalOpen) {
    modal.classList.add('hidden');
    return;
  }

  // Phase 1: Group selection & verification before sending
  if (state.pubLogPhase === 'ready' && !state.pubRunning) {
    renderPubSelectionInsideModal(ctx, modal, card);
    return;
  }

  // Phase 2: Sequential send & live log inside the same modal
  const total = state.pubLog.length;
  const doneCount = state.pubLog.filter((x) => x.status !== 'pending' && x.status !== 'sending').length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const curPhoto = state.dataset.photos?.[state.pubPhotoId] || null;
  const badgeCls = state.pubRunning ? 'chip-cyan' : 'chip-green';
  const badgeText = state.pubRunning ? `${doneCount} / ${total}` : `✓ ${doneCount} / ${total}`;

  const existingCnt = getCurPhotoExistingGroupIdsSet(state).size;
  card.innerHTML = `
    <div class="modal-header">
      <div class="modal-title-row" style="min-width:0;">
        <h3 class="modal-title" style="font-size:15px;">🚀 Journal de publication</h3>
        <span id="pub-log-badge" class="badge-chip ${badgeCls} mono">${badgeText}</span>
      </div>
      <button type="button" id="btn-close-pub-log" class="icon-btn" style="width:32px; height:32px; font-size:12px;">✕</button>
    </div>

    <div class="pub-modal-split">
      ${renderPubModalPhotoPaneHtml(ctx, curPhoto, existingCnt)}
      <div class="pub-modal-right-pane">
        <div style="display:flex; flex-direction:column; gap:6px; flex-shrink:0;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px;">
            <span style="color:var(--text-dim);">Progression de la diffusion</span>
            <span id="pub-log-pct" class="mono" style="font-size:11.5px; color:var(--text-muted);">${pct}%</span>
          </div>
          <div class="progress-track">
            <div id="pub-log-bar" class="progress-fill" style="width:${pct}%; background:linear-gradient(90deg, #38bdf8, #34d399);"></div>
          </div>
        </div>

        <div class="pub-modal-list">
          ${state.pubLog
            .map((item, idx) => {
              const isDone = item.status !== 'pending' && item.status !== 'sending';
              const sp = getPubLogIconSpec(item.status);
              const cCls = getPubLogChipCls(item.status);
              const grpObj = state.dataset.groups.find((g) => g.id === item.id) || item;
              return `
                <div id="pub-log-row-${idx}" class="pub-log-row is-${item.status}">
                  <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
                    <span id="pub-log-ico-${idx}" class="${sp.cls}" style="${sp.style}">${sp.text}</span>
                    ${renderGroupIconHtml(grpObj, 26, escapeHtml)}
                    <span id="pub-log-name-${idx}" style="font-size:12.5px; font-weight:${isDone ? 700 : 500}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.name)}</span>
                  </div>
                  <span id="pub-log-chip-${idx}" class="badge-chip ${cCls}" ${cCls ? '' : 'style="background:var(--glass-bg); color:var(--text-dim);"'}>${escapeHtml(item.detail)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>

    <div class="modal-footer modal-footer-between" style="padding-top:10px; border-top:1px solid var(--glass-border);">
      <div id="pub-log-footer-status" class="btn-row" style="font-size:11.5px;">
        ${buildPubLogFooterHtml(state)}
      </div>
      <div class="btn-row">
        <button type="button" id="btn-done-pub-log" class="glass-btn glass-btn-primary">Fermer</button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  state._onOverlayChange?.();

  card.querySelector('#btn-close-pub-log').onclick = () => closePubLogModal(state);
  card.querySelector('#btn-done-pub-log').onclick = () => closePubLogModal(state);
  const btnZoomLogPhoto = card.querySelector('#btn-pub-modal-zoom-photo');
  if (btnZoomLogPhoto && curPhoto && ctx.openPhotoModal) {
    btnZoomLogPhoto.onclick = (e) => {
      e.stopPropagation();
      ctx.openPhotoModal(curPhoto.id);
    };
  }

  if (scrollToIdx >= 0) {
    const row = document.getElementById(`pub-log-row-${scrollToIdx}`);
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

export async function openPublishLogReady(ctx) {
  const { state, showToast } = ctx;
  if (state.pubRunning) {
    state.pubLogModalOpen = true;
    renderPubLogModal(ctx);
    return;
  }
  if (state.pubPhotoId && getPhotoCachedPools(state, state.pubPhotoId) === null && !state.dataset?.isDemo) {
    await ensureSelectedPhotoPoolsLoaded(ctx, state.pubPhotoId);
  }
  const allGroups = getPubAllSelectableGroups(state);
  if (!allGroups.length) {
    showToast('Aucun groupe Flickr synchronisé. Synchronise tes groupes dans « Groupes & Canaux ».');
    return;
  }
  state.pubModalInitialPrimaryIds = getPubAllChannelGroups(state).map((g) => String(g.id));
  state.pubModalInitialExistingIds = Array.from(getCurPhotoExistingGroupIdsSet(state));
  state.pubLogPhase = 'ready';
  state.pubGroupsModalQuery = '';
  state.pubLogModalOpen = true;
  renderPubLogModal(ctx);
}

export async function runPublishFromLogModal(ctx) {
  const { state, showToast, renderAll } = ctx;
  if (state.pubRunning) return;
  const diff = getPubDiff(state);
  const queue = [
    ...diff.toAdd.map((g) => ({ ...g, op: 'add' })),
    ...diff.toRemove.map((g) => ({ ...g, op: 'remove' }))
  ];
  if (!queue.length) {
    showToast('Aucune modification à appliquer (ajoute ou retire au moins un groupe).');
    return;
  }

  state.pubRunning = true;
  state.pubLogPhase = 'running';
  state.pubLog = queue.map((g, i) => ({
    id: String(g.id),
    name: g.name,
    iconserver: g.iconserver || '0',
    iconfarm: g.iconfarm || 0,
    moderated: Boolean(g.moderated),
    op: g.op,
    status: i === 0 ? 'sending' : 'pending',
    detail: i === 0 ? (g.op === 'remove' ? 'Retrait en cours…' : 'Envoi en cours…') : 'En attente'
  }));
  renderPubLogModal(ctx, 0);
  renderAll();

  const gasRelayUrl = (state.settings.followersRelayUrl || '').trim();
  const useGasRelay = Boolean(gasRelayUrl && state.relayOAuthStatus?.oauthConnected);
  const proxyUrl = useGasRelay ? gasRelayUrl : (state.settings.publishProxyUrl || '').trim();
  const total = state.pubLog.length;

  for (let idx = 0; idx < total; idx++) {
    const item = state.pubLog[idx];
    const isRemove = item.op === 'remove';
    let status = isRemove ? 'removed' : 'ok';
    let detail = isRemove ? 'Retirée ✓' : 'Publiée ✓';

    if (proxyUrl && !state.dataset?.isDemo) {
      try {
        const res = useGasRelay
          ? await fetch(proxyUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: isRemove ? 'remove_from_group' : 'publish',
                sessionToken: (state.settings.oauthSessionToken || '').trim(),
                photo_id: state.pubPhotoId,
                group_id: item.id
              }),
              redirect: 'follow',
              credentials: 'omit'
            })
          : await fetch(proxyUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: isRemove ? 'remove_from_group' : 'publish', photoId: state.pubPhotoId, groupId: item.id })
            });
        const data = await res.json().catch(() => ({}));
        if (isRemove) {
          if (res.ok && data.ok) {
            status = 'removed';
            detail = 'Retirée ✓';
          } else if (String(data.code) === '2' || /not in pool/i.test(data.error || data.message || '')) {
            status = 'dup';
            detail = 'Déjà absente';
          } else {
            status = 'warn';
            detail = data.error || data.message || `Erreur (${res.status})`;
          }
        } else if (res.ok && data.ok) {
          status = data.pending ? 'mod' : 'ok';
          detail = data.pending ? 'En attente modération ⏳' : 'Publiée ✓';
        } else if (String(data.code) === '3' || /already in pool/i.test(data.error || data.message || '')) {
          status = 'dup';
          detail = 'Déjà présente';
        } else if (String(data.code) === '6' || /pending/i.test(data.error || data.message || '')) {
          status = 'mod';
          detail = 'En attente modération ⏳';
        } else {
          status = 'warn';
          detail = data.error || data.message || `Erreur (${res.status})`;
        }
      } catch {
        status = 'warn';
        detail = 'Service Flickr momentanément injoignable';
      }
    } else {
      await new Promise((r) => setTimeout(r, 520));
      if (isRemove) {
        status = 'removed';
        detail = 'Retirée ✓';
      } else if (item.moderated) {
        status = 'mod';
        detail = 'En attente modération ⏳';
      } else if (idx === 1 && total >= 3) {
        status = 'dup';
        detail = 'Déjà présente';
      } else if (idx === 4) {
        status = 'warn';
        detail = 'Limite quotidienne';
      }
    }

    state.pubLog[idx] = { ...item, status, detail };
    const changed = [idx];
    if (idx + 1 < total) {
      const nextOp = state.pubLog[idx + 1].op;
      state.pubLog[idx + 1] = {
        ...state.pubLog[idx + 1],
        status: 'sending',
        detail: nextOp === 'remove' ? 'Retrait en cours…' : 'Envoi en cours…'
      };
      changed.push(idx + 1);
    }
    updatePubLogModalInPlace(state, changed, idx);
    if (proxyUrl && !state.dataset?.isDemo && idx + 1 < total) {
      await new Promise((r) => setTimeout(r, 950));
    }
  }

  // Update cached pools for this photo (add confirmed publications, remove confirmed deletions)
  if (state.pubPhotoId) {
    const addedItems = state.pubLog.filter((x) => x.op === 'add' && (x.status === 'ok' || x.status === 'dup'));
    const removedItems = state.pubLog.filter((x) => x.op === 'remove' && (x.status === 'removed' || x.status === 'dup'));
    if (addedItems.length || removedItems.length) {
      const prevPools = getPhotoCachedPools(state, state.pubPhotoId) || [];
      const merged = new Map(prevPools.map((g) => [String(g.id), g]));
      const nowSec = Math.floor(Date.now() / 1000);
      for (const it of addedItems) {
        const gidKey = String(it.id);
        const wasAlready = merged.has(gidKey);
        if (!wasAlready) {
          const known = state.dataset.groups.find((g) => String(g.id) === gidKey);
          merged.set(gidKey, known || { id: it.id, name: it.name, iconserver: it.iconserver || '0', iconfarm: it.iconfarm || 0 });
        }
        const prevSt = state.dataset.groupUserStats[it.id];
        if (prevSt && prevSt.count !== null && prevSt.count !== undefined) {
          state.dataset.groupUserStats[it.id] = {
            ...prevSt,
            count: wasAlready ? Number(prevSt.count) : Number(prevSt.count) + 1,
            lastPostedAt: Math.max(Number(prevSt.lastPostedAt || 0), nowSec),
            fetchedAt: Date.now()
          };
        }
      }
      for (const it of removedItems) {
        const gidKey = String(it.id);
        const wasIn = merged.has(gidKey);
        merged.delete(gidKey);
        const prevSt = state.dataset.groupUserStats[it.id];
        if (wasIn && prevSt && prevSt.count !== null && prevSt.count !== undefined) {
          const nextCnt = Math.max(0, Number(prevSt.count) - 1);
          state.dataset.groupUserStats[it.id] = {
            ...prevSt,
            count: nextCnt,
            lastPostedAt: nextCnt === 0 ? 0 : Number(prevSt.lastPostedAt || 0),
            fetchedAt: Date.now()
          };
        }
      }
      const nextPools = Array.from(merged.values());
      state.photoPoolsCache[state.pubPhotoId] = nextPools;
      state.dataset.photoPools[state.pubPhotoId] = nextPools;
      state.pubExcludedGroupIds = [];
      state.pubManualGroupIds = [];
      state.pubModalInitialExistingIds = nextPools.map((g) => String(g.id));
      await ctx.persistDataset?.();
    }
  }

  state.pubRunning = false;
  state.pubLogPhase = 'done';
  const okCnt = state.pubLog.filter((x) => x.status === 'ok' || x.status === 'mod').length;
  const rmCnt = state.pubLog.filter((x) => x.status === 'removed').length;
  if (okCnt && rmCnt) {
    showToast(`Terminé : ${okCnt} publié${okCnt > 1 ? 's' : ''}, ${rmCnt} retiré${rmCnt > 1 ? 's' : ''} !`);
  } else if (rmCnt) {
    showToast(`Photo retirée de ${rmCnt} groupe${rmCnt > 1 ? 's' : ''} !`);
  } else {
    showToast(`Publication terminée sur ${total} groupe${total > 1 ? 's' : ''} !`);
  }
  updatePubLogModalInPlace(state, []);
  renderAll();
}

export const launchBulkPublish = openPublishLogReady;

/* ---------- Event Wiring for Groups & Publish Views ---------- */
export function wirePublicationEvents(ctx) {
  const { state, persistDataset, renderAll, setView, showToast } = ctx;
  ensurePublicationData(state.dataset);

  // Groups & Channels view events
  const btnNewCh = document.getElementById('btn-toggle-new-channel');
  if (btnNewCh) {
    btnNewCh.onclick = () => {
      state.showNewChannelForm = !state.showNewChannelForm;
      renderAll();
      if (state.showNewChannelForm) document.getElementById('inp-new-channel')?.focus();
    };
  }

  const createChannel = async () => {
    const inp = document.getElementById('inp-new-channel');
    const name = (inp?.value || '').trim();
    if (!name) return;
    const color = CHANNEL_SWATCHES[state.dataset.channels.length % CHANNEL_SWATCHES.length];
    const id = `ch_${Date.now()}`;
    state.dataset.channels.push({ id, name, color });
    state.showNewChannelForm = false;
    state.groupFilter = id;
    await persistDataset();
    showToast(`Canal « ${name} » créé.`);
    renderAll();
  };

  const btnCreateCh = document.getElementById('btn-create-channel');
  if (btnCreateCh) btnCreateCh.onclick = createChannel;
  const inpNewCh = document.getElementById('inp-new-channel');
  if (inpNewCh) {
    inpNewCh.onkeydown = (e) => {
      if (e.key === 'Enter') createChannel();
    };
  }

  document.querySelectorAll('[data-gfilter]').forEach((el) => {
    el.onclick = () => {
      state.groupFilter = el.dataset.gfilter;
      state.selectedGroupIds = [];
      state.openBulkDd = false;
      state.showBulkNewChannelForm = false;
      state.bulkNewChannelName = '';
      closeGroupChannelsPopover(state);
      renderAll();
    };
  });

  // Channel drag-and-drop reordering (desktop HTML5 DnD + mobile touch drag on handle)
  const channelDragItems = Array.from(document.querySelectorAll('.channel-item[data-channel-drag]'));
  if (channelDragItems.length > 1) {
    let draggedChId = null;
    let touchTargetChId = null;
    let touchInsertAfter = false;

    const clearDropIndicators = () => {
      channelDragItems.forEach((node) => {
        node.classList.remove('is-drop-before', 'is-drop-after', 'is-dragging');
      });
    };

    const commitChannelReorder = async (fromId, toId, insertAfter) => {
      if (!fromId || !toId || fromId === toId) return;
      const list = state.dataset.channels || [];
      const fromIdx = list.findIndex((c) => c.id === fromId);
      const toIdx = list.findIndex((c) => c.id === toId);
      if (fromIdx < 0 || toIdx < 0) return;
      const [moved] = list.splice(fromIdx, 1);
      const nextToIdx = list.findIndex((c) => c.id === toId);
      if (nextToIdx < 0) {
        list.push(moved);
      } else {
        list.splice(insertAfter ? nextToIdx + 1 : nextToIdx, 0, moved);
      }
      state.dataset.channels = list;
      await persistDataset();
      renderAll();
    };

    channelDragItems.forEach((item) => {
      const cid = item.dataset.channelDrag;

      item.ondragstart = (e) => {
        if (e.target && e.target.closest('button')) {
          e.preventDefault();
          return;
        }
        draggedChId = cid;
        closeChannelColorPopover(state);
        closeGroupChannelsPopover(state);
        item.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', cid); } catch { /* ignore */ }
        }
      };

      item.ondragover = (e) => {
        if (!draggedChId || draggedChId === cid) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const rect = item.getBoundingClientRect();
        const after = e.clientY >= rect.top + rect.height / 2;
        channelDragItems.forEach((node) => {
          if (node !== item) node.classList.remove('is-drop-before', 'is-drop-after');
        });
        item.classList.toggle('is-drop-before', !after);
        item.classList.toggle('is-drop-after', after);
      };

      item.ondragleave = (e) => {
        if (e.relatedTarget && item.contains(e.relatedTarget)) return;
        item.classList.remove('is-drop-before', 'is-drop-after');
      };

      item.ondrop = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const fromId = draggedChId;
        const rect = item.getBoundingClientRect();
        const after = e.clientY >= rect.top + rect.height / 2;
        draggedChId = null;
        clearDropIndicators();
        if (fromId && fromId !== cid) {
          await commitChannelReorder(fromId, cid, after);
        }
      };

      item.ondragend = () => {
        draggedChId = null;
        clearDropIndicators();
      };

      const handle = item.querySelector('[data-channel-handle]');
      if (handle) {
        handle.onclick = (e) => e.stopPropagation();
        handle.ontouchstart = (e) => {
          if (!e.touches || e.touches.length !== 1) return;
          e.preventDefault();
          e.stopPropagation();
          draggedChId = cid;
          touchTargetChId = null;
          touchInsertAfter = false;
          closeChannelColorPopover(state);
          closeGroupChannelsPopover(state);
          item.classList.add('is-dragging');
        };
        handle.ontouchmove = (e) => {
          if (!draggedChId || !e.touches || e.touches.length !== 1) return;
          e.preventDefault();
          const t = e.touches[0];
          const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('.channel-item[data-channel-drag]');
          channelDragItems.forEach((node) => node.classList.remove('is-drop-before', 'is-drop-after'));
          if (hit && hit.dataset.channelDrag && hit.dataset.channelDrag !== draggedChId) {
            const rect = hit.getBoundingClientRect();
            touchTargetChId = hit.dataset.channelDrag;
            touchInsertAfter = t.clientY >= rect.top + rect.height / 2;
            hit.classList.toggle('is-drop-before', !touchInsertAfter);
            hit.classList.toggle('is-drop-after', touchInsertAfter);
          } else {
            touchTargetChId = null;
          }
        };
        const finishTouchDrag = async () => {
          const fromId = draggedChId;
          const toId = touchTargetChId;
          const after = touchInsertAfter;
          draggedChId = null;
          touchTargetChId = null;
          clearDropIndicators();
          if (fromId && toId && fromId !== toId) {
            await commitChannelReorder(fromId, toId, after);
          }
        };
        handle.ontouchend = finishTouchDrag;
        handle.ontouchcancel = () => {
          draggedChId = null;
          touchTargetChId = null;
          clearDropIndicators();
        };
      }
    });
  }

  document.querySelectorAll('[data-edit-channel]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      closeGroupChannelsPopover(state);
      const cid = el.dataset.editChannel;
      if (state.openChannelColorId === cid) {
        closeChannelColorPopover(state);
        return;
      }
      const ch = state.dataset.channels.find((c) => c.id === cid);
      if (!ch) return;
      const rgb = hexToRgb(ch.color);
      state.openChannelColorId = cid;
      state.draftChannelName = ch.name;
      state.rgbR = rgb.r;
      state.rgbG = rgb.g;
      state.rgbB = rgb.b;
      state.colorAnchorRect = el.getBoundingClientRect();
      renderChannelColorPopover(ctx);
    };
  });

  document.querySelectorAll('[data-del-channel]').forEach((el) => {
    el.onclick = async (e) => {
      e.stopPropagation();
      const cid = el.dataset.delChannel;
      const ch = state.dataset.channels.find((c) => c.id === cid);
      if (!ch) return;
      state.dataset.channels = state.dataset.channels.filter((c) => c.id !== cid);
      for (const gid of Object.keys(state.dataset.groupChannelMap)) {
        state.dataset.groupChannelMap[gid] = (state.dataset.groupChannelMap[gid] || []).filter((x) => x !== cid);
      }
      state.pubSelectedChannelIds = state.pubSelectedChannelIds.filter((x) => x !== cid);
      if (state.groupFilter === cid) state.groupFilter = 'all';
      if (state.openChannelColorId === cid) closeChannelColorPopover(state);
      await persistDataset();
      showToast(`Canal « ${ch.name} » supprimé.`);
      renderAll();
    };
  });

  const inpChSearch = document.getElementById('inp-channel-search');
  if (inpChSearch) {
    const chItems = Array.from(document.querySelectorAll('[data-ch-item]')).map((el) => ({
      el,
      name: el.dataset.chName || ''
    }));
    const chClearBtn = document.querySelector('[data-clear-input="inp-channel-search"]');
    const chEmptyEl = document.getElementById('ch-search-empty');
    const applyChannelFilter = () => {
      const q = state.channelQuery.trim().toLowerCase();
      let visible = 0;
      for (let i = 0; i < chItems.length; i++) {
        const item = chItems[i];
        const match = !q || item.name.includes(q);
        if (item.el.hidden !== !match) item.el.hidden = !match;
        if (match) visible++;
      }
      if (chEmptyEl) chEmptyEl.hidden = visible > 0;
    };
    inpChSearch.oninput = (e) => {
      const val = e.target.value;
      state.channelQuery = val;
      if (chClearBtn) chClearBtn.classList.toggle('hidden', !val.length);
      applyChannelFilter();
    };
  }

  const inpGrpSearch = document.getElementById('inp-group-search');
  if (inpGrpSearch) {
    const grpItems = Array.from(document.querySelectorAll('[data-grp-item]')).map((el) => ({
      el,
      id: el.dataset.grpId || '',
      name: el.dataset.grpName || ''
    }));
    const grpClearBtn = document.querySelector('[data-clear-input="inp-group-search"]');
    const grpTitleEl = document.getElementById('grp-active-title');
    const grpEmptyEl = document.getElementById('grp-search-empty');
    const grpChkAll = document.getElementById('chk-select-all-groups');
    let grpFilterTimer = null;

    const applyGroupFilter = () => {
      const q = state.groupQuery.trim().toLowerCase();
      const selSet = new Set(state.selectedGroupIds);
      let visible = 0;
      let allVisChecked = true;
      for (let i = 0; i < grpItems.length; i++) {
        const item = grpItems[i];
        const match = !q || item.name.includes(q);
        if (item.el.hidden !== !match) item.el.hidden = !match;
        if (match) {
          visible++;
          if (allVisChecked && !selSet.has(item.id)) allVisChecked = false;
        }
      }
      if (grpTitleEl) {
        const prefix = grpTitleEl.dataset.titlePrefix || 'Tous les groupes';
        grpTitleEl.textContent = `${prefix} (${visible})`;
      }
      if (grpChkAll) {
        grpChkAll.checked = visible > 0 && allVisChecked;
      }
      if (grpEmptyEl) {
        grpEmptyEl.hidden = visible > 0;
      }
    };

    inpGrpSearch.oninput = (e) => {
      const val = e.target.value;
      state.groupQuery = val;
      if (grpClearBtn) grpClearBtn.classList.toggle('hidden', !val.length);
      if (grpFilterTimer) {
        clearTimeout(grpFilterTimer);
        grpFilterTimer = null;
      }
      if (!val.length) {
        applyGroupFilter();
      } else {
        grpFilterTimer = setTimeout(() => {
          grpFilterTimer = null;
          applyGroupFilter();
        }, 45);
      }
    };
  }

  const syncBulkSelectionUi = () => {
    const selSet = new Set(state.selectedGroupIds);
    const n = selSet.size;
    const dockWrap = document.getElementById('bulk-floating-dock-wrap');
    const dockEl = document.getElementById('bulk-floating-dock');
    const cntEl = document.getElementById('bulk-selected-count');
    if (cntEl) {
      cntEl.innerHTML = `<strong>${n}</strong>&nbsp;groupe${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''}`;
    }
    const wasVis = Boolean(state._bulkDockVisible);
    const nowVis = n > 0;
    state._bulkDockVisible = nowVis;
    if (dockWrap) {
      if (nowVis) {
        dockWrap.hidden = false;
        if (!wasVis && dockEl) {
          dockEl.classList.remove('is-entering');
          void dockEl.offsetWidth;
          dockEl.classList.add('is-entering');
        }
      } else {
        dockWrap.hidden = true;
        if (dockEl) dockEl.classList.remove('is-entering');
        if (state.openBulkDd || state.showBulkNewChannelForm) {
          state.openBulkDd = false;
          state.showBulkNewChannelForm = false;
          state.bulkNewChannelName = '';
          renderAll();
          return;
        }
      }
    }
    const chkAllEl = document.getElementById('chk-select-all-groups');
    if (chkAllEl) {
      const visChks = document.querySelectorAll('[data-grp-item]:not([hidden]) [data-grp-chk]');
      let allVis = visChks.length > 0;
      for (let i = 0; i < visChks.length; i++) {
        if (!selSet.has(visChks[i].dataset.grpChk)) { allVis = false; break; }
      }
      chkAllEl.checked = allVis;
    }
  };

  const chkAll = document.getElementById('chk-select-all-groups');
  if (chkAll) {
    chkAll.onchange = () => {
      const visChks = Array.from(document.querySelectorAll('[data-grp-item]:not([hidden]) [data-grp-chk]'));
      const visibleIds = visChks.map((el) => el.dataset.grpChk);
      if (chkAll.checked) {
        state.selectedGroupIds = Array.from(new Set([...state.selectedGroupIds, ...visibleIds]));
      } else {
        const rem = new Set(visibleIds);
        state.selectedGroupIds = state.selectedGroupIds.filter((id) => !rem.has(id));
      }
      visChks.forEach((chk) => {
        chk.checked = chkAll.checked;
        chk.closest('[data-grp-item]')?.classList.toggle('is-selected', chkAll.checked);
      });
      syncBulkSelectionUi();
    };
  }

  document.querySelectorAll('[data-grp-chk]').forEach((el) => {
    el.onchange = () => {
      const gid = el.dataset.grpChk;
      if (el.checked) {
        if (!state.selectedGroupIds.includes(gid)) state.selectedGroupIds.push(gid);
      } else {
        state.selectedGroupIds = state.selectedGroupIds.filter((id) => id !== gid);
      }
      el.closest('[data-grp-item]')?.classList.toggle('is-selected', el.checked);
      syncBulkSelectionUi();
    };
  });

  const createChannelAndAssignSelected = async (rawName) => {
    const name = String(rawName || '').trim();
    if (!name) {
      showToast('Saisis un nom pour le nouveau canal.');
      return;
    }
    const existing = state.dataset.channels.find(
      (c) => c.name.trim().toLowerCase() === name.toLowerCase()
    );
    let targetChannel = existing;
    let created = false;
    if (!targetChannel) {
      const color = CHANNEL_SWATCHES[state.dataset.channels.length % CHANNEL_SWATCHES.length];
      targetChannel = { id: `ch_${Date.now()}`, name, color };
      state.dataset.channels.push(targetChannel);
      created = true;
    }
    const n = state.selectedGroupIds.length;
    for (const gid of state.selectedGroupIds) {
      const cur = new Set(getGroupChannelIds(state.dataset, gid));
      cur.add(targetChannel.id);
      state.dataset.groupChannelMap[gid] = Array.from(cur);
    }
    state.selectedGroupIds = [];
    state.openBulkDd = false;
    state.showBulkNewChannelForm = false;
    state.bulkNewChannelName = '';
    await persistDataset();
    showToast(
      created
        ? `Canal « ${targetChannel.name} » créé avec ${n} groupe${n > 1 ? 's' : ''} ✓`
        : `${n} groupe${n > 1 ? 's' : ''} affecté${n > 1 ? 's' : ''} au canal « ${targetChannel.name} » ✓`
    );
    renderAll();
  };

  const btnBulkDd = document.getElementById('btn-bulk-assign-dd');
  if (btnBulkDd) {
    btnBulkDd.onclick = (e) => {
      e.stopPropagation();
      closeGroupChannelsPopover(state);
      state.showBulkNewChannelForm = false;
      state.openBulkDd = !state.openBulkDd;
      renderAll();
    };
  }

  const inpBulkNewDd = document.getElementById('inp-bulk-new-channel');
  if (inpBulkNewDd) {
    inpBulkNewDd.oninput = (e) => { state.bulkNewChannelName = e.target.value; };
    inpBulkNewDd.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        createChannelAndAssignSelected(inpBulkNewDd.value);
      }
    };
  }
  const btnBulkCreateAssign = document.getElementById('btn-bulk-create-assign');
  if (btnBulkCreateAssign) {
    btnBulkCreateAssign.onclick = (e) => {
      e.stopPropagation();
      createChannelAndAssignSelected(document.getElementById('inp-bulk-new-channel')?.value || state.bulkNewChannelName);
    };
  }

  const btnBulkNewCh = document.getElementById('btn-bulk-new-channel');
  if (btnBulkNewCh) {
    btnBulkNewCh.onclick = (e) => {
      e.stopPropagation();
      state.openBulkDd = false;
      state.showBulkNewChannelForm = true;
      renderAll();
      requestAnimationFrame(() => document.getElementById('inp-bulk-new-channel-bar')?.focus());
    };
  }
  const inpBulkNewBar = document.getElementById('inp-bulk-new-channel-bar');
  if (inpBulkNewBar) {
    inpBulkNewBar.oninput = (e) => { state.bulkNewChannelName = e.target.value; };
    inpBulkNewBar.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        createChannelAndAssignSelected(inpBulkNewBar.value);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        state.showBulkNewChannelForm = false;
        state.bulkNewChannelName = '';
        renderAll();
      }
    };
  }
  const btnBulkNewBarSubmit = document.getElementById('btn-bulk-new-channel-submit');
  if (btnBulkNewBarSubmit) {
    btnBulkNewBarSubmit.onclick = (e) => {
      e.stopPropagation();
      createChannelAndAssignSelected(document.getElementById('inp-bulk-new-channel-bar')?.value || state.bulkNewChannelName);
    };
  }
  const btnBulkNewBarCancel = document.getElementById('btn-bulk-new-channel-cancel');
  if (btnBulkNewBarCancel) {
    btnBulkNewBarCancel.onclick = (e) => {
      e.stopPropagation();
      state.showBulkNewChannelForm = false;
      state.bulkNewChannelName = '';
      renderAll();
    };
  }

  document.querySelectorAll('[data-bulk-add]').forEach((el) => {
    el.onclick = async (e) => {
      e.stopPropagation();
      const cid = el.dataset.bulkAdd;
      for (const gid of state.selectedGroupIds) {
        const cur = new Set(getGroupChannelIds(state.dataset, gid));
        cur.add(cid);
        state.dataset.groupChannelMap[gid] = Array.from(cur);
      }
      const n = state.selectedGroupIds.length;
      state.selectedGroupIds = [];
      state.openBulkDd = false;
      state.showBulkNewChannelForm = false;
      state.bulkNewChannelName = '';
      await persistDataset();
      showToast(`${n} groupe${n > 1 ? 's' : ''} affecté${n > 1 ? 's' : ''} au canal.`);
      renderAll();
    };
  });

  const btnBulkRem = document.getElementById('btn-bulk-remove-cur');
  if (btnBulkRem) {
    btnBulkRem.onclick = async () => {
      const cid = state.groupFilter;
      for (const gid of state.selectedGroupIds) {
        state.dataset.groupChannelMap[gid] = getGroupChannelIds(state.dataset, gid).filter((x) => x !== cid);
      }
      const n = state.selectedGroupIds.length;
      state.selectedGroupIds = [];
      state.showBulkNewChannelForm = false;
      state.bulkNewChannelName = '';
      await persistDataset();
      showToast(`${n} groupe${n > 1 ? 's' : ''} retiré${n > 1 ? 's' : ''} du canal.`);
      renderAll();
    };
  }

  const btnBulkLeave = document.getElementById('btn-bulk-leave-flickr');
  if (btnBulkLeave) {
    btnBulkLeave.onclick = (e) => {
      e.stopPropagation();
      if (!state.selectedGroupIds.length) return;
      openLeaveGroupsModal(ctx, state.selectedGroupIds);
    };
  }

  document.querySelectorAll('[data-leave-grp]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeChannelColorPopover(state);
      closeGroupChannelsPopover(state);
      openLeaveGroupsModal(ctx, [el.dataset.leaveGrp]);
    };
  });

  const btnBulkClr = document.getElementById('btn-bulk-clear');
  if (btnBulkClr) {
    btnBulkClr.onclick = () => {
      state.selectedGroupIds = [];
      document.querySelectorAll('[data-grp-chk]').forEach((chk) => {
        if (chk.checked) chk.checked = false;
        chk.closest('[data-grp-item]')?.classList.remove('is-selected');
      });
      syncBulkSelectionUi();
    };
  }

  document.querySelectorAll('[data-remove-grp-ch]').forEach((el) => {
    el.onclick = async (e) => {
      e.stopPropagation();
      const gid = el.dataset.removeGrpCh;
      const cid = state.groupFilter;
      state.dataset.groupChannelMap[gid] = getGroupChannelIds(state.dataset, gid).filter((x) => x !== cid);
      await persistDataset();
      renderAll();
    };
  });

  document.querySelectorAll('[data-open-grp-info]').forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeChannelColorPopover(state);
      closeGroupChannelsPopover(state);
      openGroupInfoModal(ctx, el.dataset.openGrpInfo);
    };
  });

  document.querySelectorAll('[data-open-grp-dd]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      closeChannelColorPopover(state);
      const gid = el.dataset.openGrpDd;
      if (state.openGroupPopoverId === gid) {
        closeGroupChannelsPopover(state);
        return;
      }
      state.openGroupPopoverId = gid;
      state.groupPopoverAnchorRect = el.getBoundingClientRect();
      renderGroupChannelsPopover(ctx);
    };
  });

  const btnGrpSortDd = document.getElementById('btn-grp-sort-dd');
  if (btnGrpSortDd) {
    btnGrpSortDd.onclick = (e) => {
      e.stopPropagation();
      closeChannelColorPopover(state);
      closeGroupChannelsPopover(state);
      state.openDropdown = state.openDropdown === 'groupSort' ? null : 'groupSort';
      renderAll();
    };
  }
  document.querySelectorAll('[data-grp-sort]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      state.groupSort = el.dataset.grpSort || 'name';
      state.openDropdown = null;
      renderAll();
    };
  });

  const btnGoPub = document.getElementById('btn-go-publish');
  if (btnGoPub) btnGoPub.onclick = () => setView('photos', { skipMobileHub: true });

  const btnSyncGrp = document.getElementById('btn-sync-groups-only');
  if (btnSyncGrp && ctx.syncGroupsOnly) btnSyncGrp.onclick = () => ctx.syncGroupsOnly();
  const btnSyncGrpEmpty = document.getElementById('btn-sync-groups-empty');
  if (btnSyncGrpEmpty && ctx.syncGroupsOnly) btnSyncGrpEmpty.onclick = () => ctx.syncGroupsOnly();

  // Publish view events
  const btnManageCh = document.getElementById('btn-pub-manage-channels');
  if (btnManageCh) btnManageCh.onclick = () => setView('groups');

  document.querySelectorAll('[data-pub-source]').forEach((el) => {
    el.onclick = () => {
      const mode = el.dataset.pubSource;
      if (state.pubSourceMode === mode) return;
      state.pubSourceMode = mode;
      state.pubExcludedGroupIds = [];
      state.pubManualGroupIds = [];
      state.pubLog = [];
      state.pubLogPhase = 'idle';
      renderAll();
      if (mode === 'photo') {
        const curPhoto = state.dataset.photos?.[state.pubPhotoId] || getSortedPhotos(state.dataset)[0] || null;
        preloadReferencePhotoPools(ctx, curPhoto);
      }
    };
  });

  const bindPubPhotoPickers = (root = document) => {
    root.querySelectorAll('[data-pick-pub-photo]').forEach((el) => {
      el.onclick = () => {
        state.pubPhotoId = el.dataset.pickPubPhoto;
        if (state.pubRefPhotoId === state.pubPhotoId) state.pubRefPhotoId = null;
        state.pubExcludedGroupIds = [];
        state.pubManualGroupIds = [];
        state.pubLog = [];
        state.pubLogPhase = 'idle';
        renderAll();
        ensureSelectedPhotoPoolsLoaded(ctx, state.pubPhotoId);
        if (state.pubSourceMode === 'photo') {
          const curPhoto = state.dataset.photos?.[state.pubPhotoId] || null;
          preloadReferencePhotoPools(ctx, curPhoto);
        }
      };
    });
  };
  bindPubPhotoPickers();

  const inpPubPhotoSearch = document.getElementById('inp-pub-photo-search');
  if (inpPubPhotoSearch) {
    const pubPhotoGridWrap = document.getElementById('pub-photo-grid-wrap');
    const pubPhotoClearBtn = document.querySelector('[data-clear-input="inp-pub-photo-search"]');
    const sortedPhotosCache = getSortedPhotos(state.dataset);
    const { exploreById, likesById } = buildPubPhotoMetaMaps(state);
    let pubPhotoFilterTimer = null;

    const applyPubPhotoFilter = () => {
      if (!pubPhotoGridWrap) return;
      const visiblePhotos = getVisiblePubPhotos(state, sortedPhotosCache);
      const curPhoto = state.dataset.photos?.[state.pubPhotoId] || sortedPhotosCache[0] || null;
      pubPhotoGridWrap.innerHTML = renderPubPhotoGridInnerHtml(
        state,
        visiblePhotos,
        curPhoto,
        exploreById,
        likesById,
        ctx.escapeHtml
      );
      bindPubPhotoPickers(pubPhotoGridWrap);
      clearTimeout(pubPhotoSearchPreloadTimer);
      pubPhotoSearchPreloadTimer = setTimeout(() => preloadVisiblePublishPhotoPools(ctx), 350);
    };

    inpPubPhotoSearch.oninput = (e) => {
      const val = e.target.value;
      state.pubPhotoQuery = val;
      if (pubPhotoClearBtn) pubPhotoClearBtn.classList.toggle('hidden', !val.length);
      if (pubPhotoFilterTimer) {
        clearTimeout(pubPhotoFilterTimer);
        pubPhotoFilterTimer = null;
      }
      if (!val.length) {
        applyPubPhotoFilter();
      } else {
        pubPhotoFilterTimer = setTimeout(() => {
          pubPhotoFilterTimer = null;
          applyPubPhotoFilter();
        }, 45);
      }
    };
  }

  const bindPubRefPickers = (root = document) => {
    root.querySelectorAll('[data-pick-ref-photo]').forEach((el) => {
      el.onclick = () => loadReferencePhotoGroups(ctx, el.dataset.pickRefPhoto);
    });
  };
  bindPubRefPickers();

  const inpPubRefSearch = document.getElementById('inp-pub-ref-search');
  if (inpPubRefSearch) {
    const pubRefGridWrap = document.getElementById('pub-ref-grid-wrap');
    const pubRefClearBtn = document.querySelector('[data-clear-input="inp-pub-ref-search"]');
    const sortedPhotosCache = getSortedPhotos(state.dataset);
    let pubRefFilterTimer = null;

    const applyPubRefFilter = () => {
      if (!pubRefGridWrap) return;
      const curPhoto = state.dataset.photos?.[state.pubPhotoId] || sortedPhotosCache[0] || null;
      const refPhoto = state.pubRefPhotoId ? state.dataset.photos?.[state.pubRefPhotoId] || null : null;
      const ranked = rankReferencePhotos(state, sortedPhotosCache, curPhoto, state.pubRefPhotoQuery).slice(0, 8);
      pubRefGridWrap.innerHTML = renderPubRefGridInnerHtml(ranked, refPhoto, ctx.escapeHtml);
      bindPubRefPickers(pubRefGridWrap);
    };

    inpPubRefSearch.oninput = (e) => {
      const val = e.target.value;
      state.pubRefPhotoQuery = val;
      if (pubRefClearBtn) pubRefClearBtn.classList.toggle('hidden', !val.length);
      if (pubRefFilterTimer) {
        clearTimeout(pubRefFilterTimer);
        pubRefFilterTimer = null;
      }
      if (!val.length) {
        applyPubRefFilter();
      } else {
        pubRefFilterTimer = setTimeout(() => {
          pubRefFilterTimer = null;
          applyPubRefFilter();
        }, 45);
      }
    };
  }

  const inpPubChSearch = document.getElementById('inp-pub-channel-search');
  if (inpPubChSearch) {
    const pubChItems = Array.from(document.querySelectorAll('[data-pub-ch-item]')).map((el) => ({
      el,
      name: el.dataset.pubChName || ''
    }));
    const pubChClearBtn = document.querySelector('[data-clear-input="inp-pub-channel-search"]');
    const pubChEmptyEl = document.getElementById('pub-ch-search-empty');
    inpPubChSearch.oninput = (e) => {
      const val = e.target.value;
      state.pubChannelQuery = val;
      if (pubChClearBtn) pubChClearBtn.classList.toggle('hidden', !val.length);
      const q = val.trim().toLowerCase();
      let visible = 0;
      for (let i = 0; i < pubChItems.length; i++) {
        const item = pubChItems[i];
        const match = !q || item.name.includes(q);
        if (item.el.hidden !== !match) item.el.hidden = !match;
        if (match) visible++;
      }
      if (pubChEmptyEl) pubChEmptyEl.hidden = visible > 0;
    };
  }

  document.querySelectorAll('[data-toggle-pub-ch]').forEach((el) => {
    el.onclick = () => {
      const cid = el.dataset.togglePubCh;
      const chGroupIds = new Set(
        state.dataset.groups
          .filter((g) => getGroupChannelIds(state.dataset, g.id).includes(cid))
          .map((g) => g.id)
      );
      if (state.pubSelectedChannelIds.includes(cid)) {
        state.pubSelectedChannelIds = state.pubSelectedChannelIds.filter((x) => x !== cid);
        state.pubManualGroupIds = (state.pubManualGroupIds || []).filter((id) => !chGroupIds.has(id));
      } else {
        state.pubSelectedChannelIds.push(cid);
        state.pubExcludedGroupIds = (state.pubExcludedGroupIds || []).filter((id) => !chGroupIds.has(id));
      }
      const validIds = new Set(getPubAllChannelGroups(state).map((g) => g.id));
      state.pubExcludedGroupIds = (state.pubExcludedGroupIds || []).filter((id) => validIds.has(id));
      state.pubLog = [];
      state.pubLogPhase = 'idle';
      renderAll();
    };
  });

  const btnLaunchPub = document.getElementById('btn-launch-publish');
  if (btnLaunchPub) btnLaunchPub.onclick = () => openPublishLogReady(ctx);

  const btnReopenLog = document.getElementById('btn-reopen-pub-log');
  if (btnReopenLog) {
    btnReopenLog.onclick = () => {
      state.pubLogPhase = 'done';
      state.pubLogModalOpen = true;
      renderPubLogModal(ctx);
    };
  }
}
