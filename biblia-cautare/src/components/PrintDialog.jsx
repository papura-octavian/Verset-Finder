// Tipărirea unei predici (și „Salvează ca PDF") prin tiparul browserului.
// De ce nu o bibliotecă de PDF: browserul are deja fonturile sistemului (greacă
// politonică, ebraică cu vocale), scrie corect de la dreapta la stânga și
// paginează cu reguli CSS (titlurile nu rămân singure jos, versetele nu se rup).
//
// Cum funcționează: documentul de tipărit stă într-un portal `#print-root`,
// copil direct al <body>; la tipar, CSS-ul din index.css ascunde restul
// aplicației. Formatul paginii (@page: A4/A5) se injectează ca <style>.
//
// Pagina are margine 0: altfel browserul își pune în margini antetul lui
// (data + titlul documentului) și subsolul (adresa paginii). Marginile reale
// vin dintr-un tabel-cadru: <thead>/<tfoot> goale se repetă pe fiecare pagină
// și lasă spațiu sus/jos, iar celula din mijloc are spațiu stânga/dreapta.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FONTS, MAX_PT, MIN_PT, PAGES, SPACING, clampPt, pageBox, pageCss, setPagePrefs, usePagePrefs } from '../lib/pageSetup.js';
import { sermonTitle, updateSermon } from '../lib/sermons.js';
import { useScrollLock } from '../lib/useScrollLock.js';
import SermonPaper, { PrintDocument } from './SermonPaper.jsx';
import { Tool } from './SermonToolbar.jsx';

export default function PrintDialog({ sermon, onClose }) {
  useScrollLock();
  const prefs = usePagePrefs();
  const title = sermonTitle(sermon);

  // Formatul paginii, activ cât e deschis dialogul.
  useEffect(() => {
    const style = document.createElement('style');
    style.id = 'print-page-style';
    style.textContent = pageCss(prefs);
    document.head.appendChild(style);
    return () => style.remove();
  }, [prefs]);

  // Titlul documentului devine numele propus la „Salvează ca PDF".
  function print() {
    const prev = document.title;
    document.title = title;
    const restore = () => {
      document.title = prev;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        print();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, title]);

  const page = pageBox(prefs);
  const [shown, setShown] = useState({ page: 0, pages: 1 });
  const paper = useRef(null);
  const doc = <PrintDocument sermon={sermon} prefs={prefs} />;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/60 p-0 backdrop-blur-sm sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Tipărește predica"
      >
        <div
          className="flex w-full max-w-5xl flex-col overflow-y-auto bg-slate-50 shadow-2xl sm:rounded-2xl md:flex-row md:overflow-hidden dark:bg-slate-900"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Opțiuni */}
          <div className="flex shrink-0 flex-col gap-4 border-b md:overflow-y-auto border-slate-200 p-4 md:w-72 md:border-r md:border-b-0 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Tipărește</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Închide"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                ✕
              </button>
            </div>

            <PageSettings sermon={sermon} prefs={prefs} />

            <div className="mt-auto space-y-2 pt-2">
              <button
                type="button"
                onClick={print}
                className="w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
              >
                Tipărește / Salvează PDF
              </button>
              <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">
                Pentru fișier PDF alege „Salvează ca PDF” la imprimantă. Paginile ies ca pe foaia din editor.
              </p>
            </div>
          </div>

          {/* Previzualizare: aceeași foaie ca în editor, cu paginile ei. */}
          <div className="print-preview flex h-[75vh] min-w-0 flex-1 flex-col bg-slate-300/60 md:h-auto dark:bg-slate-950">
            <SermonPaper ref={paper} sermon={sermon} prefs={prefs} mode="sheet" zoom="fit" readOnly onState={setShown} />
            <div className="flex h-10 shrink-0 items-center justify-center gap-1 text-sm text-slate-600 dark:text-slate-300">
              <Tool icon="prev" label="Pagina anterioară" onClick={() => paper.current.turn(-1)} disabled={shown.page === 0} />
              <span className="tabular-nums">
                Pagina {shown.page + 1} din {shown.pages}
              </span>
              <Tool icon="next" label="Pagina următoare" onClick={() => paper.current.turn(1)} disabled={shown.page >= shown.pages - 1} />
            </div>
          </div>
        </div>
      </div>
      {createPortal(
        <div id="print-root">
          <table className="print-frame">
            <thead>
              <tr>
                <td style={{ height: `${page.top}mm` }} />
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td style={{ height: prefs.pageNumbers ? 0 : `${page.bottom}mm` }} />
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td style={{ paddingLeft: `${page.left}mm` }}>
                  {/* Lățimea exactă, ca pe foaia din editor: celulele de tabel se rotunjesc la pixel. */}
                  <div style={{ width: `${page.w - page.left - page.right}mm` }}>{doc}</div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>,
        document.body
      )}
    </>
  );
}

