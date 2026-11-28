// Textul în limbile originale („Original"): VT în ebraică/aramaică (WLC),
// NT în greacă koine (Nestle 1904), în același format ca celelalte traduceri:
//   [{ abbrev, name, chapters: [[versete...]] }]
// plus, pentru fiecare cuvânt, lema (numărul Strong extins) și analiza
// gramaticală, în original-words.json (pentru lexiconul din cititor).
//
// Surse (locale, NU intră în git — în <repo>/data-src/):
//   - data-src/wlc/<Carte>.xml + data-src/wlc/VerseMap.xml — Westminster
//     Leningrad Codex prin Open Scriptures Hebrew Bible (OSIS), din
//     https://github.com/openscriptures/morphhb/tree/master/wlc
//   - data-src/Nestle1904.csv — Nestle 1904, un cuvânt pe linie, din
//     https://github.com/biblicalhumanities/Nestle1904/tree/master/morph
//
// Versificarea: WLC numerotează ca textul masoretic (titlurile psalmilor sunt
// versetul 1, Maleahi are 3 capitole, Ioel 4 etc.). VerseMap.xml dă maparea
// WLC → KJV, pe care o urmează și RCCV/ASV; o aplicăm ca versetele să rămână
// aliniate (comparație, trimiteri, adnotări). Versetele WLC care cad pe
// același verset KJV se lipesc (ex.: titlul psalmului + v. 1, ca în RCCV).
//
// Ebraica: se păstrează consoanele + vocalele (niqqud); accentele de cantilație
// (te'amim) și meteg-ul se scot, ca textul să fie lizibil pentru studiu. La
// ketiv/qere se afișează qere (forma citită, vocalizată).
//
// Cuvintele: în textul unui verset, „cuvânt" = o bucată dintre spații / maqaf
// (־) care conține măcar o literă. Lista de lemme a versetului are exact atâtea
// elemente, în aceeași ordine (verificat la final), deci clientul le
// potrivește doar numărând.
//
// Rulare (din biblia-cautare/):  node scripts/convertOriginal.mjs
// Ieșire: src/data/original.json + src/data/original-words.json

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOKS_RO } from '../src/data/books.js';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', '..', 'data-src');
const OUT = join(here, '..', 'src', 'data');

// Codurile OSIS → abrevierile aplicației.
const OSIS = {
  Gen: 'gn', Exod: 'ex', Lev: 'lv', Num: 'nm', Deut: 'dt', Josh: 'js',
  Judg: 'jud', Ruth: 'rt', '1Sam': '1sm', '2Sam': '2sm', '1Kgs': '1kgs',
  '2Kgs': '2kgs', '1Chr': '1ch', '2Chr': '2ch', Ezra: 'ezr', Neh: 'ne',
  Esth: 'et', Job: 'job', Ps: 'ps', Prov: 'prv', Eccl: 'ec', Song: 'so',
  Isa: 'is', Jer: 'jr', Lam: 'lm', Ezek: 'ez', Dan: 'dn', Hos: 'ho',
  Joel: 'jl', Amos: 'am', Obad: 'ob', Jonah: 'jn', Mic: 'mi', Nah: 'na',
  Hab: 'hk', Zeph: 'zp', Hag: 'hg', Zech: 'zc', Mal: 'ml',
  Matt: 'mt', Mark: 'mk', Luke: 'lk', John: 'jo', Acts: 'act', Rom: 'rm',
  '1Cor': '1co', '2Cor': '2co', Gal: 'gl', Eph: 'eph', Phil: 'ph', Col: 'cl',
  '1Thess': '1ts', '2Thess': '2ts', '1Tim': '1tm', '2Tim': '2tm', Titus: 'tt',
  Phlm: 'phm', Heb: 'hb', Jas: 'jm', '1Pet': '1pe', '2Pet': '2pe',
  '1John': '1jo', '2John': '2jo', '3John': '3jo', Jude: 'jd', Rev: 're',
};
const OT_FILES = Object.keys(OSIS).slice(0, 39);

// Câte „cuvinte" (bucăți cu litere între spații / maqaf) are un text.
// Aceeași regulă o folosește clientul (lib/lexicon.js → splitWords).
const WORD_SPLIT = /[\s־]+/;
const HAS_LETTER = /\p{L}/u;
export function countWords(s) {
  return s.split(WORD_SPLIT).filter((t) => HAS_LETTER.test(t)).length;
}

