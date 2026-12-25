// Builds src/data/redletter.json: which parts of the RCCV text are the words
// of Jesus, so the reader can print them in red.
//
// Input: scripts/data/words-of-jesus-1924.txt (word positions in the public
// domain Cornilescu 1924 text). RCCV is a corrected edition of the same
// translation, so the positions almost match; each edge is then snapped to the
// nearest quotation mark, because that is where speech starts and ends.
//
// Run (from biblia-cautare/):  node scripts/buildRedLetters.mjs
// Output: { "jo.3.16": 0, "jo.2.4": [16, 77] }
//   0 = the whole verse; otherwise flat [from, to) character pairs.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '..', 'src', 'data');
const BOOKS = { MAT: 'mt', MRK: 'mk', LUK: 'lk', JHN: 'jo', ACT: 'act', '1CO': '1co', '2CO': '2co', REV: 're' };
const MAX_SHIFT = 3; // words

const rccv = JSON.parse(readFileSync(join(DATA, 'rccv.json'), 'utf8'));
const chaptersOf = Object.fromEntries(rccv.map((b) => [b.abbrev, b.chapters]));

/** Words of a verse with their character offsets (punctuation included). */
function wordsOf(text) {
  return [...text.matchAll(/\S+/g)]
    .filter((m) => /[\p{L}\p{N}]/u.test(m[0]))
    .map((m) => ({ from: m.index, to: m.index + m[0].length, raw: m[0] }));
}

const nearest = (list, want) => list.reduce((best, x) => (best == null || Math.abs(x - want) < Math.abs(best - want) ? x : best), null);

const out = {};
const report = { whole: 0, partial: 0, unsure: [] };

function addPartial(key, text, total, ranges) {
  const words = wordsOf(text);
  const drift = words.length - total;
  const opens = words.flatMap((w, i) => (/^[(\-–]*„/.test(w.raw) ? [i] : []));
  const closes = words.flatMap((w, i) => (/”/.test(w.raw) ? [i] : []));
  const flat = [];
  for (const [a, b] of ranges) {
    // Extra words can sit before or after the edge: accept anything in between.
    const pick = (candidates, at, edge) => {
      if (at === edge.old) return edge.now;
      const hit = nearest(candidates, at + drift / 2);
      if (hit != null && Math.abs(hit - (at + drift / 2)) <= MAX_SHIFT + Math.abs(drift) / 2) return hit;
      report.unsure.push(`${key} [${a}-${b}/${total}] ${text}`);
      return Math.min(words.length - 1, Math.max(0, at + (at > total / 2 ? drift : 0)));
    };
    const first = pick(opens, a, { old: 0, now: 0 });
    const last = pick(closes, b, { old: total - 1, now: words.length - 1 });
    if (last < first) {
      report.unsure.push(`${key} crossed [${a}-${b}/${total}] ${text}`);
      continue;
    }
    // Stop at the quotation mark that closes this speech; what follows it (a
    // comma, an outer quotation) belongs to someone else.
    let depth = 0;
    let to = null;
    for (let i = words[first].from; i < words[last].to && to == null; i++) {
      if (text[i] === '„') depth++;
      else if (text[i] === '”' && --depth <= 0 && i >= words[last].from) to = i + 1;
    }
    flat.push(words[first].from, to ?? (last === words.length - 1 ? text.length : words[last].to));
  }
  if (flat.length === 2 && flat[0] === 0 && flat[1] === text.length) {
    out[key] = 0;
    report.whole++;
  } else if (flat.length) {
    out[key] = flat;
    report.partial++;
  }
}

for (const line of readFileSync(join(here, 'data', 'words-of-jesus-1924.txt'), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const [code, chapter, ...entries] = line.split(' ');
  const abbrev = BOOKS[code];
  const verses = chaptersOf[abbrev][chapter - 1];
  for (const e of entries) {
    const partial = e.match(/^(\d+)=(\d+):(.+)$/);
    if (partial) {
      const key = `${abbrev}.${chapter}.${partial[1]}`;
      const text = verses[partial[1] - 1];
      if (!text) report.unsure.push(`${key} missing`);
      else addPartial(key, text, Number(partial[2]), partial[3].split(',').map((r) => r.split('-').map(Number)));
      continue;
    }
    const [from, to = from] = e.split('-').map(Number);
    for (let v = from; v <= to; v++) {
      if (!verses[v - 1]) report.unsure.push(`${abbrev}.${chapter}.${v} missing`);
      else {
        out[`${abbrev}.${chapter}.${v}`] = 0;
        report.whole++;
      }
    }
  }
}

writeFileSync(join(DATA, 'redletter.json'), JSON.stringify(out));
console.log(`redletter.json: ${report.whole} whole verses, ${report.partial} partial`);
if (report.unsure.length) console.log(`Check by hand (${report.unsure.length}):\n  ${report.unsure.join('\n  ')}`);
