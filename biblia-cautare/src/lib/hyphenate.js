// Syllable division for Romanian, as in Bibles printed in columns: without it,
// justified text leaves wide gaps between words (browsers have no hyphenation
// dictionary for Romanian).
//
// Only "soft" hyphens (U+00AD) are added: invisible, and used by the browser
// just where it really breaks a line. `stripSoftHyphens` removes them on copy.

const SHY = '\u00AD';
// Glues what it stands between: no line break there. Used for clitics ("i-a",
// "n-au"; "oprindu-Se" may still break).
const JOINER = '\u2060';
const VOWELS = 'aăâeiîouAĂÂEIÎOU';
// Consonant pairs that open a syllable together (a-pro-pi-at, su-fle-tul).
const ONSETS = new Set(['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'hr', 'pl', 'pr', 'tl', 'tr', 'vl', 'vr', 'ch', 'gh']);

const isVowel = (ch) => VOWELS.includes(ch);

function hyphenateWord(word) {
  if (word.length < 6) return word;
  const cuts = [];
  for (let i = 1; i < word.length; i++) {
    if (isVowel(word[i]) || !isVowel(word[i - 1])) continue;
    // The consonants between two vowels: word[i..j)
    let j = i;
    while (j < word.length && !isVowel(word[j])) j++;
    if (j === word.length) break; // final consonants stay with their syllable
    const n = j - i;
    let cut = i; // a single consonant goes to the next syllable
    if (n >= 2) {
      const last2 = word.slice(j - 2, j).toLowerCase();
      cut = ONSETS.has(last2) ? j - 2 : j - 1;
    }
    // At least two letters stay up and three go to the next line.
    if (cut >= 2 && word.length - cut >= 3) cuts.push(cut);
  }
  let out = '';
  let from = 0;
  for (const c of cuts) {
    out += word.slice(from, c) + SHY;
    from = c;
  }
  return out + word.slice(from);
}

/** The text with soft hyphens wherever a Romanian word may break. */
export function softHyphens(text) {
  return text.replace(/\p{L}+/gu, hyphenateWord).replace(/(?<!\p{L}|\u00AD)(\p{L}{1,3})-(?=\p{L})/gu, `$1-${JOINER}`);
}

/** The text without the invisible characters of `softHyphens` (for copying). */
export function stripSoftHyphens(text) {
  return text.replaceAll(SHY, '').replaceAll(JOINER, '');
}
