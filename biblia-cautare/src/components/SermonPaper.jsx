// The sheet a sermon is written on: the printed page itself, editable.
//
// Pages: the text is one long flow cut by CSS columns, each column exactly the
// text area of a page. The browser breaks columns with the same rules it uses
// for paper, so what you see is what the printer gives. Turning a page slides
// the flow by one page width; the text is never split between elements.
//
// Editing: letters are typed by the browser. Everything else (Enter, joining
// lines, pasting, formatting) is a pure function on the list of blocks
// (sermonDoc.js), whose result is drawn and saved as markdown.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  blockLength, blockShortcut, blockText, clearMarks, deleteRange, docToMarkdown, findAll, flatText, fromFlat, indentBlocks, insertBlocks, insertText,
  isVoid, joinBackward, joinForward, markShortcut, marksAt, marksIn, ordered, parseDoc, parsePiece, reconcile, replaceMatches, setAlign, setBlock, sliceBlocks,
  splitBlock, toFlat, toggleMark, wordAt,
} from '../lib/sermonDoc.js';
import { blocksFromHtml, isTidy, readBlocks, renderBlocks, toPoint, toPosition } from '../lib/sermonDom.js';
import { docStyle, pageBox } from '../lib/pageSetup.js';
import { sermonTitle, updateSermon } from '../lib/sermons.js';
import { Leaf, clamp, paintLeaf, reducedMotion } from './PageLeaf.jsx';

const PX = 96 / 25.4; // CSS pixels in a millimetre
const TURN_MS = 750;
const CLIP_TYPE = 'text/x-sermon-markdown'; // our own copies keep their formatting

/** Where `at` in the old text ended up in the new one (edited on another device). */
function mapCaret(old, now, at) {
  if (old.slice(0, at) === now.slice(0, at)) return at;
  const after = old.slice(at);
  if (now.endsWith(after)) return now.length - after.length;
  return Math.min(at, now.length);
}

/**
 * `mode`: 'sheet' (pages) or 'text' (one readable column, for phones).
 * `zoom`: 'fit' (the whole sheet), 'real' (real size, if it fits in width) or a
 * number (1 = real size; a sheet larger than the window scrolls).
 * `onState` reports { page, pages, marks, block, undo, redo } for the toolbar.
 */
