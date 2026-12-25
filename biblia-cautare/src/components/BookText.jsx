// How a verse is set in the open Bible: its paragraph, its small-print
// references, the red words of Jesus. The same model produces the HTML that
// gets measured (`chapterHtml`) and the React elements that get drawn
// (`VerseParagraph`), so the two can only break lines in the same places.

import { getBook } from '../lib/reader.js';
import { textLang } from '../lib/translations.js';
import { splitWords } from '../lib/lexicon.js';
import { getRefGroups } from '../lib/crossrefs.js';
import { redRanges } from '../lib/redLetter.js';
import { refLabels } from '../lib/refNotes.js';
import { glueSigns, signOf, signOffsets, verseParts } from '../lib/verseParts.js';
import { softHyphens } from '../lib/hyphenate.js';

const NBSP = '\u00A0';
const cache = new Map();

/** { number, parts, refs } of a verse; `refs` = [{ sign|null, labels }]. */
function verseModel(translation, abbrev, chapter, verse) {
  const key = `${translation.id}.${abbrev}.${chapter}.${verse}`;
  let model = cache.get(key);
  if (model) return model;
  const text = getBook(translation, abbrev).chapters[chapter - 1][verse - 1] ?? '';
  const groups = getRefGroups(abbrev, chapter, verse);
  // The signs belong to Romanian words; other texts only get the references.
  const signed = translation.id === 'rccv';
  const offsets = signed ? signOffsets(text, groups.map((g) => g.word)) : [];
  const parts = verseParts(
    text,
    redRanges(translation, abbrev, chapter, verse),
    offsets.map((at, i) => ({ at, sign: signOf(i) }))
  );
  const soft = textLang(translation, abbrev) === 'ro' ? softHyphens : (t) => t;
  model = {
    number: `${verse}.${NBSP}`,
    parts: glueSigns(parts.map((p) => (p.sign ? p : { ...p, text: soft(p.text) }))),
    refs: groups.map((g, i) => ({ sign: signed ? signOf(i) : null, labels: refLabels(g.targets, abbrev, translation.lang === 'en') })),
  };
  cache.set(key, model);
  return model;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const signHtml = (sign, cls) => `<span class="${cls}">${sign}</span>`;
const partHtml = (p) =>
  p.glued ? `<span class="bk-glue">${p.glued.map(partHtml).join('')}</span>` : p.sign ? signHtml(p.sign, 'bk-sign') : esc(p.text);

/** The markup of a whole chapter, only for measuring. */
export function chapterHtml(translation, abbrev, chapter) {
  const verses = getBook(translation, abbrev).chapters[chapter - 1];
  let html = `<div class="bk-chapter"><span class="bk-chnum">${chapter}</span>`;
  for (let v = 1; v <= verses.length; v++) {
    const m = verseModel(translation, abbrev, chapter, v);
    const body = m.parts.map(partHtml).join('');
    html += `<p class="bk-p${v === 1 ? ' bk-p-first' : ''}"><span class="bk-verse">${m.number}${body}</span></p>`;
    if (m.refs.length) {
      const refs = m.refs.map((g) =>
        g.labels
          .map((l, i) => {
            const sign = i === 0 && g.sign ? signHtml(g.sign, 'bk-ref-sign') : '';
            return `<span class="bk-ref">${sign}${l.label}</span>${l.tight ? '<wbr>' : ' '}`;
          })
          .join('')
      );
      html += `<p class="bk-refs" dir="ltr">${refs.join('')}</p>`;
    }
  }
  return html + '</div>';
}

/** One verse with its references, as drawn on the page. */
export function VerseParagraph({ translation, abbrev, chapter, verse, className, onClick, marks, word, onWord, onFollow }) {
  const m = verseModel(translation, abbrev, chapter, verse);
  return (
    <>
      <p className={'bk-p' + (verse === 1 ? ' bk-p-first' : '')}>
        <span data-verse={`${chapter}:${verse}`} onClick={onClick} className={`bk-verse ${className}`}>
          {marks}
          {m.number}
          {translation.id === 'original' ? (
            <OriginalWords text={m.parts.map((p) => p.text).join('')} at={{ abbrev, chapter, verse }} word={word} onWord={onWord} />
          ) : (
            m.parts.map((p, i) => <Part key={i} part={p} />)
          )}
        </span>
      </p>
      {m.refs.length > 0 && (
        <p className="bk-refs" dir="ltr">
          {m.refs.map((g, i) => (
            <RefGroup key={i} group={g} onFollow={(to) => onFollow({ abbrev, chapter, verse }, to)} />
          ))}
        </p>
      )}
    </>
  );
}

function Part({ part }) {
  if (part.glued) {
    return (
      <span className="bk-glue">
        {part.glued.map((p, i) => (
          <Part key={i} part={p} />
        ))}
      </span>
    );
  }
  // Only the words are red; the reference signs stay black, as in print.
  if (part.sign) return <span className="bk-sign">{part.sign}</span>;
  return part.red ? <span className="text-jesus">{part.text}</span> : part.text;
}

/** The words of Jesus in red, without signs (used by the side-by-side view). */
export function RedLetterText({ translation, abbrev, chapter, verse, text }) {
  return verseParts(text, redRanges(translation, abbrev, chapter, verse)).map((p, i) => <Part key={i} part={p} />);
}

function RefGroup({ group, onFollow }) {
  return group.labels.map((l, i) => (
    <span key={i}>
      <span className="bk-ref" onClick={() => onFollow(l.to)} title="Deschide trimiterea">
        {i === 0 && group.sign && <span className="bk-ref-sign">{group.sign}</span>}
        {l.label}
      </span>
      {l.tight ? <wbr /> : ' '}
    </span>
  ));
}

/** Greek or Hebrew: every word opens the panel with its meaning. */
function OriginalWords({ text, at, word, onWord }) {
  const active = word && word.abbrev === at.abbrev && word.chapter === at.chapter && word.verse === at.verse ? word.index : -1;
  return splitWords(text).map((s, i) =>
    s.word == null ? (
      s.text
    ) : (
      <span
        key={i}
        onClick={(e) => {
          e.stopPropagation();
          onWord({ ...at, index: s.word, text: s.text });
        }}
        className={
          'cursor-pointer rounded-sm transition-colors hover:bg-rubric-soft hover:text-rubric ' +
          (active === s.word ? 'bg-rubric-soft text-rubric' : '')
        }
      >
        {s.text}
      </span>
    )
  );
}
