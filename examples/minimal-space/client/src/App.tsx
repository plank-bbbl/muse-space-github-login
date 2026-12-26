import { GitHubLoginButton } from "muse-space-github-login/client";
import { api } from "./api";

export function App() {
  return (
    <main style={{ padding: 24, maxWidth: 480, margin: "0 auto" }}>
      <h1>GitHub 登录示例</h1>
      <p>最小示例空间：用 GitHub 账号登录后显示头像和昵称，可退出。</p>
      <GitHubLoginButton api={api} />
    </main>
  );
}
