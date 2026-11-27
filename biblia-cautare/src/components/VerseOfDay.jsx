import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/clipboard.js';

// Versetul zilei: centrat, ca un motto pe prima pagină a unei cărți.
export default function VerseOfDay({ verse, attribution }) {
  const [feedback, setFeedback] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!verse) {
    return (
      <p className="py-12 text-center text-slate-400 dark:text-slate-500">
        Scrie un cuvânt sau o frază pentru a căuta.
      </p>
    );
  }

  async function handleCopy() {
    const ok = await copyText(`${verse.ref} — „${verse.text}” (${attribution})`);
    setFeedback(ok ? 'Copiat' : 'Eroare');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback(''), 1800);
  }

  return (
    <figure className="mx-auto max-w-xl px-2 pb-6 pt-6 text-center sm:pt-12">
      <figcaption className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-rubric">Versetul zilei</figcaption>
      <blockquote dir="auto" className="scripture mt-5 text-[1.35rem] leading-[1.55] text-slate-800 sm:text-[1.6rem] dark:text-slate-100">
        „{verse.text}”
      </blockquote>
      <div className="mt-6 flex items-center justify-center gap-3 text-sm">
        <span className="h-px w-10 bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        <span className="font-medium tracking-wide text-slate-600 dark:text-slate-300">{verse.ref}</span>
        <button
          type="button"
          onClick={handleCopy}
          title="Copiază versetul"
          aria-label="Copiază versetul"
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>
        <span className="h-px w-10 bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
      </div>
      <p className="mt-2 h-4 text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
        {feedback}
      </p>
    </figure>
  );
}
