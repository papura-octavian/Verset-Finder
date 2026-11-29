// Coada modificărilor locale care trebuie trimise în cont (sincronizare).
// Fără dependențe: o importă și magazinele de date (sermons.js, annotations.js,
// storage.js), și motorul de sincronizare (sync.js) — fără importuri circulare.
//
// Formă (localStorage „biblia:sync:queue"), comună tuturor tab-urilor:
//   { s: { [idPredică]: { at, del } },   // del = predica a fost ștearsă (→ DELETE în cont)
//     a: { [cheieVerset]: at },           // semn de carte / evidențiere / notă (gol → DELETE)
//     t: at | null }                      // setările
// `at` = momentul modificării (ceasul dispozitivului, ms).
// Coada se ține mereu, chiar și fără cont — la prima conectare tot ce e local
// se oricum trimite (vezi sync.js), deci nu pierdem nimic.

const KEY = 'biblia:sync:queue';
const listeners = new Set();

function read() {
  try {
    const q = JSON.parse(localStorage.getItem(KEY) || 'null');
    return { s: q?.s ?? {}, a: q?.a ?? {}, t: q?.t ?? null };
  } catch {
    return { s: {}, a: {}, t: null };
  }
}

function write(q) {
  try {
    localStorage.setItem(KEY, JSON.stringify(q));
  } catch {
    /* ignoră */
  }
  listeners.forEach((fn) => fn());
}

/** O predică s-a modificat (sau s-a șters, cu `deleted`). */
export function markSermon(id, deleted = false) {
  const q = read();
  q.s[id] = { at: Date.now(), del: !!deleted };
  write(q);
}

/** Semnul de carte / evidențierea / nota unui verset s-a modificat. */
export function markAnnotation(key) {
  const q = read();
  q.a[key] = Date.now();
  write(q);
}

/** Setările s-au modificat. */
export function markSettings() {
  const q = read();
  q.t = Date.now();
  write(q);
}

/** Copia curentă a cozii. */
export function readQueue() {
  return read();
}

/**
 * Scoate din coadă intrările trimise — doar dacă nu s-au modificat între timp
 * (au același `at` ca în instantaneul trimis).
 */
export function clearSent(sent) {
  const q = read();
  for (const [id, e] of Object.entries(sent.s ?? {})) if (q.s[id]?.at === e.at) delete q.s[id];
  for (const [k, at] of Object.entries(sent.a ?? {})) if (q.a[k] === at) delete q.a[k];
  if (sent.t != null && q.t === sent.t) q.t = null;
  write(q);
}

/** Scoate intrări pentru care a câștigat versiunea din cont. */
export function dropFromQueue({ s = [], a = [], t = false }) {
  const q = read();
  s.forEach((id) => delete q.s[id]);
  a.forEach((k) => delete q.a[k]);
  if (t) q.t = null;
  write(q);
}

/** Înlocuiește toată coada (la prima conectare: tot ce e local). */
export function replaceQueue(q) {
  write({ s: q.s ?? {}, a: q.a ?? {}, t: q.t ?? null });
}

/** Abonare la modificări (motorul de sincronizare pornește o trimitere). */
export function onQueueChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
