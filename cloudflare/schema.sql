PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT NOT NULL COLLATE NOCASE UNIQUE,email TEXT NOT NULL COLLATE NOCASE UNIQUE,password_hash TEXT NOT NULL,roles TEXT NOT NULL DEFAULT '["USER"]',profile TEXT NOT NULL DEFAULT '{}',status TEXT NOT NULL DEFAULT 'ACTIVE',banned_until TEXT,ban_reason TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(access_hash TEXT PRIMARY KEY,refresh_hash TEXT NOT NULL UNIQUE,user_id INTEGER NOT NULL REFERENCES users(id),expires_at TEXT NOT NULL,refresh_expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY,answer_hash TEXT NOT NULL,token_hash TEXT UNIQUE,stage TEXT NOT NULL,expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_windows(key TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,owner_id INTEGER REFERENCES users(id),peer_id INTEGER REFERENCES users(id),goods_id INTEGER REFERENCES records(id),state TEXT NOT NULL DEFAULT 'ACTIVE',title TEXT NOT NULL DEFAULT '',body TEXT NOT NULL DEFAULT '{}',revision INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT);
CREATE INDEX IF NOT EXISTS record_listing ON records(kind,deleted_at,state,created_at DESC);
CREATE INDEX IF NOT EXISTS record_owner ON records(kind,owner_id,deleted_at,created_at DESC);
CREATE INDEX IF NOT EXISTS record_peer ON records(kind,peer_id,deleted_at,created_at DESC);
CREATE INDEX IF NOT EXISTS record_goods ON records(goods_id,kind,state);
CREATE UNIQUE INDEX IF NOT EXISTS review_once ON records(owner_id,json_extract(body,'$.tradeType'),json_extract(body,'$.tradeId')) WHERE kind='review' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS order_number ON records(json_extract(body,'$.orderNo')) WHERE kind='order';
CREATE UNIQUE INDEX IF NOT EXISTS support_request_once ON records(owner_id,json_extract(body,'$.clientRequestId')) WHERE kind='supportMessage' AND json_extract(body,'$.clientRequestId') IS NOT NULL;
CREATE TABLE IF NOT EXISTS transaction_guards(value INTEGER NOT NULL CHECK(value=1));
CREATE TABLE IF NOT EXISTS trade_locks(goods_id INTEGER PRIMARY KEY REFERENCES records(id),trade_id INTEGER NOT NULL UNIQUE REFERENCES records(id),kind TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS trade_insert BEFORE INSERT ON records WHEN NEW.kind IN ('meetup','order') BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM records g WHERE g.id=NEW.goods_id AND g.kind='goods' AND g.state='APPROVED' AND g.deleted_at IS NULL AND g.owner_id=NEW.peer_id AND g.owner_id<>NEW.owner_id) THEN RAISE(ABORT,'GOODS_NOT_AVAILABLE') END;
END;
CREATE TRIGGER IF NOT EXISTS trade_lock AFTER INSERT ON records WHEN NEW.kind IN ('meetup','order') BEGIN
 INSERT INTO trade_locks(goods_id,trade_id,kind,created_at) VALUES(NEW.goods_id,NEW.id,NEW.kind,NEW.created_at);
 UPDATE records SET state='LOCKED',revision=revision+1,updated_at=NEW.created_at WHERE id=NEW.goods_id;
END;
CREATE TRIGGER IF NOT EXISTS trade_end AFTER UPDATE OF state ON records WHEN NEW.kind IN ('meetup','order') AND NEW.state IN ('COMPLETED','CANCELLED','REJECTED','EXPIRED','REFUNDED') AND NEW.state<>OLD.state BEGIN
 DELETE FROM trade_locks WHERE trade_id=NEW.id;
 UPDATE records SET state=CASE WHEN NEW.state='COMPLETED' THEN 'SOLD' WHEN NEW.state='REFUNDED' THEN 'OFFLINE' ELSE 'APPROVED' END,revision=revision+1,updated_at=NEW.updated_at WHERE id=NEW.goods_id AND deleted_at IS NULL AND state IN ('LOCKED','SOLD');
END;
CREATE TABLE IF NOT EXISTS relations(kind TEXT NOT NULL,user_id INTEGER NOT NULL REFERENCES users(id),target_id INTEGER NOT NULL REFERENCES records(id),created_at TEXT NOT NULL,PRIMARY KEY(kind,user_id,target_id));
CREATE TABLE IF NOT EXISTS views(user_id INTEGER NOT NULL REFERENCES users(id),goods_id INTEGER NOT NULL REFERENCES records(id),last_seen TEXT NOT NULL,PRIMARY KEY(user_id,goods_id));
CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_a INTEGER NOT NULL REFERENCES users(id),user_b INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(user_a,user_b),CHECK(user_a<user_b));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,conversation_id INTEGER NOT NULL REFERENCES conversations(id),sender_id INTEGER NOT NULL REFERENCES users(id),receiver_id INTEGER NOT NULL REFERENCES users(id),message_type TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL,read_at TEXT,recalled_at TEXT);
CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id,id DESC);
CREATE INDEX IF NOT EXISTS messages_unread ON messages(receiver_id,read_at,conversation_id);
CREATE TABLE IF NOT EXISTS credit_events(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),opponent_id INTEGER NOT NULL REFERENCES users(id),trade_type TEXT NOT NULL,trade_id INTEGER NOT NULL REFERENCES records(id),kind TEXT NOT NULL,state TEXT NOT NULL,weight REAL NOT NULL DEFAULT 1,completed_at TEXT NOT NULL,mature_at TEXT NOT NULL,month TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,trade_type,trade_id,kind));
CREATE INDEX IF NOT EXISTS credit_ready ON credit_events(state,mature_at);
CREATE TABLE IF NOT EXISTS pair_rewards(user_id INTEGER NOT NULL,opponent_id INTEGER NOT NULL,month TEXT NOT NULL,event_id INTEGER NOT NULL UNIQUE REFERENCES credit_events(id),PRIMARY KEY(user_id,opponent_id,month));
CREATE TABLE IF NOT EXISTS media_grants(file_id TEXT NOT NULL,user_id INTEGER NOT NULL REFERENCES users(id),PRIMARY KEY(file_id,user_id));
CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(document_id UNINDEXED,chunk_no UNINDEXED,text,tokens);
CREATE TABLE IF NOT EXISTS knowledge_vectors(document_id INTEGER NOT NULL REFERENCES records(id),chunk_no INTEGER NOT NULL,model TEXT NOT NULL,vector TEXT NOT NULL,PRIMARY KEY(document_id,chunk_no));

