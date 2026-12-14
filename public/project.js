/* 项目页：项目树 + 五个标签（设备、到货、质量文件、验收移交、异常） */
'use strict';

const PV = { open: new Set(), inited: {}, treeQ: '', devStar: 'key', devFlag: '', devQ: '', devStage: '', devLimit: 60, issueF: 'all', cur: null };

/* ---------- 设备行（项目页、台账共用） ---------- */
function devRow(d, op, nm, showProj) {
  const flags = [];
  if (d.oi) flags.push(`<em>异常 ${d.oi}</em>`);
  if (d.star >= 1 && d.done >= 3 && d.status === 'normal' && !d.cov) flags.push('缺合格证');
  if (d.status === 'short') flags.push('少到 · 已关单');
  const sub = [[d.model, d.sn].filter(Boolean).map(esc).join(' · '), extraLine(d), nm && nm[d.node_id] ? esc(nm[d.node_id]) : ''].filter(Boolean).join(' · ');
  return `<div class="drow2 ${d.star === 0 ? 'plain' : ''}">
    ${starBtn(d, op)}
    <a class="dmain" href="#/d/${d.id}"><div class="id">${d.id}<span class="dn">${esc(d.name)}</span></div><div class="cat">${sub}</div></a>
    <a class="dst" href="#/d/${d.id}"><div class="nd ${d.oi ? 'warn' : ''}">${d.star === 0 ? '普通 · 不监管' : DONE_LABEL[d.done]}</div><div class="st">${flags.join(' · ') || '&nbsp;'}</div></a>
    <button class="qrbtn" data-act="qrOne" data-id="${d.id}" data-name="${esc(d.name)}" aria-label="${d.id} 的二维码" title="这台的二维码">${QR_ICO}</button>
    ${d.star >= 1 ? seg7(d.done) : ''}
  </div>`;
}

