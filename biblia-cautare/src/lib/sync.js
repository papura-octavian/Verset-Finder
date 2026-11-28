// Conturile (conectare cu Google, prin Supabase) și sincronizarea datelor
// personale între dispozitive: predicile, semnele de carte / evidențierile /
// notițele și setările.
//
// Cum funcționează:
//   - Datele stau în continuare local (merge și fără cont, și offline). Fiecare
//     modificare locală intră în coada din syncQueue.js.
//   - Cu cont: la pornire, la revenirea în pagină / online, la ~60 s și la scurt
//     timp după o modificare: întâi TRAGEM din cont ce s-a schimbat de la ultima
//     sincronizare (după `updated_at`, pus de server), apoi TRIMITEM coada.
//   - Conflict (același lucru schimbat pe două dispozitive): câștigă modificarea
//     mai recentă, separat pentru fiecare predică / verset / setări.
//   - Ștergerile se trimit ca „deleted" (predici) sau ca rând gol (versete).
//   - Prima conectare pe un dispozitiv: tot ce e local se adaugă în cont; la
//     setări câștigă cele din cont, dacă există.
//
// Securitate: cheia de mai jos e cea PUBLICĂ (făcută să stea în browser).
// Accesul la date e oprit de regulile RLS din baza de date: fiecare utilizator
// vede și modifică doar rândurile lui (vezi supabase/schema.sql).

import { createClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { readQueue, clearSent, dropFromQueue, replaceQueue, onQueueChange } from './syncQueue.js';
import { SYNCED_SETTINGS } from './storage.js';
import {
  localSermonsForSync,
  localSermon,
  applyRemoteSermons,
  clearLocalSermons,
} from './sermons.js';
import {
  annotationKeys,
  annotationTime,
  annotationRow,
  applyRemoteAnnotations,
  clearLocalAnnotations,
} from './annotations.js';

const SUPABASE_URL = 'https://xkjygoczimwalezwajvh.supabase.co';
const SUPABASE_KEY = 'sb_publishable__-NxHQRf34cYu9bHfSX4oA_iTjF-Rla';

/** Conturile merg doar pe http(s) — nu în fișierul deschis local (file://). */
export const AUTH_AVAILABLE = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);

export const supabase = AUTH_AVAILABLE
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'biblia:auth' },
    })
  : null;

const META_KEY = 'biblia:sync:meta'; // { userId, cursors: { s, a, t }, offset, firstSettings }
const RETURN_KEY = 'biblia:auth-return'; // hash-ul paginii de dinaintea conectării

// --- Starea afișată în interfață ---

let status = {
  ready: !AUTH_AVAILABLE, // până știm dacă există o sesiune salvată
  user: null, // { id, email, name, avatar }
  state: 'signedOut', // signedOut | syncing | synced | offline | error
  lastSync: null,
  error: null,
};
const listeners = new Set();
function setStatus(patch) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn());
}

/** Starea contului și a sincronizării, pentru componente. */
export function useAccount() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => status
  );
}

function readMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || 'null');
  } catch {
    return null;
  }
}
function writeMeta(m) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* ignoră */
  }
}

// --- Conectare / deconectare ---

/** Pornește conectarea cu Google (pagina se întoarce aici după aceea). */
export async function signInWithGoogle() {
  if (!supabase) return;
  try {
    sessionStorage.setItem(RETURN_KEY, window.location.hash);
  } catch {
    /* ignoră */
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  });
  if (error) setStatus({ state: 'error', error: 'Conectarea nu a pornit: ' + error.message });
}

/**
 * Deconectare. Întâi trimite ce n-a ajuns încă în cont. Cu `clearLocal`,
 * șterge și datele de pe acest dispozitiv (rămân în cont).
 */
export async function signOut({ clearLocal = false } = {}) {
  if (!supabase) return;
  try {
    await syncNow();
  } catch {
    /* ce n-a plecat rămâne local */
  }
  await supabase.auth.signOut({ scope: 'local' });
  resetDeviceSync();
  if (clearLocal) {
    clearLocalAnnotations();
    await clearLocalSermons();
  }
}

/** Șterge contul și toate datele lui din cont. Pe dispozitiv datele rămân. */
export async function deleteAccount() {
  if (!supabase) return;
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(error.message);
  await supabase.auth.signOut({ scope: 'local' });
  resetDeviceSync();
}

function resetDeviceSync() {
  try {
    localStorage.removeItem(META_KEY);
  } catch {
    /* ignoră */
  }
  replaceQueue({});
  setStatus({ user: null, state: 'signedOut', lastSync: null, error: null });
}

