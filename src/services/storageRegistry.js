import { APP_CONFIG } from '../config.js';
import {
  connectGoogle,
  disconnectGoogle,
  getGoogleSession,
  restoreGoogleSession
} from './googleAuth.js';
import {
  mergeSyncedPayloads,
  readFlickrStateFromDrive,
  writeFlickrStateToDrive
} from './googleDriveSync.js';
import {
  connectOneDrive,
  disconnectOneDrive,
  getOneDriveSession,
  readFlickrStateFromOneDrive,
  restoreOneDriveSession,
  writeFlickrStateToOneDrive
} from './oneDriveSync.js';

/**
 * Extensible cloud storage provider registry (mirrors Babel Echo).
 */
const PROVIDERS = new Map();

export function registerStorageProvider(adapter) {
  if (!adapter?.id) throw new Error('Storage provider requires an id');
  PROVIDERS.set(adapter.id, adapter);
}

registerStorageProvider({
  id: 'googleDrive',
  name: 'Google Drive',
  icon: '🟢',
  badge: 'Recommandé',
  description:
    'Enregistrement automatique dans un espace privé dédié de ton Google Drive (Windows ⇄ Android).',
  supportsAutoSave: true,
  isConnected: () => getGoogleSession().connected,
  getEmail: () => getGoogleSession().email || getGoogleSession().knownEmail || '',
  restore: (settings) => restoreGoogleSession(settings?.googleClientId || APP_CONFIG.googleClientId),
  connect: (settings) =>
    connectGoogle(settings?.googleClientId || APP_CONFIG.googleClientId, {
      interactive: true,
      forceSelectAccount: !getGoogleSession().knownEmail
    }),
  disconnect: () => disconnectGoogle(),
  read: () => readFlickrStateFromDrive(),
  write: (payload) => writeFlickrStateToDrive(payload)
});

registerStorageProvider({
  id: 'oneDrive',
  name: 'Microsoft OneDrive',
  icon: '🔵',
  badge: 'Microsoft 365 / Perso',
  description:
    'Enregistrement automatique dans un espace privé dédié de ton compte Microsoft OneDrive (Windows ⇄ Android).',
  supportsAutoSave: true,
  needsClientIdField: 'oneDriveClientId',
  isConnected: () => getOneDriveSession().connected,
  getEmail: () => getOneDriveSession().email || getOneDriveSession().knownEmail || '',
  restore: () => restoreOneDriveSession(),
  connect: (settings) => connectOneDrive(settings?.oneDriveClientId || APP_CONFIG.oneDriveClientId || ''),
  disconnect: () => disconnectOneDrive(),
  read: () => readFlickrStateFromOneDrive(),
  write: (payload) => writeFlickrStateToOneDrive(payload)
});

registerStorageProvider({
  id: 'localOnly',
  name: 'Local uniquement (cet appareil)',
  icon: '💻',
  badge: 'Hors-ligne',
  description:
    'Données conservées uniquement sur cet appareil, sans sauvegarde en ligne automatique. Export .json manuel disponible.',
  supportsAutoSave: false,
  isConnected: () => true,
  getEmail: () => '',
  restore: async () => ({ connected: true }),
  connect: async () => ({ connected: true }),
  disconnect: async () => {},
  read: async () => null,
  write: async () => {}
});

export function listStorageProviders() {
  return Array.from(PROVIDERS.values());
}

export function getStorageProvider(id = 'googleDrive') {
  return PROVIDERS.get(id) || PROVIDERS.get('googleDrive');
}

export async function restoreAllStorageSessions(settings) {
  for (const provider of PROVIDERS.values()) {
    try {
      await provider.restore(settings);
    } catch {
      // Ignore individual restore failure
    }
  }
}

export { mergeSyncedPayloads };
