/* NANA：右下角 AI 助手。问序列号、编号、设备名、项目进度，后端先查数据再让 AI 回答 */
const NANA = { open: false, busy: false, hist: [] };
const NANA_TIPS = ['N926010001 到哪一步了？', '园区项目验收了多少台？', 'ZJ-0007 有异常单吗？', '核心交换机都在哪？'];
function nanaMount() {
  if (document.getElementById('nana')) return;
  const el = document.createElement('div');
  el.id = 'nana';
  el.innerHTML = `
  <button class="nana-fab" data-act="nanaToggle" aria-label="问 AI 助手 NANA"><img src="nana.jpg" alt=""><i class="nana-ring"></i><b>NANA</b></button>
  <div class="nana-hi" id="nanaHi">我是 NANA ${SPARK}<br><small>报个序列号，我帮你查它在哪、走到哪一步</small></div>
  <section class="nana-pane" id="nanaPane" hidden>
    <header><img src="nana.jpg" alt=""><div><b>NANA <span class="ai-grad">AI 助手</span></b><small><i class="aidot on"></i>已连上平台数据，能查每一台设备</small></div><button class="nana-x" data-act="nanaToggle" aria-label="关闭">✕</button></header>
    <div class="nana-log" id="nanaLog"></div>
    <div class="nana-tips" id="nanaTips">${NANA_TIPS.map(t => `<button data-act="nanaTip">${esc(t)}</button>`).join('')}</div>
    <form class="nana-in" id="nanaForm"><input id="nanaQ" placeholder="输入序列号、编号或问题…" autocomplete="off" maxlength="300"><button class="btn p" type="submit" aria-label="发送">${SPARK}</button></form>
  </section>`;
  document.body.appendChild(el);
  $('#nanaForm').addEventListener('submit', e => { e.preventDefault(); nanaSend($('#nanaQ').value); });
  let seen = false;
  try { seen = sessionStorage.getItem('zjf_nana_hi') === '1'; sessionStorage.setItem('zjf_nana_hi', '1'); } catch { /* 忽略 */ }
  if (!seen) setTimeout(() => $('#nanaHi') && $('#nanaHi').classList.add('on'), 1200);
  setTimeout(() => $('#nanaHi') && $('#nanaHi').classList.remove('on'), seen ? 0 : 9000);
  nanaPaint();
}
function nanaPaint() {
  const log = $('#nanaLog'); if (!log) return;
  const hello = `<div class="nm ai"><p>你好，我是 NANA。把序列号、设备编号或者设备名告诉我，我去平台里查它在哪个项目、哪个子项、交付走到哪一步。</p></div>`;
  log.innerHTML = hello + NANA.hist.map((m, i) => m.me ? `<div class="nm me"><p>${esc(m.text)}</p></div>`
    : m.think ? `<div class="nm ai">${aiThink('NANA 正在查', '先翻平台数据，再组织语言')}</div>`
    : `<div class="nm ai"><p class="nt" data-i="${i}">${esc(m.text)}</p>${m.devices && m.devices.length ? `<div class="nana-devs">${m.devices.map(d => `<a href="#/d/${d.id}">${esc(d.id)} · ${esc(d.name)}<small>${d.done}/7</small></a>`).join('')}</div>` : ''}<small class="nm-meta">${SPARK} AI 生成 · 数据来自平台${m.busy ? ' · AI 忙，先给原始数据' : ''}</small></div>`).join('');
  log.scrollTop = log.scrollHeight;
}
async function nanaSend(q) {
  q = String(q || '').trim();
  if (!q || NANA.busy) return;
  NANA.busy = true; $('#nanaQ').value = ''; $('#nanaTips').hidden = true;
  NANA.hist.push({ me: true, text: q }, { think: true });
  nanaPaint();
  const j = await POST('ai/ask', { q });
  NANA.hist.pop();
  NANA.hist.push(j.ok ? { text: j.text, devices: j.devices, busy: j.busy } : { text: j.error || '我这会儿连不上，稍后再问我一次吧。' });
  NANA.busy = false;
  nanaPaint();
  typeOut($(`#nanaLog .nt[data-i="${NANA.hist.length - 1}"]`), 22);
}
Object.assign(ACT, {
  nanaToggle() {
    NANA.open = !NANA.open;
    $('#nanaPane').hidden = !NANA.open;
    document.body.classList.toggle('nana-on', NANA.open);
    $('#nanaHi').classList.remove('on');
    if (NANA.open && !matchMedia('(pointer:coarse)').matches) $('#nanaQ').focus();
  },
  nanaTip(t) { nanaSend(t.textContent); },
  nanaOpen() { if (!NANA.open) ACT.nanaToggle(); },
});
nanaMount();
