-- MySQL additive migration: private extracted knowledge, no changes to trading data.
CREATE TABLE IF NOT EXISTS t_knowledge_document (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    version BIGINT,
    title VARCHAR(200) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    revision VARCHAR(36) NOT NULL,
    generation VARCHAR(36) NOT NULL,
    status VARCHAR(16) NOT NULL,
    enabled BIT NOT NULL DEFAULT b'0',
    chunk_count INT NOT NULL,
    indexed_chunk_count INT NOT NULL DEFAULT 0,
    error VARCHAR(240),
    created_by BIGINT NOT NULL,
    client_request_id VARCHAR(64) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_knowledge_request (created_by, client_request_id),
    KEY idx_knowledge_published (enabled, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS t_knowledge_chunk (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT NOT NULL,
    chunk_no INT NOT NULL,
    text TEXT NOT NULL,
    page_number INT,
    UNIQUE KEY uk_knowledge_chunk (document_id, chunk_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
