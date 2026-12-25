import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Markdown from './Markdown.jsx';
import {
  useSermons,
  createSermon,
  updateSermon,
  flushSermon,
  deleteSermon,
  restoreSermon,
  duplicateSermon,
  reorderSermon,
  sermonMarkdown,
  sermonFileSlug,
  wordCount,
  speakingMinutes,
  sermonTitle,
} from '../lib/sermons.js';
import { isSeparator, outline } from '../lib/mdBlocks.js';
import { norm } from '../lib/search.js';
import { loadJSON, saveJSON } from '../lib/storage.js';
import { downloadDocx } from '../lib/exportDocx.js';
import PrintDialog, { PageSettings } from './PrintDialog.jsx';
import SermonPaper from './SermonPaper.jsx';
import SermonToolbar, { Icon, Tool } from './SermonToolbar.jsx';
import { usePagePrefs } from '../lib/pageSetup.js';
import { parseReference, referenceVerses, formatVerseList } from '../lib/reference.js';
import { useAnnotations, parseVerseKey, collectionNames, HIGHLIGHT_COLORS } from '../lib/annotations.js';
import { getChapterVerses, bookName } from '../lib/reader.js';
import { useScrollLock } from '../lib/useScrollLock.js';

// Sursele panoului „+ Verset": referință tastată sau direct din materialul
// personal (semne de carte, evidențieri, note) — fără să pleci din editor.
const PICK_TABS = [
  { id: 'ref', label: 'Referință' },
  { id: 'bookmarks', label: 'Salvate' },
  { id: 'highlights', label: 'Evidențieri' },
  { id: 'notes', label: 'Note' },
];

// Phones: one readable column to write in, the sheet one button away.
const NARROW = window.matchMedia('(max-width: 639px)');
const useNarrow = () =>
  useSyncExternalStore((fn) => {
    NARROW.addEventListener('change', fn);
    return () => NARROW.removeEventListener('change', fn);
  }, () => NARROW.matches);

/**
 * Pagina „Predici": în stânga documentele salvate (reordonabile), în dreapta
 * foaia pe care scrii (SermonPaper), cu uneltele deasupra. Pe telefon lista și
 * editorul sunt ecrane separate (înapoi cu ‹).
 */
