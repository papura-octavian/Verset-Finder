// Schema URL cu hash — UN SINGUR loc de parse/format pentru întreaga aplicație.
//
// Patru forme:
//   #<trad>/<carte>.<capitol>[.<verset>]   → cititor-overlay (ex. #rccv/jo.3.16, #rccv/ps.23)
//   #<trad>/r/<carte>.<capitol>[.<verset>] → pagina Citește (ex. #rccv/r/jo.3)
//   #<trad>/q=<căutare>                     → căutare reluată din link (ex. #rccv/q=credinta)
//   #<trad>/p/<pagină>[/<x>]                → Salvate, Predici, Personaje, Locuri, Cronologie, DEX (x = persoana / locul / evenimentul / cuvântul, ex. #rccv/p/dex/G3056)
//
// Notă: abrevierile de cărți pot conține cifre (1sm, 2co, 1jo), dar NICIODATĂ punct,
// deci putem împărți partea de referință după „." fără ambiguitate:
//   „1sm.3.16" → ['1sm', '3', '16'].
//
// Acest modul e PUR (string ↔ obiect), fără dependențe. Validarea semantică
// (traducerea există? cartea există? capitolul e în interval?) se face în App.

// Id-urile vechi de traduceri (link-uri partajate înainte de trecerea pe
// RCCV/ASV) sunt acceptate în continuare la parse.
const LEGACY_TRANSLATIONS = { vdc: 'rccv', kjv: 'asv' };

// Paginile fără poziție proprie, adresabile ca #<trad>/p/<pagină> (ca Back să le parcurgă).
const PAGES = ['saved', 'sermons', 'people', 'places', 'timeline', 'dex'];

/** Hash-ul unei pagini (Salvate / Predici / Personaje), opțional cu un element (persoana). */
export function formatPage(translation, page, sub = null) {
  return `#${translation}/p/${page}${sub ? '/' + encodeURIComponent(sub) : ''}`;
}

/**
 * Parsează un hash de URL într-o stare structurată.
 * @param {string} raw - ex. „#rccv/jo.3.16" sau „rccv/q=credinta" (cu sau fără „#").
 * @returns {null
 *   | { type: 'reader'|'read', translation: string, abbrev: string, chapter: number, verse: number|null }
 *   | { type: 'search', translation: string, query: string }}
 */
export function parseHash(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const h = raw.startsWith('#') ? raw.slice(1) : raw;
  if (!h) return null;

  const slash = h.indexOf('/');
  if (slash === -1) return null;

  let translation = h.slice(0, slash);
  let rest = h.slice(slash + 1);
  if (!translation || !rest) return null;
  translation = LEGACY_TRANSLATIONS[translation] || translation;

  // Formă căutare: #<trad>/q=<encoded>
  if (rest.startsWith('q=')) {
    const enc = rest.slice(2);
    let query;
    try {
      query = decodeURIComponent(enc);
    } catch {
      query = enc; // hash malformat: folosește bruta
    }
    if (!query.trim()) return null;
    return { type: 'search', translation, query };
  }

  // Formă pagina Citește: r/<carte>.<capitol>[.<verset>]
  let type = 'reader';
  if (rest.startsWith('r/')) {
    type = 'read';
    rest = rest.slice(2);
    if (!rest) return null;
  }

  // Formă pagină: p/<saved|sermons|people>[/<element>] (ex. p/people/abraham_58)
  if (rest.startsWith('p/')) {
    const [page, sub] = rest.slice(2).split('/');
    if (!PAGES.includes(page)) return null;
    return { type: 'page', translation, page, sub: sub ? decodeURIComponent(sub) : null };
  }

  // Referință: <carte>.<capitol>[.<verset>]
  const parts = rest.split('.');
  if (parts.length < 2) return null;

  const abbrev = parts[0];
  const chapter = parseInt(parts[1], 10);
  if (!abbrev || !Number.isInteger(chapter) || chapter < 1) return null;

  let verse = null;
  if (parts.length >= 3 && parts[2] !== '') {
    verse = parseInt(parts[2], 10);
    if (!Number.isInteger(verse) || verse < 1) return null;
  }

  return { type, translation, abbrev, chapter, verse };
}

/**
 * Construiește un hash de cititor.
 * @param {string} translation - id-ul traducerii (ex. „rccv")
 * @param {string} abbrev      - abrevierea cărții (ex. „jo")
 * @param {number} chapter     - capitolul (1-based)
 * @param {number|null} [verse]- versetul (1-based), opțional
 * @returns {string} ex. „#rccv/jo.3.16" sau „#rccv/jo.3"
 */
export function formatReader(translation, abbrev, chapter, verse = null) {
  let h = `#${translation}/${abbrev}.${chapter}`;
  if (verse != null) h += `.${verse}`;
  return h;
}

/**
 * Construiește un hash pentru pagina Citește.
 * @returns {string} ex. „#rccv/r/jo.3" sau „#rccv/r/jo.3.16"
 */
export function formatRead(translation, abbrev, chapter, verse = null) {
  let h = `#${translation}/r/${abbrev}.${chapter}`;
  if (verse != null) h += `.${verse}`;
  return h;
}

/**
 * Construiește un hash de căutare.
 * @param {string} translation - id-ul traducerii
 * @param {string} query       - textul căutat
 * @returns {string} ex. „#rccv/q=credinta"
 */
export function formatSearch(translation, query) {
  return `#${translation}/q=${encodeURIComponent(query)}`;
}
