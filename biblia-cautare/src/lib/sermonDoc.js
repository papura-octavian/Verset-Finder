// The sermon as the sheet editor sees it: a flat list of blocks, and every
// edit that is more than typing a letter, as a pure function on that list.
//
// A block: { type: 'p' | 'h' | 'quote' | 'li' | 'hr' | 'page', runs, ... }
//   h: level 1–3 · li: level 0–4, ordered, num · p and h: align
//   start: true = a new quote or list right after another one
// A run: { text, bold?, italic?, underline?, strike?, mark?, red?, sup? };
//   "\n" inside a text is a line break.
// A position: { b: index of the block, o: characters before it in that block }.

import { isBlockLine, parseBlocks, parseInline } from './mdBlocks.js';

export const MARKS = ['red', 'mark', 'underline', 'strike', 'bold', 'italic', 'sup'];
export const MAX_LEVEL = 4;

export const isVoid = (b) => b.type === 'hr' || b.type === 'page';
export const blockText = (b) => (b.runs ?? []).map((r) => r.text).join('');
export const blockLength = (b) => blockText(b).length;
const paragraph = (runs = []) => ({ type: 'p', runs });
const before = (a, b) => a.b < b.b || (a.b === b.b && a.o <= b.o);
export const ordered = (a, b) => (before(a, b) ? [a, b] : [b, a]);

// ---------- Runs ----------

const pickMarks = (r) => Object.fromEntries(MARKS.filter((m) => r[m]).map((m) => [m, true]));
const sameMarks = (a, b) => MARKS.every((m) => !!a[m] === !!b[m]);

/** Joins neighbours that look the same and drops empty runs. */
export function tidyRuns(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out.at(-1);
    if (last && sameMarks(last, r)) last.text += r.text;
    else out.push({ text: r.text, ...pickMarks(r) });
  }
  return out;
}

export function sliceRuns(runs, from, to = Infinity) {
  const out = [];
  let at = 0;
  for (const r of runs) {
    const a = Math.max(from, at);
    const b = Math.min(to, at + r.text.length);
    if (a < b) out.push({ ...r, text: r.text.slice(a - at, b - at) });
    at += r.text.length;
  }
  return out;
}

// ---------- Markdown ----------

/** Markdown → blocks. There is always a line to write on at the end. */
export function parseDoc(md) {
  const out = [];
  for (const b of parseBlocks(md)) {
    const start = out.at(-1)?.type === (b.type === 'list' ? 'li' : b.type) ? { start: true } : {};
    if (b.type === 'quote') b.paras.forEach((p, i) => out.push({ type: 'quote', runs: tidyRuns(p), ...(i ? {} : start) }));
    else if (b.type === 'list') {
      b.items.forEach((it, i) =>
        out.push({ type: 'li', level: it.level, ordered: it.ordered, ...(it.ordered ? { num: it.num } : {}), runs: tidyRuns(it.inlines), ...(i ? {} : start) })
      );
    } else if (isVoid(b)) out.push({ type: b.type });
    else out.push({ type: b.type, ...(b.level ? { level: b.level } : {}), ...(b.align ? { align: b.align } : {}), runs: tidyRuns(b.inlines) });
  }
  return endWithText(out);
}

const endWithText = (blocks) => (blocks.length && !isVoid(blocks.at(-1)) ? blocks : [...blocks, paragraph()]);

const STARS = { red: ['[', ']{.red}'], mark: ['==', '=='], underline: ['<u>', '</u>'], strike: ['~~', '~~'], bold: ['**', '**'], italic: ['*', '*'], sup: ['<sup>', '</sup>'] };
const TAGS = { ...STARS, bold: ['<b>', '</b>'], italic: ['<i>', '</i>'] };

