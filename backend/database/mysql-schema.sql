-- MySQL dump 10.13  Distrib 9.4.0, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: campus_marketplace
-- ------------------------------------------------------
-- Server version	9.4.0

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `login_devices`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `login_devices` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `browser` varchar(100) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `device_name` varchar(200) NOT NULL,
  `device_type` varchar(20) NOT NULL,
  `ip` varchar(50) DEFAULT NULL,
  `is_current` bit(1) NOT NULL,
  `last_active_at` datetime(6) NOT NULL,
  `location` varchar(200) DEFAULT NULL,
  `os` varchar(100) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `user_agent` varchar(500) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_login_device_user_id` (`user_id`),
  KEY `idx_login_device_last_active_at` (`last_active_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `message_search_history`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `message_search_history` (
  `id` varchar(36) NOT NULL,
  `dispute_id` bigint NOT NULL,
  `filters` json DEFAULT NULL,
  `keyword` varchar(200) NOT NULL,
  `result_count` int NOT NULL,
  `searched_at` datetime(6) NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `message_search_statistics`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `message_search_statistics` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `dispute_id` bigint NOT NULL,
  `popular_keywords` text,
  `search_date` date NOT NULL,
  `successful_searches` int NOT NULL,
  `total_searches` int NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UKejqpiqwswubnswi034vud3h7c` (`user_id`,`dispute_id`,`search_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_api_performance_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_api_performance_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `api_path` varchar(200) NOT NULL,
  `http_method` varchar(10) NOT NULL,
  `ip_address` varchar(50) DEFAULT NULL,
  `response_time` int NOT NULL,
  `status_code` int NOT NULL,
  `user_id` bigint DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_appeal`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_appeal` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `appeal_type` enum('OTHER','SYSTEM_ERROR','UNJUST_BAN','UNJUST_DELETE','UNJUST_MUTE','UNJUST_OFFLINE','VIOLATION_REPORT') NOT NULL,
  `attachments` text,
  `deadline` datetime(6) NOT NULL,
  `reason` text NOT NULL,
  `result_details` text,
  `review_comment` text,
  `reviewed_at` datetime(6) DEFAULT NULL,
  `reviewer_id` bigint DEFAULT NULL,
  `reviewer_name` varchar(50) DEFAULT NULL,
  `status` enum('APPROVED','CANCELLED','EXPIRED','PENDING','REJECTED','REVIEWING') NOT NULL,
  `target_id` bigint NOT NULL,
  `target_type` enum('DISPUTE_DECISION','GOODS_DELETE','GOODS_OFFLINE','ORDER_CANCEL','POST_DELETE','REPLY_DELETE','REPORT_REJECT','USER_BAN','USER_MUTE') NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_appeal_user` (`user_id`),
  KEY `idx_appeal_target` (`target_type`,`target_id`),
  KEY `idx_appeal_status` (`status`),
  KEY `idx_appeal_created_at` (`created_at`),
  KEY `idx_appeal_deadline` (`deadline`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_appeal_material`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_appeal_material` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `appeal_id` varchar(255) NOT NULL,
  `description` varchar(500) DEFAULT NULL,
  `file_hash` varchar(64) DEFAULT NULL,
  `file_name` varchar(255) NOT NULL,
  `file_path` varchar(500) NOT NULL,
  `file_size` bigint NOT NULL,
  `file_type` varchar(50) NOT NULL,
  `is_primary` bit(1) DEFAULT NULL,
  `mime_type` varchar(100) NOT NULL,
  `status` enum('APPROVED','REJECTED','REVIEWING','UPLOADED','WITHDRAWN') NOT NULL,
  `thumbnail_path` varchar(500) DEFAULT NULL,
  `uploaded_at` datetime(6) NOT NULL,
  `uploaded_by` bigint NOT NULL,
  `uploaded_by_name` varchar(50) NOT NULL,
  `virus_scan_result` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_appeal_material_appeal_id` (`appeal_id`),
  KEY `idx_appeal_material_file_type` (`file_type`),
  KEY `idx_appeal_material_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_audit_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_audit_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `action_type` enum('APPEAL_APPROVE','APPEAL_CANCEL','APPEAL_REJECT','COMPLIANCE_CHECK','DELETE','DISPUTE_CLOSE','DISPUTE_CREATE','DISPUTE_UPDATE','GOODS_APPROVE','GOODS_CREATE','GOODS_DELETE','NOTIFICATION_FAIL','ORDER_CANCEL','ORDER_CREATE','ORDER_PAY','POST_APPROVE','POST_CREATE','POST_DELETE','REPLY_CREATE','REPLY_DELETE','REPORT_CREATE','REPORT_HANDLE','UPDATE','USER_APPEAL','USER_BAN','USER_LOGIN','USER_REGISTER','USER_UNBAN') NOT NULL,
  `details` text,
  `entity_id` bigint DEFAULT NULL,
  `entity_name` varchar(50) NOT NULL,
  `entity_type` enum('APPEAL','BATCH_OPERATION','DISPUTE','GOODS','ORDER','PERMISSION','POST','REPLY','REPORT','ROLE','SYSTEM_SETTING','USER') NOT NULL,
  `ip_address` varchar(50) DEFAULT NULL,
  `is_reversible` bit(1) DEFAULT NULL,
  `new_value` text,
  `old_value` text,
  `operator_id` bigint DEFAULT NULL,
  `operator_name` varchar(50) DEFAULT NULL,
  `result` varchar(20) DEFAULT NULL,
  `revert_count` int DEFAULT NULL,
  `revert_deadline` datetime(6) DEFAULT NULL,
  `reverted_at` datetime(6) DEFAULT NULL,
  `reverted_by_log_id` bigint DEFAULT NULL,
  `target_id` bigint DEFAULT NULL,
  `target_ids` text,
  `target_type` varchar(50) DEFAULT NULL,
  `user_agent` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_audit_operator` (`operator_id`),
  KEY `idx_audit_action` (`action_type`),
  KEY `idx_audit_target` (`target_type`,`target_id`),
  KEY `idx_audit_created_at` (`created_at`),
  KEY `idx_audit_entity` (`entity_type`,`entity_id`),
  KEY `idx_audit_reversible` (`is_reversible`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_ban_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_ban_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `admin_id` bigint NOT NULL,
  `days` int NOT NULL,
  `is_unbanned` bit(1) NOT NULL,
  `reason` varchar(500) NOT NULL,
  `unban_time` datetime(6) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ban_user` (`user_id`),
  KEY `idx_ban_admin` (`admin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_banner`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_banner` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `click_count` int NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `end_time` datetime(6) DEFAULT NULL,
  `image_url` varchar(500) NOT NULL,
  `link_url` varchar(500) DEFAULT NULL,
  `sort_order` int NOT NULL,
  `start_time` datetime(6) DEFAULT NULL,
  `status` enum('DISABLED','ENABLED') NOT NULL,
  `title` varchar(100) NOT NULL,
  `view_count` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_banner_status` (`status`),
  KEY `idx_banner_sort_order` (`sort_order`),
  KEY `idx_banner_start_time` (`start_time`),
  KEY `idx_banner_end_time` (`end_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_batch_task`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_batch_task` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `batch_type` enum('GOODS_BATCH','INVENTORY_BATCH','NOTIFICATION_BATCH','PRICE_BATCH') NOT NULL,
  `end_time` datetime(6) DEFAULT NULL,
  `error_count` int NOT NULL,
  `error_summary` varchar(1000) DEFAULT NULL,
  `estimated_duration` int DEFAULT NULL,
  `progress_percentage` double DEFAULT NULL,
  `request_data` text,
  `result_data` text,
  `start_time` datetime(6) DEFAULT NULL,
  `status` enum('CANCELLED','FAILED','PARTIAL_SUCCESS','PENDING','PROCESSING','SUCCESS') NOT NULL,
  `success_count` int NOT NULL,
  `task_code` varchar(50) NOT NULL,
  `total_count` int NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_task_code` (`task_code`),
  KEY `idx_batch_task_user_id` (`user_id`),
  KEY `idx_batch_task_status` (`status`),
  KEY `idx_batch_task_type` (`batch_type`),
  KEY `idx_batch_task_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_batch_task_item`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_batch_task_item` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `batch_task_id` bigint NOT NULL,
  `error_message` varchar(500) DEFAULT NULL,
  `input_data` text,
  `output_data` text,
  `processing_time` int DEFAULT NULL,
  `retry_count` int NOT NULL,
  `shard_key` varchar(50) DEFAULT NULL,
  `status` enum('FAILED','PENDING','PROCESSING','SKIPPED','SUCCESS') NOT NULL,
  `target_id` bigint NOT NULL,
  `target_type` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_batch_task_item_task_id` (`batch_task_id`),
  KEY `idx_batch_task_item_status` (`status`),
  KEY `idx_batch_task_item_shard` (`shard_key`),
  KEY `idx_batch_task_item_target` (`target_type`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_blacklist`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_blacklist` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `blocked_user_id` bigint NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `reason` varchar(500) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UKsaik935xye0hlt21mfl5bokkx` (`user_id`,`blocked_user_id`),
  KEY `idx_blacklist_user` (`user_id`),
  KEY `idx_blacklist_blocked_user` (`blocked_user_id`),
  CONSTRAINT `FKb5er6irrujr69vmutsv68q1ik` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKnyb07vheeuv3lij5q1lv0c9bt` FOREIGN KEY (`blocked_user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_campus`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_campus` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `code` varchar(50) NOT NULL,
  `name` varchar(100) NOT NULL,
  `status` enum('ACTIVE','INACTIVE') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_campus_code` (`code`),
  KEY `idx_campus_status` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_category`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_category` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `name` varchar(50) NOT NULL,
  `parent_id` bigint DEFAULT NULL,
  `sort_order` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_compliance_audit_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_compliance_audit_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `action` enum('BLOCK','PASS','REVIEW') NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `hit_words` varchar(500) DEFAULT NULL,
  `operator_id` bigint DEFAULT NULL,
  `operator_name` varchar(50) DEFAULT NULL,
  `scene` varchar(50) DEFAULT NULL,
  `snippet` text,
  `target_id` bigint DEFAULT NULL,
  `target_type` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_compliance_audit_target` (`target_type`,`target_id`),
  KEY `idx_compliance_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_compliance_whitelist`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_compliance_whitelist` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `target_id` bigint NOT NULL,
  `type` varchar(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_comp_white` (`type`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_conversation`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_conversation` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `last_message_id` bigint DEFAULT NULL,
  `last_message_time` datetime(6) DEFAULT NULL,
  `user1_id` bigint NOT NULL,
  `user2_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UKapqej5bd6ybsgheqlkqqolc5a` (`user1_id`,`user2_id`),
  KEY `idx_conversation_user1` (`user1_id`),
  KEY `idx_conversation_user2` (`user2_id`),
  KEY `idx_conversation_last_time` (`last_message_time`),
  CONSTRAINT `FK6pr7fc5xkpqxk864oxcv2h1d9` FOREIGN KEY (`user1_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKlfnv4bfcktfr9p56pj52bgn33` FOREIGN KEY (`user2_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_coupon`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_coupon` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `code` varchar(50) NOT NULL,
  `description` text,
  `discount_amount` decimal(10,2) DEFAULT NULL,
  `discount_rate` decimal(3,2) DEFAULT NULL,
  `end_time` datetime(6) NOT NULL,
  `is_active` bit(1) NOT NULL,
  `limit_per_user` int DEFAULT NULL,
  `min_amount` decimal(10,2) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `received_count` int NOT NULL,
  `start_time` datetime(6) NOT NULL,
  `total_count` int NOT NULL,
  `type` enum('FIXED','FREE_SHIPPING','PERCENT') NOT NULL,
  `used_count` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_coupon_code` (`code`),
  KEY `idx_coupon_type` (`type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_coupon_user_relation`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_coupon_user_relation` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `coupon_id` bigint NOT NULL,
  `expire_time` datetime(6) NOT NULL,
  `order_id` bigint DEFAULT NULL,
  `receive_time` datetime(6) NOT NULL,
  `status` enum('AVAILABLE','EXPIRED','USED') NOT NULL,
  `use_time` datetime(6) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_relation_user` (`user_id`),
  KEY `idx_relation_coupon` (`coupon_id`),
  KEY `idx_relation_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_credit_account`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_credit_account` (
  `user_id` bigint NOT NULL,
  `fulfillment_points` int NOT NULL,
  `penalty_points` int NOT NULL,
  `score` int NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_credit_event`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_credit_event` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `actual_delta` int NOT NULL,
  `case_id` bigint DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `event_type` varchar(24) NOT NULL,
  `idempotency_key` varchar(80) NOT NULL,
  `order_id` bigint DEFAULT NULL,
  `reason` varchar(200) NOT NULL,
  `related_event_id` bigint DEFAULT NULL,
  `reversed` bit(1) NOT NULL,
  `reverses_event_id` bigint DEFAULT NULL,
  `rule_delta` int NOT NULL,
  `rule_version` varchar(32) NOT NULL,
  `score_after` int NOT NULL,
  `score_before` int NOT NULL,
  `source_type` varchar(16) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_credit_event_user` (`user_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_credit_settlement`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_credit_settlement` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `buyer_id` bigint NOT NULL,
  `completed_at` datetime(6) NOT NULL,
  `eligible_at` datetime(6) NOT NULL,
  `seller_id` bigint NOT NULL,
  `settled_at` datetime(6) DEFAULT NULL,
  `source_id` bigint NOT NULL,
  `source_type` varchar(16) NOT NULL,
  `status` varchar(24) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_credit_source` (`source_type`,`source_id`),
  KEY `idx_credit_due` (`status`,`eligible_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_data_backup`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_data_backup` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `backup_data` text,
  `backup_size` bigint DEFAULT NULL,
  `backup_version` int NOT NULL,
  `checksum` varchar(64) DEFAULT NULL,
  `description` varchar(500) DEFAULT NULL,
  `entity_id` bigint NOT NULL,
  `entity_type` varchar(50) NOT NULL,
  `expire_at` datetime(6) NOT NULL,
  `is_active` bit(1) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_entity_version` (`entity_type`,`entity_id`,`backup_version`),
  KEY `idx_data_backup_entity` (`entity_type`,`entity_id`),
  KEY `idx_data_backup_expire` (`expire_at`),
  KEY `idx_data_backup_active` (`is_active`),
  KEY `idx_data_backup_version` (`entity_type`,`entity_id`,`backup_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_dispute`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_dispute` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `arbitration_deadline` datetime(6) DEFAULT NULL,
  `arbitration_result` enum('FULL_REFUND','NEED_MORE_EVIDENCE','PARTIAL_REFUND','REJECT') DEFAULT NULL,
  `arbitrator_id` bigint DEFAULT NULL,
  `close_reason` text,
  `closed_at` datetime(6) DEFAULT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `description` text NOT NULL,
  `dispute_code` varchar(50) NOT NULL,
  `dispute_type` enum('FALSE_ADVERTISING','GOODS_MISMATCH','LOGISTICS_DELAY','OTHER','QUALITY_ISSUE') NOT NULL,
  `initiator_id` bigint NOT NULL,
  `initiator_role` enum('BUYER','SELLER') NOT NULL,
  `negotiation_deadline` datetime(6) DEFAULT NULL,
  `order_id` bigint NOT NULL,
  `penalty_event_id` bigint DEFAULT NULL,
  `penalty_overturned` bit(1) DEFAULT NULL,
  `respondent_id` bigint NOT NULL,
  `status` enum('ARBITRATING','CLOSED','COMPLETED','NEGOTIATING','PENDING_ARBITRATION','SUBMITTED') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_dispute_code` (`dispute_code`),
  KEY `idx_dispute_order` (`order_id`),
  KEY `idx_dispute_initiator` (`initiator_id`),
  KEY `idx_dispute_respondent` (`respondent_id`),
  KEY `idx_dispute_status` (`status`),
  KEY `idx_dispute_arbitrator` (`arbitrator_id`),
  KEY `idx_dispute_created_at` (`created_at`),
  CONSTRAINT `FKei56nw76i4v054oeb2o1snrwe` FOREIGN KEY (`respondent_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKq9mtinsy723ccjmltaygy6c4i` FOREIGN KEY (`arbitrator_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKquufbdut7l6uadvffq4patvgw` FOREIGN KEY (`order_id`) REFERENCES `t_order` (`id`),
  CONSTRAINT `FKsoalxqrw5yotrjtlhfsnwsy5m` FOREIGN KEY (`initiator_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_dispute_arbitration`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_dispute_arbitration` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `arbitrated_at` datetime(6) NOT NULL,
  `arbitrator_id` bigint NOT NULL,
  `buyer_evidence_analysis` text,
  `dispute_id` bigint NOT NULL,
  `executed` bit(1) NOT NULL,
  `executed_at` datetime(6) DEFAULT NULL,
  `execution_note` text,
  `reason` text NOT NULL,
  `refund_amount` decimal(10,2) DEFAULT NULL,
  `result` enum('FULL_REFUND','NEED_MORE_EVIDENCE','PARTIAL_REFUND','REJECT') NOT NULL,
  `seller_evidence_analysis` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_arbitration_dispute` (`dispute_id`),
  KEY `idx_arbitration_arbitrator` (`arbitrator_id`),
  KEY `idx_arbitration_result` (`result`),
  KEY `idx_arbitration_time` (`arbitrated_at`),
  CONSTRAINT `FK4jupop00hhfaq8492bmcqggca` FOREIGN KEY (`dispute_id`) REFERENCES `t_dispute` (`id`),
  CONSTRAINT `FKobkwctnitcrckqcr1js9235k1` FOREIGN KEY (`arbitrator_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_dispute_evidence`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_dispute_evidence` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` text,
  `dispute_id` bigint NOT NULL,
  `evaluated_by` bigint DEFAULT NULL,
  `evidence_type` enum('CHAT_RECORD','IMAGE','VIDEO') NOT NULL,
  `file_name` varchar(200) NOT NULL,
  `file_size` bigint NOT NULL,
  `file_url` varchar(500) NOT NULL,
  `uploader_id` bigint NOT NULL,
  `uploader_role` enum('BUYER','SELLER') NOT NULL,
  `validity` enum('DOUBTFUL','INVALID','VALID') DEFAULT NULL,
  `validity_reason` text,
  PRIMARY KEY (`id`),
  KEY `idx_evidence_dispute` (`dispute_id`),
  KEY `idx_evidence_uploader` (`uploader_id`),
  KEY `idx_evidence_type` (`evidence_type`),
  KEY `idx_evidence_validity` (`validity`),
  KEY `idx_evidence_created_at` (`created_at`),
  CONSTRAINT `FK56su9vo15f89qopl86tla36fw` FOREIGN KEY (`uploader_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKf7dp35jhdm71frnrl07j6qlif` FOREIGN KEY (`dispute_id`) REFERENCES `t_dispute` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_dispute_negotiation`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_dispute_negotiation` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `content` text NOT NULL,
  `dispute_id` bigint NOT NULL,
  `message_type` enum('PROPOSAL','TEXT') NOT NULL,
  `proposal_status` enum('ACCEPTED','PENDING','REJECTED') DEFAULT NULL,
  `proposed_refund_amount` decimal(10,2) DEFAULT NULL,
  `responded_at` datetime(6) DEFAULT NULL,
  `responded_by` bigint DEFAULT NULL,
  `response_note` text,
  `sender_id` bigint NOT NULL,
  `sender_role` enum('BUYER','SELLER') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_negotiation_dispute` (`dispute_id`),
  KEY `idx_negotiation_sender` (`sender_id`),
  KEY `idx_negotiation_type` (`message_type`),
  KEY `idx_negotiation_status` (`proposal_status`),
  KEY `idx_negotiation_created_at` (`created_at`),
  CONSTRAINT `FK9ekdjbftrm2sop4lvy4e9bu0a` FOREIGN KEY (`sender_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKfb2exofk8jlh07ohhidy63hxt` FOREIGN KEY (`dispute_id`) REFERENCES `t_dispute` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_error_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_error_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `error_message` text NOT NULL,
  `error_type` varchar(255) NOT NULL,
  `ip_address` varchar(50) DEFAULT NULL,
  `request_method` varchar(10) DEFAULT NULL,
  `request_url` varchar(500) DEFAULT NULL,
  `resolved` bit(1) DEFAULT NULL,
  `resolved_at` datetime(6) DEFAULT NULL,
  `resolved_by` bigint DEFAULT NULL,
  `severity` enum('CRITICAL','HIGH','LOW','MEDIUM') NOT NULL,
  `stack_trace` text,
  `user_agent` varchar(500) DEFAULT NULL,
  `user_id` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_error_severity` (`severity`),
  KEY `idx_error_type` (`error_type`),
  KEY `idx_error_resolved` (`resolved`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_event`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_event` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `campus_id` bigint DEFAULT NULL,
  `cover_image` varchar(500) DEFAULT NULL,
  `current_participants` int DEFAULT NULL,
  `description` text,
  `end_time` datetime(6) NOT NULL,
  `location` varchar(200) DEFAULT NULL,
  `max_participants` int DEFAULT NULL,
  `organizer_id` bigint NOT NULL,
  `start_time` datetime(6) NOT NULL,
  `status` enum('CANCELLED','ENDED','ONGOING','UPCOMING') NOT NULL,
  `title` varchar(200) NOT NULL,
  `view_count` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_event_status` (`status`),
  KEY `idx_event_start_time` (`start_time`),
  KEY `idx_event_campus_id` (`campus_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_event_registration`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_event_registration` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `checked_in` bit(1) DEFAULT NULL,
  `event_id` bigint NOT NULL,
  `note` varchar(500) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_registration_event_user` (`event_id`,`user_id`),
  KEY `idx_registration_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_export_job`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_export_job` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `campus_id` bigint DEFAULT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) DEFAULT NULL,
  `download_token` varchar(64) DEFAULT NULL,
  `error` text,
  `expire_at` datetime(6) DEFAULT NULL,
  `file_path` varchar(255) DEFAULT NULL,
  `file_size` bigint DEFAULT NULL,
  `params_json` text,
  `requested_by` varchar(255) DEFAULT NULL,
  `started_at` datetime(6) DEFAULT NULL,
  `status` varchar(20) NOT NULL,
  `type` varchar(32) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_export_status_time` (`status`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_favorite`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_favorite` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `goods_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UKom2voyih6ksr9ayhrc0t6demx` (`user_id`,`goods_id`),
  KEY `idx_favorite_user` (`user_id`),
  KEY `idx_favorite_goods` (`goods_id`),
  CONSTRAINT `FKd5yxnt8yfkynumuy2vqj7mhx2` FOREIGN KEY (`goods_id`) REFERENCES `t_goods` (`id`),
  CONSTRAINT `FKq85i466s6migef0onv1i11clb` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_feature_flag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_feature_flag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `enabled` bit(1) NOT NULL,
  `feature_key` varchar(128) NOT NULL,
  `rules_json` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_feature_key` (`feature_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_goods`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_goods` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `campus_id` bigint DEFAULT NULL,
  `category_id` bigint NOT NULL,
  `condition` varchar(50) DEFAULT NULL,
  `delivery_method` varchar(100) DEFAULT NULL,
  `description` text NOT NULL,
  `extra_attrs` json DEFAULT NULL,
  `favorite_count` int NOT NULL,
  `images` json DEFAULT NULL,
  `original_price` decimal(10,2) DEFAULT NULL,
  `price` decimal(10,2) NOT NULL,
  `seller_id` bigint NOT NULL,
  `sold_count` int DEFAULT NULL,
  `status` enum('APPROVED','LOCKED','OFFLINE','PENDING','REJECTED','SOLD') NOT NULL,
  `stock` int DEFAULT NULL,
  `title` varchar(100) NOT NULL,
  `view_count` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_goods_seller` (`seller_id`),
  KEY `idx_goods_status` (`status`),
  KEY `idx_goods_category` (`category_id`),
  KEY `idx_goods_created_at` (`created_at`),
  KEY `idx_goods_campus` (`campus_id`),
  KEY `idx_goods_price` (`price`),
  CONSTRAINT `FKg4aoxxnieg17gccs2n6bemabm` FOREIGN KEY (`seller_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKhg364lh0ivws5x23crhwlwfvs` FOREIGN KEY (`category_id`) REFERENCES `t_category` (`id`),
  CONSTRAINT `FKoqv37oemw68ja38r6767pv7js` FOREIGN KEY (`campus_id`) REFERENCES `t_campus` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=33 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_goods_tag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_goods_tag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `goods_id` bigint NOT NULL,
  `tag_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_goods_tag` (`goods_id`,`tag_id`),
  KEY `idx_goods_tag_goods` (`goods_id`),
  KEY `idx_goods_tag_tag` (`tag_id`),
  CONSTRAINT `FK2d50khp259xe4ee9rbt4oalqy` FOREIGN KEY (`tag_id`) REFERENCES `t_tag` (`id`),
  CONSTRAINT `FKqgj7orukp04a21h171jv7s961` FOREIGN KEY (`goods_id`) REFERENCES `t_goods` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=89 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_health_check_record`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_health_check_record` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `check_type` varchar(30) NOT NULL,
  `checked_at` datetime(6) NOT NULL,
  `details` json DEFAULT NULL,
  `error_message` text,
  `response_time` bigint NOT NULL,
  `service_name` varchar(50) NOT NULL,
  `status` enum('DEGRADED','HEALTHY','UNHEALTHY') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_health_checked_at` (`checked_at` DESC),
  KEY `idx_health_status` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_logistics`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_logistics` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `actual_delivery_time` datetime(6) DEFAULT NULL,
  `current_location` varchar(200) DEFAULT NULL,
  `estimated_delivery_time` datetime(6) DEFAULT NULL,
  `is_overtime` bit(1) DEFAULT NULL,
  `last_sync_time` datetime(6) DEFAULT NULL,
  `logistics_company` enum('DEBANG','EMS','JINGDONG','SHENTONG','SHUNFENG','YUANTONG','YUNDA','ZHONGTONG') NOT NULL,
  `order_id` bigint NOT NULL,
  `status` enum('DELIVERED','DELIVERING','IN_TRANSIT','LOST','PENDING','PICKED_UP','REJECTED') NOT NULL,
  `sync_count` int DEFAULT NULL,
  `track_records` json DEFAULT NULL,
  `tracking_number` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_logistics_order` (`order_id`),
  KEY `idx_logistics_tracking` (`tracking_number`),
  KEY `idx_logistics_status_time` (`status`,`last_sync_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_marketing_campaign`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_marketing_campaign` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `campaign_name` varchar(100) NOT NULL,
  `campaign_type` varchar(20) NOT NULL,
  `created_by` bigint DEFAULT NULL,
  `discount_config` json DEFAULT NULL,
  `end_time` datetime(6) NOT NULL,
  `goods_ids` json DEFAULT NULL,
  `merchant_id` bigint NOT NULL,
  `participation_count` int DEFAULT NULL,
  `sales_amount` decimal(10,2) DEFAULT NULL,
  `start_time` datetime(6) NOT NULL,
  `status` varchar(20) NOT NULL,
  `stock_limit` int DEFAULT NULL,
  `stock_remaining` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_campaign_merchant` (`merchant_id`,`status`),
  KEY `idx_campaign_time` (`start_time`,`end_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_meetup_case`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_meetup_case` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `accused_id` bigint DEFAULT NULL,
  `appeal_note` varchar(500) DEFAULT NULL,
  `appeal_reason` varchar(500) DEFAULT NULL,
  `appeal_reviewer_id` bigint DEFAULT NULL,
  `appeal_status` varchar(24) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `decider_id` bigint DEFAULT NULL,
  `decision` varchar(24) DEFAULT NULL,
  `decision_reason` varchar(500) DEFAULT NULL,
  `description` varchar(1000) NOT NULL,
  `penalty_event_id` bigint DEFAULT NULL,
  `penalty_type` varchar(24) DEFAULT NULL,
  `reporter_id` bigint NOT NULL,
  `reservation_id` bigint NOT NULL,
  `status` varchar(24) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_meetup_case_status` (`status`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_meetup_event`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_meetup_event` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `actor_id` bigint DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `note` varchar(200) NOT NULL,
  `reservation_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_meetup_event_order` (`reservation_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_meetup_evidence`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_meetup_evidence` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `case_id` bigint NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `review_reason` varchar(1000) DEFAULT NULL,
  `reviewed_at` datetime(6) DEFAULT NULL,
  `reviewer_id` bigint DEFAULT NULL,
  `uploader_id` bigint NOT NULL,
  `url` varchar(1000) NOT NULL,
  `validity` varchar(24) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_meetup_evidence_case` (`case_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_meetup_reservation`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_meetup_reservation` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `active_goods_id` bigint DEFAULT NULL,
  `buyer_confirmed` bit(1) NOT NULL,
  `buyer_id` bigint NOT NULL,
  `cancel_reason` varchar(200) DEFAULT NULL,
  `cancel_requester_id` bigint DEFAULT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `expire_at` datetime(6) DEFAULT NULL,
  `goods_id` bigint NOT NULL,
  `meetup_place` varchar(80) NOT NULL,
  `meetup_time` datetime(6) NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `seller_confirmed` bit(1) NOT NULL,
  `seller_id` bigint NOT NULL,
  `status` varchar(32) NOT NULL,
  `title` varchar(100) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_d7u6f8qi5dqnnmrrio2d55fem` (`active_goods_id`),
  KEY `idx_meetup_buyer` (`buyer_id`,`status`),
  KEY `idx_meetup_seller` (`seller_id`,`status`),
  KEY `idx_meetup_goods` (`goods_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_meetup_review`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_meetup_review` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `content` varchar(500) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `hidden_text` bit(1) NOT NULL,
  `reservation_id` bigint NOT NULL,
  `reviewee_id` bigint NOT NULL,
  `reviewer_id` bigint NOT NULL,
  `reviewer_role` varchar(16) NOT NULL,
  `stars` int NOT NULL,
  `tags` varchar(200) DEFAULT NULL,
  `voided` bit(1) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_meetup_review` (`reservation_id`,`reviewer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_merchant_dashboard`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_merchant_dashboard` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `conversion_rate` decimal(5,2) DEFAULT NULL,
  `merchant_id` bigint NOT NULL,
  `new_visitor_count` int DEFAULT NULL,
  `order_count` int DEFAULT NULL,
  `page_view_count` int DEFAULT NULL,
  `sales_amount` decimal(10,2) DEFAULT NULL,
  `stat_date` date NOT NULL,
  `top_selling_goods` json DEFAULT NULL,
  `visitor_count` int DEFAULT NULL,
  `visitor_sources` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_dashboard_merchant_date` (`merchant_id`,`stat_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_message`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_message` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `content` text NOT NULL,
  `conversation_id` bigint NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `is_recalled` bit(1) NOT NULL,
  `message_type` enum('GOODS_CARD','IMAGE','SYSTEM','TEXT') NOT NULL,
  `read_at` datetime(6) DEFAULT NULL,
  `receiver_id` bigint NOT NULL,
  `sender_id` bigint NOT NULL,
  `status` enum('READ','UNREAD') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_message_conversation` (`conversation_id`),
  KEY `idx_message_sender` (`sender_id`),
  KEY `idx_message_receiver` (`receiver_id`),
  KEY `idx_message_status` (`status`),
  KEY `idx_message_created_at` (`created_at`),
  CONSTRAINT `FK8k5gavqox27yc2ua5ig3etrcp` FOREIGN KEY (`sender_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKb95hvh8a5d7wspx0mc2v8q7cj` FOREIGN KEY (`receiver_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKea3drl40dbj0ym7jtjvj8ldul` FOREIGN KEY (`conversation_id`) REFERENCES `t_conversation` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_month_quota`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_month_quota` (
  `month_key` varchar(7) NOT NULL,
  `pair_key` varchar(80) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `order_id` bigint NOT NULL,
  `source_type` varchar(16) DEFAULT NULL,
  PRIMARY KEY (`month_key`,`pair_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_notification`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_notification` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `content` text NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `email_sent` bit(1) NOT NULL,
  `link` varchar(500) DEFAULT NULL,
  `read_at` datetime(6) DEFAULT NULL,
  `receiver_id` bigint NOT NULL,
  `related_id` bigint DEFAULT NULL,
  `related_type` varchar(50) DEFAULT NULL,
  `status` enum('DELETED','READ','UNREAD') NOT NULL,
  `title` varchar(200) NOT NULL,
  `type` enum('DISPUTE_CLOSED','DISPUTE_ESCALATED','DISPUTE_RESOLVED','DISPUTE_SUBMITTED','FOLLOW_SELLER_NEW_GOODS','GOODS_APPROVED','GOODS_REJECTED','GOODS_SOLD','MESSAGE_RECEIVED','ORDER_CANCELLED','ORDER_COMPLETED','ORDER_CREATED','ORDER_DELIVERED','ORDER_EXCEPTION','ORDER_PAID','ORDER_PENDING','ORDER_SHIPPED','POST_MENTIONED','POST_REPLIED','REVIEW_REPLIED','SUBSCRIPTION_MATCHED_GOODS','SYSTEM_ANNOUNCEMENT','USER_BANNED','USER_UNBANNED') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_receiver_status` (`receiver_id`,`status`),
  KEY `idx_receiver_type` (`receiver_id`,`type`),
  KEY `idx_notification_created_at` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_notification_preference`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_notification_preference` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `channel` enum('EMAIL','IN_APP','WEB_PUSH') NOT NULL,
  `enabled` bit(1) NOT NULL,
  `quiet_end` time(6) DEFAULT NULL,
  `quiet_start` time(6) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_channel` (`user_id`,`channel`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_notification_template`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_notification_template` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `channels` varchar(100) NOT NULL,
  `code` varchar(100) NOT NULL,
  `content_key` varchar(200) NOT NULL,
  `title_key` varchar(200) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tpl_code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_notification_unsubscribe`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_notification_unsubscribe` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `channel` enum('EMAIL','IN_APP','WEB_PUSH') NOT NULL,
  `template_code` varchar(100) NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_tpl_channel` (`user_id`,`template_code`,`channel`),
  KEY `idx_unsub_user` (`user_id`),
  KEY `idx_unsub_channel` (`channel`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_order`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_order` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `actual_amount` decimal(10,2) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `buyer_id` bigint NOT NULL,
  `buyer_note` varchar(500) DEFAULT NULL,
  `campus_id` bigint DEFAULT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `coupon_id` bigint DEFAULT NULL,
  `delivery_method` enum('EXPRESS','FACE_TO_FACE') DEFAULT NULL,
  `discount_amount` decimal(10,2) NOT NULL,
  `goods_id` bigint NOT NULL,
  `order_no` varchar(50) NOT NULL,
  `payment_method` varchar(20) DEFAULT NULL,
  `payment_time` datetime(6) DEFAULT NULL,
  `payment_transaction_id` varchar(100) DEFAULT NULL,
  `receipt_confirmed_at` datetime(6) DEFAULT NULL,
  `receiver_address` varchar(255) DEFAULT NULL,
  `receiver_name` varchar(50) DEFAULT NULL,
  `receiver_phone` varchar(20) DEFAULT NULL,
  `seller_id` bigint NOT NULL,
  `status` enum('CANCELLED','COMPLETED','DELIVERED','PAID','PENDING_PAYMENT','REFUNDED','REFUNDING','REVIEWED','SHIPPED') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_fjie9ovlyccw6819bahkq6b59` (`order_no`),
  KEY `idx_order_buyer` (`buyer_id`),
  KEY `idx_order_seller` (`seller_id`),
  KEY `idx_order_status` (`status`),
  KEY `idx_order_created_at` (`created_at`),
  KEY `idx_order_campus` (`campus_id`),
  KEY `FKmeplny9uqvlsvankecs5sv6va` (`goods_id`),
  CONSTRAINT `FK6ko39j5ra0t0pdd4yxmq3xoho` FOREIGN KEY (`campus_id`) REFERENCES `t_campus` (`id`),
  CONSTRAINT `FKk26ipfwqtjq9995jrn29murlt` FOREIGN KEY (`buyer_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKmeplny9uqvlsvankecs5sv6va` FOREIGN KEY (`goods_id`) REFERENCES `t_goods` (`id`),
  CONSTRAINT `FKrjcy2gvm700ukx1nt3y3v2r5o` FOREIGN KEY (`seller_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_payment_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_payment_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `channel` varchar(20) DEFAULT NULL,
  `order_no` varchar(50) NOT NULL,
  `payload` json DEFAULT NULL,
  `success` bit(1) DEFAULT NULL,
  `trade_no` varchar(64) DEFAULT NULL,
  `type` enum('PAY','REFUND') DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_payment_order_no` (`order_no`),
  KEY `idx_payment_trade_no` (`trade_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_permission`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_permission` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_sm6ir47566j150iradcgtsw9y` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=93 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_points_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_points_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `balance` int NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `points` int NOT NULL,
  `type` enum('COMPLETE_ORDER_BUYER','COMPLETE_ORDER_SELLER','CONSUME','DAILY_LOGIN','PUBLISH_GOODS','PUBLISH_POST','REGISTER') NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_points_user` (`user_id`),
  KEY `idx_points_type` (`type`),
  KEY `idx_points_created` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_post`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_post` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `author_id` bigint NOT NULL,
  `campus_id` bigint DEFAULT NULL,
  `collect_count` int NOT NULL,
  `content` text NOT NULL,
  `images` json DEFAULT NULL,
  `is_hot` bit(1) NOT NULL,
  `is_top` bit(1) NOT NULL,
  `like_count` int NOT NULL,
  `reply_count` int NOT NULL,
  `status` enum('APPROVED','LOCKED','OFFLINE','PENDING','REJECTED','SOLD') NOT NULL,
  `title` varchar(100) NOT NULL,
  `view_count` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_post_author` (`author_id`),
  KEY `idx_post_status` (`status`),
  KEY `idx_post_created_at` (`created_at`),
  KEY `idx_post_campus` (`campus_id`),
  CONSTRAINT `FKav7ycjopxr4tr198r9g919d5v` FOREIGN KEY (`campus_id`) REFERENCES `t_campus` (`id`),
  CONSTRAINT `FKhiebhl0u5emgafdi049p5kcli` FOREIGN KEY (`author_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_post_collect`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_post_collect` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `post_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_post_collect_unique` (`post_id`,`user_id`),
  KEY `idx_post_collect_post` (`post_id`),
  KEY `idx_post_collect_user` (`user_id`),
  CONSTRAINT `FK6u0h1a6yhs1hywjgjnnc5poch` FOREIGN KEY (`post_id`) REFERENCES `t_post` (`id`),
  CONSTRAINT `FKe6ai9hylml74fmtcuak42gh3m` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_post_like`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_post_like` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `post_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_post_like_unique` (`post_id`,`user_id`),
  KEY `idx_post_like_post` (`post_id`),
  KEY `idx_post_like_user` (`user_id`),
  CONSTRAINT `FK9dpbpv9awn0opgs4ai5ttoucd` FOREIGN KEY (`post_id`) REFERENCES `t_post` (`id`),
  CONSTRAINT `FKnrpsgguel41q43w6l4by4weos` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_post_tag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_post_tag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `post_id` bigint NOT NULL,
  `tag_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_post_tag` (`post_id`,`tag_id`),
  KEY `idx_post_tag_post` (`post_id`),
  KEY `idx_post_tag_tag` (`tag_id`),
  CONSTRAINT `FK4vaw7md8c3hsvdiei4aw8q75p` FOREIGN KEY (`post_id`) REFERENCES `t_post` (`id`),
  CONSTRAINT `FKk11r7hste8gtp0t3d60xct1mr` FOREIGN KEY (`tag_id`) REFERENCES `t_tag` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_privacy_request`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_privacy_request` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `reason` varchar(200) DEFAULT NULL,
  `result_path` varchar(255) DEFAULT NULL,
  `scheduled_at` datetime(6) DEFAULT NULL,
  `status` enum('CANCELLED','COMPLETED','PENDING','PROCESSING','REJECTED') NOT NULL,
  `request_type` enum('DELETE','EXPORT') NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_privacy_user` (`user_id`),
  KEY `idx_privacy_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_refund_request`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_refund_request` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `applicant_id` bigint NOT NULL,
  `channel` varchar(20) DEFAULT NULL,
  `dispute_id` bigint DEFAULT NULL,
  `evidence` json DEFAULT NULL,
  `last_error` varchar(255) DEFAULT NULL,
  `order_no` varchar(50) NOT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `refund_no` varchar(50) NOT NULL,
  `retry_count` int DEFAULT NULL,
  `status` enum('APPLIED','APPROVED','FAILED','PROCESSING','REFUNDED','REJECTED') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_refund_no` (`refund_no`),
  UNIQUE KEY `uk_refund_order_no` (`order_no`),
  KEY `idx_refund_status` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_reply`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_reply` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `author_id` bigint NOT NULL,
  `content` text NOT NULL,
  `like_count` int NOT NULL,
  `parent_id` bigint DEFAULT NULL,
  `post_id` bigint NOT NULL,
  `to_user_id` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_reply_post` (`post_id`),
  KEY `idx_reply_author` (`author_id`),
  KEY `idx_reply_parent` (`parent_id`),
  KEY `idx_reply_created_at` (`created_at`),
  KEY `FKrkocjhjv064h6le9xlbd696b1` (`to_user_id`),
  CONSTRAINT `FKax4v67ap6gkf3oxh750ql5ryi` FOREIGN KEY (`post_id`) REFERENCES `t_post` (`id`),
  CONSTRAINT `FKevo6xpnc7j4xlix4u22cnb2xu` FOREIGN KEY (`parent_id`) REFERENCES `t_reply` (`id`),
  CONSTRAINT `FKkkc11jqs8j27x0fjj6vqvi01m` FOREIGN KEY (`author_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKrkocjhjv064h6le9xlbd696b1` FOREIGN KEY (`to_user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_report`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_report` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `handle_result` varchar(500) DEFAULT NULL,
  `handler_id` bigint DEFAULT NULL,
  `reason` varchar(500) NOT NULL,
  `reporter_id` bigint NOT NULL,
  `status` enum('HANDLED','PENDING','REJECTED') NOT NULL,
  `target_id` bigint NOT NULL,
  `target_type` enum('GOODS','POST','REPLY','USER') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_report_reporter` (`reporter_id`),
  KEY `idx_report_target` (`target_type`,`target_id`),
  KEY `idx_report_status` (`status`),
  KEY `idx_report_created_at` (`created_at`),
  KEY `FKa5b99xdqvcouixxwdpwojw1nd` (`handler_id`),
  CONSTRAINT `FKa5b99xdqvcouixxwdpwojw1nd` FOREIGN KEY (`handler_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKkld11tooejkxicuyrf7hyhm4r` FOREIGN KEY (`reporter_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_resource`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_resource` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `category` varchar(100) DEFAULT NULL,
  `description` text,
  `download_count` int DEFAULT NULL,
  `file_size` bigint DEFAULT NULL,
  `file_url` varchar(500) DEFAULT NULL,
  `like_count` int DEFAULT NULL,
  `tags` varchar(500) DEFAULT NULL,
  `title` varchar(200) NOT NULL,
  `type` enum('AUDIO','CODE','DOCUMENT','LINK','OTHER','VIDEO') NOT NULL,
  `uploader_id` bigint NOT NULL,
  `view_count` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_resource_type` (`type`),
  KEY `idx_resource_category` (`category`),
  KEY `idx_resource_uploader` (`uploader_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_revert_request`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_revert_request` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `approval_comment` varchar(500) DEFAULT NULL,
  `approved_at` datetime(6) DEFAULT NULL,
  `approved_by` bigint DEFAULT NULL,
  `approved_by_name` varchar(50) DEFAULT NULL,
  `audit_log_id` bigint NOT NULL,
  `error_message` varchar(500) DEFAULT NULL,
  `executed_at` datetime(6) DEFAULT NULL,
  `reason` varchar(500) DEFAULT NULL,
  `requester_id` bigint NOT NULL,
  `requester_name` varchar(50) DEFAULT NULL,
  `revert_log_id` bigint DEFAULT NULL,
  `status` enum('APPROVED','CANCELLED','EXECUTED','FAILED','PENDING','REJECTED') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_revert_request_audit_log` (`audit_log_id`),
  KEY `idx_revert_request_requester` (`requester_id`),
  KEY `idx_revert_request_status` (`status`),
  KEY `idx_revert_request_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `append_at` datetime(6) DEFAULT NULL,
  `append_content` varchar(500) DEFAULT NULL,
  `buyer_id` bigint NOT NULL,
  `content` varchar(500) NOT NULL,
  `delivery_score` int NOT NULL,
  `has_append_review` bit(1) NOT NULL,
  `is_anonymous` bit(1) NOT NULL,
  `like_count` int NOT NULL,
  `order_id` bigint NOT NULL,
  `quality_score` int NOT NULL,
  `rating` int NOT NULL,
  `reply_count` int NOT NULL,
  `reviewee_id` bigint DEFAULT NULL,
  `reviewer_id` bigint DEFAULT NULL,
  `reviewer_role` varchar(16) DEFAULT NULL,
  `seller_id` bigint NOT NULL,
  `service_score` int NOT NULL,
  `status` enum('HIDDEN','NORMAL','REPORTED') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_review_author` (`order_id`,`reviewer_id`),
  KEY `idx_review_order` (`order_id`),
  KEY `idx_review_seller` (`seller_id`),
  KEY `idx_review_status` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=12 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review_like`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review_like` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `is_active` bit(1) NOT NULL,
  `review_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_review_user` (`review_id`,`user_id`),
  KEY `idx_review_like_review` (`review_id`),
  KEY `idx_review_like_user` (`user_id`),
  CONSTRAINT `FK5wvo2xpoycm6mrhotbj41wo0v` FOREIGN KEY (`review_id`) REFERENCES `t_review` (`id`),
  CONSTRAINT `FK910xk7b81ik0l9rf498gwvx9m` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review_media`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review_media` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `duration` int DEFAULT NULL,
  `file_size` bigint DEFAULT NULL,
  `height` int DEFAULT NULL,
  `media_type` enum('IMAGE','VIDEO') NOT NULL,
  `media_url` varchar(500) NOT NULL,
  `original_filename` varchar(255) DEFAULT NULL,
  `review_id` bigint NOT NULL,
  `sort_order` int NOT NULL,
  `thumbnail_url` varchar(500) DEFAULT NULL,
  `width` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_review_media_review` (`review_id`),
  KEY `idx_review_media_type` (`media_type`),
  CONSTRAINT `FK3g567ljv1i4dokyxogf3lxf7b` FOREIGN KEY (`review_id`) REFERENCES `t_review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review_reply`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review_reply` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `content` varchar(500) NOT NULL,
  `is_read` bit(1) NOT NULL,
  `replier_id` bigint NOT NULL,
  `reply_type` enum('ADMIN_REPLY','SELLER_REPLY') NOT NULL,
  `review_id` bigint NOT NULL,
  `target_user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_review_reply_review` (`review_id`),
  KEY `idx_review_reply_replier` (`replier_id`),
  KEY `idx_review_reply_type` (`reply_type`),
  CONSTRAINT `FK9lxcw9tho5xqxxuxi4k0fswum` FOREIGN KEY (`replier_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKpnlj1ks1kexrt722uumty9blf` FOREIGN KEY (`review_id`) REFERENCES `t_review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review_sentiment`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review_sentiment` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `negative_word_count` int NOT NULL,
  `neutral_word_count` int NOT NULL,
  `positive_word_count` int NOT NULL,
  `review_id` bigint NOT NULL,
  `sentiment_score` double NOT NULL,
  `sentiment_type` enum('NEGATIVE','NEUTRAL','POSITIVE') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_fs5mi98nq8aibv6i1xvpqqwsg` (`review_id`),
  KEY `idx_review_sentiment_review` (`review_id`),
  KEY `idx_review_sentiment_type` (`sentiment_type`),
  KEY `idx_review_sentiment_score` (`sentiment_score`),
  CONSTRAINT `FK3y98txildhlexusanccu7at9m` FOREIGN KEY (`review_id`) REFERENCES `t_review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_review_tag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_review_tag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `review_id` bigint NOT NULL,
  `tag_name` varchar(50) NOT NULL,
  `tag_source` enum('SYSTEM','USER_INPUT') NOT NULL,
  `tag_type` enum('DELIVERY','OTHER','PRICE','QUALITY','SERVICE') NOT NULL,
  `weight` double NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_review_tag_review` (`review_id`),
  KEY `idx_review_tag_type` (`tag_type`),
  KEY `idx_review_tag_source` (`tag_source`),
  CONSTRAINT `FKgfd215onfla025wblgakt0gns` FOREIGN KEY (`review_id`) REFERENCES `t_review` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_role`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_role` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `name` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_bkpm7njy2ort1yoiddc7jg8gj` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=24 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_role_permission`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_role_permission` (
  `role_id` bigint NOT NULL,
  `permission_id` bigint NOT NULL,
  PRIMARY KEY (`role_id`,`permission_id`),
  KEY `FKjobmrl6dorhlfite4u34hciik` (`permission_id`),
  CONSTRAINT `FK90j038mnbnthgkc17mqnoilu9` FOREIGN KEY (`role_id`) REFERENCES `t_role` (`id`),
  CONSTRAINT `FKjobmrl6dorhlfite4u34hciik` FOREIGN KEY (`permission_id`) REFERENCES `t_permission` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_scheduled_task`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_scheduled_task` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `name` varchar(128) NOT NULL,
  `status` varchar(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_scheduled_task_name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_search_history`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_search_history` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `has_click` bit(1) NOT NULL,
  `keyword` varchar(100) NOT NULL,
  `result_count` int NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_search_history_user` (`user_id`),
  KEY `idx_search_history_keyword` (`keyword`),
  KEY `idx_search_history_time` (`created_at`),
  CONSTRAINT `FKcnj8ds7s5lbjndmmp4rntuepk` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_search_keyword`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_search_keyword` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `keyword` varchar(100) NOT NULL,
  `last_search_time` datetime(6) NOT NULL,
  `search_count` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_6ydg7qcbjkbxyfu4gwmwacnoa` (`keyword`),
  KEY `idx_search_keyword_hotness` (`search_count` DESC),
  KEY `idx_search_keyword_time` (`last_search_time` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_search_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_search_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `campus_id` bigint DEFAULT NULL,
  `duration_ms` bigint DEFAULT NULL,
  `keyword` varchar(200) NOT NULL,
  `result_count` bigint DEFAULT NULL,
  `username` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_search_created_at` (`created_at`),
  KEY `idx_search_campus` (`campus_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_seller_follow`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_seller_follow` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `follower_id` bigint NOT NULL,
  `seller_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_seller_follow_follower_seller` (`follower_id`,`seller_id`),
  KEY `idx_seller_follow_follower` (`follower_id`),
  KEY `idx_seller_follow_seller` (`seller_id`),
  CONSTRAINT `FK262ictd75pfotdqhpb2d9gg2v` FOREIGN KEY (`seller_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FK5iw9t2r0gr97i8hje005amo9f` FOREIGN KEY (`follower_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_subscription`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_subscription` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `active` bit(1) NOT NULL,
  `campus_id` bigint DEFAULT NULL,
  `keyword` varchar(100) NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_subscription_user_keyword_campus` (`user_id`,`keyword`,`campus_id`),
  KEY `idx_subscription_user` (`user_id`),
  KEY `idx_subscription_keyword` (`keyword`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_tag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_tag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `name` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_h1opis750h1gprtlhh0fx6211` (`name`),
  KEY `idx_tag_enabled` (`enabled`)
) ENGINE=InnoDB AUTO_INCREMENT=21 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_task_execution`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_task_execution` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `ended_at` datetime(6) DEFAULT NULL,
  `error` text,
  `node` varchar(64) DEFAULT NULL,
  `params` text,
  `started_at` datetime(6) DEFAULT NULL,
  `status` varchar(20) NOT NULL,
  `task_name` varchar(128) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_task_name_time` (`task_name`,`started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_topic`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_topic` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `description` varchar(200) DEFAULT NULL,
  `follower_count` int NOT NULL,
  `hotness` int NOT NULL,
  `name` varchar(50) NOT NULL,
  `post_count` int NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_topic_name` (`name`),
  KEY `idx_topic_hotness` (`hotness`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_topic_follow`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_topic_follow` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `topic_id` bigint NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_topic_follow_unique` (`topic_id`,`user_id`),
  KEY `idx_topic_follow_topic` (`topic_id`),
  KEY `idx_topic_follow_user` (`user_id`),
  CONSTRAINT `FKjnpmephmhwald351p0a9ggkqw` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKnjhgpptdxdpr4aslu8gxkrefd` FOREIGN KEY (`topic_id`) REFERENCES `t_topic` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_topic_tag`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_topic_tag` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `post_id` bigint NOT NULL,
  `topic_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_topic_tag_unique` (`post_id`,`topic_id`),
  KEY `idx_topic_tag_post` (`post_id`),
  KEY `idx_topic_tag_topic` (`topic_id`),
  CONSTRAINT `FKnqmss774s7eqx5d7k1m9vqv7f` FOREIGN KEY (`topic_id`) REFERENCES `t_topic` (`id`),
  CONSTRAINT `FKnr9merhmefapv1aoskfhno21u` FOREIGN KEY (`post_id`) REFERENCES `t_post` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user` (
  `qa_cohort` varchar(80) DEFAULT NULL,
  `id` bigint NOT NULL AUTO_INCREMENT,
  `avatar` varchar(500) DEFAULT NULL,
  `bio` varchar(500) DEFAULT NULL,
  `campus_id` bigint DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `credit_score` int NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `email_verified` tinyint(1) NOT NULL DEFAULT '0',
  `last_login_time` datetime(6) DEFAULT NULL,
  `nickname` varchar(100) DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `phone_verified` tinyint(1) NOT NULL DEFAULT '0',
  `points` int NOT NULL,
  `status` enum('ACTIVE','BANNED','DELETED') NOT NULL,
  `student_id` varchar(50) DEFAULT NULL,
  `two_factor_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `two_factor_enabled_at` datetime(6) DEFAULT NULL,
  `two_factor_recovery_codes` text,
  `two_factor_secret` varchar(32) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `username` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_jhib4legehrm4yscx9t3lirqi` (`username`),
  UNIQUE KEY `UK_i6qjjoe560mee5ajdg7v1o6mi` (`email`),
  UNIQUE KEY `UK_ftt1gbbuy6aqjk5hjpdjega02` (`student_id`),
  KEY `FK2yvflu49902te80rq1sudsgkb` (`campus_id`),
  CONSTRAINT `FK2yvflu49902te80rq1sudsgkb` FOREIGN KEY (`campus_id`) REFERENCES `t_campus` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=27 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_behavior_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_behavior_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `behavior_type` enum('CLICK','COMMENT','FAVORITE','LIKE','PURCHASE','SEARCH','SHARE','VIEW') NOT NULL,
  `device_type` varchar(20) DEFAULT NULL,
  `duration` int DEFAULT NULL,
  `extra_data` json DEFAULT NULL,
  `session_id` varchar(100) DEFAULT NULL,
  `source` varchar(50) DEFAULT NULL,
  `target_id` bigint DEFAULT NULL,
  `target_type` varchar(20) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_behavior_composite` (`user_id`,`behavior_type`,`created_at`),
  KEY `idx_user_behavior_log_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_feed`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_feed` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `actor_id` bigint NOT NULL,
  `feed_type` enum('COLLECT','LIKE','POST','REVIEW') NOT NULL,
  `target_id` bigint NOT NULL,
  `target_type` enum('GOODS','POST') DEFAULT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_feed_user` (`user_id`),
  KEY `idx_user_feed_type` (`feed_type`),
  KEY `idx_user_feed_created` (`created_at`),
  KEY `FK59d3fkaccv8f7b4kcax53eyn7` (`actor_id`),
  CONSTRAINT `FK59d3fkaccv8f7b4kcax53eyn7` FOREIGN KEY (`actor_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FKghaqots5ngd9nvyc2aenhou1m` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_follow`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_follow` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `follower_id` bigint NOT NULL,
  `following_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_user_follow_unique` (`follower_id`,`following_id`),
  KEY `idx_user_follow_follower` (`follower_id`),
  KEY `idx_user_follow_following` (`following_id`),
  CONSTRAINT `FK21axf0h1tavuq2nvfkbniqpgy` FOREIGN KEY (`following_id`) REFERENCES `t_user` (`id`),
  CONSTRAINT `FK7ok5f8eb3gxl1b5vfx0bt8acu` FOREIGN KEY (`follower_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_persona`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_persona` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `active_time_slots` json DEFAULT NULL,
  `campus_preference` varchar(50) DEFAULT NULL,
  `favorite_brands` json DEFAULT NULL,
  `favorite_categories` json DEFAULT NULL,
  `interest_tags` json DEFAULT NULL,
  `last_updated_time` datetime(6) DEFAULT NULL,
  `price_preference` json DEFAULT NULL,
  `user_id` bigint NOT NULL,
  `user_segment` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_persona_user` (`user_id`),
  KEY `idx_persona_segment` (`user_segment`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_role`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_role` (
  `user_id` bigint NOT NULL,
  `role_id` bigint NOT NULL,
  PRIMARY KEY (`user_id`,`role_id`),
  KEY `FKa9c8iiy6ut0gnx491fqx4pxam` (`role_id`),
  CONSTRAINT `FKa9c8iiy6ut0gnx491fqx4pxam` FOREIGN KEY (`role_id`) REFERENCES `t_role` (`id`),
  CONSTRAINT `FKq5un6x7ecoef5w1n39cop66kl` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_user_similarity`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_user_similarity` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `common_behavior_count` int DEFAULT NULL,
  `last_calculated_at` datetime(6) DEFAULT NULL,
  `similar_user_id` bigint NOT NULL,
  `similarity_score` double NOT NULL,
  `user_id` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_similarity_user` (`user_id`,`similarity_score`),
  KEY `idx_similarity_target` (`similar_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `t_view_log`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `t_view_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `deleted` bit(1) NOT NULL,
  `deleted_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL,
  `goods_id` bigint NOT NULL,
  `source_page` varchar(100) DEFAULT NULL,
  `user_id` bigint NOT NULL,
  `view_duration` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_view_log_user` (`user_id`),
  KEY `idx_view_log_goods` (`goods_id`),
  KEY `idx_view_log_time` (`created_at` DESC),
  CONSTRAINT `FK2cq6mqyq422mu4xok52tdp7cs` FOREIGN KEY (`goods_id`) REFERENCES `t_goods` (`id`),
  CONSTRAINT `FKsp6ib6i8482bdlk74uhgu9hv4` FOREIGN KEY (`user_id`) REFERENCES `t_user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-10-19 22:59:27
