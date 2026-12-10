/**
 * Babel Flickr — Relais Google Apps Script (Followers & Abonnements)
 * Déploiement :
 *   1. Créer un projet sur https://script.google.com
 *   2. Coller ce fichier dans Code.gs et enregistrer
 *   3. Déployer > Nouveau déploiement > Application Web
 *      - Exécuter en tant que : Moi
 *      - Qui a accès : Tout le monde
 *   4. Copier l’URL générée (https://script.google.com/macros/s/.../exec)
 *      dans Babel Flickr > Paramètres > API Flickr & Synchro.
 */

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'followers').toLowerCase().trim();

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        service: 'babel-flickr-gas-relay',
        version: '1.0.0',
        timestamp: Date.now()
      });
    }

    if (action === 'followers') {
      var rawUser = String(params.user || params.nsid || '').trim();
      if (!rawUser) {
        return jsonOut({ ok: false, error: 'Paramètre "user" manquant (NSID, alias ou URL de profil Flickr).' });
      }
      var res = fetchFlickrFollowerStats(rawUser);
      return jsonOut(res);
    }

    return jsonOut({ ok: false, error: 'Action inconnue : ' + action });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? String(err.message) : String(err)
    });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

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
    // e.g. "1.2K" or "1,2K"
    value = parseFloat(numPart.replace(/\s+/g, '').replace(',', '.'));
    if (suffix === 'K') value *= 1000;
    if (suffix === 'M') value *= 1000000;
  } else {
    // Plain integer with thousand separators ("1,234" or "1 234" or "1.234")
    var digitsOnly = numPart.replace(/[\s.,]/g, '');
    value = parseInt(digitsOnly, 10);
  }
  return isFinite(value) && value >= 0 ? Math.round(value) : null;
}

function extractCountsFromHtml(html) {
  if (!html) return null;

  // Strategy 1: Embedded Flickr modelExport JSON ("followerCount": 123, "followingCount": 45)
  var mFoll = html.match(/"followerCount"\s*:\s*(\d+)/);
  var mFollowing = html.match(/"followingCount"\s*:\s*(\d+)/);
  if (mFoll) {
    return {
      followers: parseInt(mFoll[1], 10),
      following: mFollowing ? parseInt(mFollowing[1], 10) : null,
      source: 'modelExport'
    };
  }

  // Strategy 2: Alternative JSON keys ("followers_count" / "contacts_count")
  var mAlt = html.match(/"followers_?count"\s*:\s*"?(\d+)"?/i);
  var mAlt2 = html.match(/"following_?count"\s*:\s*"?(\d+)"?/i);
  if (mAlt) {
    return {
      followers: parseInt(mAlt[1], 10),
      following: mAlt2 ? parseInt(mAlt2[1], 10) : null,
      source: 'jsonField'
    };
  }

  // Strategy 3: Visible header text ("1,234 Followers" / "1 234 abonnés")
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
