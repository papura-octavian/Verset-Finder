// Lexiconul textului Original: ce înseamnă un cuvânt grecesc / ebraic din
// cititor și ce formă gramaticală are.
//
// Date (generate de scripts/convertOriginal.mjs + scripts/buildLexicon.mjs):
//   - original-words.json: { table: ["lemă|morfologie", …], books: [{ abbrev,
//     chapters: [["idx idx idx …", …]] }] } — pentru fiecare cuvânt din verset,
//     indexul (bază 36) perechii lemă+morfologie din `table`.
//   - lexicon.json: { "G0026": [lemă, transliterare, sens RO, sens EN,
//     definiție EN, nume propriu (0/1), explicație RO (opțional)] }.
// Cuvintele unui verset = bucățile dintre spații / maqaf care conțin litere
// (aceeași regulă ca în convertor), deci se potrivesc numărând.

import wordsData from '../data/original-words.json';
import lexicon from '../data/lexicon.json';
import { norm } from './search.js';

const byBook = new Map(wordsData.books.map((b) => [b.abbrev, b.chapters]));

/** Cuvintele unui verset: [{ lemma: "c/d/H0776", morph: "HC/Td/Ncbsa" }, …] sau null. */
export function verseWords(abbrev, chapter, verse) {
  const line = byBook.get(abbrev)?.[chapter - 1]?.[verse - 1];
  if (line == null) return null;
  return line
    ? line.split(' ').map((t) => {
        const [lemma, morph] = wordsData.table[parseInt(t, 36)].split('|');
        return { lemma, morph };
      })
    : [];
}

const HAS_LETTER = /\p{L}/u;

/**
 * Textul unui verset → bucăți: { text, word } unde `word` e indexul
 * cuvântului (0, 1, 2…) sau null pentru spații / maqaf / semne.
 */
export function splitWords(text) {
  let n = 0;
  return text
    .split(/([\s־]+)/)
    .filter((s) => s !== '')
    .map((s) => (HAS_LETTER.test(s) ? { text: s, word: n++ } : { text: s, word: null }));
}

/** Intrarea de lexicon a unei chei („G0026", „H1254a"). */
export function lexEntry(key) {
  const e = lexicon[key];
  if (!e) return null;
  return { key, lemma: e[0], translit: e[1], ro: e[2], en: e[3], def: e[4], name: !!e[5], expl: e[6] ?? '' };
}

// De câte ori apare fiecare lemă (calculat o singură dată, la prima cerere).
let freqCache = null;
export function lemmaCount(key) {
  if (!freqCache) {
    const mainOf = wordsData.table.map((k) => mainLemma(k.split('|')[0]));
    freqCache = new Map();
    for (const b of wordsData.books)
      for (const ch of b.chapters)
        for (const v of ch)
          if (v)
            for (const t of v.split(' ')) {
              const m = mainOf[parseInt(t, 36)];
              if (m) freqCache.set(m, (freqCache.get(m) ?? 0) + 1);
            }
  }
  return freqCache.get(key) ?? 0;
}

// ------------------------------------------------------------------------
// DEX: căutare în tot lexiconul + aparițiile unei leme
// ------------------------------------------------------------------------

// Cuvintele unui text normalizat (pentru potrivirea pe cuvinte întregi).
const tokensOf = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

let dexIndex = null;
function buildDexIndex() {
  dexIndex = Object.keys(lexicon).map((key) => {
    const e = lexEntry(key);
    const ro = norm(e.ro || '');
    const en = norm(e.en || '');
    return {
      ...e,
      count: lemmaCount(key),
      greek: key[0] === 'G',
      n: {
        lemma: norm(e.lemma).replace(/[^\p{L}]/gu, ''),
        translit: norm(e.translit).replace(/[^a-z]/g, ''),
        ro,
        en,
        roWords: tokensOf(ro),
        enWords: tokensOf(en),
      },
    };
  });
  return dexIndex;
}