CREATE TABLE IF NOT EXISTS record_stats(record_id INTEGER PRIMARY KEY REFERENCES records(id),views INTEGER NOT NULL DEFAULT 0);

CREATE UNIQUE INDEX IF NOT EXISTS support_create_once ON records(owner_id,json_extract(body,'$.clientRequestId')) WHERE kind='support' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS knowledge_chunks(document_id INTEGER NOT NULL REFERENCES records(id),chunk_no INTEGER NOT NULL,text TEXT NOT NULL,page_number INTEGER,PRIMARY KEY(document_id,chunk_no));

CREATE TABLE IF NOT EXISTS auth_email_codes(id TEXT PRIMARY KEY,email TEXT NOT NULL,purpose TEXT NOT NULL,code_hash TEXT NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS auth_email_lookup ON auth_email_codes(email,purpose,created_at DESC);

-- Read paths (migrations/0001_read_paths.sql)
CREATE INDEX IF NOT EXISTS record_feed ON records(kind,deleted_at,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS record_trade_ref ON records(CAST(json_extract(body,'$.tradeId') AS INTEGER),kind) WHERE deleted_at IS NULL AND CAST(json_extract(body,'$.tradeId') AS INTEGER) IS NOT NULL;
CREATE INDEX IF NOT EXISTS goods_by_category ON records(CAST(json_extract(body,'$.categoryId') AS INTEGER),state,created_at DESC,id DESC) WHERE kind='goods' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS support_thread ON records(CAST(json_extract(body,'$.supportId') AS INTEGER),id) WHERE kind='supportMessage' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS credit_by_trade ON credit_events(trade_id,kind,state);
CREATE INDEX IF NOT EXISTS relations_by_target ON relations(kind,target_id,user_id);
CREATE INDEX IF NOT EXISTS user_signup ON users(created_at);