// Un verset în lucru: text + lista de cuvinte [lemă, morfologie].
const emptyVerse = () => ({ t: '', k: [] });
function append(v, text, toks) {
  const t = text.trim();
  if (!t) return v;
  v.t = v.t ? v.t + ' ' + t : t;
  v.k.push(...toks);
  return v;
}

function solidify(chapters) {
  return Array.from(chapters, (verses) => Array.from(verses ?? [], (v) => v ?? emptyVerse()));
}

// "Gen.32.1" / "1Kgs.18.34!a" → [carte, capitol, verset]
function parseOsisRef(ref) {
  const [book, c, v] = ref.replace(/!.*$/, '').split('.');
  return [book, Number(c), Number(v)];
}

// --- VT: WLC (OSHB) ---

function loadVerseMap() {
  const xml = readFileSync(join(SRC, 'wlc', 'VerseMap.xml'), 'utf8');
  const full = new Map(); // "Gen.32.1" → [c, v] în KJV (prima mapare contează)
  // Versete împărțite: "Ps.13.6" → { a: [c, v] | null, b: [c, v] | null }
  // (jumătatea nelistată rămâne la numărul ei).
  const partial = new Map();
  for (const [, wlc, kjv] of xml.matchAll(/<verse wlc="([^"]+)" kjv="([^"]+)"/g)) {
    const [, c, v] = parseOsisRef(kjv);
    const half = wlc.match(/!([ab])$/)?.[1];
    const key = wlc.replace(/!.*$/, '');
    if (half) {
      const e = partial.get(key) ?? { a: null, b: null };
      e[half] = [c, v];
      partial.set(key, e);
    } else if (!full.has(key)) {
      full.set(key, [c, v]);
    }
  }
  return { full, partial };
}

// Pașii comuni text/cuvinte: ketiv scos, qere păstrat, note și marcaje scoase.
function hebrewClean(raw) {
  return raw
    .replace(/<w type="x-ketiv"[^>]*>[\s\S]*?<\/w>/g, '')
    .replace(/<note type="variant">[\s\S]*?<rdg type="x-qere">([\s\S]*?)<\/rdg>[\s\S]*?<\/note>/g, '$1')
    .replace(/<note\b[^>]*>[\s\S]*?<\/note>/g, '')
    // Marcaje de paragraf (פ / ס) și nun inversat — nu fac parte din text.
    .replace(/<seg type="x-(?:pe|samekh|reversednun)">[\s\S]*?<\/seg>/g, '')
    // Literele mari / mici / suspendate (ex. Deut 6:4) stau în interiorul
    // cuvântului: se păstrează litera, fără să rupă cuvântul.
    .replace(/<seg type="x-(?:large|small|suspended)">([\s\S]*?)<\/seg>/g, '$1');
}

// Textul unui verset, încă cu accentele (atnach-ul e nevoie la împărțire).
function hebrewAccented(clean) {
  return clean
    .replace(/<w\b[^>]*>([\s\S]*?)<\/w>/g, '$1 ')
    .replace(/\s*<seg type="x-maqqef">([\s\S]*?)<\/seg>\s*/g, '$1')
    .replace(/\s*<seg type="x-sof-pasuq">([\s\S]*?)<\/seg>/g, '$1')
    .replace(/<seg\b[^>]*>([\s\S]*?)<\/seg>/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\//g, '') // separatorii de morfeme din OSHB
    .replace(/\s+/g, ' ')
    .trim();
}

// Lema OSHB → cheia noastră: "b/7225" → "b/H7225", "1254 a" → "H1254a",
// "1008+" → "H1008" (prefixele de o literă rămân: b, c, d, k, l, m, s…).
function hebrewLemma(lemma) {
  return lemma
    .split('/')
    .map((p) => {
      const m = p.trim().match(/^(\d+)\s*([a-z])?\+?$/);
      return m ? 'H' + m[1].padStart(4, '0') + (m[2] ?? '') : p.trim();
    })
    .join('/');
}

function hebrewWords(clean) {
  return [...clean.matchAll(/<w ([^>]*)>/g)].map(([, attrs]) => [
    hebrewLemma(attrs.match(/lemma="([^"]*)"/)?.[1] ?? ''),
    attrs.match(/morph="([^"]*)"/)?.[1] ?? '',
  ]);
}

function stripAccents(s) {
  return s
    .replace(/[֑-ֽ֯]/g, '') // cantilație + meteg
    .normalize('NFC')
    .trim();
}

// Unde atnach-ul nu cade exact la granița KJV: împarte înaintea acestor cuvinte.
const SPLIT_BEFORE = {
  'Ps.13.6': 'אָשִׁירָה',
  '1Kgs.20.3': 'כַּסְפְּךָ',
  '1Kgs.22.21': 'וַיֹּאמֶר יְהוָה',
};

