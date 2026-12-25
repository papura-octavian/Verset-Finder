import { Fragment, useEffect, useRef, useState } from 'react';
import BookView from './BookView.jsx';
import { RedLetterText } from './BookText.jsx';
import VerseActions from './VerseActions.jsx';
import WordPanel from './WordPanel.jsx';
import { splitWords } from '../lib/lexicon.js';
import { bookList } from '../data/books.js';
import { TRANSLATIONS, TRANSLATION_LIST, textAttrs, sourceLabel } from '../lib/translations.js';
import { copyText } from '../lib/clipboard.js';
import { loadJSON, saveJSON } from '../lib/storage.js';
import { useAnnotations, verseKey, highlightBg } from '../lib/annotations.js';
import {
  getChapterVerses,
  chapterCount,
  bookName,
  prevChapter,
  nextChapter,
} from '../lib/reader.js';

// Preferințe de afișare ale cititorului (persistate).
const READER_PREFS_KEY = 'biblia:reader';
// Drumul înapoi prin trimiteri (doar local, nu se sincronizează cu contul).
const TRAIL_KEY_READ = 'biblia:trail:read';
const TRAIL_KEY_OVERLAY = 'biblia:trail:overlay';
const SIZES = ['text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl'];
const DEFAULT_SIZE = 2; // text-lg, confortabil pentru citit

// Butoanele din bara cititorului (destul de mari pentru deget) și alegerea locului.
const TOOL =
  'inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50';
const TOOL_ON = 'text-rubric!';
const PLACE =
  '[field-sizing:content] max-w-full cursor-pointer truncate rounded-lg border border-transparent bg-transparent py-1 font-serif font-semibold tracking-tight text-slate-900 outline-none transition hover:bg-slate-200/70 focus:border-slate-300 dark:text-slate-50 dark:hover:bg-slate-800 dark:focus:border-slate-600 ';

/**
 * Cititorul: o bară cu cartea, capitolul și setările de afișare, iar dedesubt
 * Biblia deschisă (`BookView`: pagini pe coloane, foaie care se întoarce) sau,
 * când compari traduceri, versetele lor aliniate unul lângă altul.
 * Folosit ÎN AMBELE moduri:
 *  - overlay (modal): învelit de `Reader.jsx` (`pageMode=false`, primește `onClose`).
 *  - pagină (Citește): randat direct de App cu `pageMode`.
 * Controlat: primește `target` { abbrev, chapter, verse|null } și raportează prin
 * `onNavigate`, ca App să sincronizeze URL-ul.
 */