// Spaces at the edge of a marked stretch lose the mark: "**word **" is not
// valid markdown, and on a space only an underline or a highlight would show.
function trimMarks(runs) {
  const chars = runs.flatMap((r) => [...r.text].map((ch) => ({ ...r, text: ch })));
  for (const m of MARKS) {
    for (let i = 0; i < chars.length; i++) {
      if (!chars[i][m]) continue;
      let end = i;
      while (end < chars.length && chars[end][m]) end++;
      let a = i;
      let b = end - 1;
      while (a <= b && !chars[a].text.trim()) delete chars[a++][m];
      while (b >= a && !chars[b].text.trim()) delete chars[b--][m];
      i = end;
    }
  }
  return tidyRuns(chars);
}

function wrapRuns(runs, wrap, text, marks = MARKS) {
  const [m, ...rest] = marks;
  if (!m) return runs.map((r) => text(r.text)).join('');
  let out = '';
  for (let i = 0; i < runs.length; ) {
    let j = i;
    while (j < runs.length && !!runs[j][m] === !!runs[i][m]) j++;
    const inner = wrapRuns(runs.slice(i, j), wrap, text, rest);
    out += runs[i][m] ? wrap[m][0] + inner + wrap[m][1] : inner;
    i = j;
  }
  return out;
}

const escapeText = (t) => t.replace(/[\\*_~=<>[\]]/g, '\\$&');

/** One line of runs → markdown that is certain to read back the same. */
function lineToMarkdown(runs) {
  const clean = trimMarks(runs);
  const want = JSON.stringify(clean);
  const plain = (t) => t;
  for (const [wrap, text] of [[STARS, plain], [STARS, escapeText], [TAGS, escapeText]]) {
    const md = wrapRuns(clean, wrap, text);
    if (JSON.stringify(tidyRuns(parseInline(md))) === want) return md;
  }
  return wrapRuns(clean, TAGS, escapeText);
}

function splitLines(runs) {
  const lines = [[]];
  for (const r of runs) {
    r.text.split('\n').forEach((t, i) => {
      if (i) lines.push([]);
      if (t) lines.at(-1).push({ ...r, text: t });
    });
  }
  return lines;
}

/** A paragraph line that would be read as a list, a heading… gets a backslash. */
function guardLine(line) {
  if (!isBlockLine(line) && !/^->/.test(line)) return line;
  return /^\d+[.)]/.test(line) ? line.replace(/^(\d+)([.)])/, '$1\\$2') : `\\${line}`;
}

const ARROWS = { center: ['->', '<-'], right: ['->', '->'] };
const alignText = (text, align) => (ARROWS[align] ? ARROWS[align][0] + text + ARROWS[align][1] : text);
const oneLine = (runs) => splitLines(runs).map(lineToMarkdown).join('<br>');

function blockToMarkdown(b) {
  if (b.type === 'hr') return '---';
  if (b.type === 'page') return '\\newpage';
  if (b.type === 'h') return `${'#'.repeat(b.level)} ${alignText(oneLine(b.runs).trim(), b.align)}`;
  if (b.type === 'quote') return `> ${oneLine(b.runs)}`.trimEnd();
  if (b.type === 'li') return `${'  '.repeat(b.level)}${b.ordered ? `${b.num ?? 1}.` : '-'} ${oneLine(b.runs)}`;
  if (!blockText(b).trim()) return '\u00A0';
  const lines = splitLines(b.runs).map((l) => {
    const md = lineToMarkdown(l).replace(/[ \t]+$/, '').replace(/^ +/, (s) => '\u00A0'.repeat(s.length));
    return md.trim() ? guardLine(md) : '\u00A0';
  });
  return alignText(lines.join('\n'), b.align);
}

/** Blocks → markdown. Empty paragraphs at the end are not kept. */
export function docToMarkdown(blocks) {
  let end = blocks.length;
  while (end > 0 && blocks[end - 1].type === 'p' && !blockText(blocks[end - 1]).trim()) end--;
  let out = '';
  for (let i = 0; i < end; i++) {
    const b = blocks[i];
    if (i) out += (b.type === 'quote' || b.type === 'li') && blocks[i - 1].type === b.type && !b.start ? '\n' : '\n\n';
    out += blockToMarkdown(b);
  }
  return out;
}

// ---------- Edits: each returns { blocks, pos } or { blocks, from, to } ----------

