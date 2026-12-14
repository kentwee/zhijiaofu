/* 智交付 · 前端核心（原生 JS，无外部依赖）：接口、工具、外壳、路由、弹层 */
'use strict';

const NODES = ['发货', '运输', '到货', '开箱核对', '通电测试', '验收', '移交'];
const NODE_SHORT = ['发货', '运输', '到货', '开箱', '通电', '验收', '移交'];
const DONE_LABEL = ['待发货', '已发货', '运输中', '已到货', '已开箱核对', '通电测试完成', '已验收', '已移交'];
const GROUPS = [
  { g: '外观', need: 2, from: 3 },
  { g: '开箱过程', need: 3, from: 4 },
  { g: '整机', need: 2, from: 4 },
  { g: '铭牌', need: 1, from: 4 },
  { g: '测试记录', need: 1, from: 5 },
];
const STAR_NAME = ['普通', '重点关注', '主设备'];
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => (n === null || n === undefined ? 0 : Number(n) || 0);

let PIN = '';
let WHO = '操作员';
try { PIN = localStorage.getItem('zjf_pin') || ''; WHO = localStorage.getItem('zjf_who') || '操作员'; } catch { /* 无痕模式 */ }
let CURP = '';
try { CURP = localStorage.getItem('zjf_p') || ''; } catch { /* 忽略 */ }
// 后台模式：首页开关一按就打开，免口令（后端 OPEN_MODE=1 时生效）；口令登录仍保留
let OPEN = false;
try { OPEN = localStorage.getItem('zjf_open') === '1'; } catch { /* 忽略 */ }
// 后端不开放免口令（决赛前 OPEN_MODE=0）时记下来：浏览模式提示条改成「输入口令」
let NEED_PIN = false;
try { NEED_PIN = localStorage.getItem('zjf_needpin') === '1'; } catch { /* 忽略 */ }
function setNeedPin(v) { NEED_PIN = !!v; try { v ? localStorage.setItem('zjf_needpin', '1') : localStorage.removeItem('zjf_needpin'); } catch { /* 忽略 */ } }
const isOp = () => !!PIN || OPEN;
function setOpen(v) {
  OPEN = !!v;
  try { v ? localStorage.setItem('zjf_open', '1') : localStorage.removeItem('zjf_open'); } catch { /* 忽略 */ }
}
let lastFetch = 0;
let busy = null;

/* ---------- 时间 ---------- */
const p2 = n => String(n).padStart(2, '0');
const cn = ts => new Date(ts + 8 * 3600e3);
const md = ts => { const d = cn(ts); return `${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };
const hm = ts => { const d = cn(ts); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const ymd = ts => { const d = cn(ts); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };

/* ---------- 接口 ---------- */
async function api(path, { method = 'GET', body, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (PIN) h['x-pin'] = PIN;
  if (OPEN) h['x-open'] = '1';
  if (PIN || OPEN) h['x-who'] = encodeURIComponent(WHO);
  let b = body;
  if (body && !raw) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  let r;
  try { r = await fetch('/api/' + path, { method, headers: h, body: b }); }
  catch { return { ok: false, error: '网络不通，请检查网络' }; }
  let j;
  try { j = await r.json(); } catch { j = { ok: false, error: '服务返回异常（' + r.status + '）' }; }
  if (r.status === 401 && method === 'POST') {
    if (OPEN && !PIN) { setOpen(false); setNeedPin(true); toast('后端还没开放后台模式，已回到浏览模式'); }
    else { setPin(''); toast('操作口令不对，已退出后台模式'); }
    render();
  }
  j._status = r.status;
  if (j.ok) lastFetch = Date.now();
  return j;
}
const POST = (path, body) => api(path, { method: 'POST', body: body || {} });
const qs = o => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
function setPin(p) {
  PIN = p;
  try { p ? localStorage.setItem('zjf_pin', p) : localStorage.removeItem('zjf_pin'); } catch { /* 忽略 */ }
}
function setCurP(p) { CURP = p; try { localStorage.setItem('zjf_p', p); } catch { /* 忽略 */ } }

/* ---------- 图标 ---------- */
function starSvg(s) {
  const cls = s === 2 ? 'full' : s === 1 ? 'half' : 'none';
  return `<svg class="star-svg ${cls}" viewBox="0 0 24 24" width="21" height="21"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.4 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.5l6.3-.8z" stroke-linejoin="round"/></svg>`;
}
const starBtn = (d, op) => op
  ? `<button class="star s${d.star}" data-act="star" data-id="${d.id}" data-v="${d.star}" aria-label="${STAR_NAME[d.star]}">${starSvg(d.star)}</button>`
  : `<span class="star s${d.star} ro" title="${STAR_NAME[d.star]}">${starSvg(d.star)}</span>`;

