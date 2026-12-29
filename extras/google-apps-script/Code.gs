/**
 * Babel Flickr — Relais Google Apps Script v3.0.0 (Multi-utilisateurs isolés)
 *
 * Fonctionnalités :
 *   1. Partage sécurisé de la clé API publique de l’application (sans jamais exposer le secret)
 *   2. Compteur Followers & Abonnements (public, sans OAuth)
 *   3. Authentification Flickr OAuth 1.0a isolée par utilisateur (jeton de session 256 bits hashé SHA-256)
 *   4. Like / Unlike en direct (flickr.favorites.add / remove) pour le compte de l’utilisateur connecté
 *   5. Contacts privés (flickr.contacts.getList) & Groupes (flickr.groups.pools.add / remove, flickr.groups.leave)
 *
 * Propriétés du script à renseigner UNE SEULE FOIS (Paramètres du projet > Propriétés du script) :
 *   - FLICKR_API_KEY     : ta clé API Flickr (partagée pour les appels publics de l’appli)
 *   - FLICKR_API_SECRET  : ton secret API Flickr (reste strictement privé sur Google Apps Script)
 */

var RELAY_VERSION = '3.1.0';
var FLICKR_REST_URL = 'https://api.flickr.com/services/rest';
var FLICKR_REQ_TOKEN_URL = 'https://www.flickr.com/services/oauth/request_token';
var FLICKR_AUTH_URL = 'https://www.flickr.com/services/oauth/authorize';
var FLICKR_ACCESS_TOKEN_URL = 'https://www.flickr.com/services/oauth/access_token';
var SESSION_PREFIX = 'sess_';

function doGet(e) {
  return handleRequest((e && e.parameter) ? e.parameter : {});
}

function doPost(e) {
  var params = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
  try {
    if (e && e.postData && e.postData.contents) {
      var body = JSON.parse(e.postData.contents);
      if (body && typeof body === 'object') {
        Object.keys(body).forEach(function (k) {
          if (body[k] !== undefined && body[k] !== null) {
            params[k] = body[k];
          }
        });
      }
    }
  } catch (parseErr) {
    return jsonOut({ ok: false, error: 'Corps JSON invalide : ' + String(parseErr) });
  }
  return handleRequest(params);
}

