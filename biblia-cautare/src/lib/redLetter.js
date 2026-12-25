// The words of Jesus in the RCCV text (built by scripts/buildRedLetters.mjs).
// Only that translation has them marked.

import data from '../data/redletter.json';

/** undefined = none, 0 = the whole verse, or flat [from, to) character pairs. */
export function redRanges(translation, abbrev, chapter, verse) {
  return translation.id === 'rccv' ? data[`${abbrev}.${chapter}.${verse}`] : undefined;
}
