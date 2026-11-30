-- Website branding and image/video campaigns. No generated users, trades or marketing records.
CREATE TABLE t_site_branding (
 id BIGINT NOT NULL PRIMARY KEY,
 site_name VARCHAR(40) NOT NULL,
 logo_url VARCHAR(500) NOT NULL,
 favicon_url VARCHAR(500) NOT NULL,
 version BIGINT
);
ALTER TABLE t_banner ADD COLUMN video_url VARCHAR(500);
ALTER TABLE t_banner ADD COLUMN overline VARCHAR(30);
ALTER TABLE t_banner ADD COLUMN button_text VARCHAR(20);
ALTER TABLE t_banner ADD COLUMN text_tone VARCHAR(10);
