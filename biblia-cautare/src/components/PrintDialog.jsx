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

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseBlocks } from '../lib/mdBlocks.js';
import { sermonTitle, updateSermon } from '../lib/sermons.js';
import { loadJSON, saveJSON } from '../lib/storage.js';
import { useScrollLock } from '../lib/useScrollLock.js';

const PREFS_KEY = 'biblia:print';

// Mărimea literei (pt), aleasă cu A− / A+.
const MIN_PT = 10;
const MAX_PT = 24;
const DEFAULT_PT = 14;
// Preferințele vechi țineau o mărime cu nume (normal / large / xlarge).
const OLD_SIZES = { normal: 12, large: 14, xlarge: 16 };

// Dimensiunile paginii și marginile (mm): sus, dreapta, jos, stânga.
const PAGES = {
  A4: { label: 'A4', w: 210, margins: [18, 20, 20, 22], notes: 68 },
  A5: { label: 'A5 (foaie A4 îndoită)', w: 148, margins: [13, 13, 15, 15], notes: 46 },
};

// Greaca și ebraica au fonturi proprii (vezi @font-face „Print…" în index.css):
// Georgia, de exemplu, n-are greaca politonică și pune accentele alături.
const FONTS = {
  serif: { label: 'Cu serife', stack: "Literata, PrintGreekSerif, PrintHebrew, Georgia, Cambria, 'Times New Roman', 'Noto Serif', serif" },
  sans: { label: 'Fără serife', stack: "PrintGreekSans, PrintHebrew, 'Segoe UI', Roboto, 'Noto Sans', Arial, sans-serif" },
};

const DEFAULT_PREFS = { pt: DEFAULT_PT, page: 'A4', font: 'serif', notes: false, pageNumbers: true };

const clampPt = (n) => Math.min(MAX_PT, Math.max(MIN_PT, Math.round(n)));

function loadPrefs() {
  const p = loadJSON(PREFS_KEY, null) || {};
  return {
    pt: Number.isFinite(p.pt) ? clampPt(p.pt) : OLD_SIZES[p.size] ?? DEFAULT_PREFS.pt,
    page: PAGES[p.page] ? p.page : DEFAULT_PREFS.page,
    font: FONTS[p.font] ? p.font : DEFAULT_PREFS.font,
    notes: typeof p.notes === 'boolean' ? p.notes : DEFAULT_PREFS.notes,
    pageNumbers: typeof p.pageNumbers === 'boolean' ? p.pageNumbers : DEFAULT_PREFS.pageNumbers,
  };
}

function pageMargins(prefs) {
  const page = PAGES[prefs.page];
  const [t, r, b, l] = page.margins;
  return [t, prefs.notes ? page.notes : r, b, l];
}

// @page: doar formatul; marginile le face cadrul (vezi sus).
// Cu numerotare, doar marginea de JOS e a paginii (acolo stă „1 / 3");
// sus rămâne 0, deci antetul browserului (data + titlul) tot nu are loc.
function pageCss(prefs) {
  if (!prefs.pageNumbers) return `@page { size: ${prefs.page}; margin: 0; }`;
  const b = PAGES[prefs.page].margins[2];
  return `@page {
  size: ${prefs.page};
  margin: 0 0 ${b}mm 0;
  @bottom-center { content: counter(page) " / " counter(pages); font-family: ${FONTS[prefs.font].stack}; font-size: 8.5pt; color: #555; vertical-align: top; padding-top: 4mm; }
}`;
}

