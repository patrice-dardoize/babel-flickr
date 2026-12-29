import { googleApiFetch } from './googleAuth.js';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const FILE_NAME = 'babel-flickr-data.json';

async function findAppDataFileId() {
  const query = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await googleApiFetch(
    `${DRIVE_FILES_API}?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`
  );
  if (!res.ok) throw new Error(`Google Drive list failed (${res.status})`);
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

export async function readFlickrStateFromDrive() {
  const fileId = await findAppDataFileId();
  if (!fileId) return null;
  const res = await googleApiFetch(`${DRIVE_FILES_API}/${fileId}?alt=media`);
  if (!res.ok) throw new Error(`Google Drive read failed (${res.status})`);
  return await res.json();
}

export async function writeFlickrStateToDrive(payload) {
  const existingId = await findAppDataFileId();
  const metadata = existingId
    ? { name: FILE_NAME }
    : { name: FILE_NAME, parents: ['appDataFolder'] };

  const boundary = 'babelflickr_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = existingId
    ? `${DRIVE_UPLOAD_API}/${existingId}?uploadType=multipart`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart`;

  const res = await googleApiFetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  if (!res.ok) throw new Error(`Google Drive write failed (${res.status})`);
}

function mergeArrayById(a = [], b = []) {
  const map = new Map();
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!item?.id) continue;
    map.set(String(item.id), { ...(map.get(String(item.id)) || {}), ...item });
  }
  return Array.from(map.values());
}

function mergeFollowersHistory(a = [], b = []) {
  const map = new Map();
  for (const pt of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!pt || !pt.ts) continue;
    map.set(Number(pt.ts), pt);
  }
  return Array.from(map.values())
    .sort((x, y) => Number(x.ts) - Number(y.ts))
    .slice(-365);
}

function mergeRecipIgnored(localMap = {}, remoteMap = {}) {
  const out = {};
  const cats = new Set(['oneway', 'unfollowed', 'mutual', 'silent', ...Object.keys(localMap || {}), ...Object.keys(remoteMap || {})]);
  for (const cat of cats) {
    out[cat] = Array.from(new Set([...(localMap?.[cat] || []), ...(remoteMap?.[cat] || [])]));
  }
  return out;
}

/**
 * Smart merge between local and remote Babel Flickr payloads:
 * - Newer dataset snapshot wins for synced Flickr data while preserving curated channels,
 *   channel assignments, cached group infos/pools, Explore hits and followers history.
 * - Newer `sharedPrefs.updatedAt` wins for settings, preserving non-empty API keys.
 */
export function mergeSyncedPayloads(local, remote) {
  if (!remote || typeof remote !== 'object') return local;
  if (!local || typeof local !== 'object') return remote;

  const localDs = local.dataset && typeof local.dataset === 'object' ? local.dataset : null;
  const remoteDs = remote.dataset && typeof remote.dataset === 'object' ? remote.dataset : null;

  const localHasData = Boolean(
    localDs && !localDs.isDemo && (localDs.user || Object.keys(localDs.photos || {}).length > 0 || (localDs.channels || []).length > 0)
  );
  const remoteHasData = Boolean(
    remoteDs && !remoteDs.isDemo && (remoteDs.user || Object.keys(remoteDs.photos || {}).length > 0 || (remoteDs.channels || []).length > 0)
  );

  let mergedDataset = localDs;
  if (!localHasData && remoteHasData) {
    mergedDataset = remoteDs;
  } else if (localHasData && remoteHasData) {
    const localTs = Number(local.datasetUpdatedAt || localDs.syncedAt || 0);
    const remoteTs = Number(remote.datasetUpdatedAt || remoteDs.syncedAt || 0);
    const primary = remoteTs >= localTs ? remoteDs : localDs;
    const secondary = remoteTs >= localTs ? localDs : remoteDs;

    // Merge curated publication channels & group-channel assignments (primary wins on conflicts)
    const channels = primary.channels?.length
      ? primary.channels
      : secondary.channels || [];
    const groupChannelMap = {
      ...(secondary.groupChannelMap || {}),
      ...(primary.groupChannelMap || {})
    };

    // Merge cached pools, group descriptions, Explore hits & followers history
    const photoPools = {
      ...(secondary.photoPools || {}),
      ...(primary.photoPools || {})
    };
    const groupInfos = {
      ...(secondary.groupInfos || {}),
      ...(primary.groupInfos || {})
    };
    const groupUserStats = {
      ...(secondary.groupUserStats || {}),
      ...(primary.groupUserStats || {})
    };
    const exploreHits = {
      ...(secondary.exploreHits || {}),
      ...(primary.exploreHits || {})
    };
    const exploreCheckedDates = {
      ...(secondary.exploreCheckedDates || {}),
      ...(primary.exploreCheckedDates || {})
    };
    const exploreLastScanAt =
      Math.max(Number(secondary.exploreLastScanAt || 0), Number(primary.exploreLastScanAt || 0)) || null;
    const secondaryExploreTs = Number(secondary.exploreTodaySyncedAt || 0);
    const primaryExploreTs = Number(primary.exploreTodaySyncedAt || 0);
    const exploreTodayPhotos =
      secondaryExploreTs > primaryExploreTs && Array.isArray(secondary.exploreTodayPhotos) && secondary.exploreTodayPhotos.length
        ? secondary.exploreTodayPhotos
        : Array.isArray(primary.exploreTodayPhotos) && primary.exploreTodayPhotos.length
          ? primary.exploreTodayPhotos
          : secondary.exploreTodayPhotos || [];
    const exploreTodaySyncedAt = Math.max(secondaryExploreTs, primaryExploreTs) || null;
    const followersHistory = mergeFollowersHistory(secondary.followersHistory, primary.followersHistory);

    mergedDataset = {
      ...secondary,
      ...primary,
      channels,
      groupChannelMap,
      photoPools,
      groupInfos,
      groupUserStats,
      exploreHits,
      exploreCheckedDates,
      exploreLastScanAt,
      exploreTodayPhotos,
      exploreTodaySyncedAt,
      followersHistory
    };
  }

  const localPrefs = local.sharedPrefs || {};
  const remotePrefs = remote.sharedPrefs || {};
  const localPrefsTs = Number(localPrefs.updatedAt || 0);
  const remotePrefsTs = Number(remotePrefs.updatedAt || 0);
  const primaryPrefs = remotePrefsTs >= localPrefsTs ? remotePrefs : localPrefs;
  const secondaryPrefs = remotePrefsTs >= localPrefsTs ? localPrefs : remotePrefs;

  const mergedPrefs = {
    ...secondaryPrefs,
    ...primaryPrefs,
    apiKey: primaryPrefs.apiKey || secondaryPrefs.apiKey || '',
    flickrUserInput: primaryPrefs.flickrUserInput || secondaryPrefs.flickrUserInput || '',
    followersRelayUrl: primaryPrefs.followersRelayUrl || secondaryPrefs.followersRelayUrl || '',
    oauthSessionToken: primaryPrefs.oauthSessionToken || secondaryPrefs.oauthSessionToken || '',
    favoritePeriods: mergeArrayById(secondaryPrefs.favoritePeriods, primaryPrefs.favoritePeriods),
    ignoredRecipByCat: mergeRecipIgnored(secondaryPrefs.ignoredRecipByCat, primaryPrefs.ignoredRecipByCat),
    updatedAt: Math.max(localPrefsTs, remotePrefsTs)
  };

  return {
    version: 1,
    updatedAt: Math.max(Number(local.updatedAt || 0), Number(remote.updatedAt || 0)),
    datasetUpdatedAt: Math.max(
      Number(local.datasetUpdatedAt || localDs?.syncedAt || 0),
      Number(remote.datasetUpdatedAt || remoteDs?.syncedAt || 0)
    ),
    dataset: mergedDataset,
    sharedPrefs: mergedPrefs
  };
}
