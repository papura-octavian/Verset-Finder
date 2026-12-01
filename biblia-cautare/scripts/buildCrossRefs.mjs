// Convertește trimiterile din Biblia Cornilescu în formatul aplicației.
//
// Surse (locale, NU intră în git) — trimiterile marginale ale ediției
// Cornilescu, exportate din modulul SWORD „RomCor” (CrossWire) cu scriptul
// export_trimiteri.py (pysword):
//   <repo>/data-src/trimiteri_cornilescu_VT.txt — Vechiul Testament, forma
//     text („Gen. 1:1 | *[început] Ioan 1:1,2. Evr. 1:10.”), citită cu
//     scripts/lib/cornilescuTxt.mjs (verificat pe NT: identic cu TSV-ul).
//   <repo>/data-src/trimiteri_cornilescu.tsv — Noul Testament.
//     TSV cu antet: carte capitol verset semn cuvant_romanesc trimiteri_osis trimiteri
//     — un rând per semn (*, **, †, ...) pus după un cuvânt din verset; țintele
//     sunt id-uri OSIS (Gen.1.1), cu intervale „Rom.5.8-Rom.5.9”.
//
// Rulare (din biblia-cautare/):  node scripts/buildCrossRefs.mjs
// Ieșire: src/data/crossrefs.json —
//   { "mt.1.1": "neamului:lk.3.23|fiul:ps.132.11 is.11.1|fiul:gn.12.3" }
//   (cheie = versetul-sursă; grupuri separate prin „|”, în ordinea semnelor
//    din Cornilescu; fiecare grup = cuvântul marcat + țintele, separate prin
//    spațiu; intervalele doar în același capitol).
//
// Validare pe numerotarea RCCV: referințele către capitole/versete inexistente
// în rccv.json se aruncă.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCornilescuTxt } from './lib/cornilescuTxt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DATA_SRC = join(here, '..', '..', 'data-src');
const INPUT_VT = join(DATA_SRC, 'trimiteri_cornilescu_VT.txt');
const INPUT_NT = join(DATA_SRC, 'trimiteri_cornilescu.tsv');
const RCCV = join(here, '..', 'src', 'data', 'rccv.json');
const OUTPUT = join(here, '..', 'src', 'data', 'crossrefs.json');

// OSIS → abrevierile aplicației (src/data/books.js).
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

// Hartă abbrev → [nr. versete per capitol], pentru validare.
const rccv = JSON.parse(readFileSync(RCCV, 'utf8'));
const sizes = {};
for (const book of rccv) sizes[book.abbrev] = book.chapters.map((c) => c.length);

const unmapped = new Set();

/** (carte OSIS, capitol, verset) → { abbrev, chapter, verse } valid, sau null. */
function resolve(osisBook, chapter, verse) {
  const abbrev = OSIS[osisBook];
  if (!abbrev) {
    unmapped.add(osisBook);
    return null;
  }
  const ch = sizes[abbrev]?.[chapter - 1];
  if (!ch || verse < 1 || verse > ch) return null;
  return { abbrev, chapter, verse };
}

/** "Gen.1.1" → poziție validă sau null. */
function parseId(raw) {
  const m = raw.match(/^(.+)\.(\d+)\.(\d+)$/);
  return m ? resolve(m[1], Number(m[2]), Number(m[3])) : null;
}

/** Țintă OSIS (poate fi interval "A-B") → codul compact „abbrev.c.v[-v2]”. */
function encodeTarget(raw) {
  const [a, b] = raw.split('-');
  const start = parseId(a);
  if (!start) return null;
  const key = `${start.abbrev}.${start.chapter}.${start.verse}`;
  if (!b) return key;
  const end = parseId(b);
  // Interval păstrat doar în același capitol; altfel rămâne primul verset.
  if (end && end.abbrev === start.abbrev && end.chapter === start.chapter && end.verse > start.verse) {
    return `${key}-${end.verse}`;
  }
  return key;
}

/** TSV-ul NT → aceleași rânduri ca parserul text: { book, chapter, verse, word, targets }. */
function readTsv(path) {
  const rows = [];
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const cols = line.split('\t');
    if (cols.length < 6 || cols[0] === 'carte') continue;
    rows.push({
      book: cols[0],
      chapter: Number(cols[1]),
      verse: Number(cols[2]),
      word: cols[4],
      targets: cols[5].split(' ').filter(Boolean),
    });
  }
  return rows;
}

const sources = [
  ...parseCornilescuTxt(readFileSync(INPUT_VT, 'utf8')),
  ...readTsv(INPUT_NT),
];

const byFrom = new Map(); // cheie → [{ word, targets[] }]
let droppedRows = 0;
let droppedTargets = 0;
let kept = 0;

for (const row of sources) {
  const from = resolve(row.book, row.chapter, row.verse);
  if (!from) {
    droppedRows++;
    continue;
  }
  const fromKey = `${from.abbrev}.${from.chapter}.${from.verse}`;
  const word = row.word.replace(/[|:\s]/g, '');
  const targets = [];
  for (const raw of row.targets) {
    const t = encodeTarget(raw);
    if (!t || t === fromKey || t.startsWith(fromKey + '-')) {
      droppedTargets++;
      continue;
    }
    if (!targets.includes(t)) targets.push(t);
  }
  if (!targets.length) {
    droppedRows++;
    continue;
  }
  if (!byFrom.has(fromKey)) byFrom.set(fromKey, []);
  byFrom.get(fromKey).push({ word, targets });
  kept += targets.length;
}

const out = {};
for (const [from, groups] of byFrom) {
  out[from] = groups.map((g) => `${g.word}:${g.targets.join(' ')}`).join('|');
}

const json = JSON.stringify(out);
writeFileSync(OUTPUT, json);

console.log(`Rânduri (semne) în surse:  ${sources.length}`);
console.log(`Semne aruncate:            ${droppedRows}`);
console.log(`Ținte aruncate (invalide): ${droppedTargets}`);
console.log(`Versete cu trimiteri:      ${byFrom.size}`);
console.log(`Trimiteri păstrate:        ${kept}`);
console.log(`Mărime ieșire:             ${(json.length / 1024).toFixed(0)} KB → ${OUTPUT}`);
if (unmapped.size) console.log(`ATENȚIE — cărți OSIS nemapate: ${[...unmapped].join(', ')}`);
