// 生成演示数据：node scripts/build-seed.mjs  →  functions/_lib/seeddata.js
// 全部虚构。时间一律写成"距重置那一刻的毫秒偏移（负数）"，重置时由 SQL 加上当前时间。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY = 86400000;
const off = days => -Math.round(days * DAY);
const ACT = ['验收员 A', '验收员 B', '验收员 C'];
const NODES = ['发货', '运输', '到货', '开箱核对', '通电测试', '验收', '移交'];

/* ---- 星标规则（前端导入预览用同一份） ---- */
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

/* ---- 品类目录（虚构型号） ---- */
const C = {
  gpu: ['GPU 智能算力服务器', 'GX-8800', '8 卡加速 / 2×CPU / 2TB 内存'],
  srv: ['通用计算服务器', 'CX-200', '2×CPU / 512GB 内存'],
  sto: ['分布式存储节点', 'SX-300', '24 盘位 NVMe'],
  sw400: ['400G 数据中心交换机', 'NX-400', '32×400G'],
  sw100: ['100G 汇聚交换机', 'NX-100', '48×100G'],
  swacc: ['万兆接入交换机', 'NX-48', '48×10G + 6×100G'],
  swcore: ['核心交换机', 'NX-9000', '框式 / 双主控'],
  rt: ['路由器', 'RX-90', '10×100G'],
  fw: ['防火墙', 'SF-60', '吞吐 60G'],
  gw: ['安全网关', 'SG-30', '吞吐 30G'],
  lb: ['负载均衡', 'LB-30', '吞吐 30G'],
  ups: ['UPS 不间断电源', 'UP-200K', '200kVA'],
  bat: ['蓄电池组', 'BT-12V', '12V 100Ah × 40 节'],
  ac: ['精密空调', 'AC-35K', '制冷量 35kW'],
  pdc: ['配电柜', 'PD-800', '800A'],
  col: ['列头柜', 'CH-32', '32 路'],
  o400: ['400G 光模块', 'OM-400', 'QSFP-DD'],
  o100: ['100G 光模块', 'OM-100', 'QSFP28'],
  aoc: ['高速线缆 AOC 10m', 'AOC-400', ''],
  jump: ['光纤跳线 LC-LC 3m', 'FJ-LC3', ''],
  eth: ['超五类网线 3m', 'NC-5E3', ''],
  pwr: ['电源线 C19 2m', 'PW-C19', ''],
  rail: ['机柜导轨套件', 'RL-2U', ''],
  screw: ['螺丝包（M6）', 'SC-M6', ''],
  lic: ['运维平台软件授权', 'LIC-OPS', ''],
  mgr: ['机柜理线器附件', 'AC-CM', ''],
};

/* ---- 项目结构 ----
 每个子项： key=子项 id，orders=[{no, items:[[品类, 数量, 进度表]]}]，ord=[[品类, 数量]]（普通物料）
 进度表：{done值:台数}，按设备生成顺序从最靠后的节点发放 */