/** How the page looks: the same settings in the editor and in the print dialog. */
export function PageSettings({ sermon, prefs }) {
  const set = setPagePrefs;
  const step = 'rounded-md px-3 py-1 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 ';
  return (
    <>
      <Field label="Foaia">
        <Segmented value={prefs.page} onChange={(page) => set({ page })} options={Object.keys(PAGES).map((id) => [id, id])} />
        {prefs.page === 'A5' && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Jumătate de A4: intră în Biblie. Alege A5 și în fereastra de tipar (sau „2 pagini pe foaie”).
          </p>
        )}
      </Field>
      <Field label="Font">
        <Segmented value={prefs.font} onChange={(font) => set({ font })} options={Object.entries(FONTS).map(([id, f]) => [id, f.label])} />
      </Field>
      <Field label="Mărimea literei">
        <div className="flex items-center rounded-lg border border-slate-300 bg-paper p-0.5 dark:border-slate-700 dark:bg-slate-950">
          <button type="button" onClick={() => set({ pt: clampPt(prefs.pt - 1) })} disabled={prefs.pt <= MIN_PT} aria-label="Literă mai mică" className={step + 'text-xs'}>
            A−
          </button>
          <span className="flex-1 text-center text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100" aria-live="polite">
            {prefs.pt} pt
          </span>
          <button type="button" onClick={() => set({ pt: clampPt(prefs.pt + 1) })} disabled={prefs.pt >= MAX_PT} aria-label="Literă mai mare" className={step + 'text-base'}>
            A+
          </button>
        </div>
      </Field>
      <Field label="Spațiul dintre rânduri">
        <Segmented value={prefs.spacing} onChange={(spacing) => set({ spacing })} options={Object.entries(SPACING).map(([id, x]) => [id, x.label])} />
      </Field>
      <Field label="Rând sub titlu (opțional)">
        <input
          type="text"
          value={sermon.printNote || ''}
          onChange={(e) => updateSermon(sermon.id, { printNote: e.target.value })}
          placeholder="ex. Biserica Betel · 14 decembrie"
          className="w-full rounded-lg border border-slate-300 bg-paper px-2.5 py-1.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-300"
        />
      </Field>
      <div className="space-y-2">
        <Check checked={prefs.pageNumbers} onChange={(pageNumbers) => set({ pageNumbers })} label="Numerotarea paginilor" />
        <Check checked={prefs.justify} onChange={(justify) => set({ justify })} label="Text aliniat pe ambele margini" />
        <Check checked={prefs.notes} onChange={(notes) => set({ notes })} label="Margine lată pentru notițe" hint="Loc liber în dreapta, pentru scris de mână." />
      </div>
    </>
  );
}

function Check({ checked, onChange, label, hint }) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</div>
      {children}
    </div>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="flex rounded-lg border border-slate-300 bg-paper p-0.5 dark:border-slate-700 dark:bg-slate-950">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={
            'flex-1 rounded-md px-2 py-1 text-xs transition ' +
            (value === id
              ? 'bg-slate-900 font-semibold text-white dark:bg-slate-100 dark:text-slate-900'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')
          }
        >
          {label}
        </button>
      ))}
    </div>
  );
}
