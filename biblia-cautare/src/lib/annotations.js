// Datele personale ale utilizatorului (semne de carte, evidențieri, note) —
// contractul de date din Batch 3. Persistența trece DOAR prin storage.js, iar
// UI-ul consumă DOAR funcțiile de aici: un viitor backend (.NET) înlocuiește
// modulul fără să atingă componentele.
//
// Cheia unui verset: "abbrev.capitol.verset" (ex. "jo.3.16") — independentă de
// traducere (abrevierile sunt comune), deci adnotările se văd în ambele versiuni.
//
// Forme stocate (localStorage):
//  - biblia:bookmarks  { [cheie]: { at: number, collection: string|null } }
//  - biblia:highlights { [cheie]: string }              // id din HIGHLIGHT_COLORS
//  - biblia:notes      { [cheie]: { text: string, at: number } }

import { useSyncExternalStore } from 'react';
import { loadJSON, saveJSON } from './storage.js';
import { markAnnotation } from './syncQueue.js';
import { LIMITS, readAnnotation, safeText } from './limits.js';

// Paleta de evidențiere. Clasele Tailwind stau aici ca literali (sunt scanate la build).
export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Galben',   dot: 'bg-yellow-400',  bg: 'bg-yellow-200/70 dark:bg-yellow-400/25' },
  { id: 'green',  label: 'Verde',    dot: 'bg-emerald-400', bg: 'bg-emerald-200/70 dark:bg-emerald-400/25' },
  { id: 'blue',   label: 'Albastru', dot: 'bg-sky-400',     bg: 'bg-sky-200/70 dark:bg-sky-400/25' },
  { id: 'pink',   label: 'Roz',      dot: 'bg-pink-400',    bg: 'bg-pink-200/70 dark:bg-pink-400/25' },
  { id: 'purple', label: 'Mov',      dot: 'bg-violet-400',  bg: 'bg-violet-200/70 dark:bg-violet-400/25' },
];

const COLOR_BG = Object.fromEntries(HIGHLIGHT_COLORS.map((c) => [c.id, c.bg]));

/** Clasele de fundal pentru un id de culoare ('' dacă nu există evidențiere). */
export function highlightBg(colorId) {
  return colorId ? COLOR_BG[colorId] || '' : '';
}

const KEYS = {
  bookmarks: 'biblia:bookmarks',
  highlights: 'biblia:highlights',
  notes: 'biblia:notes',
};

let state = {
  bookmarks: loadJSON(KEYS.bookmarks, {}),
  highlights: loadJSON(KEYS.highlights, {}),
  notes: loadJSON(KEYS.notes, {}),
};

const listeners = new Set();

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Înlocuiește imutabil o felie, persistă și notifică abonații (useSyncExternalStore
// cere un snapshot nou ca referință la fiecare schimbare).
function update(part, value) {
  state = { ...state, [part]: value };
  saveJSON(KEYS[part], value);
  listeners.forEach((fn) => fn());
}

// Alt tab a scris în localStorage: preia felia de acolo. Altfel, prima salvare
// din tab-ul curent (care are în memorie lista veche) ar șterge ce s-a adăugat acolo.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    const part = Object.keys(KEYS).find((p) => KEYS[p] === e.key);
    if (!part) return;
    state = { ...state, [part]: loadJSON(KEYS[part], {}) };
    listeners.forEach((fn) => fn());
  });
}

/** Toate adnotările, pentru backup. */
export function exportAnnotations() {
  return { bookmarks: state.bookmarks, highlights: state.highlights, notes: state.notes };
}

/**
 * Unește adnotările dintr-un backup cu cele existente. La același verset rămâne
 * varianta mai nouă (după `at`); evidențierile din backup completează doar
 * versetele fără culoare. Întoarce { changed, skipped }: intrări noi sau
 * actualizate, respectiv sărite (nevalide sau prea mari).
 */
export function importAnnotations(data) {
  let changed = 0;
  let skipped = 0;
  const merge = (part, isNewer) => {
    const incoming = data?.[part];
    if (!incoming || typeof incoming !== 'object') return;
    const next = { ...state[part] };
    for (const [key, raw] of Object.entries(incoming)) {
      const val = readAnnotation(part, key, raw);
      if (!val) {
        skipped++;
        continue;
      }
      if (next[key] && !isNewer(val, next[key])) continue;
      next[key] = val;
      markAnnotation(key);
      changed++;
    }
    update(part, next);
  };
  merge('bookmarks', (a, b) => (a.at || 0) > (b.at || 0));
  merge('notes', (a, b) => a.at > (b.at || 0));
  merge('highlights', () => false);
  return { changed, skipped };
}