const P = [
  {
    id: 'P1', name: '示例智算中心项目（演示）', note: '虚构演示数据',
    mothers: [
      {
        id: 'N-A', name: 'A 集群', kids: [
          {
            id: 'N-A1', name: '合同包1 · GPU 算力', age: 40, orders: [
              { id: 'O-A01', no: 'DD-2026-A01', items: [['gpu', 8, { 7: 3, 6: 1, 5: 1, 4: 1, 3: 2 }], ['sw400', 2, { 7: 1, 6: 1 }], ['o400', 8, { 6: 4, 5: 1, 4: 1, 3: 2 }]] },
            ], ord: [['aoc', 14], ['rail', 8], ['pwr', 8], ['lic', 1]],
          },
          {
            id: 'N-A2', name: '合同包2 · 通用计算', age: 30, orders: [
              { id: 'O-A02', no: 'DD-2026-A02', items: [['srv', 12, { 7: 2, 6: 2, 5: 2, 4: 2, 3: 2, 2: 2 }], ['o100', 4, { 6: 1, 4: 1, 3: 1, 2: 1 }]] },
            ], ord: [['jump', 14], ['rail', 12], ['screw', 4]],
          },
          {
            id: 'N-A3', name: '合同包3 · 分布式存储', age: 26, orders: [
              { id: 'O-A03', no: 'DD-2026-A03', closedShort: '供应商确认 2 台存储节点取消供货，另行补签合同', items: [['sto', 12, { 6: 2, 5: 2, 4: 3, 3: 3, 2: 2 }], ['sw100', 2, { 4: 1, 3: 1 }], ['o100', 4, { 5: 1, 4: 1, 3: 2 }]] },
            ], ord: [['jump', 10], ['rail', 6], ['mgr', 4]],
          },
          {
            id: 'N-A4', name: '合同包4 · 机房配套', age: 34, orders: [
              { id: 'O-A04', no: 'DD-2026-A04', items: [['ups', 3, { 7: 2, 6: 1 }], ['bat', 6, { 7: 3, 6: 2, 4: 1 }], ['ac', 4, { 7: 1, 6: 1, 5: 1, 3: 1 }], ['pdc', 2, { 7: 1, 6: 1 }], ['col', 4, { 6: 2, 5: 1, 3: 1 }]] },
            ], ord: [['pwr', 12]],
          },
        ],
      },
      {
        id: 'N-B', name: 'B 集群', kids: [
          {
            id: 'N-B1', name: '合同包1 · GPU 算力', age: 18, orders: [
              { id: 'O-B01', no: 'DD-2026-B01', partial: true, items: [['gpu', 12, { 5: 1, 4: 2, 3: 5, 2: 4 }]] },
              { id: 'O-B02', no: 'DD-2026-B02', items: [['sw400', 2, { 4: 1, 3: 1 }], ['o400', 6, { 4: 2, 3: 2, 2: 2 }]] },
            ], ord: [['aoc', 16], ['rail', 12], ['pwr', 8]],
          },
          {
            id: 'N-B2', name: '合同包2 · 网络', age: 14, orders: [
              { id: 'O-B03', no: 'DD-2026-B03', items: [['sw400', 6, { 6: 2, 4: 2, 3: 1, 2: 1 }], ['rt', 2, { 3: 1, 2: 1 }], ['fw', 2, { 2: 1, 1: 1 }], ['o400', 10, { 4: 3, 3: 3, 2: 2, 1: 2 }]] },
            ], ord: [['aoc', 14], ['jump', 10]],
          },
          {
            id: 'N-B3', name: '合同包3 · 安全', age: 5, orders: [
              { id: 'O-B04', no: 'DD-2026-B04', items: [['fw', 4, { 1: 2, 0: 2 }], ['gw', 3, { 1: 1, 0: 2 }], ['lb', 2, { 0: 2 }]] },
            ], ord: [['eth', 10], ['jump', 6]],
          },
        ],
      },
    ],
  },
  {
    id: 'P2', name: '示例园区网络改造项目（演示）', note: '虚构演示数据',
    mothers: [
      {
        id: 'N-C', name: '主园区', kids: [
          {
            id: 'N-C1', name: '核心机房', age: 22, orders: [
              { id: 'O-C01', no: 'DD-2026-C01', items: [['swcore', 2, { 7: 1, 6: 1 }], ['rt', 2, { 6: 1, 5: 1 }], ['fw', 2, { 6: 1, 4: 1 }], ['lb', 1, { 3: 1 }], ['ups', 1, { 5: 1 }], ['o100', 6, { 6: 3, 4: 2, 3: 1 }]] },
            ], ord: [['jump', 16], ['pwr', 6], ['rail', 4]],
          },
          {
            id: 'N-C2', name: '办公楼汇聚', age: 12, orders: [
              { id: 'O-C02', no: 'DD-2026-C02', items: [['sw100', 4, { 5: 1, 4: 1, 3: 1, 2: 1 }], ['swacc', 8, { 4: 2, 3: 3, 2: 2, 1: 1 }], ['o100', 8, { 3: 3, 2: 3, 1: 2 }]] },
            ], ord: [['eth', 20], ['jump', 8]],
          },
        ],
      },
      {
        id: 'N-D', name: '分园区', kids: [
          {
            id: 'N-D1', name: '接入改造', age: 8, orders: [
              { id: 'O-D01', no: 'DD-2026-D01', items: [['swacc', 6, { 3: 2, 2: 2, 1: 1, 0: 1 }], ['fw', 2, { 1: 1, 0: 1 }], ['o100', 4, { 1: 2, 0: 2 }]] },
            ], ord: [['eth', 14], ['jump', 6], ['mgr', 4]],
          },
        ],
      },
    ],
  },
];

