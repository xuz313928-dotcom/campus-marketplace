-- MySQL additive migration for real map-selected meetup locations.
-- Existing text-only reservations keep NULL coordinates; no data is rewritten.
-- MySQL profile currently uses Hibernate ddl-auto=update. This script is for
-- deployments that manage additive schema changes explicitly; it is repeatable.
SET @campus_meetup_location_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_meetup_reservation ADD COLUMN meetup_address VARCHAR(255) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_meetup_reservation' AND column_name='meetup_address');
PREPARE campus_meetup_location_stmt FROM @campus_meetup_location_sql;
EXECUTE campus_meetup_location_stmt;
DEALLOCATE PREPARE campus_meetup_location_stmt;
SET @campus_meetup_location_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_meetup_reservation ADD COLUMN meetup_latitude DECIMAL(10,7) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_meetup_reservation' AND column_name='meetup_latitude');
PREPARE campus_meetup_location_stmt FROM @campus_meetup_location_sql;
EXECUTE campus_meetup_location_stmt;
DEALLOCATE PREPARE campus_meetup_location_stmt;
SET @campus_meetup_location_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_meetup_reservation ADD COLUMN meetup_longitude DECIMAL(10,7) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_meetup_reservation' AND column_name='meetup_longitude');
PREPARE campus_meetup_location_stmt FROM @campus_meetup_location_sql;
EXECUTE campus_meetup_location_stmt;
DEALLOCATE PREPARE campus_meetup_location_stmt;
SET @campus_meetup_location_sql=(SELECT IF(COUNT(*)=0,'ALTER TABLE t_meetup_reservation ADD COLUMN meetup_coordinate_system VARCHAR(16) NULL','SELECT 1')
 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='t_meetup_reservation' AND column_name='meetup_coordinate_system');
PREPARE campus_meetup_location_stmt FROM @campus_meetup_location_sql;
EXECUTE campus_meetup_location_stmt;
DEALLOCATE PREPARE campus_meetup_location_stmt;