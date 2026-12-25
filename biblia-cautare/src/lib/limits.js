// What the account database accepts (the same limits as in supabase/schema.sql),
// and the checks for data that comes from a file. A single row over a limit is
// refused by the server, so it has to be caught before it is sent.

export const LIMITS = { title: 300, body: 1_000_000, printNote: 300, note: 10_000, collection: 100, highlight: 20, verseKey: 20 };

/** Text the database can store: no NUL characters or broken emoji, at most `max` characters. */
export function safeText(text, max = Infinity) {
  const s = String(text ?? '').replaceAll('\0', '').slice(0, max);
  return s.toWellFormed ? s.toWellFormed() : s;
}

const DAY = 86_400_000;
/** A usable moment, not in the future (it would win every sync conflict), or null. */
const moment = (value, now) => (Number.isFinite(value) && value > 0 && value <= now + DAY ? value : null);

/** A sermon read from a backup file, or null if it cannot be used. */
export function readSermon(raw, now = Date.now()) {
  if (!raw || typeof raw.id !== 'string' || !raw.id || raw.id.length > 100) return null;
  if (typeof raw.body !== 'string' || raw.body.length > LIMITS.body) return null;
  const printNote = typeof raw.printNote === 'string' ? safeText(raw.printNote, LIMITS.printNote) : '';
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? safeText(raw.title, LIMITS.title) : '',
    body: safeText(raw.body),
    createdAt: moment(raw.createdAt, now) ?? now,
    updatedAt: moment(raw.updatedAt, now) ?? now,
    order: Number.isFinite(raw.order) ? raw.order : 0,
    ...(printNote ? { printNote } : {}),
  };
}

const VERSE_KEY = /^[0-9a-z]+\.\d+\.\d+$/;

/** A bookmark, highlight or note read from a backup file, or null if it cannot be used. */
export function readAnnotation(part, key, raw, now = Date.now()) {
  if (!VERSE_KEY.test(key) || key.length > LIMITS.verseKey || raw == null) return null;
  if (part === 'highlights') return typeof raw === 'string' && raw && raw.length <= LIMITS.highlight ? raw : null;
  if (typeof raw !== 'object') return null;
  const at = moment(raw.at, now) ?? now;
  if (part === 'bookmarks') {
    return { at, collection: typeof raw.collection === 'string' ? safeText(raw.collection, LIMITS.collection) || null : null };
  }
  if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > LIMITS.note) return null;
  return { text: safeText(raw.text), at };
}
