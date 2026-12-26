import { APP_CONFIG } from '../config.js';
import { kvDel, kvGet, kvSet } from '../core/db.js';
import { openOAuthPopup } from './oauthPopup.js';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const SESSION_KV_KEY = 'google_session';
const PROFILE_KV_KEY = 'google_profile_cache';
const REFRESH_MARGIN_MS = 120 * 1000;

let accessToken = null;
let tokenExpiresAt = 0;
let cachedEmail = null;
let cachedName = null;
let cachedPicture = null;
let cachedScope = '';
let lastClientId = APP_CONFIG.googleClientId || '';
let gisLoadPromise = null;
let tokenRefreshPromise = null;

function getRedirectUri() {
  return window.location.origin + window.location.pathname;
}

async function saveGoogleSession() {
  try {
    if (cachedEmail || cachedName || cachedPicture) {
      await kvSet(PROFILE_KV_KEY, {
        email: cachedEmail || null,
        name: cachedName || null,
        picture: cachedPicture || null
      });
    }
    if (!accessToken) return;
    await kvSet(SESSION_KV_KEY, {
      accessToken,
      tokenExpiresAt,
      email: cachedEmail || null,
      name: cachedName || null,
      picture: cachedPicture || null,
      scope: cachedScope || ''
    });
  } catch {
    // Ignore private mode / quota errors
  }
}

export async function restoreGoogleSession(clientId = APP_CONFIG.googleClientId) {
  if (clientId) lastClientId = clientId;
  try {
    const profile = await kvGet(PROFILE_KV_KEY, null);
    if (profile) {
      if (profile.email) cachedEmail = profile.email;
      if (profile.name) cachedName = profile.name;
      if (profile.picture) cachedPicture = profile.picture;
    }
    const saved = await kvGet(SESSION_KV_KEY, null);
    if (!saved) return getGoogleSession();
    if (saved.email) cachedEmail = saved.email;
    if (saved.name) cachedName = saved.name;
    if (saved.picture) cachedPicture = saved.picture;
    if (saved.scope) cachedScope = saved.scope;
    if (saved.accessToken && Number(saved.tokenExpiresAt) > Date.now()) {
      accessToken = saved.accessToken;
      tokenExpiresAt = Number(saved.tokenExpiresAt);
    } else {
      accessToken = null;
      tokenExpiresAt = 0;
    }
  } catch {
    // Clean fallback
  }
  return getGoogleSession();
}

export function getGoogleSession() {
  const valid = Boolean(accessToken && Date.now() < tokenExpiresAt);
  return {
    connected: valid,
    email: valid ? cachedEmail : null,
    knownEmail: cachedEmail || null,
    name: cachedName || null,
    picture: cachedPicture || null,
    expiresAt: tokenExpiresAt || 0
  };
}

export async function disconnectGoogle() {
  const prevToken = accessToken;
  accessToken = null;
  tokenExpiresAt = 0;
  cachedScope = '';
  cachedEmail = null;
  cachedName = null;
  cachedPicture = null;
  try {
    if (prevToken && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(prevToken, () => {});
    }
  } catch {
    // Best-effort revoke
  }
  try {
    await kvDel(SESSION_KV_KEY);
    await kvDel(PROFILE_KV_KEY);
  } catch {
    // Ignore
  }
}

function loadGisScript() {
  if (window.google?.accounts?.oauth2?.initTokenClient) return Promise.resolve(true);
  if (!navigator.onLine) return Promise.resolve(false);
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    const timer = setTimeout(() => {
      gisLoadPromise = null;
      resolve(false);
    }, 5000);
    script.onload = () => {
      clearTimeout(timer);
      resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient));
    };
    script.onerror = () => {
      clearTimeout(timer);
      gisLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function requestTokenViaGis(clientId, { prompt = 'none', hint = '' } = {}) {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      reject(new Error('GIS_UNAVAILABLE'));
      return;
    }
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      fn(val);
    };
    const timeoutId = setTimeout(() => finish(reject, new Error('GIS_TIMEOUT')), 25000);

    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: APP_CONFIG.googleScopes,
      hint: hint || undefined,
      callback: (resp) => {
        if (resp?.error) return finish(reject, new Error(resp.error_description || resp.error));
        if (!resp?.access_token) return finish(reject, new Error('No access token returned'));
        finish(resolve, resp);
      },
      error_callback: (err) => {
        finish(reject, new Error(err?.message || err?.type || 'GIS popup failed'));
      }
    });

    const override = { prompt };
    if (hint) override.login_hint = hint;
    client.requestAccessToken(override);
  });
}

