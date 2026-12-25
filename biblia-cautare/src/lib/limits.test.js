import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, readAnnotation, readSermon, safeText } from './limits.js';

const NOW = 1_800_000_000_000;

test('text is made storable', () => {
  assert.equal(safeText('a\0b'), 'ab');
  assert.equal(safeText('ab\ud83d'), 'ab\ufffd');
  assert.equal(safeText('abcdef', 3), 'abc');
  assert.equal(safeText(null), '');
});

test('a normal sermon passes unchanged', () => {
  const s = { id: 'x', title: 'Titlu', body: 'Text', createdAt: 5, updatedAt: 9, order: 2, printNote: 'n' };
  assert.deepEqual(readSermon(s, NOW), s);
});

test('sermons that cannot be stored are refused or repaired', () => {
  assert.equal(readSermon({ id: 'x', body: 'a'.repeat(LIMITS.body + 1) }, NOW), null);
  assert.equal(readSermon({ id: 'x', body: 5 }, NOW), null);
  assert.equal(readSermon({ body: '' }, NOW), null);
  assert.equal(readSermon(null, NOW), null);
  const s = readSermon({ id: 'x', title: 't'.repeat(999), body: '', updatedAt: 8e15, createdAt: 'x', order: NaN }, NOW);
  assert.equal(s.title.length, LIMITS.title);
  assert.deepEqual([s.updatedAt, s.createdAt, s.order], [NOW, NOW, 0]);
});

test('annotations from a file', () => {
  assert.deepEqual(readAnnotation('notes', 'jo.3.16', { text: 'a', at: 7 }, NOW), { text: 'a', at: 7 });
  assert.equal(readAnnotation('notes', 'jo.3.16', { text: { a: 1 }, at: 7 }, NOW), null);
  assert.equal(readAnnotation('notes', 'jo.3.16', { text: 'a'.repeat(LIMITS.note + 1) }, NOW), null);
  assert.equal(readAnnotation('notes', '__proto__', { text: 'a' }, NOW), null);
  assert.equal(readAnnotation('notes', 'jo.3.1600000000000000000', { text: 'a' }, NOW), null);
  assert.deepEqual(readAnnotation('bookmarks', 'jo.3.16', { at: 7, collection: 'Pilde' }, NOW), { at: 7, collection: 'Pilde' });
  assert.deepEqual(readAnnotation('bookmarks', 'jo.3.16', { at: 9e15, collection: {} }, NOW), { at: NOW, collection: null });
  assert.equal(readAnnotation('highlights', 'jo.3.16', 'yellow', NOW), 'yellow');
  assert.equal(readAnnotation('highlights', 'jo.3.16', { a: 1 }, NOW), null);
});
