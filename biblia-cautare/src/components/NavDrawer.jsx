import { useEffect, useState } from 'react';
import { useScrollLock } from '../lib/useScrollLock.js';
import BackupPanel from './BackupPanel.jsx';

// Paginile aplicației (sertarul ☰). Iconițele sunt inline, în stilul celorlalte.
const PAGES = [
  { id: 'search', label: 'Caută', icon: SearchIcon, desc: 'Caută cuvinte sau referințe' },
  { id: 'read', label: 'Citește', icon: BookIcon, desc: 'Citește Biblia capitol cu capitol' },
  { id: 'dex', label: 'DEX', icon: DexIcon, desc: 'Dicționarul cuvintelor din original' },
  { id: 'saved', label: 'Salvate', icon: BookmarkIcon, desc: 'Semne de carte, evidențieri și note' },
  { id: 'people', label: 'Personaje', icon: PeopleIcon, desc: 'Genealogie și wiki pentru fiecare persoană' },
  { id: 'places', label: 'Locuri', icon: MapIcon, desc: 'Harta lumii biblice' },
  { id: 'timeline', label: 'Cronologie', icon: ClockIcon, desc: 'Evenimentele Bibliei pe ani' },
  { id: 'sermons', label: 'Predici', icon: PenIcon, desc: 'Scrie, organizează și prezintă predici' },
];

// Durata tranziției (ms) — ține-o sincronă cu clasele duration-* de mai jos.
const ANIM_MS = 300;

/**
 * Sertar de navigație din stânga (deschis de butonul ☰ din bara de sus).
 * Backdrop + Escape + click pe fundal îl închid; alegerea unei pagini navighează
 * și închide. Pe telefon ocupă ~80vw (max 320px), pe desktop aceeași lățime fixă.
 * Animat: panoul glisează din stânga, fundalul face fade; la închidere rulează
 * tranziția inversă și abia apoi se demontează.
 */
export default function NavDrawer({ open, view, onNavigate, onClose }) {
  // `render` ține componenta montată pe durata animației de ieșire;
  // `shown` comută clasele de tranziție (false = starea „în afara ecranului").
  const [render, setRender] = useState(open);
  const [shown, setShown] = useState(false);

  // Cât e montat (inclusiv pe durata animației de ieșire), pagina nu derulează.
  useScrollLock(render);

  useEffect(() => {
    if (open) {
      setRender(true);
      // Două cadre: întâi se pictează starea „închis", apoi pornește tranziția.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const t = setTimeout(() => setRender(false), ANIM_MS);
    return () => clearTimeout(t);
  }, [open]);

  // Închide cu Escape cât e deschis.
  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!render) return null;

  return (
    <div
      className={
        'fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm transition-opacity duration-300 ' +
        (shown ? 'opacity-100' : 'pointer-events-none opacity-0')
      }
      role="dialog"
      aria-modal="true"
      aria-label="Meniu de navigație"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <nav
        className={
          'flex h-full w-[80vw] max-w-80 flex-col gap-1 bg-paper p-3 shadow-2xl transition-transform duration-300 ease-out dark:bg-slate-900 ' +
          (shown ? 'translate-x-0' : '-translate-x-full')
        }
      >
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-sm font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Meniu
          </span>
          <button
            type="button"
            onClick={onClose}
            title="Închide meniul (Esc)"
            aria-label="Închide meniul"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <CloseIcon />
          </button>
        </div>

        {PAGES.map((p) => {
          const Icon = p.icon;
          const active = view === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onNavigate(p.id);
                onClose();
              }}
              aria-current={active ? 'page' : undefined}
              className={
                'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ' +
                (active
                  ? 'bg-slate-200/60 text-slate-900 before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-rubric dark:bg-slate-800/70 dark:text-slate-50 [&>svg]:text-rubric'
                  : 'text-slate-700 hover:bg-slate-200/40 dark:text-slate-300 dark:hover:bg-slate-800/60')
              }
            >
              <Icon />
              <span className="flex min-w-0 flex-col">
                <span className="font-serif text-[1.02rem] font-semibold">{p.label}</span>
                <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {p.desc}
                </span>
              </span>
            </button>
          );
        })}

        <div className="mt-auto border-t border-slate-200 px-1 pt-3 dark:border-slate-800">
          <BackupPanel compact />
        </div>
      </nav>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function DexIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5V5a2 2 0 0 1 2-2h14v18H6.5A2.5 2.5 0 0 1 4 18.5ZM8 15l2.5-7L13 15M8.8 12.8h3.4M16 8v7" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z" />
      <path d="M9 3v15M15 6v15" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