/* ---------- 示意图（SVG 占位） ---------- */
const phCache = {};
function phSvg(g) {
  if (phCache[g]) return phCache[g];
  const L = '#98a0a6';
  let art = '';
  const server = (y, k = 1) => `<rect x="14" y="${y}" width="92" height="${22 * k}" rx="2" fill="none" stroke="${L}" stroke-width="1.2"/>` +
    `<path d="M22 ${y + 8 * k}h30M22 ${y + 14 * k}h30" stroke="${L}" stroke-width="1"/>` +
    `<circle cx="96" cy="${y + 11 * k}" r="2" fill="none" stroke="${L}"/><path d="M62 ${y + 6 * k}v${10 * k}M68 ${y + 6 * k}v${10 * k}M74 ${y + 6 * k}v${10 * k}" stroke="${L}" stroke-width="1"/>`;
  if (g === '外观') art = server(44);
  else if (g === '整机') art = `<path d="M10 24v76M110 24v76M10 24h100M10 100h100" fill="none" stroke="${L}" stroke-width="1.2"/>` + server(32, .8).replace(/x="14"/g, 'x="16"').replace(/width="92"/g, 'width="88"') + server(56, .8).replace(/x="14"/g, 'x="16"').replace(/width="92"/g, 'width="88"');
  else if (g === '开箱过程') art = `<path d="M24 56h72v40H24zM24 56l-10-14h28l6 14M96 56l10-14H78l-6 14" fill="none" stroke="${L}" stroke-width="1.2" stroke-linejoin="round"/><path d="M40 70h40" stroke="${L}" stroke-width="1"/>`;
  else if (g === '铭牌') art = `<rect x="18" y="38" width="84" height="46" rx="3" fill="none" stroke="${L}" stroke-width="1.2"/><path d="M26 50h40M26 58h52M26 66h30" stroke="${L}" stroke-width="1.2"/><path d="M26 74h44" stroke="${L}" stroke-width="3" stroke-dasharray="1 2"/>`;
  else if (g === '验收单') art = `<rect x="30" y="22" width="60" height="78" rx="3" fill="none" stroke="${L}" stroke-width="1.2"/><path d="M40 38h40M40 48h40M40 58h28" stroke="${L}" stroke-width="1.2"/><path d="M44 84c6-8 10 4 16-4s8 2 16-2" fill="none" stroke="${L}" stroke-width="1.4"/>`;
  else art = `<rect x="22" y="30" width="76" height="52" rx="3" fill="none" stroke="${L}" stroke-width="1.2"/><path d="M30 44h30M30 52h44M30 60h36M30 68h22" stroke="${L}" stroke-width="1.2"/><path d="M52 92h16M60 82v10" stroke="${L}" stroke-width="1.2"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#e6e8e5"/>${art}<text x="60" y="15" font-size="9" text-anchor="middle" fill="#5f656a" font-family="sans-serif" font-weight="700">${g}</text><text x="60" y="113" font-size="7" text-anchor="middle" fill="#9aa0a5" font-family="sans-serif" letter-spacing="1.5">示意图</text></svg>`;
  return (phCache[g] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
}
const phSrc = p => (p.demo ? phSvg(p.g) : '/api/photo/' + p.id);

/* ---------- 二维码 ---------- */
function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), m = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  const w = n + m * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w}" shape-rendering="crispEdges"><rect width="${w}" height="${w}" fill="#fff"/><path d="${d}" fill="#121416"/></svg>`;
}
const devUrl = id => location.origin + '/#/d/' + id;
// 小二维码图标（清单每一行右边那个按钮）
const QR_ICO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h3v3h-3zM18 18h2.5v2.5H18zM14 20.5h2M20.5 14v2" stroke-linecap="round"/></svg>';
// 只打印一张码：临时放一个打印专用的块，打完就拿掉
function printOne(id, name) {
  let box = $('#print1');
  if (!box) { box = document.createElement('div'); box.id = 'print1'; document.body.appendChild(box); }
  box.innerHTML = `<div class="qrc">${qrSvg(devUrl(id))}<b>${esc(id)}</b><small>${esc(name || '')}</small></div>`;
  document.body.classList.add('p1');
  const done = () => { document.body.classList.remove('p1'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => { window.print(); setTimeout(done, 500); }, 50);
}

/* ---------- 字符比对高亮 ---------- */
function hl(str, other) {
  const a = String(str || ''), b = String(other || '');
  let out = '', run = '';
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) run += a[i];
    else { if (run) { out += `<em>${esc(run)}</em>`; run = ''; } out += esc(a[i]); }
  }
  if (run) out += `<em>${esc(run)}</em>`;
  return out;
}

