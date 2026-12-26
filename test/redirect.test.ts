import { describe, expect, test } from "bun:test";
import {
  buildAppIntentUrl,
  isAndroidUserAgent,
  resolveAppRedirectOptions,
  shouldAutoRedirect,
} from "../src/redirect";

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; V2357A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

describe("app intent url", () => {
  test("defaults open com.facebook.aura with hatch scheme", () => {
    expect(buildAppIntentUrl()).toBe(
      "intent://#Intent;scheme=hatch;package=com.facebook.aura;end",
    );
  });

  test("fallback url is encoded as S.browser_fallback_url", () => {
    const url = buildAppIntentUrl({
      fallbackUrl: "https://example.com/space?from=github&ok=1",
    });
    expect(url).toBe(
      "intent://#Intent;scheme=hatch;package=com.facebook.aura;" +
        "S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fspace%3Ffrom%3Dgithub%26ok%3D1;end",
    );
  });

  test("custom package and scheme", () => {
    expect(buildAppIntentUrl({ appPackage: "com.example.app", appScheme: "example" })).toBe(
      "intent://#Intent;scheme=example;package=com.example.app;end",
    );
  });

  test("empty scheme gives package-only intent", () => {
    expect(buildAppIntentUrl({ appScheme: "" })).toBe(
      "intent://#Intent;package=com.facebook.aura;end",
    );
  });
});

describe("redirect options", () => {
  test("defaults: auto on, 800ms delay", () => {
    const resolved = resolveAppRedirectOptions();
    expect(resolved.appPackage).toBe("com.facebook.aura");
    expect(resolved.appScheme).toBe("hatch");
    expect(resolved.autoRedirect).toBe(true);
    expect(resolved.redirectDelayMs).toBe(800);
  });

  test("negative delay clamps to 0, blank package falls back to default", () => {
    const resolved = resolveAppRedirectOptions({
      redirectDelayMs: -5,
      appPackage: "  ",
    });
    expect(resolved.redirectDelayMs).toBe(0);
    expect(resolved.appPackage).toBe("com.facebook.aura");
  });
});

describe("platform gating", () => {
  test("android detection", () => {
    expect(isAndroidUserAgent(ANDROID_UA)).toBe(true);
    expect(isAndroidUserAgent(IOS_UA)).toBe(false);
    expect(isAndroidUserAgent(DESKTOP_UA)).toBe(false);
  });

  test("auto redirect only on android and when enabled", () => {
    expect(shouldAutoRedirect({}, ANDROID_UA)).toBe(true);
    expect(shouldAutoRedirect({}, IOS_UA)).toBe(false);
    expect(shouldAutoRedirect({}, DESKTOP_UA)).toBe(false);
    expect(shouldAutoRedirect({ autoRedirect: false }, ANDROID_UA)).toBe(false);
  });
});
