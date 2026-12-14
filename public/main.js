/* 动作、事件、扫码、启动 */
'use strict';

/* ---------- 扫码 ---------- */
let scanStream = null, scanTimer = null;
function extractId(text) {
  const s = String(text || '');
  const m = s.match(/[A-Za-z]{1,4}-\d{3,5}/);
  if (m) return m[0].toUpperCase();
  if (/^\d{1,5}$/.test(s.trim())) return 'ZJ-' + s.trim().padStart(4, '0');
  return null;
}
const loadJsQR = () => (window.jsQR ? Promise.resolve(true) : loadScript('vendor/jsqr.js'));
function onScanned(id) {
  closeScan();
  if (/^#\/o\/[^/]+\/receive/.test(location.hash) && RC.data) {
    const d = RC.data.devices.find(x => x.id === id && x.done < 3 && x.status === 'normal');
    if (!d) { toast(`${id} 不在这个订单的待签收里`); return; }
    RC.sel[id] = 'ok'; rcRender(); toast(`${id} 已记为合格`); return;
  }
  location.hash = '#/d/' + id;
}
async function openScan() {
  $('#mScan').hidden = false;
  const hint = $('#scanHint'), video = $('#scanVideo');
  hint.textContent = '正在打开摄像头…';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { hint.textContent = '这个浏览器打不开摄像头。可以用手机相机直接扫二维码，或在下面输入编号。'; return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = scanStream;
    await video.play();
  } catch { hint.textContent = '没能打开摄像头（需要允许相机权限）。可在下面输入编号。'; return; }
  hint.textContent = '把二维码放进框里';
  let det = null;
  if ('BarcodeDetector' in window) { try { det = new BarcodeDetector({ formats: ['qr_code'] }); } catch { det = null; } }
  if (!det && !(await loadJsQR())) { hint.textContent = '扫码组件没加载出来，请在下面输入编号。'; return; }
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  scanTimer = setInterval(async () => {
    try {
      if (video.readyState < 2) return;
      let raw = null;
      if (det) { const r = await det.detect(video); if (r.length) raw = r[0].rawValue; }
      else {
        const w = video.videoWidth, h = video.videoHeight;
        if (!w) return;
        const sc = Math.min(1, 640 / w);
        cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
        ctx.drawImage(video, 0, 0, cv.width, cv.height);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (r) raw = r.data;
      }
      if (!raw) return;
      const id = extractId(raw);
      if (!id) { hint.textContent = '这不是智交付的设备码'; return; }
      if (navigator.vibrate) navigator.vibrate(60);
      onScanned(id);
    } catch { /* 单帧失败忽略 */ }
  }, 350);
}
function closeScan() {
  $('#mScan').hidden = true;
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
  $('#scanVideo').srcObject = null;
}

/* ---------- 工具 ---------- */
const curDevId = () => (DEV ? DEV.dev.id : null);
const uploadPhoto = async (devId, g, file) => {
  const blob = await compress(file);
  return api(`photo?dev=${encodeURIComponent(devId)}&g=${encodeURIComponent(g)}`, { method: 'POST', body: blob, raw: true, headers: { 'content-type': 'image/jpeg' } });
};
const val = id => ($(id) ? $(id).value.trim() : '');
async function guard(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } finally { if (btn && document.contains(btn)) btn.disabled = false; }
}

/* ---------- 浏览模式就地打开后台模式（2026-11-11 入口重设计 4.6） ---------- */
// 先问后端肯不肯免口令：肯就直接打开、留在原页；不肯（决赛 OPEN_MODE=0）就弹口令框
async function enterOp(then) {
  let ok = false;
  try { const r = await fetch('/api/auth', { method: 'POST', headers: { 'x-open': '1' } }); ok = r.ok; } catch { return toast('网络不通，请检查网络'); }
  if (ok) {
    setNeedPin(false); setOpen(true);
    if (then) then(); else render();
    toast('已打开后台模式：所有按钮和说明都亮出来了');
  } else {
    setNeedPin(true); LOGIN_THEN = then || null;
    $('#pinInput').value = ''; $('#mLogin').hidden = false;
    if (!matchMedia('(pointer:coarse)').matches) $('#pinInput').focus();
  }
}
let LOGIN_THEN = null;
// 二维码弹层：大二维码、编号、名称，「打印这一张」「打开设备页」
function qrSheet(id, name, here) {
  openSheet(`<div class="qr1"><div class="qrimg">${qrSvg(devUrl(id))}</div><b>${esc(id)}</b><small>${esc(name || '')}</small><p class="s">手机扫一下，就打开这台的设备页</p></div>
    <div class="btns"><button class="btn" data-act="qrPrint" data-id="${esc(id)}" data-name="${esc(name || '')}">打印这一张</button>${here ? '<button class="btn p" data-act="sheetClose">关闭</button>' : `<button class="btn p" data-act="go" data-href="#/d/${esc(id)}">打开设备页</button>`}</div>`);
}

