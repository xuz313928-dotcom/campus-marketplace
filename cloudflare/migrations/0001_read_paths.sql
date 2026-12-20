CREATE INDEX IF NOT EXISTS record_feed ON records(kind,deleted_at,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS record_trade_ref ON records(CAST(json_extract(body,'$.tradeId') AS INTEGER),kind) WHERE deleted_at IS NULL AND CAST(json_extract(body,'$.tradeId') AS INTEGER) IS NOT NULL;
CREATE INDEX IF NOT EXISTS goods_by_category ON records(CAST(json_extract(body,'$.categoryId') AS INTEGER),state,created_at DESC,id DESC) WHERE kind='goods' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS support_thread ON records(CAST(json_extract(body,'$.supportId') AS INTEGER),id) WHERE kind='supportMessage' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS credit_by_trade ON credit_events(trade_id,kind,state);
CREATE INDEX IF NOT EXISTS relations_by_target ON relations(kind,target_id,user_id);
CREATE INDEX IF NOT EXISTS user_signup ON users(created_at);
