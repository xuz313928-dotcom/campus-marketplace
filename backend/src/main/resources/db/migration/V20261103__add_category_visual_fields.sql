-- 分类由后台控制展示：图标地址与启用状态
ALTER TABLE t_category
    ADD COLUMN IF NOT EXISTS icon_url VARCHAR(500);

ALTER TABLE t_category
    ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE t_category
   SET enabled = TRUE
 WHERE enabled IS NULL;
