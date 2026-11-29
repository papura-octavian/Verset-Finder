import { useEffect, useMemo, useRef, useState } from 'react';
import { describeMorph, dexEntries, lexEntry, lemmaOccurrences, searchDex, splitWords } from '../lib/lexicon.js';
import { TRANSLATIONS } from '../lib/translations.js';
import { bookName, getChapterVerses } from '../lib/reader.js';

const PAGE = 60;
const LANGS = [
  { id: 'all', label: 'Toate' },
  { id: 'greek', label: 'Greacă', hint: 'Noul Testament' },
  { id: 'hebrew', label: 'Ebraică', hint: 'Vechiul Testament (și aramaică)' },
];

/**
 * Pagina DEX: dicționarul tuturor cuvintelor din textul original (greacă,
 * ebraică, aramaică). Lista cu căutare sau, cu `entryKey`, pagina unui cuvânt.
 * Căutarea rămâne când deschizi un cuvânt și revii (componenta nu se demontează).
 */
export default function DexView({ entryKey, onOpenEntry, onOpenVerse }) {
  const [query, setQuery] = useState('');
  const [lang, setLang] = useState('all');
  const [names, setNames] = useState(false);

  if (entryKey) {
    return <DexEntry key={entryKey} entryKey={entryKey} onBack={() => onOpenEntry(null)} onOpenVerse={onOpenVerse} />;
  }
  return (
    <DexBrowse
      query={query}
      setQuery={setQuery}
      lang={lang}
      setLang={setLang}
      names={names}
      setNames={setNames}
      onOpenEntry={onOpenEntry}
    />
  );
}