/** Toate intrările lexiconului, cu frecvența în text (calculat o dată). */
export function dexEntries() {
  return dexIndex ?? buildDexIndex();
}

// „G26" / „g0026" / „H1254" → prefixul cheii, ca să găsească și variantele (H1254a, H1254b).
function strongQuery(q) {
  const m = q.trim().match(/^([gh])\s*0*(\d{1,4})([a-z])?$/i);
  return m ? m[1].toUpperCase() + m[2].padStart(4, '0') + (m[3] ?? '').toLowerCase() : null;
}

/**
 * Caută în DEX după: sensul în română / engleză, cuvântul grecesc sau ebraic
 * (fără accente / vocale), transliterare sau numărul Strong.
 * @param {string} query
 * @param {{ lang?: 'all'|'greek'|'hebrew', names?: boolean }} opts
 * @returns intrările potrivite, cele mai relevante primele (apoi cele mai frecvente).
 */
export function searchDex(query, { lang = 'all', names = true } = {}) {
  const all = dexEntries().filter(
    (e) => (lang === 'all' || (lang === 'greek') === e.greek) && (names || !e.name)
  );
  const q = norm(query || '').trim();
  if (!q) return [...all].sort((a, b) => b.count - a.count);

  const strong = strongQuery(q);
  if (strong) return all.filter((e) => e.key.startsWith(strong)).sort((a, b) => b.count - a.count);

  const ql = q.replace(/[^\p{L}\s]/gu, '').trim();
  const qLetters = ql.replace(/\s+/g, '');
  const qWords = tokensOf(ql);
  const scored = [];
  for (const e of all) {
    const n = e.n;
    let s = 0;
    // Cuvântul original (greacă / ebraică) și transliterarea.
    if (qLetters && n.lemma === qLetters) s = 100;
    else if (qLetters && n.translit === qLetters) s = 95;
    else if (qLetters.length >= 2 && n.lemma.startsWith(qLetters)) s = 70;
    else if (qLetters.length >= 3 && n.translit.startsWith(qLetters)) s = 65;
    // Sensul în română (prioritar) și în engleză: cuvinte întregi, apoi început de cuvânt.
    const wordScore = (words, full, base) => {
      if (!qWords.length) return 0;
      if (full === ql) return base + 10;
      if (qWords.every((w) => words.includes(w))) return base;
      if (qWords.every((w) => words.some((x) => x.startsWith(w)))) return base - 25;
      if (ql.length >= 3 && full.includes(ql)) return base - 40;
      return 0;
    };
    s = Math.max(s, wordScore(n.roWords, n.ro, 90), wordScore(n.enWords, n.en, 80));
    if (s > 0) scored.push([s, e]);
  }
  scored.sort((a, b) => b[0] - a[0] || b[1].count - a[1].count);
  return scored.map(([, e]) => e);
}

const occCache = new Map();
/**
 * Toate aparițiile unei leme în text, în ordinea Bibliei:
 * [{ abbrev, chapter, verse, index (al câtelea cuvânt), morph }].
 */
export function lemmaOccurrences(key) {
  if (occCache.has(key)) return occCache.get(key);
  const hit = wordsData.table.map((k) => {
    const [l, m] = k.split('|');
    return mainLemma(l) === key ? m : null;
  });
  const out = [];
  for (const b of wordsData.books)
    b.chapters.forEach((ch, ci) =>
      ch.forEach((v, vi) => {
        if (!v) return;
        v.split(' ').forEach((t, i) => {
          const m = hit[parseInt(t, 36)];
          if (m != null) out.push({ abbrev: b.abbrev, chapter: ci + 1, verse: vi + 1, index: i, morph: m });
        });
      })
    );
  occCache.set(key, out);
  return out;
}

/** Analiza gramaticală pentru o cheie de lexicon (greacă sau ebraică). */
export function describeMorph(key, morph) {
  return key[0] === 'G' ? greekMorph(morph) : hebrewMorph(morph);
}