export default function PrintDialog({ sermon, onClose }) {
  useScrollLock();
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => saveJSON(PREFS_KEY, prefs), [prefs]);
  const set = (patch) => setPrefs((p) => ({ ...p, ...patch }));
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

  // Previzualizarea: „foaia" la mărimea reală (mm), micșorată cât să încapă.
  const page = PAGES[prefs.page];
  const [t, r, b, l] = pageMargins(prefs);
  const frameRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;
    const pageWidthPx = (page.w * 96) / 25.4;
    const update = () => setZoom(Math.min(1, (el.clientWidth - 24) / pageWidthPx));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page.w]);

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

            <Field label="Mărimea literei">
              <div className="flex items-center rounded-lg border border-slate-300 bg-paper p-0.5 dark:border-slate-700 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => set({ pt: clampPt(prefs.pt - 1) })}
                  disabled={prefs.pt <= MIN_PT}
                  aria-label="Literă mai mică"
                  className="rounded-md px-3 py-1 text-xs text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  A−
                </button>
                <span className="flex-1 text-center text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100" aria-live="polite">
                  {prefs.pt} pt
                </span>
                <button
                  type="button"
                  onClick={() => set({ pt: clampPt(prefs.pt + 1) })}
                  disabled={prefs.pt >= MAX_PT}
                  aria-label="Literă mai mare"
                  className="rounded-md px-3 py-1 text-base text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  A+
                </button>
              </div>
            </Field>
            <Field label="Font">
              <Segmented value={prefs.font} onChange={(font) => set({ font })} options={Object.entries(FONTS).map(([id, f]) => [id, f.label])} />
            </Field>
            <Field label="Pagina">
              <Segmented value={prefs.page} onChange={(p) => set({ page: p })} options={Object.entries(PAGES).map(([id, p]) => [id, id])} />
              {prefs.page === 'A5' && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Jumătate de A4: intră în Biblie. Alege A5 și în fereastra de tipar (sau „2 pagini pe foaie”).
                </p>
              )}
            </Field>

            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input type="checkbox" className="mt-0.5" checked={prefs.notes} onChange={(e) => set({ notes: e.target.checked })} />
              <span>
                Margine lată pentru notițe
                <span className="block text-xs text-slate-500 dark:text-slate-400">Loc liber în dreapta, pentru scris de mână.</span>
              </span>
            </label>

            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input type="checkbox" className="mt-0.5" checked={prefs.pageNumbers} onChange={(e) => set({ pageNumbers: e.target.checked })} />
              <span>
                Numerotare pagini
                <span className="block text-xs text-slate-500 dark:text-slate-400">„1 / 3” jos, la mijlocul fiecărei pagini.</span>
              </span>
            </label>

            <Field label="Sub titlu (opțional)">
              <input
                type="text"
                value={sermon.printNote || ''}
                onChange={(e) => updateSermon(sermon.id, { printNote: e.target.value })}
                placeholder="ex. Biserica Betel · 14 decembrie"
                className="w-full rounded-lg border border-slate-300 bg-paper px-2.5 py-1.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-300"
              />
            </Field>

            <div className="mt-auto space-y-2 pt-2">
              <button
                type="button"
                onClick={print}
                className="w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
              >
                Tipărește / Salvează PDF
              </button>
              <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">
                Pentru fișier PDF alege „Salvează ca PDF” la imprimantă. Paginarea exactă o vezi în fereastra de tipar.
              </p>
            </div>
          </div>

          {/* Previzualizare: foaia albă, fără paginare */}
          <div ref={frameRef} className="flex-1 bg-slate-300/60 p-3 md:min-h-0 md:overflow-y-auto dark:bg-slate-950">
            <div
              className="mx-auto bg-white shadow-lg"
              style={{
                zoom,
                width: `${page.w}mm`,
                minHeight: `${page.w * Math.SQRT2}mm`,
                padding: `${t}mm ${r}mm ${b}mm ${l}mm`,
              }}
            >
              {doc}
            </div>
          </div>
        </div>
      </div>
      {createPortal(
        <div id="print-root">
          <table className="print-frame">
            <thead>
              <tr>
                <td style={{ height: `${t}mm` }} />
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td style={{ height: prefs.pageNumbers ? 0 : `${b}mm` }} />
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td style={{ padding: `0 ${r}mm 0 ${l}mm` }}>{doc}</td>
              </tr>
            </tbody>
          </table>
        </div>,
        document.body
      )}
    </>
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

/** Documentul tipărit (același în previzualizare și pe hârtie). */
export function PrintDocument({ sermon, prefs }) {
  const size = prefs.pt ?? DEFAULT_PT;
  const blocks = parseBlocks(sermon.body);
  // Titlul predicii: dacă textul începe deja cu un „# Titlu", nu-l repetăm.
  const ownH1 = blocks[0]?.type === 'h' && blocks[0].level === 1;
  return (
    <article className="print-doc" lang="ro" style={{ fontFamily: FONTS[prefs.font].stack, fontSize: `${size}pt` }}>
      {!ownH1 && <h1>{sermonTitle(sermon)}</h1>}
      {ownH1 && <h1>{runs(blocks[0].inlines)}</h1>}
      {sermon.printNote?.trim() && <p className="print-sub">{sermon.printNote.trim()}</p>}
      {(ownH1 ? blocks.slice(1) : blocks).map((b, key) => {
        if (b.type === 'h') {
          const Tag = `h${b.level}`;
          return <Tag key={key}>{runs(b.inlines)}</Tag>;
        }
        if (b.type === 'quote') {
          return (
            <blockquote key={key}>
              {b.paras.map((q, qi) => (
                <p key={qi}>{runs(q)}</p>
              ))}
            </blockquote>
          );
        }
        if (b.type === 'list') {
          return (
            <ul key={key}>
              {b.items.map((it, ii) => (
                <li key={ii} style={{ marginLeft: `${it.level * 1.4}em` }}>
                  <span className="print-marker">{it.ordered ? `${it.num}.` : it.level % 2 ? '◦' : '•'}</span>
                  <span>{runs(it.inlines)}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (b.type === 'hr') return <hr key={key} />;
        return <p key={key}>{runs(b.inlines)}</p>;
      })}
    </article>
  );
}

// Textul ebraic dintr-un rând (versete din Original) e izolat ca RTL, ca
// punctuația din jur (ghilimele, paranteze) să nu-i strice ordinea.
const HEBREW_RUN = /([\u0590-\u05FF](?:[\u0590-\u05FF\s]*[\u0590-\u05FF])?)/;

function withHebrew(text, key) {
  if (!HEBREW_RUN.test(text)) return text;
  return text.split(HEBREW_RUN).map((part, i) =>
    i % 2 ? (
      <bdi key={`${key}-${i}`} lang="he" dir="rtl">
        {part}
      </bdi>
    ) : (
      part
    )
  );
}

function runs(inlines) {
  return inlines.map((r, k) =>
    r.br ? (
      <br key={k} />
    ) : r.bold && r.italic ? (
      <strong key={k}>
        <em>{withHebrew(r.text, k)}</em>
      </strong>
    ) : r.bold ? (
      <strong key={k}>{withHebrew(r.text, k)}</strong>
    ) : r.italic ? (
      <em key={k}>{withHebrew(r.text, k)}</em>
    ) : (
      <span key={k}>{withHebrew(r.text, k)}</span>
    )
  );
}