function handleRequest(params) {
  try {
    var action = String(params.action || 'followers').toLowerCase().trim();
    var props = PropertiesService.getScriptProperties();
    var sessionToken = String(params.sessionToken || '').trim();

    if (action === 'ping' || action === 'oauth_status' || action === 'config') {
      var pubKey = String(props.getProperty('FLICKR_API_KEY') || '').trim();
      var hasSecret = Boolean(String(props.getProperty('FLICKR_API_SECRET') || '').trim());
      var sess = sessionToken ? loadSession(props, sessionToken) : null;
      return jsonOut({
        ok: true,
        service: 'babel-flickr-gas-relay',
        version: RELAY_VERSION,
        multiUser: true,
        publicApiKey: pubKey,
        oauthKeysConfigured: Boolean(pubKey && hasSecret),
        oauthConnected: Boolean(pubKey && hasSecret && sess && sess.token && sess.secret),
        oauthUser: sess ? (sess.username || '') : '',
        oauthNsid: sess ? (sess.nsid || '') : '',
        timestamp: Date.now()
      });
    }

    if (action === 'followers') {
      var rawUser = String(params.user || params.nsid || '').trim();
      if (!rawUser) {
        return jsonOut({ ok: false, error: 'Paramètre "user" manquant (NSID, alias ou profil Flickr).' });
      }
      return jsonOut(fetchFlickrFollowerStats(rawUser));
    }

    if (action === 'oauth_start') {
      return jsonOut(startOAuthFlow(props));
    }

    if (action === 'oauth_verify') {
      var flowId = String(params.flowId || '').trim();
      var verifier = String(params.verifier || params.code || '').replace(/[^0-9a-zA-Z]/g, '').trim();
      if (!flowId) {
        return jsonOut({ ok: false, error: 'Session d’autorisation expirée. Relance la connexion Flickr.' });
      }
      if (!verifier) {
        return jsonOut({ ok: false, error: 'Code de vérification Flickr manquant.' });
      }
      return jsonOut(verifyOAuthFlow(props, flowId, verifier));
    }

    if (action === 'oauth_disconnect') {
      if (sessionToken) {
        deleteSession(props, sessionToken);
      }
      return jsonOut({ ok: true, disconnected: true });
    }

    if (action === 'favorite' || action === 'unfavorite') {
      var photoId = String(params.photo_id || params.photoId || '').trim();
      if (!photoId) {
        return jsonOut({ ok: false, error: 'Identifiant photo manquant.' });
      }
      return jsonOut(toggleFavoriteOnFlickr(props, sessionToken, photoId, action === 'favorite'));
    }

    if (action === 'contacts') {
      var page = Number(params.page || 1);
      var perPage = Math.min(1000, Math.max(10, Number(params.per_page || 1000)));
      var data = callFlickrSignedRest(props, sessionToken, 'GET', 'flickr.contacts.getList', {
        page: String(page),
        per_page: String(perPage)
      });
      return jsonOut({ ok: true, contacts: data.contacts || { contact: [], pages: 1 } });
    }

    if (action === 'publish') {
      var pId = String(params.photo_id || params.photoId || '').trim();
      var gId = String(params.group_id || params.groupId || '').trim();
      if (!pId || !gId) {
        return jsonOut({ ok: false, error: 'Paramètres photo_id et group_id requis.' });
      }
      callFlickrSignedRest(props, sessionToken, 'POST', 'flickr.groups.pools.add', {
        photo_id: pId,
        group_id: gId
      });
      return jsonOut({ ok: true, photoId: pId, groupId: gId });
    }

    if (action === 'remove_from_group' || action === 'unpublish') {
      var rmPhotoId = String(params.photo_id || params.photoId || '').trim();
      var rmGroupId = String(params.group_id || params.groupId || '').trim();
      if (!rmPhotoId || !rmGroupId) {
        return jsonOut({ ok: false, error: 'Paramètres photo_id et group_id requis.' });
      }
      callFlickrSignedRest(props, sessionToken, 'POST', 'flickr.groups.pools.remove', {
        photo_id: rmPhotoId,
        group_id: rmGroupId
      });
      return jsonOut({ ok: true, removed: true, photoId: rmPhotoId, groupId: rmGroupId });
    }

    if (action === 'leave_group') {
      var lvGroupId = String(params.group_id || params.groupId || '').trim();
      if (!lvGroupId) {
        return jsonOut({ ok: false, error: 'Paramètre group_id requis.' });
      }
      var lvDelRaw = String(params.delete_photos || params.deletePhotos || '0').toLowerCase().trim();
      var lvDel = (lvDelRaw === '1' || lvDelRaw === 'true') ? '1' : '0';
      return jsonOut(leaveGroupOnFlickr(props, sessionToken, lvGroupId, lvDel));
    }

    if (action === 'photo_sizes') {
      var szPhotoId = String(params.photo_id || params.photoId || '').trim();
      if (!szPhotoId) {
        return jsonOut({ ok: false, error: 'Identifiant photo manquant.' });
      }
      var szData = callFlickrSignedRest(props, sessionToken, 'GET', 'flickr.photos.getSizes', {
        photo_id: szPhotoId
      });
      return jsonOut({ ok: true, sizes: szData.sizes || { size: [] } });
    }

    return jsonOut({ ok: false, error: 'Action inconnue : ' + action });
  } catch (err) {
    return jsonOut({
      ok: false,
      code: (err && err.code) ? String(err.code) : 'ERROR',
      error: err && err.message ? String(err.message) : String(err)
    });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ================= Per-User Isolated Sessions ================= */

function hashSessionToken(rawToken) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(rawToken),
    Utilities.Charset.UTF_8
  );
  return digest.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('').slice(0, 32);
}

