// Câmpul de căutare + filtrele. Câmpul e elementul principal al paginii (mare,
// cu lupă); filtrele stau dedesubt, pe un singur rând discret.
export default function SearchBar({
  query,
  onQueryChange,
  onCommit,
  wholeWord,
  onWholeWordChange,
  exactPhrase,
  onExactPhraseChange,
  testament,
  onTestamentChange,
  book,
  onBookChange,
  chapters,
  onChaptersChange,
  chapterCount,
  bookList,
  inputRef,
}) {
  const bookSelected = book && book !== 'all';
  const VT = bookList.filter((b) => b.testament === 'VT');
  const NT = bookList.filter((b) => b.testament === 'NT');

  return (
    <div>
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
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onCommit()}
          onBlur={onCommit}
          placeholder="Caută cuvinte sau o referință — @ioan 3:16"
          aria-label="Caută în Biblie"
          aria-keyshortcuts="/"
          autoFocus
          spellCheck={false}
          className="w-full rounded-xl border border-slate-300 bg-paper py-3.5 pl-12 pr-12 font-serif text-lg text-slate-900 shadow-[0_1px_2px_rgb(31_28_24/0.04)] outline-none transition placeholder:font-sans placeholder:text-base placeholder:text-slate-400 hover:border-slate-400 focus:border-slate-500 focus:shadow-[0_0_0_4px_rgb(154_47_35/0.08)] focus-visible:outline-none dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-slate-500"
        />
        <kbd className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 px-1.5 font-sans text-xs text-slate-400 sm:block dark:border-slate-700 dark:text-slate-500">
          /
        </kbd>
      </div>

      {/* Filtrele: testament · carte · capitole · opțiuni */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="inline-flex items-center gap-0.5" role="group" aria-label="Filtru testament">
          {[
            { value: 'all', label: 'Toată Biblia', short: 'Toată Biblia' },
            { value: 'VT', label: 'Vechiul Testament', short: 'Vechiul T.' },
            { value: 'NT', label: 'Noul Testament', short: 'Noul T.' },
          ].map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => onTestamentChange(o.value)}
              aria-pressed={testament === o.value}
              className={
                'whitespace-nowrap rounded-full px-3 py-1 transition ' +
                (testament === o.value
                  ? 'bg-slate-900 text-slate-50 dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100')
              }
            >
              <span className="sm:hidden">{o.short}</span>
              <span className="hidden sm:inline">{o.label}</span>
            </button>
          ))}
        </div>

        <span className="hidden h-4 w-px bg-slate-300 sm:block dark:bg-slate-700" aria-hidden="true" />

        <select
          value={book}
          onChange={(e) => onBookChange(e.target.value)}
          aria-label="Cartea"
          className="cursor-pointer rounded-md border border-transparent bg-transparent py-1 pl-1.5 pr-1 text-slate-700 outline-none transition hover:border-slate-300 hover:bg-paper focus:border-slate-400 dark:text-slate-300 dark:hover:border-slate-700"
        >
          <option value="all">Toate cărțile</option>
          <optgroup label="Vechiul Testament">
            {VT.map((b) => (
              <option key={b.abbrev} value={b.abbrev}>
                {b.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Noul Testament">
            {NT.map((b) => (
              <option key={b.abbrev} value={b.abbrev}>
                {b.name}
              </option>
            ))}
          </optgroup>
        </select>

        {bookSelected && (
          <input
            type="text"
            value={chapters}
            onChange={(e) => onChaptersChange(e.target.value)}
            placeholder={`capitolele 1–${chapterCount}`}
            spellCheck={false}
            aria-label="Capitole"
            title="Ex: 1-3, 5, 8-10. Gol = toată cartea."
            className="w-40 rounded-md border border-slate-300 bg-paper px-2.5 py-1 text-slate-700 outline-none placeholder:text-slate-400 focus:border-slate-500 dark:border-slate-700 dark:text-slate-300 dark:placeholder:text-slate-500"
          />
        )}

        <div className="flex items-center gap-4 sm:ml-auto">
          <Toggle label="Cuvânt întreg" checked={wholeWord} onChange={onWholeWordChange} />
          <Toggle label="Frază exactă" checked={exactPhrase} onChange={onExactPhraseChange} />
        </div>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-1.5 text-slate-600 dark:text-slate-400">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-slate-300 accent-[var(--rubric)]"
      />
      <span>{label}</span>
    </label>
  );
}