/** Cheia canonică a unui verset. */
export function verseKey(abbrev, chapter, verse) {
  return `${abbrev}.${chapter}.${verse}`;
}

/** Inversul lui verseKey. */
export function parseVerseKey(key) {
  const [abbrev, chapter, verse] = key.split('.');
  return { abbrev, chapter: Number(chapter), verse: Number(verse) };
}

/**
 * Snapshot-ul curent { bookmarks, highlights, notes }; componenta abonată se
 * re-randă la orice schimbare (din orice altă componentă).
 */
export function useAnnotations() {
  return useSyncExternalStore(subscribe, () => state);
}

// --- Semne de carte ---

export function toggleBookmark(key) {
  const next = { ...state.bookmarks };
  if (next[key]) delete next[key];
  else next[key] = { at: Date.now(), collection: null };
  update('bookmarks', next);
  markAnnotation(key);
}

export function setBookmarkCollection(key, collection) {
  const cur = state.bookmarks[key];
  if (!cur) return;
  update('bookmarks', { ...state.bookmarks, [key]: { ...cur, collection: safeText(collection, LIMITS.collection) || null } });
  markAnnotation(key);
}

/** Numele colecțiilor în uz (derivate din semnele de carte), sortate alfabetic. */
export function collectionNames(bookmarks) {
  const set = new Set();
  Object.values(bookmarks).forEach((b) => {
    if (b.collection) set.add(b.collection);
  });
  return [...set].sort((a, b) => a.localeCompare(b, 'ro'));
}

// --- Evidențieri ---

/** Setează culoarea unui verset; `null` o șterge. */
export function setHighlight(key, colorId) {
  const next = { ...state.highlights };
  if (colorId) next[key] = colorId;
  else delete next[key];
  update('highlights', next);
  markAnnotation(key);
}

// --- Note ---

/** Salvează nota unui verset; text gol = ștergere. */
export function setNote(key, text) {
  const trimmed = safeText(text, LIMITS.note).trim();
  const next = { ...state.notes };
  if (trimmed) next[key] = { text: trimmed, at: Date.now() };
  else delete next[key];
  update('notes', next);
  markAnnotation(key);
}

// --- Sincronizarea cu contul (folosită doar de sync.js) ---

/** Toate cheile de verset care au ceva (semn de carte, culoare sau notă). */
export function annotationKeys() {
  return [...new Set([...Object.keys(state.bookmarks), ...Object.keys(state.highlights), ...Object.keys(state.notes)])];
}

/** Ultima modificare cunoscută a unui verset (pentru prima conectare); 0 dacă nu se știe. */
export function annotationTime(key) {
  return Math.max(state.bookmarks[key]?.at || 0, state.notes[key]?.at || 0);
}

/** Rândul din cont pentru un verset (null pe câmpurile goale = șters). */
export function annotationRow(key) {
  const bm = state.bookmarks[key];
  return {
    verse_key: key,
    bookmarked_at: bm ? new Date(bm.at || Date.now()).toISOString() : null,
    collection: bm?.collection ?? null,
    highlight: state.highlights[key] ?? null,
    note: state.notes[key]?.text ?? null,
  };
}

/** Aplică rânduri venite din cont (fără să le pună în coada de trimis). */
export function applyRemoteAnnotations(rows) {
  if (!rows.length) return;
  const bookmarks = { ...state.bookmarks };
  const highlights = { ...state.highlights };
  const notes = { ...state.notes };
  for (const r of rows) {
    const k = r.verse_key;
    if (r.bookmarked_at) bookmarks[k] = { at: Date.parse(r.bookmarked_at), collection: r.collection ?? null };
    else delete bookmarks[k];
    if (r.highlight) highlights[k] = r.highlight;
    else delete highlights[k];
    if (r.note) notes[k] = { text: r.note, at: Date.parse(r.updated_at) || Date.now() };
    else delete notes[k];
  }
  update('bookmarks', bookmarks);
  update('highlights', highlights);
  update('notes', notes);
}

/** Șterge toate adnotările de pe acest dispozitiv (la deconectare, la cerere). */
export function clearLocalAnnotations() {
  update('bookmarks', {});
  update('highlights', {});
  update('notes', {});
}