async function requestTokenViaOAuthPopup(clientId, { prompt = 'select_account', hint = '' } = {}) {
  const state = 'bflickr_' + Math.random().toString(36).slice(2);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: 'token',
    scope: APP_CONFIG.googleScopes,
    include_granted_scopes: 'true',
    state
  });
  if (prompt) params.set('prompt', prompt);
  if (hint) params.set('login_hint', hint);

  return await openOAuthPopup(`${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`, state);
}

async function fetchGoogleUserInfo(token) {
  const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error('Unable to fetch Google user info');
  return await res.json();
}

async function applyTokenResult(result, hint = '') {
  accessToken = result.access_token;
  if (result.scope) cachedScope = String(result.scope);
  const expiresIn = Math.max(120, Number(result.expires_in || 3600));
  tokenExpiresAt = Date.now() + expiresIn * 1000 - REFRESH_MARGIN_MS;

  try {
    const info = await fetchGoogleUserInfo(accessToken);
    if (info.email) cachedEmail = info.email;
    if (info.name) cachedName = info.name;
    if (info.picture) cachedPicture = info.picture;
  } catch (err) {
    if (!cachedEmail && hint) cachedEmail = hint;
    else if (!cachedEmail) throw err;
  }

  await saveGoogleSession();
  return getGoogleSession();
}

export async function ensureGoogleToken(
  clientId = lastClientId || APP_CONFIG.googleClientId,
  { interactive = false, forceSelectAccount = false, forceConsent = false, hintEmail = '' } = {}
) {
  if (clientId) lastClientId = clientId;
  const effectiveClientId = clientId || lastClientId || APP_CONFIG.googleClientId || '';

  if (accessToken && Date.now() < tokenExpiresAt && !forceConsent) {
    return { token: accessToken, email: cachedEmail, refreshed: false };
  }

  if (!effectiveClientId) throw new Error('Identifiant d’application Google manquant');

  if (tokenRefreshPromise) return await tokenRefreshPromise;

  const hint = (hintEmail || cachedEmail || '').trim();

  tokenRefreshPromise = (async () => {
    const gisReady = await loadGisScript();

    if (!forceSelectAccount && !forceConsent && hint && navigator.onLine && gisReady) {
      try {
        const silentRes = await requestTokenViaGis(effectiveClientId, { prompt: 'none', hint });
        await applyTokenResult(silentRes, hint);
        return { token: accessToken, email: cachedEmail, refreshed: true };
      } catch {
        // Fall through only if interactive
      }
    }

    if (!interactive) {
      return { token: null, email: cachedEmail, refreshed: false };
    }

    const promptMode = forceConsent
      ? forceSelectAccount
        ? 'select_account consent'
        : 'consent'
      : forceSelectAccount
        ? 'select_account consent'
        : hint
          ? ''
          : 'select_account consent';
    let tokenRes;
    if (gisReady) {
      try {
        tokenRes = await requestTokenViaGis(effectiveClientId, { prompt: promptMode, hint });
      } catch {
        tokenRes = await requestTokenViaOAuthPopup(effectiveClientId, { prompt: promptMode, hint });
      }
    } else {
      tokenRes = await requestTokenViaOAuthPopup(effectiveClientId, { prompt: promptMode, hint });
    }

    await applyTokenResult(tokenRes, hint);
    return { token: accessToken, email: cachedEmail, refreshed: true };
  })();

  try {
    return await tokenRefreshPromise;
  } finally {
    tokenRefreshPromise = null;
  }
}

export async function connectGoogle(clientId, options = {}) {
  const {
    interactive = true,
    forceSelectAccount = !cachedEmail,
    forceConsent = !cachedScope.includes('drive.appdata'),
    hintEmail = ''
  } = options;
  const res = await ensureGoogleToken(clientId, {
    interactive,
    forceSelectAccount,
    forceConsent,
    hintEmail
  });
  if (!res.token) throw new Error('Connexion Google non établie');
  return getGoogleSession();
}

export async function googleApiFetch(url, options = {}, { interactive = false } = {}) {
  const resToken = await ensureGoogleToken(lastClientId, { interactive });
  if (!resToken.token) throw new Error('GOOGLE_NOT_CONNECTED');

  const exec = (token) =>
    fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`
      }
    });

  let res = await exec(resToken.token);
  if (res.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    const retried = await ensureGoogleToken(lastClientId, { interactive: true });
    if (retried.token) res = await exec(retried.token);
  }
  return res;
}
