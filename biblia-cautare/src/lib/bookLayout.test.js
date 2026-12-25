import test from 'node:test';
import assert from 'node:assert/strict';
import { bookRows, chaptersOnPage, columnSegments, pageOf, paginate, versesOnPages } from './bookLayout.js';

// Per verse: [rows of text, rows of references].
const MEASURED = [
  [[3, 1], [4, 0], [2, 2]], // chapter 1: 9 text rows + 3 reference rows
  [[2, 0], [3, 1]],
];
const layout = (opts, measured = MEASURED) => {
  const rows = bookRows(measured);
  return { ...rows, cols: opts.cols, ...paginate(rows, opts) };
};
const height = (l, c) => l.heights.slice(c.start, c.end).reduce((a, b) => a + b, 0);

test('lists text rows as two half lines and references as one', () => {
  const { heights, chapters } = bookRows(MEASURED);
  assert.deepEqual(heights.slice(0, 5), [2, 2, 2, 1, 2]);
  assert.deepEqual(chapters[0], { start: 0, end: 12, verses: [0, 4, 8] });
  assert.equal(chapters[1].start, 12);
});

test('columns cover every row once and never overflow', () => {
  for (const rows of [4, 5, 7, 11]) {
    const l = layout({ rows, cols: 2 });
    let at = 0;
    for (const c of l.columns) {
      assert.equal(c.start, at);
      assert.ok(height(l, c) <= rows * 2);
      at = c.end;
    }
    assert.equal(at, l.heights.length);
  }
});

test('references never open a column', () => {
  // Three text rows fit exactly; the reference row would be left alone.
  const l = layout({ rows: 3, cols: 1 });
  assert.deepEqual(l.columns[0], { start: 0, end: 2 });
});

test('the chapter number is never cut in two', () => {
  const l = layout({ rows: 4, cols: 1 }, [[[3, 0]], [[5, 0]]]);
  assert.deepEqual(l.columns[0], { start: 0, end: 3 });
});

test('leaves room for the book title on the first page only', () => {
  const l = layout({ rows: 6, cols: 1, titleRows: 3 });
  assert.ok(height(l, l.columns[0]) <= 6);
  assert.ok(height(l, l.columns[1]) > 6);
});

test('a chapter shorter than its number still reserves the number height', () => {
  const { heights } = bookRows([[[1, 0]]]);
  assert.equal(heights.reduce((a, b) => a + b, 0), 4);
});

test('a column starting mid-verse draws that verse, shifted up', () => {
  const l = layout({ rows: 5, cols: 1 });
  // Column 0 holds verse 1 with its references (7) and one row of verse 2.
  // Column 1 has the other three, then one row of verse 3: its second row
  // moves on together with the references.
  assert.deepEqual(columnSegments(l, l.columns[1])[0], { chapter: 1, first: 2, last: 3, height: 8, skip: 2 });
});

test('a column can hold the end of one chapter and the start of the next', () => {
  const l = layout({ rows: 14, cols: 1 });
  assert.deepEqual(columnSegments(l, l.columns[0]).map((s) => [s.chapter, s.first, s.last]), [[1, 1, 3], [2, 1, 2]]);
});

test('finds the page of a verse, and the verses and chapters of a page', () => {
  const l = layout({ rows: 11, cols: 1 });
  assert.equal(pageOf(l, 1, 1), 0);
  assert.equal(pageOf(l, 2, 1), 1);
  assert.deepEqual(versesOnPages(l, 0, 0), { first: { chapter: 1, verse: 1 }, last: { chapter: 1, verse: 3 } });
  assert.deepEqual(chaptersOnPage(l, 0), [1, 1]);
  assert.deepEqual(chaptersOnPage(l, 1), [2, 2]);
});

test('a page filled by one long verse still reports that verse', () => {
  const l = layout({ rows: 3, cols: 1 }, [[[1, 0], [9, 0]]]);
  assert.deepEqual(versesOnPages(l, 1, 1), { first: { chapter: 1, verse: 2 }, last: { chapter: 1, verse: 2 } });
});

test('a reference block never leaves a single row on either side of a cut', () => {
  assert.deepEqual([...bookRows([[[2, 3]]]).tied], [1, 2, 3, 4]);
  // Five rows may only be cut 2 + 3 or 3 + 2.
  assert.deepEqual([...bookRows([[[2, 5]]]).tied], [1, 2, 3, 6]);
});
