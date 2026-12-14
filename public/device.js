/* 设备页（风格 C）：7 个节点，按钮跟着节点走 */
'use strict';

let DEV = null;    // 当前设备页的完整数据

function photoStat(photos, done) {
  let have = 0, need = 0, miss = 0;
  const groups = GROUPS.map(({ g, need: n, from }) => {
    const list = photos.filter(p => p.g === g);
    const due = done >= from;
    have += Math.min(list.length, n); need += n;
    if (due && list.length < n) miss += n - list.length;
    return { g, need: n, list, due, miss: due ? Math.max(0, n - list.length) : 0 };
  });
  return { have, need, miss, groups };
}
const RES = { pass: ['通过', 'ok'], fail: ['未通过', 'x'], pending: ['待出结果', 'na'] };

addRoute(/^\/d\/(.+)$/, async m => {
  const id = decodeURIComponent(m[1]).toUpperCase();
  const j = await api('device/' + encodeURIComponent(id));
  if (!j.ok) return shell('projects', `<div class="wrap"><div class="loading">没有编号为 ${esc(id)} 的设备<br><br><a class="mark" href="#/">回首页 ›</a></div></div>`, { cls: 'page-dev', tip: 'device' });
  DEV = j;
  const { dev, check: c, ai, events, photos, issues, docs, tests, acceptance, handover, gate } = j;
  setCurP(dev.project_id);
  const op = isOp();
  const ps = photoStat(photos, dev.done);
  const key = dev.star >= 1;
  const next = key ? NODES[dev.done] : null;
  // 面包屑：每一段都能点，回到那一层的清单；不分子项的项目不出现「母项清单」
  let poolShown = false;
  if (dev.node_id === '') {
    const pn = PV.cur && PV.cur.pid === dev.project_id ? PV.cur.pj.nodes : ((await api('project/' + dev.project_id)).nodes || []);
    poolShown = pn.length > 0;
  }
  const lp = `#/p/${dev.project_id}/devices`;
  const crumbArr = [[dev.project_name, lp], [dev.mother_name, lp + '?n=' + dev.parent_id], [dev.node_name, lp + '?n=' + dev.node_id], [poolShown ? POOL_NAME : '', lp + '?n=_pool']].filter(([t]) => t);
  const crumbLinks = `<nav class="dcrumb">‹ ${crumbArr.map(([t, h]) => `<a href="${h}">${esc(t)}</a>`).join('<span>/</span>')}</nav>`;
  const backHref = lp + (dev.node_id ? '?n=' + dev.node_id : poolShown ? '?n=_pool' : '');
  // 这台的二维码：电脑上直接显示在左栏，手机上收成一行，点了弹层
  const qrBlock = `<div class="dqr">
      <button class="dqr-row" data-act="qrOne" data-id="${dev.id}" data-name="${esc(dev.name)}" data-here="1">${QR_ICO}这台的二维码<span>›</span></button>
      <div class="dqr-card"><span class="qrimg">${qrSvg(devUrl(dev.id))}</span><div><b>${dev.id}</b><small>手机扫一下，就打开这一页</small><button class="linkbtn acc" data-act="qrPrint" data-id="${dev.id}" data-name="${esc(dev.name)}">打印这一张</button></div></div>
    </div>`;

  /* ---- 普通设备 / 少到：简版页 ---- */
  if (!key || dev.status === 'short') {
    const inner = `<div class="wrap">
      <section class="hero">
        ${crumbLinks}
        <div class="row"><span class="mark"><b>●</b> ${key ? '少到 · 已关单' : '普通设备'}</span><span class="mark">${dev.id}</span></div>
        <div class="big"><div class="num">${starSvg(dev.star).replace('width="21" height="21"', 'width="84" height="84"')}</div><div class="side"><b>${key ? '少到' : '不进监管'}</b><small>${key ? '订单关单时没到的设备' : '线缆、配件等，只在清单里留档'}</small></div></div>
        <div class="ident"><div><small>设备</small><b>${esc(dev.name)}</b></div><div style="text-align:right"><small>型号</small><b class="m">${esc(dev.model || '—')}</b></div></div>
        ${extraOf(dev).length || dev.sn || dev.spec ? `<p class="pnote xinfo" style="margin-top:6px">清单信息：${[dev.sn ? '序列号：' + esc(dev.sn) : '', dev.spec ? '参数/规格：' + esc(dev.spec) : '', extraLine(dev, true)].filter(Boolean).join(' · ')}</p>` : ''}
      </section>
      <section class="sec">
        <p class="note none">${key ? `这台在订单 ${esc(dev.order_no || '')} 关单时还没到货，已按「少到」处理，不再推进节点。` : '只有「主设备」和「重点关注」才进入交付监管（发货、到货、开箱核对、测试、验收、移交）。如果这台需要监管，可以改星标。'}</p>
        ${op && !key ? `<div class="acts" style="margin-top:12px"><button class="btn p" data-act="starTo" data-id="${dev.id}" data-v="1">升为重点关注</button><button class="btn" data-act="starTo" data-id="${dev.id}" data-v="2">升为主设备</button></div>` : ''}
        ${qrBlock}
      </section>
      ${foot()}</div>`;
    return shell('projects', inner, { cls: 'page-dev', tip: 'device', bar: `<a class="btn" href="${backHref}">返回清单</a><button class="btn p" data-act="scan">扫下一台</button>` });
  }

  /* ---- 铭牌卡 ---- */
  let scanBody;
  if (busy && busy.dev === dev.id && busy.what === 'np') scanBody = aiThink('AI 正在读铭牌', '识别厂家 · 型号 · 序列号，并和清单比对');
  else if (c) {
    const img = c.photo ? `<button class="shot" data-act="lb" data-src="/api/photo/${c.photo}" data-cap="铭牌原图 · ${dev.id}"><img src="/api/photo/${c.photo}" alt="铭牌照片"><span class="tagx">原图</span></button>` : '';
    const sn = c.sn || 'NA', sfx = /交换机/.test(dev.name) ? 'Switch' : /服务器/.test(dev.name) ? 'Server' : 'Appliance';
    const plate = !c.photo && typeof barcode === 'function' ? `<div class="plateP plateD"><h4>${esc(c.maker || 'DEMO TECH')} CO., LTD.</h4><p>Model: ${esc(c.model || dev.model)} ${sfx}</p><p>S/N: ${esc(sn)}</p><p>220V~ 50Hz 3200W</p>${barcode(sn)}<span class="scr"></span><span class="scr"></span><span class="tagx">铭牌示意</span></div>` : '';
    scanBody = `${img}${plate}
      <div class="read"><b>${c.sn ? hl(c.sn, dev.sn) : '未读出序列号'}</b><small>${c.seed ? '演示记录' : md(c.at) + ' ' + hm(c.at) + ' 拍摄'}</small></div>
      <div class="readmeta">${esc(c.maker || '厂家未读出')} · ${esc(c.model || '型号未读出')}</div>`;
  } else scanBody = `<div class="empty">还没有读过这台的铭牌${op && dev.done === 3 ? '<br>点底部「拍铭牌核对」开始' : op ? '' : '<br>由操作员在现场拍照核对'}</div>`;

  /* ---- 三方核对 ---- */
  const dot = ok => (ok === null || ok === undefined ? '<span class="dot na">–</span>' : ok ? '<span class="dot ok">✓</span>' : '<span class="dot x">!</span>');
  const arrive = events.filter(e => e.node === '到货' && e.action === 'advance').pop();
  const cmp = `
    <div class="r"><small>清单序列号</small><span class="m">${c && c.sn_ok === false ? hl(dev.sn, c.sn) : esc(dev.sn || '（清单未填）')}</span>${dot(c ? c.sn_ok : null)}</div>
    <div class="r"><small>铭牌序列号</small><span class="m">${c ? (c.sn ? hl(c.sn, dev.sn) : '（未读出）') : '<span style="color:var(--dim);font-family:var(--sans)">未核对</span>'}</span>${dot(c ? c.sn_ok : null)}</div>
    <div class="r"><small>型号</small><span>${c ? (c.model_ok ? '清单与铭牌一致 · ' + esc(dev.model) : c.model_ok === false ? '清单 ' + esc(dev.model) + ' / 铭牌 ' + esc(c.model) : '铭牌型号未读出') : '<span class="m">' + esc(dev.model) + '</span>'}</span>${dot(c ? c.model_ok : null)}</div>
    <div class="r"><small>到货记录</small><span>${arrive ? md(arrive.ts) + ' ' + esc(arrive.detail || '到货签收') : '尚无记录'}</span>${dot(arrive ? true : null)}</div>`;
  const snManual = !!dev.sn_manual && !(c && c.sn_ok);
  const issueBars = issues.map(i => {
    const closed = i.status === '已关闭';
    return `<div class="issue ${closed ? 'closed' : ''}"><p>${esc(i.title)}<small>${i.src === 'AI 自动' ? '已自动开异常单 · ' : ''}${i.status}</small></p><b><em>#</em>${i.id}</b></div>${issueActs(i)}`;
  }).join('') || `<p class="note none" style="margin-top:10px">这台目前没有异常单。</p>`;

  /* ---- 批注 ---- */
  const summaryBusy = busy && busy.dev === dev.id && busy.what === 'ai';
  const aiBlock = summaryBusy ? aiThink('AI 正在写批注', '读这台设备的轨迹、照片、质量文件、测试和异常单')
    : ai && ai.text
    ? `<p class="note ainote">${esc(ai.text)}<small>AI 生成 · 结论须人工确认 · ${md(ai.at)} ${hm(ai.at)}</small></p>`
    : `<p class="note none">还没有 AI 批注。${op ? '点下面的按钮生成。' : ''}<small>AI 生成 · 结论须人工确认</small></p>`;

  /* ---- 轨迹：7 个节点 ---- */
  const tl = NODES.map((n, i) => {
    const e = events.filter(x => x.node === n && x.action === 'advance').pop();
    if (i >= dev.done || !e) return `<li class="${i === dev.done ? 'cur' : 'todo'}"><div>${n}${i === dev.done ? '<span>当前节点</span>' : ''}</div><time>${i === dev.done ? '进行中' : '—'}</time></li>`;
    return `<li class="${i === dev.done - 1 ? 'now' : ''}"><div>${n}<span>${esc(e.detail || '')}${e.actor ? ' · ' + esc(e.actor) : ''}</span></div><time>${md(e.ts)}</time></li>`;
  }).join('');

  /* ---- 照片 ---- */
  const pgs = ps.groups.map(gr => {
    const ths = gr.list.map(p => `<button class="th" data-act="lb" data-src="${phSrc(p)}" data-cap="${p.demo ? '示意图 · ' : ''}${gr.g} · ${dev.id}"><img loading="lazy" src="${phSrc(p)}" alt="${gr.g}"></button>`).join('');
    const slots = Array.from({ length: Math.max(0, gr.need - gr.list.length) }, () => `<span class="th slot ${gr.due ? 'miss' : ''}">${gr.due ? '缺' : '待传'}</span>`).join('');
    return `<div class="pg"><div class="h"><span>${gr.g}</span><span><span class="c ${gr.miss ? 'miss' : ''}">${Math.min(gr.list.length, gr.need)} / ${gr.need}${gr.miss ? ' · 缺 ' + gr.miss : ''}</span>${op && dev.done < 6 ? `<button class="add" data-act="photo" data-g="${gr.g}">＋ 拍照</button>` : ''}</span></div><div class="ths">${ths}${slots}</div></div>`;
  }).join('');

  /* ---- 质量文件 ---- */
  const certBlock = docs.length
    ? docs.map(d => `<div class="cert ok"><div><b>已覆盖</b><span>来自「${esc(d.title)}」，这一张覆盖 ${d.cnt} 台</span><small>${esc(d.doc_no || '')} · ${esc(d.scope_desc || '')}</small></div>${d.demo ? '<small>示意文件</small>' : `<a href="/api/file/${encodeURIComponent(d.file_key)}" target="_blank" rel="noopener">查看 ›</a>`}</div>`).join('')
    : `<div class="cert miss"><div><b>缺</b><span>没有任何质量文件覆盖这台</span><small>${op ? '到「质量文件」上传合格证，选覆盖范围时勾上这台。' : ''}</small></div>${op ? `<a href="#/p/${dev.project_id}/quality/new?d=${dev.id}">去上传 ›</a>` : ''}</div>`;

  /* ---- 测试 ---- */
  const canTest = op && dev.done >= 3 && dev.done < 6;
  const testBlock = tests.length ? tests.map(t => {
    const [lbl, cls] = RES[t.result] || ['', 'na'];
    return `<div class="trow2"><div><b>${esc(t.item)}</b><small>${esc(t.value || '')}${t.att_photo ? ' · 附照片' : ''} · ${esc(t.actor || '')} ${md(t.ts)}</small></div>
      <div class="tr ${cls}">${lbl}${canTest && t.result === 'pending' ? `<span class="tq"><button data-act="testRes" data-id="${t.id}" data-v="pass">通过</button><button data-act="testRes" data-id="${t.id}" data-v="fail">不通过</button></span>` : ''}</div></div>`;
  }).join('') : '<p class="note none">还没有登记测试项。</p>';

  /* ---- 验收关卡 ---- */
  const gateBlock = `<div class="gate">${gate.items.map(i => `<div class="r"><span class="dot ${i.ok ? 'ok' : 'x'}">${i.ok ? '✓' : '!'}</span><div><b>${i.label}</b><small>${esc(i.note)}</small></div></div>`).join('')}</div>
    <p class="gstate ${gate.ok ? 'ok' : 'blk'}">${dev.done >= 6 ? '已验收' : gate.ok ? '五项都满足，可以验收' : `缺 ${gate.missing.length} 项，验收被拦住`}</p>`;
  const accBlock = acceptance
    ? `<div class="sheetrow"><div><small>验收</small><b>${md(acceptance.ts)} ${hm(acceptance.ts)} · ${esc(acceptance.actor || '')}</b></div>${acceptance.sheet_photo ? `<button class="th" data-act="lb" data-src="${acceptance.sheet_demo ? phSvg('验收单') : '/api/photo/' + acceptance.sheet_photo}" data-cap="签字验收单 · ${dev.id}"><img src="${acceptance.sheet_demo ? phSvg('验收单') : '/api/photo/' + acceptance.sheet_photo}" alt="签字验收单"></button>` : ''}</div>`
      + (handover ? `<div class="sheetrow"><div><small>移交</small><b>${md(handover.ts)} ${hm(handover.ts)} · 接收方 ${esc(handover.receiver)}</b></div></div>` : '') : '';

  const orderLine = dev.order_no ? `<a href="#/o/${dev.order_id}" class="oline">订单 ${esc(dev.order_no)}${dev.batch_no ? ' · 批次 ' + esc(dev.batch_no) : ''}${dev.seal_no ? ' · 铅封 ' + esc(dev.seal_no) : ''} ›</a>` : '';
  const stageLbl = NODES.map((n, i) => `<span class="${i === dev.done - 1 ? 'now' : ''}">${NODE_SHORT[i]}</span>`).join('');

  /* ---- 底栏：按钮跟着节点走 ---- */
  let bar;
  // 浏览模式：「我来办这台」就地打开后台模式、留在这一页（决赛恢复口令后弹口令框）
  if (!op) bar = dev.done < 7 ? `<button class="btn p" data-act="openOp">我来办这台</button><button class="btn" data-act="scan">扫下一台</button>`
    : `<a class="btn" href="${backHref}">返回清单</a><button class="btn p" data-act="scan">扫下一台</button>`;
  else bar = {
    // 人都摸到设备了：到货签收提到前面，后端会自动补记发货、运输两步
    0: `<button class="btn" data-act="advance">确认发货</button><button class="btn p" data-act="recvOne">到货签收</button>`,
    1: `<button class="btn" data-act="advance">确认运输中</button><button class="btn p" data-act="recvOne">到货签收</button>`,
    2: `<button class="btn p" data-act="recvOne">到货签收</button>`,
    3: `<button class="btn" data-act="nameplate">拍铭牌核对</button><button class="btn p" data-act="advance">完成开箱核对</button>`,
    4: `<button class="btn" data-act="addTest">登记测试项</button><button class="btn p" data-act="advance">完成通电测试</button>`,
    5: `<button class="btn" data-act="addTest">补登记测试</button><button class="btn p" data-act="accept">验收</button>`,
    6: `<button class="btn p" data-act="handover">移交</button>`,
    7: `<a class="btn" href="${backHref}">返回清单</a><button class="btn p" data-act="scan">扫下一台</button>`,
  }[dev.done];

  const inner = `
<div class="wrap">
  <section class="hero">
    ${crumbLinks}
    <div class="row"><span class="mark"><b>●</b> 交付进度</span><span class="mark">${dev.id}</span></div>
    <div class="big">
      <div class="num">${dev.done}<span>/7</span></div>
      <div class="side"><b>${DONE_LABEL[dev.done]}</b><small>${next ? '下一步：' + next : '全部完成'}</small></div>
    </div>
    <div class="seg7">${NODES.map((_, i) => `<i class="${i < dev.done - 1 ? '' : i === dev.done - 1 ? 'now' : 'todo'}" style="--seq:${i}"></i>`).join('')}</div>
    <div class="seglbl7">${stageLbl}</div>
    <div class="ident">
      <div><small>设备</small><b>${esc(dev.name)}</b></div>
      <div style="text-align:right"><small>型号</small><b class="m">${esc(dev.model)}</b></div>
    </div>
    <div class="subid"><span>${starBtn(dev, op)} ${STAR_NAME[dev.star]}</span></div>
    ${extraOf(dev).length || dev.spec ? `<p class="pnote xinfo" style="margin:8px 0 0">清单信息：${[dev.spec ? '参数/规格：' + esc(dev.spec) : '', extraLine(dev, true)].filter(Boolean).join(' · ')}</p>` : ''}
    ${orderLine}
    ${qrBlock}
    <div class="scanbox">
      <div class="row"><span class="mark">AI 读铭牌</span><span class="mark">${c && !c.seed ? `把握 ${c.conf}% · ${(c.ms / 1000).toFixed(1)}s` : c ? '演示记录' : '未识别'}</span></div>
      ${scanBody}
    </div>
  </section>

  <section class="sec">
    <div class="row"><span class="mark">01 三方核对</span><span class="mark">清单 × 铭牌 × 到货</span></div>
    <div class="cmp">${cmp}</div>
    ${snManual ? '<p class="pnote">序列号已由人工确认一致。</p>' : ''}
    ${op && dev.done === 3 && !(dev.sn_manual || (c && c.sn_ok)) ? '<div class="acts" style="margin-top:10px"><button class="btn" data-act="snConfirm">人工确认序列号一致</button></div>' : ''}
    ${issueBars}
    ${op && dev.done < 7 ? '<div class="acts" style="margin-top:8px"><button class="btn" data-act="newIssue" data-dev="' + dev.id + '">为这台开异常单</button></div>' : ''}
  </section>

  <section class="sec">
    <div class="row"><span class="mark">02 AI 批注</span><span class="mark">${esc((ai && ai.model) || '')}</span></div>
    ${aiBlock}
    ${op ? `<div class="acts" style="margin-top:12px"><button class="btn" data-act="summary" ${summaryBusy ? 'disabled' : ''}>${summaryBusy ? 'AI 写批注中…' : ai ? '刷新批注' : '生成批注'}</button></div>` : ''}
  </section>

  <section class="sec">
    <div class="row"><span class="mark">03 交付轨迹</span><span class="mark">${dev.done} / 7 节点</span></div>
    <ol class="tl">${tl}</ol>
  </section>

  <section class="sec">
    <div class="row"><span class="mark">04 照片</span><span class="mark">已传 ${ps.have} / ${ps.need}</span></div>
    ${pgs}
    <div class="pnote">灰底线稿是示意图（演示数据没有用真实照片）；点缩略图放大。</div>
  </section>

  <section class="sec">
    <div class="row"><span class="mark">05 质量文件</span><span class="mark">一证可覆盖多台</span></div>
    ${certBlock}
  </section>

  <section class="sec">
    <div class="row"><span class="mark">06 通电测试</span><span class="mark">${tests.length} 项</span></div>
    <div class="dlist">${testBlock}</div>
  </section>

  <section class="sec">
    <div class="row"><span class="mark">07 验收关卡</span><span class="mark">缺一项就拦住</span></div>
    ${gateBlock}
    ${accBlock}
  </section>
  ${foot()}
</div>`;
  return shell('projects', inner, { bar, cls: 'page-dev', tip: 'device' });
});
