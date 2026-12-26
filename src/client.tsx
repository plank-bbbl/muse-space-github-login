// Client helpers: hook + button for a Muse Space front-end.
//
//   import { useGitHubUser, GitHubLoginButton } from "muse-space-github-login/client";
//   const { user, loading, login, logout, error } = useGitHubUser(api);
//
// `api` is your space's action client (createActionClient<typeof Actions>()),
// which must include the actions from createGitHubAuthActions().
//
// Flow: login() asks the server for the authorize URL and redirects.
// GitHub redirects back to your redirect_uri (the space page) with
// ?code&state; on mount the hook detects them, exchanges via the server,
// stores the session token in localStorage, and cleans the URL.

import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { GitHubUser } from "./index";

export type { GitHubUser };

export interface GitHubAuthApi {
  githubGetLoginUrl(args: {}): Promise<{ url: string }>;
  githubHandleCallback(args: {
    code: string;
    state: string;
  }): Promise<{ sessionToken: string; user: GitHubUser }>;
  githubGetCurrentUser(args: {
    sessionToken: string;
  }): Promise<{ user: GitHubUser | null }>;
  githubLogout(args: { sessionToken: string }): Promise<{ ok: boolean }>;
}

const STORAGE_KEY = "github-session-token";

export function useGitHubUser(api: GitHubAuthApi) {
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        const state = params.get("state");
        if (code && state) {
          const { sessionToken, user } = await api.githubHandleCallback({ code, state });
          localStorage.setItem(STORAGE_KEY, sessionToken);
          if (!cancelled) setUser(user);
          params.delete("code");
          params.delete("state");
          const qs = params.toString();
          window.history.replaceState(
            null,
            "",
            window.location.pathname + (qs ? `?${qs}` : ""),
          );
          return;
        }
        const token = localStorage.getItem(STORAGE_KEY);
        if (token) {
          const { user } = await api.githubGetCurrentUser({ sessionToken: token });
          if (!cancelled) setUser(user);
          if (!user) localStorage.removeItem(STORAGE_KEY);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "GitHub 登录失败，请重试。");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async () => {
    setError(null);
    try {
      const { url } = await api.githubGetLoginUrl({});
      window.location.href = url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法开始 GitHub 登录。");
    }
  }, [api]);

  const logout = useCallback(async () => {
    const token = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
    if (token) {
      try {
        await api.githubLogout({ sessionToken: token });
      } catch {
        // Local logout already done; server session expires on its own.
      }
    }
  }, [api]);

  return { user, loading, error, login, logout };
}

export function GitHubLoginButton({
  api,
  label = "使用 GitHub 登录",
}: {
  api: GitHubAuthApi;
  label?: string;
}): ReactElement {
  const { user, loading, error, login, logout } = useGitHubUser(api);
  if (loading) return <span>正在确认登录状态…</span>;
  if (user) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <img
          src={user.avatarUrl}
          alt={user.login}
          width={28}
          height={28}
          style={{ borderRadius: "50%" }}
        />
        <span>{user.name ?? user.login}</span>
        <button type="button" onClick={logout}>
          退出
        </button>
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <button type="button" onClick={login}>
        {label}
      </button>
      {error ? <span style={{ color: "#c0392b" }}>{error}</span> : null}
    </span>
  );
}
