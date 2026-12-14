-- 智交付 多项目版 · D1 表结构（全部虚构演示数据）
CREATE TABLE IF NOT EXISTS projects(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT, created_at INTEGER
);
CREATE TABLE IF NOT EXISTS nodes(
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, parent_id TEXT, name TEXT NOT NULL, sort INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_nodes_p ON nodes(project_id, parent_id);
CREATE TABLE IF NOT EXISTS orders(
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, node_id TEXT, order_no TEXT NOT NULL, supplier TEXT,
  contract_qty INTEGER DEFAULT 0, status TEXT DEFAULT 'open', close_reason TEXT, created_at INTEGER, closed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_p ON orders(project_id, node_id);
CREATE TABLE IF NOT EXISTS batches(
  id TEXT PRIMARY KEY, order_id TEXT, batch_no TEXT, carrier TEXT, vehicle TEXT, seal_no TEXT, shipped_at INTEGER, note TEXT
);
CREATE INDEX IF NOT EXISTS idx_batches_o ON batches(order_id);
CREATE TABLE IF NOT EXISTS devices(
  id TEXT PRIMARY KEY, n INTEGER NOT NULL, project_id TEXT NOT NULL, node_id TEXT NOT NULL,
  order_id TEXT, batch_id TEXT,
  name TEXT NOT NULL, model TEXT, spec TEXT, sn TEXT,
  star INTEGER DEFAULT 0,          -- 2 主设备 / 1 重点关注 / 0 普通
  done INTEGER DEFAULT 0,          -- 已完成节点数 0..7（7 个节点：发货 运输 到货 开箱核对 通电测试 验收 移交）
  status TEXT DEFAULT 'normal',    -- normal / short（关单后少到）
  sn_manual INTEGER DEFAULT 0,
  check_json TEXT, ai_json TEXT,
  created_at INTEGER, updated_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dev_n ON devices(n);
CREATE INDEX IF NOT EXISTS idx_dev_pn ON devices(project_id, node_id);
CREATE INDEX IF NOT EXISTS idx_dev_o ON devices(order_id);
CREATE INDEX IF NOT EXISTS idx_dev_sn ON devices(sn);
CREATE TABLE IF NOT EXISTS receipts(
  id TEXT PRIMARY KEY, order_id TEXT, ts INTEGER, actor TEXT, ok_qty INTEGER, reject_qty INTEGER, note TEXT
);
CREATE INDEX IF NOT EXISTS idx_rc_o ON receipts(order_id);
CREATE TABLE IF NOT EXISTS receipt_items(
  receipt_id TEXT NOT NULL, device_id TEXT NOT NULL, result TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ri_r ON receipt_items(receipt_id);
CREATE TABLE IF NOT EXISTS photos(
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, g TEXT NOT NULL, ts INTEGER, demo INTEGER DEFAULT 0, ct TEXT, actor TEXT
);
CREATE INDEX IF NOT EXISTS idx_ph_d ON photos(device_id);
CREATE TABLE IF NOT EXISTS quality_docs(
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT, doc_no TEXT, scope_type TEXT, scope_desc TEXT,
  file_key TEXT, file_ct TEXT, file_name TEXT, demo INTEGER DEFAULT 0, actor TEXT, ts INTEGER
);
CREATE INDEX IF NOT EXISTS idx_qd_p ON quality_docs(project_id);
CREATE TABLE IF NOT EXISTS quality_doc_devices(
  doc_id TEXT NOT NULL, device_id TEXT NOT NULL, PRIMARY KEY(doc_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_qdd_d ON quality_doc_devices(device_id);
CREATE TABLE IF NOT EXISTS tests(
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL, item TEXT, result TEXT, value TEXT, att_photo TEXT, actor TEXT, ts INTEGER
);
CREATE INDEX IF NOT EXISTS idx_t_d ON tests(device_id);
CREATE TABLE IF NOT EXISTS acceptances(
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL UNIQUE, ts INTEGER, actor TEXT, sheet_photo TEXT, sheet_demo INTEGER DEFAULT 0, note TEXT
);
CREATE TABLE IF NOT EXISTS handovers(
  id TEXT PRIMARY KEY, device_id TEXT NOT NULL UNIQUE, ts INTEGER, actor TEXT, receiver TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS issues(
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT, node_id TEXT, device_id TEXT, kind TEXT, status TEXT,
  title TEXT, detail TEXT, src TEXT, ts INTEGER, upd INTEGER
);
CREATE INDEX IF NOT EXISTS idx_is_p ON issues(project_id, node_id);
CREATE INDEX IF NOT EXISTS idx_is_d ON issues(device_id);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, actor TEXT, project_id TEXT, device_id TEXT, node TEXT, action TEXT, detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_ev_d ON events(device_id);
CREATE INDEX IF NOT EXISTS idx_ev_p ON events(project_id, ts);
CREATE TABLE IF NOT EXISTS templates(
  id TEXT PRIMARY KEY, name TEXT, kind TEXT, file_key TEXT, ts INTEGER, note TEXT
);
