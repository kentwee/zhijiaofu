// 只读接口（不需要口令）
import { json, fail, GROUPS, NODES } from './util.js';
import { gateBulk } from './gate.js';
import { applySeed } from './seedrun.js';

const COMPANY = {
  company: '你的单位名称',
  platform: '智交付 · 设备智能交付平台',
  tagline: '从发货、到货、开箱核对、通电测试，到验收、移交，每一台主设备的交付过程都留痕；资料不齐，不许验收。',
  contact: { name: '联系人', phone: '电话', note: '在 functions/_lib/read.js 里改' },
};

const IDS = `(SELECT value FROM json_each(?))`;

// 某个节点及其所有下级
export function scopeIds(nodes, nodeId) {
  if (!nodeId) return null;
  if (nodeId === '_pool') return [''];   // 母项清单里还没拆到子项的设备（node_id 为空串）
  const kids = {};
  nodes.forEach(n => { (kids[n.parent_id || ''] ||= []).push(n.id); });
  const out = [nodeId]; const stack = [nodeId];
  while (stack.length) { const x = stack.pop(); (kids[x] || []).forEach(c => { out.push(c); stack.push(c); }); }
  return out;
}

async function ensureSeeded(env) {
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM projects').first();
  if (!r || !r.c) await applySeed(env, Date.now());
}

const STAT_COLS = `COUNT(*) total, SUM(star>=1) key, SUM(star=2) main, SUM(star=1) focus, SUM(star>=1 AND done IN (1,2)) transit,
  SUM(star>=1 AND done>=3) arrived, SUM(star>=1 AND done>=6) accepted, SUM(star>=1 AND done=7) handed`;

function devWhere(url, nodes, opts = {}) {
  const w = []; const b = [];
  const q = url.searchParams;
  const project = q.get('project');
  if (project) { w.push('d.project_id=?'); b.push(project); }
  const node = q.get('node');
  if (node) {
    const ids = scopeIds(nodes || [], node) || [node];
    w.push(`d.node_id IN ${IDS}`); b.push(JSON.stringify(ids));
  }
  const ids = q.get('ids');
  if (ids) { w.push(`d.id IN ${IDS}`); b.push(JSON.stringify(ids.split(',').slice(0, 100))); }
  const star = q.get('star') || opts.defStar || 'key';
  const flagQ = q.get('flag');
  const nm = flagQ === 'short' ? '' : ` AND d.status='normal'`;
  if (star === 'key') w.push('d.star>=1' + nm);
  else if (star === 'main') w.push('d.star=2' + nm);
  else if (star === 'focus') w.push('d.star=1' + nm);
  else if (star === 'normal') w.push('d.star=0');
  const flag = q.get('flag');
  if (flag === 'issue') w.push(`EXISTS(SELECT 1 FROM issues i WHERE i.device_id=d.id AND i.status!='已关闭')`);
  if (flag === 'nocert') w.push(`d.star>=1 AND d.done>=3 AND d.status='normal' AND NOT EXISTS(SELECT 1 FROM quality_doc_devices x WHERE x.device_id=d.id)`);
  if (flag === 'short') w.push(`d.status='short'`);
  const stage = q.get('stage');
  if (stage !== null && stage !== '' && /^\d$/.test(stage)) { w.push('d.done=?'); b.push(Number(stage)); }
  const kw = (q.get('q') || '').trim();
  if (kw) {
    const like = '%' + kw.replace(/[%_]/g, '') + '%';
    w.push('(d.id LIKE ? OR d.name LIKE ? OR d.model LIKE ? OR d.sn LIKE ? OR d.extra_json LIKE ?)'); b.push(like, like, like, like, like);
  }
  return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', binds: b };
}