/* ---------- 项目树 ---------- */
function buildTree(nodes) {
  const byId = {}; nodes.forEach(n => { byId[n.id] = { ...n, kids: [] }; });
  const roots = [];
  nodes.forEach(n => { const x = byId[n.id]; if (n.parent_id && byId[n.parent_id]) byId[n.parent_id].kids.push(x); else roots.push(x); });
  const agg = n => {
    n.a = { key: num(n.key), accepted: num(n.accepted), arrived: num(n.arrived), issues: num(n.issues) };
    n.kids.forEach(k => { agg(k); ['key', 'accepted', 'arrived', 'issues'].forEach(f => { n.a[f] += k.a[f]; }); });
  };
  roots.forEach(agg);
  return { roots, byId };
}
function treeHtml(pid, tab, nodes, sel) {
  const { roots, byId } = buildTree(nodes);
  const q = PV.treeQ.trim().toLowerCase();
  const match = n => !q || n.name.toLowerCase().includes(q);
  const hit = n => match(n) || n.kids.some(hit);
  const selPath = new Set(); let c = sel && byId[sel];
  while (c) { selPath.add(c.id); c = c.parent_id && byId[c.parent_id]; }
  const row = (n, depth) => {
    const has = n.kids.length > 0;
    const open = q ? true : PV.open.has(n.id);
    const kids = has && open ? n.kids.filter(k => !q || hit(k)).map(k => row(k, depth + 1)).join('') : '';
    return `<div class="trow ${sel === n.id ? 'sel' : ''}" style="--d:${depth}">
      ${has ? `<button class="tcaret ${open ? 'open' : ''}" data-act="tg" data-id="${n.id}" aria-label="展开折叠"><svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 1.5l4 3.5-4 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : '<span class="tcaret none"></span>'}
      <a class="tname" href="#/p/${pid}/${tab}?n=${n.id}"><span class="tn">${esc(n.name)}</span><span class="tm">验收 ${n.a.accepted}/${n.a.key}${n.a.issues ? ` · <b class="hot">异常 ${n.a.issues}</b>` : ''}</span></a>
      <i class="tbar"><b style="width:${pct(n.a.accepted, n.a.key)}%"></b></i>
    </div>${kids}`;
  };
  const list = roots.filter(n => !q || hit(n));
  const pj0 = PV.cur && PV.cur.pid === pid ? PV.cur.pj : null;
  if (!nodes.length) {
    // 不分子项的项目：不出现「母项」「未拆分」（2026-11-11 入口重设计 4.1.3）
    return `<div class="trow all sel" style="--d:0"><span class="tcaret none"></span><a class="tname" href="#/p/${pid}/${tab}"><span class="tn">全部设备 · ${num(pj0 && pj0.stats.total)} 台</span></a></div>`
      + (isOp() ? '<p class="pnote" style="margin:10px 0 0">设备多了想分开管？<button class="linkbtn acc" data-act="newNode">＋ 添加子项</button></p>' : '');
  }
  // 项目本身就是母项：第一行是母项（汇总全部子项），有母项清单时第二行是「母项清单（未拆分）」
  const pj = PV.cur && PV.cur.pid === pid ? PV.cur.pj : null;
  const sp = (pj && pj.split) || {};
  const pname = pj ? pj.project.name : '';
  const pool = num(sp.mother_total) || num(sp.unsplit)
    ? `<div class="trow ${sel === '_pool' ? 'sel' : ''}" style="--d:0"><span class="tcaret none"></span><a class="tname" href="#/p/${pid}/${tab}?n=_pool"><span class="tn">${POOL_NAME}</span><span class="tm">${num(sp.unsplit) ? `<b class="hot">${num(sp.unsplit)} 台待拆到子项</b>` : '已全部拆到子项'}</span></a></div>` : '';
  return `<div class="trow all ${sel ? '' : 'sel'}" style="--d:0"><span class="tcaret none"></span><a class="tname" href="#/p/${pid}/${tab}"><span class="tn">母项 · ${esc(pname)}</span><span class="tm">${leafNodes(nodes).length} 个子项 · 汇总全部</span></a></div>`
    + pool + (list.map(n => row(n, 0)).join('') || (nodes.length ? '<div class="empty" style="height:60px;margin:8px 0">没有匹配的子项</div>' : `<div class="empty" style="height:60px;margin:8px 0">还没有子项${isOp() ? '，点上面「＋ 添加子项」' : ''}</div>`));
}
function refreshTree() {
  const c = PV.cur; const el = $('#treeBox');
  if (c && el) el.innerHTML = treeHtml(c.pid, c.tab, c.pj.nodes, c.node);
}

/* ---------- 路由 ---------- */
const TABS = [['devices', '设备清单'], ['ship', '到货'], ['quality', '质量文件'], ['accept', '验收'], ['issues', '异常']];
// 进了项目，顶部菜单一律亮「项目」；后台模式的「透视」说明仍按标签给
const TIP_OF = { devices: 'list', ship: 'ship', quality: 'quality', accept: 'accept', issues: 'projects' };

addRoute(/^\/p\/([^/]+)(?:\/(devices|ship|quality|accept|issues))?$/, async (m, q) => {
  const pid = decodeURIComponent(m[1]);
  const tab = m[2] || 'devices';
  const node = q.n || '';
  const pj = await api('project/' + pid);
  if (!pj.ok) return errPage('projects', pj);
  setCurP(pid);
  PV.cur = { pid, tab, node, pj };
  if (!PV.inited[pid]) {
    PV.inited[pid] = true;
    const kids = leafNodes(pj.nodes).length;
    pj.nodes.filter(n => !n.parent_id).forEach(n => { if (kids <= 14) PV.open.add(n.id); });
  }
  // 选中子项时，把它的上级展开
  if (node) { let c = pj.nodes.find(n => n.id === node); while (c && c.parent_id) { PV.open.add(c.parent_id); c = pj.nodes.find(n => n.id === c.parent_id); } }
  const st = pj.stats, nodeName = node === '_pool' ? POOL_NAME : node ? (pj.nodes.find(n => n.id === node) || {}).name : '';
  const sp = pj.split || {};
  const unsplit = num(sp.unsplit);
  const noKids = !pj.nodes.length;
  const doneLbl = unsplit && !noKids ? ' · <span class="hot">母项未完成</span>' : num(st.key) && num(st.accepted) === num(st.key) ? ' · 全部验收' : '';
  const content = await tabContent(tab, pid, node, pj);
  const inner = `<div class="wrap">
  <section class="hero">
    <div class="row"><span class="mark"><b>●</b> 项目</span>
      <select class="psel" id="pSel" data-change="pSel">${pj.all.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    <h1 class="ptitle">${esc(pj.project.name)}</h1>
    ${isOp() ? '<div class="pjops"><button class="linkbtn" data-act="editProject">修改项目</button><button class="linkbtn red" data-act="delProject">删除项目</button></div>' : ''}
    ${stepStrip(pj, node)}
    ${num(st.total) ? `<div class="big col"><div class="num">${num(st.accepted)}<span>/${num(st.key)}</span></div>
      <div class="side"><b>已验收${doneLbl}</b><small>监管设备 ${num(st.key)} 台（主设备 ${num(st.main)} · 重点关注 ${num(st.focus)}）· 普通 ${num(st.total) - num(st.key)} 台不进监管</small></div></div>
    ${stageStrip(pj.stage)}
    ${noKids ? '' : motherSummary(pj)}` : emptyProject(pid)}
  </section>
  <div class="pcols">
    <aside class="ptree">
      ${noKids ? '<div class="row"><span class="mark">01 范围</span></div>' : `<div class="row"><span class="mark">01 子项</span>${isOp() ? '<button class="linkbtn" data-act="newNode">＋ 添加子项</button>' : `<span class="mark">${leafNodes(pj.nodes).length} 个</span>`}</div>
      <input class="search" id="treeQ" placeholder="搜子项（几百个也能找）" value="${esc(PV.treeQ)}" autocomplete="off">`}
      <div class="tree" id="treeBox">${treeHtml(pid, tab, pj.nodes, node)}</div>
    </aside>
    <main class="pmain">
      <div class="tabbar">${TABS.map(([k, t]) => `<a class="${tab === k ? 'on' : ''}" href="#/p/${pid}/${k}${node ? '?n=' + node : ''}">${t}${k === 'issues' && pj.counts.open_issues ? `<sup>${pj.counts.open_issues}</sup>` : ''}</a>`).join('')}</div>
      ${node ? `<div class="scope">范围：<b>${esc(nodeName)}</b><a href="#/p/${pid}/${tab}">清除 ✕</a>${isOp() && node !== '_pool' ? '<span class="nops"><button class="linkbtn" data-act="editNode">改名</button><button class="linkbtn red" data-act="delNode">删除</button></span>' : ''}</div>` : ''}
      ${content}
    </main>
  </div>
  ${foot()}
</div>`;
  const bar = tab === 'devices' && isOp()
    ? `<a class="btn" href="#/p/${pid}/import${node ? '?n=' + node : ''}" style="flex:1">导入设备清单</a><button class="btn p" data-act="scan">扫码</button>` : '';
  setAfter(() => { if (tab === 'devices') refreshDevList(); });
  return shell('projects', inner, { cls: 'page-proj', bar, tip: TIP_OF[tab] });
});

/* ---------- 四步条：① 导入清单 → ② 印码贴码 → ③ 扫码办理 → ④ 导出资料（当前该做的那一步亮） ---------- */
function stepStrip(pj, node) {
  const pid = pj.project.id;
  const nd = node && node !== '_pool' ? pj.nodes.find(n => n.id === node) : null;
  const s = nd ? subtreeStats(pj.nodes, nd.id) : { total: num(pj.stats.total), key: num(pj.stats.key), arrived: num(pj.stats.arrived), accepted: num(pj.stats.accepted) };
  const cur = !s.total ? 1 : !s.arrived ? 2 : s.accepted < s.key || !s.key ? 3 : 4;
  const nq = nd ? '?n=' + nd.id : '', na = nd ? '&n=' + nd.id : '';
  const steps = [
    { t: '导入清单', st: s.total ? `已导入 ${num(s.total)} 台` : '还没有设备', b: '导入设备清单', attr: `data-act="goImport" data-href="#/p/${pid}/import${nq}"` },
    { t: '印码贴码', st: '每台一张码', b: '印二维码', attr: `data-act="go" data-href="#/qr?p=${pid}${na}"` },
    { t: '扫码办理', st: `到货 ${num(s.arrived)} · 验收 ${num(s.accepted)}`, b: '扫码', attr: 'data-act="scan"', more: `<a class="st4-more" href="#/p/${pid}/ship${nq}">没带手机？在「到货」里成批签收 ›</a>` },
    { t: '导出资料', st: `已验收 ${num(s.accepted)} 台`, b: '导出验收表', attr: `data-act="goExport" data-p="${pid}" data-n="${nd ? nd.id : ''}"` },
  ];
  return `<div class="steps4">
    <div class="row"><span class="mark">${nd ? esc(nd.name) + ' · ' : ''}四步</span></div>
    <div class="st4g">${steps.map((x, i) => `<div class="st4 ${cur === i + 1 ? 'on' : 'off'}">
      <div class="st4-full"><div class="st4-h"><i>${'①②③④'[i]}</i>${x.t}</div><div class="st4-s">${x.st}</div>
        <button class="btn ${cur === i + 1 ? 'p' : ''}" ${x.attr}>${x.b}</button>${x.more || ''}</div>
      <button class="st4-line" ${x.attr}><i>${'①②③④'[i]}</i>${x.t}<small>${x.st}</small><span>›</span></button>
    </div>`).join('')}</div>
  </div>`;
}
/* 刚新建的空项目（5.1） */
function emptyProject(pid, node = '', title = '这个项目还是空的。') {
  const n = node && node !== '_pool' ? node : '';
  return `<div class="empty5">
    <p><b>${title}</b><br>先把设备清单导进来：Excel 直接拖进来，或者整张表复制粘贴都行。</p>
    <div class="acts"><button class="btn p" data-act="goImport" data-href="#/p/${pid}/import${n ? '?n=' + n : ''}">导入设备清单</button><button class="btn" data-act="goImport" data-href="#/p/${pid}/import?sample=1${n ? '&n=' + n : ''}">用示例清单试一试</button></div>
  </div>`;
}

/* 母项汇总：母项清单总量 / 已拆分到子项 / 未拆分；子项合计和母项清单对不上时明显提示 */
function motherSummary(pj) {
  const sp = pj.split || {}, mt = num(sp.mother_total), split = num(sp.split), un = num(sp.unsplit), out = num(sp.outside);
  const kids = leafNodes(pj.nodes).length;
  if (!mt && !un) {
    return kids ? `<p class="pnote" style="margin-top:12px">母项汇总：${kids} 个子项合计 ${num(sp.total)} 台（没有导入母项总清单，不做拆分核对）。</p>` : '';
  }
  const ok = !un && !out;
  return `<div class="row" style="margin-top:18px"><span class="mark">母项汇总</span><span class="mark">${ok ? '子项合计 = 母项清单' : '<b class="hot">子项合计 ≠ 母项清单</b>'}</span></div>
    <div class="stats msum" style="margin-top:8px${out ? ';grid-template-columns:repeat(4,1fr)' : ''}"><div><small>母项总量</small><b>${num(mt)}</b></div><div><small>已拆分到子项</small><b>${num(split)}</b></div><div><small>未拆分</small><b class="${un ? 'hot' : ''}">${num(un)}</b></div>${out ? `<div><small>子项里不在母项清单的</small><b class="hot">${num(out)}</b></div>` : ''}</div>
    ${un ? `<div class="warnbox">母项还有 <b>${num(un)}</b> 台没拆到子项（${num(sp.unsplit_key)} 台在监管里）。就算子项全部验收，母项也不算完成。<a href="#/p/${pj.project.id}/devices?n=_pool">看这些设备 ›</a></div>` : ''}
    ${out ? `<div class="warnbox">子项里有 <b>${num(out)}</b> 台不在母项清单里：子项合计 ${num(split + out)} 台，母项清单 ${num(mt)} 台，对不上，请核对是不是导错了子项或母项清单漏了。</div>` : ''}`;
}

async function tabContent(tab, pid, node, pj) {
  if (tab === 'devices') return devicesTab(pid, node);
  if (tab === 'ship') return shipTab(pid, node);
  if (tab === 'quality') return qualityTab(pid, node);
  if (tab === 'accept') return acceptTab(pid, node);
  return issuesTab(pid, node);
}

/* ---------- 设备标签 ---------- */
function devicesTab(pid, node) {
  return `<section class="sec" style="padding-top:14px">
    <div class="row"><span class="mark">02 设备清单</span><a class="linkbtn acc" href="#/qr?p=${pid}${node ? '&n=' + node : ''}">印这一页的二维码</a></div>
    <div class="row" style="justify-content:flex-end;margin-top:4px"><span class="mark star-legend"><span>${starSvg(2)}主设备</span><span>${starSvg(1)}重点关注</span><span>${starSvg(0)}普通</span></span></div>
    <input class="search" id="devQ" placeholder="搜编号、名称、型号、序列号" value="${esc(PV.devQ)}" autocomplete="off">
    <div style="margin:10px 0 6px">${chips([['key', '监管设备'], ['main', '主设备'], ['focus', '重点关注'], ['normal', '普通'], ['all', '全部']], PV.devStar, 'dvstar')}</div>
    <div style="margin:0 0 12px">${chips([['', '不限'], ['issue', '有异常'], ['nocert', '缺合格证'], ['short', '少到']], PV.devFlag, 'dvflag')}</div>
    <div id="devList"><div class="loading" style="padding:30px 0">加载中…</div></div>
    ${isOp() ? '<p class="pnote">点设备前面的星，在 普通 → 主设备 → 重点关注 之间切换。只有主设备和重点关注进入交付监管。</p>' : opOnlyNote()}
  </section>`;
}
async function refreshDevList() {
  const c = PV.cur; const el = $('#devList');
  if (!c || !el || c.tab !== 'devices') return;
  const j = await api('devices?' + qs({ project: c.pid, node: c.node, star: PV.devStar, flag: PV.devFlag, q: PV.devQ, limit: PV.devLimit }));
  if (!$('#devList')) return;
  if (!j.ok) { $('#devList').innerHTML = emptyBox(esc(j.error)); return; }
  const nm = {}; c.pj.nodes.forEach(n => { nm[n.id] = n.name; });
  if (!j.total) {
    // 筛空了：说清这里一共几台，给「看全部」；真的一台都没有，用空项目那句（5.1 / 5.3）
    const all = await api('devices?' + qs({ project: c.pid, node: c.node, star: 'all', limit: 1 }));
    if (!$('#devList')) return;
    const n = all.ok ? all.total : 0;
    $('#devList').innerHTML = n
      ? `<div class="empty5"><p>这个筛选下没有设备。这里一共有 ${num(n)} 台。</p><div class="acts"><button class="btn p" data-act="devAll">看全部 ${num(n)} 台</button></div></div>`
      : (!c.node && !num(c.pj.stats.total) ? '' : emptyProject(c.pid, c.node, '这里还是空的。'));
    return;
  }
  $('#devList').innerHTML = `<div class="row" style="margin-bottom:8px"><span class="mark">共 ${j.total} 台${j.total > j.items.length ? '，显示前 ' + j.items.length : ''}</span></div>
    <div class="dlist">${j.items.map(d => devRow(d, isOp(), nm)).join('') || emptyBox('没有符合的设备')}</div>
    ${j.total > j.items.length ? `<div class="acts" style="margin-top:10px"><button class="btn" data-act="devMore">再显示 60 台（还有 ${j.total - j.items.length} 台）</button></div>` : ''}`;
}

/* ---------- 到货标签：订单 ---------- */
const OST = { open: ['未到货', ''], partial: ['部分到货', 'hot'], complete: ['已到齐', 'ok'], closed_short: ['已关单 · 少到', 'dim'] };
function orderCard(o) {
  const [label, cls] = OST[o.status] || ['', ''];
  const left = Math.max(0, o.total - o.arrived);
  return `<a class="ocard" href="#/o/${o.id}">
    <div class="row"><span class="mark">订单</span><span class="mark">${esc(o.node_name || '')}</span></div>
    <div class="oh"><b>${esc(o.order_no)}</b><span class="ost ${cls}">${label}</span></div>
    <div class="pbig"><div class="num sm">${o.arrived}<span>/${o.total}</span></div><div class="side"><b>累计已到</b><small>${o.status === 'closed_short' ? '少到 ' + left + ' 台 · ' + esc(o.close_reason || '') : left ? '还差 ' + left + ' 台' : '已到齐'} · 签收 ${o.receipts.length} 次</small></div></div>
    ${barPct(o.arrived, o.total)}
  </a>`;
}
async function shipTab(pid, node) {
  const j = await api('orders?' + qs({ project: pid, node }));
  if (!j.ok) return emptyBox(esc(j.error));
  const sum = j.orders.reduce((s, o) => ({ a: s.a + o.arrived, t: s.t + o.total }), { a: 0, t: 0 });
  return `<section class="sec" style="padding-top:14px">
    <div class="row" style="align-items:center"><div style="display:flex;align-items:center;gap:10px">${ICONS.truck(36)}<span class="mark" style="font-size:12px">02 发货与到货</span></div><span class="mark">按订单号分批 · 累计已到 ${sum.a}/${sum.t}</span></div>
    ${j.orders.length ? `<div class="ogrid">${j.orders.map(orderCard).join('')}</div>
    <p class="pnote">每个订单可以分多次到货，每次到货一张签收单，记合格几台、拒收几台。点订单进去签收。</p>` : `<div class="empty5">
      <p><b>这里还没有成批到货的记录。</b><br>设备到了，拿手机扫设备上的码，点「到货签收」，一台一台签。</p>
      <div class="acts"><button class="btn p" data-act="scan">扫码签收</button></div></div>`}
    ${opOnlyNote()}
  </section>`;
}

/* ---------- 质量文件标签 ---------- */
async function qualityTab(pid, node) {
  const j = await api('quality?' + qs({ project: pid, node }));
  if (!j.ok) return emptyBox(esc(j.error));
  const nm = {}; PV.cur.pj.nodes.forEach(n => { nm[n.id] = n.name; });
  return `<section class="sec" style="padding-top:14px">
    <div class="row" style="align-items:center"><div style="display:flex;align-items:center;gap:10px">${ICONS.quality(36)}<span class="mark" style="font-size:12px">02 质量文件覆盖</span></div><span>${isOp() ? `<a class="linkbtn" href="#/p/${pid}/quality/new">＋ 上传合格证</a>` : '<span class="mark">一证可覆盖多台</span>'}</span></div>
    <div class="big col" style="margin-top:6px"><div class="num sm">${j.cov}<span>/${j.total}</span></div><div class="side"><b>已覆盖</b><small>已到货的监管设备里，有质量文件的占 ${pct(j.cov, j.total)}% · 缺 ${j.total - j.cov} 台</small></div></div>
    ${barPct(j.cov, j.total)}
    <div class="row" style="margin-top:22px"><span class="mark">03 质量文件</span><span class="mark">${j.docs.length} 份</span></div>
    <div class="dlist">${j.docs.map(d => `<div class="qrow"><div><div class="id">${esc(d.title)}</div><div class="cat">${esc(d.doc_no || '无编号')} · ${esc(d.scope_desc || '')}</div></div>
      <div class="qr"><b>覆盖 ${d.cnt} 台</b><small>${d.demo ? '示意文件' : `<a href="/api/file/${encodeURIComponent(d.file_key)}" target="_blank" rel="noopener">查看文件 ›</a>`}${isOp() ? ` · <button class="linkbtn" style="letter-spacing:0" data-act="delDoc" data-id="${d.id}">删除</button>` : ''}</small></div></div>`).join('') || emptyBox('还没有质量文件')}</div>
    <div class="row" style="margin-top:22px"><span class="mark">04 缺合格证的设备</span><span class="mark">${j.total - j.cov} 台${j.missing.length < j.total - j.cov ? '，显示前 ' + j.missing.length : ''}</span></div>
    <div class="dlist">${j.missing.map(d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}${nm[d.node_id] ? ' · ' + esc(nm[d.node_id]) : ''}</div></div><div class="nd warn">缺</div></a>`).join('') || emptyBox('已到货的设备都有质量文件覆盖')}</div>
    ${opOnlyNote()}
  </section>`;
}

/* ---------- 验收移交标签 ---------- */
async function acceptTab(pid, node) {
  const j = await api('acceptance?' + qs({ project: pid, node }));
  if (!j.ok) return emptyBox(esc(j.error));
  const c = j.counts;
  const cell = (n, l, hot) => `<div class="wc2 ${hot && n ? 'hot' : ''}"><b>${num(n)}</b><small>${l}</small></div>`;
  return `<section class="sec" style="padding-top:14px">
    <div class="row" style="align-items:center"><div style="display:flex;align-items:center;gap:10px">${ICONS.gate(36)}<span class="mark" style="font-size:12px">02 验收关卡</span></div><span class="mark">资料不齐，不许验收</span></div>
    <div class="wgrid6">${cell(c.wait_open, '待开箱核对')}${cell(c.testing, '通电测试中')}${cell(j.ready.length, '可验收')}${cell(j.blocked.length, '被拦住', true)}${cell(c.accepted, '已验收')}${cell(c.handed, '已移交')}</div>
    <div class="row" style="margin-top:22px"><span class="mark">03 被拦住的</span><span class="mark">缺什么列在下面</span></div>
    <div class="dlist">${j.blocked.map(d => `<a class="gcard" href="#/d/${d.id}"><div class="gh"><b class="mono">${d.id}</b><span>${esc(d.name)} · ${esc(d.model)}</span></div>${d.missing.map(x => `<div class="gm"><i>!</i>${esc(x)}</div>`).join('')}</a>`).join('') || emptyBox('目前没有被拦住的设备')}</div>
    <div class="row" style="margin-top:22px"><span class="mark">04 可验收</span><span class="mark">五项都满足，点进去验收</span></div>
    <div class="dlist">${j.ready.map(d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}</div></div><div class="nd">去验收</div></a>`).join('') || emptyBox('暂时没有可验收的')}</div>
    <div class="row" style="margin-top:22px"><span class="mark">05 已验收 / 已移交</span><span class="mark">最近 ${j.done.length} 台</span></div>
    <div class="dlist">${j.done.map(d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}</div></div><div class="nd" style="color:${d.done === 7 ? 'var(--mut)' : 'var(--acc)'}">${DONE_LABEL[d.done]}</div></a>`).join('') || emptyBox('还没有')}</div>
    ${opOnlyNote()}
  </section>`;
}

/* ---------- 异常标签 ---------- */
async function issuesTab(pid, node) {
  const j = await api('issues?' + qs({ project: pid, node, status: PV.issueF }));
  if (!j.ok) return emptyBox(esc(j.error));
  return `<section class="sec" style="padding-top:14px">
    <div class="row" style="align-items:center"><div style="display:flex;align-items:center;gap:10px">${ICONS.bell(36)}<span class="mark" style="font-size:12px">02 异常单</span></div><span>${isOp() ? '<button class="linkbtn" data-act="newIssue">＋ 开异常单</button>' : `<span class="mark">待处理 ${num(j.counts['待处理'])}</span>`}</span></div>
    ${chips([['all', '全部'], ['待处理', '待处理'], ['已整改', '已整改'], ['已关闭', '已关闭']], PV.issueF, 'pifilter')}
    <div class="igrid" style="margin-top:14px">${j.issues.map(issueCard).join('') || emptyBox('没有符合的异常单')}</div>
    <p class="pnote">任何环节都能开异常单。流程：待处理 → 已整改 → 复核关闭。AI 自动开的单标注「AI 自动」。</p>
    ${opOnlyNote()}
  </section>`;
}
