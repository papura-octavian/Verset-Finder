// The markdown of sermons: ONE grammar for every place that shows or exports
// them (the sheet editor, print, presentation, .docx).
//
//   # ## ### headings · - bullets · 1. numbers (two spaces of indent = sub-item)
//   > quote (used for verses) · --- separator (also a new slide when presenting)
//   \newpage starts a new page
//   ->centred<- and ->to the right-> around the text of a block
//   paragraphs are separated by blank lines; a single line break stays a line
//   break; a line holding only a no-break space is an empty paragraph
//
//   **bold** · *italic* or _italic_ · ~~struck~~ · ==highlighted==
//   <u>underlined</u> · <sup>raised</sup> · [red]{.red}
//   <b> and <i> are read too: the writer needs them where stars are ambiguous
//   \* keeps a character from being read as markup

const ESCAPABLE = '\\*_~=<>[]#-.)+';
const ESCAPE_RE = /\\([\\*_~=<>[\]#\-.)+])/g;
// While parsing, an escaped character hides behind a private-use code point.
const hide = (text) => text.replace(ESCAPE_RE, (_, ch) => String.fromCharCode(0xe000 + ESCAPABLE.indexOf(ch)));
const reveal = (text) => text.replace(/[\uE000-\uE01F]/g, (ch) => ESCAPABLE[ch.charCodeAt(0) - 0xe000] ?? ch);

// Order matters: at the same position the first alternative wins.
const INLINE = [
  [String.raw`\*\*\*(?=\S)(.+?)\*\*\*`, { bold: true, italic: true }],
  [String.raw`\*\*(?=\S)((?:[^*]|\*[^*]+\*)+?)\*\*`, { bold: true }], // may hold *italic*
  [String.raw`\*(?=\S)((?:[^*]|\*\*[^*]+\*\*)+?)\*(?!\*)`, { italic: true }], // may hold **bold**
  [String.raw`_([^_]+)_`, { italic: true }],
  [String.raw`~~(?=\S)(.+?)~~`, { strike: true }],
  [String.raw`==(?=\S)(.+?)==`, { mark: true }],
  [String.raw`<u>(.+?)</u>`, { underline: true }],
  [String.raw`<sup>(.+?)</sup>`, { sup: true }],
  [String.raw`<b>(.+?)</b>`, { bold: true }],
  [String.raw`<i>(.+?)</i>`, { italic: true }],
  [String.raw`\[([^\]]+)\]\{\.red\}`, { red: true }],
  [String.raw`<br>()`, null],
];
const INLINE_RE = new RegExp(INLINE.map(([src]) => src).join('|'));

function inlineRuns(text, style) {
  const runs = [];
  let rest = text;
  while (rest) {
    const m = rest.match(INLINE_RE);
    if (!m) {
      runs.push({ text: reveal(rest), ...style });
      break;
    }
    if (m.index > 0) runs.push({ text: reveal(rest.slice(0, m.index)), ...style });
    const kind = m.findIndex((g, i) => i > 0 && g != null) - 1;
    const marks = INLINE[kind][1];
    if (marks) runs.push(...inlineRuns(m[kind + 1], { ...style, ...marks }));
    else runs.push({ text: '\n', br: true });
    rest = rest.slice(m.index + m[0].length);
  }
  return runs;
}

/**
 * One line of text as "runs" (pieces that look the same):
 *   „**b** and *i*” → [{text:'b',bold:true}, {text:' and '}, {text:'i',italic:true}]
 */
export function parseInline(text, style = {}) {
  return inlineRuns(hide(text), style);
}

const HEADING_RE = /^(#{1,3})\s+(.*)$/;
// A list item: indent, then "- ", "* " or "3. " / "3) ".
const LIST_RE = /^(\s*)(?:([-*])|(\d+)[.)])\s+(.*)$/;
const HR_RE = /^\s*(-{3,}|\*{3,})\s*$/;
const PAGE_RE = /^\s*\\newpage\s*$/;
const EMPTY_RE = /^\u00A0+$/;
const ALIGN_RE = /^->([\s\S]*?)(<-|->)$/;

/** Does a line start a block of its own (anything but a paragraph)? */
export const isBlockLine = (line) => HEADING_RE.test(line) || /^>/.test(line) || LIST_RE.test(line) || HR_RE.test(line) || PAGE_RE.test(line);
export const isSeparator = (line) => HR_RE.test(line) || PAGE_RE.test(line);

/** Indent (in spaces, a tab counts as 2) → nesting level. */
const levelOf = (indent) => Math.min(4, Math.floor(indent.replace(/\t/g, '  ').length / 2));

/** "->text<-" → { text, align: 'center' } */
function aligned(text) {
  const m = text.match(ALIGN_RE);
  return m ? { text: m[1], align: m[2] === '<-' ? 'center' : 'right' } : { text };
}
const withAlign = (block, align) => (align ? { ...block, align } : block);

/**
 * The whole document as a list of blocks:
 *   { type:'h', level:1|2|3, inlines, align? }
 *   { type:'quote', paras: [inlines] }   one entry per quoted line
 *   { type:'list', items: [{ inlines, level, ordered, num }] }
 *   { type:'hr' } · { type:'page' }
 *   { type:'p', inlines, align? }        lines joined by { br:true } runs
 */
export function parseBlocks(text) {
  const lines = (text || '').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (EMPTY_RE.test(line)) {
      out.push({ type: 'p', inlines: [] });
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    if (PAGE_RE.test(line)) {
      out.push({ type: 'page' });
      i++;
      continue;
    }
    // Before lists: "---" is not a list item.
    if (HR_RE.test(line)) {
      out.push({ type: 'hr' });
      i++;
      continue;
    }

    const h = line.match(HEADING_RE);
    if (h) {
      const a = aligned(h[2].trim());
      out.push(withAlign({ type: 'h', level: h[1].length, inlines: parseInline(a.text) }, a.align));
      i++;
      continue;
    }

    if (/^>/.test(line)) {
      const paras = [];
      while (i < lines.length && /^>/.test(lines[i])) {
        paras.push(parseInline(lines[i].replace(/^>\s?/, '')));
        i++;
      }
      out.push({ type: 'quote', paras });
      continue;
    }

    if (LIST_RE.test(line)) {
      const items = [];
      while (i < lines.length && LIST_RE.test(lines[i]) && !HR_RE.test(lines[i])) {
        const m = lines[i].match(LIST_RE);
        items.push({
          inlines: parseInline(m[4]),
          level: levelOf(m[1]),
          ordered: m[3] != null,
          num: m[3] != null ? Number(m[3]) : null,
        });
        i++;
      }
      out.push({ type: 'list', items });
      continue;
    }

    // A paragraph: the ordinary lines that follow, line breaks kept. Only plain
    // spaces are trimmed; a no-break or em space at the start is an indent.
    const own = [];
    while (i < lines.length && lines[i].trim() && !isBlockLine(lines[i])) {
      own.push(lines[i].replace(/^[ \t\r]+|[ \t\r]+$/g, ''));
      i++;
    }
    const a = aligned(own.join('\n'));
    const inlines = a.text.split('\n').flatMap((l, n) => (n ? [{ text: '\n', br: true }, ...parseInline(l)] : parseInline(l)));
    out.push(withAlign({ type: 'p', inlines }, a.align));
  }

  return out;
}

const textOf = (inlines) => inlines.map((r) => r.text).join('');

/** The headings of a document, in order (the i-th one is the i-th h1–h3 on the page). */
export function outline(text) {
  return parseBlocks(text)
    .filter((b) => b.type === 'h')
    .map((b) => ({ level: b.level, title: textOf(b.inlines).replace(/\s+/g, ' ').trim() || '(fără titlu)' }));
}

/** The words of a document without any markup. */
export function plainText(text) {
  return parseBlocks(text)
    .map((b) => (b.type === 'quote' ? b.paras.map(textOf).join('\n') : b.type === 'list' ? b.items.map((it) => textOf(it.inlines)).join('\n') : textOf(b.inlines ?? [])))
    .join('\n');
}