const put = (blocks, at, count, ...items) => [...blocks.slice(0, at), ...items, ...blocks.slice(at + count)];

/** Numbered items count on from the one above them at the same level. */
export function renumber(blocks) {
  const last = []; // per level: the number of the previous item, or null after a bullet
  return blocks.map((b) => {
    if (b.type !== 'li' || b.start) last.length = 0;
    if (b.type !== 'li') return b;
    last.length = Math.min(last.length, b.level + 1);
    const num = !b.ordered ? null : last[b.level] != null ? last[b.level] + 1 : last.length > b.level ? 1 : b.num ?? 1;
    last[b.level] = num;
    return b.ordered && num !== b.num ? { ...b, num } : b;
  });
}

const done = (blocks, pos) => {
  const list = renumber(endWithText(blocks));
  return { blocks: list, pos: pos.b < list.length ? pos : { b: list.length - 1, o: 0 } };
};

export function deleteRange(blocks, from, to) {
  if (from.b === to.b && from.o === to.o) return { blocks, pos: from };
  const a = blocks[from.b];
  const z = blocks[to.b];
  const head = isVoid(a) ? [] : sliceRuns(a.runs, 0, from.o);
  const tail = isVoid(z) ? [] : sliceRuns(z.runs, to.o);
  const base = isVoid(a) ? (isVoid(z) ? paragraph() : z) : a;
  return done(put(blocks, from.b, to.b - from.b + 1, { ...base, runs: tidyRuns([...head, ...tail]) }), { b: from.b, o: isVoid(a) ? 0 : from.o });
}

/** The marks a letter typed at this position gets: those of the letter before it. */
export function marksAt(blocks, { b, o }) {
  const runs = blocks[b]?.runs ?? [];
  const [r] = sliceRuns(runs, Math.max(0, o - 1), Math.max(1, o));
  return r ? pickMarks(r) : {};
}

export function insertText(blocks, from, to, text, marks) {
  const cut = deleteRange(blocks, from, to);
  const { b, o } = cut.pos;
  const block = cut.blocks[b];
  if (isVoid(block)) return done(put(cut.blocks, b + 1, 0, paragraph([{ text, ...marks }])), { b: b + 1, o: text.length });
  const runs = tidyRuns([...sliceRuns(block.runs, 0, o), { text, ...(marks ?? marksAt(cut.blocks, cut.pos)) }, ...sliceRuns(block.runs, o)]);
  return { blocks: put(cut.blocks, b, 1, { ...block, runs }), pos: { b, o: o + text.length } };
}

/** Enter. */
export function splitBlock(blocks, from, to) {
  const cut = deleteRange(blocks, from, to);
  const { b, o } = cut.pos;
  const block = cut.blocks[b];
  if (isVoid(block)) return done(put(cut.blocks, b + 1, 0, paragraph()), { b: b + 1, o: 0 });
  const empty = !blockLength(block);
  if (empty && block.type === 'li' && block.level > 0) return done(put(cut.blocks, b, 1, { ...block, level: block.level - 1 }), cut.pos);
  if (empty && (block.type === 'li' || block.type === 'quote')) return done(put(cut.blocks, b, 1, paragraph()), cut.pos);
  const { start, ...rest } = block;
  const first = { ...block, runs: sliceRuns(block.runs, 0, o) };
  let second = { ...rest, runs: sliceRuns(block.runs, o) };
  if (block.type === 'h') {
    if (o === 0 && !empty) return done(put(cut.blocks, b, 1, paragraph(), block), { b: b + 1, o: 0 });
    if (o === blockLength(block)) second = { ...paragraph(), ...(block.align ? { align: block.align } : {}) };
  }
  return done(put(cut.blocks, b, 1, first, second), { b: b + 1, o: 0 });
}

