// Textul în limbile originale („Original"): VT în ebraică/aramaică (WLC),
// NT în greacă koine (Nestle 1904), în același format ca celelalte traduceri:
//   [{ abbrev, name, chapters: [[versete...]] }]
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
// Rulare (din biblia-cautare/):  node scripts/convertOriginal.mjs
// Ieșire: src/data/original.json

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

function solidify(chapters) {
  return Array.from(chapters, (verses) => Array.from(verses ?? [], (v) => v ?? ''));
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

// Textul unui verset, încă cu accentele (atnach-ul e nevoie la împărțire).
function hebrewAccented(raw) {
  return raw
    // ketiv/qere: scoate ketiv-ul, păstrează qere-ul (din <rdg>).
    .replace(/<w type="x-ketiv"[^>]*>[\s\S]*?<\/w>/g, '')
    .replace(/<note type="variant">[\s\S]*?<rdg type="x-qere">([\s\S]*?)<\/rdg>[\s\S]*?<\/note>/g, '$1')
    .replace(/<note\b[^>]*>[\s\S]*?<\/note>/g, '')
    // Marcaje de paragraf (פ / ס) și nun inversat — nu fac parte din text.
    .replace(/<seg type="x-(?:pe|samekh|reversednun)">[\s\S]*?<\/seg>/g, '')
    .replace(/<w\b[^>]*>([\s\S]*?)<\/w>/g, '$1 ')
    .replace(/\s*<seg type="x-maqqef">([\s\S]*?)<\/seg>\s*/g, '$1')
    .replace(/\s*<seg type="x-sof-pasuq">([\s\S]*?)<\/seg>/g, '$1')
    .replace(/<seg\b[^>]*>([\s\S]*?)<\/seg>/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\//g, '') // separatorii de morfeme din OSHB
    .replace(/\s+/g, ' ')
    .trim();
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
    const put = ([c, v], raw) => {
      const text = raw.trim();
      if (!text) return;
      const ch = (chapters[c - 1] ??= []);
      ch[v - 1] = ch[v - 1] ? ch[v - 1] + ' ' + text : text;
    };
    for (const [, osisID, raw] of xml.matchAll(/<verse osisID="([^"]+)">([\s\S]*?)<\/verse>/g)) {
      const [, c, v] = parseOsisRef(osisID);
      const text = hebrewAccented(raw);
      const halves = partial.get(osisID);
      if (halves) {
        const [a, b] = splitVerse(osisID, text);
        put(halves.a ?? [c, v], stripAccents(a));
        put(halves.b ?? [c, v], stripAccents(b));
        remapped++;
        continue;
      }
      const mapped = full.get(osisID);
      if (mapped) remapped++;
      put(mapped ?? [c, v], stripAccents(text));
    }
    const abbrev = OSIS[code];
    books.push({ abbrev, name: names[abbrev].name, chapters: solidify(chapters) });
  }
  console.log(`  (versete renumerotate WLC → KJV: ${remapped})`);
  return books;
}

// --- NT: Nestle 1904 (un cuvânt pe linie: "Matt 1:1<TAB>Βίβλος<TAB>...") ---

function parseNestle(names) {
  const csv = readFileSync(join(SRC, 'Nestle1904.csv'), 'utf8').replace(/^﻿/, '');
  const byBook = new Map();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [bcv, word] = line.split('\t');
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
    ch[i] = ch[i] ? ch[i] + ' ' + word.trim() : word.trim();
  }
  return [...byBook].map(([abbrev, chapters]) => ({
    abbrev,
    name: names[abbrev].name,
    chapters: solidify(chapters).map((vs) => vs.map((t) => t.normalize('NFC'))),
  }));
}

// Cele câteva locuri unde Nestle 1904 împarte versetele altfel decât KJV/RCCV.
function alignNt(books) {
  const ch = (abbrev, c) => books.find((b) => b.abbrev === abbrev).chapters[c - 1];
  const splitAt = (s, marker) => {
    const i = s.indexOf(marker);
    if (i < 0) throw new Error(`Nu găsesc „${marker}" pentru împărțire`);
    return [s.slice(0, i).trim(), s.slice(i).trim()];
  };
  // Marcu 16: finalul scurt e numerotat „16:99" — nu are corespondent în RCCV.
  ch('mk', 16).length = 20;
  // Fapte 19:40 conține și 19:41 („καὶ ταῦτα εἰπὼν…").
  const acts = ch('act', 19);
  [acts[39], acts[40]] = splitAt(acts[39], 'καὶ ταῦτα εἰπὼν');
  // 2 Corinteni 13:12 = KJV 12 + 13; binecuvântarea (13) e KJV 14.
  const co = ch('2co', 13);
  const [greet, saints] = splitAt(co[11], 'Ἀσπάζονται ὑμᾶς');
  co.splice(11, 1, greet, saints);
  // 3 Ioan 15 face parte din v. 14 în KJV/RCCV.
  const jo3 = ch('3jo', 1);
  jo3[13] = `${jo3[13]} ${jo3.pop()}`;
  // Apocalipsa 12:18 („καὶ ἐστάθη…") e începutul lui 13:1 în KJV/RCCV.
  const rev12 = ch('re', 12);
  const rev13 = ch('re', 13);
  rev13[0] = `${rev12.pop()} ${rev13[0]}`;
  return books;
}

console.log('Convertesc VT (WLC, ebraică/aramaică)…');
const ot = parseWlc(BOOKS_RO);
console.log('Convertesc NT (Nestle 1904, greacă)…');
const nt = alignNt(parseNestle(BOOKS_RO));
const original = [...ot, ...nt];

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
console.log(`  Geneza 1:1 → ${original[0].chapters[0][0]}`);
console.log(`  Ioan 1:1 → ${original.find((b) => b.abbrev === 'jo').chapters[0][0]}`);

writeFileSync(join(OUT, 'original.json'), JSON.stringify(original));
console.log('Gata: src/data/original.json');