function sessionPropKey(rawToken) {
  return SESSION_PREFIX + hashSessionToken(rawToken);
}

function saveSession(props, sessionObj) {
  var sessionToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var key = sessionPropKey(sessionToken);
  var now = Date.now();
  var payload = {
    token: sessionObj.token,
    secret: sessionObj.secret,
    username: sessionObj.username || '',
    nsid: sessionObj.nsid || '',
    createdAt: now,
    lastUsedAt: now
  };
  props.setProperty(key, JSON.stringify(payload));
  pruneOldSessionsIfNeeded(props);
  return sessionToken;
}

function loadSession(props, rawToken) {
  var tok = String(rawToken || '').trim();
  if (!tok || tok.length < 16) return null;
  var raw = props.getProperty(sessionPropKey(tok));
  if (!raw) return null;
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.secret) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function deleteSession(props, rawToken) {
  var tok = String(rawToken || '').trim();
  if (!tok) return;
  props.deleteProperty(sessionPropKey(tok));
}

function pruneOldSessionsIfNeeded(props) {
  try {
    var all = props.getProperties();
    var sessKeys = Object.keys(all).filter(function (k) { return k.indexOf(SESSION_PREFIX) === 0; });
    if (sessKeys.length < 400) return;
    var cutoff = Date.now() - 180 * 86400 * 1000;
    sessKeys.forEach(function (k) {
      try {
        var obj = JSON.parse(all[k]);
        var ts = Number(obj.lastUsedAt || obj.createdAt || 0);
        if (ts > 0 && ts < cutoff) props.deleteProperty(k);
      } catch (e) {
        props.deleteProperty(k);
      }
    });
  } catch (e) {
    // Non-critical housekeeping
  }
}

/* ================= OAuth 1.0a Helpers ================= */

function pctEncode(str) {
  return encodeURIComponent(String(str))
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

function parseQueryString(qs) {
  var out = {};
  String(qs || '').split('&').forEach(function (pair) {
    if (!pair) return;
    var idx = pair.indexOf('=');
    if (idx < 0) return;
    var k = decodeURIComponent(pair.slice(0, idx).replace(/\+/g, ' '));
    var v = decodeURIComponent(pair.slice(idx + 1).replace(/\+/g, ' '));
    out[k] = v;
  });
  return out;
}

function buildOAuthSignedParams(method, baseUrl, extraParams, consumerKey, consumerSecret, token, tokenSecret) {
  var nonce = Utilities.getUuid().replace(/-/g, '');
  var timestamp = String(Math.floor(Date.now() / 1000));

  var allParams = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: nonce,
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: timestamp,
    oauth_version: '1.0'
  };
  if (token) {
    allParams.oauth_token = token;
  }
  if (extraParams) {
    Object.keys(extraParams).forEach(function (k) {
      if (extraParams[k] !== undefined && extraParams[k] !== null) {
        allParams[k] = String(extraParams[k]);
      }
    });
  }

  var pairs = Object.keys(allParams).map(function (k) {
    return [pctEncode(k), pctEncode(allParams[k])];
  });
  pairs.sort(function (a, b) {
    if (a[0] === b[0]) return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
    return a[0] < b[0] ? -1 : 1;
  });

  var paramStr = pairs.map(function (p) { return p[0] + '=' + p[1]; }).join('&');
  var baseStr = method.toUpperCase() + '&' + pctEncode(baseUrl) + '&' + pctEncode(paramStr);
  var signingKey = pctEncode(consumerSecret) + '&' + pctEncode(tokenSecret || '');

  var sigBytes = Utilities.computeHmacSignature(
    Utilities.MacAlgorithm.HMAC_SHA_1,
    baseStr,
    signingKey,
    Utilities.Charset.UTF_8
  );
  allParams.oauth_signature = Utilities.base64Encode(sigBytes);
  return allParams;
}

