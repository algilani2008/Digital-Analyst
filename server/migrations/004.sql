CREATE TABLE billing_wallets (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'trial',
  cycle TEXT NOT NULL DEFAULT 'trial',
  included INTEGER NOT NULL DEFAULT 10 CHECK(included >= 0),
  topup INTEGER NOT NULL DEFAULT 0 CHECK(topup >= 0),
  term_id TEXT NOT NULL,
  expires INTEGER NOT NULL,
  canceled INTEGER NOT NULL DEFAULT 0 CHECK(canceled IN (0,1))
) STRICT;

CREATE TABLE billing_orders (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  cycle TEXT NOT NULL,
  halalas INTEGER NOT NULL CHECK(halalas > 0),
  credits INTEGER NOT NULL CHECK(credits > 0),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','paid','failed')),
  created INTEGER NOT NULL,
  settled INTEGER,
  UNIQUE(account_id, request_id)
) STRICT;
CREATE INDEX billing_orders_by_account ON billing_orders(account_id, created);

CREATE TABLE ai_requests (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('mock','openai')),
  credit_source TEXT NOT NULL CHECK(credit_source IN ('included','topup')),
  term_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','completed','failed')),
  response TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created INTEGER NOT NULL,
  PRIMARY KEY(account_id, request_id)
) STRICT;
CREATE INDEX ai_requests_by_mode ON ai_requests(mode, created);
PRAGMA user_version = 4;