/** Backspace at the start of a block; null when there is nothing to do. */
export function joinBackward(blocks, b) {
  const block = blocks[b];
  if (isVoid(block)) return done(put(blocks, b, 1), { b, o: 0 });
  if (block.type === 'li' && block.level > 0) return done(put(blocks, b, 1, { ...block, level: block.level - 1 }), { b, o: 0 });
  if (block.type !== 'p') return done(put(blocks, b, 1, { ...paragraph(block.runs), ...(block.align ? { align: block.align } : {}) }), { b, o: 0 });
  if (b === 0) return null;
  const prev = blocks[b - 1];
  if (isVoid(prev)) return done(put(blocks, b - 1, 1), { b: b - 1, o: 0 });
  const o = blockLength(prev);
  if (!o && prev.type === 'p') return done(put(blocks, b - 1, 1), { b: b - 1, o: 0 });
  return done(put(blocks, b - 1, 2, { ...prev, runs: tidyRuns([...prev.runs, ...block.runs]) }), { b: b - 1, o });
}

/** Delete at the end of a block. */
export function joinForward(blocks, b) {
  if (isVoid(blocks[b])) return done(put(blocks, b, 1), { b, o: 0 });
  const next = blocks[b + 1];
  if (!next) return null;
  const pos = { b, o: blockLength(blocks[b]) };
  if (isVoid(next)) return done(put(blocks, b + 1, 1), pos);
  return done(put(blocks, b, 2, { ...blocks[b], runs: tidyRuns([...blocks[b].runs, ...next.runs]) }), pos);
}

/** Inserts whole blocks at a position and leaves the caret after them. */
export function insertBlocks(blocks, from, to, items) {
  if (!items.length) return { blocks, pos: from };
  const cut = deleteRange(blocks, from, to);
  const { b, o } = cut.pos;
  const block = cut.blocks[b];
  // A single plain paragraph is text, not a block of its own.
  if (items.length === 1 && items[0].type === 'p' && !isVoid(block)) {
    const runs = tidyRuns([...sliceRuns(block.runs, 0, o), ...items[0].runs, ...sliceRuns(block.runs, o)]);
    return done(put(cut.blocks, b, 1, { ...block, runs }), { b, o: o + blockLength(items[0]) });
  }
  const head = isVoid(block) || o > 0 ? [isVoid(block) ? block : { ...block, runs: sliceRuns(block.runs, 0, o) }] : [];
  const tail = isVoid(block) ? [] : sliceRuns(block.runs, o);
  const { start, ...rest } = block;
  const above = head[0] ?? cut.blocks[b - 1];
  const group = ['quote', 'li'].includes(items[0].type) && above?.type === items[0].type ? [{ ...items[0], start: true }, ...items.slice(1)] : items;
  const after = tail.length ? { ...rest, runs: tail } : null;
  const at = b + head.length + group.length;
  // The caret goes on: to the rest of the split block, to an empty line that is
  // already there, or to a new one.
  const follow = cut.blocks[b + 1];
  const reuse = !after && follow?.type === 'p' && !blockLength(follow);
  return done(put(cut.blocks, b, 1, ...head, ...group, ...(after ? [after] : reuse ? [] : [paragraph()])), { b: at, o: 0 });
}

const eachBlock = (blocks, from, to, fn) => blocks.map((b, i) => (i < from.b || i > to.b || isVoid(b) ? b : fn(b, i)));
const spanIn = (block, i, from, to) => [i === from.b ? from.o : 0, i === to.b ? to.o : blockLength(block)];

function mapRange(blocks, from, to, fn) {
  return eachBlock(blocks, from, to, (block, i) => {
    const [a, z] = spanIn(block, i, from, to);
    if (a >= z) return block;
    return { ...block, runs: tidyRuns([...sliceRuns(block.runs, 0, a), ...sliceRuns(block.runs, a, z).map(fn), ...sliceRuns(block.runs, z)]) };
  });
}

/** The marks that the whole selection has. */
export function marksIn(blocks, from, to) {
  if (from.b === to.b && from.o === to.o) return marksAt(blocks, from);
  const has = Object.fromEntries(MARKS.map((m) => [m, true]));
  let any = false;
  mapRange(blocks, from, to, (r) => {
    if (r.text.trim()) {
      any = true;
      MARKS.forEach((m) => (has[m] &&= !!r[m]));
    }
    return r;
  });
  return any ? pickMarks(has) : {};
}

