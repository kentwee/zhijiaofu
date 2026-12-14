/* 首页门户、工作台、项目列表、设备台账、报表、系统设置 */
'use strict';

/* ---------- 首页门户 ---------- */
function projectCard(p, i) {
  return `<a class="pcard" href="#/p/${p.id}">
    <div class="row"><span class="mark">${p2(i + 1)} 项目</span><span class="mark">子项 ${num(p.kids)}${num(p.unsplit) && num(p.kids) ? ` · <b class="hot">未拆分 ${num(p.unsplit)} 台</b>` : ''}</span></div>
    <h3>${esc(p.name)}</h3>
    <div class="pbig"><div class="num sm">${num(p.accepted)}<span>/${num(p.key)}</span></div>
      <div class="side"><b>已验收</b><small>主设备 ${num(p.main)} · 重点关注 ${num(p.focus)}</small></div></div>
    ${barPct(num(p.accepted), num(p.key))}
    <div class="pfoot"><span>在途 <b>${num(p.transit)}</b></span><span>已到货 <b>${num(p.arrived)}</b></span><span>已移交 <b>${num(p.handed)}</b></span><span class="${p.issues ? 'hot' : ''}">异常 <b>${num(p.issues)}</b></span></div>
  </a>`;
}
function stageStrip(stage, cls = '') {
  const peak = Math.max(...stage, 0);
  return `<div class="nodes7 ${cls}">${NODE_SHORT.map((n, i) => `<div class="${stage[i] ? 'has' : 'zero'} ${stage[i] === peak && peak ? 'peak' : ''}"><b>${num(stage[i])}</b><small>${n}</small></div>`).join('')}</div>`;
}

// 首页「一物一码」用的演示设备：和讲解页 /show 第 7 页同一台
const HOME_DEV = 'ZJ-0290';
const HOW4 = [['导入清单', '把 Excel 清单拖进来，自动认列'], ['印码贴码', '每台设备一张码，印出来贴上'], ['扫码办理', '到货、开箱、通电、验收，扫码就办'], ['导出资料', '验收表一键导出 Word']];
addRoute(/^\/$/, async () => {
  const [j, hd] = await Promise.all([api('portal'), api('devices?' + qs({ ids: HOME_DEV, star: 'all', limit: 1 }))]);
  const hdev = hd.ok && hd.items && hd.items[0];
  if (!j.ok) return errPage('home', j);
  const t = j.totals;
  if (!CURP && j.projects[0]) setCurP(j.projects[0].id);
  const op = isOp();
  const inner = `
<div class="wrap">
  <section class="modesw ${op ? 'on' : ''}">
    <div class="msw-txt"><b>${op ? '后台模式' : '浏览模式'}</b><small>${op ? '所有功能按钮都亮出来了，每一块都配了一句说明。再按一下回到只看。' : '现在只能看。打开后台模式，所有功能和说明一次亮出来。'}</small></div>
    <button class="msw" data-act="mode" aria-pressed="${op}" aria-label="切换浏览模式和后台模式"><i></i><span>浏览</span><span>后台</span></button>
  </section>
  <section class="hero portal">
    <div class="hero-grid">
      <div>
        <div class="row"><span class="mark"><b>●</b> 开源 · 任何设备都能用</span><span class="mark">演示版 · 全部为虚构数据</span></div>
        <h1 class="htitle">智交付<span>设备智能交付平台</span></h1>
        <p class="lede">${esc(j.tagline)}</p>
        ${hdev ? `<a class="qrhome" href="#/d/${hdev.id}" aria-label="打开 ${hdev.id} 的设备页"><span class="qrimg">${qrSvg(devUrl(hdev.id))}</span><span class="qrtxt"><small>一物一码</small><b>拿手机扫一下，<br>看一台设备从发货到移交的全程</b><em>${hdev.id} · ${esc(hdev.name)}</em></span></a>` : ''}
      </div>
      <div>
        <div class="row" style="margin-top:6px"><span class="mark">全平台总览</span><span class="mark">监管设备 ${t.key} 台</span></div>
        <div class="big col"><div class="num">${t.main}</div><div class="side"><b>主设备</b><small>另有重点关注 ${t.key - t.main} 台 · 普通设备不进监管</small></div></div>
        <div class="ov4">
          <div><small>项目</small><b>${t.projects}</b></div>
          <div><small>在途</small><b>${t.transit}</b></div>
          <div><small>已验收</small><b>${t.accepted}<em> /${t.key}</em></b></div>
          <div class="${t.issues ? 'hot' : ''}"><small>未关闭异常</small><b>${t.issues}</b></div>
        </div>
        ${stageStrip(j.stage)}
      </div>
    </div>
  </section>

  <section class="sec how4s">
    <div class="row"><span class="mark">怎么用 · 四步</span></div>
    <div class="how4">${HOW4.map(([t, d], i) => `<div><b><i>${'①②③④'[i]}</i>${t}</b><small>${d}</small></div>`).join('')}</div>
  </section>

  <section class="sec">
    <div class="row"><span class="mark">01 项目</span><span><a class="mark" href="#/projects">全部项目 ›</a></span></div>
    <div class="pgrid">${j.projects.map(projectCard).join('')}${op ? '<button class="pcard pnew" data-act="newProject"><b>＋ 新建项目</b><small>建好后把设备清单导进来</small></button>' : ''}</div>
  </section>
  ${foot(`智交付 · 演示数据 · 联系人 ${esc(j.contact.name)} ${esc(j.contact.phone)}（${esc(j.contact.note)}）`, ` · <a class="linkbtn" href="#/issues">全部异常单</a>`)}
</div>`;
  return shell('home', inner, { cls: 'page-home' });
});