/* ---------- 星标规则（和后端造演示数据用的同一份） ---------- */
const KW_NORMAL = ['线缆', '跳线', '附件', '导轨', '螺丝', '软件授权', '光纤', '网线', '电源线', '理线'];
const KW_FOCUS = ['光模块'];
const KW_MAIN = ['GPU', '服务器', '存储', '交换机', '路由器', '防火墙', '安全网关', '负载均衡', '波分', 'OTN', '基站', 'UPS', '蓄电池', '精密空调', '配电柜', '列头柜'];
function classify(name) {
  const s = String(name || '').toUpperCase();
  if (KW_NORMAL.some(k => s.includes(k.toUpperCase()))) return 0;
  if (KW_FOCUS.some(k => s.includes(k.toUpperCase()))) return 1;
  if (KW_MAIN.some(k => s.includes(k.toUpperCase()))) return 2;
  return 0;
}
/* 子项 = 树上没有下级的节点（新项目：直接挂在项目这个母项下；旧项目：A 集群下面的合同包） */
const leafNodes = nodes => (nodes || []).filter(n => !(nodes || []).some(c => c.parent_id === n.id));
const nodeHasKids = (nodes, id) => (nodes || []).some(c => c.parent_id === id);
function cnNum(n) {
  const d = '零一二三四五六七八九';
  if (n < 10) return d[n];
  if (n < 20) return '十' + (n % 10 ? d[n % 10] : '');
  if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
  return String(n);
}
function nextKidName(nodes, parent) {
  const used = new Set((nodes || []).map(n => n.name));
  let k = (nodes || []).filter(n => (n.parent_id || null) === (parent || null)).length + 1;
  while (used.has('子项' + cnNum(k))) k++;
  return '子项' + cnNum(k);
}
const POOL_NAME = '母项清单（未拆分）';
// 某个子项（含下级）的合计：台数、监管、到货、验收
function subtreeStats(nodes, id) {
  const ids = [id]; for (let i = 0; i < ids.length; i++) (nodes || []).forEach(n => { if (n.parent_id === ids[i]) ids.push(n.id); });
  const s = { total: 0, key: 0, arrived: 0, accepted: 0 };
  (nodes || []).filter(n => ids.includes(n.id)).forEach(n => { ['total', 'key', 'arrived', 'accepted'].forEach(k => { s[k] += num(n[k]); }); });
  return s;
}
/* 清单里的扩展列（单位、生产厂家、自定义列……），导入时按表头原样存进 extra_json */
function extraOf(d) {
  if (!d || !d.extra_json) return [];
  try { const o = JSON.parse(d.extra_json); return Object.entries(o || {}).filter(([k, v]) => k && v !== '' && v !== null && v !== undefined); } catch { return []; }
}
function extraLine(d, withKey) {
  const ex = extraOf(d);
  if (!ex.length) return '';
  return withKey ? ex.map(([k, v]) => `${esc(k)}：${esc(v)}`).join(' · ') : ex.filter(([k]) => !/单位/.test(k)).map(([, v]) => esc(v)).join(' · ');
}

