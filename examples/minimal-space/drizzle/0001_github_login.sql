CREATE TABLE github_users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL,
  name TEXT,
  avatar_url TEXT NOT NULL,
  html_url TEXT NOT NULL,
  email TEXT,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE github_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES github_users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
