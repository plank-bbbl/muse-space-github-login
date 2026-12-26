<div align="center">

# 🐙 muse-space-github-login

**给 Muse 空间接入 GitHub 登录：OAuth 跳转、回调换 token、会话签发，一套现成 actions + React 登录按钮。**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/plank-bbbl/muse-space-github-login)](https://github.com/plank-bbbl/muse-space-github-login/stargazers)
[![Last commit](https://img.shields.io/github/last-commit/plank-bbbl/muse-space-github-login)](https://github.com/plank-bbbl/muse-space-github-login/commits)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)

</div>

> [!NOTE]
> 社区开源项目，非 Muse / Meta / GitHub 官方。配合 [muse-space-runtime](https://github.com/plank-bbbl/muse-space-runtime) 可在本地独立运行空间。

## ✨ 功能

- 🔐 **完整 OAuth App 流程**：授权跳转 → 回调 `code` 换 token → 拉用户信息
- 🛡️ **state 防 CSRF**：HMAC 签名、10 分钟过期，无状态校验
- 🎫 **会话签发/吊销**：HMAC 签名 session token + `github_sessions` 表，可服务端吊销、自动清理过期会话
- 🧩 **空间现成 actions**：`githubGetLoginUrl` / `githubHandleCallback` / `githubGetCurrentUser` / `githubLogout`，展开即用
- ⚛️ **React 组件/hook**：`GitHubLoginButton`、`useGitHubUser`，自动处理回调参数、存 token、清 URL
- 📱 **回调后跳回 Muse APP**：处理完 `code` 自动用 intent URL 打开 Muse 安卓 APP（`com.facebook.aura`），带「返回 Muse」按钮兜底；桌面/iOS 不跳转
- 🇨🇳 **中文报错**：没配置凭据、state 失效、code 过期都给人话提示
- 🪶 **核心库零依赖**：只要 `fetch` + `node:crypto`，Bun / Node 18+ 都能跑

## 🚀 快速开始

### 1. 在 GitHub 建 OAuth App

GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App**：

| 字段 | 填什么 |
| --- | --- |
| Application name | 你的空间名 |
| Homepage URL | 空间地址 |
| Authorization callback URL | **空间页面地址**（登录后 GitHub 跳回这里，带 `?code&state`；必须和下面的 `GITHUB_REDIRECT_URI` 一字不差） |

建好后记下 **Client ID**，点 **Generate a new client secret** 生成 **Client Secret**。

### 2. 配置环境变量（或空间设置）

```bash
GITHUB_CLIENT_ID=你的ClientID
GITHUB_CLIENT_SECRET=你的ClientSecret
GITHUB_REDIRECT_URI=https://你的空间地址/
SESSION_SECRET=一串足够长的随机字符串
# 可选，默认 read:user
GITHUB_SCOPE=read:user
```

> [!WARNING]
> `GITHUB_CLIENT_SECRET` 和 `SESSION_SECRET` 是密钥：只放环境变量/空间设置，**绝不硬编码进源码、绝不提交到仓库、绝不发到聊天里**。泄露了立刻在 GitHub 后台重置 secret。

### 3. 接入空间

服务端 `server/src/schema.ts`：

```ts
export { githubSessions, githubUsers } from "muse-space-github-login/schema";
```

加一条迁移建表（照抄 [`examples/minimal-space/drizzle/0001_github_login.sql`](examples/minimal-space/drizzle/0001_github_login.sql)）。

服务端 `server/src/actions.ts`：

```ts
import { createGitHubAuthActions } from "muse-space-github-login/space";
import * as schema from "./schema";

export const Actions = {
  ...createGitHubAuthActions({ schema }),
  // ...你自己的 actions
};
```

前端：

```tsx
import { GitHubLoginButton, useGitHubUser } from "muse-space-github-login/client";
import { api } from "./api";

export function App() {
  const { user, loading, error, login, logout } = useGitHubUser(api);
  return <GitHubLoginButton api={api} />;
}
```

### 4. 登录回调流程（跳回 Muse APP）

```
空间页面点登录 → GitHub 授权页 → 回调空间页面（?code&state）
→ 页面调 githubHandleCallback 换会话 → 自动跳回 Muse APP（com.facebook.aura）
```

回调处理完（成功或失败）后，前端默认自动跳转回 Muse 安卓 APP，不把人留在浏览器页面里。跳转用的是 Android intent URL 指定包名打开：

```
intent://#Intent;scheme=hatch;package=com.facebook.aura;S.browser_fallback_url=<当前页>;end
```

> [!IMPORTANT]
> 为什么不用 `hatch://` 深链直接跳？Muse 的 `hatch://` 深链对第三方来源有 TrustedCaller 校验，浏览器页面发出的深链 payload 会被丢弃，跳不回去。intent URL 指定 `package=com.facebook.aura` 是直接打开 APP 本体，不依赖深链 payload；`S.browser_fallback_url` 保证没装 APP 时 Chrome 留在当前页。

- **安卓**：默认自动跳转（延迟 800ms，先让人看到结果）；自动跳转被浏览器拦下时，页面上有「返回 Muse」按钮手动点。
- **桌面 / iOS**：不跳转，留在页面显示登录结果（intent URL 是安卓/Chrome 的机制）。

配置项（`useGitHubUser(api, options)` 第二参，或直接传给 `GitHubLoginButton`）：

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `appPackage` | `com.facebook.aura` | 要打开的安卓包名 |
| `appScheme` | `hatch` | intent 里的 scheme；传 `""` 为纯包名打开 |
| `autoRedirect` | `true` | 回调后是否自动跳回 APP |
| `redirectDelayMs` | `800` | 自动跳转前延迟（毫秒） |
| `fallbackUrl` | 当前页 URL | 没装 APP 时 Chrome 的落点 |
| `returnLabel`（仅按钮） | `返回 Muse` | 兜底按钮文案 |

完整可跑示例在 [`examples/minimal-space`](examples/minimal-space)：

```bash
cd examples/minimal-space
bun install
GITHUB_CLIENT_ID=... GITHUB_CLIENT_SECRET=... \
GITHUB_REDIRECT_URI=http://localhost:8791/ SESSION_SECRET=... \
bunx muse-space dev . --port 8791
```

## 📖 接口说明

### 核心库 `muse-space-github-login`

| 函数 | 说明 |
| --- | --- |
| `loadConfigFromEnv(env?)` | 从环境变量读配置，缺失时抛中文错误（不回显值） |
| `createState(secret)` / `verifyState(state, secret)` | 签名 state 生成/校验 |
| `buildAuthorizeUrl(config, state)` | 拼 `https://github.com/login/oauth/authorize?...` |
| `exchangeCodeForToken(config, code)` | `POST /login/oauth/access_token` 换 token |
| `fetchGitHubUser(accessToken)` | `GET api.github.com/user` |
| `issueSession(uid, secret)` / `verifySession(token, secret)` | 会话 token 签发/校验 |

### 空间 actions `muse-space-github-login/space`

`createGitHubAuthActions({ schema, config?, sessionTtlMs? })` 返回四个 actions（见上）。`config` 可传静态配置或加载函数（如从空间设置表读），不传则读环境变量。

### 前端 `muse-space-github-login/client`

`useGitHubUser(api, options?)` 返回 `{ user, loading, error, login, logout, callbackResult, isAndroid, appRedirectUrl, returnToApp }`：`callbackResult` 是回调处理结果（成功/失败+文案），`returnToApp()` 手动跳回 Muse APP，`appRedirectUrl` 是生成的 intent URL（非安卓为 `null`）。`GitHubLoginButton` 是开箱即用的按钮+头像+退出，回调后自动带「返回 Muse」兜底按钮。纯函数在 `muse-space-github-login/redirect`：`buildAppIntentUrl(options)`、`isAndroidUserAgent(ua)`、`shouldAutoRedirect(options, ua)`。

> [!IMPORTANT]
> 空间 actions 没有 cookie 访问，会话 token 存在浏览器 `localStorage` 并随 action 参数传给服务端校验；服务端同时查 `github_sessions` 表，所以退出/吊销立即生效。

## 🔒 安全注意事项

- **scope 最小化**：只显示头像昵称用 `read:user` 就够；要邮箱加 `user:email`，别一上来要 `repo`。
- **state 必须校验**：本库默认校验，不要绕过。
- **回调地址严格匹配**：GitHub 要求 `redirect_uri` 与 OAuth App 注册的一致，本地调试和线上各建一个 OAuth App。
- **token 不落日志**：access token 只在服务端换用户信息时用一次，不存库、不回前端。

## 🗂️ 项目结构

```
src/
  index.ts    核心库（OAuth / state / session）
  space.ts    空间 actions 工厂
  schema.ts   github_users / github_sessions 表
  client.tsx  React hook + 登录按钮
  redirect.ts 回调后跳回 Muse APP 的 intent URL 生成
examples/minimal-space/   最小可跑空间示例
test/                     核心库单元测试（bun test）
```

## 🤝 参与贡献

- [ ] 提 Issue 前先搜已有问题
- [ ] PR 附带测试（`bun test` 全绿）
- [ ] 不提交任何真实凭据

## 📄 开源协议

[MIT](LICENSE) © 2026 鈴木

---

<div align="center">觉得有用就点个 ⭐ Star 吧</div>
