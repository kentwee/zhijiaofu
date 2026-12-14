-- 2026-11-10 测试修复（第二批）：项目本身就是母项。母项总清单的设备 node_id 存空串（未拆分），src='mother' 记它来自母项清单，
-- 拆到子项后 src 不变，用来算「母项总量 / 已拆分 / 未拆分 / 子项里不在母项清单的」。只加列，不删不改旧列；旧设备为 NULL，照常显示。
ALTER TABLE devices ADD COLUMN src TEXT;
