// Splits a verse into the pieces a printed Bible sets differently: the words of
// Jesus (red) and the reference signs (*, **, †) after the words they belong to.
// Pure functions, no data imports, so they run in tests as they are.

import { norm } from './search.js';

/** The signs of the Cornilescu edition, in the order they are used in a verse. */
export const SIGNS = ['*', '**', '†', '††', '*†', '**†', '*††'];
export const signOf = (i) => SIGNS[i] ?? '*';

/**
 * Where each marked word ends in the text (one offset per word). Signs come in
 * reading order, so every search starts after the previous hit; a word this
 * edition spells differently gets its sign at the end of the verse.
 */
export function signOffsets(text, words) {
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)].map((m) => ({
    key: norm(m[0]),
    end: m.index + m[0].length,
  }));
  let from = 0;
  return words.map((word) => {
    const key = norm(word).replace(/[^\p{L}\p{N}-]/gu, '');
    const matches = (t) => t.key === key || t.key.split('-').includes(key);
    let i = key ? tokens.findIndex((t, n) => n >= from && matches(t)) : -1;
    // The same word can carry two signs in a row.
    if (i < 0 && key) i = tokens.findIndex(matches);
    if (i < 0) return text.trimEnd().length;
    from = Math.max(from, i + 1);
    return tokens[i].end;
  });
}

/**
 * @param text  the verse
 * @param red   undefined = none, 0 = the whole verse, or flat [from, to) pairs
 * @param signs [{ at, sign }]
 * @returns {Array<{ text: string, red: boolean } | { sign: string }>}
 */
export function verseParts(text, red, signs = []) {
  const ranges = red === 0 ? [0, text.length] : red ?? [];
  const isRed = (i) => {
    for (let k = 0; k < ranges.length; k += 2) if (i >= ranges[k] && i < ranges[k + 1]) return true;
    return false;
  };
  const cuts = new Set([0, text.length, ...signs.map((s) => s.at), ...ranges]);
  const points = [...cuts].filter((c) => c >= 0 && c <= text.length).sort((a, b) => a - b);
  const out = [];
  points.forEach((at, i) => {
    for (const s of signs) if (s.at === at) out.push({ sign: s.sign });
    const next = points[i + 1];
    if (next != null) out.push({ text: text.slice(at, next), red: isRed(at) });
  });
  return out;
}

/**
 * Groups every sign with the text it may not be separated from at the end of a
 * line: the syllable before it and whatever follows up to a space or a hyphen.
 * @returns parts, where such a group is `{ glued: parts }`
 */
export function glueSigns(parts) {
  const out = [];
  let open = null; // the group still being filled
  for (const part of parts) {
    if (part.sign) {
      if (!open) {
        open = [];
        const before = out.at(-1)?.text != null ? out.pop() : null;
        const cut = before ? before.text.length - before.text.match(/[^\s\u00AD]*$/)[0].length : 0;
        if (cut > 0) out.push({ ...before, text: before.text.slice(0, cut) });
        if (before && cut < before.text.length) open.push({ ...before, text: before.text.slice(cut) });
        out.push({ glued: open });
      }
      open.push(part);
      continue;
    }
    const head = open ? part.text.match(/^[^\s\u00AD]*/)[0].length : 0;
    if (head) open.push({ ...part, text: part.text.slice(0, head) });
    if (head < part.text.length) {
      open = null;
      out.push({ ...part, text: part.text.slice(head) });
    }
  }
  return out;
}
