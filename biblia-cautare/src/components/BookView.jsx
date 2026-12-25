import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bookList } from '../data/books.js';
import { bookName, getBook } from '../lib/reader.js';
import { textLang } from '../lib/translations.js';
import { highlightBg, verseKey } from '../lib/annotations.js';
import { stripSoftHyphens } from '../lib/hyphenate.js';
import { bookRows, chaptersOnPage, columnSegments, measureBook, pageOf, paginate, versesOnPages } from '../lib/bookLayout.js';
import { chapterHtml, VerseParagraph } from './BookText.jsx';
import { Leaf, clamp, paintLeaf, reducedMotion } from './PageLeaf.jsx';

const FONT_PX = [14, 16, 17, 20, 24]; // same steps as in ChapterView (A− / A+)
const TITLE_ROWS = 4;
const COL_GAP = 28;
const TURN_MS = 950;

/**
 * The size of the book for the given space and type size. In a low window the
 * type gets a little smaller, so that a page still reads like a page.
 */
function bookGeometry(box, size, lang) {
  // Two pages also in a small window, if it is wide rather than tall.
  const spread = box.w >= 900 || (box.w >= 640 && box.w > box.h * 1.25);
  const pageW = Math.floor(spread ? Math.min(640, (box.w - 32) / 2) : Math.min(680, box.w - (box.w >= 600 ? 32 : 10)));
  const pageH = Math.floor(Math.min(box.h - (box.h < 560 ? 12 : 20), pageW * 1.75));
  const low = pageH < 560;
  const padX = pageW >= 480 ? 42 : pageW >= 400 ? 30 : 24;
  const top = pageW < 480 || low ? 38 : 56;
  const bottom = pageW < 480 || low ? 14 : 26;
  const px = Math.max(12, Math.round(FONT_PX[size] * clamp(box.h / 720, 0.82, 1)));
  // Hebrew vowel points need larger type and more space between lines.
  const fontSize = lang === 'he' ? Math.round(px * 1.15) : px;
  // Even, because reference rows are exactly half a line.
  const lineHeight = 2 * Math.round((fontSize * (lang === 'he' ? 1.8 : 1.5)) / 2);
  const inner = pageW - padX * 2;
  const cols = (inner - COL_GAP) / 2 >= Math.max(200, px * 13) ? 2 : 1;
  const colW = Math.floor(cols === 2 ? (inner - COL_GAP) / 2 : inner);
  const rows = Math.max(6, Math.floor((pageH - top - bottom) / lineHeight));
  return { spread, pageW, pageH, padX, top, cols, colW, rows, fontSize, lineHeight };
}

// Rows of the last opened books (measured again only for another type size or width).
const measuredCache = new Map();
function measured(key, make) {
  let m = measuredCache.get(key);
  if (!m) {
    m = make();
    measuredCache.set(key, m);
    if (measuredCache.size > 8) measuredCache.delete(measuredCache.keys().next().value);
  }
  return m;
}

/**
 * Fonts must be loaded before measuring, or lines break elsewhere.
 * 0 = not yet; 1 = waited long enough, measure with what we have; 2 = loaded
 * (measures again if the fallback font was already on screen).
 */
function useFontStage() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => live && setStage((s) => Math.max(s, 1)), 2500);
    const done = () => live && setStage(2);
    Promise.all(['aăș', 'λόγος ἀρχῇ'].flatMap((t) => [400, 500].map((w) => document.fonts.load(`${w} 17px Literata`, t)))).then(done, done);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return stage;
}

/**
 * The Bible as an open book: two pages on a wide screen, one on a phone, set in
 * columns, with a leaf that turns (page edges, arrow keys, dragging).
 * `target` { abbrev, chapter, verse|null } says where it is open; turning pages
 * reports the new chapter through `onNavigate`. `onFollow(from, to)` opens a
 * reference printed under a verse.
 */
