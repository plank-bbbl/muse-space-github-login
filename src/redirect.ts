// Return-to-app redirect after the GitHub OAuth callback.
//
// Flow: GitHub redirects back to the space page (?code&state), the page
// exchanges the code via the server, then sends the user back into the
// Muse Android app (package com.facebook.aura) instead of leaving them
// stranded in the browser.
//
// Why an Android intent URL instead of a plain hatch:// deep link?
// Muse's hatch:// deep links verify the caller (TrustedCaller) and drop
// payloads coming from third-party sources, so a hatch:// link from a
// browser page cannot reliably carry the user back into the app. An
// intent URL that names the target package opens the app directly:
//
//   intent://#Intent;scheme=hatch;package=com.facebook.aura;end
//
// with S.browser_fallback_url so Chrome stays on / returns to the space
// page when the app is not installed.

/** Muse Android app package name. */
export const DEFAULT_APP_PACKAGE = "com.facebook.aura";
/** Deep-link scheme registered by the Muse app. */
export const DEFAULT_APP_SCHEME = "hatch";
/** Default pause before auto-jumping, so the result message is visible. */
export const DEFAULT_REDIRECT_DELAY_MS = 800;

export interface AppRedirectOptions {
  /** Android package to open. Default "com.facebook.aura" (Muse app). */
  appPackage?: string;
  /**
   * Scheme put into the intent. Default "hatch". Pass "" for a
   * package-only intent (just opens the app, no deep link).
   */
  appScheme?: string;
  /** Auto-jump back to the app after the callback. Default true. */
  autoRedirect?: boolean;
  /** Delay before the auto-jump, ms. Default 800. */
  redirectDelayMs?: number;
  /**
   * Where Chrome goes if the app is not installed
   * (S.browser_fallback_url). Default: the current page URL at runtime.
   */
  fallbackUrl?: string;
}

export interface ResolvedAppRedirectOptions {
  appPackage: string;
  appScheme: string;
  autoRedirect: boolean;
  redirectDelayMs: number;
  fallbackUrl?: string;
}

export function resolveAppRedirectOptions(
  options: AppRedirectOptions = {},
): ResolvedAppRedirectOptions {
  return {
    appPackage: options.appPackage?.trim() || DEFAULT_APP_PACKAGE,
    appScheme: options.appScheme ?? DEFAULT_APP_SCHEME,
    autoRedirect: options.autoRedirect ?? true,
    redirectDelayMs: Math.max(
      0,
      options.redirectDelayMs ?? DEFAULT_REDIRECT_DELAY_MS,
    ),
    fallbackUrl: options.fallbackUrl,
  };
}

/**
 * Build the Android intent URL that opens the app:
 *   intent://#Intent;scheme=hatch;package=com.facebook.aura;S.browser_fallback_url=<enc>;end
 * With appScheme "" it becomes package-only:
 *   intent://#Intent;package=com.facebook.aura;end
 */
export function buildAppIntentUrl(options: AppRedirectOptions = {}): string {
  const { appPackage, appScheme, fallbackUrl } =
    resolveAppRedirectOptions(options);
  const parts: string[] = [];
  if (appScheme) parts.push(`scheme=${appScheme}`);
  parts.push(`package=${appPackage}`);
  if (fallbackUrl) {
    parts.push(`S.browser_fallback_url=${encodeURIComponent(fallbackUrl)}`);
  }
  return `intent://#Intent;${parts.join(";")};end`;
}

export function isAndroidUserAgent(userAgent: string): boolean {
  return /android/i.test(userAgent);
}

/**
 * Auto-jump only makes sense on Android (intent URLs are an Android /
 * Chrome feature). On desktop / iOS the page stays put and shows the
 * login result.
 */
export function shouldAutoRedirect(
  options: AppRedirectOptions,
  userAgent: string,
): boolean {
  return resolveAppRedirectOptions(options).autoRedirect &&
    isAndroidUserAgent(userAgent);
}
