CREATE TABLE public_market_cache (
  indicator TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
) STRICT;

PRAGMA user_version = 6;
