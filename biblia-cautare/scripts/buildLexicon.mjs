// Lexiconul cuvintelor din textul Original (greacă / ebraică / aramaică):
// pentru fiecare lemă folosită în original-words.json → forma de dicționar,
// transliterarea, sensul scurt (română, unde există, + engleză) și o
// definiție scurtă în engleză.
//
// Surse:
//   - data-src/stepbible/tbesg.txt, tbesh.txt — STEPBible „Translators Brief
//     lexicon of Extended Strongs" (Greek / Hebrew), CC BY 4.0, din
//     https://github.com/STEPBible/STEPBible-Data/tree/master/Lexicons
//   - scripts/data/glosses-ro.tsv — sensurile scurte în română (traduse din
//     glosele STEPBible), pentru lemmele frecvente: „cheie<TAB>sens".
//   - scripts/data/explicatii-ro.txt — „Explicație": fondul cuvintelor bogate
//     (imaginea concretă, de unde vine cuvântul). Blocuri „@CHEIE [CHEIE…]"
//     urmate de text; o linie goală desparte paragrafele.
//   - src/data/people.json, places.json — numele românești ale personajelor și
//     locurilor (pentru numele proprii).
//
// Rulare (din biblia-cautare/, după convertOriginal.mjs):
//   node scripts/buildLexicon.mjs            → src/data/lexicon.json
//   node scripts/buildLexicon.mjs --todo N   → listează primele N leme frecvente
//                                               fără traducere (de tradus)

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', '..', 'data-src', 'stepbible');
const DATA = join(here, '..', 'src', 'data');
const RO_FILE = join(here, 'data', 'glosses-ro.tsv');
const EXPL_FILE = join(here, 'data', 'explicatii-ro.txt');

// --- Lexiconul STEPBible: cheia de bază (col. 1) → intrarea principală ---
function loadTbes(file) {
  const map = new Map();
  for (const line of readFileSync(join(SRC, file), 'utf8').split(/\r?\n/)) {
    if (!/^[GH]\d/.test(line)) continue;
    const c = line.split('\t');
    const key = c[0].trim();
    const main = /=\s*$/.test(c[1]); // „H7225G =" e sensul principal
    const entry = { lemma: c[3], translit: c[4], pos: c[5], gloss: c[6], def: c[7] ?? '' };
    if (!map.has(key) || (main && !map.get(key).main)) map.set(key, { ...entry, main });
  }
  return map;
}

