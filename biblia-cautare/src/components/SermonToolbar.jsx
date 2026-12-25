// The tools above the sermon sheet. They only send commands to the sheet
// (SermonPaper) and light up according to what it reports about the caret.

import { TOOL_ICONS } from '../lib/toolIcons.js';

export function Icon({ name, size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TOOL_ICONS[name]} />
    </svg>
  );
}

export function Tool({ label, icon, active = false, className = '', children, ...props }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      // Pressing a tool must not take the caret out of the text.
      onMouseDown={(e) => e.preventDefault()}
      className={
        'inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm transition disabled:cursor-default disabled:opacity-35 ' +
        (active
          ? 'bg-slate-200 text-rubric dark:bg-slate-800 '
          : 'text-slate-600 enabled:hover:bg-slate-200/70 enabled:hover:text-slate-900 dark:text-slate-300 dark:enabled:hover:bg-slate-800 dark:enabled:hover:text-slate-50 ') +
        className
      }
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

const Rule = () => <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />;

const STYLES = [
  ['p', 'Text', { type: 'p' }],
  ['h1', 'Titlu mare', { type: 'h', level: 1 }],
  ['h2', 'Titlu', { type: 'h', level: 2 }],
  ['h3', 'Subtitlu', { type: 'h', level: 3 }],
  ['quote', 'Citat', { type: 'quote' }],
];
const MARKS = [
  ['bold', 'Îngroșat (Ctrl+B)'],
  ['italic', 'Înclinat (Ctrl+I)'],
  ['underline', 'Subliniat (Ctrl+U)'],
  ['strike', 'Tăiat (Ctrl+Shift+X)'],
  ['mark', 'Evidențiat cu galben (Ctrl+Shift+H)'],
  ['red', 'Text roșu'],
  ['sup', 'Exponent (sus, mic)'],
];
const ALIGNS = [
  ['left', 'Aliniat la stânga'],
  ['center', 'Centrat'],
  ['right', 'Aliniat la dreapta'],
];

export default function SermonToolbar({ paper, state, onVerse, verseOpen, children }) {
  const { marks = {}, block = {} } = state;
  const run = (name, ...args) => () => paper.current?.[name](...args);
  const style = block.type === 'h' ? `h${block.level}` : block.type === 'quote' ? 'quote' : 'p';
  const heading = block.type === 'h';
  const item = block.type === 'li';
  return (
    <div role="toolbar" aria-label="Unelte de scris" className="sm-tools flex items-center gap-px overflow-x-auto border-b border-slate-200 bg-slate-50 px-2 py-1.5 sm:flex-wrap sm:overflow-visible sm:px-3 dark:border-slate-800 dark:bg-slate-950">
      <Tool icon="undo" label="Anulează (Ctrl+Z)" onClick={run('undo')} disabled={!state.undo} />
      <Tool icon="redo" label="Refă (Ctrl+Y)" onClick={run('redo')} disabled={!state.redo} />
      <Rule />
      <select
        value={style}
        onChange={(e) => run('block', STYLES.find(([id]) => id === e.target.value)[2])()}
        aria-label="Stilul rândului"
        title="Stilul rândului"
        className="h-8 w-24 shrink-0 rounded-md border border-slate-200 bg-transparent px-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      >
        {STYLES.filter(([id]) => id !== 'h1' || style === 'h1').map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <Rule />
      {MARKS.map(([id, label]) => (
        <Tool key={id} icon={id} label={label} onClick={run('toggle', id)} active={!!marks[id] || (id === 'bold' && heading)} disabled={id === 'bold' && heading} />
      ))}
      <Tool icon="clear" label="Scoate formatarea din selecție" onClick={run('clear')} />
      <Rule />
      <Tool icon="bullets" label="Listă cu puncte" onClick={run('block', { type: 'li', ordered: false })} active={item && !block.ordered} />
      <Tool icon="numbers" label="Listă numerotată" onClick={run('block', { type: 'li', ordered: true })} active={item && !!block.ordered} />
      <Tool icon="outdent" label="Mai la stânga (Shift+Tab)" onClick={run('indent', -1)} />
      <Tool icon="indent" label="Mai la dreapta (Tab)" onClick={run('indent', 1)} />
      <Rule />
      {ALIGNS.map(([id, label]) => (
        <Tool key={id} icon={id} label={label} onClick={run('align', id)} active={(block.align ?? 'left') === id} disabled={item || block.type === 'quote'} />
      ))}
      <Rule />
      <Tool icon="quote" label="Citat" onClick={run('block', { type: 'quote' })} active={block.type === 'quote'} />
      <Tool icon="rule" label="Separator (la prezentare începe un slide nou)" onClick={run('insertMarkdown', '---')} />
      <Tool icon="newPage" label="Începe o pagină nouă (Ctrl+Enter)" onClick={run('insertMarkdown', '\\newpage')} />
      <Tool label="Inserează un verset. Sau scrie @ioan 3:16 pe un rând și apasă Enter." onClick={onVerse} active={verseOpen} className="px-2.5 whitespace-nowrap">
        + Verset
      </Tool>
      {/* These stay together when the bar needs a second row. */}
      <div className="ml-auto flex shrink-0 items-center gap-px">{children}</div>
    </div>
  );
}