export function toggleMark(blocks, from, to, mark) {
  const on = !marksIn(blocks, from, to)[mark];
  return { blocks: mapRange(blocks, from, to, (r) => ({ ...r, [mark]: on })), from, to };
}

export function clearMarks(blocks, from, to) {
  return { blocks: mapRange(blocks, from, to, (r) => ({ text: r.text })), from, to };
}

/** The word around a position, or null. */
export function wordAt(blocks, { b, o }) {
  const text = blocks[b] ? blockText(blocks[b]) : '';
  let a = o;
  let z = o;
  while (a > 0 && /[\p{L}\p{N}]/u.test(text[a - 1])) a--;
  while (z < text.length && /[\p{L}\p{N}]/u.test(text[z])) z++;
  return a < o && z > o ? [{ b, o: a }, { b, o: z }] : null;
}

/** Turns the selected blocks into `to`; into paragraphs if they already are that. */
export function setBlock(blocks, from, to, attrs) {
  const keys = ['type', 'ordered', ...(attrs.type === 'h' ? ['level'] : [])];
  const same = (b) => keys.every((k) => (b[k] ?? false) === (attrs[k] ?? false));
  const targets = blocks.slice(from.b, to.b + 1).filter((b) => !isVoid(b));
  const next = targets.every(same) ? { type: 'p' } : attrs;
  const out = eachBlock(blocks, from, to, (b) => ({
    ...next,
    ...(next.type === 'li' ? { level: b.type === 'li' ? b.level : 0, ...(next.ordered ? { num: 1 } : {}) } : {}),
    ...(b.align && (next.type === 'p' || next.type === 'h') ? { align: b.align } : {}),
    runs: next.type === 'h' ? tidyRuns(b.runs.map(({ bold, ...r }) => r)) : b.runs,
  }));
  return { blocks: renumber(out), from, to };
}

export function setAlign(blocks, from, to, align) {
  return {
    blocks: eachBlock(blocks, from, to, (b) => {
      const { align: _, ...rest } = b;
      return align === 'left' || (b.type !== 'p' && b.type !== 'h') ? rest : { ...rest, align };
    }),
    from,
    to,
  };
}

/** Tab / Shift+Tab: list items change level, a paragraph gets a first-line indent. */
export const INDENT = '\u2003\u2003';
export function indentBlocks(blocks, from, to, step) {
  const shift = {};
  const out = eachBlock(blocks, from, to, (b, i) => {
    if (b.type === 'li') return { ...b, level: Math.min(MAX_LEVEL, Math.max(0, b.level + step)), ...(b.ordered && step > 0 ? { num: 1 } : {}) };
    if (b.type !== 'p') return b;
    const has = blockText(b).match(/^[\u2003\u00A0 ]{1,2}/)?.[0].length ?? 0;
    if (step < 0) {
      shift[i] = -has;
      return { ...b, runs: sliceRuns(b.runs, has) };
    }
    if (has) return b;
    shift[i] = INDENT.length;
    return { ...b, runs: tidyRuns([{ text: INDENT }, ...b.runs]) };
  });
  const move = (p) => ({ b: p.b, o: Math.max(0, p.o + (shift[p.b] ?? 0)) });
  return { blocks: renumber(out), from: move(from), to: move(to) };
}

// ---------- Typing shortcuts ----------

/** "# ", "- ", "1. ", "> " just typed at the start of a paragraph. */
export function blockShortcut(blocks, { b, o }) {
  const block = blocks[b];
  if (block?.type !== 'p') return null;
  const lead = blockText(block).slice(0, o - 1);
  if (blockText(block)[o - 1] !== ' ') return null;
  const num = lead.match(/^(\d{1,3})[.)]$/);
  const attrs = num
    ? { type: 'li', ordered: true, num: Number(num[1]), level: 0 }
    : { '#': { type: 'h', level: 2 }, '##': { type: 'h', level: 2 }, '###': { type: 'h', level: 3 }, '-': { type: 'li', ordered: false, level: 0 }, '*': { type: 'li', ordered: false, level: 0 }, '>': { type: 'quote' } }[lead];
  if (!attrs) return null;
  return done(put(blocks, b, 1, { ...attrs, runs: sliceRuns(block.runs, o) }), { b, o: 0 });
}

