import roData from '../data/rccv.json';
import enData from '../data/asv.json';
import originalData from '../data/original.json';
import { BOOKS_RO, BOOKS_EN } from '../data/books.js';

// Registrul traducerilor selectabile (Biblia principală în care se caută).
// Datele vin din scripts/convertBibles.mjs și scripts/convertOriginal.mjs
// (surse: data-src/, vezi THIRD_PARTY_NOTICES.md). Ca să adaugi alta:
// convertește-o la aceeași structură în src/data/, adaugă maparea de cărți în
// books.js și o intrare aici.
export const TRANSLATIONS = {
  rccv: {
    id: 'rccv',
    label: 'Cornilescu corectată (RCCV)',
    attribution: 'RCCV',
    lang: 'ro',
    data: roData,
    books: BOOKS_RO,
  },
  asv: {
    id: 'asv',
    label: 'American Standard Version (ASV)',
    attribution: 'ASV',
    lang: 'en',
    data: enData,
    books: BOOKS_EN,
  },
  // Textul în limbile originale: VT ebraică/aramaică (Westminster Leningrad
  // Codex), NT greacă koine (Nestle 1904). Numele cărților rămân românești ca
  // referințele (@ioan 3:16) să meargă la fel.
  original: {
    id: 'original',
    label: 'Original — ebraică/aramaică + greacă (RAW)',
    attribution: 'Original',
    lang: 'he',
    // Limba depinde de testament.
    langFor: (abbrev) => (BOOKS_RO[abbrev]?.testament === 'NT' ? 'grc' : 'he'),
    sourceFor: (abbrev) => (BOOKS_RO[abbrev]?.testament === 'NT' ? 'Nestle 1904' : 'WLC'),
    data: originalData,
    books: BOOKS_RO,
  },
};

export const TRANSLATION_LIST = Object.values(TRANSLATIONS);
export const DEFAULT_TRANSLATION = 'rccv';

/** Limba textului unei cărți din traducere („ro", „en", „he", „grc"). */
export function textLang(translation, abbrev) {
  return translation?.langFor?.(abbrev) ?? translation?.lang ?? 'ro';
}

/** Atributele HTML pentru un text de verset: limbă + direcție (ebraica e RTL). */
export function textAttrs(translation, abbrev) {
  if (!translation) return { dir: 'auto' };
  const lang = textLang(translation, abbrev);
  return { lang, dir: lang === 'he' ? 'rtl' : undefined };
}

/** Eticheta de sursă pentru o carte (ex. „WLC" / „Nestle 1904" la Original). */
export function sourceLabel(translation, abbrev) {
  return translation?.sourceFor?.(abbrev) ?? translation?.attribution ?? '';
}