/** Lema principală dintr-o lemă compusă ebraică („c/d/H0776" → „H0776"). */
export function mainLemma(lemma) {
  return lemma.split('/').filter((p) => /^[GH]\d/.test(p)).pop() ?? null;
}

// Prefixele ebraice de o literă din OSHB (b/, c/, d/, k/, l/, m/, s/).
const HEB_PREFIX = {
  b: { he: 'בְּ', ro: 'în, cu, prin' },
  c: { he: 'וְ', ro: 'și; dar' },
  d: { he: 'הַ', ro: 'articol hotărât (-ul, -a)' },
  i: { he: 'הֲ', ro: 'particulă interogativă (oare?)' },
  k: { he: 'כְּ', ro: 'ca, precum' },
  l: { he: 'לְ', ro: 'la, spre, pentru' },
  m: { he: 'מִ', ro: 'din, de la' },
  s: { he: 'שֶׁ', ro: 'care, ce' },
};

/**
 * Tot ce știm despre un cuvânt: prefixele (ebraică), lema principală din
 * lexicon și analiza gramaticală în română.
 */
export function describeWord({ lemma, morph }) {
  const greek = lemma.startsWith('G');
  const parts = lemma.split('/');
  const prefixes = greek ? [] : parts.filter((p) => HEB_PREFIX[p]).map((p) => HEB_PREFIX[p]);
  const key = mainLemma(lemma);
  return {
    greek,
    lang: greek ? 'greacă' : morph.startsWith('A') ? 'aramaică' : 'ebraică',
    key,
    entry: key ? lexEntry(key) : null,
    prefixes,
    grammar: greek ? greekMorph(morph) : hebrewMorph(morph),
  };
}

// ------------------------------------------------------------------------
// Analiza gramaticală — greacă (etichete Robinson, ca în Nestle 1904)
// ------------------------------------------------------------------------

const G_CASE = { N: 'nominativ', G: 'genitiv', D: 'dativ', A: 'acuzativ', V: 'vocativ' };
const G_NUM = { S: 'singular', P: 'plural' };
const G_GEN = { M: 'masculin', F: 'feminin', N: 'neutru' };
const G_TENSE = { P: 'prezent', I: 'imperfect', F: 'viitor', A: 'aorist', R: 'perfect', L: 'mai-mult-ca-perfect' };
const G_VOICE = {
  A: 'activ',
  M: 'mediu',
  P: 'pasiv',
  E: 'mediu sau pasiv',
  D: 'mediu (deponent)',
  O: 'pasiv (deponent)',
  N: 'mediu sau pasiv (deponent)',
  Q: 'activ impersonal',
  X: '',
};
const G_MOOD = {
  I: 'indicativ',
  S: 'subjonctiv',
  O: 'optativ',
  M: 'imperativ',
  N: 'infinitiv',
  P: 'participiu',
  R: 'participiu imperativ',
};
const G_POS = {
  N: 'substantiv',
  A: 'adjectiv',
  T: 'articol',
  P: 'pronume personal',
  R: 'pronume relativ',
  C: 'pronume reciproc',
  D: 'pronume demonstrativ',
  K: 'pronume corelativ',
  I: 'pronume interogativ',
  X: 'pronume nehotărât',
  Q: 'pronume corelativ sau interogativ',
  F: 'pronume reflexiv',
  S: 'pronume posesiv',
};
const G_WORD = {
  ADV: 'adverb',
  CONJ: 'conjuncție',
  COND: 'conjuncție condițională',
  PRT: 'particulă',
  PREP: 'prepoziție',
  INJ: 'interjecție',
  ARAM: 'cuvânt aramaic',
  HEB: 'cuvânt ebraic',
  'N-PRI': 'nume propriu (nedeclinabil)',
  'A-NUI': 'numeral (nedeclinabil)',
  'N-LI': 'literă',
  'N-OI': 'substantiv nedeclinabil',
};
const person = (p) => ({ 1: 'pers. 1', 2: 'pers. 2', 3: 'pers. 3' })[p];

