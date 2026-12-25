// The small line of references under a verse, abbreviated the way the printed
// Cornilescu Bible does it: "*Mat. 16:18. **Cap. 1:14; 3:2,5–7."

const RO = {
  gn: 'Gen.', ex: 'Exod.', lv: 'Lev.', nm: 'Num.', dt: 'Deut.', js: 'Ios.', jud: 'Jud.', rt: 'Rut', '1sm': '1 Sam.',
  '2sm': '2 Sam.', '1kgs': '1 Împ.', '2kgs': '2 Împ.', '1ch': '1 Cron.', '2ch': '2 Cron.', ezr: 'Ezra', ne: 'Neem.',
  et: 'Est.', job: 'Iov', ps: 'Ps.', prv: 'Prov.', ec: 'Ecl.', so: 'Cânt.', is: 'Is.', jr: 'Ier.', lm: 'Plâng.',
  ez: 'Ezec.', dn: 'Dan.', ho: 'Osea', jl: 'Ioel', am: 'Amos', ob: 'Obad.', jn: 'Iona', mi: 'Mica', na: 'Naum',
  hk: 'Hab.', zp: 'Țef.', hg: 'Hag.', zc: 'Zah.', ml: 'Mal.', mt: 'Mat.', mk: 'Marcu', lk: 'Luca', jo: 'Ioan',
  act: 'Fapte', rm: 'Rom.', '1co': '1 Cor.', '2co': '2 Cor.', gl: 'Gal.', eph: 'Ef.', ph: 'Fil.', cl: 'Col.',
  '1ts': '1 Tes.', '2ts': '2 Tes.', '1tm': '1 Tim.', '2tm': '2 Tim.', tt: 'Tit', phm: 'Filim.', hb: 'Evr.',
  jm: 'Iac.', '1pe': '1 Pet.', '2pe': '2 Pet.', '1jo': '1 Ioan', '2jo': '2 Ioan', '3jo': '3 Ioan', jd: 'Iuda', re: 'Apoc.',
};
const EN = {
  gn: 'Gen.', ex: 'Ex.', lv: 'Lev.', nm: 'Num.', dt: 'Deut.', js: 'Josh.', jud: 'Judg.', rt: 'Ruth', '1sm': '1 Sam.',
  '2sm': '2 Sam.', '1kgs': '1 Kings', '2kgs': '2 Kings', '1ch': '1 Chr.', '2ch': '2 Chr.', ezr: 'Ezra', ne: 'Neh.',
  et: 'Esth.', job: 'Job', ps: 'Ps.', prv: 'Prov.', ec: 'Eccl.', so: 'Song', is: 'Isa.', jr: 'Jer.', lm: 'Lam.',
  ez: 'Ezek.', dn: 'Dan.', ho: 'Hos.', jl: 'Joel', am: 'Amos', ob: 'Obad.', jn: 'Jonah', mi: 'Mic.', na: 'Nah.',
  hk: 'Hab.', zp: 'Zeph.', hg: 'Hag.', zc: 'Zech.', ml: 'Mal.', mt: 'Matt.', mk: 'Mark', lk: 'Luke', jo: 'John',
  act: 'Acts', rm: 'Rom.', '1co': '1 Cor.', '2co': '2 Cor.', gl: 'Gal.', eph: 'Eph.', ph: 'Phil.', cl: 'Col.',
  '1ts': '1 Thess.', '2ts': '2 Thess.', '1tm': '1 Tim.', '2tm': '2 Tim.', tt: 'Titus', phm: 'Philem.', hb: 'Heb.',
  jm: 'James', '1pe': '1 Pet.', '2pe': '2 Pet.', '1jo': '1 John', '2jo': '2 John', '3jo': '3 John', jd: 'Jude', re: 'Rev.',
};

/**
 * One group of targets as short labels, each with the place it opens. The book
 * is written once ("Cap." for the current one), then "; 3:2" or ",5".
 * @returns {Array<{ label: string, to: { abbrev, chapter, verse } }>}
 */
export function refLabels(targets, abbrev, english = false) {
  const names = english ? EN : RO;
  return targets.map((t, i) => {
    const prev = targets[i - 1];
    const next = targets[i + 1];
    const sameBook = prev?.abbrev === t.abbrev;
    const sameChapter = sameBook && prev.chapter === t.chapter;
    const verses = t.verseEnd ? `${t.verse}–${t.verseEnd}` : `${t.verse}`;
    const book = t.abbrev === abbrev ? (english ? 'Ch.' : 'Cap.') : names[t.abbrev] ?? t.abbrev;
    const label = sameChapter ? verses : sameBook ? `${t.chapter}:${verses}` : `${book} ${t.chapter}:${verses}`;
    // The mark after a label depends on what follows it.
    const end = !next || next.abbrev !== t.abbrev ? '.' : next.chapter === t.chapter ? ',' : ';';
    return { label: label + end, tight: end === ',', to: { abbrev: t.abbrev, chapter: t.chapter, verse: t.verse } };
  });
}
