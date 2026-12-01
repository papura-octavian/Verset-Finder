// Parser pentru forma text a trimiterilor Cornilescu (export_trimiteri.py):
//
//   Gen. 1:1 | *[început] Ioan 1:1,2. Evr. 1:10.  **[făcut] Ps. 8:3; 33:6; 89:11,12. Cap. 6:20.
//
// Fiecare linie = un verset-sursă; fiecare grup = semn (*, **, †, ...) +
// [cuvântul marcat] + referințe în scrierea românească:
//   „Carte c:v”, „,v” (alt verset în același capitol), „; c:v” (alt capitol
//   din aceeași carte), „–v” / „–c:v” / „–Carte c:v” (interval),
//   „Cap.” = cartea versetului-sursă.
//
// parseCornilescuTxt(text) → [{ book, chapter, verse, word, targets }]
//   book = cod OSIS (Gen, Matt, ...); targets = id-uri OSIS „Gen.1.1” sau
//   intervale „Gen.1.1-Gen.1.3” — același format ca trimiteri_osis din TSV.

// Abrevierile românești → OSIS (inversul tabelului ABBR din export_trimiteri.py).
export const RO_TO_OSIS = {
  'Gen.': 'Gen', 'Exod.': 'Exod', 'Lev.': 'Lev', 'Num.': 'Num', 'Deut.': 'Deut',
  'Ios.': 'Josh', 'Jud.': 'Judg', Rut: 'Ruth', '1 Sam.': '1Sam', '2 Sam.': '2Sam',
  '1 Împ.': '1Kgs', '2 Împ.': '2Kgs', '1 Cron.': '1Chr', '2 Cron.': '2Chr',
  Ezra: 'Ezra', 'Neem.': 'Neh', 'Est.': 'Esth', Iov: 'Job', 'Ps.': 'Ps',
  'Prov.': 'Prov', 'Ecl.': 'Eccl', 'Cânt.': 'Song', 'Is.': 'Isa', 'Ier.': 'Jer',
  'Plâng.': 'Lam', 'Ezec.': 'Ezek', 'Dan.': 'Dan', Osea: 'Hos', Ioel: 'Joel',
  Amos: 'Amos', 'Obad.': 'Obad', Iona: 'Jonah', Mica: 'Mic', Naum: 'Nah',
  'Hab.': 'Hab', 'Țef.': 'Zeph', 'Hag.': 'Hag', 'Zah.': 'Zech', 'Mal.': 'Mal',
  'Mat.': 'Matt', 'Marc.': 'Mark', 'Luc.': 'Luke', Ioan: 'John', 'Fapt.': 'Acts',
  'Rom.': 'Rom', '1 Cor.': '1Cor', '2 Cor.': '2Cor', 'Gal.': 'Gal', 'Ef.': 'Eph',
  'Filip.': 'Phil', 'Col.': 'Col', '1 Tes.': '1Thess', '2 Tes.': '2Thess',
  '1 Tim.': '1Tim', '2 Tim.': '2Tim', Tit: 'Titus', 'Filim.': 'Phlm', 'Evr.': 'Heb',
  'Iac.': 'Jas', '1 Pet.': '1Pet', '2 Pet.': '2Pet', '1 Ioan': '1John',
  '2 Ioan': '2John', '3 Ioan': '3John', Iuda: 'Jude', 'Apoc.': 'Rev',
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Cele mai lungi întâi („1 Ioan” înaintea lui „Ioan”), urmate de spațiu + cifră.
const BOOK_ALT = ['Cap.', ...Object.keys(RO_TO_OSIS)]
  .sort((a, b) => b.length - a.length)
  .map(esc)
  .join('|');
const TOKEN_RE = new RegExp(
  `\\s*(?:(${BOOK_ALT})\\s+(?=\\d)|(\\d+):(\\d+)|,(\\d+)|([–-])|(;)|(\\.)|(\\d+))`,
  'y'
);
const LINE_RE = new RegExp(`^(${BOOK_ALT})\\s+(\\d+):(\\d+)\\s*\\|\\s*(.*)$`);
const GROUP_RE = /(?:^|\s+)(\*{1,3}†{0,3}|†{1,3}|#\d+)\[([^\]]*)\]\s*/g;

const id = (b, c, v) => `${b}.${c}.${v}`;

/** Referințele unui grup → id-uri OSIS; aruncă eroare la text neașteptat. */
function parseRefs(text, srcBook) {
  const out = [];
  let book = null; // cartea curentă (ultima scrisă sau „Cap.”)
  let ch = null;
  let pendingBook = null; // carte tocmai citită, așteaptă „c:v”
  let dash = false; // după „–”: următorul număr închide intervalul
  let last = null; // { b, c, v } — începutul ultimei referințe
  TOKEN_RE.lastIndex = 0;
  const end = text.replace(/\s+$/, '').length;
  while (TOKEN_RE.lastIndex < end) {
    const at = TOKEN_RE.lastIndex;
    const m = TOKEN_RE.exec(text);
    if (!m) throw new Error(`token neașteptat la „${text.slice(at, at + 20)}” în: ${text}`);
    const [, bk, c, v, comma, dsh, semi, dot, num] = m;
    if (bk) {
      pendingBook = bk === 'Cap.' ? srcBook : RO_TO_OSIS[bk];
    } else if (c) {
      const b = pendingBook ?? book;
      if (!b) throw new Error(`referință fără carte în: ${text}`);
      if (dash) {
        if (!last) throw new Error(`interval fără început în: ${text}`);
        out[out.length - 1] = `${id(last.b, last.c, last.v)}-${id(b, +c, +v)}`;
        dash = false;
      } else {
        last = { b, c: +c, v: +v };
        out.push(id(b, +c, +v));
      }
      book = b;
      ch = +c;
      pendingBook = null;
    } else if (comma) {
      if (!book || ch == null) throw new Error(`„,v” fără capitol în: ${text}`);
      last = { b: book, c: ch, v: +comma };
      out.push(id(book, ch, +comma));
    } else if (dsh) {
      dash = true;
    } else if (num) {
      if (!dash || !last) throw new Error(`număr izolat „${num}” în: ${text}`);
      out[out.length - 1] = `${id(last.b, last.c, last.v)}-${id(last.b, last.c, +num)}`;
      dash = false;
    }
    // „;” și „.” doar separă.
    void semi;
    void dot;
  }
  return out;
}

export function parseCornilescuTxt(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(LINE_RE);
    if (!m) continue; // antet, „=== CARTE ===”, linii goale
    const book = RO_TO_OSIS[m[1]];
    if (!book) throw new Error(`carte necunoscută: ${line}`);
    const chapter = Number(m[2]);
    const verse = Number(m[3]);
    const body = m[4];
    const marks = [...body.matchAll(GROUP_RE)];
    marks.forEach((g, i) => {
      const from = g.index + g[0].length;
      const to = i + 1 < marks.length ? marks[i + 1].index : body.length;
      rows.push({ book, chapter, verse, word: g[2], targets: parseRefs(body.slice(from, to), book) });
    });
  }
  return rows;
}
