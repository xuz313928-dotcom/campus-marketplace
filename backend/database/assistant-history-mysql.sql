-- MySQL 部署使用的新增表；仅包含结构，不含用户或对话数据。
CREATE TABLE IF NOT EXISTS t_assistant_turn (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    conversation_id BIGINT NULL,
    question TEXT NOT NULL,
    reply_json LONGTEXT NOT NULL,
    goods_id BIGINT NULL,
    order_no VARCHAR(64) NULL,
    reservation_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    INDEX idx_assistant_turn_owner (owner_id,id),
    INDEX idx_assistant_turn_thread (owner_id,conversation_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 已有客服表一次性增加此列；默认 MySQL JPA update 配置也会自动补齐。
ALTER TABLE t_support_message ADD COLUMN assistant_answer_id BIGINT NULL;