/* ---- 表 ---- */
const T = {
  projects: [], nodes: [], orders: [], batches: [], devices: [], receipts: [], receipt_items: [],
  photos: [], quality_docs: [], quality_doc_devices: [], tests: [], acceptances: [], handovers: [], issues: [], events: [], templates: [],
};
const COLS = {
  projects: ['id', 'name', 'note', 'created_at'],
  nodes: ['id', 'project_id', 'parent_id', 'name', 'sort'],
  orders: ['id', 'project_id', 'node_id', 'order_no', 'supplier', 'contract_qty', 'status', 'close_reason', 'created_at', 'closed_at'],
  batches: ['id', 'order_id', 'batch_no', 'carrier', 'vehicle', 'seal_no', 'shipped_at', 'note'],
  devices: ['id', 'n', 'project_id', 'node_id', 'order_id', 'batch_id', 'name', 'model', 'spec', 'sn', 'star', 'done', 'status', 'sn_manual', 'check_json', 'ai_json', 'created_at', 'updated_at'],
  receipts: ['id', 'order_id', 'ts', 'actor', 'ok_qty', 'reject_qty', 'note'],
  receipt_items: ['receipt_id', 'device_id', 'result'],
  photos: ['id', 'device_id', 'g', 'ts', 'demo', 'ct', 'actor'],
  quality_docs: ['id', 'project_id', 'title', 'doc_no', 'scope_type', 'scope_desc', 'file_key', 'file_ct', 'file_name', 'demo', 'actor', 'ts'],
  quality_doc_devices: ['doc_id', 'device_id'],
  tests: ['id', 'device_id', 'item', 'result', 'value', 'att_photo', 'actor', 'ts'],
  acceptances: ['id', 'device_id', 'ts', 'actor', 'sheet_photo', 'sheet_demo', 'note'],
  handovers: ['id', 'device_id', 'ts', 'actor', 'receiver', 'note'],
  issues: ['id', 'project_id', 'node_id', 'device_id', 'kind', 'status', 'title', 'detail', 'src', 'ts', 'upd'],
  events: ['ts', 'actor', 'project_id', 'device_id', 'node', 'action', 'detail'],
  templates: ['id', 'name', 'kind', 'file_key', 'ts', 'note'],
};
const TS_COLS = ['created_at', 'closed_at', 'shipped_at', 'ts', 'upd', 'updated_at'];

const GROUPS = [
  { g: '外观', need: 2, from: 3 },
  { g: '开箱过程', need: 3, from: 4 },
  { g: '整机', need: 2, from: 4 },
  { g: '铭牌', need: 1, from: 4 },
  { g: '测试记录', need: 1, from: 5 },
];

const row = (t, ...v) => T[t].push(v);
let devN = 0, phSeq = 0, tSeq = 0, rcSeq = 0;
const devs = [];            // 内存里的设备对象
const gpuSn = i => '2Q61A0X7K' + (33 + i);
const SNP = { srv: 'CX', sto: 'SX', sw400: 'NX4', sw100: 'N1', swacc: 'N4', swcore: 'N9', rt: 'RX', fw: 'SF', gw: 'SG', lb: 'LB', ups: 'UP', bat: 'BT', ac: 'AC', pdc: 'PD', col: 'CH', o400: 'OQ', o100: 'OH' };
const snCount = {};
function mkSn(cat, idx) {
  if (cat === 'gpu') return gpuSn(idx);
  if (!SNP[cat]) return '';
  snCount[cat] = (snCount[cat] || 0);
  const k = snCount[cat]++;
  return `${SNP[cat]}26${String(10001 + k * 3 + (k % 2)).padStart(6, '0')}`;
}
let gpuIdx = 0;

