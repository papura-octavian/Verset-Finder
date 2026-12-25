// Between the blocks of a sermon (sermonDoc.js) and the page: drawing them,
// reading back what was typed, and translating caret positions both ways.
// In the drawn document every block is one child of the root, so child i is
// block i. Elements are created one by one; no HTML string is ever injected.

import { blockLength, tidyRuns } from './sermonDoc.js';

const MARK_TAGS = [['red', 'span'], ['mark', 'mark'], ['underline', 'u'], ['strike', 's'], ['bold', 'strong'], ['italic', 'em'], ['sup', 'sup']];
// Hebrew (verses from the original text) is isolated as right-to-left, so the
// punctuation around it keeps its place.
const HEBREW = /([\u0590-\u05FF](?:[\u0590-\u05FF\s]*[\u0590-\u05FF])?)/;
const BULLETS = ['•', '◦'];

function runNode(run) {
  const doc = document.createDocumentFragment();
  run.text.split('\n').forEach((line, i) => {
    if (i) doc.append(document.createElement('br'));
    line.split(HEBREW).forEach((part, k) => {
      if (!part) return;
      if (!(k % 2)) return doc.append(part);
      const bdi = document.createElement('bdi');
      bdi.lang = 'he';
      bdi.dir = 'rtl';
      bdi.append(part);
      doc.append(bdi);
    });
  });
  let node = doc;
  for (const [mark, tag] of [...MARK_TAGS].reverse()) {
    if (!run[mark]) continue;
    const el = document.createElement(tag);
    if (mark === 'red') el.className = 'doc-red';
    el.append(node);
    node = el;
  }
  return node;
}

function blockNode(b, prev, next) {
  if (b.type === 'hr' || b.type === 'page') {
    const el = document.createElement(b.type === 'hr' ? 'hr' : 'div');
    el.dataset.t = b.type;
    el.contentEditable = 'false';
    return el;
  }
  const el = document.createElement(b.type === 'h' ? `h${b.level}` : 'p');
  el.dataset.t = b.type;
  if (b.align) el.dataset.align = b.align;
  if (b.type === 'li') {
    el.dataset.level = b.level;
    el.style.setProperty('--level', b.level);
    el.dataset.marker = b.ordered ? `${b.num ?? 1}.` : BULLETS[b.level % 2];
    if (b.ordered) el.dataset.num = b.num ?? 1;
  }
  if (b.start) el.dataset.start = '';
  if (b.type === 'li' || b.type === 'quote') {
    if (prev?.type !== b.type || b.start) el.dataset.first = '';
    if (next?.type !== b.type || next.start) el.dataset.last = '';
  }
  el.append(...b.runs.map(runNode));
  // An empty block, or one ending in a line break, needs a <br> to have height.
  const last = b.runs.at(-1)?.text;
  if (!last || last.endsWith('\n')) el.append(document.createElement('br'));
  return el;
}

/** Draws the blocks, touching only the ones that changed since `old`. */
export function renderBlocks(root, blocks, old = null) {
  const same = (i, j) => old && old[i] === blocks[j] && old[i - 1]?.type === blocks[j - 1]?.type && old[i + 1]?.type === blocks[j + 1]?.type && old[i + 1]?.start === blocks[j + 1]?.start;
  if (!old || root.children.length !== old.length || root.childNodes.length !== old.length) {
    root.replaceChildren(...blocks.map((b, i) => blockNode(b, blocks[i - 1], blocks[i + 1])));
    return;
  }
  let head = 0;
  while (head < old.length && head < blocks.length && same(head, head)) head++;
  let tail = 0;
  while (tail < old.length - head && tail < blocks.length - head && same(old.length - 1 - tail, blocks.length - 1 - tail)) tail++;
  const stop = root.children[old.length - tail] ?? null;
  while (root.children[head] && root.children[head] !== stop) root.children[head].remove();
  for (let i = head; i < blocks.length - tail; i++) root.insertBefore(blockNode(blocks[i], blocks[i - 1], blocks[i + 1]), stop);
}

// ---------- Reading ----------

const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'TABLE', 'TBODY', 'SECTION', 'ARTICLE', 'PRE', 'DD', 'DT', 'DL', 'HEADER', 'FOOTER', 'MAIN']);
const SKIP = new Set(['STYLE', 'SCRIPT', 'TITLE', 'META', 'LINK', 'HEAD', 'TEMPLATE', 'NOSCRIPT']);

function marksOf(el, outer) {
  const marks = { ...outer };
  const tag = el.tagName;
  const css = el.style ?? {};
  if (tag === 'B' || tag === 'STRONG' || parseInt(css.fontWeight, 10) >= 600 || css.fontWeight === 'bold') marks.bold = true;
  // Google Docs wraps everything in <b style="font-weight:normal">.
  if (css.fontWeight === 'normal' || css.fontWeight === '400') delete marks.bold;
  if (tag === 'I' || tag === 'EM' || css.fontStyle === 'italic') marks.italic = true;
  if (tag === 'U' || /underline/.test(css.textDecoration)) marks.underline = true;
  if (['S', 'DEL', 'STRIKE'].includes(tag) || /line-through/.test(css.textDecoration)) marks.strike = true;
  if (tag === 'MARK') marks.mark = true;
  if (tag === 'SUP') marks.sup = true;
  if (el.classList?.contains('doc-red')) marks.red = true;
  return marks;
}

