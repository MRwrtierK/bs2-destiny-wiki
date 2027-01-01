-- BLACK SOULS II Wiki · 命定化投稿数据库 (Cloudflare D1)
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('skill', 'weapon', 'armor', 'item', 'state')),
  entry_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  title TEXT NOT NULL,
  quality TEXT NOT NULL,
  fields_json TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  edit_token_hash TEXT NOT NULL,
  discord_user_id TEXT NOT NULL DEFAULT '',
  discord_username TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_entry ON submissions(kind, entry_id);
CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_likes ON submissions(likes DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_discord ON submissions(discord_user_id);