// Împarte un verset la atnach (cezura principală); altfel la jumătate.
function splitVerse(osisID, text) {
  const marker = SPLIT_BEFORE[osisID];
  if (marker) {
    const s = stripAccents(text);
    const i = s.indexOf(marker);
    if (i < 0) throw new Error(`${osisID}: nu găsesc „${marker}"`);
    return [s.slice(0, i), s.slice(i)];
  }
  const words = text.split(' ');
  let i = words.findIndex((w) => w.includes('֑'));
  if (i < 0 || i === words.length - 1) i = Math.floor(words.length / 2) - 1;
  return [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')];
}

function parseWlc(names) {
  const { full, partial } = loadVerseMap();
  const books = [];
  let remapped = 0;
  for (const code of OT_FILES) {
    const xml = readFileSync(join(SRC, 'wlc', `${code}.xml`), 'utf8');
    const chapters = [];
    const put = ([c, v], text, toks) => {
      const ch = (chapters[c - 1] ??= []);
      ch[v - 1] = append(ch[v - 1] ?? emptyVerse(), text, toks);
    };
    for (const [, osisID, raw] of xml.matchAll(/<verse osisID="([^"]+)">([\s\S]*?)<\/verse>/g)) {
      const [, c, v] = parseOsisRef(osisID);
      const clean = hebrewClean(raw);
      const text = hebrewAccented(clean);
      const toks = hebrewWords(clean);
      const halves = partial.get(osisID);
      if (halves) {
        const [a, b] = splitVerse(osisID, text);
        const na = countWords(a);
        put(halves.a ?? [c, v], stripAccents(a), toks.slice(0, na));
        put(halves.b ?? [c, v], stripAccents(b), toks.slice(na));
        remapped++;
        continue;
      }
      const mapped = full.get(osisID);
      if (mapped) remapped++;
      put(mapped ?? [c, v], stripAccents(text), toks);
    }
    const abbrev = OSIS[code];
    books.push({ abbrev, name: names[abbrev].name, chapters: solidify(chapters) });
  }
  console.log(`  (versete renumerotate WLC → KJV: ${remapped})`);
  return books;
}

// --- NT: Nestle 1904 (un cuvânt pe linie: "Matt 1:1<TAB>Βίβλος<TAB>morf<TAB>…<TAB>strong") ---

function parseNestle(names) {
  const csv = readFileSync(join(SRC, 'Nestle1904.csv'), 'utf8').replace(/^﻿/, '');
  const byBook = new Map();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [bcv, word, morph, , strongs] = line.split('\t');
    const m = bcv.match(/^(\S+) (\d+):(\d+)$/);
    if (!m) continue;
    const abbrev = OSIS[m[1]];
    if (!abbrev) {
      console.warn(`  ATENȚIE: carte nemapată: ${m[1]}`);
      continue;
    }
    if (!byBook.has(abbrev)) byBook.set(abbrev, []);
    const chapters = byBook.get(abbrev);
    const ch = (chapters[Number(m[2]) - 1] ??= []);
    const i = Number(m[3]) - 1;
    const lemma = 'G' + String(strongs ?? '').split('&')[0].trim().padStart(4, '0');
    ch[i] = append(ch[i] ?? emptyVerse(), word.normalize('NFC'), [[lemma, (morph ?? '').trim()]]);
  }
  return [...byBook].map(([abbrev, chapters]) => ({ abbrev, name: names[abbrev].name, chapters: solidify(chapters) }));
}

