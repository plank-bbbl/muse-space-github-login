// Drizzle schema for GitHub login. Merge these tables into your space's
// server/src/schema.ts (or re-export them) and add a migration creating
// github_users + github_sessions (see examples/minimal-space/drizzle).

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const githubUsers = sqliteTable("github_users", {
  /** GitHub numeric user id. */
  id: integer("id").primaryKey(),
  login: text("login").notNull(),
  name: text("name"),
  avatarUrl: text("avatar_url").notNull(),
  htmlUrl: text("html_url").notNull(),
  email: text("email"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const githubSessions = sqliteTable("github_sessions", {
  /** Session id (jti inside the signed session token). */
  id: text("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => githubUsers.id),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