/* ---------- 动作 ---------- */
const ACT = {
  scan() { openScan(); },
  scanClose() { closeScan(); },
  scanGo() {
    const id = extractId($('#scanInput').value.trim());
    if (!id) { $('#scanHint').textContent = '编号格式不对，例如 ZJ-0007'; return; }
    onScanned(id);
  },
  mode() {
    if (isOp()) { setPin(''); setOpen(false); render(); toast('已回到浏览模式：只能看'); return; }
    setOpen(true); render(); toast('已打开后台模式：所有按钮和说明都亮出来了');
  },
  loginClose() { $('#mLogin').hidden = true; LOGIN_THEN = null; },
  openOp() { enterOp(); },
  go(t) { closeSheet(); location.hash = t.dataset.href; },
  // 四步条第一步：浏览模式也照常显示，点了先问一句
  goImport(t) {
    const href = t.dataset.href;
    if (isOp()) { closeSheet(); location.hash = href; return; }
    openSheet(`<h3>导入清单要先打开后台模式。</h3>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="opGo" data-href="${esc(href)}">打开后台模式并继续</button></div>`);
  },
  opGo(t) { const href = t.dataset.href; closeSheet(); enterOp(() => { if (location.hash === href) render(); else location.hash = href; }); },
  goExport(t) {
    EX.pid = t.dataset.p; EX.node = t.dataset.n || ''; EX.scope = EX.node ? 'node' : 'project'; EX.order = '';
    location.hash = '#/export'; if (parseHash().path === '/export') render();
  },
  qrOne(t, e) { if (e) e.stopPropagation(); qrSheet(t.dataset.id, t.dataset.name, t.dataset.here === '1'); },
  qrPrint(t) { closeSheet(); printOne(t.dataset.id, t.dataset.name); },
  qrAll(t) { const { query } = parseHash(); location.hash = `#/qr?p=${query.p || CURP}${query.n ? '&n=' + query.n : ''}${t.dataset.v ? '&all=1' : ''}`; },
  devAll() { PV.devStar = 'all'; PV.devFlag = ''; PV.devQ = ''; PV.devLimit = 60; render(); },
  async loginGo() {
    const p = $('#pinInput').value.trim();
    if (!p) return;
    const old = PIN; PIN = p;
    const j = await api('auth', { method: 'POST' });
    if (j.ok) {
      WHO = $('#whoSel').value || '操作员';
      try { localStorage.setItem('zjf_who', WHO); } catch { /* 忽略 */ }
      setPin(p); $('#mLogin').hidden = true;
      const then = LOGIN_THEN; LOGIN_THEN = null;
      if (then) then(); else render();
      toast(`已进入操作员模式（${WHO}）`);
    } else { PIN = old; toast(j.error || '口令不对'); }
  },
  async aiPing(t) {
    if (!isOp()) return toast('先到首页打开「后台模式」再测');
    const out = $('#aiOut');
    t.disabled = true;
    out.innerHTML = aiThink('AI 正在思考', '问题已发给 AI');
    const q = ($('#aiQ') && $('#aiQ').value.trim()) || '';
    const j = await POST('ai/ping', { q });
    t.disabled = false;
    if (!j.ok) { out.innerHTML = `<p class="note none">${esc(j._status === 429 ? 'AI 忙，隔几秒再点一次' : (j.error || 'AI 没回话'))}</p>`; return; }
    out.innerHTML = `<p class="note ainote">${esc(j.text)}<small>用时 ${(j.ms / 1000).toFixed(1)} 秒 · AI 生成</small></p>`;
    typeOut($('#aiOut .ainote'));
    const s = await api('ai/status');
    if (s.ok && $('#aiLog')) $('#aiLog').innerHTML = aiLogRows(s.log);
  },
  lb(t) { $('#lbImg').src = t.dataset.src; $('#lbCap').textContent = t.dataset.cap || ''; $('#lb').hidden = false; },
  lbClose() { $('#lb').hidden = true; },
  sheetClose() { closeSheet(); },
  print() { window.print(); },
  ifilter(t) { issueFilter = t.dataset.v; render(); },
  pifilter(t) { PV.issueF = t.dataset.v; render(); },
  dvstar(t) { PV.devStar = t.dataset.v; PV.devLimit = 60; render(); },
  dvflag(t) { PV.devFlag = t.dataset.v; PV.devLimit = 60; render(); },
  devMore() { PV.devLimit += 60; refreshDevList(); },
  lvstar(t) { LV.star = t.dataset.v; render(); },
  lvflag(t) { LV.flag = t.dataset.v; render(); },
  tg(t) { const id = t.dataset.id; PV.open.has(id) ? PV.open.delete(id) : PV.open.add(id); refreshTree(); },

  /* —— 异常单 —— */
  async status(t) {
    await guard(t, async () => {
      const j = await POST(`issue/${t.dataset.id}/status`, { status: t.dataset.v });
      if (!j.ok) return toast(j.error || '没改成');
      await render(); toast('异常单状态已更新');
    });
  },
  newIssue(t) {
    const dev = (t && t.dataset && t.dataset.dev) || '';
    openSheet(`<h3>开异常单</h3><p class="s">${dev ? '针对设备 ' + dev : '填设备编号，就挂在那台设备上；不填则挂在当前项目上。'}</p>
      <input id="isDev" placeholder="设备编号（选填），如 ZJ-0007" value="${esc(dev)}" autocomplete="off">
      <input id="isTitle" placeholder="异常标题" style="margin-top:8px" autocomplete="off">
      <textarea class="ta" id="isDetail" rows="3" placeholder="说明（选填）"></textarea>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitIssue">开单</button></div>`);
  },
  async submitIssue(t) {
    const dev = val('#isDev').toUpperCase(), title = val('#isTitle');
    if (!title) return toast('请填异常标题');
    await guard(t, async () => {
      const j = await POST('issue', { dev, title, detail: val('#isDetail'), project: PV.cur ? PV.cur.pid : CURP, node: PV.cur ? PV.cur.node : '' });
      if (!j.ok) return toast(j.error || '没开成');
      closeSheet(); await render(); toast(`已开异常单 #${j.id}`);
    });
  },

  /* —— 项目 / 子项 —— */
  newProject() {
    openSheet(`<h3>新建项目</h3><p class="s">项目本身就是母项。建好后可以直接导入母项总清单；要分解，再「添加子项」，子项各自导入自己那部分清单。</p>
      <input id="npName" placeholder="项目名称" autocomplete="off">
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitProject">新建</button></div>`);
  },
  async submitProject(t) {
    const name = val('#npName'); if (!name) return toast('请填项目名称');
    await guard(t, async () => {
      const j = await POST('project', { name });
      if (!j.ok) return toast(j.error || '没建成');
      closeSheet(); setCurP(j.id); toast('项目已建好'); location.hash = '#/p/' + j.id;
    });
  },
  editProject() {
    const p = PV.cur && PV.cur.pj.project; if (!p) return;
    openSheet(`<h3>修改项目</h3><p class="s">改名字和备注，设备、订单都不动。</p>
      <input id="epName" value="${esc(p.name)}" placeholder="项目名称" autocomplete="off">
      <input id="epNote" value="${esc(p.note || '')}" placeholder="备注（可不填）" style="margin-top:8px" autocomplete="off">
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitEditProject">保存</button></div>`);
  },
  async submitEditProject(t) {
    const name = val('#epName'); if (!name) return toast('请填项目名称');
    await guard(t, async () => {
      const j = await POST('project/edit', { id: PV.cur.pid, name, note: val('#epNote') });
      if (!j.ok) return toast(j.error || '没改成');
      closeSheet(); await render(); toast('已保存');
    });
  },
  delProject() {
    const c = PV.cur; if (!c) return;
    openSheet(`<h3>删除项目</h3><p class="s">「${esc(c.pj.project.name)}」连同里面 ${num(c.pj.stats.total)} 台设备、订单、照片、验收记录会一起删掉，删了找不回。<br>（演示项目删了，可以用首页「一键重置」恢复。）</p>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn danger" data-act="submitDelProject">确认删除</button></div>`);
  },
  async submitDelProject(t) {
    const c = PV.cur; if (!c) return;
    await guard(t, async () => {
      const j = await POST('project/delete', { id: c.pid });
      if (!j.ok) return toast(j.error || '没删成');
      const rest = c.pj.all.filter(p => p.id !== c.pid);
      setCurP(rest.length ? rest[0].id : ''); closeSheet(); toast('项目已删除'); location.hash = '#/projects';
    });
  },
  newNode() {
    // 项目本身就是母项：这里只建子项，名字默认按顺序「子项一、子项二…」，可以改
    const c = PV.cur; if (!c) return;
    const nodes = c.pj.nodes, pname = c.pj.project.name;
    const groups = nodes.filter(n => !n.parent_id && nodeHasKids(nodes, n.id));  // 旧项目里的 A 集群这类分组
    openSheet(`<h3>添加子项</h3><p class="s">子项挂在母项「${esc(pname)}」下面，是母项清单拆出来的一部分；子项里可以导入自己的清单。<br>要改名或删除：先在左边点选子项，右边「范围」那行有按钮。</p>
      ${groups.length ? `<label class="fl">挂在<select id="nnParent" data-change="nnParent"><option value="">母项本身（${esc(pname)}）</option>${groups.map(n => `<option value="${n.id}">${esc(n.name)} 下面</option>`).join('')}</select></label>` : `<p class="pnote" style="margin:0 0 4px">母项：<b>${esc(pname)}</b></p>`}
      <label class="fl">子项名称<input id="nnName" value="${esc(nextKidName(nodes, null))}" placeholder="名称" autocomplete="off"></label>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitNode">添加</button></div>`);
  },
  async submitNode(t) {
    const name = val('#nnName'); if (!name) return toast('请填名称');
    const parent = $('#nnParent') ? $('#nnParent').value || null : null;
    await guard(t, async () => {
      const j = await POST('node', { project_id: PV.cur.pid, parent_id: parent, name });
      if (!j.ok) return toast(j.error || '没加成');
      closeSheet(); await render(); toast(`已添加「${name}」`);
    });
  },

  editNode() {
    const c = PV.cur; const n = c && c.pj.nodes.find(x => x.id === c.node); if (!n) return;
    openSheet(`<h3>${nodeHasKids(c.pj.nodes, n.id) ? '分组' : '子项'}改名</h3><p class="s">只改名字，里面的设备、订单都不动。</p>
      <input id="enName" value="${esc(n.name)}" placeholder="名称" autocomplete="off">
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitEditNode">保存</button></div>`);
  },
  async submitEditNode(t) {
    const name = val('#enName'); if (!name) return toast('请填名称');
    await guard(t, async () => {
      const j = await POST('node/edit', { id: PV.cur.node, name });
      if (!j.ok) return toast(j.error || '没改成');
      closeSheet(); await render(); toast('已改名');
    });
  },
  delNode() {
    const c = PV.cur; const n = c && c.pj.nodes.find(x => x.id === c.node); if (!n) return;
    const ids = [n.id]; for (let i = 0; i < ids.length; i++) c.pj.nodes.forEach(x => { if (x.parent_id === ids[i]) ids.push(x.id); });
    const devs = c.pj.nodes.filter(x => ids.includes(x.id)).reduce((s, x) => s + num(x.total), 0);
    openSheet(`<h3>删除${ids.length > 1 ? '分组' : '子项'}</h3><p class="s">「${esc(n.name)}」${ids.length > 1 ? `连同下面 ${ids.length - 1} 个子项、` : '连同'}里面 ${devs} 台设备、订单、照片、验收记录会一起删掉，删了找不回。<br>其中从母项清单拆过来的设备不删，会退回「${POOL_NAME}」。<br>（演示项目删了，可以用首页「一键重置」恢复。）</p>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn danger" data-act="submitDelNode">确认删除</button></div>`);
  },
  async submitDelNode(t) {
    const c = PV.cur; if (!c) return;
    await guard(t, async () => {
      const j = await POST('node/delete', { id: c.node });
      if (!j.ok) return toast(j.error || '没删成');
      closeSheet(); toast(`已删除（${j.nodes} 个子项，${j.devices} 台设备${j.back ? `；${j.back} 台退回母项清单` : ''}）`); location.hash = `#/p/${c.pid}/${c.tab}`;
    });
  },

  /* —— 星标 —— */
  async star(t, e) {
    if (e) e.stopPropagation();
    const cur = Number(t.dataset.v), next = cur === 0 ? 2 : cur === 2 ? 1 : 0;
    const j = await POST(`device/${t.dataset.id}/star`, { star: next });
    if (!j.ok) return toast(j.error || '没改成');
    toast(`${t.dataset.id} 改为${STAR_NAME[next]}`, 1800);
    await render();
  },
  async starTo(t) {
    const j = await POST(`device/${t.dataset.id}/star`, { star: Number(t.dataset.v) });
    if (!j.ok) return toast(j.error || '没改成');
    await render(); toast('已改，进入交付监管');
  },

  /* —— 设备节点 —— */
  async advance(t) {
    await guard(t, async () => {
      const j = await POST(`device/${curDevId()}/advance`);
      if (!j.ok) return toast(j.error || '没推进成功', 4500);
      await render(); toast('已推进到下一节点');
    });
  },
  nameplate() {
    const id = curDevId();
    pickFile(async f => {
      busy = { dev: id, what: 'np' }; render();
      try {
        const blob = await compress(f);
        const j = await api(`ai/nameplate?dev=${encodeURIComponent(id)}`, { method: 'POST', body: blob, raw: true, headers: { 'content-type': 'image/jpeg' } });
        busy = null;
        if (!j.ok) { render(); return toast(j._status === 429 ? 'AI 忙，稍等再试' : (j.error || 'AI 没读出来')); }
        await render();
        const c = j.check;
        toast(!c.sn ? '没读出序列号，请对准重拍' : c.sn_ok ? `序列号 ${c.sn} 与清单一致` : `序列号 ${c.sn} 与清单不一致，已开异常单 #${c.issue}`, 5000);
      } catch (e) { busy = null; render(); toast('照片处理失败：' + e.message); }
    });
  },
  photo(t) {
    const id = curDevId(), g = t.dataset.g;
    pickFile(async f => {
      toast('上传中…', 8000);
      try {
        const j = await uploadPhoto(id, g, f);
        if (!j.ok) return toast(j.error || '上传失败');
        await render(); toast(`已传到「${g}」`);
      } catch (e) { toast('照片处理失败：' + e.message); }
    });
  },
  async summary() {
    const id = curDevId();
    busy = { dev: id, what: 'ai' }; render();
    const j = await POST('ai/summary', { dev: id });
    busy = null;
    if (!j.ok) { render(); return toast(j._status === 429 ? 'AI 忙，稍等再试' : (j.error || 'AI 没写出来')); }
    await render(); typeOut($('.ainote')); toast('批注已更新');
  },
  async snConfirm(t) {
    if (!confirm('确认这台设备的序列号与清单一致？（人工确认，会记入轨迹）')) return;
    await guard(t, async () => { const j = await POST(`device/${curDevId()}/sn-confirm`); if (!j.ok) return toast(j.error); await render(); toast('已人工确认'); });
  },

  /* —— 到货签收 —— */
  recvOne() {
    const d = DEV.dev;
    openSheet(`<h3>到货签收 · ${d.id}</h3><p class="s">${esc(d.name)} · ${esc(d.model)}${d.order_no ? '<br>订单 ' + esc(d.order_no) : ''}</p>
      <textarea class="ta" id="r1Note" rows="2" placeholder="备注（选填）"></textarea>
      <div class="btns"><button class="btn" data-act="recv1" data-r="reject">拒收</button><button class="btn p" data-act="recv1" data-r="ok">合格签收</button></div>`);
  },
  async recv1(t) {
    const d = DEV.dev;
    await guard(t, async () => {
      const j = await POST('receipt', { order_id: d.order_id || null, items: [{ dev: d.id, result: t.dataset.r }], note: val('#r1Note') });
      if (!j.ok) return toast(j.error || '没签收成');
      closeSheet(); await render();
      if (j.order_id && j.remaining > 0) afterReceipt(j); else toast(t.dataset.r === 'ok' ? '已签收' : '已拒收，已自动开异常单');
    });
  },
  rcTog(t) {
    const id = t.dataset.id, s = RC.sel[id];
    if (!s) RC.sel[id] = 'ok'; else if (s === 'ok') RC.sel[id] = 'reject'; else delete RC.sel[id];
    rcRender();
  },
  rcAll() { RC.data.devices.filter(d => d.done < 3 && d.status === 'normal').forEach(d => { if (!RC.sel[d.id]) RC.sel[d.id] = 'ok'; }); rcRender(); },
  rcClear() { RC.sel = {}; rcRender(); },
  async submitReceipt(t) {
    const items = Object.entries(RC.sel).map(([dev, result]) => ({ dev, result }));
    if (!items.length) return toast('请先点选这一批到了哪些设备');
    await guard(t, async () => {
      const j = await POST('receipt', { order_id: RC.oid, items, note: val('#rcNote') });
      if (!j.ok) return toast(j.error || '没签收成', 5000);
      RC.sel = {};
      afterReceipt(j);
    });
  },
  async willCome(t) {
    await POST(`order/${t.dataset.id}/keep`); closeSheet(); toast('好，订单保持开放，等剩下的到货'); location.hash = '#/o/' + t.dataset.id; render();
  },
  wontCome(t) {
    openSheet(`<h3>关单：少到 ${t.dataset.n} 台</h3><p class="s">关单后，没到的设备标为「少到」，不再等。请写原因。</p>
      <input id="clReason" placeholder="例如：供应商确认取消供货" autocomplete="off">
      <div class="btns"><button class="btn" data-act="sheetClose">先不关</button><button class="btn d" data-act="submitClose" data-id="${t.dataset.id}">确认关单</button></div>`);
  },
  async submitClose(t) {
    const reason = val('#clReason'); if (!reason) return toast('请填原因');
    await guard(t, async () => {
      const j = await POST(`order/${t.dataset.id}/close`, { reason });
      if (!j.ok) return toast(j.error);
      closeSheet(); toast(`已关单，少到 ${j.short} 台`); location.hash = '#/o/' + t.dataset.id; render();
    });
  },
  async transit(t) {
    await guard(t, async () => { const j = await POST('transit', { batch_id: t.dataset.id }); if (!j.ok) return toast(j.error); await render(); toast(`${j.count} 台已标为运输中`); });
  },
  shTog(t) { const id = t.dataset.id; SH.sel.has(id) ? SH.sel.delete(id) : SH.sel.add(id); render(); },
  shAll() { SH.data.devices.filter(d => d.done === 0 && d.status === 'normal').forEach(d => SH.sel.add(d.id)); render(); },
  async submitShip(t) {
    if (!SH.sel.size) return toast('请先勾选这一车发哪些设备');
    await guard(t, async () => {
      const j = await POST('ship', { order_id: SH.oid, dev_ids: [...SH.sel], carrier: val('#shCarrier'), vehicle: val('#shVeh'), seal_no: val('#shSeal') });
      if (!j.ok) return toast(j.error);
      SH.sel = new Set(); toast(`批次 ${j.batch_no} 已登记，${j.count} 台`); location.hash = '#/o/' + SH.oid;
    });
  },

  /* —— 测试 —— */
  addTest() {
    window._testAtt = null;
    openSheet(`<h3>登记测试项</h3><p class="s">${esc(DEV.dev.id)} · 先登记，出了结果再点「通过 / 不通过」。</p>
      <input id="tsItem" list="tsItems" placeholder="测试项，如 上电自检" autocomplete="off">
      <datalist id="tsItems"><option value="上电自检"><option value="风扇与电源冗余"><option value="业务口环回"><option value="满载压力测试"><option value="链路联通"></datalist>
      <div class="radios"><label><input type="radio" name="tsRes" value="pass" checked>通过</label><label><input type="radio" name="tsRes" value="fail">未通过</label><label><input type="radio" name="tsRes" value="pending">待出结果</label></div>
      <input id="tsVal" placeholder="结果或读数（选填）" autocomplete="off">
      <button class="btn" id="tsAttBtn" data-act="testAtt" style="margin-top:8px;width:100%;height:44px">＋ 拍照 / 选附件（选填）</button>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitTest">登记</button></div>`);
  },
  testAtt() {
    pickFile(async f => {
      toast('上传附件…', 6000);
      try {
        const j = await uploadPhoto(DEV.dev.id, '测试记录', f);
        if (!j.ok) return toast(j.error);
        window._testAtt = j.id; const b = $('#tsAttBtn'); if (b) b.textContent = '已附 1 张照片（点击更换）'; toast('附件已传');
      } catch (e) { toast('照片处理失败：' + e.message); }
    });
  },
  async submitTest(t) {
    const item = val('#tsItem'); if (!item) return toast('请填测试项');
    const res = ($('input[name=tsRes]:checked') || {}).value || 'pending';
    await guard(t, async () => {
      const j = await POST('test', { dev: DEV.dev.id, item, result: res, value: val('#tsVal'), att: window._testAtt || null });
      if (!j.ok) return toast(j.error);
      closeSheet(); await render(); toast('已登记');
    });
  },
  async testRes(t) {
    const j = await POST(`test/${t.dataset.id}`, { result: t.dataset.v });
    if (!j.ok) return toast(j.error);
    await render(); toast('已更新');
  },

  /* —— 验收 / 移交 —— */
  accept() {
    const g = DEV.gate;
    if (!g.ok) {
      openSheet(`<h3>验收被拦住</h3><p class="s">还缺这 ${g.missing.length} 项，补齐后才能验收：</p>
        <div class="gate">${g.items.filter(i => !i.ok).map(i => `<div class="r"><span class="dot x">!</span><div><b>${i.label}</b><small>${esc(i.note)}</small></div></div>`).join('')}</div>
        <div class="btns"><button class="btn p" data-act="sheetClose">知道了</button></div>`);
      return;
    }
    openSheet(`<h3>验收 · ${DEV.dev.id}</h3><p class="s">五项检查都满足。验收要上传签字验收单的照片。</p>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="acceptSheet">拍 / 选签字验收单</button></div>`);
  },
  acceptSheet() {
    pickFile(async f => {
      toast('上传验收单…', 8000);
      try {
        const up = await uploadPhoto(DEV.dev.id, '验收单', f);
        if (!up.ok) return toast(up.error || '上传失败');
        const j = await POST(`device/${DEV.dev.id}/accept`, { sheet: up.id });
        if (!j.ok) return toast(j.error || '验收没成功', 5000);
        closeSheet(); await render(); toast('验收完成，可以移交了');
      } catch (e) { toast('照片处理失败：' + e.message); }
    });
  },
  handover() {
    openSheet(`<h3>移交 · ${DEV.dev.id}</h3><p class="s">已验收的设备才能移交。填接收方。</p>
      <input id="hoWho" value="示例甲方（演示）" autocomplete="off">
      <textarea class="ta" id="hoNote" rows="2" placeholder="备注（选填）"></textarea>
      <div class="btns"><button class="btn" data-act="sheetClose">取消</button><button class="btn p" data-act="submitHandover">确认移交</button></div>`);
  },
  async submitHandover(t) {
    await guard(t, async () => {
      const j = await POST(`device/${DEV.dev.id}/handover`, { receiver: val('#hoWho'), note: val('#hoNote') });
      if (!j.ok) return toast(j.error);
      closeSheet(); await render(); toast('已移交');
    });
  },

  /* —— 质量文件 —— */
  qnFile() {
    pickFile(f => { QN.file = f; const b = $('#qnFileBtn'); if (b) b.textContent = '已选：' + f.name; const ti = $('#qnTitle'); if (ti && !ti.value) ti.value = '合格证 · ' + f.name.replace(/\.[^.]+$/, ''); }, 'image/*,application/pdf', false);
  },
  qnmode(t) { QN.mode = t.dataset.v; if (QN.mode === 'single' && QN.sel.size > 1) { const f = [...QN.sel][0]; QN.sel = new Set([f]); } render(); },
  qnflag(t) { QN.flag = t.dataset.v; render(); },
  qnTog(t) {
    const id = t.dataset.id;
    if (QN.mode === 'single') QN.sel = new Set(QN.sel.has(id) ? [] : [id]);
    else QN.sel.has(id) ? QN.sel.delete(id) : QN.sel.add(id);
    qnList(); const c = $('#qnCount'); if (c) c.textContent = `已选 ${QN.sel.size} 台`;
  },
  qnAll() { (QN.list || []).forEach(d => QN.sel.add(d.id)); qnList(); const c = $('#qnCount'); if (c) c.textContent = `已选 ${QN.sel.size} 台`; },
  async submitDoc(t) {
    if (!QN.file) return toast('请先选合格证文件');
    const mode = QN.mode;
    let cover;
    if (mode === 'single' || mode === 'multi') {
      if (!QN.sel.size) return toast('请先勾选设备');
      if (mode === 'single' && QN.sel.size !== 1) return toast('「单台」只能选一台');
      cover = { mode, devs: [...QN.sel] };
    } else if (mode === 'batch') {
      cover = { mode, order_id: $('#qnOrder') ? $('#qnOrder').value : '' };
      if (!cover.order_id) return toast('这个项目还没有订单');
    } else { cover = { mode, from: val('#qnFrom'), to: val('#qnTo') }; if (!cover.from || !cover.to) return toast('请填序列号起止'); }
    await guard(t, async () => {
      toast('上传文件…', 8000);
      let blob = QN.file;
      if (QN.file.type.startsWith('image/')) { try { blob = await compress(QN.file, 1600); } catch { blob = QN.file; } }
      const up = await api('quality/doc?' + qs({ project: QN.pid, title: val('#qnTitle'), no: val('#qnNo'), name: QN.file.name }), { method: 'POST', body: blob, raw: true, headers: { 'content-type': blob.type || QN.file.type || 'application/octet-stream' } });
      if (!up.ok) return toast(up.error || '上传失败', 5000);
      const j = await POST(`quality/${up.id}/cover`, cover);
      if (!j.ok) return toast(j.error || '没挂上设备', 5000);
      QN.file = null; QN.sel = new Set();
      toast(`已上传，覆盖 ${j.count} 台`); location.hash = `#/p/${QN.pid}/quality`;
    });
  },
  async delDoc(t) {
    if (!confirm('删除这份质量文件？它覆盖的设备会重新变成「缺」。')) return;
    const j = await POST(`quality/${t.dataset.id}/delete`); if (!j.ok) return toast(j.error); await render(); toast('已删除');
  },

  /* —— 清单导入 —— */
  imFile() {
    pickFile(async f => {
      try {
        let rows;
        if (/\.xlsx?$/i.test(f.name)) {
          if (!(await loadScript('vendor/xlsx.mini.min.js')) || !window.XLSX) return toast('表格解析组件没加载出来');
          const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).trim())).filter(r => r.some(c => c));
        } else {
          const buf = await f.arrayBuffer();
          let t = new TextDecoder('utf-8').decode(buf);
          if (t.includes('�')) { try { t = new TextDecoder('gbk').decode(buf); } catch { /* 忽略 */ } }
          rows = parseDelimited(t);
        }
        loadRows(rows, f.name); imRender(); toast(`读到 ${IM.rows.length} 行`);
      } catch (e) { toast('文件没读懂：' + e.message, 5000); }
    }, '.xlsx,.xls,.csv,.tsv,.txt,text/csv,text/plain', false);
  },
  imDef(t) { IM.defStar = Number(t.dataset.v); IM.star = {}; imRender(); },
  imSample() { $('#imText').value = SAMPLE; loadRows(parseDelimited(SAMPLE)); imRender(); },
  imStar(t) {
    const i = Number(t.dataset.i);
    const cur = IM.star[i] !== undefined ? IM.star[i] : IM.defStar;
    IM.star[i] = cur === 0 ? 2 : cur === 2 ? 1 : 0; imRender();
  },
  async imConfirm(t) {
    if (!isOp()) return toast('需要操作员口令才能导入');
    const { out, over, want } = expandRows();
    if (over) return toast(`展开后 ${num(want)} 台，超过一次 ${num(IM_MAX)} 台的上限，请拆成几份导入`, 6000);
    if (!out.length) return toast('没有可导入的行，请先指定「名称」列');
    let node_id = null;
    const hasCol = IM.map.includes('child') || IM.map.includes('mother');
    const tgt = IM.fixed || IM.target;
    await guard(t, async () => {
      if (tgt === 'new') {
        const name = val('#imNewName'); if (!name) return toast('请填新子项名称');
        const r = await POST('node', { project_id: IM.pid, parent_id: ($('#imNewMother') && $('#imNewMother').value) || null, name });
        if (!r.ok) return toast(r.error); node_id = r.id;
      } else if (tgt && tgt !== 'auto' && tgt !== '_mother') node_id = tgt;
      else if (tgt !== '_mother' && !hasCol) return toast('清单里没有母项/子项列，请先选一个子项');
      const toMother = tgt === '_mother';
      // 导进子项、清单里没有订单号列：订单号填成子项名，到货时能整批签收（导进母项清单时不填）
      const noOrd = !IM.map.includes('order_no');
      const kidName = node_id ? (tgt === 'new' ? val('#imNewName') : ((IM.nodes || []).find(n => n.id === node_id) || {}).name || '') : '';
      const rows = out.map(d => ({ name: d.name, model: d.model, spec: d.spec, sn: d.sn, order_no: noOrd && !toMother ? (kidName || d.child || '') : d.order_no, star: d.star, extra: d.extra, mother: node_id || toMother ? '' : d.mother, child: node_id || toMother ? '' : d.child }));
      let dev = 0, key = 0, moved = 0, claimed = 0;
      for (let i = 0; i < rows.length; i += IM_CHUNK) {
        toast(`导入中… ${num(Math.min(i + IM_CHUNK, rows.length))}/${num(rows.length)} 台`, 30000);
        const j = await POST('import', { project_id: IM.pid, node_id, to_mother: toMother, rows: rows.slice(i, i + IM_CHUNK) });
        if (!j.ok) return toast(`${dev ? `已导入前 ${dev} 台；` : ''}第 ${i / IM_CHUNK + 1} 批没导进去：${j.error || '导入失败'}`, 8000);
        dev += j.devices; key += j.key; moved += j.moved || 0; claimed += j.claimed || 0;
      }
      IM.rows = []; IM.header = []; IM.map = []; IM.star = {}; IM.newName = '';
      PV.devStar = key ? 'key' : 'all'; PV.devFlag = ''; PV.devQ = ''; PV.devLimit = 60;
      const how = moved ? `其中 ${num(moved)} 台从母项清单拆过来，没有重复建。` : claimed ? `其中 ${num(claimed)} 台是子项里已有的，已算进母项清单。` : '';
      const nq = node_id ? node_id : toMother && (IM.nodes || []).length ? '_pool' : '';
      $('#toast').hidden = true;
      location.hash = `#/p/${IM.pid}/devices${nq ? '?n=' + nq : ''}`;
      openSheet(`<h3>已导入 ${num(dev)} 台</h3><p class="s">${how ? how + '<br>' : ''}进入监管 ${num(key)} 台${key < dev ? `，普通 ${num(dev - key)} 台只留档、不印码` : ''}。</p>
        <div class="btns col">${key ? `<button class="btn p" data-act="go" data-href="#/qr?p=${IM.pid}${nq ? '&n=' + nq : ''}${key <= QR_ALL_MAX ? '&all=1' : ''}">印这 ${num(key)} 台的二维码</button>` : ''}<button class="btn" data-act="sheetClose">先看清单</button></div>`);
    });
  },

  /* —— 资料生成 —— */
  async doExport(t) {
    const tpl = EX.list.find(x => x.id === EX.tpl); if (!tpl) return toast('请先选模板');
    await guard(t, async () => {
      $('#exMsg').textContent = '正在生成…';
      try {
        const r = await exportDoc(tpl, false);
        download(r.blob, r.name);
        $('#exMsg').textContent = `已生成：${r.name}（${r.count} 台设备）`; toast('已导出 Word');
      } catch (e) {
        const sub = e.properties && e.properties.errors ? e.properties.errors.slice(0, 3).map(x => x.properties && x.properties.explanation || x.message).join('；') : '';
        $('#exMsg').textContent = '导出失败：' + (sub || e.message); toast('导出失败，原因写在按钮下面', 5000);
      }
    });
  },
  async tplScan() {
    const tpl = EX.list.find(x => x.id === EX.tpl); if (!tpl) return;
    try {
      const found = await exportDoc(tpl, true);
      const known = new Set([...PLACEHOLDERS.global, ...PLACEHOLDERS.loop].map(x => x[0]).concat(['设备', '设备清单', '状态']));
      openSheet(`<h3>模板里的占位符</h3><p class="s">${esc(tpl.name)}：找到 ${found.length} 个。</p>
        <div class="kv" style="max-height:50vh;overflow:auto">${found.map(f => `<div><small>${known.has(f) ? '可识别' : '<b style="color:var(--acc)">不认识</b>'}</small><b class="mono">{${esc(f)}}</b></div>`).join('') || '<div><b>没有找到占位符。</b></div>'}</div>
        <div class="btns"><button class="btn p" data-act="sheetClose">好</button></div>`);
    } catch (e) { toast(e.message, 4000); }
  },
  upTpl() {
    pickFile(async f => {
      if (!/\.docx$/i.test(f.name)) return toast('只支持 Word 的 .docx 文件（不支持旧的 .doc）', 4500);
      toast('上传模板…', 6000);
      const j = await api('template?' + qs({ name: f.name }), { method: 'POST', body: f, raw: true, headers: { 'content-type': 'application/octet-stream' } });
      if (!j.ok) return toast(j.error);
      EX.tpl = j.id; await render(); toast('模板已上传，可以用「检查模板占位符」看看写对了没');
    }, '.docx', false);
  },
  async delTpl(t) { if (!confirm('删除这份模板？')) return; const j = await POST(`template/${t.dataset.id}/delete`); if (!j.ok) return toast(j.error); await render(); toast('已删除'); },

  async reset() {
    if (!confirm('重置后，所有上传的照片和文件、新建的项目、异常单、签收单都会清掉，恢复成初始演示数据。确定吗？')) return;
    toast('重置中…', 10000);
    const j = await POST('reset');
    if (!j.ok) return toast(j.error || '重置失败');
    PV.inited = {}; PV.open = new Set(); IM.rows = []; RC.sel = {};
    toast('演示数据已重置'); location.hash = '#/'; render();
  },
};

