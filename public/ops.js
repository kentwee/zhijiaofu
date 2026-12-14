/* 订单与到货签收、发货、质量文件上传、清单导入、资料生成、二维码与铭牌打印 */
'use strict';

/* ================= 订单详情 ================= */
addRoute(/^\/o\/([^/]+)$/, async m => {
  const j = await api('order/' + m[1]);
  if (!j.ok) return errPage('projects', j);
  const { order: o, devices, receipts, items, batches } = j;
  setCurP(o.project_id);
  const op = isOp();
  const [label, cls] = OST[o.status] || ['', ''];
  const left = Math.max(0, o.total - o.arrived);
  const byBatch = {}; devices.forEach(d => { if (d.batch_id) (byBatch[d.batch_id] ||= []).push(d); });
  const unshipped = devices.filter(d => d.done === 0 && d.status === 'normal').length;
  const waitRecv = devices.filter(d => d.done < 3 && d.status === 'normal').length;
  const itemsBy = {}; items.forEach(x => { (itemsBy[x.receipt_id] ||= []).push(x); });
  const bar = op && o.status !== 'closed_short'
    ? `<a class="btn" href="#/o/${o.id}/ship">登记发货批次</a><a class="btn p" href="#/o/${o.id}/receive">到货签收</a>`
    : `<a class="btn" href="#/p/${o.project_id}/ship">返回订单列表</a>`;
  const inner = `<div class="wrap">
    <section class="hero">
      <div class="row"><span class="mark"><b>●</b> 订单</span><span class="mark">${esc(o.node_name || '')}</span></div>
      <h1 class="ptitle mono">${esc(o.order_no)}</h1>
      <div class="big col"><div class="num">${o.arrived}<span>/${o.total}</span></div><div class="side"><b>累计已到 <span class="ost ${cls}">${label}</span></b><small>${o.status === 'closed_short' ? `关单：少到 ${left} 台。原因：${esc(o.close_reason || '')}` : left ? `还差 ${left} 台 · 待发货 ${unshipped} 台` : '已全部到齐'}</small></div></div>
      ${barPct(o.arrived, o.total)}
    </section>
    <section class="sec"><div class="row"><span class="mark">01 发货批次</span><span class="mark">${batches.length} 批</span></div>
      <div class="dlist">${batches.map(b => {
        const ds = byBatch[b.id] || []; const inTransit = ds.filter(d => d.done === 1).length;
        return `<div class="qrow"><div><div class="id">${esc(b.batch_no)}</div><div class="cat">${esc(b.carrier || '')} ${esc(b.vehicle || '')}${b.seal_no ? ' · 铅封 ' + esc(b.seal_no) : ''} · ${md(b.shipped_at)}</div></div>
        <div class="qr"><b>${ds.length} 台</b><small>${inTransit && op ? `<button class="linkbtn" style="letter-spacing:0" data-act="transit" data-id="${b.id}">${inTransit} 台标为运输中</button>` : '&nbsp;'}</small></div></div>`;
      }).join('') || emptyBox('还没有登记发货批次')}</div></section>
    <section class="sec"><div class="row"><span class="mark">02 签收单</span><span class="mark">每次到货一张</span></div>
      <div class="dlist">${receipts.map(r => `<div class="qrow"><div><div class="id">${esc(r.id)}</div><div class="cat">${md(r.ts)} ${hm(r.ts)} · ${esc(r.actor || '')}${r.note ? ' · ' + esc(r.note) : ''}</div></div>
        <div class="qr"><b>合格 ${r.ok_qty}</b><small class="${r.reject_qty ? 'hotsm' : ''}">拒收 ${r.reject_qty}</small></div></div>`).join('') || emptyBox('还没有签收单')}</div></section>
    <section class="sec"><div class="row"><span class="mark">03 监管设备</span><span class="mark">${devices.length} 台${waitRecv ? ' · 待签收 ' + waitRecv : ''}</span></div>
      <div class="dlist">${devices.map(d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}</div></div><div class="nd ${d.done < 3 ? '' : ''}">${d.status === 'short' ? '少到' : DONE_LABEL[d.done]}</div></a>`).join('')}</div></section>
    ${opOnlyNote()}${foot()}</div>`;
  return shell('projects', inner, { bar, cls: 'page-proj', tip: 'ship' });
});

/* ================= 到货签收 ================= */
const RC = { oid: '', sel: {}, q: '', data: null };
addRoute(/^\/o\/([^/]+)\/receive$/, async (m, q) => {
  const j = await api('order/' + m[1]);
  if (!j.ok) return errPage('projects', j);
  if (RC.oid !== m[1]) { RC.oid = m[1]; RC.sel = {}; RC.q = ''; }
  if (q.dev && !RC.sel[q.dev.toUpperCase()]) RC.sel[q.dev.toUpperCase()] = 'ok';
  RC.data = j;
  setCurP(j.order.project_id);
  setAfter(() => rcRender());
  const bar = isOp() ? `<a class="btn" href="#/o/${m[1]}">取消</a><button class="btn p" data-act="submitReceipt">提交签收单</button>` : `<a class="btn" href="#/o/${m[1]}">返回</a>`;
  return shell('projects', `<div class="wrap"><section class="hero">
      <div class="row"><span class="mark"><b>●</b> 到货签收</span><span class="mark">${esc(j.order.order_no)}</span></div>
      <div style="display:flex;align-items:center;gap:14px;margin-top:10px">${ICONS.truck(44)}<div><h1 class="ptitle" style="margin:0">这一批到了哪些？</h1><p class="pnote" style="margin:4px 0 0">点一下设备：合格 → 拒收 → 取消。也可以点右上角「扫码」，扫到的设备自动记为合格。已到 ${j.order.arrived}/${j.order.total}。</p></div></div>
    </section>
    <section class="sec">
      <div class="rcsum" id="rcSum"></div>
      <div class="acts" style="margin:10px 0"><button class="btn" data-act="rcAll">待签收的全部标合格</button><button class="btn" data-act="rcClear">清空</button></div>
      <input class="search" id="rcQ" placeholder="搜编号、型号、序列号" autocomplete="off" value="">
      <div class="dlist" id="rcList" style="margin-top:10px"></div>
      <textarea class="ta" id="rcNote" rows="2" placeholder="备注（选填，例如：外箱破损拒收）"></textarea>
      ${opOnlyNote()}
    </section>${foot()}</div>`, { bar, cls: 'page-proj', tip: 'ship' });
});
function rcRender() {
  const el = $('#rcList'); if (!el || !RC.data) return;
  const q = (RC.q || '').toUpperCase();
  const list = RC.data.devices.filter(d => d.done < 3 && d.status === 'normal' && (!q || (d.id + d.model + d.sn + d.name).toUpperCase().includes(q)));
  const ok = Object.values(RC.sel).filter(v => v === 'ok').length, rj = Object.values(RC.sel).filter(v => v === 'reject').length;
  $('#rcSum').innerHTML = `<div><small>本次合格</small><b>${ok}</b></div><div><small>本次拒收</small><b class="${rj ? 'hot' : ''}">${rj}</b></div><div><small>待签收</small><b>${RC.data.devices.filter(d => d.done < 3 && d.status === 'normal').length}</b></div>`;
  el.innerHTML = list.map(d => {
    const s = RC.sel[d.id] || '';
    return `<button class="rcrow ${s}" data-act="rcTog" data-id="${d.id}"><span class="rcbox">${s === 'ok' ? '✓' : s === 'reject' ? '✕' : ''}</span><span class="rcmain"><b>${d.id}</b><small>${esc(d.name)} · ${esc(d.model)}${d.sn ? ' · ' + esc(d.sn) : ''}</small></span><span class="rcst">${s === 'ok' ? '合格' : s === 'reject' ? '拒收' : DONE_LABEL[d.done]}</span></button>`;
  }).join('') || emptyBox('没有待签收的设备');
}

async function afterReceipt(r) {
  const orderId = r.order_id;
  if (orderId && r.remaining > 0) {
    openSheet(`<h3>累计已到 ${r.arrived}/${r.total}</h3>
      <p class="s">这个订单还差 <b>${r.remaining}</b> 台没到。剩下的还会来吗？</p>
      <div class="btns col"><button class="btn p" data-act="willCome" data-id="${orderId}">会来，继续等</button><button class="btn" data-act="wontCome" data-id="${orderId}" data-n="${r.remaining}">不会来了，关单</button></div>`);
  } else {
    toast(orderId ? '签收完成，这个订单已到齐' : '签收完成');
    if (orderId) location.hash = '#/o/' + orderId; else render();
  }
}

/* ================= 登记发货批次 ================= */
const SH = { oid: '', sel: new Set(), data: null };
addRoute(/^\/o\/([^/]+)\/ship$/, async m => {
  const j = await api('order/' + m[1]);
  if (!j.ok) return errPage('projects', j);
  if (SH.oid !== m[1]) { SH.oid = m[1]; SH.sel = new Set(); }
  SH.data = j; setCurP(j.order.project_id);
  const pend = j.devices.filter(d => d.done === 0 && d.status === 'normal');
  const bar = isOp() ? `<a class="btn" href="#/o/${m[1]}">取消</a><button class="btn p" data-act="submitShip">登记发货</button>` : `<a class="btn" href="#/o/${m[1]}">返回</a>`;
  return shell('projects', `<div class="wrap"><section class="hero">
    <div class="row"><span class="mark"><b>●</b> 登记发货批次</span><span class="mark">${esc(j.order.order_no)}</span></div>
    <div style="display:flex;align-items:center;gap:14px;margin-top:10px">${ICONS.truck(44)}<div><h1 class="ptitle" style="margin:0">这一车发哪些？</h1></div></div></section>
    <section class="sec">
      <div class="formgrid"><label>承运方<input id="shCarrier" value="示例物流"></label><label>车辆<input id="shVeh" placeholder="例如 示例车 03"></label><label>铅封号<input id="shSeal" placeholder="例如 FS-20318"></label></div>
      <div class="row" style="margin:16px 0 8px"><span class="mark">待发货 ${pend.length} 台</span><button class="linkbtn" data-act="shAll">全选</button></div>
      <div class="dlist">${pend.map(d => `<button class="rcrow ${SH.sel.has(d.id) ? 'ok' : ''}" data-act="shTog" data-id="${d.id}"><span class="rcbox">${SH.sel.has(d.id) ? '✓' : ''}</span><span class="rcmain"><b>${d.id}</b><small>${esc(d.name)} · ${esc(d.model)}${d.sn ? ' · ' + esc(d.sn) : ''}</small></span></button>`).join('') || emptyBox('这个订单里没有待发货的设备')}</div>
      ${opOnlyNote()}</section>${foot()}</div>`, { bar, cls: 'page-proj', tip: 'ship' });
});

/* ================= 上传合格证 ================= */
const QN = { flag: '', mode: 'multi', file: null, sel: new Set(), q: '', orders: [], pid: '' };
addRoute(/^\/p\/([^/]+)\/quality\/new$/, async (m, q) => {
  const pid = m[1];
  const o = await api('orders?' + qs({ project: pid }));
  if (QN.pid !== pid) { QN.pid = pid; QN.sel = new Set(); QN.file = null; QN.q = ''; QN.mode = 'multi'; }
  if (q.d) { QN.sel.add(q.d.toUpperCase()); }
  QN.orders = o.ok ? o.orders : [];
  setCurP(pid);
  const bar = isOp() ? `<a class="btn" href="#/p/${pid}/quality">取消</a><button class="btn p" data-act="submitDoc">上传并覆盖</button>` : `<a class="btn" href="#/p/${pid}/quality">返回</a>`;
  setAfter(() => qnList());
  return shell('projects', `<div class="wrap"><section class="hero">
    <div class="row"><span class="mark"><b>●</b> 上传合格证</span><span class="mark">一证可覆盖多台</span></div>
    <div style="display:flex;align-items:center;gap:14px;margin-top:10px">${ICONS.quality(44)}<div><h1 class="ptitle" style="margin:0">这张证，覆盖哪些设备？</h1></div></div></section>
    <section class="sec">
      <button class="btn" id="qnFileBtn" data-act="qnFile" style="width:100%">${QN.file ? '已选：' + esc(QN.file.name) : '选择合格证文件（图片或 PDF）'}</button>
      <div class="formgrid" style="margin-top:12px"><label>名称<input id="qnTitle" placeholder="例如 合格证 · GX-8800 · 9 月批"></label><label>证书编号<input id="qnNo" placeholder="例如 HGZ-2026-0901"></label></div>
      <div class="row" style="margin:18px 0 8px"><span class="mark">覆盖范围</span></div>
      ${chips([['single', '单台'], ['multi', '勾选多台'], ['batch', '按批次'], ['range', '序列号范围']], QN.mode, 'qnmode')}
      <div id="qnBody" style="margin-top:12px">${qnBody()}</div>
    </section>${foot()}</div>`, { bar, cls: 'page-proj', tip: 'quality' });
});
function qnBody() {
  if (QN.mode === 'batch') {
    return `<label class="fl">订单（这个订单里的监管设备全部覆盖）<select id="qnOrder">${QN.orders.map(o => `<option value="${o.id}">${esc(o.order_no)} · ${o.sup} 台 · ${esc(o.node_name || '')}</option>`).join('')}</select></label>`;
  }
  if (QN.mode === 'range') {
    return `<div class="formgrid"><label>序列号从<input id="qnFrom" placeholder="2Q61A0X7K33"></label><label>到<input id="qnTo" placeholder="2Q61A0X7K52"></label></div><p class="pnote">按序列号从小到大排，落在这两个号之间的监管设备都算覆盖。</p>`;
  }
  return `<input class="search" id="qnQ" placeholder="搜编号、型号、序列号" value="${esc(QN.q)}" autocomplete="off">
    <div style="margin-top:8px">${chips([['', '全部监管设备'], ['nocert', '只看缺合格证的']], QN.flag, 'qnflag')}</div>
    <div class="row" style="margin:10px 0 6px"><span class="mark" id="qnCount">已选 ${QN.sel.size} 台${QN.mode === 'single' ? '（单台只选一台）' : ''}</span>${QN.mode === 'multi' ? '<button class="linkbtn" data-act="qnAll">全选当前列表</button>' : ''}</div>
    <div class="dlist" id="qnList"><div class="loading" style="padding:20px 0">加载中…</div></div>`;
}
async function qnList() {
  const el = $('#qnList'); if (!el) return;
  const j = await api('devices?' + qs({ project: QN.pid, star: 'key', q: QN.q, flag: QN.flag, limit: 80 }));
  if (!$('#qnList')) return;
  QN.list = j.ok ? j.items : [];
  el.innerHTML = QN.list.map(d => `<button class="rcrow ${QN.sel.has(d.id) ? 'ok' : ''}" data-act="qnTog" data-id="${d.id}"><span class="rcbox">${QN.sel.has(d.id) ? '✓' : ''}</span><span class="rcmain"><b>${d.id}${d.cov ? ' <i class="tagcov">已有质量文件</i>' : ''}</b><small>${esc(d.name)} · ${esc(d.model)}${d.sn ? ' · ' + esc(d.sn) : ''}</small></span></button>`).join('') || emptyBox('没有符合的设备');
}

/* ================= 清单导入 ================= */
// 2026-11-10 测试修复：去掉每行 500 台上限（改为一次最多 2 万台）；认列加 序号/单位/生产厂家/实物ID，
// 认不出的列按表头原样存成扩展信息；导入默认全部进监管，由使用者选默认档位；从子项进来直接导入该子项。
const IM_MAX = 20000;   // 一次导入最多展开的台数：每台都要生成编号、二维码，再多手机浏览器会卡
const IM_CHUNK = 1000;  // 每次发给后端的台数（分批写库，单批失败不影响已写入的批次）
const FIELDS = [['name', '名称'], ['model', '型号'], ['spec', '参数/规格'], ['qty', '数量'], ['unit', '单位'], ['brand', '品牌/生产厂家'], ['sn', '序列号/实物ID'], ['order_no', '订单号'], ['mother', '母项'], ['child', '子项'], ['seq', '序号（行号，不导入）'], ['extra', '自定义列（按表头名保存）'], ['skip', '（不导入）']];
const EXTRA_F = ['unit', 'brand', 'extra'];   // 这几类列都按「表头：内容」存进设备的扩展信息
const GUESS = {
  mother: [['母项'], ['集群'], ['标段']],
  child: [['子项'], ['合同包'], ['建设点']],
  order_no: [['订单号'], ['订单编号'], ['合同订单'], ['合同号'], ['合同编号'], ['订单'], ['po']],
  seq: [['序号'], ['行号'], ['no.'], ['no'], ['#']],
  sn: [['序列号'], ['实物id'], ['实物编码'], ['实物编号'], ['s/n'], ['sn'], ['条码'], ['出厂编号'], ['设备编码'], ['唯一编号'], ['资产编号']],
  qty: [['数量'], ['台数'], ['qty'], ['quantity'], ['件数']],
  unit: [['计量单位'], ['单位'], ['unit']],
  brand: [['生产厂家'], ['生产厂商'], ['厂家'], ['厂商'], ['制造商'], ['品牌'], ['brand'], ['manufacturer']],
  model: [['规格型号'], ['规格、型号'], ['型号'], ['model']],
  spec: [['技术参数'], ['技术规格'], ['参数'], ['配置'], ['规格'], ['描述'], ['spec']],
  name: [['设备名称'], ['货物名称'], ['物料名称'], ['产品名称'], ['名称'], ['品名'], ['设备'], ['货物'], ['物料'], ['name']],
};
const GUESS_ORDER = ['mother', 'child', 'order_no', 'seq', 'sn', 'qty', 'unit', 'brand', 'model', 'spec', 'name'];
const EXACT_ONLY = new Set(['seq']);  // 「序号」只认整格完全一样，免得把「序列号」「Serial No」认成行号
const IM = { header: [], rows: [], map: [], hasHeader: true, star: {}, defStar: 2, target: '', fixed: '', newName: '', newMother: '', msg: '', pid: '', fileName: '' };
const SAMPLE = `设备名称\t型号\t数量\t序列号\t订单号\t母项\t子项
GPU 智能算力服务器\tGX-8800\t4\t\tDD-2026-X01\tC 集群\t合同包1
400G 数据中心交换机\tNX-400\t2\t\tDD-2026-X01\tC 集群\t合同包1
400G 光模块\tOM-400\t8\t\tDD-2026-X01\tC 集群\t合同包1
高速线缆 AOC 10m\tAOC-400\t12\t\tDD-2026-X01\tC 集群\t合同包1
机柜导轨套件\tRL-2U\t4\t\tDD-2026-X01\tC 集群\t合同包1
分布式存储节点\tSX-300\t3\tSX26-9001,SX26-9002,SX26-9003\tDD-2026-X02\tC 集群\t合同包2
100G 汇聚交换机\tNX-100\t2\t\tDD-2026-X02\tC 集群\t合同包2
100G 光模块\tOM-100\t4\t\tDD-2026-X02\tC 集群\t合同包2
光纤跳线 LC-LC 3m\tFJ-LC3\t10\t\tDD-2026-X02\tC 集群\t合同包2
防火墙\tSF-60\t2\t\tDD-2026-X03\tC 集群\t合同包3（安全）
安全网关\tSG-30\t1\t\tDD-2026-X03\tC 集群\t合同包3（安全）
软件授权（运维平台）\tLIC-OPS\t1\t\tDD-2026-X03\tC 集群\t合同包3（安全）`;

function parseDelimited(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const first = t.split('\n').find(l => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : (first.split(',').length > first.split(';').length ? ',' : first.includes(';') ? ';' : ',');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"' && !cur) q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.map(r => r.map(c => String(c).trim())).filter(r => r.some(c => c));
}
const hnorm = h => String(h ?? '').toLowerCase().replace(/\s/g, '');
function guessMap(header, rows, hasHeader) {
  const map = header.map(() => 'skip');
  const used = new Set(); const sure = header.map(() => true);
  const hn = header.map(hnorm);
  for (const f of GUESS_ORDER) {
    let hit = -1, exact = false;
    outer: for (const [kw] of GUESS[f]) {
      for (let i = 0; i < hn.length; i++) if (!used.has(i) && hn[i] === kw) { hit = i; exact = true; break outer; }
    }
    if (hit < 0 && !EXACT_ONLY.has(f)) outer2: for (const [kw] of GUESS[f]) {
      for (let i = 0; i < hn.length; i++) if (!used.has(i) && hn[i].includes(kw)) { hit = i; break outer2; }
    }
    if (hit >= 0) { map[hit] = f; used.add(hit); sure[hit] = exact; }
  }
  // 认不出的列：有表头、有内容的，按表头原样存（「表头读什么就存什么」）
  if (hasHeader) header.forEach((h, i) => { if (map[i] === 'skip' && String(h).trim() && rows.some(r => r[i])) map[i] = 'extra'; });
  return { map, sure };
}
function looksHeader(r) {
  const all = GUESS_ORDER.filter(f => !EXACT_ONLY.has(f)).flatMap(f => GUESS[f].map(x => x[0]));
  return r.some(c => { const s = hnorm(c); return s && (s === '序号' || all.some(k => s.includes(k))); });
}
const imNoKids = () => !(IM.nodes || []).length && !IM.fixed;
function loadRows(rows, fileName) {
  IM.rows = []; IM.star = {}; IM.fileName = fileName || '';
  if (!rows.length) { IM.header = []; IM.map = []; IM.msg = '没有读到内容'; return; }
  IM.hasHeader = looksHeader(rows[0]);
  const width = Math.max(...rows.map(r => r.length));
  IM.header = IM.hasHeader ? Array.from({ length: width }, (_, i) => rows[0][i] || `列${i + 1}`) : Array.from({ length: width }, (_, i) => `列${i + 1}`);
  IM.rows = (IM.hasHeader ? rows.slice(1) : rows).map(r => Array.from({ length: width }, (_, i) => String(r[i] ?? '').trim()));
  const g = guessMap(IM.header, IM.rows, IM.hasHeader); IM.map = g.map; IM.sure = g.sure;
  if (imNoKids()) IM.map = IM.map.map(f => (f === 'mother' || f === 'child' ? 'skip' : f));  // 不分子项的项目：直接导进项目，母项/子项列不用
  if (!IM.map.includes('name')) { // 没认出名称：取第一个不是纯数字的列
    const i = IM.header.findIndex((_, k) => (IM.map[k] === 'skip' || IM.map[k] === 'extra') && IM.rows.some(r => r[k] && isNaN(Number(r[k]))));
    if (i >= 0) { IM.map[i] = 'name'; IM.sure[i] = false; }
  }
  IM.msg = '';
}
function splitSn(s) { return String(s || '').split(/[,，;；\s\n]+/).map(x => x.trim()).filter(Boolean); }
function qtyOf(v) { const m = String(v ?? '').replace(/[,，\s]/g, '').match(/\d+(\.\d+)?/); return m ? Math.round(Number(m[0])) : 0; }
function expandRows() {
  const col = f => IM.map.indexOf(f);
  const exCols = IM.map.map((f, i) => EXTRA_F.includes(f) ? i : -1).filter(i => i >= 0);
  const out = []; const srcs = []; const warn = []; const per = {};
  let want = 0, over = false;
  IM.rows.forEach((r, ri) => {
    const name = col('name') >= 0 ? r[col('name')] : '';
    if (!name) return;
    const star = IM.star[ri] !== undefined ? IM.star[ri] : IM.defStar;
    const sns = col('sn') >= 0 ? splitSn(r[col('sn')]) : [];
    let qty = col('qty') >= 0 ? qtyOf(r[col('qty')]) : 1;
    if (!qty || qty < 1) qty = 1;
    const n = sns.length > 1 ? sns.length : qty;
    if (sns.length > 1 && col('qty') >= 0 && qty > 1 && qty !== sns.length) warn.push(`第 ${ri + 1} 条数量写 ${qty}，但有 ${sns.length} 个序列号，按序列号个数导入 ${sns.length} 台`);
    if (sns.length === 1 && qty > 1) warn.push(`第 ${ri + 1} 条数量 ${qty} 但只有 1 个序列号，其余台序列号留空`);
    srcs.push(ri); per[ri] = n; want += n;
    if (over || out.length + n > IM_MAX) { over = true; return; }
    const extra = {}; exCols.forEach(i => { if (r[i]) extra[IM.header[i]] = r[i]; });
    const base = {
      src: ri, name, star, extra,
      model: col('model') >= 0 ? r[col('model')] : '', spec: col('spec') >= 0 ? r[col('spec')] : '',
      order_no: col('order_no') >= 0 ? r[col('order_no')] : '', mother: col('mother') >= 0 ? r[col('mother')] : '', child: col('child') >= 0 ? r[col('child')] : '',
    };
    for (let k = 0; k < n; k++) out.push({ ...base, sn: sns.length > 1 ? sns[k] : (sns.length === 1 && k === 0 ? sns[0] : '') });
  });
  return { out, srcs, warn, per, want, over };
}
const nodePath = (nodes, n) => { const p = n && nodes.find(x => x.id === n.parent_id); return n ? (p ? p.name + ' / ' : '') + n.name : ''; };
addRoute(/^\/p\/([^/]+)\/import$/, async (m, q) => {
  const pid = m[1];
  const pj = await api('project/' + pid);
  if (!pj.ok) return errPage('projects', pj);
  setCurP(pid);
  if (IM.pid !== pid) { IM.pid = pid; IM.rows = []; IM.header = []; IM.map = []; IM.star = {}; IM.defStar = 2; IM.target = ''; IM.newName = ''; IM.msg = ''; }
  IM.nodes = pj.nodes; IM.pname = pj.project.name; IM.split = pj.split || {};
  // 从某个子项进来（地址带 ?n=）：直接导入这个子项，不再问「放进哪个子项」
  const wasFixed = IM.fixed;
  IM.fixed = q.n === '_pool' ? '_mother' : q.n && pj.nodes.some(n => n.id === q.n) ? q.n : '';
  if (IM.fixed) IM.target = IM.fixed;
  else if (wasFixed) IM.target = '';
  else if (IM.target && !['auto', 'new', '_mother'].includes(IM.target) && !pj.nodes.some(n => n.id === IM.target)) IM.target = '';
  setAfter(() => { if (q.sample && !IM.rows.length) ACT.imSample(); else imRender(); });
  const back = `#/p/${pid}/devices${IM.fixed ? '?n=' + IM.fixed : ''}`;
  const bar = isOp() ? `<a class="btn" href="${back}">取消</a><button class="btn p" id="imGo" data-act="imConfirm">确认导入</button>` : `<a class="btn" href="${back}">返回</a>`;
  return shell('projects', `<div class="wrap"><section class="hero">
    <div class="row"><span class="mark"><b>●</b> 导入设备清单</span><span class="mark">${esc(pj.project.name)}${IM.fixed ? ' / ' + esc(IM.fixed === '_mother' ? POOL_NAME : nodePath(pj.nodes, pj.nodes.find(n => n.id === IM.fixed))) : ''}</span></div>
    <div style="display:flex;align-items:center;gap:14px;margin-top:10px">${ICONS.import(48)}<div><h1 class="ptitle" style="margin:0">粘贴或上传清单</h1><span class="sub" style="margin-top:4px">自动认列，确认后导入</span></div></div></section>
    <section class="sec">
      <div class="row"><span class="mark">01 放进来</span><span class="mark">.xlsx / .csv / 从 Excel 复制粘贴</span></div>
      <textarea class="ta" id="imText" rows="5" placeholder="从 Excel 里选中整张表，复制，粘贴到这里（第一行最好是列名）"></textarea>
      <div class="acts"><button class="btn" data-act="imFile">选择 .xlsx / .csv 文件</button><button class="btn" data-act="imSample">用示例清单试一试</button></div>
      <div id="imBody"></div>
      ${opOnlyNote()}
    </section>${foot()}</div>`, { bar, cls: 'page-proj', tip: 'list' });
});
function imTargetHtml() {
  const nodes = IM.nodes || [];
  const sp = IM.split || {};
  const poolHint = t => t === '_mother'
    ? (num(sp.outside) > 0 ? `<p class="pnote" style="margin:6px 0 0">这是母项总清单。子项里已有的设备，序列号（没有序列号就按名称+型号）对得上的，会直接算进母项清单，不会重复建。</p>` : `<p class="pnote" style="margin:6px 0 0">这是母项总清单，导进来先放在「${POOL_NAME}」，之后各子项导入自己的清单时，对得上的设备会从这里拆过去。</p>`)
    : t && t !== 'auto' && num(sp.unsplit) ? `<p class="pnote" style="margin:6px 0 0">母项清单里还有 <b>${num(sp.unsplit)}</b> 台没拆。这份清单里序列号（没有序列号就按名称+型号）对得上的，会从母项清单拆到这个子项，不会重复建设备；对不上的新建，并提示「不在母项清单里」。</p>` : '';
  if (IM.fixed) {
    const n = nodes.find(x => x.id === IM.fixed);
    return `<p class="pnote" style="margin:8px 0 0">导入到：<b>${esc(IM.fixed === '_mother' ? POOL_NAME : nodePath(nodes, n))}</b>（从这里点进来，直接导入这里）</p>${poolHint(IM.fixed)}`;
  }
  const hasCol = IM.map.includes('child') || IM.map.includes('mother');
  const hasKids = id => nodes.some(x => x.parent_id === id);
  const leaves = nodes.filter(n => !hasKids(n.id));
  const opts = [];
  if (hasCol) opts.push(['auto', '按清单里的「母项 / 子项」列自动建树']);
  opts.push(['_mother', `母项本身（${IM.pname || ''}）· 母项总清单`]);
  leaves.forEach(n => opts.push([n.id, '子项：' + nodePath(nodes, n)]));
  opts.push(['new', '新建一个子项…']);
  if (!opts.some(o => o[0] === IM.target)) IM.target = hasCol ? 'auto' : leaves.length ? leaves[0].id : '_mother';  // 下拉框显示的就是实际选中的，避免「看着选了、其实没选」
  const mothers = nodes.filter(n => !n.parent_id);
  return `<label class="fl">放进哪个子项
    <select id="imTarget" data-change="imTarget">${opts.map(([v, t]) => `<option value="${v}" ${IM.target === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>${poolHint(IM.target === 'new' ? 'new' : IM.target)}
    ${IM.target === 'new' ? `<div class="formgrid"><label>新子项名称<input id="imNewName" value="${esc(IM.newName || (IM.newName = nextKidName(nodes, null)))}" placeholder="例如 子项一 · 订单一"></label>${mothers.some(n => hasKids(n.id)) ? `<label>放在哪个母项下<select id="imNewMother"><option value="">（直接挂在项目下）</option>${mothers.filter(n => hasKids(n.id)).map(n => `<option value="${n.id}" ${IM.newMother === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>` : ''}</div>` : ''}`;
}
// 导进子项、清单里又没有订单号列：订单号自动填成子项名，「到货」标签里就有一张单能成批签收
function imAutoOrder() {
  if (IM.map.includes('order_no') || imNoKids()) return '';
  const t = IM.fixed || IM.target;
  if (t === 'new') return IM.newName || '';
  if (!t || t === 'auto' || t === '_mother') return '';
  const n = (IM.nodes || []).find(x => x.id === t);
  return n ? n.name : '';
}
function imRender() {
  const el = $('#imBody'); if (!el) return;
  if (!IM.rows.length) { el.innerHTML = IM.msg ? `<p class="pnote" style="margin-top:12px;color:var(--acc)">${esc(IM.msg)}</p>` : ''; return; }
  if (imNoKids()) IM.target = '_mother';   // 不分子项的项目：直接导进项目本身（数据照旧存在 node_id 空串）
  const { out, srcs, warn, per, want, over } = expandRows();
  const cnt = [0, 0, 0]; out.forEach(d => cnt[d.star]++);
  const nameCol = IM.map.indexOf('name');
  const optText = (k, t, i) => k === 'extra' ? `自定义列：存为「${IM.header[i]}」` : t;
  el.innerHTML = `
    <div class="row" style="margin-top:22px"><span class="mark">02 认列</span><span class="mark">认错了可以在下拉框里改</span></div>
    <div class="mapgrid">${IM.header.map((h, i) => `<div class="mapc ${IM.map[i] !== 'skip' && IM.sure && !IM.sure[i] ? 'unsure' : ''}"><small>${esc(h)}</small>
      <select data-change="imMap" data-i="${i}">${FIELDS.map(([k, t]) => `<option value="${k}" ${IM.map[i] === k ? 'selected' : ''}>${esc(optText(k, t, i))}</option>`).join('')}</select>
      <span>${esc((IM.rows.find(r => r[i]) || [])[i] || '')}</span></div>`).join('')}</div>
    ${nameCol < 0 ? '<p class="pnote" style="color:var(--acc)">还没有指定「名称」列，请在上面选一列当名称。</p>' : ''}
    <p class="pnote">「序号」是表格的行号，不会当成序列号；「实物ID」认作序列号（一台设备一个号）。单位、生产厂家和认不出的列，按表头原样存进设备信息，设备页和清单里能看到。</p>
    ${imNoKids() ? '' : `<div class="row" style="margin-top:22px"><span class="mark">03 去哪</span></div>${imTargetHtml()}`}
    <div class="row" style="margin-top:22px"><span class="mark">${imNoKids() ? '03' : '04'} 导入后设备默认</span><span class="mark">主设备、重点关注都进监管</span></div>
    ${chips([['2', '主设备'], ['1', '重点关注'], ['0', '普通（不进监管）']], IM.defStar, 'imDef')}
    <div class="row" style="margin-top:22px"><span class="mark">${imNoKids() ? '04' : '05'} 预览</span><span class="mark">${srcs.length} 行 → 展开成 ${num(want)} 台</span></div>
    ${imAutoOrder() ? `<p class="pnote" style="margin:6px 0 0">这份清单没有订单号，到货时按「${esc(imAutoOrder())}」整批签收。清单里有订单号列的话，会按订单号分批。</p>` : ''}
    ${over ? `<div class="warnbox">这份清单展开后共 ${num(want)} 台，超过一次 ${num(IM_MAX)} 台的上限（每台都要生成编号和二维码，再多手机浏览器会卡）。请拆成几份分别导入，比如按订单或子项分开。</div>` : ''}
    <div class="stats"><div><small>${starSvg(2).replace('class="star-svg', 'class="star-svg inl')} 主设备</small><b>${cnt[2]}</b></div><div><small>重点关注</small><b>${cnt[1]}</b></div><div><small>普通</small><b>${cnt[0]}</b></div></div>
    <p class="pnote" style="margin:6px 0 0">导入后进入监管 <b>${cnt[2] + cnt[1]}</b> 台（主设备 + 重点关注），普通 ${cnt[0]} 台只留档。</p>
    ${warn.length ? `<div class="warnbox">${warn.slice(0, 4).map(esc).join('<br>')}${warn.length > 4 ? `<br>…还有 ${warn.length - 4} 条` : ''}</div>` : ''}
    <div class="dlist imp">${srcs.slice(0, 30).map(ri => {
      const r = IM.rows[ri]; const star = IM.star[ri] !== undefined ? IM.star[ri] : IM.defStar;
      const n = per[ri]; const d0 = out.find(d => d.src === ri) || { name: r[nameCol], model: '', sn: '', order_no: '', mother: '', child: '', extra: {} };
      const ex = Object.entries(d0.extra || {}).filter(([k]) => !/单位/.test(k)).map(([, v]) => v);
      return `<div class="drow2 ${star === 0 ? 'plain' : ''}"><button class="star s${star}" data-act="imStar" data-i="${ri}">${starSvg(star)}</button>
        <div class="dmain"><div class="id" style="font-family:var(--sans)">${esc(d0.name)}${n > 1 ? `<span class="dn">× ${num(n)} 台</span>` : ''}</div><div class="cat">${[d0.model, d0.sn, ...ex, d0.order_no, [d0.mother, d0.child].filter(Boolean).join(' / ')].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="dst"><div class="nd">${STAR_NAME[star]}</div></div></div>`;
    }).join('')}</div>
    ${srcs.length > 30 ? `<p class="pnote">只预览前 30 行，其余行按同样规则导入。</p>` : ''}
    <p class="pnote">点星可单独改这一行的档位（普通 → 主设备 → 重点关注），导入后在设备清单里也能随时改。数量大于 1 又没有序列号的行，会展开成多台，一台一码。</p>`;
}

/* ================= 资料生成（Word 模板导出） ================= */
const EX = { pid: '', node: '', order: '', tpl: 'builtin-acceptance', scope: 'project' };
const PLACEHOLDERS = {
  global: [['项目名', '项目名称'], ['子项', '导出范围（子项名或订单号）'], ['导出日期', '今天的日期'], ['设备数', '本次导出的设备台数'], ['已验收数', '其中已验收的台数']],
  loop: [['序号', '1、2、3…'], ['设备编号', 'ZJ-0007'], ['名称', '设备名称'], ['型号', '型号'], ['序列号', '清单序列号'], ['到货日期', '到货签收日期'], ['质量文件', '覆盖它的合格证名称，缺则写「缺」'], ['验收结论', '已验收 / 未验收'], ['母项', '母项名'], ['子项名', '子项名'], ['订单号', '订单号'], ['星标', '主设备 / 重点关注']],
};
addRoute(/^\/export$/, async (m, q) => {
  const [pj, tp] = await Promise.all([api('portal'), api('templates')]);
  if (!pj.ok) return errPage('export', pj);
  if (!EX.pid || !pj.projects.some(p => p.id === EX.pid)) EX.pid = CURP && pj.projects.some(p => p.id === CURP) ? CURP : pj.projects[0].id;
  const [prj, ord] = await Promise.all([api('project/' + EX.pid), api('orders?project=' + EX.pid)]);
  const leaves = prj.ok ? leafNodes(prj.nodes) : [];
  const templates = tp.ok ? tp.templates : [];
  EX.list = templates;
  if (EX.scope === 'node' && !leaves.some(n => n.id === EX.node)) EX.node = leaves[0] ? leaves[0].id : '';
  if (EX.scope === 'order' && !(ord.ok && ord.orders.some(x => x.id === EX.order))) EX.order = ord.ok && ord.orders[0] ? ord.orders[0].id : '';
  if (!templates.some(t => t.id === EX.tpl)) EX.tpl = templates[0] ? templates[0].id : '';
  const op = isOp();
  const inner = `<div class="wrap">
    <section class="hero"><div class="row"><span class="mark"><b>●</b> 导出资料</span><span class="mark">套用你们自己的 Word 模板</span></div>
      <div style="display:flex;align-items:center;gap:14px;margin-top:10px">${ICONS.doc(48)}<div><h1 class="htitle sm" style="margin:0">一键导出验收资料<span>数字照原始记录填，不用手抄</span></h1></div></div></section>
    <section class="sec">
      <div class="row"><span class="mark">01 导出什么</span></div>
      <div class="formgrid">
        <label>项目<select data-change="exPid">${pj.projects.map(p => `<option value="${p.id}" ${p.id === EX.pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label>范围<select data-change="exScope"><option value="project">整个项目</option><option value="node" ${EX.scope === 'node' ? 'selected' : ''}>某个子项</option><option value="order" ${EX.scope === 'order' ? 'selected' : ''}>某个订单批次</option></select></label>
        ${EX.scope === 'node' ? `<label>子项<select data-change="exNode">${leaves.map(n => `<option value="${n.id}" ${EX.node === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>` : ''}
        ${EX.scope === 'order' ? `<label>订单<select data-change="exOrder">${(ord.ok ? ord.orders : []).map(o => `<option value="${o.id}" ${EX.order === o.id ? 'selected' : ''}>${esc(o.order_no)}（${o.sup} 台）</option>`).join('')}</select></label>` : ''}
        <label>模板<select data-change="exTpl">${templates.map(t => `<option value="${t.id}" ${EX.tpl === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      </div>
      <div class="acts" style="margin-top:12px"><button class="btn p" data-act="doExport">导出 Word</button><button class="btn" data-act="tplScan">检查模板占位符</button></div>
      <p class="pnote" id="exMsg"></p>
    </section>
    <section class="sec">
      <div class="row"><span class="mark">02 我的模板</span><span class="mark">${templates.length} 份</span></div>
      <div class="dlist">${templates.map(t => `<div class="qrow"><div><div class="id" style="font-family:var(--sans)">${esc(t.name)}</div><div class="cat">${t.kind === 'builtin' ? '内置示例 · 含设备表格循环' : '上传于 ' + md(t.ts)}</div></div><div class="qr"><small>${t.kind === 'builtin' ? `<a href="/templates/设备验收登记表.docx" download>下载看看 ›</a>` : (op ? `<button class="linkbtn" style="letter-spacing:0" data-act="delTpl" data-id="${t.id}">删除</button>` : '')}</small></div></div>`).join('')}</div>
      ${op ? '<div class="acts" style="margin-top:10px"><button class="btn" data-act="upTpl">上传我的 Word 模板（.docx）</button></div>' : opOnlyNote()}
    </section>
    <section class="sec">
      <div class="row"><span class="mark">03 怎么在 Word 里写占位符</span><span class="mark">用大括号</span></div>
      <p class="pnote" style="margin:0 0 12px">在你们自己的 Word 里，要填数据的地方写 <b class="mono">{占位符}</b>，上传即可。设备表格：把<b>表格的一行</b>写成循环，第一格开头写 <b class="mono">{#设备}</b>，最后一格结尾写 <b class="mono">{/设备}</b>，中间各格写下面的占位符。（让 AI 自动在模板里找空位换成占位符，这一步这一版还没做，先列清单给你们自己填。）</p>
      <div class="kv"><div><small>整份文档里用</small><b>${PLACEHOLDERS.global.map(([k, d]) => `<span class="mono">{${k}}</span> ${d}`).join('<br>')}</b></div>
      <div><small>表格每一行里用（放在 {#设备} … {/设备} 之间）</small><b>${PLACEHOLDERS.loop.map(([k, d]) => `<span class="mono">{${k}}</span> ${d}`).join('<br>')}</b></div></div>
    </section>${foot()}</div>`;
  return shell('export', inner, { cls: 'page-proj' });
});
async function tplBuffer(t) {
  if (t.kind === 'builtin') { const r = await fetch(t.file_key); if (!r.ok) throw new Error('内置模板没取到'); return r.arrayBuffer(); }
  const r = await fetch('/api/file/' + encodeURIComponent(t.file_key));
  if (!r.ok) throw new Error('模板文件没取到，可能已被重置清掉，请重新上传');
  return r.arrayBuffer();
}
async function exportDoc(t, scan) {
  const ok = await Promise.all([loadScript('vendor/pizzip.min.js'), loadScript('vendor/docxtemplater.min.js')]);
  if (!ok.every(Boolean) || !window.PizZip || !window.docxtemplater) throw new Error('导出组件没加载出来');
  const buf = await tplBuffer(t);
  const zip = new PizZip(buf);
  if (scan) {
    const xml = zip.file('word/document.xml') ? zip.file('word/document.xml').asText() : '';
    const text = xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
    const found = [...new Set([...text.matchAll(/\{[#\/^]?\s*([^{}\n]+?)\s*\}/g)].map(x => x[1]))];
    return found;
  }
  const d = await api('export-data?' + qs({ project: EX.pid, node: EX.scope === 'node' ? EX.node : '', order: EX.scope === 'order' ? EX.order : '' }));
  if (!d.ok) throw new Error(d.error || '数据没取到');
  const rows = d.rows.map((r, i) => ({
    序号: i + 1, 设备编号: r.id, 名称: r.name, 型号: r.model || '', 序列号: r.sn || '', 到货日期: r.arrive_ts ? ymd(r.arrive_ts) : '—',
    质量文件: r.cert || '缺', 验收结论: r.done >= 6 ? '已验收 ' + (r.acc_ts ? ymd(r.acc_ts) : '') : '未验收（' + DONE_LABEL[r.done] + '）',
    母项: r.mother || '', 子项名: r.child || '', 订单号: r.order_no || '', 星标: STAR_NAME[r.star], 状态: r.status === 'short' ? '少到' : '正常',
  }));
  const data = { 项目名: d.project, 子项: d.scope, 导出日期: ymd(Date.now()), 设备数: rows.length, 已验收数: d.rows.filter(r => r.done >= 6).length, 设备: rows, 设备清单: rows };
  const doc = new window.docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  doc.render(data);
  const blob = doc.getZip().generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  return { blob, name: `${d.project}-${d.scope}-${t.name}-${ymd(Date.now())}.docx`.replace(/[\\/:*?"<>|\s]+/g, '_'), count: rows.length };
}

/* ================= 二维码标签 / 假铭牌 ================= */
const QV = { page: 0, node: '' };
const QR_ALL_MAX = 500;   // 一次全部印的上限 = 设备接口单次最多返回 500 台
addRoute(/^\/qr$/, async (m, q) => {
  const pj0 = await api('portal');
  if (!pj0.ok) return errPage('projects', pj0);
  const pid = q.p || CURP || pj0.projects[0].id;
  const prj = await api('project/' + pid);
  const all = q.all === '1';
  const size = all ? QR_ALL_MAX : 40;
  const node = q.n || '';
  const page = all ? 0 : Number(q.pg) || 0;
  let j = await api('devices?' + qs({ project: pid, node, star: 'key', limit: size, offset: page * size }));
  const total = j.total || 0;
  const tooMany = all && total > QR_ALL_MAX;
  if (tooMany) j = await api('devices?' + qs({ project: pid, node, star: 'key', limit: 40, offset: 0 }));
  const nodes = prj.ok ? prj.nodes : [];
  const pname = prj.ok ? prj.project.name : '';
  const nname = node === '_pool' ? POOL_NAME : node ? (nodes.find(n => n.id === node) || {}).name || '' : '';
  const base = `#/qr?p=${pid}${node ? '&n=' + node : ''}`;
  const back = `#/p/${pid}/devices${node ? '?n=' + node : ''}`;
  const poolOpt = nodes.length && prj.ok && num(prj.split.unsplit) ? `<option value="_pool" ${node === '_pool' ? 'selected' : ''}>${POOL_NAME}</option>` : '';
  const shown = tooMany ? 40 : size;
  const inner = `<div class="wrap">
    <a class="qrback noprint" href="${back}">‹ 回到 ${esc(pname)}${nname ? ' / ' + esc(nname) : ''}</a>
    <h1 class="qrtitle noprint">二维码标签 · ${esc(pname)}${nname ? ' · ' + esc(nname) : ''} · 共 ${num(total)} 台</h1>
    <div class="printbar"><div style="display:flex;align-items:center;gap:12px">${ICONS.qr(44)}<p>每台一张二维码，码里只放设备页网址，数据改了不用重印；码下方印着编号，刮花了也能手输。<br>只印监管设备（主设备、重点关注）。评委用手机相机扫就能打开，只读。</p></div><button class="btn p" data-act="print">打印</button></div>
    <div class="formgrid noprint"><label>项目<select data-change="qrProj">${pj0.projects.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    ${nodes.length ? `<label>子项<select data-change="qrNode"><option value="">全部子项</option>${poolOpt}${leafNodes(nodes).map(n => `<option value="${n.id}" ${node === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>` : ''}</div>
    <div class="noprint" style="margin:12px 0 0">${chips([['', '每页 40 张'], ['1', `全部一起印（最多 ${QR_ALL_MAX} 张）`]], all ? '1' : '', 'qrAll')}</div>
    ${tooMany ? `<div class="warnbox noprint">这里有 ${num(total)} 台，一次最多印 ${QR_ALL_MAX} 张。请在上面选一个子项，分开印。</div>` : ''}
    <div class="qrgrid">${(j.items || []).map(d => `<div class="qrc">${qrSvg(devUrl(d.id))}<b>${d.id}</b><small>${esc(d.name)}</small></div>`).join('')}</div>
    <div class="foot noprint"><span class="mark">${esc(location.origin)}</span><span class="mark">${total ? (all && !tooMany ? `1–${total}` : `${page * shown + 1}–${Math.min(total, page * shown + shown)}`) : 0} / ${total} 台 ${!all && page > 0 ? `· <a href="${base}&pg=${page - 1}">上一页</a>` : ''} ${!all && (page + 1) * size < total ? `· <a href="${base}&pg=${page + 1}">下一页</a>` : ''}</span></div></div>`;
  return shell('projects', inner, { cls: 'page-qr' });
});

function barcode(text) {
  let x = 0, d = '';
  for (const ch of text) {
    const v = ch.charCodeAt(0);
    for (let k = 0; k < 4; k++) {
      const w = ((v >> k) & 3) + 1;
      if (k % 2 === 0) d += `M${x} 0h${w}v10h-${w}z`;
      x += w + 1;
    }
  }
  return `<svg class="bc" viewBox="0 0 ${x} 10" preserveAspectRatio="none"><path d="${d}" fill="#15171a"/></svg>`;
}
addRoute(/^\/plates$/, async () => {
  const j = await api('devices?ids=ZJ-0006,ZJ-0007,ZJ-0008&star=all');
  const map = Object.fromEntries((j.items || []).map(d => [d.id, d]));
  const picks = [['ZJ-0007', true], ['ZJ-0006', false], ['ZJ-0008', false]];
  const cells = picks.map(([id, wrong]) => {
    const d = map[id]; if (!d) return '';
    const s = d.sn || 'NA';
    const printed = wrong ? s.slice(0, -2) + s[s.length - 1] + s[s.length - 2] : s;
    const suffix = /交换机/.test(d.name) ? 'Switch' : /服务器/.test(d.name) ? 'Server' : 'Appliance';
    return `<div class="pcell">
      <div class="cap"><span class="mark">${id} · ${wrong ? '<b>故意印错</b>（末两位对调，演示核对出错）' : '印正确序列号'}</span></div>
      <div class="plateP"><h4>DEMO TECH CO., LTD.</h4>
        <p>Model: ${esc(d.model)} ${suffix}</p>
        <p>S/N: ${esc(printed)}</p>
        <p>220V~ 50Hz 3200W</p>
        ${barcode(printed)}<span class="scr"></span><span class="scr"></span></div>
      <p class="mark pidp" style="margin-top:6px;display:none">贴于 ${id}</p></div>`;
  }).join('');
  return shell('ledger', `<div class="wrap">
    <div class="printbar"><div style="display:flex;align-items:center;gap:12px">${ICONS.qr(44)}<p>假铭牌，决赛前打印出来贴在道具箱上让 AI 读。<br>ZJ-0007 这张序列号故意印错，用来现场演示核对出错。</p></div><button class="btn p" data-act="print">打印</button></div>
    <div class="platelist">${cells}</div>
    <div class="foot"><span class="mark">仅演示用 · 虚构厂家</span><span class="mark">打印时说明文字不会出现</span></div></div>`, { cls: 'page-plates' });
});