// Cele câteva locuri unde Nestle 1904 împarte versetele altfel decât KJV/RCCV.
function alignNt(books) {
  const ch = (abbrev, c) => books.find((b) => b.abbrev === abbrev).chapters[c - 1];
  const splitAt = (v, marker) => {
    const i = v.t.indexOf(marker);
    if (i < 0) throw new Error(`Nu găsesc „${marker}" pentru împărțire`);
    const a = v.t.slice(0, i).trim();
    const n = countWords(a);
    return [
      { t: a, k: v.k.slice(0, n) },
      { t: v.t.slice(i).trim(), k: v.k.slice(n) },
    ];
  };
  const join2 = (a, b) => ({ t: `${a.t} ${b.t}`, k: [...a.k, ...b.k] });
  // Marcu 16: finalul scurt e numerotat „16:99" — nu are corespondent în RCCV.
  ch('mk', 16).length = 20;
  // Fapte 19:40 conține și 19:41 („καὶ ταῦτα εἰπὼν…").
  const acts = ch('act', 19);
  [acts[39], acts[40]] = splitAt(acts[39], 'καὶ ταῦτα εἰπὼν');
  // 2 Corinteni 13:12 = KJV 12 + 13; binecuvântarea (13) e KJV 14.
  const co = ch('2co', 13);
  co.splice(11, 1, ...splitAt(co[11], 'Ἀσπάζονται ὑμᾶς'));
  // 3 Ioan 15 face parte din v. 14 în KJV/RCCV.
  const jo3 = ch('3jo', 1);
  jo3[13] = join2(jo3[13], jo3.pop());
  // Apocalipsa 12:18 („καὶ ἐστάθη…") e începutul lui 13:1 în KJV/RCCV.
  const rev12 = ch('re', 12);
  const rev13 = ch('re', 13);
  rev13[0] = join2(rev12.pop(), rev13[0]);
  return books;
}

console.log('Convertesc VT (WLC, ebraică/aramaică)…');
const ot = parseWlc(BOOKS_RO);
console.log('Convertesc NT (Nestle 1904, greacă)…');
const nt = alignNt(parseNestle(BOOKS_RO));
const books = [...ot, ...nt];

// Textul (ca înainte) și cuvintele, separat.
const original = books.map((b) => ({ abbrev: b.abbrev, name: b.name, chapters: b.chapters.map((vs) => vs.map((v) => v.t)) }));

// Cuvintele: fiecare pereche [lemă, morfologie] unică primește un index în
// `table`; un verset devine șirul indexurilor (bază 36) separate prin spațiu.
const table = [];
const index = new Map();
let mismatches = 0;
const words = books.map((b) => ({
  abbrev: b.abbrev,
  chapters: b.chapters.map((vs, ci) =>
    vs.map((v, vi) => {
      if (countWords(v.t) !== v.k.length) {
        mismatches++;
        if (mismatches <= 5) console.log(`  NEPOTRIVIRE ${b.abbrev} ${ci + 1}:${vi + 1} text=${countWords(v.t)} lemme=${v.k.length}`);
      }
      return v.k
        .map(([l, m]) => {
          const key = `${l}|${m}`;
          if (!index.has(key)) {
            index.set(key, table.length);
            table.push(key);
          }
          return index.get(key).toString(36);
        })
        .join(' ');
    })
  ),
}));
if (mismatches) throw new Error(`${mismatches} versete au alt număr de cuvinte decât de lemme`);

// Comparație de structură cu RCCV (informativ).
const rccv = JSON.parse(readFileSync(join(OUT, 'rccv.json'), 'utf8'));
let diffs = 0;
for (const rb of rccv) {
  const ob = original.find((b) => b.abbrev === rb.abbrev);
  if (!ob) {
    console.log(`  LIPSEȘTE: ${rb.abbrev}`);
    continue;
  }
  if (ob.chapters.length !== rb.chapters.length) {
    diffs++;
    console.log(`  DIFERĂ capitole: ${rb.abbrev} RCCV=${rb.chapters.length} Original=${ob.chapters.length}`);
    continue;
  }
  rb.chapters.forEach((vs, i) => {
    const n = ob.chapters[i].length;
    if (n !== vs.length) {
      diffs++;
      console.log(`  DIFERĂ versete: ${rb.abbrev} ${i + 1} RCCV=${vs.length} Original=${n}`);
    }
  });
}
const total = original.reduce((s, b) => s + b.chapters.reduce((x, c) => x + c.length, 0), 0);
const empty = original.reduce((s, b) => s + b.chapters.reduce((x, c) => x + c.filter((v) => !v).length, 0), 0);
console.log(`Original: ${original.length} cărți, ${total} versete (${empty} goale), ${diffs} diferențe de structură față de RCCV`);
console.log(`  Cuvinte: ${books.reduce((s, b) => s + b.chapters.reduce((x, c) => x + c.reduce((y, v) => y + v.k.length, 0), 0), 0)}, perechi lemă+morfologie unice: ${table.length}`);
console.log(`  Geneza 1:1 → ${original[0].chapters[0][0]}`);
console.log(`  Ioan 1:1 → ${original.find((b) => b.abbrev === 'jo').chapters[0][0]}`);

writeFileSync(join(OUT, 'original.json'), JSON.stringify(original));
writeFileSync(join(OUT, 'original-words.json'), JSON.stringify({ table, books: words }));
console.log('Gata: src/data/original.json + src/data/original-words.json');