function userInfo(u) {
  const m = u.user_metadata || {};
  return { id: u.id, email: u.email, name: m.full_name || m.name || u.email, avatar: m.avatar_url || m.picture || null };
}

// După întoarcerea de la Google: scoate ?code=… din adresă și revine la pagina
// de dinainte de conectare (salvată în signInWithGoogle).
function cleanAuthUrl() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('error')) {
    setStatus({ error: params.get('error_description') || 'Conectarea a fost anulată.' });
  }
  if (params.has('code') || params.has('error')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }
  let back = '';
  try {
    back = sessionStorage.getItem(RETURN_KEY) || '';
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* ignoră */
  }
  if (back && back !== window.location.hash) window.location.hash = back; // hashchange → App aplică pagina
}

// --- Sincronizarea ---

const PAGE = 1000;
const iso = (ms) => new Date(ms).toISOString();

async function fetchChanged(table, since) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select('*').order('updated_at', { ascending: true }).range(from, from + PAGE - 1);
    if (since) q = q.gt('updated_at', since);
    const { data, error } = await q;
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

// Cursorul: ultimul `updated_at` văzut, cu 2 s suprapunere (aplicarea e idempotentă).
const sinceOf = (cursor) => (cursor ? iso(Date.parse(cursor) - 2000) : null);
const maxCursor = (cursor, rows) =>
  rows.reduce((m, r) => (!m || r.updated_at > m ? r.updated_at : m), cursor || null);

async function pull(meta) {
  const q = readQueue();
  // Momentul local, adus la ceasul serverului (ceasurile dispozitivelor pot fi decalate).
  const localAt = (at) => at + (meta.offset || 0);

  // Predicile.
  const sermons = await fetchChanged('sermons', sinceOf(meta.cursors.s));
  const applyS = [];
  const lostS = [];
  for (const r of sermons) {
    const d = q.s[r.id];
    if (d && localAt(d.at) > Date.parse(r.updated_at)) continue; // local e mai nou: îl trimitem
    applyS.push(r);
    if (d) lostS.push(r.id);
  }
  await applyRemoteSermons(applyS);
  meta.cursors.s = maxCursor(meta.cursors.s, sermons);

  // Semnele de carte / evidențierile / notițele.
  const ann = await fetchChanged('annotations', sinceOf(meta.cursors.a));
  const applyA = [];
  const lostA = [];
  for (const r of ann) {
    const at = q.a[r.verse_key];
    if (at && localAt(at) > Date.parse(r.updated_at)) continue;
    applyA.push(r);
    if (at) lostA.push(r.verse_key);
  }
  applyRemoteAnnotations(applyA);
  meta.cursors.a = maxCursor(meta.cursors.a, ann);

  // Setările.
  let lostT = false;
  const sets = await fetchChanged('settings', sinceOf(meta.cursors.t));
  const row = sets[0];
  if (row) {
    const keepLocal = !meta.firstSettings && q.t && localAt(q.t) > Date.parse(row.updated_at);
    if (!keepLocal) {
      applyRemoteSettings(row.data || {});
      lostT = !!q.t;
    }
    meta.cursors.t = maxCursor(meta.cursors.t, sets);
  } else if (meta.firstSettings) {
    // Contul nu are încă setări: le trimitem pe cele de aici.
    replaceQueue({ ...readQueue(), t: Date.now() });
  }
  meta.firstSettings = false;

  dropFromQueue({ s: lostS, a: lostA, t: lostT });
}

function applyRemoteSettings(data) {
  for (const key of SYNCED_SETTINGS) {
    if (!(key in data)) continue;
    try {
      localStorage.setItem(key, JSON.stringify(data[key])); // direct: nu intră în coadă
    } catch {
      /* ignoră */
    }
  }
  window.dispatchEvent(new CustomEvent('biblia:settings-synced'));
}

