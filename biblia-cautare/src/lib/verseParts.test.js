import test from 'node:test';
import assert from 'node:assert/strict';
import { glueSigns, signOffsets, verseParts } from './verseParts.js';

const marked = (text, words) => {
  let out = text;
  signOffsets(text, words)
    .map((at, i) => [at, i])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1])
    .forEach(([at, i]) => (out = out.slice(0, at) + '^'.repeat(i + 1) + out.slice(at)));
  return out;
};

test('puts a sign right after its word, before punctuation', () => {
  assert.equal(marked('A găsit pe Filip. Şi i-a zis', ['Filip']), 'A găsit pe Filip^. Şi i-a zis');
});

test('matches whole words, without diacritics', () => {
  assert.equal(marked('Caremare este care', ['care']), 'Caremare este care^');
  assert.equal(marked('în ţară', ['tara']), 'în ţară^');
});

test('looks for each sign after the previous one', () => {
  assert.equal(marked('fiul lui David, fiul lui Avraam', ['fiul', 'fiul']), 'fiul^ lui David, fiul^^ lui Avraam');
});

test('an unknown word gets its sign at the end of the verse', () => {
  assert.equal(marked('S-a coborât în Egipt.', ['pogorât']), 'S-a coborât în Egipt.^');
});

test('finds a word inside a hyphenated one', () => {
  assert.equal(marked('L-am văzut', ['am']), 'L-am^ văzut');
});

test('splits red words and keeps the text intact', () => {
  const text = 'Isus a zis: „Vino!” Şi a venit.';
  const parts = verseParts(text, [12, 19], [{ at: 17, sign: '*' }]);
  assert.deepEqual(parts, [
    { text: 'Isus a zis: ', red: false },
    { text: '„Vino', red: true },
    { sign: '*' },
    { text: '!”', red: true },
    { text: ' Şi a venit.', red: false },
  ]);
  assert.equal(parts.map((p) => p.text ?? '').join(''), text);
});

test('a whole verse can be red, or none of it', () => {
  assert.deepEqual(verseParts('Amin', 0), [{ text: 'Amin', red: true }]);
  assert.deepEqual(verseParts('Amin', undefined), [{ text: 'Amin', red: false }]);
});

test('keeps a sign with the syllable before it and the punctuation after it', () => {
  const t = (text) => ({ text, red: false });
  const star = { sign: '*' };
  assert.deepEqual(glueSigns([t('pe Fi\u00ADlip'), star, t('. Şi i-a zis')]), [
    t('pe Fi\u00AD'),
    { glued: [t('lip'), star, t('.')] },
    t(' Şi i-a zis'),
  ]);
  assert.deepEqual(glueSigns([t('Cana'), star, t(' din')]), [{ glued: [t('Cana'), star] }, t(' din')]);
  assert.deepEqual(glueSigns([t('L'), star, t('-am'), star]), [{ glued: [t('L'), star, t('-am'), star] }]);
});