export default function SermonsView({ translation }) {
  const { loaded, sermons } = useSermons();
  const [activeId, setActiveId] = useState(null);
  const active = sermons.find((s) => s.id === activeId) || null;

  // „+ Nouă" creează direct un document gol și îl deschide, cu titlul selectat
  // (scrii titlul, Enter, și ești în text). Fără șabloane.
  const [justCreated, setJustCreated] = useState(null);
  function handleCreate() {
    const s = createSermon('');
    setActiveId(s.id);
    setJustCreated(s.id);
  }

  // Căutare în predici (titlu și conținut, fără diacritice).
  const [filter, setFilter] = useState('');
  const shown = useMemo(() => {
    const tokens = norm(filter).trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return sermons;
    return sermons.filter((s) => {
      const hay = norm(s.title + '\n' + s.body);
      return tokens.every((t) => hay.includes(t));
    });
  }, [sermons, filter]);

  // Ultima predică ștearsă poate fi readusă câteva secunde („Anulează").
  const [deleted, setDeleted] = useState(null);
  useEffect(() => {
    if (!deleted) return undefined;
    const t = setTimeout(() => setDeleted(null), 8000);
    return () => clearTimeout(t);
  }, [deleted]);

  if (!loaded) {
    return <p className="py-12 text-center text-slate-400 dark:text-slate-500">Se încarcă predicile…</p>;
  }

  return (
    <div className={'flex flex-col sm:h-[calc(100dvh-3.6rem)] sm:min-h-[24rem] sm:flex-row ' + (active ? 'h-[calc(100dvh-7.1rem-env(safe-area-inset-bottom))]' : '')}>
      {/* Panoul cu documente — pe mobil dispare cât e deschis un document;
          pe desktop stă în stânga, cu derularea lui. */}
      <aside
        className={
          (active ? 'hidden sm:flex' : 'flex') +
          ' w-full shrink-0 flex-col gap-2 px-4 pt-6 pb-10 sm:w-60 sm:overflow-y-auto sm:border-r sm:border-slate-200 sm:px-3 sm:pt-4 lg:w-64 dark:sm:border-slate-800'
        }
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Predicile mele {sermons.length > 0 && `(${sermons.length})`}
          </h2>
          <button
            type="button"
            onClick={handleCreate}
            className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
          >
            + Nouă
          </button>
        </div>

        {sermons.length > 3 && (
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Caută în predici…"
            aria-label="Caută în predici"
            className="w-full rounded-lg border border-slate-200 bg-paper px-3 py-1.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-300"
          />
        )}

        {sermons.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-400 dark:border-slate-700 dark:text-slate-500">
            Nicio predică încă. Apasă „+ Nouă" ca să începi.
          </p>
        ) : shown.length === 0 ? (
          <p className="px-1 py-3 text-center text-sm text-slate-400 dark:text-slate-500">Nicio predică nu conține „{filter}”.</p>
        ) : (
          <ul className="space-y-0.5">
            {shown.map((s, i) => {
              const isActive = s.id === activeId;
              return (
                <li key={s.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveId(s.id)}
                    className={
                      'relative min-w-0 flex-1 rounded-lg px-3 py-2 text-left transition ' +
                      (isActive
                        ? 'bg-paper text-slate-900 shadow-[0_1px_3px_rgb(31_28_24/0.08)] ring-1 ring-slate-200 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-rubric dark:text-slate-50 dark:ring-slate-800'
                        : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100')
                    }
                  >
                    <span className="block truncate font-serif text-[0.95rem] font-semibold">{sermonTitle(s)}</span>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {fmtDate(s.updatedAt)}
                    </span>
                  </button>
                  <DeleteButton
                    title={sermonTitle(s)}
                    onDelete={() => {
                      setDeleted(deleteSermon(s.id));
                      if (isActive) setActiveId(null);
                    }}
                  />
                  {/* Reordonarea are sens doar pe lista completă, nu pe cea filtrată. */}
                  {!filter.trim() && (
                    <span className="flex flex-col">
                      <ArrowBtn label="Mută mai sus" disabled={i === 0} onClick={() => reorderSermon(s.id, -1)} up />
                      <ArrowBtn label="Mută mai jos" disabled={i === sermons.length - 1} onClick={() => reorderSermon(s.id, 1)} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      {/* Editorul / starea goală pe desktop. */}
      {active ? (
        <SermonEditor
          key={active.id}
          sermon={active}
          translation={translation}
          isNew={justCreated === active.id}
          onBack={() => setActiveId(null)}
          onDuplicate={() => {
            const copy = duplicateSermon(active.id);
            if (copy) setActiveId(copy.id);
          }}
          onDelete={() => {
            setDeleted(deleteSermon(active.id));
            setActiveId(null);
          }}
        />
      ) : (
        <div className="hidden flex-1 items-center justify-center bg-desk p-8 text-center text-slate-500 sm:flex dark:text-slate-400">
          Alege o predică din listă sau creează una nouă.
        </div>
      )}

      {deleted && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl sm:bottom-6 dark:bg-slate-100 dark:text-slate-900"
        >
          <span className="truncate">„{sermonTitle(deleted)}” a fost ștearsă.</span>
          <button
            type="button"
            onClick={() => {
              restoreSermon(deleted);
              setActiveId(deleted.id);
              setDeleted(null);
            }}
            className="shrink-0 font-semibold text-amber-300 hover:underline dark:text-amber-600"
          >
            Anulează
          </button>
        </div>
      )}
    </div>
  );
}

// Versetele găsite, grupate în intervale continue: [10, 13, 14] → [[10,10],[13,14]].
function contiguous(nums) {
  const out = [];
  for (const n of nums) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out;
}

const ZOOM_KEY = 'biblia:sermon-zoom';
const ZOOMS = [0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

function SermonEditor({ sermon, translation, isNew = false, onBack, onDelete, onDuplicate }) {
  const paper = useRef(null);
  const prefs = usePagePrefs();
  const narrow = useNarrow();
  const [state, setState] = useState({ page: 0, pages: 1 });
  // On a phone: writing, or a look at the sheet as it will print.
  const [lookSheet, setLookSheet] = useState(false);
  const sheet = !narrow || lookSheet;
  // The whole sheet at once, or its real size (when it is too small to read).
  const [zoom, setZoom] = useState(() => loadJSON(ZOOM_KEY, null) || (window.innerHeight < 760 ? 'real' : 'fit'));
  useEffect(() => saveJSON(ZOOM_KEY, zoom), [zoom]);
  // The next step from what is on screen now, also when that is "the whole sheet".
  const scale = state.scale ?? 1;
  const smaller = ZOOMS.findLast((z) => z < scale - 0.01);
  const larger = ZOOMS.find((z) => z > scale + 0.01);
  const [panel, setPanel] = useState(null); // 'page' | 'outline' | 'find' | 'export'
  const togglePanel = (id) => () => {
    setVersePick(false);
    setPanel((p) => (p === id ? null : id));
  };
  const [presenting, setPresenting] = useState(false);
  const [versePick, setVersePick] = useState(false);
  const [pickTab, setPickTab] = useState('ref');
  const [pickColl, setPickColl] = useState('all');
  const [verseQuery, setVerseQuery] = useState('');
  const [verseError, setVerseError] = useState('');
  const [printing, setPrinting] = useState(false);
  // Ctrl+P opens the print dialog of the sermon (not of the whole app), Ctrl+F
  // the search in it: the browser's own cannot turn the pages.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.querySelector('[aria-modal="true"]')) return;
      const k = e.key.toLowerCase();
      if (k !== 'p' && k !== 'f') return;
      e.preventDefault();
      if (k === 'p') setPrinting(true);
      else {
        setVersePick(false);
        setPanel('find');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Cuprinsul (titlurile) și cât durează predica rostită.
  const sections = useMemo(() => outline(sermon.body), [sermon.body]);
  const words = useMemo(() => wordCount(sermon.body), [sermon.body]);

  // Materialul personal pentru taburile din „+ Verset" (textul vine din
  // traducerea activă, ca în pagina Salvate).
  const ann = useAnnotations();
  const collections = useMemo(() => collectionNames(ann.bookmarks), [ann.bookmarks]);
  const savedRows = useMemo(() => {
    const row = (key) => {
      const { abbrev, chapter, verse } = parseVerseKey(key);
      return {
        key,
        order: (translation.books[abbrev]?.order ?? 999) * 1e6 + chapter * 1e3 + verse,
        ref: `${bookName(translation, abbrev)} ${chapter}:${verse}`,
        text: getChapterVerses(translation, abbrev, chapter)?.[verse - 1] ?? '',
      };
    };
    return {
      // Semne de carte și note: cele mai recente primele; evidențieri: ordine canonică.
      bookmarks: Object.entries(ann.bookmarks)
        .sort((a, b) => b[1].at - a[1].at)
        .map(([key, b]) => ({ ...row(key), collection: b.collection })),
      highlights: Object.entries(ann.highlights)
        .map(([key, color]) => ({ ...row(key), color }))
        .sort((a, b) => a.order - b.order),
      notes: Object.entries(ann.notes)
        .sort((a, b) => b[1].at - a[1].at)
        .map(([key, n]) => ({ ...row(key), noteText: n.text })),
    };
  }, [ann, translation]);

  // La părăsirea editorului, scrie pe disc orice salvare amânată.
  useEffect(() => () => flushSermon(sermon.id), [sermon.id]);

  // Markdown-ul (bloc-citat) pentru o referință, sau null dacă nu e validă.
  function verseMarkdown(query) {
    const ref = parseReference(query, translation);
    if (!ref || ref.error) return null;
    const verses = referenceVerses(translation, ref);
    if (!verses.length) return null;
    const name = verses[0].book;
    if (verses.length === 1) {
      return `> **${verses[0].ref}** — „${verses[0].text}” (${translation.attribution})\n\n`;
    }
    const label =
      ref.verseStart == null
        ? `${name} ${ref.chapter}`
        : `${name} ${ref.chapter}:${formatVerseList(contiguous(verses.map((v) => v.verse)))}`;
    return (
      `> **${label}** (${translation.attribution})\n` +
      verses.map((v) => `> ${v.verse}. ${v.text}`).join('\n') +
      '\n\n'
    );
  }

  // Inserează versetele unei referințe ca bloc-citat la poziția cursorului.
  function insertVerse() {
    const ref = parseReference(verseQuery, translation);
    if (!ref || ref.error) {
      setVerseError('Referință nevalidă. Ex: ioan 3:16, isaia 1:1-10, exod 14:10,13-14, psalmii 23');
      return;
    }
    const md = verseMarkdown(verseQuery);
    if (!md) {
      setVerseError('Capitolul sau versetul nu există în această carte.');
      return;
    }
    paper.current.insertMarkdown(md);
    setVerseQuery('');
    setVerseError('');
    setVersePick(false);
  }

  // Inserează un rând din taburile Salvate/Evidențieri/Note ca bloc-citat;
  // nota personală vine sub verset. Panoul rămâne deschis (poți adăuga mai multe).
  function insertSavedRow(r) {
    let md = `> **${r.ref}** — „${r.text}” (${translation.attribution})\n`;
    if (r.noteText) md += `>\n> *Notă:* ${r.noteText.replace(/\n/g, '\n> ')}\n`;
    md += '\n';
    paper.current.insertMarkdown(md);
  }

  // Descarcă documentul ca fișier .md (titlul devine numele fișierului).
  function downloadMd() {
    const blob = new Blob([sermonMarkdown(sermon)], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = sermonFileSlug(sermon.title) + '.md';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Lista activă din panoul „+ Verset" (cu filtrul de colecție pe Salvate).
  const pickList =
    pickTab === 'bookmarks' && pickColl !== 'all'
      ? savedRows.bookmarks.filter((r) => r.collection === pickColl)
      : savedRows[pickTab] ?? [];

  const ownTitle = sermon.body.trimStart().startsWith('# ');
  const popover = 'absolute top-full z-20 mt-1 rounded-xl border border-slate-200 bg-paper shadow-xl dark:border-slate-700 dark:bg-slate-900 ';

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-desk">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 sm:hidden dark:border-slate-800 dark:bg-slate-950">
        <Tool icon="prev" label="Înapoi la lista de predici" onClick={onBack} />
        <span className="min-w-0 flex-1 truncate font-serif text-base font-semibold">{sermonTitle(sermon)}</span>
        <Tool icon={lookSheet ? undefined : 'page'} label={lookSheet ? 'Înapoi la scris' : 'Vezi foaia'} onClick={() => setLookSheet((v) => !v)} active={lookSheet} className="px-2.5">
          {lookSheet ? 'Scrie' : 'Vezi foaia'}
        </Tool>
      </div>

      <div className="relative z-10 shrink-0">
        <SermonToolbar
          paper={paper}
          state={state}
          verseOpen={versePick}
          onVerse={() => {
            setPanel(null);
            setVersePick((v) => !v);
          }}
        >
          <Tool icon="outline" label="Cuprins (sari la un titlu)" onClick={togglePanel('outline')} active={panel === 'outline'} disabled={!sections.length} />
          <Tool icon="find" label="Caută și înlocuiește (Ctrl+F)" onClick={togglePanel('find')} active={panel === 'find'} />
          <Tool icon="page" label="Cum arată pagina: format, font, spațiere" onClick={togglePanel('page')} active={panel === 'page'} className="px-2.5">
            Pagina
          </Tool>
          <Tool icon="play" label="Mod prezentare (ecran întreg)" onClick={() => setPresenting(true)} />
          <Tool icon="print" label="Tipărește / salvează ca PDF (Ctrl+P)" onClick={() => setPrinting(true)} />
          <Tool icon="download" label="Exportă sau copiază predica" onClick={togglePanel('export')} active={panel === 'export'} />
          <DeleteButton title={sermonTitle(sermon)} onDelete={onDelete} />
        </SermonToolbar>

        {panel && panel !== 'find' && <div className="fixed inset-0 z-10" onClick={() => setPanel(null)} />}

        {panel === 'outline' && (
          <nav aria-label="Cuprinsul predicii" className={popover + 'right-2 max-h-[60vh] w-72 overflow-y-auto p-2 sm:right-4'}>
            {sections.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setPanel(null);
                  paper.current.jumpTo(i);
                }}
                className={
                  'block w-full truncate rounded-md px-2 py-1 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-slate-800 ' +
                  (s.level === 3 ? 'pl-6 text-slate-500 dark:text-slate-400' : 'font-semibold text-slate-900 dark:text-slate-100')
                }
              >
                {s.title}
              </button>
            ))}
          </nav>
        )}

        {panel === 'page' && (
          <div role="group" aria-label="Setările paginii" className={popover + 'right-2 flex max-h-[70vh] w-72 flex-col gap-3 overflow-y-auto p-4 sm:right-4'}>
            <PageSettings sermon={sermon} prefs={prefs} />
          </div>
        )}

        {panel === 'export' && (
          <div className={popover + 'right-2 w-52 p-1 sm:right-4'}>
            <ExportItem onClick={() => { downloadDocx(sermon); setPanel(null); }}>Word (.docx)</ExportItem>
            <ExportItem onClick={() => { setPrinting(true); setPanel(null); }}>PDF / tipar…</ExportItem>
            <ExportItem onClick={() => { downloadMd(); setPanel(null); }}>Fișier markdown (.md)</ExportItem>
            <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
            <ExportItem onClick={onDuplicate}>Fă o copie a predicii</ExportItem>
          </div>
        )}

        {panel === 'find' && <FindBar className={popover + 'right-2 p-2 sm:right-4'} paper={paper} found={state.found} onClose={() => setPanel(null)} />}

        {/* Alegerea versetului de inserat: după referință sau din materialul personal */}
        {versePick && (
        <div className={popover + 'inset-x-2 space-y-2 p-2 sm:right-auto sm:left-1/2 sm:w-[34rem] sm:max-w-[calc(100%-2rem)] sm:-translate-x-1/2'}>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Sursa versetului de inserat">
            {PICK_TABS.map((t) => {
              const n = t.id === 'ref' ? null : savedRows[t.id].length;
              const active = pickTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPickTab(t.id)}
                  className={
                    'rounded-full border px-2.5 py-1 text-xs transition ' +
                    (active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800')
                  }
                >
                  {t.label}
                  {n != null && ` (${n})`}
                </button>
              );
            })}
          </div>

          {pickTab === 'ref' ? (
            <>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={verseQuery}
                  onChange={(e) => {
                    setVerseQuery(e.target.value);
                    setVerseError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') insertVerse();
                    if (e.key === 'Escape') setVersePick(false);
                  }}
                  autoFocus
                  placeholder="ex: ioan 3:16 · isaia 1:1-10 · psalmii 23"
                  aria-label="Referința versetului de inserat"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-paper px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-300"
                />
                <button
                  type="button"
                  onClick={insertVerse}
                  className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
                >
                  Inserează
                </button>
              </div>
              {verseError && <p className="px-1 text-xs text-red-600 dark:text-red-400">{verseError}</p>}
            </>
          ) : (
            <>
              {pickTab === 'bookmarks' && collections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtru de colecții">
                  <button
                    type="button"
                    onClick={() => setPickColl('all')}
                    aria-pressed={pickColl === 'all'}
                    className={
                      'rounded-full border px-2 py-0.5 text-xs transition ' +
                      (pickColl === 'all'
                        ? 'border-slate-500 bg-slate-100 font-semibold text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800')
                    }
                  >
                    Toate
                  </button>
                  {collections.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPickColl(c)}
                      aria-pressed={pickColl === c}
                      className={
                        'rounded-full border px-2 py-0.5 text-xs transition ' +
                        (pickColl === c
                          ? 'border-slate-500 bg-slate-100 font-semibold text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100'
                          : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800')
                      }
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}

              {pickList.length === 0 ? (
                <p className="px-1 py-2 text-center text-xs text-slate-400 dark:text-slate-500">
                  {pickTab === 'bookmarks'
                    ? pickColl !== 'all'
                      ? 'Nicio salvare în această colecție.'
                      : 'Niciun verset salvat încă — folosește semnul de carte din căutare sau cititor.'
                    : pickTab === 'highlights'
                      ? 'Nicio evidențiere încă — atinge un verset în cititor și alege o culoare.'
                      : 'Nicio notă încă — atinge un verset în cititor și apasă „Notă".'}
                </p>
              ) : (
                <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                  {pickList.map((r) => (
                    <li key={r.key}>
                      <button
                        type="button"
                        onClick={() => insertSavedRow(r)}
                        title="Inserează în predică (la poziția cursorului)"
                        className="w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2">
                          {r.color && (
                            <span
                              className={
                                'h-2.5 w-2.5 shrink-0 rounded-full ' +
                                (HIGHLIGHT_COLORS.find((c) => c.id === r.color)?.dot ?? 'bg-slate-300')
                              }
                            />
                          )}
                          <span className="shrink-0 text-sm font-semibold text-slate-900 dark:text-slate-100">{r.ref}</span>
                          <span className="truncate text-xs text-slate-500 dark:text-slate-400">{r.text}</span>
                        </span>
                        {r.noteText && (
                          <span className="block truncate text-xs italic text-slate-400 dark:text-slate-500">
                            Notă: {r.noteText}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      </div>

      {/* An old document whose text starts with its own "# title" shows that one
          on the sheet; the name in the list is edited here. */}
      {ownTitle && (
        <label className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-4 py-1.5 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Numele din listă
          <input
            type="text"
            value={sermon.title}
            onChange={(e) => updateSermon(sermon.id, { title: e.target.value })}
            className="min-w-0 flex-1 bg-transparent font-serif text-slate-900 outline-none dark:text-slate-100"
          />
        </label>
      )}

      <SermonPaper
        ref={paper}
        sermon={sermon}
        prefs={prefs}
        mode={sheet ? 'sheet' : 'text'}
        zoom={narrow ? 'fit' : zoom}
        readOnly={narrow && lookSheet}
        autoFocus={isNew}
        verseMarkdown={verseMarkdown}
        onState={setState}
      />

      <div className="flex h-10 shrink-0 items-center justify-between gap-3 px-3 text-[0.8rem] text-slate-500 sm:px-4 dark:text-slate-400">
        <span className="min-w-0 flex-1 truncate" title={`Ultima modificare: ${fmtDate(sermon.updatedAt)}. Durata e estimată la ~130 de cuvinte pe minut.`}>
          <span className="hidden sm:inline">Salvat automat{words > 0 && ' · '}</span>
          {words > 0 && `${words.toLocaleString('ro-RO')} cuvinte · ~${speakingMinutes(words)} min de vorbit`}
        </span>
        {sheet && (
          <span className="flex shrink-0 items-center gap-1 text-slate-600 dark:text-slate-300">
            <Tool icon="prev" label="Pagina anterioară (Page Up)" onClick={() => paper.current.turn(-1)} disabled={state.page === 0} />
            <span className="tabular-nums">
              Pagina <b className="font-semibold text-slate-900 dark:text-slate-100">{state.page + 1}</b> din {state.pages}
            </span>
            <Tool icon="next" label="Pagina următoare (Page Down)" onClick={() => paper.current.turn(1)} disabled={state.page >= state.pages - 1} />
          </span>
        )}
        <span className="hidden min-w-0 flex-1 items-center justify-end gap-1 sm:flex">
          <span className="mr-1 truncate">
            {prefs.page} · {prefs.pt} pt
          </span>
          <Tool icon="fit" label="Vezi toată foaia" onClick={() => setZoom('fit')} active={zoom === 'fit'} />
          <Tool icon="zoomOut" label="Micșorează foaia" onClick={() => setZoom(smaller)} disabled={!smaller} />
          <Tool label="Mărimea reală a foii (100%)" onClick={() => setZoom(1)} className="w-12 tabular-nums">
            {Math.round(scale * 100)}%
          </Tool>
          <Tool icon="zoomIn" label="Mărește foaia" onClick={() => setZoom(larger)} disabled={!larger} />
        </span>
      </div>

      {presenting && <PresentationOverlay sermon={sermon} onClose={() => setPresenting(false)} />}
      {printing && <PrintDialog sermon={sermon} onClose={() => setPrinting(false)} />}
    </div>
  );
}

// Mărimile textului în prezentare (rem), alese cu A− / A+ și ținute minte.
const PRES_KEY = 'biblia:presentation';
const PRES_SIZES = [1.15, 1.35, 1.6, 2, 2.5, 3];

/**
 * Împarte predica în slide-uri: unul nou la fiecare titlu „##" (sau „#" după
 * începutul documentului), la fiecare separator „---" și la fiecare pagină nouă. Fără astfel de repere
 * rămâne un singur slide, care se derulează ca un text întreg.
 */
function splitSlides(body) {
  const slides = [];
  let cur = [];
  const flush = () => {
    if (cur.join('').trim()) slides.push(cur.join('\n'));
    cur = [];
  };
  for (const line of (body || '').split('\n')) {
    if (isSeparator(line)) {
      flush();
      continue;
    }
    if (/^#{1,2}\s/.test(line) && cur.join('').trim()) flush();
    cur.push(line);
  }
  flush();
  return slides.length ? slides : [''];
}

/**
 * Modul prezentare pe tot ecranul: slide-uri (← → / Spațiu / click), text mare
 * reglabil, cronometru și ecran complet; sau tot textul derulat, ca înainte.
 */
function PresentationOverlay({ sermon, onClose }) {
  useScrollLock();
  const slides = useMemo(() => splitSlides(sermon.body), [sermon.body]);
  const [mode, setMode] = useState(slides.length > 1 ? 'slides' : 'scroll');
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState(() => {
    const p = loadJSON(PRES_KEY, null);
    return p && Number.isInteger(p.size) ? Math.min(PRES_SIZES.length - 1, Math.max(0, p.size)) : 2;
  });
  useEffect(() => saveJSON(PRES_KEY, { size }), [size]);

  // Cronometrul predicii: pornește la deschidere; click pe el îl repornește.
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;

  const last = slides.length - 1;
  const go = (d) => setIndex((i) => Math.min(last, Math.max(0, i + d)));
  const scrollRef = useRef(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [index, mode]);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
  // La închidere iese și din ecranul complet.
  useEffect(() => () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') {
        // Prima apăsare iese din ecran complet (o face browserul), a doua închide.
        if (document.fullscreenElement) return;
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === '+' || e.key === '=') setSize((s) => Math.min(PRES_SIZES.length - 1, s + 1));
      else if (e.key === '-') setSize((s) => Math.max(0, s - 1));
      else if (e.key.toLowerCase() === 'f') toggleFullscreen();
      if (mode !== 'slides') return;
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        go(1);
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Home') setIndex(0);
      else if (e.key === 'End') setIndex(last);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, mode, last]);

  // Click în jumătatea dreaptă = înainte, în cea stângă = înapoi (ca la o telecomandă).
  function onSlideClick(e) {
    if (mode !== 'slides' || window.getSelection()?.toString()) return;
    const r = e.currentTarget.getBoundingClientRect();
    go(e.clientX - r.left > r.width / 3 ? 1 : -1);
  }

  const btn =
    'rounded-lg px-2.5 py-1.5 text-sm text-slate-600 transition hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-paper dark:bg-slate-950"
      role="dialog"
      aria-modal="true"
      aria-label={`Prezentare: ${sermonTitle(sermon)}`}
    >
      <div ref={scrollRef} onClick={onSlideClick} className={'flex-1 overflow-y-auto ' + (mode === 'slides' ? 'cursor-pointer select-text' : '')}>
        <div className="mx-auto flex min-h-full max-w-4xl flex-col px-6 py-10 sm:px-10">
          {/* Mărimea e pe container, ca titlurile (em) să scaleze odată cu ea.
              my-auto centrează slide-ul scurt; unul lung pornește de sus și se derulează. */}
          <div className={mode === 'slides' ? 'my-auto' : ''} style={{ fontSize: `${PRES_SIZES[size]}rem` }}>
            <Markdown
              text={mode === 'slides' ? slides[index] : sermon.body}
              className="font-serif leading-relaxed text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Bara de control: discretă până treci cu mouse-ul peste ea. */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white/90 px-3 py-2 opacity-60 transition hover:opacity-100 focus-within:opacity-100 dark:border-slate-800 dark:bg-slate-950/90"
        style={{ fontSize: '1rem' }}
      >
        <div className="flex items-center gap-1">
          {slides.length > 1 && (
            <>
              <button type="button" onClick={() => setMode('slides')} aria-pressed={mode === 'slides'} className={btn + (mode === 'slides' ? ' font-semibold text-slate-900 dark:text-white' : '')}>
                Slide-uri
              </button>
              <button type="button" onClick={() => setMode('scroll')} aria-pressed={mode === 'scroll'} className={btn + (mode === 'scroll' ? ' font-semibold text-slate-900 dark:text-white' : '')}>
                Tot textul
              </button>
            </>
          )}
        </div>

        {mode === 'slides' && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => go(-1)} disabled={index === 0} title="Înapoi (←)" aria-label="Slide-ul anterior" className={btn}>
              ‹
            </button>
            <span className="min-w-[4.5rem] text-center text-sm tabular-nums text-slate-500 dark:text-slate-400">
              {index + 1} / {slides.length}
            </span>
            <button type="button" onClick={() => go(1)} disabled={index === last} title="Înainte (→, Spațiu)" aria-label="Slide-ul următor" className={btn}>
              ›
            </button>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setStartedAt(Date.now());
              setNow(Date.now());
            }}
            title="Cronometru (click = de la zero)"
            className={btn + ' tabular-nums'}
          >
            ⏱ {clock}
          </button>
          <button type="button" onClick={() => setSize((s) => Math.max(0, s - 1))} disabled={size === 0} title="Text mai mic (−)" className={btn}>
            A−
          </button>
          <button type="button" onClick={() => setSize((s) => Math.min(PRES_SIZES.length - 1, s + 1))} disabled={size === PRES_SIZES.length - 1} title="Text mai mare (+)" className={btn}>
            A+
          </button>
          <button type="button" onClick={toggleFullscreen} title="Ecran complet (F)" aria-label="Ecran complet" className={btn}>
            <ExpandIcon />
          </button>
          <button type="button" onClick={onClose} title="Închide prezentarea (Esc)" aria-label="Închide prezentarea" className={btn}>
            <CloseIcon />
          </button>
        </div>
      </div>
    </div>
  );
}

function fmtDate(at) {
  return new Date(at).toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' }) +
    ', ' +
    new Date(at).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
}

/** Search in the sermon, with replace. */
function FindBar({ paper, found, onClose, className }) {
  const [query, setQuery] = useState('');
  const [text, setText] = useState('');
  useEffect(() => () => paper.current?.find(''), [paper]);
  const input =
    'h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-paper px-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-300';
  const count = found?.count ?? 0;
  return (
    <div role="search" className={className + ' w-[min(24rem,calc(100%-1rem))] space-y-1.5'} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="flex items-center gap-1">
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            paper.current.find(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            paper.current.findStep(e.shiftKey ? -1 : 1);
          }}
          placeholder="Caută în predică…"
          aria-label="Caută în predică"
          className={input}
        />
        <span className="w-14 text-center text-xs tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
          {query ? `${count ? found.now + 1 : 0} / ${count}` : ''}
        </span>
        <Tool icon="prev" label="Cel dinainte (Shift+Enter)" onClick={() => paper.current.findStep(-1)} disabled={!count} />
        <Tool icon="next" label="Următorul (Enter)" onClick={() => paper.current.findStep(1)} disabled={!count} />
        <Tool icon="close" label="Închide căutarea (Esc)" onClick={onClose} />
      </div>
      <div className="flex items-center gap-1">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Înlocuiește cu…" aria-label="Înlocuiește cu" className={input} />
        <Tool label="Înlocuiește-l pe acesta" onClick={() => paper.current.replace(text, false)} disabled={!count} className="px-2.5">
          Înlocuiește
        </Tool>
        <Tool label="Înlocuiește peste tot" onClick={() => paper.current.replace(text, true)} disabled={!count} className="px-2.5">
          Toate
        </Tool>
      </div>
    </div>
  );
}

/** Deletes on the second press; the first one only asks, for a few seconds. */
function DeleteButton({ title, onDelete }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Tool
      icon="trash"
      label={armed ? `Apasă din nou ca să ștergi „${title}”` : `Șterge „${title}”`}
      onClick={() => (armed ? onDelete() : setArmed(true))}
      className={armed ? 'bg-red-700! px-2 text-white!' : ''}
    >
      {armed && 'Șterge?'}
    </Tool>
  );
}

function ExportItem({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full rounded-md px-2.5 py-1.5 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {children}
    </button>
  );
}

function ArrowBtn({ label, onClick, disabled, up = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="rounded p-0.5 text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {up ? <path d="m18 15-6-6-6 6" /> : <path d="m6 9 6 6 6-6" />}
      </svg>
    </button>
  );
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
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
