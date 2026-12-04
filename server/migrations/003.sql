CREATE TABLE project_workflows (
  project_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('complete', 'feasibility', 'website', 'marketing')),
  report TEXT,
  created INTEGER NOT NULL,
  FOREIGN KEY (account_id, project_id) REFERENCES projects(account_id, id) ON DELETE CASCADE
) STRICT;

CREATE TABLE project_handoffs (
  id INTEGER PRIMARY KEY,
  project_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  department TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created INTEGER NOT NULL,
  FOREIGN KEY (account_id, project_id) REFERENCES projects(account_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX handoffs_by_project ON project_handoffs(account_id, project_id, id);

CREATE TABLE project_files (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  name TEXT NOT NULL,
  bytes BLOB NOT NULL,
  created INTEGER NOT NULL,
  FOREIGN KEY (account_id, project_id) REFERENCES projects(account_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX project_files_by_account ON project_files(account_id, project_id);

INSERT INTO project_workflows (project_id, account_id, kind, created)
SELECT id, account_id, 'complete', created FROM projects WHERE brief IS NOT NULL;

INSERT INTO project_handoffs (project_id, account_id, department, action, created)
SELECT project_id, account_id, 'management', 'received', created FROM project_workflows;

PRAGMA user_version = 3;