function cng(s) {
  // caz + număr + gen: „NSM"
  return [G_CASE[s[0]], G_NUM[s[1]], G_GEN[s[2]]].filter(Boolean);
}

export function greekMorph(code) {
  if (!code) return '';
  if (G_WORD[code]) return G_WORD[code];
  const [pos, ...rest] = code.split('-');
  // ADV-I, PRT-N, CONJ-N…: partea de vorbire + o nuanță; ajunge partea de vorbire.
  if (G_WORD[pos]) return G_WORD[pos] + (rest[0] === 'N' ? ' (negativă)' : rest[0] === 'I' ? ' (interogativă)' : '');
  if (pos === 'V') {
    const tv = rest[0] ?? '';
    const second = tv.startsWith('2');
    const t = second ? tv.slice(1) : tv;
    const out = ['verb', (second ? 'al doilea ' : '') + (G_TENSE[t[0]] ?? ''), G_VOICE[t[1]], G_MOOD[t[2]]];
    const tail = rest[1] ?? '';
    if (/^[123][SP]$/.test(tail)) out.push(person(tail[0]), G_NUM[tail[1]]);
    else if (/^[NGDAV][SP][MFN]$/.test(tail)) out.push(...cng(tail));
    return out.filter(Boolean).join(' · ');
  }
  const label = G_POS[pos];
  if (!label) return code;
  const s = rest[0] ?? '';
  if (pos === 'S') {
    // posesiv: persoana posesorului + numărul lui, apoi caz/număr/gen
    const m = s.match(/^([123])([SP])([NGDAV][SP][MFN])$/);
    if (m) return [label, `al ${person(m[1])} ${G_NUM[m[2]]}`, ...cng(m[3])].join(' · ');
  }
  const m = s.match(/^([123])?([NGDAV])?([SP])?([MFN])?$/);
  if (!m) return label;
  return [label, m[1] && person(m[1]), m[2] && G_CASE[m[2]], m[3] && G_NUM[m[3]], m[4] && G_GEN[m[4]]].filter(Boolean).join(' · ');
}

// ------------------------------------------------------------------------
// Analiza gramaticală — ebraică / aramaică (etichete OSHB)
// ------------------------------------------------------------------------

const H_STEM = {
  q: 'qal', N: 'nifal', p: 'piel', P: 'pual', h: 'hifil', H: 'hofal', t: 'hitpael', o: 'polel', O: 'polal',
  r: 'hitpolel', m: 'poel', M: 'poal', k: 'palel', K: 'pulal', Q: 'qal pasiv', l: 'pilpel', L: 'polpal',
  f: 'hitpalpel', D: 'nitpael', j: 'pealal', i: 'pilel', u: 'hotpaal', c: 'tifil', v: 'hiștafel',
  w: 'nitpalel', y: 'nitpoel', z: 'hitpoel',
};
const A_STEM = {
  q: 'peal', Q: 'peil', u: 'hitpeel', p: 'pael', P: 'itpaal', M: 'hitpaal', a: 'afel', h: 'hafel', s: 'șafel',
  e: 'șafel', H: 'hofal', i: 'itpeel', t: 'hiștafel', v: 'iștafel', w: 'hitafel', o: 'polel', z: 'itpoel',
  r: 'hitpolel', f: 'hitpalpel', b: 'hefal', c: 'tifel', m: 'poel', l: 'palpel', L: 'itpalpel', O: 'itpolel',
  G: 'itafal',
};
const H_TYPE = {
  p: 'perfect (qatal)',
  q: 'perfect consecutiv (weqatal)',
  i: 'imperfect (yiqtol)',
  w: 'imperfect consecutiv (wayyiqtol)',
  h: 'cohortativ',
  j: 'jusiv',
  v: 'imperativ',
  r: 'participiu activ',
  s: 'participiu pasiv',
  a: 'infinitiv absolut',
  c: 'infinitiv construct',
};
const H_GEN = { m: 'masculin', f: 'feminin', b: 'masculin și feminin', c: 'comun' };
const H_NUM = { s: 'singular', p: 'plural', d: 'dual' };
const H_STATE = { a: 'absolut', c: 'construct', d: 'determinat' };
const H_PERS = { 1: 'pers. 1', 2: 'pers. 2', 3: 'pers. 3' };