function encodeFormBody(paramsObj) {
  return Object.keys(paramsObj)
    .map(function (k) { return pctEncode(k) + '=' + pctEncode(paramsObj[k]); })
    .join('&');
}

function getApiKeysOrThrow(props) {
  var apiKey = String(props.getProperty('FLICKR_API_KEY') || '').trim();
  var apiSecret = String(props.getProperty('FLICKR_API_SECRET') || '').trim();
  if (!apiKey || !apiSecret) {
    var err = new Error('Clés manquantes côté relais : ajoute FLICKR_API_KEY et FLICKR_API_SECRET dans les Propriétés du script Google Apps Script.');
    err.code = 'KEYS_NOT_CONFIGURED';
    throw err;
  }
  return { apiKey: apiKey, apiSecret: apiSecret };
}

function startOAuthFlow(props) {
  var keys = getApiKeysOrThrow(props);
  var signed = buildOAuthSignedParams(
    'GET',
    FLICKR_REQ_TOKEN_URL,
    { oauth_callback: 'oob' },
    keys.apiKey,
    keys.apiSecret,
    '',
    ''
  );
  var resp = UrlFetchApp.fetch(FLICKR_REQ_TOKEN_URL + '?' + encodeFormBody(signed), {
    method: 'get',
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code !== 200) {
    throw new Error('Demande d’autorisation Flickr refusée (HTTP ' + code + ').');
  }
  var parsed = parseQueryString(text);
  if (!parsed.oauth_token || !parsed.oauth_token_secret) {
    throw new Error('Réponse OAuth inattendue de Flickr.');
  }

  var flowId = Utilities.getUuid().replace(/-/g, '');
  var cache = CacheService.getScriptCache();
  cache.put('flow_' + flowId, JSON.stringify({
    reqToken: parsed.oauth_token,
    reqSecret: parsed.oauth_token_secret
  }), 600); // 10 minutes TTL

  return {
    ok: true,
    flowId: flowId,
    authUrl: FLICKR_AUTH_URL + '?oauth_token=' + encodeURIComponent(parsed.oauth_token) + '&perms=delete'
  };
}

function verifyOAuthFlow(props, flowId, verifier) {
  var keys = getApiKeysOrThrow(props);
  var cache = CacheService.getScriptCache();
  var rawFlow = cache.get('flow_' + flowId);
  if (!rawFlow) {
    throw new Error('Demande expirée (délai 10 min dépassé). Clique à nouveau sur « Autoriser mon compte Flickr ».');
  }
  var flow = JSON.parse(rawFlow);
  var signed = buildOAuthSignedParams(
    'GET',
    FLICKR_ACCESS_TOKEN_URL,
    { oauth_verifier: verifier },
    keys.apiKey,
    keys.apiSecret,
    flow.reqToken,
    flow.reqSecret
  );
  var resp = UrlFetchApp.fetch(FLICKR_ACCESS_TOKEN_URL + '?' + encodeFormBody(signed), {
    method: 'get',
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code !== 200) {
    throw new Error('Code Flickr refusé ou expiré (HTTP ' + code + '). Relance l’autorisation.');
  }
  var parsed = parseQueryString(text);
  if (!parsed.oauth_token || !parsed.oauth_token_secret) {
    throw new Error('Jeton d’accès Flickr manquant dans la réponse.');
  }
  cache.remove('flow_' + flowId);

  var sessionToken = saveSession(props, {
    token: parsed.oauth_token,
    secret: parsed.oauth_token_secret,
    username: parsed.username || parsed.fullname || '',
    nsid: parsed.user_nsid || ''
  });

  return {
    ok: true,
    connected: true,
    sessionToken: sessionToken,
    username: parsed.username || '',
    nsid: parsed.user_nsid || '',
    publicApiKey: keys.apiKey
  };
}

function callFlickrSignedRest(props, sessionToken, httpMethod, flickrMethod, extraParams) {
  var keys = getApiKeysOrThrow(props);
  var sess = loadSession(props, sessionToken);
  if (!sess) {
    var err = new Error('Compte Flickr non autorisé en écriture. Connecte ton compte dans Paramètres > API Flickr & Synchro.');
    err.code = 'OAUTH_NOT_CONNECTED';
    throw err;
  }

  var apiParams = Object.assign({}, extraParams || {}, {
    method: flickrMethod,
    format: 'json',
    nojsoncallback: '1'
  });

  var signed = buildOAuthSignedParams(
    httpMethod,
    FLICKR_REST_URL,
    apiParams,
    keys.apiKey,
    keys.apiSecret,
    sess.token,
    sess.secret
  );
  var encoded = encodeFormBody(signed);

  var resp;
  if (httpMethod.toUpperCase() === 'POST') {
    resp = UrlFetchApp.fetch(FLICKR_REST_URL, {
      method: 'post',
      contentType: 'application/x-www-form-urlencoded',
      payload: encoded,
      muteHttpExceptions: true
    });
  } else {
    resp = UrlFetchApp.fetch(FLICKR_REST_URL + '?' + encoded, {
      method: 'get',
      muteHttpExceptions: true
    });
  }

  var status = resp.getResponseCode();
  var bodyText = resp.getContentText();
  var data;
  try {
    data = JSON.parse(bodyText);
  } catch (e) {
    throw new Error('Réponse Flickr illisible (HTTP ' + status + ').');
  }
  if (data.stat !== 'ok') {
    var fErr = new Error(data.message || ('Erreur Flickr #' + data.code));
    fErr.flickrCode = Number(data.code || 0);
    throw fErr;
  }
  return data;
}

function toggleFavoriteOnFlickr(props, sessionToken, photoId, shouldLike) {
  var method = shouldLike ? 'flickr.favorites.add' : 'flickr.favorites.remove';
  try {
    callFlickrSignedRest(props, sessionToken, 'POST', method, { photo_id: photoId });
    return { ok: true, photoId: photoId, liked: shouldLike };
  } catch (err) {
    if (shouldLike && err.flickrCode === 3) {
      return { ok: true, photoId: photoId, liked: true, alreadyLiked: true };
    }
    if (!shouldLike && err.flickrCode === 2) {
      return { ok: true, photoId: photoId, liked: false, alreadyUnliked: true };
    }
    return {
      ok: false,
      code: err.code || (err.flickrCode ? ('FLICKR_' + err.flickrCode) : 'ERROR'),
      error: err.message || 'Impossible de modifier le favori sur Flickr.'
    };
  }
}

function leaveGroupOnFlickr(props, sessionToken, groupId, deletePhotosFlag) {
  try {
    callFlickrSignedRest(props, sessionToken, 'POST', 'flickr.groups.leave', {
      group_id: groupId,
      delete_photos: deletePhotosFlag === '1' ? '1' : '0'
    });
    return { ok: true, left: true, groupId: groupId, deletedPhotos: deletePhotosFlag === '1' };
  } catch (err) {
    if (err && err.flickrCode === 2) {
      return { ok: true, left: true, alreadyLeft: true, groupId: groupId };
    }
    if (err && err.flickrCode === 3) {
      return {
        ok: false,
        code: 'FLICKR_3',
        error: 'Impossible de quitter ce groupe : tu en es le seul administrateur.'
      };
    }
    if (err && err.flickrCode === 99) {
      return {
        ok: false,
        code: 'FLICKR_99',
        error: 'Permission insuffisante : déconnecte puis ré-autorise ton compte Flickr dans Paramètres → Compte Flickr & Synchro.'
      };
    }
    return {
      ok: false,
      code: (err && err.code) ? String(err.code) : (err && err.flickrCode ? ('FLICKR_' + err.flickrCode) : 'ERROR'),
      error: (err && err.message) ? String(err.message) : 'Impossible de quitter ce groupe sur Flickr.'
    };
  }
}

/* ================= Followers Public Scraper ================= */

function normalizeUserSlug(rawInput) {
  var s = String(rawInput || '').trim();
  var m = s.match(/flickr\.com\/(?:photos|people)\/([^\/?#]+)/i);
  if (m && m[1]) return decodeURIComponent(m[1]);
  return s.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');
}

function parseHumanCount(raw) {
  if (raw === null || raw === undefined) return null;
  var str = String(raw).trim().replace(/\u00A0|\u202F/g, ' ');
  var m = str.match(/^([\d\s.,]+)\s*([kKmM])?$/);
  if (!m) return null;
  var numPart = m[1].trim();
  var suffix = m[2] ? m[2].toUpperCase() : '';
  var value;
  if (suffix) {
    value = parseFloat(numPart.replace(/\s+/g, '').replace(',', '.'));
    if (suffix === 'K') value *= 1000;
    if (suffix === 'M') value *= 1000000;
  } else {
    var digitsOnly = numPart.replace(/[\s.,]/g, '');
    value = parseInt(digitsOnly, 10);
  }
  return isFinite(value) && value >= 0 ? Math.round(value) : null;
}

function extractCountsFromHtml(html) {
  if (!html) return null;

  var mFoll = html.match(/"followerCount"\s*:\s*(\d+)/);
  var mFollowing = html.match(/"followingCount"\s*:\s*(\d+)/);
  if (mFoll) {
    return {
      followers: parseInt(mFoll[1], 10),
      following: mFollowing ? parseInt(mFollowing[1], 10) : null,
      source: 'modelExport'
    };
  }

  var mAlt = html.match(/"followers_?count"\s*:\s*"?(\d+)"?/i);
  var mAlt2 = html.match(/"following_?count"\s*:\s*"?(\d+)"?/i);
  if (mAlt) {
    return {
      followers: parseInt(mAlt[1], 10),
      following: mAlt2 ? parseInt(mAlt2[1], 10) : null,
      source: 'jsonField'
    };
  }

  var mText = html.match(/([\d][\d\s.,]*[kKmM]?)\s*(?:Followers?|abonn[eé]s?)/i);
  var mTextFollowing = html.match(/([\d][\d\s.,]*[kKmM]?)\s*(?:Following|abonnements?)/i);
  if (mText) {
    var fVal = parseHumanCount(mText[1]);
    if (fVal !== null) {
      return {
        followers: fVal,
        following: mTextFollowing ? parseHumanCount(mTextFollowing[1]) : null,
        source: 'htmlText'
      };
    }
  }

  return null;
}

function fetchFlickrFollowerStats(rawUser) {
  var slug = normalizeUserSlug(rawUser);
  var encoded = encodeURIComponent(slug).replace(/%40/g, '@');
  var urls = [
    'https://www.flickr.com/photos/' + encoded + '/',
    'https://www.flickr.com/people/' + encoded + '/'
  ];

  var lastStatus = 0;
  for (var i = 0; i < urls.length; i++) {
    var resp = UrlFetchApp.fetch(urls[i], {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: {
        'Accept-Language': 'en-US,en;q=0.9,fr;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      }
    });
    lastStatus = resp.getResponseCode();
    if (lastStatus >= 200 && lastStatus < 400) {
      var html = resp.getContentText();
      var parsed = extractCountsFromHtml(html);
      if (parsed && parsed.followers !== null) {
        return {
          ok: true,
          user: slug,
          followers: parsed.followers,
          following: parsed.following,
          source: parsed.source,
          fetchedAt: Date.now()
        };
      }
    }
  }

  return {
    ok: false,
    user: slug,
    httpStatus: lastStatus,
    error: 'Impossible de lire le compteur de followers sur la page publique Flickr (HTTP ' + lastStatus + ').'
  };
}
