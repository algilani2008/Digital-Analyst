ALTER TABLE projects ADD COLUMN department TEXT;
ALTER TABLE projects ADD COLUMN brief TEXT;
PRAGMA user_version = 2;
