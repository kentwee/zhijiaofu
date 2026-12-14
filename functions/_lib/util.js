// 公共工具：响应、口令、编号、批量写入、AI 调用
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
export const NODES = ['发货', '运输', '到货', '开箱核对', '通电测试', '验收', '移交'];
export const GROUPS = [
  { g: '外观', need: 2, from: 3 },
  { g: '开箱过程', need: 3, from: 4 },
  { g: '整机', need: 2, from: 4 },
  { g: '铭牌', need: 1, from: 4 },
  { g: '测试记录', need: 1, from: 5 },
];
export const PHOTO_GROUPS = [...GROUPS.map(g => g.g), '验收单'];
export const MAX_PHOTO = 600 * 1024;

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
export const fail = (status, error, extra) => json({ ok: false, error, ...(extra || {}) }, status);

export function pinOK(request, env) {
  // 后台模式：OPEN_MODE=1 时，首页开关打开（请求头 x-open: 1）就免口令；决赛前改回 0 即恢复口令
  if (String(env.OPEN_MODE || '') === '1' && request.headers.get('x-open') === '1') return true;
  const p = request.headers.get('x-pin') || '';
  const real = String(env.OP_PIN || '');
  if (!real || p.length !== real.length) return false;
  let d = 0;
  for (let i = 0; i < real.length; i++) d |= p.charCodeAt(i) ^ real.charCodeAt(i);
  return d === 0;
}
export function whoIs(request) {
  try {
    const w = decodeURIComponent(request.headers.get('x-who') || '').trim();
    if (['验收员 A', '验收员 B', '验收员 C', '操作员'].includes(w)) return w;
  } catch { /* 忽略 */ }
  return '操作员';
}
export const nowTs = () => Date.now();
const A36 = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function rid(prefix) {
  let s = '';
  const a = crypto.getRandomValues(new Uint8Array(6));
  for (const b of a) s += A36[b % 36];
  return prefix + s;
}
export const devIdOf = n => 'ZJ-' + String(n).padStart(4, '0');

// 批量写入：一条语句、一个 JSON 参数，不受"每次最多 50 条查询"限制
export function bulkStmt(db, table, cols, rows, opts = {}) {
  const { tsCols = [], now = 0, ignore = true } = opts;
  const sel = cols.map((c, i) => tsCols.includes(c) ? `json_extract(value,'$[${i}]') + ?2` : `json_extract(value,'$[${i}]')`);
  const usesNow = tsCols.some(c => cols.includes(c));
  const sql = `INSERT ${ignore ? 'OR IGNORE ' : ''}INTO ${table}(${cols.join(',')}) SELECT ${sel.join(',')} FROM json_each(?1)`;
  const json_ = typeof rows === 'string' ? rows : JSON.stringify(rows);
  return usesNow ? db.prepare(sql).bind(json_, now) : db.prepare(sql).bind(json_);
}
export const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };

/* ---------- AI（OpenAI 兼容） ---------- */
export async function chat(env, model, messages, maxTokens = 600, label = 'AI') {
  // 免费额度按模型限流：两把钥匙轮着用；文字活撞限流再换备用模型（AI_FALLBACK_MODELS），最多试 5 次，不无限重试
  const keys = [env.AI_KEY, env.AI_KEY2].filter(Boolean);
  const hasImg = messages.some(m => Array.isArray(m.content) && m.content.some(c => c.type === 'image_url'));
  const models = [model, ...(hasImg ? [] : String(env.AI_FALLBACK_MODELS || '').split(',').map(s => s.trim()).filter(s => s && s !== model))];
  const tries = [];
  for (const m of models) for (const k of keys) tries.push([m, k]);
  let last;
  const t0 = Date.now();
  for (const [m, k] of tries.slice(0, 5)) {
    try { const out = await chatOnce(env, m, messages, maxTokens, k); await aiLog(env, { label, model: m, ms: Date.now() - t0, ok: true }); return out; }
    catch (e) { last = e; if (e.status === 504 || Date.now() - t0 > 40000) break; if (e.status === 429) await new Promise(r => setTimeout(r, 1500)); }
  }
  await aiLog(env, { label, model, ms: Date.now() - t0, ok: false, err: String(last && last.message || '') });
  throw last;
}
// 最近 12 次 AI 调用记录（只记用途、模型、用时、成败，不记内容），给系统设置「AI 大脑」看
export async function aiLog(env, rec) {
  try {
    const arr = JSON.parse((await env.ZJF.get('ailog')) || '[]');
    arr.unshift({ at: Date.now(), ...rec });
    await env.ZJF.put('ailog', JSON.stringify(arr.slice(0, 12)));
  } catch { /* 记录失败不影响主流程 */ }
}
async function chatOnce(env, model, messages, maxTokens, key = env.AI_KEY) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  let r;
  try {
    r = await fetch(`${String(env.AI_BASE_URL).replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'user-agent': UA },
      body: JSON.stringify({ model, messages, temperature: 0, max_tokens: maxTokens, stream: false }),
    });
  } catch (e) {
    clearTimeout(timer);
    const err = new Error(e.name === 'AbortError' ? 'AI 响应超时，请再试一次' : 'AI 连接失败');
    err.status = 504; throw err;
  }
  clearTimeout(timer);
  if (r.status === 429) {
    const err = new Error('AI 忙，稍等再试'); err.status = 429; err.raw = (await r.text()).slice(0, 200); throw err;
  }
  const text = await r.text();
  if (!r.ok) { const err = new Error(`AI 接口返回 ${r.status}`); err.status = 502; err.raw = text.slice(0, 300); throw err; }
  let data;
  try { data = JSON.parse(text); } catch { const e = new Error('AI 返回的不是 JSON'); e.status = 502; e.raw = text.slice(0, 300); throw e; }
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === 'string' ? content : Array.isArray(content) ? content.map(c => c.text || '').join('') : '';
}
export function parseJsonLoose(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch { /* 兜底 */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* 放弃 */ } }
  return null;
}
export function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/* ---------- 铭牌核对规则（不用 AI） ---------- */
export const norm = s => String(s || '').toUpperCase().replace(/[\s\-_:：]/g, '');
export function diffPositions(a, b) {
  const pos = []; const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) pos.push(i + 1);
  return pos;
}
export function verify(dev, read) {
  const plateSn = norm(read.sn), listSn = norm(dev.sn);
  const plateModel = norm(read.model), listModel = norm(dev.model);
  const sn_ok = plateSn ? (listSn ? plateSn === listSn : null) : null;
  const model_ok = plateModel && listModel ? (plateModel.includes(listModel) || listModel.includes(plateModel)) : null;
  return { plateSn, listSn, sn_ok, model_ok };
}