/** What kind of block an element from elsewhere (Word, a web page) is. */
function foreignBlock(el, ctx) {
  const h = el.tagName.match(/^H([1-6])$/);
  if (h) return { type: 'h', level: h[1] < 3 ? 2 : 3 };
  if (el.tagName === 'LI') {
    const isNum = el.parentElement?.tagName === 'OL';
    const n = isNum ? [...el.parentElement.children].filter((x) => x.tagName === 'LI').indexOf(el) + 1 : null;
    return { type: 'li', level: Math.min(4, Math.max(0, ctx.depth - 1)), ordered: isNum, ...(isNum ? { num: n } : {}) };
  }
  if (ctx.quote) return { type: 'quote' };
  const align = el.style?.textAlign;
  return { type: 'p', ...(align === 'center' || align === 'right' ? { align } : {}) };
}

function ownBlock(el) {
  const { t, align, level, num, start } = el.dataset;
  return {
    type: t,
    ...(t === 'h' ? { level: Number(el.tagName[1]) } : {}),
    ...(t === 'li' ? { level: Number(level) || 0, ordered: num != null, ...(num != null ? { num: Number(num) } : {}) } : {}),
    ...(align ? { align } : {}),
    ...(start != null ? { start: true } : {}),
  };
}

/** Reads blocks out of any DOM: our own, or something pasted (`foreign`). */
export function readBlocks(root, foreign = false) {
  const out = [];
  let open = null;
  const close = () => {
    if (!open) return;
    const { runs, solid, ...block } = open;
    const last = runs.at(-1);
    // The closing <br> of a block is only there to give it height.
    if (last?.text === '\n') runs.pop();
    const clean = tidyRuns(runs);
    if (solid || clean.length) out.push({ ...block, runs: clean });
    open = null;
  };
  const text = (t, marks) => {
    if (foreign) {
      t = t.replace(/[ \t\r\n]+/g, ' ');
      if (!t || (t === ' ' && (!open || !open.runs.length))) return;
    }
    if (!t) return;
    open ??= { type: 'p', runs: [] };
    open.runs.push({ text: t, ...marks });
  };
  const walk = (node, marks, ctx) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) text(child.data, marks);
      if (child.nodeType !== 1 || SKIP.has(child.tagName)) continue;
      const own = !foreign && child.dataset?.t;
      if (own === 'hr' || own === 'page' || child.tagName === 'HR') {
        close();
        out.push({ type: own || 'hr' });
      } else if (child.tagName === 'BR') {
        open ??= { type: 'p', runs: [] };
        open.runs.push({ text: '\n', ...marks });
      } else if (own || BLOCK_TAGS.has(child.tagName)) {
        const inner = {
          depth: ctx.depth + (child.tagName === 'UL' || child.tagName === 'OL' ? 1 : 0),
          quote: ctx.quote || child.tagName === 'BLOCKQUOTE',
        };
        // <li><p>…</p></li>: the paragraph inside continues the list item.
        const inItem = open?.type === 'li' && !open.runs.length && child.tagName !== 'LI';
        if (!inItem) {
          close();
          open = { ...(own ? ownBlock(child) : foreignBlock(child, inner)), runs: [], solid: !!own };
        }
        walk(child, marks, inner);
        close();
      } else walk(child, marksOf(child, marks), ctx);
    }
  };
  walk(root, {}, { depth: 0, quote: false });
  close();
  return out;
}

/** Pasted HTML → blocks. The document it is parsed into never runs or loads anything. */
export function blocksFromHtml(html) {
  return readBlocks(new DOMParser().parseFromString(html, 'text/html').body, true).filter((b) => !b.runs || blockLength(b));
}

/** Does every child of the root still look like a block we drew? */
export const isTidy = (root) => [...root.childNodes].every((n) => n.nodeType === 1 && n.dataset.t && !n.querySelector('[data-t], div, p, font, [style*="font"]'));

// ---------- Caret ----------

const lengthOf = (node) => (node.nodeType === 3 ? node.data.length : node.nodeName === 'BR' ? 1 : [...node.childNodes].reduce((n, c) => n + lengthOf(c), 0));

/** A DOM point inside the root → { b, o }, or null outside of it. */
export function toPosition(root, node, offset, blocks) {
  if (!root.contains(node)) return null;
  if (node === root) {
    const b = Math.min(offset, blocks.length - 1);
    return { b: Math.max(0, b), o: offset >= blocks.length ? blockLength(blocks.at(-1)) : 0 };
  }
  let block = node;
  while (block.parentNode !== root) block = block.parentNode;
  const b = [...root.childNodes].indexOf(block);
  let o = node.nodeType === 3 ? offset : [...node.childNodes].slice(0, offset).reduce((n, c) => n + lengthOf(c), 0);
  for (let n = node; n !== block; n = n.parentNode) {
    for (let s = n.previousSibling; s; s = s.previousSibling) o += lengthOf(s);
  }
  return { b, o: Math.min(o, blocks[b] ? blockLength(blocks[b]) : 0) };
}

/** { b, o } → a DOM point [node, offset]. */
export function toPoint(root, { b, o }) {
  const block = root.children[Math.min(b, root.children.length - 1)];
  if (!block || block.contentEditable === 'false') return [root, b];
  let left = o;
  let end = [block, 0];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        if (left <= child.data.length) return [child, left];
        left -= child.data.length;
        end = [child, child.data.length];
      } else if (child.nodeName === 'BR') {
        const at = [...node.childNodes].indexOf(child);
        if (left === 0) return [node, at];
        left--;
        end = [node, at + 1];
      } else {
        const hit = walk(child);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(block) ?? end;
}
