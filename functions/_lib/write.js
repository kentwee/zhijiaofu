// 写接口（全部需要操作口令）
import { json, fail, GROUPS, PHOTO_GROUPS, NODES, MAX_PHOTO, nowTs, rid, devIdOf, bulkStmt, chunk, chat, parseJsonLoose, toBase64, norm, diffPositions, verify } from './util.js';
import { gateBulk } from './gate.js';
import { applySeed } from './seedrun.js';

const IDS1 = `(SELECT value FROM json_each(?1))`;
const EV_COLS = ['ts', 'actor', 'project_id', 'device_id', 'node', 'action', 'detail'];
const ISS_COLS = ['project_id', 'node_id', 'device_id', 'kind', 'status', 'title', 'detail', 'src', 'ts', 'upd'];

const evRow = (ts, actor, d, node, action, detail) => [ts, actor, d.project_id, d.id, node, action, detail || ''];
const evStmt = (db, ts, actor, d, node, action, detail) =>
  db.prepare('INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,?,?,?,?)').bind(...evRow(ts, actor, d, node, action, detail));
const getDev = (db, id) => db.prepare('SELECT * FROM devices WHERE id=?').bind(String(id || '').toUpperCase()).first();
// 清单扩展列（单位、生产厂家、自定义列）：表头原样当键，最多 12 列、每格 120 字
function extraJson(x) {
  if (!x || typeof x !== 'object') return null;
  const o = {};
  for (const [k, v] of Object.entries(x).slice(0, 12)) {
    const kk = String(k || '').trim().slice(0, 30), vv = String(v ?? '').trim().slice(0, 120);
    if (kk && vv) o[kk] = vv;
  }
  return Object.keys(o).length ? JSON.stringify(o) : null;
}
const body = async request => { try { return await request.json(); } catch { return {}; } };

async function orderStatusRefresh(db, orderId, now) {
  if (!orderId) return null;
  const o = await db.prepare(`SELECT o.id, o.status, o.contract_qty,
    (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1) sup,
    (SELECT COUNT(*) FROM devices d WHERE d.order_id=o.id AND d.star>=1 AND d.done>=3) arrived FROM orders o WHERE o.id=?`).bind(orderId).first();
  if (!o) return null;
  const total = Math.max(o.contract_qty || 0, o.sup);
  if (o.status !== 'closed_short') {
    const st = o.arrived >= total ? 'complete' : o.arrived > 0 ? 'partial' : 'open';
    if (st !== o.status) await db.prepare('UPDATE orders SET status=? WHERE id=?').bind(st, orderId).run();
  }
  return { arrived: o.arrived, total, remaining: Math.max(0, total - o.arrived) };
}

