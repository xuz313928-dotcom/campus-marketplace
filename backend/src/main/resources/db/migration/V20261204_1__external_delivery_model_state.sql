-- 外部交付辅助服务独立开关；不写入、引用或激活 t_risk_model。
CREATE TABLE IF NOT EXISTS t_external_delivery_model_state (
    slot VARCHAR(40) PRIMARY KEY CHECK (slot = 'OLIST_DELIVERY'),
    active_record_id BIGINT NULL REFERENCES t_external_research_artifact(id),
    active_artifact_sha256 VARCHAR(64) NULL,
    previous_record_id BIGINT NULL REFERENCES t_external_research_artifact(id),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    revision BIGINT NOT NULL DEFAULT 0,
    activated_at TIMESTAMP WITH TIME ZONE NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_by BIGINT NULL
);
INSERT INTO t_external_delivery_model_state(slot,enabled,revision,updated_at)
SELECT 'OLIST_DELIVERY',FALSE,0,CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM t_external_delivery_model_state WHERE slot='OLIST_DELIVERY');