import { memo, useEffect, useMemo, useRef, useState } from 'react';
import CrossRefsList from './CrossRefsList.jsx';
import CollectionPicker from './CollectionPicker.jsx';
import { copyText } from '../lib/clipboard.js';
import { useAnnotations, toggleBookmark, verseKey, highlightBg } from '../lib/annotations.js';
import { getCrossRefs } from '../lib/crossrefs.js';
import { textAttrs } from '../lib/translations.js';

function VerseCard({ result, attribution, translation = null, onOpen, index = null, selected = false }) {
  const [feedback, setFeedback] = useState('');
  const [refsOpen, setRefsOpen] = useState(false);
  const [collOpen, setCollOpen] = useState(false);
  const timer = useRef(null);

  // Trimiterile versetului, vizibile direct de pe card (fără să deschizi cititorul).
  const refs = useMemo(
    () => (translation ? getCrossRefs(result.abbrev, result.chapter, result.verse) : []),
    [translation, result]
  );

  // Adnotările acestui verset (sincron cu cititorul și pagina Salvate):
  // semn de carte pe buton, evidențierea colorează textul versetului.
  const ann = useAnnotations();
  const k = verseKey(result.abbrev, result.chapter, result.verse);
  const bm = ann.bookmarks[k];
  const saved = !!bm;
  const hlBg = highlightBg(ann.highlights[k]);

  useEffect(() => () => clearTimeout(timer.current), []);

  function flash(msg) {
    setFeedback(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback(''), 1800);
  }

  const payload = `${result.ref} — „${result.text}” (${attribution})`;

  async function handleCopy() {
    const ok = await copyText(payload);
    flash(ok ? 'Copiat!' : 'Eroare');
  }

  // La salvare se deschide direct alegerea colecției (cerință: fără drumul
  // căutare → Salvate → înapoi doar ca să pui versetul într-o colecție).
  function handleBookmark() {
    toggleBookmark(k);
    setCollOpen(!saved);
    flash(saved ? 'Scos din salvate' : 'Salvat!');
  }

  return (
    <li
      data-result-index={index}
      className={
        'group relative py-4 transition-colors sm:py-5 ' +
        (selected ? 'before:absolute before:-left-4 before:inset-y-4 before:w-0.5 before:rounded-full before:bg-rubric' : '')
      }
    >
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onOpen?.(result)}
          title="Deschide capitolul în cititor"
          className="rounded text-left text-[0.8rem] font-semibold uppercase tracking-[0.06em] text-rubric decoration-1 underline-offset-[3px] transition hover:underline"
        >
          {result.ref}
        </button>
        <div
          className={
            'flex items-center gap-0.5 transition-opacity ' +
            (saved || feedback ? '' : 'sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 [@media(hover:none)]:opacity-100')
          }
        >
          {feedback && (
            <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">{feedback}</span>
          )}
          <IconButton
            label={saved ? 'Scoate semnul de carte' : 'Salvează versetul (semn de carte)'}
            onClick={handleBookmark}
            active={saved}
          >
            <BookmarkIcon filled={saved} />
          </IconButton>
          {saved && (
            <IconButton
              label={'Alege colecția' + (bm.collection ? ` (acum: ${bm.collection})` : '')}
              onClick={() => setCollOpen((o) => !o)}
            >
              <FolderIcon />
            </IconButton>
          )}
          <IconButton label="Deschide în cititor" onClick={() => onOpen?.(result)}>
            <BookOpenIcon />
          </IconButton>
          <IconButton label="Copiază versetul" onClick={handleCopy}>
            <CopyIcon />
          </IconButton>
        </div>
      </div>

      <p
        className={
          'scripture text-[1.075rem] leading-[1.7] text-slate-800 dark:text-slate-200' +
          (hlBg ? ' rounded-md px-1.5 py-0.5 ' + hlBg : '')
        }
        {...textAttrs(translation, result.abbrev)}
      >
        {renderHighlighted(result.text, result.matches)}
      </p>

      {saved && collOpen && (
        <div className="mt-2">
          <CollectionPicker verseKey={k} refLabel={result.ref} onDone={() => setCollOpen(false)} />
        </div>
      )}

      {refs.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setRefsOpen((o) => !o)}
            aria-expanded={refsOpen}
            title="Versete înrudite (trimiteri)"
            className="-ml-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <ChevronIcon open={refsOpen} />
            Trimiteri ({refs.length})
          </button>
          {refsOpen && (
            <div className="mt-1 border-l-2 border-slate-200 pl-2 dark:border-slate-800">
              <CrossRefsList translation={translation} refs={refs} onGoTo={(pos) => onOpen?.(pos)} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

// memo: lista poate avea sute de carduri; fără memo, ORICE schimbare de stare din
// App (meniu, overlay, dark mode) le re-randa pe toate și bloca primele cadre ale
// animațiilor. Props-urile vin stabile din App (results memoizat, openReader
// useCallback, TRANSLATIONS constant la nivel de modul).
export default memo(VerseCard);

function ChevronIcon({ open }) {
  return (
    <svg
      width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className={'transition-transform ' + (open ? 'rotate-90' : '')}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function IconButton({ label, onClick, active = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      className={
        'rounded-md p-1.5 transition ' +
        (active
          ? 'text-rubric hover:bg-rubric-soft'
          : 'text-slate-400 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200')
      }
    >
      {children}
    </button>
  );
}

/**
 * Construiește fragmentele de text cu termenii găsiți în <mark>.
 * `matches` sunt offset-uri în textul original (norm() păstrează lungimea, deci 1:1).
 */
function renderHighlighted(text, matches) {
  if (!matches || matches.length === 0) return text;
  const parts = [];
  let last = 0;
  matches.forEach((m, i) => {
    if (m.start > last) parts.push(text.slice(last, m.start));
    parts.push(
      <mark
        key={i}
        className="rounded-sm bg-amber-200/80 px-[0.1em] text-slate-900 dark:bg-amber-300/25 dark:text-amber-50"
      >
        {text.slice(m.start, m.end)}
      </mark>
    );
    last = m.end;
  });
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function BookmarkIcon({ filled }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  );
}

function BookOpenIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