/** "**word**" or "*word*" just closed before the caret. */
export function markShortcut(blocks, { b, o }) {
  const block = blocks[b];
  if (!block?.runs) return null;
  const text = blockText(block).slice(0, o);
  for (const [re, n, mark] of [[/(?:^|[^*])(\*\*[^*\s](?:[^*]*[^*\s])?\*\*)$/, 2, 'bold'], [/(?:^|[^*])(\*[^*\s](?:[^*]*[^*\s])?\*)$/, 1, 'italic']]) {
    const m = text.match(re);
    if (!m) continue;
    const a = o - m[1].length;
    const inner = sliceRuns(block.runs, a + n, o - n).map((r) => ({ ...r, [mark]: true }));
    const runs = tidyRuns([...sliceRuns(block.runs, 0, a), ...inner, ...sliceRuns(block.runs, o)]);
    return { blocks: put(blocks, b, 1, { ...block, runs }), pos: { b, o: o - 2 * n } };
  }
  return null;
}

// ---------- Find and replace ----------

const fold = (s) => [...s].map((ch) => ch.normalize('NFD')[0].toLowerCase()[0]).join('');

/** Every match, diacritics and case aside: [{ b, from, to }]. */
export function findAll(blocks, query) {
  const q = fold(query);
  if (!q.trim()) return [];
  return blocks.flatMap((block, b) => {
    const text = fold(blockText(block));
    const hits = [];
    for (let i = text.indexOf(q); i !== -1; i = text.indexOf(q, i + q.length)) hits.push({ b, from: i, to: i + q.length });
    return hits;
  });
}

export function replaceMatches(blocks, matches, text) {
  let out = blocks;
  for (const m of [...matches].reverse()) {
    const marks = marksAt(out, { b: m.b, o: m.from + 1 });
    out = insertText(out, { b: m.b, o: m.from }, { b: m.b, o: m.to }, text, marks).blocks;
  }
  return out;
}

// ---------- Text from outside (another device) ----------

export const flatText = (blocks) => blocks.map(blockText).join('\n');
export function toFlat(blocks, { b, o }) {
  let n = 0;
  for (let i = 0; i < b; i++) n += blockLength(blocks[i]) + 1;
  return n + o;
}
export function fromFlat(blocks, at) {
  let left = at;
  for (let b = 0; b < blocks.length; b++) {
    const len = blockLength(blocks[b]);
    if (left <= len) return { b, o: Math.max(0, left) };
    left -= len + 1;
  }
  return { b: blocks.length - 1, o: blockLength(blocks.at(-1)) };
}

/** A copy of the selected part, as blocks. */
export function sliceBlocks(blocks, from, to) {
  const part = blocks.slice(from.b, to.b + 1).map((b, i) => (isVoid(b) ? b : { ...b, runs: sliceRuns(b.runs, ...spanIn(b, i + from.b, from, to)) }));
  // Part of one line is just text.
  return part.length === 1 && !isVoid(part[0]) && blockLength(part[0]) < blockLength(blocks[from.b]) ? [paragraph(part[0].runs)] : part;
}

/** Keeps the old object of every block that did not change, so drawing can skip it. */
export function reconcile(old, next) {
  const eq = (a, b) => a && b && JSON.stringify(a) === JSON.stringify(b);
  const out = [...next];
  let head = 0;
  while (head < next.length && eq(old[head], next[head])) out[head] = old[head++];
  for (let i = 1; i <= next.length - head && eq(old[old.length - i], next[next.length - i]); i++) out[next.length - i] = old[old.length - i];
  return out;
}

/** Markdown to insert somewhere: without the empty line that closes a document. */
export function parsePiece(md) {
  const items = parseDoc(md);
  return items.length > 1 && items.at(-1).type === 'p' && !blockLength(items.at(-1)) ? items.slice(0, -1) : items;
}