const CHG = {
  pSel(t) { location.hash = `#/p/${t.value}/${PV.cur ? PV.cur.tab : 'devices'}`; },
  imTarget(t) { IM.target = t.value; imRender(); },
  nnParent(t) { const el = $('#nnName'); if (el && /^子项[零一二三四五六七八九十]+$/.test(el.value)) el.value = nextKidName(PV.cur.pj.nodes, t.value || null); },
  imMap(t) { IM.map[Number(t.dataset.i)] = t.value; if (IM.sure) IM.sure[Number(t.dataset.i)] = true; imRender(); },
  exPid(t) { EX.pid = t.value; EX.node = ''; EX.order = ''; render(); },
  exScope(t) { EX.scope = t.value; render(); },
  exNode(t) { EX.node = t.value; },
  exOrder(t) { EX.order = t.value; },
  exTpl(t) { EX.tpl = t.value; },
  qrProj(t) { location.hash = `#/qr?p=${t.value}`; },
  qrNode(t) { const { query } = parseHash(); location.hash = `#/qr?p=${query.p || CURP}${t.value ? '&n=' + t.value : ''}${query.all ? '&all=1' : ''}`; },
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const fn = ACT[t.dataset.act];
  if (fn) { if (t.tagName === 'A') e.preventDefault(); fn(t, e); }
});
document.addEventListener('change', e => {
  const t = e.target.closest('[data-change]');
  if (t && CHG[t.dataset.change]) CHG[t.dataset.change](t);
});
const INPUTS = {
  treeQ: debounce(v => { PV.treeQ = v; refreshTree(); }, 150),
  devQ: debounce(v => { PV.devQ = v; PV.devLimit = 60; refreshDevList(); }),
  ledQ: debounce(v => { LV.q = v; refreshLedger(); }),
  rcQ: v => { RC.q = v; rcRender(); },
  qnQ: debounce(v => { QN.q = v; qnList(); }),
  imText: debounce(v => { if (v.trim()) { loadRows(parseDelimited(v)); imRender(); } }, 300),
  imNewName: v => { IM.newName = v; },
  imNewMother: v => { IM.newMother = v; },
};
document.addEventListener('input', e => { const f = INPUTS[e.target.id]; if (f) f(e.target.value); });
document.addEventListener('change', e => { if (e.target.id === 'imNewMother') IM.newMother = e.target.value; });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'scanInput') ACT.scanGo();
  if (e.key === 'Enter' && e.target.id === 'pinInput') ACT.loginGo();
  if (e.key === 'Escape') { closeScan(); $('#mLogin').hidden = true; $('#lb').hidden = true; closeSheet(); }
});
$('#mScan').addEventListener('click', e => { if (e.target.id === 'mScan') closeScan(); });
$('#mLogin').addEventListener('click', e => { if (e.target.id === 'mLogin') $('#mLogin').hidden = true; });
$('#mSheet').addEventListener('click', e => { if (e.target.id === 'mSheet') closeSheet(); });

/* ---------- 启动 ---------- */
window.addEventListener('hashchange', () => render(false));
render(false).then(() => {
  // 首页和工作台自动刷新（评委、大屏跟着看）
  setInterval(() => {
    if (document.hidden || modalOpen() || busy) return;
    if (/^#?\/?$|^#\/work$/.test(location.hash)) render();
  }, 15000);
});