/* ---------- 外壳 ---------- */
// 2026-11-11 入口重设计：顶部一排只放全平台的 7 项；设备清单、到货、质量文件、验收是项目页里的标签
const MENU = [
  ['home', '首页', '#/'],
  ['projects', '项目', '#/projects'],
  ['work', '待办', '#/work'],
  ['ledger', '查设备', '#/ledger'],
  ['reports', '报表', '#/reports'],
  ['export', '导出资料', '#/export'],
  ['settings', '设置', '#/settings'],
];
const modeBtn = (op, cls = '') => `<button class="mode ${cls} ${op ? 'op' : ''}" data-act="mode"><i></i>${op ? (PIN ? esc(WHO) : '后台模式') : '浏览模式'}</button>`;
function shell(active, inner, { bar = '', cls = '', tip = '' } = {}) {
  const op = isOp();
  document.body.className = `${cls} ${bar ? 'hasbar' : ''} ${op ? 'xray' : ''}`;
  CUR_PAGE = tip || active;
  return `
<div class="demobar">演示站 · 所有数据均为虚构</div>
<div class="headbar"><div class="wrap">
  <header class="top">
    <a href="#/" class="brand"><div class="lg"><i class="zmark">智</i><span>智交付</span></div><div class="proj">AI 驱动的设备全流程交付管理平台</div></a>
    <span class="topr">${modeBtn(op, 'mtop')}<button class="scan" data-act="scan"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M3 12h18"/></svg>扫码</button></span>
  </header>
  <nav class="nav">
    ${MENU.map(([k, t, h]) => `<a href="${typeof h === 'function' ? h() : h}" class="${active === k ? 'on' : ''}">${t}</a>`).join('')}
    <span class="sp"></span>
    ${modeBtn(op, 'mnav')}
  </nav>
</div></div>
${inner}
${bar ? `<div class="bar"><div>${bar}</div></div>` : ''}`;
}
const loadingPage = (active = '') => shell(active, `<div class="wrap">
  <div class="skeleton-wrap">
    <div class="skeleton-shimmer skeleton-hero"></div>
    <div class="skeleton-grid">
      <div class="skeleton-shimmer skeleton-stat"></div>
      <div class="skeleton-shimmer skeleton-stat"></div>
      <div class="skeleton-shimmer skeleton-stat"></div>
    </div>
    <div class="skeleton-shimmer skeleton-row"></div>
    <div class="skeleton-shimmer skeleton-row"></div>
    <div class="skeleton-shimmer skeleton-row"></div>
  </div>
</div>`);
const errPage = (active, j) => shell(active, `<div class="wrap"><div class="loading">数据没加载出来：${esc((j && j.error) || '网络问题')}<br><br><button class="btn" style="width:100%;max-width:160px;margin:0 auto;display:flex" onclick="location.reload()">重试</button></div></div>`);
const foot = (left = '智交付 · 演示数据', extra = '') => `<div class="foot"><span class="mark">${left}</span><span class="mark">更新 ${hm(lastFetch || Date.now())}${extra}</span></div>`;

/* ---------- 路由 ---------- */
const ROUTES = [];   // [regex, handler(match, query) => Promise<html>, onAfter]
function addRoute(re, fn) { ROUTES.push([re, fn]); }
let renderTok = 0, lastHash = null, AFTER = null;
function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const i = raw.indexOf('?');
  const path = i < 0 ? raw : raw.slice(0, i);
  const query = {};
  if (i >= 0) raw.slice(i + 1).split('&').forEach(p => { const [k, v] = p.split('='); if (k) query[k] = decodeURIComponent(v || ''); });
  return { path, query };
}
async function render(keepScroll = true) {
  const tok = ++renderTok;
  const { path, query } = parseHash();
  const y = window.scrollY;
  let html = null; AFTER = null;
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (m) {
      if (lastHash !== location.hash && $('#app').firstElementChild) {
        // 换页：先显示加载中，避免看到上一页的内容
        $('#app').innerHTML = loadingPage('');
      }
      try { html = await fn(m, query); }
      catch (e) { html = shell('', `<div class="wrap"><div class="loading">页面出错：${esc(e.message)}</div></div>`); console.error(e); }
      break;
    }
  }
  if (tok !== renderTok) return;
  if (html === null) html = shell('', `<div class="wrap"><div class="loading">没有这个页面<br><br><a class="mark" href="#/">回首页 ›</a></div></div>`);
  const fresh = lastHash === location.hash;
  // 同一页自动刷新（首页/工作台每 15 秒）时不重播入场动画和数字滚动
  $('#app').classList.toggle('quiet', fresh);
  $('#app').innerHTML = html;
  if (!fresh) { try { rollNumbers(); } catch (e) { console.error(e); } }
  lastHash = location.hash;
  if (keepScroll && fresh) window.scrollTo(0, y); else window.scrollTo(0, 0);
  try { decorate(); } catch (e) { console.error(e); }
  if (AFTER) { try { AFTER(); } catch (e) { console.error(e); } }
}
const setAfter = fn => { AFTER = fn; };

