import {
  fetchAllPublicPhotos,
  fetchContacts,
  fetchContactsFeed,
  fetchExploreTodayFeed,
  fetchFollowerStatsViaRelay,
  fetchGivenFavorites,
  fetchGroupsFromPhotoContexts,
  fetchPhotoComments,
  fetchPhotoFavorites,
  fetchPublicGroups,
  fetchUserAlbums,
  recordFollowerSnapshot,
  resolveFlickrUser,
  scanUserExplorePhotos
} from './flickrApi.js';
import { createEmptyDataset } from './db.js';

function toUtcIsoDate(sec) {
  return new Date(sec * 1000).toISOString().slice(0, 10);
}

/**
 * Computes the incremental Explore watermark date (YYYY-MM-DD UTC) with a safety margin
 * (default 3 days) so subsequent incremental checks never re-scan older already-checked dates.
 */
function getExploreIncrementalSinceIso(ds, safetyMarginDays = 3) {
  const lastTs = Number(ds?.exploreLastScanAt || 0);
  if (lastTs > 0) {
    return toUtcIsoDate(Math.floor(lastTs / 1000) - safetyMarginDays * 86400);
  }
  const checkedKeys = Object.keys(ds?.exploreCheckedDates || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
  if (checkedKeys.length > 0) {
    checkedKeys.sort();
    const latestChecked = checkedKeys[checkedKeys.length - 1];
    const latestSec = Math.floor(Date.parse(`${latestChecked}T00:00:00Z`) / 1000);
    if (Number.isFinite(latestSec) && latestSec > 0) {
      return toUtcIsoDate(latestSec - safetyMarginDays * 86400);
    }
  }
  return null;
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

/**
 * Smart incremental or full synchronization engine.
 * - Incremental mode checks count_faves & count_comments on all photos (only ~3 API requests for 1,420 photos)
 *   and only queries photos whose counts changed or have never been loaded.
 * - Persists periodic checkpoints via onCheckpoint so interrupted syncs resume without redoing finished photos.
 */
function getGivenFavoritesIncrementalMinDate(ds, safetyMarginDays = 2) {
  const list = Array.isArray(ds?.givenFavorites) ? ds.givenFavorites : [];
  if (!list.length) return 0;
  let maxTs = 0;
  for (const item of list) {
    const ts = Number(item?.favedate || 0);
    if (ts > maxTs) maxTs = ts;
  }
  if (!maxTs) return 0;
  return Math.max(0, maxTs - safetyMarginDays * 86400);
}

export async function runFlickrSync({
  settings,
  existingDataset,
  mode = 'incremental', // 'incremental' | 'full' | 'contacts' | 'reciprocity' | 'groups' | 'albums'
  quotaLimits = null,   // optional { maxPhotos, maxCommentPhotos, maxGivenFavesPages } when using shared app API key
  signal,
  onProgress,
  onCheckpoint
}) {
  const apiKey = (settings.apiKey || '').trim();
  const userInput = (settings.flickrUserInput || '').trim();
  if (!apiKey || !userInput) {
    throw new Error('Veuillez renseigner votre clé API Flickr et votre profil dans les paramètres.');
  }

  let reqCount = 0;
  const callOpts = {
    signal,
    onRequest: () => {
      reqCount++;
    }
  };

  const report = (pct, message) => {
    onProgress?.({ pct: Math.min(100, Math.max(0, Math.round(pct))), message, reqCount });
  };

  const isPartial = mode === 'contacts' || mode === 'reciprocity' || mode === 'groups' || mode === 'albums' || mode === 'explore' || mode === 'followers' || mode === 'feed';
  const followersRelayUrl = (settings.followersRelayUrl || '').trim();
  const relayUrl = (settings.oauthRelayUrl || settings.publishProxyUrl || followersRelayUrl || '').trim();
  const oauthSessionToken = (settings.oauthSessionToken || '').trim();
  const contactsBefore = Object.keys(existingDataset?.contacts || {}).length;

  let user = null;
  if ((isPartial || mode === 'photos') && existingDataset && !existingDataset.isDemo && existingDataset.user?.nsid) {
    user = existingDataset.user;
  } else {
    report(2, 'Identification du profil Flickr…');
    user = await resolveFlickrUser(apiKey, userInput, callOpts);
  }

  // Start from existing cache if same user and not demo
  const sameUser =
    existingDataset &&
    !existingDataset.isDemo &&
    existingDataset.user?.nsid === user.nsid;
  const ds = sameUser ? structuredClone(existingDataset) : createEmptyDataset();
  ds.isDemo = false;
  ds.user = user;
  if (!Array.isArray(ds.channels)) ds.channels = [];
  if (!ds.groupChannelMap || typeof ds.groupChannelMap !== 'object') ds.groupChannelMap = {};
  if (!ds.exploreHits || typeof ds.exploreHits !== 'object') ds.exploreHits = {};
  if (!ds.exploreCheckedDates || typeof ds.exploreCheckedDates !== 'object') ds.exploreCheckedDates = {};

  const trySyncFollowers = async () => {
    if (!followersRelayUrl) return null;
    const targetSlug = user.pathAlias || user.nsid || userInput;
    if (!targetSlug) return null;
    try {
      const fStats = await fetchFollowerStatsViaRelay(followersRelayUrl, targetSlug, callOpts);
      recordFollowerSnapshot(ds, fStats);
      return fStats;
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      if (mode === 'followers') throw err;
      return null;
    }
  };

  // Fast partial sync modes (skip full photo scan)
  if (isPartial) {
    let includesPrivate = Boolean(ds.contactsIncludesPrivate);
    let exploreSinceDateIso = null;
    if (mode === 'followers') {
      report(35, 'Récupération du compteur Followers via Google Apps Script…');
      await trySyncFollowers();
    }
    if (mode === 'feed') {
      report(35, 'Récupération du fil d’actualité, Explore & likes récents…');
      const minFaveDate = getGivenFavoritesIncrementalMinDate(ds, 2);
      const [contactsRes, exploreRes, givenRes] = await Promise.allSettled([
        fetchContactsFeed(apiKey, user.nsid, callOpts),
        fetchExploreTodayFeed(apiKey, { ...callOpts, perPage: 500 }),
        fetchGivenFavorites(apiKey, user.nsid, {
          ...callOpts,
          minFaveDate,
          existingGiven: minFaveDate > 0 ? ds.givenFavorites : null,
          maxPages: 2
        })
      ]);
      if (contactsRes.status === 'fulfilled') {
        ds.feedPhotos = contactsRes.value;
        ds.feedSyncedAt = Date.now();
      } else if (contactsRes.reason?.name === 'AbortError') {
        throw contactsRes.reason;
      }
      if (exploreRes.status === 'fulfilled') {
        ds.exploreTodayPhotos = exploreRes.value;
        ds.exploreTodaySyncedAt = Date.now();
      } else if (exploreRes.reason?.name === 'AbortError') {
        throw exploreRes.reason;
      }
      if (givenRes.status === 'fulfilled') {
        ds.givenFavorites = givenRes.value;
      } else if (givenRes.reason?.name === 'AbortError') {
        throw givenRes.reason;
      }
      if (contactsRes.status === 'rejected' && exploreRes.status === 'rejected') {
        throw contactsRes.reason || exploreRes.reason;
      }
    }
    if (mode === 'contacts' || mode === 'reciprocity') {
      report(25, 'Synchronisation de tes abonnements…');
      const cRes = await fetchContacts(apiKey, user.nsid, {
        ...callOpts,
        syncPrivateContacts: settings.syncPrivateContacts !== false,
        oauthRelayUrl: relayUrl,
        oauthSessionToken
      });
      ds.contacts = cRes.contacts;
      ds.contactsIncludesPrivate = Boolean(cRes.includesPrivate);
      includesPrivate = Boolean(cRes.includesPrivate);
      if (followersRelayUrl) {
        report(45, 'Mise à jour du compteur Followers…');
        await trySyncFollowers();
      }
    }
    if (mode === 'reciprocity') {
      const minFaveDate = getGivenFavoritesIncrementalMinDate(ds, 2);
      report(
        55,
        minFaveDate > 0
          ? 'Synchronisation incrémentale des photos que tu as likées…'
          : 'Synchronisation des photos que tu as likées…'
      );
      ds.givenFavorites = await fetchGivenFavorites(apiKey, user.nsid, {
        ...callOpts,
        minFaveDate,
        existingGiven: minFaveDate > 0 ? ds.givenFavorites : null,
        maxPages: quotaLimits?.maxGivenFavesPages || 20,
        onProgress: (p, total, count) => {
          report(55 + (p / Math.max(total, 1)) * 40, `Tes likes donnés : ${count} (page ${p}/${total})…`);
        }
      });
    }
    if (mode === 'groups') {
      report(35, 'Synchronisation de tes groupes Flickr…');
      let fetchedGroups = await fetchPublicGroups(apiKey, user.nsid, callOpts);
      if (!fetchedGroups.length) {
        const recentPhotoIds = Object.values(ds.photos || {})
          .sort((a, b) => Number(b.dateUpload || 0) - Number(a.dateUpload || 0))
          .map((p) => p.id);
        if (recentPhotoIds.length) {
          report(65, 'Découverte des groupes depuis tes photos récentes…');
          fetchedGroups = await fetchGroupsFromPhotoContexts(apiKey, recentPhotoIds, callOpts);
        }
      }
      ds.groups = fetchedGroups;
    }
    if (mode === 'albums') {
      report(20, 'Synchronisation incrémentale des albums…');
      ds.albums = await fetchUserAlbums(apiKey, user.nsid, {
        ...callOpts,
        existingAlbums: ds.albums,
        onAlbumProgress: (done, total) => {
          report(20 + (done / Math.max(total, 1)) * 75, `Albums : ${done}/${total}…`);
        }
      });
    }
    if (mode === 'explore') {
      const sinceDateIso = getExploreIncrementalSinceIso(ds, 3);
      report(
        5,
        sinceDateIso
          ? `Vérification Explore incrémentale (depuis le ${sinceDateIso})…`
          : 'Vérification des dates de publication sur Flickr Explore…'
      );
      const expRes = await scanUserExplorePhotos(
        apiKey,
        user.nsid,
        ds.photos,
        ds.exploreHits,
        ds.exploreCheckedDates,
        {
          ...callOpts,
          commentsMap: ds.comments,
          sinceDateIso,
          reverifyHits: !sinceDateIso,
          onProgress: (done, total, hitsCount, dateIso) => {
            report(5 + (done / Math.max(total, 1)) * 92, `Explore (${dateIso}) : ${done}/${total} dates · ${hitsCount} photo${hitsCount > 1 ? 's' : ''} trouvée${hitsCount > 1 ? 's' : ''}…`);
          },
          onCheckpoint: async (hits, checked) => {
            ds.exploreHits = hits;
            ds.exploreCheckedDates = checked;
            await onCheckpoint?.(ds);
          }
        }
      );
      ds.exploreHits = expRes.exploreHits;
      ds.exploreCheckedDates = expRes.exploreCheckedDates;
      if (expRes.completedFullHistory) {
        ds.exploreLastScanAt = Date.now();
      }
      exploreSinceDateIso = sinceDateIso;
    }

    ds.syncedAt = Date.now();
    await onCheckpoint?.(ds);
    report(100, `Synchronisation terminée (${reqCount} requêtes API).`);
    return {
      dataset: ds,
      reqCount,
      updatedPhotos: 0,
      contactsBefore,
      contactsAfter: Object.keys(ds.contacts || {}).length,
      includesPrivate,
      exploreCount: Object.keys(ds.exploreHits || {}).length,
      exploreSinceDateIso
    };
  }

  // Phase 1: Fetch public photos list (capped to maxPhotos when using shared app key)
  const maxPhotosCap = Number(quotaLimits?.maxPhotos || 0);
  const maxCommentPhotosCap = Number(quotaLimits?.maxCommentPhotos || 0);
  report(5, maxPhotosCap > 0 ? `Récupération des ${maxPhotosCap} photos publiques les plus récentes…` : 'Récupération de la liste des photos publiques…');
  const remotePhotos = await fetchAllPublicPhotos(apiKey, user.nsid, {
    ...callOpts,
    maxPhotos: maxPhotosCap || undefined,
    onProgress: ({ page, pages, count }) => {
      report(5 + (page / Math.max(pages, 1)) * 7, `Photos publiques : ${count} récupérées (page ${page}/${pages})…`);
    }
  });
  remotePhotos.sort((a, b) => Number(b.dateUpload || 0) - Number(a.dateUpload || 0));

  const remoteIdSet = new Set();
  const favesQueue = [];
  const favesPrevCountMap = new Map();
  const commentsQueue = [];

  for (let idx = 0; idx < remotePhotos.length; idx++) {
    const ph = remotePhotos[idx];
    remoteIdSet.add(ph.id);
    const prev = ds.photos[ph.id];

    const isPhotosOnly = mode === 'photos';
    const favesLoaded = (mode === 'incremental' || isPhotosOnly) && Boolean(prev?.favesLoaded);
    const commentsLoaded = (mode === 'incremental' || isPhotosOnly) && Boolean(prev?.commentsLoaded);
    const favesChanged =
      !favesLoaded ||
      ph.countFaves === null ||
      prev?.favesSyncedCount !== ph.countFaves;
    const commentsChanged =
      !commentsLoaded ||
      ph.countComments === null ||
      prev?.commentsSyncedCount !== ph.countComments;

    ds.photos[ph.id] = {
      ...ph,
      favesLoaded: favesLoaded && !favesChanged,
      favesSyncedCount: favesLoaded && !favesChanged ? prev.favesSyncedCount : null,
      commentsLoaded: isPhotosOnly ? Boolean(prev?.commentsLoaded) : commentsLoaded && !commentsChanged,
      commentsSyncedCount: isPhotosOnly
        ? (prev?.commentsSyncedCount ?? null)
        : commentsLoaded && !commentsChanged
          ? prev.commentsSyncedCount
          : null
    };

    if (ph.countFaves === 0) {
      ds.favorites[ph.id] = [];
      ds.photos[ph.id].favesLoaded = true;
      ds.photos[ph.id].favesSyncedCount = 0;
    } else if (favesChanged) {
      favesQueue.push(ph.id);
      if (favesLoaded && prev?.favesSyncedCount > 0) {
        favesPrevCountMap.set(ph.id, Number(prev.favesSyncedCount));
      }
    }

    const allowCommentsForPhoto = !isPhotosOnly && (maxCommentPhotosCap <= 0 || idx < maxCommentPhotosCap);
    if (settings.syncComments && allowCommentsForPhoto) {
      if (ph.countComments === 0) {
        ds.comments[ph.id] = [];
        ds.photos[ph.id].commentsLoaded = true;
        ds.photos[ph.id].commentsSyncedCount = 0;
      } else if (commentsChanged) {
        commentsQueue.push(ph.id);
      }
    }
  }

  // Prune deleted/unlisted photos no longer in public photostream
  for (const oldId of Object.keys(ds.photos)) {
    if (!remoteIdSet.has(oldId)) {
      delete ds.photos[oldId];
      delete ds.favorites[oldId];
      delete ds.comments[oldId];
    }
  }

  // Phase 2: Fetch favorites for queued photos (with small concurrency & polite throttling)
  const totalFaveJobs = favesQueue.length;
  let doneFaves = 0;
  const concurrency = 4;

  async function processQueue(items, worker, startPct, spanPct, label) {
    if (!items.length) return;
    let cursor = 0;
    let processed = 0;

    async function runner() {
      while (cursor < items.length) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const idx = cursor++;
        const id = items[idx];
        await worker(id);
        processed++;
        const pct = startPct + (processed / items.length) * spanPct;
        report(pct, `${label} : ${processed}/${items.length} (${reqCount} req API)…`);
        if (processed % 40 === 0) {
          await onCheckpoint?.(ds);
        }
        // Polite delay (~120ms per worker across 4 workers ≈ ~25-30 req/s max, well within Flickr tolerances)
        await delay(110, signal);
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runner());
    await Promise.all(workers);
  }

  if (totalFaveJobs > 0) {
    await processQueue(
      favesQueue,
      async (photoId) => {
        const ph = ds.photos[photoId];
        const prevCount = favesPrevCountMap.get(photoId) || 0;
        const existingFaves = Array.isArray(ds.favorites[photoId]) ? ds.favorites[photoId] : [];
        const canStopEarly =
          (mode === 'incremental' || mode === 'photos') &&
          prevCount > 0 &&
          existingFaves.length > 0 &&
          ph?.countFaves !== null &&
          ph?.countFaves > prevCount &&
          ph?.countFaves > 50;
        const list = await fetchPhotoFavorites(apiKey, photoId, {
          ...callOpts,
          existingFaves: canStopEarly ? existingFaves : null,
          canStopEarly,
          expectedDelta: canStopEarly ? Math.max(1, Number(ph.countFaves) - prevCount) : 0
        });
        ds.favorites[photoId] = list;
        if (ph) {
          ph.favesLoaded = true;
          ph.favesSyncedCount = ph.countFaves !== null ? ph.countFaves : list.length;
          if (ph.countFaves === null) ph.countFaves = list.length;
        }
        doneFaves++;
      },
      12,
      62,
      'Téléchargement des favoris'
    );
    await onCheckpoint?.(ds);
  } else {
    report(74, 'Tous les favoris sont déjà à jour.');
  }

  // Fast Photos & Stats (+ incremental Explore) partial mode stops here after Explore check
  if (mode === 'photos') {
    let exploreSinceDateIso = null;
    if (Object.keys(ds.photos || {}).length > 0) {
      const sinceDateIso = getExploreIncrementalSinceIso(ds, 3);
      exploreSinceDateIso = sinceDateIso;
      report(
        78,
        sinceDateIso
          ? `Vérification Explore incrémentale (depuis le ${sinceDateIso})…`
          : 'Vérification des dates de publication sur Flickr Explore…'
      );
      try {
        const expRes = await scanUserExplorePhotos(
          apiKey,
          user.nsid,
          ds.photos,
          ds.exploreHits,
          ds.exploreCheckedDates,
          {
            ...callOpts,
            commentsMap: ds.comments,
            sinceDateIso,
            reverifyHits: !sinceDateIso,
            onProgress: (done, total, hitsCount, dateIso) => {
              report(
                78 + (done / Math.max(total, 1)) * 20,
                `Explore (${dateIso}) : ${done}/${total} dates · ${hitsCount} photo${hitsCount > 1 ? 's' : ''} trouvée${hitsCount > 1 ? 's' : ''}…`
              );
            },
            onCheckpoint: async (hits, checked) => {
              ds.exploreHits = hits;
              ds.exploreCheckedDates = checked;
              await onCheckpoint?.(ds);
            }
          }
        );
        ds.exploreHits = expRes.exploreHits;
        ds.exploreCheckedDates = expRes.exploreCheckedDates;
        if (expRes.completedFullHistory) {
          ds.exploreLastScanAt = Date.now();
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err;
      }
    }
    ds.syncedAt = Date.now();
    await onCheckpoint?.(ds);
    report(100, `Photos & Stats actualisés (${reqCount} requêtes API).`);
    return {
      dataset: ds,
      reqCount,
      updatedPhotos: doneFaves,
      totalPhotos: Object.keys(ds.photos || {}).length,
      exploreCount: Object.keys(ds.exploreHits || {}).length,
      exploreSinceDateIso
    };
  }

  // Phase 3: Comments
  if (settings.syncComments && commentsQueue.length > 0) {
    await processQueue(
      commentsQueue,
      async (photoId) => {
        const list = await fetchPhotoComments(apiKey, photoId, callOpts);
        ds.comments[photoId] = list;
        const ph = ds.photos[photoId];
        if (ph) {
          ph.commentsLoaded = true;
          ph.commentsSyncedCount = ph.countComments !== null ? ph.countComments : list.length;
          if (ph.countComments === null) ph.countComments = list.length;
        }
      },
      74,
      10,
      'Téléchargement des commentaires'
    );
    await onCheckpoint?.(ds);
  }

  // Phase 4: Albums (incremental in incremental mode: skip unchanged albums via date_update + photoCount)
  if (settings.syncAlbums) {
    report(85, 'Synchronisation des albums…');
    try {
      ds.albums = await fetchUserAlbums(apiKey, user.nsid, {
        ...callOpts,
        existingAlbums: mode === 'incremental' ? ds.albums : null,
        onAlbumProgress: (done, total) => {
          report(85 + (done / Math.max(total, 1)) * 5, `Albums : ${done}/${total}…`);
        }
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  // Phase 5: Contacts (public + private via OAuth relay when configured)
  if (settings.syncContacts) {
    report(91, 'Synchronisation de tes abonnements…');
    try {
      const cRes = await fetchContacts(apiKey, user.nsid, {
        ...callOpts,
        syncPrivateContacts: settings.syncPrivateContacts !== false,
        oauthRelayUrl: relayUrl,
        oauthSessionToken
      });
      ds.contacts = cRes.contacts;
      ds.contactsIncludesPrivate = Boolean(cRes.includesPrivate);
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  // Phase 6: Given Favorites (incremental via min_fave_date - 2 days in incremental mode)
  if (settings.syncGivenFaves) {
    const minFaveDate = mode === 'incremental' ? getGivenFavoritesIncrementalMinDate(ds, 2) : 0;
    report(
      92,
      minFaveDate > 0
        ? 'Synchronisation incrémentale des photos que tu as likées…'
        : 'Synchronisation des photos que tu as likées…'
    );
    try {
      ds.givenFavorites = await fetchGivenFavorites(apiKey, user.nsid, {
        ...callOpts,
        minFaveDate,
        existingGiven: minFaveDate > 0 ? ds.givenFavorites : null,
        maxPages: quotaLimits?.maxGivenFavesPages || 20,
        onProgress: (p, total, count) => {
          report(92 + (p / Math.max(total, 1)) * 5, `Tes likes donnés : ${count} (page ${p}/${total})…`);
        }
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  // Phase 7: Public Groups (preserving user's local Channels & group assignments)
  if (!Array.isArray(ds.channels)) ds.channels = [];
  if (!ds.groupChannelMap || typeof ds.groupChannelMap !== 'object') ds.groupChannelMap = {};
  if (settings.syncGroups !== false) {
    report(97, 'Synchronisation de tes groupes Flickr publics…');
    try {
      let fetchedGroups = await fetchPublicGroups(apiKey, user.nsid, callOpts);
      if (!fetchedGroups.length) {
        const recentPhotoIds = Object.values(ds.photos)
          .sort((a, b) => Number(b.dateUpload || 0) - Number(a.dateUpload || 0))
          .map((p) => p.id);
        if (recentPhotoIds.length) {
          report(98, 'Découverte des groupes depuis tes photos récentes…');
          fetchedGroups = await fetchGroupsFromPhotoContexts(apiKey, recentPhotoIds, callOpts);
        }
      }
      ds.groups = fetchedGroups;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  // Phase 8: Quick Explore check — in incremental mode, never go further back than last scan - 3 days
  if (Object.keys(ds.photos || {}).length > 0) {
    const exploreSinceIso = mode === 'incremental' ? getExploreIncrementalSinceIso(ds, 3) : null;
    report(
      99,
      exploreSinceIso
        ? `Vérification rapide Flickr Explore (depuis le ${exploreSinceIso})…`
        : 'Vérification rapide Flickr Explore…'
    );
    try {
      const expRes = await scanUserExplorePhotos(
        apiKey,
        user.nsid,
        ds.photos,
        ds.exploreHits,
        ds.exploreCheckedDates,
        {
          ...callOpts,
          commentsMap: ds.comments,
          sinceDateIso: exploreSinceIso,
          maxDates: exploreSinceIso ? 14 : 8
        }
      );
      ds.exploreHits = expRes.exploreHits;
      ds.exploreCheckedDates = expRes.exploreCheckedDates;
      if (expRes.completedFullHistory) {
        ds.exploreLastScanAt = Date.now();
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  // Phase 9: Followers count via Google Apps Script relay (if configured)
  if (followersRelayUrl) {
    report(99, 'Mise à jour du compteur Followers…');
    await trySyncFollowers();
  }

  // Phase 10: Quick Contacts Public Feed & Today's Explore (2 fast requests)
  try {
    const [contactsRes, exploreRes] = await Promise.allSettled([
      fetchContactsFeed(apiKey, user.nsid, callOpts),
      fetchExploreTodayFeed(apiKey, { ...callOpts, perPage: 500 })
    ]);
    if (contactsRes.status === 'fulfilled') {
      ds.feedPhotos = contactsRes.value;
      ds.feedSyncedAt = Date.now();
    } else if (contactsRes.reason?.name === 'AbortError') {
      throw contactsRes.reason;
    }
    if (exploreRes.status === 'fulfilled') {
      ds.exploreTodayPhotos = exploreRes.value;
      ds.exploreTodaySyncedAt = Date.now();
    } else if (exploreRes.reason?.name === 'AbortError') {
      throw exploreRes.reason;
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
  }

  ds.syncedAt = Date.now();
  await onCheckpoint?.(ds);
  report(100, `Synchronisation terminée (${reqCount} requêtes API).`);

  return {
    dataset: ds,
    reqCount,
    updatedPhotos: doneFaves
  };
}
