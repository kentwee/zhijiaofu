-- 2026-11-10 测试修复（第一批）：清单扩展列（单位、生产厂家、自定义列……）按表头原样存成 JSON
-- 只加列，不删不改旧列；旧设备这一列为 NULL，照常显示
ALTER TABLE devices ADD COLUMN extra_json TEXT;
