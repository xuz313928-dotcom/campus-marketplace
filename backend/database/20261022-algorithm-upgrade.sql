-- MySQL additive migration; no business rows are removed or rewritten.
CREATE TABLE IF NOT EXISTS t_risk_assessment (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 goods_id BIGINT NOT NULL, seller_id BIGINT NOT NULL, requester_id BIGINT NOT NULL,
 observed_at DATETIME(6) NOT NULL, features_json LONGTEXT NOT NULL, result_json LONGTEXT NOT NULL,
 review_label INT NULL, reviewer_id BIGINT NULL, review_reason VARCHAR(500) NULL, reviewed_at DATETIME(6) NULL,
 INDEX idx_risk_observed(observed_at), INDEX idx_risk_goods(goods_id)
);
CREATE TABLE IF NOT EXISTS t_risk_model (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, trained_at DATETIME(6) NOT NULL,
 model_json LONGTEXT NOT NULL, report_json LONGTEXT NOT NULL
);
SET @campus_algorithm_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_credit_event ADD COLUMN counterparty_id BIGINT NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_credit_event' AND column_name='counterparty_id');
PREPARE campus_algorithm_stmt FROM @campus_algorithm_sql;
EXECUTE campus_algorithm_stmt;
DEALLOCATE PREPARE campus_algorithm_stmt;
SET @campus_algorithm_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_credit_event ADD COLUMN trade_completed_at DATETIME(6) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_credit_event' AND column_name='trade_completed_at');
PREPARE campus_algorithm_stmt FROM @campus_algorithm_sql;
EXECUTE campus_algorithm_stmt;
DEALLOCATE PREPARE campus_algorithm_stmt;
SET @campus_algorithm_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_credit_event ADD COLUMN effective_at DATETIME(6) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_credit_event' AND column_name='effective_at');
PREPARE campus_algorithm_stmt FROM @campus_algorithm_sql;
EXECUTE campus_algorithm_stmt;
DEALLOCATE PREPARE campus_algorithm_stmt;
