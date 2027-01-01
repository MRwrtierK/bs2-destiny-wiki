-- Upgrade existing D1 database for Discord OAuth & Rate Limiting
ALTER TABLE submissions ADD COLUMN discord_user_id TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN discord_username TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_submissions_discord ON submissions(discord_user_id);
