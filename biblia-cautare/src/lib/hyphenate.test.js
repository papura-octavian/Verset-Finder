import test from 'node:test';
import assert from 'node:assert/strict';
import { softHyphens, stripSoftHyphens } from './hyphenate.js';

const show = (s) => softHyphens(s).replaceAll('\u00AD', '-').replaceAll('\u2060', '');

test('splits before a single consonant and between two', () => {
  assert.equal(show('Dumnezeu'), 'Dum-ne-zeu');
  assert.equal(show('ucenicii'), 'uce-ni-cii');
});

test('keeps consonant groups that start a syllable together', () => {
  assert.equal(show('sufletul'), 'su-fle-tul');
  assert.equal(show('apropiat'), 'apro-piat');
});

test('leaves short words and punctuation alone', () => {
  assert.equal(show('„Isus i-a zis:”'), '„Isus i-a zis:”');
});

test('handles both cedilla and comma forms of s and t', () => {
  assert.equal(show('faraşilor'), 'fa-ra-şi-lor');
  assert.equal(show('faraților'), 'fa-ra-ți-lor');
});

test('glues clitics so a line never breaks after their hyphen', () => {
  assert.equal(softHyphens('n-au'), 'n-\u2060au');
  assert.equal(show('oprindu-Se'), 'oprindu-Se');
  assert.ok(!softHyphens('oprindu-Se').includes('\u2060'));
});

test('stripSoftHyphens restores the original text', () => {
  const s = 'La început, Dumnezeu a făcut cerurile şi pământul. Şi i-a zis.';
  assert.notEqual(softHyphens(s), s);
  assert.equal(stripSoftHyphens(softHyphens(s)), s);
});