export default function BookView({ translation, target, size, serif, ann, flash, selected, onSelect, word, onWord, onNavigate, onFollow }) {
  const boxRef = useRef(null);
  const [box, setBox] = useState(null);
  const fontStage = useFontStage();

  useLayoutEffect(() => {
    const el = boxRef.current;
    const read = () => setBox((b) => (b && b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const books = useMemo(() => bookList(translation.books).map((b) => b.abbrev).filter((a) => getBook(translation, a)), [translation]);

  // The layout of one book, once the space and the fonts are known.
  const layoutOf = useCallback(
    (abbrev) => {
      const lang = textLang(translation, abbrev);
      const rtl = lang === 'he';
      const g = bookGeometry(box, size, lang);
      const colClass = `bk-col ${serif ? 'font-serif' : 'font-sans'} ${lang === 'ro' || lang === 'en' ? 'bk-justify' : ''}`;
      const style = { width: `${g.colW}px`, fontSize: `${g.fontSize}px`, lineHeight: `${g.lineHeight}px`, '--bk-line': `${g.lineHeight}px` };
      const rows = measured([translation.id, abbrev, g.colW, g.fontSize, serif, fontStage].join('|'), () => {
        const chapters = getBook(translation, abbrev).chapters.map((_, c) => chapterHtml(translation, abbrev, c + 1));
        return bookRows(measureBook(chapters, { className: colClass, style, lang, rtl, lineHeight: g.lineHeight }));
      });
      const { rows: perColumn, ...geometry } = g;
      return { ...geometry, perColumn, ...rows, ...paginate(rows, { rows: perColumn, cols: g.cols, titleRows: TITLE_ROWS }), abbrev, lang, rtl, colClass, style };
    },
    [translation, box, size, serif, fontStage]
  );
  const layouts = useMemo(() => new Map(), [layoutOf]);
  const layout = useCallback(
    (abbrev) => {
      if (!layouts.has(abbrev)) layouts.set(abbrev, layoutOf(abbrev));
      return layouts.get(abbrev);
    },
    [layouts, layoutOf]
  );
  const ready = !!box && box.w > 0 && box.h > 0 && fontStage > 0;

  // Where the book is open: its first visible page (even, when two are visible).
  const placeOf = useCallback(
    (t) => {
      const l = layout(t.abbrev);
      const p = pageOf(l, t.chapter, t.verse);
      return { abbrev: t.abbrev, page: l.spread ? p - (p % 2) : p };
    },
    [layout]
  );

  // The anchor is the verse jumped to or, after turning a page, the first one on
  // it. It (or the selected verse) finds the place again when the type size, the
  // translation or the window changes.
  const anchorRef = useRef(target);
  const selectedRef = useRef(null);
  selectedRef.current = selected;
  const [placed, setPlaced] = useState(null); // { layout, place }
  const place = useMemo(() => {
    if (!ready) return null;
    if (placed && placed.layout === layout) return placed.place;
    return placeOf(selectedRef.current ?? anchorRef.current);
  }, [ready, placed, layout, placeOf]);

  const [turn, setTurn] = useState(null); // { a, b, from, to } — a = the opening on the left, b = on the right
  const turnRef = useRef(null); // { ...turn, p, raf }
  const placeRef = useRef(null);
  placeRef.current = turnRef.current?.to ?? place;
  const leafRef = useRef(null);

  const settle = useCallback(
    (next, anchor = null) => {
      placeRef.current = next;
      const l = layout(next.abbrev);
      const v = versesOnPages(l, next.page, next.page + (l.spread ? 1 : 0));
      if (anchor) anchorRef.current = anchor;
      else if (v) anchorRef.current = { abbrev: next.abbrev, ...v.first };
      setPlaced({ layout, place: next });
    },
    [layout]
  );

  // A new layout drops any leaf still in the air.
  useLayoutEffect(() => {
    if (!turnRef.current) return;
    cancelAnimationFrame(turnRef.current.raf);
    turnRef.current = null;
    setTurn(null);
  }, [layout]);
  useEffect(() => () => cancelAnimationFrame(turnRef.current?.raf), []);

  const paint = useCallback((p) => {
    const t = turnRef.current;
    if (!t) return;
    t.p = p;
    if (leafRef.current) paintLeaf(leafRef.current, p);
  }, []);

  const finish = useCallback(
    (landed) => {
      const t = turnRef.current;
      if (!t) return;
      cancelAnimationFrame(t.raf);
      turnRef.current = null;
      setTurn(null);
      settle(landed ? t.to : t.from, landed ? t.anchor : null);
    },
    [settle]
  );

  const animateTo = useCallback(
    (end, landed) => {
      const t = turnRef.current;
      if (!t) return;
      const from = t.p;
      const ms = Math.max(260, TURN_MS * Math.abs(end - from));
      const dragged = from > 0 && from < 1;
      let t0 = null;
      const step = (now) => {
        t0 ??= now;
        const k = clamp((now - t0) / ms, 0, 1);
        const e = dragged ? 1 - (1 - k) ** 3 : k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
        paint(from + (end - from) * e);
        if (k < 1) t.raf = requestAnimationFrame(step);
        else finish(landed);
      };
      t.raf = requestAnimationFrame(step);
    },
    [paint, finish]
  );

  // Lifts the leaf between two openings. `forward` = towards the right-hand side of the book.
  const lift = useCallback(
    (to, forward, anchor = null) => {
      if (turnRef.current) finish(true);
      const from = placeRef.current;
      const t = { a: forward ? from : to, b: forward ? to : from, from, to, anchor };
      turnRef.current = { ...t, p: forward ? 0 : 1, raf: 0 };
      placeRef.current = to; // the next key press starts from here, even before a render
      setTurn(t);
    },
    [finish]
  );

  const goTo = useCallback(
    (to, anchor = null) => {
      const from = placeRef.current;
      if (!from || (from.abbrev === to.abbrev && from.page === to.page)) return;
      if (reducedMotion()) {
        if (turnRef.current) finish(true);
        settle(to, anchor);
        return;
      }
      const order = books.indexOf(to.abbrev) - books.indexOf(from.abbrev) || to.page - from.page;
      const forward = order > 0 !== layout(from.abbrev).rtl;
      lift(to, forward, anchor);
      animateTo(forward ? 1 : 0, true);
    },
    [books, layout, lift, animateTo, settle, finish]
  );

  // The neighbouring page (delta = ±1 in reading order), across book boundaries too.
  const neighbour = useCallback(
    (from, delta) => {
      const l = layout(from.abbrev);
      const step = l.spread ? 2 : 1;
      const page = from.page + delta * step;
      if (page >= 0 && page < l.pages) return { abbrev: from.abbrev, page };
      const other = books[books.indexOf(from.abbrev) + delta];
      if (!other) return null;
      if (delta > 0) return { abbrev: other, page: 0 };
      const last = layout(other).pages - 1;
      return { abbrev: other, page: l.spread ? last - (last % 2) : last };
    },
    [books, layout]
  );

  // The chapter reported after turning a page: the first one that starts on it.
  const ownTarget = useRef(null);
  const report = useCallback(
    (to) => {
      const l = layout(to.abbrev);
      const lastPage = to.page + (l.spread ? 1 : 0);
      const v = versesOnPages(l, to.page, lastPage);
      if (!v) return;
      const chapter = v.first.verse > 1 && v.last.chapter > v.first.chapter ? v.first.chapter + 1 : v.first.chapter;
      const next = { abbrev: to.abbrev, chapter, verse: null };
      ownTarget.current = next;
      onSelect(null);
      onNavigate(next);
    },
    [layout, onNavigate, onSelect]
  );

  // `side`: +1 = the right edge, −1 = the left one.
  const flip = useCallback(
    (side) => {
      const from = placeRef.current;
      if (!from) return;
      const to = neighbour(from, layout(from.abbrev).rtl ? -side : side);
      if (!to) return;
      goTo(to);
      report(to);
    },
    [neighbour, layout, goTo, report]
  );

  // Navigation from outside (chapter picker, reference, link): open there.
  const seenTarget = useRef(target);
  useEffect(() => {
    if (seenTarget.current === target) return;
    seenTarget.current = target;
    if (ownTarget.current === target) return;
    anchorRef.current = target;
    if (ready) goTo(placeOf(target), target);
  }, [target, ready, goTo, placeOf]);

  // ← → and PageUp/PageDown, unless typing or another dialog is open.
  useEffect(() => {
    const onKey = (e) => {
      const side = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (!side || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const modal = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
      if (modal && !modal.contains(boxRef.current)) return;
      e.preventDefault();
      flip(side);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flip]);

  // Dragging the leaf with a finger (or with the mouse, from the page edge).
  const drag = useRef(null);
  const swallowClick = useRef(false);
  const onPointerDown = (e) => {
    swallowClick.current = false;
    if (!place || !e.isPrimary || e.button) return;
    if (e.pointerType === 'mouse' && !e.target.closest('[data-edge]')) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.on) {
      const dy = Math.abs(e.clientY - d.y);
      if (dy > 14 && dy > Math.abs(dx)) drag.current = null;
      if (Math.abs(dx) < 10 || Math.abs(dx) < dy * 1.2) return;
      const side = dx < 0 ? 1 : -1;
      const here = placeRef.current;
      const to = neighbour(here, layout(here.abbrev).rtl ? -side : side);
      if (!to) {
        drag.current = null;
        return;
      }
      swallowClick.current = true;
      if (reducedMotion()) {
        drag.current = null;
        flip(side);
        return;
      }
      Object.assign(d, { on: true, side, to, x: e.clientX });
      lift(to, side > 0);
      boxRef.current.setPointerCapture(e.pointerId);
      return;
    }
    const l = layout(d.to.abbrev);
    const done = clamp((-dx * d.side) / (l.pageW * (l.spread ? 1.7 : 1)), 0, 1);
    d.v = done - (d.done ?? 0);
    d.done = done;
    paint(d.side > 0 ? done : 1 - done);
  };
  const onPointerEnd = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    // The click after a drag comes at once; later there is nothing to swallow.
    setTimeout(() => (swallowClick.current = false), 60);
    if (!d.on || !turnRef.current) return;
    const go = e.type === 'pointerup' && ((d.done ?? 0) > 0.35 || (d.v ?? 0) > 0.008);
    animateTo(d.side > 0 === go ? 1 : 0, go);
    if (go) report(d.to);
  };

  const onClickCapture = (e) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  // Copy without the invisible hyphenation characters.
  const onCopy = (e) => {
    const text = String(window.getSelection());
    if (!text) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', stripSoftHyphens(text));
  };

  // The flash shows where a jump landed; turning a page needs none.
  const shared = { translation, onFollow, ann, flash: flash && ownTarget.current !== target, target, selected, onSelect, word, onWord };
  // The physical left / right page of an opening (Hebrew reads the other way round).
  const sheet = (at, side) => {
    const l = layout(at.abbrev);
    const page = l.spread ? at.page + ((side === 'right') !== l.rtl ? 1 : 0) : at.page;
    return <Page key={`${at.abbrev}.${page}`} layout={l} page={page} side={l.spread ? side : 'single'} {...shared} />;
  };

  const l = place ? layout(place.abbrev) : null;
  const progress = place ? (books.indexOf(place.abbrev) + place.page / l.pages) / books.length : 0;
  const back = turn?.a ?? place;
  const front = turn?.b ?? place;

  useLayoutEffect(() => {
    if (turn && turnRef.current && leafRef.current) paintLeaf(leafRef.current, turnRef.current.p);
  }, [turn]);

  return (
    <div
      ref={boxRef}
      className="bk-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={onClickCapture}
      onCopy={onCopy}
    >
      {place && (
        <div className="bk-book" style={{ width: l.spread ? l.pageW * 2 : l.pageW, height: l.pageH }}>
          <div className="bk-shadow" />
          {l.spread && <div className="bk-edges bk-edges-left" style={{ width: 3 + Math.round(9 * progress) }} />}
          <div className="bk-edges bk-edges-right" style={{ width: 3 + Math.round((l.spread ? 9 : 5) * (1 - progress)) }} />
          {l.spread && (
            <div className="bk-half" style={{ width: l.pageW, left: 0 }}>
              {sheet(back, 'left')}
              <div className="bk-cast bk-cast-left" data-cast="left" />
            </div>
          )}
          <div className="bk-half" style={{ width: l.pageW, right: 0 }}>
            {sheet(front, 'right')}
            <div className="bk-cast bk-cast-right" data-cast="right" />
          </div>
          {turn && (
            <Leaf
              ref={leafRef}
              width={l.pageW}
              left={l.spread ? l.pageW : 0}
              strips={l.spread ? 10 : 7}
              front={sheet(turn.a, 'right')}
              back={l.spread ? sheet(turn.b, 'left') : <div className="bk-page bk-blank" />}
            />
          )}
          {[-1, 1].map((side) => {
            const can = neighbour(place, l.rtl ? -side : side);
            return (
              <button
                key={side}
                type="button"
                data-edge
                disabled={!can}
                onClick={() => flip(side)}
                title={side > 0 !== l.rtl ? 'Pagina următoare' : 'Pagina anterioară'}
                aria-label={side > 0 !== l.rtl ? 'Pagina următoare' : 'Pagina anterioară'}
                className={`bk-turn ${side > 0 ? 'bk-turn-right' : 'bk-turn-left'}`}
                style={{ width: l.padX - (l.padX > 30 ? 14 : 4) }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={side > 0 ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} />
                </svg>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A printed page: page number and chapters on top, then the columns. */
const Page = memo(function Page({ layout: l, page, side, ...shared }) {
  const { translation } = shared;
  const exists = page < l.pages;
  const name = bookName(translation, l.abbrev);
  const [from, to] = (exists && chaptersOnPage(l, page)) || [];
  const heading = from === to ? `${from}` : `${from}${to - from > 1 ? '–' : ', '}${to}`;
  const columns = exists ? Array.from({ length: l.cols }, (_, i) => l.columns[page * l.cols + i]) : [];
  return (
    <div className={`bk-page bk-page-${side}`} style={{ width: l.pageW, height: l.pageH }}>
      {exists && (
        <>
          <div className="bk-head" style={{ left: l.padX, right: l.padX, height: l.top - 10 }}>
            <span className="bk-folio">{page + 1}</span>
            <span className="uppercase tracking-wider">{name}</span> {heading}
          </div>
          {page === 0 && (
            <div className="bk-title" style={{ top: l.top, left: l.padX, right: l.padX, height: (TITLE_ROWS - 0.5) * l.lineHeight }}>
              {name}
            </div>
          )}
          <div
            className="bk-cols"
            style={{ top: l.top + (page === 0 ? TITLE_ROWS * l.lineHeight : 0), left: l.padX, right: l.padX, flexDirection: l.rtl ? 'row-reverse' : 'row' }}
          >
            {columns.map((c, i) => (
              <div key={i} className={l.colClass} style={l.style} lang={l.lang} dir={l.rtl ? 'rtl' : 'ltr'}>
                {columnSegments(l, c).map((seg) => (
                  <Segment key={seg.chapter} seg={seg} layout={l} {...shared} />
                ))}
              </div>
            ))}
            {l.cols === 2 && <div className="bk-rule" style={{ height: (l.perColumn - (page === 0 ? TITLE_ROWS : 0)) * l.lineHeight - 6 }} />}
          </div>
        </>
      )}
      <div className="bk-fold" />
    </div>
  );
});

/** The piece of a chapter that falls in one column. */
function Segment({ seg, layout: l, translation, ann, flash, target, selected, onSelect, word, onWord, onFollow }) {
  const c = seg.chapter;
  const at = flash && target.abbrev === l.abbrev && target.chapter === c ? target.verse ?? 0 : -1; // 0 = the chapter itself
  const verses = [];
  for (let n = seg.first; n <= seg.last; n++) {
    const k = verseKey(l.abbrev, c, n);
    const isSel = selected && selected.abbrev === l.abbrev && selected.chapter === c && selected.verse === n;
    verses.push(
      <VerseParagraph
        key={n}
        translation={translation}
        abbrev={l.abbrev}
        chapter={c}
        verse={n}
        className={`${highlightBg(ann.highlights[k])} ${at === n ? 'bk-here' : ''} ${isSel ? 'bk-selected' : ''}`}
        onClick={(e) => {
          if (!window.getSelection()?.isCollapsed) return; // selecting text, not tapping the verse
          onSelect(isSel ? null : { abbrev: l.abbrev, chapter: c, verse: n, y: e.clientY });
        }}
        marks={(ann.bookmarks[k] || ann.notes[k]) && <Marks saved={!!ann.bookmarks[k]} note={!!ann.notes[k]} />}
        word={word}
        onWord={onWord}
        onFollow={onFollow}
      />
    );
  }
  const half = l.lineHeight / 2;
  return (
    <div className="bk-clip" style={{ height: seg.height * half }}>
      <div className="bk-chapter" style={{ marginTop: -seg.skip * half }}>
        {seg.first === 1 && <span className={`bk-chnum ${at === 0 ? 'bk-chnum-here' : ''}`}>{c}</span>}
        {verses}
      </div>
    </div>
  );
}

/** Marks in the column margin: saved verse / verse with a note (they take no room in the line). */
function Marks({ saved, note }) {
  return (
    <span className="bk-marks" aria-label={[saved && 'verset salvat', note && 'are notă'].filter(Boolean).join(', ')}>
      {saved && (
        <svg width="9" height="11" viewBox="0 0 18 22" fill="currentColor" className="text-amber-500 dark:text-amber-400">
          <path d="m17 21-8-5-8 5V3a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" />
        </svg>
      )}
      {note && (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )}
    </span>
  );
}
