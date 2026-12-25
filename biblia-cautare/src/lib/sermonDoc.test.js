import test from 'node:test';
import assert from 'node:assert/strict';
import { outline, parseBlocks, plainText } from './mdBlocks.js';
import {
  blockShortcut, blockText, deleteRange, docToMarkdown, findAll, indentBlocks, insertBlocks, insertText, joinBackward,
  joinForward, markShortcut, marksIn, parseDoc, parsePiece, reconcile, replaceMatches, setAlign, setBlock, sliceBlocks, splitBlock, toggleMark,
} from './sermonDoc.js';

const at = (b, o) => ({ b, o });
const md = (r) => docToMarkdown(r.blocks);

const SAMPLE = `## Ascultarea

Text cu **bold**, *italic* și ***amândouă***.
Al doilea rând.

> **Ioan 2:5** — „Să faceţi orice vă va zice.” (RCCV)

> 1. alt citat
> 2. continuă

- unu
  - sub-punct
- doi

1. primul
2. al doilea

---

\\newpage

->centrat<-

->la dreapta->

<u>subliniat</u> ~~tăiat~~ ==galben== [roşu]{.red} x<sup>2</sup>`;

test('a document survives the trip to blocks and back unchanged', () => {
  assert.equal(docToMarkdown(parseDoc(SAMPLE)), SAMPLE);
});

test('empty paragraphs are kept, except at the end', () => {
  const doc = [{ type: 'p', runs: [{ text: 'a' }] }, { type: 'p', runs: [] }, { type: 'p', runs: [{ text: 'b' }] }, { type: 'p', runs: [] }];
  const text = docToMarkdown(doc);
  assert.deepEqual(parseDoc(text), doc.slice(0, 3));
});

test('typed characters that look like markup stay characters', () => {
  for (const text of ['2 * 3 * 4', 'a_b_c', '**', '- nu e listă', '1. nu e listă', '# nu e titlu', '> nu', '---', '->a<-', '\\newpage', 'c:\\*x*', '[a]{.red}', '<u>x</u>', '==x==']) {
    const doc = [{ type: 'p', runs: [{ text }] }];
    assert.deepEqual(parseDoc(docToMarkdown(doc)), doc, text);
  }
});

test('any mix of marks reads back the same', () => {
  const kinds = [{}, { bold: true }, { italic: true }, { bold: true, italic: true }, { underline: true, bold: true }, { mark: true, italic: true }, { red: true, bold: true }, { strike: true }, { sup: true }];
  for (const a of kinds) for (const b of kinds) for (const c of kinds) {
    if (a === b || b === c) continue;
    const doc = [{ type: 'p', runs: [{ text: 'ab', ...a }, { text: 'cd', ...b }, { text: 'ef', ...c }] }];
    assert.deepEqual(parseDoc(docToMarkdown(doc)), doc, docToMarkdown(doc));
  }
});

test('line breaks work in paragraphs, headings and lists', () => {
  const runs = [{ text: 'a\nb' }];
  for (const block of [{ type: 'p', runs }, { type: 'h', level: 2, runs }, { type: 'li', level: 0, ordered: false, runs }]) {
    assert.deepEqual(parseDoc(docToMarkdown([block])), [block]);
  }
});

test('Enter splits a paragraph and continues a numbered list', () => {
  assert.equal(md(splitBlock(parseDoc('unu doi'), at(0, 3), at(0, 3))), 'unu\n\n\u00A0doi');
  const list = splitBlock(parseDoc('1. a\n2. b'), at(0, 1), at(0, 1));
  assert.equal(list.blocks[1].num, 2);
  assert.equal(list.blocks[2].num, 3);
});

test('Enter after a heading starts normal text, on an empty item ends the list', () => {
  assert.equal(splitBlock(parseDoc('## T'), at(0, 1), at(0, 1)).blocks[1].type, 'p');
  const doc = [...parseDoc('- a'), { type: 'li', level: 0, ordered: false, runs: [] }];
  assert.equal(splitBlock(doc, at(1, 0), at(1, 0)).blocks[1].type, 'p');
});

test('Backspace at the start undoes the block type, then joins', () => {
  assert.equal(joinBackward(parseDoc('## T'), 0).blocks[0].type, 'p');
  const joined = joinBackward(parseDoc('a\n\nb'), 1);
  assert.equal(md(joined), 'ab');
  assert.deepEqual(joined.pos, at(0, 1));
  assert.equal(md(joinBackward(parseDoc('a\n\n\\newpage\n\nb'), 2)), 'a\n\nb');
  assert.equal(joinBackward(parseDoc('a'), 0), null);
});

test('Delete at the end pulls up the next block', () => {
  assert.equal(md(joinForward(parseDoc('a\n\n- b'), 0)), 'ab');
  assert.equal(md(joinForward(parseDoc('a\n\n---\n\nb'), 0)), 'a\n\nb');
});

test('deleting and typing over a selection of several blocks', () => {
  assert.equal(md(deleteRange(parseDoc('## Titlu\n\nabc\n\ndef'), at(0, 2), at(2, 1))), '## Tief');
  assert.equal(md(insertText(parseDoc('abc\n\ndef'), at(0, 1), at(1, 2), 'X')), 'aXf');
});

