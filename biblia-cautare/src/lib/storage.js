// Acces sigur la localStorage (poate fi restricționat pe file:// în unele browsere).

import { markSettings } from './syncQueue.js';

// Setările care se sincronizează cu contul (tema, traducerea, preferințele
// cititorului, ale tiparului și ale prezentării).
export const SYNCED_SETTINGS = ['biblia:dark', 'biblia:translation', 'biblia:reader', 'biblia:print', 'biblia:presentation'];

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    const json = JSON.stringify(value);
    const prev = localStorage.getItem(key);
    localStorage.setItem(key, json);
    // O setare chiar schimbată (nu doar rescrisă la fel) se trimite în cont.
    if (prev !== json && SYNCED_SETTINGS.includes(key)) markSettings();
  } catch {
    /* ignoră (cota plină / file:// blocat) */
  }
}
