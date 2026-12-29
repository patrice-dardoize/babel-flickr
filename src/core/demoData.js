/**
 * Generates a realistic offline demo dataset modeled after a ~1,420 public-photo Pro account
 * so users can immediately explore all 8 analytics views before entering their Flickr API key.
 */
export function buildDemoDataset() {
  const nowSec = Math.floor(Date.now() / 1000);
  const DAY = 86400;

  const fanProfiles = [
    { nsid: '1001@N01', username: 'Claire_Lumiere', realname: 'Claire Moreau', following: true, weight: 10, hotBias: 0.85, given: 48 },
    { nsid: '1002@N01', username: 'NordicFrames', realname: 'Erik Lindqvist', following: false, weight: 8, hotBias: 0.72, given: 4 },
    { nsid: '1003@N01', username: 'StreetVibes_Tokyo', realname: 'Kenji Sato', following: false, weight: 6, hotBias: 0.15, binge: true, given: 0 },
    { nsid: '1004@N01', username: 'Atelier_Argentique', realname: 'Julien Mercier', following: true, weight: 7, hotBias: 0.90, given: 62 },
    { nsid: '1005@N01', username: 'Sophie_Wander', realname: 'Sophie Bernard', following: false, weight: 5, hotBias: 0.64, given: 2 },
    { nsid: '1006@N01', username: 'MonoChrome_Lab', realname: 'Marc Delacroix', following: false, weight: 5, hotBias: 0.12, binge: true, given: 0 },
    { nsid: '1007@N01', username: 'Elena_Optics', realname: 'Elena Rossi', following: true, weight: 4, hotBias: 0.78, given: 35 },
    { nsid: '1008@N01', username: 'Vieux_Boitier', realname: 'Patrick Lefèvre', following: true, weight: 4, hotBias: 0.80, churn: true, given: 19 },
    { nsid: '1009@N01', username: 'Lukas_Light', realname: 'Lukas Weber', following: false, weight: 3, hotBias: 0.74, churn: true, given: 6 },
    { nsid: '1010@N01', username: 'PhotoClub_Lyon', realname: 'Collectif Lyon', following: true, weight: 3, hotBias: 0.68, churn: true, staleYear: true, given: 14 },
    { nsid: '1011@N01', username: 'Bzh_Horizon', realname: 'Yann Kerouac', following: false, weight: 3, hotBias: 0.60, given: 0 },
    { nsid: '1012@N01', username: 'UrbanLines_CH', realname: 'Nadia Keller', following: true, weight: 3, hotBias: 0.82, given: 21 }
  ];

  const oneWayProfiles = [
    { nsid: '2001@N02', username: 'Alpine_Raw', realname: 'Thomas Berger', given: 64 },
    { nsid: '2002@N02', username: 'Minimal_Berlin', realname: 'Hanna Koch', given: 47 },
    { nsid: '2003@N02', username: 'Leica_Streets', realname: 'David Chen', given: 39 },
    { nsid: '2004@N02', username: 'Oceanic_Dusk', realname: 'Camille Laurent', given: 28 },
    { nsid: '2005@N02', username: 'Analog_Milan', realname: 'Matteo Conti', given: 21 }
  ];

  const albumDefs = [
    { id: 'alb1', title: 'Architecture Nocturne', tags: ['architecture', 'nuit', 'minimalisme'] },
    { id: 'alb2', title: 'Côte Sauvage', tags: ['paysage', 'mer', 'brume'] },
    { id: 'alb3', title: 'Brume Matinale', tags: ['brume', 'minimalisme', 'monochrome'] },
    { id: 'alb4', title: 'Paris 35mm', tags: ['street', '35mm', 'monochrome'] },
    { id: 'alb5', title: 'Portraits & Lumières', tags: ['portrait', 'lumiere', 'argentique'] }
  ];

  const titles = [
    'Pont Alexandre III sous la brume', 'Néon Pigalle — 23h40', 'Falaise d’Étretat, marée basse',
    'Ombre Géométrique #12', 'Café de Flore — 35mm Tri-X', 'Horizon Blanc, Cap Finistère',
    'Reflets de Pluie sur le quai', 'Gare du Nord 06h15', 'Phare isolé dans la houle',
    'Escalier Montmartre', 'Silhouettes au petit matin', 'Verrière du Grand Palais'
  ];

  const photos = {};
  const favorites = {};
  const comments = {};
  const albums = albumDefs.map((a) => ({ id: a.id, title: a.title, description: '', photoCount: 0, photoIds: [] }));

  // Generate 72 rich demo photos spread across the past 18 months
  for (let i = 0; i < 72; i++) {
    const pid = String(900000 + i);
    const albIdx = i % albums.length;
    const albDef = albumDefs[albIdx];
    const ageDays = Math.round((i / 72) * 520) + 2;
    const dateUpload = nowSec - ageDays * DAY;
    const views = 420 + ((i * 197) % 1950);

    photos[pid] = {
      id: pid,
      title: `${titles[i % titles.length]}${i >= titles.length ? ' #' + (Math.floor(i / titles.length) + 1) : ''}`,
      dateUpload,
      dateTaken: new Date(dateUpload * 1000).toISOString().slice(0, 10),
      views,
      countFaves: 0,
      countComments: 0,
      tags: [...albDef.tags],
      urlSq: '',
      urlQ: '',
      urlM: '',
      urlPage: `https://www.flickr.com/`,
      favesLoaded: true,
      favesSyncedCount: 0,
      commentsLoaded: true,
      commentsSyncedCount: 0
    };
    albums[albIdx].photoIds.push(pid);
    albums[albIdx].photoCount++;

    const fList = [];
    for (const fp of fanProfiles) {
      // Deterministic pseudo-random inclusion
      const seed = (i * 37 + fp.nsid.charCodeAt(3) * 13) % 11;
      if (seed >= fp.weight) continue;

      let favedate;
      if (fp.staleYear) {
        if (ageDays < 410) continue;
        favedate = Math.min(nowSec - 425 * DAY, dateUpload + 18 * 3600);
      } else if (fp.churn) {
        if (ageDays < 115) continue;
        favedate = Math.min(nowSec - 125 * DAY, dateUpload + 18 * 3600);
      } else if (fp.binge && i < 18) {
        // Binge cluster: 8+ photos liked within 14 minutes 6 days ago
        favedate = nowSec - 6 * DAY + i * 75;
      } else {
        const isHot = ((i + fp.nsid.charCodeAt(3)) % 10) / 10 < fp.hotBias;
        favedate = isHot
          ? Math.min(nowSec - 3600, dateUpload + (2 + (i % 36)) * 3600)
          : Math.min(nowSec - 3600, dateUpload + (15 + (i % 90)) * DAY);
      }
      fList.push({
        nsid: fp.nsid,
        username: fp.username,
        realname: fp.realname,
        favedate,
        iconserver: '0',
        iconfarm: 0
      });
    }
    favorites[pid] = fList;
    photos[pid].countFaves = fList.length;
    photos[pid].favesSyncedCount = fList.length;

    const cList = [];
    if (i % 3 === 0) {
      const sampleTexts = [
        'Superbe grain sur les hautes lumières, le contraste fonctionne à merveille !',
        'La diagonale d’ombre découpe parfaitement la façade, bravo.',
        'Atmosphère incroyable, on sent presque le vent salin.',
        'Cette douceur dans les tons froids est magnifique.',
        'Superbe composition minimale, j’adore la lumière.'
      ];
      const author = fanProfiles[i % 5];
      cList.push({
        id: `c_${pid}_1`,
        author: author.nsid,
        authorname: author.username,
        realname: author.realname,
        datecreate: Math.min(nowSec - 1800, dateUpload + 14 * 3600),
        content: sampleTexts[i % sampleTexts.length]
      });
    }
    comments[pid] = cList;
    photos[pid].countComments = cList.length;
    photos[pid].commentsSyncedCount = cList.length;
  }

  const contacts = {};
  for (const fp of fanProfiles.filter((f) => f.following)) {
    contacts[fp.nsid] = { nsid: fp.nsid, username: fp.username, realname: fp.realname, iconserver: '0', iconfarm: 0 };
  }
  for (const ow of oneWayProfiles) {
    contacts[ow.nsid] = { nsid: ow.nsid, username: ow.username, realname: ow.realname, iconserver: '0', iconfarm: 0 };
  }

  const givenFavorites = [];
  for (const ow of oneWayProfiles) {
    for (let k = 0; k < ow.given; k++) {
      givenFavorites.push({
        photoId: `g_${ow.nsid}_${k}`,
        owner: ow.nsid,
        ownername: ow.username,
        title: `Photo #${k + 1}`,
        favedate: nowSec - (k * 4 + 2) * DAY,
        urlQ: ''
      });
    }
  }
  for (const fp of fanProfiles) {
    for (let k = 0; k < (fp.given || 0); k++) {
      givenFavorites.push({
        photoId: `g_${fp.nsid}_${k}`,
        owner: fp.nsid,
        ownername: fp.username,
        title: `Photo #${k + 1}`,
        favedate: nowSec - (k * 5 + 1) * DAY,
        urlQ: ''
      });
    }
  }

  const channels = [
    { id: 'ch_arch',  name: 'Architecture & Nuit', color: '#38bdf8' },
    { id: 'ch_land',  name: 'Paysages & Mer', color: '#34d399' },
    { id: 'ch_bw',    name: 'Noir & Blanc', color: '#a78bfa' },
    { id: 'ch_str',   name: 'Street 35mm', color: '#f472b6' },
    { id: 'ch_min',   name: 'Minimalisme', color: '#fbbf24' },
    { id: 'ch_paris', name: 'Paris & Île-de-France', color: '#fb7185' },
    { id: 'ch_port',  name: 'Portraits & Humains', color: '#22d3ee' },
    { id: 'ch_conc',  name: 'Concours & Top Groupes', color: '#818cf8' }
  ];

  const groups = [
    { id: 'g1',  name: 'Minimalist Architecture',     members: 48200,  poolCount: 182400, limit: '2/j',      moderated: false },
    { id: 'g2',  name: 'Night Photography Club',      members: 92400,  poolCount: 412000, limit: '3/j',      moderated: false },
    { id: 'g3',  name: 'Black & White Fine Art',      members: 134000, poolCount: 685000, limit: '1/j',      moderated: true  },
    { id: 'g4',  name: 'Paris Street Photography',    members: 61800,  poolCount: 294100, limit: '2/j',      moderated: false },
    { id: 'g5',  name: 'Wild Coastlines & Seascapes', members: 39500,  poolCount: 156000, limit: 'Illimité', moderated: false },
    { id: 'g6',  name: 'Misty Morning Landscapes',    members: 27100,  poolCount: 98400,  limit: '2/j',      moderated: false },
    { id: 'g7',  name: 'Monochrome Shadows',          members: 18900,  poolCount: 74200,  limit: '5/sem',    moderated: true  },
    { id: 'g8',  name: 'Paris Nocturne & Reflets',    members: 31400,  poolCount: 118500, limit: '2/j',      moderated: false },
    { id: 'g9',  name: 'Human Portraits Natural Light', members: 76200, poolCount: 342000, limit: '1/j',     moderated: false },
    { id: 'g10', name: 'Reflections in Urban Rain',   members: 22300,  poolCount: 83900,  limit: '2/j',      moderated: false },
    { id: 'g11', name: 'Analog 35mm Tri-X Lovers',    members: 15600,  poolCount: 61200,  limit: 'Illimité', moderated: false },
    { id: 'g12', name: 'France Photographie Pro',     members: 54900,  poolCount: 215000, limit: '1/j',      moderated: true  }
  ];

  const groupChannelMap = {
    g1: ['ch_arch', 'ch_bw', 'ch_min'],
    g2: ['ch_arch', 'ch_conc'],
    g3: ['ch_bw', 'ch_str', 'ch_conc'],
    g4: ['ch_str', 'ch_paris'],
    g5: ['ch_land'],
    g6: ['ch_land', 'ch_bw'],
    g7: ['ch_bw', 'ch_min'],
    g8: ['ch_paris', 'ch_arch'],
    g9: ['ch_port'],
    g10: [],
    g11: [],
    g12: []
  };

  const exploreHits = {};
  if (photos['900000']) {
    exploreHits['900000'] = {
      date: new Date((photos['900000'].dateUpload + DAY) * 1000).toISOString().slice(0, 10),
      rank: 38,
      source: 'api'
    };
  }
  if (photos['900002']) {
    exploreHits['900002'] = {
      date: new Date((photos['900002'].dateUpload + DAY) * 1000).toISOString().slice(0, 10),
      rank: 114,
      source: 'api'
    };
  }

  const photoPools = {};
  Object.keys(photos).forEach((pid, idx) => {
    const cnt = (idx * 3 + 2) % (groups.length + 1);
    photoPools[pid] = groups.slice(0, cnt).map((g) => ({ id: g.id, name: g.name }));
  });

  const groupUserStats = {};
  const demoDayOffsets = [3, 40, 1, 21, 98, 76, 540, 57, 680, null, 508, null];
  const demoPhotoCounts = [18, 12, 31, 9, 6, 7, 3, 11, 2, 0, 1, 0];
  groups.forEach((g, idx) => {
    const off = demoDayOffsets[idx % demoDayOffsets.length];
    const cnt = demoPhotoCounts[idx % demoPhotoCounts.length];
    groupUserStats[g.id] = {
      count: cnt,
      lastPostedAt: off === null ? 0 : nowSec - off * 86400,
      fetchedAt: Date.now()
    };
  });

  return {
    version: 1,
    isDemo: true,
    syncedAt: Date.now(),
    user: {
      nsid: 'demo@N00',
      username: 'MonCompteDemo',
      realname: 'Mode Démo',
      isPro: true,
      photoCount: 72
    },
    photos,
    favorites,
    comments,
    albums,
    contacts,
    givenFavorites,
    groups,
    channels,
    groupChannelMap,
    photoPools,
    groupUserStats,
    exploreHits,
    exploreCheckedDates: {},
    followersStats: {
      count: 1482,
      following: 312,
      source: 'demo',
      fetchedAt: Date.now()
    },
    followersHistory: [
      { ts: Date.now() - 150 * 86400 * 1000, count: 1418 },
      { ts: Date.now() - 120 * 86400 * 1000, count: 1431 },
      { ts: Date.now() - 90 * 86400 * 1000, count: 1440 },
      { ts: Date.now() - 60 * 86400 * 1000, count: 1455 },
      { ts: Date.now() - 30 * 86400 * 1000, count: 1468 },
      { ts: Date.now() - 7 * 86400 * 1000, count: 1476 },
      { ts: Date.now(), count: 1482 }
    ],
    feedSyncedAt: Date.now(),
    feedPhotos: [
      { id: 'demo_fp_1', owner: '1001@N01', ownername: 'Claire_Lumiere', iconserver: '0', iconfarm: 0, title: 'Façade géométrique — 50mm', dateUpload: nowSec - 3600, views: 318, countFaves: 42, countComments: 5, tags: ['minimalisme', 'architecture'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_1b', owner: '1001@N01', ownername: 'Claire_Lumiere', iconserver: '0', iconfarm: 0, title: 'Verrière matinale — Lignes', dateUpload: nowSec - 2 * 3600, views: 290, countFaves: 38, countComments: 4, tags: ['architecture', 'lumiere'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_1c', owner: '1001@N01', ownername: 'Claire_Lumiere', iconserver: '0', iconfarm: 0, title: 'Passerelle dans la brume', dateUpload: nowSec - 2.5 * 3600, views: 412, countFaves: 51, countComments: 6, tags: ['brume', 'minimalisme'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_1d', owner: '1001@N01', ownername: 'Claire_Lumiere', iconserver: '0', iconfarm: 0, title: 'Reflet d’automne sur la Loire', dateUpload: nowSec - 3 * 3600, views: 790, countFaves: 91, countComments: 12, tags: ['reflet', 'brume'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_2', owner: '1004@N01', ownername: 'Atelier_Argentique', iconserver: '0', iconfarm: 0, title: 'Café du matin — Leica M6 Tri-X', dateUpload: nowSec - 3.5 * 3600, views: 640, countFaves: 76, countComments: 9, tags: ['35mm', 'monochrome'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_2b', owner: '1004@N01', ownername: 'Atelier_Argentique', iconserver: '0', iconfarm: 0, title: 'Ombres de Belleville — 400 ISO', dateUpload: nowSec - 4 * 3600, views: 470, countFaves: 58, countComments: 7, tags: ['argentique', 'street'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_3', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Sommet du Cervin à l’aube #1', dateUpload: nowSec - 4.2 * 3600, views: 1290, countFaves: 118, countComments: 11, tags: ['montagne', 'aube'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_4', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Glacier d’Aletsch — Brume bleue #2', dateUpload: nowSec - 4.5 * 3600, views: 870, countFaves: 89, countComments: 6, tags: ['glacier', 'alpes'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_5', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Refuge des Écrins sous les étoiles #3', dateUpload: nowSec - 5 * 3600, views: 1040, countFaves: 103, countComments: 8, tags: ['nuit', 'etoiles'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_6', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Arête enneigée — Vent du Nord #4', dateUpload: nowSec - 5.2 * 3600, views: 690, countFaves: 74, countComments: 4, tags: ['neige', 'alpes'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_7', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Vallée d’Aoste — Derniers rayons #5', dateUpload: nowSec - 5.8 * 3600, views: 740, countFaves: 82, countComments: 5, tags: ['montagne', 'crepuscule'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_8', owner: '1007@N01', ownername: 'Elena_Optics', iconserver: '0', iconfarm: 0, title: 'Oliviers au matin — Toscane', dateUpload: nowSec - 6 * 3600, views: 520, countFaves: 64, countComments: 7, tags: ['paysage', 'lumiere'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_9', owner: '2003@N02', ownername: 'Leica_Streets', iconserver: '0', iconfarm: 0, title: 'Passage piéton 21h — Soho', dateUpload: nowSec - 9 * 3600, views: 480, countFaves: 54, countComments: 4, tags: ['street', 'nuit'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' },
      { id: 'demo_fp_10', owner: '1008@N01', ownername: 'Vieux_Boitier', iconserver: '0', iconfarm: 0, title: 'Côte de granit rose — Pose longue', dateUpload: nowSec - 24 * 3600, views: 410, countFaves: 47, countComments: 3, tags: ['mer', 'bretagne'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/' }
    ],
    exploreTodaySyncedAt: Date.now(),
    exploreTodayPhotos: [
      { id: 'demo_ex_1', owner: '3001@N03', ownername: 'Nordic_Horizon', iconserver: '0', iconfarm: 0, title: 'Lofoten sous la tempête d’or', dateUpload: nowSec - 5 * 3600, views: 8940, countFaves: 482, countComments: 34, tags: ['norvege', 'tempete'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 1 },
      { id: 'demo_ex_2', owner: '3002@N03', ownername: 'Kyoto_Mist', iconserver: '0', iconfarm: 0, title: 'Bambouseraie d’Arashiyama — 5h45', dateUpload: nowSec - 6 * 3600, views: 7120, countFaves: 396, countComments: 28, tags: ['japon', 'brume'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 2 },
      { id: 'demo_ex_3', owner: '1002@N01', ownername: 'NordicFrames', iconserver: '0', iconfarm: 0, title: 'Fjord d’Oslo — Mer de nuages', dateUpload: nowSec - 7 * 3600, views: 6410, countFaves: 354, countComments: 21, tags: ['fjord', 'brume'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 3 },
      { id: 'demo_fp_1c', owner: '1001@N01', ownername: 'Claire_Lumiere', iconserver: '0', iconfarm: 0, title: 'Passerelle dans la brume', dateUpload: nowSec - 2.5 * 3600, views: 5490, countFaves: 318, countComments: 19, tags: ['brume', 'minimalisme'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 4 },
      { id: 'demo_ex_5', owner: '3005@N03', ownername: 'Wild_Patagonia', iconserver: '0', iconfarm: 0, title: 'Fitz Roy — Premier rayon rose', dateUpload: nowSec - 8 * 3600, views: 4980, countFaves: 289, countComments: 17, tags: ['patagonie', 'aube'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 5 },
      { id: 'demo_ex_6', owner: '3006@N03', ownername: 'Benoit_Macro', iconserver: '0', iconfarm: 0, title: 'Rosée sur toile — 90mm Macro', dateUpload: nowSec - 9 * 3600, views: 4120, countFaves: 247, countComments: 15, tags: ['macro', 'nature'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 6 },
      { id: 'demo_fp_3', owner: '2001@N02', ownername: 'Alpine_Raw', iconserver: '0', iconfarm: 0, title: 'Sommet du Cervin à l’aube #1', dateUpload: nowSec - 4.2 * 3600, views: 3740, countFaves: 221, countComments: 14, tags: ['montagne', 'aube'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 7 },
      { id: 'demo_ex_8', owner: '1003@N01', ownername: 'StreetVibes_Tokyo', iconserver: '0', iconfarm: 0, title: 'Pluie néon sur Shinjuku — 23h', dateUpload: nowSec - 11 * 3600, views: 3290, countFaves: 198, countComments: 11, tags: ['nuit', 'street'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 8 },
      { id: 'demo_ex_9', owner: '3009@N03', ownername: 'Desert_Lines', iconserver: '0', iconfarm: 0, title: 'Crête de dunes — Ombres pures', dateUpload: nowSec - 12 * 3600, views: 2840, countFaves: 176, countComments: 9, tags: ['desert', 'minimalisme'], urlM: '', urlQ: '', urlPage: 'https://www.flickr.com/explore', exploreRank: 9 }
    ]
  };
}
