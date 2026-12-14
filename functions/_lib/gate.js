// 验收关卡：序列号已核对、照片齐、质量文件已覆盖、测试已通过、无未关闭异常
import { GROUPS } from './util.js';

const IDS = `(SELECT value FROM json_each(?1))`;

export async function gateBulk(db, devs) {
  const out = {};
  if (!devs.length) return out;
  const ids = JSON.stringify(devs.map(d => d.id));
  const [ph, cov, ts, is] = await db.batch([
    db.prepare(`SELECT device_id, g, COUNT(*) c FROM photos WHERE device_id IN ${IDS} GROUP BY device_id, g`).bind(ids),
    db.prepare(`SELECT q.device_id, d.title FROM quality_doc_devices q JOIN quality_docs d ON d.id=q.doc_id WHERE q.device_id IN ${IDS}`).bind(ids),
    db.prepare(`SELECT device_id, SUM(result='pass') p, SUM(result='fail') f, SUM(result='pending') n, COUNT(*) c FROM tests WHERE device_id IN ${IDS} GROUP BY device_id`).bind(ids),
    db.prepare(`SELECT device_id, COUNT(*) c FROM issues WHERE status!='已关闭' AND device_id IN ${IDS} GROUP BY device_id`).bind(ids),
  ]);
  const P = {}; ph.results.forEach(r => { (P[r.device_id] ||= {})[r.g] = r.c; });
  const Cv = {}; cov.results.forEach(r => { (Cv[r.device_id] ||= []).push(r.title); });
  const Ts = {}; ts.results.forEach(r => { Ts[r.device_id] = r; });
  const Is = {}; is.results.forEach(r => { Is[r.device_id] = r.c; });
  for (const d of devs) {
    let check = null; try { check = d.check_json ? JSON.parse(d.check_json) : null; } catch { /* 忽略 */ }
    const snOk = !!(d.sn_manual || (check && check.sn_ok === true));
    const miss = [];
    GROUPS.forEach(({ g, need }) => { const have = (P[d.id] || {})[g] || 0; if (have < need) miss.push(`${g}缺 ${need - have} 张`); });
    const t = Ts[d.id];
    let testNote = '', testOk = false;
    if (!t) testNote = '还没有登记测试项';
    else if (t.f > 0) testNote = `${t.f} 项测试未通过`;
    else if (t.n > 0) testNote = `${t.n} 项测试还没出结果`;
    else { testOk = true; testNote = `${t.p} 项全部通过`; }
    const items = [
      { k: 'sn', label: '序列号已核对', ok: snOk, note: snOk ? (check && check.sn_ok ? '铭牌与清单一致' : '已人工确认') : '还没有核对序列号' },
      { k: 'photos', label: '照片齐', ok: miss.length === 0, note: miss.length ? miss.join('、') : '各组照片齐全' },
      { k: 'cert', label: '质量文件已覆盖', ok: !!Cv[d.id], note: Cv[d.id] ? '来自 ' + Cv[d.id][0] : '缺合格证，没有任何质量文件覆盖这台' },
      { k: 'test', label: '通电测试已通过', ok: testOk, note: testNote },
      { k: 'issue', label: '无未关闭异常', ok: !Is[d.id], note: Is[d.id] ? `还有 ${Is[d.id]} 张异常单未关闭` : '没有未关闭异常' },
    ];
    out[d.id] = { items, ok: items.every(i => i.ok), missing: items.filter(i => !i.ok).map(i => i.label + '：' + i.note) };
  }
  return out;
}
