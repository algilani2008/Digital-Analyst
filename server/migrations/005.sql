ALTER TABLE ai_requests ADD COLUMN reserved_halalas INTEGER NOT NULL DEFAULT 0 CHECK(reserved_halalas >= 0);

UPDATE ai_requests SET reserved_halalas = 4 WHERE mode = 'openai';

CREATE TABLE service_requests (
  account_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  file_key TEXT NOT NULL,
  service TEXT NOT NULL CHECK(service IN ('included','extended','quote')),
  order_id TEXT UNIQUE REFERENCES billing_orders(id),
  analysis_id TEXT REFERENCES analyses(id) ON DELETE SET NULL,
  PRIMARY KEY(account_id, project_id, file_key),
  FOREIGN KEY (account_id, project_id) REFERENCES projects(account_id, id) ON DELETE CASCADE
) STRICT;

PRAGMA user_version = 5;
