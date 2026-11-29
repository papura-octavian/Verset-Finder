import { useEffect } from 'react';
import { describeWord, lemmaCount, verseWords } from '../lib/lexicon.js';

/**
 * Panoul „ce înseamnă cuvântul" pentru textul Original: forma din text, lema
 * de dicționar, sensul (română, unde există, + engleză), prefixele ebraice,
 * analiza gramaticală și definiția din lexicon.
 * `word`: { abbrev, chapter, verse, index, text } — cuvântul apăsat în cititor.
 */
export default function WordPanel({ word, onClose, onOpenLemma = null }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const data = verseWords(word.abbrev, word.chapter, word.verse)?.[word.index];
  const d = data ? describeWord(data) : null;
  const e = d?.entry;
  const hebrew = d && !d.greek;
  const count = d?.key ? lemmaCount(d.key) : 0;

  return (
    <div
      role="dialog"
      aria-label={`Cuvântul ${word.text}`}
      className="fixed inset-x-0 bottom-0 z-[60] max-h-[70vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-paper px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 shadow-[0_-8px_30px_rgb(31_28_24/0.12)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[25rem] sm:rounded-2xl sm:pb-5 sm:shadow-[0_12px_40px_rgb(31_28_24/0.18)] dark:border-slate-800"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div
            lang={hebrew ? 'he' : 'grc'}
            dir={hebrew ? 'rtl' : undefined}
            className="font-serif text-[2rem] leading-tight text-slate-900 dark:text-slate-50"
          >
            {word.text.replace(/[׃.,;·:!?’'“”«»()[\]]+$/u, '')}
          </div>
          {e && (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-slate-500 dark:text-slate-400">
              <span lang={hebrew ? 'he' : 'grc'} className="font-serif text-base text-slate-700 dark:text-slate-200">
                {e.lemma}
              </span>
              <span className="italic">{e.translit}</span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="tabular-nums">{d.key}</span>
              {count > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>apare de {count.toLocaleString('ro-RO')} {count === 1 ? 'dată' : 'ori'}</span>
                </>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Închide"
          className="-mr-1 shrink-0 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      {!d ? (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Nu am date pentru acest cuvânt.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Sensul */}
          <Section label={e?.name ? 'Nume propriu' : 'Sens'}>
            {e ? (
              e.ro ? (
                <>
                  <p className="font-serif text-xl text-slate-900 dark:text-slate-50">{e.ro}</p>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">engl. {e.en}</p>
                </>
              ) : (
                <>
                  <p className="font-serif text-xl text-slate-900 dark:text-slate-50">{e.en}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {e.name ? 'numele în engleză' : 'sens în engleză (încă netradus)'}
                  </p>
                </>
              )
            ) : (
              <p className="text-slate-600 dark:text-slate-300">Cuvânt format doar din prefix și sufix (vezi mai jos).</p>
            )}
          </Section>

          {/* Explicația: fondul cuvântului (imaginea, de unde vine) */}
          {e?.expl && (
            <Section label="Explicație">
              <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-slate-700 dark:text-slate-200">{e.expl}</p>
            </Section>
          )}

          {/* Prefixele ebraice (ו „și", ה articol, ל „la"…) */}
          {d.prefixes.length > 0 && (
            <Section label={d.prefixes.length === 1 ? 'Prefix' : 'Prefixe'}>
              <ul className="space-y-0.5">
                {d.prefixes.map((p, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-slate-700 dark:text-slate-200">
                    <span lang="he" className="w-8 shrink-0 text-right font-serif text-lg">
                      {p.he}
                    </span>
                    <span>{p.ro}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* Forma gramaticală */}
          {d.grammar && (
            <Section label="Formă">
              <p className="text-[0.95rem] leading-relaxed text-slate-700 dark:text-slate-200">{d.grammar}</p>
              <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{d.lang}</p>
            </Section>
          )}

          {/* Definiția (engleză) */}
          {e?.def && (
            <details className="group">
              <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 marker:text-slate-400 dark:text-slate-400">
                Definiție (engleză)
              </summary>
              <p lang="en" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {e.def}
              </p>
            </details>
          )}

          {e && onOpenLemma && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLemma(d.key);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-sm font-medium text-slate-700 transition hover:border-rubric hover:text-rubric dark:border-slate-700 dark:text-slate-200"
            >
              Deschide în DEX: forme și toate aparițiile
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          )}

          <p className="border-t border-slate-200 pt-3 text-[11px] leading-snug text-slate-400 dark:border-slate-800 dark:text-slate-500">
            Lexicon: STEPBible (CC BY 4.0) · morfologie: {d.greek ? 'Nestle 1904 (CC0)' : 'OSHB (CC BY 4.0)'} · sensurile în română sunt traduse din lexicon.
          </p>
        </div>
      )}
    </div>
  );
}

function Section({ label, children }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-rubric">{label}</div>
      {children}
    </div>
  );
}