/* ---------- 项目列表 ---------- */
addRoute(/^\/projects$/, async () => {
  const j = await api('portal');
  if (!j.ok) return errPage('projects', j);
  return shell('projects', `<div class="wrap">
    <section class="sec"><div class="row"><span class="mark"><b>●</b> 项目</span><span>${isOp() ? '<button class="linkbtn" data-act="newProject">＋ 新建项目</button>' : `<span class="mark">共 ${j.projects.length} 个</span>`}</span></div>
    <div class="pgrid">${j.projects.map(projectCard).join('')}</div>${opOnlyNote()}</section>${foot()}</div>`, { cls: 'page-home' });
});

/* ---------- 工作台 ---------- */
addRoute(/^\/work$/, async () => {
  const j = await api('workbench');
  if (!j.ok) return errPage('work', j);
  const c = j.counts;
  const cell = (n, label, href, hot) => `<a class="wc ${hot && n ? 'hot' : ''}" href="${href}"><b>${num(n)}</b><small>${label}</small></a>`;
  const p = CURP || 'P1';
  const list = (arr, fmt, empty) => arr.length ? `<div class="dlist">${arr.map(fmt).join('')}</div>` : emptyBox(empty);
  const dline = d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}</div></div><div class="nd">${d.missing ? '被拦' : ''}</div>${d.missing ? `<div class="mini1">${esc(d.missing[0])}</div>` : ''}</a>`;
  const inner = `<div class="wrap">
    <section class="hero">
      <div class="row"><span class="mark"><b>●</b> 待办</span><span class="mark">今天要做的事</span></div>
      <div class="big col" style="margin-top:14px"><div class="num">${num(c.wait_receive) + num(c.wait_sn) + num(c.ready)}</div><div class="side"><b>待办</b><small>待签收 ${num(c.wait_receive)} · 待核序列号 ${num(c.wait_sn)} · 可验收 ${num(c.ready)}</small></div></div>
      <div class="wgrid">
        ${cell(c.partial_orders, '部分到货的订单', `#/p/${p}/ship`)}
        ${cell(c.wait_receive, '待到货签收', `#/p/${p}/ship`)}
        ${cell(c.wait_sn, '待核对序列号', `#/p/${p}/devices`)}
        ${cell(c.testing, '通电测试中', `#/p/${p}/accept`)}
        ${cell(c.ready, '可验收', `#/p/${p}/accept`)}
        ${cell(c.blocked, '验收被拦住', `#/p/${p}/accept`, true)}
        ${cell(c.open_issues, '未关闭异常单', '#/issues', true)}
        <button class="wc scanc" data-act="scan"><span class="scanc-ico">${ICONS.scan(30)}</span><b>扫</b><small>扫码打开设备</small></button>
      </div>
    </section>
    <div class="cols2">
    <section class="sec"><div class="row"><span class="mark">01 部分到货的订单</span></div>
      ${list(j.partial_orders, o => `<a class="drow" href="#/o/${o.id}"><div><div class="id">${esc(o.order_no)}</div><div class="cat">${esc(o.project_name)} · ${esc(o.node_name || '')}</div></div><div class="nd">${o.arrived}/${Math.max(o.sup, o.contract_qty || 0)}</div></a>`, '没有部分到货的订单')}</section>
    <section class="sec"><div class="row"><span class="mark">02 验收被拦住</span><span class="mark">缺什么列在下面</span></div>
      ${list(j.blocked, dline, '目前没有被拦住的')}</section>
    <section class="sec"><div class="row"><span class="mark">03 待核对序列号</span></div>
      ${list(j.wait_sn, d => `<a class="drow" href="#/d/${d.id}"><div><div class="id">${d.id}</div><div class="cat">${esc(d.name)} · ${esc(d.model)}</div></div><div class="nd">去核对</div></a>`, '没有等着核对的')}</section>
    <section class="sec"><div class="row"><span class="mark">04 最近动态</span></div>
      <ol class="tl">${j.events.map(e => `<li><div>${e.device_id ? `<a href="#/d/${e.device_id}" style="font-family:var(--mono);font-weight:700">${e.device_id}</a> ` : ''}${esc(e.node || '')}<span>${esc(e.detail || '')}</span></div><time>${md(e.ts)} ${hm(e.ts)}</time></li>`).join('')}</ol></section>
    </div>
    <section class="sec"><div class="row"><span class="mark">05 未关闭异常</span><a class="mark" href="#/issues">全部 ›</a></div>
      <div class="igrid">${j.issues.map(i => `<a class="icard" href="#/d/${i.device_id || ''}"><div class="h"><div class="no"><em>#</em>${i.id}</div><span class="stt open">● ${i.status}</span></div><h3 style="margin-top:8px">${esc(i.title)}</h3><div class="meta"><span style="font-family:var(--mono);font-weight:700">${i.device_id || ''}</span><span>${md(i.ts)}</span></div></a>`).join('') || emptyBox('目前没有未关闭的异常单')}</div></section>
    ${foot()}</div>`;
  return shell('work', inner, { cls: 'page-home' });
});

/* ---------- 全平台异常单 ---------- */
let issueFilter = 'all';
addRoute(/^\/issues$/, async (m, q) => {
  const j = await api('issues?' + qs({ status: issueFilter, project: q.p, node: q.n }));
  if (!j.ok) return errPage('projects', j);
  return shell('projects', `<div class="wrap"><section class="sec">
      <div class="row" style="align-items:center"><div style="display:flex;align-items:center;gap:10px">${ICONS.bell(36)}<span class="mark" style="font-size:12px"><b>●</b> 异常单</span></div><span class="mark">待处理 ${num(j.counts['待处理'])} · 已整改 ${num(j.counts['已整改'])} · 已关闭 ${num(j.counts['已关闭'])}</span></div>
      ${chips([['all', '全部'], ['待处理', '待处理'], ['已整改', '已整改'], ['已关闭', '已关闭']], issueFilter, 'ifilter')}
      <div class="igrid" style="margin-top:14px">${j.issues.map(issueCard).join('') || emptyBox('没有符合的异常单')}</div></section>
    <div class="foot"><span class="mark">AI 自动开的单标注「AI 自动」· 状态只有操作员能改</span></div></div>`, { cls: 'page-issues' });
});

/* ---------- 设备台账（全平台搜） ---------- */
const LV = { q: '', star: 'key', flag: '', stage: '' };
async function ledgerList() {
  const j = await api('devices?' + qs({ q: LV.q, star: LV.star, flag: LV.flag, stage: LV.stage, limit: 80 }));
  if (!j.ok) return emptyBox(esc(j.error));
  return `<div class="row" style="margin-bottom:8px"><span class="mark">共 ${j.total} 台${j.total > j.items.length ? ' · 显示前 ' + j.items.length + '，请用搜索缩小范围' : ''}</span></div>
    <div class="dlist">${j.items.map(d => devRow(d, false, null, true)).join('') || emptyBox('没有符合的设备')}</div>`;
}
addRoute(/^\/ledger$/, async () => {
  const inner = `<div class="wrap">
    <section class="sec">
      <div class="row"><span class="mark"><b>●</b> 查设备</span><span class="mark">一物一码 · 全平台</span></div>
      <input class="search" id="ledQ" placeholder="搜编号、名称、型号、序列号" value="${esc(LV.q)}" autocomplete="off">
      <div style="margin:10px 0 6px">${chips([['key', '监管设备'], ['main', '主设备'], ['focus', '重点关注'], ['normal', '普通'], ['all', '全部']], LV.star, 'lvstar')}</div>
      <div style="margin:0 0 12px">${chips([['', '不限'], ['issue', '有异常'], ['nocert', '缺合格证'], ['short', '少到']], LV.flag, 'lvflag')}</div>
      <div id="ledList">${await ledgerList()}</div>
      <div class="printbar" style="margin-top:20px"><p>二维码标签：每台一张，印出来贴在设备上。<br>假铭牌：给现场演示 AI 读铭牌用的道具。</p><span style="display:flex;gap:8px"><a class="btn" style="height:40px;padding:0 14px;font-size:13px;flex:none" href="#/qr">二维码标签</a><a class="btn" style="height:40px;padding:0 14px;font-size:13px;flex:none" href="#/plates">假铭牌</a></span></div>
    </section>${foot()}</div>`;
  return shell('ledger', inner, { cls: 'page-proj' });
});
async function refreshLedger() { const el = $('#ledList'); if (el) el.innerHTML = await ledgerList(); }

/* ---------- 报表 ---------- */
addRoute(/^\/reports$/, async () => {
  const j = await api('reports');
  if (!j.ok) return errPage('reports', j);
  const row = (label, a, b) => `<div class="rrow"><div class="rl">${label}</div><div class="rv">${a}<span>/${b}</span></div>${barPct(a, b)}</div>`;
  const KIND = { nameplate: '铭牌/序列号', receipt: '到货拒收', appearance: '外观', test: '通电测试', other: '其他' };
  const kmax = Math.max(1, ...j.kinds.map(k => k.c));
  const inner = `<div class="wrap">
    <section class="hero"><div class="row"><span class="mark"><b>●</b> 报表</span><span class="mark">到货进度 · 验收进度 · 异常统计</span></div>
      <h1 class="htitle sm">按项目看进度<span>数字都是实时算出来的</span></h1></section>
    ${j.projects.map((p, pi) => {
      const kids = j.nodes.filter(n => n.project_id === p.id);
      const iss = p.issues || {};
      return `<section class="sec"><div class="row"><span class="mark">${p2(pi + 1)} ${esc(p.name)}</span><a class="mark" href="#/p/${p.id}">进入 ›</a></div>
        <div class="rgrid">
          ${row('到货进度（监管设备）', num(p.arrived), num(p.key))}
          ${row('验收进度', num(p.accepted), num(p.key))}
          ${row('移交进度', num(p.handed), num(p.key))}
          ${row('合格证覆盖（已到货）', p.cert_cov, p.cert_total)}
          ${num(p.mother_total) && kids.length ? row('母项清单已拆到子项', num(p.mother_total) - num(p.unsplit), num(p.mother_total)) : ''}
        </div>
        ${num(p.unsplit) && kids.length ? `<div class="warnbox" style="margin-top:10px">母项还有 ${num(p.unsplit)} 台没拆到子项：子项全部验收了，母项也不算完成。</div>` : ''}
        <div class="stats" style="margin-top:14px"><div><small>异常 · 待处理</small><b>${num(iss['待处理'])}</b></div><div><small>已整改</small><b>${num(iss['已整改'])}</b></div><div><small>已关闭</small><b>${num(iss['已关闭'])}</b></div></div>
        ${kids.length ? `<div class="row" style="margin-top:18px"><span class="mark">按子项 · 验收进度</span></div>` : ''}
        <div class="rgrid">${kids.map(k => `<a class="rrow" href="#/p/${p.id}/accept?n=${k.id}"><div class="rl">${[k.mother, k.name].filter(Boolean).map(esc).join(' / ')}</div><div class="rv">${num(k.accepted)}<span>/${num(k.key)}</span></div>${barPct(num(k.accepted), num(k.key))}</a>`).join('')}</div></section>`;
    }).join('')}
    <section class="sec"><div class="row"><span class="mark">${p2(j.projects.length + 1)} 异常分类</span><span class="mark">全平台</span></div>
      <div class="rgrid">${j.kinds.map(k => `<div class="rrow"><div class="rl">${KIND[k.kind] || k.kind}</div><div class="rv">${k.c}<span> 张</span></div>${barPct(k.c, kmax)}</div>`).join('')}</div></section>
    ${foot()}</div>`;
  return shell('reports', inner, { cls: 'page-proj' });
});

/* ---------- 系统设置 ---------- */
const AI_USE = [['NANA 问答', '每页右下角', '报序列号、编号或设备名，NANA 查平台数据，说清它在哪个项目、子项、走到哪一步'], ['AI 读铭牌', '设备页 · 拍铭牌', '看照片读出厂家、型号、序列号，和清单比对，对不上自动开异常单'], ['AI 批注', '设备页 · 02 节', '读完一台设备的全部记录，写两三句大白话进度批注'], ['连接测试', '本页', '随便问一句，看 AI 当场回话']];
function aiLogRows(log) {
  if (!log || !log.length) return '<p class="pnote">还没有调用记录。点上面的按钮，或去设备页让 AI 读铭牌、写批注。</p>';
  return log.slice(0, 8).map(r => `<div class="ailog-r"><span class="m">${md(r.at)} ${hm(r.at)}</span><b>${esc(r.label)}</b><span class="m">${(r.ms / 1000).toFixed(1)}s</span><span class="${r.ok ? 'ok' : 'x'}">${r.ok ? '✓ 成功' : '✗ ' + esc(r.err || '失败')}</span></div>`).join('');
}
function aiBrain(s) {
  const ok = s && s.ok && s.ready;
  return `<section class="sec aibrain"><div class="row"><span class="mark">04 AI 大脑</span><span class="mark">${ok ? '双通道 · 忙时自动切换' : ''}</span></div>
    <div class="aib-head"><span class="aidot ${ok ? 'on' : ''}"></span><div><b>${ok ? '已连接' : '未连接'}</b><small>${ok ? 'AI 助手 NANA 在线，读铭牌、写批注、查设备都靠它' : '后台还没接上 AI'}</small></div><img class="aib-nana" src="nana.jpg" alt="NANA" data-act="nanaOpen"></div>
    <div class="aiuse">${AI_USE.map(([t, w, d]) => `<div><b class="ai-grad">${t}</b><small>${w}</small><p>${d}</p></div>`).join('')}</div>
    <div class="aitest"><input id="aiQ" placeholder="问 AI 一句话（不填就让它自我介绍）" autocomplete="off"><button class="btn p" data-act="aiPing">${SPARK} 让 AI 说句话</button></div>
    <div id="aiOut"></div>
    <div class="row" style="margin-top:18px"><span class="mark">最近调用</span><span class="mark">只记用途、用时、成败</span></div>
    <div id="aiLog">${aiLogRows(s && s.log)}</div></section>`;
}
addRoute(/^\/settings$/, async () => {
  const [j, s] = await Promise.all([api('portal'), api('ai/status')]);
  const op = isOp();
  const inner = `<div class="wrap">
    <section class="hero"><div class="row"><span class="mark"><b>●</b> 设置</span><span class="mark">用户与角色 · 规则 · 编号</span></div>
      <h1 class="htitle sm">身份与规则<span>浏览模式只看，后台模式能改</span></h1></section>
    <section class="sec"><div class="row"><span class="mark">01 身份</span><span class="mark">当前：${op ? (PIN ? esc(WHO) : '后台模式') : '浏览模式'}</span></div>
      <div class="kv"><div><small>浏览模式</small><b>扫码、浏览、导出都可以，所有修改按钮不出现。</b></div>
      <div><small>后台模式</small><b>首页一键打开，导入清单、签收、核对、验收、移交、改异常单的按钮全部出来，每块还配一句说明。每次修改都留痕，记下是谁、什么时候、做了什么。</b></div></div>
      <div class="acts" style="margin-top:12px"><button class="btn ${op ? '' : 'p'}" data-act="mode">${op ? '回到浏览模式' : '打开后台模式'}</button></div></section>
    <section class="sec"><div class="row"><span class="mark">02 主设备星标规则</span><span class="mark">导入清单时自动预标，可手改</span></div>
      <div class="kv">
        <div><small>${starSvg(2)} 主设备（实心蓝）</small><b>${KW_MAIN.join('、')}</b></div>
        <div><small>${starSvg(1)} 重点关注（空心蓝）</small><b>${KW_FOCUS.join('、')}（按批验收）</b></div>
        <div><small>${starSvg(0)} 普通（灰）</small><b>${KW_NORMAL.join('、')}。带「线缆、导轨」等字样的优先判为普通，哪怕名字里有「服务器」。</b></div>
      </div><p class="pnote">只有主设备和重点关注进入交付监管看板。</p></section>
    <section class="sec"><div class="row"><span class="mark">03 节点与关卡</span></div>
      <div class="kv"><div><small>7 个节点</small><b>${NODES.join(' → ')}</b></div>
      <div><small>进验收前</small><b>序列号已核对 · 照片齐 · 质量文件已覆盖 · 测试已通过 · 无未关闭异常，缺一项拦住。</b></div>
      <div><small>进移交前</small><b>必须已验收，并有签字验收单。</b></div>
      <div><small>设备编号</small><b>ZJ-0001 起全平台顺排，一台一码，二维码里只放网址。</b></div></div></section>
    ${aiBrain(s)}
    ${op ? `<section class="sec"><div class="row"><span class="mark">05 演示数据</span></div>
      <div class="acts"><button class="btn d" data-act="reset">一键重置演示数据</button></div>
      <p class="pnote">重置后，所有上传的照片、文件、新建的项目、异常单、签收单都会清掉，恢复成两个演示项目。</p></section>` : ''}
    ${foot()}</div>`;
  return shell('settings', inner, { cls: 'page-proj' });
});