// Definiția: HTML → text simplu, scurtat la o lungime rezonabilă.
function cleanDef(html, max) {
  let s = html
    .replace(/<ref[^>]*>([\s\S]*?)<\/ref>/gi, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/__/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  if (s.length > max) {
    const cut = s.lastIndexOf('\n', max);
    s = s.slice(0, cut > max * 0.5 ? cut : max).trim() + ' …';
  }
  return s;
}

const tbes = new Map([...loadTbes('tbesg.txt'), ...loadTbes('tbesh.txt')]);

// Cheile folosite în text, cu frecvența (doar lema principală; prefixele
// ebraice de o literă le traduce clientul).
const words = JSON.parse(readFileSync(join(DATA, 'original-words.json'), 'utf8'));
const freq = new Map();
const tableMain = words.table.map((k) => k.split('|')[0].split('/').filter((p) => /^[GH]\d/.test(p)).pop() ?? '');
for (const b of words.books)
  for (const ch of b.chapters)
    for (const v of ch)
      for (const t of v ? v.split(' ') : []) {
        const key = tableMain[parseInt(t, 36)];
        if (key) freq.set(key, (freq.get(key) ?? 0) + 1);
      }

// Cheia noastră → intrarea STEPBible (cu sau fără litera de variantă).
function lookup(key) {
  if (tbes.has(key)) return tbes.get(key);
  const base = key.replace(/[a-z]$/, '');
  if (tbes.has(base)) return tbes.get(base);
  for (const suf of 'abcdefgh') if (tbes.has(base + suf)) return tbes.get(base + suf);
  return null;
}

// Numele proprii: „Abraham" → „Avraam", din personajele/locurile cu nume românesc.
const roName = new Map();
for (const f of ['people.json', 'places.json']) {
  for (const p of JSON.parse(readFileSync(join(DATA, f), 'utf8'))) {
    if (p.en && p.ro && !roName.has(p.en)) roName.set(p.en, p.ro);
  }
}

const ro = new Map();
if (existsSync(RO_FILE)) {
  for (const line of readFileSync(RO_FILE, 'utf8').split(/\r?\n/)) {
    const [k, g] = line.split('\t');
    if (k && g && !k.startsWith('#')) ro.set(k.trim(), g.trim());
  }
}

// Explicațiile: „@G0266 G0264" + paragrafe (rândurile consecutive se unesc).
const expl = new Map();
if (existsSync(EXPL_FILE)) {
  let keys = null;
  let paras = [];
  let cur = [];
  const flush = () => {
    if (cur.length) paras.push(cur.join(' '));
    cur = [];
  };
  const save = () => {
    flush();
    if (keys && paras.length) for (const k of keys) expl.set(k, paras.join('\n'));
    paras = [];
  };
  for (const raw of readFileSync(EXPL_FILE, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#')) continue;
    if (line.startsWith('@')) {
      save();
      keys = line.slice(1).split(/\s+/).filter(Boolean);
    } else if (!line) flush();
    else cur.push(line);
  }
  save();
}

const isName = (e) => /^N:/.test(e.pos);

// --todo N: ce mai e de tradus, în ordinea frecvenței.
const todoArg = process.argv.indexOf('--todo');
if (todoArg > 0) {
  const n = Number(process.argv[todoArg + 1]) || 200;
  const list = [...freq]
    .sort((a, b) => b[1] - a[1])
    .map(([k, f]) => [k, f, lookup(k)])
    .filter(([k, , e]) => e && !isName(e) && !ro.has(k))
    .slice(0, n);
  for (const [k, f, e] of list) console.log(`${k}\t${f}\t${e.lemma}\t${e.gloss}\t${cleanDef(e.def, 90).replace(/\n/g, ' | ')}`);
  process.exit(0);
}

// lexicon.json: cheie → [lemă, transliterare, sens RO, sens EN, definiție EN, nume?, explicație RO?]
const out = {};
let missing = 0;
let withRo = 0;
let tokensRo = 0;
let tokens = 0;
for (const [key, f] of freq) {
  const e = lookup(key);
  tokens += f;
  if (!e) {
    missing++;
    continue;
  }
  const name = isName(e);
  const glossRo = ro.get(key) ?? (name ? roName.get(e.gloss.replace(/\s*\(.*\)$/, '')) : '') ?? '';
  if (glossRo) {
    withRo++;
    tokensRo += f;
  }
  out[key] = [e.lemma, e.translit, glossRo || '', e.gloss, name ? '' : cleanDef(e.def, key[0] === 'G' ? 320 : 420), name ? 1 : 0];
  if (expl.has(key)) out[key].push(expl.get(key));
}
const unknownExpl = [...expl.keys()].filter((k) => !out[k]);
if (unknownExpl.length) console.warn(`Explicații pentru chei inexistente: ${unknownExpl.join(', ')}`);
writeFileSync(join(DATA, 'lexicon.json'), JSON.stringify(out));
console.log(`Lexicon: ${Object.keys(out).length} leme (${missing} negăsite), ${withRo} cu sens în română`);
console.log(`  Explicații: ${[...expl.keys()].filter((k) => out[k]).length} leme`);
console.log(`  Acoperire în text cu sens românesc: ${((tokensRo / tokens) * 100).toFixed(1)}% din cuvinte`);
console.log('Gata: src/data/lexicon.json');