const SermonPaper = forwardRef(function SermonPaper({ sermon, prefs, mode, zoom, readOnly, autoFocus, verseMarkdown, onState, onKey }, ref) {
  const sheet = mode === 'sheet';
  const stageRef = useRef(null);
  const paperRef = useRef(null);
  const flowRef = useRef(null);
  const titleRef = useRef(null);
  const rootRef = useRef(null);

  // ---------- The document ----------
  const doc = useRef(null); // { blocks, body, sel: [from, to] }
  doc.current ??= { blocks: parseDoc(sermon.body), body: null, sel: [{ b: 0, o: 0 }, { b: 0, o: 0 }] };
  const history = useRef({ undo: [], redo: [], last: 0 });
  const pending = useRef(null); // marks chosen with nothing selected, for the next letter
  const composing = useRef(false);
  const chord = useRef(false); // another Ctrl shortcut was used since Ctrl went down
  const find = useRef({ query: '', hits: [], now: -1 });
  const ownTitle = sermon.body.trimStart().startsWith('# ');

  // ---------- The page ----------
  const box = useMemo(() => {
    const p = pageBox(prefs);
    const w = p.w * PX;
    const left = p.left * PX;
    const right = p.right * PX;
    return { w, h: p.h * PX, top: p.top * PX, left, right, bottom: p.bottom * PX, textW: w - left - right, textH: (p.h - p.top - p.bottom) * PX };
  }, [prefs]);
  const [scale, setScale] = useState(1);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const pageRef = useRef(0);
  const live = useRef({});
  live.current = { sheet, box, scale, pages };

  useLayoutEffect(() => {
    if (!sheet) {
      setScale(1);
      return undefined;
    }
    const el = stageRef.current;
    const read = () => {
      if (typeof zoom === 'number') return setScale(zoom);
      const w = (el.clientWidth - 24) / box.w;
      return setScale(clamp(zoom === 'fit' ? Math.min(w, (el.clientHeight - 36) / box.h) : w, 0.25, 1));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheet, zoom, box]);

  const show = useCallback((p) => {
    const { box: b, sheet: on } = live.current;
    pageRef.current = p;
    flowRef.current.style.transform = on ? `translateX(${-p * b.w}px)` : '';
    setPage(p);
  }, []);

  /** The page of a screen rectangle. */
  const pageOfRect = (r) => {
    const { box: b, scale: k } = live.current;
    return Math.max(0, Math.floor((r.left - flowRef.current.getBoundingClientRect().left + 2) / k / b.w));
  };

  const measure = useCallback(() => {
    const { box: b, sheet: on } = live.current;
    const n = on ? Math.max(1, Math.round((flowRef.current.scrollWidth + b.left + b.right) / b.w)) : 1;
    live.current.pages = n;
    setPages(n);
    if (pageRef.current > n - 1) show(n - 1);
  }, [show]);

  // ---------- Selection ----------
  const inEditor = () => document.activeElement === rootRef.current;

  const readSelection = () => {
    const s = window.getSelection();
    const root = rootRef.current;
    if (!s.rangeCount || !root.contains(s.anchorNode)) return doc.current.sel;
    const { blocks } = doc.current;
    const a = toPosition(root, s.anchorNode, s.anchorOffset, blocks);
    const z = toPosition(root, s.focusNode, s.focusOffset, blocks);
    if (a && z) doc.current.sel = ordered(a, z);
    return doc.current.sel;
  };

  const select = (from, to = from) => {
    const root = rootRef.current;
    doc.current.sel = [from, to];
    if (!inEditor()) root.focus({ preventScroll: true });
    window.getSelection().setBaseAndExtent(...toPoint(root, from), ...toPoint(root, to));
  };

  const caretRect = () => {
    const s = window.getSelection();
    if (!s.rangeCount || !s.focusNode) return null;
    const r = document.createRange();
    r.setStart(s.focusNode, s.focusOffset);
    const own = [...r.getClientRects()].at(-1);
    if (own) return own;
    const near = s.focusNode.nodeType === 1 ? s.focusNode.childNodes[s.focusOffset] ?? s.focusNode : s.focusNode.parentElement;
    return near.nodeType === 1 ? (near.getClientRects()[0] ?? near.parentElement.getClientRects()[0]) : null;
  };

  /** Opens the page the caret is on and keeps it in view. */
  const follow = () => {
    const r = caretRect();
    if (!r) return;
    if (live.current.sheet && !turnRef.current) {
      const p = Math.min(pageOfRect(r), live.current.pages - 1);
      if (p !== pageRef.current) show(p);
    }
    const view = stageRef.current.getBoundingClientRect();
    if (r.top < view.top + 8) stageRef.current.scrollTop -= view.top + 40 - r.top;
    else if (r.bottom > view.bottom - 8) stageRef.current.scrollTop += r.bottom - view.bottom + 40;
    if (r.left < view.left + 8) stageRef.current.scrollLeft -= view.left + 40 - r.left;
    else if (r.right > view.right - 24) stageRef.current.scrollLeft += r.right - view.right + 60;
  };

  const lastState = useRef('');
  const report = () => {
    const { blocks, sel } = doc.current;
    const [from, to] = sel;
    const { runs, ...block } = blocks[from.b] ?? {};
    const state = {
      page: pageRef.current,
      pages: live.current.pages,
      scale: live.current.scale,
      marks: pending.current ?? marksIn(blocks, from, to),
      block,
      undo: history.current.undo.length > 0,
      redo: history.current.redo.length > 0,
      found: { count: find.current.hits.length, now: find.current.now },
    };
    const key = JSON.stringify(state);
    if (key === lastState.current) return;
    lastState.current = key;
    onState(state);
  };
  useEffect(report);

  // ---------- Changes ----------
  const save = () => {
    const body = docToMarkdown(doc.current.blocks);
    if (body === doc.current.body) return;
    doc.current.body = body;
    updateSermon(sermon.id, { body });
  };

  /** Remembers the state before a change; typing without a pause is one step. */
  const remember = (typing = false) => {
    const h = history.current;
    const now = Date.now();
    const same = typing && now - h.last < 600;
    h.last = typing ? now : 0;
    if (same) return;
    h.undo.push({ blocks: doc.current.blocks, sel: doc.current.sel });
    if (h.undo.length > 200) h.undo.shift();
    h.redo = [];
  };

  const refresh = () => {
    measure();
    markFound();
    report();
  };

  const apply = (r, { typing = false } = {}) => {
    if (!r) return;
    remember(typing);
    pending.current = null;
    const old = doc.current.blocks;
    doc.current.blocks = r.blocks;
    renderBlocks(rootRef.current, r.blocks, old);
    select(r.from ?? r.pos, r.to ?? r.pos);
    save();
    refresh();
    follow();
  };

  const travel = (from, to) => {
    const step = history.current[from].pop();
    if (!step) return;
    const { blocks, sel } = doc.current;
    history.current[to].push({ blocks, sel });
    history.current.last = 0;
    pending.current = null;
    doc.current.blocks = step.blocks;
    renderBlocks(rootRef.current, step.blocks, blocks);
    select(...step.sel);
    save();
    refresh();
    follow();
  };
  const undo = () => travel('undo', 'redo');
  const redo = () => travel('redo', 'undo');

  /** Reads what the browser just typed. */
  const absorb = (typed) => {
    const root = rootRef.current;
    const old = doc.current.blocks;
    let next = reconcile(old, readBlocks(root));
    if (!next.length || isVoid(next.at(-1))) next = [...next, { type: 'p', runs: [] }];
    if (composing.current || (isTidy(root) && root.children.length === next.length)) {
      doc.current.blocks = next;
      readSelection();
    } else {
      // The browser left something of its own behind: draw it again, our way.
      const s = window.getSelection();
      const r = document.createRange();
      r.setStart(root, 0);
      if (s.rangeCount && root.contains(s.focusNode)) r.setEnd(s.focusNode, s.focusOffset);
      const holder = document.createElement('div');
      holder.append(r.cloneContents());
      const lead = readBlocks(holder);
      const b = clamp(lead.length - 1, 0, next.length - 1);
      doc.current.blocks = next;
      renderBlocks(root, next);
      select({ b, o: Math.min(lead.length ? blockLength(lead.at(-1)) : 0, blockLength(next[b])) });
    }
    if (/[* ]$/.test(typed ?? '') && !composing.current) {
      const r = (typed.endsWith('*') ? markShortcut : blockShortcut)(doc.current.blocks, doc.current.sel[1]);
      if (r) {
        apply(r);
        // What is typed after the closing stars is normal text again.
        if (typed.endsWith('*')) pending.current = {};
        return undefined;
      }
    }
    save();
    refresh();
    follow();
    return undefined;
  };

  // Text changed from outside (another device or tab): draw it, keep the caret.
  useLayoutEffect(() => {
    if (sermon.body === doc.current.body) return;
    const first = doc.current.body == null;
    const { blocks: old, sel } = doc.current;
    const blocks = first ? old : parseDoc(sermon.body);
    const had = inEditor();
    doc.current.body = sermon.body;
    doc.current.blocks = blocks;
    renderBlocks(rootRef.current, blocks);
    if (!first) {
      const was = flatText(old);
      const now = flatText(blocks);
      doc.current.sel = sel.map((p) => fromFlat(blocks, mapCaret(was, now, toFlat(old, p))));
      if (had) select(...doc.current.sel);
    }
    measure();
  }, [sermon.body, measure]);

  useLayoutEffect(() => {
    const el = titleRef.current;
    if (el && el.textContent !== sermon.title) el.textContent = sermon.title;
  }, [sermon.title, ownTitle]);

  // Another font, paper or mode: count the pages again, stay with the caret.
  useLayoutEffect(() => {
    measure();
    show(Math.min(pageRef.current, live.current.pages - 1));
    if (inEditor()) follow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, prefs, mode, scale, sermon.title, sermon.printNote, measure, show]);
  useEffect(() => {
    let on = true;
    document.fonts.ready.then(() => on && measure());
    const done = () => measure();
    document.fonts.addEventListener?.('loadingdone', done);
    return () => {
      on = false;
      document.fonts.removeEventListener?.('loadingdone', done);
    };
  }, [measure]);

  useEffect(() => {
    if (autoFocus) titleRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Commands ----------
  // The browser announces a new selection with a small delay: ask for it.
  const run = (fn) => apply(fn(doc.current.blocks, ...readSelection()));

  const toggle = (mark) => {
    const [from, to] = readSelection();
    const { blocks } = doc.current;
    if (mark === 'bold' && blocks[from.b]?.type === 'h') return; // headings are bold already
    if (from.b !== to.b || from.o !== to.o) return apply(toggleMark(blocks, from, to, mark));
    const word = wordAt(blocks, from);
    if (word) {
      const r = toggleMark(blocks, ...word, mark);
      return apply({ blocks: r.blocks, pos: from });
    }
    const now = pending.current ?? marksAt(blocks, from);
    pending.current = { ...now, [mark]: !now[mark] };
    select(from);
    report();
  };

  const insertMarkdown = (md) => {
    const items = parsePiece(md);
    // After a selection, never in place of it.
    run((blocks, _, to) => insertBlocks(blocks, to, to, items));
  };

  const commands = {
    undo,
    redo,
    toggle,
    clear: () => run(clearMarks),
    block: (attrs) => run((b, f, t) => setBlock(b, f, t, attrs)),
    align: (a) => run((b, f, t) => setAlign(b, f, t, a)),
    indent: (step) => run((b, f, t) => indentBlocks(b, f, t, step)),
    insertMarkdown,
    turn: (step) => goTo(pageRef.current + step),
    jumpTo: (i) => {
      const el = rootRef.current.querySelectorAll('h1,h2,h3')[i];
      if (!el) return;
      const b = [...rootRef.current.children].indexOf(el);
      if (!sheet) {
        select({ b, o: 0 });
        el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      goTo(pageOfRect(el.getClientRects()[0]), () => !readOnly && select({ b, o: 0 }));
    },
    find: (query) => {
      find.current = { query, hits: [], now: -1 };
      markFound();
      if (find.current.hits.length) goToHit(0);
      else report();
    },
    findStep: (step) => {
      const n = find.current.hits.length;
      if (n) goToHit((find.current.now + step + n) % n);
    },
    replace: (text, all) => {
      const { hits, now } = find.current;
      if (!hits.length) return;
      const chosen = all ? hits : [hits[Math.max(0, now)]];
      const focused = document.activeElement;
      const pos = { b: chosen[0].b, o: chosen[0].from + text.length };
      apply({ blocks: replaceMatches(doc.current.blocks, chosen, text), pos });
      focused?.focus?.();
      if (find.current.hits.length) goToHit(Math.min(Math.max(0, now), find.current.hits.length - 1));
    },
  };
  useImperativeHandle(ref, () => commands);

  // ---------- Find ----------
  const rangeOf = ({ b, from, to }) => {
    const r = document.createRange();
    r.setStart(...toPoint(rootRef.current, { b, o: from }));
    r.setEnd(...toPoint(rootRef.current, { b, o: to }));
    return r;
  };
  function markFound() {
    const f = find.current;
    f.hits = f.query ? findAll(doc.current.blocks, f.query) : [];
    f.now = f.hits.length ? clamp(f.now, 0, f.hits.length - 1) : -1;
    if (!CSS.highlights) return;
    CSS.highlights.set('sermon-find', new Highlight(...f.hits.map(rangeOf)));
    CSS.highlights.set('sermon-find-now', new Highlight(...(f.now < 0 ? [] : [rangeOf(f.hits[f.now])])));
  }
  function goToHit(i) {
    find.current.now = i;
    markFound();
    const r = rangeOf(find.current.hits[i]).getClientRects()[0];
    if (sheet && r) goTo(pageOfRect(r));
    const view = stageRef.current.getBoundingClientRect();
    if (r && (r.top < view.top || r.bottom > view.bottom)) stageRef.current.scrollTop += r.top - view.top - view.height / 3;
    report();
  }
  useEffect(() => () => {
    CSS.highlights?.delete('sermon-find');
    CSS.highlights?.delete('sermon-find-now');
  }, []);

  // ---------- Browser events (native listeners: React has no real beforeinput) ----------
  const events = useRef({});
  events.current = {
    beforeinput(e) {
      const kind = e.inputType;
      if (kind === 'historyUndo' || kind === 'historyRedo') {
        e.preventDefault();
        (kind === 'historyUndo' ? undo : redo)();
        return;
      }
      const [from, to] = readSelection();
      const { blocks } = doc.current;
      const caret = from.b === to.b && from.o === to.o;
      const plain = from.b === to.b && !isVoid(blocks[from.b]);
      if (e.isComposing || composing.current) return remember(true);

      if (kind === 'insertText' || kind === 'insertReplacementText') {
        if (kind === 'insertText' && (pending.current || !plain)) {
          e.preventDefault();
          return apply(insertText(blocks, from, to, e.data ?? '', pending.current ?? undefined), { typing: true });
        }
        return remember(true);
      }
      if (kind === 'insertParagraph') {
        e.preventDefault();
        const line = blockText(blocks[from.b]);
        const verse = caret && from.o === line.length && /^\s*@\S/.test(line) && verseMarkdown(line.trim());
        if (verse) return apply(insertBlocks(blocks, { b: from.b, o: 0 }, from, parsePiece(verse)));
        return apply(splitBlock(blocks, from, to));
      }
      if (kind === 'insertLineBreak') {
        e.preventDefault();
        return apply(insertText(blocks, from, to, '\n'));
      }
      if (kind.startsWith('delete') && kind !== 'deleteByDrag') {
        const back = /Backward/.test(kind);
        let r = null;
        if (!caret) r = deleteRange(blocks, from, to);
        else if (isVoid(blocks[from.b]) || (back && from.o === 0)) r = joinBackward(blocks, from.b);
        else if (!back && from.o === blockLength(blocks[from.b])) r = joinForward(blocks, from.b);
        else return remember(true);
        e.preventDefault();
        return apply(r, { typing: caret });
      }
      if (kind.startsWith('format')) {
        e.preventDefault();
        const mark = { formatBold: 'bold', formatItalic: 'italic', formatUnderline: 'underline', formatStrikeThrough: 'strike', formatSuperscript: 'sup' }[kind];
        if (mark) toggle(mark);
        return undefined;
      }
      return remember();
    },
    input: (e) => absorb(e.data),
    compositionstart() {
      composing.current = true;
    },
    compositionend() {
      composing.current = false;
      absorb();
    },
    copy(e) {
      const [from, to] = readSelection();
      if (from.b === to.b && from.o === to.o) return;
      e.preventDefault();
      const part = sliceBlocks(doc.current.blocks, from, to);
      const holder = document.createElement('div');
      renderBlocks(holder, part);
      e.clipboardData.setData(CLIP_TYPE, docToMarkdown(part));
      e.clipboardData.setData('text/html', holder.innerHTML);
      e.clipboardData.setData('text/plain', part.map((b) => (b.type === 'li' ? `${b.ordered ? `${b.num}.` : '•'} ` : '') + blockText(b)).join('\n'));
      if (e.type === 'cut') apply(deleteRange(doc.current.blocks, from, to));
    },
    paste(e) {
      e.preventDefault();
      const [from, to] = readSelection();
      const own = e.clipboardData.getData(CLIP_TYPE);
      const html = e.clipboardData.getData('text/html');
      const text = e.clipboardData.getData('text/plain');
      let items = !own && html ? blocksFromHtml(html) : [];
      if (!items.length) items = parsePiece((own || text).replace(/\r\n?/g, '\n'));
      if (items.some((b) => isVoid(b) || blockLength(b))) apply(insertBlocks(doc.current.blocks, from, to, items));
    },
    keydown(e) {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const act = (fn) => {
        e.preventDefault();
        fn();
      };
      readSelection();
      // Ctrl still held from the paste before it: that Enter is a plain one, not
      // "new page". A held-down Enter does not fill the sermon with pages either.
      if (!mod || ((k === 'control' || k === 'meta') && !e.repeat)) chord.current = false;
      else if (k === 'enter' && !e.altKey) return act(() => (chord.current ? run(splitBlock) : !e.repeat && insertMarkdown('\\newpage')));
      else if (k !== 'control' && k !== 'meta') chord.current = true;
      if (mod && k === 's') return e.preventDefault(); // it is saved already
      if (mod && k === 'z') return act(e.shiftKey ? redo : undo);
      if (mod && k === 'y') return act(redo);
      if (mod && !e.altKey && 'biu'.includes(k)) return act(() => toggle({ b: 'bold', i: 'italic', u: 'underline' }[k]));
      if (mod && e.shiftKey && k === 'x') return act(() => toggle('strike'));
      if (mod && e.shiftKey && k === 'h') return act(() => toggle('mark'));
      if (k === 'tab') return act(() => commands.indent(e.shiftKey ? -1 : 1));
      if (sheet && (k === 'pagedown' || k === 'pageup')) return act(() => commands.turn(k === 'pagedown' ? 1 : -1));
      if (k === 'arrowup' && titleRef.current && doc.current.sel[0].b === 0) {
        const r = caretRect();
        const top = rootRef.current.firstElementChild?.getClientRects()[0];
        if (r && top && r.top - top.top < r.height * 0.8) return act(() => titleRef.current.focus());
      }
      return undefined;
    },
  };
  useEffect(() => {
    const root = rootRef.current;
    const kinds = ['beforeinput', 'input', 'compositionstart', 'compositionend', 'copy', 'cut', 'paste', 'keydown'];
    const on = (e) => events.current[e.type === 'cut' ? 'copy' : e.type](e);
    kinds.forEach((k) => root.addEventListener(k, on));
    const moved = () => {
      if (!inEditor() || composing.current) return;
      const before = JSON.stringify(doc.current.sel);
      readSelection();
      if (before !== JSON.stringify(doc.current.sel)) pending.current = null;
      follow();
      report();
    };
    document.addEventListener('selectionchange', moved);
    return () => {
      kinds.forEach((k) => root.removeEventListener(k, on));
      document.removeEventListener('selectionchange', moved);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Page keys also work when the caret is not in the text.
  useEffect(() => {
    const key = (e) => {
      if (e.defaultPrevented || !sheet || document.querySelector('[aria-modal="true"]')) return;
      const step = { PageDown: 1, PageUp: -1 }[e.key];
      if (!step || e.target.closest?.('input, textarea, select')) return;
      e.preventDefault();
      commands.turn(step);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // ---------- Turning the page ----------
  const [turn, setTurn] = useState(null); // { front: DOM snapshot, from, to }
  const turnRef = useRef(null); // { ...turn, p, raf, after }
  const leafRef = useRef(null);

  /** A still picture of one page, holding only the blocks that are on it. */
  const snapshot = (p) => {
    const flow = flowRef.current;
    const { box: b, scale: k } = live.current;
    const origin = flow.getBoundingClientRect();
    const holder = document.createElement('div');
    holder.className = 'sm-still';
    Object.assign(holder.style, { top: `${b.top}px`, left: `${b.left}px`, width: `${b.textW}px`, height: `${b.textH + 4}px` });
    const inner = document.createElement('div');
    inner.className = flow.className.replace('sm-flow', '');
    Object.assign(inner.style, docStyle(prefs));
    holder.append(inner);
    for (const el of [...flow.children].flatMap((c) => (c === rootRef.current ? [...c.children] : [c]))) {
      const rects = [...el.getClientRects()];
      const on = rects.findIndex((r) => pageOfRect(r) === p);
      if (on < 0) continue;
      const copy = el.cloneNode(true);
      copy.removeAttribute('contenteditable');
      if (!inner.children.length) {
        const above = rects.slice(0, on).reduce((n, r) => n + r.height, 0);
        copy.style.marginTop = '0';
        inner.style.marginTop = `${(rects[on].top - origin.top - above) / k}px`;
      }
      inner.append(copy);
    }
    return holder;
  };

  const endTurn = (landed) => {
    const t = turnRef.current;
    if (!t) return;
    cancelAnimationFrame(t.raf);
    turnRef.current = null;
    setTurn(null);
    show(landed ? t.to : t.from);
    if (!landed) return;
    if (t.after) t.after();
    else if (inEditor()) caretToPage();
    report();
  };

  const paint = (p) => {
    const t = turnRef.current;
    if (!t) return;
    t.p = p;
    if (!leafRef.current) return;
    paintLeaf(leafRef.current, p);
    // One sheet has nowhere to land: it fades as it goes over.
    leafRef.current.style.opacity = clamp((1 - p) * 5, 0, 1);
  };

  const startTurn = (to, after = null) => {
    if (turnRef.current) endTurn(true);
    const from = pageRef.current;
    const t = { from, to, after, front: snapshot(Math.min(from, to)) };
    turnRef.current = { ...t, p: to > from ? 0 : 1, raf: 0 };
    setTurn(t);
    if (to > from) flowRef.current.style.transform = `translateX(${-to * box.w}px)`;
  };

  const animate = (landed) => {
    const t = turnRef.current;
    const from = t.p;
    const end = t.to > t.from === landed ? 1 : 0;
    const ms = Math.max(200, TURN_MS * Math.abs(end - from));
    let t0 = null;
    const step = (now) => {
      t0 ??= now;
      const k = clamp((now - t0) / ms, 0, 1);
      paint(from + (end - from) * (1 - (1 - k) ** 2.4));
      if (k < 1) t.raf = requestAnimationFrame(step);
      else endTurn(landed);
    };
    t.raf = requestAnimationFrame(step);
  };

  function goTo(to, after = null) {
    if (turnRef.current) endTurn(true);
    if (to < 0 || to >= live.current.pages) return;
    if (to === pageRef.current || reducedMotion()) {
      if (to !== pageRef.current) show(to);
      if (after) after();
      else if (inEditor()) caretToPage();
      return;
    }
    startTurn(to, after);
    animate(true);
  }

  useLayoutEffect(() => {
    if (turn && turnRef.current) paint(turnRef.current.p);
  }, [turn]);
  useEffect(() => () => cancelAnimationFrame(turnRef.current?.raf), []);

  /** Puts the caret at the top of the visible page, unless it is on it already. */
  function caretToPage() {
    const r = caretRect();
    if (r && pageOfRect(r) === pageRef.current) return;
    const root = rootRef.current;
    const i = [...root.children].findIndex((el) => [...el.getClientRects()].some((x) => pageOfRect(x) === pageRef.current));
    if (i < 0) return;
    const { blocks } = doc.current;
    // A paragraph that runs over from the previous page: find where it goes on.
    let o = 0;
    if (pageOfRect(root.children[i].getClientRects()[0]) < pageRef.current) {
      let hi = blockLength(blocks[i]);
      while (o < hi) {
        const mid = (o + hi) >> 1;
        const at = document.createRange();
        at.setStart(...toPoint(root, { b: i, o: mid }));
        at.setEnd(...toPoint(root, { b: i, o: mid + 1 }));
        const x = [...at.getClientRects()].at(-1);
        if (x && pageOfRect(x) < pageRef.current) o = mid + 1;
        else hi = mid;
      }
    }
    select({ b: i, o });
  }

  // The margins turn the page: press them, or pull the sheet with them.
  const drag = useRef(null);
  const grab = (side) => ({
    onPointerDown: (e) => {
      if (e.button || turnRef.current) return;
      drag.current = { side: side || 0, x: e.clientX, y: e.clientY, on: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.on) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
        const to = pageRef.current + (dx < 0 ? 1 : -1);
        if (to < 0 || to >= live.current.pages || reducedMotion()) {
          drag.current = null;
          return;
        }
        d.on = true;
        d.dir = dx < 0 ? 1 : -1;
        startTurn(to);
      }
      const part = clamp((-dx * d.dir) / (box.w * scale), 0, 1);
      paint(d.dir > 0 ? part : 1 - part);
      d.part = part;
    },
    onPointerUp: () => {
      const d = drag.current;
      drag.current = null;
      if (d?.on) animate(d.part > 0.28);
      else if (d?.side) goTo(pageRef.current + d.side);
    },
    onPointerCancel: () => {
      const d = drag.current;
      drag.current = null;
      if (d?.on) animate(false);
    },
  });

  /** A press on the empty part of the sheet puts the caret in the nearest text. */
  const pressPaper = (e) => {
    if (readOnly || e.button || e.target.closest('[contenteditable="true"], button')) return;
    const root = rootRef.current;
    const y = e.clientY;
    let best = null;
    [...root.children].forEach((el, b) => {
      for (const r of el.getClientRects()) {
        if ((sheet && pageOfRect(r) !== pageRef.current) || isVoid(doc.current.blocks[b])) continue;
        const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        if (!best || d <= best.d) best = { d, b };
      }
    });
    if (!best) return;
    e.preventDefault();
    select({ b: best.b, o: blockLength(doc.current.blocks[best.b]) });
  };

  const titleKey = (e) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    select({ b: 0, o: 0 });
    follow();
  };

  const under = Math.min(3, pages - 1 - page);
  const empty = !sermon.body.trim();
  return (
    <div ref={stageRef} className={'sm-stage ' + (sheet ? '' : 'sm-stage-text')} onKeyDown={onKey}>
      <div className="sm-desk" style={sheet ? { width: box.w * scale, height: box.h * scale } : undefined}>
        {sheet && Array.from({ length: under }, (_, i) => <div key={i} className="sm-under" style={{ transform: `translate(${(under - i) * 2}px, ${(under - i) * 2}px)` }} />)}
        <div
          ref={paperRef}
          className="sm-paper"
          onMouseDown={pressPaper}
          {...(sheet && readOnly ? grab() : {})}
          style={sheet ? { width: box.w, height: box.h, transform: `scale(${scale})` } : undefined}
        >
          <div className="sm-clip">
            <article
              ref={flowRef}
              lang="ro"
              className={'print-doc sm-flow' + (prefs.justify ? ' doc-justify' : '')}
              style={
                sheet
                  ? { ...docStyle(prefs), top: box.top, left: box.left, width: box.textW, height: box.textH, columnWidth: box.textW, columnGap: box.left + box.right }
                  : { fontFamily: docStyle(prefs).fontFamily }
              }
            >
              {!ownTitle && (
                <h1
                  ref={titleRef}
                  className={'doc-title' + (sermon.title ? '' : ' is-empty')}
                  contentEditable={!readOnly}
                  suppressContentEditableWarning
                  role="textbox"
                  aria-label="Titlul predicii"
                  data-hint="Titlul predicii…"
                  onInput={(e) => updateSermon(sermon.id, { title: e.currentTarget.textContent.replace(/\s+/g, ' ') })}
                  onFocus={() => {
                    if (turnRef.current) endTurn(true);
                    if (pageRef.current) show(0);
                  }}
                  onKeyDown={titleKey}
                  onPaste={(e) => {
                    e.preventDefault();
                    document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ').trim());
                  }}
                />
              )}
              {sermon.printNote?.trim() && <p className="print-sub">{sermon.printNote.trim()}</p>}
              <div
                ref={rootRef}
                className="doc-body"
                contentEditable={!readOnly}
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="Conținutul predicii"
                data-hint={empty ? 'Scrie predica aici…' : undefined}
                spellCheck
              />
            </article>
          </div>
          {sheet && prefs.pageNumbers && (
            <div className="sm-folio" style={{ fontFamily: docStyle(prefs).fontFamily, top: box.h - box.bottom + 4 * PX }}>
              {(turn && turn.to > turn.from ? turn.to : page) + 1} / {pages}
            </div>
          )}
          {sheet && !readOnly && (
            <>
              {page > 0 && <button type="button" className="sm-edge sm-edge-left" style={{ width: box.left * 0.8 }} aria-label="Pagina anterioară" title="Pagina anterioară (Page Up)" {...grab(-1)} />}
              {page < pages - 1 && <button type="button" className="sm-edge sm-edge-right" style={{ width: Math.min(box.right, 90) * 0.8 }} aria-label="Pagina următoare" title="Pagina următoare (Page Down)" {...grab(1)} />}
            </>
          )}
          <div className="bk-cast bk-cast-right" data-cast="right" />
          {turn && (
            <Leaf
              ref={leafRef}
              width={box.w}
              left={0}
              strips={8}
              front={<Still node={turn.front} folio={prefs.pageNumbers && `${Math.min(turn.from, turn.to) + 1} / ${pages}`} top={box.h - box.bottom + 4 * PX} font={docStyle(prefs).fontFamily} />}
              back={null}
            />
          )}
        </div>
      </div>
    </div>
  );
});
export default SermonPaper;

function Still({ node, folio, top, font }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    ref.current.replaceChildren(node.cloneNode(true));
  }, [node]);
  return (
    <>
      <div ref={ref} />
      {folio && <div className="sm-folio" style={{ top, fontFamily: font }}>{folio}</div>}
    </>
  );
}

/** The same document, not editable: for paper and for previews. */
export function PrintDocument({ sermon, prefs }) {
  const body = useRef(null);
  useLayoutEffect(() => {
    const blocks = parseDoc(sermon.body);
    while (blocks.length > 1 && blocks.at(-1).type === 'p' && !blockLength(blocks.at(-1))) blocks.pop();
    renderBlocks(body.current, blocks);
  }, [sermon.body]);
  return (
    <article className={'print-doc' + (prefs.justify ? ' doc-justify' : '')} lang="ro" style={docStyle(prefs)}>
      {!sermon.body.trimStart().startsWith('# ') && <h1 className="doc-title">{sermonTitle(sermon)}</h1>}
      {sermon.printNote?.trim() && <p className="print-sub">{sermon.printNote.trim()}</p>}
      <div ref={body} className="doc-body" />
    </article>
  );
}
