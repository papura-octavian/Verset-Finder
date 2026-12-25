import { useEffect, useState } from 'react';
import { AUTH_AVAILABLE, deleteAccount, signInWithGoogle, signOut, syncNow, useAccount } from '../lib/sync.js';

/**
 * Butonul de cont din antet + meniul lui: conectare cu Google, starea
 * sincronizării, deconectare și ștergerea contului.
 */
export default function AccountMenu() {
  const acc = useAccount();
  const [open, setOpen] = useState(false);
  // null | 'signout' | 'delete' — confirmările din meniu.
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!open) {
      setConfirm(null);
      setMsg('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Relativ: „acum", „acum 3 min", „acum 2 h".
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [open]);

  const user = acc.user;
  const dot =
    acc.state === 'syncing'
      ? 'bg-sky-500 animate-pulse'
      : acc.state === 'error'
        ? 'bg-rubric'
        : acc.state === 'offline'
          ? 'bg-amber-500'
          : null;

  async function run(fn) {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      setOpen(false);
    } catch (e) {
      setMsg(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={user ? `Contul tău (${user.email})` : 'Contul tău'}
        aria-label={user ? `Contul tău: ${user.name}` : 'Conectează-te'}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
      >
        {user ? <Avatar user={user} size="h-7 w-7" /> : <PersonIcon />}
        {user && dot && (
          <span className={'absolute bottom-1 right-1 h-2.5 w-2.5 rounded-full ring-2 ring-slate-50 dark:ring-slate-950 ' + dot} />
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Contul tău"
            className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-paper p-4 text-left shadow-[0_12px_40px_rgb(31_28_24/0.18)] dark:border-slate-800"
          >
            {!AUTH_AVAILABLE ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Contul merge doar pe <strong>versetfinder.study</strong>, nu în fișierul deschis local. Datele tale rămân în
                acest browser.
              </p>
            ) : !acc.ready ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Se încarcă…</p>
            ) : !user ? (
              <SignedOut error={acc.error} />
            ) : confirm === 'signout' ? (
              <div>
                <p className="font-serif text-lg font-semibold text-slate-900 dark:text-slate-50">Te deconectezi?</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Datele tale rămân în cont. Pe acest dispozitiv le poți păstra sau șterge.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  <Btn primary disabled={busy} onClick={() => run(() => signOut())}>
                    Deconectează-te (păstrează datele aici)
                  </Btn>
                  <Btn disabled={busy} onClick={() => run(() => signOut({ clearLocal: true }))}>
                    Deconectează-te și șterge-le de aici
                  </Btn>
                  <Btn ghost disabled={busy} onClick={() => setConfirm(null)}>
                    Renunță
                  </Btn>
                </div>
              </div>
            ) : confirm === 'delete' ? (
              <div>
                <p className="font-serif text-lg font-semibold text-slate-900 dark:text-slate-50">Ștergi contul?</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Se șterg definitiv contul și toate datele din el: predicile, notițele, semnele de carte și setările. Pe acest
                  dispozitiv datele rămân. Nu se poate anula.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  <Btn danger disabled={busy} onClick={() => run(deleteAccount)}>
                    Da, șterge contul definitiv
                  </Btn>
                  <Btn ghost disabled={busy} onClick={() => setConfirm(null)}>
                    Renunță
                  </Btn>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3">
                  <Avatar user={user} size="h-10 w-10" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-slate-50">{user.name}</p>
                    <p className="truncate text-sm text-slate-500 dark:text-slate-400">{user.email}</p>
                  </div>
                </div>

                <div className="mt-4 rounded-lg bg-slate-100/80 px-3 py-2 text-sm dark:bg-slate-900">
                  <p className="text-slate-700 dark:text-slate-200">
                    <SyncLine acc={acc} />
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Predicile, notițele, semnele de carte și setările, pe toate dispozitivele.
                  </p>
                </div>

                <div className="mt-3 flex flex-col gap-1">
                  <Btn ghost disabled={acc.state === 'syncing'} onClick={() => syncNow()}>
                    Sincronizează acum
                  </Btn>
                  <Btn ghost onClick={() => setConfirm('signout')}>
                    Deconectare
                  </Btn>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                  <a href="confidentialitate.html" target="_blank" rel="noreferrer" className="text-slate-500 hover:text-rubric dark:text-slate-400">
                    Confidențialitate
                  </a>
                  <button type="button" onClick={() => setConfirm('delete')} className="text-slate-500 hover:text-rubric dark:text-slate-400">
                    Șterge contul…
                  </button>
                </div>
              </div>
            )}
            {msg && <p className="mt-3 text-sm text-rubric">{msg}</p>}
          </div>
        </>
      )}
    </div>
  );
}

function SignedOut({ error }) {
  return (
    <div>
      <p className="font-serif text-lg font-semibold text-slate-900 dark:text-slate-50">Contul tău</p>
      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Conectează-te ca predicile, notițele, semnele de carte și setările să fie aceleași pe telefon și pe calculator.
      </p>
      <button
        type="button"
        onClick={signInWithGoogle}
        className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <GoogleIcon />
        Conectare cu Google
      </button>
      {error && <p className="mt-2 text-sm text-rubric">{error}</p>}
      <p className="mt-3 text-xs leading-snug text-slate-500 dark:text-slate-400">
        Fără cont, totul rămâne doar în acest browser. Ce ai deja aici se adaugă în cont la prima conectare.{' '}
        <a href="confidentialitate.html" target="_blank" rel="noreferrer" className="underline decoration-slate-300 underline-offset-2 hover:text-rubric">
          Confidențialitate
        </a>
      </p>
    </div>
  );
}

function SyncLine({ acc }) {
  if (acc.state === 'syncing') return 'Se sincronizează…';
  if (acc.state === 'offline') return 'Fără internet — se sincronizează când revii online.';
  if (acc.state === 'error') return <span className="text-rubric">{acc.partial ? 'Restul e salvat în cont. ' : 'Sincronizarea a eșuat: '}{acc.error}</span>;
  if (!acc.lastSync) return 'Sincronizat.';
  const s = Math.round((Date.now() - acc.lastSync) / 1000);
  const when = s < 60 ? 'acum' : s < 3600 ? `acum ${Math.round(s / 60)} min` : `acum ${Math.round(s / 3600)} h`;
  return `Sincronizat ${when}.`;
}

function Avatar({ user, size }) {
  const [broken, setBroken] = useState(false);
  if (user.avatar && !broken) {
    return (
      <img
        src={user.avatar}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={size + ' shrink-0 rounded-full object-cover'}
      />
    );
  }
  return (
    <span className={size + ' flex shrink-0 items-center justify-center rounded-full bg-rubric text-sm font-semibold text-white'}>
      {(user.name || user.email || '?').trim()[0]?.toUpperCase()}
    </span>
  );
}

function Btn({ children, onClick, disabled, primary, danger, ghost }) {
  const cls = primary
    ? 'bg-slate-900 text-slate-50 hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300'
    : danger
      ? 'bg-rubric text-white hover:opacity-90'
      : ghost
        ? 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800'
        : 'border border-slate-300 text-slate-700 hover:bg-slate-200/50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={'w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition disabled:cursor-wait disabled:opacity-60 ' + cls}
    >
      {children}
    </button>
  );
}

function PersonIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