export default function ChapterView({ translation, target, onNavigate, onOpenPerson = null, onOpenPlace = null, onOpenLemma = null, onClose = null, pageMode = false }) {
  const { abbrev, chapter, verse } = target;
  const verses = getChapterVerses(translation, abbrev, chapter);
  const total = chapterCount(translation, abbrev);
  // Traducerile cu care se poate compara (abrevierile sunt comune între traduceri).
  const compareChoices = TRANSLATION_LIST.filter((t) => t.id !== translation.id);

  const verseRef = useRef(null);
  const bodyRef = useRef(null);
  const rootRef = useRef(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  // Adnotările personale (semne de carte, evidențieri, note) + versetul selectat
  // (atins) sub care se deschide bara de acțiuni. Selecția se pierde la navigare.
  const ann = useAnnotations();
  // { abbrev, chapter, verse, y } — pe aceeași pagină pot fi mai multe capitole.
  const [selected, setSelected] = useState(null);
  // Cuvântul apăsat în textul Original (panoul cu sensul lui).
  const [word, setWord] = useState(null);

  // Drumul prin trimiteri: fiecare salt dintr-o trimitere pune aici versetul de
  // pornire, iar „← Înapoi la …” te întoarce la el (pas cu pas, dacă ai sărit
  // de mai multe ori). Rămâne valabil și dacă între timp schimbi capitolul,
  // treci pe alt tab (Hartă, Predici, Salvate) sau reîncarci pagina: e salvat
  // local, separat pentru pagina Citește și pentru cititorul-overlay.
  const trailKey = pageMode ? TRAIL_KEY_READ : TRAIL_KEY_OVERLAY;
  const [trail, setTrail] = useState(() => {
    const t = loadJSON(trailKey, []);
    return Array.isArray(t) ? t.filter((p) => p && p.abbrev && p.chapter && p.verse) : [];
  });
  useEffect(() => {
    saveJSON(trailKey, trail);
  }, [trail, trailKey]);
  const restoreRef = useRef(null); // poziția spre care tocmai ne întoarcem

  useEffect(() => {
    const r = restoreRef.current;
    restoreRef.current = null;
    if (r && r.abbrev === abbrev && r.chapter === chapter && r.verse === verse) {
      // Înapoi dintr-o trimitere: versetul de pornire rămâne selectat, cu trimiterile lui.
      setSelected({ abbrev, chapter, verse });
    } else {
      setSelected(null);
    }
    setWord(null);
  }, [abbrev, chapter, verse]);

  function followCrossRef(from, pos) {
    setTrail((t) => [...t.slice(-19), { abbrev: from.abbrev, chapter: from.chapter, verse: from.verse }]);
    onNavigate(pos);
  }

  function goBack() {
    const last = trail[trail.length - 1];
    if (!last) return;
    setTrail((t) => t.slice(0, -1));
    restoreRef.current = last;
    onNavigate(last);
  }

  // Marcajul versetului țintă e doar de orientare: pâlpâie la sosire și se stinge,
  // ca să nu fie confundat cu o evidențiere personală (galbenă, persistentă).
  const [targetFlash, setTargetFlash] = useState(true);
  useEffect(() => {
    setTargetFlash(true);
    const t = setTimeout(() => setTargetFlash(false), 2500);
    return () => clearTimeout(t);
  }, [abbrev, chapter, verse]);

  // Preferințe de afișare (mărime font + serif + comparație), persistate între sesiuni.
  const [prefs, setPrefs] = useState(() => {
    const p = loadJSON(READER_PREFS_KEY, null);
    const size = p && Number.isInteger(p.size) ? Math.min(SIZES.length - 1, Math.max(0, p.size)) : DEFAULT_SIZE;
    return {
      size,
      serif: !(p && p.sans),
      compare: !!(p && p.compare),
      compareWith: p && TRANSLATIONS[p.compareWith] ? p.compareWith : null,
    };
  });
  useEffect(() => {
    const { serif, ...rest } = prefs;
    saveJSON(READER_PREFS_KEY, { ...rest, sans: !serif });
  }, [prefs]);

  const [toolsOpen, setToolsOpen] = useState(false);
  const decFont = () => setPrefs((p) => ({ ...p, size: Math.max(0, p.size - 1) }));
  const incFont = () => setPrefs((p) => ({ ...p, size: Math.min(SIZES.length - 1, p.size + 1) }));
  const toggleSerif = () => setPrefs((p) => ({ ...p, serif: !p.serif }));
  const toggleCompare = () => setPrefs((p) => ({ ...p, compare: !p.compare }));

  // Traducerea aleasă pentru comparație (sau prima disponibilă).
  const otherTranslation =
    compareChoices.find((t) => t.id === prefs.compareWith) || compareChoices[0] || null;

  // Comparația e activă doar dacă există o a doua traducere ȘI capitolul există acolo.
  const otherVerses = prefs.compare && otherTranslation
    ? getChapterVerses(otherTranslation, abbrev, chapter)
    : null;
  const compareOn = !!otherVerses;
  const book = !!verses && !compareOn; // cartea deschisă; altfel, versete aliniate

  const isSelected = (n) => !!selected && selected.abbrev === abbrev && selected.chapter === chapter && selected.verse === n;

  // Stil comun pentru o celulă de verset: evidențierea personală (culoarea aleasă)
  // are prioritate la fundal; versetul țintă e marcat doar cât durează flash-ul;
  // versetul selectat (cu bara de acțiuni deschisă) primește un contur discret.
  const cellCls = (n) => {
    const isTarget = verse === n && targetFlash;
    const hl = highlightBg(ann.highlights[verseKey(abbrev, chapter, n)]);
    return (
      (pageMode ? 'scroll-mt-52 ' : 'scroll-mt-4 ') +
      'cursor-pointer rounded-md px-1.5 py-0.5 transition-colors ' +
      (hl ? hl + ' ' : isTarget ? 'bg-amber-100 dark:bg-amber-400/15 ' : '') +
      (isTarget ? 'ring-1 ring-amber-300 dark:ring-amber-400/40 ' : '') +
      (isSelected(n) ? 'outline-2 outline-slate-400/80 dark:outline-slate-500/80' : '')
    );
  };

  // Atingerea unui verset deschide/închide acțiunile lui.
  const toggleSelected = (n) => setSelected(isSelected(n) ? null : { abbrev, chapter, verse: n });

  // Acțiunile versetului selectat (salvează / culori / notă / copiază / trimiteri).
  const actionsFor = (sel) => {
    const k = verseKey(sel.abbrev, sel.chapter, sel.verse);
    const text = getChapterVerses(translation, sel.abbrev, sel.chapter)?.[sel.verse - 1] ?? '';
    return (
      <VerseActions
        key={k}
        verseKey={k}
        bookmarked={!!ann.bookmarks[k]}
        collection={ann.bookmarks[k]?.collection || null}
        color={ann.highlights[k] || null}
        note={ann.notes[k] || null}
        copyPayload={`${bookName(translation, sel.abbrev)} ${sel.chapter}:${sel.verse} — „${text}” (${translation.attribution})`}
        translation={translation}
        onGoTo={(pos) => followCrossRef(sel, pos)}
        onOpenPerson={onOpenPerson}
        onOpenPlace={onOpenPlace}
        bare={book}
      />
    );
  };

  // Esc închide întâi acțiunile versetului, abia apoi cititorul-overlay.
  useEffect(() => {
    if (!selected || word) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.target.closest?.('input, textarea, select')) return;
      const modal = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
      if (modal && !modal.contains(rootRef.current)) return; // ex. imaginea versetului
      e.preventDefault();
      e.stopPropagation();
      setSelected(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selected, word]);

  // Indicatorii discreți de lângă numărul versetului (semn de carte / notă).
  const marksFor = (n) => {
    const k = verseKey(abbrev, chapter, n);
    return (
      <>
        {ann.bookmarks[k] && <BookmarkMini />}
        {ann.notes[k] && <NoteMini />}
      </>
    );
  };
  const textCls =
    'text-slate-800 dark:text-slate-200 ' +
    SIZES[prefs.size] +
    (prefs.serif ? ' scripture leading-[1.8]' : ' leading-relaxed');

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  // Copiază în clipboard link-ul partajabil către poziția curentă (include hash-ul).
  async function shareLink() {
    const ok = await copyText(window.location.href);
    setCopied(ok);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1800);
  }

  // La comparație: derulează la versetul țintă (sau în vârf). Cartea se deschide singură la el.
  useEffect(() => {
    if (!compareOn) return;
    if (verse && verseRef.current) {
      verseRef.current.scrollIntoView({ block: 'center', behavior: 'auto' });
    } else if (pageMode) {
      window.scrollTo(0, 0);
    } else if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [abbrev, chapter, verse, pageMode, compareOn]);

  const prev = prevChapter(translation, abbrev, chapter);
  const next = nextChapter(translation, abbrev, chapter);
  const books = bookList(translation.books);

  // Cartea umple exact ecranul rămas; comparația derulează ca o pagină obișnuită.
  const panelCls = pageMode
    ? 'flex w-full flex-col ' +
      (book ? 'h-[calc(100dvh-7.1rem-env(safe-area-inset-bottom))] min-h-[13rem] overflow-x-clip sm:h-[calc(100dvh-3.6rem)]' : '')
    : 'flex h-full w-full flex-col overflow-hidden bg-desk shadow-2xl sm:h-[94vh] sm:rounded-2xl ' + (book ? 'max-w-[84rem]' : 'max-w-4xl');
  const headerCls =
    'flex flex-wrap items-center gap-x-1 gap-y-0.5 px-2 py-1 sm:px-4 sm:py-2 [@media(max-height:560px)]:py-0! ' +
    (book ? 'relative z-20 mx-auto w-full max-w-[82rem]' : pageMode ? 'sticky top-14 z-20 bg-desk/95 backdrop-blur-md' : 'border-b border-slate-200 dark:border-slate-800');

  const cardAt = selected && cardPlace(selected.y);

  return (
    <div ref={rootRef} className={panelCls}>
      {word && <WordPanel word={word} onClose={() => setWord(null)} onOpenLemma={onOpenLemma} />}
      {/* Bara: locul (carte, capitol) în stânga, afișarea în dreapta */}
      <div className={headerCls}>
        <h2 className="sr-only">
          {bookName(translation, abbrev)} {chapter}
        </h2>
        <div className="flex min-w-0 grow items-center sm:grow-0">
          <button
            type="button"
            onClick={() => prev && onNavigate({ abbrev: prev.abbrev, chapter: prev.chapter, verse: null })}
            disabled={!prev}
            title="Capitolul anterior"
            aria-label="Capitolul anterior"
            className={TOOL}
          >
            <ChevronLeft />
          </button>
          <select
            value={abbrev}
            onChange={(e) => onNavigate({ abbrev: e.target.value, chapter: 1, verse: null })}
            aria-label="Alege cartea"
            title="Alege cartea"
            className={PLACE + 'min-w-0 shrink pl-2 text-xl sm:text-2xl'}
          >
            <optgroup label="Vechiul Testament">
              {books.filter((b) => b.testament === 'VT').map((b) => (
                <option key={b.abbrev} value={b.abbrev}>{b.name}</option>
              ))}
            </optgroup>
            <optgroup label="Noul Testament">
              {books.filter((b) => b.testament === 'NT').map((b) => (
                <option key={b.abbrev} value={b.abbrev}>{b.name}</option>
              ))}
            </optgroup>
          </select>
          <select
            value={chapter}
            onChange={(e) => onNavigate({ abbrev, chapter: Number(e.target.value), verse: null })}
            aria-label="Alege capitolul"
            title="Alege capitolul"
            className={PLACE + 'shrink-0 pl-1 text-xl sm:text-2xl'}
          >
            {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => next && onNavigate({ abbrev: next.abbrev, chapter: next.chapter, verse: null })}
            disabled={!next}
            title="Capitolul următor"
            aria-label="Capitolul următor"
            className={TOOL}
          >
            <ChevronRight />
          </button>
          {/* On a phone the display tools wait behind "Aa", so the bar takes one row. */}
          <button
            type="button"
            onClick={() => setToolsOpen((o) => !o)}
            aria-expanded={toolsOpen}
            title="Mărimea textului, comparație, link"
            aria-label="Afișare: mărimea textului, comparație, link"
            className={TOOL + ' ml-auto font-serif text-lg sm:hidden ' + (toolsOpen ? TOOL_ON : '')}
          >
            Aa
          </button>
          {/* Pe telefon, închiderea stă sus, lângă titlu; pe ecran lat, la capătul barei. */}
          {onClose && <CloseButton onClose={onClose} className="inline-flex sm:hidden" />}
        </div>

        {trail.length > 0 && (() => {
          const back = trail[trail.length - 1];
          return (
            <div className="order-last flex min-w-0 items-center gap-1 sm:order-none">
              <button
                type="button"
                onClick={goBack}
                title="Înapoi la versetul de unde ai deschis trimiterea"
                className="inline-flex min-w-0 items-center gap-1 rounded-full bg-amber-100 py-1 pl-1.5 pr-3 text-sm font-medium text-amber-900 transition hover:bg-amber-200 dark:bg-amber-400/15 dark:text-amber-200 dark:hover:bg-amber-400/25"
              >
                <ChevronLeft />
                <span className="truncate">
                  Înapoi la {bookName(translation, back.abbrev)} {back.chapter}:{back.verse}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTrail([])}
                title="Renunță la drumul înapoi"
                aria-label="Renunță la drumul înapoi"
                className="rounded-full p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <SmallCloseIcon />
              </button>
            </div>
          );
        })()}

        {toolsOpen && <div className="fixed inset-0 z-10 sm:hidden" onClick={() => setToolsOpen(false)} />}
        <div
          className={
            (toolsOpen ? 'flex' : 'hidden sm:flex') +
            ' absolute right-2 top-full z-20 flex-wrap items-center rounded-xl border border-slate-200 bg-paper p-1 shadow-xl sm:static sm:ml-auto sm:flex-nowrap sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none dark:border-slate-700'
          }
        >
          {copied && <span className="mr-1 text-xs text-emerald-700 dark:text-emerald-400">Link copiat!</span>}
          <button type="button" onClick={decFont} disabled={prefs.size === 0} title="Micșorează textul" aria-label="Micșorează textul" className={TOOL + ' text-xs'}>
            A−
          </button>
          <button type="button" onClick={incFont} disabled={prefs.size === SIZES.length - 1} title="Mărește textul" aria-label="Mărește textul" className={TOOL + ' text-base'}>
            A+
          </button>
          <button type="button" onClick={toggleSerif} aria-pressed={prefs.serif} title="Literă cu serife, ca în cărți" className={TOOL + ' font-serif text-sm ' + (prefs.serif ? TOOL_ON : '')}>
            Serif
          </button>
          {otherTranslation && (
            <button
              type="button"
              onClick={toggleCompare}
              aria-pressed={prefs.compare}
              title={`Compară cu ${otherTranslation.attribution} (vers lângă vers)`}
              aria-label={`Compară cu ${otherTranslation.attribution}`}
              className={TOOL + ' text-sm ' + (prefs.compare ? TOOL_ON : '')}
            >
              <ColumnsIcon />
              <span className="hidden sm:inline">Compară</span>
            </button>
          )}
          {compareOn && compareChoices.length > 1 && (
            <select
              value={otherTranslation.id}
              onChange={(e) => setPrefs((p) => ({ ...p, compareWith: e.target.value }))}
              aria-label="Compară cu traducerea"
              title="Compară cu traducerea"
              className="rounded-md border border-slate-300 bg-paper px-1.5 py-1.5 text-sm text-slate-700 outline-none dark:border-slate-700 dark:text-slate-300"
            >
              {compareChoices.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.attribution}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={shareLink} title="Copiază link-ul către acest pasaj" aria-label="Copiază link-ul către acest pasaj" className={TOOL}>
            <LinkIcon />
          </button>
          {onClose && <CloseButton onClose={onClose} className="hidden sm:inline-flex" />}
        </div>
      </div>

      {!verses ? (
        <p className="py-12 text-center text-slate-500 dark:text-slate-400">Capitol indisponibil.</p>
      ) : book ? (
        <BookView
          translation={translation}
          target={target}
          size={prefs.size}
          serif={prefs.serif}
          ann={ann}
          flash={targetFlash}
          selected={selected}
          onSelect={setSelected}
          word={word}
          onWord={setWord}
          onNavigate={onNavigate}
          onFollow={followCrossRef}
        />
      ) : (
        <div ref={bodyRef} className={(pageMode ? '' : 'min-h-0 overflow-y-auto ') + 'px-3 pb-6 pt-2 sm:px-6'}>
          <div className={'mx-auto max-w-4xl rounded-lg bg-paper px-3 py-5 shadow-sm sm:px-8 sm:py-7 ' + textCls}>
            {/* Antet de coloane (traducerile comparate) */}
            <div className="mb-3 grid grid-cols-2 gap-x-3 border-b border-slate-200 pb-2 text-sm font-semibold text-slate-600 sm:gap-x-8 dark:border-slate-800 dark:text-slate-400">
              <div>{sourceLabel(translation, abbrev)}</div>
              <div>{sourceLabel(otherTranslation, abbrev)}</div>
            </div>
            {/* Versete aliniate: stânga = traducerea curentă, dreapta = cealaltă */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:gap-x-8">
              {Array.from({ length: Math.max(verses.length, otherVerses.length) }, (_, i) => {
                const n = i + 1;
                return (
                  <Fragment key={n}>
                    <p
                      ref={verse === n ? verseRef : null}
                      onClick={() => toggleSelected(n)}
                      className={cellCls(n)}
                      {...textAttrs(translation, abbrev)}
                    >
                      <Vsup n={n} />
                      {marksFor(n)}
                      <VerseText translation={translation} abbrev={abbrev} chapter={chapter} verse={n} text={verses[i] ?? ''} activeWord={word} onWord={setWord} />
                    </p>
                    <p onClick={() => toggleSelected(n)} className={cellCls(n)} {...textAttrs(otherTranslation, abbrev)}>
                      <Vsup n={n} />
                      <VerseText translation={otherTranslation} abbrev={abbrev} chapter={chapter} verse={n} text={otherVerses[i] ?? ''} activeWord={word} onWord={setWord} />
                    </p>
                    {isSelected(n) && <div className="col-span-2">{actionsFor(selected)}</div>}
                  </Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* În carte nu e loc între rânduri: acțiunile stau pe o fișă, în partea
          opusă versetului atins, ca să nu-l acopere. */}
      {book && selected && (
        <div
          role="group"
          aria-label={`Acțiuni pentru ${bookName(translation, selected.abbrev)} ${selected.chapter}:${selected.verse}`}
          className={
            'fixed inset-x-2 z-40 mx-auto max-w-xl overflow-y-auto rounded-2xl border border-slate-300 bg-paper px-3 pb-2 shadow-[0_12px_40px_rgb(31_28_24/0.28)] dark:scheme-dark dark:border-slate-700 ' +
            (cardAt.top ? 'top-16' : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] sm:bottom-5')
          }
          style={{ maxHeight: cardAt.height }}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between bg-paper pl-1 pt-1">
            <span className="font-serif text-lg font-semibold text-slate-900 dark:text-slate-50">
              {bookName(translation, selected.abbrev)} {selected.chapter}:{selected.verse}
            </span>
            <button type="button" onClick={() => setSelected(null)} aria-label="Închide acțiunile versetului" title="Închide (Esc)" className={TOOL}>
              <CloseIcon />
            </button>
          </div>
          {actionsFor(selected)}
        </div>
      )}
    </div>
  );
}

/** Where the card of a verse pressed at height `y` goes: the roomier side, never over that line. */
function cardPlace(y = 0) {
  const h = window.innerHeight;
  const above = y - 64 - 24;
  const below = h - y - 24 - (window.innerWidth < 640 ? 68 : 20);
  const top = y > 0 && above > below;
  return { top, height: Math.round(Math.min(h * 0.4, y > 0 ? Math.max(120, top ? above : below) : h)) };
}

/**
 * Textul unui verset. La traducerea Original fiecare cuvânt se poate atinge și
 * deschide panoul cu sensul lui; la RCCV, cuvintele lui Isus sunt roșii.
 */
function VerseText({ translation, abbrev, chapter, verse, text, activeWord, onWord }) {
  if (!text) return text;
  if (translation.id !== 'original') {
    return <RedLetterText translation={translation} abbrev={abbrev} chapter={chapter} verse={verse} text={text} />;
  }
  return splitWords(text).map((s, i) =>
    s.word == null ? (
      s.text
    ) : (
      <span
        key={i}
        onClick={(e) => {
          e.stopPropagation();
          onWord({ abbrev, chapter, verse, index: s.word, text: s.text });
        }}
        className={
          'cursor-pointer rounded-sm transition-colors hover:bg-rubric-soft hover:text-rubric ' +
          (activeWord?.verse === verse && activeWord.index === s.word ? 'bg-rubric-soft text-rubric' : '')
        }
      >
        {s.text}
      </span>
    )
  );
}

function Vsup({ n }) {
  return (
    <sup className="verse-num me-1.5 select-none">
      {n}
    </sup>
  );
}

function BookmarkMini() {
  return (
    <svg
      className="mr-1 inline-block align-[-1px] text-amber-500 dark:text-amber-400"
      width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"
      aria-label="Verset salvat"
    >
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

function NoteMini() {
  return (
    <svg
      className="mr-1 inline-block align-[-1px] text-slate-400 dark:text-slate-500"
      width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-label="Verset cu notă"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function CloseButton({ onClose, className }) {
  return (
    <button type="button" onClick={onClose} title="Închide (Esc)" aria-label="Închide cititorul" className={TOOL.replace('inline-flex ', '') + ' ' + className}>
      <CloseIcon />
    </button>
  );
}

function ColumnsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M12 3v18" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function SmallCloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function ChevronLeft() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}