test('marks toggle over several blocks', () => {
  const doc = parseDoc('unu\n\ndoi');
  const on = toggleMark(doc, at(0, 1), at(1, 2), 'bold');
  assert.equal(md(on), 'u**nu**\n\n**do**i');
  assert.deepEqual(marksIn(on.blocks, at(0, 1), at(1, 2)), { bold: true });
  assert.equal(md(toggleMark(on.blocks, at(0, 1), at(1, 2), 'bold')), 'unu\n\ndoi');
});

test('block types and alignment', () => {
  const doc = parseDoc('a\n\nb');
  const list = setBlock(doc, at(0, 0), at(1, 0), { type: 'li', ordered: true });
  assert.equal(md(list), '1. a\n2. b');
  assert.equal(md(setBlock(list.blocks, at(0, 0), at(1, 0), { type: 'li', ordered: true })), 'a\n\nb');
  assert.equal(md(setAlign(doc, at(0, 0), at(0, 0), 'center')), '->a<-\n\nb');
});

test('Tab makes a sub-item, or indents the first line of a paragraph', () => {
  assert.equal(md(indentBlocks(parseDoc('- a\n- b'), at(1, 0), at(1, 0), 1)), '- a\n  - b');
  assert.equal(md(indentBlocks(parseDoc('1. a\n2. b\n3. c'), at(1, 0), at(1, 0), 1)), '1. a\n  1. b\n2. c');
  const p = indentBlocks(parseDoc('abc'), at(0, 1), at(0, 1), 1);
  assert.deepEqual(parseDoc(md(p)), p.blocks);
  assert.equal(md(indentBlocks(p.blocks, p.from, p.to, -1)), 'abc');
});

test('inserting a verse in the middle of a paragraph', () => {
  const r = insertBlocks(parseDoc('unudoi'), at(0, 3), at(0, 3), [{ type: 'quote', runs: [{ text: 'V' }] }]);
  assert.equal(md(r), 'unu\n\n> V\n\ndoi');
  assert.deepEqual(r.pos, at(2, 0));
});

test('two inserted verses stay two quotes', () => {
  const quote = [{ type: 'quote', runs: [{ text: 'V' }] }];
  const one = insertBlocks(parseDoc(''), at(0, 0), at(0, 0), quote);
  assert.equal(one.blocks[one.pos.b].type, 'p');
  assert.equal(md(insertBlocks(one.blocks, one.pos, one.pos, quote)), '> V\n\n> V');
  assert.equal(md({ blocks: parseDoc('> A\n\n> B') }), '> A\n\n> B');
});

test('a piece to insert has no empty line at the end', () => {
  assert.deepEqual(parsePiece('> V\n\n').map((b) => b.type), ['quote']);
  assert.deepEqual(parsePiece('---').map((b) => b.type), ['hr']);
});

test('typing shortcuts', () => {
  const typed = (text) => [{ type: 'p', runs: [{ text }] }];
  assert.equal(md(blockShortcut(typed('## abc'), at(0, 3))), '## abc');
  assert.equal(md(blockShortcut(typed('3. abc'), at(0, 3))), '3. abc');
  assert.equal(blockShortcut(typed('- abc'), at(0, 4)), null);
  assert.equal(blockShortcut(typed('abc '), at(0, 4)), null);
  const doc = [{ type: 'p', runs: [{ text: 'un **cuvânt**' }] }];
  assert.equal(md(markShortcut(doc, at(0, 13))), 'un **cuvânt**');
  assert.deepEqual(markShortcut(doc, at(0, 13)).pos, at(0, 9));
});

test('find ignores diacritics and case; replace keeps the marks', () => {
  const doc = parseDoc('Împărat și **împărat**');
  const hits = findAll(doc, 'imparat');
  assert.equal(hits.length, 2);
  assert.equal(docToMarkdown(replaceMatches(doc, hits, 'rege')), 'rege și **rege**');
});

test('outline and plain text carry no markup', () => {
  assert.deepEqual(outline('# **A**\n\n## ->B<-').map((h) => h.title), ['A', 'B']);
  assert.equal(plainText('**a** ==b==\n\n\\newpage\n\n- c'), 'a b\n\nc');
  assert.equal(parseBlocks('a\n\u00A0\nb').length, 3);
  assert.equal(blockText(parseDoc('')[0]), '');
});

test('copying part of a line gives text, copying lines gives blocks', () => {
  const doc = parseDoc('## Titlu\n\n- unu\n- doi');
  assert.equal(docToMarkdown(sliceBlocks(doc, at(0, 0), at(0, 3))), 'Tit');
  assert.equal(docToMarkdown(sliceBlocks(doc, at(0, 2), at(1, 2))), '## tlu\n\n- un');
});

test('unchanged blocks keep their identity', () => {
  const old = parseDoc('a\n\nb\n\nc');
  const next = reconcile(old, parseDoc('a\n\nX\n\nY\n\nc'));
  assert.equal(next[0], old[0]);
  assert.equal(next[3], old[2]);
});