export async function writeRoute({ env, request }, path, url, actor) {
  const db = env.DB;
  const now = nowTs();
  let m;

  if (path === 'auth') return json({ ok: true });
  if (path === 'ai/ping') {
    if (!env.AI_KEY) return fail(500, 'AI 还没配置钥匙');
    const q = String((await body(request)).q || '').slice(0, 200) || '用一句话介绍你自己，并说说你在智交付平台里能帮工程师做什么。';
    const t0 = Date.now();
    let text;
    try {
      text = await chat(env, env.AI_TEXT_MODEL, [
        { role: 'system', content: '你是「智交付」平台的 AI 助手 NANA，会读设备铭牌、给设备写交付批注。回答用大白话中文，不超过 60 字。' },
        { role: 'user', content: q },
      ], 200, '连接测试');
    } catch (e) { return json({ ok: false, error: e.message }, e.status || 502); }
    return json({ ok: true, text: String(text || '').trim(), ms: Date.now() - t0 });
  }

  if (path === 'ai/ask') return nanaAsk(env, await body(request));

  if (path === 'reset') {
    const [a, b, c] = await db.batch([
      db.prepare(`SELECT id FROM photos WHERE demo=0 LIMIT 40`),
      db.prepare(`SELECT file_key FROM quality_docs WHERE demo=0 LIMIT 20`),
      db.prepare(`SELECT file_key FROM templates WHERE kind='upload' LIMIT 20`),
    ]);
    const keys = [...a.results.map(r => 'ph:' + r.id), ...b.results.map(r => r.file_key), ...c.results.map(r => r.file_key)].filter(Boolean).slice(0, 30);
    await applySeed(env, now);
    await Promise.all(keys.map(k => env.ZJF.delete(k).catch(() => null)));
    return json({ ok: true, removedFiles: keys.length });
  }

  /* ---------- 项目 / 子项 ---------- */
  if (path === 'project/edit') {
    const b = await body(request);
    const name = String(b.name || '').trim().slice(0, 60);
    if (!b.id || !name) return fail(400, '项目名称不能为空');
    const p = await db.prepare('SELECT name FROM projects WHERE id=?').bind(b.id).first();
    if (!p) return fail(404, '没有这个项目');
    await db.batch([
      db.prepare('UPDATE projects SET name=?, note=? WHERE id=?').bind(name, String(b.note || '').slice(0, 200), b.id),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,NULL,'project',?)`).bind(now, actor, b.id, p.name === name ? '修改项目备注' : `项目改名：${p.name} → ${name}`),
    ]);
    return json({ ok: true });
  }
  if (path === 'project/delete') {
    const b = await body(request);
    const p = await db.prepare('SELECT name FROM projects WHERE id=?').bind(b.id || '').first();
    if (!p) return fail(404, '没有这个项目');
    // 先记下要清掉的照片和文件，删完表再清 KV
    const [ph, qd] = await db.batch([
      db.prepare('SELECT id FROM photos WHERE device_id IN (SELECT id FROM devices WHERE project_id=?) LIMIT 200').bind(b.id),
      db.prepare('SELECT file_key FROM quality_docs WHERE project_id=? AND file_key IS NOT NULL LIMIT 100').bind(b.id),
    ]);
    const DEV = 'SELECT id FROM devices WHERE project_id=?', ORD = 'SELECT id FROM orders WHERE project_id=?';
    const q = sql => db.prepare(sql).bind(b.id);
    await db.batch([
      q(`DELETE FROM receipt_items WHERE receipt_id IN (SELECT id FROM receipts WHERE order_id IN (${ORD}))`),
      q(`DELETE FROM receipts WHERE order_id IN (${ORD})`),
      q(`DELETE FROM batches WHERE order_id IN (${ORD})`),
      q(`DELETE FROM photos WHERE device_id IN (${DEV})`),
      q(`DELETE FROM quality_doc_devices WHERE doc_id IN (SELECT id FROM quality_docs WHERE project_id=?)`),
      q('DELETE FROM quality_docs WHERE project_id=?'),
      q(`DELETE FROM tests WHERE device_id IN (${DEV})`),
      q(`DELETE FROM acceptances WHERE device_id IN (${DEV})`),
      q(`DELETE FROM handovers WHERE device_id IN (${DEV})`),
      q('DELETE FROM issues WHERE project_id=?'),
      q('DELETE FROM events WHERE project_id=?'),
      q('DELETE FROM devices WHERE project_id=?'),
      q('DELETE FROM orders WHERE project_id=?'),
      q('DELETE FROM nodes WHERE project_id=?'),
      q('DELETE FROM projects WHERE id=?'),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,NULL,NULL,NULL,'project',?)`).bind(now, actor, `删除项目：${p.name}`),
    ]);
    const keys = [...ph.results.map(r => 'ph:' + r.id), ...qd.results.map(r => r.file_key)].filter(Boolean);
    await Promise.all(keys.map(k => env.ZJF.delete(k).catch(() => null)));
    return json({ ok: true });
  }
  if (path === 'project') {
    const b = await body(request);
    const name = String(b.name || '').trim().slice(0, 60);
    if (!name) return fail(400, '项目名称不能为空');
    const id = rid('P');
    await db.batch([
      db.prepare('INSERT INTO projects(id,name,note,created_at) VALUES(?,?,?,?)').bind(id, name, '', now),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,NULL,'project',?)`).bind(now, actor, id, '新建项目'),
    ]);
    return json({ ok: true, id });
  }
  if (path === 'node') {
    const b = await body(request);
    const name = String(b.name || '').trim().slice(0, 60);
    if (!name || !b.project_id) return fail(400, '名称和项目不能为空');
    if (b.parent_id) {
      const p = await db.prepare('SELECT id FROM nodes WHERE id=? AND project_id=?').bind(b.parent_id, b.project_id).first();
      if (!p) return fail(404, '上级不存在');
    }
    const id = rid('N');
    const sort = (await db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM nodes WHERE project_id=?').bind(b.project_id).first()).s;
    await db.prepare('INSERT INTO nodes(id,project_id,parent_id,name,sort) VALUES(?,?,?,?,?)').bind(id, b.project_id, b.parent_id || null, name, sort).run();
    return json({ ok: true, id });
  }

  if (path === 'node/edit') {
    const b = await body(request);
    const name = String(b.name || '').trim().slice(0, 60);
    if (!b.id || !name) return fail(400, '名称不能为空');
    const n = await db.prepare('SELECT project_id,name FROM nodes WHERE id=?').bind(b.id).first();
    if (!n) return fail(404, '没有这个母项/子项');
    await db.batch([
      db.prepare('UPDATE nodes SET name=? WHERE id=?').bind(name, b.id),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,?,'project',?)`).bind(now, actor, n.project_id, b.id, `改名：${n.name} → ${name}`),
    ]);
    return json({ ok: true });
  }
  if (path === 'node/delete') {
    // 删母项连带删它下面所有子项；里面的设备、订单、照片、验收记录一起删
    const b = await body(request);
    const n = await db.prepare('SELECT project_id,name FROM nodes WHERE id=?').bind(b.id || '').first();
    if (!n) return fail(404, '没有这个母项/子项');
    const all = (await db.prepare('SELECT id,parent_id FROM nodes WHERE project_id=?').bind(n.project_id).all()).results;
    const ids = [b.id];
    for (let i = 0; i < ids.length; i++) all.forEach(x => { if (x.parent_id === ids[i]) ids.push(x.id); });
    const J = JSON.stringify(ids), IN = '(SELECT value FROM json_each(?1))';
    const DEV = `SELECT id FROM devices WHERE node_id IN ${IN}`, ORD = `SELECT id FROM orders WHERE node_id IN ${IN}`;
    const ph = await db.prepare(`SELECT id FROM photos WHERE device_id IN (${DEV} AND (src IS NULL OR src!='mother')) LIMIT 200`).bind(J).all();
    const q = sql => db.prepare(sql).bind(J);
    const cnt = await db.prepare(`SELECT COUNT(*) c, SUM(src='mother') back FROM devices WHERE node_id IN ${IN}`).bind(J).first();
    await db.batch([
      // 从母项清单拆过来的设备不删，退回母项清单（未拆分）；只删子项里自己新建的
      q(`UPDATE devices SET node_id='', order_id=NULL, batch_id=NULL, updated_at=${Number(now)} WHERE src='mother' AND node_id IN ${IN}`),
      q(`DELETE FROM receipt_items WHERE receipt_id IN (SELECT id FROM receipts WHERE order_id IN (${ORD}))`),
      q(`DELETE FROM receipts WHERE order_id IN (${ORD})`),
      q(`DELETE FROM batches WHERE order_id IN (${ORD})`),
      q(`DELETE FROM receipt_items WHERE device_id IN (${DEV})`),
      q(`DELETE FROM photos WHERE device_id IN (${DEV})`),
      q(`DELETE FROM quality_doc_devices WHERE device_id IN (${DEV})`),
      q(`DELETE FROM tests WHERE device_id IN (${DEV})`),
      q(`DELETE FROM acceptances WHERE device_id IN (${DEV})`),
      q(`DELETE FROM handovers WHERE device_id IN (${DEV})`),
      q(`DELETE FROM issues WHERE node_id IN ${IN} OR device_id IN (${DEV})`),
      q(`DELETE FROM events WHERE device_id IN (${DEV})`),
      q(`DELETE FROM devices WHERE node_id IN ${IN}`),
      q(`DELETE FROM orders WHERE node_id IN ${IN}`),
      q(`DELETE FROM nodes WHERE id IN ${IN}`),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,NULL,'project',?)`).bind(now, actor, n.project_id, `删除${ids.length > 1 ? '母项' : ''}「${n.name}」，连带 ${ids.length - 1} 个子项、${cnt.c - (cnt.back || 0)} 台设备${cnt.back ? `，${cnt.back} 台退回母项清单` : ''}`),
    ]);
    await Promise.all(ph.results.map(r => env.ZJF.delete('ph:' + r.id).catch(() => null)));
    return json({ ok: true, nodes: ids.length, devices: cnt.c - (cnt.back || 0), back: cnt.back || 0 });
  }

  /* ---------- 清单导入 ---------- */
  if (path === 'import') {
    // 2026-11-10 第二批：项目本身就是母项。to_mother=true → 导进母项清单（node_id 存空串、src='mother'）；
    // 导进子项时，如果母项清单里还有没拆的设备，序列号（或名称+型号）对得上的就从母项清单「拆」过来，不重复建设备。
    const b = await body(request);
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!b.project_id) return fail(400, '请选择项目');
    if (!rows.length) return fail(400, '没有可导入的行');
    if (rows.length > 2000) return fail(400, '一次最多导入 2000 台，请拆开导入');
    const prj = await db.prepare('SELECT id FROM projects WHERE id=?').bind(b.project_id).first();
    if (!prj) return fail(404, '没有这个项目');
    const toMother = !!b.to_mother && !b.node_id;
    const [nodesR, ordersR, maxR, poolR] = await db.batch([
      db.prepare('SELECT id,parent_id,name FROM nodes WHERE project_id=?').bind(b.project_id),
      db.prepare('SELECT id,node_id,order_no FROM orders WHERE project_id=?').bind(b.project_id),
      db.prepare('SELECT COALESCE(MAX(n),0) m FROM devices'),
      // 导子项：候选是母项清单里没拆的；导母项清单：候选是子项里已有、还没算进母项清单的（先导子项、后导总清单也不重复）
      toMother ? db.prepare(`SELECT id,name,model,sn,star FROM devices WHERE project_id=? AND node_id!='' AND (src IS NULL OR src!='mother') ORDER BY n`).bind(b.project_id)
        : db.prepare(`SELECT id,name,model,sn,star FROM devices WHERE project_id=? AND node_id='' ORDER BY n`).bind(b.project_id),
    ]);
    const nodes = nodesR.results;
    const nodeKey = {}; nodes.forEach(n => { nodeKey[(n.parent_id || '') + '|' + n.name] = n.id; });
    const newNodes = [];
    let sortSeq = nodes.length + 1;
    const ensure = (parent, name) => {
      const k = (parent || '') + '|' + name;
      if (nodeKey[k]) return nodeKey[k];
      const id = rid('N');
      nodeKey[k] = id; newNodes.push([id, b.project_id, parent || null, name, sortSeq++]);
      return id;
    };
    if (b.node_id && !nodes.some(n => n.id === b.node_id)) return fail(400, '选的子项不属于这个项目');
    // 母项清单里没拆的设备，按序列号、按「名称|型号」各建一个队列，拆一台少一台
    const U = x => String(x || '').trim().toUpperCase();
    const bySn = {}, byNm = {}, taken = new Set();
    poolR.results.forEach(d => {
      if (d.sn) (bySn[U(d.sn)] ||= []).push(d);
      (byNm[U(d.name) + '|' + U(d.model)] ||= []).push(d);
    });
    const takeFrom = (list, ok) => { if (!list) return null; for (const d of list) if (!taken.has(d.id) && ok(d)) { taken.add(d.id); return d; } return null; };
    const orderKey = {}; ordersR.results.forEach(o => { orderKey[o.node_id + '|' + o.order_no] = o.id; });
    const newOrders = []; const orderAdd = {};
    let n0 = maxR.results[0].m;
    const devRows = []; const moves = []; const claims = []; const unplaced = [];
    let keyN = 0;
    for (const r of rows) {
      const name = String(r.name || '').trim().slice(0, 80);
      if (!name) continue;
      let target = null;
      const child = String(r.child || '').trim().slice(0, 60), mother = String(r.mother || '').trim().slice(0, 60);
      if (child) target = ensure(mother ? ensure(null, mother) : null, child);
      else if (mother) target = ensure(ensure(null, mother), '未分子项');
      else target = b.node_id || (toMother ? '' : null);
      if (target === null) { unplaced.push(name); continue; }
      const sn = U(r.sn).slice(0, 60);
      const model = String(r.model || '').slice(0, 60);
      // 导进子项：先在母项清单里找同一台
      let hit = null;
      if ((target !== '' || toMother) && poolR.results.length && !(toMother && target !== '')) {
        if (sn) hit = takeFrom(bySn[sn], () => true);
        if (!hit) hit = takeFrom(byNm[U(name) + '|' + U(model)], d => !sn || !d.sn);
      }
      if (hit && toMother) { claims.push(hit.id); if (Number(hit.star) >= 1) keyN++; continue; }
      let oid = null;
      const ono = String(r.order_no || '').trim().slice(0, 40);
      const star = hit ? Number(hit.star) || 0 : ([0, 1, 2].includes(Number(r.star)) ? Number(r.star) : 0);
      if (ono) {
        const k = target + '|' + ono;
        if (!orderKey[k]) { oid = rid('O'); orderKey[k] = oid; newOrders.push([oid, b.project_id, target, ono, '', 0, 'open', null, now, null]); }
        oid = orderKey[k];
        if (star >= 1) orderAdd[oid] = (orderAdd[oid] || 0) + 1;
      }
      if (star >= 1) keyN++;
      if (hit) { moves.push([hit.id, sn, oid, target]); continue; }
      n0++;
      const id = devIdOf(n0);
      devRows.push([id, n0, b.project_id, target, oid, null, name, model, String(r.spec || '').slice(0, 120), sn, star, 0, 'normal', 0, null, null, now, now, extraJson(r.extra), toMother ? 'mother' : null]);
    }
    if (unplaced.length) return fail(400, `有 ${unplaced.length} 行没有指定母项/子项，也没有选目标子项（例如「${unplaced[0]}」）`);
    if (!devRows.length && !moves.length && !claims.length) return fail(400, '没有有效的设备行（名称为空）');
    const st = [];
    if (newNodes.length) st.push(bulkStmt(db, 'nodes', ['id', 'project_id', 'parent_id', 'name', 'sort'], newNodes));
    if (newOrders.length) st.push(bulkStmt(db, 'orders', ['id', 'project_id', 'node_id', 'order_no', 'supplier', 'contract_qty', 'status', 'close_reason', 'created_at', 'closed_at'], newOrders));
    const DC = ['id', 'n', 'project_id', 'node_id', 'order_id', 'batch_id', 'name', 'model', 'spec', 'sn', 'star', 'done', 'status', 'sn_manual', 'check_json', 'ai_json', 'created_at', 'updated_at', 'extra_json', 'src'];
    chunk(devRows, 700).forEach(c => st.push(bulkStmt(db, 'devices', DC, c)));
    // 从母项清单拆到子项：换 node_id；母项清单里没序列号的补上；带订单号的挂到子项的订单
    chunk(moves, 500).forEach(c => st.push(db.prepare(`UPDATE devices SET
        node_id = (SELECT json_extract(value,'$[3]') FROM json_each(?1) WHERE json_extract(value,'$[0]')=devices.id),
        sn = CASE WHEN sn IS NULL OR sn='' THEN COALESCE((SELECT json_extract(value,'$[1]') FROM json_each(?1) WHERE json_extract(value,'$[0]')=devices.id), '') ELSE sn END,
        order_id = COALESCE((SELECT json_extract(value,'$[2]') FROM json_each(?1) WHERE json_extract(value,'$[0]')=devices.id), order_id),
        updated_at = ?2
      WHERE node_id='' AND id IN (SELECT json_extract(value,'$[0]') FROM json_each(?1))`).bind(JSON.stringify(c), now)));
    chunk(claims, 2000).forEach(c => st.push(db.prepare(`UPDATE devices SET src='mother', updated_at=?2 WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(c), now)));
    const adds = Object.entries(orderAdd);
    if (adds.length) st.push(db.prepare(`UPDATE orders SET contract_qty = contract_qty + (SELECT json_extract(value,'$[1]') FROM json_each(?1) WHERE json_extract(value,'$[0]')=orders.id) WHERE id IN (SELECT json_extract(value,'$[0]') FROM json_each(?1))`).bind(JSON.stringify(adds)));
    const where = toMother ? '母项清单' : '';
    st.push(db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,NULL,'import',?)`).bind(now, actor, b.project_id,
      `导入清单${where ? '（' + where + '）' : ''}：新建 ${devRows.length} 台${moves.length ? `，从母项清单拆分 ${moves.length} 台` : ''}${claims.length ? `，认领子项里已有的 ${claims.length} 台` : ''}（主设备/重点关注 ${keyN} 台），新建子项 ${newNodes.filter(x => x[2]).length || 0} 个`));
    await db.batch(st);
    return json({ ok: true, devices: devRows.length + moves.length + claims.length, created: devRows.length, moved: moves.length, claimed: claims.length, key: keyN, newNodes: newNodes.length, newOrders: newOrders.length,
      first: devRows[0] ? devRows[0][0] : (moves[0] || [])[0], last: devRows.length ? devRows[devRows.length - 1][0] : '' });
  }

  /* ---------- 星标 ---------- */
  if (path === 'stars') {
    const b = await body(request);
    const ids = Array.isArray(b.ids) ? b.ids.slice(0, 500) : [];
    if (![0, 1, 2].includes(b.star) || !ids.length) return fail(400, '参数不对');
    await db.prepare(`UPDATE devices SET star=?2, updated_at=?3 WHERE id IN ${IDS1}`).bind(JSON.stringify(ids), b.star, now).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^device\/([^/]+)\/star$/))) {
    const b = await body(request);
    if (![0, 1, 2].includes(b.star)) return fail(400, '星标档位不对');
    const d = await getDev(db, decodeURIComponent(m[1]));
    if (!d) return fail(404, '没有这台设备');
    await db.batch([
      db.prepare('UPDATE devices SET star=?, updated_at=? WHERE id=?').bind(b.star, now, d.id),
      evStmt(db, now, actor, d, null, 'star', `星标改为${['普通', '重点关注', '主设备'][b.star]}`),
    ]);
    if (d.order_id) await orderStatusRefresh(db, d.order_id, now);
    return json({ ok: true });
  }

  /* ---------- 设备节点 ---------- */
  if ((m = path.match(/^device\/([^/]+)\/advance$/))) {
    const d = await getDev(db, decodeURIComponent(m[1]));
    if (!d) return fail(404, '没有这台设备');
    if (d.star < 1) return fail(400, '这是普通设备，不进交付监管。先把它标成「重点关注」或「主设备」。');
    if (d.status !== 'normal') return fail(400, '这台已因关单被标为少到，不再推进');
    const next = NODES[d.done];
    if (!next) return fail(400, '这台已经全部完成');
    if (['到货', '验收', '移交'].includes(next)) return fail(400, `「${next}」要走专门的操作（到货签收 / 验收 / 移交）`);
    let note = { 发货: '已发货', 运输: '运输中 · 示例物流', 开箱核对: '开箱完成，序列号已核对', 通电测试: '通电测试完成' }[next];
    if (next === '开箱核对') {
      let ck = null; try { ck = d.check_json ? JSON.parse(d.check_json) : null; } catch { /* 忽略 */ }
      if (!(d.sn_manual || (ck && ck.sn_ok === true))) return fail(400, '先核对序列号：拍铭牌让 AI 核对，或人工确认一致。');
    }
    if (next === '通电测试') {
      const t = await db.prepare(`SELECT COUNT(*) c, SUM(result='fail') f, SUM(result='pending') n FROM tests WHERE device_id=?`).bind(d.id).first();
      if (!t.c) return fail(400, '还没有登记测试项。先登记至少一项通电测试。');
      if (t.f) return fail(400, `有 ${t.f} 项测试未通过，处理后才能完成通电测试。`);
      if (t.n) return fail(400, `还有 ${t.n} 项测试没出结果。`);
    }
    const r = await db.prepare('UPDATE devices SET done=done+1, updated_at=? WHERE id=? AND done=?').bind(now, d.id, d.done).run();
    if (!r.meta.changes) return fail(409, '这台刚刚被别人推进过，请刷新');
    await evStmt(db, now, actor, d, next, 'advance', note).run();
    return json({ ok: true, done: d.done + 1 });
  }
  if ((m = path.match(/^device\/([^/]+)\/sn-confirm$/))) {
    const d = await getDev(db, decodeURIComponent(m[1]));
    if (!d) return fail(404, '没有这台设备');
    await db.batch([
      db.prepare('UPDATE devices SET sn_manual=1, updated_at=? WHERE id=?').bind(now, d.id),
      evStmt(db, now, actor, d, '开箱核对', 'sn-manual', '人工确认序列号与清单一致'),
    ]);
    return json({ ok: true });
  }
  if ((m = path.match(/^device\/([^/]+)\/accept$/))) {
    const b = await body(request);
    const d = await getDev(db, decodeURIComponent(m[1]));
    if (!d) return fail(404, '没有这台设备');
    if (d.star < 1) return fail(400, '普通设备不进验收');
    if (d.done !== 5) return fail(400, d.done < 5 ? '还没完成通电测试，不能验收' : '这台已验收');
    const gate = (await gateBulk(db, [d]))[d.id];
    if (!gate.ok) return fail(422, '验收被拦住：资料没齐', { gate });
    const sheet = b.sheet ? await db.prepare(`SELECT id FROM photos WHERE id=? AND device_id=? AND g='验收单'`).bind(b.sheet, d.id).first() : null;
    if (!sheet) return fail(400, '请先上传签字验收单照片');
    const [r] = await db.batch([
      db.prepare('UPDATE devices SET done=6, updated_at=? WHERE id=? AND done=5').bind(now, d.id),
      db.prepare('INSERT OR REPLACE INTO acceptances(id,device_id,ts,actor,sheet_photo,sheet_demo,note) VALUES(?,?,?,?,?,0,?)').bind('A-' + d.id, d.id, now, actor, sheet.id, String(b.note || '')),
      evStmt(db, now, actor, d, '验收', 'advance', '验收通过，签字验收单已上传'),
    ]);
    return json({ ok: true });
  }
  if ((m = path.match(/^device\/([^/]+)\/handover$/))) {
    const b = await body(request);
    const d = await getDev(db, decodeURIComponent(m[1]));
    if (!d) return fail(404, '没有这台设备');
    if (d.done < 6) return fail(400, '必须先验收才能移交');
    if (d.done >= 7) return fail(400, '这台已移交');
    const receiver = String(b.receiver || '').trim().slice(0, 40);
    if (!receiver) return fail(400, '请填接收方');
    const ac = await db.prepare('SELECT id FROM acceptances WHERE device_id=?').bind(d.id).first();
    if (!ac) return fail(400, '没有验收记录，不能移交');
    await db.batch([
      db.prepare('UPDATE devices SET done=7, updated_at=? WHERE id=? AND done=6').bind(now, d.id),
      db.prepare('INSERT OR REPLACE INTO handovers(id,device_id,ts,actor,receiver,note) VALUES(?,?,?,?,?,?)').bind('H-' + d.id, d.id, now, actor, receiver, String(b.note || '')),
      evStmt(db, now, actor, d, '移交', 'advance', `移交${receiver}，签收完成`),
    ]);
    return json({ ok: true });
  }

  /* ---------- 发货 / 运输 / 到货签收 ---------- */
  if (path === 'ship') {
    const b = await body(request);
    const ids = Array.isArray(b.dev_ids) ? b.dev_ids.slice(0, 500) : [];
    if (!b.order_id || !ids.length) return fail(400, '请选订单和要发货的设备');
    const o = await db.prepare('SELECT id,order_no,project_id FROM orders WHERE id=?').bind(b.order_id).first();
    if (!o) return fail(404, '没有这个订单');
    const ds = (await db.prepare(`SELECT id,project_id FROM devices WHERE id IN ${IDS1} AND order_id=?2 AND star>=1 AND done=0 AND status='normal'`).bind(JSON.stringify(ids), o.id).all()).results;
    if (!ds.length) return fail(400, '选中的设备里没有「待发货」的');
    const bn = (await db.prepare('SELECT COUNT(*) c FROM batches WHERE order_id=?').bind(o.id).first()).c + 1;
    const bid = rid('B');
    const batchNo = `FH-${o.order_no.replace(/^DD-\d+-/, '')}-${bn}`;
    const seal = String(b.seal_no || '').trim().slice(0, 30);
    await db.batch([
      db.prepare('INSERT INTO batches(id,order_id,batch_no,carrier,vehicle,seal_no,shipped_at,note) VALUES(?,?,?,?,?,?,?,?)').bind(bid, o.id, batchNo, String(b.carrier || '示例物流').slice(0, 30), String(b.vehicle || '').slice(0, 30), seal, now, String(b.note || '').slice(0, 100)),
      db.prepare(`UPDATE devices SET done=1, batch_id=?2, updated_at=?3 WHERE id IN ${IDS1} AND done=0`).bind(JSON.stringify(ds.map(x => x.id)), bid, now),
      bulkStmt(db, 'events', EV_COLS, ds.map(x => evRow(now, actor, x, '发货', 'advance', `批次 ${batchNo}${seal ? ' · 铅封 ' + seal : ''}`))),
    ]);
    await orderStatusRefresh(db, o.id, now);
    return json({ ok: true, batch: bid, batch_no: batchNo, count: ds.length });
  }
  if (path === 'transit') {
    const b = await body(request);
    if (!b.batch_id) return fail(400, '缺批次');
    const bt = await db.prepare('SELECT * FROM batches WHERE id=?').bind(b.batch_id).first();
    if (!bt) return fail(404, '没有这个批次');
    const ds = (await db.prepare(`SELECT id,project_id FROM devices WHERE batch_id=? AND done=1 AND status='normal'`).bind(bt.id).all()).results;
    if (!ds.length) return fail(400, '这个批次里没有「已发货、未运输」的设备');
    await db.batch([
      db.prepare(`UPDATE devices SET done=2, updated_at=? WHERE batch_id=? AND done=1`).bind(now, bt.id),
      bulkStmt(db, 'events', EV_COLS, ds.map(x => evRow(now, actor, x, '运输', 'advance', `运输中 · ${bt.carrier || ''} ${bt.vehicle || ''}`.trim()))),
    ]);
    return json({ ok: true, count: ds.length });
  }
  if (path === 'receipt') {
    const b = await body(request);
    const items = (Array.isArray(b.items) ? b.items : []).filter(x => x && x.dev && ['ok', 'reject'].includes(x.result)).slice(0, 500);
    if (!items.length) return fail(400, '请至少勾选一台设备');
    const ids = items.map(x => String(x.dev).toUpperCase());
    const ds = (await db.prepare(`SELECT * FROM devices WHERE id IN ${IDS1}`).bind(JSON.stringify(ids)).all()).results;
    const dmap = Object.fromEntries(ds.map(x => [x.id, x]));
    const okList = [], rejList = [];
    for (const it of items) {
      const d = dmap[String(it.dev).toUpperCase()];
      if (!d) return fail(404, `没有设备 ${it.dev}`);
      if (d.star < 1) return fail(400, `${d.id} 是普通设备，不走到货签收`);
      if (d.status !== 'normal') return fail(400, `${d.id} 已因关单标为少到`);
      if (d.done >= 3) return fail(400, `${d.id} 已经签收过了`);
      (it.result === 'ok' ? okList : rejList).push(d);
    }
    const orders = [...new Set(ds.map(x => x.order_id).filter(Boolean))];
    const orderId = b.order_id || (orders.length === 1 ? orders[0] : null);
    const rcid = rid('R-');
    const note = String(b.note || '').slice(0, 120);
    const st = [
      db.prepare('INSERT INTO receipts(id,order_id,ts,actor,ok_qty,reject_qty,note) VALUES(?,?,?,?,?,?,?)').bind(rcid, orderId || null, now, actor, okList.length, rejList.length, note),
      bulkStmt(db, 'receipt_items', ['receipt_id', 'device_id', 'result'], [...okList.map(d => [rcid, d.id, 'ok']), ...rejList.map(d => [rcid, d.id, 'reject'])]),
    ];
    const evs = [];
    for (const d of okList) {
      if (d.done < 1) evs.push(evRow(now - 2000, actor, d, '发货', 'advance', '随签收补记'));
      if (d.done < 2) evs.push(evRow(now - 1000, actor, d, '运输', 'advance', '随签收补记'));
      evs.push(evRow(now, actor, d, '到货', 'advance', `签收单 ${rcid} · 合格`));
    }
    for (const d of rejList) evs.push(evRow(now, actor, d, '到货', 'reject', `签收单 ${rcid} · 拒收${note ? '：' + note : ''}`));
    if (okList.length) st.push(db.prepare(`UPDATE devices SET done=3, updated_at=?2 WHERE id IN ${IDS1} AND done<3`).bind(JSON.stringify(okList.map(d => d.id)), now));
    if (evs.length) st.push(bulkStmt(db, 'events', EV_COLS, evs));
    if (rejList.length) st.push(bulkStmt(db, 'issues', ISS_COLS, rejList.map(d => [d.project_id, d.node_id, d.id, 'receipt', '待处理', '到货拒收', `签收单 ${rcid} 拒收 ${d.id}${note ? '：' + note : ''}，已通知供应商补发。`, actor, now, now])));
    await db.batch(st);
    const stat = await orderStatusRefresh(db, orderId, now);
    return json({ ok: true, receipt: rcid, ok_qty: okList.length, reject_qty: rejList.length, order_id: orderId, ...(stat || {}) });
  }
  if ((m = path.match(/^order\/([^/]+)\/(close|keep)$/))) {
    const b = await body(request);
    const o = await db.prepare('SELECT * FROM orders WHERE id=?').bind(decodeURIComponent(m[1])).first();
    if (!o) return fail(404, '没有这个订单');
    if (m[2] === 'keep') {
      await db.prepare(`UPDATE orders SET status=CASE WHEN status='closed_short' THEN 'partial' ELSE status END WHERE id=?`).bind(o.id).run();
      await db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,'到货','order',?)`).bind(now, actor, o.project_id, `订单 ${o.order_no}：确认剩余设备还会继续到货`).run();
      return json({ ok: true });
    }
    const reason = String(b.reason || '').trim().slice(0, 120);
    if (!reason) return fail(400, '关单要填原因');
    const pend = (await db.prepare(`SELECT id FROM devices WHERE order_id=? AND star>=1 AND done<3 AND status='normal'`).bind(o.id).all()).results;
    await db.batch([
      db.prepare(`UPDATE orders SET status='closed_short', close_reason=?, closed_at=? WHERE id=?`).bind(reason, now, o.id),
      db.prepare(`UPDATE devices SET status='short', updated_at=? WHERE order_id=? AND star>=1 AND done<3 AND status='normal'`).bind(now, o.id),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,'到货','order',?)`).bind(now, actor, o.project_id, `订单 ${o.order_no} 关单，少到 ${pend.length} 台：${reason}`),
    ]);
    return json({ ok: true, short: pend.length });
  }

  /* ---------- 照片 ---------- */
  if (path === 'photo') {
    const devId = String(url.searchParams.get('dev') || '').toUpperCase();
    const g = url.searchParams.get('g');
    if (!PHOTO_GROUPS.includes(g)) return fail(400, '照片分组不对');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return fail(400, '没收到照片');
    if (buf.byteLength > MAX_PHOTO) return fail(413, '照片太大，请重拍');
    const d = await getDev(db, devId);
    if (!d) return fail(404, '没有这台设备');
    const id = rid('p');
    const ct = request.headers.get('content-type') || 'image/jpeg';
    await env.ZJF.put('ph:' + id, buf, { metadata: { ct } });
    await db.batch([
      db.prepare('INSERT INTO photos(id,device_id,g,ts,demo,ct,actor) VALUES(?,?,?,?,0,?,?)').bind(id, d.id, g, now, ct, actor),
      db.prepare('UPDATE devices SET updated_at=? WHERE id=?').bind(now, d.id),
    ]);
    return json({ ok: true, id });
  }

  /* ---------- 质量文件 ---------- */
  if (path === 'quality/doc') {
    const q = url.searchParams;
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return fail(400, '没收到文件');
    if (buf.byteLength > 5 * 1024 * 1024) return fail(413, '文件太大（上限 5MB）');
    const pid = q.get('project');
    const p = await db.prepare('SELECT id FROM projects WHERE id=?').bind(pid).first();
    if (!p) return fail(404, '没有这个项目');
    const id = rid('Q');
    const ct = request.headers.get('content-type') || 'application/octet-stream';
    const fname = String(q.get('name') || '合格证').slice(0, 80);
    await env.ZJF.put('f:' + id, buf, { metadata: { ct, name: fname } });
    const title = String(q.get('title') || '').trim().slice(0, 80) || `合格证 · ${fname}`;
    await db.prepare(`INSERT INTO quality_docs(id,project_id,title,doc_no,scope_type,scope_desc,file_key,file_ct,file_name,demo,actor,ts) VALUES(?,?,?,?,?,?,?,?,?,0,?,?)`)
      .bind(id, pid, title, String(q.get('no') || '').slice(0, 40), 'multi', '尚未选择覆盖范围', 'f:' + id, ct, fname, actor, now).run();
    return json({ ok: true, id });
  }
  if ((m = path.match(/^quality\/([^/]+)\/cover$/))) {
    const b = await body(request);
    const doc = await db.prepare('SELECT * FROM quality_docs WHERE id=?').bind(decodeURIComponent(m[1])).first();
    if (!doc) return fail(404, '没有这份质量文件');
    let ids = [], desc = '', type = b.mode;
    if (b.mode === 'single' || b.mode === 'multi') {
      const want = (Array.isArray(b.devs) ? b.devs : []).map(x => String(x).toUpperCase()).slice(0, 1000);
      if (!want.length) return fail(400, '请选择设备');
      ids = (await db.prepare(`SELECT id FROM devices WHERE id IN ${IDS1} AND project_id=?2 AND star>=1`).bind(JSON.stringify(want), doc.project_id).all()).results.map(x => x.id);
      desc = ids.length === 1 ? `单台 ${ids[0]}` : `勾选 ${ids.length} 台`;
      type = ids.length === 1 ? 'single' : 'multi';
    } else if (b.mode === 'batch') {
      let rs;
      if (b.batch_id) {
        rs = await db.prepare(`SELECT d.id, bt.batch_no label FROM devices d JOIN batches bt ON bt.id=d.batch_id WHERE d.batch_id=? AND d.project_id=? AND d.star>=1`).bind(b.batch_id, doc.project_id).all();
      } else if (b.order_id) {
        rs = await db.prepare(`SELECT d.id, o.order_no label FROM devices d JOIN orders o ON o.id=d.order_id WHERE d.order_id=? AND d.project_id=? AND d.star>=1`).bind(b.order_id, doc.project_id).all();
      } else return fail(400, '请选择批次或订单');
      ids = rs.results.map(x => x.id);
      desc = `按批次：${rs.results[0] ? rs.results[0].label : ''}（${ids.length} 台）`;
    } else if (b.mode === 'range') {
      const f = String(b.from || '').trim().toUpperCase(), t = String(b.to || '').trim().toUpperCase();
      if (!f || !t) return fail(400, '请填序列号起止');
      ids = (await db.prepare(`SELECT id FROM devices WHERE project_id=? AND star>=1 AND sn!='' AND sn>=? AND sn<=?`).bind(doc.project_id, f <= t ? f : t, f <= t ? t : f).all()).results.map(x => x.id);
      desc = `序列号 ${f} ~ ${t}`;
    } else return fail(400, '覆盖方式不对');
    if (!ids.length) return fail(400, '这个范围里没有找到设备（只有主设备和重点关注能挂质量文件）');
    await db.batch([
      bulkStmt(db, 'quality_doc_devices', ['doc_id', 'device_id'], ids.map(i => [doc.id, i])),
      db.prepare('UPDATE quality_docs SET scope_type=?, scope_desc=? WHERE id=?').bind(type, desc, doc.id),
      db.prepare(`INSERT INTO events(ts,actor,project_id,device_id,node,action,detail) VALUES(?,?,?,NULL,NULL,'quality',?)`).bind(now, actor, doc.project_id, `质量文件「${doc.title}」覆盖 ${ids.length} 台（${desc}）`),
    ]);
    return json({ ok: true, count: ids.length });
  }
  if ((m = path.match(/^quality\/([^/]+)\/delete$/))) {
    const doc = await db.prepare('SELECT * FROM quality_docs WHERE id=?').bind(decodeURIComponent(m[1])).first();
    if (!doc) return fail(404, '没有这份质量文件');
    await db.batch([db.prepare('DELETE FROM quality_doc_devices WHERE doc_id=?').bind(doc.id), db.prepare('DELETE FROM quality_docs WHERE id=?').bind(doc.id)]);
    if (!doc.demo && doc.file_key) await env.ZJF.delete(doc.file_key).catch(() => null);
    return json({ ok: true });
  }

  /* ---------- 通电测试 ---------- */
  if (path === 'test') {
    const b = await body(request);
    const d = await getDev(db, b.dev);
    if (!d) return fail(404, '没有这台设备');
    if (d.star < 1) return fail(400, '普通设备不登记测试');
    if (d.done < 3 || d.done >= 6) return fail(400, '这台现在不在可登记测试的阶段（到货后、验收前）');
    const item = String(b.item || '').trim().slice(0, 40);
    if (!item) return fail(400, '请填测试项');
    const result = ['pass', 'fail', 'pending'].includes(b.result) ? b.result : 'pending';
    const id = rid('t');
    await db.batch([
      db.prepare('INSERT INTO tests(id,device_id,item,result,value,att_photo,actor,ts) VALUES(?,?,?,?,?,?,?,?)').bind(id, d.id, item, result, String(b.value || '').slice(0, 80), b.att || null, actor, now),
      evStmt(db, now, actor, d, '通电测试', 'test', `登记测试「${item}」：${{ pass: '通过', fail: '未通过', pending: '待出结果' }[result]}`),
    ]);
    return json({ ok: true, id });
  }
  if ((m = path.match(/^test\/([^/]+)$/))) {
    const b = await body(request);
    const t = await db.prepare('SELECT * FROM tests WHERE id=?').bind(decodeURIComponent(m[1])).first();
    if (!t) return fail(404, '没有这项测试');
    const result = ['pass', 'fail', 'pending'].includes(b.result) ? b.result : t.result;
    const d = await getDev(db, t.device_id);
    await db.batch([
      db.prepare('UPDATE tests SET result=?, value=?, actor=?, ts=? WHERE id=?').bind(result, b.value === undefined ? t.value : String(b.value).slice(0, 80), actor, now, t.id),
      evStmt(db, now, actor, d, '通电测试', 'test', `测试「${t.item}」改为${{ pass: '通过', fail: '未通过', pending: '待出结果' }[result]}`),
    ]);
    return json({ ok: true });
  }

  /* ---------- 异常单 ---------- */
  if (path === 'issue') {
    const b = await body(request);
    const title = String(b.title || '').trim().slice(0, 80);
    if (!title) return fail(400, '请填异常标题');
    let d = null;
    if (b.dev) { d = await getDev(db, b.dev); if (!d) return fail(404, '没有这台设备'); }
    const pid = d ? d.project_id : b.project;
    if (!pid) return fail(400, '请选设备或项目');
    const r = await db.prepare(`INSERT INTO issues(project_id,node_id,device_id,kind,status,title,detail,src,ts,upd) VALUES(?,?,?,?,'待处理',?,?,?,?,?)`)
      .bind(pid, d ? d.node_id : (b.node || null), d ? d.id : null, String(b.kind || 'other').slice(0, 20), title, String(b.detail || '').slice(0, 400), actor, now, now).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if ((m = path.match(/^issue\/(\d+)\/status$/))) {
    const b = await body(request);
    if (!['待处理', '已整改', '已关闭'].includes(b.status)) return fail(400, '状态不对');
    const r = await db.prepare('UPDATE issues SET status=?, upd=? WHERE id=?').bind(b.status, now, Number(m[1])).run();
    if (!r.meta.changes) return fail(404, '没有这张异常单');
    return json({ ok: true });
  }

  /* ---------- Word 模板 ---------- */
  if (path === 'template') {
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return fail(400, '没收到文件');
    if (buf.byteLength > 3 * 1024 * 1024) return fail(413, '模板太大（上限 3MB）');
    const h = new Uint8Array(buf.slice(0, 2));
    if (h[0] !== 0x50 || h[1] !== 0x4b) return fail(400, '这不是 .docx 文件（只支持 Word 的 .docx，不支持旧的 .doc）');
    const id = rid('T');
    const name = String(url.searchParams.get('name') || '我的模板').replace(/\.docx$/i, '').slice(0, 60);
    await env.ZJF.put('tpl:' + id, buf, { metadata: { ct: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } });
    await db.prepare(`INSERT INTO templates(id,name,kind,file_key,ts,note) VALUES(?,?,'upload',?,?,?)`).bind(id, name, 'tpl:' + id, now, '用户上传').run();
    return json({ ok: true, id });
  }
  if ((m = path.match(/^template\/([^/]+)\/delete$/))) {
    const t = await db.prepare('SELECT * FROM templates WHERE id=?').bind(decodeURIComponent(m[1])).first();
    if (!t) return fail(404, '没有这个模板');
    if (t.kind === 'builtin') return fail(400, '内置示例模板不能删除');
    await db.prepare('DELETE FROM templates WHERE id=?').bind(t.id).run();
    await env.ZJF.delete(t.file_key).catch(() => null);
    return json({ ok: true });
  }

  /* ---------- AI：读铭牌 ---------- */
  if (path === 'ai/nameplate') {
    if (!env.AI_KEY) return fail(500, 'AI 还没配置钥匙');
    const dev = await getDev(db, url.searchParams.get('dev'));
    if (!dev) return fail(404, '没有这台设备');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return fail(400, '没收到照片');
    if (buf.byteLength > 3 * 1024 * 1024) return fail(413, '照片太大');
    const ct = request.headers.get('content-type') || 'image/jpeg';
    const dataUrl = `data:${ct.startsWith('image/') ? ct : 'image/jpeg'};base64,${toBase64(buf)}`;
    const t0 = nowTs();
    let content;
    try {
      content = await chat(env, env.AI_VISION_MODEL, [
        { role: 'system', content: '你是设备铭牌识别助手。只输出一个 JSON 对象，不要任何解释、不要 Markdown。' },
        { role: 'user', content: [
          { type: 'text', text: '读取图片里设备铭牌上的信息，输出 JSON：{"maker":"厂家名称","model":"型号","sn":"序列号，即 S/N 后面的字符，原样大写，不含空格","confidence":0到100的整数，表示你对序列号读得有多准}。看不清的字段填空字符串，不要猜测补全。' },
          { type: 'image_url', image_url: { url: dataUrl } },
        ] },
      ], 400, 'AI 读铭牌');
    } catch (e) { return json({ ok: false, error: e.message, raw: e.raw }, e.status || 502); }
    const ms = nowTs() - t0;
    const parsed = parseJsonLoose(content);
    if (!parsed || typeof parsed !== 'object') return json({ ok: false, error: 'AI 没按格式返回，请重拍一次', raw: String(content).slice(0, 400) }, 502);
    const read = {
      maker: String(parsed.maker ?? '').trim(), model: String(parsed.model ?? '').trim(),
      sn: String(parsed.sn ?? '').toUpperCase().replace(/\s+/g, ''),
      conf: (() => { let c = Number(parsed.confidence) || 0; if (c > 0 && c <= 1) c *= 100; return Math.max(0, Math.min(100, Math.round(c))); })(),
    };
    const v = verify(dev, read);
    let photoId = null;
    const st = [];
    if (buf.byteLength <= MAX_PHOTO) {
      photoId = rid('p');
      await env.ZJF.put('ph:' + photoId, buf, { metadata: { ct } });
      st.push(db.prepare(`DELETE FROM photos WHERE device_id=? AND g='铭牌' AND demo=1`).bind(dev.id));
      st.push(db.prepare(`INSERT INTO photos(id,device_id,g,ts,demo,ct,actor) VALUES(?,?,'铭牌',?,0,?,?)`).bind(photoId, dev.id, now, ct, actor));
    }
    // 不一致 → 开异常单（同台已有未关闭的铭牌异常单就更新它，不重复开）
    const problems = []; let title = '';
    if (v.sn_ok === false) {
      const pos = diffPositions(v.listSn, v.plateSn);
      const perm = v.listSn.length === v.plateSn.length && [...v.listSn].sort().join('') === [...v.plateSn].sort().join('');
      title = perm ? '序列号字符顺序与清单不一致' : '序列号与清单不一致';
      problems.push(`清单序列号 ${v.listSn}，铭牌序列号 ${v.plateSn}，第 ${pos.join('、')} 位不同${perm ? '，疑似录入或抄写时前后写反' : ''}。`);
    }
    if (v.model_ok === false) {
      title = title ? title + '；型号不符' : '型号与清单不一致';
      problems.push(`清单型号 ${dev.model}，铭牌型号 ${read.model || '（未读出）'}。`);
    }
    let issueId = null;
    if (problems.length) {
      const detail = problems.join('');
      const ex = await db.prepare(`SELECT id FROM issues WHERE device_id=? AND kind='nameplate' AND status!='已关闭' ORDER BY id DESC LIMIT 1`).bind(dev.id).first();
      if (ex) {
        issueId = ex.id;
        st.push(db.prepare(`UPDATE issues SET title=?, detail=?, upd=?, status='待处理' WHERE id=?`).bind(title, detail, now, ex.id));
      }
      else {
        const r = await db.prepare(`INSERT INTO issues(project_id,node_id,device_id,kind,status,title,detail,src,ts,upd) VALUES(?,?,?,'nameplate','待处理',?,?,'AI 自动',?,?)`).bind(dev.project_id, dev.node_id, dev.id, title, detail, now, now).run();
        issueId = r.meta.last_row_id;
      }
    }
    const check = { at: now, ms, maker: read.maker, model: read.model, sn: read.sn, conf: read.conf, sn_ok: v.sn_ok, model_ok: v.model_ok, photo: photoId, issue: issueId };
    st.push(db.prepare('UPDATE devices SET check_json=?, ai_json=NULL, updated_at=? WHERE id=?').bind(JSON.stringify(check), now, dev.id));
    st.push(evStmt(db, now, actor, dev, '开箱核对', 'nameplate', v.sn_ok === false ? `AI 读铭牌：序列号与清单不一致，已开异常单 #${issueId}` : v.sn_ok ? 'AI 读铭牌：序列号与清单一致' : 'AI 读铭牌：未读出序列号'));
    await db.batch(st);
    const issue = issueId ? await db.prepare('SELECT * FROM issues WHERE id=?').bind(issueId).first() : null;
    return json({ ok: true, read, check, issue, storedPhoto: !!photoId, modelUsed: env.AI_VISION_MODEL });
  }

  /* ---------- AI：批注 ---------- */
  if (path === 'ai/summary') {
    if (!env.AI_KEY) return fail(500, 'AI 还没配置钥匙');
    const b = await body(request);
    const dev = await getDev(db, b.dev);
    if (!dev) return fail(404, '没有这台设备');
    const [ph, is, docs, ts] = await db.batch([
      db.prepare('SELECT g, COUNT(*) c FROM photos WHERE device_id=? GROUP BY g').bind(dev.id),
      db.prepare('SELECT id,title,status FROM issues WHERE device_id=?').bind(dev.id),
      db.prepare('SELECT d.title FROM quality_doc_devices q JOIN quality_docs d ON d.id=q.doc_id WHERE q.device_id=?').bind(dev.id),
      db.prepare(`SELECT SUM(result='pass') p, SUM(result='fail') f, SUM(result='pending') n, COUNT(*) c FROM tests WHERE device_id=?`).bind(dev.id),
    ]);
    const have = Object.fromEntries(ph.results.map(r => [r.g, r.c]));
    const miss = []; GROUPS.forEach(({ g, need, from }) => { if (dev.done >= from && (have[g] || 0) < need) miss.push(`${g}缺 ${need - (have[g] || 0)} 张`); });
    let c = null; try { c = dev.check_json ? JSON.parse(dev.check_json) : null; } catch { /* 忽略 */ }
    const t = ts.results[0];
    const lines = [
      `设备：${dev.id}，${dev.name}，清单型号 ${dev.model}`,
      `交付进度：已完成 ${dev.done}/7 个节点（${NODES.slice(0, dev.done).join('、') || '尚未发货'}），${dev.done < 7 ? '下一节点：' + NODES[dev.done] : '全部节点已完成'}`,
      c ? `铭牌核对：序列号${c.sn_ok === false ? '与清单不一致（清单 ' + dev.sn + '，铭牌 ' + c.sn + '）' : c.sn_ok ? '一致' : '未读出'}；型号${c.model_ok === false ? '与清单不一致' : c.model_ok ? '一致' : '未读出'}；识别把握 ${c.conf}%` : '铭牌核对：尚未拍铭牌核对',
      miss.length ? `照片缺项：${miss.join('、')}` : '照片：已到节点要求的都齐了',
      docs.results.length ? `质量文件：已覆盖（${docs.results[0].title}）` : '质量文件：缺，没有合格证覆盖这台',
      t && t.c ? `通电测试：共 ${t.c} 项，通过 ${t.p}，未通过 ${t.f}，待出结果 ${t.n}` : '通电测试：还没有登记',
      is.results.length ? '异常单：' + is.results.map(i => `#${i.id} ${i.title}（${i.status}）`).join('；') : '异常单：无',
    ];
    let text;
    try {
      text = await chat(env, env.AI_TEXT_MODEL, [
        { role: 'system', content: '你是设备交付监管平台的助手。根据给定的设备状态写批注。' },
        { role: 'user', content: `${lines.join('\n')}\n\n请写 2 到 3 句大白话中文批注，说清楚现在到哪了、有什么要留意的、建议下一步看什么。结尾不要下“合格”“通过”“可以验收”之类的结论性判定，不要加标题或序号，只输出批注正文。` },
      ], 500, 'AI 批注');
    } catch (e) { return json({ ok: false, error: e.message, raw: e.raw }, e.status || 502); }
    text = String(text || '').replace(/```[a-z]*/gi, '').trim();
    if (!text) return fail(502, 'AI 没有返回内容，请再试一次');
    const ai = { text, at: now, model: env.AI_TEXT_MODEL, rev: c ? c.at : 0 };
    await db.prepare('UPDATE devices SET ai_json=? WHERE id=?').bind(JSON.stringify(ai), dev.id).run();
    return json({ ok: true, ai, input: lines });
  }

  return null;
}


/* ---------- NANA：按问题查平台数据，再让 AI 用大白话回答 ---------- */
async function nanaAsk(env, b) {
  const db = env.DB;
  const q = String(b.q || '').trim().slice(0, 300);
  if (!q) return fail(400, '想问什么？');
  const t0 = Date.now();
  const toks = [...new Set((q.toUpperCase().match(/[A-Z0-9][A-Z0-9\-_\/]{2,}/g) || []))].slice(0, 6);
  const STOP = /(帮我|请问|请|查一下|查查|看看|看一下|这台|那台|我的|所有|现在|目前|在哪里|在哪儿|在哪|到哪了|到哪一步了|到哪一步|哪一步|怎么样|是什么|状态|进度|情况|多少台|多少|有哪些|有几台|一共|都|还|吗|呢|的|了|查|和|跟|是)/g;
  const zh = [...new Set((q.replace(STOP, ' ').match(/[一-龥]{2,12}/g) || []))].slice(0, 4);
  const conds = [], args = [];
  toks.forEach(t => {
    const zj = t.match(/^ZJ-?(\d{1,5})$/);
    if (zj) { conds.push('d.id=?'); args.push('ZJ-' + zj[1].padStart(4, '0')); return; }
    conds.push(`(UPPER(d.sn) LIKE ? OR UPPER(d.model)=? OR UPPER(o.order_no)=?)`); args.push(`%${t}%`, t, t);
  });
  zh.forEach(t => { conds.push('(d.name LIKE ? OR n.name LIKE ?)'); args.push(`%${t}%`, `%${t}%`); });
  // 设备大类词：「我想找交换机」这种整句粘在一起的，也能认出是在问交换机
  const KINDS = ['交换机', '服务器', '光模块', '存储', '防火墙', '路由器', '网关', '负载均衡', 'UPS', '空调', '蓄电池', '配电柜', '列头柜', '线缆', '跳线', '网线', '电源线', '导轨', '理线器', '螺丝', '授权'];
  KINDS.filter(k => q.toUpperCase().includes(k) && !zh.includes(k)).forEach(k => { conds.push('d.name LIKE ?'); args.push(`%${k}%`); });
  const [projR, nodesR] = await db.batch([
    db.prepare(`SELECT p.id,p.name,COUNT(d.id) total,SUM(d.star>=1) key,SUM(d.star>=1 AND d.done>=6) accepted,SUM(d.star>=1 AND d.done>=7) handed,
      (SELECT COUNT(*) FROM issues i WHERE i.project_id=p.id AND i.status!='已关闭') open_issues
      FROM projects p LEFT JOIN devices d ON d.project_id=p.id GROUP BY p.id ORDER BY p.created_at`),
    db.prepare('SELECT id,parent_id,name,project_id FROM nodes'),
  ]);
  let devs = [], groups = [];
  if (conds.length) {
    // 按项目、型号把命中的设备数清楚，泛问一类设备时用它回答
    groups = (await db.prepare(`SELECT p.name pname,d.name,d.model,COUNT(*) c,SUM(d.done>=7) handed
      FROM devices d LEFT JOIN orders o ON o.id=d.order_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN nodes n ON n.id=d.node_id
      WHERE ${conds.join(' OR ')} GROUP BY p.id,d.model,d.name ORDER BY p.created_at,c DESC LIMIT 40`).bind(...args).all()).results;
    devs = (await db.prepare(`SELECT d.id,d.name,d.model,d.sn,d.star,d.done,d.status,d.project_id,d.node_id,o.order_no,p.name pname
      FROM devices d LEFT JOIN orders o ON o.id=d.order_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN nodes n ON n.id=d.node_id
      WHERE ${conds.join(' OR ')} ORDER BY d.star DESC, d.n LIMIT 8`).bind(...args).all()).results;
  }
  const nodeMap = Object.fromEntries(nodesR.results.map(n => [n.id, n]));
  const pathOf = id => { const out = []; let c = nodeMap[id]; while (c) { out.unshift(c.name); c = nodeMap[c.parent_id]; } return out.join(' / '); };
  const STAR = ['普通', '重点关注', '主设备'];
  let evs = [], iss = [];
  if (devs.length) {
    const ids = JSON.stringify(devs.map(d => d.id));
    const [e, i] = await db.batch([
      db.prepare(`SELECT device_id,ts,actor,node,detail FROM events WHERE device_id IN (SELECT value FROM json_each(?)) ORDER BY ts DESC LIMIT 40`).bind(ids),
      db.prepare(`SELECT device_id,title,status FROM issues WHERE device_id IN (SELECT value FROM json_each(?)) AND status!='已关闭'`).bind(ids),
    ]);
    evs = e.results; iss = i.results;
  }
  const md = ts => { const d = new Date(Number(ts) + 8 * 3600e3); return `${d.getUTCMonth() + 1}-${d.getUTCDate()}`; };
  const facts = devs.map(d => ({
    编号: d.id, 名称: d.name, 型号: d.model || '', 序列号: d.sn || '', 级别: STAR[d.star] || '普通',
    项目: d.pname, 位置: pathOf(d.node_id), 订单号: d.order_no || '',
    交付进度: `${d.done}/7`, 当前节点: d.done >= 7 ? '已移交' : d.done === 0 ? '未发货' : `已完成「${NODES[d.done - 1]}」，下一步「${NODES[d.done]}」`,
    少到: d.status === 'short' ? '是' : '否',
    最近记录: evs.filter(x => x.device_id === d.id).slice(0, 3).map(x => `${md(x.ts)} ${x.node || ''} ${x.detail || ''}（${x.actor || ''}）`),
    未关异常单: iss.filter(x => x.device_id === d.id).map(x => x.title),
  }));
  const overview = projR.results.map(p => ({ 项目: p.name, 设备总数: p.total || 0, 监管设备: p.key || 0, 已验收: p.accepted || 0, 已移交: p.handed || 0, 未关异常单: p.open_issues || 0 }));
  const links = devs.map(d => ({ id: d.id, name: d.name, sn: d.sn || '', done: d.done }));
  const total = groups.reduce((n, g) => n + g.c, 0);
  const summary = total ? { 命中设备总数: total, 型号数: new Set(groups.map(g => g.model)).size, 按项目和型号: groups.map(g => ({ 项目: g.pname, 名称: g.name, 型号: g.model || '', 台数: g.c, 已移交: g.handed || 0 })) } : null;
  const data = { 命中汇总: summary, 查到的设备_最多8台明细: facts, 项目总览: overview };
  let text;
  try {
    text = await chat(env, env.AI_TEXT_MODEL, [
      { role: 'system', content: '你是「智交付」设备交付监管平台的 AI 助手 NANA，说话亲切、干脆，用大白话中文。只根据下面给的平台数据回答，数据里没有的就说没查到，别编。提到设备时带上编号（如 ZJ-0290）。不用 Markdown 符号。\n回答方式：如果问的是一类设备（比如交换机、服务器），而「命中汇总」里不止一种型号或不止一个项目，就先报总数，再按项目逐个说各型号多少台，格式像：目前一共采购了 20 台交换机，在 A 项目有 14 台 NX-48 型号的万兆接入交换机、4 台 NX-100……；在 B 项目有……。最后问一句「你要找哪个型号呢？」。台数只用「命中汇总」里的数字，别自己数明细。如果问的是某一台具体设备（编号、序列号、具体型号且只有几台），就直接说它在哪、到哪一步了，不超过 120 字。' },
      { role: 'user', content: `平台数据：${JSON.stringify(data)}\n\n问题：${q}` },
    ], 2000, 'NANA 问答');
    text = String(text || '').trim();
    if (text.length < 15) throw new Error('回答太短');
  } catch (e) {
    // AI 忙时也不让人空手：直接把查到的数据念出来
    const f = facts[0];
    const multi = summary && (summary.型号数 > 1 || new Set(groups.map(g => g.pname)).size > 1);
    if (multi) {
      const byP = {}; groups.forEach(g => (byP[g.pname] = byP[g.pname] || []).push(`${g.c} 台 ${g.model || ''} 型号的${g.name}`));
      text = `目前一共有 ${total} 台对得上：` + Object.entries(byP).map(([p, l]) => `在「${p}」有 ${l.join('、')}`).join('；') + '。你要找哪个型号呢？';
    } else text = f ? `我这会儿有点忙，先把查到的给你：${f.编号} ${f.名称}，序列号 ${f.序列号}，在「${f.项目}」${f.位置 ? '的 ' + f.位置 : ''}，${f.当前节点}。${f.未关异常单.length ? `有未关异常单：${f.未关异常单.join('；')}。` : ''}${facts.length > 1 ? `还有 ${facts.length - 1} 台也对得上，点下面看。` : ''}`
      : conds.length && !/项目|进度|整体|总体|全部|异常|验收|移交/.test(q) ? `我在平台里没查到跟「${q}」对得上的设备。换个叫法、型号或编号再问我试试？`
      : `先把各项目的数报给你：` + overview.map(o => `「${o.项目}」${o.设备总数} 台设备，监管 ${o.监管设备} 台，已验收 ${o.已验收}、已移交 ${o.已移交}，未关异常单 ${o.未关异常单} 张`).join('；') + '。想细看哪个项目？';
    return json({ ok: true, text, devices: links, busy: true, ms: Date.now() - t0 });
  }
  return json({ ok: true, text: text || '我没想好怎么说，换个问法试试？', devices: links, ms: Date.now() - t0 });
}