for (const prj of P) {
  row('projects', prj.id, prj.name, prj.note, off(50));
  let ms = 0;
  for (const m of prj.mothers) {
    row('nodes', m.id, prj.id, null, m.name, ms++);
    let ks = 0;
    for (const k of m.kids) {
      row('nodes', k.id, prj.id, m.id, k.name, ks++);
      const recency = Math.max(0.3, Math.min(6, k.age / 8));
      for (const od of k.orders) {
        // 先造这一单的关键设备
        const list = [];
        for (const [cat, qty, prog] of od.items) {
          const dones = [];
          Object.keys(prog).map(Number).sort((a, b) => b - a).forEach(d => { for (let i = 0; i < prog[d]; i++) dones.push(d); });
          if (dones.length !== qty) throw new Error(`进度表台数不对 ${k.id} ${cat} ${dones.length}/${qty}`);
          for (let i = 0; i < qty; i++) {
            devN++;
            const [name, model, spec] = C[cat];
            const idx = cat === 'gpu' ? gpuIdx++ : i;
            const d = {
              n: devN, id: 'ZJ-' + String(devN).padStart(4, '0'), project: prj.id, node: k.id, order: od.id, name, model, spec,
              cat, sn: devN === 7 ? '2Q61A0X7K39' : mkSn(cat, idx), done: dones[i], star: classify(name), age: k.age, recency,
            };
            if (devN === 7 && cat !== 'gpu') throw new Error('ZJ-0007 必须是 GPU 服务器');
            devs.push(d); list.push(d);
          }
        }
        od._devs = list;
      }
      // 普通物料（线缆配件）：展开成一台一行
      for (const [cat, qty] of k.ord) {
        for (let i = 0; i < qty; i++) {
          devN++;
          const [name, model, spec] = C[cat];
          const od0 = k.orders[0];
          devs.push({ n: devN, id: 'ZJ-' + String(devN).padStart(4, '0'), project: prj.id, node: k.id, order: od0.id, name, model, spec, cat, sn: '', done: 0, star: classify(name), age: k.age, recency });
        }
      }
    }
  }
}
if (devs.length < 300 || devs.length > 500) throw new Error('设备总数 ' + devs.length);

/* 特例：ZJ-0007 的开箱核对阶段 */
const byId = Object.fromEntries(devs.map(d => [d.id, d]));
if (byId['ZJ-0007'].done !== 3) throw new Error('ZJ-0007 应在开箱核对节点（done=3），实际 ' + byId['ZJ-0007'].done);
if (byId['ZJ-0007'].star !== 2) throw new Error('ZJ-0007 应是主设备');

const keyDevs = devs.filter(d => d.star >= 1);
const evNote = (node, d) => {
  const ph = (d.n * 37) % 90000 + 10000;
  switch (node) {
    case '发货': return `已发货 · 铅封 FS-${ph}`;
    case '运输': return '示例物流 · 在途';
    case '到货': return '签收单已签';
    case '开箱核对': return '开箱完成，序列号已核对';
    case '通电测试': return '上电自检通过';
    case '验收': return '验收通过，签字验收单已上传';
    case '移交': return '移交示例甲方，签收完成';
  }
  return '';
};

/* 事件时间：设备第 i 个节点的时间 */
const evOff = (d, i) => {
  const lastAgo = 0.2 + ((d.n * 7) % 10) / 10 * d.recency;
  return off((d.done - 1 - i) * 1.5 + lastAgo);
};

