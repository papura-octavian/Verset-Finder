import { crossRefLabel } from '../lib/crossrefs.js';
import { getChapterVerses } from '../lib/reader.js';

/**
 * Lista de trimiteri a unui verset (din Cornilescu), grupate pe cuvântul din
 * verset la care stă semnul de trimitere; fiecare rând = referință + textul din
 * traducerea activă; click pe un rând deschide pasajul (onGoTo primește
 * { abbrev, chapter, verse }). Folosită și în bara de acțiuni din cititor, și
 * pe cardurile din căutare. `compact` = referința și textul pe același rând.
 */
export default function CrossRefsList({ translation, refs, onGoTo, compact = false }) {
  if (!refs.length) return null;
  return (
    <div className="space-y-0.5">
      {refs.map((r, i) => {
        const text = getChapterVerses(translation, r.abbrev, r.chapter)?.[r.verse - 1];
        const newGroup = i === 0 || refs[i - 1].group !== r.group;
        return (
          <div key={i}>
            {newGroup && r.word && (
              <p className={'px-2 text-xs text-slate-400 dark:text-slate-500' + (i ? ' pt-2' : '')}>
                la „<span className="font-medium text-slate-600 dark:text-slate-300">{r.word}</span>”
              </p>
            )}
            <button
              type="button"
              onClick={() => onGoTo?.({ abbrev: r.abbrev, chapter: r.chapter, verse: r.verse })}
              title="Deschide pasajul"
              className={
                'w-full rounded-lg px-2 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800 ' +
                (compact ? 'line-clamp-2 py-1 text-sm leading-snug' : 'block py-1.5')
              }
            >
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {crossRefLabel(translation, r)}
              </span>{' '}
              <span dir="auto" className={(compact ? '' : 'block line-clamp-2 text-start text-sm leading-snug ') + 'text-slate-500 dark:text-slate-400'}>
                {text ?? 'Indisponibil în această traducere.'}
              </span>
            </button>
          </div>
        );
      })}
      <p className="px-2 pt-1 text-[10px] text-slate-400 dark:text-slate-500">
        Trimiteri: Biblia Cornilescu
      </p>
    </div>
  );
}
