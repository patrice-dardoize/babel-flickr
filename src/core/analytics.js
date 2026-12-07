import { buildBuddyIconUrl, buildProfileUrl } from './flickrApi.js';

const DAY_SEC = 86400;
const HOT_WINDOW_SEC = 48 * 3600;
const BINGE_WINDOW_SEC = 30 * 60;
const BINGE_MIN_LIKES = 5;

const AVATAR_COLORS = [
  '#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fbbf24',
  '#fb7185', '#22d3ee', '#818cf8', '#f97316', '#10b981'
];

export function colorForId(str = '') {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function initialsForName(name = '') {
  const clean = String(name || '?').replace(/[_.-]+/g, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

export function resolvePeriodBounds(activePeriod, favoritePeriods = []) {
  const nowSec = Math.floor(Date.now() / 1000);
  const p = activePeriod || { type: 'preset', preset: '90d' };

  if (p.type === 'favorite' && p.favId) {
    const fav = favoritePeriods.find((x) => x.id === p.favId);
    if (fav && fav.from && fav.to) {
      const startSec = Math.floor(new Date(`${fav.from}T00:00:00`).getTime() / 1000);
      const endSec = Math.floor(new Date(`${fav.to}T23:59:59`).getTime() / 1000);
      return { startSec, endSec, prevStartSec: startSec - (endSec - startSec), prevEndSec: startSec, isAll: false, key: 'favorite' };
    }
  }

  if (p.type === 'custom' && p.from && p.to) {
    const startSec = Math.floor(new Date(`${p.from}T00:00:00`).getTime() / 1000);
    const endSec = Math.floor(new Date(`${p.to}T23:59:59`).getTime() / 1000);
    return { startSec, endSec, prevStartSec: startSec - (endSec - startSec), prevEndSec: startSec, isAll: false, key: 'custom' };
  }

  const preset = p.preset || '90d';
  if (preset === 'all') {
    return { startSec: 0, endSec: nowSec + DAY_SEC, prevStartSec: 0, prevEndSec: 0, isAll: true, key: 'all' };
  }
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : preset === '1y' ? 365 : 90;
  const startSec = nowSec - days * DAY_SEC;
  return {
    startSec,
    endSec: nowSec + 3600,
    prevStartSec: startSec - days * DAY_SEC,
    prevEndSec: startSec,
    isAll: false,
    key: preset
  };
}

function getBucketSpec(bounds, allEventsMinSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const effectiveStart = bounds.isAll ? Math.max(allEventsMinSec || nowSec - 365 * DAY_SEC, nowSec - 10 * 365 * DAY_SEC) : bounds.startSec;
  const effectiveEnd = Math.min(bounds.endSec, nowSec);
  const spanDays = Math.max(1, (effectiveEnd - effectiveStart) / DAY_SEC);

  const buckets = [];
  const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

  if (spanDays <= 14) {
    // Daily buckets
    const count = Math.ceil(spanDays);
    for (let i = 0; i < count; i++) {
      const s = effectiveStart + i * DAY_SEC;
      const e = s + DAY_SEC;
      const d = new Date(s * 1000);
      buckets.push({
        start: s,
        end: e,
        label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
        returningLikes: 0,
        newFanLikes: 0,
        postedPhotos: 0
      });
    }
  } else if (spanDays <= 95) {
    // Weekly or bi-weekly buckets (~6-10 buckets)
    const stepDays = spanDays <= 35 ? 7 : 14;
    for (let s = effectiveStart; s < effectiveEnd; s += stepDays * DAY_SEC) {
      const e = Math.min(effectiveEnd + 1, s + stepDays * DAY_SEC);
      const d = new Date(s * 1000);
      buckets.push({
        start: s,
        end: e,
        label: `${String(d.getDate()).padStart(2, '0')} ${monthNames[d.getMonth()]}`,
        returningLikes: 0,
        newFanLikes: 0,
        postedPhotos: 0
      });
    }
  } else if (spanDays <= 450) {
    // Monthly buckets
    const dStart = new Date(effectiveStart * 1000);
    let cur = new Date(dStart.getFullYear(), dStart.getMonth(), 1);
    const dEnd = new Date(effectiveEnd * 1000);
    while (cur <= dEnd && buckets.length < 18) {
      const next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      buckets.push({
        start: Math.floor(cur.getTime() / 1000),
        end: Math.floor(next.getTime() / 1000),
        label: `${monthNames[cur.getMonth()]}${spanDays > 300 ? ' ' + String(cur.getFullYear()).slice(2) : ''}`,
        returningLikes: 0,
        newFanLikes: 0,
        postedPhotos: 0
      });
      cur = next;
    }
  } else {
    // Quarterly or Yearly buckets
    const dStart = new Date(effectiveStart * 1000);
    const dEnd = new Date(effectiveEnd * 1000);
    const totalYears = dEnd.getFullYear() - dStart.getFullYear() + 1;
    if (totalYears >= 4) {
      for (let y = dStart.getFullYear(); y <= dEnd.getFullYear(); y++) {
        buckets.push({
          start: Math.floor(new Date(y, 0, 1).getTime() / 1000),
          end: Math.floor(new Date(y + 1, 0, 1).getTime() / 1000),
          label: String(y),
          returningLikes: 0,
          newFanLikes: 0,
          postedPhotos: 0
        });
      }
    } else {
      let cur = new Date(dStart.getFullYear(), Math.floor(dStart.getMonth() / 3) * 3, 1);
      while (cur <= dEnd && buckets.length < 16) {
        const next = new Date(cur.getFullYear(), cur.getMonth() + 3, 1);
        const q = Math.floor(cur.getMonth() / 3) + 1;
        buckets.push({
          start: Math.floor(cur.getTime() / 1000),
          end: Math.floor(next.getTime() / 1000),
          label: `T${q} ${String(cur.getFullYear()).slice(2)}`,
          returningLikes: 0,
          newFanLikes: 0,
          postedPhotos: 0
        });
        cur = next;
      }
    }
  }
  return buckets;
}

export function computeAnalytics(dataset, activePeriod, favoritePeriods = []) {
  const bounds = resolvePeriodBounds(activePeriod, favoritePeriods);
  const photosMap = dataset?.photos || {};
  const favoritesMap = dataset?.favorites || {};
  const commentsMap = dataset?.comments || {};
  const albumsList = dataset?.albums || [];
  const contactsMap = dataset?.contacts || {};
  const givenList = dataset?.givenFavorites || [];
  const storedExploreHits = dataset?.exploreHits || {};

  // Detect Flickr Explore from comments (official URLs, Scout, EN/FR congrats), specific tags, or Explore albums
  const detectExploreForPhoto = (ph, albums) => {
    const extractRank = (txt) => {
      const m = txt.match(/(?:#|rank\s*:?\s*|pos(?:ition)?\s*:?\s*|n°\s*)(\d{1,3})\b/i);
      const n = m ? Number(m[1]) : null;
      return n && n >= 1 && n <= 500 ? n : null;
    };
    const extractDate = (txt) => {
      const m = txt.match(/\b(20\d{2})[-\/](\d{2})[-\/](\d{2})\b/);
      return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
    };

    const comms = commentsMap[ph.id] || [];
    for (const c of comms) {
      const txt = String(c.content || '');
      const urlMatch = txt.match(/flickr\.com\/explore\/interesting\/(\d{4})\/(\d{2})\/(\d{2})/i);
      if (urlMatch) {
        return { date: `${urlMatch[1]}-${urlMatch[2]}-${urlMatch[3]}`, rank: extractRank(txt), source: 'comment' };
      }
      if (/bighugelabs\.com\/(?:flickr\/)?scout|flickr\.com\/groups\/(?:in[_-]?explore|flickr[_-]?explore|explored)\b/i.test(txt)) {
        return { date: extractDate(txt), rank: extractRank(txt), source: 'comment' };
      }
      if (
        /(?:\bcongrats?\b|\bcongratulations?\b|\bwelcome\b|\bseen\b|\bfound\b|\bmade(?:\s+it)?\b|\byour\s+photo\s+(?:is|was|made))\s+(?:on|for|to|in)\s+(?:flickr\s+)?explore\b/i.test(txt) ||
        /(?:\bbravo\b|\bf[ée]licitations?\b|\bvu[es]?\b|\bs[ée]lectionn[ée]e?\b|\bpubli[ée]e?\b)\s+(?:pour\s+l['’]?|pour\s+|sur\s+l['’]?|sur\s+|dans\s+l['’]?|dans\s+)?explore\b/i.test(txt) ||
        /(?:\bin\s+explore\s*!|\bexplored\s*!|\bexplore\s*#\d{1,3}\b|\bexplored\s*#\d{1,3}\b)/i.test(txt)
      ) {
        return { date: extractDate(txt), rank: extractRank(txt), source: 'comment' };
      }
    }

    for (const tg of ph.tags || []) {
      const low = String(tg || '').trim().toLowerCase();
      if (low === 'explored' || low === 'inexplore' || low === 'flickrexplore' || low === 'in explore') {
        return { date: '', rank: null, source: 'tag' };
      }
    }

    for (const alb of albums || []) {
      const name = String(alb || '').trim();
      if (/^(?:(?:mes|my|flickr|in)\s+)?explore[ds]?(?:\s+\d{4})?$/i.test(name) || /\b(?:in\s*explore|explored|flickr\s*explore)\b/i.test(name)) {
        return { date: '', rank: null, source: 'album' };
      }
    }

    return null;
  };

  const photos = Object.values(photosMap);
  const photoToAlbums = new Map();
  for (const alb of albumsList) {
    for (const pid of alb.photoIds || []) {
      if (!photoToAlbums.has(pid)) photoToAlbums.set(pid, []);
      photoToAlbums.get(pid).push(alb.title);
    }
  }

  // Given likes aggregated by owner NSID
  const givenByOwner = new Map();
  for (const g of givenList) {
    const id = g.owner;
    if (!givenByOwner.has(id)) {
      givenByOwner.set(id, {
        nsid: id,
        name: g.ownername || id,
        countAll: 0,
        countPeriod: 0,
        lastGiven: 0,
        photos: []
      });
    }
    const rec = givenByOwner.get(id);
    rec.countAll++;
    if (g.favedate >= bounds.startSec && g.favedate <= bounds.endSec) {
      rec.countPeriod++;
    }
    if (g.favedate > rec.lastGiven) rec.lastGiven = g.favedate;
    rec.photos.push({
      photoId: g.photoId,
      title: g.title || 'Sans titre',
      favedate: Number(g.favedate || 0),
      urlM: g.urlM || '',
      urlQ: g.urlQ || '',
      urlPage: `https://www.flickr.com/photos/${encodeURIComponent(id)}/${encodeURIComponent(g.photoId)}/`
    });
  }
  for (const rec of givenByOwner.values()) {
    rec.photos.sort((a, b) => b.favedate - a.favedate);
  }

  // First pass: find each fan's global first-ever like, all-time totals, hot/archive totals, binge sessions
  const fansMap = new Map();
  const ensureFan = (nsid, info = {}) => {
    if (!fansMap.has(nsid)) {
      const contact = contactsMap[nsid];
      const name = info.username || contact?.username || nsid;
      const real = info.realname || contact?.realname || '';
      const iconserver = info.iconserver || contact?.iconserver || '0';
      const iconfarm = info.iconfarm || contact?.iconfarm || 0;
      fansMap.set(nsid, {
        nsid,
        name,
        real,
        initials: initialsForName(real || name),
        color: colorForId(nsid),
        avatarUrl: buildBuddyIconUrl(nsid, iconserver, iconfarm),
        profileUrl: buildProfileUrl(nsid),
        following: Boolean(contact),
        givenLikes: givenByOwner.get(nsid)?.countAll || 0,
        givenLikesPeriod: givenByOwner.get(nsid)?.countPeriod || 0,
        givenPhotos: givenByOwner.get(nsid)?.photos || [],
        likesAll: 0,
        likesPeriod: 0,
        commentsAll: 0,
        commentsPeriod: 0,
        hotLikesAll: 0,
        hotLikesPeriod: 0,
        firstSeen: Infinity,
        firstPhotoId: null,
        lastSeen: 0,
        lastLikeReceived: 0,
        periodEvents: [],
        allEvents: [],
        albumCounts: new Map(),
        tagCounts: new Map(),
        likedPhotos: [],
        bingeCount: 0,
        bingeMinutes: 0,
        bingeDate: 0
      });
    }
    return fansMap.get(nsid);
  };

  let allEventsMinSec = Infinity;
  let totalLikesPeriod = 0;
  let prevPeriodLikes = 0;
  let hotLikesPeriod = 0;
  let archiveLikesPeriod = 0;

  const photoStats = new Map();
  for (const ph of photos) {
    const phAlbums = photoToAlbums.get(ph.id) || [];
    photoStats.set(ph.id, {
      ...ph,
      albums: phAlbums,
      explore: storedExploreHits[ph.id] || detectExploreForPhoto(ph, phAlbums) || null,
      likesPeriod: 0,
      likesAll: 0,
      commentsPeriod: 0,
      commentsAll: 0,
      newFansCount: 0,
      hotLikes: 0
    });
  }

  // Collect all favorite events
  const periodFaveEvents = [];
  for (const ph of photos) {
    const faves = favoritesMap[ph.id] || [];
    const pStat = photoStats.get(ph.id);
    const albs = pStat.albums;
    for (const f of faves) {
      const ts = Number(f.favedate || 0);
      if (ts > 0 && ts < allEventsMinSec) allEventsMinSec = ts;
      const fan = ensureFan(f.nsid, f);
      const isHot = ph.dateUpload > 0 && ts > 0 && ts - ph.dateUpload <= HOT_WINDOW_SEC;

      fan.likesAll++;
      if (isHot) fan.hotLikesAll++;
      if (ts > 0 && ts < fan.firstSeen) {
        fan.firstSeen = ts;
        fan.firstPhotoId = ph.id;
      }
      if (ts > fan.lastSeen) fan.lastSeen = ts;
      if (ts > fan.lastLikeReceived) fan.lastLikeReceived = ts;
      fan.allEvents.push(ts);
      fan.likedPhotos.push({ photoId: ph.id, title: ph.title, urlM: ph.urlM, urlQ: ph.urlQ, urlPage: ph.urlPage, favedate: ts, albums: albs, explore: pStat.explore });

      for (const a of albs) fan.albumCounts.set(a, (fan.albumCounts.get(a) || 0) + 1);
      for (const t of ph.tags || []) fan.tagCounts.set(t, (fan.tagCounts.get(t) || 0) + 1);

      pStat.likesAll++;
      if (isHot) pStat.hotLikes++;

      const inPeriod = bounds.isAll || (ts >= bounds.startSec && ts <= bounds.endSec);
      if (inPeriod) {
        totalLikesPeriod++;
        if (isHot) hotLikesPeriod++;
        else archiveLikesPeriod++;
        fan.likesPeriod++;
        if (isHot) fan.hotLikesPeriod++;
        fan.periodEvents.push(ts);
        pStat.likesPeriod++;
        periodFaveEvents.push({ ts, nsid: f.nsid, photoId: ph.id });
      } else if (!bounds.isAll && ts >= bounds.prevStartSec && ts < bounds.prevEndSec) {
        prevPeriodLikes++;
      }
    }
  }

  // Comments aggregation
  const recentComments = [];
  let totalCommentsPeriod = 0;
  const commentersPeriodSet = new Set();

  for (const ph of photos) {
    const comms = commentsMap[ph.id] || [];
    const pStat = photoStats.get(ph.id);
    for (const c of comms) {
      if (c.author === dataset?.user?.nsid) continue; // exclude own replies
      const ts = Number(c.datecreate || 0);
      const fan = ensureFan(c.author, { username: c.authorname, realname: c.realname });
      if (ts > 0 && ts < fan.firstSeen) {
        fan.firstSeen = ts;
        if (!fan.firstPhotoId) fan.firstPhotoId = ph.id;
      }
      if (ts > fan.lastSeen) fan.lastSeen = ts;
      fan.commentsAll++;
      pStat.commentsAll++;
      const inPeriod = bounds.isAll || (ts >= bounds.startSec && ts <= bounds.endSec);
      if (inPeriod) {
        totalCommentsPeriod++;
        fan.commentsPeriod++;
        pStat.commentsPeriod++;
        commentersPeriodSet.add(c.author);
        recentComments.push({
          id: c.id,
          fanId: c.author,
          fanName: fan.name,
          photoId: ph.id,
          photoTitle: ph.title,
          photoUrl: ph.urlPage,
          datecreate: ts,
          text: c.content
        });
      }
    }
  }
  recentComments.sort((a, b) => b.datecreate - a.datecreate);

  // Attribute "new-fan magnet" count to each fan's very first liked photo
  let uniqueFansPeriod = 0;
  let newFansPeriod = 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const churnCutoff = bounds.isAll ? nowSec - 90 * DAY_SEC : bounds.startSec;

  const fansList = [];
  for (const fan of fansMap.values()) {
    const isNewInPeriod =
      fan.firstSeen !== Infinity &&
      (bounds.isAll ? false : fan.firstSeen >= bounds.startSec && fan.firstSeen <= bounds.endSec);

    if (fan.likesPeriod > 0) {
      uniqueFansPeriod++;
      if (isNewInPeriod) newFansPeriod++;
    }

    if (fan.firstPhotoId && photoStats.has(fan.firstPhotoId)) {
      const firstInScope = bounds.isAll || (fan.firstSeen >= bounds.startSec && fan.firstSeen <= bounds.endSec);
      if (firstInScope) {
        photoStats.get(fan.firstPhotoId).newFansCount++;
      }
    }

    // Detect binge session (sliding window of 30 min on periodEvents, or allEvents if 'all')
    const evs = (bounds.isAll ? fan.allEvents : fan.periodEvents).filter((t) => t > 0).sort((a, b) => a - b);
    let bestCount = 0;
    let bestSpan = 0;
    let bestDate = 0;
    let left = 0;
    for (let right = 0; right < evs.length; right++) {
      while (evs[right] - evs[left] > BINGE_WINDOW_SEC) left++;
      const count = right - left + 1;
      if (count > bestCount) {
        bestCount = count;
        bestSpan = Math.max(1, Math.round((evs[right] - evs[left]) / 60));
        bestDate = evs[right];
      }
    }
    if (bestCount >= BINGE_MIN_LIKES) {
      fan.bingeCount = bestCount;
      fan.bingeMinutes = bestSpan;
      fan.bingeDate = bestDate;
    }

    fan.hotPct = fan.likesAll > 0 ? Math.round((fan.hotLikesAll / fan.likesAll) * 100) : 0;
    fan.isNew = isNewInPeriod;
    fan.isBinge = fan.bingeCount >= BINGE_MIN_LIKES;
    fan.isChurn = fan.likesAll >= 5 && fan.lastSeen > 0 && fan.lastSeen < churnCutoff && fan.likesPeriod === 0;

    fan.topAlbums = [...fan.albumCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count, pct: Math.round((count / Math.max(fan.likesAll, 1)) * 100) }));

    fan.topTags = [...fan.tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));

    fan.likedPhotos.sort((a, b) => b.favedate - a.favedate);
    fansList.push(fan);
  }

  // Posted photos in period
  const postedPhotosInPeriod = photos.filter((ph) =>
    bounds.isAll ? true : ph.dateUpload >= bounds.startSec && ph.dateUpload <= bounds.endSec
  );

  // Evolution buckets (likes returning vs new + posted photos)
  const buckets = getBucketSpec(bounds, allEventsMinSec);
  for (const ev of periodFaveEvents) {
    const fan = fansMap.get(ev.nsid);
    const isNew = fan && !bounds.isAll && fan.firstSeen >= bounds.startSec && fan.firstSeen <= bounds.endSec;
    for (const b of buckets) {
      if (ev.ts >= b.start && ev.ts < b.end) {
        if (isNew) b.newFanLikes++;
        else b.returningLikes++;
        break;
      }
    }
  }
  for (const ph of postedPhotosInPeriod) {
    for (const b of buckets) {
      if (ph.dateUpload >= b.start && ph.dateUpload < b.end) {
        b.postedPhotos++;
        break;
      }
    }
  }

  // One-way accounts ("Sans retour"): liked by you, 0 likes ever received OR last received like > 1 year ago
  const ONE_YEAR_SEC = 365 * DAY_SEC;
  const oneYearCutoff = nowSec - ONE_YEAR_SEC;
  const oneWayMap = new Map();
  for (const [nsid, g] of givenByOwner.entries()) {
    if (g.countAll <= 0) continue;
    const fan = fansMap.get(nsid);
    const received = fan?.likesAll || 0;
    const lastReceivedLike = fan?.lastLikeReceived || 0;
    const isZeroBack = received === 0;
    const isStaleBack = received > 0 && lastReceivedLike > 0 && lastReceivedLike < oneYearCutoff;
    if (isZeroBack || isStaleBack) {
      const contact = contactsMap[nsid];
      const displayName = contact?.username || fan?.name || g.name || nsid;
      const realName = contact?.realname || fan?.real || '';
      oneWayMap.set(nsid, {
        nsid,
        name: displayName,
        real: realName,
        initials: initialsForName(realName || displayName),
        color: colorForId(nsid),
        avatarUrl: fan?.avatarUrl || (contact ? buildBuddyIconUrl(nsid, contact.iconserver, contact.iconfarm) : ''),
        profileUrl: buildProfileUrl(nsid),
        following: Boolean(contact),
        isPrivate: Boolean(contact?.isPrivate),
        givenLikes: g.countAll,
        givenPhotos: g.photos || [],
        receivedLikes: received,
        lastReceivedLike,
        isStaleReturn: isStaleBack,
        lastGiven: g.lastGiven
      });
    }
  }
  const oneWayAccounts = [...oneWayMap.values()].sort((a, b) => b.givenLikes - a.givenLikes);

  // Unfollowed active fans, mutual active fans, silent follows
  const unfollowedFans = fansList
    .filter((f) => !f.following && f.likesPeriod > 0)
    .sort((a, b) => b.likesPeriod - a.likesPeriod || b.likesAll - a.likesAll);

  const mutualFans = fansList
    .filter((f) => f.following && f.likesPeriod > 0)
    .sort((a, b) => b.likesPeriod - a.likesPeriod || b.likesAll - a.likesAll);

  const silentContacts = Object.values(contactsMap)
    .filter((c) => {
      const fan = fansMap.get(c.nsid);
      return !fan || fan.likesPeriod === 0;
    })
    .map((c) => {
      const fan = fansMap.get(c.nsid);
      const given = givenByOwner.get(c.nsid);
      return {
        nsid: c.nsid,
        name: c.username || c.nsid,
        real: c.realname || '',
        initials: initialsForName(c.realname || c.username),
        color: colorForId(c.nsid),
        avatarUrl: buildBuddyIconUrl(c.nsid, c.iconserver, c.iconfarm),
        profileUrl: buildProfileUrl(c.nsid),
        following: true,
        isPrivate: Boolean(c.isPrivate),
        likesAll: fan?.likesAll || 0,
        givenLikes: given?.countAll || 0,
        givenPhotos: given?.photos || [],
        lastSeen: fan?.lastSeen || 0,
        lastGiven: given?.lastGiven || 0
      };
    })
    .sort((a, b) => b.givenLikes - a.givenLikes || b.likesAll - a.likesAll);

  const churnFans = fansList
    .filter((f) => f.isChurn)
    .sort((a, b) => b.likesAll - a.likesAll);

  const bingeFans = fansList
    .filter((f) => f.isBinge)
    .sort((a, b) => b.bingeCount - a.bingeCount);

  // Albums stats (on period)
  const albumsStats = albumsList
    .map((alb) => {
      let likesPeriod = 0;
      let likesAll = 0;
      const fanCounts = new Map();
      for (const pid of alb.photoIds || []) {
        const ps = photoStats.get(pid);
        if (!ps) continue;
        likesPeriod += ps.likesPeriod;
        likesAll += ps.likesAll;
        for (const f of favoritesMap[pid] || []) {
          if (bounds.isAll || (f.favedate >= bounds.startSec && f.favedate <= bounds.endSec)) {
            fanCounts.set(f.nsid, (fanCounts.get(f.nsid) || 0) + 1);
          }
        }
      }
      const topFans = [...fanCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([nsid, count]) => ({ nsid, name: fansMap.get(nsid)?.name || nsid, count }));
      const count = (alb.photoIds || []).length || alb.photoCount || 1;
      return {
        id: alb.id,
        name: alb.title,
        photos: count,
        likes: likesPeriod,
        likesAll,
        avg: Number((likesAll / Math.max(count, 1)).toFixed(1)),
        topFans
      };
    })
    .sort((a, b) => b.likes - a.likes || b.likesAll - a.likesAll);

  // Tags stats (on period)
  const tagMap = new Map();
  for (const ph of photos) {
    const faves = favoritesMap[ph.id] || [];
    const inPeriodFaves = bounds.isAll
      ? faves
      : faves.filter((f) => f.favedate >= bounds.startSec && f.favedate <= bounds.endSec);
    if (!inPeriodFaves.length) continue;
    for (const tag of ph.tags || []) {
      if (!tagMap.has(tag)) tagMap.set(tag, { tag, likes: 0, fans: new Set() });
      const entry = tagMap.get(tag);
      entry.likes += inPeriodFaves.length;
      for (const f of inPeriodFaves) entry.fans.add(f.nsid);
    }
  }
  const tagsStats = [...tagMap.values()]
    .map((t) => ({ tag: t.tag, likes: t.likes, fans: t.fans.size }))
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 20);
  const maxTagLikes = tagsStats[0]?.likes || 1;
  tagsStats.forEach((t) => {
    t.pct = Math.max(6, Math.round((t.likes / maxTagLikes) * 100));
  });

  // Engagement average (likesAll / views on photos with views > 0)
  let sumViews = 0;
  let sumLikesForViews = 0;
  for (const ps of photoStats.values()) {
    if (ps.views > 0) {
      sumViews += ps.views;
      sumLikesForViews += ps.likesAll;
    }
  }
  const avgEngagementPct = sumViews > 0 ? Number(((sumLikesForViews / sumViews) * 100).toFixed(1)) : 0;

  const deltaPct =
    !bounds.isAll && prevPeriodLikes > 0
      ? Math.round(((totalLikesPeriod - prevPeriodLikes) / prevPeriodLikes) * 100)
      : null;

  const hotPct = totalLikesPeriod > 0 ? Math.round((hotLikesPeriod / totalLikesPeriod) * 100) : 0;
  const archivePct = totalLikesPeriod > 0 ? 100 - hotPct : 0;
  const newSharePct = uniqueFansPeriod > 0 ? Math.round((newFansPeriod / uniqueFansPeriod) * 100) : 0;
  const returningSharePct = uniqueFansPeriod > 0 ? 100 - newSharePct : 0;

  const top6Fans = fansList
    .filter((f) => f.likesPeriod > 0)
    .sort((a, b) => b.likesPeriod - a.likesPeriod || b.likesAll - a.likesAll)
    .slice(0, 6);

  return {
    bounds,
    overview: {
      totalPhotos: photos.length,
      totalLikesPeriod,
      deltaPct,
      postedPhotos: postedPhotosInPeriod.length,
      uniqueFansPeriod,
      totalUniqueFansAll: fansList.length,
      newFansPeriod,
      newSharePct,
      returningSharePct,
      totalCommentsPeriod,
      commentersCount: commentersPeriodSet.size,
      avgEngagementPct,
      topAlbumName: albumsStats[0]?.name || '—',
      hotPct,
      archivePct
    },
    buckets,
    fansList,
    fansMap,
    top6Fans,
    oneWayAccounts,
    oneWayMap,
    unfollowedFans,
    mutualFans,
    silentContacts,
    churnFans,
    bingeFans,
    photosList: [...photoStats.values()],
    albumsStats,
    tagsStats,
    recentComments
  };
}