/* ---- 订单 / 批次 / 签收 ---- */
const orderMeta = {};
for (const prj of P) for (const m of prj.mothers) for (const k of m.kids) for (const od of k.orders) {
  const sup = devs.filter(d => d.order === od.id && d.star >= 1);
  const arrived = sup.filter(d => d.done >= 3);
  const closed = !!od.closedShort;
  let status = arrived.length === 0 ? 'open' : arrived.length >= sup.length ? 'complete' : 'partial';
  if (closed) status = 'closed_short';
  orderMeta[od.id] = { od, sup, arrived };
  row('orders', od.id, prj.id, k.id, od.no, 'DEMO TECH（虚构）', sup.length, status, closed ? od.closedShort : null, off(k.age), closed ? off(2) : null);
  // 批次：已发货(done>=1)的设备分两批
  const shipped = sup.filter(d => d.done >= 1);
  shipped.forEach((d, i) => { d.batch = `${od.id}-B${i < Math.ceil(shipped.length / 2) ? 1 : 2}`; });
  [1, 2].forEach(bi => {
    const mem = shipped.filter(d => d.batch === `${od.id}-B${bi}`);
    if (!mem.length) return;
    const t0 = Math.min(...mem.map(d => evOff(d, 0)));
    row('batches', `${od.id}-B${bi}`, od.id, `${od.no.replace('DD-2026-', 'FH-')}-${bi}`, '示例物流', `示例车 ${String(bi).padStart(2, '0')}`, `FS-${(od.no.charCodeAt(9) * 913 + bi * 77) % 90000 + 10000}`, t0, '');
  });
  // 签收单
  if (od.partial) {
    const a = arrived.slice().sort((x, y) => x.n - y.n);
    const r1 = a.slice(0, 5), r2 = a.slice(5);
    const pend = sup.filter(d => d.done < 3).sort((x, y) => x.n - y.n);
    const rej = pend[0];
    od.rejected = rej;
    const t1 = Math.min(...r1.map(d => evOff(d, 2)));
    const t2 = Math.min(...r2.map(d => evOff(d, 2)));
    row('receipts', 'R-B01-1', od.id, t1, ACT[0], 5, 0, '第 1 批到货，全部合格');
    r1.forEach(d => row('receipt_items', 'R-B01-1', d.id, 'ok'));
    row('receipts', 'R-B01-2', od.id, t2, ACT[1], 3, 1, '第 2 批：3 台合格，1 台外箱破损拒收');
    r2.forEach(d => row('receipt_items', 'R-B01-2', d.id, 'ok'));
    row('receipt_items', 'R-B01-2', rej.id, 'reject');
    arrived.forEach((d, i) => { d.receipt = i < 5 ? 'R-B01-1' : 'R-B01-2'; });
  } else if (arrived.length) {
    const rid = 'R-' + od.id.slice(2);
    const t = Math.min(...arrived.map(d => evOff(d, 2)));
    row('receipts', rid, od.id, t, ACT[arrived.length % 3], arrived.length, 0, '到货签收');
    arrived.forEach(d => { row('receipt_items', rid, d.id, 'ok'); d.receipt = rid; });
  }
  if (closed) {
    sup.filter(d => d.done < 3).forEach(d => { d.status = 'short'; });
  }
}

/* ---- 设备 + 事件 + 照片 + 测试 + 验收 + 移交 ---- */
const MISSING = { 6: { 整机: 1 }, 8: { 外观: 1 } };
let blockedA = null, blockedB = null;
// 被拦住的两台：A2 里 done=5 的通用服务器（第 6 台），A3 里 done=5 的存储节点之一
const a2srv = devs.filter(d => d.node === 'N-A2' && d.cat === 'srv');
blockedA = a2srv.find((d, i) => d.done === 5 && i >= 5) || a2srv.find(d => d.done === 5);
const a3sto = devs.filter(d => d.node === 'N-A3' && d.cat === 'sto' && d.done === 5);
blockedB = a3sto[0];
if (!blockedA || !blockedB) throw new Error('找不到被拦的设备');
// 一台因缺一张测试记录照片也被拦
const missPhoto = { [blockedB.id]: { 测试记录: 1 } };