function hebrewPart(p, aramaic) {
  const c = p[0];
  const s = p.slice(1);
  switch (c) {
    case 'V': {
      const stem = (aramaic ? A_STEM : H_STEM)[s[0]];
      const type = H_TYPE[s[1]];
      const rest = s.slice(2);
      const out = ['verb', stem, type];
      if (/^[123]/.test(rest)) out.push(H_PERS[rest[0]], H_GEN[rest[1]], H_NUM[rest[2]]);
      else out.push(H_GEN[rest[0]], H_NUM[rest[1]], H_STATE[rest[2]]);
      return out.filter(Boolean).join(' · ');
    }
    case 'N': {
      if (s[0] === 'p') return 'nume propriu' + ({ m: ' (persoană)', f: ' (persoană)', l: ' (loc)', t: ' (titlu)' }[s[1]] ?? '');
      const kind = { c: 'substantiv', g: 'substantiv (etnic)' }[s[0]] ?? 'substantiv';
      return [kind, H_GEN[s[1]], H_NUM[s[2]], H_STATE[s[3]]].filter(Boolean).join(' · ');
    }
    case 'A': {
      const kind = { a: 'adjectiv', c: 'numeral cardinal', g: 'adjectiv (etnic)', o: 'numeral ordinal' }[s[0]] ?? 'adjectiv';
      return [kind, H_GEN[s[1]], H_NUM[s[2]], H_STATE[s[3]]].filter(Boolean).join(' · ');
    }
    case 'P': {
      const kind = { d: 'pronume demonstrativ', f: 'pronume nehotărât', i: 'pronume interogativ', p: 'pronume personal', r: 'pronume relativ' }[s[0]] ?? 'pronume';
      const rest = s.slice(1);
      return [kind, H_PERS[rest[0]], H_GEN[rest[1]], H_NUM[rest[2]]].filter(Boolean).join(' · ');
    }
    case 'S': {
      if (s[0] === 'd') return 'sufix direcțional (spre…)';
      if (s[0] === 'h') return 'sufix paragogic (he)';
      if (s[0] === 'n') return 'sufix paragogic (nun)';
      return ['sufix pronominal', H_PERS[s[1]], H_GEN[s[2]], H_NUM[s[3]]].filter(Boolean).join(' · ');
    }
    case 'R':
      return s[0] === 'd' ? 'prepoziție + articol' : 'prepoziție';
    case 'C':
      return 'conjuncție';
    case 'D':
      return 'adverb';
    case 'T':
      return (
        {
          a: 'particulă afirmativă',
          d: 'articol hotărât',
          e: 'particulă de îndemn',
          i: 'particulă interogativă',
          j: 'interjecție',
          m: 'particulă demonstrativă',
          n: 'negație',
          o: 'marca complementului direct',
          r: 'particulă relativă',
        }[s[0]] ?? 'particulă'
      );
    default:
      return p;
  }
}

/** „HC/Vqw3ms" → „conjuncție + verb · qal · imperfect consecutiv · pers. 3 · masculin · singular". */
export function hebrewMorph(code) {
  if (!code) return '';
  const aramaic = code[0] === 'A';
  return code
    .slice(1)
    .split('/')
    .map((p) => hebrewPart(p, aramaic))
    .join(' + ');
}