function DexBrowse({ query, setQuery, lang, setLang, names, setNames, onOpenEntry }) {
  const total = useMemo(() => dexEntries().length, []);
  const results = useMemo(() => searchDex(query, { lang, names: names || !!query.trim() }), [query, lang, names]);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [results]);
  const inputRef = useRef(null);
  useEffect(() => inputRef.current?.focus(), []);
  const shown = results.slice(0, limit);

  return (
    <div>
      <div className="mb-8 border-b border-slate-200 pb-5 dark:border-slate-800">
        <h2 className="font-serif text-[1.85rem] font-semibold leading-tight tracking-tight text-slate-900 dark:text-slate-50">DEX</h2>
        <p className="mt-1.5 text-slate-500 dark:text-slate-400">
          Dicționarul cuvintelor din textul original: {total.toLocaleString('ro-RO')} de cuvinte grecești, ebraice și aramaice,
          cu sensul, formele și versetele în care apar.
        </p>
      </div>

      <div className="relative">
        <svg
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="dragoste, λόγος, אהב, agape, G26…"
          aria-label="Caută în DEX"
          spellCheck={false}
          dir="auto"
          className="w-full rounded-xl border border-slate-300 bg-paper py-3.5 pl-12 pr-4 font-serif text-lg text-slate-900 shadow-[0_1px_2px_rgb(31_28_24/0.04)] outline-none transition placeholder:font-sans placeholder:text-base placeholder:text-slate-400 hover:border-slate-400 focus:border-slate-500 focus:shadow-[0_0_0_4px_rgb(154_47_35/0.08)] focus-visible:outline-none dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="inline-flex items-center gap-0.5" role="group" aria-label="Limba">
          {LANGS.map((o) => (
            <button
              key={o.id}
              type="button"
              title={o.hint}
              onClick={() => setLang(o.id)}
              aria-pressed={lang === o.id}
              className={
                'whitespace-nowrap rounded-full px-3 py-1 transition ' +
                (lang === o.id
                  ? 'bg-slate-900 text-slate-50 dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100')
              }
            >
              {o.label}
            </button>
          ))}
        </div>
        {!query.trim() && (
          <label className="flex cursor-pointer select-none items-center gap-1.5 text-slate-600 sm:ml-auto dark:text-slate-400">
            <input
              type="checkbox"
              checked={names}
              onChange={(e) => setNames(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--rubric)]"
            />
            Arată și numele proprii
          </label>
        )}
      </div>

      <p className="mb-1 mt-8 text-sm text-slate-500 dark:text-slate-400">
        {query.trim()
          ? `${results.length.toLocaleString('ro-RO')} ${results.length === 1 ? 'cuvânt găsit' : 'cuvinte găsite'}`
          : `Cele mai folosite cuvinte · ${results.length.toLocaleString('ro-RO')}`}
      </p>

      {results.length === 0 ? (
        <p className="py-12 text-center text-slate-500 dark:text-slate-400">
          Niciun cuvânt pentru „{query}”. Încearcă sensul în română sau engleză, cuvântul original ori numărul Strong.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {shown.map((e) => (
            <li key={e.key}>
              <button
                type="button"
                onClick={() => onOpenEntry(e.key)}
                className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 py-3.5 text-left sm:grid-cols-[11rem_minmax(0,1fr)_auto]"
              >
                <span className="flex min-w-0 items-baseline gap-2 sm:block">
                  <span
                    lang={e.greek ? 'grc' : 'he'}
                    dir={e.greek ? undefined : 'rtl'}
                    className="font-serif text-[1.35rem] leading-tight text-slate-900 transition group-hover:text-rubric dark:text-slate-50"
                  >
                    {e.lemma}
                  </span>
                  <span className="truncate text-sm italic text-slate-500 sm:block dark:text-slate-400">{e.translit}</span>
                </span>
                <span className="col-start-1 row-start-2 min-w-0 sm:col-start-2 sm:row-start-1">
                  {e.ro ? (
                    <span className="text-slate-800 dark:text-slate-200">{e.ro}</span>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-300">
                      {e.en} <span className="text-xs text-slate-400 dark:text-slate-500">(engl.)</span>
                    </span>
                  )}
                </span>
                <span className="row-span-2 text-right text-xs tabular-nums text-slate-400 sm:row-span-1 dark:text-slate-500">
                  <span className="block text-sm text-slate-500 dark:text-slate-400">{e.count.toLocaleString('ro-RO')}×</span>
                  {e.key}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {results.length > shown.length && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE)}
            className="rounded-full border border-slate-300 bg-paper px-4 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-600"
          >
            Arată încă {Math.min(PAGE, results.length - shown.length)}
          </button>
        </div>
      )}
    </div>
  );
}

const OCC_PAGE = 25;
const stripPunct = (s) => s.replace(/[׃׀.,;·:!?’'“”«»()[\]—–-]+/gu, '');

/** Pagina unui cuvânt: sens, definiție, formele din text și toate aparițiile. */
function DexEntry({ entryKey, onBack, onOpenVerse }) {
  const e = lexEntry(entryKey);
  const greek = entryKey[0] === 'G';
  const original = TRANSLATIONS.original;
  const rccv = TRANSLATIONS.rccv;
  const occ = useMemo(() => lemmaOccurrences(entryKey), [entryKey]);

  // Formele din text: forma scrisă + analiza ei, cu numărul de apariții.
  const forms = useMemo(() => {
    const map = new Map();
    for (const o of occ) {
      const text = getChapterVerses(original, o.abbrev, o.chapter)?.[o.verse - 1] ?? '';
      const w = splitWords(text).find((s) => s.word === o.index);
      if (!w) continue;
      const form = stripPunct(w.text);
      const k = form + '|' + o.morph;
      const cur = map.get(k);
      if (cur) cur.count++;
      else map.set(k, { form, morph: o.morph, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [occ, original]);

  const [formsAll, setFormsAll] = useState(false);
  const [limit, setLimit] = useState(OCC_PAGE);

  if (!e) {
    return (
      <div>
        <BackLink onBack={onBack} />
        <p className="py-12 text-center text-slate-500 dark:text-slate-400">Cuvântul {entryKey} nu există în DEX.</p>
      </div>
    );
  }

  const langAttrs = { lang: greek ? 'grc' : 'he', dir: greek ? undefined : 'rtl' };
  const shownForms = formsAll ? forms : forms.slice(0, 8);

  return (
    <article>
      <BackLink onBack={onBack} />

      <header className="mt-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-rubric">
          {greek ? 'Greacă' : 'Ebraică / aramaică'} · {e.name ? 'nume propriu' : 'cuvânt'}
        </div>
        <h2 {...langAttrs} className="mt-2 font-serif text-5xl font-semibold leading-tight text-slate-900 dark:text-slate-50">
          {e.lemma}
        </h2>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
          <span className="text-lg italic">{e.translit}</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className="tabular-nums">{e.key}</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            apare de {occ.length.toLocaleString('ro-RO')} {occ.length === 1 ? 'dată' : 'ori'}
          </span>
        </div>
      </header>

      <section className="mt-6">
        <Label>{e.name ? 'Nume' : 'Sens'}</Label>
        <p className="font-serif text-2xl text-slate-900 dark:text-slate-50">{e.ro || e.en}</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {e.ro ? `engl. ${e.en}` : e.name ? 'numele în engleză' : 'sens în engleză (încă netradus)'}
        </p>
      </section>

      {e.expl && (
        <section className="mt-7">
          <Label>Explicație</Label>
          <p className="max-w-prose whitespace-pre-line text-[1.05rem] leading-relaxed text-slate-800 dark:text-slate-200">{e.expl}</p>
        </section>
      )}

      {e.def && (
        <section className="mt-7">
          <Label>Definiție (engleză)</Label>
          <p lang="en" className="whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
            {e.def}
          </p>
        </section>
      )}

      {forms.length > 0 && (
        <section className="mt-8">
          <Label>Forme în text</Label>
          <ul className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {shownForms.map((f) => (
              <li key={f.form + f.morph} className="grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)_auto] items-baseline gap-x-4 py-2">
                <span {...langAttrs} className="font-serif text-xl text-slate-900 dark:text-slate-50">
                  {f.form}
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-300">{describeMorph(entryKey, f.morph)}</span>
                <span className="text-sm tabular-nums text-slate-400 dark:text-slate-500">{f.count}×</span>
              </li>
            ))}
          </ul>
          {forms.length > 8 && (
            <button
              type="button"
              onClick={() => setFormsAll((v) => !v)}
              className="mt-2 text-sm text-slate-500 underline decoration-slate-300 underline-offset-[3px] transition hover:text-rubric dark:text-slate-400 dark:decoration-slate-700"
            >
              {formsAll ? 'Arată mai puține' : `Toate cele ${forms.length} forme`}
            </button>
          )}
        </section>
      )}

      <section className="mt-8">
        <Label>Unde apare · {occ.length.toLocaleString('ro-RO')}</Label>
        <ul className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {occ.slice(0, limit).map((o, i) => {
            const text = getChapterVerses(original, o.abbrev, o.chapter)?.[o.verse - 1] ?? '';
            const ro = getChapterVerses(rccv, o.abbrev, o.chapter)?.[o.verse - 1] ?? '';
            return (
              <li key={i} className="py-3.5">
                <button
                  type="button"
                  onClick={() => onOpenVerse({ abbrev: o.abbrev, chapter: o.chapter, verse: o.verse })}
                  title="Deschide în cititor"
                  className="text-[0.8rem] font-semibold uppercase tracking-[0.06em] text-rubric decoration-1 underline-offset-[3px] hover:underline"
                >
                  {bookName(rccv, o.abbrev)} {o.chapter}:{o.verse}
                </button>
                <p {...langAttrs} className="scripture mt-1 text-[1.05rem] leading-[1.7] text-slate-800 dark:text-slate-200">
                  {splitWords(text).map((s, k) =>
                    s.word === o.index ? (
                      <mark key={k} className="rounded-sm bg-rubric-soft px-[0.1em] text-rubric">
                        {s.text}
                      </mark>
                    ) : (
                      <span key={k}>{s.text}</span>
                    )
                  )}
                </p>
                {ro && <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{ro}</p>}
              </li>
            );
          })}
        </ul>
        {occ.length > limit && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => setLimit((l) => l + OCC_PAGE)}
              className="rounded-full border border-slate-300 bg-paper px-4 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-600"
            >
              Arată încă {Math.min(OCC_PAGE, occ.length - limit)}
            </button>
          </div>
        )}
      </section>

      <p className="mt-10 border-t border-slate-200 pt-3 text-xs leading-snug text-slate-400 dark:border-slate-800 dark:text-slate-500">
        Lexicon: STEPBible (CC BY 4.0) · morfologie: {greek ? 'Nestle 1904 (CC0)' : 'OSHB (CC BY 4.0)'} · sensurile în română sunt
        traduse din lexicon · versetele în română: RCCV.
      </p>
    </article>
  );
}

function BackLink({ onBack }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1 text-sm text-slate-500 transition hover:text-rubric dark:text-slate-400"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m15 18-6-6 6-6" />
      </svg>
      DEX
    </button>
  );
}

function Label({ children }) {
  return <div className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-rubric">{children}</div>;
}
