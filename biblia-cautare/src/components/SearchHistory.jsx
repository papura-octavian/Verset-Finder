// Căutările recente: un rând discret de linkuri, nu „pastile".
export default function SearchHistory({ history, onSelect, onClear }) {
  if (!history || history.length === 0) return null;

  return (
    <div className="mt-5 flex flex-wrap items-baseline gap-x-1 gap-y-1 text-sm">
      <span className="mr-1.5 text-xs font-medium uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
        Recente
      </span>
      {history.map((term, i) => (
        <span key={term} className="inline-flex items-baseline">
          {i > 0 && <span className="mr-1 text-slate-300 dark:text-slate-700">·</span>}
          <button
            type="button"
            onClick={() => onSelect(term)}
            dir="auto"
            className="rounded px-1 text-slate-600 underline decoration-slate-300 decoration-1 underline-offset-[3px] transition hover:text-rubric hover:decoration-current dark:text-slate-300 dark:decoration-slate-700"
          >
            {term}
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="ml-2 text-xs text-slate-400 transition hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
      >
        Șterge
      </button>
    </div>
  );
}
