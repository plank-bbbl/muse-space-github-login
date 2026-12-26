import { describe, expect, test } from "bun:test";
import {
  buildAuthorizeUrl,
  createState,
  exchangeCodeForToken,
  fetchGitHubUser,
  issueSession,
  loadConfigFromEnv,
  verifySession,
  verifyState,
  type GitHubOAuthConfig,
} from "../src/index";

const config: GitHubOAuthConfig = {
  clientId: "test-client-id",
  clientSecret: "test-secret",
  redirectUri: "https://example.com/space",
  scope: "read:user",
  sessionSecret: "test-session-secret-at-least-long",
};

describe("authorize url", () => {
  test("contains client_id, redirect_uri, scope, state", () => {
    const url = new URL(buildAuthorizeUrl(config, "STATE123"));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("test-client-id");
    expect(url.searchParams.get("redirect_uri")).toBe("https://example.com/space");
    expect(url.searchParams.get("scope")).toBe("read:user");
    expect(url.searchParams.get("state")).toBe("STATE123");
  });
});

describe("state", () => {
  test("round-trips and rejects tampering / wrong secret / expiry", () => {
    const state = createState(config.sessionSecret);
    expect(verifyState(state, config.sessionSecret)).toBe(true);
    expect(verifyState(state + "x", config.sessionSecret)).toBe(false);
    expect(verifyState(state, "other-secret")).toBe(false);
    expect(verifyState(createState(config.sessionSecret, -1), config.sessionSecret)).toBe(false);
  });
});

describe("session", () => {
  test("issue + verify, tamper rejected", () => {
    const { token, jti } = issueSession(42, config.sessionSecret);
    const payload = verifySession(token, config.sessionSecret);
    expect(payload?.uid).toBe(42);
    expect(payload?.jti).toBe(jti);
    expect(verifySession(token, "wrong")).toBeNull();
    expect(verifySession("garbage", config.sessionSecret)).toBeNull();
  });
});

describe("config from env", () => {
  test("missing vars produce Chinese error naming them, no values echoed", () => {
    expect(() => loadConfigFromEnv({})).toThrow(/GITHUB_CLIENT_ID/);
    expect(() => loadConfigFromEnv({})).toThrow(/还没配置/);
    const cfg = loadConfigFromEnv({
      GITHUB_CLIENT_ID: "id",
      GITHUB_CLIENT_SECRET: "secret",
      GITHUB_REDIRECT_URI: "https://example.com/cb",
      SESSION_SECRET: "s",
    });
    expect(cfg.scope).toBe("read:user");
  });
});

describe("token exchange + user fetch (mocked fetch)", () => {
  test("exchange posts code and returns token; error maps to Chinese", async () => {
    const okFetch = async () =>
      Response.json({ access_token: "tok", token_type: "bearer" });
    expect(await exchangeCodeForToken(config, "code1", okFetch as unknown as typeof fetch)).toBe("tok");

    const badFetch = async () =>
      Response.json({ error: "bad_verification_code", error_description: "The code passed is incorrect or expired." });
    await expect(
      exchangeCodeForToken(config, "bad", badFetch as unknown as typeof fetch),
    ).rejects.toThrow(/换 GitHub token 失败/);
  });

  test("fetchGitHubUser maps fields", async () => {
    const mock = async () =>
      Response.json({
        id: 1,
        login: "octocat",
        name: "The Octocat",
        avatar_url: "https://avatars.example/1",
        html_url: "https://github.com/octocat",
        email: null,
      });
    const user = await fetchGitHubUser("tok", mock as unknown as typeof fetch);
    expect(user.login).toBe("octocat");
    expect(user.avatarUrl).toContain("avatars");
  });
});
