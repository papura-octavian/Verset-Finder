import test from 'node:test';
import assert from 'node:assert/strict';
import { sendRows } from './sendRows.js';

const server = (check) => {
  const saved = [];
  let requests = 0;
  const upsert = async (rows) => {
    requests++;
    const error = check(rows);
    return error ? { data: null, error } : { data: rows, error: null };
  };
  return { upsert, saved, onSaved: (rows) => saved.push(...rows), count: () => requests };
};
const rows = Array.from({ length: 45 }, (_, i) => i);

test('everything arrives, in batches', async () => {
  const s = server(() => null);
  assert.deepEqual(await sendRows(s.upsert, rows, 20, s.onSaved), []);
  assert.deepEqual([s.saved, s.count()], [rows, 3]);
});

test('one bad row does not stop the rest', async () => {
  const error = { code: '23514', message: 'check' };
  const s = server((r) => (r.includes(7) ? error : null));
  assert.deepEqual(await sendRows(s.upsert, rows, 20, s.onSaved), [{ row: 7, error }]);
  assert.deepEqual(s.saved, rows.filter((r) => r !== 7));
});

test('a full account is not asked again and again', async () => {
  const error = { code: 'P0001', message: 'quota_sermons' };
  const s = server((r) => (r.includes(25) ? error : null));
  const refused = await sendRows(s.upsert, rows, 20, s.onSaved);
  assert.deepEqual([refused.map((r) => r.row), s.count()], [rows.slice(20), 2]);
});

test('other errors stop the sending', async () => {
  const s = server(() => ({ code: 'PGRST301', message: 'JWT expired' }));
  await assert.rejects(sendRows(s.upsert, rows, 20, s.onSaved), { code: 'PGRST301' });
  const denied = server(() => ({ code: '42501', message: 'permission denied for table sermons' }));
  await assert.rejects(sendRows(denied.upsert, rows, 20, denied.onSaved), { code: '42501' });
});
