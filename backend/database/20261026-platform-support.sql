-- Additive customer support storage. No historical tables or data are modified.
CREATE TABLE IF NOT EXISTS t_support_conversation (
    id BIGINT NOT NULL AUTO_INCREMENT,
    owner_id BIGINT NOT NULL,
    client_request_id VARCHAR(64) NULL,
    subject VARCHAR(120) NOT NULL,
    status VARCHAR(16) NOT NULL,
    goods_id BIGINT NULL,
    order_no VARCHAR(64) NULL,
    reservation_id BIGINT NULL,
    assigned_staff_id BIGINT NULL,
    pending_token VARCHAR(36) NULL,
    pending_since DATETIME(6) NULL,
    last_message_preview VARCHAR(120) NOT NULL DEFAULT '',
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_support_create_request (owner_id, client_request_id),
    KEY idx_support_owner (owner_id, updated_at),
    KEY idx_support_status (status, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS t_support_message (
    id BIGINT NOT NULL AUTO_INCREMENT,
    conversation_id BIGINT NOT NULL,
    sender_id BIGINT NULL,
    client_message_id VARCHAR(64) NULL,
    message_role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    mode VARCHAR(32) NULL,
    citations_json TEXT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_support_client_message (conversation_id, sender_id, client_message_id),
    KEY idx_support_message_conversation (conversation_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS t_support_settings (
    id VARCHAR(16) NOT NULL,
    ai_enabled BIT(1) NOT NULL DEFAULT b'0',
    revision VARCHAR(36) NOT NULL,
    updated_by BIGINT NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;