for (const d of devs) {
  const k = d.star >= 1;
  const sup = k && d.status !== 'short';
  const check = d.done >= 4 && k
    ? JSON.stringify({ at: 0, ms: 0, maker: 'DEMO TECH', model: d.model, sn: d.sn, conf: 99, sn_ok: true, model_ok: true, photo: null, issue: null, seed: true })
    : null;
  row('devices', d.id, d.n, d.project, d.node, d.order, d.batch || null, d.name, d.model, d.spec, d.sn, d.star, d.done, d.status || 'normal', d.done >= 4 && k ? 1 : 0, check, null, off(d.age), evOff(d, Math.max(0, d.done - 1)));
  // 事件
  if (k) for (let i = 0; i < d.done; i++) {
    const act = ACT[(d.n + i) % 3];
    let detail = evNote(NODES[i], d);
    if (NODES[i] === '到货' && d.receipt) detail = `签收单 ${d.receipt} · 合格`;
    row('events', evOff(d, i), act, d.project, d.id, NODES[i], 'advance', detail);
  }
  // 照片（示意图，不占存储）
  if (k && d.done >= 3) {
    GROUPS.forEach(({ g, need, from }) => {
      if (d.done < from) return;
      let have = need - ((MISSING[d.n] && MISSING[d.n][g]) || 0) - ((missPhoto[d.id] && missPhoto[d.id][g]) || 0);
      // 到货/开箱阶段的设备，每 5 台缺 1 张，让"缺的标出来"有东西可看
      if (d.done <= 4 && d.n % 5 === 0 && g === '整机') have = Math.max(0, have - 1);
      for (let i = 0; i < have; i++) row('photos', 'd' + (++phSeq), d.id, g, evOff(d, Math.max(0, from - 1)) + i * 60000, 1, 'image/svg+xml', ACT[d.n % 3]);
    });
  }
  // 测试
  if (k && d.done >= 5) {
    ['上电自检', '风扇与电源冗余', '业务口环回'].forEach((it, i) => {
      row('tests', 't' + (++tSeq), d.id, it, 'pass', i === 0 ? '无告警' : i === 1 ? '冗余切换正常' : '丢包 0', null, ACT[(d.n + 1) % 3], evOff(d, 4) - i * 600000);
    });
  } else if (k && d.done === 4) {
    row('tests', 't' + (++tSeq), d.id, '上电自检', 'pass', '无告警', null, ACT[d.n % 3], off(0.3 + (d.n % 4) * 0.2));
    if (d.n % 4 !== 0) row('tests', 't' + (++tSeq), d.id, '满载压力测试', 'pending', '', null, ACT[d.n % 3], off(0.2));
  }
  // 验收 / 移交
  if (k && d.done >= 6) {
    const sid = 'd' + (++phSeq);
    row('photos', sid, d.id, '验收单', evOff(d, 5), 1, 'image/svg+xml', ACT[d.n % 3]);
    row('acceptances', 'A-' + d.id, d.id, evOff(d, 5), ACT[(d.n + 2) % 3], sid, 1, '');
  }
  if (k && d.done >= 7) row('handovers', 'H-' + d.id, d.id, evOff(d, 6), ACT[(d.n + 1) % 3], '示例甲方（演示）', '');
}
// 有一台测试不通过（B1 通电测试中的一台），配一张异常单
const failDev = devs.find(d => d.node === 'N-B1' && d.cat === 'o400' && d.done === 4) || devs.find(d => d.done === 4 && d.star >= 1 && d.n > 150);
T.tests.forEach(r => { if (r[1] === failDev.id && r[2] === '上电自检') { r[3] = 'fail'; r[4] = '链路无法拉起'; } });

/* ---- 质量文件：按（项目，型号）一份，一证多台 ---- */
const uncovered = new Set([blockedA.id, blockedB.id]);
devs.filter(d => d.star >= 1 && (d.done === 3 || d.done === 4) && d.n % 9 === 0 && d.model !== 'GX-8800').forEach(d => uncovered.add(d.id));
uncovered.delete('ZJ-0007'); // ZJ-0007 要显示"已覆盖"
const groups = {};
devs.filter(d => d.star >= 1 && d.done >= 2).forEach(d => { (groups[d.project + '|' + d.model] ||= []).push(d); });
let qSeq = 0;
for (const key of Object.keys(groups)) {
  const mem = groups[key].filter(d => !uncovered.has(d.id));
  if (!mem.length) continue;
  const full = groups[key];
  const id = 'Q' + (++qSeq);
  const model = full[0].model, name = full[0].name;
  const sns = mem.map(d => d.sn).filter(Boolean).sort();
  let scope = 'multi', desc = `勾选 ${mem.length} 台`;
  if (mem.length === 1) { scope = 'single'; desc = `单台 ${mem[0].id}`; }
  else if (model === 'GX-8800') { scope = 'range'; desc = `序列号 ${sns[0]} ~ ${sns[sns.length - 1]}`; }
  else if (model === 'NX-400') { scope = 'batch'; desc = '按订单批次：' + [...new Set(mem.map(d => d.order))].map(o => orderMeta[o].od.no).join('、'); }
  const dt = Math.max(...mem.map(d => evOff(d, 1)));
  row('quality_docs', id, full[0].project, `合格证 · ${name} ${model}`, `HGZ-2026-${String(900 + qSeq).padStart(4, '0')}`, scope, desc, null, 'image/svg+xml', `合格证-${model}.pdf`, 1, ACT[qSeq % 3], dt);
  mem.forEach(d => row('quality_doc_devices', id, d.id));
}

