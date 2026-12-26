// Space integration: ready-made server actions for a Muse TypeScript Space.
//
// Usage in server/src/actions.ts:
//
//   import { createGitHubAuthActions } from "muse-space-github-login/space";
//   import * as schema from "./schema"; // must include githubUsers/githubSessions
//
//   export const Actions = {
//     ...createGitHubAuthActions({ schema }),
//     // ...your own actions
//   };
//
// Config is read from environment variables per request (see
// loadConfigFromEnv) unless you pass `config` explicitly — e.g. read it
// from your space settings table. Secrets never reach the client: the
// browser only sees the authorize URL, the public profile, and its own
// signed session token (stored in localStorage by the client helpers,
// since space actions have no cookie access).

import { defineAction, z, type Ctx } from "@hatch/space-sdk";
import { eq, lt } from "drizzle-orm";
import {
  buildAuthorizeUrl,
  createState,
  exchangeCodeForToken,
  fetchGitHubUser,
  GitHubLoginError,
  issueSession,
  loadConfigFromEnv,
  verifySession,
  verifyState,
  type GitHubOAuthConfig,
} from "./index";
import { githubSessions, githubUsers } from "./schema";

const userSchema = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable(),
  avatarUrl: z.string(),
  htmlUrl: z.string(),
  email: z.string().nullable(),
});

type Db = ReturnType<Ctx["db"]>;

export interface GitHubAuthOptions {
  /** Your space schema module; must re-export githubUsers/githubSessions. */
  schema: { githubUsers: typeof githubUsers; githubSessions: typeof githubSessions };
  /** Static config, or a loader (e.g. from space settings). Defaults to env. */
  config?: GitHubOAuthConfig | (() => GitHubOAuthConfig);
  sessionTtlMs?: number;
}

export function createGitHubAuthActions(options: GitHubAuthOptions) {
  const { schema } = options;
  const getConfig = (): GitHubOAuthConfig =>
    typeof options.config === "function"
      ? options.config()
      : (options.config ?? loadConfigFromEnv());
  const dbOf = (ctx: Ctx) => ctx.db<typeof schema>() as unknown as Db;

  return {
    /** Step 1: client redirects the browser to this URL. */
    githubGetLoginUrl: defineAction({
      description: "生成 GitHub OAuth 授权跳转地址",
      request: z.object({}),
      response: z.object({ url: z.string() }),
      handler: async () => {
        const config = getConfig();
        return { url: buildAuthorizeUrl(config, createState(config.sessionSecret)) };
      },
    }),

    /** Step 2: GitHub redirects back with ?code&state; client posts them here. */
    githubHandleCallback: defineAction({
      description: "用回调 code 完成 GitHub 登录，返回会话 token 和用户信息",
      request: z.object({ code: z.string().min(1), state: z.string().min(1) }),
      response: z.object({ sessionToken: z.string(), user: userSchema }),
      handler: async (ctx: Ctx, { code, state }: { code: string; state: string }) => {
        const config = getConfig();
        if (!verifyState(state, config.sessionSecret)) {
          throw new GitHubLoginError(
            "bad_state",
            "登录状态校验失败（state 无效或已过期），请重新点登录。",
          );
        }
        const accessToken = await exchangeCodeForToken(config, code);
        const user = await fetchGitHubUser(accessToken);
        const db = dbOf(ctx);
        const now = new Date();
        await db
          .insert(schema.githubUsers)
          .values({ ...user, createdAt: now, lastLoginAt: now })
          .onConflictDoUpdate({
            target: schema.githubUsers.id,
            set: {
              login: user.login,
              name: user.name,
              avatarUrl: user.avatarUrl,
              htmlUrl: user.htmlUrl,
              email: user.email,
              lastLoginAt: now,
            },
          });
        const session = issueSession(user.id, config.sessionSecret, options.sessionTtlMs);
        await db.insert(schema.githubSessions).values({
          id: session.jti,
          userId: user.id,
          expiresAt: session.expiresAt,
          createdAt: now,
        });
        // Opportunistic cleanup of expired sessions.
        await db
          .delete(schema.githubSessions)
          .where(lt(schema.githubSessions.expiresAt, now));
        ctx.invalidateQueries();
        return { sessionToken: session.token, user };
      },
    }),

    /** Resolve the current user from a session token (null = logged out). */
    githubGetCurrentUser: defineAction({
      description: "凭会话 token 查询当前 GitHub 登录用户",
      request: z.object({ sessionToken: z.string() }),
      response: z.object({ user: userSchema.nullable() }),
      handler: async (ctx: Ctx, { sessionToken }: { sessionToken: string }) => {
        const config = getConfig();
        const payload = verifySession(sessionToken, config.sessionSecret);
        if (!payload) return { user: null };
        const db = dbOf(ctx);
        const sessions = await db
          .select()
          .from(schema.githubSessions)
          .where(eq(schema.githubSessions.id, payload.jti))
          .limit(1);
        if (!sessions[0] || sessions[0].expiresAt <= new Date()) {
          return { user: null };
        }
        const users = await db
          .select()
          .from(schema.githubUsers)
          .where(eq(schema.githubUsers.id, payload.uid))
          .limit(1);
        const u = users[0];
        if (!u) return { user: null };
        return {
          user: {
            id: u.id,
            login: u.login,
            name: u.name,
            avatarUrl: u.avatarUrl,
            htmlUrl: u.htmlUrl,
            email: u.email,
          },
        };
      },
    }),

    /** Revoke the session server-side. */
    githubLogout: defineAction({
      description: "退出 GitHub 登录（吊销会话）",
      request: z.object({ sessionToken: z.string() }),
      response: z.object({ ok: z.boolean() }),
      handler: async (ctx: Ctx, { sessionToken }: { sessionToken: string }) => {
        const config = getConfig();
        const payload = verifySession(sessionToken, config.sessionSecret);
        if (payload) {
          await dbOf(ctx)
            .delete(schema.githubSessions)
            .where(eq(schema.githubSessions.id, payload.jti));
          ctx.invalidateQueries();
        }
        return { ok: true };
      },
    }),
  };
}