export async function readRoute({ env, request }, path, url) {
  const db = env.DB;
  let m;

  if (path === 'ai/status') {
    let log = [];
    try { log = JSON.parse((await env.ZJF.get('ailog')) || '[]'); } catch { /* 空 */ }
    return json({ ok: true, ready: !!env.AI_KEY, keys: [env.AI_KEY, env.AI_KEY2].filter(Boolean).length, open: String(env.OPEN_MODE || '') === '1', log: log.map(({ model, ...x }) => x) });
  }
  if (path === 'portal') {
    await ensureSeeded(env);
    const [pj, st, is, nc, sg, un] = await db.batch([
      db.prepare('SELECT id,name,note,created_at FROM projects ORDER BY created_at'),
      db.prepare(`SELECT project_id, ${STAT_COLS} FROM devices WHERE status='normal' GROUP BY project_id`),
      db.prepare(`SELECT project_id, COUNT(*) c FROM issues WHERE status!='已关闭' GROUP BY project_id`),
      db.prepare(`SELECT project_id, SUM(parent_id IS NULL) mothers, SUM(NOT EXISTS(SELECT 1 FROM nodes c WHERE c.parent_id=nodes.id)) kids FROM nodes GROUP BY project_id`),
      db.prepare(`SELECT project_id, CASE WHEN done=0 THEN 0 ELSE done-1 END b, COUNT(*) c FROM devices WHERE star>=1 AND status='normal' GROUP BY 1,2`),
      db.prepare(`SELECT project_id, COUNT(*) c FROM devices WHERE node_id='' GROUP BY project_id`),
    ]);
    const S = {}; st.results.forEach(r => { S[r.project_id] = r; });
    const I = {}; is.results.forEach(r => { I[r.project_id] = r.c; });
    const N = {}; nc.results.forEach(r => { N[r.project_id] = r; });
    const U = {}; un.results.forEach(r => { U[r.project_id] = r.c; });
    const G = {}; sg.results.forEach(r => { (G[r.project_id] ||= [0, 0, 0, 0, 0, 0, 0])[r.b] = r.c; });
    const projects = pj.results.map(p => ({
      ...p, ...(S[p.id] || {}), issues: I[p.id] || 0, mothers: (N[p.id] || {}).mothers || 0, kids: (N[p.id] || {}).kids || 0, unsplit: U[p.id] || 0,
      stage: G[p.id] || [0, 0, 0, 0, 0, 0, 0],
    }));
    const sum = k => projects.reduce((s, p) => s + (p[k] || 0), 0);
    const stage = [0, 0, 0, 0, 0, 0, 0]; projects.forEach(p => p.stage.forEach((c, i) => { stage[i] += c; }));
    return json({
      ok: true, ...COMPANY, ai: { vision: env.AI_VISION_MODEL, text: env.AI_TEXT_MODEL },
      totals: { projects: projects.length, total: sum('total'), key: sum('key'), main: sum('main'), transit: sum('transit'), arrived: sum('arrived'), accepted: sum('accepted'), handed: sum('handed'), issues: sum('issues') },
      stage, projects,
    });
  }

  if ((m = path.match(/^project\/([^/]+)$/))) {
    const pid = decodeURIComponent(m[1]);
    const [pj, nodes, ns, is, tot, sg, cnt, allp, sp] = await db.batch([
      db.prepare('SELECT id,name,note FROM projects WHERE id=?').bind(pid),
      db.prepare('SELECT id,parent_id,name,sort FROM nodes WHERE project_id=? ORDER BY sort,rowid').bind(pid),
      db.prepare(`SELECT node_id, ${STAT_COLS} FROM devices WHERE project_id=? AND status='normal' GROUP BY node_id`).bind(pid),
      db.prepare(`SELECT node_id, COUNT(*) c FROM issues WHERE project_id=? AND status!='已关闭' GROUP BY node_id`).bind(pid),
      db.prepare(`SELECT ${STAT_COLS} FROM devices WHERE project_id=? AND status='normal'`).bind(pid),
      db.prepare(`SELECT CASE WHEN done=0 THEN 0 ELSE done-1 END b, COUNT(*) c FROM devices WHERE project_id=? AND star>=1 AND status='normal' GROUP BY 1`).bind(pid),
      db.prepare(`SELECT (SELECT COUNT(*) FROM orders WHERE project_id=?1) orders, (SELECT COUNT(*) FROM quality_docs WHERE project_id=?1) docs,
        (SELECT COUNT(*) FROM issues WHERE project_id=?1 AND status!='已关闭') open_issues, (SELECT COUNT(*) FROM issues WHERE project_id=?1) all_issues`).bind(pid),
      db.prepare('SELECT id,name FROM projects ORDER BY created_at'),
      // 母项汇总：母项清单总量 / 已拆到子项 / 未拆分 / 子项里不在母项清单的（只在导过母项清单时有意义）
      db.prepare(`SELECT COUNT(*) total, SUM(src='mother') mother_total, SUM(src='mother' AND node_id!='') split, SUM(node_id='') unsplit,
        SUM(node_id!='' AND (src IS NULL OR src!='mother')) outside, SUM(node_id='' AND star>=1) unsplit_key FROM devices WHERE project_id=?`).bind(pid),
    ]);
    const p = pj.results[0];
    if (!p) return fail(404, '没有这个项目');
    const S = {}; ns.results.forEach(r => { S[r.node_id] = r; });
    const I = {}; is.results.forEach(r => { I[r.node_id] = r.c; });
    const stage = [0, 0, 0, 0, 0, 0, 0]; sg.results.forEach(r => { stage[r.b] = r.c; });
    return json({
      ok: true, project: p, all: allp.results, stats: tot.results[0], stage, counts: cnt.results[0],
      split: Object.fromEntries(Object.entries(sp.results[0] || {}).map(([k, v]) => [k, v || 0])),
      nodes: nodes.results.map(n => ({ ...n, ...(S[n.id] || { total: 0, key: 0, main: 0, arrived: 0, accepted: 0, handed: 0 }), issues: I[n.id] || 0 })),
    });
  }

  if (path === 'devices') {
    const pid = url.searchParams.get('project');
    let nodes = [];
    if (pid && url.searchParams.get('node')) nodes = (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(pid).all()).results;
    const { where, binds } = devWhere(url, nodes);
    const limit = Math.min(500, Number(url.searchParams.get('limit')) || 60);
    const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
    const [tot, list] = await db.batch([
      db.prepare(`SELECT COUNT(*) c FROM devices d ${where}`).bind(...binds),
      db.prepare(`SELECT d.id,d.n,d.name,d.model,d.sn,d.star,d.done,d.status,d.node_id,d.project_id,d.order_id,d.extra_json,
        (SELECT COUNT(*) FROM issues i WHERE i.device_id=d.id AND i.status!='已关闭') oi,
        EXISTS(SELECT 1 FROM quality_doc_devices x WHERE x.device_id=d.id) cov
        FROM devices d ${where} ORDER BY d.n LIMIT ${limit} OFFSET ${offset}`).bind(...binds),
    ]);
    return json({ ok: true, total: tot.results[0].c, items: list.results, offset, limit });
  }

  if ((m = path.match(/^device\/([^/]+)$/))) {
    const id = decodeURIComponent(m[1]).toUpperCase();
    const d = await db.prepare(`SELECT d.*, n.name node_name, n.parent_id, p.name project_name, o.order_no, o.status order_status, o.contract_qty,
        b.batch_no, b.carrier, b.vehicle, b.seal_no, b.shipped_at
      FROM devices d JOIN projects p ON p.id=d.project_id LEFT JOIN nodes n ON n.id=d.node_id
      LEFT JOIN orders o ON o.id=d.order_id LEFT JOIN batches b ON b.id=d.batch_id WHERE d.id=?`).bind(id).first();
    if (!d) return fail(404, '没有这台设备');
    const [ev, ph, is, docs, ts, ac, ho, pn, rc] = await db.batch([
      db.prepare('SELECT ts,actor,node,action,detail FROM events WHERE device_id=? ORDER BY ts,id').bind(id),
      db.prepare('SELECT id,g,ts,demo,ct FROM photos WHERE device_id=? ORDER BY ts').bind(id),
      db.prepare('SELECT * FROM issues WHERE device_id=? ORDER BY id').bind(id),
      db.prepare(`SELECT q.doc_id id, d.title, d.doc_no, d.scope_type, d.scope_desc, d.file_key, d.file_ct, d.file_name, d.demo, d.ts,
        (SELECT COUNT(*) FROM quality_doc_devices x WHERE x.doc_id=q.doc_id) cnt FROM quality_doc_devices q JOIN quality_docs d ON d.id=q.doc_id WHERE q.device_id=?`).bind(id),
      db.prepare('SELECT * FROM tests WHERE device_id=? ORDER BY ts').bind(id),
      db.prepare('SELECT * FROM acceptances WHERE device_id=?').bind(id),
      db.prepare('SELECT * FROM handovers WHERE device_id=?').bind(id),
      db.prepare('SELECT name FROM nodes WHERE id=?').bind(d.parent_id || ''),
      db.prepare(`SELECT r.id, r.ts, i.result FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id WHERE i.device_id=? ORDER BY r.ts`).bind(id),
    ]);
    const gate = (await gateBulk(db, [d]))[id];
    let check = null, ai = null;
    try { check = d.check_json ? JSON.parse(d.check_json) : null; } catch { /* 忽略 */ }
    try { ai = d.ai_json ? JSON.parse(d.ai_json) : null; } catch { /* 忽略 */ }
    const { check_json, ai_json, ...dev } = d;
    return json({
      ok: true, dev: { ...dev, mother_name: pn.results[0] ? pn.results[0].name : null }, check, ai, events: ev.results, photos: ph.results, issues: is.results,
      docs: docs.results, tests: ts.results, acceptance: ac.results[0] || null, handover: ho.results[0] || null, receipts: rc.results, gate,
    });
  }

  if (path === 'orders') {
    const pid = url.searchParams.get('project');
    if (!pid) return fail(400, '缺项目');
    let nodes = [];
    const node = url.searchParams.get('node');
    if (node) nodes = (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(pid).all()).results;
    const nw = node ? ` AND o.node_id IN ${IDS}` : '';
    const nb = node ? [JSON.stringify(scopeIds(nodes, node))] : [];
    const [os, rc, bt] = await db.batch([
      db.prepare(`SELECT o.*, n.name node_name,
        (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1) sup,
        (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1 AND d.done>=3) arrived,
        (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1 AND d.done=0) unshipped
        FROM orders o LEFT JOIN nodes n ON n.id=o.node_id WHERE o.project_id=?${nw} ORDER BY o.created_at, o.order_no`).bind(pid, ...nb),
      db.prepare(`SELECT r.* FROM receipts r WHERE r.order_id IN (SELECT id FROM orders WHERE project_id=?) ORDER BY r.ts`).bind(pid),
      db.prepare(`SELECT * FROM batches WHERE order_id IN (SELECT id FROM orders WHERE project_id=?) ORDER BY shipped_at`).bind(pid),
    ]);
    const orders = os.results.map(o => ({ ...o, total: Math.max(o.contract_qty || 0, o.sup), receipts: rc.results.filter(r => r.order_id === o.id), batches: bt.results.filter(b => b.order_id === o.id) }));
    return json({ ok: true, orders });
  }

  if ((m = path.match(/^order\/([^/]+)$/))) {
    const oid = decodeURIComponent(m[1]);
    const o = await db.prepare(`SELECT o.*, n.name node_name, p.name project_name FROM orders o LEFT JOIN nodes n ON n.id=o.node_id JOIN projects p ON p.id=o.project_id WHERE o.id=?`).bind(oid).first();
    if (!o) return fail(404, '没有这个订单');
    const [ds, rc, ri, bt] = await db.batch([
      db.prepare(`SELECT id,n,name,model,sn,star,done,status,batch_id FROM devices WHERE order_id=? AND star>=1 ORDER BY n`).bind(oid),
      db.prepare('SELECT * FROM receipts WHERE order_id=? ORDER BY ts').bind(oid),
      db.prepare(`SELECT i.receipt_id, i.device_id, i.result FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id WHERE r.order_id=?`).bind(oid),
      db.prepare('SELECT * FROM batches WHERE order_id=? ORDER BY shipped_at').bind(oid),
    ]);
    const arrived = ds.results.filter(d => d.done >= 3).length;
    return json({ ok: true, order: { ...o, sup: ds.results.length, total: Math.max(o.contract_qty || 0, ds.results.length), arrived }, devices: ds.results, receipts: rc.results, items: ri.results, batches: bt.results });
  }

  if (path === 'quality') {
    const pid = url.searchParams.get('project');
    if (!pid) return fail(400, '缺项目');
    const node = url.searchParams.get('node');
    let nodes = [];
    if (node) nodes = (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(pid).all()).results;
    const nb = node ? [JSON.stringify(scopeIds(nodes, node))] : [];
    const nwDev = node ? ` AND d.node_id IN ${IDS}` : '';
    const [docs, stat, miss] = await db.batch([
      db.prepare(`SELECT q.*, (SELECT COUNT(*) FROM quality_doc_devices x WHERE x.doc_id=q.id) cnt FROM quality_docs q WHERE q.project_id=?
        ${node ? `AND EXISTS(SELECT 1 FROM quality_doc_devices x JOIN devices d ON d.id=x.device_id WHERE x.doc_id=q.id AND d.node_id IN ${IDS})` : ''} ORDER BY q.ts DESC`).bind(pid, ...nb),
      db.prepare(`SELECT COUNT(*) total, SUM(EXISTS(SELECT 1 FROM quality_doc_devices x WHERE x.device_id=d.id)) cov FROM devices d
        WHERE d.project_id=? AND d.star>=1 AND d.done>=3 AND d.status='normal'${nwDev}`).bind(pid, ...nb),
      db.prepare(`SELECT d.id,d.name,d.model,d.sn,d.done,d.node_id FROM devices d WHERE d.project_id=? AND d.star>=1 AND d.done>=3 AND d.status='normal'${nwDev}
        AND NOT EXISTS(SELECT 1 FROM quality_doc_devices x WHERE x.device_id=d.id) ORDER BY d.n LIMIT 80`).bind(pid, ...nb),
    ]);
    return json({ ok: true, docs: docs.results, total: stat.results[0].total, cov: stat.results[0].cov || 0, missing: miss.results });
  }

  if (path === 'acceptance') {
    const pid = url.searchParams.get('project');
    if (!pid) return fail(400, '缺项目');
    const node = url.searchParams.get('node');
    let nodes = [];
    if (node) nodes = (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(pid).all()).results;
    const nb = node ? [JSON.stringify(scopeIds(nodes, node))] : [];
    const nw = node ? ` AND d.node_id IN ${IDS}` : '';
    const base = `FROM devices d WHERE d.project_id=? AND d.star>=1 AND d.status='normal'${nw}`;
    const [cnt, five, six] = await db.batch([
      db.prepare(`SELECT SUM(done=3) wait_open, SUM(done=4) testing, SUM(done=5) at_gate, SUM(done=6) accepted, SUM(done=7) handed ${base}`).bind(pid, ...nb),
      db.prepare(`SELECT d.* ${base} AND d.done=5 ORDER BY d.n LIMIT 150`).bind(pid, ...nb),
      db.prepare(`SELECT d.id,d.name,d.model,d.sn,d.done,d.n ${base} AND d.done>=6 ORDER BY d.done, d.n DESC LIMIT 60`).bind(pid, ...nb),
    ]);
    const gates = await gateBulk(db, five.results);
    const gated = five.results.map(d => ({ id: d.id, n: d.n, name: d.name, model: d.model, sn: d.sn, done: d.done, ok: gates[d.id].ok, missing: gates[d.id].missing }));
    return json({ ok: true, counts: cnt.results[0], ready: gated.filter(d => d.ok), blocked: gated.filter(d => !d.ok), done: six.results });
  }

  if (path === 'issues') {
    const w = []; const b = [];
    const q = url.searchParams;
    if (q.get('project')) { w.push('i.project_id=?'); b.push(q.get('project')); }
    if (q.get('node')) {
      const pid = q.get('project');
      const nodes = pid ? (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(pid).all()).results : [];
      w.push(`i.node_id IN ${IDS}`); b.push(JSON.stringify(scopeIds(nodes, q.get('node'))));
    }
    if (q.get('dev')) { w.push('i.device_id=?'); b.push(q.get('dev')); }
    if (q.get('status') && q.get('status') !== 'all') { w.push('i.status=?'); b.push(q.get('status')); }
    const lim = Math.min(300, Number(q.get('limit')) || 100);
    const r = await db.prepare(`SELECT i.*, d.name dev_name, d.model dev_model, p.name project_name, n.name node_name FROM issues i
      LEFT JOIN devices d ON d.id=i.device_id LEFT JOIN projects p ON p.id=i.project_id LEFT JOIN nodes n ON n.id=i.node_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY (i.status='已关闭'), i.id DESC LIMIT ${lim}`).bind(...b).all();
    const c = await db.prepare(`SELECT status, COUNT(*) c FROM issues ${q.get('project') ? 'WHERE project_id=?' : ''} GROUP BY status`).bind(...(q.get('project') ? [q.get('project')] : [])).all();
    return json({ ok: true, issues: r.results, counts: Object.fromEntries(c.results.map(x => [x.status, x.c])) });
  }

  if (path === 'workbench') {
    const [po, d2, d3, five, oi, ev, cnt] = await db.batch([
      db.prepare(`SELECT o.id, o.order_no, p.name project_name, n.name node_name,
        (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1) sup,
        (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1 AND d.done>=3) arrived, o.contract_qty
        FROM orders o JOIN projects p ON p.id=o.project_id LEFT JOIN nodes n ON n.id=o.node_id WHERE o.status='partial' ORDER BY o.created_at LIMIT 8`),
      db.prepare(`SELECT id,name,model FROM devices WHERE star>=1 AND status='normal' AND done=2 ORDER BY n LIMIT 6`),
      db.prepare(`SELECT id,name,model FROM devices WHERE star>=1 AND status='normal' AND done=3 ORDER BY n LIMIT 6`),
      db.prepare(`SELECT * FROM devices WHERE star>=1 AND status='normal' AND done=5 ORDER BY n LIMIT 150`),
      db.prepare(`SELECT i.id,i.title,i.device_id,i.status,i.ts FROM issues i WHERE i.status!='已关闭' ORDER BY i.id DESC LIMIT 6`),
      db.prepare(`SELECT e.ts,e.actor,e.device_id,e.node,e.action,e.detail FROM events e WHERE e.device_id IS NOT NULL ORDER BY e.ts DESC, e.id DESC LIMIT 8`),
      db.prepare(`SELECT (SELECT COUNT(*) FROM devices WHERE star>=1 AND status='normal' AND done=2) wait_receive,
        (SELECT COUNT(*) FROM devices WHERE star>=1 AND status='normal' AND done=3) wait_sn,
        (SELECT COUNT(*) FROM devices WHERE star>=1 AND status='normal' AND done=4) testing,
        (SELECT COUNT(*) FROM orders WHERE status='partial') partial_orders,
        (SELECT COUNT(*) FROM issues WHERE status!='已关闭') open_issues`),
    ]);
    const gates = await gateBulk(db, five.results);
    const g = five.results.map(d => ({ id: d.id, name: d.name, model: d.model, ok: gates[d.id].ok, missing: gates[d.id].missing }));
    return json({
      ok: true, counts: { ...cnt.results[0], ready: g.filter(x => x.ok).length, blocked: g.filter(x => !x.ok).length },
      partial_orders: po.results, wait_receive: d2.results, wait_sn: d3.results, ready: g.filter(x => x.ok).slice(0, 6), blocked: g.filter(x => !x.ok).slice(0, 6), issues: oi.results, events: ev.results,
    });
  }

  if (path === 'reports') {
    const [pj, ns, nd, is, kinds, docs, un] = await db.batch([
      db.prepare('SELECT id,name FROM projects ORDER BY created_at'),
      db.prepare(`SELECT project_id, ${STAT_COLS} FROM devices WHERE status='normal' GROUP BY project_id`),
      db.prepare(`SELECT n.id, n.name, n.project_id, n.parent_id, m.name mother,
        COUNT(d.id) key, SUM(d.done>=3) arrived, SUM(d.done>=6) accepted, SUM(d.done=7) handed
        FROM nodes n LEFT JOIN nodes m ON m.id=n.parent_id LEFT JOIN devices d ON d.node_id=n.id AND d.star>=1 AND d.status='normal'
        WHERE NOT EXISTS(SELECT 1 FROM nodes c WHERE c.parent_id=n.id) GROUP BY n.id ORDER BY n.project_id, COALESCE(m.sort, n.sort), n.sort`),
      db.prepare(`SELECT project_id, status, COUNT(*) c FROM issues GROUP BY project_id, status`),
      db.prepare(`SELECT kind, COUNT(*) c FROM issues GROUP BY kind`),
      db.prepare(`SELECT project_id, COUNT(*) total, SUM(EXISTS(SELECT 1 FROM quality_doc_devices x WHERE x.device_id=d.id)) cov FROM devices d WHERE star>=1 AND done>=3 AND status='normal' GROUP BY project_id`),
      db.prepare(`SELECT project_id, SUM(node_id='') unsplit, SUM(src='mother') mother_total FROM devices GROUP BY project_id`),
    ]);
    const UN = {}; un.results.forEach(r => { UN[r.project_id] = r; });
    const S = {}; ns.results.forEach(r => { S[r.project_id] = r; });
    const D = {}; docs.results.forEach(r => { D[r.project_id] = r; });
    const projects = pj.results.map(p => {
      const it = is.results.filter(x => x.project_id === p.id);
      return { ...p, ...(S[p.id] || {}), cert_total: (D[p.id] || {}).total || 0, cert_cov: (D[p.id] || {}).cov || 0, unsplit: (UN[p.id] || {}).unsplit || 0, mother_total: (UN[p.id] || {}).mother_total || 0, issues: Object.fromEntries(it.map(x => [x.status, x.c])) };
    });
    return json({ ok: true, projects, nodes: nd.results, kinds: kinds.results });
  }

  if (path === 'templates') {
    const r = await db.prepare('SELECT * FROM templates ORDER BY ts').all();
    return json({ ok: true, templates: r.results });
  }

  if (path === 'export-data') {
    const q = url.searchParams;
    const pid = q.get('project');
    if (!pid) return fail(400, '缺项目');
    const w = ['d.project_id=?', 'd.star>=1']; const b = [pid];
    let scopeName = '全部子项';
    if (q.get('order')) {
      w.push('d.order_id=?'); b.push(q.get('order'));
      const o = await db.prepare('SELECT order_no FROM orders WHERE id=?').bind(q.get('order')).first();
      scopeName = o ? '订单 ' + o.order_no : '订单';
    } else if (q.get('node')) {
      const nodes = (await db.prepare('SELECT id,parent_id,name FROM nodes WHERE project_id=?').bind(pid).all()).results;
      w.push(`d.node_id IN ${IDS}`); b.push(JSON.stringify(scopeIds(nodes, q.get('node'))));
      const nn = nodes.find(x => x.id === q.get('node')); scopeName = nn ? nn.name : '子项';
    }
    const [p, rows] = await db.batch([
      db.prepare('SELECT name FROM projects WHERE id=?').bind(pid),
      db.prepare(`SELECT d.id,d.n,d.name,d.model,d.sn,d.star,d.done,d.status, n.name child, m.name mother, o.order_no,
        (SELECT MAX(e.ts) FROM events e WHERE e.device_id=d.id AND e.node='到货') arrive_ts,
        (SELECT title FROM quality_docs q JOIN quality_doc_devices x ON x.doc_id=q.id WHERE x.device_id=d.id LIMIT 1) cert,
        (SELECT ts FROM acceptances a WHERE a.device_id=d.id) acc_ts
        FROM devices d LEFT JOIN nodes n ON n.id=d.node_id LEFT JOIN nodes m ON m.id=n.parent_id LEFT JOIN orders o ON o.id=d.order_id
        WHERE ${w.join(' AND ')} ORDER BY d.n LIMIT 1500`).bind(...b),
    ]);
    return json({ ok: true, project: p.results[0] ? p.results[0].name : '', scope: scopeName, rows: rows.results });
  }

  return null;
}
