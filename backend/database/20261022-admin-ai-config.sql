-- 管理员AI配置：仅增表，不修改商品、订单、评价和信用数据。
-- 密钥为AES-GCM密文；还原时同时保留后端运行目录的独立主密钥文件。
CREATE TABLE IF NOT EXISTS t_assistant_model_config (
    slot VARCHAR(16) NOT NULL PRIMARY KEY,
    version BIGINT,
    revision VARCHAR(40) NOT NULL,
    provider_name VARCHAR(80) NOT NULL DEFAULT '',
    endpoint VARCHAR(500) NOT NULL DEFAULT '',
    model VARCHAR(160) NOT NULL DEFAULT '',
    encrypted_api_key LONGTEXT,
    json_mode BIT NOT NULL DEFAULT b'1',
    enabled BIT NOT NULL DEFAULT b'0',
    updated_at DATETIME(6) NOT NULL,
    updated_by BIGINT,
    tested_revision VARCHAR(40),
    test_attempt VARCHAR(40),
    tested_at DATETIME(6),
    test_status VARCHAR(32),
    test_message VARCHAR(200),
    test_latency_ms BIGINT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
