import Database from 'better-sqlite3';

export const db = new Database(process.env.DB_PATH || './parcelpal.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  premium INTEGER NOT NULL DEFAULT 0,
  premium_expires_at INTEGER,
  push_token TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tracking_number TEXT NOT NULL,
  carrier TEXT NOT NULL,
  label TEXT,
  status TEXT NOT NULL DEFAULT 'unknown',
  status_text TEXT,
  eta TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  last_checked INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, tracking_number)
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  package_id INTEGER NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  ts TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT,
  UNIQUE(package_id, ts, description)
);
CREATE INDEX IF NOT EXISTS idx_packages_active ON packages(archived, status);
CREATE TABLE IF NOT EXISTS mail_pieces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  sender TEXT,
  file TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_user_day ON mail_pieces(user_id, day);
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  sub TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, sub)
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_pushes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_usage (
  day TEXT NOT NULL,
  carrier TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, carrier)
);
CREATE TABLE IF NOT EXISTS live_activities (
  package_id INTEGER PRIMARY KEY REFERENCES packages(id) ON DELETE CASCADE,
  push_token TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE TABLE IF NOT EXISTS pending_pushes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_activity_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  activity_id TEXT,
  token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, token)
);
CREATE TABLE IF NOT EXISTS api_usage (
  carrier TEXT NOT NULL,
  day TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (carrier, day)
);
`);

// Lightweight migrations (safe to run on every start).
for (const sql of [
  "ALTER TABLE users ADD COLUMN tz TEXT NOT NULL DEFAULT 'UTC'",
  'ALTER TABLE users ADD COLUMN digest_enabled INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN stuck_enabled INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN last_digest TEXT',
  'ALTER TABLE packages ADD COLUMN stuck_alerted INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN quiet_start INTEGER',
  'ALTER TABLE users ADD COLUMN quiet_end INTEGER',
  "ALTER TABLE packages ADD COLUMN notify TEXT NOT NULL DEFAULT 'all'",
  'ALTER TABLE packages ADD COLUMN next_check_at INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN inbox_key TEXT',
  'ALTER TABLE users ADD COLUMN fwd_verification TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_inbox ON users(inbox_key)'
]) {
  try { db.exec(sql); } catch { /* column already exists */ }
}
