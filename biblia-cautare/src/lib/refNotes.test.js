import test from 'node:test';
import assert from 'node:assert/strict';
import { refLabels } from './refNotes.js';

const ref = (abbrev, chapter, verse, verseEnd = null) => ({ abbrev, chapter, verse, verseEnd });
const line = (targets, from, en) =>
  refLabels(targets, from, en)
    .map((l) => l.label + (l.tight ? '' : ' '))
    .join('')
    .trim();

test('writes a book once and groups its chapters and verses', () => {
  assert.equal(line([ref('ps', 8, 3), ref('ps', 33, 6), ref('ps', 89, 11), ref('ps', 89, 12), ref('is', 44, 24)], 'gn'), 'Ps. 8:3; 33:6; 89:11,12. Is. 44:24.');
});

test('the current book is "Cap."', () => {
  assert.equal(line([ref('mt', 16, 18), ref('jo', 12, 21)], 'jo'), 'Mat. 16:18. Cap. 12:21.');
  assert.equal(line([ref('jo', 12, 21)], 'jo', true), 'Ch. 12:21.');
});

test('keeps ranges', () => {
  assert.equal(line([ref('job', 38, 26, 28)], 'gn'), 'Iov 38:26–28.');
});

test('every label knows where it leads', () => {
  assert.deepEqual(refLabels([ref('ps', 8, 3)], 'gn')[0].to, { abbrev: 'ps', chapter: 8, verse: 3 });
});
