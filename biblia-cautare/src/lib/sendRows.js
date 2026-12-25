// Sends rows to the account in batches, so that one bad row does not hold back
// the others. Knows nothing about Supabase: `upsert` does the request.

/** The account is full: see "Partea 4" in supabase/schema.sql. */
export const isFull = (error) => error?.code === 'P0001' && /^quota/.test(error.message ?? '');
/** The id belongs to somebody else (a sermon from another person's backup). */
export const isForeign = (error) => error?.code === '42501' && /row-level security/.test(error.message ?? '');
/** The server refuses this very row; sending it again changes nothing. */
const isRowError = (error) => isForeign(error) || /^2[23]/.test(error?.code ?? '');

/**
 * @param upsert (rows) => Promise<{ data, error }>
 * @param onSaved (rows, data) for every batch that arrived
 * @returns {Promise<Array<{ row, error }>>} the refused rows
 * @throws what is not about the rows (no network, signed out)
 */
export async function sendRows(upsert, rows, size, onSaved) {
  const refused = [];
  const send = async (batch) => {
    const { data, error } = await upsert(batch);
    if (!error) return onSaved(batch, data);
    if (isFull(error) || (isRowError(error) && batch.length === 1)) return refused.push(...batch.map((row) => ({ row, error })));
    if (!isRowError(error)) throw error;
    // Halving finds the bad row in a few requests.
    const half = batch.length >> 1;
    await send(batch.slice(0, half));
    return send(batch.slice(half));
  };
  for (let i = 0; i < rows.length; i += size) {
    await send(rows.slice(i, i + size));
    if (refused.some((r) => isFull(r.error))) {
      const { error } = refused.at(-1);
      refused.push(...rows.slice(i + size).map((row) => ({ row, error })));
      break;
    }
  }
  return refused;
}
