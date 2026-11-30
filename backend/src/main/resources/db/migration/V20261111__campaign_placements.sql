-- Reuse managed campaigns for each public promotional placement. Existing campaigns remain on HOME.
ALTER TABLE t_banner ADD COLUMN placement VARCHAR(20) NOT NULL DEFAULT 'HOME';
ALTER TABLE t_banner ADD COLUMN motion_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE t_banner ADD COLUMN desktop_editorial BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE t_banner ADD COLUMN desktop_image_url VARCHAR(500);
