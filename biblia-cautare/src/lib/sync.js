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
//   - Ștergerile ȘTERG rândul din cont (DELETE): o predică ștearsă, un verset
//     rămas fără semn de carte, culoare și notă. Nu rămân rânduri goale.
//   - Cum află celelalte dispozitive de o ștergere (rândul nu mai există, deci
//     nu apare la „ce s-a schimbat"): fiecare dispozitiv ține lista a ce știe că
//     e în cont (`meta.known`). La fiecare sincronizare compară numărul de rânduri
//     din cont cu lista; dacă diferă (și o dată la fiecare pornire a paginii)
//     cere lista completă de id-uri / chei. Ce lipsește din cont dar era în listă
//     a fost șters pe alt dispozitiv → se șterge și aici (nu se mai trimite
//     înapoi). Ce lipsește din cont și NU era în listă (o modificare care n-a
//     apucat să intre în coadă) se trimite, ca să nu se piardă.
//   - Ștergere pe un dispozitiv + modificare nesincronizată a aceluiași lucru pe
//     altul: câștigă modificarea (se trimite din nou) — nu pierdem text.
//   - Prima conectare pe un dispozitiv: tot ce e local se adaugă în cont; la
//     setări câștigă cele din cont, dacă există.
//
// Securitate: cheia de mai jos e cea PUBLICĂ (făcută să stea în browser).
// Accesul la date e oprit de regulile RLS din baza de date: fiecare utilizator
// vede, modifică și șterge doar rândurile lui (vezi supabase/schema.sql).

import { createClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { readQueue, clearSent, dropFromQueue, replaceQueue, onQueueChange } from './syncQueue.js';
import { SYNCED_SETTINGS } from './storage.js';
import { LIMITS, safeText } from './limits.js';
import { isForeign, isFull, sendRows } from './sendRows.js';
import {
  localSermonsForSync,
  localSermon,
  renewSermonId,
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

const META_KEY = 'biblia:sync:meta'; // { userId, cursors: { s, a, t }, offset, firstSettings, known: { s: [id], a: [cheie] }, echo: { [idPredică]: updated_at } }
const RETURN_KEY = 'biblia:auth-return'; // hash-ul paginii de dinaintea conectării
// Refused by the server: they stay in the queue for the next round, but do not
// start one by themselves. { s: { [id]: at }, a: { [verse key]: at } }
let held = { s: {}, a: {} };
const renewed = new Set(); // sermons that got a new id since the page was opened
let fullCheckDone = false; // lista completă din cont s-a verificat de la pornirea paginii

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
  held = { s: {}, a: {} };
  replaceQueue({});
  fullCheckDone = false;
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

/** Versetul nu mai are nimic (semn de carte, culoare, notă) → rândul lui se șterge. */
const isEmptyAnnotation = (r) => !r.bookmarked_at && !r.highlight && !r.note;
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
  // Momentul local, adus la ceasul serverului (ceasurile dispozitivelor pot fi decalate).
  const localAt = (at) => at + (meta.offset || 0);

  // Predicile.
  const sermons = await fetchChanged('sermons', sinceOf(meta.cursors.s));
  // Coada se citește DUPĂ descărcare: ce s-a tastat cât a durat cererea contează.
  let q = readQueue();
  const echo = meta.echo || (meta.echo = {});
  const applyS = [];
  const lostS = [];
  for (const r of sermons) {
    // Ecoul propriei trimiteri (același updated_at primit la upsert): nu e o
    // modificare de pe alt dispozitiv. Aplicat, ar rescrie textul din editor cu
    // versiunea trimisă, fără literele tastate cât a fost cererea pe drum —
    // cursorul sărea la final și se pierdeau cuvinte (issue #6).
    if (echo[r.id] === r.updated_at) continue;
    delete echo[r.id];
    const d = q.s[r.id];
    if (d && localAt(d.at) > Date.parse(r.updated_at)) continue; // local e mai nou: îl trimitem
    applyS.push(r);
    if (d) lostS.push(r.id);
  }
  await applyRemoteSermons(applyS);
  meta.cursors.s = maxCursor(meta.cursors.s, sermons);
  const knownS = new Set(meta.known.s);
  for (const r of sermons) (r.deleted ? knownS.delete(r.id) : knownS.add(r.id)); // `deleted`: versiuni vechi ale aplicației
  meta.known.s = [...knownS];
  // Ecourile rămase cu mult în urma cursorului nu mai pot reveni într-un pull.
  const cut = Date.parse(meta.cursors.s) - 10_000;
  for (const id of Object.keys(echo)) if (Date.parse(echo[id]) < cut) delete echo[id];

  // Semnele de carte / evidențierile / notițele.
  const ann = await fetchChanged('annotations', sinceOf(meta.cursors.a));
  q = readQueue();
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
  const knownA = new Set(meta.known.a);
  for (const r of ann) (isEmptyAnnotation(r) ? knownA.delete(r.verse_key) : knownA.add(r.verse_key));
  meta.known.a = [...knownA];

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

// --- Ștergerile făcute pe alte dispozitive ---
// Un rând șters nu mai apare la „ce s-a schimbat", așa că ștergerile le aflăm
// comparând ce e în cont cu `meta.known` (ce știm că e în cont). Ieftin: de
// obicei doar numărul rândurilor; lista completă doar când numărul diferă
// (sau o dată la pornirea paginii, ca plasă de siguranță).


// Rândurile „vii": fără predicile marcate `deleted` și fără versetele goale lăsate
// de versiunile vechi ale aplicației (se curăță cu supabase/schema.sql, Partea 3).
const LIVE = {
  sermons: { col: 'id', filter: (q) => q.eq('deleted', false) },
  annotations: { col: 'verse_key', filter: (q) => q.or('bookmarked_at.not.is.null,highlight.not.is.null,note.not.is.null') },
};

async function countRows(table) {
  const { col, filter } = LIVE[table];
  const { count, error } = await filter(supabase.from(table).select(col, { count: 'exact', head: true }));
  if (error) throw error;
  return count ?? 0;
}

async function listKeys(table) {
  const { col, filter } = LIVE[table];
  const keys = new Set();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await filter(supabase.from(table).select(col))
      .order(col, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    data.forEach((r) => keys.add(r[col]));
    if (data.length < PAGE) return keys;
  }
}

/**
 * Compară un tabel cu `known`. Întoarce { gone, missing, server } sau null dacă
 * nu e nimic de făcut: `gone` = era în cont, acum nu mai e, iar aici nu e
 * modificat (→ se șterge local); `missing` = e local, nu e în cont, nu e în
 * coadă și nu știam de el (→ se trimite).
 */
async function diffTable(table, known, queued, localKeys, full) {
  if (!full && (await countRows(table)) === known.size) return null;
  const server = await listKeys(table);
  const gone = [...known].filter((k) => !server.has(k) && !queued(k));
  const missing = localKeys.filter((k) => !server.has(k) && !known.has(k) && !queued(k));
  return { gone, missing, server };
}

async function reconcile(meta, full) {
  const q = readQueue();
  const requeue = { s: {}, a: {} };

  const localS = await localSermonsForSync();
  const s = await diffTable('sermons', new Set(meta.known.s), (id) => !!q.s[id], localS.map((x) => x.id), full);
  if (s) {
    await applyRemoteSermons(s.gone.map((id) => ({ id, deleted: true })));
    for (const id of s.missing) requeue.s[id] = { at: localS.find((x) => x.id === id)?.updatedAt || 1, del: false };
    meta.known.s = [...s.server];
  }

  const a = await diffTable('annotations', new Set(meta.known.a), (k) => k in q.a, annotationKeys(), full);
  if (a) {
    applyRemoteAnnotations(a.gone.map((k) => ({ verse_key: k, bookmarked_at: null, collection: null, highlight: null, note: null })));
    for (const k of a.missing) requeue.a[k] = annotationTime(k) || 1;
    meta.known.a = [...a.server];
  }

  if (Object.keys(requeue.s).length || Object.keys(requeue.a).length) {
    const cur = readQueue();
    for (const [id, e] of Object.entries(requeue.s)) cur.s[id] ??= e;
    for (const [k, at] of Object.entries(requeue.a)) cur.a[k] ??= at;
    replaceQueue(cur);
  }
}

// --- Trimiterea cozii ---

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sends the queue. @returns {Promise<string[]>} what could not be saved, in words */
async function push(meta, userId) {
  // Id-urile vechi (ne-UUID) au fost înlocuite local; intrările lor din coadă nu mai au rost.
  const stale = Object.keys(readQueue().s).filter((id) => !UUID_RE.test(id));
  if (stale.length) dropFromQueue({ s: stale });
  const q = readQueue();
  const sent = JSON.parse(JSON.stringify(q));
  const clientStart = Date.now();
  let serverSample = null;
  const knownS = new Set(meta.known.s);
  const knownA = new Set(meta.known.a);

  // Predicile: cele șterse se șterg din cont (câte 100), restul se trimit câte 20 (un text poate fi mare).
  const rows = [];
  const delS = [];
  const problems = new Set(); // what the user should know
  const heldNow = { s: {}, a: {} };
  for (const [id, e] of Object.entries(q.s)) {
    const s = e.del ? null : localSermon(id);
    if (!s) {
      delS.push(id);
      continue;
    }
    if ((s.body ?? '').length > LIMITS.body) {
      heldNow.s[id] = e.at;
      problems.add(`Predica „${safeText(s.title, 60) || 'fără titlu'}” e prea mare pentru cont și rămâne doar pe acest dispozitiv.`);
      continue;
    }
    rows.push({
      id,
      user_id: userId,
      title: safeText(s.title, LIMITS.title),
      body: safeText(s.body),
      print_note: safeText(s.printNote, LIMITS.printNote) || null,
      sort_order: s.order ?? 0,
      created_at: iso(s.createdAt || Date.now()),
    });
  }
  for (let i = 0; i < delS.length; i += 100) {
    const ids = delS.slice(i, i + 100);
    const { error } = await supabase.from('sermons').delete().eq('user_id', userId).in('id', ids);
    if (error) throw error;
    ids.forEach((id) => knownS.delete(id));
  }
  const echo = meta.echo || (meta.echo = {});
  const saveSermons = (batch) => supabase.from('sermons').upsert(batch, { onConflict: 'id' }).select('id, updated_at');
  const refusedS = await sendRows(saveSermons, rows, 20, (batch, data) => {
    batch.forEach((r) => knownS.add(r.id));
    if (data?.[0]) serverSample = data[0].updated_at;
    // Ținem minte ce updated_at a primit fiecare predică trimisă, ca la următorul
    // pull să recunoaștem rândul ca ecou al nostru (vezi pull).
    for (const r of data || []) echo[r.id] = r.updated_at;
  });
  for (const { row, error } of refusedS) {
    if (isForeign(error) && !renewed.has(row.id)) {
      renewed.add(renewSermonId(row.id)); // sent in the next round, under its own id
      continue;
    }
    heldNow.s[row.id] = q.s[row.id].at;
    problems.add(isFull(error) ? 'Spațiul contului pentru predici e plin. Șterge câteva predici vechi.' : `Predica „${row.title.slice(0, 60)}” a fost refuzată de server.`);
  }
  meta.known.s = [...knownS];

  // Versetele: cele rămase fără nimic se șterg din cont (câte 200), restul se trimit câte 500.
  const arows = [];
  const delA = [];
  for (const k of Object.keys(q.a)) {
    const r = annotationRow(k);
    if (isEmptyAnnotation(r)) delA.push(k);
    else arows.push({ user_id: userId, ...r });
  }
  for (let i = 0; i < delA.length; i += 200) {
    const keys = delA.slice(i, i + 200);
    const { error } = await supabase.from('annotations').delete().eq('user_id', userId).in('verse_key', keys);
    if (error) throw error;
    keys.forEach((k) => knownA.delete(k));
  }
  const saveAnnotations = (batch) =>
    supabase.from('annotations').upsert(batch, { onConflict: 'user_id,verse_key' }).select('updated_at');
  const refusedA = await sendRows(saveAnnotations, arows, 500, (batch, data) => {
    batch.forEach((r) => knownA.add(r.verse_key));
    if (data?.[0]) serverSample = data[0].updated_at;
  });
  for (const { row, error } of refusedA) {
    heldNow.a[row.verse_key] = q.a[row.verse_key];
    problems.add(isFull(error) ? 'Spațiul contului pentru note e plin.' : `Nota de la ${row.verse_key} a fost refuzată de server.`);
  }
  meta.known.a = [...knownA];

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
  held = heldNow;
  Object.keys(held.s).forEach((id) => delete sent.s[id]);
  Object.keys(held.a).forEach((k) => delete sent.a[k]);
  clearSent(sent);
  return [...problems];
}

async function runSync() {
  const user = status.user;
  if (!user) return [];
  let meta = readMeta();
  if (!meta || meta.userId !== user.id) {
    // Prima sincronizare a acestui cont pe acest dispozitiv: tot ce e local intră în cont.
    const q = readQueue();
    for (const s of await localSermonsForSync()) q.s[s.id] ??= { at: s.updatedAt || 1, del: false };
    for (const k of annotationKeys()) q.a[k] ??= annotationTime(k) || 1;
    replaceQueue(q);
    meta = { userId: user.id, cursors: {}, offset: 0, firstSettings: true, known: { s: [], a: [] } };
  } else if (!meta.known) {
    // Dispozitiv sincronizat cu o versiune mai veche: tot ce e local și nu așteaptă
    // în coadă a ajuns deja în cont (coada se golește doar după trimitere).
    const q = readQueue();
    meta.known = {
      s: (await localSermonsForSync()).map((s) => s.id).filter((id) => !q.s[id]),
      a: annotationKeys().filter((k) => !(k in q.a)),
    };
    fullCheckDone = false;
  }
  await pull(meta);
  await reconcile(meta, !fullCheckDone);
  fullCheckDone = true;
  writeMeta(meta);
  const problems = await push(meta, user.id);
  writeMeta(meta);
  return problems;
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
  setStatus({ state: 'syncing', error: null, partial: false });
  try {
    // Un singur tab sincronizează odată.
    const problems = navigator.locks?.request ? await navigator.locks.request('biblia-sync', runSync) : await runSync();
    if (problems.length) setStatus({ state: 'error', error: problems.join(' '), partial: true, lastSync: Date.now() });
    else setStatus({ state: 'synced', lastSync: Date.now() });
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
    const fresh = Object.entries(q.s).some(([id, e]) => held.s[id] !== e.at) || Object.entries(q.a).some(([k, at]) => held.a[k] !== at);
    if (!fresh && !q.t) return;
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
