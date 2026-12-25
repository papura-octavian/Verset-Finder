// Page layout of a Bible book, the way a printer does it: text runs on through
// the columns, chapter after chapter, every verse its own paragraph, with its
// references in small print underneath.
//
// How it works:
//  1. `measureBook` sets the whole book in one hidden column and reads how many
//     rows every verse and every reference block takes.
//  2. `paginate` cuts that list of rows into columns and pages (pure math).
//  3. `columnSegments` tells which verses a column has to draw and how far to
//     shift them, so its rows land exactly where they were measured.
// Only the visible verses are ever in the page, however long the book is.
//
// Heights are counted in half lines: a row of text is 2, a row of references 1.

export const TEXT_ROW = 2;
export const REF_ROW = 1;
/** Height of the big chapter number, in half lines (two rows of text). */
const DROP = 2 * TEXT_ROW;

let measurer = null;

/**
 * Measures a book. `chaptersHtml` holds, for each chapter, the markup the page
 * draws: a `.bk-p` per verse, optionally followed by its `.bk-refs`.
 * `className`/`style` must be those of the real column.
 * @returns {Array<Array<[textRows: number, refRows: number]>>} per chapter, per verse
 */
export function measureBook(chaptersHtml, { className, style, lang, rtl, lineHeight }) {
  if (!measurer) {
    measurer = document.createElement('div');
    measurer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(measurer);
  }
  measurer.className = `${className} bk-measure`;
  measurer.lang = lang;
  measurer.dir = rtl ? 'rtl' : 'ltr';
  for (const [name, value] of Object.entries(style)) {
    // Custom properties cannot be set by plain assignment.
    if (name.startsWith('--')) measurer.style.setProperty(name, value);
    else measurer.style[name] = value;
  }
  // Only Bible text from this app ever comes here. Never pass anything a user wrote.
  measurer.innerHTML = chaptersHtml.join('');
  const out = [];
  for (const chapter of measurer.children) {
    const verses = [];
    for (const el of chapter.children) {
      if (el.classList.contains('bk-p')) verses.push([Math.round(el.offsetHeight / lineHeight), 0]);
      else if (el.classList.contains('bk-refs')) verses.at(-1)[1] = Math.round((el.offsetHeight * 2) / lineHeight);
    }
    out.push(verses);
  }
  measurer.innerHTML = '';
  return out;
}

/**
 * Turns measured verses into one list of rows for the whole book.
 * @returns {{ heights: number[], tied: Set<number>, chapters: { start, end, verses: number[] }[] }}
 *   `tied` = rows that may not open a column; `verses` = the row each verse starts on.
 */
export function bookRows(measured) {
  const heights = [];
  const tied = new Set();
  const chapters = measured.map((verses) => {
    const start = heights.length;
    const starts = [];
    let depth = 0;
    const push = (h) => {
      // The big chapter number is never cut in two.
      if (depth > 0 && depth < DROP) tied.add(heights.length);
      heights.push(h);
      depth += h;
    };
    for (const [text, refs] of verses) {
      starts.push(heights.length);
      for (let i = 0; i < text; i++) push(TEXT_ROW);
      for (let i = 0; i < refs; i++) {
        // References stay with the last line of their verse; a long block may be
        // cut, but never with a single row on either side.
        if (i < 2 || refs - i < 2) tied.add(heights.length);
        push(REF_ROW);
      }
    }
    // A chapter shorter than its number still needs the number's height.
    while (depth < DROP) push(REF_ROW);
    return { start, end: heights.length, verses: starts };
  });
  return { heights, tied, chapters };
}

/**
 * Cuts the rows into columns.
 * @param room `rows` = text rows in a full column; `titleRows` = what the book title takes on page one
 * @returns {{ columns: { start, end }[], pages: number }} rows [start, end) of each column
 */
export function paginate({ heights, tied }, { rows, cols, titleRows = 0 }) {
  const columns = [];
  let at = 0;
  while (at < heights.length) {
    const lines = columns.length < cols ? Math.max(2, rows - titleRows) : rows;
    let left = lines * TEXT_ROW;
    let end = at;
    while (end < heights.length && heights[end] <= left) left -= heights[end++];
    const full = end;
    while (end < heights.length && end > at && tied.has(end)) end--;
    if (end === at) end = Math.max(full, at + 1);
    columns.push({ start: at, end });
    at = end;
  }
  return { columns, pages: Math.max(1, Math.ceil(columns.length / cols)) };
}

const sum = (heights, from, to) => {
  let s = 0;
  for (let i = from; i < to; i++) s += heights[i];
  return s;
};

/**
 * The pieces of chapters in one column.
 * @returns {Array<{ chapter, first, last, height, skip }>} verses to draw, and in
 *   half lines: the visible height and how much of the first verse is cut off above.
 */
export function columnSegments({ heights, chapters }, column) {
  if (!column) return [];
  const out = [];
  chapters.forEach((ch, c) => {
    const from = Math.max(ch.start, column.start);
    const to = Math.min(ch.end, column.end);
    if (from >= to) return;
    let first = ch.verses.findLastIndex((r) => r <= from);
    // Text beside the chapter number is set narrower: draw it together with the number.
    if (sum(heights, ch.start, ch.verses[first]) < DROP) first = 0;
    const last = ch.verses.findLastIndex((r) => r < to);
    out.push({
      chapter: c + 1,
      first: first + 1,
      last: last + 1,
      height: sum(heights, from, to),
      skip: sum(heights, ch.verses[first], from),
    });
  });
  return out;
}

/** The page a verse starts on. */
export function pageOf({ chapters, columns, cols }, chapter, verse) {
  const ch = chapters[chapter - 1];
  if (!ch) return 0;
  const row = ch.verses[(verse ?? 1) - 1] ?? ch.start;
  const col = columns.findIndex((c) => row < c.end);
  return Math.floor((col < 0 ? columns.length - 1 : col) / cols);
}

const rowsOfPages = ({ columns, cols }, fromPage, toPage) => {
  const start = columns[fromPage * cols]?.start;
  if (start == null) return null;
  return [start, columns[Math.min(columns.length, (toPage + 1) * cols) - 1].end];
};

/** The verses that start between two pages (inclusive): first and last, or null. */
export function versesOnPages(book, fromPage, toPage) {
  const rows = rowsOfPages(book, fromPage, toPage);
  if (!rows) return null;
  let first = null;
  let last = null;
  let before = { chapter: 1, verse: 1 };
  book.chapters.forEach((ch, c) =>
    ch.verses.forEach((row, i) => {
      const pos = { chapter: c + 1, verse: i + 1 };
      if (row < rows[0]) before = pos;
      else if (row < rows[1]) {
        first ??= pos;
        last = pos;
      }
    })
  );
  // A page filled by one long verse that started earlier.
  return { first: first ?? before, last: last ?? before };
}

/** The chapters with text on a page, for its heading: [first, last]. */
export function chaptersOnPage(book, page) {
  const rows = rowsOfPages(book, page, page);
  if (!rows) return null;
  const on = book.chapters.flatMap((ch, c) => (ch.start < rows[1] && ch.end > rows[0] ? [c + 1] : []));
  return [on[0], on.at(-1)];
}