/* ---------- 小工具：toast / 弹层 / 选文件 / 压缩 / 脚本 ---------- */
let toastTimer;
function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#mSheet').hidden = false; const i = $('#sheetBody input:not([type=checkbox]),#sheetBody textarea'); if (i && !matchMedia('(pointer:coarse)').matches) i.focus(); }
function closeSheet() { $('#mSheet').hidden = true; $('#sheetBody').innerHTML = ''; }
const modalOpen = () => !$('#mScan').hidden || !$('#mLogin').hidden || !$('#lb').hidden || !$('#mSheet').hidden;

function pickFile(cb, accept = 'image/*', capture = true) {
  const fi = $('#fi');
  fi.value = '';
  fi.accept = accept;
  if (capture && accept.startsWith('image/')) fi.setAttribute('capture', 'environment'); else fi.removeAttribute('capture');
  fi.onchange = () => { const f = fi.files && fi.files[0]; if (f) cb(f); };
  fi.click();
}
async function compress(file, maxEdge = 1280) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  let scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  let blob = null;
  for (let tries = 0; tries < 5; tries++) {
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    for (const q of [0.8, 0.7, 0.6, 0.5]) {
      blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= 290 * 1024) return blob;
    }
    scale *= 0.8;
  }
  if (!blob) throw new Error('压缩失败');
  return blob;
}
const scriptCache = {};
function loadScript(src) {
  if (scriptCache[src]) return scriptCache[src];
  return (scriptCache[src] = new Promise(res => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(true); s.onerror = () => res(false);
    document.head.appendChild(s);
  }));
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const debounce = (fn, ms = 220) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- 公共小组件 ---------- */
const seg7 = (done, cls = 'mini') => `<div class="${cls}">${NODES.map((_, i) => `<i class="${i < done - 1 ? '' : i === done - 1 ? 'now' : 'todo'}"></i>`).join('')}</div>`;
const barPct = (a, b) => `<div class="pbar"><i style="width:${b ? Math.round(a / b * 100) : 0}%"></i></div>`;
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
function chips(items, cur, act, extra = '') {
  return `<div class="tabs ${extra}">${items.map(([k, t]) => `<button class="${String(cur) === String(k) ? 'on' : ''}" data-act="${act}" data-v="${k}">${t}</button>`).join('')}</div>`;
}
const STT = { 待处理: ['open', '● 待处理'], 已整改: ['fix', '◐ 已整改'], 已关闭: ['done', '✓ 已关闭'] };
const NEXT = { 待处理: [['标为已整改', '已整改']], 已整改: [['复核关闭', '已关闭'], ['退回待处理', '待处理']], 已关闭: [['重新打开', '待处理']] };
function issueActs(i) {
  if (!isOp()) return '';
  return `<div class="acts">${NEXT[i.status].map(([t, s], k) => `<button class="btn ${k === 0 ? 'd' : ''}" data-act="status" data-id="${i.id}" data-v="${s}">${t}</button>`).join('')}</div>`;
}
function issueCard(i) {
  const [cls, label] = STT[i.status] || ['open', i.status];
  return `<div class="icard">
    <div class="h"><div class="no"><em>#</em>${i.id}</div><span class="stt ${cls}">${label}</span></div>
    <h3 style="margin-top:8px">${esc(i.title)}</h3>
    <p>${esc(i.detail)}</p>
    <div class="meta">${i.device_id ? `<a href="#/d/${i.device_id}" style="font-family:var(--mono);font-weight:700;color:var(--ink)">${i.device_id} ›</a>` : `<span>${esc(i.project_name || '')}</span>`}<span>${esc(i.node_name || '')}${i.node_name ? ' · ' : ''}${esc(i.src)} · ${md(i.ts)} ${hm(i.ts)}</span></div>
    ${issueActs(i)}</div>`;
}
/* ---------- 骨架屏与微空状态 ---------- */
function rollNumbers() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const targets = document.querySelectorAll('.num, .nodes b, .nodes7 b, .ov4 b, .wc b, .wc2 b, .rrow .rv');
  targets.forEach(el => {
    if (el.dataset.rolled) return;
    // 只改开头那段数字所在的文字节点，里面的 <span>/164</span> 之类原样保留
    const node = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
    if (!node || node !== [...el.childNodes].find(n => n.nodeType !== 3 || n.nodeValue.trim())) return;
    const m = node.nodeValue.match(/^(\s*)([0-9]+)([\s\S]*)$/);
    if (!m) return;
    const targetNum = parseInt(m[2], 10);
    if (!(targetNum > 0)) return;
    el.dataset.rolled = '1';
    const duration = 550;
    const startTime = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      node.nodeValue = m[1] + Math.round(targetNum * ease) + m[3];
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
}

const emptyBox = (t) => `<div class="empty-state">
  <svg class="empty-illus" width="48" height="48" viewBox="0 0 64 64" fill="none">
    <rect x="14" y="14" width="36" height="40" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <line x1="22" y1="24" x2="42" y2="24" stroke="#e2e8f0" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="22" y1="31" x2="36" y2="31" stroke="#e2e8f0" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="32" cy="42" r="3" fill="#cbd5e1"/>
  </svg>
  <p>${t}</p>
</div>`;
// 浏览模式提示条：就地打开后台模式，不用跑回首页（决赛恢复口令后，按钮变「输入口令」）
const opOnlyNote = () => (isOp() ? '' : NEED_PIN
  ? '<div class="opnote"><p>现在是浏览模式，只能看。操作员请</p><button class="btn p" data-act="openOp">输入口令</button></div>'
  : '<div class="opnote"><p>现在是浏览模式，只能看。要导入、签收、验收：</p><button class="btn p" data-act="openOp">打开后台模式</button></div>');

/* ---------- AI 标记、思考动效、打字效果 ---------- */
const SPARK = `<svg class="spark" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><defs><linearGradient id="gsp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset=".45" stop-color="#9b72cb"/><stop offset=".8" stop-color="#d96570"/><stop offset="1" stop-color="#f2a93b"/></linearGradient></defs><path d="M12 1.5c.6 5.6 4.9 9.9 10.5 10.5-5.6.6-9.9 4.9-10.5 10.5C11.4 16.9 7.1 12.6 1.5 12 7.1 11.4 11.4 7.1 12 1.5z" fill="url(#gsp)"/></svg>`;
const aiThink = (title, sub = '') => `<div class="aithink" role="status"><div class="ait-in">${SPARK.replace('class="spark"', 'class="spark big"')}<div><b class="ai-grad">${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="aiwave"><i></i><i></i><i></i><i></i></div></div></div>`;
// 把元素里第一段文字一个字一个字打出来（后面的 <small> 等原样保留）
function typeOut(el, speed = 28) {
  if (!el) return;
  const node = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
  if (!node) return;
  const full = node.nodeValue;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  node.nodeValue = '';
  const caret = document.createElement('span'); caret.className = 'caret';
  el.insertBefore(caret, node.nextSibling);
  el.classList.add('typing');
  let i = 0;
  const t = setInterval(() => {
    i += full.length > 160 ? 2 : 1;
    node.nodeValue = full.slice(0, i);
    if (i >= full.length) { clearInterval(t); caret.remove(); el.classList.remove('typing'); }
  }, speed);
}

/* ---------- 后台模式的「透视」说明：每页一句、每块一句 ---------- */
let CUR_PAGE = '';
const PAGE_TIP = {
  home: '首页：全平台一眼看全——几个项目、多少主设备、各卡在哪个节点、有多少异常没关。',
  work: '待办：今天要干的活自动排好——部分到货的订单、被验收关卡拦住的设备、要核对的序列号。',
  projects: '项目：一批货一个项目，项目本身就是母项，下面再拆子项。',
  list: '设备清单：Excel 清单一键导入，平台自动认列、自动给主设备打星，不用手抄。',
  ship: '发货与到货：按订单分批到货，每次到货签一张签收单，少到的自动记账。',
  ledger: '查设备：全平台每台设备一张卡，扫设备上的二维码直接打开这一页。',
  device: '设备页：每台设备一张卡，扫设备上的二维码直接打开这一页。',
  quality: '质量文件：合格证一张可以覆盖多台设备，缺证的设备自动列出来。',
  accept: '测试与验收：资料不齐不许验收——平台按五项关卡逐台把关。',
  export: '导出资料：套用你们自己的 Word 模板，一键导出验收资料。',
  reports: '报表：到货进度、验收进度、异常统计，自动算，不用做表。',
  settings: '设置：谁能看、谁能改，星标规则、节点关卡、AI 大脑都在这里。',
};
const TIPS = {
  '项目': '每张卡是一个项目：大数字是已验收 / 需监管的设备数，下面一行是在途、到货、移交、异常。',
  '全平台总览': '所有项目加在一起的数。7 格小条是设备卡在哪个节点：发货→运输→到货→开箱→通电→验收→移交。',
  'AI 读铭牌': '拍一张设备铭牌，AI 读出厂家、型号、序列号，自动和清单对；对不上就自动开异常单。',
  '三方核对': '清单、铭牌、到货记录三方一起对，红字标出哪几位对不上。',
  'AI 批注': 'AI 把这台设备的全部记录读一遍，用两三句大白话说清楚到哪了、要留意什么。',
  '交付轨迹': '7 个节点逐个点亮，每一步谁做的、什么时候做的都留痕。',
  '照片': '每个节点要拍哪些照片是规定好的，缺哪张一眼看出来。',
  '质量文件': '合格证等质量文件，一证可以覆盖多台。',
  '通电测试': '逐项登记测试结果，有不通过的项就进不了验收。',
  '验收关卡': '序列号、照片、质量文件、测试、异常单五项全满足才放行，缺一项就拦住。',
  '部分到货的订单': '订单只到了一部分，平台自动记着还差几台。',
  '验收被拦住': '想验收但资料不齐的设备，缺什么列出来。',
  '待核对序列号': '到货了还没拍铭牌核对的设备。',
  '最近动态': '平台上每一次操作的流水，谁、什么时候、做了什么。',
  '未关闭异常': '还没处理完的异常单，按 待处理→已整改→复核关闭 走。',
  '子项': '项目本身就是母项；子项是从母项清单拆出来的一部分，子项合计应等于母项清单。',
  '设备清单': '这个子项下的全部设备，星标决定要不要进监管。',
  '放进来': '把 Excel 拖进来或直接粘贴，平台自动读。',
  '认列': '平台自动认出哪一列是名称、型号、序列号，认错了可以改。',
  '去哪': '选这批设备放进母项清单（总清单），还是某个子项；从子项里点进来就直接进这个子项。',
  '导入后设备默认': '导入的设备默认都进监管（主设备）；这里改默认档位，导入后还能逐台改星标。',
  '预览': '导入前先看一遍：多少行、展开成多少台、多少台进监管。',
  '发货批次': '按订单分批发货，每批单独跟踪。',
  '签收单': '每次到货一张签收单，记下到了哪几台。',
  '监管设备': '只有主设备和重点关注进交付监管，普通配件不管。',
  '导出什么': '选一种资料，平台把数据填进去导出。',
  '我的模板': '上传你们自己的 Word，平台照着填。',
  '身份': '浏览模式只看；后台模式能做所有操作，每次修改都留痕。',
  '主设备星标规则': '导入时按关键词自动打星：实心=主设备，空心=重点关注，灰=普通。',
  '节点与关卡': '7 个节点和两道关卡，规则写死在平台里，谁也绕不过去。',
  'AI 大脑': '平台接了大模型：NANA 问答、读铭牌、写批注都靠它。可以在这里当场测一下。',
  '演示数据': '演示前一键恢复成干净的演示数据。',
};
function decorate() {
  // AI 相关的小标题：加彩色星芒 + 渐变字，评委一眼看出哪里是 AI 在干活
  $$('.row > .mark:first-child').forEach(m => {
    if (/AI/.test(m.textContent) && !m.querySelector('.spark')) { m.classList.add('ai-mark'); m.insertAdjacentHTML('afterbegin', SPARK); }
  });
  if (!isOp()) return;
  const wrap = $('#app .wrap + .wrap') || $$('#app .wrap')[1];
  if (PAGE_TIP[CUR_PAGE] && wrap && !$('.xpage')) wrap.insertAdjacentHTML('afterbegin', `<div class="xpage"><span class="xbadge">透视</span><p>${PAGE_TIP[CUR_PAGE]}</p></div>`);
  $$('.row > .mark:first-child').forEach(m => {
    const key = m.textContent.replace(/^\s*\d+\s*/, '').trim();
    const tip = m.closest('.pcard') ? '' : TIPS[key];
    const row = m.parentElement;
    if (tip && !(row.nextElementSibling && row.nextElementSibling.classList.contains('xtip'))) row.insertAdjacentHTML('afterend', `<p class="xtip">${tip}</p>`);
  });
}
