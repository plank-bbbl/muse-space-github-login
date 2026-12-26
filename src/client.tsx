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
//
// After the callback (success or failure) the user is sent back into the
// Muse Android app (com.facebook.aura) via an intent URL — see
// ./redirect.ts for why not a plain hatch:// link. Configurable via the
// second argument / button props; on non-Android the page stays and
// shows the result, and a "返回 Muse" button is offered as a fallback
// in case the browser blocks the automatic jump.

import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import type { GitHubUser } from "./index";
import {
  buildAppIntentUrl,
  isAndroidUserAgent,
  resolveAppRedirectOptions,
  shouldAutoRedirect,
  type AppRedirectOptions,
} from "./redirect";

export type { GitHubUser };
export {
  buildAppIntentUrl,
  isAndroidUserAgent,
  DEFAULT_APP_PACKAGE,
  DEFAULT_APP_SCHEME,
  type AppRedirectOptions,
} from "./redirect";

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

export interface CallbackResult {
  status: "success" | "error";
  message: string;
}

const STORAGE_KEY = "github-session-token";

export function useGitHubUser(api: GitHubAuthApi, options: AppRedirectOptions = {}) {
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [callbackResult, setCallbackResult] = useState<CallbackResult | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const isAndroid =
    typeof navigator !== "undefined" && isAndroidUserAgent(navigator.userAgent);

  /** Intent URL that opens the Muse app (null off Android). */
  const appRedirectUrl = isAndroid
    ? buildAppIntentUrl({
        ...options,
        fallbackUrl:
          options.fallbackUrl ??
          (typeof window !== "undefined" ? window.location.href : undefined),
      })
    : null;

  /** Manually jump back into the Muse app (fallback button). */
  const returnToApp = useCallback(() => {
    if (!isAndroidUserAgent(navigator.userAgent)) return;
    window.location.href = buildAppIntentUrl({
      ...optionsRef.current,
      fallbackUrl: optionsRef.current.fallbackUrl ?? window.location.href,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;

    const finishCallback = (result: CallbackResult) => {
      if (cancelled) return;
      setCallbackResult(result);
      // Send the user back into the Muse app; desktop / iOS stay here
      // and read the result on the page.
      if (shouldAutoRedirect(optionsRef.current, navigator.userAgent)) {
        const { redirectDelayMs } = resolveAppRedirectOptions(optionsRef.current);
        redirectTimer = setTimeout(() => {
          window.location.href = buildAppIntentUrl({
            ...optionsRef.current,
            fallbackUrl: optionsRef.current.fallbackUrl ?? window.location.href,
          });
        }, redirectDelayMs);
      }
    };

    (async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const state = params.get("state");
      const oauthError = params.get("error");
      const isCallback = Boolean((code && state) || oauthError);
      try {
        if (oauthError) {
          // GitHub sent the user back with ?error=... (e.g. access_denied).
          throw new Error(
            oauthError === "access_denied"
              ? "你取消了 GitHub 授权，登录未完成。"
              : `GitHub 授权失败：${params.get("error_description") ?? oauthError}`,
          );
        }
        if (code && state) {
          const { sessionToken, user } = await api.githubHandleCallback({ code, state });
          localStorage.setItem(STORAGE_KEY, sessionToken);
          if (!cancelled) setUser(user);
          finishCallback({
            status: "success",
            message: `登录成功，欢迎 ${user.name ?? user.login}，正在返回 Muse…`,
          });
          return;
        }
        const token = localStorage.getItem(STORAGE_KEY);
        if (token) {
          const { user } = await api.githubGetCurrentUser({ sessionToken: token });
          if (!cancelled) setUser(user);
          if (!user) localStorage.removeItem(STORAGE_KEY);
        }
      } catch (e) {
        const message =
          e instanceof Error ? e.message : "GitHub 登录失败，请重试。";
        if (!cancelled) setError(message);
        if (isCallback) finishCallback({ status: "error", message });
      } finally {
        if (isCallback) {
          params.delete("code");
          params.delete("state");
          params.delete("error");
          params.delete("error_description");
          const qs = params.toString();
          window.history.replaceState(
            null,
            "",
            window.location.pathname + (qs ? `?${qs}` : ""),
          );
        }
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (redirectTimer) clearTimeout(redirectTimer);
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
    setCallbackResult(null);
    if (token) {
      try {
        await api.githubLogout({ sessionToken: token });
      } catch {
        // Local logout already done; server session expires on its own.
      }
    }
  }, [api]);

  return {
    user,
    loading,
    error,
    login,
    logout,
    /** Set once an OAuth callback has been handled (success or error). */
    callbackResult,
    /** True on Android, where the intent jump back to the app works. */
    isAndroid,
    /** Intent URL opening the Muse app; null off Android. */
    appRedirectUrl,
    /** Manually jump back into the Muse app. */
    returnToApp,
  };
}

export function GitHubLoginButton({
  api,
  label = "使用 GitHub 登录",
  returnLabel = "返回 Muse",
  ...redirectOptions
}: {
  api: GitHubAuthApi;
  label?: string;
  returnLabel?: string;
} & AppRedirectOptions): ReactElement {
  const {
    user,
    loading,
    error,
    login,
    logout,
    callbackResult,
    isAndroid,
    returnToApp,
  } = useGitHubUser(api, redirectOptions);

  // Fallback for when the browser blocks the automatic intent jump.
  const returnButton =
    callbackResult && isAndroid ? (
      <button type="button" onClick={returnToApp}>
        {returnLabel}
      </button>
    ) : null;

  if (loading) return <span>正在确认登录状态…</span>;
  if (user) {
    return (
      <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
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
        {callbackResult ? <span>{callbackResult.message}</span> : null}
        {returnButton}
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <button type="button" onClick={login}>
        {label}
      </button>
      {error ? <span style={{ color: "#c0392b" }}>{error}</span> : null}
      {returnButton}
    </span>
  );
}
