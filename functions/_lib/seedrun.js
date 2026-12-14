// 把 seeddata.js 写进 D1（重置 / 首次自动种）
import { SEED, COLS, TS_COLS } from './seeddata.js';
import { bulkStmt } from './util.js';

const ORDER = ['projects', 'nodes', 'orders', 'batches', 'devices', 'receipts', 'receipt_items', 'photos', 'quality_docs', 'quality_doc_devices', 'tests', 'acceptances', 'handovers', 'issues', 'events', 'templates'];

export async function applySeed(env, now) {
  const db = env.DB;
  const dels = ORDER.slice().reverse().map(t => db.prepare(`DELETE FROM ${t}`));
  dels.push(db.prepare(`DELETE FROM sqlite_sequence WHERE name IN ('issues','events')`));
  await db.batch(dels);
  const ins = [];
  for (const t of ORDER) for (const c of SEED[t]) ins.push(bulkStmt(db, t, COLS[t], c, { tsCols: TS_COLS, now }));
  await db.batch(ins);
  await db.prepare(`UPDATE devices SET check_json = json_set(check_json,'$.at',updated_at) WHERE check_json IS NOT NULL`).run();
}