function localSettings() {
  const data = {};
  for (const key of SYNCED_SETTINGS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) data[key] = JSON.parse(raw);
    } catch {
      /* ignoră */
    }
  }
  return data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function push(meta, userId) {
  // Id-urile vechi (ne-UUID) au fost înlocuite local; intrările lor din coadă nu mai au rost.
  const stale = Object.keys(readQueue().s).filter((id) => !UUID_RE.test(id));
  if (stale.length) dropFromQueue({ s: stale });
  const q = readQueue();
  const sent = JSON.parse(JSON.stringify(q));
  const clientStart = Date.now();
  let serverSample = null;

  // Predicile, câte 20 (un text poate fi mare).
  const rows = Object.entries(q.s).map(([id, e]) => {
    const s = e.del ? null : localSermon(id);
    return s
      ? {
          id,
          user_id: userId,
          title: s.title ?? '',
          body: s.body ?? '',
          print_note: s.printNote || null,
          sort_order: s.order ?? 0,
          created_at: iso(s.createdAt || Date.now()),
          deleted: false,
        }
      : { id, user_id: userId, title: '', body: '', print_note: null, sort_order: 0, created_at: iso(Date.now()), deleted: true };
  });
  for (let i = 0; i < rows.length; i += 20) {
    const { data, error } = await supabase.from('sermons').upsert(rows.slice(i, i + 20), { onConflict: 'id' }).select('updated_at');
    if (error) throw error;
    if (data?.[0]) serverSample = data[0].updated_at;
  }

  // Versetele, câte 500.
  const arows = Object.keys(q.a).map((k) => ({ user_id: userId, ...annotationRow(k) }));
  for (let i = 0; i < arows.length; i += 500) {
    const { data, error } = await supabase
      .from('annotations')
      .upsert(arows.slice(i, i + 500), { onConflict: 'user_id,verse_key' })
      .select('updated_at');
    if (error) throw error;
    if (data?.[0]) serverSample = data[0].updated_at;
  }

  // Setările.
  if (q.t) {
    const { data, error } = await supabase
      .from('settings')
      .upsert({ user_id: userId, data: localSettings() }, { onConflict: 'user_id' })
      .select('updated_at');
    if (error) throw error;
    if (data?.[0]) serverSample = data[0].updated_at;
  }

  // Diferența dintre ceasul serverului și al dispozitivului (pentru conflicte).
  if (serverSample) meta.offset = Date.parse(serverSample) - Math.round((clientStart + Date.now()) / 2);
  clearSent(sent);
}

async function runSync() {
  const user = status.user;
  if (!user) return;
  let meta = readMeta();
  if (!meta || meta.userId !== user.id) {
    // Prima sincronizare a acestui cont pe acest dispozitiv: tot ce e local intră în cont.
    const q = readQueue();
    for (const s of await localSermonsForSync()) q.s[s.id] ??= { at: s.updatedAt || 1, del: false };
    for (const k of annotationKeys()) q.a[k] ??= annotationTime(k) || 1;
    replaceQueue(q);
    meta = { userId: user.id, cursors: {}, offset: 0, firstSettings: true };
  }
  await pull(meta);
  writeMeta(meta);
  await push(meta, user.id);
  writeMeta(meta);
}

let running = false;
let again = false;
let timer = null;

/** Sincronizează acum (sau imediat după sincronizarea în curs). */
export async function syncNow() {
  if (!supabase || !status.user) return;
  if (running) {
    again = true;
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setStatus({ state: 'offline' });
    return;
  }
  running = true;
  setStatus({ state: 'syncing', error: null });
  try {
    // Un singur tab sincronizează odată.
    if (navigator.locks?.request) await navigator.locks.request('biblia-sync', runSync);
    else await runSync();
    setStatus({ state: 'synced', lastSync: Date.now() });
  } catch (e) {
    const offline = navigator.onLine === false || e instanceof TypeError;
    setStatus({ state: offline ? 'offline' : 'error', error: offline ? null : e?.message || String(e) });
  } finally {
    running = false;
    if (again) {
      again = false;
      scheduleSync(500);
    }
  }
}

function scheduleSync(delay) {
  if (!status.user) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}

// --- Pornire (o singură dată, din App) ---

let started = false;
export function startAccount() {
  if (started || !supabase) return;
  started = true;

  supabase.auth.onAuthStateChange((event, session) => {
    const user = session?.user ? userInfo(session.user) : null;
    if (!user) {
      setStatus({ ready: true, user: null, state: 'signedOut' });
      if (event === 'INITIAL_SESSION') cleanAuthUrl();
      return;
    }
    const changedUser = status.user?.id !== user.id;
    setStatus({ ready: true, user, state: status.state === 'signedOut' ? 'syncing' : status.state });
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') cleanAuthUrl();
    // Fără apeluri Supabase direct în acest callback (recomandarea lor): pornim după.
    if (changedUser) scheduleSync(0);
  });

  // O modificare locală pornește o trimitere peste ~2,5 s. Golirea cozii (după
  // trimitere) nu pornește nimic; o modificare în timpul sincronizării o reia.
  onQueueChange(() => {
    const q = readQueue();
    if (!Object.keys(q.s).length && !Object.keys(q.a).length && !q.t) return;
    if (running) again = true;
    else scheduleSync(2500);
  });
  window.addEventListener('online', () => scheduleSync(0));
  window.addEventListener('offline', () => status.user && setStatus({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleSync(0);
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') scheduleSync(0);
  }, 60_000);
}