/* ---- 异常单 ---- */
const id3 = byId['ZJ-0003'];
const iss = [];
const pick = (f) => devs.find(f);
const dRej = orderMeta['O-B01'].od.rejected;
const dAppear = pick(d => d.node === 'N-A2' && d.cat === 'srv' && d.done === 3);
const dFw = pick(d => d.node === 'N-A3' && d.done === 4 && d.cat === 'sto');
const dP2 = pick(d => d.project === 'P2' && d.cat === 'swacc' && d.done === 3);
const dFixed = pick(d => d.node === 'N-A3' && d.cat === 'sto' && d.done === 3);
const ISS = [
  [id3, 'nameplate', '已关闭', '铭牌型号与清单不符', '到货核对时铭牌型号与清单不一致，供应商确认为清单录入有误，已更正清单并复核。', '验收员 B', 40, 36],
  [dRej, 'receipt', '待处理', '到货拒收：外箱破损', '第 2 批到货签收时，该台外箱严重破损、铅封缺失，拒收并通知供应商补发。', '验收员 B', 4, 4],
  [dAppear, 'appearance', '待处理', '外观检查：左侧挂耳轻微变形', '到货外观检查发现左侧挂耳有轻微变形，不影响上架，待供应商确认是否更换。', '验收员 C', 1, 1],
  [dFw, 'nameplate', '已整改', '固件版本低于合同要求', '开箱核对发现板卡固件低于合同要求版本，供应商已远程升级，待复核。', '验收员 A', 6, 2],
  [dP2, 'nameplate', '待处理', '型号与清单不一致', '清单型号 NX-48，铭牌型号 NX-48S，疑似供应商发错型号，已通知供应商确认。', 'AI 自动', 2, 2],
  [failDev, 'test', '待处理', '通电测试未通过：链路无法拉起', '上电自检时光模块链路无法拉起，更换端口后仍失败，疑似模块故障，待供应商换件。', '验收员 C', 1, 1],
  [dFixed, 'appearance', '已关闭', '包装破损已补拍并复核', '到货时外包装有压痕，开箱确认设备完好，已补拍照片留档。', '验收员 A', 12, 10],
];
ISS.forEach(([d, kind, status, title, detail, src, tAgo, uAgo], i) => {
  row('issues', i + 1, d.project, d.node, d.id, kind, status, title, detail, src, off(tAgo), off(uAgo));
});
const issueDevs = new Set(ISS.filter(x => x[2] !== '已关闭').map(x => x[0].id));
// 通关设备不能带未关闭异常：校验
devs.filter(d => d.done === 5 && d.star >= 1).forEach(d => {
  if (issueDevs.has(d.id)) throw new Error('done=5 的设备带了未关闭异常 ' + d.id);
});

/* 项目日志 + 模板 */
row('events', off(50), '系统', 'P1', null, null, 'project', '创建项目 · 导入设备清单');
row('events', off(45), '系统', 'P2', null, null, 'project', '创建项目 · 导入设备清单');
row('templates', 'builtin-acceptance', '设备验收登记表（内置示例）', 'builtin', '/templates/设备验收登记表.docx', off(30), '含项目名、子项、日期、设备表格循环');

/* ---- 汇总校验 ---- */
const stat = {
  total: devs.length, key: keyDevs.length, main: devs.filter(d => d.star === 2).length, focus: devs.filter(d => d.star === 1).length,
  stages: Array.from({ length: 8 }, (_, i) => keyDevs.filter(d => d.done === i).length),
  blocked: [blockedA.id, blockedB.id], rows: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.length])),
};
console.log(JSON.stringify(stat));
if (keyDevs.length < 120 || keyDevs.length > 200) throw new Error('监管设备数 ' + keyDevs.length);

/* ---- 输出 ---- */
function chunk(arr, n) { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; }
const SEED = {};
for (const t of Object.keys(T)) SEED[t] = chunk(T[t], 700).map(c => JSON.stringify(c));
const out = `// 自动生成：node scripts/build-seed.mjs （不要手改）。全部虚构演示数据。
// 时间列存的是"距重置那一刻的毫秒偏移（负数）"，重置时加上当前时间。
export const SEED = ${JSON.stringify(SEED)};
export const COLS = ${JSON.stringify(COLS)};
export const TS_COLS = ${JSON.stringify(TS_COLS)};
`;
const dir = path.dirname(fileURLToPath(import.meta.url));
fs.writeFileSync(path.join(dir, '../functions/_lib/seeddata.js'), out);
console.log('seeddata.js', (out.length / 1024).toFixed(0) + 'KB');
