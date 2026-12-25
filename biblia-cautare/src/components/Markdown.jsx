// Mini-renderer de markdown pentru predici — fără dependențe, fără HTML injectat
// (construiește direct elemente React, deci nu există risc de injecție).
// Gramatica (parsarea) stă în lib/mdBlocks.js, comună cu exportul .docx și cu tiparul —
// aici doar maparea AST → elemente React.
// Titlurile au mărimi relative (em), ca totul să scaleze cu font-size-ul
// containerului (previzualizare normală vs. modul prezentare).

import { parseBlocks } from '../lib/mdBlocks.js';

export default function Markdown({ text, className = '' }) {
  return <div className={className}>{renderBlocks(text || '')}</div>;
}

const H_CLS = {
  1: 'mt-6 mb-3 text-[1.6em] font-bold leading-tight first:mt-0',
  2: 'mt-5 mb-2 text-[1.35em] font-bold leading-tight first:mt-0',
  3: 'mt-4 mb-2 text-[1.15em] font-semibold leading-tight first:mt-0',
};

function renderBlocks(text) {
  return parseBlocks(text).map((b, key) => {
    if (b.type === 'h') {
      const Tag = `h${b.level}`;
      return (
        <Tag key={key} className={H_CLS[b.level]} style={{ textAlign: b.align }}>
          {runs(b.inlines)}
        </Tag>
      );
    }

    if (b.type === 'quote') {
      return (
        <blockquote
          key={key}
          className="my-4 space-y-1 border-l-2 border-rubric py-0.5 pl-4"
        >
          {b.paras.map((q, qi) => (
            <p key={qi} className="leading-relaxed">
              {runs(q)}
            </p>
          ))}
        </blockquote>
      );
    }

    if (b.type === 'list') {
      // Marcajul e cel scris de utilizator (numărul tastat), ca sub-punctele
      // indentate să arate exact ca în editor.
      return (
        <ul key={key} className="my-2 space-y-1">
          {b.items.map((it, ii) => (
            <li key={ii} className="flex gap-2 leading-relaxed" style={{ paddingLeft: `${0.4 + it.level * 1.4}em` }}>
              <span className="w-[1.4em] shrink-0 text-right text-slate-400 tabular-nums dark:text-slate-500">
                {it.ordered ? `${it.num}.` : it.level % 2 ? '◦' : '•'}
              </span>
              <span className="min-w-0">{runs(it.inlines)}</span>
            </li>
          ))}
        </ul>
      );
    }

    if (b.type === 'hr') {
      return <hr key={key} className="my-6 border-slate-200 dark:border-slate-700" />;
    }

    // A page break only matters on paper.
    if (b.type === 'page') return null;

    return (
      <p key={key} className="my-2 min-h-[1.6em] whitespace-pre-wrap leading-relaxed" style={{ textAlign: b.align }}>
        {runs(b.inlines)}
      </p>
    );
  });
}

const WRAP = [
  ['sup', (c) => <sup>{c}</sup>],
  ['italic', (c) => <em>{c}</em>],
  ['bold', (c) => <strong>{c}</strong>],
  ['strike', (c) => <s>{c}</s>],
  ['underline', (c) => <u className="underline-offset-4">{c}</u>],
  ['mark', (c) => <mark className="bg-[var(--marker)] text-inherit">{c}</mark>],
  ['red', (c) => <span className="text-jesus">{c}</span>],
];

function runs(inlines) {
  return inlines.map((r, k) => (r.br ? <br key={k} /> : <span key={k}>{WRAP.reduce((c, [mark, wrap]) => (r[mark] ? wrap(c) : c), r.text)}</span>));
}
