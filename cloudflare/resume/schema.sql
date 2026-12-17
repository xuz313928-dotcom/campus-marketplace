CREATE TABLE applications (
  id INTEGER PRIMARY KEY,
  ticket TEXT UNIQUE NOT NULL,
  submitted INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT '待查看',
  profile TEXT NOT NULL CHECK (json_valid(profile))
);
CREATE INDEX applications_submitted ON applications(submitted);
CREATE INDEX applications_phone ON applications(json_extract(profile,'$.phone'),submitted);
