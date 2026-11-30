import fr from './fr.js';
import en from './en.js';

export const LOCALES = {
  fr,
  en
};

export function resolveLocale(setting = 'auto') {
  if (setting && setting !== 'auto' && LOCALES[setting]) {
    return setting;
  }
  const nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
  return LOCALES[nav] ? nav : 'en';
}

export function getDictionary(setting = 'auto') {
  return LOCALES[resolveLocale(setting)] || fr;
}
