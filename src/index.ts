// muse-space-github-login — core GitHub OAuth helpers.
//
// Zero dependencies; runs anywhere with fetch + node:crypto (Bun, Node 18+).
// Secrets come from config passed in by the caller (read them from
// environment variables / space settings) — never hardcode them.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export interface GitHubOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Must exactly match the callback URL registered on the OAuth App. */
  redirectUri: string;
  /** Default "read:user". Keep scopes minimal. */
  scope?: string;
  /** HMAC key for state + session signing. Long random string. */
  sessionSecret: string;
}

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
  email: string | null;
}

export class GitHubLoginError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Read config from environment variables:
 * GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_REDIRECT_URI,
 * SESSION_SECRET, optional GITHUB_SCOPE.
 * Throws a Chinese error listing what's missing (values never echoed).
 */
export function loadConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): GitHubOAuthConfig {
  const missing: string[] = [];
  const need = (key: string) => {
    const v = env[key]?.trim();
    if (!v) missing.push(key);
    return v ?? "";
  };
  const config: GitHubOAuthConfig = {
    clientId: need("GITHUB_CLIENT_ID"),
    clientSecret: need("GITHUB_CLIENT_SECRET"),
    redirectUri: need("GITHUB_REDIRECT_URI"),
    sessionSecret: need("SESSION_SECRET"),
    scope: env.GITHUB_SCOPE?.trim() || "read:user",
  };
  if (missing.length > 0) {
    throw new GitHubLoginError(
      "not_configured",
      `GitHub 登录还没配置：缺少环境变量 ${missing.join("、")}。` +
        "请先在 GitHub 建 OAuth App，把 Client ID / Secret 和回调地址填到空间设置或环境变量里（见 README）。",
    );
  }
  return config;
}

// ---------- signed tokens (state + session) ----------

const b64url = (buf: Buffer | string) =>
  Buffer.from(buf).toString("base64url");

function sign(payload: object, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(body).digest();
  return `${body}.${b64url(sig)}`;
}

function verify<T>(token: string, secret: string): T | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as T;
  } catch {
    return null;
  }
}

// ---------- OAuth state (CSRF protection, stateless, 10 min) ----------

export function createState(secret: string, ttlMs = 10 * 60_000): string {
  return sign(
    { n: randomBytes(16).toString("base64url"), exp: Date.now() + ttlMs },
    secret,
  );
}

export function verifyState(state: string, secret: string): boolean {
  const payload = verify<{ exp: number }>(state, secret);
  return !!payload && typeof payload.exp === "number" && payload.exp > Date.now();
}

// ---------- authorize URL ----------

export function buildAuthorizeUrl(
  config: GitHubOAuthConfig,
  state: string,
): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", config.scope ?? "read:user");
  url.searchParams.set("state", state);
  return url.toString();
}

// ---------- code -> access token ----------

export async function exchangeCodeForToken(
  config: GitHubOAuthConfig,
  code: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchFn("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: config.redirectUri,
    }),
  });
  const data = (await res.json().catch(() => null)) as
    | { access_token?: string; error?: string; error_description?: string }
    | null;
  if (!data?.access_token) {
    throw new GitHubLoginError(
      data?.error ?? "token_exchange_failed",
      `用 code 换 GitHub token 失败：${data?.error_description ?? data?.error ?? `HTTP ${res.status}`}。` +
        "常见原因：code 已过期/已用过，或回调地址与 OAuth App 注册的不一致。",
    );
  }
  return data.access_token;
}

// ---------- fetch user ----------

export async function fetchGitHubUser(
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<GitHubUser> {
  const res = await fetchFn("https://api.github.com/user", {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/vnd.github+json",
      "user-agent": "muse-space-github-login",
    },
  });
  if (!res.ok) {
    throw new GitHubLoginError(
      "fetch_user_failed",
      `拉取 GitHub 用户信息失败：HTTP ${res.status}。`,
    );
  }
  const u = (await res.json()) as {
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
    email: string | null;
  };
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    avatarUrl: u.avatar_url,
    htmlUrl: u.html_url,
    email: u.email,
  };
}

// ---------- session token (HMAC-signed, default 30 days) ----------

export interface SessionPayload {
  /** GitHub user id. */
  uid: number;
  /** Session id; look it up in the sessions table to allow revocation. */
  jti: string;
  exp: number;
}

export function issueSession(
  uid: number,
  secret: string,
  ttlMs = 30 * 24 * 3600_000,
): { token: string; jti: string; expiresAt: Date } {
  const jti = randomBytes(16).toString("base64url");
  const exp = Date.now() + ttlMs;
  return {
    token: sign({ uid, jti, exp } satisfies SessionPayload, secret),
    jti,
    expiresAt: new Date(exp),
  };
}

export function verifySession(
  token: string,
  secret: string,
): SessionPayload | null {
  const payload = verify<SessionPayload>(token, secret);
  if (!payload || typeof payload.uid !== "number" || payload.exp <= Date.now()) {
    return null;
  }
  return payload;
}
