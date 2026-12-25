// Trimiterile biblice (cross-references) — trimiterile marginale din Biblia
// Cornilescu (Vechiul și Noul Testament), convertite cu scripts/buildCrossRefs.mjs în
// formatul compact:
//   { "mt.1.1": "neamului:lk.3.23|fiul:ps.132.11 is.11.1" }
//   (grupuri în ordinea semnelor din Cornilescu; fiecare grup = cuvântul din
//    verset la care stă semnul + țintele lui)

import data from '../data/crossrefs.json';
import { bookName } from './reader.js';

const TARGET_RE = /^(.+)\.(\d+)\.(\d+)(?:-(\d+))?$/;

/**
 * The references of a verse, grouped by the word that carries the sign.
 * @returns {Array<{ word: string, targets: Array<{abbrev, chapter, verse, verseEnd|null}> }>}
 */
export function getRefGroups(abbrev, chapter, verse) {
  const packed = data[`${abbrev}.${chapter}.${verse}`];
  if (!packed) return [];
  return packed.split('|').map((group) => {
    const sep = group.indexOf(':');
    const targets = group
      .slice(sep + 1)
      .split(' ')
      .map((t) => t.match(TARGET_RE))
      .filter(Boolean)
      .map((m) => ({ abbrev: m[1], chapter: Number(m[2]), verse: Number(m[3]), verseEnd: m[4] ? Number(m[4]) : null }));
    return { word: group.slice(0, sep), targets };
  });
}

/**
 * Trimiterile unui verset, în ordinea din Cornilescu.
 * @returns {Array<{abbrev, chapter, verse, verseEnd|null, word, group}>}
 *   [] dacă nu există; `word` = cuvântul marcat, `group` = indexul semnului.
 */
export function getCrossRefs(abbrev, chapter, verse) {
  return getRefGroups(abbrev, chapter, verse).flatMap((g, group) => g.targets.map((t) => ({ ...t, word: g.word, group })));
}

/** Eticheta afișabilă a unei trimiteri: „Romani 5:8", „1 Ioan 4:9-10". */
export function crossRefLabel(translation, ref) {
  return (
    `${bookName(translation, ref.abbrev)} ${ref.chapter}:${ref.verse}` +
    (ref.verseEnd ? `-${ref.verseEnd}` : '')
  );
}
